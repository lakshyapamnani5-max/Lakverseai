import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { Examination, InstitutionDataset } from '../../types/domain';
import { uint8ArrayToBase64, uploadPdfToFirestore } from '../../services/firebaseClient';
import { countPdfPages } from '../../utils/pdfReportGenerator';
import { ModalDialog } from '../ui/SharedUI';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

interface UploadedExamPdfDraft {
  file: File;
  base64: string;
  pageCount: number;
}

export function CreateExaminationModal({
  open,
  dataset,
  onClose,
  onCreate,
}: {
  open: boolean;
  dataset: InstitutionDataset;
  onClose: () => void;
  onCreate: (exam: Omit<Examination, 'id' | 'institutionId'>) => void;
}) {
  const qpInputRef = useRef<HTMLInputElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState(dataset.institution.academicYear);
  const [classId, setClassId] = useState(dataset.classes[0]?.id ?? '');
  const [batchId, setBatchId] = useState(dataset.batches[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState(dataset.subjects[0]?.id ?? '');
  const [totalMarks, setTotalMarks] = useState('70');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [questionPaperId, setQuestionPaperId] = useState(dataset.questionPapers[0]?.id ?? '');
  const [markingSchemeId, setMarkingSchemeId] = useState(dataset.markingSchemes[0]?.id ?? '');
  const [assignedTeacherId, setAssignedTeacherId] = useState(dataset.teachers[0]?.id ?? '');
  const [instructions, setInstructions] = useState(
    'Evaluate student answers strictly using the uploaded Question Sheet PDF and Answer Key PDF. Award fair partial marks and flag handwriting below 85% OCR confidence.'
  );

  const [questionSheetDraft, setQuestionSheetDraft] = useState<UploadedExamPdfDraft | null>(null);
  const [answerKeyDraft, setAnswerKeyDraft] = useState<UploadedExamPdfDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSelectPdf = async (
    kind: 'question_sheet' | 'answer_key',
    file: File | null
  ) => {
    setError('');
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError(
        `Please select a valid PDF (.pdf) file for the ${
          kind === 'question_sheet' ? 'Question Sheet' : 'Answer Key'
        }.`
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Uploaded PDF exceeds the 15 MB limit. Please compress the file before uploading.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pageCount = await countPdfPages(bytes);
      const base64 = uint8ArrayToBase64(bytes);
      const draft: UploadedExamPdfDraft = { file, base64, pageCount };
      if (kind === 'question_sheet') {
        setQuestionSheetDraft(draft);
      } else {
        setAnswerKeyDraft(draft);
      }
    } catch {
      setError('Could not read the selected PDF. Please ensure it is a valid PDF document.');
    }
  };

  const resetForm = () => {
    setName('');
    setQuestionSheetDraft(null);
    setAnswerKeyDraft(null);
    setError('');
    if (qpInputRef.current) qpInputRef.current.value = '';
    if (keyInputRef.current) keyInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Examination name is required.');
      return;
    }
    const marksNum = Number(totalMarks);
    if (!Number.isFinite(marksNum) || marksNum <= 0) {
      setError('Total marks must be a positive number.');
      return;
    }

    setSubmitting(true);
    try {
      const tempExamRef = `exam-${Date.now().toString().slice(-6)}`;
      let questionSheetPdfDocId: string | undefined;
      let questionSheetFileName: string | undefined;
      let questionSheetPageCount: number | undefined;
      let answerKeyPdfDocId: string | undefined;
      let answerKeyFileName: string | undefined;
      let answerKeyPageCount: number | undefined;

      if (questionSheetDraft) {
        const res = await uploadPdfToFirestore({
          institutionId: dataset.institution.id,
          evaluationId: tempExamRef,
          kind: 'question_sheet',
          fileName: questionSheetDraft.file.name,
          pdfBase64: questionSheetDraft.base64,
          pageCount: questionSheetDraft.pageCount,
          examTitle: name.trim(),
        });
        questionSheetPdfDocId = res.docId;
        questionSheetFileName = questionSheetDraft.file.name;
        questionSheetPageCount = questionSheetDraft.pageCount;
      }

      if (answerKeyDraft) {
        const res = await uploadPdfToFirestore({
          institutionId: dataset.institution.id,
          evaluationId: tempExamRef,
          kind: 'answer_key',
          fileName: answerKeyDraft.file.name,
          pdfBase64: answerKeyDraft.base64,
          pageCount: answerKeyDraft.pageCount,
          examTitle: name.trim(),
        });
        answerKeyPdfDocId = res.docId;
        answerKeyFileName = answerKeyDraft.file.name;
        answerKeyPageCount = answerKeyDraft.pageCount;
      }

      onCreate({
        name: name.trim(),
        academicYear: academicYear.trim() || dataset.institution.academicYear,
        subjectId,
        classId,
        batchId,
        totalMarks: marksNum,
        examDate,
        questionPaperId,
        markingSchemeId,
        questionSheetPdfDocId,
        questionSheetFileName,
        questionSheetPageCount,
        answerKeyPdfDocId,
        answerKeyFileName,
        answerKeyPageCount,
        assignedTeacherIds: assignedTeacherId ? [assignedTeacherId] : [],
        evaluationInstructions: instructions.trim(),
        totalSheets: 0,
        evaluatedSheets: 0,
        pendingReviewSheets: 0,
        failedSheets: 0,
        publishedSheets: 0,
        averageScore: 0,
        status: 'DRAFT',
      });

      resetForm();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save examination PDFs right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Create New Examination"
      subtitle="Upload the Question Sheet PDF and Answer Key PDF so Gemini AI evaluates student answer sheets directly against both documents."
      onClose={() => {
        if (!submitting) onClose();
      }}
      maxWidth="max-w-3xl"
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label htmlFor="exam-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Examination Name *
            </label>
            <input
              id="exam-name"
              disabled={submitting}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Grade 12 Physics — Pre-Board Mock Examination"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md focus:border-[#20AFBC] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="exam-year" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Academic Year
            </label>
            <input
              id="exam-year"
              disabled={submitting}
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
            />
          </div>
        </div>

        {/* 2 Dedicated PDF Upload Slots: Question Sheet & Answer Key */}
        <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#151B2B]">
                Upload Reference PDFs for AI Evaluation (Question Sheet &amp; Answer Key)
              </p>
              <p className="text-[11px] text-[#788391]">
                Gemini AI reads both PDFs when checking every student answer booklet and builds the LakVerse AI report page.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Slot 1: Question Sheet PDF */}
            <div>
              <label className="block text-[11px] font-semibold text-[#151B2B] mb-1.5 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#20AFBC]" />
                <span>1. Question Sheet PDF</span>
              </label>
              <input
                ref={qpInputRef}
                type="file"
                accept="application/pdf,.pdf"
                disabled={submitting}
                aria-label="Upload Question Sheet PDF"
                onChange={(e) => handleSelectPdf('question_sheet', e.target.files?.[0] ?? null)}
                className="hidden"
              />
              {!questionSheetDraft ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => qpInputRef.current?.click()}
                  className="w-full p-4 border-2 border-dashed border-[#D4DFE6] hover:border-[#20AFBC] bg-white rounded-md text-center transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#20AFBC] mx-auto mb-1" />
                  <span className="block text-xs font-semibold text-[#151B2B]">
                    Upload Question Sheet PDF
                  </span>
                  <span className="block text-[11px] text-[#788391] mt-0.5">
                    PDF up to 15 MB
                  </span>
                </button>
              ) : (
                <div className="p-3 bg-white border border-[#20AFBC]/60 rounded-md flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#151B2B] text-[#20AFBC] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#151B2B] truncate">
                        {questionSheetDraft.file.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#16865B]">
                        {(questionSheetDraft.file.size / 1024).toFixed(1)} KB ·{' '}
                        {questionSheetDraft.pageCount}p
                      </p>
                    </div>
                  </div>
                  {!submitting && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionSheetDraft(null);
                        if (qpInputRef.current) qpInputRef.current.value = '';
                      }}
                      aria-label="Remove Question Sheet PDF"
                      className="p-1 text-[#788391] hover:text-[#D9534F]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Slot 2: Answer Key PDF */}
            <div>
              <label className="block text-[11px] font-semibold text-[#151B2B] mb-1.5 flex items-center gap-1.5">
                <BookCheck className="w-3.5 h-3.5 text-[#20AFBC]" />
                <span>2. Answer Key / Marking Solution PDF</span>
              </label>
              <input
                ref={keyInputRef}
                type="file"
                accept="application/pdf,.pdf"
                disabled={submitting}
                aria-label="Upload Answer Key PDF"
                onChange={(e) => handleSelectPdf('answer_key', e.target.files?.[0] ?? null)}
                className="hidden"
              />
              {!answerKeyDraft ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => keyInputRef.current?.click()}
                  className="w-full p-4 border-2 border-dashed border-[#D4DFE6] hover:border-[#20AFBC] bg-white rounded-md text-center transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#20AFBC] mx-auto mb-1" />
                  <span className="block text-xs font-semibold text-[#151B2B]">
                    Upload Answer Key PDF
                  </span>
                  <span className="block text-[11px] text-[#788391] mt-0.5">
                    PDF up to 15 MB
                  </span>
                </button>
              ) : (
                <div className="p-3 bg-white border border-[#20AFBC]/60 rounded-md flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded bg-[#151B2B] text-[#20AFBC] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#151B2B] truncate">
                        {answerKeyDraft.file.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#16865B]">
                        {(answerKeyDraft.file.size / 1024).toFixed(1)} KB ·{' '}
                        {answerKeyDraft.pageCount}p
                      </p>
                    </div>
                  </div>
                  {!submitting && (
                    <button
                      type="button"
                      onClick={() => {
                        setAnswerKeyDraft(null);
                        if (keyInputRef.current) keyInputRef.current.value = '';
                      }}
                      aria-label="Remove Answer Key PDF"
                      className="p-1 text-[#788391] hover:text-[#D9534F]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="exam-subject" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Subject
            </label>
            <select
              id="exam-subject"
              disabled={submitting}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
            >
              {dataset.subjects.length === 0 ? (
                <option value="">General / Default</option>
              ) : (
                dataset.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="exam-class" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Class
            </label>
            <select
              id="exam-class"
              disabled={submitting}
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
            >
              {dataset.classes.length === 0 ? (
                <option value="">All Classes</option>
              ) : (
                dataset.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="exam-batch" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Batch
            </label>
            <select
              id="exam-batch"
              disabled={submitting}
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
            >
              {dataset.batches.length === 0 ? (
                <option value="">Default Batch</option>
              ) : (
                dataset.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="exam-marks" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Total Marks
            </label>
            <input
              id="exam-marks"
              type="number"
              min={1}
              disabled={submitting}
              value={totalMarks}
              onChange={(e) => setTotalMarks(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
            />
          </div>
          <div>
            <label htmlFor="exam-date" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Examination Date
            </label>
            <input
              id="exam-date"
              type="date"
              disabled={submitting}
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
            />
          </div>
          <div>
            <label htmlFor="exam-teacher" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Lead Evaluator
            </label>
            <select
              id="exam-teacher"
              disabled={submitting}
              value={assignedTeacherId}
              onChange={(e) => setAssignedTeacherId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
            >
              {dataset.teachers.length === 0 ? (
                <option value="">Assign Later</option>
              ) : (
                dataset.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {(dataset.questionPapers.length > 0 || dataset.markingSchemes.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="exam-qp" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Linked Question Template (Optional)
              </label>
              <select
                id="exam-qp"
                disabled={submitting}
                value={questionPaperId}
                onChange={(e) => setQuestionPaperId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                <option value="">Use Uploaded Question Sheet PDF</option>
                {dataset.questionPapers.map((qp) => (
                  <option key={qp.id} value={qp.id}>
                    {qp.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exam-ms" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Linked Marking Rubric (Optional)
              </label>
              <select
                id="exam-ms"
                disabled={submitting}
                value={markingSchemeId}
                onChange={(e) => setMarkingSchemeId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                <option value="">Use Uploaded Answer Key PDF</option>
                {dataset.markingSchemes.map((ms) => (
                  <option key={ms.id} value={ms.id}>
                    {ms.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="exam-instructions" className="block text-xs font-semibold text-[#151B2B] mb-1">
            Evaluation Instructions
          </label>
          <textarea
            id="exam-instructions"
            rows={2}
            disabled={submitting}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="w-full p-2.5 text-xs border border-[#E7EDF1] rounded-md"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EDF1]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving PDFs &amp; Examination...</span>
              </>
            ) : (
              <span>Create Examination</span>
            )}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
