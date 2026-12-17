import type {
  CreditTransaction,
  InstitutionAccountStatus,
  InstitutionDataset,
  InstitutionalFeature,
  PaymentRecord,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserRole,
} from '../types/domain';
import {
  ALL_INSTITUTIONAL_FEATURES,
  hasPermission,
  resolveAccountFeatures,
} from './evaluationRules.ts';

export interface ProvisionInstitutionInput {
  name: string;
  code: string;
  city: string;
  board: string;
  academicYear: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword?: string;
  ownerTitle: string;
  ownerFeatures?: InstitutionalFeature[];
  initialPages: number;
  pricePerPageInr: number;
  allocationKind: 'ALLOCATE_PAID' | 'ONBOARDING_GRANT';
  planName: string;
  reference: string;
  accountStatus: InstitutionAccountStatus;
}

export type CreditProvisionAction =
  | 'ALLOCATE_PAID'
  | 'ONBOARDING_GRANT'
  | 'DEBIT_ADJUSTMENT';

export interface ProvisionCreditsInput {
  action: CreditProvisionAction;
  pages: number;
  pricePerPageInr?: number;
  reference: string;
  reason: string;
  paymentMethod?: string;
}

export interface ProvisionAccountInput {
  institutionId: string;
  name: string;
  email: string;
  password?: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  title: string;
  features?: InstitutionalFeature[];
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_SINGLE_ALLOCATION_PAGES = 1_000_000;

function nowIsoStamp(): string {
  return new Date().toISOString().slice(0, 16).replace('T', ' ');
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeInitials(text: string): string {
  const words = text
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'LK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function makeSlugId(code: string): string {
  const clean = code
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `inst-${clean || Date.now().toString(36)}`;
}

export function isSuperAdminRole(role: UserRole): boolean {
  return hasPermission(role, 'manage_platform_super_admin');
}

export function validateInstitutionProvisionInput(
  datasets: Record<string, InstitutionDataset>,
  input: ProvisionInstitutionInput
): string | null {
  if (!input.name.trim() || input.name.trim().length < 3) {
    return 'Institution name must be at least 3 characters.';
  }
  const normalizedCode = input.code.trim().toUpperCase();
  if (!normalizedCode || normalizedCode.length < 3) {
    return 'Institution code must be at least 3 characters (e.g. HIS-BLR-01).';
  }
  const duplicateCode = Object.values(datasets).some(
    (d) => d.institution.code.toUpperCase() === normalizedCode
  );
  if (duplicateCode) {
    return `Institution code "${normalizedCode}" is already provisioned.`;
  }
  if (!input.city.trim()) {
    return 'City / location is required.';
  }
  if (!input.board.trim()) {
    return 'Curriculum or board is required.';
  }
  if (!input.ownerName.trim() || input.ownerName.trim().length < 2) {
    return 'Primary owner full name is required.';
  }
  if (!EMAIL_PATTERN.test(input.ownerEmail.trim())) {
    return 'Enter a valid primary owner email address.';
  }
  if (input.ownerPassword !== undefined && input.ownerPassword.length < 6) {
    return 'Primary owner login password must be at least 6 characters.';
  }
  if (input.email.trim() && !EMAIL_PATTERN.test(input.email.trim())) {
    return 'Enter a valid institution contact email address.';
  }
  if (!Number.isInteger(input.initialPages) || input.initialPages < 0 || input.initialPages > MAX_SINGLE_ALLOCATION_PAGES) {
    return `Initial page credits must be a whole number between 0 and ${MAX_SINGLE_ALLOCATION_PAGES.toLocaleString()}.`;
  }
  if (!Number.isFinite(input.pricePerPageInr) || input.pricePerPageInr <= 0 || input.pricePerPageInr > 1000) {
    return 'Rate per page (INR) must be greater than 0 and at most 1000.';
  }
  return null;
}

/**
 * Super Admin action: Provision a brand-new tenant-isolated institution dataset,
 * primary owner account, initial prepaid credit wallet, ledger entry, and audit log.
 */
export function provisionInstitutionAccount(
  datasets: Record<string, InstitutionDataset>,
  input: ProvisionInstitutionInput,
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  institutionId?: string;
  dataset?: InstitutionDataset;
  account?: ProvisionedAccount;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can provision institution accounts.' };
  }

  const validationError = validateInstitutionProvisionInput(datasets, input);
  if (validationError) {
    return { ok: false, error: validationError };
  }

  const stamp = nowIsoStamp();
  const dateStr = todayDate();
  const normalizedCode = input.code.trim().toUpperCase();
  let institutionId = makeSlugId(normalizedCode);
  if (datasets[institutionId]) {
    institutionId = `${institutionId}-${Date.now().toString().slice(-4)}`;
  }

  const initialPages = input.initialPages;
  const pricePerPageInr = Math.round(input.pricePerPageInr * 100) / 100;
  const reference =
    input.reference.trim() || `PROV-${normalizedCode}-${Date.now().toString().slice(-4)}`;

  const creditTransactions: CreditTransaction[] = [];
  const payments: PaymentRecord[] = [];

  if (initialPages > 0) {
    const isPaid = input.allocationKind === 'ALLOCATE_PAID';
    creditTransactions.push({
      id: `tx-prov-${Date.now()}`,
      institutionId,
      timestamp: stamp,
      type: isPaid ? 'PURCHASE' : 'SUPER_ADMIN_GRANT',
      pages: initialPages,
      balanceAfter: initialPages,
      reference,
      description: isPaid
        ? `Initial prepaid allocation by Super Admin (${initialPages.toLocaleString()} pages)`
        : `Onboarding credit grant provisioned by Super Admin (${initialPages.toLocaleString()} pages)`,
      status: 'POSTED',
    });

    if (isPaid) {
      const subtotalInr = Math.round(initialPages * pricePerPageInr);
      const gstInr = Math.round(subtotalInr * 0.18);
      payments.push({
        id: `pay-prov-${Date.now()}`,
        institutionId,
        invoiceNumber: reference,
        date: dateStr,
        pagesPurchased: initialPages,
        amountInr: subtotalInr,
        gstInr,
        totalInr: subtotalInr + gstInr,
        method: 'Super Admin Enterprise PO / Bank Settlement',
        status: 'PAID',
      });
    }
  }

  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const ownerName = input.ownerName.trim();
  const ownerTitle = input.ownerTitle.trim() || 'Institution Owner';

  const ownerTeacherId = `tch-owner-${Date.now().toString().slice(-5)}`;
  const institutionName = input.name.trim();

  const dataset: InstitutionDataset = {
    institution: {
      id: institutionId,
      name: institutionName,
      code: normalizedCode,
      city: input.city.trim(),
      board: input.board.trim(),
      academicYear: input.academicYear.trim() || '2026–2027',
      email: input.email.trim() || ownerEmail,
      phone: input.phone.trim(),
      gstin: input.gstin.trim().toUpperCase(),
      address: input.address.trim() || input.city.trim(),
      accentColor: '#20AFBC',
      autoFlagConfidenceThreshold: 0.85,
      requireDualApprovalAboveMarks: true,
      initials: makeInitials(institutionName),
      accountStatus: input.accountStatus,
      planName: input.planName.trim() || 'Institutional Prepaid',
      createdAt: dateStr,
      ownerName,
      ownerEmail,
    },
    teachers: [
      {
        id: ownerTeacherId,
        institutionId,
        name: ownerName,
        email: ownerEmail,
        department: 'Administration',
        subjectIds: [],
        classIds: [],
        batchIds: [],
        papersEvaluated: 0,
        pagesEvaluated: 0,
        pendingReviews: 0,
        avgReviewMinutes: 0,
        lastActive: 'Provisioned just now',
        active: true,
        role: 'INSTITUTION_ADMIN',
        initials: makeInitials(ownerName),
      },
    ],
    students: [],
    classes: [],
    batches: [],
    subjects: [],
    questionPapers: [],
    markingSchemes: [],
    examinations: [],
    evaluations: [],
    activity7d: [],
    activity30d: [],
    activity90d: [],
    wallet: {
      institutionId,
      pagesPurchased: initialPages,
      pagesConsumed: 0,
      pagesReserved: 0,
      pagesRemaining: initialPages,
      currentMonthUsage: 0,
      pricePerPageInr,
      chargedPageIds: [],
    },
    creditTransactions,
    payments,
    apiKeys: [],
  };

  const account: ProvisionedAccount = {
    id: `acc-${Date.now()}`,
    institutionId,
    name: ownerName,
    email: ownerEmail,
    role: 'INSTITUTION_OWNER',
    title: ownerTitle,
    status: 'ACTIVE',
    createdAt: dateStr,
    provisionedBy: actorEmail,
    features: resolveAccountFeatures('INSTITUTION_OWNER', input.ownerFeatures),
  };

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: stamp,
    actorEmail,
    actorRole,
    action: 'INSTITUTION_PROVISIONED',
    targetInstitutionId: institutionId,
    targetInstitutionName: institutionName,
    summary: `Provisioned institution "${institutionName}" (${normalizedCode}) with owner ${ownerEmail} and ${initialPages.toLocaleString()} initial page credits at ₹${pricePerPageInr.toFixed(2)}/page.`,
    reference,
    pagesDelta: initialPages,
  };

