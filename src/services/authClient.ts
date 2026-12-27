import type {
  AnswerSheetEvaluation,
  InstitutionDataset,
  InstitutionalFeature,
  PaymentRecord,
  PlatformSettings,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserAccount,
  UserRole,
} from '../types/domain';

/**
 * In-memory Bearer token store (intentionally never persisted in localStorage or sessionStorage).
 */
let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
}

export function clearAuthToken(): void {
  inMemoryBearerToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryBearerToken ? { Authorization: `Bearer ${inMemoryBearerToken}` } : {};
}

export interface AuthStatusResponse {
  ok: boolean;
  superAdminEmail: string;
  superAdminConfigured: boolean;
  usingEnvSecret: boolean;
}

export interface AuthSessionResponse {
  ok: boolean;
  token?: string;
  user?: UserAccount;
  error?: string;
}

export interface ServerBootstrapResponse {
  ok: boolean;
  scope?: 'super_admin' | 'tenant';
  institutionId?: string | null;
  datasets?: Record<string, InstitutionDataset>;
  provisionedAccounts?: ProvisionedAccount[];
  auditLogs?: SuperAdminAuditLog[];
  platformSettings?: PlatformSettings;
  superAdminPaperChecks?: AnswerSheetEvaluation[];
  myAccount?: ProvisionedAccount | null;
  error?: string;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  const data = (await res.json().catch(() => ({}))) as Partial<AuthStatusResponse>;
  return {
    ok: Boolean(data.ok),
    superAdminEmail: data.superAdminEmail || 'admin@lakverse.ai',
    superAdminConfigured: Boolean(data.superAdminConfigured),
    usingEnvSecret: Boolean(data.usingEnvSecret),
  };
}

export async function setupFirstRunSuperAdmin(
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/setup-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json().catch(() => ({}))) as AuthSessionResponse;
  if (!res.ok || !data.ok || !data.token || !data.user) {
    return { ok: false, error: data.error || `Setup failed (HTTP ${res.status})` };
  }
  setAuthToken(data.token);
  return data;
}

export async function loginWithGoogle(firebaseIdToken: string): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firebaseIdToken }),
  });
  const data = (await res.json().catch(() => ({}))) as AuthSessionResponse;
  if (!res.ok || !data.ok || !data.token || !data.user) {
    return { ok: false, error: data.error || `Google Sign-In failed (HTTP ${res.status})` };
  }
  setAuthToken(data.token);
  return data;
}

export async function loginWithCredentials(params: {
  email: string;
  password: string;
  firebaseIdToken?: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as AuthSessionResponse;
  if (!res.ok || !data.ok || !data.token || !data.user) {
    return { ok: false, error: data.error || `Sign-in failed (HTTP ${res.status})` };
  }
  setAuthToken(data.token);
  return data;
}

export async function provisionAccountOnServer(input: {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  password: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  title: string;
  features?: InstitutionalFeature[];
  authUid?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/provision-account', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `Unable to register login credentials (HTTP ${res.status})` };
  }
  return { ok: true };
}

export async function updateAccountStatusOnServer(
  email: string,
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED'
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/account-status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ email, status }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Unable to update server account status.' };
  }
  return { ok: true };
}

export async function updateAccountFeaturesOnServer(
  email: string,
  features: InstitutionalFeature[]
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/account-features', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ email, features }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Unable to update account features.' };
  }
  return { ok: true };
}

export async function resetAccountPasswordOnServer(params: {
  email: string;
  newPassword: string;
  accountMeta?: {
    id: string;
    institutionId: string;
    name: string;
    role: Exclude<UserRole, 'SUPER_ADMIN'>;
    title: string;
    features?: InstitutionalFeature[];
  };
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Unable to reset account password.' };
  }
  return { ok: true };
}

export async function bootstrapPlatformFromServer(): Promise<ServerBootstrapResponse> {
  const res = await fetch('/api/platform/bootstrap', {
    headers: {
      ...getAuthHeaders(),
    },
  });
  const data = (await res.json().catch(() => ({}))) as ServerBootstrapResponse;
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `Failed to load workspace (HTTP ${res.status})` };
  }
  return data;
}

export async function savePlatformStateToServer(payload: {
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks: AnswerSheetEvaluation[];
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/platform/state', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to sync platform state.' };
  }
  return { ok: true };
}

export async function saveTenantDatasetToServer(
  institutionId: string,
  dataset: InstitutionDataset
): Promise<{ ok: boolean; dataset?: InstitutionDataset; error?: string }> {
  const res = await fetch(`/api/tenant/${encodeURIComponent(institutionId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ dataset }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    dataset?: InstitutionDataset;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to save institution data.' };
  }
  return { ok: true, dataset: data.dataset };
}

export async function requestCreditsOnServer(
  institutionId: string,
  pagesRequested: number,
  reason?: string
): Promise<{ ok: boolean; dataset?: InstitutionDataset; payment?: PaymentRecord; error?: string }> {
  const res = await fetch(`/api/tenant/${encodeURIComponent(institutionId)}/request-credits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ pagesRequested, reason }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    dataset?: InstitutionDataset;
    payment?: PaymentRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'Failed to submit credit request.' };
  }
  return { ok: true, dataset: data.dataset, payment: data.payment };
}
