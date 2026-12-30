import { createHash } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  AnnotationMarkSymbol,
  AnswerAnnotation,
  QuestionEvaluation,
} from '../src/types/domain.ts';
import { clampMarks } from '../src/utils/evaluationRules.ts';

export const GEMINI_EVALUATION_MODEL = 'gemini-3.5-flash-lite';

const GEMINI_KEY_ENV_NAMES = [
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GEMINI_API_KEY',
  'GEMINI_FALLBACK_API_KEY',
  'GEMINI_API_KEY_2',
  'GEMINI_API_KEY_3',
  'API_KEY',
] as const;

export function resolveAvailableGeminiApiKeys(): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const envName of GEMINI_KEY_ENV_NAMES) {
    const value = process.env[envName]?.trim();
    if (value && value !== 'MY_GEMINI_API_KEY' && !seen.has(value)) {
      seen.add(value);
      keys.push(value);
    }
  }
  return keys;
}

export function hasAvailableGeminiApiKey(): boolean {
  return resolveAvailableGeminiApiKeys().length > 0;
}

function createGeminiClientForKey(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isFailoverEligibleKeyError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : undefined;
  const msg = err instanceof Error ? err.message : '';
  return (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

async function withExponentialBackoff<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : undefined;
      if (status && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt - 1)));
      }
    }
  }
  throw lastError;
}

