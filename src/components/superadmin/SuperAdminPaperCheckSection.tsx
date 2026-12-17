import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { AnswerSheetEvaluation, InstitutionDataset } from '../../types/domain';
import {
  base64ToUint8Array,
  downloadPdfFromFirestore,
  saveEvaluationRecordToFirestore,
  uint8ArrayToBase64,
  uploadPdfToFirestore,
} from '../../services/firebaseClient';
import { pdfEvaluationApi } from '../../services/platformServices';
import { countPdfPages } from '../../utils/pdfReportGenerator';
import { EmptyState, SectionCard } from '../ui/SharedUI';

type PipelineStep = 'idle' | 'uploading-original' | 'gemini-evaluating' | 'saving-report' | 'done';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function SuperAdminPaperCheckSection({
  datasets,
  standalonePaperChecks,
  onStandaloneCheckCreated,
  onTenantEvaluationCreated,
  onOpenTenantEvaluation,
}: {
  datasets: Record<string, InstitutionDataset>;
  standalonePaperChecks: AnswerSheetEvaluation[];
  onStandaloneCheckCreated: (evaluation: AnswerSheetEvaluation, firestoreSynced: boolean) => void;
  onTenantEvaluationCreated: (
    institutionId: string,
    evaluation: AnswerSheetEvaluation,
    pagesUsed: number,
    firestoreSynced: boolean
  ) => void;
  onOpenTenantEvaluation: (institutionId: string, evaluationId: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qpFileInputRef = useRef<HTMLInputElement>(null);
  const keyFileInputRef = useRef<HTMLInputElement>(null);
  const allDatasets = useMemo(() => Object.values(datasets), [datasets]);

  // Upload & evaluation form state
  const [targetScope, setTargetScope] = useState<string>('STANDALONE');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pdfBase64, setPdfBase64] = useState('');
  const [detectedPages, setDetectedPages] = useState(0);
  const [questionSheetDraft, setQuestionSheetDraft] = useState<{
    fileName: string;
    base64: string;
    pageCount: number;
  } | null>(null);
  const [answerKeyDraft, setAnswerKeyDraft] = useState<{
    fileName: string;
    base64: string;
    pageCount: number;
  } | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [examTitle, setExamTitle] = useState('Super Admin Paper Check');
  const [subjectName, setSubjectName] = useState('Physics');
  const [rubricInstructions, setRubricInstructions] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [step, setStep] = useState<PipelineStep>('idle');
  const [error, setError] = useState<string | null>(null);

  // Active inspected paper check
  const [activeCheckId, setActiveCheckId] = useState<string | null>(null);
  const [pdfViewMode, setPdfViewMode] = useState<'evaluated' | 'original'>('evaluated');
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Combine standalone Super Admin checks + tenant PDF evaluations for history
  const allPaperChecks = useMemo(() => {
    const tenantPdfEvals = allDatasets.flatMap((d) =>
      d.evaluations
        .filter((ev) => Boolean(ev.evaluatedPdfDocId || ev.originalPdfDocId))
        .map((ev) => ({
          evaluation: ev,
          institutionName: d.institution.name,
          institutionCode: d.institution.code,
          isStandalone: false,
        }))
    );
    const standaloneMapped = standalonePaperChecks.map((ev) => ({
      evaluation: ev,
      institutionName: 'Platform Standalone',
      institutionCode: 'SUPER-ADMIN',
      isStandalone: true,
    }));
    return [...standaloneMapped, ...tenantPdfEvals].sort((a, b) =>
      b.evaluation.uploadedAt.localeCompare(a.evaluation.uploadedAt)
    );
  }, [allDatasets, standalonePaperChecks]);

  const activeEntry = useMemo(() => {
    if (activeCheckId) {
      return allPaperChecks.find((item) => item.evaluation.id === activeCheckId) ?? null;
    }
    return allPaperChecks[0] ?? null;
  }, [allPaperChecks, activeCheckId]);

  const selectedTenantDataset =
    targetScope !== 'STANDALONE' ? datasets[targetScope] ?? null : null;

  const insufficientTenantCredits =
    Boolean(selectedTenantDataset) &&
    detectedPages > 0 &&
    selectedTenantDataset!.wallet.pagesRemaining < detectedPages;

  // Load inline PDF preview whenever active check or view mode changes
  useEffect(() => {
    const ev = activeEntry?.evaluation;
    if (!ev) {
      setPdfBlobUrl(null);
      return;
    }
    const targetDocId =
      pdfViewMode === 'evaluated'
        ? ev.evaluatedPdfDocId || ev.originalPdfDocId
        : ev.originalPdfDocId || ev.evaluatedPdfDocId;
    if (!targetDocId) {
      setPdfBlobUrl(null);
      return;
    }

    let cancelled = false;
    let currentUrl: string | null = null;
    setPdfLoading(true);
    setPdfError(null);

    downloadPdfFromFirestore(targetDocId)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.pdfBase64) {
          setPdfError(res.error || 'Could not load PDF preview.');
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
    activeEntry?.evaluation.id,
    activeEntry?.evaluation.evaluatedPdfDocId,
    activeEntry?.evaluation.originalPdfDocId,
    pdfViewMode,
  ]);

  const handleFileChosen = async (file: File | null) => {
    setError(null);
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF (.pdf) answer sheet file.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('PDF exceeds the 15 MB limit. Please compress or split the document.');
      return;
    }
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const pages = await countPdfPages(bytes);
      const b64 = uint8ArrayToBase64(bytes);
      setSelectedFile(file);
      setPdfBase64(b64);
      setDetectedPages(pages);
    } catch {
      setError('Could not read this PDF file. Please verify it is a valid, uncorrupted PDF.');
      setSelectedFile(null);
      setPdfBase64('');
      setDetectedPages(0);
    }
  };

  const handleReferencePdfChosen = async (
    kind: 'question_sheet' | 'answer_key',
    file: File | null
  ) => {
    setError(null);
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF (.pdf) reference document.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Reference PDF exceeds the 15 MB limit.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pageCount = await countPdfPages(bytes);
      const base64 = uint8ArrayToBase64(bytes);
      const draft = { fileName: file.name, base64, pageCount };
      if (kind === 'question_sheet') setQuestionSheetDraft(draft);
      else setAnswerKeyDraft(draft);
    } catch {
      setError('Could not parse the selected reference PDF.');
    }
  };

  const handleRunPaperCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedFile || !pdfBase64 || detectedPages <= 0) {
      setError('Upload a student answer-sheet PDF before running paper check.');
      return;
    }
    if (insufficientTenantCredits && selectedTenantDataset) {
      setError(
        `${selectedTenantDataset.institution.name} has only ${selectedTenantDataset.wallet.pagesRemaining.toLocaleString()} page credits remaining (${detectedPages} needed). Allocate credits or run in Standalone mode.`
      );
      return;
    }

    const evaluationId = `chk-${Date.now().toString().slice(-6)}`;
    const resolvedInstitutionId = selectedTenantDataset
      ? selectedTenantDataset.institution.id
      : 'platform-standalone';
    const resolvedInstitutionName = selectedTenantDataset
      ? selectedTenantDataset.institution.name
      : 'Lakverse.ai Super Admin Check';
    const resolvedStudentName = studentName.trim() || 'Student Answer Sheet';
    const resolvedStudentCode = studentCode.trim() || `CHK-${Date.now().toString().slice(-4)}`;
    const resolvedExamTitle = examTitle.trim() || 'Super Admin Paper Check';
    const resolvedSubject = subjectName.trim() || 'General';

    try {
      setStep('uploading-original');
      const origUpload = await uploadPdfToFirestore({
        institutionId: resolvedInstitutionId,
        evaluationId,
        kind: 'original',
        fileName: selectedFile.name,
        pdfBase64,
        pageCount: detectedPages,
        studentName: resolvedStudentName,
        examTitle: resolvedExamTitle,
      });

      setStep('gemini-evaluating');
      const apiRes = await pdfEvaluationApi.evaluatePdf({
        pdfBase64,
        fileName: selectedFile.name,
        questionSheetPdfBase64: questionSheetDraft?.base64,
        questionSheetFileName: questionSheetDraft?.fileName,
        answerKeyPdfBase64: answerKeyDraft?.base64,
        answerKeyFileName: answerKeyDraft?.fileName,
        institutionName: resolvedInstitutionName,
        examTitle: resolvedExamTitle,
        subjectName: resolvedSubject,
        studentName: resolvedStudentName,
        studentCode: resolvedStudentCode,
        evaluationId,
        rubricInstructions: rubricInstructions.trim() || undefined,
      });

      setStep('saving-report');
      const reportFileName = selectedFile.name.replace(/\.pdf$/i, '') + '-evaluated-report.pdf';
      const evalUpload = await uploadPdfToFirestore({
        institutionId: resolvedInstitutionId,
        evaluationId,
        kind: 'evaluated_with_report',
        fileName: reportFileName,
        pdfBase64: apiRes.evaluatedPdfBase64,
        pageCount: apiRes.totalPagesWithReport,
        studentName: resolvedStudentName,
        examTitle: resolvedExamTitle,
      });

      const newEval: AnswerSheetEvaluation = {
        id: evaluationId,
        institutionId: resolvedInstitutionId,
        examinationId: 'super-admin-paper-check',
        studentId: `stu-${evaluationId}`,
        subjectId: '',
        classId: '',
        batchId: '',
        uploadedAt: apiRes.evaluatedAt,
        status: 'REVIEW_REQUIRED',
        aiMarks: apiRes.aiMarks,
        finalMarks: null,
        maxMarks: apiRes.maxMarks,
        approvalStatus: 'PENDING',
        assignedTeacherId: '',
        pageCount: apiRes.pageCount,
        pages: [],
        questionEvaluations: apiRes.questionEvaluations,
        pdfFileName: selectedFile.name,
        originalPdfDocId: origUpload.docId,
        evaluatedPdfDocId: evalUpload.docId,
        questionSheetFileName: questionSheetDraft?.fileName,
        answerKeyFileName: answerKeyDraft?.fileName,
        reportGeneratedAt: apiRes.evaluatedAt,
        studentNameOverride: resolvedStudentName,
        studentCodeOverride: resolvedStudentCode,
        examTitleOverride: resolvedExamTitle,
        subjectNameOverride: resolvedSubject,
        overallSummary: apiRes.overallSummary,
        aiModelUsed: apiRes.aiModelUsed,
        firestoreSynced: origUpload.firestoreSynced && evalUpload.firestoreSynced,
      };

      await saveEvaluationRecordToFirestore(newEval);

      if (selectedTenantDataset) {
        onTenantEvaluationCreated(
          selectedTenantDataset.institution.id,
          newEval,
          apiRes.pageCount,
          Boolean(newEval.firestoreSynced)
        );
      } else {
        onStandaloneCheckCreated(newEval, Boolean(newEval.firestoreSynced));
      }

      setActiveCheckId(newEval.id);
      setPdfViewMode('evaluated');
      setSelectedFile(null);
      setPdfBase64('');
      setDetectedPages(0);
      setQuestionSheetDraft(null);
      setAnswerKeyDraft(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (qpFileInputRef.current) qpFileInputRef.current.value = '';
      if (keyFileInputRef.current) keyFileInputRef.current.value = '';
      setStep('done');
      setTimeout(() => setStep('idle'), 800);
    } catch (err) {
      setStep('idle');
      setError(
        err instanceof Error ? err.message : 'Paper check failed while communicating with Gemini.'
      );
    }
  };

  const handleDownloadPdf = async (ev: AnswerSheetEvaluation, kind: 'evaluated' | 'original') => {
    const docId =
      kind === 'evaluated' ? ev.evaluatedPdfDocId || ev.originalPdfDocId : ev.originalPdfDocId;
    if (!docId) return;
    const res = await downloadPdfFromFirestore(docId);
    if (!res.ok || !res.pdfBase64) {
      setPdfError(res.error || 'PDF download unavailable.');
      return;
    }
    const bytes = base64ToUint8Array(res.pdfBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = (ev.pdfFileName || ev.id).replace(/\.pdf$/i, '');
    a.href = url;
    a.download = kind === 'evaluated' ? `${baseName}-evaluated-report.pdf` : `${baseName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const busy = step !== 'idle' && step !== 'done';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Direct Upload & Gemini Paper Check Form */}
        <SectionCard
          title="Super Admin Paper Check"
          subtitle="Evaluate any student answer-sheet PDF against optional Question Sheet and Answer Key PDFs."
          className="xl:col-span-5"
        >
          <form onSubmit={handleRunPaperCheck} className="space-y-4">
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
              <label htmlFor="sa-pc-scope" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Evaluation Target Scope
              </label>
              <select
                id="sa-pc-scope"
                disabled={busy}
                value={targetScope}
                onChange={(e) => setTargetScope(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033] focus:border-[#20AFBC] focus:outline-none"
              >
                <option value="STANDALONE">Platform Standalone Check (No tenant credit deduction)</option>
                {allDatasets.map((d) => (
                  <option key={d.institution.id} value={d.institution.id}>
                    {d.institution.name} ({d.wallet.pagesRemaining.toLocaleString()} credits remaining)
                  </option>
                ))}
              </select>
            </div>

            {/* PDF Dropzone */}
            <div>
              <label className="block text-xs font-semibold text-[#151B2B] mb-1">
                Answer-Sheet PDF *
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                disabled={busy}
                onChange={(e) => handleFileChosen(e.target.files?.[0] ?? null)}
                className="hidden"
                aria-label="Upload PDF for Super Admin Paper Check"
              />

              {!selectedFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (!busy) handleFileChosen(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => !busy && fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
                    dragActive
                      ? 'border-[#20AFBC] bg-[#20AFBC]/5'
                      : 'border-[#D4DFE6] bg-[#F6F9FB]/70 hover:border-[#20AFBC]'
                  }`}
                >
                  <Upload className="w-5 h-5 text-[#20AFBC] mx-auto mb-1.5" />
                  <p className="text-xs font-semibold text-[#151B2B]">
                    Drop answer-sheet PDF here or click to browse
                  </p>
                  <p className="text-[11px] text-[#788391] mt-1">
                    Up to 15 MB · Stored in Firestore · Last-page report appended automatically
                  </p>
                </div>
              ) : (
                <div className="p-3 bg-[#F6F9FB] border border-[#20AFBC]/50 rounded-lg flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#151B2B] text-[#20AFBC] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#151B2B] truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#788391]">
                        {(selectedFile.size / 1024).toFixed(1)} KB · {detectedPages}{' '}
                        {detectedPages === 1 ? 'page' : 'pages'}
                      </p>
                    </div>
                  </div>
                  {!busy && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setPdfBase64('');
                        setDetectedPages(0);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      aria-label="Remove selected PDF"
                      className="p-1 text-[#788391] hover:text-[#D9534F]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Optional Question Sheet & Answer Key PDFs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
              <div>
                <input
                  ref={qpFileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => handleReferencePdfChosen('question_sheet', e.target.files?.[0] ?? null)}
                />
                <div className="p-2.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />
                    <span className="truncate text-[#172033]">
                      {questionSheetDraft
                        ? `${questionSheetDraft.fileName} (${questionSheetDraft.pageCount}p)`
                        : 'Question Sheet PDF (Opt.)'}
                    </span>
                  </div>
                  {questionSheetDraft ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setQuestionSheetDraft(null);
                        if (qpFileInputRef.current) qpFileInputRef.current.value = '';
                      }}
                      aria-label="Remove Question Sheet PDF"
                      className="text-[#788391] hover:text-[#D9534F] shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => qpFileInputRef.current?.click()}
                      className="font-semibold text-[#20AFBC] hover:underline shrink-0"
                    >
                      Attach
                    </button>
                  )}
                </div>
              </div>

              <div>
                <input
                  ref={keyFileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => handleReferencePdfChosen('answer_key', e.target.files?.[0] ?? null)}
                />
                <div className="p-2.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <BookCheck className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />
                    <span className="truncate text-[#172033]">
                      {answerKeyDraft
                        ? `${answerKeyDraft.fileName} (${answerKeyDraft.pageCount}p)`
                        : 'Answer Key PDF (Opt.)'}
                    </span>
                  </div>
                  {answerKeyDraft ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setAnswerKeyDraft(null);
                        if (keyFileInputRef.current) keyFileInputRef.current.value = '';
                      }}
                      aria-label="Remove Answer Key PDF"
                      className="text-[#788391] hover:text-[#D9534F] shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => keyFileInputRef.current?.click()}
                      className="font-semibold text-[#20AFBC] hover:underline shrink-0"
                    >
                      Attach
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sa-pc-student" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Student Name
                </label>
                <input
                  id="sa-pc-student"
                  disabled={busy}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sa-pc-code" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Roll / Student ID
                </label>
                <input
                  id="sa-pc-code"
                  disabled={busy}
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="e.g. XII-A-014"
                  className="w-full h-9 px-3 text-xs font-mono border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sa-pc-exam" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Examination Title
                </label>
                <input
                  id="sa-pc-exam"
                  disabled={busy}
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sa-pc-subject" className="block text-xs font-semibold text-[#151B2B] mb-1">
                  Subject
                </label>
                <input
                  id="sa-pc-subject"
                  disabled={busy}
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Physics / Math / Biology"
                  className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sa-pc-rubric" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Answer Key / Marking Rubric (Optional)
              </label>
              <textarea
                id="sa-pc-rubric"
                disabled={busy}
                rows={3}
                value={rubricInstructions}
                onChange={(e) => setRubricInstructions(e.target.value)}
                placeholder="Paste model answers, max marks per question, or step-marking rules..."
                className="w-full p-2.5 text-xs border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
              />
            </div>

            {busy && (
              <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1.5 text-xs">
                {[
                  { id: 'uploading-original', label: 'Uploading original PDF to Cloud Firestore' },
                  { id: 'gemini-evaluating', label: 'Checking answers with Gemini AI & awarding marks' },
                  { id: 'saving-report', label: 'Appending Question Report to last page & saving' },
                ].map((item, idx) => {
                  const order = ['uploading-original', 'gemini-evaluating', 'saving-report'];
                  const cur = order.indexOf(step);
                  const done = cur > idx;
                  const active = cur === idx;
                  return (
                    <div key={item.id} className="flex items-center gap-2">
                      {done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16865B] shrink-0" />
                      ) : active ? (
                        <Loader2 className="w-3.5 h-3.5 text-[#20AFBC] animate-spin shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-[#D4DFE6] inline-block shrink-0" />
                      )}
                      <span className={active ? 'font-semibold text-[#151B2B]' : done ? 'text-[#16865B]' : 'text-[#788391]'}>
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !selectedFile || insufficientTenantCredits}
              className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-50 rounded-md transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Evaluating Answer Sheet...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Check Paper, Annotate &amp; Append Report</span>
                </>
              )}
            </button>
          </form>
        </SectionCard>

        {/* Right: Active Checked Paper Report & Inline PDF Preview */}
        <SectionCard
          title={
            activeEntry
              ? `Paper Check Result — ${activeEntry.evaluation.studentNameOverride || activeEntry.evaluation.id}`
              : 'Checked Paper Inspector'
          }
          subtitle={
            activeEntry
              ? `${activeEntry.institutionName} · ${activeEntry.evaluation.examTitleOverride || 'Paper Check'} · ${activeEntry.evaluation.subjectNameOverride || 'General'}`
              : 'Upload an answer-sheet PDF on the left to inspect question-by-question scores and download the report PDF.'
          }
          action={
            activeEntry ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(activeEntry.evaluation, 'evaluated')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Report PDF</span>
                </button>
                {!activeEntry.isStandalone && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenTenantEvaluation(
                        activeEntry.evaluation.institutionId,
                        activeEntry.evaluation.id
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md whitespace-nowrap"
                  >
                    <span>Open Review</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : undefined
          }
          className="xl:col-span-7"
        >
          {!activeEntry ? (
            <EmptyState
              title="No paper checked yet"
              description="Upload a student PDF answer sheet using the Paper Check form to run Gemini AI evaluation and preview the generated last-page report."
              icon={<FileCheck2 className="w-5 h-5" />}
            />
          ) : (
            <div className="space-y-4">
              {/* Scorecard Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                  <p className="text-[11px] text-[#788391]">Total Score</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[#151B2B] mt-0.5">
                    {activeEntry.evaluation.aiMarks} / {activeEntry.evaluation.maxMarks}
                  </p>
                </div>
                <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                  <p className="text-[11px] text-[#788391]">Percentage</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[#20AFBC] mt-0.5">
                    {activeEntry.evaluation.maxMarks > 0
                      ? `${Math.round(
                          (activeEntry.evaluation.aiMarks / activeEntry.evaluation.maxMarks) * 100
                        )}%`
                      : '—'}
                  </p>
                </div>
                <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                  <p className="text-[11px] text-[#788391]">Questions Checked</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[#151B2B] mt-0.5">
                    {activeEntry.evaluation.questionEvaluations.length}
                  </p>
                </div>
                <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                  <p className="text-[11px] text-[#788391]">Pages (+ Report)</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[#151B2B] mt-0.5">
                    {activeEntry.evaluation.pageCount}p + Report
                  </p>
                </div>
              </div>

              {activeEntry.evaluation.overallSummary && (
                <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-xs text-[#172033]">
                  <span className="font-semibold text-[#151B2B]">Summary: </span>
                  {activeEntry.evaluation.overallSummary}
                </div>
              )}

              {/* Inline PDF Toggle & Preview */}
              <div className="border border-[#E7EDF1] rounded-md overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F6F9FB] border-b border-[#E7EDF1] flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded border border-[#E7EDF1] bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPdfViewMode('evaluated')}
                      className={`px-2.5 py-1 rounded font-semibold transition-colors ${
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
                      className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                        pdfViewMode === 'original'
                          ? 'bg-[#151B2B] text-white'
                          : 'text-[#4B5565] hover:text-[#151B2B]'
                      }`}
                    >
                      Original PDF
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(activeEntry.evaluation, pdfViewMode)}
                    className="text-[11px] font-semibold text-[#20AFBC] hover:underline inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download {pdfViewMode === 'evaluated' ? 'Report' : 'Original'}</span>
                  </button>
                </div>

                <div className="h-[340px] bg-[#EEF3F7] flex items-center justify-center">
                  {pdfLoading ? (
                    <div className="flex items-center gap-2 text-xs text-[#788391]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#20AFBC]" />
                      <span>Loading PDF preview...</span>
                    </div>
                  ) : pdfError ? (
                    <p className="text-xs text-[#D9534F] px-4 text-center">{pdfError}</p>
                  ) : pdfBlobUrl ? (
                    <object
                      data={pdfBlobUrl}
                      type="application/pdf"
                      className="w-full h-full"
                      aria-label="Evaluated answer-sheet PDF preview"
                    >
                      <div className="p-6 text-center space-y-2">
                        <p className="text-xs text-[#4B5565]">
                          Inline PDF preview is unavailable in this browser.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(activeEntry.evaluation, pdfViewMode)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#20AFBC] rounded"
                        >
                          Download PDF
                        </button>
                      </div>
                    </object>
                  ) : (
                    <p className="text-xs text-[#788391]">No PDF file attached.</p>
                  )}
                </div>
              </div>

              {/* Per-Question Breakdown */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#151B2B]">
                  Question-by-Question Evaluation ({activeEntry.evaluation.questionEvaluations.length})
                </p>
                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                  {activeEntry.evaluation.questionEvaluations.map((q) => {
                    const awarded = q.teacherFinalMarks ?? q.aiSuggestedMarks;
                    const sym = q.flaggedForReevaluation
                      ? '!'
                      : awarded >= q.maxMarks
                      ? '✓'
                      : awarded > 0
                      ? '~'
                      : '✗';
                    const markTone = q.flaggedForReevaluation
                      ? 'text-[#D9534F] bg-[#FFF5F5] border-[#D9534F]/40'
                      : awarded >= q.maxMarks
                      ? 'text-[#16865B] bg-[#F2FBF7] border-[#16865B]/40'
                      : awarded > 0
                      ? 'text-[#B87A14] bg-[#FFFBF2] border-[#D99428]/40'
                      : 'text-[#D9534F] bg-[#FFF5F5] border-[#D9534F]/40';
                    return (
                      <div
                        key={q.id}
                        className="p-3 bg-white border border-[#E7EDF1] rounded-md space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#151B2B]">
                            {q.questionNumber}{' '}
                            <span className="font-normal text-[#788391]">· Page {q.pageNumber}</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border font-mono font-bold tabular-nums ${markTone}`}
                          >
                            {sym} {awarded} / {q.maxMarks} marks
                          </span>
                        </div>
                        {q.annotation?.shortNote && (
                          <p className="text-[11px] font-medium text-[#20AFBC]">
                            Marking note: {q.annotation.shortNote}
                          </p>
                        )}
                        <p className="text-[11px] text-[#4B5565]">
                          <strong className="text-[#151B2B]">Extracted Answer: </strong>
                          {q.extractedAnswer}
                        </p>
                        <p className="text-[11px] text-[#788391]">
                          <strong className="text-[#151B2B]">Remarks: </strong>
                          {q.reasoning}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Recent Checked Papers History Table */}
      <SectionCard
        title="Checked Papers History"
        subtitle="All PDF answer sheets checked via Super Admin Paper Check or institutional workspaces"
        noPadding
      >
        {allPaperChecks.length === 0 ? (
          <EmptyState
            title="No checked papers recorded yet"
            description="Checked answer-sheet PDFs and their last-page reports will appear here for inspection and download."
            icon={<FileText className="w-5 h-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Student &amp; PDF</th>
                  <th className="py-2.5 px-4">Scope / Institution</th>
                  <th className="py-2.5 px-4">Examination</th>
                  <th className="py-2.5 px-4 text-right">Pages</th>
                  <th className="py-2.5 px-4 text-right">Score</th>
                  <th className="py-2.5 px-4">Checked At</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1]">
                {allPaperChecks.map((item) => {
                  const ev = item.evaluation;
                  const selected = activeEntry?.evaluation.id === ev.id;
                  return (
                    <tr
                      key={`${ev.institutionId}-${ev.id}`}
                      className={selected ? 'bg-[#20AFBC]/5' : 'hover:bg-[#F6F9FB]/60'}
                    >
                      <td className="py-3 px-5">
                        <p className="font-semibold text-[#151B2B]">
                          {ev.studentNameOverride || ev.studentId}
                        </p>
                        <p className="text-[11px] text-[#788391] font-mono">
                          {ev.pdfFileName || `${ev.id}.pdf`}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-[#172033]">{item.institutionName}</span>
                        <span className="block text-[11px] font-mono text-[#788391]">
                          {item.institutionCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#172033]">
                        {ev.examTitleOverride || 'Paper Check'}
                        <span className="block text-[11px] text-[#788391]">
                          {ev.subjectNameOverride || 'General'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5565]">
                        {ev.pageCount}p
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#151B2B]">
                        {ev.finalMarks ?? ev.aiMarks} / {ev.maxMarks}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#788391] whitespace-nowrap">
                        {ev.uploadedAt}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCheckId(ev.id);
                              setPdfViewMode('evaluated');
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(ev, 'evaluated')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded"
                          >
                            <Download className="w-3 h-3" />
                            <span>Report PDF</span>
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
  );
}
