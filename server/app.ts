import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AnswerSheetEvaluation,
  InstitutionDataset,
  InstitutionalFeature,
  PlatformSettings,
  ProvisionedAccount,
  QuestionEvaluation,
  SuperAdminAuditLog,
  UserRole,
} from '../src/types/domain';
import {
  appendEvaluationReportToPdf,
  countPdfPages,
  type PdfEvaluationReportInput,
} from '../src/utils/pdfReportGenerator.ts';
import {
  ALL_INSTITUTIONAL_FEATURES,
  hasAccountFeature,
} from '../src/utils/evaluationRules.ts';
import {
  authenticateGoogleLogin,
  authenticateLogin,
  claimFirstRunSuperAdmin,
  getSuperAdminEmail,
  isEnvSuperAdminPasswordConfigured,
  isSuperAdminConfigured,
  registerProvisionedCredential,
  resetProvisionedCredentialPassword,
  sessionToUserAccount,
  updateProvisionedCredentialFeatures,
  updateProvisionedCredentialStatus,
  verifySessionToken,
  type ServerAuthSession,
} from './authService.ts';
import {
  getFullPlatformSnapshot,
  getTenantBootstrapSnapshot,
  hydrateStoreFromRtdb,
  replaceFullPlatformState,
  saveTenantDataset,
  submitTenantCreditRequest,
} from './platformStore.ts';
import {
  askInstitutionalAiWithGemini,
  evaluateAnswerSheetPdfWithGemini,
  getCompiledReferenceEntry,
  hasAvailableGeminiApiKey,
  prepareReferenceCacheWithGemini,
} from './geminiService.ts';
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  verifyApiKey,
} from './apiKeyService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB binary PDF limit

interface AuthedRequest extends Request {
  authSession?: ServerAuthSession;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in to Lakverse.ai.' });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  req.authSession = session;
  next();
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authSession?.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Platform Super Admin authorization is required.' });
      return;
    }
    next();
  });
}

function decodeAndValidatePdfBase64(pdfBase64: unknown):
  | {
      ok: true;
      bytes: Uint8Array;
      cleanBase64: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    } {
  if (typeof pdfBase64 !== 'string' || !pdfBase64.trim()) {
    return { ok: false, status: 400, error: 'Missing PDF file payload.' };
  }
  const cleanBase64 = pdfBase64.includes(',')
    ? pdfBase64.slice(pdfBase64.indexOf(',') + 1).trim()
    : pdfBase64.trim();

  let buffer: Buffer;
  try {
    buffer = Buffer.from(cleanBase64, 'base64');
  } catch {
    return { ok: false, status: 400, error: 'Invalid base64 PDF encoding.' };
  }

  if (buffer.byteLength < 8) {
    return { ok: false, status: 400, error: 'Uploaded PDF file is empty or corrupted.' };
  }
  if (buffer.byteLength > MAX_PDF_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'PDF exceeds the 15 MB maximum upload size. Please compress or split the booklet.',
    };
  }

  // Verify PDF magic header (%PDF-)
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    return {
      ok: false,
      status: 400,
      error: 'Uploaded file is not a valid PDF document (missing %PDF header).',
    };
  }

  return { ok: true, bytes: new Uint8Array(buffer), cleanBase64 };
}

function mapUpstreamError(err: unknown): { status: number; message: string } {
  const statusFromErr =
    typeof err === 'object' && err !== null && 'statusCode' in err
      ? Number((err as { statusCode?: number }).statusCode)
      : typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : 500;

  const rawMsg = err instanceof Error ? err.message : 'Unexpected server error';

  if (
    statusFromErr === 403 ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message:
        'Gemini API authentication failed. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (statusFromErr === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please retry shortly or check your billing quota in Settings > Secrets.',
    };
  }
  return {
    status: Number.isFinite(statusFromErr) && statusFromErr >= 400 ? statusFromErr : 500,
    message: rawMsg,
  };
}