async function executeWithAvailableGeminiClient<T>(
  operation: (ai: GoogleGenAI) => Promise<T>
): Promise<T> {
  const keys = resolveAvailableGeminiApiKeys();
  if (keys.length === 0) {
    const err = new Error(
      'No Gemini API key is configured on the server. Please add GEMINI_API_KEY (or GOOGLE_API_KEY) in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  let lastError: unknown;
  for (let i = 0; i < keys.length; i++) {
    const ai = createGeminiClientForKey(keys[i]);
    try {
      return await withExponentialBackoff(() => operation(ai));
    } catch (err) {
      lastError = err;
      if (i < keys.length - 1 && isFailoverEligibleKeyError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/* ============================================================================
 * SERVER-SIDE REFERENCE & EXACT-SHEET CACHING (TOKEN MINIMIZATION)
 * ========================================================================== */

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_COMPILED_REFERENCES = 40;
const MAX_EXACT_EVALUATIONS = 160;

export interface ReferenceCacheInput {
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
}

interface CompiledReferenceEntry {
  cacheKey: string;
  digestText: string;
  questionCount: number;
  questionSheetFileName?: string;
  answerKeyFileName?: string;
  createdAt: number;
}

interface CachedExactEvaluationEntry {
  overallSummary: string;
  questionEvaluations: QuestionEvaluation[];
  aiMarks: number;
  maxMarks: number;
  aiModelUsed: string;
  createdAt: number;
}

const compiledReferenceCache = new Map<string, CompiledReferenceEntry>();
const inFlightReferencePrep = new Map<string, Promise<CompiledReferenceEntry>>();
const exactEvaluationCache = new Map<string, CachedExactEvaluationEntry>();

function sha256Short(data: string): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 24);
}

function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function formatStaticContextDigest(input: ReferenceCacheInput): string {
  const sections: string[] = [];
  if (input.questionPaperContext && input.questionPaperContext.length > 0) {
    sections.push(
      'QP:\n' +
        input.questionPaperContext
          .map((q) => `${q.number} (${q.maxMarks}M): ${q.prompt.trim()}`)
          .join('\n')
    );
  }
  if (input.markingSchemeContext && input.markingSchemeContext.length > 0) {
    sections.push(
      'KEY:\n' +
        input.markingSchemeContext
          .map((m) => {
            const crit = m.criteria
              .map((c) => `${c.label}[${c.marks}M:${c.partialCreditRule}]`)
              .join('; ');
            return `${m.questionNumber}(${m.maxMarks}M) Ans=${m.modelAnswer.trim()} | Split=${crit}`;
          })
          .join('\n')
    );
  }
  if (input.rubricInstructions && input.rubricInstructions.trim()) {
    sections.push(`RULES:\n${input.rubricInstructions.trim()}`);
  }
  return sections.join('\n\n');
}

export function computeReferenceCacheKey(input: ReferenceCacheInput): string {
  const payload = JSON.stringify({
    qp: input.questionSheetPdfBase64 ? sha256Short(input.questionSheetPdfBase64) : '',
    ak: input.answerKeyPdfBase64 ? sha256Short(input.answerKeyPdfBase64) : '',
    rubric: (input.rubricInstructions || '').trim(),
    qpc: input.questionPaperContext || [],
    msc: input.markingSchemeContext || [],
  });
  return `ref-${sha256Short(payload)}`;
}

export function computeExactEvaluationCacheKey(
  studentPdfBase64: string,
  referenceKey: string
): string {
  return `eval-${sha256Short(studentPdfBase64)}-${referenceKey}`;
}

export function getCompiledReferenceEntry(referenceCacheKey: string): CompiledReferenceEntry | null {
  const entry = compiledReferenceCache.get(referenceCacheKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    compiledReferenceCache.delete(referenceCacheKey);
    return null;
  }
  return entry;
}

export function clearServerEvaluationCaches(): void {
  compiledReferenceCache.clear();
  inFlightReferencePrep.clear();
  exactEvaluationCache.clear();
}

export async function prepareReferenceCacheWithGemini(
  input: ReferenceCacheInput
): Promise<{
  referenceCacheKey: string;
  cacheHit: boolean;
  questionCount: number;
  digestChars: number;
}> {
  const cacheKey = computeReferenceCacheKey(input);
  const existing = getCompiledReferenceEntry(cacheKey);
  if (existing) {
    return {
      referenceCacheKey: cacheKey,
      cacheHit: true,
      questionCount: existing.questionCount,
      digestChars: existing.digestText.length,
    };
  }

  const staticDigest = formatStaticContextDigest(input);
  const hasPdfReference = Boolean(input.questionSheetPdfBase64 || input.answerKeyPdfBase64);

  if (!hasPdfReference) {
    const qCount =
      input.questionPaperContext?.length ||
      input.markingSchemeContext?.length ||
      0;
    const entry: CompiledReferenceEntry = {
      cacheKey,
      digestText: staticDigest,
      questionCount: qCount,
      createdAt: Date.now(),
    };
    setBoundedMap(compiledReferenceCache, cacheKey, entry, MAX_COMPILED_REFERENCES);
    return {
      referenceCacheKey: cacheKey,
      cacheHit: false,
      questionCount: qCount,
      digestChars: staticDigest.length,
    };
  }

  const pending = inFlightReferencePrep.get(cacheKey);
  if (pending) {
    const res = await pending;
    return {
      referenceCacheKey: cacheKey,
      cacheHit: true,
      questionCount: res.questionCount,
      digestChars: res.digestText.length,
    };
  }

  const compilePromise = (async (): Promise<CompiledReferenceEntry> => {
    type GeminiInputItem =
      | { type: 'text'; text: string }
      | { type: 'document'; mime_type: string; data: string };

    const multimodalInput: GeminiInputItem[] = [];
    if (input.questionSheetPdfBase64) {
      multimodalInput.push(
        {
          type: 'text',
          text: `OFFICIAL QUESTION SHEET PDF (${input.questionSheetFileName || 'question-sheet.pdf'}):`,
        },
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: input.questionSheetPdfBase64,
        }
      );
    }
    if (input.answerKeyPdfBase64) {
      multimodalInput.push(
        {
          type: 'text',
          text: `OFFICIAL ANSWER KEY PDF (${input.answerKeyFileName || 'answer-key.pdf'}):`,
        },
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: input.answerKeyPdfBase64,
        }
      );
    }

    multimodalInput.push({
      type: 'text',
      text: `Exam: ${input.examTitle || 'Exam'} | Subject: ${input.subjectName || 'General'}
Distill EVERY question from the attached Question Sheet and/or Answer Key PDF into a compact, lossless grading key for reuse across an entire class batch. Preserve exact question numbers, max marks, key formulas/values, required keywords, and step-marking splits.${
        staticDigest ? `\n\nEXISTING CONTEXT:\n${staticDigest}` : ''
      }`,
    });

    const digestSchema = {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              q: { type: 'string' },
              maxMarks: { type: 'number' },
              prompt: { type: 'string' },
              keyAnswer: { type: 'string' },
              markingSplit: { type: 'string' },
            },
            required: ['q', 'maxMarks', 'prompt', 'keyAnswer', 'markingSplit'],
          },
        },
      },
      required: ['items'],
    };

    const interaction = await executeWithAvailableGeminiClient((ai) =>
      ai.interactions.create({
        model: GEMINI_EVALUATION_MODEL,
        system_instruction:
          'Extract a concise, authoritative marking-key digest from the exam Question Sheet and Answer Key PDFs. Keep every formula, unit, numerical value, and mark split accurate and compact.',
        input: multimodalInput,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: digestSchema,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      })
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('Failed to build compact reference marking digest from PDFs.');
    }

    const parsed = JSON.parse(rawText) as {
      items?: {
        q?: string;
        maxMarks?: number;
        prompt?: string;
        keyAnswer?: string;
        markingSplit?: string;
      }[];
    };

    const items = Array.isArray(parsed.items) ? parsed.items : [];
    const formattedItems = items
      .map(
        (it) =>
          `${it.q || 'Q?'} (${it.maxMarks ?? 5}M): ${it.prompt || ''} | Key: ${
            it.keyAnswer || ''
          } | Split: ${it.markingSplit || ''}`
      )
      .join('\n');

    const combinedDigest = [
      formattedItems ? `COMPILED EXAM KEY (${items.length} questions):\n${formattedItems}` : '',
      input.rubricInstructions?.trim() ? `EXTRA RULES:\n${input.rubricInstructions.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const entry: CompiledReferenceEntry = {
      cacheKey,
      digestText: combinedDigest || staticDigest,
      questionCount: items.length,
      questionSheetFileName: input.questionSheetFileName,
      answerKeyFileName: input.answerKeyFileName,
      createdAt: Date.now(),
    };
    setBoundedMap(compiledReferenceCache, cacheKey, entry, MAX_COMPILED_REFERENCES);
    return entry;
  })();

  inFlightReferencePrep.set(cacheKey, compilePromise);
  try {
    const entry = await compilePromise;
    return {
      referenceCacheKey: cacheKey,
      cacheHit: false,
      questionCount: entry.questionCount,
      digestChars: entry.digestText.length,
    };
  } finally {
    inFlightReferencePrep.delete(cacheKey);
  }
}

export interface EvaluatePdfWithGeminiInput {
  pdfBase64: string;
  fileName: string;
  pageCount: number;
  referenceCacheKey?: string;
  questionSheetPdfBase64?: string;
  questionSheetFileName?: string;
  answerKeyPdfBase64?: string;
  answerKeyFileName?: string;
  examTitle: string;
  subjectName: string;
  studentName: string;
  studentCode?: string;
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
}

export type EvaluationCacheHitKind = 'none' | 'reference-digest' | 'exact-sheet';

export interface GeminiPdfEvaluationOutput {
  overallSummary: string;
  questionEvaluations: QuestionEvaluation[];
  aiMarks: number;
  maxMarks: number;
  aiModelUsed: string;
  referenceCacheKey?: string;
  cacheHit: EvaluationCacheHitKind;
}

interface RawGeminiQuestionEval {
  questionNumber?: string;
  pageNumber?: number;
  questionPrompt?: string;
  extractedAnswer?: string;
  modelAnswer?: string;
  maxMarks?: number;
  aiSuggestedMarks?: number;
  reasoning?: string;
  evidenceQuote?: string;
  confidence?: number;
  unclearHandwritingFlag?: boolean;
  criteria?: {
    label?: string;
    maxMarks?: number;
    awardedMarks?: number;
    met?: boolean;
  }[];
  annotation?: {
    topPct?: number;
    leftPct?: number;
    widthPct?: number;
    heightPct?: number;
    markSymbol?: string;
    shortNote?: string;
  };
}

function deriveMarkSymbol(
  rawSymbol: string | undefined,
  aiSuggestedMarks: number,
  maxMarks: number,
  unclearHandwritingFlag: boolean
): AnnotationMarkSymbol {
  const cleaned = rawSymbol?.trim().toLowerCase();
  if (cleaned === 'check' || cleaned === 'partial' || cleaned === 'cross' || cleaned === 'flag') {
    return cleaned;
  }
  if (unclearHandwritingFlag && aiSuggestedMarks < maxMarks * 0.5) return 'flag';
  if (aiSuggestedMarks >= maxMarks) return 'check';
  if (aiSuggestedMarks > 0) return 'partial';
  return 'cross';
}

function clampPct(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
}

export function normalizeGeminiQuestionEvaluations(
  rawQuestions: RawGeminiQuestionEval[],
  totalPdfPages: number
): {
  questionEvaluations: QuestionEvaluation[];
  aiMarks: number;
  maxMarks: number;
} {
  const safeList = Array.isArray(rawQuestions) ? rawQuestions : [];

  const pageTotals = new Map<number, number>();
  const resolvedPages = safeList.map((item) => {
    const rawPage = Number(item.pageNumber);
    const p =
      Number.isFinite(rawPage) && rawPage >= 1 && rawPage <= Math.max(1, totalPdfPages)
        ? Math.floor(rawPage)
        : 1;
    pageTotals.set(p, (pageTotals.get(p) ?? 0) + 1);
    return p;
  });
  const pageSeenCount = new Map<number, number>();

  const normalized: QuestionEvaluation[] = safeList.map((item, idx) => {
    const rawMax = Number(item.maxMarks);
    const maxMarks = Number.isFinite(rawMax) && rawMax > 0 ? Math.round(rawMax * 2) / 2 : 5;
    const rawSuggested = Number(item.aiSuggestedMarks);
    const aiSuggestedMarks = clampMarks(
      Number.isFinite(rawSuggested) ? rawSuggested : 0,
      maxMarks
    );
    const pageNumber = resolvedPages[idx];
    const indexOnPage = pageSeenCount.get(pageNumber) ?? 0;
    pageSeenCount.set(pageNumber, indexOnPage + 1);
    const countOnPage = Math.max(1, pageTotals.get(pageNumber) ?? 1);

    const rawConf = Number(item.confidence);
    const confidence =
      Number.isFinite(rawConf) && rawConf >= 0 && rawConf <= 1
        ? Math.round(rawConf * 100) / 100
        : 0.9;
    const unclearHandwritingFlag = Boolean(item.unclearHandwritingFlag) || confidence < 0.78;

    const criteria =
      Array.isArray(item.criteria) && item.criteria.length > 0
        ? item.criteria.map((c) => {
            const cMax =
              Number.isFinite(Number(c.maxMarks)) && Number(c.maxMarks) > 0
                ? Math.round(Number(c.maxMarks) * 2) / 2
                : maxMarks;
            const cAward = clampMarks(
              Number.isFinite(Number(c.awardedMarks)) ? Number(c.awardedMarks) : 0,
              cMax
            );
            return {
              label: (c.label || 'Core Criterion').trim(),
              maxMarks: cMax,
              awardedMarks: cAward,
              met: typeof c.met === 'boolean' ? c.met : cAward >= cMax * 0.7,
            };
          })
        : [
            {
              label: 'Conceptual Accuracy & Stepwise Method',
              maxMarks,
              awardedMarks: aiSuggestedMarks,
              met: aiSuggestedMarks >= maxMarks * 0.7,
            },
          ];

    const bandHeight = Math.max(12, Math.min(24, Math.floor(76 / countOnPage) - 2));
    const defaultTop = Math.min(82, 8 + indexOnPage * (bandHeight + 3));
    const rawAnn = item.annotation;
    const topPct = clampPct(rawAnn?.topPct, 4, 86, defaultTop);
    const leftPct = clampPct(rawAnn?.leftPct, 4, 72, 6);
    const widthPct = clampPct(rawAnn?.widthPct, 18, Math.min(92, 96 - leftPct), 86);
    const heightPct = clampPct(rawAnn?.heightPct, 7, Math.min(68, 94 - topPct), bandHeight);
    const shortNote = (
      rawAnn?.shortNote ||
      item.reasoning ||
      `${aiSuggestedMarks}/${maxMarks} marks`
    )
      .trim()
      .slice(0, 110);

    const annotation: AnswerAnnotation = {
      topPct,
      leftPct,
      widthPct,
      heightPct,
      markSymbol: deriveMarkSymbol(
        rawAnn?.markSymbol,
        aiSuggestedMarks,
        maxMarks,
        unclearHandwritingFlag
      ),
      shortNote,
    };

    return {
      id: `qe-${Date.now()}-${idx + 1}`,
      questionNumber: (item.questionNumber || `Q${idx + 1}`).trim(),
      pageNumber,
      questionPrompt: (item.questionPrompt || `Question ${idx + 1} from answer sheet`).trim(),
      extractedAnswer: (item.extractedAnswer || 'No legible answer text detected.').trim(),
      modelAnswer: (
        item.modelAnswer || 'Refer to institutional marking scheme and standard derivation.'
      ).trim(),
      criteria,
      aiSuggestedMarks,
      teacherFinalMarks: null,
      maxMarks,
      reasoning: (
        item.reasoning || 'Evaluated stepwise against conceptual accuracy and rubric criteria.'
      ).trim(),
      evidenceQuote: (
        item.evidenceQuote ||
        (item.extractedAnswer ? item.extractedAnswer.slice(0, 140) : 'Not available')
      ).trim(),
      confidence,
      unclearHandwritingFlag,
      teacherFeedback: '',
      approved: false,
      flaggedForReevaluation: false,
      annotation,
    };
  });

  const aiMarks =
    Math.round(normalized.reduce((sum, q) => sum + q.aiSuggestedMarks, 0) * 10) / 10;
  const maxMarks = Math.round(normalized.reduce((sum, q) => sum + q.maxMarks, 0) * 10) / 10;

  return { questionEvaluations: normalized, aiMarks, maxMarks };
}

function cloneCachedQuestions(questions: QuestionEvaluation[]): QuestionEvaluation[] {
  const stamp = Date.now();
  return questions.map((q, idx) => ({
    ...q,
    id: `qe-${stamp}-${idx + 1}`,
    criteria: q.criteria.map((c) => ({ ...c })),
    annotation: q.annotation ? { ...q.annotation } : undefined,
  }));
}

export async function evaluateAnswerSheetPdfWithGemini(
  input: EvaluatePdfWithGeminiInput & { geminiModel?: string }
): Promise<GeminiPdfEvaluationOutput> {
  const requestedModel = input.geminiModel?.trim() || GEMINI_EVALUATION_MODEL;
  if (requestedModel.startsWith('claude-')) {
    return evaluateAnswerSheetPdfWithClaude(input, requestedModel);
  }
  const hasRawPdfRefs = Boolean(input.questionSheetPdfBase64 || input.answerKeyPdfBase64);

  // Resolve reference cache entry (reusing precompiled compact digest instead of re-sending QP/Key PDFs!)
  let activeRefKey = input.referenceCacheKey;
  let compiledRef: CompiledReferenceEntry | null = activeRefKey
    ? getCompiledReferenceEntry(activeRefKey)
    : null;
  let usedRefDigest = Boolean(compiledRef && !hasRawPdfRefs);

  // If raw QP/Key PDFs were provided without an existing digest, compile & cache them once for batch reuse
  if (!compiledRef && hasRawPdfRefs) {
    const computedKey = computeReferenceCacheKey(input);
    const existingCompiled = getCompiledReferenceEntry(computedKey);
    if (existingCompiled) {
      compiledRef = existingCompiled;
      activeRefKey = computedKey;
      usedRefDigest = true;
    } else {
      const prepared = await prepareReferenceCacheWithGemini(input);
      compiledRef = getCompiledReferenceEntry(prepared.referenceCacheKey);
      activeRefKey = prepared.referenceCacheKey;
      usedRefDigest = Boolean(compiledRef);
    }
  } else if (!activeRefKey) {
    activeRefKey = computeReferenceCacheKey(input);
  }

  // Exact answer-sheet + reference cache lookup (0 Gemini tokens on re-evaluated/duplicate sheets)
  const exactKey = computeExactEvaluationCacheKey(input.pdfBase64, activeRefKey);
  const exactCached = exactEvaluationCache.get(exactKey);
  if (exactCached && Date.now() - exactCached.createdAt <= CACHE_TTL_MS) {
    return {
      overallSummary: exactCached.overallSummary,
      questionEvaluations: cloneCachedQuestions(exactCached.questionEvaluations),
      aiMarks: exactCached.aiMarks,
      maxMarks: exactCached.maxMarks,
      aiModelUsed: exactCached.aiModelUsed,
      referenceCacheKey: activeRefKey,
      cacheHit: 'exact-sheet',
    };
  }

  const contextParts: string[] = [
    `Exam: ${input.examTitle || 'Exam'} | Subject: ${input.subjectName || 'General'} | Student: ${input.studentName}${input.studentCode ? ` (${input.studentCode})` : ''} | Pages: ${input.pageCount}`,
  ];

  if (compiledRef?.digestText) {
    contextParts.push(compiledRef.digestText);
  } else {
    const staticDigest = formatStaticContextDigest(input);
    if (staticDigest) contextParts.push(staticDigest);
  }

  const promptText = `${contextParts.join('\n\n')}

Evaluate every question in the student PDF page-by-page like an experienced board-exam teacher grading with a pen on the physical answer sheet (award 0 for unattempted questions):
1. Per-question marks & criteria:
   - Transcribe the student's handwritten answer verbatim in extractedAnswer.
   - Break each question into 1-3 clear marking steps in criteria (with exact maxMarks summing to the question's maxMarks and awardedMarks in 0.5 increments).
   - Set aiSuggestedMarks to the exact sum of awardedMarks for that question, and explain what earned or lost marks in reasoning + evidenceQuote.
2. On-sheet teacher annotation (drawn directly onto the student PDF pageNumber):
   - Measure the exact visual region where the student wrote this question's answer on pageNumber and set annotation.topPct, leftPct, widthPct, heightPct (0-100 percentages) tightly around that answer block (avoid overlapping adjacent questions).
   - Set annotation.markSymbol as a real teacher's pen mark:
     * "check" = full marks / completely correct
     * "partial" = partial credit (missing step, unit, or minor error)
     * "cross" = incorrect or unattempted
     * "flag" = illegible handwriting / needs human re-check (also set unclearHandwritingFlag: true)
   - Write annotation.shortNote (3-8 words) as a crisp real-teacher pen stamp directly on the sheet:
     * For MCQs: "2/2" (if correct) or "0/2 Ans: (a)" (if wrong, state the correct option).
     * For descriptive/numericals: state exact step status or deduction, e.g. "13.15% ok", "-0.5: MM formula not stated", "? show working", "(ii) not attempted: -3".
3. overallSummary: 2-3 sentence overall teacher assessment including section/part totals, strong topics, weak topics, major mistakes, and target score.`;

  const evaluationSchema = {
    type: 'object',
    properties: {
      overallSummary: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            questionNumber: { type: 'string' },
            pageNumber: { type: 'integer' },
            questionPrompt: { type: 'string' },
            extractedAnswer: { type: 'string' },
            modelAnswer: { type: 'string' },
            maxMarks: { type: 'number' },
            aiSuggestedMarks: { type: 'number' },
            reasoning: { type: 'string' },
            evidenceQuote: { type: 'string' },
            confidence: { type: 'number' },
            unclearHandwritingFlag: { type: 'boolean' },
            criteria: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  maxMarks: { type: 'number' },
                  awardedMarks: { type: 'number' },
                  met: { type: 'boolean' },
                },
                required: ['label', 'maxMarks', 'awardedMarks', 'met'],
              },
            },
            annotation: {
              type: 'object',
              properties: {
                topPct: { type: 'number' },
                leftPct: { type: 'number' },
                widthPct: { type: 'number' },
                heightPct: { type: 'number' },
                markSymbol: { type: 'string' },
                shortNote: { type: 'string' },
              },
              required: ['topPct', 'leftPct', 'widthPct', 'heightPct', 'markSymbol', 'shortNote'],
            },
          },
          required: [
            'questionNumber',
            'pageNumber',
            'questionPrompt',
            'extractedAnswer',
            'modelAnswer',
            'maxMarks',
            'aiSuggestedMarks',
            'reasoning',
            'evidenceQuote',
            'confidence',
            'unclearHandwritingFlag',
            'criteria',
            'annotation',
          ],
        },
      },
    },
    required: ['overallSummary', 'questions'],
  };

  type GeminiInputItem =
    | { type: 'text'; text: string }
    | { type: 'document'; mime_type: string; data: string };

  // Notice: Only attach raw reference PDFs if digest compilation was unavailable;
  // otherwise we save massive tokens by sending only the student PDF + compact digest!
  const multimodalInput: GeminiInputItem[] = [];
  if (!compiledRef?.digestText) {
    if (input.questionSheetPdfBase64) {
      multimodalInput.push(
        {
          type: 'text',
          text: `OFFICIAL QUESTION SHEET PDF (${input.questionSheetFileName || 'question-sheet.pdf'}):`,
        },
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: input.questionSheetPdfBase64,
        }
      );
    }
    if (input.answerKeyPdfBase64) {
      multimodalInput.push(
        {
          type: 'text',
          text: `OFFICIAL ANSWER KEY PDF (${input.answerKeyFileName || 'answer-key.pdf'}):`,
        },
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: input.answerKeyPdfBase64,
        }
      );
    }
  }

  multimodalInput.push(
    {
      type: 'text',
      text: `STUDENT ANSWER SHEET (${input.fileName}):`,
    },
    {
      type: 'document',
      mime_type: 'application/pdf',
      data: input.pdfBase64,
    },
    {
      type: 'text',
      text: promptText,
    }
  );

  const interaction = await executeWithAvailableGeminiClient((ai) =>
    ai.interactions.create({
      model: input.geminiModel?.trim() || GEMINI_EVALUATION_MODEL,
      system_instruction:
        'You are Lakverse.ai, an experienced academic teacher and board examiner. Read handwritten student answer sheets carefully, award step-wise per-question marks with 0.5-mark precision, place accurate bounding-box coordinates on each answer for pen marks and margin notes, and output strict JSON.',
      input: multimodalInput,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: evaluationSchema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    })
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty evaluation response for this PDF.');
  }

  let parsed: { overallSummary?: string; questions?: RawGeminiQuestionEval[] };
  try {
    parsed = JSON.parse(rawText) as {
      overallSummary?: string;
      questions?: RawGeminiQuestionEval[];
    };
  } catch {
    throw new Error('Gemini returned malformed JSON while evaluating the PDF.');
  }

  const normalized = normalizeGeminiQuestionEvaluations(parsed.questions ?? [], input.pageCount);
  if (normalized.questionEvaluations.length === 0) {
    throw new Error(
      'No evaluable questions or answers were detected in the uploaded PDF. Please verify the PDF contains readable answers.'
    );
  }

  const overallSummary =
    parsed.overallSummary?.trim() ||
    `Evaluated ${normalized.questionEvaluations.length} question(s) for ${input.studentName}. Total AI suggested score: ${normalized.aiMarks} / ${normalized.maxMarks}.`;

  setBoundedMap(
    exactEvaluationCache,
    exactKey,
    {
      overallSummary,
      questionEvaluations: cloneCachedQuestions(normalized.questionEvaluations),
      aiMarks: normalized.aiMarks,
      maxMarks: normalized.maxMarks,
      aiModelUsed: GEMINI_EVALUATION_MODEL,
      createdAt: Date.now(),
    },
    MAX_EXACT_EVALUATIONS
  );

  return {
    overallSummary,
    questionEvaluations: normalized.questionEvaluations,
    aiMarks: normalized.aiMarks,
    maxMarks: normalized.maxMarks,
    aiModelUsed: GEMINI_EVALUATION_MODEL,
    referenceCacheKey: activeRefKey,
    cacheHit: usedRefDigest ? 'reference-digest' : 'none',
  };
}

async function evaluateAnswerSheetPdfWithClaude(
  input: EvaluatePdfWithGeminiInput,
  model: string
): Promise<GeminiPdfEvaluationOutput> {
  const apiKey =
    process.env.ANTHROPIC_API_KEY?.trim() || process.env.CLAUDE_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'No Anthropic API key configured. Add ANTHROPIC_API_KEY in .env or Vercel Environment Variables.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (input.questionSheetPdfBase64) {
    contentBlocks.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: input.questionSheetPdfBase64 },
    });
  }
  if (input.answerKeyPdfBase64) {
    contentBlocks.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: input.answerKeyPdfBase64 },
    });
  }
  contentBlocks.push({
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: input.pdfBase64 },
  });

  const staticDigest = formatStaticContextDigest(input);
  contentBlocks.push({
    type: 'text',
    text: `Exam: ${input.examTitle || 'Exam'} | Subject: ${input.subjectName || 'General'} | Student: ${input.studentName} | Pages: ${input.pageCount}
${staticDigest ? `\n${staticDigest}\n` : ''}
Evaluate every question in the student PDF like an experienced teacher grading on the physical sheet.
Return ONLY valid JSON (no markdown fences) with shape:
{
  "overallSummary": "2-3 sentence summary",
  "questions": [
    {
      "questionNumber": "Q1",
      "pageNumber": 1,
      "questionPrompt": "...",
      "extractedAnswer": "...",
      "modelAnswer": "...",
      "maxMarks": 5,
      "aiSuggestedMarks": 4.5,
      "reasoning": "...",
      "evidenceQuote": "...",
      "confidence": 0.95,
      "unclearHandwritingFlag": false,
      "criteria": [{"label":"...","maxMarks":5,"awardedMarks":4.5,"met":true}],
      "annotation": {"topPct":15,"leftPct":8,"widthPct":84,"heightPct":22,"markSymbol":"check","shortNote":"..."}
    }
  ]
}`,
  });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 8192,
      system:
        'You are Lakverse.ai, an experienced academic teacher and board examiner. Output ONLY raw valid JSON with no markdown or extra text.',
      messages: [{ role: 'user', content: contentBlocks }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`Claude API error (HTTP ${res.status}): ${errText.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }

  const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
  let rawText = (data.content || [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '');

  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    rawText = rawText.slice(firstBrace, lastBrace + 1);
  }

  let parsed: {
    overallSummary?: string;
    questions?: RawGeminiQuestionEval[];
  };
  try {
    parsed = JSON.parse(rawText) as {
      overallSummary?: string;
      questions?: RawGeminiQuestionEval[];
    };
  } catch {
    throw new Error(`Claude returned malformed JSON: ${rawText.slice(0, 180)}`);
  }
  const normalized = normalizeGeminiQuestionEvaluations(parsed.questions ?? [], input.pageCount);

  return {
    overallSummary:
      typeof parsed.overallSummary === 'string' && parsed.overallSummary.trim()
        ? parsed.overallSummary.trim()
        : `Evaluated ${normalized.questionEvaluations.length} question(s) using ${model}.`,
    questionEvaluations: normalized.questionEvaluations,
    aiMarks: normalized.aiMarks,
    maxMarks: normalized.maxMarks,
    aiModelUsed: model,
    cacheHit: 'none',
  };
}

export async function askInstitutionalAiWithGemini(params: {
  prompt: string;
  institutionName: string;
  contextSnapshot: Record<string, unknown>;
}): Promise<{
  content: string;
  metrics: { label: string; value: string }[];
  sourceNote: string;
}> {
  const schema = {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'Clear, factual academic answer grounded only in the provided institutional data.',
      },
      metrics: {
        type: 'array',
        description: 'Up to 3 concise key metric callouts derived from the data.',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            value: { type: 'string' },
          },
          required: ['label', 'value'],
        },
      },
    },
    required: ['content', 'metrics'],
  };

  const interaction = await executeWithAvailableGeminiClient((ai) =>
    ai.interactions.create({
      model: GEMINI_EVALUATION_MODEL,
      system_instruction:
        'You are the Lakverse.ai institutional academic analyst. Answer strictly using the JSON institutional snapshot provided. Never invent students, marks, or exams that are not in the snapshot. If the institution has no records yet, say so clearly and concisely.',
      input: `Institution: ${params.institutionName}\n\nInstitutional Snapshot:\n${JSON.stringify(
        params.contextSnapshot
      )}\n\nUser Question: ${params.prompt}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    })
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as {
    content?: string;
    metrics?: { label: string; value: string }[];
  };

  return {
    content: parsed.content?.trim() || 'No analytical summary available.',
    metrics: Array.isArray(parsed.metrics) ? parsed.metrics.slice(0, 3) : [],
    sourceNote: `Gemini (${GEMINI_EVALUATION_MODEL}) · Grounded on ${params.institutionName} live dataset`,
  };
}
