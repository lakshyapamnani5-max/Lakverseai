import type {
  AnswerSheetEvaluation,
  CreditTransaction,
  InstitutionDataset,
  QuestionEvaluation,
} from '../types/domain';
import { getAuthHeaders } from './authClient';

/**
 * PRODUCTION SERVICE INTEGRATION BOUNDARIES
 * - Firebase Realtime Database (`lakverse-17ae0`) for live institutional & Super Admin state
 * - Firebase Firestore (`lakverse-17ae0`) for chunked PDF uploads, evaluated report PDFs, and evaluation docs
 * - Express Server Gemini API (`/api/evaluate-pdf`, `/api/rebuild-report-pdf`, `/api/ask-ai`)
 * - Server-verified Payment & Credit Ledger API
 */

export interface ServiceIntegrationStatus {
  realtimeDatabase: 'development-local' | 'connected';
  firestorePdfStorage: 'development-local' | 'connected';
  geminiEvaluationApi: 'planned-interface' | 'connected';
  askAiEngine: 'local-analytical-mode' | 'connected';
  paymentGateway: 'server-verification-required' | 'connected';
}

export const INTEGRATION_STATUS: ServiceIntegrationStatus = {
  realtimeDatabase: 'connected',
  firestorePdfStorage: 'connected',
  geminiEvaluationApi: 'connected',
  askAiEngine: 'connected',
  paymentGateway: 'server-verification-required',
};

export const RTDB_PATHS = {
  platformRoot: () => '/lakverse/platformState',
  platformSettings: () => '/platform/settings',
  institutionProfile: (institutionId: string) => `/institutions/${institutionId}/profile`,
  institutionTeachers: (institutionId: string) => `/institutions/${institutionId}/teachers`,
  institutionStudents: (institutionId: string) => `/institutions/${institutionId}/students`,
  institutionClasses: (institutionId: string) => `/institutions/${institutionId}/classes`,
  institutionBatches: (institutionId: string) => `/institutions/${institutionId}/batches`,
  institutionSubjects: (institutionId: string) => `/institutions/${institutionId}/subjects`,
  examination: (examId: string) => `/examinations/${examId}`,
  answerSheet: (sheetId: string) => `/answerSheets/${sheetId}`,
  pageEvaluation: (evaluationId: string) => `/pageEvaluations/${evaluationId}`,
  evaluationJob: (jobId: string) => `/evaluationJobs/${jobId}`,
  creditWallet: (institutionId: string) => `/creditWallets/${institutionId}`,
  creditTransaction: (transactionId: string) => `/creditTransactions/${transactionId}`,
  payment: (paymentId: string) => `/payments/${paymentId}`,
  auditLog: (logId: string) => `/auditLogs/${logId}`,
  platformProvisionedAccounts: () => '/platform/provisionedAccounts',
  superAdminAuditLogs: () => '/platform/superAdminAuditLogs',
} as const;

export interface EvaluatePdfApiRequest {
  pdfBase64: string;
  fileName: string;
  referenceCacheKey?: string;
  questionSheetPdfBase64?: string;
  questionSheetFileName?: string;
  answerKeyPdfBase64?: string;
  answerKeyFileName?: string;
  institutionName: string;
  examTitle: string;
  subjectName: string;
  studentName: string;
  studentCode?: string;
  evaluationId: string;
  rubricInstructions?: string;
  questionPaperContext?: {
    number: string;
    prompt: string;
    maxMarks: number;
  }[];
  markingSchemeContext?: {
    questionNumber: string;
    maxMarks: number;
    modelAnswer: string;
    criteria: { label: string; marks: number; partialCreditRule: string }[];
  }[];
  geminiModel?: string;
}

export interface EvaluatePdfApiResponse {
  ok: true;
  evaluationId: string;
  pageCount: number;
  reportPagesAdded: number;
  totalPagesWithReport: number;
  evaluatedAt: string;
  aiModelUsed: string;
  overallSummary: string;
  aiMarks: number;
  maxMarks: number;
  questionEvaluations: QuestionEvaluation[];
  evaluatedPdfBase64: string;
  referenceCacheKey?: string;
  cacheHit?: 'none' | 'reference-digest' | 'exact-sheet';
}

