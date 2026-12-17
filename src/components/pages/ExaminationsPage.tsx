import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookCheck,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Examination, InstitutionDataset } from '../../types/domain';
import {
  base64ToUint8Array,
  downloadPdfFromFirestore,
  uint8ArrayToBase64,
  uploadPdfToFirestore,
} from '../../services/firebaseClient';
import { countPdfPages } from '../../utils/pdfReportGenerator';
import {
  EmptyState,
  EvaluationStatusBadge,
  ExamStatusLabel,
  PageHeader,
  SearchFilterBar,
  SectionCard,
} from '../ui/SharedUI';

type ExamDetailTab =
  | 'overview'
  | 'question-paper'
  | 'marking-scheme'
  | 'answer-sheets'
  | 'progress'
  | 'results'
  | 'analytics';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

type ExamPdfUpdates = Partial<
  Pick<
    Examination,
    | 'questionSheetPdfDocId'
    | 'questionSheetFileName'
    | 'questionSheetPageCount'
    | 'answerKeyPdfDocId'
    | 'answerKeyFileName'
    | 'answerKeyPageCount'
  >
>;

function ExamPdfViewerPanel({
  kind,
  title,
  emptyTitle,
  emptyDescription,
  docId,
  fileName,
  pageCount,
  uploading,
  onUploadFile,
}: {
  kind: 'question_sheet' | 'answer_key';
  title: string;
  emptyTitle: string;
  emptyDescription: string;
  docId?: string;
  fileName?: string;
  pageCount?: number;
  uploading: boolean;
  onUploadFile: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!docId) {
      setBlobUrl(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    let url: string | null = null;
    setLoading(true);
    setLoadError(null);

    downloadPdfFromFirestore(docId)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.pdfBase64) {
          setLoadError(res.error || 'Could not load PDF from storage.');
          setBlobUrl(null);
          return;
        }
        const bytes = base64ToUint8Array(res.pdfBase64);
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load PDF preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [docId]);

  const handleDownload = async () => {
    if (!docId) return;
    const res = await downloadPdfFromFirestore(docId);
    if (!res.ok || !res.pdfBase64) return;
    const bytes = base64ToUint8Array(res.pdfBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || `${kind}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <SectionCard
      title={title}
      subtitle={
        docId
          ? `${fileName || `${kind}.pdf`} · ${pageCount ?? '?'} page(s) stored in Firestore`
          : emptyDescription
      }
      action={
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            disabled={uploading}
            className="hidden"
            onChange={(e) => {
              onUploadFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
          {docId && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md"
            >
              <Download className="w-3.5 h-3.5 text-[#20AFBC]" />
              <span>Download PDF</span>
            </button>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-50 rounded-md"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{docId ? 'Replace PDF' : 'Upload PDF'}</span>
          </button>
        </div>
      }
    >
      {!docId ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          icon={
            kind === 'question_sheet' ? (
              <FileSpreadsheet className="w-5 h-5" />
            ) : (
              <BookCheck className="w-5 h-5" />
            )
          }
        />
      ) : (
        <div className="border border-[#E7EDF1] rounded-md overflow-hidden bg-[#EEF3F6] h-[420px] flex items-center justify-center">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-[#788391]">
              <Loader2 className="w-4 h-4 animate-spin text-[#20AFBC]" />
              <span>Loading PDF preview...</span>
            </div>
          ) : loadError ? (
            <p className="text-xs text-[#D9534F] px-4 text-center">{loadError}</p>
          ) : blobUrl ? (
            <object
              data={blobUrl}
              type="application/pdf"
              aria-label={title}
              className="w-full h-full bg-white"
            >
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-[#4B5565]">
                  Inline PDF preview is unavailable in this browser.
                </p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#20AFBC] rounded"
                >
                  Download PDF
                </button>
              </div>
            </object>
          ) : (
            <p className="text-xs text-[#788391]">No PDF available.</p>
          )}
        </div>
      )}
    </SectionCard>
  );
}

export function ExaminationsPage({
  dataset,
  selectedExamId,
  onSelectExam,
  onOpenNewExamModal,
  onOpenEvaluation,
  onUploadSheetForExam,
  onUpdateExaminationPdfs,
}: {
  dataset: InstitutionDataset;
  selectedExamId: string | null;
  onSelectExam: (id: string | null) => void;
  onOpenNewExamModal: () => void;
  onOpenEvaluation: (evalId: string) => void;
  onUploadSheetForExam: (examId: string) => void;
  onUpdateExaminationPdfs?: (examId: string, updates: ExamPdfUpdates) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [detailTab, setDetailTab] = useState<ExamDetailTab>('overview');
  const [uploadingKind, setUploadingKind] = useState<'question_sheet' | 'answer_key' | null>(null);
  const [pdfUploadError, setPdfUploadError] = useState<string | null>(null);

  const selectedExam = useMemo(
    () => dataset.examinations.find((e) => e.id === selectedExamId) ?? null,
    [dataset.examinations, selectedExamId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.examinations.filter((ex) => {
      if (statusFilter !== 'ALL' && ex.status !== statusFilter) return false;
      if (!q) return true;
      const sub = dataset.subjects.find((s) => s.id === ex.subjectId)?.name.toLowerCase() ?? '';
      return ex.name.toLowerCase().includes(q) || sub.includes(q);
    });
  }, [dataset.examinations, dataset.subjects, search, statusFilter]);

  const handleAttachExamPdf = async (
    exam: Examination,
    kind: 'question_sheet' | 'answer_key',
    file: File | null
  ) => {
    setPdfUploadError(null);
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setPdfUploadError('Please choose a valid PDF (.pdf) file.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setPdfUploadError('PDF exceeds the 15 MB limit. Please compress the file before uploading.');
      return;
    }
    setUploadingKind(kind);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pageCount = await countPdfPages(bytes);
      const base64 = uint8ArrayToBase64(bytes);
      const uploaded = await uploadPdfToFirestore({
        institutionId: dataset.institution.id,
        evaluationId: exam.id,
        kind,
        fileName: file.name,
        pdfBase64: base64,
        pageCount,
        examTitle: exam.name,
      });

      if (kind === 'question_sheet') {
        onUpdateExaminationPdfs?.(exam.id, {
          questionSheetPdfDocId: uploaded.docId,
          questionSheetFileName: file.name,
          questionSheetPageCount: pageCount,
        });
      } else {
        onUpdateExaminationPdfs?.(exam.id, {
          answerKeyPdfDocId: uploaded.docId,
          answerKeyFileName: file.name,
          answerKeyPageCount: pageCount,
        });
      }
    } catch (err) {
      setPdfUploadError(
        err instanceof Error ? err.message : 'Unable to upload examination PDF.'
      );
    } finally {
      setUploadingKind(null);
    }
  };

  if (selectedExam) {
    const subject = dataset.subjects.find((s) => s.id === selectedExam.subjectId);
    const cls = dataset.classes.find((c) => c.id === selectedExam.classId);
    const batch = dataset.batches.find((b) => b.id === selectedExam.batchId);
    const qp = dataset.questionPapers.find((q) => q.id === selectedExam.questionPaperId);
    const ms = dataset.markingSchemes.find((m) => m.id === selectedExam.markingSchemeId);
    const sheets = dataset.evaluations.filter((e) => e.examinationId === selectedExam.id);
    const teachers = selectedExam.assignedTeacherIds
      .map((id) => dataset.teachers.find((t) => t.id === id)?.name)
      .filter(Boolean)
      .join(', ');

    const distributionData = [
      { band: '0–40%', students: 4 },
      { band: '41–60%', students: 16 },
      { band: '61–75%', students: 28 },
      { band: '76–90%', students: 26 },
      { band: '91–100%', students: 12 },
    ];

    const tabs: { id: ExamDetailTab; label: string }[] = [
      { id: 'overview', label: 'Overview' },
      { id: 'question-paper', label: 'Question Sheet' },
      { id: 'marking-scheme', label: 'Answer Key' },
      { id: 'answer-sheets', label: 'Answer Sheets' },
      { id: 'progress', label: 'Progress' },
      { id: 'results', label: 'Results' },
      { id: 'analytics', label: 'Analytics' },
    ];

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => onSelectExam(null)}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:border-[#20AFBC] shrink-0 mt-0.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Exams</span>
            </button>
            <div>
              <h1 className="text-xl font-bold text-[#151B2B]">{selectedExam.name}</h1>
              <p className="text-xs text-[#788391] mt-0.5">
                {subject?.name || 'General'} · {cls?.name || 'All Classes'} ·{' '}
                {batch?.name || 'Default Batch'} · {selectedExam.examDate} ·{' '}
                {selectedExam.totalMarks} marks
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onUploadSheetForExam(selectedExam.id)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap self-start"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Answer Sheets</span>
          </button>
        </div>

        {/* 7 Examination Detail Tabs */}
        <div className="flex items-center gap-1 p-1 bg-white border border-[#E7EDF1] rounded-lg overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                detailTab === t.id
                  ? 'bg-[#151B2B] text-white'
                  : 'text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {pdfUploadError && (
          <div
            role="alert"
            className="p-3 bg-[#FFF8F8] border border-[#D9534F]/40 rounded-md flex items-start gap-2 text-xs text-[#D9534F]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{pdfUploadError}</span>
          </div>
        )}

        {/* Tab Content */}
        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SectionCard title="Examination Configuration" className="lg:col-span-2">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <dt className="text-[#788391]">Academic Year</dt>
                  <dd className="font-semibold text-[#151B2B] mt-0.5">{selectedExam.academicYear}</dd>
                </div>
                <div>
                  <dt className="text-[#788391]">Status</dt>
                  <dd className="mt-0.5">
                    <ExamStatusLabel status={selectedExam.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[#788391]">Assigned Evaluators</dt>
                  <dd className="font-semibold text-[#151B2B] mt-0.5">{teachers || 'Unassigned'}</dd>
                </div>
                <div>
                  <dt className="text-[#788391]">Maximum Marks</dt>
                  <dd className="font-semibold font-mono tabular-nums text-[#151B2B] mt-0.5">
                    {selectedExam.totalMarks}
                  </dd>
                </div>

                {/* Linked Question Sheet & Answer Key PDFs */}
                <div className="sm:col-span-2">
                  <dt className="text-[#788391] mb-1.5">AI Evaluation Reference PDFs</dt>
                  <dd className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDetailTab('question-paper')}
                      className="p-2.5 text-left bg-[#F6F9FB] border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-[#20AFBC] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#151B2B] truncate">
                            {selectedExam.questionSheetFileName || 'Question Sheet PDF'}
                          </p>
                          <p className="text-[11px] text-[#788391]">
                            {selectedExam.questionSheetPdfDocId
                              ? `${selectedExam.questionSheetPageCount ?? '?'} page(s) uploaded`
                              : 'Click to upload Question Sheet'}
                          </p>
                        </div>
                      </div>
                      {selectedExam.questionSheetPdfDocId ? (
                        <CheckCircle2 className="w-4 h-4 text-[#16865B] shrink-0" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-[#788391] shrink-0" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailTab('marking-scheme')}
                      className="p-2.5 text-left bg-[#F6F9FB] border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <BookCheck className="w-4 h-4 text-[#20AFBC] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#151B2B] truncate">
                            {selectedExam.answerKeyFileName || 'Answer Key PDF'}
                          </p>
                          <p className="text-[11px] text-[#788391]">
                            {selectedExam.answerKeyPdfDocId
                              ? `${selectedExam.answerKeyPageCount ?? '?'} page(s) uploaded`
                              : 'Click to upload Answer Key'}
                          </p>
                        </div>
                      </div>
                      {selectedExam.answerKeyPdfDocId ? (
                        <CheckCircle2 className="w-4 h-4 text-[#16865B] shrink-0" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-[#788391] shrink-0" />
                      )}
                    </button>
                  </dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="text-[#788391]">Evaluation Instructions</dt>
                  <dd className="text-[#172033] mt-1 p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded">
                    {selectedExam.evaluationInstructions}
                  </dd>
                </div>
              </dl>
            </SectionCard>

            <SectionCard title="Sheet Summary">
              <div className="space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#788391]">Total sheets uploaded</span>
                  <span className="font-mono font-semibold text-[#151B2B]">{selectedExam.totalSheets}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#788391]">AI evaluated</span>
                  <span className="font-mono font-semibold text-[#16865B]">{selectedExam.evaluatedSheets}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#788391]">Pending teacher review</span>
                  <span className="font-mono font-semibold text-[#D99428]">{selectedExam.pendingReviewSheets}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#788391]">Failed scans</span>
                  <span className="font-mono font-semibold text-[#D9534F]">{selectedExam.failedSheets}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#E7EDF1]">
                  <span className="text-[#788391]">Published final results</span>
                  <span className="font-mono font-semibold text-[#20AFBC]">{selectedExam.publishedSheets}</span>
                </div>
              </div>
            </SectionCard>
          </div>
        )}

        {detailTab === 'question-paper' && (
          <div className="space-y-4">
            <ExamPdfViewerPanel
              kind="question_sheet"
              title="Uploaded Question Sheet PDF"
              emptyTitle="No Question Sheet PDF attached yet"
              emptyDescription="Upload the official examination Question Sheet PDF so Gemini AI maps every student response directly to the exact exam questions."
              docId={selectedExam.questionSheetPdfDocId}
              fileName={selectedExam.questionSheetFileName}
              pageCount={selectedExam.questionSheetPageCount}
              uploading={uploadingKind === 'question_sheet'}
              onUploadFile={(file) => handleAttachExamPdf(selectedExam, 'question_sheet', file)}
            />

            {qp && (
              <SectionCard
                title={qp.title}
                subtitle={`${qp.fileName} · ${qp.durationMinutes} mins · ${qp.totalMarks} marks`}
              >
                <div className="space-y-3">
                  {qp.questions.map((q) => (
                    <div key={q.id} className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#151B2B]">
                          {q.number} · {q.section}
                        </span>
                        <span className="text-xs font-mono font-semibold text-[#20AFBC]">
                          {q.maxMarks} marks
                        </span>
                      </div>
                      <p className="text-xs text-[#172033] mt-1.5">{q.prompt}</p>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>
        )}

        {detailTab === 'marking-scheme' && (
          <div className="space-y-4">
            <ExamPdfViewerPanel
              kind="answer_key"
              title="Uploaded Answer Key / Marking Solution PDF"
              emptyTitle="No Answer Key PDF attached yet"
              emptyDescription="Upload the official Answer Key / Marking Solution PDF so Gemini AI grades every student script against the approved answers and step marks."
              docId={selectedExam.answerKeyPdfDocId}
              fileName={selectedExam.answerKeyFileName}
              pageCount={selectedExam.answerKeyPageCount}
              uploading={uploadingKind === 'answer_key'}
              onUploadFile={(file) => handleAttachExamPdf(selectedExam, 'answer_key', file)}
            />

            {ms && (
              <SectionCard
                title={ms.title}
                subtitle={`${ms.subjectType} rubric · Updated ${ms.updatedAt}`}
              >
                <div className="space-y-4">
                  {ms.entries.map((entry, idx) => (
                    <div key={idx} className="space-y-2.5">
                      <p className="text-xs font-bold text-[#151B2B]">
                        {entry.questionNumber} Model Answer ({entry.maxMarks} marks)
                      </p>
                      <p className="text-xs text-[#4B5565] bg-[#F6F9FB] p-3 rounded border border-[#E7EDF1]">
                        {entry.modelAnswer}
                      </p>
                      <ul className="divide-y divide-[#E7EDF1] border border-[#E7EDF1] rounded-md">
                        {entry.criteria.map((c) => (
                          <li key={c.id} className="px-3 py-2.5 flex items-start justify-between gap-3 text-xs">
                            <div>
                              <p className="font-semibold text-[#151B2B]">{c.label}</p>
                              <p className="text-[#788391] mt-0.5">{c.partialCreditRule}</p>
                            </div>
                            <span className="font-mono font-semibold text-[#20AFBC] shrink-0">
                              {c.marks}M
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>
        )}

        {detailTab === 'answer-sheets' && (
          <SectionCard title="Uploaded Answer Sheets" noPadding>
            {sheets.length === 0 ? (
              <EmptyState
                title="No answer sheets uploaded for this examination"
                description="Upload scanned handwritten booklets to queue AI OCR and rubric evaluation."
                icon={<Upload className="w-5 h-5" />}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[#788391]">
                      <th className="py-2.5 px-5 font-semibold">Student</th>
                      <th className="py-2.5 px-4 font-semibold">Pages</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Marks</th>
                      <th className="py-2.5 px-5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7EDF1]">
                    {sheets.map((ev) => {
                      const stu = dataset.students.find((s) => s.id === ev.studentId);
                      return (
                        <tr key={ev.id} className="hover:bg-[#F6F9FB]/60">
                          <td className="py-3 px-5 font-semibold text-[#151B2B]">
                            {ev.studentNameOverride || stu?.name || ev.studentId}
                          </td>
                          <td className="py-3 px-4 font-mono">{ev.pageCount}</td>
                          <td className="py-3 px-4">
                            <EvaluationStatusBadge status={ev.status} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono">
                            {ev.finalMarks ?? ev.aiMarks} / {ev.maxMarks}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenEvaluation(ev.id)}
                              className="font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                            >
                              Open review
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
        )}

        {detailTab === 'progress' && (
          <SectionCard title="Asynchronous Evaluation Pipeline Progress">
            <div className="space-y-4">
              {[
                { label: 'Uploaded & Preprocessed', value: selectedExam.totalSheets, total: selectedExam.totalSheets },
                { label: 'OCR & Question Mapping Complete', value: selectedExam.evaluatedSheets, total: selectedExam.totalSheets },
                { label: 'Teacher Review & Approval Complete', value: Math.max(0, selectedExam.evaluatedSheets - selectedExam.pendingReviewSheets), total: selectedExam.totalSheets },
                { label: 'Published Final Results', value: selectedExam.publishedSheets, total: selectedExam.totalSheets },
              ].map((step) => {
                const pct = step.total ? Math.round((step.value / step.total) * 100) : 0;
                return (
                  <div key={step.label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-medium text-[#151B2B]">{step.label}</span>
                      <span className="font-mono tabular-nums text-[#788391]">
                        {step.value} / {step.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-[#E7EDF1] rounded-full overflow-hidden">
                      <div className="h-full bg-[#20AFBC] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        )}

        {detailTab === 'results' && (
          <SectionCard
            title="Approved & Published Results"
            subtitle="Only teacher-approved evaluations appear in final student result releases."
            noPadding
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[#788391]">
                    <th className="py-2.5 px-5 font-semibold">Student</th>
                    <th className="py-2.5 px-4 text-right font-semibold">AI Suggested</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Teacher Final</th>
                    <th className="py-2.5 px-5 text-right font-semibold">Release State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EDF1]">
                  {sheets.map((ev) => {
                    const stu = dataset.students.find((s) => s.id === ev.studentId);
                    return (
                      <tr key={ev.id}>
                        <td className="py-3 px-5 font-semibold text-[#151B2B]">
                          {ev.studentNameOverride || stu?.name || ev.studentId}
                        </td>
                        <td className="py-3 px-4 text-right font-mono">{ev.aiMarks} / {ev.maxMarks}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#151B2B]">
                          {ev.finalMarks !== null ? `${ev.finalMarks} / ${ev.maxMarks}` : 'Awaiting approval'}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <EvaluationStatusBadge status={ev.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {detailTab === 'analytics' && (
          <SectionCard title="Score Band Distribution" subtitle={`Examination average: ${selectedExam.averageScore.toFixed(1)}%`}>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7EDF1" />
                  <XAxis dataKey="band" axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="students" name="Students" fill="#20AFBC" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Examinations"
        description="Manage examinations, reference Question Sheet and Answer Key PDFs, and batch results."
        actions={
          <button
            type="button"
            onClick={onOpenNewExamModal}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Examination</span>
          </button>
        }
      />

      <SectionCard noPadding>
        <div className="px-5 py-3.5 border-b border-[#E7EDF1]">
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            placeholder="Search examinations by title or subject..."
          >
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter examinations by status"
              className="h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033]"
            >
              <option value="ALL">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="EVALUATING">Evaluating</option>
              <option value="REVIEW_IN_PROGRESS">In Review</option>
              <option value="PUBLISHED">Published</option>
            </select>
          </SearchFilterBar>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No examinations found"
            description="Create a new examination and upload a Question Sheet PDF and Answer Key PDF to evaluate student answer sheets."
            icon={<ClipboardCheck className="w-5 h-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Examination</th>
                  <th className="py-2.5 px-4">Reference PDFs</th>
                  <th className="py-2.5 px-4">Class / Batch</th>
                  <th className="py-2.5 px-4 text-right">Sheets</th>
                  <th className="py-2.5 px-4 text-right">Evaluated</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
                {filtered.map((ex: Examination) => {
                  const sub = dataset.subjects.find((s) => s.id === ex.subjectId);
                  const cls = dataset.classes.find((c) => c.id === ex.classId);
                  const bat = dataset.batches.find((b) => b.id === ex.batchId);
                  return (
                    <tr key={ex.id} className="hover:bg-[#F6F9FB]/70">
                      <td className="py-3 px-5">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('overview');
                            onSelectExam(ex.id);
                          }}
                          className="text-left font-semibold text-[#151B2B] hover:text-[#20AFBC]"
                        >
                          {ex.name}
                        </button>
                        <p className="text-[11px] text-[#788391] font-mono tabular-nums">
                          {sub?.name ? `${sub.name} · ` : ''}
                          {ex.examDate} · {ex.totalMarks} marks
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 text-xs whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              ex.questionSheetPdfDocId ? 'text-[#16865B]' : 'text-[#788391]'
                            }`}
                            title={ex.questionSheetFileName || 'Question Sheet PDF not uploaded'}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{ex.questionSheetPdfDocId ? 'QP ready' : 'No QP'}</span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              ex.answerKeyPdfDocId ? 'text-[#16865B]' : 'text-[#788391]'
                            }`}
                            title={ex.answerKeyFileName || 'Answer Key PDF not uploaded'}
                          >
                            <BookCheck className="w-3.5 h-3.5" />
                            <span>{ex.answerKeyPdfDocId ? 'Key ready' : 'No Key'}</span>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#172033]">{cls?.name ?? '—'}</p>
                        <p className="text-[11px] text-[#788391]">{bat?.name ?? '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{ex.totalSheets}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#16865B] font-medium">
                        {ex.evaluatedSheets}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#D99428] font-semibold">
                        {ex.pendingReviewSheets}
                      </td>
                      <td className="py-3 px-4">
                        <ExamStatusLabel status={ex.status} />
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('overview');
                            onSelectExam(ex.id);
                          }}
                          className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                        >
                          Manage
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