  return {
    ok: true,
    institutionId,
    dataset,
    account,
    auditLog,
  };
}

/**
 * Super Admin action: Provision paid credits, onboarding grants, or debit adjustments
 * for an existing institution. Strictly enforces role, bounds, and non-negative balance.
 */
export function provisionInstitutionCredits(
  dataset: InstitutionDataset,
  input: ProvisionCreditsInput,
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  dataset?: InstitutionDataset;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can provision or adjust credits.' };
  }
  if (!Number.isInteger(input.pages) || input.pages <= 0 || input.pages > MAX_SINGLE_ALLOCATION_PAGES) {
    return {
      ok: false,
      error: `Page count must be a positive whole number up to ${MAX_SINGLE_ALLOCATION_PAGES.toLocaleString()}.`,
    };
  }
  if (!input.reason.trim() || input.reason.trim().length < 4) {
    return { ok: false, error: 'Provide an audit reason (at least 4 characters).' };
  }

  const nextRate =
    input.pricePerPageInr !== undefined
      ? Math.round(input.pricePerPageInr * 100) / 100
      : dataset.wallet.pricePerPageInr;

  if (!Number.isFinite(nextRate) || nextRate <= 0 || nextRate > 1000) {
    return { ok: false, error: 'Price per page must be greater than 0 and at most 1000 INR.' };
  }

  const isDebit = input.action === 'DEBIT_ADJUSTMENT';
  if (isDebit && input.pages > dataset.wallet.pagesRemaining) {
    return {
      ok: false,
      error: `Cannot debit ${input.pages.toLocaleString()} pages: only ${dataset.wallet.pagesRemaining.toLocaleString()} pages remain available.`,
    };
  }

  const stamp = nowIsoStamp();
  const dateStr = todayDate();
  const delta = isDebit ? -input.pages : input.pages;
  const nextRemaining = dataset.wallet.pagesRemaining + delta;
  const nextPurchased = isDebit
    ? Math.max(dataset.wallet.pagesConsumed, dataset.wallet.pagesPurchased - input.pages)
    : dataset.wallet.pagesPurchased + input.pages;

  const reference =
    input.reference.trim() ||
    `${isDebit ? 'ADJ' : input.action === 'ONBOARDING_GRANT' ? 'GRT' : 'PO'}-LKV-${Date.now().toString().slice(-6)}`;

  const txType: CreditTransaction['type'] = isDebit
    ? 'ADJUSTMENT'
    : input.action === 'ONBOARDING_GRANT'
    ? 'SUPER_ADMIN_GRANT'
    : 'PURCHASE';

  const transaction: CreditTransaction = {
    id: `tx-sa-${Date.now()}`,
    institutionId: dataset.institution.id,
    timestamp: stamp,
    type: txType,
    pages: delta,
    balanceAfter: nextRemaining,
    reference,
    description: `${input.reason.trim()} (Super Admin: ${actorEmail})`,
    status: 'POSTED',
  };

  let nextPayments = dataset.payments;
  if (input.action === 'ALLOCATE_PAID') {
    const subtotalInr = Math.round(input.pages * nextRate);
    const gstInr = Math.round(subtotalInr * 0.18);
    const paymentRecord: PaymentRecord = {
      id: `pay-sa-${Date.now()}`,
      institutionId: dataset.institution.id,
      invoiceNumber: reference,
      date: dateStr,
      pagesPurchased: input.pages,
      amountInr: subtotalInr,
      gstInr,
      totalInr: subtotalInr + gstInr,
      method: input.paymentMethod?.trim() || 'Super Admin Enterprise PO / Bank Transfer',
      status: 'PAID',
    };
    nextPayments = [paymentRecord, ...dataset.payments];
  }

  const nextDataset: InstitutionDataset = {
    ...dataset,
    wallet: {
      ...dataset.wallet,
      pagesPurchased: nextPurchased,
      pagesRemaining: nextRemaining,
      pricePerPageInr: nextRate,
    },
    creditTransactions: [transaction, ...dataset.creditTransactions],
    payments: nextPayments,
  };

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: stamp,
    actorEmail,
    actorRole,
    action: isDebit ? 'CREDITS_ADJUSTED' : 'CREDITS_ALLOCATED',
    targetInstitutionId: dataset.institution.id,
    targetInstitutionName: dataset.institution.name,
    summary: isDebit
      ? `Debited ${input.pages.toLocaleString()} page credits (${input.reason.trim()}). New balance: ${nextRemaining.toLocaleString()}.`
      : `Provisioned +${input.pages.toLocaleString()} page credits (${input.action === 'ONBOARDING_GRANT' ? 'Grant' : 'Paid Allocation'} — ${input.reason.trim()}). New balance: ${nextRemaining.toLocaleString()}.`,
    reference,
    pagesDelta: delta,
  };

  return { ok: true, dataset: nextDataset, auditLog };
}

