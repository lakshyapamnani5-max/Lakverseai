import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import type { QuestionEvaluation } from '../types/domain.ts';

export const LAKVERSE_OFFICIAL_LOGO_URL = '/assets/aistudio/Screenshot_2026-12-17_172040_56a81a2b.png';

export interface PdfEvaluationReportInput {
  institutionName: string;
  examTitle: string;
  subjectName: string;
  studentName: string;
  studentCode?: string;
  evaluationId: string;
  evaluatedAt: string;
  approvalLabel: string;
  aiModelUsed?: string;
  overallSummary?: string;
  questionSheetFileName?: string;
  answerKeyFileName?: string;
  logoPngBytes?: Uint8Array;
  annotateAnswerPages?: boolean;
  questionEvaluations: QuestionEvaluation[];
}

export interface AppendReportResult {
  pdfBytes: Uint8Array;
  originalPageCount: number;
  reportPagesAdded: number;
  totalPages: number;
}

let browserLogoCache: Uint8Array | null = null;

async function resolveLogoPngBytes(provided?: Uint8Array): Promise<Uint8Array | null> {
  if (provided && provided.byteLength > 8) return provided;
  if (browserLogoCache && browserLogoCache.byteLength > 8) return browserLogoCache;

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const resp = await fetch(LAKVERSE_OFFICIAL_LOGO_URL);
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('image/png')) {
        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 8) {
          browserLogoCache = new Uint8Array(buf);
          return browserLogoCache;
        }
      }
    } catch {
      // Fall back gracefully to crisp vector LakVerse AI header mark
    }
  }
  return null;
}

/**
 * Standard PDF Type-1 Helvetica uses WinAnsi encoding.
 * Convert common math/currency/typography Unicode symbols into crisp ASCII
 * so pdf-lib never throws encoding errors on extracted STEM answers.
 */
export function sanitizePdfText(input: string): string {
  if (!input) return '';
  const replacements: Record<string, string> = {
    '₹': 'INR ',
    '→': '->',
    '←': '<-',
    '⇒': '=>',
    '≤': '<=',
    '≥': '>=',
    '≠': '!=',
    '≈': '~=',
    '×': 'x',
    '÷': '/',
    '±': '+/-',
    '°': ' deg',
    '²': '^2',
    '³': '^3',
    '¹': '^1',
    '⁰': '^0',
    '₀': '0',
    '₁': '1',
    '₂': '2',
    '₃': '3',
    '₄': '4',
    'π': 'pi',
    'Φ': 'Phi',
    'ε': 'eps',
    'μ': 'mu',
    'λ': 'lambda',
    'θ': 'theta',
    'Δ': 'Delta',
    'Σ': 'Sigma',
    'Ω': 'Ohm',
    'α': 'alpha',
    'β': 'beta',
    'γ': 'gamma',
    '∞': 'infinity',
    '√': 'sqrt',
    '•': '-',
    '·': '|',
    '—': '-',
    '–': '-',
    '‘': "'",
    '’': "'",
    '“': '"',
    '”': '"',
    '…': '...',
    '\u00A0': ' ',
  };

  let out = input;
  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(k).join(v);
  }
  // Keep printable ASCII + newline/tab only
  return out.replace(/[^\x20-\x7E\n\r\t]/g, ' ').replace(/\r\n/g, '\n').trim();
}

