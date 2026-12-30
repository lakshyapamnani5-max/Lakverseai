import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type { AnswerSheetEvaluation, InstitutionDataset } from '../../types/domain';
import {
  downloadPdfFromFirestore,
  saveEvaluationRecordToFirestore,
  uint8ArrayToBase64,
  uploadPdfToFirestore,
} from '../../services/firebaseClient';
import { pdfEvaluationApi } from '../../services/platformServices';
import { matchPdfFileToStudent } from '../../utils/bulkMatching';
import { countPdfPages } from '../../utils/pdfReportGenerator';
import { ModalDialog } from '../ui/SharedUI';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const BULK_CONCURRENCY = 2;

type QueueItemStatus =
  | 'queued'
  | 'uploading'
  | 'checking'
  | 'saving'
  | 'done'
  | 'error';

interface QueuedPdfItem {
  localId: string;
  fileName: string;
  fileSizeBytes: number;
  base64: string;
  pageCount: number;
  studentId: string;
  manualStudentName: string;
  manualStudentCode: string;
  status: QueueItemStatus;
  error?: string;
  evaluationId?: string;
  aiMarks?: number;
  maxMarks?: number;
  cacheHit?: 'none' | 'reference-digest' | 'exact-sheet';
}

interface LocalPdfDraft {
  fileName: string;
  base64: string;
  pageCount: number;
}

