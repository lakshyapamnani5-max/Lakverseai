import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  FileWarning,
  Flag,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AnswerSheetEvaluation, InstitutionDataset } from '../../types/domain';
import {
  base64ToUint8Array,
  downloadPdfFromFirestore,
  uint8ArrayToBase64,
  uploadPdfToFirestore,
} from '../../services/firebaseClient';
import {
  canPublishEvaluation,
  clampMarks,
  computeSheetTotals,
} from '../../utils/evaluationRules';
import { appendEvaluationReportToPdf } from '../../utils/pdfReportGenerator';
import { EvaluationStatusBadge } from '../ui/SharedUI';

export function ReviewWorkspace({
  evaluation,
  dataset,
  onBack,
  onSaveQuestionReview,
  onApproveEntireSheet,
  onPublishSheet,
  onUpdateEvaluatedPdf,
}: {
  evaluation: AnswerSheetEvaluation;
  dataset: InstitutionDataset;
  onBack: () => void;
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
  onUpdateEvaluatedPdf?: (
    evaluationId: string,
    evaluatedPdfDocId: string,
    reportGeneratedAt: string
  ) => void;
}) {
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [showRegions, setShowRegions] = useState(true);
  const [imageFailed, setImageFailed] = useState<Record<number, boolean>>({});

  // PDF viewer state for Firestore-backed PDFs
  const hasPdfDocument = Boolean(evaluation.evaluatedPdfDocId || evaluation.originalPdfDocId);
  const [pdfViewMode, setPdfViewMode] = useState<'evaluated' | 'original'>('evaluated');
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [rebuildingPdf, setRebuildingPdf] = useState(false);

  const student = dataset.students.find((s) => s.id === evaluation.studentId);
  const exam = dataset.examinations.find((e) => e.id === evaluation.examinationId);
  const subject = dataset.subjects.find((s) => s.id === evaluation.subjectId);
  const teacher = dataset.teachers.find((t) => t.id === evaluation.assignedTeacherId);

  const displayStudentName = evaluation.studentNameOverride || student?.name || evaluation.studentId;
  const displayStudentCode = evaluation.studentCodeOverride || student?.studentCode;
  const displayExamName = evaluation.examTitleOverride || exam?.name || 'Examination';
  const displaySubjectName = evaluation.subjectNameOverride || subject?.name || 'General';

  const activeQuestion = evaluation.questionEvaluations[activeQuestionIndex];
  const activePage = evaluation.pages[activePageIndex];

  const [draftMarks, setDraftMarks] = useState<string>(() =>
    activeQuestion
      ? String(activeQuestion.teacherFinalMarks ?? activeQuestion.aiSuggestedMarks)
      : '0'
  );
  const [draftFeedback, setDraftFeedback] = useState<string>(
    () => activeQuestion?.teacherFeedback ?? ''
  );

  // Load selected PDF (Evaluated with Report Page OR Original) from Firestore / cache
  useEffect(() => {
    if (!hasPdfDocument) {
      setPdfBlobUrl(null);
      return;
    }

    let cancelled = false;
    let currentUrl: string | null = null;
    const targetDocId =
      pdfViewMode === 'evaluated'
        ? evaluation.evaluatedPdfDocId || evaluation.originalPdfDocId
        : evaluation.originalPdfDocId || evaluation.evaluatedPdfDocId;

    if (!targetDocId) return;

    setPdfLoading(true);
    setPdfError(null);

    downloadPdfFromFirestore(targetDocId)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.pdfBase64) {
          setPdfError(res.error || 'Could not load PDF document from Firestore.');
          setPdfBlobUrl(null);
          return;
        }
        const bytes = base64ToUint8Array(res.pdfBase64);
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        currentUrl = URL.createObjectURL(blob);
        setPdfBlobUrl(currentUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setPdfError(err instanceof Error ? err.message : 'Unable to load PDF preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [
    hasPdfDocument,
    pdfViewMode,
    evaluation.evaluatedPdfDocId,
    evaluation.originalPdfDocId,
  ]);

  const handleDownloadPdf = async (kind: 'evaluated' | 'original') => {
    const targetDocId =
      kind === 'evaluated'
        ? evaluation.evaluatedPdfDocId || evaluation.originalPdfDocId
        : evaluation.originalPdfDocId;
    if (!targetDocId) return;

    const res = await downloadPdfFromFirestore(targetDocId);
    if (!res.ok || !res.pdfBase64) {
      setPdfError(res.error || 'PDF download unavailable.');
      return;
    }

    const bytes = base64ToUint8Array(res.pdfBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = (evaluation.pdfFileName || `${displayStudentName}-${evaluation.id}`).replace(
      /\.pdf$/i,
      ''
    );
    a.href = url;
    a.download = kind === 'evaluated' ? `${baseName}-evaluated-report.pdf` : `${baseName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRebuildReportPage = async () => {
    if (!evaluation.originalPdfDocId || rebuildingPdf) return;
    setRebuildingPdf(true);
    setPdfError(null);

    try {
      const origRes = await downloadPdfFromFirestore(evaluation.originalPdfDocId);
      if (!origRes.ok || !origRes.pdfBase64) {
        throw new Error(origRes.error || 'Original PDF not found to regenerate report page.');
      }
      const originalBytes = base64ToUint8Array(origRes.pdfBase64);
      const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const approvalLabel =
        evaluation.status === 'PUBLISHED'
          ? 'PUBLISHED FINAL RESULT'
          : evaluation.status === 'APPROVED'
          ? 'TEACHER APPROVED'
          : 'TEACHER REVIEW IN PROGRESS';

      const appended = await appendEvaluationReportToPdf(originalBytes, {
        institutionName: dataset.institution.name,
        examTitle: displayExamName,
        subjectName: displaySubjectName,
        studentName: displayStudentName,
        studentCode: displayStudentCode,
        evaluationId: evaluation.id,
        evaluatedAt: generatedAt,
        approvalLabel,
        aiModelUsed: evaluation.aiModelUsed,
        overallSummary: evaluation.overallSummary,
        questionSheetFileName: evaluation.questionSheetFileName,
        answerKeyFileName: evaluation.answerKeyFileName,
        annotateAnswerPages: true,
        questionEvaluations: evaluation.questionEvaluations,
      });

      const updatedBase64 = uint8ArrayToBase64(appended.pdfBytes);
      const reportFileName =
        (evaluation.pdfFileName || `${evaluation.id}.pdf`).replace(/\.pdf$/i, '') +
        '-evaluated-report.pdf';

      const uploaded = await uploadPdfToFirestore({
        institutionId: dataset.institution.id,
        evaluationId: evaluation.id,
        kind: 'evaluated_with_report',
        fileName: reportFileName,
        pdfBase64: updatedBase64,
        pageCount: appended.totalPages,
        studentName: displayStudentName,
        examTitle: displayExamName,
      });

      onUpdateEvaluatedPdf?.(evaluation.id, uploaded.docId, generatedAt);
      setPdfViewMode('evaluated');
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Failed to rebuild report page.');
    } finally {
      setRebuildingPdf(false);
    }
  };

  // Synchronize draft inputs when changing question
  const selectQuestion = (index: number) => {
    const q = evaluation.questionEvaluations[index];
    if (!q) return;
    setActiveQuestionIndex(index);
    setDraftMarks(String(q.teacherFinalMarks ?? q.aiSuggestedMarks));
    setDraftFeedback(q.teacherFeedback);
    const matchedPageIdx = evaluation.pages.findIndex((p) => p.pageNumber === q.pageNumber);
    if (matchedPageIdx >= 0) {
      setActivePageIndex(matchedPageIdx);
    }
  };

  const totals = useMemo(
    () => computeSheetTotals(evaluation.questionEvaluations),
    [evaluation.questionEvaluations]
  );

  const publishCheck = useMemo(() => canPublishEvaluation(evaluation), [evaluation]);

  const handleApproveQuestion = (moveNext: boolean) => {
    if (!activeQuestion) return;
    const numeric = clampMarks(Number(draftMarks), activeQuestion.maxMarks);
    setDraftMarks(String(numeric));
    onSaveQuestionReview(evaluation.id, activeQuestion.id, {
      teacherFinalMarks: numeric,
      teacherFeedback: draftFeedback,
      approved: true,
      flaggedForReevaluation: false,
    });
    if (moveNext && activeQuestionIndex < evaluation.questionEvaluations.length - 1) {
      selectQuestion(activeQuestionIndex + 1);
    }
  };

  const handleFlagQuestion = () => {
    if (!activeQuestion) return;
    const numeric = clampMarks(Number(draftMarks), activeQuestion.maxMarks);
    onSaveQuestionReview(evaluation.id, activeQuestion.id, {
      teacherFinalMarks: numeric,
      teacherFeedback:
        draftFeedback || 'Flagged by teacher for re-evaluation due to ambiguous marking evidence.',
      approved: false,
      flaggedForReevaluation: true,
    });
  };

  return (
    <div className="space-y-4">
      {/* Workspace Header Bar */}
      <div className="bg-white border border-[#E7EDF1] rounded-lg px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to evaluations"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#172033] bg-[#F6F9FB] border border-[#E7EDF1] rounded-md hover:border-[#20AFBC] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-base font-bold text-[#151B2B] truncate">
                {displayStudentName}
              </h1>
              {displayStudentCode && (
                <span className="text-xs font-mono text-[#788391]">
                  {displayStudentCode}
                </span>
              )}
              <span aria-hidden="true" className="text-[#E7EDF1]">|</span>
              <EvaluationStatusBadge status={evaluation.status} />
            </div>
            <p className="text-xs text-[#788391] truncate mt-0.5">
              {displayExamName} · {displaySubjectName} · {evaluation.id.toUpperCase()} · {teacher?.name ?? 'Unassigned'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="text-right pr-3 border-r border-[#E7EDF1]">
            <p className="text-[11px] text-[#788391]">Deterministic Total</p>
            <p className="text-sm font-bold text-[#151B2B] tabular-nums font-mono">
              {totals.finalTotal} / {totals.maxTotal || evaluation.maxMarks}
              <span className="text-[11px] font-normal text-[#788391] ml-1.5">
                (AI: {totals.aiTotal})
              </span>
            </p>
          </div>

          {hasPdfDocument && (
            <button
              type="button"
              onClick={() => handleDownloadPdf('evaluated')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#20AFBC]" />
              <span>Download Report PDF</span>
            </button>
          )}

          {evaluation.status !== 'APPROVED' && evaluation.status !== 'PUBLISHED' && (
            <button
              type="button"
              onClick={() => onApproveEntireSheet(evaluation.id)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve Sheet Marks</span>
            </button>
          )}

          <button
            type="button"
            disabled={!publishCheck.allowed}
            onClick={() => onPublishSheet(evaluation.id)}
            title={publishCheck.reason ?? 'Publish teacher-approved result'}
            className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              publishCheck.allowed
                ? 'bg-[#151B2B] text-white hover:bg-[#111827]'
                : 'bg-[#F6F9FB] text-[#788391] border border-[#E7EDF1] cursor-not-allowed'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{evaluation.status === 'PUBLISHED' ? 'Published' : 'Publish Result'}</span>
          </button>
        </div>
      </div>

      {/* Split-Screen Examination Review Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: PDF Document Viewer (with Stamped Markings & Appended Last-Page Report) OR Scanned Image Viewer */}
        <section
          aria-label="Original handwritten answer-sheet viewer"
          className="xl:col-span-6 bg-white border border-[#E7EDF1] rounded-lg overflow-hidden flex flex-col"
        >
          {hasPdfDocument ? (
            <>
              {/* PDF Toolbar */}
              <div className="px-4 py-2.5 border-b border-[#E7EDF1] bg-[#F6F9FB]/70 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 bg-white border border-[#E7EDF1] rounded-md">
                  <button
                    type="button"
                    onClick={() => setPdfViewMode('evaluated')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                      pdfViewMode === 'evaluated'
                        ? 'bg-[#151B2B] text-white'
                        : 'text-[#4B5565] hover:text-[#151B2B]'
                    }`}
                  >
                    Annotated PDF (+ Markings &amp; Report)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfViewMode('original')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                      pdfViewMode === 'original'
                        ? 'bg-[#151B2B] text-white'
                        : 'text-[#4B5565] hover:text-[#151B2B]'
                    }`}
                  >
                    Original PDF
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={rebuildingPdf || !evaluation.originalPdfDocId}
                    onClick={handleRebuildReportPage}
                    title="Re-stamp updated teacher marks, annotations, and final report onto the PDF"
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded disabled:opacity-50"
                  >
                    {rebuildingPdf ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[#20AFBC]" />
                    ) : (
                      <RefreshCw className="w-3 h-3 text-[#20AFBC]" />
                    )}
                    <span>Update Markings &amp; Report</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(pdfViewMode)}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              {/* Stamped Sheet Markings Quick-Jump Strip */}
              {evaluation.questionEvaluations.length > 0 && (
                <div className="px-4 py-2 border-b border-[#E7EDF1] bg-white flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#788391] mr-1">
                    Sheet Markings:
                  </span>
                  {evaluation.questionEvaluations.map((q, idx) => {
                    const awarded =
                      q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks;
                    const sym = q.flaggedForReevaluation
                      ? '!'
                      : awarded >= q.maxMarks
                      ? '✓'
                      : awarded > 0
                      ? '~'
                      : '✗';
                    const tone = q.flaggedForReevaluation
                      ? 'border-[#D9534F]/50 text-[#D9534F] bg-[#FFF5F5]'
                      : awarded >= q.maxMarks
                      ? 'border-[#16865B]/45 text-[#16865B] bg-[#F2FBF7]'
                      : awarded > 0
                      ? 'border-[#D99428]/50 text-[#B87A14] bg-[#FFFBF2]'
                      : 'border-[#D9534F]/45 text-[#D9534F] bg-[#FFF5F5]';
                    const active = idx === activeQuestionIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => selectQuestion(idx)}
                        title={
                          q.teacherFeedback ||
                          q.annotation?.shortNote ||
                          `Page ${q.pageNumber}: ${awarded}/${q.maxMarks}`
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded border transition-all ${tone} ${
                          active ? 'ring-1 ring-[#151B2B]' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        <span>{sym}</span>
                        <span>{q.questionNumber}</span>
                        <span>
                          {awarded}/{q.maxMarks}
                        </span>
                        <span className="text-[10px] opacity-75">P{q.pageNumber}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* PDF Document Preview Canvas */}
              <div className="bg-[#EEF3F6] min-h-[600px] flex flex-col">
                {pdfLoading ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                    <Loader2 className="w-7 h-7 text-[#20AFBC] animate-spin mb-2" />
                    <p className="text-xs font-semibold text-[#151B2B]">
                      Loading PDF from Firebase Firestore...
                    </p>
                  </div>
                ) : pdfError ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                    <FileWarning className="w-8 h-8 text-[#D9534F] mb-2" />
                    <p className="text-xs font-semibold text-[#151B2B]">{pdfError}</p>
                  </div>
                ) : pdfBlobUrl ? (
                  <object
                    data={pdfBlobUrl}
                    type="application/pdf"
                    aria-label={`${displayStudentName} ${pdfViewMode === 'evaluated' ? 'Evaluated Report PDF' : 'Original Answer Sheet PDF'}`}
                    className="w-full h-[640px] bg-white"
                  >
                    <div className="h-[640px] flex flex-col items-center justify-center p-8 text-center bg-[#F6F9FB]">
                      <FileCheck2 className="w-9 h-9 text-[#20AFBC] mb-3" />
                      <p className="text-sm font-semibold text-[#151B2B]">
                        {pdfViewMode === 'evaluated'
                          ? 'Evaluated PDF with Question-by-Question Report Ready'
                          : 'Original Uploaded Answer-Sheet PDF Ready'}
                      </p>
                      <p className="text-xs text-[#788391] mt-1 max-w-sm">
                        Inline PDF preview is disabled in this browser context. Download the PDF directly to view all {evaluation.pageCount} answer page(s) and the appended evaluation report page.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(pdfViewMode)}
                        className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Evaluated Report PDF</span>
                      </button>
                    </div>
                  </object>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                    <FileText className="w-8 h-8 text-[#788391] mb-2" />
                    <p className="text-xs text-[#788391]">PDF preview unavailable.</p>
                  </div>
                )}

                <div className="px-4 py-2.5 bg-white border-t border-[#E7EDF1] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#788391]">
                  <span className="inline-flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-[#16865B]" />
                    <span>
                      <strong className="text-[#151B2B] font-semibold">
                        {evaluation.pdfFileName || 'answer-sheet.pdf'}
                      </strong>{' '}
                      · {evaluation.pageCount} answer page(s) + appended last-page question report
                    </span>
                  </span>
                  {evaluation.reportGeneratedAt && (
                    <span className="font-mono tabular-nums">
                      Report updated {evaluation.reportGeneratedAt}
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Legacy Scanned Image Viewer Toolbar */}
              <div className="px-4 py-2.5 border-b border-[#E7EDF1] bg-[#F6F9FB]/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(60, z - 15))}
                    aria-label="Zoom out answer sheet"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] hover:border-[#20AFBC]"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono tabular-nums text-[#151B2B] w-12 text-center">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 15))}
                    aria-label="Zoom in answer sheet"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] hover:border-[#20AFBC]"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                    aria-label="Rotate answer sheet counter-clockwise"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] hover:border-[#20AFBC] ml-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    aria-label="Rotate answer sheet clockwise"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] hover:border-[#20AFBC]"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRegions((s) => !s)}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 ml-1 text-[11px] font-medium rounded border transition-colors ${
                      showRegions
                        ? 'bg-[#20AFBC]/10 border-[#20AFBC] text-[#151B2B]'
                        : 'bg-white border-[#E7EDF1] text-[#788391]'
                    }`}
                  >
                    {showRegions ? <Eye className="w-3 h-3 text-[#20AFBC]" /> : <EyeOff className="w-3 h-3" />}
                    <span>Regions</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activePageIndex === 0}
                    onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
                    aria-label="Previous scanned page"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono tabular-nums text-[#172033] px-1">
                    Page {evaluation.pages.length ? activePageIndex + 1 : 0} / {evaluation.pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={activePageIndex >= evaluation.pages.length - 1}
                    onClick={() =>
                      setActivePageIndex((i) => Math.min(evaluation.pages.length - 1, i + 1))
                    }
                    aria-label="Next scanned page"
                    className="p-1.5 rounded border border-[#E7EDF1] bg-white text-[#172033] disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Main Scanned Sheet Canvas */}
              <div className="bg-[#EEF3F6] p-4 overflow-auto min-h-[540px] max-h-[680px] flex items-start justify-center">
                {!activePage ? (
                  <div className="my-auto text-center p-8">
                    <FileWarning className="w-8 h-8 text-[#D9534F] mx-auto mb-2" />
                    <p className="text-sm font-semibold text-[#151B2B]">No scanned pages available</p>
                    <p className="text-xs text-[#788391] mt-1 max-w-xs">
                      {evaluation.failureReason ?? 'Answer-sheet scan is pending preprocessing.'}
                    </p>
                  </div>
                ) : (
                  <div
                    className="relative bg-white shadow-sm border border-[#D2DCE3] transition-transform duration-150 origin-top"
                    style={{
                      width: `${zoom}%`,
                      maxWidth: zoom <= 100 ? '560px' : 'none',
                      transform: `rotate(${rotation}deg)`,
                    }}
                  >
                    {imageFailed[activePage.pageNumber] ? (
                      <div className="aspect-[3/4] flex flex-col items-center justify-center p-8 text-center bg-[#F6F9FB]">
                        <FileWarning className="w-8 h-8 text-[#788391] mb-2" />
                        <p className="text-xs font-semibold text-[#151B2B]">
                          Scanned Page {activePage.pageNumber} Preview
                        </p>
                        <p className="text-[11px] text-[#788391] mt-1">
                          Handwritten scan image unavailable in current preview session.
                        </p>
                      </div>
                    ) : (
                      <img
                        src={activePage.imageUrl}
                        alt={`Handwritten answer sheet page ${activePage.pageNumber} for ${displayStudentName}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setImageFailed((prev) => ({ ...prev, [activePage.pageNumber]: true }))
                        }
                        className="w-full h-auto block select-none"
                      />
                    )}

                    {/* Highlighted Mapped Answer Regions + Visual Markings */}
                    {showRegions &&
                      activePage.highlightRegions.map((region) => {
                        const matchedQ = evaluation.questionEvaluations.find(
                          (q) => q.questionNumber === region.questionNumber
                        );
                        const awarded = matchedQ
                          ? matchedQ.teacherFinalMarks ?? matchedQ.aiSuggestedMarks
                          : null;
                        const maxM = matchedQ?.maxMarks ?? null;
                        const sym = matchedQ?.flaggedForReevaluation
                          ? '!'
                          : awarded !== null && maxM !== null
                          ? awarded >= maxM
                            ? '✓'
                            : awarded > 0
                            ? '~'
                            : '✗'
                          : '✓';
                        const borderColor = matchedQ?.flaggedForReevaluation
                          ? 'border-[#D9534F] bg-[#D9534F]/8'
                          : awarded !== null && maxM !== null && awarded >= maxM
                          ? 'border-[#16865B] bg-[#16865B]/8'
                          : awarded !== null && awarded > 0
                          ? 'border-[#D99428] bg-[#D99428]/8'
                          : 'border-[#20AFBC] bg-[#20AFBC]/8';
                        const pillBg = matchedQ?.flaggedForReevaluation
                          ? 'bg-[#D9534F]'
                          : awarded !== null && maxM !== null && awarded >= maxM
                          ? 'bg-[#16865B]'
                          : awarded !== null && awarded > 0
                          ? 'bg-[#D99428]'
                          : 'bg-[#151B2B]';
                        const note =
                          matchedQ?.teacherFeedback || matchedQ?.annotation?.shortNote;

                        return (
                          <div
                            key={region.id}
                            style={{
                              top: `${region.topPct}%`,
                              left: `${region.leftPct}%`,
                              width: `${region.widthPct}%`,
                              height: `${region.heightPct}%`,
                            }}
                            className={`absolute border-2 pointer-events-none rounded-sm ${borderColor}`}
                          >
                            <span
                              className={`absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-semibold text-white rounded-xs whitespace-nowrap shadow-xs ${pillBg}`}
                            >
                              {sym} {region.label}
                              {awarded !== null && maxM !== null ? ` · ${awarded}/${maxM}` : ''}
                            </span>
                            {note && (
                              <span className="absolute bottom-1 right-1 max-w-[85%] px-1.5 py-0.5 text-[10px] bg-white/95 text-[#151B2B] border border-[#E7EDF1] rounded-xs truncate shadow-xs">
                                {note}
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Page Thumbnails Strip */}
              {evaluation.pages.length > 0 && (
                <div className="px-4 py-3 border-t border-[#E7EDF1] bg-white flex items-center gap-3 overflow-x-auto">
                  {evaluation.pages.map((page, idx) => {
                    const selected = idx === activePageIndex;
                    return (
                      <button
                        key={page.pageNumber}
                        type="button"
                        onClick={() => setActivePageIndex(idx)}
                        className={`flex items-center gap-2.5 p-1.5 pr-3 rounded-md border text-left transition-colors shrink-0 ${
                          selected
                            ? 'border-[#20AFBC] bg-[#20AFBC]/5'
                            : 'border-[#E7EDF1] hover:border-[#B5C3CD]'
                        }`}
                      >
                        <img
                          src={page.imageUrl}
                          alt={`Thumbnail page ${page.pageNumber}`}
                          referrerPolicy="no-referrer"
                          className="w-9 h-12 object-cover rounded-xs border border-[#E7EDF1]"
                        />
                        <div>
                          <p className="text-xs font-semibold text-[#151B2B]">
                            Page {page.pageNumber}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-[#788391]">
                            OCR {Math.round(page.ocrConfidence * 100)}%
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* RIGHT PANEL: AI Evaluation, Rubric Breakdown & Teacher Controls */}
        <section
          aria-label="Evaluation rubric and teacher approval controls"
          className="xl:col-span-6 bg-white border border-[#E7EDF1] rounded-lg overflow-hidden flex flex-col"
        >
          {!activeQuestion ? (
            <div className="p-8 text-center">
              <AlertTriangle className="w-8 h-8 text-[#D99428] mx-auto mb-2" />
              <h2 className="text-sm font-semibold text-[#151B2B]">
                Evaluation not ready for review
              </h2>
              <p className="text-xs text-[#788391] mt-1 max-w-sm mx-auto">
                {evaluation.failureReason ??
                  'This answer sheet is currently moving through OCR and rubric mapping.'}
              </p>
            </div>
          ) : (
            <>
              {/* Question Navigation Header */}
              <div className="px-5 py-3 border-b border-[#E7EDF1] bg-[#F6F9FB]/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {evaluation.questionEvaluations.map((q, idx) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => selectQuestion(idx)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                        idx === activeQuestionIndex
                          ? 'bg-[#151B2B] text-white border-[#151B2B]'
                          : q.approved
                          ? 'bg-white text-[#16865B] border-[#16865B]/40'
                          : 'bg-white text-[#172033] border-[#E7EDF1]'
                      }`}
                    >
                      {q.questionNumber}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeQuestionIndex === 0}
                    onClick={() => selectQuestion(activeQuestionIndex - 1)}
                    className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeQuestionIndex >= evaluation.questionEvaluations.length - 1}
                    onClick={() => selectQuestion(activeQuestionIndex + 1)}
                    className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Evaluation Details */}
              <div className="p-5 space-y-5 overflow-y-auto max-h-[680px]">
                {/* Overall Gemini Summary Banner */}
                {evaluation.overallSummary && (
                  <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                    <p className="text-[11px] font-semibold text-[#151B2B] mb-1">
                      Overall Evaluation Summary
                    </p>
                    <p className="text-xs text-[#4B5565] leading-relaxed">
                      {evaluation.overallSummary}
                    </p>
                  </div>
                )}

                {/* Question Title + Confidence */}
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#20AFBC]">
                      {activeQuestion.questionNumber} · Page {activeQuestion.pageNumber} · Max {activeQuestion.maxMarks} marks
                    </p>
                    <h2 className="text-sm font-semibold text-[#151B2B] mt-1">
                      {activeQuestion.questionPrompt}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-[#788391]">OCR Confidence</p>
                    <p
                      className={`text-sm font-bold font-mono tabular-nums ${
                        activeQuestion.confidence < 0.85 ? 'text-[#D99428]' : 'text-[#16865B]'
                      }`}
                    >
                      {Math.round(activeQuestion.confidence * 100)}%
                    </p>
                  </div>
                </div>

                {activeQuestion.unclearHandwritingFlag && (
                  <div className="p-3 bg-[#FFFDF7] border border-[#D99428]/50 rounded-md flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="w-4 h-4 text-[#D99428] shrink-0 mt-0.5" />
                    <p className="text-[#172033]">
                      <strong className="font-semibold">Handwriting Flagged:</strong> Unclear notation or ambiguous symbol detected. Verify the PDF before approving marks.
                    </p>
                  </div>
                )}

                {/* Extracted Handwritten Answer */}
                <div>
                  <p className="text-xs font-semibold text-[#151B2B] mb-1.5">
                    Extracted Student Answer (Gemini OCR)
                  </p>
                  <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-xs text-[#172033] leading-relaxed whitespace-pre-line font-mono">
                    {activeQuestion.extractedAnswer}
                  </div>
                </div>

                {/* Model Answer */}
                <div>
                  <p className="text-xs font-semibold text-[#151B2B] mb-1.5">
                    Model Answer Reference
                  </p>
                  <p className="text-xs text-[#4B5565] leading-relaxed bg-white border border-[#E7EDF1] rounded-md p-3">
                    {activeQuestion.modelAnswer}
                  </p>
                </div>

                {/* Marking Criteria Table */}
                <div>
                  <p className="text-xs font-semibold text-[#151B2B] mb-1.5">
                    Marking Criteria & Partial Marks
                  </p>
                  <div className="border border-[#E7EDF1] rounded-md overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F6F9FB] border-b border-[#E7EDF1] text-[11px] text-[#788391]">
                          <th className="py-2 px-3 font-semibold">Criterion</th>
                          <th className="py-2 px-3 text-right font-semibold">AI Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7EDF1]">
                        {activeQuestion.criteria.map((c, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 text-[#172033]">{c.label}</td>
                            <td
                              className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                c.met ? 'text-[#16865B]' : 'text-[#D99428]'
                              }`}
                            >
                              {c.awardedMarks} / {c.maxMarks}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* AI Evaluation Reasoning & Evidence */}
                <div className="space-y-2.5 pt-1">
                  <div>
                    <p className="text-xs font-semibold text-[#151B2B]">AI Evaluation Reasoning</p>
                    <p className="text-xs text-[#4B5565] leading-relaxed mt-1">
                      {activeQuestion.reasoning}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#151B2B]">
                      Evidence Extracted from Student Answer
                    </p>
                    <p className="text-xs text-[#172033] font-mono bg-[#F6F9FB] px-3 py-2 rounded border border-[#E7EDF1] mt-1">
                      &ldquo;{activeQuestion.evidenceQuote}&rdquo;
                    </p>
                  </div>
                </div>

                {/* Teacher Marks Override & Feedback Form */}
                <div className="pt-4 border-t border-[#E7EDF1] space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <p className="text-xs text-[#788391]">AI Suggested Marks</p>
                      <p className="text-lg font-bold text-[#151B2B] font-mono tabular-nums mt-0.5">
                        {activeQuestion.aiSuggestedMarks} / {activeQuestion.maxMarks}
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="teacher-final-marks"
                        className="block text-xs font-semibold text-[#151B2B] mb-1"
                      >
                        Teacher Final Marks (0 – {activeQuestion.maxMarks})
                      </label>
                      <input
                        id="teacher-final-marks"
                        type="number"
                        step="0.5"
                        min={0}
                        max={activeQuestion.maxMarks}
                        value={draftMarks}
                        onChange={(e) => setDraftMarks(e.target.value)}
                        className="w-full h-9 px-3 text-sm font-mono tabular-nums font-semibold bg-white border border-[#E7EDF1] rounded-md text-[#151B2B] focus:border-[#20AFBC] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-feedback-input"
                      className="block text-xs font-semibold text-[#151B2B] mb-1"
                    >
                      Teacher Feedback for Student
                    </label>
                    <textarea
                      id="teacher-feedback-input"
                      rows={3}
                      value={draftFeedback}
                      onChange={(e) => setDraftFeedback(e.target.value)}
                      placeholder="Add constructive remarks, partial credit justification, or conceptual guidance..."
                      className="w-full p-3 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
                    />
                  </div>

                  {/* Teacher Decision Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleFlagQuestion}
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#D9534F] bg-white border border-[#D9534F]/35 hover:bg-[#FFF5F5] rounded-md transition-colors"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Flag for Re-evaluation</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveQuestion(false)}
                        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve Marks</span>
                      </button>

                      {activeQuestionIndex < evaluation.questionEvaluations.length - 1 && (
                        <button
                          type="button"
                          onClick={() => handleApproveQuestion(true)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#151B2B] hover:bg-[#111827] rounded-md transition-colors"
                        >
                          <span>Approve & Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
