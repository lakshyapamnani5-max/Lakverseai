import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  X,
  XCircle,
  Send,
  FileWarning,
} from 'lucide-react';
import type { EvaluationStatus, Examination, TeacherApprovalStatus } from '../../types/domain';

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-white border border-[#E7EDF1] rounded-lg ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#E7EDF1]">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-semibold text-[#151B2B] tracking-[-0.01em]">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-[#788391] mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  description,
  meta,
  actions,
}: {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-[#151B2B] tracking-[-0.02em] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-sm text-[#788391] mt-1">{description}</p>
        )}
        {meta && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#788391] mt-2">
            {meta}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  description,
  icon,
  footerAction,
  warning,
}: {
  label: string;
  value: string | number;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'warning' | 'neutral';
  description: string;
  icon: React.ReactNode;
  footerAction?: React.ReactNode;
  warning?: boolean;
}) {
  const deltaColor =
    deltaTone === 'positive'
      ? 'text-[#16865B]'
      : deltaTone === 'negative'
      ? 'text-[#D9534F]'
      : deltaTone === 'warning'
      ? 'text-[#D99428]'
      : 'text-[#788391]';

  return (
    <div
      className={`bg-white rounded-lg p-5 border transition-colors ${
        warning ? 'border-[#D99428]/50 bg-[#FFFDF9]' : 'border-[#E7EDF1]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] font-medium text-[#788391]">{label}</span>
        <span
          className={`p-1.5 rounded-md ${
            warning
              ? 'text-[#D99428] bg-[#D99428]/10'
              : 'text-[#20AFBC] bg-[#20AFBC]/10'
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-2.5">
        <span className="text-[28px] font-bold text-[#151B2B] tracking-[-0.02em] leading-none tabular-nums font-display">
          {value}
        </span>
        {delta && (
          <span className={`text-xs font-semibold tabular-nums ${deltaColor}`}>
            {delta}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <p className="text-xs text-[#788391] truncate">{description}</p>
        {footerAction && <div className="shrink-0">{footerAction}</div>}
      </div>
    </div>
  );
}

/**
 * Clean unboxed typographic status label (pairs icon + explicit semantic text).
 */
export function EvaluationStatusBadge({ status }: { status: EvaluationStatus }) {
  const map: Record<
    EvaluationStatus,
    { label: string; color: string; icon: React.ReactNode }
  > = {
    UPLOADED: { label: 'Uploaded', color: 'text-[#788391]', icon: <Clock className="w-3.5 h-3.5" /> },
    QUEUED: { label: 'Queued', color: 'text-[#788391]', icon: <Clock className="w-3.5 h-3.5" /> },
    PREPROCESSING: { label: 'Preprocessing', color: 'text-[#20AFBC]', icon: <Loader2 className="w-3.5 h-3.5 animate-spin" /> },
    OCR: { label: 'Extracting OCR', color: 'text-[#20AFBC]', icon: <Loader2 className="w-3.5 h-3.5 animate-spin" /> },
    QUESTION_MAPPING: { label: 'Mapping Questions', color: 'text-[#20AFBC]', icon: <Loader2 className="w-3.5 h-3.5 animate-spin" /> },
    EVALUATING: { label: 'Evaluating', color: 'text-[#20AFBC]', icon: <Loader2 className="w-3.5 h-3.5 animate-spin" /> },
    PARTIALLY_COMPLETED: { label: 'Partially Completed', color: 'text-[#D99428]', icon: <FileWarning className="w-3.5 h-3.5" /> },
    REVIEW_REQUIRED: { label: 'Awaiting Review', color: 'text-[#D99428]', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
    APPROVED: { label: 'Teacher Approved', color: 'text-[#16865B]', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    PUBLISHED: { label: 'Published', color: 'text-[#151B2B]', icon: <Send className="w-3.5 h-3.5 text-[#20AFBC]" /> },
    FAILED: { label: 'Failed', color: 'text-[#D9534F]', icon: <XCircle className="w-3.5 h-3.5" /> },
    CANCELLED: { label: 'Cancelled', color: 'text-[#788391]', icon: <XCircle className="w-3.5 h-3.5" /> },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <span aria-hidden="true">{cfg.icon}</span>
      <span>{cfg.label}</span>
    </span>
  );
}

export function ExamStatusLabel({ status }: { status: Examination['status'] }) {
  const map: Record<Examination['status'], { label: string; color: string }> = {
    DRAFT: { label: 'Draft', color: 'text-[#788391]' },
    EVALUATING: { label: 'Evaluating', color: 'text-[#20AFBC]' },
    REVIEW_IN_PROGRESS: { label: 'In Review', color: 'text-[#D99428]' },
    COMPLETED: { label: 'Completed', color: 'text-[#16865B]' },
    PUBLISHED: { label: 'Published', color: 'text-[#16865B]' },
  };
  const cfg = map[status];
  return <span className={`text-xs font-semibold whitespace-nowrap ${cfg.color}`}>{cfg.label}</span>;
}

export function ApprovalStatusLabel({ status }: { status: TeacherApprovalStatus }) {
  const map: Record<TeacherApprovalStatus, { label: string; color: string }> = {
    PENDING: { label: 'Pending approval', color: 'text-[#D99428]' },
    APPROVED: { label: 'Approved', color: 'text-[#16865B]' },
    FLAGGED: { label: 'Flagged for re-eval', color: 'text-[#D9534F]' },
    NOT_READY: { label: 'Not ready', color: 'text-[#788391]' },
  };
  const cfg = map[status];
  return <span className={`text-xs font-medium whitespace-nowrap ${cfg.color}`}>{cfg.label}</span>;
}

export function SearchFilterBar({
  value,
  onChange,
  placeholder,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="relative flex-1 max-w-sm">
        <Search className="w-4 h-4 text-[#788391] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
        />
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center flex flex-col items-center justify-center">
      <div className="w-10 h-10 rounded-lg bg-[#F6F9FB] border border-[#E7EDF1] flex items-center justify-center text-[#788391] mb-3">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#151B2B]">{title}</h3>
      <p className="text-xs text-[#788391] mt-1 max-w-sm">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 bg-[#F6F9FB] rounded animate-pulse border border-[#E7EDF1]/60" />
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="p-5 bg-[#FFF8F8] border border-[#D9534F]/30 rounded-lg flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-[#D9534F] shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-[#151B2B]">Unable to complete request</p>
        <p className="text-xs text-[#788391] mt-0.5">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium text-[#151B2B] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB] whitespace-nowrap"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-white border border-[#E7EDF1] rounded-lg shadow-lg max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E7EDF1]">
          <div>
            <h3 className="text-base font-semibold text-[#151B2B]">{title}</h3>
            {subtitle && <p className="text-xs text-[#788391] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="p-1.5 text-[#788391] hover:text-[#151B2B] rounded-md hover:bg-[#F6F9FB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalDialog open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[#172033] leading-relaxed">{description}</p>
      <div className="mt-5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors ${
            tone === 'danger'
              ? 'bg-[#D9534F] hover:bg-[#C1423E]'
              : 'bg-[#20AFBC] hover:bg-[#1799A5]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
}
