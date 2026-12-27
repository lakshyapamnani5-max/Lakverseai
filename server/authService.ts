import crypto from 'crypto';
import type { InstitutionalFeature, UserAccount, UserRole } from '../src/types/domain';
import { resolveAccountFeatures } from '../src/utils/evaluationRules.ts';
import {
  __configurePlatformStoreForTests,
  findProvisionedAccountByEmail,
  getClaimedSuperAdminCred,
  getCredentialRecord,
  getStoreData,
  saveStoreToDisk,
  setClaimedSuperAdminCred,
  setCredentialRecord,
  updateCredentialFeatures,
  type StoredCredentialRecord,
} from './platformStore.ts';

export interface ServerAuthSession {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  institutionId?: string;
  title: string;
  initials: string;
  features?: InstitutionalFeature[];
  iat: number;
  exp: number;
}

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || 'lakverse-17ae0';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

// Signing secret from environment or ephemeral cryptographically random per-boot key
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// Simple sliding-window login failure tracker to slow brute-force attempts
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILED_ATTEMPTS = 15;
const RATE_WINDOW_MS = 5 * 60 * 1000;

// Cached Google public certificates for RS256 Firebase ID token verification
let cachedFirebaseCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

export function getSuperAdminEmail(): string {
  return (process.env.SUPER_ADMIN_EMAIL?.trim() || 'admin@lakverse.ai').toLowerCase();
}

export function isEnvSuperAdminPasswordConfigured(): boolean {
  return Boolean(process.env.SUPER_ADMIN_PASSWORD && process.env.SUPER_ADMIN_PASSWORD.trim().length > 0);
}

export function isSuperAdminConfigured(): boolean {
  return isEnvSuperAdminPasswordConfigured() || getClaimedSuperAdminCred() !== null;
}

function makeInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'LK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function hashPasswordScrypt(password: string): { salt: string; passwordHash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return { salt, passwordHash: derived.toString('hex') };
}

