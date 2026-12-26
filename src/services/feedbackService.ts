import {
  collection,
  doc,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { securityService } from './securityService';
import { storageService } from './storageService';
import {
  CertificateTemplateConfig,
  CoreWorkshopAssignmentInput,
  EvaluationAnalyticsResponse,
  EvaluationQuestionConfig,
  EventConfig,
  EventCycleArchive,
  FeedbackControlConfig,
  FeedbackRatingsPayload,
  FeedbackSubmission,
  InstructorProfile,
  InstructorRole,
  ScheduleGroup,
  Student,
  StudentCertificate,
  StudentFeedbackProgress,
  WorkshopFeedbackConfig,
  WorkshopSyncStats,
} from '../types';
import { resolveCertificateTemplate } from '../utils/certificateGenerator';

const FEEDBACK_CONTROL_DOC = doc(db, 'adminSettings', 'feedbackControl');
const EVENT_CONFIG_DOC = doc(db, 'adminSettings', 'eventConfig');
const CERT_DRAFT_DOC = doc(db, 'adminSettings', 'certificateDraft');
const CERT_PUBLISHED_DOC = doc(db, 'adminSettings', 'certificatePublished');
const FEEDBACK_CONFIGS_COL = collection(db, 'feedbackConfigs');

function normalizeEventTitleValue(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (
    !clean ||
    clean === 'Technical Explanation Day' ||
    clean === 'Hacktivators — Technical Explanation Day' ||
    clean === 'يوم الشرح التقني'
  ) {
    return 'techvibe';
  }
  return clean;
}

const DEFAULT_CONTROL: FeedbackControlConfig = {
  status: 'enabled',
  eventCycleId: 'cycle_2026_1',
  eventName: 'techvibe',
  eventNameAr: 'techvibe',
  eventDate: new Date().toISOString().slice(0, 10),
  timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
  requireAttendancePresent: false,
  updatedAt: '',
};

async function getAdminHeaders(): Promise<Record<string, string>> {
  const adminToken = await securityService.getAdminAuthToken();
  if (!adminToken) {
    throw new Error('UNAUTHORIZED_ADMIN');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-token': adminToken,
  };
  try {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    }
  } catch {
    // optional bearer token
  }
  return headers;
}

function zonedTimeParts(utcMs: number, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
  };
}

export function computeWorkshopUnlockTimestamp(
  eventDate: string,
  startTimeHHMM: string,
  tzOffsetMinutes?: number
): number {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((eventDate || '').trim());
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec((startTimeHHMM || '').trim());
  const now = new Date();
  const year = dateMatch ? Number(dateMatch[1]) : now.getFullYear();
  const month = dateMatch ? Number(dateMatch[2]) : now.getMonth() + 1;
  const day = dateMatch ? Number(dateMatch[3]) : now.getDate();
  const hour = timeMatch ? Number(timeMatch[1]) : 12;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;

  try {
    // Always compute wall clock against Africa/Cairo when standard Cairo/default is used
    const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    let guess = targetUtc - 2 * 60 * 60 * 1000;
    for (let i = 0; i < 3; i++) {
      const p = zonedTimeParts(guess, 'Africa/Cairo');
      const zonedUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
      const diff = targetUtc - zonedUtc;
      if (diff === 0) break;
      guess += diff;
    }
    return guess;
  } catch {
    if (typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)) {
      const utcWall = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
      return utcWall - tzOffsetMinutes * 60 * 1000;
    }
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
  }
}

export function computeSubmissionAverageRating(sub: FeedbackSubmission): number {
  if (typeof sub.averageRating === 'number' && Number.isFinite(sub.averageRating) && sub.averageRating > 0) {
    return sub.averageRating;
  }
  const r = sub.ratings;
  if (!r) return 0;
  const vals = [
    r.clarity,
    r.subjectKnowledge,
    r.communication,
    r.organization,
    r.questionHandling,
    r.overallExperience,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5);
  if (vals.length === 0) return 0;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
}

export function computeStudentOverallScoreOutOf10(submissions: FeedbackSubmission[]): number {
  if (!submissions || submissions.length === 0) return 0;
  const avgs = submissions.map(computeSubmissionAverageRating).filter((v) => v > 0);
  if (avgs.length === 0) return 0;
  const meanOutOf5 = avgs.reduce((a, b) => a + b, 0) / avgs.length;
  return Math.round(meanOutOf5 * 2 * 100) / 100;
}

