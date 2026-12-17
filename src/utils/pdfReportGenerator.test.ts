import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { QuestionEvaluation } from '../types/domain';
import {
  appendEvaluationReportToPdf,
  computeReportTotals,
  countPdfPages,
  sanitizePdfText,
} from './pdfReportGenerator';
import { normalizeGeminiQuestionEvaluations } from '../../server/geminiService';

async function createSamplePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Student Answer Sheet - Page ${i}`, { x: 50, y: 780, size: 14, font });
    page.drawText(`Q${i}. Sample handwritten derivation for physics problem ${i}.`, {
      x: 50,
      y: 740,
      size: 11,
      font,
    });
  }
  return doc.save();
}

function makeQuestion(idx: number, marks: number, maxMarks: number): QuestionEvaluation {
  return {
    id: `qe-${idx}`,
    questionNumber: `Q${idx}`,
    pageNumber: 1,
    questionPrompt: `Derive Gauss's law and evaluate Φ_E for charge q_${idx} (≤ 10 μC).`,
    extractedAnswer: `Φ_E = (1/4πε₀)(q/r²) × 4πr² → Q_encl / ε₀`,
    modelAnswer: 'Net flux equals enclosed charge divided by permittivity of free space.',
    criteria: [
      { label: 'Formula & Setup', maxMarks: maxMarks / 2, awardedMarks: marks / 2, met: true },
      { label: 'Final Derivation', maxMarks: maxMarks / 2, awardedMarks: marks / 2, met: true },
    ],
    aiSuggestedMarks: marks,
    teacherFinalMarks: null,
    maxMarks,
    reasoning: 'Correct derivation with minor unit omission.',
    evidenceQuote: 'Φ_E = Q_encl / ε₀',
    confidence: 0.94,
    unclearHandwritingFlag: false,
    teacherFeedback: idx === 1 ? 'Well structured proof.' : '',
    approved: idx === 1,
    flaggedForReevaluation: false,
  };
}

test('sanitizePdfText converts Unicode math and currency symbols safely to WinAnsi ASCII', () => {
  const raw = '₹4/page · Φ_E = Q/ε₀ → 2×10⁻³ ≤ 5²';
  const cleaned = sanitizePdfText(raw);
  assert.ok(cleaned.includes('INR 4/page'));
  assert.ok(cleaned.includes('Phi'));
  assert.ok(cleaned.includes('->'));
  assert.ok(cleaned.includes('<='));
  assert.ok(cleaned.includes('^2'));
  assert.equal(/[^\x20-\x7E\n\r\t]/.test(cleaned), false);
});

