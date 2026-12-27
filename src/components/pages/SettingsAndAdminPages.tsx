import React, { useState } from 'react';
import { ApiKeysPanel } from '../settings/ApiKeysPanel';
import {
  CheckCircle2,
  Database,
  FileCheck2,
  HelpCircle,
  Lock,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type {
  InstitutionDataset,
  InstitutionProfile,
  UserAccount,
  UserRole,
} from '../../types/domain';
import { INTEGRATION_STATUS, RTDB_PATHS } from '../../services/platformServices';
import { EvaluationStatusBadge, PageHeader, SectionCard } from '../ui/SharedUI';

/* ============================================================================
 * CUSTOMISATION MODULE
 * ========================================================================== */
export function CustomisationPage({
  institution,
  onSaveInstitution,
}: {
  institution: InstitutionProfile;
  onSaveInstitution: (updates: Partial<InstitutionProfile>) => void;
}) {
  const [name, setName] = useState(institution.name);
  const [academicYear, setAcademicYear] = useState(institution.academicYear);
  const [city, setCity] = useState(institution.city);
  const [board, setBoard] = useState(institution.board);
  const [threshold, setThreshold] = useState(Math.round(institution.autoFlagConfidenceThreshold * 100));
  const [dualApproval, setDualApproval] = useState(institution.requireDualApprovalAboveMarks);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveInstitution({
      name: name.trim() || institution.name,
      academicYear: academicYear.trim() || institution.academicYear,
      city: city.trim(),
      board: board.trim(),
      autoFlagConfidenceThreshold: Math.max(50, Math.min(99, threshold)) / 100,
      requireDualApprovalAboveMarks: dualApproval,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customisation"
        description="Configure institution identity, academic year metadata, and AI evaluation review thresholds."
      />

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SectionCard title="Institution Identity & Branding" className="lg:col-span-7 space-y-4">
          <div className="p-4 bg-white border border-[#E7EDF1] rounded-md flex items-center justify-between gap-4">
            <img
              src="/assets/aistudio/Screenshot_2026-12-17_172040_56a81a2b.png"
              alt="LakVerse AI Official Logo"
              className="h-9 w-auto object-contain"
            />
            <span className="text-xs text-[#788391]">Official platform identity preserved</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cust-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Institution Name
              </label>
              <input
                id="cust-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="cust-year" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Active Academic Year
              </label>
              <input
                id="cust-year"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="cust-board" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Curriculum / Board
              </label>
              <input
                id="cust-board"
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="cust-city" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Location
              </label>
              <input
                id="cust-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16865B]">
                <CheckCircle2 className="w-4 h-4" />
                Institution preferences updated
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </button>
          </div>
        </SectionCard>

        <SectionCard title="AI Evaluation Preferences" className="lg:col-span-5 space-y-4">
          <div>
            <label htmlFor="cust-thresh" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Auto-flag handwriting OCR confidence below (%)
            </label>
            <input
              id="cust-thresh"
              type="number"
              min={50}
              max={99}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-28 h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md"
            />
            <p className="text-[11px] text-[#788391] mt-1">
              Unclear handwriting below this threshold is explicitly flagged for mandatory teacher inspection instead of inferred.
            </p>
          </div>

          <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dualApproval}
              onChange={(e) => setDualApproval(e.target.checked)}
              className="mt-0.5 accent-[#20AFBC]"
            />
            <span className="text-xs text-[#172033]">
              <strong className="block font-semibold text-[#151B2B]">
                Require moderator sign-off on high-stakes papers (&gt; 80 marks)
              </strong>
              <span className="text-[#788391]">
                Enforces an additional coordinator verification step before final publication.
              </span>
            </span>
          </label>
        </SectionCard>
      </form>
    </div>
  );
}

/* ============================================================================
 * SETTINGS & RBAC MATRIX MODULE
 * ========================================================================== */
const RBAC_MATRIX: { role: UserRole; label: string; scope: string }[] = [
  {
    role: 'SUPER_ADMIN',
    label: 'Platform Super Admin',
    scope: 'Manage institutions, subscriptions, platform plans, and global platform metrics.',
  },
  {
    role: 'INSTITUTION_OWNER',
    label: 'Institution Owner',
    scope: 'Full tenant access: administrators, teachers, billing & credits, examinations, analytics.',
  },
  {
    role: 'INSTITUTION_ADMIN',
    label: 'Institution Admin',
    scope: 'Manage academic records, teachers, students, examinations, and institutional analytics.',
  },
  {
    role: 'EXAM_COORDINATOR',
    label: 'Exam Coordinator',
    scope: 'Create examinations, upload scanned answer sheets, assign evaluators, track progress.',
  },
  {
    role: 'TEACHER',
    label: 'Teacher / Evaluator',
    scope: 'Review assigned AI evaluations, adjust marks, provide feedback, and approve sheets.',
  },
];

export function SettingsPage({
  user,
  institution,
  onChangeRole,
  canPreviewRoles = false,
}: {
  user: UserAccount;
  institution: InstitutionProfile;
  onChangeRole: (role: UserRole) => void;
  canPreviewRoles?: boolean;
}) {
  const [notifyReview, setNotifyReview] = useState(true);
  const [notifyFailed, setNotifyFailed] = useState(true);
  const [notifyCredits, setNotifyCredits] = useState(true);
  const [savedMsg, setSavedMsg] = useState(false);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Account profile, notification preferences, security controls, and role-based access control (RBAC) policies."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SectionCard title="Account & Security" className="lg:col-span-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#E7EDF1]">
            <span className="w-11 h-11 rounded-md bg-[#151B2B] text-white text-sm font-bold flex items-center justify-center">
              {user.initials}
            </span>
            <div>
              <p className="text-sm font-bold text-[#151B2B]">{user.name}</p>
              <p className="text-xs text-[#788391]">{user.email}</p>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-[#151B2B]">Institution Details</p>
            <p className="text-[#4B5565]">{institution.name} · {institution.code}</p>
            <p className="text-[#788391]">{institution.address}</p>
          </div>

          <div className="pt-3 border-t border-[#E7EDF1] space-y-2.5">
            <p className="text-xs font-semibold text-[#151B2B] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#20AFBC]" />
              Password & Authentication
            </p>
            <p className="text-xs text-[#788391]">
              Authentication is managed through Firebase Authentication with tenant-scoped custom claims.
            </p>
          </div>
        </SectionCard>

        <SectionCard title="Notification Preferences" className="lg:col-span-6 space-y-3.5">
          {[
            {
              label: 'Pending teacher review alerts',
              desc: 'Notify coordinators when AI-evaluated answer sheets wait more than 24 hours.',
              checked: notifyReview,
              toggle: () => setNotifyReview((v) => !v),
            },
            {
              label: 'Failed scan / OCR job alerts',
              desc: 'Immediate email when skewed or illegible pages require re-upload.',
              checked: notifyFailed,
              toggle: () => setNotifyFailed((v) => !v),
            },
            {
              label: 'Low prepaid page credit warnings',
              desc: 'Alert billing owners when balance drops below 1,000 pages.',
              checked: notifyCredits,
              toggle: () => setNotifyCredits((v) => !v),
            },
          ].map((pref) => (
            <label key={pref.label} className="flex items-start gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={pref.checked}
                onChange={pref.toggle}
                className="mt-0.5 accent-[#20AFBC]"
              />
              <span>
                <strong className="block font-semibold text-[#151B2B]">{pref.label}</strong>
                <span className="text-[#788391]">{pref.desc}</span>
              </span>
            </label>
          ))}
          <div className="pt-2 flex items-center justify-between">
            {savedMsg ? (
              <span className="text-xs font-semibold text-[#16865B]">Preferences saved</span>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => {
                setSavedMsg(true);
                setTimeout(() => setSavedMsg(false), 2000);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Save Preferences
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Client ERP API Keys */}
      <ApiKeysPanel defaultInstitutionId={institution.id} />

      {/* RBAC Matrix */}
      <SectionCard
        title="Role-Based Access Control (RBAC)"
        subtitle="Permissions are enforced on backend endpoints and Firebase Realtime Database rules, not only via navigation visibility."
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Role</th>
                <th className="py-2.5 px-4">Authorised Capabilities</th>
                <th className="py-2.5 px-5 text-right">Preview Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1]">
              {RBAC_MATRIX.map((r) => (
                <tr key={r.role}>
                  <td className="py-3 px-5 font-semibold text-[#151B2B] whitespace-nowrap">
                    {r.label}
                  </td>
                  <td className="py-3 px-4 text-[#4B5565]">{r.scope}</td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    {user.role === r.role ? (
                      <span className="text-[#20AFBC] font-semibold">Active role</span>
                    ) : canPreviewRoles ? (
                      <button
                        type="button"
                        onClick={() => onChangeRole(r.role)}
                        className="font-semibold text-[#151B2B] hover:text-[#20AFBC]"
                      >
                        Switch preview
                      </button>
                    ) : (
                      <span className="text-[#788391]">Restricted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

/* ============================================================================
 * TEACHER DASHBOARD VIEW
 * ========================================================================== */
export function TeacherDashboardPage({
  dataset,
  onOpenEvaluation,
}: {
  dataset: InstitutionDataset;
  onOpenEvaluation: (evalId: string) => void;
}) {
  const pendingSheets = dataset.evaluations.filter((e) => e.status === 'REVIEW_REQUIRED');

  return (
    <div className="space-y-5">
      <PageHeader
        title="Teacher Dashboard"
        description="Dedicated faculty review queue for verifying AI-evaluated handwritten answer sheets and approving final marks."
      />

      <SectionCard
        title="Assigned Sheets Awaiting Approval"
        subtitle="Click any answer sheet to open the split-screen handwritten review workspace"
        noPadding
      >
        {pendingSheets.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#788391]">
            All assigned answer sheets have been reviewed and approved.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Student</th>
                  <th className="py-2.5 px-4">Examination</th>
                  <th className="py-2.5 px-4">Evaluator</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">AI Suggested</th>
                  <th className="py-2.5 px-5 text-right">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1]">
                {pendingSheets.map((ev) => {
                  const stu = dataset.students.find((s) => s.id === ev.studentId);
                  const exam = dataset.examinations.find((e) => e.id === ev.examinationId);
                  const teacher = dataset.teachers.find((t) => t.id === ev.assignedTeacherId);
                  return (
                    <tr key={ev.id} className="hover:bg-[#F6F9FB]/60">
                      <td className="py-3 px-5 font-semibold text-[#151B2B]">
                        {stu?.name ?? ev.studentId}
                      </td>
                      <td className="py-3 px-4 text-[#172033]">{exam?.name ?? '—'}</td>
                      <td className="py-3 px-4 text-[#4B5565]">{teacher?.name ?? 'Unassigned'}</td>
                      <td className="py-3 px-4">
                        <EvaluationStatusBadge status={ev.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {ev.aiMarks} / {ev.maxMarks}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenEvaluation(ev.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Review Now</span>
                        </button>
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
  );
}

/* ============================================================================
 * HELP, SUPPORT & ARCHITECTURE TRANSPARENCY PAGE
 * ========================================================================== */
export function HelpSupportPage({ institution }: { institution: InstitutionProfile }) {
  const [ticketSent, setTicketSent] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  return (
    <div className="space-y-5">
      <PageHeader
        title="Help & Support"
        description="Institutional onboarding guidance, backend integration status, and priority academic support."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SectionCard
          title="Architecture & Integration Transparency"
          subtitle="Clear distinction between implemented frontend, development mock data, and planned backend services"
          className="lg:col-span-7 space-y-3 text-xs"
        >
          <div className="divide-y divide-[#E7EDF1] border border-[#E7EDF1] rounded-md">
            {[
              {
                name: 'Firebase Realtime Database (lakverse-17ae0)',
                state: INTEGRATION_STATUS.realtimeDatabase,
                detail: `Live institutional & Super Admin state synced at ${RTDB_PATHS.platformRoot()}`,
              },
              {
                name: 'Cloud Firestore (PDF Uploads & Evaluation Reports)',
                state: INTEGRATION_STATUS.firestorePdfStorage,
                detail: 'Chunked original PDFs, last-page report PDFs, and evaluation records stored in Firestore.',
              },
              {
                name: 'Gemini AI Answer-Sheet Evaluation Engine',
                state: INTEGRATION_STATUS.geminiEvaluationApi,
                detail: 'Server-side Gemini multimodal PDF checking with automatic last-page question report generation.',
              },
              {
                name: 'Ask AI Academic Engine',
                state: INTEGRATION_STATUS.askAiEngine,
                detail: 'Server-side Gemini analytics grounded on live institutional examinations and evaluations.',
              },
              {
                name: 'Prepaid Billing & GST Payment Verification',
                state: INTEGRATION_STATUS.paymentGateway,
                detail: 'Client creates recharge intents only; balance mutation gated on Super Admin / webhook verification.',
              },
            ].map((row) => (
              <div key={row.name} className="p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Database className="w-4 h-4 text-[#20AFBC] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#151B2B]">{row.name}</p>
                    <p className="text-[#788391] mt-0.5">{row.detail}</p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#151B2B] shrink-0">{row.state}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Contact Institutional Support" className="lg:col-span-5">
          {ticketSent ? (
            <div className="py-8 text-center space-y-2">
              <ShieldCheck className="w-7 h-7 text-[#16865B] mx-auto" />
              <p className="text-sm font-semibold text-[#151B2B]">Support request logged</p>
              <p className="text-xs text-[#788391]">
                Our academic onboarding desk will reply to {institution.email}.
              </p>
              <button
                type="button"
                onClick={() => setTicketSent(false)}
                className="mt-2 text-xs font-semibold text-[#20AFBC]"
              >
                Submit another request
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!subject.trim() || !message.trim()) return;
                setSubject('');
                setMessage('');
                setTicketSent(true);
              }}
              className="space-y-3.5"
            >
              <div>
                <label htmlFor="help-subj" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Topic
                </label>
                <input
                  id="help-subj"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Bulk scanner calibration or rubric setup"
                  className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
                />
              </div>
              <div>
                <label htmlFor="help-msg" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Details
                </label>
                <textarea
                  id="help-msg"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question or examination batch ID..."
                  className="w-full p-3 text-xs border border-[#E7EDF1] rounded-md"
                />
              </div>
              <button
                type="submit"
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Send Support Request</span>
              </button>
            </form>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