export function isRegistrationEffectiveOpen(config: EventConfig | null, nowMs: number = Date.now()): boolean {
  if (!config) return true;
  if (config.registrationOpen === false) return false;
  if (config.registrationDeadline) {
    const deadlineMs = Date.parse(config.registrationDeadline);
    if (Number.isFinite(deadlineMs) && nowMs > deadlineMs) {
      return false;
    }
  }
  return true;
}

export function normalizeGroupAliasClient(val: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/^(group|grp|مجموعة|المجموعة)\s*[:\-]?\s*/i, '')
    .trim();
}

export function buildStudentGroupKeysClient(
  studentGroup: string,
  groups: ScheduleGroup[]
): Set<string> {
  const keys = new Set<string>();
  const raw = String(studentGroup || '').trim();
  if (!raw) return keys;
  const rawLower = raw.toLowerCase();
  const rawAlias = normalizeGroupAliasClient(raw);
  keys.add(rawLower);
  if (rawAlias) keys.add(rawAlias);

  for (const g of groups) {
    const gId = String(g.id || '').trim();
    const gName = String(g.name || '').trim();
    const candidates = [
      gId.toLowerCase(),
      gName.toLowerCase(),
      normalizeGroupAliasClient(gId),
      normalizeGroupAliasClient(gName),
    ].filter(Boolean);
    if (candidates.includes(rawLower) || (rawAlias && candidates.includes(rawAlias))) {
      for (const c of candidates) keys.add(c);
    }
  }
  return keys;
}

export function computeStudentFeedbackProgress(
  student: Student | null | undefined,
  groups: ScheduleGroup[],
  configs: WorkshopFeedbackConfig[],
  submissions: FeedbackSubmission[],
  certificates: StudentCertificate[],
  control?: FeedbackControlConfig | null
): StudentFeedbackProgress {
  if (!student) {
    return {
      completedCount: 0,
      requiredCount: 0,
      allCompleted: false,
      attendanceEligible: false,
      certificateUnlocked: false,
      certificate: null,
      completedConfigIds: [],
      requiredConfigs: [],
    };
  }

  const activeCycle = (control?.eventCycleId || '').trim();
  const groupKeys = buildStudentGroupKeysClient(student.group, groups);

  const matched = configs
    .filter((cfg) => {
      if (!cfg.enabled) return false;
      const cfgCycle = String(cfg.eventCycleId || '').trim();
      if (activeCycle && cfgCycle && cfgCycle !== activeCycle) return false;
      const cfgGroupRaw = String(cfg.groupId || '').trim().toLowerCase();
      const cfgGroupAlias = normalizeGroupAliasClient(cfgGroupRaw);
      return groupKeys.has(cfgGroupRaw) || (Boolean(cfgGroupAlias) && groupKeys.has(cfgGroupAlias));
    })
    .sort(
      (a, b) =>
        Number(a.periodOrder || 1) - Number(b.periodOrder || 1) ||
        String(a.startTime || '').localeCompare(String(b.startTime || '')) ||
        String(a.id || '').localeCompare(String(b.id || ''))
    );

  const requiredConfigs: WorkshopFeedbackConfig[] = [];
  const seenKeys = new Set<string>();
  for (const cfg of matched) {
    const sessKey = String(cfg.sessionId || '').trim();
    const semanticKey = sessKey
      ? `sess:${sessKey}`
      : `ws:${cfg.workshopName.trim().toLowerCase()}|${cfg.day.trim().toLowerCase()}|${cfg.startTime.trim()}`;
    if (seenKeys.has(semanticKey)) continue;
    seenKeys.add(semanticKey);
    requiredConfigs.push(cfg);
  }

  const studentSubsInCycle = submissions.filter(
    (s) =>
      s.studentId === student.id &&
      (!activeCycle || !s.eventCycleId || s.eventCycleId === activeCycle)
  );
  const subByConfigId = new Map<string, FeedbackSubmission>();
  for (const s of studentSubsInCycle) {
    subByConfigId.set(s.workshopConfigId, s);
  }

  const completedConfigIds: string[] = [];
  for (const cfg of requiredConfigs) {
    if (subByConfigId.has(cfg.id)) {
      completedConfigIds.push(cfg.id);
    } else {
      const cfgKey = `${cfg.workshopName.trim().toLowerCase()}|${cfg.startTime.trim()}`;
      const semanticMatch = studentSubsInCycle.find((s) => {
        const subGroupAlias = normalizeGroupAliasClient(s.groupId);
        return (
          (groupKeys.has(s.groupId.trim().toLowerCase()) || groupKeys.has(subGroupAlias)) &&
          `${s.workshopName.trim().toLowerCase()}` === cfgKey.split('|')[0]
        );
      });
      if (semanticMatch) completedConfigIds.push(cfg.id);
    }
  }

  const requiredCount = requiredConfigs.length;
  const completedCount = completedConfigIds.length;
  const allCompleted = requiredCount > 0 && completedCount === requiredCount;
  const attendanceEligible =
    !control?.requireAttendancePresent || student.attendanceStatus === 'present';
  const certificateUnlocked = allCompleted && attendanceEligible;

  const matchedCert =
    certificates.find(
      (c) =>
        c.studentId === student.id &&
        (!activeCycle || !c.eventCycleId || c.eventCycleId === activeCycle)
    ) || null;

  return {
    completedCount,
    requiredCount,
    allCompleted,
    attendanceEligible,
    certificateUnlocked,
    certificate: certificateUnlocked ? matchedCert : null,
    completedConfigIds,
    requiredConfigs,
  };
}

