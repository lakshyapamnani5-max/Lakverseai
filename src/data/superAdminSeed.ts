import type {
  InstitutionDataset,
  PlatformSettings,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserAccount,
} from '../types/domain';
import { provisionInstitutionAccount } from '../utils/superAdminRules.ts';

export const SUPER_ADMIN_USER_ACCOUNT: UserAccount = {
  id: 'usr-lak-super-01',
  name: 'Platform Super Admin',
  email: 'admin@lakverse.ai',
  role: 'SUPER_ADMIN',
  institutionIds: [],
  title: 'Lakverse.ai Platform Operations',
  initials: 'SA',
};

export const INITIAL_PLATFORM_SETTINGS: PlatformSettings = {
  defaultPricePerPageInr: 4,
  defaultOnboardingGrantPages: 1000,
  lowCreditWarningThreshold: 1500,
};

const sankalpProvisioned = provisionInstitutionAccount(
  {},
  {
    name: 'Sankalp Academy',
    code: 'SNK-01',
    city: 'Campus HQ',
    board: 'CBSE / Senior Secondary',
    academicYear: '2026–2027',
    email: 'admin@sankalpacademy.edu.in',
    phone: '',
    gstin: '',
    address: '',
    ownerName: 'Sankalp Academy Admin',
    ownerEmail: 'owner@sankalpacademy.edu.in',
    ownerTitle: 'Principal & Institution Owner',
    initialPages: INITIAL_PLATFORM_SETTINGS.defaultOnboardingGrantPages,
    pricePerPageInr: INITIAL_PLATFORM_SETTINGS.defaultPricePerPageInr,
    allocationKind: 'ONBOARDING_GRANT',
    planName: 'Institutional Prepaid',
    reference: 'PROV-SNK-01',
    accountStatus: 'ACTIVE',
  },
  'SUPER_ADMIN',
  SUPER_ADMIN_USER_ACCOUNT.email
);

const sankalpInstitutionId = sankalpProvisioned.institutionId ?? 'inst-snk-01';
const sankalpDataset = sankalpProvisioned.dataset;
const sankalpAccount = sankalpProvisioned.account
  ? {
      ...sankalpProvisioned.account,
      id: 'acc-snk-owner-01',
      createdAt: '2026-12-17',
    }
  : null;
const sankalpAuditLog = sankalpProvisioned.auditLog
  ? {
      ...sankalpProvisioned.auditLog,
      id: 'sal-snk-init-01',
      timestamp: '2026-12-17 00:00',
    }
  : null;

export const INITIAL_INSTITUTIONS_DATA: Record<string, InstitutionDataset> = sankalpDataset
  ? { [sankalpInstitutionId]: sankalpDataset }
  : {};

export const INITIAL_PROVISIONED_ACCOUNTS: ProvisionedAccount[] = sankalpAccount
  ? [sankalpAccount]
  : [];

export const INITIAL_SUPER_ADMIN_AUDIT_LOGS: SuperAdminAuditLog[] = sankalpAuditLog
  ? [sankalpAuditLog]
  : [];

export function hasSankalpAcademy(datasets: Record<string, InstitutionDataset>): boolean {
  return Object.values(datasets).some(
    (d) =>
      d.institution.code.toUpperCase() === 'SNK-01' ||
      d.institution.name.trim().toLowerCase() === 'sankalp academy'
  );
}

export function mergeSankalpAcademySeed<
  T extends {
    datasets: Record<string, InstitutionDataset>;
    provisionedAccounts: ProvisionedAccount[];
    auditLogs: SuperAdminAuditLog[];
  },
>(state: T): T {
  if (!sankalpDataset || hasSankalpAcademy(state.datasets)) {
    return state;
  }

  const nextAccounts =
    sankalpAccount &&
    !state.provisionedAccounts.some(
      (a) =>
        a.institutionId === sankalpInstitutionId &&
        a.email.toLowerCase() === sankalpAccount.email.toLowerCase()
    )
      ? [sankalpAccount, ...state.provisionedAccounts]
      : state.provisionedAccounts;

  const nextAuditLogs =
    sankalpAuditLog && !state.auditLogs.some((l) => l.id === sankalpAuditLog.id)
      ? [sankalpAuditLog, ...state.auditLogs]
      : state.auditLogs;

  return {
    ...state,
    datasets: {
      ...state.datasets,
      [sankalpInstitutionId]: sankalpDataset,
    },
    provisionedAccounts: nextAccounts,
    auditLogs: nextAuditLogs,
  };
}

