import { AttendanceStatus, EducationalStage, Language, SubjectItem } from '../types';
import { normalizeClassroom } from './classNormalizer';

const AR_TO_EN_EXACT: Record<string, string> = {
  'يوم الشرح التقني': 'techvibe',
  'techvibe': 'techvibe',
  'التوعية بالأمان الرقمي': 'Digital Safety Awareness',
  'خطر التكنولوجيا والذكاء الاصطناعي': 'Technology & AI Risks',
  'مهارات العروض التقديمية': 'Presentation Skills',
  'مكونات الكمبيوتر (داخل الكمبيوتر)': 'Computer Components (Inside the PC)',
  'كن آمناً في عالم الإنترنت.': 'Stay safe in the online world.',
  'افهم التحديات وكن مستعداً.': 'Understand the challenges and be prepared.',
  'قدم أفكارك بثقة.': 'Present your ideas with confidence.',
  'اكتشف عالم الكمبيوتر من الداخل.': 'Discover the world inside the computer.',
  'استراحة قصيرة': 'Short Break',
  'استراحة للجميع': 'Break for All Groups',
  'استراحة وتجديد النشاط': 'Recharge and light refreshments break',
  'البرمجة': 'Programming',
  'التصميم الجرافيكي': 'Graphic Design',
  'الروبوتيكس': 'Robotics',
  'الذكاء الاصطناعي التفاعلي': 'Interactive Artificial Intelligence',
  'تعلم .. اكتشف .. طور مهاراتك': 'Learn, Discover, Develop Your Skills',
  'فريق HACKTIVATORS': 'Organizing Team',
  'فريق هاكتيفيتورز': 'Organizing Team',
  'فريق التنظيم': 'Organizing Team',
  'اليوم الأول': 'Day 1',
  'اليوم الثاني': 'Day 2',
  'السبت': 'Saturday',
  'الأحد': 'Sunday',
  'الإثنين': 'Monday',
  'الاثنين': 'Monday',
  'الثلاثاء': 'Tuesday',
  'الأربعاء': 'Wednesday',
  'الخميس': 'Thursday',
  'الجمعة': 'Friday',
};

const EN_TO_AR_EXACT: Record<string, string> = {
  'hacktivators': 'هاكتيفيتورز',
  'techvibe': 'techvibe',
  'technical explanation day': 'techvibe',
  'digital safety awareness': 'التوعية بالأمان الرقمي',
  'technology & ai risks': 'خطر التكنولوجيا والذكاء الاصطناعي',
  'presentation skills': 'مهارات العروض التقديمية',
  'computer components (inside the pc)': 'مكونات الكمبيوتر (داخل الكمبيوتر)',
  'stay safe in the online world.': 'كن آمناً في عالم الإنترنت.',
  'understand the challenges and be prepared.': 'افهم التحديات وكن مستعداً.',
  'present your ideas with confidence.': 'قدم أفكارك بثقة.',
  'discover the world inside the computer.': 'اكتشف عالم الكمبيوتر من الداخل.',
  'hacktivators team': 'فريق Hacktivators',
  'organizing team': 'فريق التنظيم',
  'event team': 'فريق التنظيم',
  'hacktivators tech team': 'الفريق التقني',
  'hacktivators creative team': 'الفريق الإبداعي',
  'hacktivators hardware team': 'فريق الأجهزة',
  'hacktivators ai mentors': 'مرشدو الذكاء الاصطناعي',
  'break': 'استراحة',
  'short break': 'استراحة قصيرة',
  'day 1': 'اليوم الأول',
  'day 2': 'اليوم الثاني',
  'saturday': 'السبت',
  'sunday': 'الأحد',
  'monday': 'الإثنين',
  'tuesday': 'الثلاثاء',
  'wednesday': 'الأربعاء',
  'thursday': 'الخميس',
  'friday': 'الجمعة',
  'admin manual': 'إدخال يدوي من الإدارة',
  'admin edit': 'تعديل الإدارة',
  'admin scanner': 'الماسح الإداري',
  'qr scanner': 'ماسح الرمز',
  'admin': 'الإدارة',
};

const GROUP_LETTER_AR: Record<string, string> = {
  A: 'أ',
  B: 'ب',
  C: 'ج',
  D: 'د',
  E: 'هـ',
  F: 'و',
  G: 'ز',
  H: 'ح',
  I: 'ط',
  J: 'ي',
  K: 'ك',
  L: 'ل',
  M: 'م',
  N: 'ن',
};

