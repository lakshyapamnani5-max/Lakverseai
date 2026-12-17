export type UserRole =
  | 'SUPER_ADMIN'
  | 'INSTITUTION_OWNER'
  | 'INSTITUTION_ADMIN'
  | 'EXAM_COORDINATOR'
  | 'TEACHER';

export type Permission =
  | 'manage_billing'
  | 'manage_teachers'
  | 'manage_students'
  | 'manage_academics'
  | 'create_examination'
  | 'review_evaluations'
  | 'approve_marks'
  | 'publish_results'
  | 'manage_api_keys'
  | 'manage_customisation'
  | 'view_analytics'
  | 'manage_platform_super_admin';

export type EvaluationStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'PREPROCESSING'
  | 'OCR'
  | 'QUESTION_MAPPING'
  | 'EVALUATING'
  | 'REVIEW_REQUIRED'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'FAILED'
  | 'CANCELLED'
  | 'PARTIALLY_COMPLETED';

export type TeacherApprovalStatus = 'PENDING' | 'APPROVED' | 'FLAGGED' | 'NOT_READY';

export type NavRoute =
  | 'overview'
  | 'evaluations'
  | 'ask-ai'
  | 'analytics'
  | 'teachers'
  | 'students'
  | 'classes'
  | 'batches'
  | 'subjects'
  | 'examinations'
  | 'question-papers'
  | 'marking-schemes'
  | 'billing'
  | 'api-access'
  | 'customisation'
  | 'teacher-dashboard'
  | 'settings'
  | 'help'
  | 'super-admin';

export type InstitutionAccountStatus = 'ACTIVE' | 'TRIAL' | 'SUSPENDED';

export interface InstitutionProfile {
  id: string;
  name: string;
  code: string;
  city: string;
  board: string;
  academicYear: string;
  email: string;
  phone: string;
  gstin: string;
  address: string;
  accentColor: string;
  autoFlagConfidenceThreshold: number;
  requireDualApprovalAboveMarks: boolean;
  initials: string;
  accountStatus?: InstitutionAccountStatus;
  planName?: string;
  createdAt?: string;
  ownerName?: string;
  ownerEmail?: string;
}

export type InstitutionalFeature =
  | 'create_examinations'
  | 'evaluate_papers'
  | 'review_publish'
  | 'manage_academics'
  | 'request_credits'
  | 'analytics_ai'
  | 'api_customisation';

export interface ProvisionedAccount {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  title: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  createdAt: string;
  provisionedBy: string;
  features?: InstitutionalFeature[];
  authUid?: string;
  authSynced?: boolean;
}

export interface SuperAdminAuditLog {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: UserRole;
  action:
    | 'INSTITUTION_PROVISIONED'
    | 'ACCOUNT_PROVISIONED'
    | 'ACCOUNT_STATUS_CHANGED'
    | 'ACCOUNT_FEATURES_UPDATED'
    | 'INSTITUTION_STATUS_CHANGED'
    | 'CREDITS_ALLOCATED'
    | 'CREDITS_ADJUSTED'
    | 'RECHARGE_ORDER_APPROVED'
    | 'RECHARGE_ORDER_REJECTED'
    | 'PRICING_UPDATED';
  targetInstitutionId: string;
  targetInstitutionName: string;
  summary: string;
  reference: string;
  pagesDelta?: number;
}

export interface PlatformSettings {
  defaultPricePerPageInr: number;
  defaultOnboardingGrantPages: number;
  lowCreditWarningThreshold: number;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  institutionIds: string[];
  title: string;
  initials: string;
  features?: InstitutionalFeature[];
}

export interface Teacher {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  department: string;
  subjectIds: string[];
  classIds: string[];
  batchIds: string[];
  papersEvaluated: number;
  pagesEvaluated: number;
  pendingReviews: number;
  avgReviewMinutes: number;
  lastActive: string;
  active: boolean;
  role: 'TEACHER' | 'EXAM_COORDINATOR' | 'INSTITUTION_ADMIN';
  initials: string;
}

