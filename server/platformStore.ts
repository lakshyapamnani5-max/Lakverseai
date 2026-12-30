import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  INITIAL_INSTITUTIONS_DATA,
  INITIAL_PLATFORM_SETTINGS,
  INITIAL_PROVISIONED_ACCOUNTS,
  INITIAL_SUPER_ADMIN_AUDIT_LOGS,
  mergeSankalpAcademySeed,
} from '../src/data/superAdminSeed.ts';
import type {
  AnswerSheetEvaluation,
  CreditTransaction,
  InstitutionDataset,
  InstitutionalFeature,
  PaymentRecord,
  PlatformSettings,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserRole,
} from '../src/types/domain';

export interface StoredCredentialRecord {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  title: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  features?: InstitutionalFeature[];
  authUid?: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export interface ClaimedSuperAdminCred {
  salt: string;
  passwordHash: string;
  claimedAt: string;
}

export interface ServerPlatformStoreData {
  claimedSuperAdminCred: ClaimedSuperAdminCred | null;
  credentials: Record<string, StoredCredentialRecord>;
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks: AnswerSheetEvaluation[];
  updatedAt: string;
}

let customStoreFilePath: string | null = null;
let persistenceDisabledForTests = false;
let storeCache: ServerPlatformStoreData | null = null;
let rtdbHydrated = false;

function getRtdbPlatformStateUrl(): string {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || 'lakverse-17ae0';
  const secret = process.env.FIREBASE_DATABASE_SECRET?.trim();
  const base = `https://${projectId}-default-rtdb.firebaseio.com/lakverse/platformState.json`;
  return secret ? `${base}?auth=${encodeURIComponent(secret)}` : base;
}

function normalizeDatasetArrays(ds: InstitutionDataset): InstitutionDataset {
  return {
    ...ds,
    teachers: Array.isArray(ds.teachers) ? ds.teachers : [],
    students: Array.isArray(ds.students) ? ds.students : [],
    classes: Array.isArray(ds.classes) ? ds.classes : [],
    batches: Array.isArray(ds.batches) ? ds.batches : [],
    subjects: Array.isArray(ds.subjects) ? ds.subjects : [],
    examinations: Array.isArray(ds.examinations) ? ds.examinations : [],
    questionPapers: Array.isArray(ds.questionPapers) ? ds.questionPapers : [],
    markingSchemes: Array.isArray(ds.markingSchemes) ? ds.markingSchemes : [],
    evaluations: Array.isArray(ds.evaluations) ? ds.evaluations : [],
    payments: Array.isArray(ds.payments) ? ds.payments : [],
    apiKeys: Array.isArray(ds.apiKeys) ? ds.apiKeys : [],
    creditTransactions: Array.isArray(ds.creditTransactions) ? ds.creditTransactions : [],
  };
}

export async function hydrateStoreFromRtdb(): Promise<void> {
  if (persistenceDisabledForTests || rtdbHydrated) return;
  rtdbHydrated = true;
  try {
    const res = await fetch(getRtdbPlatformStateUrl(), { method: 'GET' });
    if (!res.ok) return;
    const parsed = (await res.json()) as Partial<ServerPlatformStoreData> | null;
    if (parsed && typeof parsed === 'object' && parsed.datasets && typeof parsed.datasets === 'object') {
      const merged = mergeSankalpAcademySeed({
        datasets: parsed.datasets,
        provisionedAccounts: Array.isArray(parsed.provisionedAccounts)
          ? parsed.provisionedAccounts
          : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      });
      const normalizedDatasets: Record<string, InstitutionDataset> = {};
      for (const [id, ds] of Object.entries(merged.datasets)) {
        if (ds && typeof ds === 'object') {
          normalizedDatasets[id] = normalizeDatasetArrays(ds as InstitutionDataset);
        }
      }
      storeCache = {
        claimedSuperAdminCred: parsed.claimedSuperAdminCred ?? null,
        credentials:
          parsed.credentials && typeof parsed.credentials === 'object' ? parsed.credentials : {},
        datasets: normalizedDatasets,
        provisionedAccounts: merged.provisionedAccounts,
        auditLogs: merged.auditLogs,
        platformSettings: parsed.platformSettings ?? structuredClone(INITIAL_PLATFORM_SETTINGS),
        superAdminPaperChecks: Array.isArray(parsed.superAdminPaperChecks)
          ? parsed.superAdminPaperChecks
          : [],
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    // Fall back to disk / default seed
  }
}

function resolveStoreFilePath(): string {
  if (customStoreFilePath) return customStoreFilePath;
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), '.lakverse-data', 'platform-store.json');
  }
  return path.resolve(process.cwd(), '.lakverse-data', 'platform-store.json');
}

