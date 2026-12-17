import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearServerEvaluationCaches,
  computeExactEvaluationCacheKey,
  computeReferenceCacheKey,
  getCompiledReferenceEntry,
  prepareReferenceCacheWithGemini,
} from './geminiService.ts';
import { matchPdfFileToStudent } from '../src/utils/bulkMatching.ts';
import type { Student } from '../src/types/domain.ts';

test('computeReferenceCacheKey produces stable SHA-256 keys and detects changes', () => {
  const keyA = computeReferenceCacheKey({
    questionSheetPdfBase64: 'JVBERi0xLjQgcXVlc3Rpb25z',
    answerKeyPdfBase64: 'JVBERi0xLjQgYW5zd2VyIGtleQ==',
    rubricInstructions: 'Award 0.5 mark for formula.',
  });
  const keyB = computeReferenceCacheKey({
    questionSheetPdfBase64: 'JVBERi0xLjQgcXVlc3Rpb25z',
    answerKeyPdfBase64: 'JVBERi0xLjQgYW5zd2VyIGtleQ==',
    rubricInstructions: 'Award 0.5 mark for formula.',
  });
  const keyC = computeReferenceCacheKey({
    questionSheetPdfBase64: 'JVBERi0xLjQgcXVlc3Rpb25z',
    answerKeyPdfBase64: 'JVBERi0xLjQgYW5zd2VyIGtleQ==',
    rubricInstructions: 'Strict units deduction.',
  });

  assert.equal(keyA, keyB);
  assert.notEqual(keyA, keyC);
  assert.ok(keyA.startsWith('ref-'));
});

test('prepareReferenceCacheWithGemini caches static exam rubric digests and hits on reuse', async () => {
  clearServerEvaluationCaches();

  const first = await prepareReferenceCacheWithGemini({
    examTitle: 'Midterm Physics',
    subjectName: 'Physics',
    questionPaperContext: [
      { number: 'Q1', prompt: 'State Ohm law and derive V=IR.', maxMarks: 5 },
    ],
    markingSchemeContext: [
      {
        questionNumber: 'Q1',
        maxMarks: 5,
        modelAnswer: 'Current is proportional to voltage at constant temperature.',
        criteria: [{ label: 'Formula', marks: 2, partialCreditRule: 'State V=IR' }],
      },
    ],
  });

  assert.equal(first.cacheHit, false);
  assert.equal(first.questionCount, 1);
  assert.ok(first.digestChars > 20);
  assert.ok(getCompiledReferenceEntry(first.referenceCacheKey));

  const second = await prepareReferenceCacheWithGemini({
    examTitle: 'Midterm Physics',
    subjectName: 'Physics',
    questionPaperContext: [
      { number: 'Q1', prompt: 'State Ohm law and derive V=IR.', maxMarks: 5 },
    ],
    markingSchemeContext: [
      {
        questionNumber: 'Q1',
        maxMarks: 5,
        modelAnswer: 'Current is proportional to voltage at constant temperature.',
        criteria: [{ label: 'Formula', marks: 2, partialCreditRule: 'State V=IR' }],
      },
    ],
  });

  assert.equal(second.cacheHit, true);
  assert.equal(second.referenceCacheKey, first.referenceCacheKey);

  const exactKey1 = computeExactEvaluationCacheKey('cGRmMQ==', first.referenceCacheKey);
  const exactKey2 = computeExactEvaluationCacheKey('cGRmMg==', first.referenceCacheKey);
  assert.notEqual(exactKey1, exactKey2);
});

test('matchPdfFileToStudent matches student codes, names, and clean fallbacks', () => {
  const students: Student[] = [
    {
      id: 'stu-1',
      institutionId: 'inst-1',
      name: 'Aarav Sharma',
      studentCode: 'XII-A-014',
      classId: 'c1',
      batchId: 'b1',
      email: 'aarav@school.edu',
      guardianPhone: '+91-9810000001',
      averageScore: 84,
      trendDelta: 2.5,
      examsTaken: 3,
      weakTopics: [],
      needsAttention: false,
    },
    {
      id: 'stu-2',
      institutionId: 'inst-1',
      name: 'Diya Patel',
      studentCode: 'XII-A-022',
      classId: 'c1',
      batchId: 'b1',
      email: 'diya@school.edu',
      guardianPhone: '+91-9810000002',
      averageScore: 79,
      trendDelta: -1.2,
      examsTaken: 3,
      weakTopics: [],
      needsAttention: false,
    },
  ];

  const matchByCode = matchPdfFileToStudent('XII-A-014_Physics_AnswerSheet.pdf', students, 1);
  assert.equal(matchByCode.studentId, 'stu-1');

  const matchByName = matchPdfFileToStudent('diya_patel_midterm.pdf', students, 2);
  assert.equal(matchByName.studentId, 'stu-2');

  const fallback = matchPdfFileToStudent('104_rohan_verma_sheet.pdf', students, 3);
  assert.equal(fallback.studentId, 'MANUAL');
  assert.equal(fallback.manualStudentCode, '104');
  assert.equal(fallback.manualStudentName, 'Rohan Verma');
});