export function verifyPasswordScrypt(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyPlaintextConstantTime(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    return { allowed: true };
  }
  if (bucket.count >= MAX_FAILED_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  failedLoginBuckets.delete(key);
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`;
  }
  return null;
}

export function signSessionToken(session: Omit<ServerAuthSession, 'iat' | 'exp'>): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: ServerAuthSession = {
    ...session,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): ServerAuthSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as ServerAuthSession;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.email || !payload.role || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.exp <= now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sessionToUserAccount(session: ServerAuthSession): UserAccount {
  return {
    id: session.sub,
    name: session.name,
    email: session.email,
    role: session.role,
    institutionIds: session.institutionId ? [session.institutionId] : [],
    title: session.title,
    initials: session.initials,
    features:
      session.role === 'SUPER_ADMIN'
        ? undefined
        : resolveAccountFeatures(session.role, session.features),
  };
}

/**
 * One-time first-run Super Admin password claim (locked permanently once claimed or when
 * process.env.SUPER_ADMIN_PASSWORD is configured).
 */
export function claimFirstRunSuperAdmin(
  email: string,
  password: string
): {
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  user?: UserAccount;
} {
  if (isSuperAdminConfigured()) {
    return {
      ok: false,
      status: 409,
      error: 'Super Admin credentials are already configured. Please sign in normally.',
    };
  }

  const expectedEmail = getSuperAdminEmail();
  if (email.trim().toLowerCase() !== expectedEmail) {
    return {
      ok: false,
      status: 400,
      error: `Initial Super Admin setup must use ${expectedEmail}.`,
    };
  }

  const pwdErr = validatePasswordStrength(password);
  if (pwdErr) {
    return { ok: false, status: 400, error: pwdErr };
  }

  const hashed = hashPasswordScrypt(password);
  setClaimedSuperAdminCred({
    ...hashed,
    claimedAt: new Date().toISOString(),
  });

  const sessionPayload: Omit<ServerAuthSession, 'iat' | 'exp'> = {
    sub: 'usr-lak-super-01',
    email: expectedEmail,
    name: 'Platform Super Admin',
    role: 'SUPER_ADMIN',
    title: 'Lakverse.ai Platform Operations',
    initials: 'SA',
  };
  const token = signSessionToken(sessionPayload);
  return {
    ok: true,
    status: 200,
    token,
    user: sessionToUserAccount({ ...sessionPayload, iat: 0, exp: 0 }),
  };
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) against Google's official
 * Firebase securetoken x509 certificates without requiring any server-side API keys.
 */
async function verifyFirebaseIdToken(idToken: string): Promise<{
  ok: boolean;
  uid?: string;
  email?: string;
}> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return { ok: false };
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      email?: string;
      exp?: number;
      iat?: number;
    };

    if (header.alg !== 'RS256' || !header.kid) return { ok: false };
    if (payload.aud !== FIREBASE_PROJECT_ID) return { ok: false };
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return { ok: false };
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now || !payload.sub || !payload.email) return { ok: false };

    if (!cachedFirebaseCerts || cachedFirebaseCerts.expiresAt <= Date.now()) {
      const resp = await fetch(
        'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
      );
      if (!resp.ok) return { ok: false };
      const certs = (await resp.json()) as Record<string, string>;
      cachedFirebaseCerts = { certs, expiresAt: Date.now() + 30 * 60 * 1000 };
    }

    const cert = cachedFirebaseCerts.certs[header.kid];
    if (!cert) return { ok: false };

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const valid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!valid) return { ok: false };

    return { ok: true, uid: payload.sub, email: payload.email.toLowerCase() };
  } catch {
    return { ok: false };
  }
}

/**
 * Reads the Super-Admin-managed tenant directory entry for a verified Firebase UID
 * directly from the project's fixed Firebase Realtime Database endpoint.
 */
async function fetchAuthoritativeUserDirectory(
  uid: string,
  firebaseIdToken: string
): Promise<{
  name?: string;
  role?: Exclude<UserRole, 'SUPER_ADMIN'>;
  institutionId?: string;
  title?: string;
  status?: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
} | null> {
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(uid)) return null;
  try {
    const dbHost = `${FIREBASE_PROJECT_ID}-default-rtdb.firebaseio.com`;
    const url = `https://${dbHost}/lakverse/userDirectory/${encodeURIComponent(uid)}.json?auth=${encodeURIComponent(firebaseIdToken)}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') return null;
    return {
      name: typeof data.name === 'string' ? data.name : undefined,
      role: typeof data.role === 'string' ? (data.role as Exclude<UserRole, 'SUPER_ADMIN'>) : undefined,
      institutionId: typeof data.institutionId === 'string' ? data.institutionId : undefined,
      title: typeof data.title === 'string' ? data.title : undefined,
      status:
        data.status === 'ACTIVE' || data.status === 'INVITED' || data.status === 'SUSPENDED'
          ? data.status
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function authenticateLogin(params: {
  email: string;
  password: string;
  clientIp: string;
  firebaseIdToken?: string;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  token?: string;
  user?: UserAccount;
}> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  const rateKey = `${params.clientIp}:${email}`;

  const rl = checkRateLimit(rateKey);
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed sign-in attempts. Please wait ${rl.retryAfterSec ?? 60} seconds and try again.`,
    };
  }

  if (!email || !password) {
    return { ok: false, status: 400, error: 'Email and password are required.' };
  }

  // 1. Check Platform Super Admin login
  const superAdminEmail = getSuperAdminEmail();
  if (email === superAdminEmail) {
    if (!isSuperAdminConfigured()) {
      return {
        ok: false,
        status: 403,
        error: 'Super Admin password has not been configured yet. Complete first-run setup first.',
      };
    }

    const claimed = getClaimedSuperAdminCred();
    let valid = false;
    if (isEnvSuperAdminPasswordConfigured()) {
      valid = verifyPlaintextConstantTime(password, process.env.SUPER_ADMIN_PASSWORD!.trim());
    } else if (claimed) {
      valid = verifyPasswordScrypt(password, claimed.salt, claimed.passwordHash);
    }

    if (!valid) {
      recordLoginFailure(rateKey);
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    clearLoginFailures(rateKey);
    const sessionPayload: Omit<ServerAuthSession, 'iat' | 'exp'> = {
      sub: 'usr-lak-super-01',
      email: superAdminEmail,
      name: 'Platform Super Admin',
      role: 'SUPER_ADMIN',
      title: 'Lakverse.ai Platform Operations',
      initials: 'SA',
    };
    return {
      ok: true,
      status: 200,
      token: signSessionToken(sessionPayload),
      user: sessionToUserAccount({ ...sessionPayload, iat: 0, exp: 0 }),
    };
  }

  // 2. Check provisioned institutional accounts stored in persistent server store
  const stored = getCredentialRecord(email);
  const directoryAcc = findProvisionedAccountByEmail(email);
  if (stored) {
    const effectiveStatus = directoryAcc?.status ?? stored.status;
    if (effectiveStatus === 'SUSPENDED') {
      return {
        ok: false,
        status: 403,
        error: 'This institutional account has been suspended by Platform Super Admin.',
      };
    }

    const matches = verifyPasswordScrypt(password, stored.salt, stored.passwordHash);
    if (!matches) {
      recordLoginFailure(rateKey);
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    clearLoginFailures(rateKey);
    const effectiveRole = directoryAcc?.role ?? stored.role;
    const effectiveInstitutionId = directoryAcc?.institutionId ?? stored.institutionId;
    const effectiveName = directoryAcc?.name ?? stored.name;
    const effectiveFeatures = resolveAccountFeatures(
      effectiveRole,
      directoryAcc?.features ?? stored.features
    );

    const sessionPayload: Omit<ServerAuthSession, 'iat' | 'exp'> = {
      sub: stored.id,
      email: stored.email,
      name: effectiveName,
      role: effectiveRole,
      institutionId: effectiveInstitutionId,
      title: directoryAcc?.title ?? stored.title,
      initials: makeInitials(effectiveName),
      features: effectiveFeatures,
    };
    return {
      ok: true,
      status: 200,
      token: signSessionToken(sessionPayload),
      user: sessionToUserAccount({ ...sessionPayload, iat: 0, exp: 0 }),
    };
  }

  // 3. Fallback: verify Firebase Auth RS256 ID token + resolve from RTDB userDirectory OR server platformStore
  if (params.firebaseIdToken) {
    const verified = await verifyFirebaseIdToken(params.firebaseIdToken);
    if (verified.ok && verified.email === email && verified.uid) {
      const directory = await fetchAuthoritativeUserDirectory(verified.uid, params.firebaseIdToken);
      const effectiveStatus = directory?.status ?? directoryAcc?.status;
      if (effectiveStatus === 'SUSPENDED') {
        return {
          ok: false,
          status: 403,
          error: 'This institutional account has been suspended by Platform Super Admin.',
        };
      }
      const allowedNonSuperRoles: Exclude<UserRole, 'SUPER_ADMIN'>[] = [
        'INSTITUTION_OWNER',
        'INSTITUTION_ADMIN',
        'EXAM_COORDINATOR',
        'TEACHER',
      ];
      const candidateRole = directory?.role ?? directoryAcc?.role;
      const safeRole: Exclude<UserRole, 'SUPER_ADMIN'> =
        candidateRole && allowedNonSuperRoles.includes(candidateRole)
          ? candidateRole
          : 'TEACHER';

      const resolvedInstitutionId = directory?.institutionId ?? directoryAcc?.institutionId;
      clearLoginFailures(rateKey);
      const displayName = directory?.name?.trim() || directoryAcc?.name?.trim() || email.split('@')[0];
      const sessionPayload: Omit<ServerAuthSession, 'iat' | 'exp'> = {
        sub: directoryAcc?.id || verified.uid,
        email,
        name: displayName,
        role: safeRole,
        institutionId: resolvedInstitutionId,
        title: directory?.title?.trim() || directoryAcc?.title?.trim() || safeRole.replace(/_/g, ' '),
        initials: makeInitials(displayName),
        features: resolveAccountFeatures(safeRole, directoryAcc?.features),
      };
      return {
        ok: true,
        status: 200,
        token: signSessionToken(sessionPayload),
        user: sessionToUserAccount({ ...sessionPayload, iat: 0, exp: 0 }),
      };
    }
  }

  recordLoginFailure(rateKey);
  return { ok: false, status: 401, error: 'Invalid email or password.' };
}

/**
 * Super Admin only: registers salted scrypt credentials for a newly provisioned tenant account.
 */
export function registerProvisionedCredential(input: {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  password: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  title: string;
  features?: InstitutionalFeature[];
  authUid?: string;
}): { ok: boolean; error?: string } {
  const email = input.email.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Enter a valid login email address.' };
  }
  if (email === getSuperAdminEmail()) {
    return { ok: false, error: 'Cannot overwrite the Platform Super Admin email.' };
  }
  const pwdErr = validatePasswordStrength(input.password);
  if (pwdErr) {
    return { ok: false, error: pwdErr };
  }

  const { salt, passwordHash } = hashPasswordScrypt(input.password);
  const record: StoredCredentialRecord = {
    id: input.id,
    institutionId: input.institutionId,
    name: input.name.trim(),
    email,
    role: input.role,
    title: input.title.trim() || input.role.replace(/_/g, ' '),
    status: 'ACTIVE',
    features: resolveAccountFeatures(input.role, input.features),
    authUid: input.authUid,
    salt,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  setCredentialRecord(record);
  return { ok: true };
}

export function updateProvisionedCredentialStatus(
  email: string,
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED'
): void {
  const existing = getCredentialRecord(email);
  if (existing) {
    setCredentialRecord({ ...existing, status });
  }
}

export function updateProvisionedCredentialFeatures(
  email: string,
  features: InstitutionalFeature[]
): void {
  updateCredentialFeatures(email, features);
}

export function resetProvisionedCredentialPassword(
  email: string,
  newPassword: string,
  fallbackMeta?: {
    id: string;
    institutionId: string;
    name: string;
    role: Exclude<UserRole, 'SUPER_ADMIN'>;
    title: string;
    features?: InstitutionalFeature[];
  }
): { ok: boolean; error?: string } {
  const normalized = email.trim().toLowerCase();
  if (normalized === getSuperAdminEmail()) {
    return { ok: false, error: 'Cannot reset Platform Super Admin password via tenant endpoint.' };
  }
  const pwdErr = validatePasswordStrength(newPassword);
  if (pwdErr) return { ok: false, error: pwdErr };

  const { salt, passwordHash } = hashPasswordScrypt(newPassword);
  const existing = getCredentialRecord(normalized);
  if (existing) {
    setCredentialRecord({ ...existing, salt, passwordHash });
    return { ok: true };
  }
  if (fallbackMeta) {
    setCredentialRecord({
      ...fallbackMeta,
      email: normalized,
      status: 'ACTIVE',
      features: resolveAccountFeatures(fallbackMeta.role, fallbackMeta.features),
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    });
    return { ok: true };
  }
  return { ok: false, error: 'Account record not found.' };
}

export async function authenticateGoogleLogin(
  firebaseIdToken: string
): Promise<
  | { ok: true; token: string; user: UserAccount; isNewCustomer?: boolean }
  | { ok: false; status: number; error: string }
> {
  if (!firebaseIdToken || typeof firebaseIdToken !== 'string') {
    return { ok: false, status: 400, error: 'Missing Google ID token.' };
  }
  const verified = await verifyFirebaseIdToken(firebaseIdToken);
  if (!verified.ok || !verified.email) {
    return { ok: false, status: 401, error: 'Invalid or expired Google sign-in token.' };
  }

  const email = verified.email.toLowerCase();
  const nowSec = Math.floor(Date.now() / 1000);

  if (email === getSuperAdminEmail()) {
    const session: ServerAuthSession = {
      sub: 'user_super_admin',
      email,
      name: 'Platform Super Admin',
      role: 'SUPER_ADMIN',
      title: 'Lakverse.ai Platform Owner',
      initials: 'LA',
      features: resolveAccountFeatures('SUPER_ADMIN'),
      iat: nowSec,
      exp: nowSec + SESSION_TTL_SECONDS,
    };
    const token = signSessionToken(session);
    return { ok: true, token, user: sessionToUserAccount(session) };
  }

  let provisioned = findProvisionedAccountByEmail(email);
  let isNewCustomer = false;

  if (!provisioned) {
    isNewCustomer = true;
    const store = getStoreData();
    const instId = `inst_${crypto.randomBytes(4).toString('hex')}`;
    const displayName = email.split('@')[0] || 'Institution';
    const instName = `${displayName}'s Academy`;

    const templateDataset = structuredClone(Object.values(store.datasets)[0]);
    store.datasets[instId] = {
      ...templateDataset,
      institution: {
        ...templateDataset.institution,
        id: instId,
        name: instName,
        code: instId.toUpperCase(),
        email,
        academicYear: '2026–2027',
      },
      students: [],
      teachers: [],
      examinations: [],
      evaluations: [],
      payments: [],
    };

    const newAccount = {
      id: `acc_${crypto.randomBytes(4).toString('hex')}`,
      institutionId: instId,
      name: displayName,
      email,
      role: 'INSTITUTION_ADMIN' as const,
      title: 'Institution Admin',
      status: 'ACTIVE' as const,
      features: resolveAccountFeatures('INSTITUTION_ADMIN'),
      authUid: verified.uid,
      provisionedBy: 'google-oauth',
      createdAt: new Date().toISOString(),
    };
    store.provisionedAccounts.unshift(newAccount);
    provisioned = newAccount;
    saveStoreToDisk();
  }

  const activeAccount = provisioned;
  if (!activeAccount) {
    return { ok: false, status: 500, error: 'Unable to resolve customer account.' };
  }
  if (activeAccount.status === 'SUSPENDED') {
    return {
      ok: false,
      status: 403,
      error: 'This institution account has been suspended. Contact support.',
    };
  }

  const session: ServerAuthSession = {
    sub: activeAccount.id,
    email: activeAccount.email,
    name: activeAccount.name,
    role: activeAccount.role,
    institutionId: activeAccount.institutionId,
    title: activeAccount.title,
    initials: makeInitials(activeAccount.name),
    features: resolveAccountFeatures(activeAccount.role, activeAccount.features),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const token = signSessionToken(session);
  return { ok: true, token, user: sessionToUserAccount(session), isNewCustomer };
}

// Helper for unit testing isolated state
export function __resetAuthStoreForTests(): void {
  __configurePlatformStoreForTests({ disablePersistence: true, reset: true });
  failedLoginBuckets.clear();
}
