import { Student } from '../types';

export interface NormalizedClassInfo {
  raw: string;
  standardizedClass: string; // e.g. "S3/1", "S4/1"
  standardizedGrade: string; // e.g. "S3", "S4"
  gradeNum: number | null; // 1, 2, 3, 4, 5, 6
  sectionNum: number | null; // 1, 2, 3, 4, 5, 6
  section: string | null; // "1", "2", etc.
  isAmbiguous: boolean;
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

const ARABIC_WORD_GRADES: Record<string, number> = {
  'اولى': 1, 'أولى': 1, 'الاول': 1, 'الأول': 1,
  'تانية': 2, 'ثانية': 2, 'الثاني': 2,
  'تالتة': 3, 'ثالثة': 3, 'الثالث': 3,
  'رابعة': 4, 'رابعه': 4, 'الرابع': 4,
  'خامسة': 5, 'خامسه': 5, 'الخامس': 5,
  'سادسة': 6, 'سادسه': 6, 'السادس': 6,
};

const LETTER_TO_SECTION: Record<string, number> = {
  'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6,
  'أ': 1, 'ا': 1, 'ب': 2, 'ج': 3, 'د': 4, 'ه': 5, 'و': 6,
};

/**
 * Smart Class Normalizer:
 * Accurately normalizes heterogeneous class formats into unified standard groups:
 * - "S3 / 1", "S3/1", "S3 1", "S3A", "3A", "3/1", "3 / 1" => "S3/1" (Grade S3)
 * - "4A", "4/1", "A/4", "٤/١" => "S4/1" (Grade S4)
 * - "5A", "5/1", "٥/١" => "S5/1" (Grade S5)
 * - "5B", "5/2" => "S5/2" (Grade S5)
 * - Preserves original records; ambiguous freeform text is safely isolated.
 */
export function normalizeClassroom(rawInput: string | undefined | null): NormalizedClassInfo {
  const original = (rawInput || '').trim();
  if (!original) {
    return {
      raw: '',
      standardizedClass: 'Unassigned',
      standardizedGrade: 'Unknown',
      gradeNum: null,
      sectionNum: null,
      section: null,
      isAmbiguous: true,
    };
  }

  // Convert Eastern Arabic numerals to standard digits
  let text = original;
  for (const [ar, en] of Object.entries(ARABIC_DIGITS)) {
    text = text.replaceAll(ar, en);
  }

  // Remove common surrounding noise (e.g. "Class", "Grade", "فصل", "صف", etc.)
  const clean = text
    .replace(/^(grade|class|sec|senior|stage|secondary|prep|primary|ثانوي|إعدادي|ابتدائي|فصل|صف|الصف|مرحلة)\s*/i, '')
    .trim();

  // 1. Check Arabic verbal grade expressions, e.g. "رابعه ابتدائي", "الصف الثالث / 1"
  for (const [word, gNum] of Object.entries(ARABIC_WORD_GRADES)) {
    if (text.includes(word)) {
      const secMatch = text.match(/[\/\-_\s]\s*([1-9]|1[0-2]|[A-Fa-f])/);
      let secNum: number | null = null;
      let secStr: string | null = null;
      if (secMatch) {
        const raw = secMatch[1].toUpperCase();
        if (/^\d+$/.test(raw)) {
          secNum = parseInt(raw, 10);
          secStr = String(secNum);
        } else if (LETTER_TO_SECTION[raw]) {
          secNum = LETTER_TO_SECTION[raw];
          secStr = String(secNum);
        }
      }
      return {
        raw: original,
        standardizedClass: secStr ? `S${gNum}/${secStr}` : `S${gNum}`,
        standardizedGrade: `S${gNum}`,
        gradeNum: gNum,
        sectionNum: secNum,
        section: secStr,
        isAmbiguous: false,
      };
    }
  }

  // 2. Check Inverted format: 'A/4' or 'A 4' -> Section A (1), Grade 4 => S4/1
  const invertedMatch = clean.match(/^([A-Fa-fأابجد])\s*[\/\-_\s]\s*([1-9])$/);
  if (invertedMatch) {
    const letter = invertedMatch[1].toUpperCase();
    const gNum = parseInt(invertedMatch[2], 10);
    const secNum = LETTER_TO_SECTION[letter] || 1;
    return {
      raw: original,
      standardizedClass: `S${gNum}/${secNum}`,
      standardizedGrade: `S${gNum}`,
      gradeNum: gNum,
      sectionNum: secNum,
      section: String(secNum),
      isAmbiguous: false,
    };
  }

  // 3. Match Standard Formats:
  // - S3 / 1, S3/1, S3 1, S3A, 3A, 3/1, 3 / 1
  // - 4A, 4/1, 5A, 5/1, 5B, 6/4, 6A, 6B
  const standardPattern = /^(?:[Ss]|sec|senior)?\s*([1-9]|1[0-2])\s*(?:[\/\-_\.]|\s+)?\s*([A-Za-zأ-ي]|[1-9]|1[0-9])?$/i;
  const match = clean.match(standardPattern);

  if (match) {
    const gNum = parseInt(match[1], 10);
    const rawSec = match[2]?.trim();

    if (!rawSec) {
      // Just a grade number like "4", "6", "S3"
      return {
        raw: original,
        standardizedClass: `S${gNum}`,
        standardizedGrade: `S${gNum}`,
        gradeNum: gNum,
        sectionNum: null,
        section: null,
        isAmbiguous: false,
      };
    }

    let secNum: number | null = null;
    let secStr = rawSec;

    if (/^\d+$/.test(rawSec)) {
      secNum = parseInt(rawSec, 10);
      secStr = String(secNum);
    } else {
      const upper = rawSec.toUpperCase();
      if (LETTER_TO_SECTION[upper]) {
        secNum = LETTER_TO_SECTION[upper];
        secStr = String(secNum);
      }
    }

    return {
      raw: original,
      standardizedClass: `S${gNum}/${secStr}`,
      standardizedGrade: `S${gNum}`,
      gradeNum: gNum,
      sectionNum: secNum,
      section: secStr,
      isAmbiguous: false,
    };
  }

  // 4. Ambiguous or unstructured format: Keep safely isolated without merging incorrectly
  return {
    raw: original,
    standardizedClass: original,
    standardizedGrade: 'Other',
    gradeNum: null,
    sectionNum: null,
    section: null,
    isAmbiguous: true,
  };
}

/**
 * Natural sorting comparator:
 * 1. Grade number first in ascending order: S1, S2, S3, S4, S5, S6...
 * 2. Then section number or letter in ascending order: S3/1, S3/2, S3/3, S3/A, S3/B...
 * 3. Never places S2 before S3 or mixes sections.
 */
export function compareClasses(a: NormalizedClassInfo, b: NormalizedClassInfo): number {
  if (a.gradeNum !== b.gradeNum) {
    if (a.gradeNum === null) return 1;
    if (b.gradeNum === null) return -1;
    return a.gradeNum - b.gradeNum;
  }

  // Same grade: general grade without section comes first (e.g. S3 before S3/1)
  if (a.sectionNum === null && b.sectionNum !== null) return -1;
  if (a.sectionNum !== null && b.sectionNum === null) return 1;

  if (a.sectionNum !== null && b.sectionNum !== null) {
    if (a.sectionNum !== b.sectionNum) {
      return a.sectionNum - b.sectionNum;
    }
  }

  return (a.standardizedClass || '').localeCompare(b.standardizedClass || '', undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * Extracts all unique standardized grades from students, sorted in ascending natural order.
 */
export function extractUniqueGrades(
  students: Student[],
  lang: 'ar' | 'en' = 'en'
): { grade: string; label: string; count: number }[] {
  const gradeMap = new Map<string, { grade: string; gradeNum: number | null; count: number }>();

  students.forEach((s) => {
    const info = normalizeClassroom(s.classroom);
    const g = info.standardizedGrade;
    const existing = gradeMap.get(g);
    if (existing) {
      existing.count += 1;
    } else {
      gradeMap.set(g, { grade: g, gradeNum: info.gradeNum, count: 1 });
    }
  });

  return Array.from(gradeMap.values())
    .sort((a, b) => {
      if (a.gradeNum !== b.gradeNum) {
        if (a.gradeNum === null) return 1;
        if (b.gradeNum === null) return -1;
        return a.gradeNum - b.gradeNum;
      }
      return a.grade.localeCompare(b.grade);
    })
    .map((item) => {
      let label = item.grade;
      if (lang === 'ar') {
        if (item.grade === 'Unknown') label = 'غير محدد';
        else if (item.grade === 'Other') label = 'أخرى';
        else if (item.grade.startsWith('S')) label = `الصف ${item.grade.slice(1)}`;
        else label = item.grade.replace(/[A-Za-z]+/g, '').trim() || 'أخرى';
      } else {
        if (item.grade === 'Unknown') label = 'Unassigned';
        else if (item.grade === 'Other') label = 'Other';
        else if (item.grade.startsWith('S')) label = `${item.grade} (Grade ${item.grade.slice(1)})`;
        else label = item.grade.replace(/[\u0600-\u06FF]+/g, '').trim() || 'Other';
      }
      return {
        grade: item.grade,
        label,
        count: item.count,
      };
    });
}

/**
 * Extracts all unique standardized classes from students (optionally restricted to a selected grade),
 * sorted strictly by Grade number ascending, then Section number ascending.
 */
export function extractUniqueClasses(
  students: Student[],
  filterGrade?: string,
  lang: 'ar' | 'en' = 'en'
): { standardizedClass: string; label: string; grade: string; count: number }[] {
  const classMap = new Map<string, { info: NormalizedClassInfo; count: number }>();

  students.forEach((s) => {
    const info = normalizeClassroom(s.classroom);
    if (filterGrade && filterGrade !== 'ALL' && info.standardizedGrade !== filterGrade) {
      return;
    }

    const key = info.standardizedClass;
    const existing = classMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      classMap.set(key, { info, count: 1 });
    }
  });

  return Array.from(classMap.values())
    .sort((a, b) => compareClasses(a.info, b.info))
    .map((item) => {
      const std = item.info.standardizedClass;
      let label = std;
      if (lang === 'ar') {
        if (std === 'Unassigned') label = 'غير محدد';
        else {
          const m = std.match(/^S(\d+)(?:\/(\d+))?$/);
          if (m) {
            label = m[2] ? `${m[1]}/${m[2]}` : `الصف ${m[1]}`;
          } else {
            label = std.replace(/[A-Za-z]+/g, '').trim() || 'فصل خاص';
          }
        }
      } else {
        if (std === 'Unassigned') label = 'Unassigned';
        else label = std.replace(/[\u0600-\u06FF]+/g, '').trim() || 'Custom Class';
      }

      return {
        standardizedClass: item.info.standardizedClass,
        label,
        grade: item.info.standardizedGrade,
        count: item.count,
      };
    });
}

/**
 * Determines whether a student matches the selected grade filter.
 */
export function matchesGradeFilter(student: Student, selectedGrade: string): boolean {
  if (!selectedGrade || selectedGrade === 'ALL') return true;
  const info = normalizeClassroom(student.classroom);
  return info.standardizedGrade === selectedGrade;
}

/**
 * Determines whether a student matches the selected standardized class filter.
 */
export function matchesClassFilter(student: Student, selectedClass: string): boolean {
  if (!selectedClass || selectedClass === 'ALL') return true;
  const info = normalizeClassroom(student.classroom);
  return info.standardizedClass === selectedClass;
}
