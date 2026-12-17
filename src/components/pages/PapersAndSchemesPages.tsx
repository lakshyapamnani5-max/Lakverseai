import React, { useState } from 'react';
import { FileText, ListChecks, Plus, Upload } from 'lucide-react';
import type {
  InstitutionDataset,
  MarkingScheme,
  QuestionItem,
  QuestionPaper,
} from '../../types/domain';
import { ModalDialog, PageHeader, SectionCard } from '../ui/SharedUI';

/* ============================================================================
 * QUESTION PAPERS MODULE
 * ========================================================================== */
export function QuestionPapersPage({
  dataset,
  onAddQuestionPaper,
  onAddQuestionToPaper,
}: {
  dataset: InstitutionDataset;
  onAddQuestionPaper: (paper: Omit<QuestionPaper, 'id' | 'institutionId'>) => void;
  onAddQuestionToPaper: (paperId: string, question: Omit<QuestionItem, 'id'>) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(dataset.questionPapers[0]?.id ?? '');
  const [createOpen, setCreateOpen] = useState(false);
  const [addQOpen, setAddQOpen] = useState(false);

  // Create paper fields
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(dataset.subjects[0]?.id ?? '');
  const [classId, setClassId] = useState(dataset.classes[0]?.id ?? '');
  const [totalMarks, setTotalMarks] = useState('70');
  const [fileName, setFileName] = useState('Exam_Question_Paper_2026.pdf');

  // Add manual question fields
  const [qNumber, setQNumber] = useState('Q4');
  const [qSection, setQSection] = useState('Section B — Structured');
  const [qPrompt, setQPrompt] = useState('');
  const [qMarks, setQMarks] = useState('5');

  const selectedPaper =
    dataset.questionPapers.find((p) => p.id === selectedId) ?? dataset.questionPapers[0] ?? null;

  const handleCreatePaper = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddQuestionPaper({
      title: title.trim(),
      subjectId,
      classId,
      totalMarks: Math.max(10, Number(totalMarks) || 70),
      durationMinutes: 180,
      uploadedAt: '2026-12-11',
      fileName: fileName.trim() || 'Uploaded_Paper.pdf',
      questions: [],
    });
    setTitle('');
    setCreateOpen(false);
  };

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaper || !qPrompt.trim()) return;
    onAddQuestionToPaper(selectedPaper.id, {
      number: qNumber.trim() || 'Q1',
      section: qSection.trim() || 'Section A',
      prompt: qPrompt.trim(),
      maxMarks: Math.max(1, Number(qMarks) || 5),
    });
    setQPrompt('');
    setAddQOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Question Papers"
        description="Upload PDF question papers, structure sections and subquestions, and configure maximum marks for AI question mapping."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Question Paper</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <SectionCard title="Repository" className="lg:col-span-4" noPadding>
          <ul className="divide-y divide-[#E7EDF1]">
            {dataset.questionPapers.map((paper) => {
              const sub = dataset.subjects.find((s) => s.id === paper.subjectId);
              const active = selectedPaper?.id === paper.id;
              return (
                <li key={paper.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(paper.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? 'bg-[#20AFBC]/8' : 'hover:bg-[#F6F9FB]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <FileText
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          active ? 'text-[#20AFBC]' : 'text-[#788391]'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#151B2B] truncate">
                          {paper.title}
                        </p>
                        <p className="text-[11px] text-[#788391] mt-0.5 font-mono">
                          {sub?.code} · {paper.totalMarks}M · {paper.questions.length} Qs
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionCard>

        {/* Right Preview & Question Builder */}
        <SectionCard
          className="lg:col-span-8"
          title={selectedPaper?.title ?? 'Select a Question Paper'}
          subtitle={
            selectedPaper
              ? `${selectedPaper.fileName} · ${selectedPaper.durationMinutes} mins · Max ${selectedPaper.totalMarks} marks`
              : undefined
          }
          action={
            selectedPaper && (
              <button
                type="button"
                onClick={() => setAddQOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#151B2B] hover:bg-[#111827] rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Question</span>
              </button>
            )
          }
        >
          {selectedPaper ? (
            <div className="space-y-3">
              {selectedPaper.questions.length === 0 ? (
                <p className="text-xs text-[#788391] py-6 text-center">
                  No structured questions configured yet. Click &ldquo;Add Question&rdquo; to map question numbers and max marks.
                </p>
              ) : (
                selectedPaper.questions.map((q) => (
                  <div key={q.id} className="p-4 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#151B2B]">
                        {q.number} · {q.section}
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#20AFBC]">
                        {q.maxMarks} marks
                      </span>
                    </div>
                    <p className="text-xs text-[#172033] mt-1.5 leading-relaxed">{q.prompt}</p>
                    {q.subquestions && q.subquestions.length > 0 && (
                      <ul className="mt-2 space-y-1 pl-3 border-l border-[#D2DCE3] text-[11px] text-[#788391]">
                        {q.subquestions.map((sq, i) => (
                          <li key={i}>{sq}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : null}
        </SectionCard>
      </div>

      <ModalDialog open={createOpen} title="Upload Question Paper" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreatePaper} className="space-y-3.5">
          <div>
            <label htmlFor="qp-title" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Question Paper Title
            </label>
            <input
              id="qp-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Grade 12 Physics — Final Mock Paper"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="qp-sub" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Subject
              </label>
              <select
                id="qp-sub"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="qp-cls" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Class
              </label>
              <select
                id="qp-cls"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="qp-marks" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Maximum Marks
              </label>
              <input
                id="qp-marks"
                type="number"
                value={totalMarks}
                onChange={(e) => setTotalMarks(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="qp-file" className="block text-xs font-semibold text-[#151B2B] mb-1">
                PDF File Name (Firebase Storage target)
              </label>
              <input
                id="qp-file"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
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
              Save Question Paper
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={addQOpen} title="Add Question Manually" onClose={() => setAddQOpen(false)}>
        <form onSubmit={handleAddQuestion} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="q-num" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Question No.
              </label>
              <input
                id="q-num"
                value={qNumber}
                onChange={(e) => setQNumber(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="q-sec" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Section
              </label>
              <input
                id="q-sec"
                value={qSection}
                onChange={(e) => setQSection(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="q-max" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Max Marks
              </label>
              <input
                id="q-max"
                type="number"
                min={1}
                value={qMarks}
                onChange={(e) => setQMarks(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="q-prompt" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Question Statement
            </label>
            <textarea
              id="q-prompt"
              rows={3}
              value={qPrompt}
              onChange={(e) => setQPrompt(e.target.value)}
              placeholder="Enter complete question prompt..."
              className="w-full p-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddQOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Add Question
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * MARKING SCHEMES MODULE
 * ========================================================================== */
export function MarkingSchemesPage({
  dataset,
  onAddMarkingScheme,
}: {
  dataset: InstitutionDataset;
  onAddMarkingScheme: (scheme: Omit<MarkingScheme, 'id' | 'institutionId'>) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(dataset.markingSchemes[0]?.id ?? '');
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(dataset.subjects[0]?.id ?? '');
  const [subjectType, setSubjectType] = useState<MarkingScheme['subjectType']>('MATHEMATICS');
  const [modelAnswer, setModelAnswer] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');

  const selectedScheme =
    dataset.markingSchemes.find((m) => m.id === selectedId) ?? dataset.markingSchemes[0] ?? null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddMarkingScheme({
      title: title.trim(),
      subjectId,
      subjectType,
      questionPaperId: dataset.questionPapers[0]?.id ?? '',
      updatedAt: '2026-12-11',
      entries: [
        {
          questionNumber: 'Q1',
          maxMarks: 10,
          modelAnswer: modelAnswer.trim() || 'Model answer criteria configured.',
          specialInstructions:
            specialInstructions.trim() || 'Award partial marks proportionally for valid intermediate steps.',
          criteria: [
            {
              id: `cr-new-${Date.now()}`,
              label: 'Core Conceptual Setup & Method',
              marks: 5,
              keywords: ['formula', 'derivation'],
              partialCreditRule: 'Award 2.5M for correct setup even if final arithmetic differs.',
            },
            {
              id: `cr-new2-${Date.now()}`,
              label: 'Final Solution & Units',
              marks: 5,
              keywords: ['final value', 'units'],
              partialCreditRule: 'Deduct 0.5M for missing SI units.',
            },
          ],
        },
      ],
    });
    setTitle('');
    setModelAnswer('');
    setSpecialInstructions('');
    setCreateOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Marking Schemes"
        description="Define model answers, partial-credit rules, key concepts, and subject-specific rubrics for mathematical and descriptive papers."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Marking Scheme</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <SectionCard title="Configured Rubrics" className="lg:col-span-4" noPadding>
          <ul className="divide-y divide-[#E7EDF1]">
            {dataset.markingSchemes.map((scheme) => {
              const active = selectedScheme?.id === scheme.id;
              return (
                <li key={scheme.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(scheme.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? 'bg-[#20AFBC]/8' : 'hover:bg-[#F6F9FB]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <ListChecks
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          active ? 'text-[#20AFBC]' : 'text-[#788391]'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#151B2B] truncate">
                          {scheme.title}
                        </p>
                        <p className="text-[11px] text-[#788391] mt-0.5">
                          {scheme.subjectType} · Updated {scheme.updatedAt}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionCard>

        <SectionCard
          className="lg:col-span-8"
          title={selectedScheme?.title ?? 'Marking Scheme Details'}
          subtitle={
            selectedScheme
              ? `Rubric Profile: ${selectedScheme.subjectType} · Partial-marking rules enabled`
              : undefined
          }
        >
          {selectedScheme ? (
            <div className="space-y-5">
              {selectedScheme.entries.map((entry, idx) => (
                <div key={idx} className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#151B2B]">
                      {entry.questionNumber} — Model Answer & Criteria
                    </h3>
                    <span className="text-xs font-mono font-semibold text-[#20AFBC]">
                      Max {entry.maxMarks} marks
                    </span>
                  </div>

                  <div className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-xs text-[#172033] leading-relaxed">
                    {entry.modelAnswer}
                  </div>

                  <div className="border border-[#E7EDF1] rounded-md overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F6F9FB] border-b border-[#E7EDF1] text-[11px] text-[#788391]">
                          <th className="py-2 px-3.5 font-semibold">Criterion & Partial Credit Rule</th>
                          <th className="py-2 px-3.5 font-semibold">Keywords / Concepts</th>
                          <th className="py-2 px-3.5 text-right font-semibold">Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7EDF1]">
                        {entry.criteria.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2.5 px-3.5">
                              <p className="font-semibold text-[#151B2B]">{c.label}</p>
                              <p className="text-[#788391] mt-0.5">{c.partialCreditRule}</p>
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-[11px] text-[#4B5565]">
                              {c.keywords.join(', ')}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-[#151B2B] whitespace-nowrap">
                              {c.marks}M
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="text-xs text-[#4B5565]">
                    <span className="font-semibold text-[#151B2B]">Special evaluation instructions: </span>
                    {entry.specialInstructions}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </SectionCard>
      </div>

      <ModalDialog open={createOpen} title="Create Marking Scheme" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label htmlFor="ms-title" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Rubric Title
            </label>
            <input
              id="ms-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Calculus II — Stepwise Partial Credit Scheme"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ms-sub" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Subject
              </label>
              <select
                id="ms-sub"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ms-type" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Evaluation Mode
              </label>
              <select
                id="ms-type"
                value={subjectType}
                onChange={(e) => setSubjectType(e.target.value as MarkingScheme['subjectType'])}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                <option value="MATHEMATICS">Mathematics (Stepwise / ECF)</option>
                <option value="SCIENCES">Sciences (Formula & Diagram)</option>
                <option value="DESCRIPTIVE">Descriptive / Humanities</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="ms-model" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Model Answer
            </label>
            <textarea
              id="ms-model"
              rows={3}
              value={modelAnswer}
              onChange={(e) => setModelAnswer(e.target.value)}
              placeholder="Enter reference solution or key marking points..."
              className="w-full p-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div>
            <label htmlFor="ms-inst" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Special Evaluation Instructions
            </label>
            <input
              id="ms-inst"
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              placeholder="e.g. Apply Error Carried Forward for sign mistakes..."
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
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
              Save Marking Scheme
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
