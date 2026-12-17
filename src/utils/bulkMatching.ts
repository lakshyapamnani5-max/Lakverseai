import type { Student } from '../types/domain';

export interface MatchedStudentDraft {
  studentId: string; // Student.id or 'MANUAL'
  manualStudentName: string;
  manualStudentCode: string;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toTitleCase(raw: string): string {
  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Derives a clean student name / roll code from an uploaded PDF filename and
 * attempts to match it against enrolled institutional students.
 */
export function matchPdfFileToStudent(
  fileName: string,
  students: Student[],
  fallbackIndex = 1
): MatchedStudentDraft {
  const base = fileName.replace(/\.pdf$/i, '').trim();
  const normBase = normalizeToken(base);

  if (normBase && students.length > 0) {
    // 1. Exact or substring match against studentCode (e.g. XII-A-014)
    const byCode = students.find((st) => {
      const normCode = normalizeToken(st.studentCode);
      return normCode.length >= 3 && normBase.includes(normCode);
    });
    if (byCode) {
      return {
        studentId: byCode.id,
        manualStudentName: byCode.name,
        manualStudentCode: byCode.studentCode,
      };
    }

    // 2. Match against full student name tokens
    const byName = students.find((st) => {
      const normName = normalizeToken(st.name);
      if (normName.length >= 4 && normBase.includes(normName)) return true;
      const parts = st.name
        .toLowerCase()
        .split(/\s+/)
        .filter((p) => p.length >= 3);
      return (
        parts.length >= 2 &&
        parts.every((p) => normBase.includes(normalizeToken(p)))
      );
    });
    if (byName) {
      return {
        studentId: byName.id,
        manualStudentName: byName.name,
        manualStudentCode: byName.studentCode,
      };
    }
  }

  // 3. Fallback: derive clean manual student name & code from filename
  const segments = base
    .split(/[_\-|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let derivedCode = '';
  const nameSegments: string[] = [];

  for (const seg of segments) {
    if (!derivedCode && /\d/.test(seg) && seg.length <= 18) {
      derivedCode = seg.toUpperCase();
    } else if (!/^(answer|sheet|script|scan|pdf|exam|paper|page|copy)$/i.test(seg)) {
      nameSegments.push(seg);
    }
  }

  const cleanedName = toTitleCase(nameSegments.join(' ').replace(/\s+/g, ' ').trim());
  return {
    studentId: 'MANUAL',
    manualStudentName: cleanedName || `Student ${fallbackIndex}`,
    manualStudentCode:
      derivedCode || `STU-${String(fallbackIndex).padStart(3, '0')}`,
  };
}
