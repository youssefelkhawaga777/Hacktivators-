import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AcademyCourse,
  AcademyNotification,
  AppToastNotification,
  FeedbackControlConfig,
  Language,
  OrganizerAnnouncement,
  ScheduleEntry,
  ScheduleGroup,
  Student,
} from '../types';
import { announcementService } from '../services/announcementService';
import { scheduleService } from '../services/scheduleService';
import { feedbackService } from '../services/feedbackService';
import { countdownService, CountdownConfig } from '../services/countdownService';
import { loadAcademyPortalSession, platformService } from '../services/platformService';
import {
  announcementMatchesStudentGroup,
  computeUpcomingWorkshopReminders,
  mapAnnouncementToToast,
} from '../utils/workshopReminderEngine';
import { translations } from '../translations';
import { getGroupDisplayName } from '../utils/groupTheme';

const DISMISSED_TOASTS_KEY = 'techvibe_dismissed_toasts_v1';
const MAX_VISIBLE_TOASTS = 4;

function loadDismissedKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DISMISSED_TOASTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string').slice(-200));
    }
  } catch {
    // ignore storage parse issues
  }
  return new Set();
}

function saveDismissedKeys(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DISMISSED_TOASTS_KEY, JSON.stringify(Array.from(keys).slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

export function useStudentNotifications(params: {
  student: Student | null;
  lang: Language;
}) {
  const { student, lang } = params;

  const [announcements, setAnnouncements] = useState<OrganizerAnnouncement[]>(() =>
    announcementService.getCachedAnnouncements()
  );
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => scheduleService.getCachedGroups());
  const [sessions, setSessions] = useState<ScheduleEntry[]>(() => scheduleService.getCachedSessions());
  const [feedbackControl, setFeedbackControl] = useState<FeedbackControlConfig | null>(null);
  const [countdownConfig, setCountdownConfig] = useState<CountdownConfig>(() =>
    countdownService.getCachedCountdown()
  );
  const [academyNotifications, setAcademyNotifications] = useState<AcademyNotification[]>([]);
  const [academyCourses, setAcademyCourses] = useState<AcademyCourse[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => loadDismissedKeys());
  const [previewToasts, setPreviewToasts] = useState<AppToastNotification[]>([]);

  // Subscribe to real-time Firestore streams
  useEffect(() => {
    const unsubAnn = announcementService.subscribeToAnnouncements(setAnnouncements);
    const unsubGroups = scheduleService.subscribeToGroups(setGroups);
    const unsubSessions = scheduleService.subscribeToSessions(setSessions);
    const unsubCtrl = feedbackService.subscribeToFeedbackControl(setFeedbackControl);
    const unsubCd = countdownService.subscribeToCountdownConfig(setCountdownConfig);

    return () => {
      unsubAnn();
      unsubGroups();
      unsubSessions();
      unsubCtrl();
      unsubCd();
    };
  }, []);

  // Poll TEKVORY Academy targeted notifications ONLY when an enrolled student's academy token exists
  useEffect(() => {
    let cancelled = false;
    const pollAcademy = async () => {
      const creds = loadAcademyPortalSession();
      if (!creds?.accessToken) {
        if (!cancelled) {
          setAcademyNotifications([]);
          setAcademyCourses([]);
        }
        return;
      }
      const res = await platformService.fetchAcademyMyPortal(creds);
      if (cancelled) return;
      if (res.success) {
        const activeCourseIds = new Set(
          res.enrollments
            .filter((e) => e.status === 'active')
            .map((e) => String(e.courseId || ''))
        );
        setAcademyCourses(res.courses || []);
        setAcademyNotifications(
          (res.notifications || []).filter((n) => activeCourseIds.has(String(n.courseId || '')))
        );
      } else {
        setAcademyNotifications([]);
        setAcademyCourses([]);
      }
    };

    void pollAcademy();
    const timer = setInterval(() => {
      void pollAcademy();
    }, 30_000);
    const handleSync = () => {
      void pollAcademy();
    };
    window.addEventListener('academy-session-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('academy-session-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Periodic clock tick every 30s to evaluate upcoming workshop reminders in real time
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const dismissToast = useCallback((id: string, dedupeKey?: string) => {
    setPreviewToasts((prev) => prev.filter((item) => item.id !== id));
    if (dedupeKey && !dedupeKey.startsWith('preview:')) {
      setDismissedKeys((prev) => {
        const next = new Set(prev);
        next.add(dedupeKey);
        saveDismissedKeys(next);
        return next;
      });
    }
  }, []);

  const triggerPreviewToast = useCallback(
    (kind: 'announcement' | 'reminder' = 'reminder') => {
      const t = translations[lang];
      const previewId = `preview_${Date.now().toString(36)}`;
      const sampleGroupLabel = student?.group
        ? getGroupDisplayName(student.group, groups, lang)
        : groups[0]
        ? getGroupDisplayName(groups[0].id, groups, lang)
        : t.toastAllGroupsLabel;

      const sampleToast: AppToastNotification =
        kind === 'reminder'
          ? {
              id: previewId,
              dedupeKey: `preview:${previewId}`,
              kind: 'reminder',
              priority: 'important',
              title:
                lang === 'ar'
                  ? 'التوعية بالأمان الرقمي'
                  : 'Digital Safety Awareness',
              message:
                lang === 'ar'
                  ? `${t.toastStartsInMinutes} 15 ${t.toastMinuteUnit} · 09:00 – 10:00`
                  : `${t.toastStartsInMinutes} 15 ${t.toastMinuteUnit} · 09:00 – 10:00`,
              meta: `${t.toastReminderTag} · ${sampleGroupLabel}`,
              actionView: 'schedule',
              actionLabel: t.toastViewSchedule,
              createdAt: new Date().toISOString(),
              autoDismissMs: 9000,
            }
          : {
              id: previewId,
              dedupeKey: `preview:${previewId}`,
              kind: 'announcement',
              priority: 'urgent',
              title:
                lang === 'ar'
                  ? 'تنبيه هام من منظمي الفعالية'
                  : 'Important Organizer Update',
              message:
                lang === 'ar'
                  ? 'يرجى التوجه إلى القاعة الرئيسية لبدء الورشة التالية في موعدها المحدد.'
                  : 'Please head to the main hall for the next scheduled workshop session.',
              meta: `${t.toastUrgentTag} · ${t.toastAllGroupsLabel}`,
              actionView: 'schedule',
              actionLabel: t.toastViewSchedule,
              createdAt: new Date().toISOString(),
              autoDismissMs: 9000,
            };

      setPreviewToasts((prev) => [sampleToast, ...prev].slice(0, 2));
    },
    [groups, lang, student]
  );

  const activeToasts = useMemo<AppToastNotification[]>(() => {
    const activeAnnouncements = announcements
      .filter((ann) => {
        if (!ann.enabled) return false;
        if (ann.expiresAt) {
          const expMs = Date.parse(ann.expiresAt);
          if (Number.isFinite(expMs) && expMs <= nowMs) return false;
        }
        return announcementMatchesStudentGroup(ann.targetGroup, student, groups);
      })
      .map((ann) => mapAnnouncementToToast(ann, groups, lang));

    const upcomingReminders = computeUpcomingWorkshopReminders({
      student,
      sessions,
      groups,
      feedbackControl,
      countdown: countdownConfig,
      lang,
      nowMs,
    });

    const courseLookup = new Map<string, AcademyCourse>();
    for (const c of academyCourses) {
      courseLookup.set(String(c.id), c);
    }

    const academyToasts: AppToastNotification[] = academyNotifications.slice(0, 5).map((notif) => {
      const course = courseLookup.get(String(notif.courseId));
      const courseName = course
        ? lang === 'ar'
          ? course.nameAr || course.nameEn
          : course.nameEn || course.nameAr
        : 'TEKVORY';
      const title = lang === 'ar' ? notif.titleAr || notif.titleEn : notif.titleEn || notif.titleAr;
      const body = lang === 'ar' ? notif.messageAr || notif.messageEn : notif.messageEn || notif.messageAr;
      const timeDetails = [notif.sessionDate, notif.startTime && notif.endTime ? `${notif.startTime}–${notif.endTime}` : notif.startTime]
        .filter(Boolean)
        .join(' · ');
      const messageWithLink = [body, timeDetails, notif.meetingLink ? `${lang === 'ar' ? 'الرابط:' : 'Link:'} ${notif.meetingLink}` : '']
        .filter(Boolean)
        .join(' — ');
      return {
        id: `acad:${notif.id}`,
        dedupeKey: `acad:${notif.id}:${notif.createdAt}`,
        kind: 'announcement',
        priority: 'important',
        title,
        message: messageWithLink,
        meta: `TEKVORY · ${courseName}`,
        actionView: 'academy',
        actionLabel: lang === 'ar' ? 'دخول TEKVORY' : 'Open TEKVORY',
        createdAt: notif.createdAt || new Date().toISOString(),
        autoDismissMs: 12000,
      };
    });

    const combined = [...previewToasts, ...academyToasts, ...upcomingReminders, ...activeAnnouncements].filter(
      (toast) => !dismissedKeys.has(toast.dedupeKey)
    );

    const priorityWeight: Record<string, number> = {
      urgent: 3,
      important: 2,
      normal: 1,
    };

    const uniqueById = new Map<string, AppToastNotification>();
    for (const item of combined) {
      if (!uniqueById.has(item.id)) {
        uniqueById.set(item.id, item);
      }
    }

    return Array.from(uniqueById.values())
      .sort((a, b) => {
        const aPreview = a.dedupeKey.startsWith('preview:') ? 1 : 0;
        const bPreview = b.dedupeKey.startsWith('preview:') ? 1 : 0;
        if (aPreview !== bPreview) return bPreview - aPreview;

        const pDiff = (priorityWeight[b.priority] || 1) - (priorityWeight[a.priority] || 1);
        if (pDiff !== 0) return pDiff;

        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      })
      .slice(0, MAX_VISIBLE_TOASTS);
  }, [
    academyCourses,
    academyNotifications,
    announcements,
    countdownConfig,
    dismissedKeys,
    feedbackControl,
    groups,
    lang,
    nowMs,
    previewToasts,
    sessions,
    student,
  ]);

  return {
    toasts: activeToasts,
    announcements,
    groups,
    dismissToast,
    triggerPreviewToast,
  };
}