export interface Student {
  id: string;
  institutionId: string;
  studentCode: string;
  name: string;
  classId: string;
  batchId: string;
  email: string;
  guardianPhone: string;
  examsTaken: number;
  averageScore: number;
  trendDelta: number;
  needsAttention: boolean;
  weakTopics: string[];
}

export interface SchoolClass {
  id: string;
  institutionId: string;
  name: string;
  section: string;
  academicYear: string;
  studentCount: number;
  subjectIds: string[];
  averageScore: number;
  highestScore: number;
  lowestScore: number;
}

export interface Batch {
  id: string;
  institutionId: string;
  name: string;
  classId: string;
  academicYear: string;
  studentCount: number;
  teacherIds: string[];
  subjectIds: string[];
  averageScore: number;
}

export interface Subject {
  id: string;
  institutionId: string;
  code: string;
  name: string;
  department: string;
  classIds: string[];
  teacherIds: string[];
  totalStudents: number;
  papersEvaluated: number;
  averageScore: number;
  trendDelta: number;
}

export interface QuestionItem {
  id: string;
  number: string;
  section: string;
  prompt: string;
  maxMarks: number;
  subquestions?: string[];
}

export interface QuestionPaper {
  id: string;
  institutionId: string;
  title: string;
  subjectId: string;
  classId: string;
  totalMarks: number;
  durationMinutes: number;
  uploadedAt: string;
  fileName: string;
  questions: QuestionItem[];
}

export interface MarkingCriterion {
  id: string;
  label: string;
  marks: number;
  keywords: string[];
  partialCreditRule: string;
}

export interface ModelAnswerEntry {
  questionNumber: string;
  maxMarks: number;
  modelAnswer: string;
  criteria: MarkingCriterion[];
  specialInstructions: string;
}

export interface MarkingScheme {
  id: string;
  institutionId: string;
  title: string;
  subjectId: string;
  subjectType: 'MATHEMATICS' | 'SCIENCES' | 'DESCRIPTIVE';
  questionPaperId: string;
  updatedAt: string;
  entries: ModelAnswerEntry[];
}

export interface Examination {
  id: string;
  institutionId: string;
  name: string;
  academicYear: string;
  subjectId: string;
  classId: string;
  batchId: string;
  totalMarks: number;
  examDate: string;
  questionPaperId: string;
  markingSchemeId: string;
  questionSheetPdfDocId?: string;
  questionSheetFileName?: string;
  questionSheetPageCount?: number;
  answerKeyPdfDocId?: string;
  answerKeyFileName?: string;
  answerKeyPageCount?: number;
  assignedTeacherIds: string[];
  evaluationInstructions: string;
  totalSheets: number;
  evaluatedSheets: number;
  pendingReviewSheets: number;
  failedSheets: number;
  publishedSheets: number;
  averageScore: number;
  status: 'DRAFT' | 'EVALUATING' | 'REVIEW_IN_PROGRESS' | 'COMPLETED' | 'PUBLISHED';
}

export interface HighlightRegion {
  id: string;
  questionNumber: string;
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
  label: string;
}

export interface AnswerSheetPage {
  pageNumber: number;
  imageUrl: string;
  ocrConfidence: number;
  handwritingFlagged: boolean;
  highlightRegions: HighlightRegion[];
}

export type AnnotationMarkSymbol = 'check' | 'partial' | 'cross' | 'flag';

export interface AnswerAnnotation {
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
  markSymbol: AnnotationMarkSymbol;
  shortNote?: string;
}