/**
 * Strips any characters from the disallowed script to guarantee 100% strict
 * language isolation when dynamic database text contains mixed scripts.
 */
export function enforceStrictScript(text: string, lang: Language): string {
  const input = (text || '').trim();
  if (!input) return '';

  if (lang === 'en') {
    const cleaned = input
      .replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, ' ')
      .replace(/[،؛؟]/g, ',')
      .replace(/\s*([·|/\-—])\s*(?=[·|/\-—]|$)/g, '')
      .replace(/^[·|/\-—\s]+|[·|/\-—\s]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned;
  }

  // Arabic mode: preserve exact brand tokens ('techvibe', 'Hacktivators', 'TEKVORY Academy')
  let output = input
    .replace(/\btechvibe\b/gi, '\uE001')
    .replace(/\bHacktivators\b/gi, '\uE002')
    .replace(/\bTEKVORY\b/gi, '\uE003')
    .replace(/\bAcademy\b/gi, '\uE004')
    .replace(/\bGroup\b/gi, 'المجموعة')
    .replace(/\bBreak\b/gi, 'استراحة')
    .replace(/\bDay\s*(\d+)\b/gi, 'اليوم $1');

  output = output
    .replace(/[A-Za-z]+/g, ' ')
    .replace(/\uE001/g, 'techvibe')
    .replace(/\uE002/g, 'Hacktivators')
    .replace(/\uE003/g, 'TEKVORY')
    .replace(/\uE004/g, 'Academy')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/^[·|/\-—:\s]+|[·|/\-—:\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return output;
}

export function localizeGroupLetter(rawGroup: string, lang: Language): string {
  const clean = (rawGroup || '').trim().replace(/^(group|مجموعة|المجموعة)\s+/i, '').trim();
  const upper = clean.toUpperCase();
  if (lang === 'ar') {
    if (GROUP_LETTER_AR[upper]) return GROUP_LETTER_AR[upper];
    if (/^G(\d+)$/i.test(clean)) {
      return clean.replace(/^G/i, '');
    }
    return enforceStrictScript(clean, 'ar') || clean;
  }
  return clean;
}

export function localizeSubjectTitle(subj: Pick<SubjectItem, 'name' | 'nameEn'>, lang: Language): string {
  const rawName = (subj.name || '').trim();
  const rawNameEn = (subj.nameEn || '').trim();
  if (lang === 'en') {
    if (rawNameEn) {
      return enforceStrictScript(rawNameEn, 'en') || rawNameEn;
    }
    const mapped = AR_TO_EN_EXACT[rawName];
    if (mapped) return mapped;
    return enforceStrictScript(rawName, 'en') || rawName || 'Technical Workshop';
  }
  const exact = EN_TO_AR_EXACT[rawName.toLowerCase()];
  if (exact) return exact;
  return enforceStrictScript(rawName, 'ar') || rawName || rawNameEn || 'ورشة تقنية';
}

export function localizeSubjectDescription(
  subj: Pick<SubjectItem, 'description' | 'descriptionEn'>,
  lang: Language
): string {
  const rawDesc = (subj.description || '').trim();
  const rawDescEn = (subj.descriptionEn || '').trim();
  if (lang === 'en') {
    if (rawDescEn) {
      return enforceStrictScript(rawDescEn, 'en') || rawDescEn;
    }
    const mapped = AR_TO_EN_EXACT[rawDesc];
    if (mapped) return mapped;
    return enforceStrictScript(rawDesc, 'en') || rawDesc || 'Hands-on interactive technical track.';
  }
  const exact = EN_TO_AR_EXACT[rawDesc.toLowerCase()];
  if (exact) return exact;
  return enforceStrictScript(rawDesc, 'ar') || rawDesc || rawDescEn || 'مسار تطبيقي تفاعلي للطلاب.';
}

export function localizeScheduleSubject(rawSubject: string, lang: Language, isBreak?: boolean): string {
  const trimmed = (rawSubject || '').trim();
  if (!trimmed) return lang === 'ar' ? 'ورشة عمل' : 'Workshop Session';

  if (lang === 'en') {
    if (AR_TO_EN_EXACT[trimmed]) return AR_TO_EN_EXACT[trimmed];
    if (isBreak) return 'Break (All Groups)';
    // Extract English part from bilingual strings like "البرمجة (Programming)"
    const parenMatch = trimmed.match(/\(([A-Za-z0-9\s&/+\-]+)\)/);
    if (parenMatch) return parenMatch[1].trim();
    return enforceStrictScript(trimmed, 'en') || trimmed;
  }

  const lower = trimmed.toLowerCase();
  if (EN_TO_AR_EXACT[lower]) return EN_TO_AR_EXACT[lower];
  if (isBreak) return 'استراحة للجميع';
  return enforceStrictScript(trimmed, 'ar') || trimmed;
}

export function localizeScheduleDay(rawDay: string, lang: Language): string {
  const trimmed = (rawDay || '').trim();
  if (!trimmed) return 'techvibe';
  if (
    trimmed === 'يوم الشرح التقني' ||
    trimmed.toLowerCase() === 'technical explanation day' ||
    trimmed.toLowerCase() === 'techvibe'
  ) {
    return 'techvibe';
  }

  if (lang === 'en') {
    if (AR_TO_EN_EXACT[trimmed]) return AR_TO_EN_EXACT[trimmed];
    // Handle bilingual "اليوم الأول / Day 1"
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/').map((p) => enforceStrictScript(p, 'en')).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
    return enforceStrictScript(trimmed, 'en') || 'techvibe';
  }

  const lower = trimmed.toLowerCase();
  if (EN_TO_AR_EXACT[lower]) return EN_TO_AR_EXACT[lower];
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/').map((p) => enforceStrictScript(p, 'ar')).filter(Boolean);
    if (parts.length > 0) return parts[0];
  }
  return enforceStrictScript(trimmed, 'ar') || 'techvibe';
}