export function UploadPdfEvaluationModal({
  open,
  dataset,
  initialExamId,
  onClose,
  onEvaluationCreated,
}: {
  open: boolean;
  dataset: InstitutionDataset;
  initialExamId?: string | null;
  onClose: () => void;
  onEvaluationCreated: (
    evaluation: AnswerSheetEvaluation,
    pagesUsed: number,
    firestoreSynced: boolean,
    options?: { navigate?: boolean }
  ) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const overrideQpInputRef = useRef<HTMLInputElement>(null);
  const overrideKeyInputRef = useRef<HTMLInputElement>(null);

  const [queue, setQueue] = useState<QueuedPdfItem[]>([]);
  const [overrideQpDraft, setOverrideQpDraft] = useState<LocalPdfDraft | null>(null);
  const [overrideKeyDraft, setOverrideKeyDraft] = useState<LocalPdfDraft | null>(null);

  const [examId, setExamId] = useState<string>(initialExamId || 'STANDALONE');
  const [geminiModel, setGeminiModel] = useState<string>('gemini-3.5-flash-lite');
  const [customExamTitle, setCustomExamTitle] = useState('Term Assessment Answer Sheet');
  const [customSubject, setCustomSubject] = useState('Physics');
  const [rubricInstructions, setRubricInstructions] = useState('');
  const [showInstructions, setShowInstructions] = useState(false);

  const [preparingCache, setPreparingCache] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      if (initialExamId && dataset.examinations.some((e) => e.id === initialExamId)) {
        setExamId(initialExamId);
      } else if (dataset.examinations.length > 0 && examId === 'STANDALONE') {
        setExamId(dataset.examinations[0].id);
      }
    }
  }, [open, initialExamId, dataset.examinations]);

  const linkedExam = useMemo(
    () => (examId !== 'STANDALONE' ? dataset.examinations.find((e) => e.id === examId) : undefined),
    [dataset.examinations, examId]
  );

  const linkedQuestionPaper = useMemo(
    () =>
      linkedExam
        ? dataset.questionPapers.find((q) => q.id === linkedExam.questionPaperId)
        : undefined,
    [dataset.questionPapers, linkedExam]
  );

  const linkedMarkingScheme = useMemo(
    () =>
      linkedExam
        ? dataset.markingSchemes.find((m) => m.id === linkedExam.markingSchemeId)
        : undefined,
    [dataset.markingSchemes, linkedExam]
  );

  const pendingQueueItems = useMemo(
    () => queue.filter((item) => item.status === 'queued' || item.status === 'error'),
    [queue]
  );

  const totalPendingPages = useMemo(
    () => pendingQueueItems.reduce((sum, item) => sum + item.pageCount, 0),
    [pendingQueueItems]
  );

  const completedCount = useMemo(
    () => queue.filter((item) => item.status === 'done').length,
    [queue]
  );

  const insufficientCredits =
    totalPendingPages > 0 && dataset.wallet.pagesRemaining < totalPendingPages;

  const busy = preparingCache || runningBatch;

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    setError(null);
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const errors: string[] = [];
    const added: QueuedPdfItem[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        errors.push(`${file.name}: not a PDF file`);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        errors.push(`${file.name}: exceeds 15 MB limit`);
        continue;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pageCount = await countPdfPages(bytes);
        const base64 = uint8ArrayToBase64(bytes);
        const matched = matchPdfFileToStudent(
          file.name,
          dataset.students,
          queue.length + added.length + 1
        );
        added.push({
          localId: `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: file.name,
          fileSizeBytes: file.size,
          base64,
          pageCount,
          studentId: matched.studentId,
          manualStudentName: matched.manualStudentName,
          manualStudentCode: matched.manualStudentCode,
          status: 'queued',
        });
      } catch {
        errors.push(`${file.name}: unreadable or corrupted PDF`);
      }
    }

    if (added.length > 0) {
      setQueue((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setError(errors.join(' · '));
    }
  };

  const handleReferencePdfChosen = async (
    kind: 'question_sheet' | 'answer_key',
    file: File | null
  ) => {
    setError(null);
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF (.pdf) file.');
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
      const draft: LocalPdfDraft = { fileName: file.name, base64, pageCount };
      if (kind === 'question_sheet') setOverrideQpDraft(draft);
      else setOverrideKeyDraft(draft);
    } catch {
      setError('Could not parse the selected reference PDF.');
    }
  };

  const updateQueueItem = (localId: string, patch: Partial<QueuedPdfItem>) => {
    setQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const removeQueueItem = (localId: string) => {
    setQueue((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleResetAndClose = () => {
    if (busy) return;
    setQueue([]);
    setOverrideQpDraft(null);
    setOverrideKeyDraft(null);
    setRubricInstructions('');
    setCacheNotice(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  const handleEvaluateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCacheNotice(null);

    if (pendingQueueItems.length === 0) {
      setError('Add at least one student answer-sheet PDF to evaluate.');
      return;
    }

    if (insufficientCredits) {
      setError(
        `Insufficient page credits: ${totalPendingPages} page(s) queued, but only ${dataset.wallet.pagesRemaining.toLocaleString()} credits remain.`
      );
      return;
    }

    const resolvedExamTitle =
      linkedExam?.name ?? (customExamTitle.trim() || 'PDF Answer Sheet Evaluation');
    const resolvedSubjectName =
      (linkedExam
        ? dataset.subjects.find((s) => s.id === linkedExam.subjectId)?.name
        : customSubject.trim()) || 'General';
    const combinedRubric =
      [linkedExam?.evaluationInstructions, rubricInstructions.trim()]
        .filter(Boolean)
        .join('\n\n') || undefined;

    const qpContext = linkedQuestionPaper?.questions.map((q) => ({
      number: q.number,
      prompt: q.prompt,
      maxMarks: q.maxMarks,
    }));
    const msContext = linkedMarkingScheme?.entries.map((entry) => ({
      questionNumber: entry.questionNumber,
      maxMarks: entry.maxMarks,
      modelAnswer: entry.modelAnswer,
      criteria: entry.criteria.map((c) => ({
        label: c.label,
        marks: c.marks,
        partialCreditRule: c.partialCreditRule,
      })),
    }));

    const isSingleMode = queue.length === 1;

    try {
      // Step 1: Load Question Sheet & Answer Key PDFs ONCE and pre-compile server reference cache
      let questionSheetPdfBase64: string | undefined = overrideQpDraft?.base64;
      let questionSheetFileName: string | undefined = overrideQpDraft?.fileName;
      let answerKeyPdfBase64: string | undefined = overrideKeyDraft?.base64;
      let answerKeyFileName: string | undefined = overrideKeyDraft?.fileName;

      if (
        (!questionSheetPdfBase64 && linkedExam?.questionSheetPdfDocId) ||
        (!answerKeyPdfBase64 && linkedExam?.answerKeyPdfDocId)
      ) {
        setPreparingCache(true);
        if (!questionSheetPdfBase64 && linkedExam?.questionSheetPdfDocId) {
          const qpRes = await downloadPdfFromFirestore(linkedExam.questionSheetPdfDocId);
          if (qpRes.ok && qpRes.pdfBase64) {
            questionSheetPdfBase64 = qpRes.pdfBase64;
            questionSheetFileName =
              linkedExam.questionSheetFileName || qpRes.fileName || 'question-sheet.pdf';
          }
        }
        if (!answerKeyPdfBase64 && linkedExam?.answerKeyPdfDocId) {
          const keyRes = await downloadPdfFromFirestore(linkedExam.answerKeyPdfDocId);
          if (keyRes.ok && keyRes.pdfBase64) {
            answerKeyPdfBase64 = keyRes.pdfBase64;
            answerKeyFileName =
              linkedExam.answerKeyFileName || keyRes.fileName || 'answer-key.pdf';
          }
        }
      }

      let referenceCacheKey: string | undefined = undefined;
      setPreparingCache(false);
      setRunningBatch(true);

      // Reset error statuses back to queued before starting run
      for (const item of pendingQueueItems) {
        updateQueueItem(item.localId, { status: 'queued', error: undefined });
      }

      let cursor = 0;
      let succeededInRun = 0;

      const processItem = async (item: QueuedPdfItem) => {
        const linkedStu =
          item.studentId !== 'MANUAL'
            ? dataset.students.find((s) => s.id === item.studentId)
            : undefined;
        const resolvedStudentName =
          linkedStu?.name ?? (item.manualStudentName.trim() || 'Student Answer Sheet');
        const resolvedStudentCode =
          linkedStu?.studentCode ??
          (item.manualStudentCode.trim() || `STU-${Date.now().toString().slice(-4)}`);
        const evaluationId = `eval-${Date.now().toString().slice(-5)}${Math.floor(
          10 + Math.random() * 89
        )}`;

        try {
          updateQueueItem(item.localId, { status: 'uploading', error: undefined });
          const origUpload = await uploadPdfToFirestore({
            institutionId: dataset.institution.id,
            evaluationId,
            kind: 'original',
            fileName: item.fileName,
            pdfBase64: item.base64,
            pageCount: item.pageCount,
            studentName: resolvedStudentName,
            examTitle: resolvedExamTitle,
          });

          updateQueueItem(item.localId, { status: 'checking' });

          let apiRes;
          try {
            apiRes = await pdfEvaluationApi.evaluatePdf({
              pdfBase64: item.base64,
              fileName: item.fileName,
              referenceCacheKey,
              questionSheetFileName,
              answerKeyFileName,
              // Omit heavy QP/Key base64 when referenceCacheKey is compiled!
              questionSheetPdfBase64: referenceCacheKey ? undefined : questionSheetPdfBase64,
              answerKeyPdfBase64: referenceCacheKey ? undefined : answerKeyPdfBase64,
              institutionName: dataset.institution.name,
              examTitle: resolvedExamTitle,
              subjectName: resolvedSubjectName,
              studentName: resolvedStudentName,
              studentCode: resolvedStudentCode,
              evaluationId,
              rubricInstructions: combinedRubric,
              questionPaperContext: qpContext,
              markingSchemeContext: msContext,
              geminiModel,
            });
          } catch (err) {
            const code = (err as Error & { code?: string }).code;
            if (code === 'REFERENCE_CACHE_MISS') {
              apiRes = await pdfEvaluationApi.evaluatePdf({
                pdfBase64: item.base64,
                fileName: item.fileName,
                questionSheetPdfBase64,
                questionSheetFileName,
                answerKeyPdfBase64,
                answerKeyFileName,
                institutionName: dataset.institution.name,
                examTitle: resolvedExamTitle,
                subjectName: resolvedSubjectName,
                studentName: resolvedStudentName,
                studentCode: resolvedStudentCode,
                evaluationId,
                rubricInstructions: combinedRubric,
                questionPaperContext: qpContext,
                markingSchemeContext: msContext,
              });
              if (apiRes.referenceCacheKey) {
                referenceCacheKey = apiRes.referenceCacheKey;
              }
            } else {
              throw err;
            }
          }

          updateQueueItem(item.localId, { status: 'saving' });
          const reportFileName = item.fileName.replace(/\.pdf$/i, '') + '-evaluated-report.pdf';
          const evalUpload = await uploadPdfToFirestore({
            institutionId: dataset.institution.id,
            evaluationId,
            kind: 'evaluated_with_report',
            fileName: reportFileName,
            pdfBase64: apiRes.evaluatedPdfBase64,
            pageCount: apiRes.totalPagesWithReport,
            studentName: resolvedStudentName,
            examTitle: resolvedExamTitle,
          });

          const newEvaluation: AnswerSheetEvaluation = {
            id: evaluationId,
            institutionId: dataset.institution.id,
            examinationId: linkedExam?.id ?? 'standalone-pdf',
            studentId: linkedStu?.id ?? `manual-${evaluationId}`,
            subjectId: linkedExam?.subjectId ?? dataset.subjects[0]?.id ?? '',
            classId:
              linkedExam?.classId ?? linkedStu?.classId ?? dataset.classes[0]?.id ?? '',
            batchId:
              linkedExam?.batchId ?? linkedStu?.batchId ?? dataset.batches[0]?.id ?? '',
            uploadedAt: apiRes.evaluatedAt,
            status: 'REVIEW_REQUIRED',
            aiMarks: apiRes.aiMarks,
            finalMarks: null,
            maxMarks: apiRes.maxMarks,
            approvalStatus: 'PENDING',
            assignedTeacherId:
              linkedExam?.assignedTeacherIds[0] ?? dataset.teachers[0]?.id ?? '',
            pageCount: apiRes.pageCount,
            pages: [],
            questionEvaluations: apiRes.questionEvaluations,
            pdfFileName: item.fileName,
            originalPdfDocId: origUpload.docId,
            evaluatedPdfDocId: evalUpload.docId,
            questionSheetFileName,
            answerKeyFileName,
            reportGeneratedAt: apiRes.evaluatedAt,
            studentNameOverride: resolvedStudentName,
            studentCodeOverride: resolvedStudentCode,
            examTitleOverride: resolvedExamTitle,
            subjectNameOverride: resolvedSubjectName,
            overallSummary: apiRes.overallSummary,
            aiModelUsed: apiRes.aiModelUsed,
            firestoreSynced: origUpload.firestoreSynced && evalUpload.firestoreSynced,
          };

          await saveEvaluationRecordToFirestore(newEvaluation);

          onEvaluationCreated(
            newEvaluation,
            apiRes.pageCount,
            Boolean(newEvaluation.firestoreSynced),
            { navigate: isSingleMode }
          );

          succeededInRun += 1;
          updateQueueItem(item.localId, {
            status: 'done',
            evaluationId: newEvaluation.id,
            aiMarks: apiRes.aiMarks,
            maxMarks: apiRes.maxMarks,
            cacheHit: apiRes.cacheHit,
          });
        } catch (err) {
          updateQueueItem(item.localId, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Evaluation failed.',
          });
        }
      };

      const workerCount = Math.min(BULK_CONCURRENCY, pendingQueueItems.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < pendingQueueItems.length) {
          const next = pendingQueueItems[cursor++];
          if (next) {
            await processItem(next);
          }
        }
      });

      await Promise.all(workers);

      if (isSingleMode && succeededInRun === 1) {
        setQueue([]);
        setOverrideQpDraft(null);
        setOverrideKeyDraft(null);
        setRubricInstructions('');
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to prepare examination cache for batch.'
      );
    } finally {
      setPreparingCache(false);
      setRunningBatch(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Upload & Evaluate Answer Sheets"
      subtitle="Upload one or multiple student PDFs. Shared Question Sheet and Answer Key digests are cached automatically."
      onClose={handleResetAndClose}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleEvaluateSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {cacheNotice && (
          <div className="px-3 py-2 bg-[#F0FBF8] border border-[#16865B]/25 rounded-md flex items-center gap-2 text-xs text-[#16865B]">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>{cacheNotice}</span>
          </div>
        )}

        {/* Exam & Reference PDFs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <label htmlFor="pdf-exam-select" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Examination
            </label>
            <select
              id="pdf-exam-select"
              disabled={busy}
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033] focus:border-[#20AFBC] focus:outline-none"
            >
              <option value="STANDALONE">Standalone Evaluation</option>
              {dataset.examinations.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.totalMarks}M)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pdf-gemini-model" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Gemini Model
            </label>
            <select
              id="pdf-gemini-model"
              disabled={busy}
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033] focus:border-[#20AFBC] focus:outline-none"
            >
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Latest · Fast &amp; Free Tier)</option>
              <option value="claude-sonnet-4-6">Claude Sonnet 4.6 (Anthropic)</option>
              <option value="claude-3-7-sonnet-latest">Claude 3.7 Sonnet (Anthropic)</option>
              <option value="gemini-3.6-helium">Gemini 3.6 Helium</option>
              <option value="gemini-3.6-hydrogen">Gemini 3.6 Hydrogen</option>
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
              <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash Lite (High RPM Free Tier)</option>
              <option value="gemini-2.5-flash">Gemini 2.5 Flash (Balanced Free Tier)</option>
              <option value="gemini-2.0-flash">Gemini 2.0 Flash (Fast Free Tier)</option>
              <option value="gemini-2.0-flash-lite">Gemini 2.0 Flash Lite (Ultra-Light Free Tier)</option>
              <option value="gemini-2.5-pro">Gemini 2.5 Pro (High Accuracy)</option>
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#151B2B] mb-1">Question Sheet PDF</span>
            <input
              ref={overrideQpInputRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={busy}
              className="hidden"
              onChange={(e) => handleReferencePdfChosen('question_sheet', e.target.files?.[0] ?? null)}
            />
            <div className="h-9 px-2.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />
                <span className="truncate text-[#172033]">
                  {overrideQpDraft?.fileName || linkedExam?.questionSheetFileName || 'Not attached'}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => overrideQpInputRef.current?.click()}
                className="font-semibold text-[#20AFBC] hover:underline shrink-0"
              >
                {overrideQpDraft || linkedExam?.questionSheetFileName ? 'Replace' : 'Attach'}
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#151B2B] mb-1">Answer Key PDF</span>
            <input
              ref={overrideKeyInputRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={busy}
              className="hidden"
              onChange={(e) => handleReferencePdfChosen('answer_key', e.target.files?.[0] ?? null)}
            />
            <div className="h-9 px-2.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <BookCheck className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />
                <span className="truncate text-[#172033]">
                  {overrideKeyDraft?.fileName || linkedExam?.answerKeyFileName || 'Not attached'}
                </span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => overrideKeyInputRef.current?.click()}
                className="font-semibold text-[#20AFBC] hover:underline shrink-0"
              >
                {overrideKeyDraft || linkedExam?.answerKeyFileName ? 'Replace' : 'Attach'}
              </button>
            </div>
          </div>
        </div>

        {examId === 'STANDALONE' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pdf-custom-exam" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Paper Title
              </label>
              <input
                id="pdf-custom-exam"
                disabled={busy}
                value={customExamTitle}
                onChange={(e) => setCustomExamTitle(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pdf-custom-subject" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Subject
              </label>
              <input
                id="pdf-custom-subject"
                disabled={busy}
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Multi-PDF Dropzone */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            disabled={busy}
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
            aria-label="Choose one or multiple student answer-sheet PDFs"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (!busy) void handleFilesSelected(e.dataTransfer.files);
            }}
            onClick={() => !busy && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg ${
              queue.length > 0 ? 'p-3.5' : 'p-6'
            } text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-[#20AFBC] bg-[#20AFBC]/5'
                : 'border-[#D4DFE6] bg-[#F6F9FB]/70 hover:border-[#20AFBC]'
            }`}
          >
            <div className="flex items-center justify-center gap-2.5">
              <Upload className="w-4 h-4 text-[#20AFBC] shrink-0" />
              <p className="text-xs font-semibold text-[#151B2B]">
                {queue.length > 0
                  ? 'Drop or select more student PDFs to add to this batch'
                  : 'Drop one or multiple student answer-sheet PDFs here, or click to browse'}
              </p>
            </div>
            {queue.length === 0 && (
              <p className="text-[11px] text-[#788391] mt-1">
                Bulk upload supported · Filenames auto-match students · 15 MB max per PDF
              </p>
            )}
          </div>
        </div>

        {/* Queued Files Table */}
        {queue.length > 0 && (
          <div className="border border-[#E7EDF1] rounded-lg overflow-hidden">
            <div className="px-3.5 py-2 bg-[#F6F9FB] border-b border-[#E7EDF1] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#151B2B] tabular-nums">
                {queue.length} sheet{queue.length === 1 ? '' : 's'} queued ·{' '}
                {pendingQueueItems.length > 0 ? `${totalPendingPages} pending page(s)` : `${completedCount} evaluated`}
              </span>
              <span
                className={`font-mono tabular-nums ${
                  insufficientCredits ? 'text-[#D9534F] font-semibold' : 'text-[#16865B]'
                }`}
              >
                {dataset.wallet.pagesRemaining.toLocaleString()} credits available
              </span>
            </div>

            <div className="max-h-[260px] overflow-y-auto divide-y divide-[#E7EDF1]">
              {queue.map((item) => (
                <div
                  key={item.localId}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs bg-white"
                >
                  <div className="flex items-center gap-2.5 min-w-0 sm:w-[36%]">
                    <FileText className="w-4 h-4 text-[#20AFBC] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#151B2B] truncate" title={item.fileName}>
                        {item.fileName}
                      </p>
                      <p className="text-[11px] text-[#788391] font-mono tabular-nums">
                        {item.pageCount}p · {(item.fileSizeBytes / 1024).toFixed(0)} KB
                      </p>
                    </div>
                  </div>

                  {/* Student Selector / Inline Manual Name & Roll */}
                  <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
                    <select
                      disabled={busy || item.status === 'done'}
                      value={item.studentId}
                      aria-label={`Student for ${item.fileName}`}
                      onChange={(e) =>
                        updateQueueItem(item.localId, { studentId: e.target.value })
                      }
                      className="h-8 px-2 text-[11px] bg-white border border-[#E7EDF1] rounded text-[#172033] max-w-[165px]"
                    >
                      <option value="MANUAL">Manual entry</option>
                      {dataset.students.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name} ({st.studentCode})
                        </option>
                      ))}
                    </select>

                    {item.studentId === 'MANUAL' && (
                      <>
                        <input
                          disabled={busy || item.status === 'done'}
                          value={item.manualStudentName}
                          onChange={(e) =>
                            updateQueueItem(item.localId, { manualStudentName: e.target.value })
                          }
                          placeholder="Student name"
                          className="h-8 px-2 text-[11px] border border-[#E7EDF1] rounded w-28 text-[#172033]"
                        />
                        <input
                          disabled={busy || item.status === 'done'}
                          value={item.manualStudentCode}
                          onChange={(e) =>
                            updateQueueItem(item.localId, { manualStudentCode: e.target.value })
                          }
                          placeholder="Roll ID"
                          className="h-8 px-2 text-[11px] font-mono border border-[#E7EDF1] rounded w-20 text-[#172033]"
                        />
                      </>
                    )}
                  </div>

                  {/* Row Status + Remove */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {item.status === 'queued' && (
                      <span className="text-[11px] text-[#788391]">Ready</span>
                    )}
                    {(item.status === 'uploading' ||
                      item.status === 'checking' ||
                      item.status === 'saving') && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#20AFBC]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>
                          {item.status === 'uploading'
                            ? 'Uploading'
                            : item.status === 'checking'
                            ? 'Evaluating'
                            : 'Saving'}
                        </span>
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16865B] tabular-nums">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {item.aiMarks}/{item.maxMarks}
                          {item.cacheHit === 'exact-sheet'
                            ? ' · Cached'
                            : ''}
                        </span>
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D9534F] max-w-[140px] truncate"
                        title={item.error}
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.error || 'Failed'}</span>
                      </span>
                    )}

                    {!busy && item.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => removeQueueItem(item.localId)}
                        aria-label={`Remove ${item.fileName}`}
                        className="p-1 text-[#788391] hover:text-[#D9534F]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Extra Grading Notes */}
        <div>
          <button
            type="button"
            onClick={() => setShowInstructions((v) => !v)}
            className="text-[11px] font-semibold text-[#20AFBC] hover:underline"
          >
            {showInstructions
              ? 'Hide extra grading notes'
              : '+ Add custom grading notes (optional)'}
          </button>
          {showInstructions && (
            <textarea
              id="pdf-rubric-notes"
              disabled={busy}
              rows={2}
              value={rubricInstructions}
              onChange={(e) => setRubricInstructions(e.target.value)}
              placeholder="Optional step-marking or deduction rules applied to all sheets in this batch..."
              className="mt-1.5 w-full p-2.5 text-xs border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:border-[#20AFBC] focus:outline-none"
            />
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-[#E7EDF1] flex items-center justify-between gap-2.5">
          <span className="text-[11px] text-[#788391]">
            {preparingCache
              ? 'Caching Question Sheet & Answer Key digest...'
              : runningBatch
              ? `Evaluating batch (${completedCount}/${queue.length} done)...`
              : completedCount > 0 && pendingQueueItems.length === 0
              ? `All ${completedCount} sheet(s) evaluated and saved.`
              : 'Reference PDFs are distilled once per batch to minimize tokens.'}
          </span>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={handleResetAndClose}
              className="h-9 px-3.5 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] hover:border-[#B5C3CD] rounded-md disabled:opacity-50"
            >
              {completedCount > 0 && pendingQueueItems.length === 0 ? 'Done' : 'Cancel'}
            </button>
            {pendingQueueItems.length > 0 && (
              <button
                type="submit"
                disabled={busy || insufficientCredits}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-50 rounded-md transition-colors"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{preparingCache ? 'Preparing Cache...' : 'Evaluating Batch...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {pendingQueueItems.length === 1
                        ? 'Evaluate PDF'
                        : `Evaluate ${pendingQueueItems.length} PDFs`}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