/**
 * Super Admin action: Approve or reject a pending institution recharge order.
 * Strictly idempotent: only PENDING_GATEWAY payments can be settled.
 */
export function settlePendingRechargeOrder(
  dataset: InstitutionDataset,
  paymentId: string,
  approve: boolean,
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  dataset?: InstitutionDataset;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can settle recharge orders.' };
  }

  const targetPayment = dataset.payments.find((p) => p.id === paymentId);
  if (!targetPayment) {
    return { ok: false, error: 'Recharge order not found.' };
  }
  if (targetPayment.status !== 'PENDING_GATEWAY') {
    return { ok: false, error: `Order ${targetPayment.invoiceNumber} has already been processed (${targetPayment.status}).` };
  }

  const stamp = nowIsoStamp();
  const pages = targetPayment.pagesPurchased;
  const nextRemaining = approve
    ? dataset.wallet.pagesRemaining + pages
    : dataset.wallet.pagesRemaining;
  const nextPurchased = approve
    ? dataset.wallet.pagesPurchased + pages
    : dataset.wallet.pagesPurchased;

  const nextPayments: PaymentRecord[] = dataset.payments.map((p) =>
    p.id === paymentId
      ? {
          ...p,
          status: approve ? 'PAID' : 'REJECTED',
          method: approve
            ? `Verified & Settled by Super Admin (${actorEmail})`
            : `Rejected by Super Admin (${actorEmail})`,
        }
      : p
  );

  let matchedPendingTx = false;
  const nextTransactions: CreditTransaction[] = dataset.creditTransactions.map((tx) => {
    if (tx.reference === targetPayment.invoiceNumber && tx.status === 'PENDING_VERIFICATION') {
      matchedPendingTx = true;
      return {
        ...tx,
        balanceAfter: nextRemaining,
        status: approve ? 'POSTED' : 'REJECTED',
        description: approve
          ? `Recharge verified & credited by Super Admin (${pages.toLocaleString()} pages)`
          : `Recharge order rejected by Super Admin (${actorEmail})`,
      };
    }
    return tx;
  });

  if (!matchedPendingTx && approve) {
    nextTransactions.unshift({
      id: `tx-settle-${Date.now()}`,
      institutionId: dataset.institution.id,
      timestamp: stamp,
      type: 'PURCHASE',
      pages,
      balanceAfter: nextRemaining,
      reference: targetPayment.invoiceNumber,
      description: `Recharge verified & credited by Super Admin (${pages.toLocaleString()} pages)`,
      status: 'POSTED',
    });
  }

  const nextDataset: InstitutionDataset = {
    ...dataset,
    wallet: {
      ...dataset.wallet,
      pagesPurchased: nextPurchased,
      pagesRemaining: nextRemaining,
    },
    payments: nextPayments,
    creditTransactions: nextTransactions,
  };

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: stamp,
    actorEmail,
    actorRole,
    action: approve ? 'RECHARGE_ORDER_APPROVED' : 'RECHARGE_ORDER_REJECTED',
    targetInstitutionId: dataset.institution.id,
    targetInstitutionName: dataset.institution.name,
    summary: approve
      ? `Approved pending recharge order ${targetPayment.invoiceNumber} (+${pages.toLocaleString()} pages, ₹${targetPayment.totalInr.toLocaleString()}). New balance: ${nextRemaining.toLocaleString()}.`
      : `Rejected pending recharge order ${targetPayment.invoiceNumber} (${pages.toLocaleString()} pages). Balance unchanged.`,
    reference: targetPayment.invoiceNumber,
    pagesDelta: approve ? pages : 0,
  };

  return { ok: true, dataset: nextDataset, auditLog };
}

