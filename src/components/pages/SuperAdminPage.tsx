import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Coins,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Sliders,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AnswerSheetEvaluation,
  InstitutionAccountStatus,
  InstitutionDataset,
  InstitutionalFeature,
  PlatformSettings,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserAccount,
} from '../../types/domain';
import { ALL_INSTITUTIONAL_FEATURES, resolveAccountFeatures } from '../../utils/evaluationRules';
import {
  isSuperAdminRole,
  type ProvisionAccountInput,
  type ProvisionCreditsInput,
  type ProvisionInstitutionInput,
} from '../../utils/superAdminRules';
import {
  ConfirmDialog,
  EmptyState,
  PageHeader,
  SearchFilterBar,
  SectionCard,
  StatCard,
} from '../ui/SharedUI';
import {
  EditAccountFeaturesModal,
  ProvisionAccountModal,
  ProvisionCreditsModal,
  ProvisionInstitutionModal,
  ResetPasswordModal,
  ShareCredentialsModal,
  type SharedCredentialPayload,
} from '../superadmin/ProvisionModals';
import { SuperAdminPaperCheckSection } from '../superadmin/SuperAdminPaperCheckSection';
import { ApiKeysPanel } from '../settings/ApiKeysPanel';

type SuperAdminTab = 'institutions' | 'paper-check' | 'api-keys';