export function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizePdfText(text);
  if (!safe) return [];
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export async function countPdfPages(pdfBytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

export function computeReportTotals(questions: QuestionEvaluation[]): {
  awarded: number;
  maxMarks: number;
  percentage: number;
} {
  let awarded = 0;
  let maxMarks = 0;
  for (const q of questions) {
    const score = q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks;
    awarded += Number.isFinite(score) ? score : 0;
    maxMarks += Number.isFinite(q.maxMarks) ? q.maxMarks : 0;
  }
  const roundedAwarded = Math.round(awarded * 10) / 10;
  const roundedMax = Math.round(maxMarks * 10) / 10;
  const percentage = roundedMax > 0 ? Math.round((roundedAwarded / roundedMax) * 1000) / 10 : 0;
  return { awarded: roundedAwarded, maxMarks: roundedMax, percentage };
}

function getPerformanceLabel(percentage: number): string {
  if (percentage >= 90) return 'EXEMPLARY';
  if (percentage >= 75) return 'DISTINCTION';
  if (percentage >= 60) return 'PROFICIENT';
  if (percentage >= 40) return 'DEVELOPING';
  return 'NEEDS REVIEW';
}

/**
 * Loads the uploaded student answer-sheet PDF and appends clean, branded
 * LakVerse AI Evaluation Report page(s) at the very end.
 */
export async function appendEvaluationReportToPdf(
  originalPdfBytes: Uint8Array,
  report: PdfEvaluationReportInput
): Promise<AppendReportResult> {
  const pdfDoc = await PDFDocument.load(originalPdfBytes, { ignoreEncryption: true });
  const originalPageCount = pdfDoc.getPageCount();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const rawLogoBytes = await resolveLogoPngBytes(report.logoPngBytes);
  let embeddedLogo: PDFImage | null = null;
  if (rawLogoBytes) {
    try {
      embeddedLogo = await pdfDoc.embedPng(rawLogoBytes);
    } catch {
      embeddedLogo = null;
    }
  }

  // Brand colours matching LakVerse AI identity
  const COLOR_NAVY = rgb(21 / 255, 27 / 255, 43 / 255); // #151B2B
  const COLOR_TEAL = rgb(32 / 255, 175 / 255, 188 / 255); // #20AFBC
  const COLOR_TEXT = rgb(23 / 255, 32 / 255, 51 / 255); // #172033
  const COLOR_MUTED = rgb(120 / 255, 131 / 255, 145 / 255); // #788391
  const COLOR_BORDER = rgb(225 / 255, 233 / 255, 239 / 255);
  const COLOR_SURFACE = rgb(246 / 255, 249 / 255, 251 / 255); // #F6F9FB
  const COLOR_SUCCESS = rgb(22 / 255, 134 / 255, 91 / 255); // #16865B
  const COLOR_WARN = rgb(217 / 255, 148 / 255, 40 / 255); // #D99428
  const COLOR_ERROR = rgb(217 / 255, 83 / 255, 79 / 255); // #D9534F
  const COLOR_WHITE = rgb(1, 1, 1);

  const drawPenMarkSymbol = (
    targetPage: PDFPage,
    symbol: 'check' | 'partial' | 'cross' | 'flag',
    cx: number,
    cy: number,
    color: ReturnType<typeof rgb>
  ) => {
    if (symbol === 'check') {
      targetPage.drawLine({
        start: { x: cx - 4.5, y: cy + 0.5 },
        end: { x: cx - 1.2, y: cy - 3.5 },
        thickness: 1.9,
        color,
      });
      targetPage.drawLine({
        start: { x: cx - 1.2, y: cy - 3.5 },
        end: { x: cx + 5.2, y: cy + 4.2 },
        thickness: 1.9,
        color,
      });
    } else if (symbol === 'partial') {
      targetPage.drawLine({
        start: { x: cx - 4.5, y: cy + 1 },
        end: { x: cx - 1.2, y: cy - 2.5 },
        thickness: 1.7,
        color,
      });
      targetPage.drawLine({
        start: { x: cx - 1.2, y: cy - 2.5 },
        end: { x: cx + 4.8, y: cy + 4 },
        thickness: 1.7,
        color,
      });
      targetPage.drawLine({
        start: { x: cx - 4, y: cy - 5 },
        end: { x: cx + 4.5, y: cy - 5 },
        thickness: 1.4,
        color,
      });
    } else if (symbol === 'flag') {
      targetPage.drawLine({
        start: { x: cx, y: cy + 4.5 },
        end: { x: cx, y: cy - 1.5 },
        thickness: 2.0,
        color,
      });
      targetPage.drawRectangle({
        x: cx - 1,
        y: cy - 4.8,
        width: 2,
        height: 2,
        color,
      });
    } else {
      targetPage.drawLine({
        start: { x: cx - 4, y: cy - 4 },
        end: { x: cx + 4, y: cy + 4 },
        thickness: 1.8,
        color,
      });
      targetPage.drawLine({
        start: { x: cx - 4, y: cy + 4 },
        end: { x: cx + 4, y: cy - 4 },
        thickness: 1.8,
        color,
      });
    }
  };

  // Annotate original answer-sheet pages directly with markings, ticks/crosses, and margin notes
  if (report.annotateAnswerPages !== false && report.questionEvaluations.length > 0) {
    const existingPages = pdfDoc.getPages();
    for (let pageIdx = 0; pageIdx < originalPageCount; pageIdx++) {
      const ansPage = existingPages[pageIdx];
      if (!ansPage) continue;
      const pageNum = pageIdx + 1;
      const pageQuestions = report.questionEvaluations.filter(
        (q) => Math.max(1, Math.min(originalPageCount, Math.floor(q.pageNumber || 1))) === pageNum
      );

      const crop = ansPage.getCropBox();
      const boxX = crop.x;
      const boxY = crop.y;
      const boxW = crop.width;
      const boxH = crop.height;

      // Subtle corner header stamp showing checked status and page score subtotal
      const pageAwarded =
        Math.round(
          pageQuestions.reduce(
            (sum, q) => sum + (q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks),
            0
          ) * 10
        ) / 10;
      const pageMax =
        Math.round(pageQuestions.reduce((sum, q) => sum + q.maxMarks, 0) * 10) / 10;
      const headerLabel = sanitizePdfText(
        pageQuestions.length > 0
          ? `LakVerse Checked | P${pageNum}: ${pageAwarded}/${pageMax}`
          : `LakVerse Checked | P${pageNum}`
      );
      const headerPillW = Math.min(boxW - 24, fontBold.widthOfTextAtSize(headerLabel, 7.6) + 22);
      const headerPillX = boxX + boxW - headerPillW - 12;
      const headerPillY = boxY + boxH - 25;

      ansPage.drawRectangle({
        x: headerPillX,
        y: headerPillY,
        width: headerPillW,
        height: 16,
        color: COLOR_WHITE,
        opacity: 0.94,
        borderColor: COLOR_NAVY,
        borderWidth: 0.75,
        borderOpacity: 0.85,
      });
      ansPage.drawRectangle({
        x: headerPillX,
        y: headerPillY,
        width: 4,
        height: 16,
        color: COLOR_TEAL,
      });
      ansPage.drawText(headerLabel, {
        x: headerPillX + 10,
        y: headerPillY + 5,
        size: 7.6,
        font: fontBold,
        color: COLOR_NAVY,
      });

      if (pageQuestions.length === 0) continue;

      const placedBadgeRanges: { top: number; bottom: number }[] = [];

      pageQuestions.forEach((q, qIdx) => {
        const awarded =
          q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks;
        const isEdited =
          q.teacherFinalMarks !== null && q.teacherFinalMarks !== q.aiSuggestedMarks;
        const symbol: 'check' | 'partial' | 'cross' | 'flag' = q.flaggedForReevaluation
          ? 'flag'
          : awarded >= q.maxMarks
          ? 'check'
          : awarded > 0
          ? 'partial'
          : q.annotation?.markSymbol === 'flag' || q.unclearHandwritingFlag
          ? 'flag'
          : 'cross';

        const accent =
          symbol === 'check'
            ? COLOR_SUCCESS
            : symbol === 'partial'
            ? COLOR_WARN
            : COLOR_ERROR;

        const defaultBandH = Math.max(
          11,
          Math.min(22, Math.floor(72 / pageQuestions.length) - 2)
        );
        const topPct = q.annotation?.topPct ?? 9 + qIdx * (defaultBandH + 3);
        const leftPct = q.annotation?.leftPct ?? 5;
        const widthPct = q.annotation?.widthPct ?? 88;
        const heightPct = q.annotation?.heightPct ?? defaultBandH;

        const rx = Math.max(boxX + 10, boxX + (leftPct / 100) * boxW);
        const rw = Math.max(96, Math.min(boxX + boxW - rx - 10, (widthPct / 100) * boxW));
        const rh = Math.max(32, Math.min(boxH - 44, (heightPct / 100) * boxH));
        const ry = Math.max(boxY + 14, Math.min(boxY + boxH - 34 - rh, boxY + boxH - (topPct / 100) * boxH - rh));

        // Faint translucent answer highlight box
        ansPage.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: accent,
          opacity: 0.045,
          borderColor: accent,
          borderWidth: 1.1,
          borderOpacity: 0.58,
        });

        const scoreLabel = sanitizePdfText(
          `${q.questionNumber}  ${awarded}/${q.maxMarks}${
            q.flaggedForReevaluation ? ' [FLAG]' : isEdited ? ' [TEACHER]' : ''
          }`
        );
        const scoreTextW = fontBold.widthOfTextAtSize(scoreLabel, 8.2);
        const badgeW = Math.min(boxW - 24, Math.max(82, scoreTextW + 30));
        const badgeH = 18;
        const badgeX = Math.max(
          boxX + 10,
          Math.min(boxX + boxW - badgeW - 10, rx + rw - badgeW - 4)
        );

        const rawNote = (q.teacherFeedback || q.annotation?.shortNote || q.reasoning || '').trim();
        const noteLines = rawNote
          ? wrapTextLines(rawNote, fontRegular, 6.9, Math.min(188, Math.max(120, badgeW + 52))).slice(0, 2)
          : [];
        const noteBoxH = noteLines.length > 0 ? noteLines.length * 8.8 + 6 : 0;
        const totalStampH = badgeH + (noteBoxH > 0 ? noteBoxH + 2 : 0);

        let badgeY = Math.min(boxY + boxH - 32 - badgeH, ry + rh - badgeH - 3);
        badgeY = Math.max(boxY + 16 + noteBoxH, badgeY);

        // Collision guard so stacked annotations on the same page remain legible
        for (let guard = 0; guard < 8; guard++) {
          const stampTop = badgeY + badgeH;
          const stampBottom = stampTop - totalStampH;
          const collides = placedBadgeRanges.some(
            (r) => !(stampTop < r.bottom - 3 || stampBottom > r.top + 3)
          );
          if (!collides) break;
          const nextY = badgeY - (totalStampH + 6);
          if (nextY >= boxY + 14 + noteBoxH) {
            badgeY = nextY;
          } else {
            break;
          }
        }
        placedBadgeRanges.push({
          top: badgeY + badgeH,
          bottom: badgeY + badgeH - totalStampH,
        });

        // Score & Pen Mark Stamp Card
        ansPage.drawRectangle({
          x: badgeX,
          y: badgeY,
          width: badgeW,
          height: badgeH,
          color: COLOR_WHITE,
          opacity: 0.96,
          borderColor: accent,
          borderWidth: 1.15,
        });
        ansPage.drawRectangle({
          x: badgeX,
          y: badgeY,
          width: 19,
          height: badgeH,
          color: accent,
          opacity: 0.14,
        });
        drawPenMarkSymbol(ansPage, symbol, badgeX + 9.5, badgeY + badgeH / 2, accent);
        ansPage.drawText(scoreLabel, {
          x: badgeX + 24,
          y: badgeY + 5.5,
          size: 8.2,
          font: fontBold,
          color: accent,
        });

        // Margin Note Callout directly beneath score stamp
        if (noteLines.length > 0) {
          const noteW = Math.min(boxW - 24, Math.max(badgeW, 165));
          const noteX = Math.max(boxX + 10, Math.min(boxX + boxW - noteW - 10, badgeX + badgeW - noteW));
          const noteY = badgeY - noteBoxH - 2;
          ansPage.drawRectangle({
            x: noteX,
            y: noteY,
            width: noteW,
            height: noteBoxH,
            color: COLOR_WHITE,
            opacity: 0.94,
            borderColor: COLOR_BORDER,
            borderWidth: 0.7,
          });
          ansPage.drawRectangle({
            x: noteX,
            y: noteY,
            width: 2.5,
            height: noteBoxH,
            color: accent,
          });
          let ny = noteY + noteBoxH - 8.5;
          for (const line of noteLines) {
            ansPage.drawText(line, {
              x: noteX + 7,
              y: ny,
              size: 6.9,
              font: fontRegular,
              color: COLOR_TEXT,
            });
            ny -= 8.8;
          }
        }
      });
    }
  }

  const PAGE_W = 595.28; // A4 portrait
  const PAGE_H = 841.89;
  const MARGIN_X = 40;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const FOOTER_Y = 26;
  const BOTTOM_LIMIT = 56;

  const totals = computeReportTotals(report.questionEvaluations);
  const reportPages: PDFPage[] = [];

  const createReportPage = (isFirstReportPage: boolean): { page: PDFPage; cursorY: number } => {
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    reportPages.push(page);

    // Crisp white header band so the dark-navy + turquoise LakVerse AI logo renders with full contrast
    const headerH = isFirstReportPage ? 74 : 52;
    page.drawRectangle({
      x: 0,
      y: PAGE_H - headerH,
      width: PAGE_W,
      height: headerH,
      color: COLOR_WHITE,
    });

    // Left: Official LakVerse AI Logo PNG (with crisp vector badge + wordmark fallback)
    if (embeddedLogo) {
      const targetH = isFirstReportPage ? 44 : 30;
      const aspect = embeddedLogo.width / Math.max(1, embeddedLogo.height);
      const targetW = targetH * aspect;
      page.drawImage(embeddedLogo, {
        x: MARGIN_X - 4,
        y: PAGE_H - (headerH + targetH) / 2,
        width: targetW,
        height: targetH,
      });
    } else {
      const badgeSize = isFirstReportPage ? 26 : 19;
      const badgeY = PAGE_H - (headerH + badgeSize) / 2;
      page.drawRectangle({
        x: MARGIN_X,
        y: badgeY,
        width: badgeSize,
        height: badgeSize,
        color: COLOR_NAVY,
      });
      page.drawLine({
        start: { x: MARGIN_X + badgeSize * 0.24, y: badgeY + badgeSize * 0.46 },
        end: { x: MARGIN_X + badgeSize * 0.44, y: badgeY + badgeSize * 0.25 },
        thickness: isFirstReportPage ? 2.4 : 1.8,
        color: COLOR_TEAL,
      });
      page.drawLine({
        start: { x: MARGIN_X + badgeSize * 0.44, y: badgeY + badgeSize * 0.25 },
        end: { x: MARGIN_X + badgeSize * 0.78, y: badgeY + badgeSize * 0.72 },
        thickness: isFirstReportPage ? 2.4 : 1.8,
        color: COLOR_TEAL,
      });

      const textX = MARGIN_X + badgeSize + 8;
      const textY = PAGE_H - (isFirstReportPage ? 41 : 30);
      const fontSize = isFirstReportPage ? 17 : 12.5;
      page.drawText('LakVerse ', {
        x: textX,
        y: textY,
        size: fontSize,
        font: fontBold,
        color: COLOR_NAVY,
      });
      const prefixW = fontBold.widthOfTextAtSize('LakVerse ', fontSize);
      page.drawText('AI', {
        x: textX + prefixW,
        y: textY,
        size: fontSize,
        font: fontBold,
        color: COLOR_TEAL,
      });
    }

    // Right: Report Header Label + Sheet ID + Timestamp
    const reportTitle = isFirstReportPage
      ? 'EXAMINATION EVALUATION REPORT'
      : 'EVALUATION REPORT (CONTINUED)';
    const titleW = fontBold.widthOfTextAtSize(reportTitle, isFirstReportPage ? 10 : 8.5);
    page.drawText(reportTitle, {
      x: PAGE_W - MARGIN_X - titleW,
      y: PAGE_H - (isFirstReportPage ? 26 : 22),
      size: isFirstReportPage ? 10 : 8.5,
      font: fontBold,
      color: COLOR_NAVY,
    });

    const rightTag = sanitizePdfText(`Sheet ID: ${report.evaluationId.toUpperCase()}`);
    const rightTagW = fontRegular.widthOfTextAtSize(rightTag, 8);
    page.drawText(rightTag, {
      x: PAGE_W - MARGIN_X - rightTagW,
      y: PAGE_H - (isFirstReportPage ? 40 : 34),
      size: 8,
      font: fontRegular,
      color: COLOR_MUTED,
    });

    const dateTag = sanitizePdfText(`Generated: ${report.evaluatedAt} | ${report.approvalLabel}`);
    const dateTagW = fontRegular.widthOfTextAtSize(dateTag, 7.5);
    page.drawText(dateTag, {
      x: PAGE_W - MARGIN_X - dateTagW,
      y: PAGE_H - (isFirstReportPage ? 53 : 44),
      size: 7.5,
      font: fontRegular,
      color: COLOR_TEAL,
    });

    // Sleek Deep Navy + Turquoise dual accent bar directly underneath header
    page.drawRectangle({
      x: 0,
      y: PAGE_H - headerH - 3.5,
      width: PAGE_W,
      height: 3.5,
      color: COLOR_NAVY,
    });
    page.drawRectangle({
      x: 0,
      y: PAGE_H - headerH - 6,
      width: PAGE_W,
      height: 2.5,
      color: COLOR_TEAL,
    });

    return { page, cursorY: PAGE_H - headerH - 22 };
  };

  let { page, cursorY } = createReportPage(true);

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < BOTTOM_LIMIT) {
      const next = createReportPage(false);
      page = next.page;
      cursorY = next.cursorY;
    }
  };

  // 1. Metadata & Total Scorecard Panel
  const hasRefDocs = Boolean(report.questionSheetFileName || report.answerKeyFileName);
  const summaryBoxH = hasRefDocs ? 102 : 84;
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - summaryBoxH,
    width: CONTENT_W,
    height: summaryBoxH,
    color: COLOR_SURFACE,
    borderColor: COLOR_BORDER,
    borderWidth: 1,
  });

  const leftColX = MARGIN_X + 14;
  const midColX = MARGIN_X + 198;
  const scoreBoxX = MARGIN_X + CONTENT_W - 148;

  // Left Metadata Column
  page.drawText('INSTITUTION', {
    x: leftColX,
    y: cursorY - 17,
    size: 7.2,
    font: fontBold,
    color: COLOR_MUTED,
  });
  page.drawText(sanitizePdfText(report.institutionName).slice(0, 30) || 'Institution', {
    x: leftColX,
    y: cursorY - 30,
    size: 9.5,
    font: fontBold,
    color: COLOR_NAVY,
  });

  page.drawText('STUDENT', {
    x: leftColX,
    y: cursorY - 49,
    size: 7.2,
    font: fontBold,
    color: COLOR_MUTED,
  });
  const studentDisplay = report.studentCode
    ? `${report.studentName} (${report.studentCode})`
    : report.studentName;
  page.drawText(sanitizePdfText(studentDisplay).slice(0, 32), {
    x: leftColX,
    y: cursorY - 62,
    size: 9,
    font: fontBold,
    color: COLOR_TEXT,
  });

  // Middle Metadata Column
  page.drawText('EXAMINATION', {
    x: midColX,
    y: cursorY - 17,
    size: 7.2,
    font: fontBold,
    color: COLOR_MUTED,
  });
  page.drawText(sanitizePdfText(report.examTitle).slice(0, 28) || 'Examination', {
    x: midColX,
    y: cursorY - 30,
    size: 9.5,
    font: fontBold,
    color: COLOR_TEXT,
  });

  page.drawText('SUBJECT & STATUS', {
    x: midColX,
    y: cursorY - 49,
    size: 7.2,
    font: fontBold,
    color: COLOR_MUTED,
  });
  page.drawText(
    sanitizePdfText(`${report.subjectName || 'General'} | ${report.approvalLabel}`).slice(0, 32),
    {
      x: midColX,
      y: cursorY - 62,
      size: 8.8,
      font: fontRegular,
      color: COLOR_TEXT,
    }
  );

  // Reference Question Sheet & Answer Key row
  if (hasRefDocs) {
    const refParts: string[] = [];
    if (report.questionSheetFileName) {
      refParts.push(`Question Sheet: ${report.questionSheetFileName}`);
    }
    if (report.answerKeyFileName) {
      refParts.push(`Answer Key: ${report.answerKeyFileName}`);
    }
    page.drawLine({
      start: { x: leftColX, y: cursorY - 75 },
      end: { x: scoreBoxX - 12, y: cursorY - 75 },
      thickness: 0.6,
      color: COLOR_BORDER,
    });
    page.drawText(sanitizePdfText(`Evaluated Against: ${refParts.join(' | ')}`).slice(0, 68), {
      x: leftColX,
      y: cursorY - 90,
      size: 7.5,
      font: fontBold,
      color: COLOR_TEAL,
    });
  }

  // Right Total Score Card
  const scoreCardH = summaryBoxH - 18;
  page.drawRectangle({
    x: scoreBoxX,
    y: cursorY - summaryBoxH + 9,
    width: 138,
    height: scoreCardH,
    color: COLOR_NAVY,
  });
  page.drawText('FINAL SCORE', {
    x: scoreBoxX + 12,
    y: cursorY - 23,
    size: 7.2,
    font: fontBold,
    color: COLOR_TEAL,
  });
  page.drawText(`${totals.awarded} / ${totals.maxMarks}`, {
    x: scoreBoxX + 12,
    y: cursorY - 43,
    size: 16,
    font: fontBold,
    color: COLOR_WHITE,
  });
  page.drawText(
    `${totals.percentage.toFixed(1)}% | ${getPerformanceLabel(totals.percentage)}`,
    {
      x: scoreBoxX + 12,
      y: cursorY - 58,
      size: 7.8,
      font: fontBold,
      color: rgb(205 / 255, 215 / 255, 226 / 255),
    }
  );
  page.drawText(`${report.questionEvaluations.length} Question(s) Evaluated`, {
    x: scoreBoxX + 12,
    y: cursorY - (hasRefDocs ? 78 : 70),
    size: 7.2,
    font: fontRegular,
    color: COLOR_TEAL,
  });

  cursorY -= summaryBoxH + 12;

  // 2. Overall Evaluation Summary Box
  if (report.overallSummary && report.overallSummary.trim()) {
    const summaryLines = wrapTextLines(
      report.overallSummary,
      fontRegular,
      8.3,
      CONTENT_W - 24
    ).slice(0, 4);
    const boxH = 22 + summaryLines.length * 11.5;
    ensureSpace(boxH + 10);
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - boxH,
      width: CONTENT_W,
      height: boxH,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 1,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - boxH,
      width: 3,
      height: boxH,
      color: COLOR_TEAL,
    });
    page.drawText('OVERALL PERFORMANCE SUMMARY', {
      x: MARGIN_X + 12,
      y: cursorY - 14,
      size: 7.5,
      font: fontBold,
      color: COLOR_NAVY,
    });
    let sy = cursorY - 26;
    for (const line of summaryLines) {
      page.drawText(line, {
        x: MARGIN_X + 12,
        y: sy,
        size: 8.3,
        font: fontRegular,
        color: COLOR_TEXT,
      });
      sy -= 11.5;
    }
    cursorY -= boxH + 12;
  }

  // 3. Compact Question Score Summary Table
  if (report.questionEvaluations.length > 0) {
    const rowH = 16;
    const tableHeaderH = 18;
    const rowsToShow = report.questionEvaluations.slice(0, 16);
    const tableH = tableHeaderH + rowsToShow.length * rowH;

    ensureSpace(tableH + 26);

    page.drawText('QUESTION SCORE SUMMARY', {
      x: MARGIN_X,
      y: cursorY,
      size: 8.5,
      font: fontBold,
      color: COLOR_NAVY,
    });
    cursorY -= 8;

    // Table header
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - tableHeaderH,
      width: CONTENT_W,
      height: tableHeaderH,
      color: COLOR_NAVY,
    });
    page.drawText('Q #', { x: MARGIN_X + 10, y: cursorY - 12, size: 7.5, font: fontBold, color: COLOR_WHITE });
    page.drawText('TOPIC / PROMPT', { x: MARGIN_X + 58, y: cursorY - 12, size: 7.5, font: fontBold, color: COLOR_WHITE });
    page.drawText('PAGE', { x: MARGIN_X + 340, y: cursorY - 12, size: 7.5, font: fontBold, color: COLOR_WHITE });
    page.drawText('CONF.', { x: MARGIN_X + 382, y: cursorY - 12, size: 7.5, font: fontBold, color: COLOR_WHITE });
    page.drawText('AWARDED', { x: MARGIN_X + 432, y: cursorY - 12, size: 7.5, font: fontBold, color: COLOR_WHITE });

    let ty = cursorY - tableHeaderH;
    rowsToShow.forEach((q, idx) => {
      const score = q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks;
      const ratio = q.maxMarks > 0 ? score / q.maxMarks : 0;
      const scoreCol = ratio >= 0.7 ? COLOR_SUCCESS : ratio >= 0.4 ? COLOR_TEAL : COLOR_WARN;

      page.drawRectangle({
        x: MARGIN_X,
        y: ty - rowH,
        width: CONTENT_W,
        height: rowH,
        color: idx % 2 === 0 ? COLOR_WHITE : COLOR_SURFACE,
        borderColor: COLOR_BORDER,
        borderWidth: 0.5,
      });

      page.drawText(sanitizePdfText(q.questionNumber || `Q${idx + 1}`).slice(0, 8), {
        x: MARGIN_X + 10,
        y: ty - 11,
        size: 7.8,
        font: fontBold,
        color: COLOR_NAVY,
      });
      page.drawText(
        sanitizePdfText(q.questionPrompt || `Question ${idx + 1}`).slice(0, 52),
        {
          x: MARGIN_X + 58,
          y: ty - 11,
          size: 7.6,
          font: fontRegular,
          color: COLOR_TEXT,
        }
      );
      page.drawText(`Pg ${q.pageNumber}`, {
        x: MARGIN_X + 340,
        y: ty - 11,
        size: 7.6,
        font: fontRegular,
        color: COLOR_MUTED,
      });
      page.drawText(`${Math.round((q.confidence ?? 0.9) * 100)}%`, {
        x: MARGIN_X + 382,
        y: ty - 11,
        size: 7.6,
        font: fontRegular,
        color: COLOR_MUTED,
      });
      page.drawText(`${score} / ${q.maxMarks}`, {
        x: MARGIN_X + 432,
        y: ty - 11,
        size: 7.8,
        font: fontBold,
        color: scoreCol,
      });
      ty -= rowH;
    });

    cursorY = ty - 14;
  }

  // 4. Detailed Question-by-Question Evaluation Breakdown
  ensureSpace(34);
  page.drawText('DETAILED QUESTION-BY-QUESTION EVALUATION', {
    x: MARGIN_X,
    y: cursorY,
    size: 9,
    font: fontBold,
    color: COLOR_NAVY,
  });
  page.drawLine({
    start: { x: MARGIN_X, y: cursorY - 5 },
    end: { x: MARGIN_X + CONTENT_W, y: cursorY - 5 },
    thickness: 1,
    color: COLOR_TEAL,
  });
  cursorY -= 14;

  if (report.questionEvaluations.length === 0) {
    ensureSpace(44);
    page.drawText('No individual questions were extracted for this document.', {
      x: MARGIN_X,
      y: cursorY - 12,
      size: 9,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    cursorY -= 32;
  }

  for (const q of report.questionEvaluations) {
    const score = q.teacherFinalMarks !== null ? q.teacherFinalMarks : q.aiSuggestedMarks;
    const promptLines = wrapTextLines(
      q.questionPrompt || `Question ${q.questionNumber}`,
      fontBold,
      8.4,
      CONTENT_W - 150
    ).slice(0, 2);

    const extractedLines = wrapTextLines(
      `Student Answer: ${q.extractedAnswer || 'Not attempted / not detected'}`,
      fontRegular,
      7.9,
      CONTENT_W - 24
    ).slice(0, 3);

    const modelLines = q.modelAnswer?.trim()
      ? wrapTextLines(`Answer Key / Model Solution: ${q.modelAnswer}`, fontRegular, 7.8, CONTENT_W - 24).slice(0, 2)
      : [];

    const criteriaSummary =
      q.criteria && q.criteria.length > 0
        ? `Rubric Breakdown: ${q.criteria
            .map((c) => `${c.label} (${c.awardedMarks}/${c.maxMarks})`)
            .join(' | ')}`
        : '';
    const criteriaLines = criteriaSummary
      ? wrapTextLines(criteriaSummary, fontRegular, 7.7, CONTENT_W - 24).slice(0, 2)
      : [];

    const reasoningText = q.teacherFeedback?.trim()
      ? `Evaluation Remarks: ${q.reasoning} | Teacher Note: ${q.teacherFeedback}`
      : `Evaluation Remarks: ${q.reasoning || 'Evaluated against question paper & answer key.'}`;
    const reasoningLines = wrapTextLines(reasoningText, fontRegular, 7.9, CONTENT_W - 24).slice(0, 3);

    const headerH = Math.max(25, 12 + promptLines.length * 10.5);
    const bodyLinesCount =
      extractedLines.length + modelLines.length + criteriaLines.length + reasoningLines.length;
    const blockH =
      headerH +
      14 +
      bodyLinesCount * 10.8 +
      (criteriaLines.length ? 3 : 0) +
      (modelLines.length ? 2 : 0);

    ensureSpace(blockH + 10);

    // Outer question card
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - blockH,
      width: CONTENT_W,
      height: blockH,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.8,
    });

    // Header strip of question card
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - headerH,
      width: CONTENT_W,
      height: headerH,
      color: COLOR_SURFACE,
    });

    // Question number tag
    const qTag = sanitizePdfText(q.questionNumber || 'Q?');
    page.drawRectangle({
      x: MARGIN_X + 8,
      y: cursorY - 19,
      width: 34,
      height: 14,
      color: COLOR_NAVY,
    });
    page.drawText(qTag.slice(0, 6), {
      x: MARGIN_X + 13,
      y: cursorY - 15,
      size: 8,
      font: fontBold,
      color: COLOR_WHITE,
    });

    // Question prompt lines
    let py = cursorY - 14;
    for (const pl of promptLines) {
      page.drawText(pl, {
        x: MARGIN_X + 50,
        y: py,
        size: 8.4,
        font: fontBold,
        color: COLOR_NAVY,
      });
      py -= 10.5;
    }

    // Right side score & status
    const scoreStr = `${score} / ${q.maxMarks}`;
    const scoreW = fontBold.widthOfTextAtSize(scoreStr, 10);
    const ratio = q.maxMarks > 0 ? score / q.maxMarks : 0;
    const scoreColor = ratio >= 0.7 ? COLOR_SUCCESS : ratio >= 0.4 ? COLOR_TEAL : COLOR_WARN;
    page.drawText(scoreStr, {
      x: MARGIN_X + CONTENT_W - 10 - scoreW,
      y: cursorY - 14,
      size: 10,
      font: fontBold,
      color: scoreColor,
    });

    const statusStr = sanitizePdfText(
      `Pg ${q.pageNumber} | ${Math.round((q.confidence ?? 0.9) * 100)}% OCR${
        q.approved ? ' | Approved' : q.flaggedForReevaluation ? ' | Flagged' : ''
      }`
    );
    const statusW = fontRegular.widthOfTextAtSize(statusStr, 7);
    page.drawText(statusStr, {
      x: MARGIN_X + CONTENT_W - 10 - statusW,
      y: cursorY - 23,
      size: 7,
      font: fontRegular,
      color: COLOR_MUTED,
    });

    // Body lines
    let by = cursorY - headerH - 12;
    for (const line of extractedLines) {
      page.drawText(line, {
        x: MARGIN_X + 12,
        y: by,
        size: 7.9,
        font: fontRegular,
        color: COLOR_TEXT,
      });
      by -= 10.8;
    }
    if (modelLines.length > 0) {
      by -= 2;
      for (const line of modelLines) {
        page.drawText(line, {
          x: MARGIN_X + 12,
          y: by,
          size: 7.8,
          font: fontRegular,
          color: COLOR_NAVY,
        });
        by -= 10.8;
      }
    }
    if (criteriaLines.length > 0) {
      by -= 2;
      for (const line of criteriaLines) {
        page.drawText(line, {
          x: MARGIN_X + 12,
          y: by,
          size: 7.7,
          font: fontBold,
          color: COLOR_TEAL,
        });
        by -= 10.8;
      }
    }
    for (const line of reasoningLines) {
      page.drawText(line, {
        x: MARGIN_X + 12,
        y: by,
        size: 7.9,
        font: fontRegular,
        color: COLOR_MUTED,
      });
      by -= 10.8;
    }

    cursorY -= blockH + 8;
  }

  // Stamp crisp footers on all appended report pages
  const totalPages = pdfDoc.getPageCount();
  reportPages.forEach((rPage, idx) => {
    const pageNum = originalPageCount + idx + 1;
    rPage.drawLine({
      start: { x: MARGIN_X, y: FOOTER_Y + 14 },
      end: { x: MARGIN_X + CONTENT_W, y: FOOTER_Y + 14 },
      thickness: 0.6,
      color: COLOR_BORDER,
    });
    const footerLeft = sanitizePdfText(
      `LakVerse AI | Official Answer-Sheet Evaluation Report${
        report.aiModelUsed ? ` | Model: ${report.aiModelUsed}` : ''
      }`
    );
    rPage.drawText(footerLeft, {
      x: MARGIN_X,
      y: FOOTER_Y,
      size: 7.5,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    const footerRight = `Report Page ${idx + 1} of ${reportPages.length} (PDF Page ${pageNum}/${totalPages})`;
    const frW = fontRegular.widthOfTextAtSize(footerRight, 7.5);
    rPage.drawText(footerRight, {
      x: PAGE_W - MARGIN_X - frW,
      y: FOOTER_Y,
      size: 7.5,
      font: fontRegular,
      color: COLOR_MUTED,
    });
  });

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    originalPageCount,
    reportPagesAdded: reportPages.length,
    totalPages,
  };
}
