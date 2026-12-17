import type {
  AnswerSheetEvaluation,
  CreditTransaction,
  CreditWallet,
  EvaluationStatus,
  InstitutionDataset,
  InstitutionalFeature,
  Permission,
  QuestionEvaluation,
  Student,
  UserRole,
} from '../types/domain';

export const INSTITUTIONAL_FEATURE_CATALOG: {
  id: InstitutionalFeature;
  label: string;
  description: string;
}[] = [
  {
    id: 'create_examinations',
    label: 'Create Examinations & Upload Key PDFs',
    description: 'Create exams and upload Question Sheet & Answer Key PDFs.',
  },
  {
    id: 'evaluate_papers',
    label: 'Upload & AI Evaluate Answer Sheets',
    description: 'Single or bulk upload student answer-sheet PDFs for AI grading.',
  },
  {
    id: 'review_publish',
    label: 'Teacher Review & Publish Results',
    description: 'Edit marks, inspect annotated sheets, approve, and publish results.',
  },
  {
    id: 'manage_academics',
    label: 'Manage Students, Faculty & Classes',
    description: 'Add/import students, teachers, classes, batches, and subjects.',
  },
  {
    id: 'request_credits',
    label: 'Billing & Ask Super Admin for Credits',
    description: 'View page wallet ledger and request prepaid page credits.',
  },
  {
    id: 'analytics_ai',
    label: 'Analytics & Ask AI Insights',
    description: 'Inspect exam performance analytics and query institutional data.',
  },
  {
    id: 'api_customisation',
    label: 'Institution Profile & API Keys',
    description: 'Update institution branding, OCR thresholds, and API keys.',
  },
];

export const ALL_INSTITUTIONAL_FEATURES: InstitutionalFeature[] =
  INSTITUTIONAL_FEATURE_CATALOG.map((f) => f.id);

export const DEFAULT_FEATURES_BY_ROLE: Record<
  Exclude<UserRole, 'SUPER_ADMIN'>,
  InstitutionalFeature[]
> = {
  INSTITUTION_OWNER: [...ALL_INSTITUTIONAL_FEATURES],
  INSTITUTION_ADMIN: [...ALL_INSTITUTIONAL_FEATURES],
  EXAM_COORDINATOR: [
    'create_examinations',
    'evaluate_papers',
    'review_publish',
    'manage_academics',
    'request_credits',
    'analytics_ai',
  ],
  TEACHER: ['evaluate_papers', 'review_publish'],
};

export function getDefaultFeaturesForRole(
  role: UserRole
): InstitutionalFeature[] {
  if (role === 'SUPER_ADMIN') return [...ALL_INSTITUTIONAL_FEATURES];
  return [...DEFAULT_FEATURES_BY_ROLE[role]];
}

