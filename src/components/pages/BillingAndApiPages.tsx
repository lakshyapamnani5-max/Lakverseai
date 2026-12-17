import React, { useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  CreditCard,
  Download,
  KeyRound,
  Plus,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { ApiKeyRecord, InstitutionDataset, PaymentRecord, UserRole } from '../../types/domain';
import { billingService } from '../../services/platformServices';
import {
  ConfirmDialog,
  ModalDialog,
  PageHeader,
  SectionCard,
  StatCard,
} from '../ui/SharedUI';

/* ============================================================================
 * BILLING & CREDITS MODULE
 * ========================================================================== */
const RECHARGE_PACKS = [1000, 2500, 5000, 10000, 25000];

export function BillingPage({
  dataset,
  userRole,
  onCreateRechargeIntent,
  onOpenSuperAdmin,
}: {
  dataset: InstitutionDataset;
  userRole?: UserRole;
  onCreateRechargeIntent: (pagesRequested: number, reason?: string) => Promise<void> | void;
  onOpenSuperAdmin?: () => void;
}) {
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [selectedPack, setSelectedPack] = useState(2500);
  const [customPages, setCustomPages] = useState('2500');
  const [requestReason, setRequestReason] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [invoiceModal, setInvoiceModal] = useState<PaymentRecord | null>(null);

  const wallet = dataset.wallet;
  const parsedRequested = Math.max(100, Math.round(Number(customPages) || selectedPack));
  const pendingRequests = dataset.payments.filter((p) => p.status === 'PENDING_GATEWAY');
  const previewIntent = billingService.createServerRechargeIntent(
    dataset.institution.id,
    parsedRequested,
    wallet.pricePerPageInr,
    wallet.pagesRemaining
  );

  const handleDownloadInvoice = (payment: PaymentRecord) => {
    setInvoiceModal(payment);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing & Credits"
        description="Prepaid evaluation page balance, usage ledger, GST invoices, and credit requests to Platform Super Admin."
        actions={
          <>
            {userRole === 'SUPER_ADMIN' && onOpenSuperAdmin && (
              <button
                type="button"
                onClick={onOpenSuperAdmin}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#20AFBC]" />
                <span>Super Admin Credit Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCustomPages(String(selectedPack));
                setRequestReason('');
                setRechargeOpen(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ask for Credits</span>
            </button>
          </>
        }
      />

      {/* Balance KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Pages Remaining"
          value={wallet.pagesRemaining.toLocaleString()}
          delta={`${wallet.pagesReserved} reserved`}
          description={`Rate: ₹${wallet.pricePerPageInr.toFixed(2)} / page (configurable)`}
          icon={<Coins className="w-4 h-4" />}
        />
        <StatCard
          label="Total Purchased"
          value={wallet.pagesPurchased.toLocaleString()}
          description="Lifetime prepaid pages"
          icon={<CreditCard className="w-4 h-4" />}
        />
        <StatCard
          label="Total Consumed"
          value={wallet.pagesConsumed.toLocaleString()}
          description="Successfully evaluated pages only"
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <StatCard
          label="Current Month Usage"
          value={wallet.currentMonthUsage.toLocaleString()}
          description="December 2026 settled pages"
          icon={<ShieldCheck className="w-4 h-4" />}
        />
      </div>

      {/* Pending Credit Requests Banner */}
      {pendingRequests.length > 0 && (
        <div className="bg-[#FFFBEB] border border-[#D99428]/40 rounded-lg px-5 py-3.5 text-xs text-[#151B2B] flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong className="text-[#92400E]">
              {pendingRequests.length} Credit Request{pendingRequests.length > 1 ? 's' : ''} Pending Super Admin Approval
            </strong>
            <span className="text-[#788391] ml-2">
              Latest: {pendingRequests[0].invoiceNumber} for +
              {pendingRequests[0].pagesPurchased.toLocaleString()} pages
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#D99428]">
            Awaiting Super Admin approval
          </span>
        </div>
      )}

      {/* Billing Safeguards Strip */}
      <div className="bg-white border border-[#E7EDF1] rounded-lg px-5 py-3.5 text-xs text-[#4B5565] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-[#151B2B]">Credit Policy:</strong> Credits are reserved prior to OCR, charged once per evaluated page, and automatically released if processing fails. Additional credits are allocated by Platform Super Admin.
        </span>
        <span className="font-mono text-[11px] text-[#788391]">
          GSTIN: {dataset.institution.gstin || 'Not configured'}
        </span>
      </div>

      {/* Auditable Credit Transaction Ledger */}
      <SectionCard
        title="Credit Transaction Ledger"
        subtitle="Immutable institution audit trail for reservations, page settlements, releases, and recharges"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Timestamp</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Reference</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4 text-right">Pages</th>
                <th className="py-2.5 px-4 text-right">Balance After</th>
                <th className="py-2.5 px-5 text-right">Ledger Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1]">
              {dataset.creditTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#788391]">
                    No credit transactions recorded yet.
                  </td>
                </tr>
              ) : (
                dataset.creditTransactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-[#F6F9FB]/60">
                  <td className="py-3 px-5 font-mono tabular-nums text-[#788391] whitespace-nowrap">
                    {tx.timestamp}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#151B2B]">{tx.type}</td>
                  <td className="py-3 px-4 font-mono text-[#4B5565]">{tx.reference}</td>
                  <td className="py-3 px-4 text-[#172033]">{tx.description}</td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                      tx.pages >= 0 ? 'text-[#16865B]' : 'text-[#151B2B]'
                    }`}
                  >
                    {tx.pages >= 0 ? `+${tx.pages.toLocaleString()}` : tx.pages.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#172033]">
                    {tx.balanceAfter.toLocaleString()}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <span
                      className={
                        tx.status === 'POSTED'
                          ? 'text-[#16865B] font-semibold'
                          : tx.status === 'REJECTED'
                          ? 'text-[#D9534F] font-semibold'
                          : 'text-[#D99428] font-semibold'
                      }
                    >
                      {tx.status === 'POSTED'
                        ? 'Posted'
                        : tx.status === 'REJECTED'
                        ? 'Rejected'
                        : 'Awaiting Super Admin / webhook'}
                    </span>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Payment History & GST Invoices */}
      <SectionCard
        title="Payment History & GST Invoices"
        subtitle={`Billing entity: ${dataset.institution.name} · ${dataset.institution.address}`}
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Invoice No.</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-right">Pages</th>
                <th className="py-2.5 px-4 text-right">Subtotal</th>
                <th className="py-2.5 px-4 text-right">GST (18%)</th>
                <th className="py-2.5 px-4 text-right">Total (INR)</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1]">
              {dataset.payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#788391]">
                    No payments or GST invoices recorded yet.
                  </td>
                </tr>
              ) : (
                dataset.payments.map((p) => (
                <tr key={p.id} className="hover:bg-[#F6F9FB]/60">
                  <td className="py-3 px-5 font-mono font-semibold text-[#151B2B]">
                    {p.invoiceNumber}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#788391]">{p.date}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {p.pagesPurchased.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    ₹{p.amountInr.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#788391]">
                    ₹{p.gstInr.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#151B2B]">
                    ₹{p.totalInr.toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        p.status === 'PAID'
                          ? 'text-[#16865B] font-semibold'
                          : p.status === 'REJECTED'
                          ? 'text-[#D9534F] font-semibold'
                          : 'text-[#D99428] font-semibold'
                      }
                    >
                      {p.status === 'PAID'
                        ? 'Paid'
                        : p.status === 'REJECTED'
                        ? 'Rejected'
                        : 'Pending Verification'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => handleDownloadInvoice(p)}
                      className="inline-flex items-center gap-1 font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>View GST Invoice</span>
                    </button>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Ask Super Admin for Credits Modal */}
      <ModalDialog
        open={rechargeOpen}
        title="Ask Super Admin for Credits"
        subtitle="Request additional prepaid evaluation pages. Super Admin will review and credit your institution wallet."
        onClose={() => setRechargeOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {RECHARGE_PACKS.map((pack) => (
              <button
                key={pack}
                type="button"
                onClick={() => {
                  setSelectedPack(pack);
                  setCustomPages(String(pack));
                }}
                className={`p-2.5 rounded-md border text-left transition-colors ${
                  parsedRequested === pack
                    ? 'border-[#20AFBC] bg-[#20AFBC]/10 text-[#151B2B]'
                    : 'border-[#E7EDF1] bg-white text-[#4B5565] hover:border-[#B5C3CD]'
                }`}
              >
                <p className="text-sm font-bold font-mono tabular-nums">
                  {pack.toLocaleString()}
                </p>
                <p className="text-[11px] text-[#788391]">pages</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-pages-input" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Pages Needed *
              </label>
              <input
                id="req-pages-input"
                type="number"
                min={100}
                max={1000000}
                step={100}
                value={customPages}
                onChange={(e) => setCustomPages(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="req-reason-input" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Note to Super Admin (Optional)
              </label>
              <input
                id="req-reason-input"
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="e.g. Term II board mock exams"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
          </div>

          <div className="p-4 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#788391]">
                Requested Subtotal ({parsedRequested.toLocaleString()} × ₹{wallet.pricePerPageInr.toFixed(2)})
              </span>
              <span className="font-mono tabular-nums font-semibold">
                ₹{previewIntent.subtotalInr.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#788391]">GST (18% IGST/CGST+SGST)</span>
              <span className="font-mono tabular-nums">
                ₹{previewIntent.gstInr.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#E7EDF1] text-sm font-bold text-[#151B2B]">
              <span>Estimated Total</span>
              <span className="font-mono tabular-nums">
                ₹{previewIntent.totalInr.toLocaleString()}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-[#788391]">
            Submitting sends a request directly to the Super Admin Console. Credits are added to your wallet once approved.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submittingRequest}
              onClick={() => setRechargeOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submittingRequest}
              onClick={async () => {
                setSubmittingRequest(true);
                try {
                  await onCreateRechargeIntent(parsedRequested, requestReason.trim() || undefined);
                  setRechargeOpen(false);
                } finally {
                  setSubmittingRequest(false);
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md"
            >
              {submittingRequest ? 'Sending Request...' : 'Send Credit Request'}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* GST Invoice Preview Modal */}
      <ModalDialog
        open={Boolean(invoiceModal)}
        title={invoiceModal ? `GST Tax Invoice — ${invoiceModal.invoiceNumber}` : 'Invoice'}
        onClose={() => setInvoiceModal(null)}
      >
        {invoiceModal && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between border-b border-[#E7EDF1] pb-3">
              <div>
                <p className="font-bold text-[#151B2B]">Lakverse.ai Technologies Pvt. Ltd.</p>
                <p className="text-[#788391]">SAC Code: 998314 · SaaS Evaluation Credits</p>
              </div>
              <div className="text-right font-mono">
                <p className="font-semibold text-[#151B2B]">{invoiceModal.invoiceNumber}</p>
                <p className="text-[#788391]">Date: {invoiceModal.date}</p>
              </div>
            </div>
            <div>
              <p className="text-[#788391]">Billed To:</p>
              <p className="font-semibold text-[#151B2B] mt-0.5">{dataset.institution.name}</p>
              <p className="text-[#4B5565]">{dataset.institution.address}</p>
              <p className="font-mono text-[#788391] mt-0.5">GSTIN: {dataset.institution.gstin}</p>
            </div>
            <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1.5 font-mono">
              <div className="flex justify-between">
                <span>Prepaid Pages ({invoiceModal.pagesPurchased.toLocaleString()})</span>
                <span>₹{invoiceModal.amountInr.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-[#788391]">
                <span>GST (18%)</span>
                <span>₹{invoiceModal.gstInr.toLocaleString()}</span>
              </div>
              <div className="flex justify-between font-bold text-[#151B2B] pt-1.5 border-t border-[#E7EDF1]">
                <span>Total Invoice Value</span>
                <span>₹{invoiceModal.totalInr.toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * API ACCESS MODULE
 * ========================================================================== */
export function ApiAccessPage({
  dataset,
  onCreateApiKey,
  onRevokeApiKey,
}: {
  dataset: InstitutionDataset;
  onCreateApiKey: (name: string, scopes: string[]) => { record: ApiKeyRecord; rawSecretOnce: string };
  onRevokeApiKey: (keyId: string) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['examinations:read', 'results:read']);
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyRecord | null>(null);

  const totalRequests = dataset.apiKeys.reduce((s, k) => s + k.requests30d, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    const { rawSecretOnce } = onCreateApiKey(keyName.trim(), scopes);
    setNewlyCreatedSecret(rawSecretOnce);
    setKeyName('');
    setCreateOpen(false);
  };

  const copySecret = () => {
    if (!newlyCreatedSecret) return;
    navigator.clipboard?.writeText(newlyCreatedSecret).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="API Access"
        description="Manage institutional API keys for Student Information System (SIS) sync, scanner ingestion bridges, and result webhooks."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create API Key</span>
          </button>
        }
      />

      {/* One-time Secret Key Display Banner */}
      {newlyCreatedSecret && (
        <div className="p-4 bg-[#FFFDF7] border border-[#D99428]/60 rounded-lg space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#151B2B]">
              Copy your new API secret now — it will never be displayed again
            </p>
            <button
              type="button"
              onClick={() => setNewlyCreatedSecret(null)}
              className="text-xs text-[#788391] hover:text-[#151B2B]"
            >
              Dismiss
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 bg-white border border-[#E7EDF1] rounded font-mono text-xs text-[#151B2B] select-all overflow-x-auto">
              {newlyCreatedSecret}
            </code>
            <button
              type="button"
              onClick={copySecret}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-[#151B2B] rounded-md shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#20AFBC]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Request Stats Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Active API Keys"
          value={dataset.apiKeys.filter((k) => k.status === 'ACTIVE').length}
          description="Scoped to this institution"
          icon={<KeyRound className="w-4 h-4" />}
        />
        <StatCard
          label="Requests (30 days)"
          value={totalRequests.toLocaleString()}
          description="Authenticated REST calls"
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <StatCard
          label="Backend Status"
          value="Interface Ready"
          description="FastAPI gateway integration layer"
          icon={<ShieldCheck className="w-4 h-4" />}
        />
      </div>

      {/* Keys Table */}
      <SectionCard
        title="Institutional API Keys"
        subtitle="Full secrets are hashed and never shown again after initial creation"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Key Name</th>
                <th className="py-2.5 px-4">Masked Key</th>
                <th className="py-2.5 px-4">Scopes</th>
                <th className="py-2.5 px-4 text-right">30d Requests</th>
                <th className="py-2.5 px-4">Last Used</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1]">
              {dataset.apiKeys.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-[#788391]">
                    No API keys generated yet. Create a key to integrate your scanner or SIS.
                  </td>
                </tr>
              ) : (
                dataset.apiKeys.map((k) => (
                <tr key={k.id}>
                  <td className="py-3 px-5 font-semibold text-[#151B2B]">{k.name}</td>
                  <td className="py-3 px-4 font-mono text-[#4B5565]">{k.prefix}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#788391]">
                    {k.scopes.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {k.requests30d.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-[#788391]">{k.lastUsed}</td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        k.status === 'ACTIVE'
                          ? 'text-[#16865B] font-semibold'
                          : 'text-[#788391]'
                      }
                    >
                      {k.status === 'ACTIVE' ? 'Active' : 'Revoked'}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-right">
                    {k.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => setRevokeTarget(k)}
                        className="font-semibold text-[#D9534F] hover:underline"
                      >
                        Revoke
                      </button>
                    ) : (
                      <span className="text-[#788391]">—</span>
                    )}
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Integration Example Snippet */}
      <SectionCard
        title="Example Integration Snippet"
        subtitle="Queue scanned handwritten sheets stored in Firebase Storage for FastAPI AI evaluation"
      >
        <pre className="p-4 bg-[#151B2B] text-[#E7EDF1] rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
{`curl -X POST https://api.lakverse.ai/v1/evaluations/enqueue \\
  -H "Authorization: Bearer lkv_live_••••••••" \\
  -H "X-Institution-Id: ${dataset.institution.id}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "examinationId": "${dataset.examinations[0]?.id ?? 'exam-id'}",
    "studentId": "${dataset.students[0]?.id ?? 'student-id'}",
    "storageUrls": ["gs://lakverse-sheets/${dataset.institution.id}/page-01.jpg"]
  }'`}
        </pre>
      </SectionCard>

      <ModalDialog open={createOpen} title="Create API Key" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="api-key-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Key Label
            </label>
            <input
              id="api-key-name"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="e.g. Exam Scanner Uploader"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#151B2B] mb-1.5">Allowed Scopes</p>
            <div className="flex flex-wrap gap-2">
              {['examinations:read', 'sheets:upload', 'evaluations:read', 'results:read'].map(
                (sc) => {
                  const checked = scopes.includes(sc);
                  return (
                    <label
                      key={sc}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-mono cursor-pointer ${
                        checked ? 'border-[#20AFBC] bg-[#20AFBC]/10' : 'border-[#E7EDF1]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setScopes((prev) =>
                            prev.includes(sc) ? prev.filter((x) => x !== sc) : [...prev, sc]
                          )
                        }
                        className="accent-[#20AFBC]"
                      />
                      <span>{sc}</span>
                    </label>
                  );
                }
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Generate Secret Key
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke API Key"
        description={`Revoking "${revokeTarget?.name}" immediately blocks all integrations using ${revokeTarget?.prefix}. This cannot be undone.`}
        confirmLabel="Revoke Key"
        tone="danger"
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (revokeTarget) onRevokeApiKey(revokeTarget.id);
          setRevokeTarget(null);
        }}
      />
    </div>
  );
}
