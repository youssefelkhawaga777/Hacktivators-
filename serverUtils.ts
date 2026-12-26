export const CAIRO_TIMEZONE = 'Africa/Cairo';

export const CANONICAL_GRADES: ReadonlyArray<{
  code: string;
  stage: 'primary' | 'preparatory' | 'secondary';
  labelEn: string;
  labelAr: string;
}> = [
  { code: 'P1', stage: 'primary', labelEn: 'Primary 1', labelAr: 'الأول الابتدائي' },
  { code: 'P2', stage: 'primary', labelEn: 'Primary 2', labelAr: 'الثاني الابتدائي' },
  { code: 'P3', stage: 'primary', labelEn: 'Primary 3', labelAr: 'الثالث الابتدائي' },
  { code: 'P4', stage: 'primary', labelEn: 'Primary 4', labelAr: 'الرابع الابتدائي' },
  { code: 'P5', stage: 'primary', labelEn: 'Primary 5', labelAr: 'الخامس الابتدائي' },
  { code: 'P6', stage: 'primary', labelEn: 'Primary 6', labelAr: 'السادس الابتدائي' },
  { code: 'M1', stage: 'preparatory', labelEn: 'Preparatory 1', labelAr: 'الأول الإعدادي' },
  { code: 'M2', stage: 'preparatory', labelEn: 'Preparatory 2', labelAr: 'الثاني الإعدادي' },
  { code: 'M3', stage: 'preparatory', labelEn: 'Preparatory 3', labelAr: 'الثالث الإعدادي' },
  { code: 'S1', stage: 'secondary', labelEn: 'Secondary 1', labelAr: 'الأول الثانوي' },
  { code: 'S2', stage: 'secondary', labelEn: 'Secondary 2', labelAr: 'الثاني الثانوي' },
  { code: 'S3', stage: 'secondary', labelEn: 'Secondary 3', labelAr: 'الثالث الثانوي' },
];

export const VALID_GRADE_CODES = new Set(CANONICAL_GRADES.map((g) => g.code));

export function getStageForGrade(gradeCode: string): 'primary' | 'preparatory' | 'secondary' | null {
  const found = CANONICAL_GRADES.find((g) => g.code === String(gradeCode || '').trim().toUpperCase());
  return found ? found.stage : null;
}

/**
 * Converts a wall-clock date ("YYYY-MM-DD") and time ("HH:MM") in Africa/Cairo
 * to an exact UTC epoch timestamp in milliseconds, respecting Egypt DST shifts.
 */
export function zonedDateTimeToUtcMs(
  dateStr: string,
  timeHHMM: string = '00:00',
  timeZone: string = CAIRO_TIMEZONE
): number {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  const tMatch = /^(\d{1,2}):(\d{2})$/.exec((timeHHMM || '').trim());
  const now = new Date();
  const year = dMatch ? Number(dMatch[1]) : now.getUTCFullYear();
  const month = dMatch ? Number(dMatch[2]) : now.getUTCMonth() + 1;
  const day = dMatch ? Number(dMatch[3]) : now.getUTCDate();
  const hour = tMatch ? Math.min(23, Math.max(0, Number(tMatch[1]))) : 0;
  const minute = tMatch ? Math.min(59, Math.max(0, Number(tMatch[2]))) : 0;

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  // First guess: Egypt is usually UTC+2 or UTC+3; iterate twice to handle DST transitions cleanly
  let guess = targetAsUtc - 2 * 60 * 60 * 1000;
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  for (let i = 0; i < 3; i++) {
    const parts = dtf.formatToParts(new Date(guess));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const h = map.hour === 24 ? 0 : map.hour;
    const shownUtc = Date.UTC(map.year, (map.month || 1) - 1, map.day || 1, h || 0, map.minute || 0, 0, 0);
    const diff = targetAsUtc - shownUtc;
    if (diff === 0) break;
    guess += diff;
  }

  return guess;
}