export interface PrepareReferenceCacheRequest {
  examTitle?: string;
  subjectName?: string;
  questionSheetPdfBase64?: string;
  questionSheetFileName?: string;
  answerKeyPdfBase64?: string;
  answerKeyFileName?: string;
  rubricInstructions?: string;
  questionPaperContext?: {
    number: string;
    prompt: string;
    maxMarks: number;
  }[];
  markingSchemeContext?: {
    questionNumber: string;
    maxMarks: number;
    modelAnswer: string;
    criteria: { label: string; marks: number; partialCreditRule: string }[];
  }[];
  geminiModel?: string;
}

export interface PrepareReferenceCacheResponse {
  ok: true;
  referenceCacheKey: string;
  cacheHit: boolean;
  questionCount: number;
  digestChars: number;
}

export const pdfEvaluationApi = {
  async prepareReferenceCache(
    payload: PrepareReferenceCacheRequest
  ): Promise<PrepareReferenceCacheResponse> {
    const res = await fetch('/api/prepare-reference-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<PrepareReferenceCacheResponse> & {
      error?: string;
    };
    if (!res.ok || !data.ok || !data.referenceCacheKey) {
      throw new Error(data.error || `Failed to prepare reference cache (HTTP ${res.status})`);
    }
    return data as PrepareReferenceCacheResponse;
  },

  async evaluatePdf(payload: EvaluatePdfApiRequest): Promise<EvaluatePdfApiResponse> {
    const res = await fetch('/api/evaluate-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<EvaluatePdfApiResponse> & {
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      const err = new Error(
        data.error || `Evaluation request failed (HTTP ${res.status})`
      ) as Error & { code?: string };
      if (data.code) err.code = data.code;
      throw err;
    }
    return data as EvaluatePdfApiResponse;
  },

  async rebuildReportPdf(payload: {
    originalPdfBase64: string;
    institutionName: string;
    examTitle: string;
    subjectName: string;
    studentName: string;
    studentCode?: string;
    evaluationId: string;
    approvalLabel: string;
    aiModelUsed?: string;
    overallSummary?: string;
    questionSheetFileName?: string;
    answerKeyFileName?: string;
    questionEvaluations: QuestionEvaluation[];
  }): Promise<{
    ok: true;
    evaluatedAt: string;
    originalPageCount: number;
    reportPagesAdded: number;
    totalPagesWithReport: number;
    evaluatedPdfBase64: string;
  }> {
    const res = await fetch('/api/rebuild-report-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      evaluatedAt?: string;
      originalPageCount?: number;
      reportPagesAdded?: number;
      totalPagesWithReport?: number;
      evaluatedPdfBase64?: string;
    };
    if (!res.ok || !data.ok || !data.evaluatedPdfBase64) {
      throw new Error(data.error || `Failed to regenerate report PDF (HTTP ${res.status})`);
    }
    return {
      ok: true,
      evaluatedAt: data.evaluatedAt || new Date().toISOString().slice(0, 16).replace('T', ' '),
      originalPageCount: data.originalPageCount ?? 1,
      reportPagesAdded: data.reportPagesAdded ?? 1,
      totalPagesWithReport: data.totalPagesWithReport ?? 2,
      evaluatedPdfBase64: data.evaluatedPdfBase64,
    };
  },
};

export interface AskAiService {
  isConnectedToBackend: boolean;
  providerLabel: string;
  ask(
    prompt: string,
    dataset: InstitutionDataset
  ): Promise<{
    content: string;
    metrics: { label: string; value: string }[];
    sourceNote: string;
  }>;
}