function createDefaultStoreData(): ServerPlatformStoreData {
  return {
    claimedSuperAdminCred: null,
    credentials: {},
    datasets: structuredClone(INITIAL_INSTITUTIONS_DATA),
    provisionedAccounts: structuredClone(INITIAL_PROVISIONED_ACCOUNTS),
    auditLogs: structuredClone(INITIAL_SUPER_ADMIN_AUDIT_LOGS),
    platformSettings: structuredClone(INITIAL_PLATFORM_SETTINGS),
    superAdminPaperChecks: [],
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeDatasetForDisk(dataset: InstitutionDataset): InstitutionDataset {
  // PDF binaries are stored in Firestore; strip any accidental oversized inline data URLs
  const cleanEvaluations = Array.isArray(dataset.evaluations)
    ? dataset.evaluations.map((ev) => ({
        ...ev,
        pages: Array.isArray(ev.pages)
          ? ev.pages.map((p) => ({
              ...p,
              imageUrl:
                typeof p.imageUrl === 'string' && p.imageUrl.length > 20000 ? '' : p.imageUrl,
            }))
          : [],
      }))
    : [];
  return {
    ...dataset,
    evaluations: cleanEvaluations,
  };
}

function loadStoreFromDisk(): ServerPlatformStoreData {
  const filePath = resolveStoreFilePath();
  if (!persistenceDisabledForTests && fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerPlatformStoreData>;
      if (parsed && typeof parsed === 'object' && parsed.datasets && typeof parsed.datasets === 'object') {
        const merged = mergeSankalpAcademySeed({
          datasets: parsed.datasets,
          provisionedAccounts: Array.isArray(parsed.provisionedAccounts)
            ? parsed.provisionedAccounts
            : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        });
        return {
          claimedSuperAdminCred: parsed.claimedSuperAdminCred ?? null,
          credentials:
            parsed.credentials && typeof parsed.credentials === 'object'
              ? parsed.credentials
              : {},
          datasets: merged.datasets,
          provisionedAccounts: merged.provisionedAccounts,
          auditLogs: merged.auditLogs,
          platformSettings: parsed.platformSettings ?? structuredClone(INITIAL_PLATFORM_SETTINGS),
          superAdminPaperChecks: Array.isArray(parsed.superAdminPaperChecks)
            ? parsed.superAdminPaperChecks
            : [],
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // Fall back to clean default state if store file is malformed
    }
  }
  return createDefaultStoreData();
}

export function getStoreData(): ServerPlatformStoreData {
  if (!storeCache) {
    storeCache = loadStoreFromDisk();
  }
  return storeCache;
}

export function saveStoreToDisk(): void {
  if (persistenceDisabledForTests) return;
  const data = getStoreData();
  data.updatedAt = new Date().toISOString();
  const filePath = resolveStoreFilePath();
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('Failed to persist Lakverse platform store:', err);
  }
  void fetch(getRtdbPlatformStateUrl(), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).catch(() => {});
}

export function getClaimedSuperAdminCred(): ClaimedSuperAdminCred | null {
  return getStoreData().claimedSuperAdminCred;
}

export function setClaimedSuperAdminCred(cred: ClaimedSuperAdminCred | null): void {
  getStoreData().claimedSuperAdminCred = cred;
  saveStoreToDisk();
}

export function getCredentialRecord(email: string): StoredCredentialRecord | undefined {
  return getStoreData().credentials[email.trim().toLowerCase()];
}

export function setCredentialRecord(record: StoredCredentialRecord): void {
  const normalized = record.email.trim().toLowerCase();
  getStoreData().credentials[normalized] = { ...record, email: normalized };
  saveStoreToDisk();
}

export function updateCredentialFeatures(
  email: string,
  features: InstitutionalFeature[]
): StoredCredentialRecord | null {
  const normalized = email.trim().toLowerCase();
  const data = getStoreData();
  const cred = data.credentials[normalized];
  if (cred) {
    cred.features = [...features];
  }
  data.provisionedAccounts = data.provisionedAccounts.map((acc) =>
    acc.email.trim().toLowerCase() === normalized ? { ...acc, features: [...features] } : acc
  );
  saveStoreToDisk();
  return cred ?? null;
}

export function findProvisionedAccountByEmail(email: string): ProvisionedAccount | undefined {
  const normalized = email.trim().toLowerCase();
  return getStoreData().provisionedAccounts.find(
    (a) => a.email.trim().toLowerCase() === normalized
  );
}

export function getFullPlatformSnapshot(): {
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks: AnswerSheetEvaluation[];
} {
  const data = getStoreData();
  return {
    datasets: data.datasets,
    provisionedAccounts: data.provisionedAccounts,
    auditLogs: data.auditLogs,
    platformSettings: data.platformSettings,
    superAdminPaperChecks: data.superAdminPaperChecks,
  };
}

export function getTenantBootstrapSnapshot(
  institutionId: string | undefined,
  userEmail: string
): {
  institutionId: string | null;
  dataset: InstitutionDataset | null;
  account: ProvisionedAccount | null;
  platformSettings: PlatformSettings;
} {
  const data = getStoreData();
  const account = findProvisionedAccountByEmail(userEmail) ?? null;
  const resolvedInstId =
    (institutionId && data.datasets[institutionId] ? institutionId : undefined) ??
    (account?.institutionId && data.datasets[account.institutionId]
      ? account.institutionId
      : undefined) ??
    null;

  return {
    institutionId: resolvedInstId,
    dataset: resolvedInstId ? data.datasets[resolvedInstId] ?? null : null,
    account,
    platformSettings: data.platformSettings,
  };
}

export function replaceFullPlatformState(input: {
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks: AnswerSheetEvaluation[];
}): void {
  const data = getStoreData();
  const sanitizedDatasets: Record<string, InstitutionDataset> = {};
  for (const [id, ds] of Object.entries(input.datasets)) {
    if (ds && typeof ds === 'object' && ds.institution?.id) {
      sanitizedDatasets[id] = sanitizeDatasetForDisk(ds);
    }
  }
  data.datasets = sanitizedDatasets;
  data.provisionedAccounts = Array.isArray(input.provisionedAccounts)
    ? input.provisionedAccounts
    : data.provisionedAccounts;
  data.auditLogs = Array.isArray(input.auditLogs) ? input.auditLogs : data.auditLogs;
  data.platformSettings = input.platformSettings ?? data.platformSettings;
  data.superAdminPaperChecks = Array.isArray(input.superAdminPaperChecks)
    ? input.superAdminPaperChecks
    : data.superAdminPaperChecks;

  // Keep credentials metadata (status, role, institutionId, features) aligned with provisionedAccounts
  for (const acc of data.provisionedAccounts) {
    const key = acc.email.trim().toLowerCase();
    const existingCred = data.credentials[key];
    if (existingCred) {
      existingCred.status = acc.status;
      existingCred.role = acc.role;
      existingCred.institutionId = acc.institutionId;
      existingCred.name = acc.name;
      existingCred.title = acc.title;
      if (Array.isArray(acc.features)) {
        existingCred.features = [...acc.features];
      }
    }
  }

  saveStoreToDisk();
}

export function saveTenantDataset(params: {
  institutionId: string;
  incoming: InstitutionDataset;
  isSuperAdmin: boolean;
}): { ok: boolean; error?: string; dataset?: InstitutionDataset } {
  const data = getStoreData();
  const existing = data.datasets[params.institutionId];
  if (!existing) {
    return { ok: false, error: 'Target institution does not exist.' };
  }

  const sanitizedIncoming = sanitizeDatasetForDisk(params.incoming);

  if (params.isSuperAdmin) {
    data.datasets[params.institutionId] = {
      ...sanitizedIncoming,
      institution: { ...sanitizedIncoming.institution, id: params.institutionId },
      wallet: { ...sanitizedIncoming.wallet, institutionId: params.institutionId },
    };
    saveStoreToDisk();
    return { ok: true, dataset: data.datasets[params.institutionId] };
  }

  // Tenant caller: preserve server-authoritative financial ceiling & institution status
  // Allowed: consuming existing pagesRemaining during evaluations, updating exams/papers/evals/students/teachers
  const incomingWallet = sanitizedIncoming.wallet;
  const existingWallet = existing.wallet;
  const validConsumptionUpdate =
    incomingWallet &&
    typeof incomingWallet.pagesRemaining === 'number' &&
    incomingWallet.pagesRemaining >= 0 &&
    incomingWallet.pagesRemaining <= existingWallet.pagesRemaining &&
    incomingWallet.pagesPurchased === existingWallet.pagesPurchased &&
    incomingWallet.pricePerPageInr === existingWallet.pricePerPageInr;

  const safeWallet = validConsumptionUpdate
    ? { ...incomingWallet, institutionId: params.institutionId }
    : existingWallet;

  // Preserve server payments (tenants cannot self-approve payments or fabricate PAID invoices)
  const mergedDataset: InstitutionDataset = {
    ...sanitizedIncoming,
    institution: {
      ...sanitizedIncoming.institution,
      id: params.institutionId,
      code: existing.institution.code,
      accountStatus: existing.institution.accountStatus,
      planName: existing.institution.planName,
    },
    wallet: safeWallet,
    payments: existing.payments,
    creditTransactions: validConsumptionUpdate
      ? sanitizedIncoming.creditTransactions.filter(
          (tx) =>
            tx.type === 'RESERVE' ||
            tx.type === 'CHARGE' ||
            tx.type === 'RELEASE' ||
            existing.creditTransactions.some((old) => old.id === tx.id)
        )
      : existing.creditTransactions,
  };

  data.datasets[params.institutionId] = mergedDataset;
  saveStoreToDisk();
  return { ok: true, dataset: mergedDataset };
}

export function submitTenantCreditRequest(params: {
  institutionId: string;
  pagesRequested: number;
  reason?: string;
  requestedByEmail: string;
  requestedByName: string;
}): {
  ok: boolean;
  error?: string;
  dataset?: InstitutionDataset;
  payment?: PaymentRecord;
} {
  const data = getStoreData();
  const target = data.datasets[params.institutionId];
  if (!target) {
    return { ok: false, error: 'Institution not found.' };
  }
  const pages = Math.round(params.pagesRequested);
  if (!Number.isInteger(pages) || pages <= 0 || pages > 1_000_000) {
    return { ok: false, error: 'Requested pages must be a whole number between 1 and 1,000,000.' };
  }

  const orderId = `REQ-LKV-${Math.floor(100000 + Math.random() * 900000)}`;
  const subtotalInr = Math.round(pages * target.wallet.pricePerPageInr);
  const gstInr = Math.round(subtotalInr * 0.18);
  const totalInr = subtotalInr + gstInr;
  const cleanReason = params.reason?.trim() || 'Prepaid page credit top-up requested';
  const today = new Date().toISOString().slice(0, 10);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

  const payment: PaymentRecord = {
    id: `pay-req-${Date.now()}`,
    institutionId: params.institutionId,
    invoiceNumber: orderId,
    date: today,
    pagesPurchased: pages,
    amountInr: subtotalInr,
    gstInr,
    totalInr,
    method: `Requested by ${params.requestedByName} (${params.requestedByEmail}) — ${cleanReason}`,
    status: 'PENDING_GATEWAY',
  };

  const pendingTx: CreditTransaction = {
    id: `tx-req-${Date.now()}`,
    institutionId: params.institutionId,
    timestamp: stamp,
    type: 'PURCHASE',
    pages,
    balanceAfter: target.wallet.pagesRemaining,
    reference: orderId,
    description: `Credit request (${pages.toLocaleString()} pages) by ${params.requestedByEmail}: ${cleanReason}`,
    status: 'PENDING_VERIFICATION',
  };

  const nextDataset: InstitutionDataset = {
    ...target,
    payments: [payment, ...target.payments],
    creditTransactions: [pendingTx, ...target.creditTransactions],
  };
  data.datasets[params.institutionId] = nextDataset;
  saveStoreToDisk();

  return { ok: true, dataset: nextDataset, payment };
}

export function __configurePlatformStoreForTests(options: {
  disablePersistence?: boolean;
  reset?: boolean;
  customFilePath?: string | null;
}): void {
  if (options.disablePersistence !== undefined) {
    persistenceDisabledForTests = options.disablePersistence;
  }
  if (options.customFilePath !== undefined) {
    customStoreFilePath = options.customFilePath;
  }
  if (options.reset) {
    storeCache = createDefaultStoreData();
  }
}