/**
 * Parses an ISO string (with Z/+offset) OR a naive "YYYY-MM-DD" / "YYYY-MM-DDTHH:mm"
 * assuming Africa/Cairo when no offset is supplied.
 */
export function parseCairoScheduleDateTime(raw?: string | null, endOfDayIfDateOnly = false): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
  }
  const dtMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})(?::\d{2})?$/.exec(s);
  if (dtMatch) {
    return zonedDateTimeToUtcMs(dtMatch[1], dtMatch[2], CAIRO_TIMEZONE);
  }
  const dMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(s);
  if (dMatch) {
    return zonedDateTimeToUtcMs(dMatch[1], endOfDayIfDateOnly ? '23:59' : '00:00', CAIRO_TIMEZONE);
  }
  const fallback = Date.parse(s);
  return Number.isFinite(fallback) ? fallback : null;
}

export function isWindowOpenCairo(
  enabled: boolean,
  openAt?: string | null,
  closeAt?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!enabled) return false;
  const openMs = parseCairoScheduleDateTime(openAt, false);
  const closeMs = parseCairoScheduleDateTime(closeAt, true);
  if (openMs !== null && nowMs < openMs) return false;
  if (closeMs !== null && nowMs > closeMs) return false;
  return true;
}

export function sanitizeHttpUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export interface EvaluationQuestionConfig {
  id: string;
  labelAr: string;
  labelEn: string;
  required: boolean;
  enabled: boolean;
  order: number;
  coreKey?: string;
}

export const DEFAULT_EVALUATION_QUESTIONS: EvaluationQuestionConfig[] = [
  {
    id: 'clarity',
    coreKey: 'clarity',
    labelAr: 'وضوح الشرح',
    labelEn: 'Clarity of Explanation',
    required: true,
    enabled: true,
    order: 1,
  },
  {
    id: 'subjectKnowledge',
    coreKey: 'subjectKnowledge',
    labelAr: 'إلمام المدرب بالموضوع',
    labelEn: 'Subject Knowledge',
    required: true,
    enabled: true,
    order: 2,
  },
  {
    id: 'communication',
    coreKey: 'communication',
    labelAr: 'التفاعل وأسلوب التواصل',
    labelEn: 'Communication & Engagement',
    required: true,
    enabled: true,
    order: 3,
  },
  {
    id: 'organization',
    coreKey: 'organization',
    labelAr: 'تنظيم الورشة والوقت',
    labelEn: 'Workshop Organization',
    required: true,
    enabled: true,
    order: 4,
  },
  {
    id: 'questionHandling',
    coreKey: 'questionHandling',
    labelAr: 'الإجابة على الأسئلة',
    labelEn: 'Handling Questions',
    required: true,
    enabled: true,
    order: 5,
  },
  {
    id: 'overallExperience',
    coreKey: 'overallExperience',
    labelAr: 'التجربة العامة',
    labelEn: 'Overall Experience',
    required: true,
    enabled: true,
    order: 6,
  },
];

export function sanitizeEvaluationQuestions(raw: unknown): EvaluationQuestionConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_EVALUATION_QUESTIONS;
  }
  const seen = new Set<string>();
  const cleaned: EvaluationQuestionConfig[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id || `q_${idx + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);
    if (!id || seen.has(id)) return;
    seen.add(id);
    const labelAr = String(rec.labelAr || rec.labelEn || '').trim().slice(0, 180);
    const labelEn = String(rec.labelEn || rec.labelAr || '').trim().slice(0, 180);
    if (!labelAr && !labelEn) return;
    cleaned.push({
      id,
      coreKey: typeof rec.coreKey === 'string' && rec.coreKey ? rec.coreKey : id,
      labelAr: labelAr || labelEn,
      labelEn: labelEn || labelAr,
      required: typeof rec.required === 'boolean' ? rec.required : true,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      order: Number.isFinite(Number(rec.order)) ? Number(rec.order) : idx + 1,
    });
  });

  if (cleaned.length === 0) return DEFAULT_EVALUATION_QUESTIONS;
  return cleaned.sort((a, b) => a.order - b.order);
}