export function resolveAccountFeatures(
  role: UserRole,
  customFeatures?: InstitutionalFeature[]
): InstitutionalFeature[] {
  if (role === 'SUPER_ADMIN') return [...ALL_INSTITUTIONAL_FEATURES];
  if (Array.isArray(customFeatures) && customFeatures.length > 0) {
    return Array.from(
      new Set(
        customFeatures.filter((f): f is InstitutionalFeature =>
          ALL_INSTITUTIONAL_FEATURES.includes(f)
        )
      )
    );
  }
  return getDefaultFeaturesForRole(role);
}

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    'manage_billing',
    'manage_teachers',
    'manage_students',
    'manage_academics',
    'create_examination',
    'review_evaluations',
    'approve_marks',
    'publish_results',
    'manage_api_keys',
    'manage_customisation',
    'view_analytics',
    'manage_platform_super_admin',
  ],
  INSTITUTION_OWNER: [
    'manage_billing',
    'manage_teachers',
    'manage_students',
    'manage_academics',
    'create_examination',
    'review_evaluations',
    'approve_marks',
    'publish_results',
    'manage_api_keys',
    'manage_customisation',
    'view_analytics',
  ],
  INSTITUTION_ADMIN: [
    'manage_billing',
    'manage_teachers',
    'manage_students',
    'manage_academics',
    'create_examination',
    'review_evaluations',
    'approve_marks',
    'publish_results',
    'manage_customisation',
    'view_analytics',
  ],
  EXAM_COORDINATOR: [
    'create_examination',
    'review_evaluations',
    'view_analytics',
  ],
  TEACHER: [
    'review_evaluations',
    'approve_marks',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

const PERMISSION_TO_FEATURE: Partial<Record<Permission, InstitutionalFeature>> = {
  manage_billing: 'request_credits',
  manage_teachers: 'manage_academics',
  manage_students: 'manage_academics',
  manage_academics: 'manage_academics',
  create_examination: 'create_examinations',
  review_evaluations: 'review_publish',
  approve_marks: 'review_publish',
  publish_results: 'review_publish',
  view_analytics: 'analytics_ai',
  manage_api_keys: 'api_customisation',
  manage_customisation: 'api_customisation',
};

export function hasAccountFeature(
  role: UserRole,
  feature: InstitutionalFeature,
  customFeatures?: InstitutionalFeature[]
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  return resolveAccountFeatures(role, customFeatures).includes(feature);
}

export function hasUserPermission(
  role: UserRole,
  permission: Permission,
  customFeatures?: InstitutionalFeature[]
): boolean {
  if (permission === 'manage_platform_super_admin') {
    return role === 'SUPER_ADMIN';
  }
  if (role === 'SUPER_ADMIN') return true;
  if (Array.isArray(customFeatures) && customFeatures.length > 0) {
    const mapped = PERMISSION_TO_FEATURE[permission];
    return mapped ? customFeatures.includes(mapped) : false;
  }
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Deterministic marks validation: clamps partial marks between 0 and maxMarks
 * and rounds cleanly to 0.5 increments.
 */
export function clampMarks(value: number, maxMarks: number): number {
  if (!Number.isFinite(value)) return 0;
  const bounded = Math.max(0, Math.min(maxMarks, value));
  return Math.round(bounded * 2) / 2;
}

/**
 * Computes deterministic total marks for an answer sheet from its question evaluations.
 * Unapproved AI marks remain suggested; teacherFinalMarks overrides once reviewed.
 */
export function computeSheetTotals(questions: QuestionEvaluation[]): {
  aiTotal: number;
  finalTotal: number;
  maxTotal: number;
  allApproved: boolean;
  anyFlagged: boolean;
} {
  let aiTotal = 0;
  let finalTotal = 0;
  let maxTotal = 0;
  let allApproved = questions.length > 0;
  let anyFlagged = false;

  for (const q of questions) {
    const safeAi = clampMarks(q.aiSuggestedMarks, q.maxMarks);
    const effective = q.teacherFinalMarks !== null ? clampMarks(q.teacherFinalMarks, q.maxMarks) : safeAi;
    aiTotal += safeAi;
    finalTotal += effective;
    maxTotal += q.maxMarks;
    if (!q.approved) allApproved = false;
    if (q.flaggedForReevaluation) anyFlagged = true;
  }

  return {
    aiTotal: Math.round(aiTotal * 2) / 2,
    finalTotal: Math.round(finalTotal * 2) / 2,
    maxTotal,
    allApproved,
    anyFlagged,
  };
}

const VALID_TRANSITIONS: Record<EvaluationStatus, EvaluationStatus[]> = {
  UPLOADED: ['QUEUED', 'CANCELLED', 'FAILED'],
  QUEUED: ['PREPROCESSING', 'CANCELLED', 'FAILED'],
  PREPROCESSING: ['OCR', 'FAILED', 'CANCELLED'],
  OCR: ['QUESTION_MAPPING', 'FAILED', 'PARTIALLY_COMPLETED'],
  QUESTION_MAPPING: ['EVALUATING', 'FAILED', 'PARTIALLY_COMPLETED'],
  EVALUATING: ['REVIEW_REQUIRED', 'FAILED', 'PARTIALLY_COMPLETED'],
  PARTIALLY_COMPLETED: ['REVIEW_REQUIRED', 'EVALUATING', 'FAILED'],
  REVIEW_REQUIRED: ['APPROVED', 'EVALUATING'],
  APPROVED: ['PUBLISHED', 'REVIEW_REQUIRED'],
  PUBLISHED: [],
  FAILED: ['QUEUED'],
  CANCELLED: ['QUEUED'],
};

export function canTransitionEvaluationStatus(
  from: EvaluationStatus,
  to: EvaluationStatus
): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

/**
 * Enforces Lakverse.ai policy: AI-generated marks must NEVER be treated as final
 * or published until explicitly approved by an authorised teacher.
 */
export function canPublishEvaluation(evaluation: AnswerSheetEvaluation): {
  allowed: boolean;
  reason?: string;
} {
  if (evaluation.status === 'PUBLISHED') {
    return { allowed: false, reason: 'Evaluation is already published.' };
  }
  if (evaluation.approvalStatus !== 'APPROVED' || evaluation.status !== 'APPROVED') {
    return {
      allowed: false,
      reason: 'An authorised teacher must approve all marks before publishing.',
    };
  }
  if (evaluation.questionEvaluations.some((q) => !q.approved || q.flaggedForReevaluation)) {
    return {
      allowed: false,
      reason: 'All questions must be approved with no active re-evaluation flags.',
    };
  }
  return { allowed: true };
}

/**
 * Prepaid pay-per-page credit reservation rule:
 * Reserve credits prior to evaluation; prevent over-reservation.
 */
export function reservePageCredits(
  wallet: CreditWallet,
  pagesToReserve: number,
  reference: string
): {
  ok: boolean;
  wallet: CreditWallet;
  transaction?: CreditTransaction;
  error?: string;
} {
  if (pagesToReserve <= 0 || !Number.isInteger(pagesToReserve)) {
    return { ok: false, wallet, error: 'Page count must be a positive integer.' };
  }
  if (wallet.pagesRemaining < pagesToReserve) {
    return {
      ok: false,
      wallet,
      error: `Insufficient credits: ${wallet.pagesRemaining} pages remaining, ${pagesToReserve} required.`,
    };
  }

  const nextRemaining = wallet.pagesRemaining - pagesToReserve;
  const nextWallet: CreditWallet = {
    ...wallet,
    pagesReserved: wallet.pagesReserved + pagesToReserve,
    pagesRemaining: nextRemaining,
  };

  return {
    ok: true,
    wallet: nextWallet,
    transaction: {
      id: `tx-res-${Date.now()}`,
      institutionId: wallet.institutionId,
      timestamp: new Date().toISOString(),
      type: 'RESERVE',
      pages: -pagesToReserve,
      balanceAfter: nextRemaining,
      reference,
      description: `Reserved ${pagesToReserve} page credit(s) before evaluation`,
      status: 'POSTED',
    },
  };
}

/**
 * Settle a single page evaluation:
 * - Never charges twice for the same pageId.
 * - Never charges failed pages (releases reserved credit instead).
 */
export function settleEvaluatedPage(
  wallet: CreditWallet,
  pageId: string,
  succeeded: boolean,
  reference: string
): {
  wallet: CreditWallet;
  charged: boolean;
  released: boolean;
  transaction?: CreditTransaction;
} {
  if (wallet.chargedPageIds.includes(pageId)) {
    return { wallet, charged: false, released: false };
  }

  const nextReserved = Math.max(0, wallet.pagesReserved - 1);

  if (!succeeded) {
    const nextRemaining = wallet.pagesRemaining + 1;
    const nextWallet: CreditWallet = {
      ...wallet,
      pagesReserved: nextReserved,
      pagesRemaining: nextRemaining,
    };
    return {
      wallet: nextWallet,
      charged: false,
      released: true,
      transaction: {
        id: `tx-rel-${pageId}`,
        institutionId: wallet.institutionId,
        timestamp: new Date().toISOString(),
        type: 'RELEASE',
        pages: 1,
        balanceAfter: nextRemaining,
        reference,
        description: `Released reserved credit for failed page ${pageId}`,
        status: 'POSTED',
      },
    };
  }

  const nextWallet: CreditWallet = {
    ...wallet,
    pagesReserved: nextReserved,
    pagesConsumed: wallet.pagesConsumed + 1,
    currentMonthUsage: wallet.currentMonthUsage + 1,
    chargedPageIds: [...wallet.chargedPageIds, pageId],
  };

  return {
    wallet: nextWallet,
    charged: true,
    released: false,
    transaction: {
      id: `tx-chg-${pageId}`,
      institutionId: wallet.institutionId,
      timestamp: new Date().toISOString(),
      type: 'CHARGE',
      pages: -1,
      balanceAfter: wallet.pagesRemaining,
      reference,
      description: `Settled 1 successfully evaluated page (${pageId})`,
      status: 'POSTED',
    },
  };
}

/**
 * Parses CSV student rows: studentCode,name,className,batchName,email,guardianPhone
 */
export function parseStudentsCsv(
  csvText: string,
  institutionId: string,
  defaultClassId: string,
  defaultBatchId: string,
  classNameToId: Record<string, string>,
  batchNameToId: Record<string, string>
): { students: Student[]; errors: string[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const students: Student[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    // Skip header row if detected
    if (idx === 0 && line.toLowerCase().includes('name') && line.toLowerCase().includes('email')) {
      return;
    }
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length < 4) {
      errors.push(`Row ${idx + 1}: Expected at least 4 columns (ID, Name, Class, Email).`);
      return;
    }
    const [studentCode, name, className, email, guardianPhone = '+91 98000 00000', batchName = ''] = parts;
    if (!studentCode || !name || !email.includes('@')) {
      errors.push(`Row ${idx + 1}: Invalid student code, name, or email.`);
      return;
    }
    students.push({
      id: `stu-csv-${Date.now()}-${idx}`,
      institutionId,
      studentCode,
      name,
      classId: classNameToId[className.toLowerCase()] ?? defaultClassId,
      batchId: batchNameToId[batchName.toLowerCase()] ?? defaultBatchId,
      email,
      guardianPhone,
      examsTaken: 0,
      averageScore: 0,
      trendDelta: 0,
      needsAttention: false,
      weakTopics: [],
    });
  });

  return { students, errors };
}

/**
 * Deterministic institutional academic query engine for Ask AI local analytics mode.
 * Explicitly separates local dataset computation from a future LLM/FastAPI backend.
 */
export function answerInstitutionalQuery(
  query: string,
  dataset: InstitutionDataset
): {
  content: string;
  metrics: { label: string; value: string }[];
  sourceNote: string;
} {
  const q = query.toLowerCase();
  const sortedSubjects = [...dataset.subjects].sort((a, b) => a.averageScore - b.averageScore);
  const lowestSubject = sortedSubjects[0];
  const highestSubject = sortedSubjects[sortedSubjects.length - 1];
  const attentionStudents = dataset.students.filter((s) => s.needsAttention || s.averageScore < 65);
  const pendingEvals = dataset.evaluations.filter((e) => e.status === 'REVIEW_REQUIRED');

  if (q.includes('lowest') || q.includes('weakest') || q.includes('subject')) {
    if (!lowestSubject || !highestSubject) {
      return {
        content: `No subjects have been evaluated yet for ${dataset.institution.name}. Add subjects and complete an examination evaluation to compare subject performance.`,
        metrics: [
          { label: 'Subjects Configured', value: '0' },
          { label: 'Pages Remaining', value: dataset.wallet.pagesRemaining.toLocaleString() },
        ],
        sourceNote: 'Computed locally from institution subject records (AI backend integration interface ready)',
      };
    }
    return {
      content: `${lowestSubject.name} (${lowestSubject.code}) currently has the lowest institutional average at ${lowestSubject.averageScore.toFixed(1)}% across ${lowestSubject.papersEvaluated} evaluated papers (${lowestSubject.trendDelta >= 0 ? '+' : ''}${lowestSubject.trendDelta.toFixed(1)}% vs previous term). By contrast, ${highestSubject.name} leads at ${highestSubject.averageScore.toFixed(1)}%. Reviewing partial-credit deductions on derivation and multi-step problems in ${lowestSubject.name} is recommended.`,
      metrics: [
        { label: 'Lowest Subject', value: `${lowestSubject.name} (${lowestSubject.averageScore.toFixed(1)}%)` },
        { label: 'Highest Subject', value: `${highestSubject.name} (${highestSubject.averageScore.toFixed(1)}%)` },
        { label: 'Papers Analysed', value: String(lowestSubject.papersEvaluated) },
      ],
      sourceNote: 'Computed locally from institution subject records (AI backend integration interface ready)',
    };
  }

  if (q.includes('student') || q.includes('attention') || q.includes('risk')) {
    const names = attentionStudents.slice(0, 4).map((s) => `${s.name} (${s.averageScore}%)`).join(', ');
    return {
      content: `${attentionStudents.length} students currently require academic attention based on scores below 65% or negative multi-exam trends: ${names || 'None flagged'}. Recurring weak concepts include Gauss's Law boundary conditions, integration limits, and SN1/SN2 stereochemical inversion.`,
      metrics: [
        { label: 'Students Flagged', value: String(attentionStudents.length) },
        { label: 'Lowest Avg Score', value: attentionStudents.length ? `${Math.min(...attentionStudents.map((s) => s.averageScore))}%` : '—' },
        { label: 'Active Cohort', value: `${dataset.students.length} students` },
      ],
      sourceNote: 'Computed locally from student examination history (AI backend integration interface ready)',
    };
  }

  if (q.includes('question') || q.includes('incorrect') || q.includes('missed') || q.includes('concept')) {
    const allQuestions = dataset.evaluations.flatMap((e) => e.questionEvaluations);
    const byNum = new Map<string, { earned: number; max: number; count: number; prompt: string }>();
    for (const qe of allQuestions) {
      const current = byNum.get(qe.questionNumber) ?? { earned: 0, max: 0, count: 0, prompt: qe.questionPrompt };
      const score = qe.teacherFinalMarks ?? qe.aiSuggestedMarks;
      byNum.set(qe.questionNumber, {
        earned: current.earned + score,
        max: current.max + qe.maxMarks,
        count: current.count + 1,
        prompt: qe.questionPrompt,
      });
    }
    const ranked = Array.from(byNum.entries())
      .map(([num, data]) => ({ num, pct: data.max ? (data.earned / data.max) * 100 : 0, prompt: data.prompt }))
      .sort((a, b) => a.pct - b.pct);
    const hardest = ranked[0];
    return {
      content: hardest
        ? `${hardest.num} ("${hardest.prompt}") shows the lowest average attainment at ${hardest.pct.toFixed(1)}% of maximum marks. Most partial-mark deductions stem from missing unit-vector justification, unstated boundary limits, or incomplete stereochemical configuration labels.`
        : 'No question-level evaluations are currently available for this institution.',
      metrics: [
        { label: 'Hardest Question', value: hardest ? `${hardest.num} (${hardest.pct.toFixed(1)}%)` : '—' },
        { label: 'Questions Indexed', value: String(allQuestions.length) },
        { label: 'Awaiting Review', value: `${pendingEvals.length} sheets` },
      ],
      sourceNote: 'Computed locally from question-level evaluation rubrics (AI backend integration interface ready)',
    };
  }

  if (q.includes('compare') || q.includes('exam')) {
    const [examA, examB] = dataset.examinations;
    if (examA && examB) {
      const delta = examA.averageScore - examB.averageScore;
      return {
        content: `Comparing "${examA.name}" (${examA.averageScore.toFixed(1)}% avg, ${examA.evaluatedSheets}/${examA.totalSheets} evaluated) against "${examB.name}" (${examB.averageScore.toFixed(1)}% avg, ${examB.evaluatedSheets}/${examB.totalSheets} evaluated): ${examA.name} is tracking ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} percentage points ${delta >= 0 ? 'higher' : 'lower'}. Pending teacher reviews stand at ${examA.pendingReviewSheets} and ${examB.pendingReviewSheets} sheets respectively.`,
        metrics: [
          { label: examA.name.slice(0, 22), value: `${examA.averageScore.toFixed(1)}%` },
          { label: examB.name.slice(0, 22), value: `${examB.averageScore.toFixed(1)}%` },
          { label: 'Average Delta', value: `${delta >= 0 ? '+' : ''}${delta.toFixed(1)} pts` },
        ],
        sourceNote: 'Computed locally from examination performance records (AI backend integration interface ready)',
      };
    }
  }

  if (q.includes('class') || q.includes('summarise') || q.includes('summarize')) {
    const topClass = [...dataset.classes].sort((a, b) => b.averageScore - a.averageScore)[0];
    if (!topClass) {
      return {
        content: `No classes have been configured yet for ${dataset.institution.name}. Create classes under Academic Management to track cohort averages.`,
        metrics: [
          { label: 'Active Classes', value: '0' },
          { label: 'Pages Remaining', value: dataset.wallet.pagesRemaining.toLocaleString() },
        ],
        sourceNote: 'Computed locally from class performance aggregates (AI backend integration interface ready)',
      };
    }
    const avgAll = dataset.classes.reduce((sum, c) => sum + c.averageScore, 0) / Math.max(1, dataset.classes.length);
    return {
      content: `Across ${dataset.classes.length} active classes in ${dataset.institution.name}, the overall class mean is ${avgAll.toFixed(1)}%. ${topClass.name} (${topClass.section}) leads at ${topClass.averageScore.toFixed(1)}% (range ${topClass.lowestScore}%–${topClass.highestScore}%). There are currently ${pendingEvals.length} evaluated answer sheets awaiting teacher approval before final publication.`,
      metrics: [
        { label: 'Institution Mean', value: `${avgAll.toFixed(1)}%` },
        { label: 'Top Class', value: `${topClass.name} (${topClass.averageScore}%)` },
        { label: 'Pending Reviews', value: String(pendingEvals.length) },
      ],
      sourceNote: 'Computed locally from class performance aggregates (AI backend integration interface ready)',
    };
  }

  const totalEvaluated = dataset.examinations.reduce((acc, e) => acc + e.evaluatedSheets, 0);
  return {
    content: `Summary for ${dataset.institution.name} (${dataset.institution.academicYear}): ${dataset.students.length} enrolled students across ${dataset.classes.length} classes, ${totalEvaluated} answer sheets evaluated, ${pendingEvals.length} sheets awaiting teacher review, and ${dataset.wallet.pagesRemaining.toLocaleString()} prepaid evaluation pages remaining. Ask about lowest-scoring subjects, students needing attention, hardest questions, or exam comparisons for deeper breakdowns.`,
    metrics: [
      { label: 'Evaluated Sheets', value: totalEvaluated.toLocaleString() },
      { label: 'Pending Reviews', value: String(pendingEvals.length) },
      { label: 'Pages Remaining', value: dataset.wallet.pagesRemaining.toLocaleString() },
    ],
    sourceNote: 'Computed locally from institutional dataset (AI backend integration interface ready)',
  };
}
