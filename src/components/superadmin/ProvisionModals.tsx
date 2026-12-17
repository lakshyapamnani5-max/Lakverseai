import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import type {
  InstitutionAccountStatus,
  InstitutionDataset,
  InstitutionalFeature,
  PlatformSettings,
  ProvisionedAccount,
  UserRole,
} from '../../types/domain';
import {
  ALL_INSTITUTIONAL_FEATURES,
  INSTITUTIONAL_FEATURE_CATALOG,
  getDefaultFeaturesForRole,
  resolveAccountFeatures,
} from '../../utils/evaluationRules';
import type {
  CreditProvisionAction,
  ProvisionAccountInput,
  ProvisionCreditsInput,
  ProvisionInstitutionInput,
} from '../../utils/superAdminRules';
import { ModalDialog } from '../ui/SharedUI';

const CREDIT_PRESETS = [1000, 2500, 5000, 10000, 25000];

export interface SharedCredentialPayload {
  institutionName: string;
  institutionCode: string;
  accountName: string;
  role: string;
  email: string;
  password: string;
  firebaseSynced: boolean;
}

function generateStrongPassword(length = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * alphabet.length);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[arr[i] % alphabet.length];
  }
  return out;
}

function AccountFeatureChecklist({
  value,
  onChange,
  roleForDefaults,
}: {
  value: InstitutionalFeature[];
  onChange: (next: InstitutionalFeature[]) => void;
  roleForDefaults: Exclude<UserRole, 'SUPER_ADMIN'>;
}) {
  const toggleFeature = (feat: InstitutionalFeature) => {
    if (value.includes(feat)) {
      if (value.length <= 1) return;
      onChange(value.filter((f) => f !== feat));
    } else {
      onChange([...value, feat]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#151B2B]">
          Enabled Account Features ({value.length}/{ALL_INSTITUTIONAL_FEATURES.length})
        </span>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => onChange([...ALL_INSTITUTIONAL_FEATURES])}
            className="font-semibold text-[#20AFBC] hover:text-[#1799A5]"
          >
            Enable All
          </button>
          <span className="text-[#CBD5E1]">·</span>
          <button
            type="button"
            onClick={() => onChange(getDefaultFeaturesForRole(roleForDefaults))}
            className="font-medium text-[#788391] hover:text-[#151B2B]"
          >
            Role Default
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {INSTITUTIONAL_FEATURE_CATALOG.map((item) => {
          const checked = value.includes(item.id);
          return (
            <label
              key={item.id}
              className={`flex items-start gap-2 p-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                checked
                  ? 'border-[#20AFBC]/50 bg-[#20AFBC]/[0.05]'
                  : 'border-[#E7EDF1] bg-white hover:bg-[#F6F9FB]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleFeature(item.id)}
                className="mt-0.5 accent-[#20AFBC]"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-[#151B2B] leading-snug">
                  {item.label}
                </span>
                <span className="block text-[11px] text-[#788391] leading-snug mt-0.5">
                  {item.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. PROVISION NEW INSTITUTION + OWNER ACCOUNT (EMAIL + PASSWORD) + CREDITS
 * ========================================================================== */
export function ProvisionInstitutionModal({
  open,
  platformSettings,
  onClose,
  onSubmit,
}: {
  open: boolean;
  platformSettings: PlatformSettings;
  onClose: () => void;
  onSubmit: (
    input: ProvisionInstitutionInput
  ) => Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }>;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [board, setBoard] = useState('CBSE / Senior Secondary');
  const [academicYear, setAcademicYear] = useState('2026–2027');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ownerTitle, setOwnerTitle] = useState('Principal & Institution Owner');
  const [ownerFeatures, setOwnerFeatures] = useState<InstitutionalFeature[]>(() =>
    getDefaultFeaturesForRole('INSTITUTION_OWNER')
  );
  const [initialPages, setInitialPages] = useState(
    String(platformSettings.defaultOnboardingGrantPages)
  );
  const [pricePerPageInr, setPricePerPageInr] = useState(
    String(platformSettings.defaultPricePerPageInr)
  );
  const [allocationKind, setAllocationKind] = useState<'ALLOCATE_PAID' | 'ONBOARDING_GRANT'>(
    'ONBOARDING_GRANT'
  );
  const [accountStatus, setAccountStatus] = useState<InstitutionAccountStatus>('ACTIVE');
  const [planName, setPlanName] = useState('Institutional Prepaid');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setOwnerFeatures(getDefaultFeaturesForRole('INSTITUTION_OWNER'));
      setInitialPages(String(platformSettings.defaultOnboardingGrantPages));
      setPricePerPageInr(String(platformSettings.defaultPricePerPageInr));
    }
  }, [open, platformSettings]);

  const parsedPages = Number(initialPages);
  const parsedRate = Number(pricePerPageInr);
  const previewSubtotal =
    Number.isFinite(parsedPages) && parsedPages > 0 && Number.isFinite(parsedRate) && parsedRate > 0
      ? Math.round(parsedPages * parsedRate)
      : 0;
  const previewGst = Math.round(previewSubtotal * 0.18);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!ownerPassword || ownerPassword.length < 6) {
      setError('Set an owner login password of at least 6 characters so you can share it with the institution.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit({
        name,
        code,
        city,
        board,
        academicYear,
        email,
        phone,
        gstin,
        address,
        ownerName,
        ownerEmail,
        ownerPassword,
        ownerTitle,
        ownerFeatures,
        initialPages: Number(initialPages),
        pricePerPageInr: Number(pricePerPageInr),
        allocationKind,
        planName,
        reference,
        accountStatus,
      });

      if (!res.ok) {
        setError(res.error ?? 'Unable to provision institution account.');
        return;
      }

      setName('');
      setCode('');
      setCity('');
      setEmail('');
      setPhone('');
      setGstin('');
      setAddress('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
      setReference('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Provision Institution Account"
      subtitle="Create a new tenant-isolated institution workspace, primary owner login credentials (email + password), and opening prepaid page credits."
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Institution Identity */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-[#151B2B] flex items-center gap-1.5 border-b border-[#E7EDF1] pb-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#20AFBC]" />
            Institution Tenant Details
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prov-inst-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Institution Name *
              </label>
              <input
                id="prov-inst-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Horizon International School"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-code" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Unique Tenant Code *
              </label>
              <input
                id="prov-inst-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. HIS-BLR-01"
                className="w-full h-9 px-3 text-xs font-mono uppercase border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-city" className="block text-xs font-semibold text-[#151B2B] mb-1">
                City / Location *
              </label>
              <input
                id="prov-inst-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru, Karnataka"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-board" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Curriculum / Board *
              </label>
              <input
                id="prov-inst-board"
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                placeholder="e.g. CBSE / IB / State Board"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-year" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Academic Year
              </label>
              <input
                id="prov-inst-year"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-gstin" className="block text-xs font-semibold text-[#151B2B] mb-1">
                GSTIN (Optional)
              </label>
              <input
                id="prov-inst-gstin"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="e.g. 29AABCH1234K1Z2"
                className="w-full h-9 px-3 text-xs font-mono uppercase border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-email" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Institution Contact Email
              </label>
              <input
                id="prov-inst-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="exams@institution.edu.in"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-status" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Account Status
              </label>
              <select
                id="prov-inst-status"
                value={accountStatus}
                onChange={(e) => setAccountStatus(e.target.value as InstitutionAccountStatus)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              >
                <option value="ACTIVE">Active (Production)</option>
                <option value="TRIAL">Pilot / Trial</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prov-inst-phone" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Phone
              </label>
              <input
                id="prov-inst-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 80 4123 9900"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-inst-address" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Billing Address
              </label>
              <input
                id="prov-inst-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Campus street address & PIN"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Primary Institution Owner Login Credentials */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-[#151B2B] flex items-center gap-1.5 border-b border-[#E7EDF1] pb-1.5">
            <UserPlus className="w-3.5 h-3.5 text-[#20AFBC]" />
            Primary Institution Owner Login Credentials
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prov-owner-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Owner Full Name *
              </label>
              <input
                id="prov-owner-name"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Dr. Kavita Rao"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-owner-title" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Designation
              </label>
              <input
                id="prov-owner-title"
                value={ownerTitle}
                onChange={(e) => setOwnerTitle(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-owner-email" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Owner Login Email (ID) *
              </label>
              <input
                id="prov-owner-email"
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="kavita@horizon.edu.in"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="prov-owner-password" className="block text-xs font-semibold text-[#151B2B]">
                  Owner Login Password *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setOwnerPassword(generateStrongPassword(12));
                    setShowPassword(true);
                  }}
                  className="text-[11px] font-semibold text-[#20AFBC] hover:text-[#1799A5] inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Generate</span>
                </button>
              </div>
              <div className="relative">
                <input
                  id="prov-owner-password"
                  type={showPassword ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Min 6 chars (share with owner)"
                  autoComplete="new-password"
                  className="w-full h-9 pl-3 pr-9 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788391] hover:text-[#151B2B]"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
          <AccountFeatureChecklist
            value={ownerFeatures}
            onChange={setOwnerFeatures}
            roleForDefaults="INSTITUTION_OWNER"
          />
          <p className="text-[11px] text-[#788391]">
            After provisioning, a one-time Share Credentials card will appear so you can copy and share the Login ID &amp; Password directly.
          </p>
        </div>

        {/* Section 3: Opening Prepaid Credits */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-[#151B2B] flex items-center gap-1.5 border-b border-[#E7EDF1] pb-1.5">
            <Coins className="w-3.5 h-3.5 text-[#20AFBC]" />
            Initial Prepaid Page Credits &amp; Rate
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prov-alloc-kind" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Allocation Type
              </label>
              <select
                id="prov-alloc-kind"
                value={allocationKind}
                onChange={(e) =>
                  setAllocationKind(e.target.value as 'ALLOCATE_PAID' | 'ONBOARDING_GRANT')
                }
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              >
                <option value="ONBOARDING_GRANT">Onboarding / Trial Grant (₹0 Invoice)</option>
                <option value="ALLOCATE_PAID">Paid Enterprise PO Allocation (With GST Invoice)</option>
              </select>
            </div>
            <div>
              <label htmlFor="prov-plan-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Commercial Plan Label
              </label>
              <input
                id="prov-plan-name"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Institutional Prepaid"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-initial-pages" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Initial Page Credits *
              </label>
              <input
                id="prov-initial-pages"
                type="number"
                min={0}
                step={1}
                value={initialPages}
                onChange={(e) => setInitialPages(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prov-rate-inr" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Contract Rate (INR / page) *
              </label>
              <input
                id="prov-rate-inr"
                type="number"
                min={0.5}
                step={0.25}
                value={pricePerPageInr}
                onChange={(e) => setPricePerPageInr(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prov-ref" className="block text-xs font-semibold text-[#151B2B] mb-1">
              PO / Onboarding Reference (Optional)
            </label>
            <input
              id="prov-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. PO-HIS-2026-01 (auto-generated if blank)"
              className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>

          <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#4B5565]">
              Opening Balance:{' '}
              <strong className="font-mono text-[#151B2B]">
                {Number.isFinite(parsedPages) && parsedPages >= 0 ? parsedPages.toLocaleString() : 0} pages
              </strong>
            </span>
            {allocationKind === 'ALLOCATE_PAID' ? (
              <span className="font-mono text-[#151B2B]">
                Subtotal ₹{previewSubtotal.toLocaleString()} + GST ₹{previewGst.toLocaleString()} ={' '}
                <strong>₹{(previewSubtotal + previewGst).toLocaleString()}</strong>
              </span>
            ) : (
              <span className="text-[#16865B] font-medium">
                Complimentary onboarding grant (no invoice generated)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md transition-colors"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{submitting ? 'Provisioning...' : 'Provision Institution & Credentials'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

/* ============================================================================
 * 2. PROVISION / ADJUST CREDITS FOR EXISTING INSTITUTION MODAL
 * ========================================================================== */
export function ProvisionCreditsModal({
  open,
  dataset,
  onClose,
  onSubmit,
}: {
  open: boolean;
  dataset: InstitutionDataset | null;
  onClose: () => void;
  onSubmit: (
    institutionId: string,
    input: ProvisionCreditsInput
  ) => { ok: boolean; error?: string };
}) {
  const [action, setAction] = useState<CreditProvisionAction>('ALLOCATE_PAID');
  const [pages, setPages] = useState('2500');
  const [pricePerPageInr, setPricePerPageInr] = useState('4');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer / NEFT Verified');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && dataset) {
      setAction('ALLOCATE_PAID');
      setPages('2500');
      setPricePerPageInr(String(dataset.wallet.pricePerPageInr));
      setReference('');
      setReason('');
      setError(null);
    }
  }, [open, dataset]);

  if (!dataset) return null;

  const parsedPages = Number(pages);
  const parsedRate = Number(pricePerPageInr);
  const isDebit = action === 'DEBIT_ADJUSTMENT';
  const delta =
    Number.isInteger(parsedPages) && parsedPages > 0 ? (isDebit ? -parsedPages : parsedPages) : 0;
  const projectedBalance = dataset.wallet.pagesRemaining + delta;
  const subtotal =
    action === 'ALLOCATE_PAID' &&
    Number.isFinite(parsedPages) &&
    parsedPages > 0 &&
    Number.isFinite(parsedRate) &&
    parsedRate > 0
      ? Math.round(parsedPages * parsedRate)
      : 0;
  const gst = Math.round(subtotal * 0.18);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = onSubmit(dataset.institution.id, {
      action,
      pages: Number(pages),
      pricePerPageInr: Number(pricePerPageInr),
      reference,
      reason,
      paymentMethod,
    });
    if (!res.ok) {
      setError(res.error ?? 'Unable to update institution credits.');
      return;
    }
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      title={`Provision Credits — ${dataset.institution.name}`}
      subtitle={`Current remaining balance: ${dataset.wallet.pagesRemaining.toLocaleString()} pages · Rate: ₹${dataset.wallet.pricePerPageInr.toFixed(2)}/page`}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="cred-action" className="block text-xs font-semibold text-[#151B2B] mb-1">
            Credit Operation
          </label>
          <select
            id="cred-action"
            value={action}
            onChange={(e) => setAction(e.target.value as CreditProvisionAction)}
            className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
          >
            <option value="ALLOCATE_PAID">Paid Credit Allocation (Generates PAID GST Invoice)</option>
            <option value="ONBOARDING_GRANT">Complimentary / Onboarding Grant</option>
            <option value="DEBIT_ADJUSTMENT">Debit Adjustment / Credit Revocation</option>
          </select>
        </div>

        <div>
          <label htmlFor="cred-pages" className="block text-xs font-semibold text-[#151B2B] mb-1">
            Page Credits *
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {CREDIT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPages(String(preset))}
                className={`px-2.5 py-1 text-[11px] font-mono rounded border transition-colors ${
                  Number(pages) === preset
                    ? 'border-[#20AFBC] bg-[#20AFBC]/10 text-[#151B2B] font-semibold'
                    : 'border-[#E7EDF1] bg-white text-[#4B5565] hover:border-[#B5C3CD]'
                }`}
              >
                {preset.toLocaleString()}
              </button>
            ))}
          </div>
          <input
            id="cred-pages"
            type="number"
            min={1}
            step={1}
            value={pages}
            onChange={(e) => setPages(e.target.value)}
            className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="cred-rate" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Rate per Page (INR)
            </label>
            <input
              id="cred-rate"
              type="number"
              min={0.5}
              step={0.25}
              value={pricePerPageInr}
              onChange={(e) => setPricePerPageInr(e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="cred-ref" className="block text-xs font-semibold text-[#151B2B] mb-1">
              PO / Invoice Reference
            </label>
            <input
              id="cred-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. PO-2026-991"
              className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
        </div>

        {action === 'ALLOCATE_PAID' && (
          <div>
            <label htmlFor="cred-method" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Settlement Method
            </label>
            <input
              id="cred-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="cred-reason" className="block text-xs font-semibold text-[#151B2B] mb-1">
            Audit Reason *
          </label>
          <input
            id="cred-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Term II board mock evaluation expansion"
            className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
          />
        </div>

        <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-[#788391]">Balance Transition</span>
            <span className="font-mono tabular-nums font-semibold text-[#151B2B]">
              {dataset.wallet.pagesRemaining.toLocaleString()} →{' '}
              <span className={projectedBalance < 0 ? 'text-[#D9534F]' : 'text-[#16865B]'}>
                {projectedBalance.toLocaleString()} pages
              </span>
            </span>
          </div>
          {action === 'ALLOCATE_PAID' && (
            <div className="flex justify-between pt-1.5 border-t border-[#E7EDF1]">
              <span className="text-[#788391]">Invoice Total (incl. 18% GST)</span>
              <span className="font-mono tabular-nums font-semibold text-[#151B2B]">
                ₹{(subtotal + gst).toLocaleString()}
              </span>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors ${
              isDebit
                ? 'bg-[#D9534F] hover:bg-[#C1423E]'
                : 'bg-[#20AFBC] hover:bg-[#1799A5]'
            }`}
          >
            {isDebit ? 'Apply Debit Adjustment' : 'Confirm Credit Allocation'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

/* ============================================================================
 * 3. PROVISION USER ACCOUNT FOR EXISTING INSTITUTION (EMAIL + PASSWORD)
 * ========================================================================== */
export function ProvisionAccountModal({
  open,
  datasets,
  defaultInstitutionId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  datasets: Record<string, InstitutionDataset>;
  defaultInstitutionId: string;
  onClose: () => void;
  onSubmit: (
    input: ProvisionAccountInput
  ) => Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }>;
}) {
  const institutions = Object.values(datasets).map((d) => d.institution);
  const [institutionId, setInstitutionId] = useState(defaultInstitutionId);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Exclude<UserRole, 'SUPER_ADMIN'>>('INSTITUTION_ADMIN');
  const [title, setTitle] = useState('');
  const [features, setFeatures] = useState<InstitutionalFeature[]>(() =>
    getDefaultFeaturesForRole('INSTITUTION_ADMIN')
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setInstitutionId(defaultInstitutionId || institutions[0]?.id || '');
      setRole('INSTITUTION_ADMIN');
      setFeatures(getDefaultFeaturesForRole('INSTITUTION_ADMIN'));
      setError(null);
    }
  }, [open, defaultInstitutionId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password || password.length < 6) {
      setError('Login password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit({ institutionId, name, email, password, role, title, features });
      if (!res.ok) {
        setError(res.error ?? 'Unable to provision user account.');
        return;
      }
      setName('');
      setEmail('');
      setPassword('');
      setTitle('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Provision Tenant Account"
      subtitle="Create a verified owner, administrator, exam coordinator, or faculty account with login email and password."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="acc-inst" className="block text-xs font-semibold text-[#151B2B] mb-1">
            Target Institution *
          </label>
          <select
            id="acc-inst"
            value={institutionId}
            onChange={(e) => setInstitutionId(e.target.value)}
            className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
          >
            {institutions.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.code})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Full Name *
            </label>
            <input
              id="acc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Prof. Sunita Menon"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="acc-email" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Login Email (ID) *
            </label>
            <input
              id="acc-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@institution.edu.in"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="acc-password" className="block text-xs font-semibold text-[#151B2B]">
              Login Password *
            </label>
            <button
              type="button"
              onClick={() => {
                setPassword(generateStrongPassword(12));
                setShowPassword(true);
              }}
              className="text-[11px] font-semibold text-[#20AFBC] hover:text-[#1799A5] inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Generate Strong Password</span>
            </button>
          </div>
          <div className="relative">
            <input
              id="acc-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
              className="w-full h-9 pl-3 pr-9 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788391] hover:text-[#151B2B]"
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-role" className="block text-xs font-semibold text-[#151B2B] mb-1">
              RBAC Role *
            </label>
            <select
              id="acc-role"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as Exclude<UserRole, 'SUPER_ADMIN'>;
                setRole(nextRole);
                setFeatures(getDefaultFeaturesForRole(nextRole));
              }}
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            >
              <option value="INSTITUTION_OWNER">Institution Owner</option>
              <option value="INSTITUTION_ADMIN">Institution Admin</option>
              <option value="EXAM_COORDINATOR">Exam Coordinator</option>
              <option value="TEACHER">Teacher / Evaluator</option>
            </select>
          </div>
          <div>
            <label htmlFor="acc-title" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Title / Department
            </label>
            <input
              id="acc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Controller of Examinations"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
        </div>

        <AccountFeatureChecklist
          value={features}
          onChange={setFeatures}
          roleForDefaults={role}
        />

        <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md transition-colors"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{submitting ? 'Provisioning...' : 'Provision Account'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

/* ============================================================================
 * 4. ONE-TIME SHARE CREDENTIALS MODAL (COPY ID & PASSWORD FOR HANDOFF)
 * ========================================================================== */
export function ShareCredentialsModal({
  credentials,
  onClose,
}: {
  credentials: SharedCredentialPayload | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [reveal, setReveal] = useState(true);

  useEffect(() => {
    setCopied(false);
    setReveal(true);
  }, [credentials]);

  if (!credentials) return null;

  const portalUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const shareText = [
    `Lakverse.ai Account Credentials`,
    `Institution: ${credentials.institutionName} (${credentials.institutionCode})`,
    `Name: ${credentials.accountName}`,
    `Role: ${credentials.role.replace(/_/g, ' ')}`,
    `Portal URL: ${portalUrl}`,
    `Login Email (ID): ${credentials.email}`,
    `Password: ${credentials.password}`,
  ].join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(credentials)}
      title="Account Credentials Ready to Share"
      subtitle="Copy and share these login details with the account holder. For security, the password is shown only once and is never stored in plaintext."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="p-3 bg-[#F0FBF8] border border-[#16865B]/25 rounded-md flex items-start gap-2.5 text-xs text-[#16865B]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Account provisioned for {credentials.accountName}
            </p>
            <p className="text-[11px] text-[#4B5565] mt-0.5">
              {credentials.firebaseSynced
                ? 'Synced with Firebase Authentication & server security registry.'
                : 'Registered in server security registry. Enable Email/Password in Firebase Auth Console to also sync cloud rules.'}
            </p>
          </div>
        </div>

        <div className="bg-[#F6F9FB] border border-[#E7EDF1] rounded-md p-4 space-y-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-[#788391]">Institution</span>
            <span className="font-semibold text-[#151B2B] text-right">
              {credentials.institutionName} ({credentials.institutionCode})
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#788391]">Assigned Role</span>
            <span className="font-semibold text-[#151B2B]">
              {credentials.role.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex justify-between gap-2 pt-2 border-t border-[#E7EDF1]">
            <span className="text-[#788391]">Login Email (ID)</span>
            <span className="font-mono font-semibold text-[#151B2B] select-all">
              {credentials.email}
            </span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span className="text-[#788391]">Password</span>
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-[#151B2B] select-all">
                {reveal ? credentials.password : '••••••••••••'}
              </span>
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? 'Hide password' : 'Show password'}
                className="text-[#788391] hover:text-[#151B2B]"
              >
                {reveal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied ID & Password' : 'Copy ID & Password'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Done
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

/* ============================================================================
 * 5. RESET PASSWORD FOR PROVISIONED ACCOUNT MODAL
 * ========================================================================== */
export function ResetPasswordModal({
  account,
  institutionName,
  onClose,
  onSubmit,
}: {
  account: ProvisionedAccount | null;
  institutionName: string;
  onClose: () => void;
  onSubmit: (
    account: ProvisionedAccount,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      setNewPassword('');
      setError(null);
    }
  }, [account]);

  if (!account) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onSubmit(account, newPassword);
      if (!res.ok) {
        setError(res.error || 'Unable to reset password.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(account)}
      title="Set / Reset Account Password"
      subtitle={`Update sign-in password for ${account.name} (${account.email}) at ${institutionName}.`}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="reset-pwd-input" className="block text-xs font-semibold text-[#151B2B]">
              New Password *
            </label>
            <button
              type="button"
              onClick={() => {
                setNewPassword(generateStrongPassword(12));
                setShowPassword(true);
              }}
              className="text-[11px] font-semibold text-[#20AFBC] hover:text-[#1799A5] inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Generate</span>
            </button>
          </div>
          <div className="relative">
            <input
              id="reset-pwd-input"
              type={showPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
              className="w-full h-9 pl-3 pr-9 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788391] hover:text-[#151B2B]"
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{submitting ? 'Updating...' : 'Save & Share Password'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

/* ============================================================================
 * 6. EDIT ACCOUNT FEATURES MODAL
 * ========================================================================== */
export function EditAccountFeaturesModal({
  account,
  institutionName,
  onClose,
  onSubmit,
}: {
  account: ProvisionedAccount | null;
  institutionName: string;
  onClose: () => void;
  onSubmit: (
    account: ProvisionedAccount,
    features: InstitutionalFeature[]
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [features, setFeatures] = useState<InstitutionalFeature[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      setFeatures(resolveAccountFeatures(account.role, account.features));
      setError(null);
    }
  }, [account]);

  if (!account) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await onSubmit(account, features);
      if (!res.ok) {
        setError(res.error || 'Unable to save features.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(account)}
      title="Configure Account Features"
      subtitle={`Manage module access for ${account.name} (${account.email}) at ${institutionName}.`}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <AccountFeatureChecklist
          value={features}
          onChange={setFeatures}
          roleForDefaults={account.role}
        />

        <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-55 rounded-md"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{submitting ? 'Saving...' : 'Save Features'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