export function localizeInstructorName(rawInstructor: string | undefined, lang: Language): string {
  const trimmed = (rawInstructor || '').trim();
  if (!trimmed || trimmed === '-') return '';

  const lower = trimmed.toLowerCase();
  if (lang === 'en') {
    if (trimmed === 'فريق HACKTIVATORS' || trimmed === 'فريق هاكتيفيتورز' || lower === 'hacktivators team') {
      return 'HACKTIVATORS Team';
    }
    if (trimmed === 'فريق التنظيم' || lower === 'event team' || lower === 'organizing team') {
      return 'Organizing Team';
    }
    return AR_TO_EN_EXACT[trimmed] || trimmed;
  }

  if (lower === 'hacktivators team' || trimmed === 'فريق HACKTIVATORS') {
    return 'فريق HACKTIVATORS';
  }
  if (EN_TO_AR_EXACT[lower]) return EN_TO_AR_EXACT[lower];
  return trimmed;
}

export function localizeSessionNotes(rawNotes: string | undefined, lang: Language): string {
  const trimmed = (rawNotes || '').trim();
  if (!trimmed) return '';

  if (lang === 'en') {
    const workshopMatch = trimmed.match(/الورشة\s*(\d+)/);
    if (workshopMatch) {
      return `Workshop ${workshopMatch[1]} · Learn, Discover, Develop Your Skills`;
    }
    const mapped = AR_TO_EN_EXACT[trimmed];
    if (mapped) return mapped;
    return enforceStrictScript(trimmed, 'en') || 'techvibe Workshop Session';
  }

  const workshopEn = trimmed.match(/Workshop\s*(\d+)/i);
  if (workshopEn) {
    return `الورشة ${workshopEn[1]} · تعلم .. اكتشف .. طور مهاراتك`;
  }
  return enforceStrictScript(trimmed, 'ar');
}

export function localizeGroupDescription(rawDesc: string | undefined, groupId: string, lang: Language): string {
  const trimmed = (rawDesc || '').trim();
  if (!trimmed) return '';
  if (lang === 'en') {
    const m = trimmed.match(/المجموعة\s+([A-Za-z0-9]+)/);
    if (m) return `Group ${m[1]}`;
    return enforceStrictScript(trimmed, 'en') || `Group ${groupId}`;
  }
  return trimmed.replace(/\b([A-F])\b/g, (ch) => GROUP_LETTER_AR[ch] || ch);
}