class FeedbackService {
  private submissionAdminSubscribers: Set<(subs: FeedbackSubmission[]) => void> = new Set();

  public subscribeToEventConfig(callback: (cfg: EventConfig) => void): () => void {
    return onSnapshot(
      EVENT_CONFIG_DOC,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          callback({
            registrationOpen: typeof d.registrationOpen === 'boolean' ? d.registrationOpen : true,
            registrationDeadline: d.registrationDeadline ?? null,
            activeCycleId: d.activeCycleId || 'cycle_2026_1',
            eventName: normalizeEventTitleValue(d.eventName),
            eventNameAr: normalizeEventTitleValue(d.eventNameAr),
            updatedAt: d.updatedAt || '',
          });
        } else {
          callback({
            registrationOpen: true,
            registrationDeadline: null,
            activeCycleId: 'cycle_2026_1',
            eventName: 'techvibe',
            eventNameAr: 'techvibe',
          });
        }
      },
      () => {
        callback({ registrationOpen: true, registrationDeadline: null });
      }
    );
  }

  public subscribeToFeedbackControl(callback: (ctrl: FeedbackControlConfig) => void): () => void {
    return onSnapshot(
      FEEDBACK_CONTROL_DOC,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          callback({
            status: d.status === 'disabled' || d.status === 'closed' ? d.status : 'enabled',
            eventCycleId: d.eventCycleId || 'cycle_2026_1',
            eventName: normalizeEventTitleValue(d.eventName),
            eventNameAr: normalizeEventTitleValue(d.eventNameAr),
            eventDate: d.eventDate || DEFAULT_CONTROL.eventDate,
            timezoneOffsetMinutes:
              typeof d.timezoneOffsetMinutes === 'number'
                ? d.timezoneOffsetMinutes
                : DEFAULT_CONTROL.timezoneOffsetMinutes,
            requireAttendancePresent: Boolean(d.requireAttendancePresent),
            requireClosingDeadline: Boolean(d.requireClosingDeadline),
            evaluationQuestions: Array.isArray(d.evaluationQuestions)
              ? (d.evaluationQuestions as EvaluationQuestionConfig[])
              : undefined,
            updatedAt: d.updatedAt || '',
          });
        } else {
          callback(DEFAULT_CONTROL);
        }
      },
      () => {
        callback(DEFAULT_CONTROL);
      }
    );
  }

  public subscribeToFeedbackConfigs(
    callback: (configs: WorkshopFeedbackConfig[]) => void
  ): () => void {
    return onSnapshot(
      FEEDBACK_CONFIGS_COL,
      (snap) => {
        const list: WorkshopFeedbackConfig[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: d.id || docSnap.id,
            eventCycleId: d.eventCycleId || 'cycle_2026_1',
            sessionId: d.sessionId || '',
            groupId: String(d.groupId || ''),
            workshopName: String(d.workshopName || ''),
            workshopNameEn: d.workshopNameEn || '',
            instructor: String(d.instructor || ''),
            instructorId: d.instructorId || undefined,
            instructorRole: d.instructorRole || undefined,
            day: String(d.day || ''),
            sessionDate: d.sessionDate || undefined,
            startTime: String(d.startTime || ''),
            endTime: String(d.endTime || ''),
            closeTime: d.closeTime || undefined,
            periodOrder: Number(d.periodOrder || 1),
            maxScore: Number(d.maxScore || 10),
            unlockTimestamp: Number(d.unlockTimestamp || 0),
            closeTimestamp: typeof d.closeTimestamp === 'number' ? d.closeTimestamp : null,
            enabled: d.enabled !== false,
            createdAt: d.createdAt,
            updatedAt: String(d.updatedAt || ''),
          });
        });
        list.sort(
          (a, b) =>
            a.periodOrder - b.periodOrder ||
            a.startTime.localeCompare(b.startTime) ||
            a.groupId.localeCompare(b.groupId)
        );
        callback(list);
      },
      () => callback([])
    );
  }

  public async fetchAdminSubmissions(): Promise<FeedbackSubmission[]> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/feedback/submissions?_ts=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        securityService.logoutAdmin();
        return [];
      }
      if (!res.ok) return [];
      const payload = await res.json().catch(() => ({}));
      const list = Array.isArray(payload.submissions) ? (payload.submissions as FeedbackSubmission[]) : [];
      this.submissionAdminSubscribers.forEach((cb) => {
        try {
          cb(list);
        } catch {
          // ignore
        }
      });
      return list;
    } catch {
      return [];
    }
  }

  public subscribeToAllSubmissions(
    callback: (submissions: FeedbackSubmission[]) => void
  ): () => void {
    this.submissionAdminSubscribers.add(callback);
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      const list = await this.fetchAdminSubmissions();
      if (!cancelled && list) callback(list);
    };
    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 8000);
    return () => {
      cancelled = true;
      this.submissionAdminSubscribers.delete(callback);
      clearInterval(timer);
    };
  }

  public async fetchStudentEvaluations(
    studentId: string,
    studentToken?: string | null
  ): Promise<{
    student: Student | null;
    feedbackControl: FeedbackControlConfig | null;
    evaluationQuestions: EvaluationQuestionConfig[];
    requiredConfigs: WorkshopFeedbackConfig[];
    submissions: FeedbackSubmission[];
    certificates: StudentCertificate[];
    progress: Partial<StudentFeedbackProgress> | null;
    timezone: string;
    serverTime: number;
  } | null> {
    const cleanId = (studentId || '').trim();
    const cleanToken = (studentToken ?? storageService.getCurrentStudentToken() ?? '').trim();
    if (!cleanId || !cleanToken) return null;

    try {
      const res = await fetch(
        `/api/student/evaluations?studentId=${encodeURIComponent(cleanId)}&token=${encodeURIComponent(cleanToken)}&_ts=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return null;
      const payload = await res.json().catch(() => ({}));
      return {
        student: payload.student || null,
        feedbackControl: payload.feedbackControl || null,
        evaluationQuestions: Array.isArray(payload.evaluationQuestions) ? payload.evaluationQuestions : [],
        requiredConfigs: Array.isArray(payload.requiredConfigs) ? payload.requiredConfigs : [],
        submissions: Array.isArray(payload.submissions) ? payload.submissions : [],
        certificates: Array.isArray(payload.certificates) ? payload.certificates : [],
        progress: payload.progress || null,
        timezone: String(payload.timezone || 'Africa/Cairo'),
        serverTime: Number(payload.serverTime || Date.now()),
      };
    } catch {
      return null;
    }
  }

  public subscribeToStudentSubmissions(
    studentId: string,
    callback: (submissions: FeedbackSubmission[]) => void,
    studentToken?: string | null
  ): () => void {
    let cancelled = false;
    const load = async () => {
      const res = await this.fetchStudentEvaluations(studentId, studentToken);
      if (!cancelled && res) callback(res.submissions);
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }

  public subscribeToStudentCertificates(
    studentId: string,
    callback: (certs: StudentCertificate[]) => void,
    studentToken?: string | null
  ): () => void {
    let cancelled = false;
    const load = async () => {
      const res = await this.fetchStudentEvaluations(studentId, studentToken);
      if (!cancelled && res) callback(res.certificates);
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }

  public subscribeToAllCertificates(
    callback: (certs: StudentCertificate[]) => void
  ): () => void {
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const headers = await getAdminHeaders();
        const res = await fetch(`/api/admin/certificates?_ts=${Date.now()}`, {
          headers,
          cache: 'no-store',
        });
        if (!res.ok) return;
        const payload = await res.json().catch(() => ({}));
        if (!cancelled && Array.isArray(payload.certificates)) {
          callback(payload.certificates as StudentCertificate[]);
        }
      } catch {
        // ignore if not admin
      }
    };
    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }

  public subscribeToCertificateDraft(
    callback: (template: CertificateTemplateConfig) => void
  ): () => void {
    return onSnapshot(
      CERT_DRAFT_DOC,
      (snap) => {
        if (snap.exists()) {
          callback(resolveCertificateTemplate(snap.data() as Partial<CertificateTemplateConfig>));
        } else {
          callback(resolveCertificateTemplate(null));
        }
      },
      () => callback(resolveCertificateTemplate(null))
    );
  }

  public subscribeToCertificatePublished(
    callback: (template: CertificateTemplateConfig) => void
  ): () => void {
    return onSnapshot(
      CERT_PUBLISHED_DOC,
      (snap) => {
        if (snap.exists()) {
          callback(resolveCertificateTemplate(snap.data() as Partial<CertificateTemplateConfig>));
        } else {
          callback(resolveCertificateTemplate(null));
        }
      },
      () => callback(resolveCertificateTemplate(null))
    );
  }

  public subscribeToEventCycles(callback: (cycles: EventCycleArchive[]) => void): () => void {
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const headers = await getAdminHeaders();
        const res = await fetch(`/api/admin/event-cycles?_ts=${Date.now()}`, {
          headers,
          cache: 'no-store',
        });
        if (!res.ok) return;
        const payload = await res.json().catch(() => ({}));
        if (!cancelled && Array.isArray(payload.cycles)) {
          callback(payload.cycles as EventCycleArchive[]);
        }
      } catch {
        // ignore if not admin
      }
    };
    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }

  public async updateRegistrationConfig(params: {
    registrationOpen?: boolean;
    registrationDeadline?: string | null;
    activeCycleId?: string;
    eventName?: string;
    eventNameAr?: string;
  }): Promise<{ success: boolean; config?: EventConfig; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/registration-config', {
        method: 'PUT',
        headers,
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_FAILED' };
      }
      return { success: true, config: payload.config };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_FAILED' };
    }
  }

  public async saveFeedbackControl(params: Partial<FeedbackControlConfig>): Promise<{
    success: boolean;
    control?: FeedbackControlConfig;
    error?: string;
  }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/control', {
        method: 'PUT',
        headers,
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_FAILED' };
      }
      return { success: true, control: payload.control };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_FAILED' };
    }
  }

  public async fetchEvaluationQuestions(): Promise<{
    questions: EvaluationQuestionConfig[];
    requireClosingDeadline: boolean;
  } | null> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/questions', { headers, cache: 'no-store' });
      if (!res.ok) return null;
      const payload = await res.json().catch(() => ({}));
      return {
        questions: Array.isArray(payload.questions) ? payload.questions : [],
        requireClosingDeadline: Boolean(payload.requireClosingDeadline),
      };
    } catch {
      return null;
    }
  }

  public async saveEvaluationQuestions(
    questions: EvaluationQuestionConfig[],
    requireClosingDeadline?: boolean
  ): Promise<{ success: boolean; questions?: EvaluationQuestionConfig[]; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/questions', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ questions, requireClosingDeadline }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_QUESTIONS_FAILED' };
      }
      return { success: true, questions: payload.questions };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_QUESTIONS_FAILED' };
    }
  }

  public async syncWorkshopsFromSchedule(params?: {
    eventDate?: string;
    timezoneOffsetMinutes?: number;
  }): Promise<{
    success: boolean;
    count?: number;
    stats?: WorkshopSyncStats;
    error?: string;
    errorCode?: string;
  }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/sync-schedule', {
        method: 'POST',
        headers,
        body: JSON.stringify(params || {}),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return {
          success: false,
          stats: payload.stats,
          errorCode: payload.error,
          error: payload.message || payload.error || 'SYNC_FAILED',
        };
      }
      return {
        success: true,
        count: payload.count,
        stats: payload.stats,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SYNC_FAILED' };
    }
  }

  public async saveCoreWorkshopEngineer(params: {
    workshopName: string;
    workshopNameEn?: string;
    engineerName: string;
    engineerId?: string;
    engineerRole?: InstructorRole;
    groupAssignments?: CoreWorkshopAssignmentInput[];
  }): Promise<{
    success: boolean;
    updatedSubjects?: number;
    updatedSessions?: number;
    updatedConfigs?: number;
    error?: string;
  }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/workshop-engineer', {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_ENGINEER_FAILED' };
      }
      return {
        success: true,
        updatedSubjects: payload.updatedSubjects,
        updatedSessions: payload.updatedSessions,
        updatedConfigs: payload.updatedConfigs,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_ENGINEER_FAILED' };
    }
  }

  public async saveCertificateDraft(
    template: CertificateTemplateConfig
  ): Promise<{ success: boolean; template?: CertificateTemplateConfig; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/certificate-template/draft', {
        method: 'PUT',
        headers,
        body: JSON.stringify(template),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_DRAFT_FAILED' };
      }
      return { success: true, template: payload.template };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_DRAFT_FAILED' };
    }
  }

  public async publishCertificateTemplate(
    template: CertificateTemplateConfig
  ): Promise<{ success: boolean; template?: CertificateTemplateConfig; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/certificate-template/publish', {
        method: 'POST',
        headers,
        body: JSON.stringify(template),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'PUBLISH_TEMPLATE_FAILED' };
      }
      return { success: true, template: payload.template };
    } catch (err: any) {
      return { success: false, error: err?.message || 'PUBLISH_TEMPLATE_FAILED' };
    }
  }

  public async resetCertificateTemplate(
    target: 'draft' | 'both' = 'both'
  ): Promise<{ success: boolean; template?: CertificateTemplateConfig; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/certificate-template/reset', {
        method: 'POST',
        headers,
        body: JSON.stringify({ target }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'RESET_TEMPLATE_FAILED' };
      }
      return { success: true, template: payload.template };
    } catch (err: any) {
      return { success: false, error: err?.message || 'RESET_TEMPLATE_FAILED' };
    }
  }

  public async regenerateExistingCertificates(): Promise<{
    success: boolean;
    regeneratedCount?: number;
    error?: string;
  }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/certificates/regenerate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirmRegenerate: true }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'REGENERATE_FAILED' };
      }
      return { success: true, regeneratedCount: payload.regeneratedCount ?? 0 };
    } catch (err: any) {
      return { success: false, error: err?.message || 'REGENERATE_FAILED' };
    }
  }

  public async compressCertificateLogoFile(
    file: File
  ): Promise<{ dataUrl: string; mimeType: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read logo file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid logo image file.'));
        img.onload = () => {
          const maxDim = 360;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable.'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png');
          resolve({ dataUrl, mimeType: 'image/png' });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  public async saveWorkshopFeedbackConfig(
    cfg: Partial<WorkshopFeedbackConfig> & {
      groupId: string;
      workshopName: string;
      maxScore: number;
      unlockTimestamp: number;
    }
  ): Promise<{ success: boolean; config?: WorkshopFeedbackConfig; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/feedback/config', {
        method: 'PUT',
        headers,
        body: JSON.stringify(cfg),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_FAILED' };
      }
      return { success: true, config: payload.config };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_FAILED' };
    }
  }

  public async deleteWorkshopFeedbackConfig(
    configId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/feedback/config/${encodeURIComponent(configId)}`, {
        method: 'DELETE',
        headers,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'DELETE_FAILED' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'DELETE_FAILED' };
    }
  }

  public async fetchInstructors(): Promise<InstructorProfile[]> {
    try {
      const res = await fetch('/api/instructors', { cache: 'no-store' });
      if (!res.ok) return [];
      const payload = await res.json().catch(() => ({}));
      return Array.isArray(payload.instructors) ? (payload.instructors as InstructorProfile[]) : [];
    } catch {
      return [];
    }
  }

  public async saveInstructor(input: {
    id?: string;
    name: string;
    nameEn?: string;
    role: InstructorRole;
    specialty?: string;
    portalIdentifier?: string;
    portalPasscode?: string;
    portalEnabled?: boolean;
    active?: boolean;
  }): Promise<{ success: boolean; instructor?: InstructorProfile; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/instructors', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SAVE_INSTRUCTOR_FAILED' };
      }
      return { success: true, instructor: payload.instructor };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SAVE_INSTRUCTOR_FAILED' };
    }
  }

  public async deleteInstructor(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/instructors/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'DELETE_INSTRUCTOR_FAILED' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'DELETE_INSTRUCTOR_FAILED' };
    }
  }

  public async fetchEvaluationAnalytics(params?: {
    scope?: 'admin' | 'teacher';
    group?: string;
    instructorId?: string;
  }): Promise<{ success: boolean; data?: EvaluationAnalyticsResponse; error?: string }> {
    try {
      const scope = params?.scope || 'admin';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (scope === 'teacher') {
        const teacherToken = securityService.getTeacherAuthToken();
        if (!teacherToken) return { success: false, error: 'UNAUTHORIZED_TEACHER' };
        headers['x-teacher-token'] = teacherToken;
      } else {
        const adminToken = await securityService.getAdminAuthToken();
        if (!adminToken) return { success: false, error: 'UNAUTHORIZED_ADMIN' };
        headers['x-admin-token'] = adminToken;
      }
      const qs = new URLSearchParams();
      if (params?.group && params.group !== 'ALL') qs.set('group', params.group);
      if (params?.instructorId && params.instructorId !== 'ALL') qs.set('instructorId', params.instructorId);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';
      const res = await fetch(`/api/evaluations/analytics${qStr}`, { headers, cache: 'no-store' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: payload.error || 'ANALYTICS_FETCH_FAILED' };
      }
      return { success: true, data: payload as EvaluationAnalyticsResponse };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ANALYTICS_FETCH_FAILED' };
    }
  }

  public async exportFullBackup(): Promise<{ success: boolean; backup?: Record<string, any>; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/backup/export', { headers, cache: 'no-store' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: payload.error || 'BACKUP_EXPORT_FAILED' };
      }
      return { success: true, backup: payload };
    } catch (err: any) {
      return { success: false, error: err?.message || 'BACKUP_EXPORT_FAILED' };
    }
  }

  public async restoreFullBackup(params: {
    backup: Record<string, any>;
    mode: 'merge' | 'replace';
    password?: string;
    confirmationPhrase?: string;
  }): Promise<{ success: boolean; restoredDocs?: number; error?: string }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/backup/restore', {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'BACKUP_RESTORE_FAILED' };
      }
      return { success: true, restoredDocs: payload.restoredDocs };
    } catch (err: any) {
      return { success: false, error: err?.message || 'BACKUP_RESTORE_FAILED' };
    }
  }

  public async archiveEventCycle(params: {
    nextCycleName?: string;
    nextEventName?: string;
    nextEventNameAr?: string;
    nextEventDate?: string;
  }): Promise<{
    success: boolean;
    nextCycleId?: string;
    preservedCertificates?: number;
    preservedFeedbackSubmissions?: number;
    error?: string;
  }> {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch('/api/admin/event-cycle/archive', {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'ARCHIVE_FAILED' };
      }
      return {
        success: true,
        nextCycleId: payload.nextCycleId,
        preservedCertificates: payload.preservedCertificates,
        preservedFeedbackSubmissions: payload.preservedFeedbackSubmissions,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ARCHIVE_FAILED' };
    }
  }

  public async submitStudentFeedback(params: {
    studentId: string;
    studentToken: string;
    workshopConfigId: string;
    ratings: Partial<FeedbackRatingsPayload> & Record<string, number>;
    customRatings?: Record<string, number>;
    comment?: string;
  }): Promise<{
    success: boolean;
    submission?: FeedbackSubmission;
    progress?: Partial<StudentFeedbackProgress>;
    certificate?: StudentCertificate | null;
    error?: string;
    closeTimestamp?: number;
  }> {
    try {
      const res = await fetch('/api/student/feedback/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return {
          success: false,
          error: payload.error || 'SUBMIT_FAILED',
          closeTimestamp: typeof payload.closeTimestamp === 'number' ? payload.closeTimestamp : undefined,
        };
      }
      return {
        success: true,
        submission: payload.submission,
        progress: payload.progress,
        certificate: payload.certificate || null,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SUBMIT_FAILED' };
    }
  }

  public async syncStudentCertificateEligibility(params: {
    studentId: string;
    studentToken: string;
  }): Promise<{
    success: boolean;
    eligible?: boolean;
    progress?: Partial<StudentFeedbackProgress>;
    certificate?: StudentCertificate | null;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/student/certificate/sync-eligibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        return { success: false, error: payload.error || 'SYNC_ELIGIBILITY_FAILED' };
      }
      return {
        success: true,
        eligible: Boolean(payload.eligible),
        progress: payload.progress,
        certificate: payload.certificate || null,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'SYNC_ELIGIBILITY_FAILED' };
    }
  }
}

export const feedbackService = new FeedbackService();