export interface QuestionEvaluation {
  id: string;
  questionNumber: string;
  pageNumber: number;
  questionPrompt: string;
  extractedAnswer: string;
  modelAnswer: string;
  criteria: {
    label: string;
    maxMarks: number;
    awardedMarks: number;
    met: boolean;
  }[];
  aiSuggestedMarks: number;
  teacherFinalMarks: number | null;
  maxMarks: number;
  reasoning: string;
  evidenceQuote: string;
  confidence: number;
  unclearHandwritingFlag: boolean;
  teacherFeedback: string;
  approved: boolean;
  flaggedForReevaluation: boolean;
  annotation?: AnswerAnnotation;
}

export interface AnswerSheetEvaluation {
  id: string;
  institutionId: string;
  examinationId: string;
  studentId: string;
  subjectId: string;
  classId: string;
  batchId: string;
  uploadedAt: string;
  status: EvaluationStatus;
  aiMarks: number;
  finalMarks: number | null;
  maxMarks: number;
  approvalStatus: TeacherApprovalStatus;
  assignedTeacherId: string;
  pageCount: number;
  failureReason?: string;
  pages: AnswerSheetPage[];
  questionEvaluations: QuestionEvaluation[];
  pdfFileName?: string;
  originalPdfDocId?: string;
  evaluatedPdfDocId?: string;
  questionSheetFileName?: string;
  answerKeyFileName?: string;
  reportGeneratedAt?: string;
  studentNameOverride?: string;
  studentCodeOverride?: string;
  examTitleOverride?: string;
  subjectNameOverride?: string;
  overallSummary?: string;
  aiModelUsed?: string;
  firestoreSynced?: boolean;
}

export interface ActivityDataPoint {
  date: string;
  label: string;
  totalPages: number;
  successfulPages: number;
  failedPages: number;
}

export interface CreditWallet {
  institutionId: string;
  pagesPurchased: number;
  pagesConsumed: number;
  pagesReserved: number;
  pagesRemaining: number;
  currentMonthUsage: number;
  pricePerPageInr: number;
  chargedPageIds: string[];
}

export interface CreditTransaction {
  id: string;
  institutionId: string;
  timestamp: string;
  type: 'PURCHASE' | 'RESERVE' | 'CHARGE' | 'RELEASE' | 'REFUND' | 'SUPER_ADMIN_GRANT' | 'ADJUSTMENT';
  pages: number;
  balanceAfter: number;
  reference: string;
  description: string;
  status: 'POSTED' | 'PENDING_VERIFICATION' | 'REJECTED';
}

export interface PaymentRecord {
  id: string;
  institutionId: string;
  invoiceNumber: string;
  date: string;
  pagesPurchased: number;
  amountInr: number;
  gstInr: number;
  totalInr: number;
  method: string;
  status: 'PAID' | 'PENDING_GATEWAY' | 'REJECTED';
}

export interface ApiKeyRecord {
  id: string;
  institutionId: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsed: string;
  requests30d: number;
  scopes: string[];
  status: 'ACTIVE' | 'REVOKED';
}

export interface AttentionItem {
  id: string;
  category: 'approval' | 'incomplete' | 'failed' | 'unassigned' | 'student';
  title: string;
  description: string;
  timestamp: string;
  affectedCount: number;
  actionLabel: string;
  targetRoute: NavRoute;
  targetFilter?: string;
  severity: 'warning' | 'error' | 'info';
}

export interface AskAiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  metrics?: { label: string; value: string }[];
  sourceNote?: string;
}

export interface InstitutionDataset {
  institution: InstitutionProfile;
  teachers: Teacher[];
  students: Student[];
  classes: SchoolClass[];
  batches: Batch[];
  subjects: Subject[];
  questionPapers: QuestionPaper[];
  markingSchemes: MarkingScheme[];
  examinations: Examination[];
  evaluations: AnswerSheetEvaluation[];
  activity7d: ActivityDataPoint[];
  activity30d: ActivityDataPoint[];
  activity90d: ActivityDataPoint[];
  wallet: CreditWallet;
  creditTransactions: CreditTransaction[];
  payments: PaymentRecord[];
  apiKeys: ApiKeyRecord[];
}
