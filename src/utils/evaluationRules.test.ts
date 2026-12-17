import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPublishEvaluation,
  canTransitionEvaluationStatus,
  clampMarks,
  computeSheetTotals,
  hasAccountFeature,
  hasPermission,
  hasUserPermission,
  parseStudentsCsv,
  reservePageCredits,
  settleEvaluatedPage,
} from './evaluationRules';
import type { AnswerSheetEvaluation, CreditWallet, QuestionEvaluation } from '../types/domain';

const sampleQuestions: QuestionEvaluation[] = [
  {
    id: 'qe-1',
    questionNumber: 'Q1',
    pageNumber: 1,
    questionPrompt: 'State and prove Gauss Law',
    extractedAnswer: 'Flux = q/e0',
    modelAnswer: 'Flux = q/e0',
    criteria: [],
    aiSuggestedMarks: 8.5,
    teacherFinalMarks: null,
    maxMarks: 10,
    reasoning: 'Clear proof',
    evidenceQuote: 'dA = dA r_hat',
    confidence: 0.94,
    unclearHandwritingFlag: false,
    teacherFeedback: '',
    approved: false,
    flaggedForReevaluation: false,
  },
  {
    id: 'qe-2',
    questionNumber: 'Q2',
    pageNumber: 2,
    questionPrompt: 'Evaluate definite integral',
    extractedAnswer: '1/4 (e^2 + 1)',
    modelAnswer: '1/4 (e^2 + 1)',
    criteria: [],
    aiSuggestedMarks: 9,
    teacherFinalMarks: 9.5,
    maxMarks: 10,
    reasoning: 'Correct substitution',
    evidenceQuote: 'u = x, dv = e^2x dx',
    confidence: 0.96,
    unclearHandwritingFlag: false,
    teacherFeedback: 'Clean work',
    approved: true,
    flaggedForReevaluation: false,
  },
];

test('clampMarks enforces [0, maxMarks] and 0.5 step precision', () => {
  assert.equal(clampMarks(12, 10), 10);
  assert.equal(clampMarks(-2, 10), 0);
  assert.equal(clampMarks(7.3, 10), 7.5);
  assert.equal(clampMarks(7.2, 10), 7);
});

test('computeSheetTotals sums AI vs teacher-final marks deterministically', () => {
  const totals = computeSheetTotals(sampleQuestions);
  assert.equal(totals.aiTotal, 17.5);
  assert.equal(totals.finalTotal, 18);
  assert.equal(totals.maxTotal, 20);
  assert.equal(totals.allApproved, false);
});

test('AI-generated marks cannot be published until explicitly approved by teacher', () => {
  const unapprovedSheet: AnswerSheetEvaluation = {
    id: 'eval-1',
    institutionId: 'inst-1',
    examinationId: 'exam-1',
    studentId: 'stu-1',
    subjectId: 'sub-1',
    classId: 'cls-1',
    batchId: 'bat-1',
    uploadedAt: '2026-12-10',
    status: 'REVIEW_REQUIRED',
    aiMarks: 17.5,
    finalMarks: null,
    maxMarks: 20,
    approvalStatus: 'PENDING',
    assignedTeacherId: 'tch-1',
    pageCount: 2,
    pages: [],
    questionEvaluations: sampleQuestions,
  };

  assert.equal(canPublishEvaluation(unapprovedSheet).allowed, false);

  const approvedSheet: AnswerSheetEvaluation = {
    ...unapprovedSheet,
    status: 'APPROVED',
    approvalStatus: 'APPROVED',
    finalMarks: 18,
    questionEvaluations: sampleQuestions.map((q) => ({ ...q, approved: true })),
  };

  assert.equal(canPublishEvaluation(approvedSheet).allowed, true);
});

