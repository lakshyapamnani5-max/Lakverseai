import React, { useMemo, useState } from 'react';
import { Download, FileCheck2, RefreshCw, Send, Upload } from 'lucide-react';
import type { AnswerSheetEvaluation, InstitutionDataset } from '../../types/domain';
import { base64ToUint8Array, downloadPdfFromFirestore } from '../../services/firebaseClient';
import { canPublishEvaluation } from '../../utils/evaluationRules';
import {
  ApprovalStatusLabel,
  EmptyState,
  EvaluationStatusBadge,
  PageHeader,
  SearchFilterBar,
  SectionCard,
} from '../ui/SharedUI';
import { ReviewWorkspace } from '../evaluations/ReviewWorkspace';

type EvalTab = 'ALL' | 'PROCESSING' | 'COMPLETED' | 'REVIEW_REQUIRED' | 'FAILED' | 'PUBLISHED';

const PROCESSING_STATUSES = ['UPLOADED', 'QUEUED', 'PREPROCESSING', 'OCR', 'QUESTION_MAPPING', 'EVALUATING'];

export function EvaluationsPage({
  dataset,
  initialFilter,
  selectedEvaluationId,
  onSelectEvaluation,
  onSaveQuestionReview,
  onApproveEntireSheet,
  onPublishSheet,
  onRetryFailedEvaluation,
  onOpenUploadModal,
  onUpdateEvaluatedPdf,
}: {
  dataset: InstitutionDataset;
  initialFilter?: string;
  selectedEvaluationId: string | null;
  onSelectEvaluation: (id: string | null) => void;
  onSaveQuestionReview: (
    evaluationId: string,
    questionId: string,
    updates: {
      teacherFinalMarks: number;
      teacherFeedback: string;
      approved: boolean;
      flaggedForReevaluation: boolean;
    }
  ) => void;
  onApproveEntireSheet: (evaluationId: string) => void;
  onPublishSheet: (evaluationId: string) => void;
  onRetryFailedEvaluation: (evaluationId: string) => void;
  onOpenUploadModal: () => void;
  onUpdateEvaluatedPdf: (
    evaluationId: string,
    evaluatedPdfDocId: string,
    reportGeneratedAt: string
  ) => void;
}) {
  const [tab, setTab] = useState<EvalTab>(() => {
    if (
      initialFilter === 'REVIEW_REQUIRED' ||
      initialFilter === 'FAILED' ||
      initialFilter === 'PROCESSING' ||
      initialFilter === 'PUBLISHED' ||
      initialFilter === 'COMPLETED'
    ) {
      return initialFilter;
    }
    return 'ALL';
  });
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');

  const selectedEvaluation = useMemo(
    () => dataset.evaluations.find((e) => e.id === selectedEvaluationId) ?? null,
    [dataset.evaluations, selectedEvaluationId]
  );

  const counts = useMemo(() => {
    const evals = dataset.evaluations;
    return {
      ALL: evals.length,
      PROCESSING: evals.filter((e) => PROCESSING_STATUSES.includes(e.status)).length,
      COMPLETED: evals.filter((e) => e.status === 'APPROVED' || e.status === 'PUBLISHED').length,
      REVIEW_REQUIRED: evals.filter((e) => e.status === 'REVIEW_REQUIRED').length,
      FAILED: evals.filter((e) => e.status === 'FAILED').length,
      PUBLISHED: evals.filter((e) => e.status === 'PUBLISHED').length,
    };
  }, [dataset.evaluations]);

  const filteredEvaluations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.evaluations.filter((ev) => {
      if (tab === 'PROCESSING' && !PROCESSING_STATUSES.includes(ev.status)) return false;
      if (tab === 'COMPLETED' && ev.status !== 'APPROVED' && ev.status !== 'PUBLISHED') return false;
      if (tab === 'REVIEW_REQUIRED' && ev.status !== 'REVIEW_REQUIRED') return false;
      if (tab === 'FAILED' && ev.status !== 'FAILED') return false;
      if (tab === 'PUBLISHED' && ev.status !== 'PUBLISHED') return false;
      if (subjectFilter !== 'ALL' && ev.subjectId !== subjectFilter) return false;
      if (!q) return true;
      const student = dataset.students.find((s) => s.id === ev.studentId);
      const exam = dataset.examinations.find((e) => e.id === ev.examinationId);
      const studentName = (ev.studentNameOverride ?? student?.name ?? '').toLowerCase();
      const studentCode = (ev.studentCodeOverride ?? student?.studentCode ?? '').toLowerCase();
      const examName = (ev.examTitleOverride ?? exam?.name ?? '').toLowerCase();
      return (
        ev.id.toLowerCase().includes(q) ||
        studentName.includes(q) ||
        studentCode.includes(q) ||
        examName.includes(q)
      );
    });
  }, [dataset.evaluations, dataset.students, dataset.examinations, tab, subjectFilter, search]);

  const handleQuickDownloadReport = async (ev: AnswerSheetEvaluation) => {
    if (!ev.evaluatedPdfDocId) return;
    const res = await downloadPdfFromFirestore(ev.evaluatedPdfDocId);
    if (!res.ok || !res.pdfBase64) return;
    const bytes = base64ToUint8Array(res.pdfBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      (ev.pdfFileName || `${ev.id}.pdf`).replace(/\.pdf$/i, '') + '-evaluated-report.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (selectedEvaluation) {
    return (
      <ReviewWorkspace
        evaluation={selectedEvaluation}
        dataset={dataset}
        onBack={() => onSelectEvaluation(null)}
        onSaveQuestionReview={onSaveQuestionReview}
        onApproveEntireSheet={onApproveEntireSheet}
        onPublishSheet={onPublishSheet}
        onUpdateEvaluatedPdf={onUpdateEvaluatedPdf}
      />
    );
  }

  const tabs: { id: EvalTab; label: string }[] = [
    { id: 'ALL', label: 'All evaluations' },
    { id: 'REVIEW_REQUIRED', label: 'Awaiting teacher review' },
    { id: 'PROCESSING', label: 'Processing' },
    { id: 'COMPLETED', label: 'Completed' },
    { id: 'FAILED', label: 'Failed' },
    { id: 'PUBLISHED', label: 'Published' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evaluations"
        description="Upload single or bulk answer-sheet PDFs, review AI markings, and publish final results."
        actions={
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Answer Sheets</span>
          </button>
        }
      />

      {/* Status Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E7EDF1] rounded-lg">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                active
                  ? 'bg-[#151B2B] text-white'
                  : 'text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B]'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`tabular-nums text-[11px] ${
                  active ? 'text-[#20AFBC]' : 'text-[#788391]'
                }`}
              >
                {counts[item.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Evaluations Table */}
      <SectionCard noPadding>
        <div className="px-5 py-3.5 border-b border-[#E7EDF1]">
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            placeholder="Search by student, ID, or examination..."
          >
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter evaluations by subject"
              className="h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033]"
            >
              <option value="ALL">All subjects</option>
              {dataset.subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </SearchFilterBar>
        </div>

        {filteredEvaluations.length === 0 ? (
          <EmptyState
            title="No evaluations in this view"
            description="Upload one or more student answer-sheet PDFs to begin AI marking and review."
            icon={<FileCheck2 className="w-5 h-5" />}
            action={
              <button
                type="button"
                onClick={onOpenUploadModal}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Answer Sheets</span>
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Student & Sheet</th>
                  <th className="py-2.5 px-4">Examination</th>
                  <th className="py-2.5 px-4">Class / Subject</th>
                  <th className="py-2.5 px-4">Uploaded</th>
                  <th className="py-2.5 px-4">Processing Status</th>
                  <th className="py-2.5 px-4 text-right">Marks</th>
                  <th className="py-2.5 px-4">Approval</th>
                  <th className="py-2.5 px-4">Evaluator</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
                {filteredEvaluations.map((ev: AnswerSheetEvaluation) => {
                  const student = dataset.students.find((s) => s.id === ev.studentId);
                  const exam = dataset.examinations.find((e) => e.id === ev.examinationId);
                  const cls = dataset.classes.find((c) => c.id === ev.classId);
                  const sub = dataset.subjects.find((s) => s.id === ev.subjectId);
                  const teacher = dataset.teachers.find((t) => t.id === ev.assignedTeacherId);
                  const canPublish = canPublishEvaluation(ev).allowed;

                  const studentName = ev.studentNameOverride ?? student?.name ?? ev.studentId;
                  const studentCode = ev.studentCodeOverride ?? student?.studentCode ?? ev.id;
                  const examName = ev.examTitleOverride ?? exam?.name ?? 'PDF Evaluation';
                  const subjectName = ev.subjectNameOverride ?? sub?.name ?? 'General';

                  return (
                    <tr key={ev.id} className="hover:bg-[#F6F9FB]/70 transition-colors">
                      <td className="py-3 px-5">
                        <p className="font-semibold text-[#151B2B]">{studentName}</p>
                        <p className="text-[11px] text-[#788391] font-mono">
                          {studentCode} · {ev.pageCount}p
                          {ev.evaluatedPdfDocId ? ' + Report' : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 max-w-[220px]">
                        <p className="text-[#172033] truncate">{examName}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#172033]">{subjectName}</p>
                        <p className="text-[11px] text-[#788391]">{cls?.name ?? 'Standalone'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#788391] font-mono tabular-nums whitespace-nowrap">
                        {ev.uploadedAt}
                      </td>
                      <td className="py-3 px-4">
                        <EvaluationStatusBadge status={ev.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {ev.status === 'FAILED' || PROCESSING_STATUSES.includes(ev.status) ? (
                          <span className="text-xs text-[#788391]">—</span>
                        ) : (
                          <div>
                            <span className="font-semibold text-[#151B2B]">
                              {ev.finalMarks ?? ev.aiMarks}
                            </span>
                            <span className="text-xs text-[#788391]"> / {ev.maxMarks}</span>
                            {ev.finalMarks === null && (
                              <p className="text-[10px] text-[#D99428]">AI suggested</p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <ApprovalStatusLabel status={ev.approvalStatus} />
                      </td>
                      <td className="py-3 px-4 text-xs text-[#172033]">
                        {teacher?.name ?? 'Unassigned'}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {ev.evaluatedPdfDocId && (
                            <button
                              type="button"
                              onClick={() => handleQuickDownloadReport(ev)}
                              title="Download Evaluated PDF with Question-by-Question Report Page"
                              aria-label={`Download evaluated PDF for ${studentName}`}
                              className="p-1.5 text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded"
                            >
                              <Download className="w-3.5 h-3.5 text-[#20AFBC]" />
                            </button>
                          )}
                          {ev.status === 'FAILED' ? (
                            <button
                              type="button"
                              onClick={() => onRetryFailedEvaluation(ev.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Re-queue</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectEvaluation(ev.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded transition-colors"
                            >
                              {ev.status === 'REVIEW_REQUIRED' ? 'Review' : 'Inspect'}
                            </button>
                          )}
                          {canPublish && (
                            <button
                              type="button"
                              onClick={() => onPublishSheet(ev.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#151B2B] hover:bg-[#111827] rounded"
                            >
                              <Send className="w-3 h-3" />
                              <span>Publish</span>
                            </button>
                          )}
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
  );
}