export const askAiService: AskAiService = {
  isConnectedToBackend: true,
  providerLabel: 'Gemini AI (Server-Side Institutional Analyst)',
  async ask(prompt, dataset) {
    const contextSnapshot = {
      institution: {
        name: dataset.institution.name,
        code: dataset.institution.code,
        academicYear: dataset.institution.academicYear,
      },
      counts: {
        teachers: dataset.teachers.length,
        students: dataset.students.length,
        classes: dataset.classes.length,
        subjects: dataset.subjects.length,
        examinations: dataset.examinations.length,
        evaluations: dataset.evaluations.length,
      },
      wallet: {
        pagesRemaining: dataset.wallet.pagesRemaining,
        pagesConsumed: dataset.wallet.pagesConsumed,
        pagesReserved: dataset.wallet.pagesReserved,
      },
      subjects: dataset.subjects.map((s) => ({
        name: s.name,
        code: s.code,
        averageScore: s.averageScore,
        papersEvaluated: s.papersEvaluated,
      })),
      examinations: dataset.examinations.map((e) => ({
        name: e.name,
        totalMarks: e.totalMarks,
        totalSheets: e.totalSheets,
        evaluatedSheets: e.evaluatedSheets,
        pendingReviewSheets: e.pendingReviewSheets,
        averageScore: e.averageScore,
        status: e.status,
      })),
      evaluations: dataset.evaluations.slice(0, 25).map((ev) => ({
        id: ev.id,
        student:
          ev.studentNameOverride ||
          dataset.students.find((s) => s.id === ev.studentId)?.name ||
          ev.studentId,
        exam:
          ev.examTitleOverride ||
          dataset.examinations.find((x) => x.id === ev.examinationId)?.name ||
          'Examination',
        aiMarks: ev.aiMarks,
        finalMarks: ev.finalMarks,
        maxMarks: ev.maxMarks,
        status: ev.status,
        questions: ev.questionEvaluations.map((q) => ({
          q: q.questionNumber,
          score: q.teacherFinalMarks ?? q.aiSuggestedMarks,
          max: q.maxMarks,
        })),
      })),
      students: dataset.students.slice(0, 40).map((s) => ({
        name: s.name,
        code: s.studentCode,
        averageScore: s.averageScore,
        needsAttention: s.needsAttention,
        weakTopics: s.weakTopics,
      })),
    };

    const res = await fetch('/api/ask-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        prompt,
        institutionName: dataset.institution.name,
        contextSnapshot,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      content?: string;
      metrics?: { label: string; value: string }[];
      sourceNote?: string;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(data.error || `Ask AI failed (HTTP ${res.status})`);
    }

    return {
      content: data.content || 'No answer returned.',
      metrics: Array.isArray(data.metrics) ? data.metrics : [],
      sourceNote: data.sourceNote || 'Gemini AI',
    };
  },
};

export interface CreditRechargeIntent {
  intentId: string;
  institutionId: string;
  pagesRequested: number;
  subtotalInr: number;
  gstInr: number;
  totalInr: number;
  status: 'PENDING_GATEWAY';
  pendingLedgerEntry: CreditTransaction;
}

export const billingService = {
  createServerRechargeIntent(
    institutionId: string,
    pagesRequested: number,
    pricePerPageInr: number,
    currentBalance: number
  ): CreditRechargeIntent {
    const subtotalInr = Math.round(pagesRequested * pricePerPageInr);
    const gstInr = Math.round(subtotalInr * 0.18);
    const totalInr = subtotalInr + gstInr;
    const intentId = `ORD-LKV-${Date.now().toString().slice(-6)}`;

    return {
      intentId,
      institutionId,
      pagesRequested,
      subtotalInr,
      gstInr,
      totalInr,
      status: 'PENDING_GATEWAY',
      pendingLedgerEntry: {
        id: `tx-intent-${Date.now()}`,
        institutionId,
        timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        type: 'PURCHASE',
        pages: pagesRequested,
        balanceAfter: currentBalance,
        reference: intentId,
        description: `Recharge order initiated (${pagesRequested.toLocaleString()} pages) — awaiting server webhook verification`,
        status: 'PENDING_VERIFICATION',
      },
    };
  },
};