test('evaluation lifecycle transitions respect state machine order', () => {
  assert.equal(canTransitionEvaluationStatus('UPLOADED', 'QUEUED'), true);
  assert.equal(canTransitionEvaluationStatus('REVIEW_REQUIRED', 'PUBLISHED'), false);
  assert.equal(canTransitionEvaluationStatus('APPROVED', 'PUBLISHED'), true);
});

test('credit wallet reserves, charges once per page, and releases failed pages', () => {
  const wallet: CreditWallet = {
    institutionId: 'inst-1',
    pagesPurchased: 1000,
    pagesConsumed: 500,
    pagesReserved: 0,
    pagesRemaining: 500,
    currentMonthUsage: 100,
    pricePerPageInr: 4,
    chargedPageIds: [],
  };

  const reserved = reservePageCredits(wallet, 2, 'JOB-1');
  assert.equal(reserved.ok, true);
  assert.equal(reserved.wallet.pagesRemaining, 498);
  assert.equal(reserved.wallet.pagesReserved, 2);

  // Page 1 succeeds -> charged once
  const settled1 = settleEvaluatedPage(reserved.wallet, 'page-1', true, 'JOB-1');
  assert.equal(settled1.charged, true);
  assert.equal(settled1.wallet.pagesConsumed, 501);
  assert.equal(settled1.wallet.pagesReserved, 1);

  // Duplicate settlement for page-1 -> idempotent (not charged twice)
  const dup = settleEvaluatedPage(settled1.wallet, 'page-1', true, 'JOB-1');
  assert.equal(dup.charged, false);
  assert.equal(dup.wallet.pagesConsumed, 501);

  // Page 2 fails -> credit released back to remaining balance
  const failed2 = settleEvaluatedPage(dup.wallet, 'page-2', false, 'JOB-1');
  assert.equal(failed2.charged, false);
  assert.equal(failed2.released, true);
  assert.equal(failed2.wallet.pagesRemaining, 499);
  assert.equal(failed2.wallet.pagesReserved, 0);
});

test('RBAC prevents teachers from managing billing or publishing unapproved results', () => {
  assert.equal(hasPermission('TEACHER', 'approve_marks'), true);
  assert.equal(hasPermission('TEACHER', 'manage_billing'), false);
  assert.equal(hasPermission('INSTITUTION_OWNER', 'manage_billing'), true);
  assert.equal(hasPermission('EXAM_COORDINATOR', 'create_examination'), true);
});

test('custom account feature grants control institution module access cleanly', () => {
  assert.equal(hasAccountFeature('TEACHER', 'create_examinations'), false);
  assert.equal(
    hasAccountFeature('TEACHER', 'create_examinations', ['create_examinations', 'evaluate_papers']),
    true
  );
  assert.equal(hasAccountFeature('INSTITUTION_OWNER', 'request_credits', ['evaluate_papers']), false);
  assert.equal(
    hasUserPermission('TEACHER', 'create_examination', ['create_examinations', 'evaluate_papers']),
    true
  );
  assert.equal(
    hasUserPermission('INSTITUTION_OWNER', 'manage_billing', ['create_examinations']),
    false
  );
  assert.equal(hasUserPermission('INSTITUTION_OWNER', 'manage_platform_super_admin'), false);
});

test('parseStudentsCsv imports valid rows and flags malformed rows', () => {
  const csv = [
    'Code,Name,Class,Email,Phone,Batch',
    'STX-901,Rohan Kulkarni,Grade 12 Science,rohan@xaviers.edu,+91 98111 22334,Morning Batch A',
    'BAD-ROW-ONLY-TWO,Cols',
  ].join('\n');

  const result = parseStudentsCsv(
    csv,
    'inst-1',
    'cls-1',
    'bat-1',
    { 'grade 12 science': 'cls-12a' },
    { 'morning batch a': 'bat-a' }
  );

  assert.equal(result.students.length, 1);
  assert.equal(result.students[0].classId, 'cls-12a');
  assert.equal(result.errors.length, 1);
});
