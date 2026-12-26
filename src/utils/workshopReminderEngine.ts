import {
  AppToastNotification,
  FeedbackControlConfig,
  Language,
  OrganizerAnnouncement,
  ScheduleEntry,
  ScheduleGroup,
  Student,
} from '../types';
import { CountdownConfig } from '../services/countdownService';
import { buildStudentGroupKeysClient, normalizeGroupAliasClient } from '../services/feedbackService';
import { translations } from '../translations';
import {
  enforceStrictScript,
  localizeGroupLetter,
  localizeInstructorName,
  localizeScheduleSubject,
} from './strictLocalization';
import { getGroupDisplayName } from './groupTheme';

export const UPCOMING_REMINDER_LEAD_MINUTES = 30;
export const STARTING_NOW_GRACE_MINUTES = 10;

export function parseSessionStartMs(
  eventDateStr: string,
  startTimeHHMM: string,
  tzOffsetMinutes?: number
): number | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((eventDateStr || '').trim());
  const tMatch = /^(\d{1,2}):(\d{2})$/.exec((startTimeHHMM || '').trim());
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  if (
    !Number.isFinite(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  if (typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)) {
    return Date.UTC(year, month - 1, day, hour, minute, 0, 0) - tzOffsetMinutes * 60 * 1000;
  }
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

export function resolveActiveEventDate(
  feedbackControl?: FeedbackControlConfig | null,
  countdown?: CountdownConfig | null
): string | null {
  if (feedbackControl?.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(feedbackControl.eventDate.trim())) {
    return feedbackControl.eventDate.trim();
  }
  if (countdown?.enabled && countdown.year && countdown.month && countdown.day) {
    const m = String(countdown.month).padStart(2, '0');
    const d = String(countdown.day).padStart(2, '0');
    return `${countdown.year}-${m}-${d}`;
  }
  return null;
}

export function announcementMatchesStudentGroup(
  targetGroup: string,
  student: Student | null,
  groups: ScheduleGroup[]
): boolean {
  const cleanTarget = (targetGroup || 'ALL').trim();
  if (!cleanTarget || cleanTarget.toUpperCase() === 'ALL') return true;
  if (!student || !student.group) return false;

  const studentKeys = buildStudentGroupKeysClient(student.group, groups);
  const targetLower = cleanTarget.toLowerCase();
  const targetAlias = normalizeGroupAliasClient(cleanTarget);
  return studentKeys.has(targetLower) || (Boolean(targetAlias) && studentKeys.has(targetAlias));
}

export function computeUpcomingWorkshopReminders(params: {
  student: Student | null;
  sessions: ScheduleEntry[];
  groups: ScheduleGroup[];
  feedbackControl?: FeedbackControlConfig | null;
  countdown?: CountdownConfig | null;
  lang: Language;
  nowMs?: number;
}): AppToastNotification[] {
  const { student, sessions, groups, feedbackControl, countdown, lang } = params;
  const nowMs = params.nowMs ?? Date.now();
  const t = translations[lang];

  if (!student || !student.group || sessions.length === 0) {
    return [];
  }

  const eventDate = resolveActiveEventDate(feedbackControl, countdown);
  if (!eventDate) return [];

  const tzOffset =
    typeof feedbackControl?.timezoneOffsetMinutes === 'number'
      ? feedbackControl.timezoneOffsetMinutes
      : countdown?.timezoneOffsetMinutes;

  const studentGroupKeys = buildStudentGroupKeysClient(student.group, groups);
  if (studentGroupKeys.size === 0) return [];

  const reminders: AppToastNotification[] = [];

  for (const session of sessions) {
    if (session.isBreak) continue;

    const sessGroupRaw = String(session.groupId || '').trim().toLowerCase();
    const sessGroupAlias = normalizeGroupAliasClient(sessGroupRaw);
    const belongsToStudent =
      studentGroupKeys.has(sessGroupRaw) ||
      (Boolean(sessGroupAlias) && studentGroupKeys.has(sessGroupAlias));

    if (!belongsToStudent) continue;

    const effectiveDate =
      session.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(session.sessionDate.trim())
        ? session.sessionDate.trim()
        : eventDate;

    const startMs = parseSessionStartMs(effectiveDate, session.startTime, tzOffset);
    if (startMs === null) continue;

    const diffMs = startMs - nowMs;
    const diffMinutes = Math.ceil(diffMs / 60000);

    // Trigger when workshop is starting within 30 mins OR started within the last 10 mins
    if (diffMinutes > UPCOMING_REMINDER_LEAD_MINUTES || diffMinutes < -STARTING_NOW_GRACE_MINUTES) {
      continue;
    }

    const localizedSubject = localizeScheduleSubject(session.subject, lang, false);
    const localizedInstructor = localizeInstructorName(session.instructor, lang);
    const groupDisplay = getGroupDisplayName(student.group, groups, lang);

    const isStartingNow = diffMinutes <= 1;
    const timingLabel = isStartingNow
      ? t.toastStartingNow
      : `${t.toastStartsInMinutes} ${diffMinutes} ${
          diffMinutes === 1 ? t.toastSingleMinuteUnit : t.toastMinuteUnit
        }`;

    const messageParts = [
      timingLabel,
      `${session.startTime} – ${session.endTime}`,
      localizedInstructor ? `${localizedInstructor}` : '',
    ].filter(Boolean);

    const phaseKey = isStartingNow ? 'now' : 'soon';
    const dedupeKey = `rem:${effectiveDate}:${student.group}:${session.id}:${phaseKey}`;

    reminders.push({
      id: dedupeKey,
      dedupeKey,
      kind: 'reminder',
      priority: isStartingNow ? 'important' : 'normal',
      title: localizedSubject,
      message: enforceStrictScript(messageParts.join(' · '), lang),
      meta: `${t.toastReminderTag} · ${groupDisplay}`,
      actionView: 'schedule',
      actionLabel: t.toastViewSchedule,
      createdAt: new Date(startMs).toISOString(),
      autoDismissMs: 12000,
    });
  }

  return reminders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function mapAnnouncementToToast(
  ann: OrganizerAnnouncement,
  groups: ScheduleGroup[],
  lang: Language
): AppToastNotification {
  const t = translations[lang];
  const rawTitle = lang === 'ar' ? ann.titleAr || ann.titleEn : ann.titleEn || ann.titleAr;
  const rawMessage = lang === 'ar' ? ann.messageAr || ann.messageEn : ann.messageEn || ann.messageAr;

  const title = enforceStrictScript(rawTitle, lang) || t.toastAnnouncementTag;
  const message = enforceStrictScript(rawMessage, lang);

  const audienceLabel =
    !ann.targetGroup || ann.targetGroup.toUpperCase() === 'ALL'
      ? t.toastAllGroupsLabel
      : `${t.toastGroupTargetPrefix} ${localizeGroupLetter(ann.targetGroup, lang) || getGroupDisplayName(ann.targetGroup, groups, lang)}`;

  const typeLabel = ann.priority === 'urgent' ? t.toastUrgentTag : t.toastAnnouncementTag;

  return {
    id: `ann:${ann.id}`,
    dedupeKey: `ann:${ann.id}:${ann.priority}`,
    kind: 'announcement',
    priority: ann.priority,
    title,
    message,
    meta: `${typeLabel} · ${audienceLabel}`,
    actionView: 'schedule',
    actionLabel: t.toastViewSchedule,
    createdAt: ann.createdAt,
    autoDismissMs: ann.priority === 'urgent' ? null : 11000,
  };
}