test('appendEvaluationReportToPdf appends a valid question-by-question report page to the end of the PDF', async () => {
  const originalBytes = await createSamplePdf(2);
  assert.equal(await countPdfPages(originalBytes), 2);

  const questions = [makeQuestion(1, 4.5, 5), makeQuestion(2, 3.5, 5)];
  const totals = computeReportTotals(questions);
  assert.equal(totals.awarded, 8);
  assert.equal(totals.maxMarks, 10);
  assert.equal(totals.percentage, 80);

  const result = await appendEvaluationReportToPdf(originalBytes, {
    institutionName: 'Apex Public School',
    examTitle: 'Term II Physics Assessment',
    subjectName: 'Physics',
    studentName: 'Aarav Sharma',
    studentCode: 'XII-A-014',
    evaluationId: 'eval-901',
    evaluatedAt: '2026-12-15 10:30',
    approvalLabel: 'AI PROVISIONAL',
    aiModelUsed: 'gemini-4-hydrogen',
    overallSummary: 'Strong conceptual grasp of electrostatics with minor unit omissions.',
    questionSheetFileName: 'physics-preboard-question-sheet.pdf',
    answerKeyFileName: 'physics-preboard-answer-key.pdf',
    questionEvaluations: questions,
  });

  assert.equal(result.originalPageCount, 2);
  assert.equal(result.reportPagesAdded, 1);
  assert.equal(result.totalPages, 3);

  // Ensure output starts with %PDF- and parses cleanly via pdf-lib
  const header = Buffer.from(result.pdfBytes.subarray(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-');
  assert.equal(await countPdfPages(result.pdfBytes), 3);
});

test('appendEvaluationReportToPdf paginates cleanly across multiple report pages when many questions exist', async () => {
  const originalBytes = await createSamplePdf(1);
  const manyQuestions = Array.from({ length: 12 }, (_, i) => makeQuestion(i + 1, 4, 5));

  const result = await appendEvaluationReportToPdf(originalBytes, {
    institutionName: 'Apex Public School',
    examTitle: 'Full Syllabus Mock Exam',
    subjectName: 'Physics',
    studentName: 'Meera Iyer',
    evaluationId: 'eval-902',
    evaluatedAt: '2026-12-15 11:00',
    approvalLabel: 'TEACHER APPROVED',
    questionEvaluations: manyQuestions,
  });

  assert.equal(result.originalPageCount, 1);
  assert.ok(result.reportPagesAdded >= 2, 'Expected pagination across >= 2 report pages');
  assert.equal(result.totalPages, 1 + result.reportPagesAdded);
  assert.equal(await countPdfPages(result.pdfBytes), result.totalPages);
});

test('normalizeGeminiQuestionEvaluations clamps out-of-range marks and flags low confidence', () => {
  const res = normalizeGeminiQuestionEvaluations(
    [
      {
        questionNumber: 'Q1',
        pageNumber: 99,
        questionPrompt: 'Explain Ohm law',
        extractedAnswer: 'V = IR',
        maxMarks: 5,
        aiSuggestedMarks: 8.7,
        confidence: 0.62,
      },
      {
        questionNumber: 'Q2',
        pageNumber: 2,
        questionPrompt: 'State Kirchhoff loop rule',
        extractedAnswer: 'Sum of potential differences around closed loop is zero.',
        maxMarks: 5,
        aiSuggestedMarks: 4.4,
        confidence: 0.95,
      },
    ],
    2
  );

  assert.equal(res.questionEvaluations.length, 2);
  assert.equal(res.questionEvaluations[0].aiSuggestedMarks, 5); // clamped to maxMarks
  assert.equal(res.questionEvaluations[0].pageNumber, 1); // out-of-range page falls back to 1
  assert.equal(res.questionEvaluations[0].unclearHandwritingFlag, true); // confidence 0.62 < 0.78
  assert.equal(res.questionEvaluations[0].annotation?.markSymbol, 'check');
  assert.ok(res.questionEvaluations[0].annotation && res.questionEvaluations[0].annotation.widthPct >= 18);
  assert.equal(res.questionEvaluations[1].aiSuggestedMarks, 4.5); // rounded to 0.5 step
  assert.equal(res.questionEvaluations[1].annotation?.markSymbol, 'partial');
  assert.equal(res.aiMarks, 9.5);
  assert.equal(res.maxMarks, 10);
});

test('appendEvaluationReportToPdf stamps annotations onto original answer pages (full, partial, zero, flagged)', async () => {
  const originalBytes = await createSamplePdf(2);
  const q1: QuestionEvaluation = {
    ...makeQuestion(1, 5, 5),
    pageNumber: 1,
    annotation: {
      topPct: 12,
      leftPct: 6,
      widthPct: 86,
      heightPct: 22,
      markSymbol: 'check',
      shortNote: 'Full credit: exact derivation and units.',
    },
  };
  const q2: QuestionEvaluation = {
    ...makeQuestion(2, 2.5, 5),
    pageNumber: 1,
    annotation: {
      topPct: 40,
      leftPct: 6,
      widthPct: 86,
      heightPct: 22,
      markSymbol: 'partial',
      shortNote: 'Partial credit: missing boundary condition.',
    },
  };
  const q3: QuestionEvaluation = {
    ...makeQuestion(3, 0, 5),
    pageNumber: 2,
    flaggedForReevaluation: true,
    teacherFeedback: 'Recheck page 2 step 3 carefully.',
    annotation: {
      topPct: 14,
      leftPct: 8,
      widthPct: 82,
      heightPct: 24,
      markSymbol: 'cross',
      shortNote: 'Incorrect formula applied.',
    },
  };

  const unannotated = await appendEvaluationReportToPdf(originalBytes, {
    institutionName: 'Apex Public School',
    examTitle: 'Physics Final',
    subjectName: 'Physics',
    studentName: 'Kabir Mehta',
    evaluationId: 'eval-ann-01',
    evaluatedAt: '2026-12-17 06:10',
    approvalLabel: 'TEACHER REVIEWED',
    annotateAnswerPages: false,
    questionEvaluations: [q1, q2, q3],
  });

  const annotated = await appendEvaluationReportToPdf(originalBytes, {
    institutionName: 'Apex Public School',
    examTitle: 'Physics Final',
    subjectName: 'Physics',
    studentName: 'Kabir Mehta',
    evaluationId: 'eval-ann-01',
    evaluatedAt: '2026-12-17 06:10',
    approvalLabel: 'TEACHER REVIEWED',
    annotateAnswerPages: true,
    questionEvaluations: [q1, q2, q3],
  });

  assert.equal(annotated.originalPageCount, 2);
  assert.equal(annotated.totalPages, unannotated.totalPages);
  assert.ok(
    annotated.pdfBytes.byteLength > unannotated.pdfBytes.byteLength,
    'Annotated PDF should contain additional vector/text drawing operators on original answer pages'
  );
  assert.equal(await countPdfPages(annotated.pdfBytes), annotated.totalPages);
});