export function createApiApp(): express.Express {
  const app = express();

  let lakverseLogoPngBytes: Uint8Array | undefined;
  try {
    const logoPath = path.resolve(
      __dirname,
      '../public/assets/aistudio/Screenshot_2026-12-17_172040_56a81a2b.png'
    );
    if (fs.existsSync(logoPath)) {
      lakverseLogoPngBytes = new Uint8Array(fs.readFileSync(logoPath));
    }
  } catch {
    lakverseLogoPngBytes = undefined;
  }

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));
  app.use('/api', async (_req: Request, _res: Response, next: NextFunction) => {
    await hydrateStoreFromRtdb();
    next();
  });

  // Health probe
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: hasAvailableGeminiApiKey(),
      superAdminConfigured: isSuperAdminConfigured(),
    });
  });

  /* ============================================================================
   * AUTHENTICATION & ACCOUNT PROVISIONING ROUTES
   * ========================================================================== */
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      superAdminEmail: getSuperAdminEmail(),
      superAdminConfigured: isSuperAdminConfigured(),
      usingEnvSecret: isEnvSuperAdminPasswordConfigured(),
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = claimFirstRunSuperAdmin(email, password);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, user: result.user });
  });

  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const firebaseIdToken =
        typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : '';
      const result = await authenticateGoogleLogin(firebaseIdToken);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({
        ok: true,
        token: result.token,
        user: result.user,
        isNewCustomer: result.isNewCustomer,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to complete Google sign-in.',
      });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const email = typeof body.email === 'string' ? body.email : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const firebaseIdToken =
        typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : undefined;

      const result = await authenticateLogin({
        email,
        password,
        clientIp: req.ip || 'unknown',
        firebaseIdToken,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, token: result.token, user: result.user });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to complete sign-in.',
      });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ ok: true, user: sessionToUserAccount(req.authSession!) });
  });

  app.post('/api/auth/provision-account', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const allowedRoles: Exclude<UserRole, 'SUPER_ADMIN'>[] = [
      'INSTITUTION_OWNER',
      'INSTITUTION_ADMIN',
      'EXAM_COORDINATOR',
      'TEACHER',
    ];
    const role = body.role as Exclude<UserRole, 'SUPER_ADMIN'>;
    if (!allowedRoles.includes(role)) {
      res.status(400).json({ ok: false, error: 'Invalid institutional RBAC role.' });
      return;
    }

    const cleanFeatures = Array.isArray(body.features)
      ? body.features.filter((f): f is InstitutionalFeature =>
          ALL_INSTITUTIONAL_FEATURES.includes(f as InstitutionalFeature)
        )
      : undefined;

    const result = registerProvisionedCredential({
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `acc-${Date.now()}`,
      institutionId: typeof body.institutionId === 'string' ? body.institutionId.trim() : '',
      name: typeof body.name === 'string' ? body.name : '',
      email: typeof body.email === 'string' ? body.email : '',
      password: typeof body.password === 'string' ? body.password : '',
      role,
      title: typeof body.title === 'string' ? body.title : '',
      features: cleanFeatures,
      authUid: typeof body.authUid === 'string' ? body.authUid : undefined,
    });

    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/account-status', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const status = body.status as 'ACTIVE' | 'INVITED' | 'SUSPENDED';
    if (!email || !['ACTIVE', 'INVITED', 'SUSPENDED'].includes(status)) {
      res.status(400).json({ ok: false, error: 'Invalid account status payload.' });
      return;
    }
    updateProvisionedCredentialStatus(email, status);
    res.json({ ok: true });
  });

  app.post('/api/auth/account-features', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const features = Array.isArray(body.features)
      ? body.features.filter((f): f is InstitutionalFeature =>
          ALL_INSTITUTIONAL_FEATURES.includes(f as InstitutionalFeature)
        )
      : [];
    if (!email || features.length === 0) {
      res.status(400).json({ ok: false, error: 'Email and at least one enabled feature are required.' });
      return;
    }
    updateProvisionedCredentialFeatures(email, features);
    res.json({ ok: true, features });
  });

  app.post('/api/auth/reset-password', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const fallbackMeta =
      body.accountMeta && typeof body.accountMeta === 'object'
        ? (body.accountMeta as {
            id: string;
            institutionId: string;
            name: string;
            role: Exclude<UserRole, 'SUPER_ADMIN'>;
            title: string;
            features?: InstitutionalFeature[];
          })
        : undefined;

    const result = resetProvisionedCredentialPassword(email, newPassword, fallbackMeta);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  /* ============================================================================
   * PERSISTENT PLATFORM & TENANT WORKSPACE SYNC ROUTES
   * ========================================================================== */
  app.get('/api/platform/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
    const session = req.authSession!;
    if (session.role === 'SUPER_ADMIN') {
      const snapshot = getFullPlatformSnapshot();
      res.json({ ok: true, scope: 'super_admin', ...snapshot });
      return;
    }

    const tenantSnap = getTenantBootstrapSnapshot(session.institutionId, session.email);
    const datasets: Record<string, InstitutionDataset> = tenantSnap.dataset
      ? { [tenantSnap.dataset.institution.id]: tenantSnap.dataset }
      : {};
    res.json({
      ok: true,
      scope: 'tenant',
      institutionId: tenantSnap.institutionId,
      datasets,
      myAccount: tenantSnap.account,
      platformSettings: tenantSnap.platformSettings,
    });
  });

  app.put('/api/platform/state', requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    if (!body.datasets || typeof body.datasets !== 'object') {
      res.status(400).json({ ok: false, error: 'Missing platform datasets payload.' });
      return;
    }
    replaceFullPlatformState({
      datasets: body.datasets as Record<string, InstitutionDataset>,
      provisionedAccounts: Array.isArray(body.provisionedAccounts)
        ? (body.provisionedAccounts as ProvisionedAccount[])
        : [],
      auditLogs: Array.isArray(body.auditLogs)
        ? (body.auditLogs as SuperAdminAuditLog[])
        : [],
      platformSettings: (body.platformSettings as PlatformSettings) ?? getFullPlatformSnapshot().platformSettings,
      superAdminPaperChecks: Array.isArray(body.superAdminPaperChecks)
        ? (body.superAdminPaperChecks as AnswerSheetEvaluation[])
        : [],
    });
    res.json({ ok: true });
  });

  app.put('/api/tenant/:institutionId', requireAuth, (req: AuthedRequest, res: Response) => {
    const session = req.authSession!;
    const institutionId = req.params.institutionId;
    const isSuper = session.role === 'SUPER_ADMIN';
    const tenantSnap = getTenantBootstrapSnapshot(session.institutionId, session.email);
    const callerInstId = tenantSnap.institutionId ?? session.institutionId;

    if (!isSuper && callerInstId !== institutionId) {
      res.status(403).json({ ok: false, error: 'Cross-tenant write denied.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const incoming = body.dataset as InstitutionDataset | undefined;
    if (!incoming || typeof incoming !== 'object' || !incoming.institution) {
      res.status(400).json({ ok: false, error: 'Invalid institution dataset payload.' });
      return;
    }

    const saved = saveTenantDataset({
      institutionId,
      incoming,
      isSuperAdmin: isSuper,
    });
    if (!saved.ok) {
      res.status(400).json({ ok: false, error: saved.error });
      return;
    }
    res.json({ ok: true, dataset: saved.dataset });
  });

  app.post('/api/tenant/:institutionId/request-credits', requireAuth, (req: AuthedRequest, res: Response) => {
    const session = req.authSession!;
    const institutionId = req.params.institutionId;
    const isSuper = session.role === 'SUPER_ADMIN';
    const tenantSnap = getTenantBootstrapSnapshot(session.institutionId, session.email);
    const callerInstId = tenantSnap.institutionId ?? session.institutionId;

    if (!isSuper && callerInstId !== institutionId) {
      res.status(403).json({ ok: false, error: 'Cross-tenant credit request denied.' });
      return;
    }

    const effectiveFeatures = tenantSnap.account?.features ?? session.features;
    if (!isSuper && !hasAccountFeature(session.role, 'request_credits', effectiveFeatures)) {
      res.status(403).json({
        ok: false,
        error: 'Your account does not have permission to request credits. Contact your Platform Super Admin.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const pagesRequested = Number(body.pagesRequested);
    const reason = typeof body.reason === 'string' ? body.reason.slice(0, 300) : undefined;

    const result = submitTenantCreditRequest({
      institutionId,
      pagesRequested,
      reason,
      requestedByEmail: session.email,
      requestedByName: session.name,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, dataset: result.dataset, payment: result.payment });
  });

  /* ============================================================================
   * PROTECTED GEMINI PDF EVALUATION & ANALYTICS ROUTES
   * ========================================================================== */

  // 0. Prepare / retrieve a compact cached Reference Marking Digest for bulk evaluations
  app.post('/api/prepare-reference-cache', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      let questionSheetPdfBase64: string | undefined;
      let questionSheetFileName: string | undefined;
      if (typeof body.questionSheetPdfBase64 === 'string' && body.questionSheetPdfBase64.trim()) {
        const decodedQp = decodeAndValidatePdfBase64(body.questionSheetPdfBase64);
        if (!decodedQp.ok) {
          res.status(decodedQp.status).json({ error: `Question Sheet PDF: ${decodedQp.error}` });
          return;
        }
        questionSheetPdfBase64 = decodedQp.cleanBase64;
        questionSheetFileName =
          typeof body.questionSheetFileName === 'string' && body.questionSheetFileName.trim()
            ? body.questionSheetFileName.trim().slice(0, 180)
            : 'question-sheet.pdf';
      }

      let answerKeyPdfBase64: string | undefined;
      let answerKeyFileName: string | undefined;
      if (typeof body.answerKeyPdfBase64 === 'string' && body.answerKeyPdfBase64.trim()) {
        const decodedKey = decodeAndValidatePdfBase64(body.answerKeyPdfBase64);
        if (!decodedKey.ok) {
          res.status(decodedKey.status).json({ error: `Answer Key PDF: ${decodedKey.error}` });
          return;
        }
        answerKeyPdfBase64 = decodedKey.cleanBase64;
        answerKeyFileName =
          typeof body.answerKeyFileName === 'string' && body.answerKeyFileName.trim()
            ? body.answerKeyFileName.trim().slice(0, 180)
            : 'answer-key.pdf';
      }

      const result = await prepareReferenceCacheWithGemini({
        examTitle: typeof body.examTitle === 'string' ? body.examTitle.trim().slice(0, 160) : undefined,
        subjectName:
          typeof body.subjectName === 'string' ? body.subjectName.trim().slice(0, 100) : undefined,
        questionSheetPdfBase64,
        questionSheetFileName,
        answerKeyPdfBase64,
        answerKeyFileName,
        rubricInstructions:
          typeof body.rubricInstructions === 'string'
            ? body.rubricInstructions.trim().slice(0, 6000)
            : undefined,
        questionPaperContext: Array.isArray(body.questionPaperContext)
          ? (body.questionPaperContext as { number: string; prompt: string; maxMarks: number }[])
          : undefined,
        markingSchemeContext: Array.isArray(body.markingSchemeContext)
          ? (body.markingSchemeContext as {
              questionNumber: string;
              maxMarks: number;
              modelAnswer: string;
              criteria: { label: string; marks: number; partialCreditRule: string }[];
            }[])
          : undefined,
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 1. Evaluate uploaded student answer-sheet PDF with Gemini + append report page to last page
  app.post('/api/evaluate-pdf', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const decoded = decodeAndValidatePdfBase64(body.pdfBase64);
      if (!decoded.ok) {
        res.status(decoded.status).json({ error: decoded.error });
        return;
      }

      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 180)
          : 'answer-sheet.pdf';
      const institutionName =
        typeof body.institutionName === 'string' && body.institutionName.trim()
          ? body.institutionName.trim().slice(0, 140)
          : 'Lakverse.ai Institution';
      const examTitle =
        typeof body.examTitle === 'string' && body.examTitle.trim()
          ? body.examTitle.trim().slice(0, 160)
          : 'Uploaded Answer Sheet Evaluation';
      const subjectName =
        typeof body.subjectName === 'string' && body.subjectName.trim()
          ? body.subjectName.trim().slice(0, 100)
          : 'General';
      const studentName =
        typeof body.studentName === 'string' && body.studentName.trim()
          ? body.studentName.trim().slice(0, 120)
          : 'Student';
      const studentCode =
        typeof body.studentCode === 'string' ? body.studentCode.trim().slice(0, 40) : undefined;
      const evaluationId =
        typeof body.evaluationId === 'string' && body.evaluationId.trim()
          ? body.evaluationId.trim().slice(0, 64)
          : `eval-${Date.now().toString().slice(-6)}`;
      const rubricInstructions =
        typeof body.rubricInstructions === 'string'
          ? body.rubricInstructions.trim().slice(0, 6000)
          : undefined;
      const referenceCacheKey =
        typeof body.referenceCacheKey === 'string' && body.referenceCacheKey.trim()
          ? body.referenceCacheKey.trim().slice(0, 64)
          : undefined;

      let questionSheetPdfBase64: string | undefined;
      let questionSheetFileName: string | undefined =
        typeof body.questionSheetFileName === 'string' && body.questionSheetFileName.trim()
          ? body.questionSheetFileName.trim().slice(0, 180)
          : undefined;
      if (typeof body.questionSheetPdfBase64 === 'string' && body.questionSheetPdfBase64.trim()) {
        const decodedQp = decodeAndValidatePdfBase64(body.questionSheetPdfBase64);
        if (!decodedQp.ok) {
          res.status(decodedQp.status).json({ error: `Question Sheet PDF: ${decodedQp.error}` });
          return;
        }
        questionSheetPdfBase64 = decodedQp.cleanBase64;
        if (!questionSheetFileName) questionSheetFileName = 'question-sheet.pdf';
      }

      let answerKeyPdfBase64: string | undefined;
      let answerKeyFileName: string | undefined =
        typeof body.answerKeyFileName === 'string' && body.answerKeyFileName.trim()
          ? body.answerKeyFileName.trim().slice(0, 180)
          : undefined;
      if (typeof body.answerKeyPdfBase64 === 'string' && body.answerKeyPdfBase64.trim()) {
        const decodedKey = decodeAndValidatePdfBase64(body.answerKeyPdfBase64);
        if (!decodedKey.ok) {
          res.status(decodedKey.status).json({ error: `Answer Key PDF: ${decodedKey.error}` });
          return;
        }
        answerKeyPdfBase64 = decodedKey.cleanBase64;
        if (!answerKeyFileName) answerKeyFileName = 'answer-key.pdf';
      }

      // If caller relied on referenceCacheKey without attaching raw reference PDFs and cache expired, ask client to re-send once
      if (
        referenceCacheKey &&
        !questionSheetPdfBase64 &&
        !answerKeyPdfBase64 &&
        !getCompiledReferenceEntry(referenceCacheKey)
      ) {
        res.status(409).json({
          ok: false,
          code: 'REFERENCE_CACHE_MISS',
          error: 'Server reference cache expired. Resending reference PDFs automatically.',
        });
        return;
      }

      const pageCount = await countPdfPages(decoded.bytes);

      const geminiResult = await evaluateAnswerSheetPdfWithGemini({
        pdfBase64: decoded.cleanBase64,
        fileName,
        pageCount,
        referenceCacheKey,
        questionSheetPdfBase64,
        questionSheetFileName,
        answerKeyPdfBase64,
        answerKeyFileName,
        examTitle,
        subjectName,
        studentName,
        studentCode,
        rubricInstructions,
        questionPaperContext: Array.isArray(body.questionPaperContext)
          ? (body.questionPaperContext as { number: string; prompt: string; maxMarks: number }[])
          : undefined,
        markingSchemeContext: Array.isArray(body.markingSchemeContext)
          ? (body.markingSchemeContext as {
              questionNumber: string;
              maxMarks: number;
              modelAnswer: string;
              criteria: { label: string; marks: number; partialCreditRule: string }[];
            }[])
          : undefined,
        geminiModel:
          typeof body.geminiModel === 'string' && body.geminiModel.trim()
            ? body.geminiModel.trim().slice(0, 80)
            : undefined,
      });

      const evaluatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const reportInput: PdfEvaluationReportInput = {
        institutionName,
        examTitle,
        subjectName,
        studentName,
        studentCode,
        evaluationId,
        evaluatedAt,
        approvalLabel: 'PENDING REVIEW',
        aiModelUsed: geminiResult.aiModelUsed,
        overallSummary: geminiResult.overallSummary,
        questionSheetFileName,
        answerKeyFileName,
        logoPngBytes: lakverseLogoPngBytes,
        questionEvaluations: geminiResult.questionEvaluations,
      };

      const appended = await appendEvaluationReportToPdf(decoded.bytes, reportInput);
      const evaluatedPdfBase64 = Buffer.from(appended.pdfBytes).toString('base64');

      res.json({
        ok: true,
        evaluationId,
        pageCount: appended.originalPageCount,
        reportPagesAdded: appended.reportPagesAdded,
        totalPagesWithReport: appended.totalPages,
        evaluatedAt,
        aiModelUsed: geminiResult.aiModelUsed,
        overallSummary: geminiResult.overallSummary,
        aiMarks: geminiResult.aiMarks,
        maxMarks: geminiResult.maxMarks,
        questionEvaluations: geminiResult.questionEvaluations,
        evaluatedPdfBase64,
        referenceCacheKey: geminiResult.referenceCacheKey,
        cacheHit: geminiResult.cacheHit,
      });
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2. Rebuild the appended last-page report PDF after teacher edits/approval
  app.post('/api/rebuild-report-pdf', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const decoded = decodeAndValidatePdfBase64(body.originalPdfBase64);
      if (!decoded.ok) {
        res.status(decoded.status).json({ error: decoded.error });
        return;
      }

      const questions = Array.isArray(body.questionEvaluations)
        ? (body.questionEvaluations as QuestionEvaluation[])
        : [];
      const evaluatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

      const appended = await appendEvaluationReportToPdf(decoded.bytes, {
        institutionName:
          typeof body.institutionName === 'string'
            ? body.institutionName.slice(0, 140)
            : 'Institution',
        examTitle:
          typeof body.examTitle === 'string' ? body.examTitle.slice(0, 160) : 'Examination',
        subjectName:
          typeof body.subjectName === 'string' ? body.subjectName.slice(0, 100) : 'General',
        studentName:
          typeof body.studentName === 'string' ? body.studentName.slice(0, 120) : 'Student',
        studentCode:
          typeof body.studentCode === 'string' ? body.studentCode.slice(0, 40) : undefined,
        evaluationId:
          typeof body.evaluationId === 'string' ? body.evaluationId.slice(0, 64) : 'EVAL',
        evaluatedAt,
        approvalLabel:
          typeof body.approvalLabel === 'string'
            ? body.approvalLabel.slice(0, 64)
            : 'TEACHER REVIEWED',
        aiModelUsed:
          typeof body.aiModelUsed === 'string' ? body.aiModelUsed.slice(0, 64) : undefined,
        overallSummary:
          typeof body.overallSummary === 'string' ? body.overallSummary.slice(0, 1000) : undefined,
        questionSheetFileName:
          typeof body.questionSheetFileName === 'string'
            ? body.questionSheetFileName.slice(0, 180)
            : undefined,
        answerKeyFileName:
          typeof body.answerKeyFileName === 'string'
            ? body.answerKeyFileName.slice(0, 180)
            : undefined,
        logoPngBytes: lakverseLogoPngBytes,
        questionEvaluations: questions,
      });

      res.json({
        ok: true,
        evaluatedAt,
        originalPageCount: appended.originalPageCount,
        reportPagesAdded: appended.reportPagesAdded,
        totalPagesWithReport: appended.totalPages,
        evaluatedPdfBase64: Buffer.from(appended.pdfBytes).toString('base64'),
      });
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. Institutional Ask AI endpoint powered by Gemini
  app.post('/api/ask-ai', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length > 2000) {
        res.status(400).json({ error: 'Please provide a question between 1 and 2000 characters.' });
        return;
      }

      const institutionName =
        typeof body.institutionName === 'string' && body.institutionName.trim()
          ? body.institutionName.trim().slice(0, 140)
          : 'Institution';
      const contextSnapshot =
        body.contextSnapshot && typeof body.contextSnapshot === 'object'
          ? (body.contextSnapshot as Record<string, unknown>)
          : {};

      const result = await askInstitutionalAiWithGemini({
        prompt,
        institutionName,
        contextSnapshot,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.get('/api/developer/keys', requireAuth, async (req: AuthedRequest, res: Response) => {
    const isSuper = req.authSession?.role === 'SUPER_ADMIN';
    const instId = isSuper
      ? (typeof req.query.institutionId === 'string' ? req.query.institutionId : undefined)
      : req.authSession?.institutionId;
    res.json({ ok: true, keys: await listApiKeys(instId) });
  });

  app.post('/api/developer/keys', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : 'ERP Integration Key';
    const isSuper = req.authSession?.role === 'SUPER_ADMIN';
    const institutionId = isSuper
      ? (typeof body.institutionId === 'string' && body.institutionId.trim()
          ? body.institutionId.trim()
          : 'inst_sankalp')
      : req.authSession?.institutionId || 'inst_sankalp';
    const created = await createApiKey({
      name,
      institutionId,
      createdBy: req.authSession?.email || 'unknown',
    });
    res.json({ ok: true, rawKey: created.rawKey, key: created.record });
  });

  app.delete('/api/developer/keys/:keyId', requireAuth, async (req: AuthedRequest, res: Response) => {
    const isSuper = req.authSession?.role === 'SUPER_ADMIN';
    const institutionId = isSuper ? undefined : req.authSession?.institutionId;
    const revoked = await revokeApiKey(req.params.keyId, institutionId);
    if (!revoked) {
      res.status(404).json({ ok: false, error: 'API key not found.' });
      return;
    }
    res.json({ ok: true });
  });

  /* ============================================================================
   * PUBLIC SELLABLE ERP API v1 (x-api-key or Bearer lkv_...)
   * ========================================================================== */
  interface ApiKeyRequest extends Request {
    apiKeyInstitutionId?: string;
  }

  const requireApiKey = async (req: ApiKeyRequest, res: Response, next: NextFunction) => {
    const headerKey =
      (typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : '') ||
      extractBearerToken(req) ||
      '';
    const check = await verifyApiKey(headerKey);
    if (!check.ok || !check.institutionId) {
      res.status(401).json({ ok: false, error: check.error || 'Unauthorized API key.' });
      return;
    }
    req.apiKeyInstitutionId = check.institutionId;
    next();
  };

  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'Lakverse.ai ERP Evaluation API v1',
      geminiConfigured: hasAvailableGeminiApiKey(),
    });
  });

  app.get('/api/v1/exams', requireApiKey, (req: ApiKeyRequest, res: Response) => {
    const snap = getTenantBootstrapSnapshot(req.apiKeyInstitutionId!, '');
    if (!snap.dataset) {
      res.status(404).json({ ok: false, error: 'Institution not found.' });
      return;
    }
    res.json({ ok: true, institutionId: req.apiKeyInstitutionId, exams: snap.dataset.examinations || [] });
  });

  app.post('/api/v1/exams', requireApiKey, (req: ApiKeyRequest, res: Response) => {
    const snap = getTenantBootstrapSnapshot(req.apiKeyInstitutionId!, '');
    if (!snap.dataset) {
      res.status(404).json({ ok: false, error: 'Institution not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      res.status(400).json({ ok: false, error: 'Exam title is required.' });
      return;
    }
    const newExam = {
      id: `exam_${Date.now()}`,
      title,
      subjectName: typeof body.subjectName === 'string' ? body.subjectName.trim() : 'General',
      maxMarks: typeof body.maxMarks === 'number' ? body.maxMarks : 100,
      date: typeof body.date === 'string' ? body.date : new Date().toISOString().slice(0, 10),
      status: 'SCHEDULED' as const,
    };
    const updatedDataset: InstitutionDataset = {
      ...snap.dataset,
      examinations: [
        newExam as unknown as InstitutionDataset['examinations'][number],
        ...(snap.dataset.examinations || []),
      ],
    };
    saveTenantDataset({
      institutionId: req.apiKeyInstitutionId!,
      incoming: updatedDataset,
      isSuperAdmin: true,
    });
    res.status(201).json({ ok: true, exam: newExam });
  });

  app.get('/api/v1/evaluations', requireApiKey, (req: ApiKeyRequest, res: Response) => {
    const snap = getTenantBootstrapSnapshot(req.apiKeyInstitutionId!, '');
    if (!snap.dataset) {
      res.status(404).json({ ok: false, error: 'Institution not found.' });
      return;
    }
    res.json({
      ok: true,
      institutionId: req.apiKeyInstitutionId,
      evaluations: snap.dataset.evaluations || [],
    });
  });

  app.post('/api/v1/evaluate', requireApiKey, async (req: ApiKeyRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const decoded = decodeAndValidatePdfBase64(body.pdfBase64);
      if (!decoded.ok) {
        res.status(decoded.status).json({ ok: false, error: decoded.error });
        return;
      }
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 180)
          : 'answer-sheet.pdf';
      const examTitle =
        typeof body.examTitle === 'string' && body.examTitle.trim()
          ? body.examTitle.trim().slice(0, 140)
          : 'ERP Examination';
      const subjectName =
        typeof body.subjectName === 'string' && body.subjectName.trim()
          ? body.subjectName.trim().slice(0, 120)
          : 'General';
      const studentName =
        typeof body.studentName === 'string' && body.studentName.trim()
          ? body.studentName.trim().slice(0, 120)
          : 'Student';
      const rubricInstructions =
        typeof body.rubricInstructions === 'string' ? body.rubricInstructions.slice(0, 4000) : '';

      const pageCount = await countPdfPages(decoded.bytes);
      const geminiResult = await evaluateAnswerSheetPdfWithGemini({
        pdfBase64: decoded.cleanBase64,
        fileName,
        pageCount,
        examTitle,
        subjectName,
        studentName,
        rubricInstructions,
      });
      res.json({
        ok: true,
        institutionId: req.apiKeyInstitutionId,
        fileName,
        pageCount,
        ...geminiResult,
      });
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  app.post('/api/v1/ask-ai', requireApiKey, async (req: ApiKeyRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ ok: false, error: 'Prompt is required.' });
        return;
      }
      const result = await askInstitutionalAiWithGemini({
        prompt,
        institutionName:
          typeof body.institutionName === 'string' && body.institutionName.trim()
            ? body.institutionName.trim()
            : 'Institution',
        contextSnapshot:
          body.contextSnapshot && typeof body.contextSnapshot === 'object'
            ? (body.contextSnapshot as Record<string, unknown>)
            : {},
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const mapped = mapUpstreamError(err);
      res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  return app;
}