export function SuperAdminPage({
  user,
  datasets,
  provisionedAccounts,
  auditLogs,
  platformSettings,
  standalonePaperChecks,
  activeInstitutionId,
  onProvisionInstitution,
  onProvisionCredits,
  onSettlePendingOrder,
  onProvisionAccount,
  onToggleAccountStatus,
  onResetAccountPassword,
  onUpdateAccountFeatures,
  onToggleInstitutionStatus,
  onUpdatePlatformSettings,
  onOpenTenantDashboard,
  onStandalonePaperCheckCreated,
  onTenantPaperCheckCreated,
  onOpenTenantEvaluation,
}: {
  user: UserAccount;
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  standalonePaperChecks: AnswerSheetEvaluation[];
  activeInstitutionId: string | null;
  onProvisionInstitution: (
    input: ProvisionInstitutionInput
  ) => Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }>;
  onProvisionCredits: (
    institutionId: string,
    input: ProvisionCreditsInput
  ) => { ok: boolean; error?: string };
  onSettlePendingOrder: (
    institutionId: string,
    paymentId: string,
    approve: boolean
  ) => { ok: boolean; error?: string };
  onProvisionAccount: (
    input: ProvisionAccountInput
  ) => Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }>;
  onToggleAccountStatus: (accountId: string) => void;
  onResetAccountPassword: (
    account: ProvisionedAccount,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }>;
  onUpdateAccountFeatures: (
    account: ProvisionedAccount,
    features: InstitutionalFeature[]
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleInstitutionStatus: (institutionId: string, nextStatus: InstitutionAccountStatus) => void;
  onUpdatePlatformSettings: (next: PlatformSettings) => void;
  onOpenTenantDashboard: (institutionId: string) => void;
  onStandalonePaperCheckCreated: (evaluation: AnswerSheetEvaluation, firestoreSynced: boolean) => void;
  onTenantPaperCheckCreated: (
    institutionId: string,
    evaluation: AnswerSheetEvaluation,
    pagesUsed: number,
    firestoreSynced: boolean
  ) => void;
  onOpenTenantEvaluation: (institutionId: string, evaluationId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<SuperAdminTab>('institutions');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [ledgerInstitutionFilter, setLedgerInstitutionFilter] = useState<string>('ALL');

  // Modals
  const [provisionInstOpen, setProvisionInstOpen] = useState(false);
  const [provisionAccountOpen, setProvisionAccountOpen] = useState(false);
  const [creditModalInstId, setCreditModalInstId] = useState<string | null>(null);
  const [sharedCredentials, setSharedCredentials] = useState<SharedCredentialPayload | null>(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<ProvisionedAccount | null>(null);
  const [editFeaturesTarget, setEditFeaturesTarget] = useState<ProvisionedAccount | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    institutionId: string;
    name: string;
    nextStatus: InstitutionAccountStatus;
  } | null>(null);

  // Platform defaults form state
  const [defaultRate, setDefaultRate] = useState(String(platformSettings.defaultPricePerPageInr));
  const [defaultGrant, setDefaultGrant] = useState(
    String(platformSettings.defaultOnboardingGrantPages)
  );
  const [lowThreshold, setLowThreshold] = useState(
    String(platformSettings.lowCreditWarningThreshold)
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  const allDatasets = useMemo(() => Object.values(datasets), [datasets]);

  const metrics = useMemo(() => {
    const activeInstitutions = allDatasets.filter(
      (d) => (d.institution.accountStatus ?? 'ACTIVE') !== 'SUSPENDED'
    ).length;
    const totalRemainingPages = allDatasets.reduce((sum, d) => sum + d.wallet.pagesRemaining, 0);
    const totalPurchasedPages = allDatasets.reduce((sum, d) => sum + d.wallet.pagesPurchased, 0);
    const lowBalanceInstitutions = allDatasets.filter(
      (d) => d.wallet.pagesRemaining < platformSettings.lowCreditWarningThreshold
    ).length;
    const pendingOrders = allDatasets.flatMap((d) =>
      d.payments
        .filter((p) => p.status === 'PENDING_GATEWAY')
        .map((payment) => ({ institution: d.institution, wallet: d.wallet, payment }))
    );
    const pendingPages = pendingOrders.reduce((sum, o) => sum + o.payment.pagesPurchased, 0);
    return {
      activeInstitutions,
      totalRemainingPages,
      totalPurchasedPages,
      lowBalanceInstitutions,
      pendingOrders,
      pendingPages,
    };
  }, [allDatasets, platformSettings.lowCreditWarningThreshold]);

  const filteredDatasets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allDatasets;
    return allDatasets.filter(
      (d) =>
        d.institution.name.toLowerCase().includes(q) ||
        d.institution.code.toLowerCase().includes(q) ||
        d.institution.city.toLowerCase().includes(q) ||
        (d.institution.ownerEmail ?? '').toLowerCase().includes(q)
    );
  }, [allDatasets, searchQuery]);

  const unifiedCreditLedger = useMemo(() => {
    const rows = allDatasets.flatMap((d) =>
      d.creditTransactions.map((tx) => ({
        tx,
        institutionName: d.institution.name,
        institutionCode: d.institution.code,
      }))
    );
    const filtered =
      ledgerInstitutionFilter === 'ALL'
        ? rows
        : rows.filter((r) => r.tx.institutionId === ledgerInstitutionFilter);
    return filtered.sort((a, b) => b.tx.timestamp.localeCompare(a.tx.timestamp));
  }, [allDatasets, ledgerInstitutionFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.targetInstitutionName.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.reference.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  // Enforce RBAC guard cleanly after all hooks
  if (!isSuperAdminRole(user.role)) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Super Admin Console"
          description="Platform-level tenant provisioning, account lifecycle, and prepaid credit governance."
        />
        <SectionCard>
          <div className="py-12 px-6 text-center max-w-md mx-auto space-y-3">
            <div className="w-11 h-11 rounded-lg bg-[#FFF8F8] border border-[#D9534F]/30 text-[#D9534F] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#151B2B]">Platform Super Admin Access Required</h2>
            <p className="text-xs text-[#788391] leading-relaxed">
              Your active RBAC role (<strong className="text-[#151B2B]">{user.role.replace(/_/g, ' ')}</strong>) is scoped to institution operations only. Provisioning accounts and allocating prepaid credits requires the <strong className="text-[#151B2B]">Platform Super Admin</strong> role.
            </p>
          </div>
        </SectionCard>
      </div>
    );
  }

  const creditModalDataset = creditModalInstId ? datasets[creditModalInstId] ?? null : null;

  const handleSavePlatformDefaults = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Math.max(0.5, Math.min(1000, Number(defaultRate) || 4));
    const grant = Math.max(0, Math.min(100000, Math.round(Number(defaultGrant) || 1000)));
    const thresh = Math.max(100, Math.min(50000, Math.round(Number(lowThreshold) || 1500)));
    onUpdatePlatformSettings({
      defaultPricePerPageInr: rate,
      defaultOnboardingGrantPages: grant,
      lowCreditWarningThreshold: thresh,
    });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2500);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Super Admin Provisioning Console"
        description="Onboard educational institutions, provision owner and admin accounts, allocate prepaid evaluation credits, and verify pending billing orders."
        actions={
          <>
            <button
              type="button"
              onClick={() => setProvisionAccountOpen(true)}
              disabled={allDatasets.length === 0}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#20AFBC]" />
              <span>Provision User Account</span>
            </button>
            <button
              type="button"
              onClick={() => setProvisionInstOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Provision Institution Account</span>
            </button>
          </>
        }
      />

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Provisioned Institutions"
          value={allDatasets.length}
          delta={`${metrics.activeInstitutions} active`}
          deltaTone="positive"
          description="Isolated Firebase RTDB tenants"
          icon={<Building2 className="w-4 h-4" />}
        />
        <StatCard
          label="Provisioned Accounts"
          value={provisionedAccounts.length}
          delta={`${provisionedAccounts.filter((a) => a.status === 'ACTIVE').length} active`}
          deltaTone="neutral"
          description="Owners, admins, and coordinators"
          icon={<Users className="w-4 h-4" />}
        />
        <StatCard
          label="Total Credits Remaining"
          value={metrics.totalRemainingPages.toLocaleString()}
          delta={`${metrics.totalPurchasedPages.toLocaleString()} allocated`}
          description={
            metrics.lowBalanceInstitutions > 0
              ? `${metrics.lowBalanceInstitutions} tenant(s) below warning threshold`
              : 'All tenants above threshold'
          }
          icon={<Coins className="w-4 h-4" />}
          warning={metrics.lowBalanceInstitutions > 0}
        />
        <StatCard
          label="Pending Credit Orders"
          value={metrics.pendingOrders.length}
          delta={
            metrics.pendingPages > 0
              ? `${metrics.pendingPages.toLocaleString()} pages`
              : 'All settled'
          }
          deltaTone={metrics.pendingOrders.length > 0 ? 'warning' : 'positive'}
          description="Institution recharges awaiting approval"
          icon={<ShieldCheck className="w-4 h-4" />}
          warning={metrics.pendingOrders.length > 0}
        />
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Super Admin sections"
        className="flex items-center gap-1 border-b border-[#E7EDF1] overflow-x-auto"
      >
        {(
          [
            { id: 'institutions', label: 'Accounts & Institutions', count: allDatasets.length },
            {
              id: 'paper-check',
              label: 'Evaluations',
              count:
                standalonePaperChecks.length +
                allDatasets.reduce(
                  (sum, d) =>
                    sum +
                    d.evaluations.filter((ev) => Boolean(ev.evaluatedPdfDocId || ev.originalPdfDocId))
                      .length,
                  0
                ),
            },
            { id: 'api-keys', label: 'Client APIs' },
          ] as { id: SuperAdminTab; label: string; count?: number }[]
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                selected
                  ? 'border-[#20AFBC] text-[#151B2B]'
                  : 'border-transparent text-[#788391] hover:text-[#151B2B]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    selected ? 'text-[#20AFBC]' : 'text-[#788391]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ====================================================================
       * TAB 1: INSTITUTIONS & PROVISIONED ACCOUNTS
       * ================================================================== */}
      {activeTab === 'institutions' && (
        <div className="space-y-5">
          <SectionCard
            title="Provisioned Institution Tenants"
            subtitle="Each institution operates in an isolated tenant scope with its own prepaid page wallet and RBAC boundary."
            action={
              <div className="w-64">
                <SearchFilterBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search institutions or code..."
                />
              </div>
            }
            noPadding
          >
            {filteredDatasets.length === 0 ? (
              <EmptyState
                title={
                  allDatasets.length === 0
                    ? 'No institutions provisioned yet'
                    : 'No matching institutions found'
                }
                description={
                  allDatasets.length === 0
                    ? 'Provision your first educational institution account along with its primary owner and opening prepaid page credits.'
                    : 'Try adjusting your institution name, code, or city search query.'
                }
                icon={<Building2 className="w-5 h-5" />}
                action={
                  allDatasets.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setProvisionInstOpen(true)}
                      className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Provision First Institution</span>
                    </button>
                  ) : undefined
                }
              />
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                    <th className="py-2.5 px-5">Institution</th>
                    <th className="py-2.5 px-4">Primary Owner</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Rate</th>
                    <th className="py-2.5 px-4 text-right">Remaining Credits</th>
                    <th className="py-2.5 px-4 text-right">Consumed</th>
                    <th className="py-2.5 px-5 text-right">Provisioning Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EDF1]">
                  {filteredDatasets.map((d) => {
                    const status = d.institution.accountStatus ?? 'ACTIVE';
                    const isLow =
                      d.wallet.pagesRemaining < platformSettings.lowCreditWarningThreshold;
                    const primaryOwner = provisionedAccounts.find(
                      (a) => a.institutionId === d.institution.id && a.role === 'INSTITUTION_OWNER'
                    );
                    const ownerName = d.institution.ownerName || primaryOwner?.name || '—';
                    const ownerEmail = d.institution.ownerEmail || primaryOwner?.email || d.institution.email;

                    return (
                      <tr key={d.institution.id} className="hover:bg-[#F6F9FB]/60">
                        <td className="py-3.5 px-5 min-w-[240px]">
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded bg-[#151B2B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              {d.institution.initials}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#151B2B] leading-snug">
                                <span>{d.institution.name}</span>
                                {d.institution.id === activeInstitutionId && (
                                  <span className="ml-1.5 text-[10px] font-mono text-[#20AFBC] whitespace-nowrap">
                                    (Current)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#788391] font-mono">
                                {d.institution.code} · {d.institution.city}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[#151B2B]">{ownerName}</p>
                          <p className="text-[11px] text-[#788391]">{ownerEmail}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              status === 'ACTIVE'
                                ? 'text-[#16865B]'
                                : status === 'TRIAL'
                                ? 'text-[#20AFBC]'
                                : 'text-[#D9534F]'
                            }`}
                          >
                            {status === 'ACTIVE' && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {status === 'SUSPENDED' && <XCircle className="w-3.5 h-3.5" />}
                            <span>
                              {status === 'ACTIVE'
                                ? 'Active'
                                : status === 'TRIAL'
                                ? 'Trial'
                                : 'Suspended'}
                            </span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4B5565]">
                          ₹{d.wallet.pricePerPageInr.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <span
                            className={`font-semibold ${
                              isLow ? 'text-[#D99428]' : 'text-[#151B2B]'
                            }`}
                          >
                            {d.wallet.pagesRemaining.toLocaleString()}
                          </span>
                          {isLow && (
                            <span className="block text-[10px] text-[#D99428]">Low balance</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#788391]">
                          {d.wallet.pagesConsumed.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCreditModalInstId(d.institution.id)}
                              aria-label={`Provision credits for ${d.institution.name}`}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded transition-colors"
                            >
                              Provision Credits
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenTenantDashboard(d.institution.id)}
                              aria-label={`Open ${d.institution.name} dashboard`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded transition-colors"
                            >
                              <span>Open Tenant</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setStatusConfirmTarget({
                                  institutionId: d.institution.id,
                                  name: d.institution.name,
                                  nextStatus: status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
                                })
                              }
                              aria-label={`${status === 'SUSPENDED' ? 'Activate' : 'Suspend'} ${d.institution.name}`}
                              className={`text-xs font-semibold px-1.5 py-1 ${
                                status === 'SUSPENDED'
                                  ? 'text-[#16865B] hover:underline'
                                  : 'text-[#788391] hover:text-[#D9534F]'
                              }`}
                            >
                              {status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </SectionCard>

          {/* Provisioned User Accounts Directory */}
          <SectionCard
            title="Provisioned Institutional Accounts"
            subtitle="Verified institution owners, administrators, and examination coordinators provisioned by Platform Super Admin"
            action={
              <button
                type="button"
                onClick={() => setProvisionAccountOpen(true)}
                disabled={allDatasets.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#151B2B] bg-[#F6F9FB] border border-[#E7EDF1] hover:border-[#20AFBC] disabled:opacity-45 disabled:cursor-not-allowed rounded-md"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#20AFBC]" />
                <span>Add Account</span>
              </button>
            }
            noPadding
          >
            {provisionedAccounts.length === 0 ? (
              <EmptyState
                title="No institutional accounts provisioned yet"
                description="Primary owner accounts are created automatically when you provision an institution, and additional admins can be added here."
                icon={<Users className="w-5 h-5" />}
              />
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                    <th className="py-2.5 px-5">Account Holder</th>
                    <th className="py-2.5 px-4">Institution</th>
                    <th className="py-2.5 px-4">Assigned Role</th>
                    <th className="py-2.5 px-4">Features</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EDF1]">
                  {provisionedAccounts.map((acc) => {
                    const inst = datasets[acc.institutionId]?.institution;
                    const enabledFeatures = resolveAccountFeatures(acc.role, acc.features);
                    return (
                      <tr key={acc.id} className="hover:bg-[#F6F9FB]/60">
                        <td className="py-3 px-5">
                          <p className="font-semibold text-[#151B2B]">{acc.name}</p>
                          <p className="text-[11px] text-[#788391]">{acc.email}</p>
                        </td>
                        <td className="py-3 px-4 text-[#172033]">
                          {inst ? `${inst.name} (${inst.code})` : acc.institutionId}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#151B2B]">
                          {acc.role.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#4B5565]">
                          {enabledFeatures.length}/{ALL_INSTITUTIONAL_FEATURES.length} enabled
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              acc.status === 'ACTIVE'
                                ? 'text-[#16865B]'
                                : acc.status === 'SUSPENDED'
                                ? 'text-[#D9534F]'
                                : 'text-[#D99428]'
                            }`}
                          >
                            {acc.status === 'ACTIVE'
                              ? 'Active'
                              : acc.status === 'SUSPENDED'
                              ? 'Suspended'
                              : 'Invited'}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setEditFeaturesTarget(acc)}
                              aria-label={`Configure features for ${acc.name}`}
                              className="text-xs font-semibold text-[#151B2B] hover:text-[#20AFBC] inline-flex items-center gap-1"
                            >
                              <Sliders className="w-3 h-3 text-[#20AFBC]" />
                              <span>Features</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetPasswordTarget(acc)}
                              aria-label={`Reset password for ${acc.name}`}
                              className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleAccountStatus(acc.id)}
                              aria-label={`${acc.status === 'SUSPENDED' ? 'Restore' : 'Suspend'} account for ${acc.name}`}
                              className={`text-xs font-semibold ${
                                acc.status === 'SUSPENDED'
                                  ? 'text-[#16865B] hover:underline'
                                  : 'text-[#788391] hover:text-[#D9534F]'
                              }`}
                            >
                              {acc.status === 'SUSPENDED' ? 'Restore Access' : 'Suspend'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* ====================================================================
       * TAB 1.5: SUPER ADMIN PAPER CHECK (GEMINI PDF EVALUATION + REPORT)
       * ================================================================== */}
      {activeTab === 'paper-check' && (
        <SuperAdminPaperCheckSection
          datasets={datasets}
          standalonePaperChecks={standalonePaperChecks}
          onStandaloneCheckCreated={onStandalonePaperCheckCreated}
          onTenantEvaluationCreated={onTenantPaperCheckCreated}
          onOpenTenantEvaluation={onOpenTenantEvaluation}
        />
      )}

      {activeTab === 'api-keys' && <ApiKeysPanel />}

      {/* Modals */}
      <ProvisionInstitutionModal
        open={provisionInstOpen}
        platformSettings={platformSettings}
        onClose={() => setProvisionInstOpen(false)}
        onSubmit={async (input) => {
          const res = await onProvisionInstitution(input);
          if (res.ok && res.credentials) {
            setSharedCredentials(res.credentials);
          }
          return res;
        }}
      />

      <ProvisionCreditsModal
        open={Boolean(creditModalDataset)}
        dataset={creditModalDataset}
        onClose={() => setCreditModalInstId(null)}
        onSubmit={onProvisionCredits}
      />

      <ProvisionAccountModal
        open={provisionAccountOpen}
        datasets={datasets}
        defaultInstitutionId={activeInstitutionId ?? ''}
        onClose={() => setProvisionAccountOpen(false)}
        onSubmit={async (input) => {
          const res = await onProvisionAccount(input);
          if (res.ok && res.credentials) {
            setSharedCredentials(res.credentials);
          }
          return res;
        }}
      />

      <ResetPasswordModal
        account={resetPasswordTarget}
        institutionName={
          resetPasswordTarget
            ? datasets[resetPasswordTarget.institutionId]?.institution.name ??
              resetPasswordTarget.institutionId
            : ''
        }
        onClose={() => setResetPasswordTarget(null)}
        onSubmit={async (acc, newPassword) => {
          const res = await onResetAccountPassword(acc, newPassword);
          if (res.ok && res.credentials) {
            setSharedCredentials(res.credentials);
          }
          return res;
        }}
      />

      <EditAccountFeaturesModal
        account={editFeaturesTarget}
        institutionName={
          editFeaturesTarget
            ? datasets[editFeaturesTarget.institutionId]?.institution.name ??
              editFeaturesTarget.institutionId
            : ''
        }
        onClose={() => setEditFeaturesTarget(null)}
        onSubmit={onUpdateAccountFeatures}
      />

      <ShareCredentialsModal
        credentials={sharedCredentials}
        onClose={() => setSharedCredentials(null)}
      />

      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        title={
          statusConfirmTarget?.nextStatus === 'SUSPENDED'
            ? 'Suspend Institution Account'
            : 'Activate Institution Account'
        }
        description={
          statusConfirmTarget?.nextStatus === 'SUSPENDED'
            ? `Suspending "${statusConfirmTarget.name}" pauses new evaluation jobs for this tenant while preserving all existing records and remaining prepaid credits.`
            : `Restore active production access for "${statusConfirmTarget?.name}"?`
        }
        confirmLabel={
          statusConfirmTarget?.nextStatus === 'SUSPENDED' ? 'Suspend Account' : 'Restore Active'
        }
        tone={statusConfirmTarget?.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        onCancel={() => setStatusConfirmTarget(null)}
        onConfirm={() => {
          if (statusConfirmTarget) {
            onToggleInstitutionStatus(
              statusConfirmTarget.institutionId,
              statusConfirmTarget.nextStatus
            );
          }
          setStatusConfirmTarget(null);
        }}
      />
    </div>
  );
}