export function localizeStage(stage: EducationalStage | string, lang: Language): string {
  if (lang === 'ar') {
    if (stage === 'primary') return 'ابتدائي';
    if (stage === 'preparatory') return 'إعدادي';
    if (stage === 'secondary') return 'ثانوي';
    return enforceStrictScript(stage, 'ar') || 'غير محدد';
  }
  if (stage === 'primary') return 'Primary';
  if (stage === 'preparatory') return 'Preparatory';
  if (stage === 'secondary') return 'Secondary';
  return enforceStrictScript(stage, 'en') || 'Unspecified';
}

export function localizeAttendanceStatus(status: AttendanceStatus, lang: Language): string {
  if (lang === 'ar') {
    if (status === 'present') return 'حاضر';
    if (status === 'absent') return 'غائب';
    return 'لم يتم تسجيل الحضور';
  }
  if (status === 'present') return 'Present';
  if (status === 'absent') return 'Absent';
  return 'Not Yet Checked In';
}

/**
 * Formats student IDs without Latin letters when Arabic mode is selected
 * (e.g. "HV-2026-1042" -> "2026-1042") while preserving full code in English mode.
 */
export function formatStudentIdForDisplay(studentId: string, lang: Language): string {
  const clean = (studentId || '').trim();
  if (lang === 'ar') {
    return clean.replace(/^[A-Za-z]+-?/i, '').replace(/[A-Za-z]/g, '');
  }
  return clean;
}

export function localizeGradeLabel(standardizedGrade: string, lang: Language): string {
  if (lang === 'en') {
    if (standardizedGrade === 'Unknown') return 'Unassigned';
    if (standardizedGrade === 'Other') return 'Other';
    if (standardizedGrade.startsWith('S')) {
      return `${standardizedGrade} (Grade ${standardizedGrade.slice(1)})`;
    }
    return enforceStrictScript(standardizedGrade, 'en') || 'Other';
  }
  if (standardizedGrade === 'Unknown' || standardizedGrade === 'Unassigned') return 'غير محدد';
  if (standardizedGrade === 'Other') return 'أخرى';
  if (standardizedGrade.startsWith('S')) {
    return `الصف ${standardizedGrade.slice(1)}`;
  }
  return enforceStrictScript(standardizedGrade, 'ar') || 'أخرى';
}

export function localizeStandardClassLabel(rawOrStdClass: string, lang: Language): string {
  const info = normalizeClassroom(rawOrStdClass);
  const std = info.standardizedClass;

  if (lang === 'en') {
    if (std === 'Unassigned') return 'Unassigned';
    const cleaned = enforceStrictScript(std, 'en');
    return cleaned || 'Custom Class';
  }

  if (std === 'Unassigned') return 'غير محدد';
  const secMatch = std.match(/^S(\d+)(?:\/(\d+))?$/);
  if (secMatch) {
    return secMatch[2] ? `${secMatch[1]}/${secMatch[2]}` : `الصف ${secMatch[1]}`;
  }
  const stripped = enforceStrictScript(std, 'ar');
  return stripped || 'فصل خاص';
}

export function localizeRawClassroomDisplay(rawClass: string, lang: Language): string {
  if (lang === 'en') {
    const info = normalizeClassroom(rawClass);
    const cleaned = enforceStrictScript(rawClass, 'en');
    return cleaned || info.standardizedClass;
  }
  const stripped = enforceStrictScript(rawClass, 'ar');
  if (stripped) return stripped;
  const info = normalizeClassroom(rawClass);
  return localizeStandardClassLabel(info.standardizedClass, 'ar');
}

export function localizeColorName(color: string, lang: Language): string {
  if (lang === 'en') return color;
  const map: Record<string, string> = {
    amber: 'كهرماني',
    purple: 'بنفسجي',
    emerald: 'زمردي',
    cyan: 'سماوي',
    rose: 'وردي',
    blue: 'أزرق',
    indigo: 'نيلي',
    teal: 'فيروزي',
  };
  return map[color] || 'سماوي';
}

export function localizeRecordedBy(raw: string | undefined, lang: Language): string {
  const clean = (raw || '').trim();
  if (!clean) return '-';
  if (lang === 'en') {
    return enforceStrictScript(clean, 'en') || 'Admin';
  }
  const lower = clean.toLowerCase();
  if (EN_TO_AR_EXACT[lower]) return EN_TO_AR_EXACT[lower];
  return enforceStrictScript(clean, 'ar') || 'الإدارة';
}