/**
 * Super Admin action: Provision an additional user account (Owner/Admin/Coordinator/Teacher)
 * scoped to a specific institution.
 */
export function provisionUserAccountForInstitution(
  accounts: ProvisionedAccount[],
  datasets: Record<string, InstitutionDataset>,
  input: ProvisionAccountInput,
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  account?: ProvisionedAccount;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can provision user accounts.' };
  }
  const targetDataset = datasets[input.institutionId];
  if (!targetDataset) {
    return { ok: false, error: 'Selected institution does not exist.' };
  }
  if (!input.name.trim() || input.name.trim().length < 2) {
    return { ok: false, error: 'Account holder full name is required.' };
  }
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (input.password !== undefined && input.password.length < 6) {
    return { ok: false, error: 'Account login password must be at least 6 characters.' };
  }
  const duplicate = accounts.some(
    (a) => a.institutionId === input.institutionId && a.email.toLowerCase() === normalizedEmail
  );
  if (duplicate) {
    return {
      ok: false,
      error: `An account with email "${normalizedEmail}" is already provisioned for ${targetDataset.institution.name}.`,
    };
  }

  const stamp = nowIsoStamp();
  const dateStr = todayDate();
  const account: ProvisionedAccount = {
    id: `acc-${Date.now()}`,
    institutionId: input.institutionId,
    name: input.name.trim(),
    email: normalizedEmail,
    role: input.role,
    title: input.title.trim() || input.role.replace(/_/g, ' '),
    status: 'ACTIVE',
    createdAt: dateStr,
    provisionedBy: actorEmail,
    features: resolveAccountFeatures(input.role, input.features),
  };

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: stamp,
    actorEmail,
    actorRole,
    action: 'ACCOUNT_PROVISIONED',
    targetInstitutionId: targetDataset.institution.id,
    targetInstitutionName: targetDataset.institution.name,
    summary: `Provisioned ${input.role.replace(/_/g, ' ')} account for ${account.name} (${account.email}).`,
    reference: account.id.toUpperCase(),
  };

  return { ok: true, account, auditLog };
}

/**
 * Super Admin action: Update enabled feature toggles on a provisioned institutional account.
 */
export function updateProvisionedAccountFeatures(
  accounts: ProvisionedAccount[],
  datasets: Record<string, InstitutionDataset>,
  accountId: string,
  features: InstitutionalFeature[],
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  accounts?: ProvisionedAccount[];
  updatedAccount?: ProvisionedAccount;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can configure account features.' };
  }
  const target = accounts.find((a) => a.id === accountId);
  if (!target) {
    return { ok: false, error: 'Provisioned account not found.' };
  }
  const cleanFeatures = Array.from(
    new Set(
      (features ?? []).filter((f): f is InstitutionalFeature =>
        ALL_INSTITUTIONAL_FEATURES.includes(f)
      )
    )
  );
  if (cleanFeatures.length === 0) {
    return { ok: false, error: 'Enable at least one feature for the account.' };
  }

  const updatedAccount: ProvisionedAccount = {
    ...target,
    features: cleanFeatures,
  };
  const nextAccounts = accounts.map((a) => (a.id === accountId ? updatedAccount : a));
  const instName = datasets[target.institutionId]?.institution.name ?? target.institutionId;

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: nowIsoStamp(),
    actorEmail,
    actorRole,
    action: 'ACCOUNT_FEATURES_UPDATED',
    targetInstitutionId: target.institutionId,
    targetInstitutionName: instName,
    summary: `Updated enabled features (${cleanFeatures.length}) for ${target.name} (${target.email}).`,
    reference: target.id.toUpperCase(),
  };

  return { ok: true, accounts: nextAccounts, updatedAccount, auditLog };
}

/**
 * Super Admin action: Activate or suspend an institution tenant account.
 */
export function updateInstitutionAccountStatus(
  dataset: InstitutionDataset,
  nextStatus: InstitutionAccountStatus,
  actorRole: UserRole,
  actorEmail: string
): {
  ok: boolean;
  error?: string;
  dataset?: InstitutionDataset;
  auditLog?: SuperAdminAuditLog;
} {
  if (!isSuperAdminRole(actorRole)) {
    return { ok: false, error: 'Only a Platform Super Admin can change institution account status.' };
  }

  const stamp = nowIsoStamp();
  const nextDataset: InstitutionDataset = {
    ...dataset,
    institution: {
      ...dataset.institution,
      accountStatus: nextStatus,
    },
  };

  const auditLog: SuperAdminAuditLog = {
    id: `sal-${Date.now()}`,
    timestamp: stamp,
    actorEmail,
    actorRole,
    action: 'INSTITUTION_STATUS_CHANGED',
    targetInstitutionId: dataset.institution.id,
    targetInstitutionName: dataset.institution.name,
    summary: `Changed institution account status to ${nextStatus}.`,
    reference: dataset.institution.code,
  };

  return { ok: true, dataset: nextDataset, auditLog };
}
