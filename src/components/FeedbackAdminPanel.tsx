import React, { useEffect, useMemo, useState } from 'react';
import {
  CoreWorkshopAssignmentInput,
  EvaluationQuestionConfig,
  EventConfig,
  EventCycleArchive,
  FeedbackControlConfig,
  FeedbackRatingsPayload,
  FeedbackSubmission,
  InstructorProfile,
  InstructorRole,
  Language,
  ScheduleEntry,
  ScheduleGroup,
  Student,
  StudentCertificate,
  SubjectItem,
  WorkshopFeedbackConfig,
  WorkshopSyncStats,
} from '../types';
import { translations } from '../translations';
import {
  computeStudentFeedbackProgress,
  computeStudentOverallScoreOutOf10,
  computeSubmissionAverageRating,
  computeWorkshopUnlockTimestamp,
  feedbackService,
} from '../services/feedbackService';
import { subjectService } from '../services/subjectService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { formatTimeRange } from '../utils/timeFormat';
import {
  formatStudentIdForDisplay,
  localizeInstructorName,
  localizeScheduleDay,
  localizeScheduleSubject,
} from '../utils/strictLocalization';
import { CertificateModal } from './CertificateModal';
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';

interface FeedbackAdminPanelProps {
  lang: Language;
  students: Student[];
  groups: ScheduleGroup[];
  sessions: ScheduleEntry[];
  eventConfig: EventConfig;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export const FeedbackAdminPanel: React.FC<FeedbackAdminPanelProps> = ({
  lang,
  students,
  groups,
  sessions,
  eventConfig,
  onNotify,
}) => {
  const t = translations[lang];

  const [control, setControl] = useState<FeedbackControlConfig>({
    status: 'enabled',
    eventCycleId: eventConfig.activeCycleId || 'cycle_2026_1',
    eventName: eventConfig.eventName || 'techvibe',
    eventNameAr: eventConfig.eventNameAr || 'techvibe',
    eventDate: new Date().toISOString().slice(0, 10),
    timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
    requireAttendancePresent: false,
    updatedAt: '',
  });
  const [configs, setConfigs] = useState<WorkshopFeedbackConfig[]>([]);
  const [submissions, setSubmissions] = useState<FeedbackSubmission[]>([]);
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);
  const [archivedCycles, setArchivedCycles] = useState<EventCycleArchive[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>(() => subjectService.getCachedSubjects());
  const [instructors, setInstructors] = useState<InstructorProfile[]>([]);

  const [eventDateInput, setEventDateInput] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [eventNameEnInput, setEventNameEnInput] = useState<string>('techvibe');
  const [eventNameArInput, setEventNameArInput] = useState<string>('techvibe');
  const [requirePresentInput, setRequirePresentInput] = useState<boolean>(false);

  // Registration deadline control
  const [deadlineLocalInput, setDeadlineLocalInput] = useState<string>('');
  const [isSavingDeadline, setIsSavingDeadline] = useState(false);

  // Actions state
  const [isSyncingSchedule, setIsSyncingSchedule] = useState(false);
  const [lastSyncReport, setLastSyncReport] = useState<{
    success: boolean;
    stats?: WorkshopSyncStats;
    error?: string;
  } | null>(null);
  const [isUpdatingControl, setIsUpdatingControl] = useState(false);
  const [savingConfigId, setSavingConfigId] = useState<string | null>(null);
  const [deletingConfigId, setDeletingConfigId] = useState<string | null>(null);

  // Core Workshop Engineer Edits
  const [coreEngineerDrafts, setCoreEngineerDrafts] = useState<
    Record<string, { engineerName: string; engineerRole: InstructorRole }>
  >({});
  const [savingCoreWorkshopKey, setSavingCoreWorkshopKey] = useState<string | null>(null);

  // Instructor CRUD state
  const [newInstName, setNewInstName] = useState('');
  const [newInstRole, setNewInstRole] = useState<InstructorRole>('teacher');
  const [newInstPortalId, setNewInstPortalId] = useState('');
  const [newInstPasscode, setNewInstPasscode] = useState('');
  const [newInstPortalEnabled, setNewInstPortalEnabled] = useState(true);
  const [isSavingInstructor, setIsSavingInstructor] = useState(false);
  const [deletingInstructorId, setDeletingInstructorId] = useState<string | null>(null);

  // Local edits per workshop config
  const [draftEdits, setDraftEdits] = useState<
    Record<
      string,
      {
        workshopName: string;
        instructor: string;
        instructorRole: InstructorRole;
        maxScore: string;
        startTime: string;
        endTime: string;
        closeTime: string;
        enabled: boolean;
      }
    >
  >({});

  // Custom evaluation questions & Cairo closing deadline enforcement
  const [evalQuestions, setEvalQuestions] = useState<EvaluationQuestionConfig[]>([]);
  const [requireClosingDeadline, setRequireClosingDeadline] = useState(false);
  const [isSavingQuestions, setIsSavingQuestions] = useState(false);

  // Manual workshop creation
  const [showAddForm, setShowAddForm] = useState(false);
  const [newGroupId, setNewGroupId] = useState<string>(() => groups[0]?.id || 'A');
  const [newWorkshopName, setNewWorkshopName] = useState('');
  const [newWorkshopNameEn, setNewWorkshopNameEn] = useState('');
  const [newInstructor, setNewInstructor] = useState('');
  const [newPeriodOrder, setNewPeriodOrder] = useState('1');
  const [newStartTime, setNewStartTime] = useState('08:00');
  const [newEndTime, setNewEndTime] = useState('09:00');
  const [newCloseTime, setNewCloseTime] = useState('');
  const [newMaxScore, setNewMaxScore] = useState('10');
  const [isCreatingManual, setIsCreatingManual] = useState(false);

  // Archive event cycle modal
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [nextCycleNameInput, setNextCycleNameInput] = useState('');
  const [nextEventDateInput, setNextEventDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [isArchiving, setIsArchiving] = useState(false);

  // Filters, Student Detail Modal & Preview
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [trackingView, setTrackingView] = useState<'submitted' | 'pending' | 'progress'>('submitted');
  const [trackingSearch, setTrackingSearch] = useState('');
  const [selectedStudentEvalId, setSelectedStudentEvalId] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<StudentCertificate | null>(null);

  useEffect(() => {
    const u1 = feedbackService.subscribeToFeedbackControl((next) => {
      setControl(next);
      setEventDateInput(next.eventDate);
      setEventNameEnInput(next.eventName);
      setEventNameArInput(next.eventNameAr);
      setRequirePresentInput(Boolean(next.requireAttendancePresent));
      if (typeof next.requireClosingDeadline === 'boolean') {
        setRequireClosingDeadline(next.requireClosingDeadline);
      }
      if (Array.isArray(next.evaluationQuestions) && next.evaluationQuestions.length > 0) {
        setEvalQuestions(next.evaluationQuestions);
      }
    });
    const u2 = feedbackService.subscribeToFeedbackConfigs(setConfigs);
    const u3 = feedbackService.subscribeToAllSubmissions(setSubmissions);
    const u4 = feedbackService.subscribeToAllCertificates(setCertificates);
    const u5 = feedbackService.subscribeToEventCycles(setArchivedCycles);
    const u6 = subjectService.subscribeToSubjects(setSubjects);
    void feedbackService.fetchInstructors().then(setInstructors);
    void feedbackService.fetchEvaluationQuestions().then((res) => {
      if (res) {
        setEvalQuestions(res.questions);
        setRequireClosingDeadline(res.requireClosingDeadline);
      }
    });

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
    };
  }, []);

  useEffect(() => {
    if (eventConfig.registrationDeadline) {
      const d = new Date(eventConfig.registrationDeadline);
      if (!Number.isNaN(d.getTime())) {
        const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setDeadlineLocalInput(localIso);
      }
    } else {
      setDeadlineLocalInput('');
    }
  }, [eventConfig.registrationDeadline]);

  useEffect(() => {
    setDraftEdits((prev) => {
      const next = { ...prev };
      for (const cfg of configs) {
        if (!next[cfg.id]) {
          next[cfg.id] = {
            workshopName: cfg.workshopName,
            instructor: cfg.instructor,
            instructorRole: cfg.instructorRole || 'teacher',
            maxScore: String(cfg.maxScore),
            startTime: cfg.startTime || '08:00',
            endTime: cfg.endTime || '09:00',
            closeTime: cfg.closeTime || '',
            enabled: cfg.enabled,
          };
        }
      }
      return next;
    });
  }, [configs]);

  const activeCycleConfigs = useMemo(() => {
    return configs.filter(
      (c) =>
        (!control.eventCycleId || c.eventCycleId === control.eventCycleId) &&
        (groupFilter === 'ALL' || c.groupId === groupFilter)
    );
  }, [configs, control.eventCycleId, groupFilter]);

  const activeCycleSubmissions = useMemo(() => {
    return submissions.filter(
      (s) => !control.eventCycleId || s.eventCycleId === control.eventCycleId
    );
  }, [submissions, control.eventCycleId]);

  const activeCycleCerts = useMemo(() => {
    return certificates.filter(
      (c) => !control.eventCycleId || c.eventCycleId === control.eventCycleId
    );
  }, [certificates, control.eventCycleId]);

  const uniqueWorkshopsCount = useMemo(() => {
    const names = new Set<string>();
    for (const c of configs) {
      if (control.eventCycleId && c.eventCycleId && c.eventCycleId !== control.eventCycleId) {
        continue;
      }
      if (!c.enabled) continue;
      const n = c.workshopName.trim().toLowerCase();
      if (n) names.add(n);
    }
    return names.size;
  }, [configs, control.eventCycleId]);

  const studentProgressList = useMemo(() => {
    return students.map((student) => ({
      student,
      progress: computeStudentFeedbackProgress(
        student,
        groups,
        configs,
        activeCycleSubmissions,
        activeCycleCerts,
        control
      ),
    }));
  }, [students, groups, configs, activeCycleSubmissions, activeCycleCerts, control]);

  const studentProgressById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentFeedbackProgress>>();
    for (const row of studentProgressList) {
      map.set(row.student.id, row.progress);
    }
    return map;
  }, [studentProgressList]);

  const filteredStudentProgress = useMemo(() => {
    if (!trackingSearch.trim()) return studentProgressList;
    const q = trackingSearch.trim().toLowerCase();
    return studentProgressList.filter(
      ({ student }) =>
        student.fullName.toLowerCase().includes(q) ||
        student.id.toLowerCase().includes(q) ||
        student.group.toLowerCase().includes(q)
    );
  }, [studentProgressList, trackingSearch]);

  // Compute pending students (registered students whose group has enabled workshops without a submission yet)
  const pendingRows = useMemo(() => {
    const rows: Array<{
      student: Student;
      config: WorkshopFeedbackConfig;
    }> = [];
    for (const { student, progress } of studentProgressList) {
      const doneSet = new Set(progress.completedConfigIds);
      for (const cfg of progress.requiredConfigs) {
        if (!doneSet.has(cfg.id)) {
          rows.push({ student, config: cfg });
        }
      }
    }
    return rows.filter((row) => {
      if (!trackingSearch.trim()) return true;
      const q = trackingSearch.trim().toLowerCase();
      return (
        row.student.fullName.toLowerCase().includes(q) ||
        row.student.id.toLowerCase().includes(q) ||
        row.config.workshopName.toLowerCase().includes(q)
      );
    });
  }, [studentProgressList, trackingSearch]);

  const filteredSubmissions = useMemo(() => {
    if (!trackingSearch.trim()) return activeCycleSubmissions;
    const q = trackingSearch.trim().toLowerCase();
    return activeCycleSubmissions.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        s.workshopName.toLowerCase().includes(q)
    );
  }, [activeCycleSubmissions, trackingSearch]);

  const evaluatedStudentsList = useMemo(() => {
    const grouped = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        groupId: string;
        submissions: FeedbackSubmission[];
        overallOutOf10: number;
        latestSubmittedAt: string;
      }
    >();

    for (const sub of activeCycleSubmissions) {
      if (!sub.studentId) continue;
      const studentObj = students.find((s) => s.id === sub.studentId);
      const existing = grouped.get(sub.studentId);
      if (!existing) {
        grouped.set(sub.studentId, {
          studentId: sub.studentId,
          studentName: studentObj?.fullName || sub.studentName,
          groupId: studentObj?.group || sub.groupId,
          submissions: [sub],
          overallOutOf10: 0,
          latestSubmittedAt: sub.submittedAt,
        });
      } else {
        existing.submissions.push(sub);
        if (sub.submittedAt > existing.latestSubmittedAt) {
          existing.latestSubmittedAt = sub.submittedAt;
        }
      }
    }

    const q = trackingSearch.trim().toLowerCase();
    const list = Array.from(grouped.values()).map((entry) => ({
      ...entry,
      submissions: [...entry.submissions].sort((a, b) =>
        a.submittedAt.localeCompare(b.submittedAt)
      ),
      overallOutOf10: computeStudentOverallScoreOutOf10(entry.submissions),
    }));

    list.sort((a, b) => b.latestSubmittedAt.localeCompare(a.latestSubmittedAt));

    if (!q) return list;
    return list.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        item.studentId.toLowerCase().includes(q) ||
        item.groupId.toLowerCase().includes(q)
    );
  }, [activeCycleSubmissions, students, trackingSearch]);

  const selectedStudentEval = useMemo(() => {
    if (!selectedStudentEvalId) return null;
    return evaluatedStudentsList.find((e) => e.studentId === selectedStudentEvalId) || null;
  }, [evaluatedStudentsList, selectedStudentEvalId]);

  const coreWorkshopsList = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        workshopName: string;
        workshopNameEn?: string;
        engineerName: string;
        engineerRole: InstructorRole;
        slots: Array<{
          configId?: string;
          sessionId?: string;
          groupId: string;
          startTime: string;
          endTime: string;
          periodOrder: number;
          enabled: boolean;
        }>;
      }
    >();

    const normalizeKey = (name: string, nameEn?: string) =>
      (name || nameEn || '').trim().toLowerCase();

    for (const subj of subjects) {
      const key = normalizeKey(subj.name, subj.nameEn);
      if (!key) continue;
      map.set(key, {
        key,
        workshopName: subj.name,
        workshopNameEn: subj.nameEn,
        engineerName: subj.instructor || '',
        engineerRole: 'teacher',
        slots: [],
      });
    }

    const allCycleConfigs = configs.filter(
      (c) => !control.eventCycleId || c.eventCycleId === control.eventCycleId
    );
    for (const cfg of allCycleConfigs) {
      const key = normalizeKey(cfg.workshopName, cfg.workshopNameEn);
      if (!key) continue;
      let existing = map.get(key);
      if (!existing) {
        existing = {
          key,
          workshopName: cfg.workshopName,
          workshopNameEn: cfg.workshopNameEn,
          engineerName: cfg.instructor || '',
          engineerRole: cfg.instructorRole || 'teacher',
          slots: [],
        };
        map.set(key, existing);
      } else {
        if (!existing.engineerName && cfg.instructor) existing.engineerName = cfg.instructor;
        if (cfg.instructorRole) existing.engineerRole = cfg.instructorRole;
      }
      existing.slots.push({
        configId: cfg.id,
        sessionId: cfg.sessionId,
        groupId: cfg.groupId,
        startTime: cfg.startTime,
        endTime: cfg.endTime,
        periodOrder: cfg.periodOrder,
        enabled: cfg.enabled,
      });
    }

    return Array.from(map.values());
  }, [subjects, configs, control.eventCycleId]);

  const nonBreakScheduleCount = useMemo(
    () => sessions.filter((s) => !s.isBreak && s.subject.trim().length > 0).length,
    [sessions]
  );

  const handleSetFeedbackStatus = async (status: 'enabled' | 'disabled' | 'closed') => {
    setIsUpdatingControl(true);
    const res = await feedbackService.saveFeedbackControl({
      status,
      eventDate: eventDateInput,
      eventName: eventNameEnInput.trim() || 'Hacktivators',
      eventNameAr: eventNameArInput.trim() || 'هاكتيفيتورز',
      requireAttendancePresent: requirePresentInput,
      requireClosingDeadline,
      timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    setIsUpdatingControl(false);
    if (res.success) {
      onNotify(
        lang === 'ar' ? 'تم تحديث حالة وإعدادات التقييم بنجاح.' : 'Feedback settings updated successfully.'
      );
    } else {
      onNotify(res.error || 'Failed to update feedback settings', 'error');
    }
  };

  const handleSaveQuestions = async () => {
    const cleaned = evalQuestions.filter((q) => q.labelAr.trim() || q.labelEn.trim());
    if (cleaned.length === 0) {
      onNotify(
        lang === 'ar' ? 'يجب وجود سؤال تقييم واحد على الأقل.' : 'At least one evaluation question is required.',
        'error'
      );
      return;
    }
    setIsSavingQuestions(true);
    const res = await feedbackService.saveEvaluationQuestions(cleaned, requireClosingDeadline);
    setIsSavingQuestions(false);
    if (res.success) {
      if (res.questions) setEvalQuestions(res.questions);
      onNotify(
        lang === 'ar'
          ? 'تم حفظ أسئلة التقييم وسياسة الإغلاق بتوقيت القاهرة.'
          : 'Evaluation questions & Cairo deadline policy saved.'
      );
    } else {
      onNotify(res.error || 'Failed to save questions', 'error');
    }
  };

  const handleSyncSchedule = async () => {
    setIsSyncingSchedule(true);
    setLastSyncReport(null);
    const res = await feedbackService.syncWorkshopsFromSchedule({
      eventDate: eventDateInput,
      timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    setIsSyncingSchedule(false);
    setLastSyncReport({
      success: res.success,
      stats: res.stats,
      error: res.error,
    });
    if (res.success) {
      setDraftEdits({});
      const uniqueCount = res.stats?.uniqueWorkshopsDetected ?? 0;
      const syncedTotal = res.stats?.syncedCount ?? res.count ?? 0;
      const grpTotal = res.stats?.groupsDetected ?? 0;
      onNotify(
        lang === 'ar'
          ? `تم اكتشاف ${uniqueCount} ورش عمل (${syncedTotal} حصة) عبر ${grpTotal} مجموعات ومزامنتها بنجاح.`
          : `Detected ${uniqueCount} unique workshops (${syncedTotal} sessions across ${grpTotal} groups) and synchronized successfully.`
      );
    } else {
      onNotify(res.error || 'Sync failed', 'error');
    }
  };

  const handleSaveCoreWorkshopEngineer = async (
    workshopItem: (typeof coreWorkshopsList)[number]
  ) => {
    const draft = coreEngineerDrafts[workshopItem.key] || {
      engineerName: workshopItem.engineerName,
      engineerRole: workshopItem.engineerRole,
    };
    const cleanName = draft.engineerName.trim();
    if (!cleanName) {
      onNotify(
        lang === 'ar' ? 'يرجى إدخال اسم المهندس / المدرب.' : 'Please enter an engineer / instructor name.',
        'error'
      );
      return;
    }

    const matchedInstructor = instructors.find(
      (i) => i.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const groupAssignments: CoreWorkshopAssignmentInput[] = workshopItem.slots.map((slot) => ({
      configId: slot.configId,
      sessionId: slot.sessionId,
      groupId: slot.groupId,
      startTime: slot.startTime,
      endTime: slot.endTime,
      periodOrder: slot.periodOrder,
      enabled: slot.enabled,
    }));

    setSavingCoreWorkshopKey(workshopItem.key);
    const res = await feedbackService.saveCoreWorkshopEngineer({
      workshopName: workshopItem.workshopName,
      workshopNameEn: workshopItem.workshopNameEn,
      engineerName: cleanName,
      engineerId: matchedInstructor?.id,
      engineerRole: draft.engineerRole,
      groupAssignments,
    });
    setSavingCoreWorkshopKey(null);

    if (!res.success) {
      onNotify(res.error || 'Failed to save workshop engineer', 'error');
      return;
    }

    setDraftEdits({});
    onNotify(
      lang === 'ar'
        ? `تم تحديث المهندس وتعميمه عبر ${res.updatedConfigs ?? 0} إعداد تقييم و ${res.updatedSessions ?? 0} حصص.`
        : `Updated engineer across ${res.updatedConfigs ?? 0} feedback slots & ${res.updatedSessions ?? 0} schedule sessions.`
    );
  };

  const handleSaveInstructor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInstName.trim()) return;
    setIsSavingInstructor(true);
    const res = await feedbackService.saveInstructor({
      name: newInstName.trim(),
      role: newInstRole,
      portalIdentifier: newInstPortalId.trim() || undefined,
      portalPasscode: newInstPasscode.trim() || undefined,
      portalEnabled: newInstPortalEnabled,
      active: true,
    });
    setIsSavingInstructor(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save instructor', 'error');
      return;
    }
    setNewInstName('');
    setNewInstPortalId('');
    setNewInstPasscode('');
    const list = await feedbackService.fetchInstructors();
    setInstructors(list);
    onNotify(lang === 'ar' ? 'تم حفظ بيانات المدرب بنجاح.' : 'Instructor profile saved successfully.');
  };

  const handleDeleteInstructor = async (id: string) => {
    setDeletingInstructorId(id);
    const res = await feedbackService.deleteInstructor(id);
    setDeletingInstructorId(null);
    if (!res.success) {
      onNotify(res.error || 'Failed to delete instructor', 'error');
      return;
    }
    setInstructors((prev) => prev.filter((item) => item.id !== id));
    onNotify(lang === 'ar' ? 'تم حذف المدرب.' : 'Instructor deleted.');
  };

  const handleSaveSingleConfig = async (cfg: WorkshopFeedbackConfig) => {
    const draft = draftEdits[cfg.id];
    if (!draft) return;
    const parsedMax = Number(draft.maxScore);
    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
      onNotify(
        lang === 'ar' ? 'الحد الأقصى للدرجة يجب أن يكون رقماً موجباً.' : 'Maximum score must be a positive number.',
        'error'
      );
      return;
    }

    setSavingConfigId(cfg.id);
    const anchorDate = cfg.sessionDate || eventDateInput;
    const unlockTs = computeWorkshopUnlockTimestamp(
      anchorDate,
      draft.startTime,
      control.timezoneOffsetMinutes
    );
    const cleanClose = draft.closeTime.trim();
    const closeTs = cleanClose
      ? computeWorkshopUnlockTimestamp(anchorDate, cleanClose, control.timezoneOffsetMinutes)
      : null;
    const res = await feedbackService.saveWorkshopFeedbackConfig({
      id: cfg.id,
      eventCycleId: cfg.eventCycleId,
      sessionId: cfg.sessionId,
      groupId: cfg.groupId,
      workshopName: draft.workshopName.trim() || cfg.workshopName,
      workshopNameEn: cfg.workshopNameEn,
      instructor: draft.instructor.trim(),
      instructorRole: draft.instructorRole,
      day: cfg.day,
      sessionDate: cfg.sessionDate,
      startTime: draft.startTime,
      endTime: draft.endTime,
      closeTime: cleanClose || undefined,
      closeTimestamp: closeTs,
      periodOrder: cfg.periodOrder,
      maxScore: parsedMax,
      unlockTimestamp: unlockTs,
      enabled: draft.enabled,
    });
    setSavingConfigId(null);
    if (res.success) {
      onNotify(
        lang === 'ar' ? 'تم حفظ إعدادات الورشة بنجاح.' : 'Workshop feedback configuration saved!'
      );
    } else {
      onNotify(res.error || 'Failed to save configuration', 'error');
    }
  };

  const handleDeleteConfig = async (configId: string) => {
    setDeletingConfigId(configId);
    const res = await feedbackService.deleteWorkshopFeedbackConfig(configId);
    setDeletingConfigId(null);
    if (res.success) {
      onNotify(lang === 'ar' ? 'تم حذف إعداد الورشة.' : 'Workshop configuration removed.');
    } else {
      onNotify(res.error || 'Failed to remove configuration', 'error');
    }
  };

  const handleCreateManualWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMax = Number(newMaxScore);
    const parsedPeriod = Number(newPeriodOrder) || 1;
    if (!newWorkshopName.trim() || !newGroupId.trim() || !Number.isFinite(parsedMax) || parsedMax <= 0) {
      onNotify(
        lang === 'ar' ? 'يرجى إدخال اسم الورشة والمجموعة والحد الأقصى للدرجة.' : 'Please enter valid workshop details and positive max score.',
        'error'
      );
      return;
    }

    setIsCreatingManual(true);
    const unlockTimestamp = computeWorkshopUnlockTimestamp(
      eventDateInput,
      newStartTime,
      control.timezoneOffsetMinutes
    );
    const cleanNewClose = newCloseTime.trim();
    const closeTimestamp = cleanNewClose
      ? computeWorkshopUnlockTimestamp(eventDateInput, cleanNewClose, control.timezoneOffsetMinutes)
      : null;
    const res = await feedbackService.saveWorkshopFeedbackConfig({
      eventCycleId: control.eventCycleId,
      groupId: newGroupId,
      workshopName: newWorkshopName.trim(),
      workshopNameEn: newWorkshopNameEn.trim(),
      instructor: newInstructor.trim(),
      day: lang === 'ar' ? 'يوم الفعالية' : 'Event Day',
      startTime: newStartTime,
      endTime: newEndTime,
      closeTime: cleanNewClose || undefined,
      closeTimestamp,
      periodOrder: parsedPeriod,
      maxScore: parsedMax,
      unlockTimestamp,
      enabled: true,
    });
    setIsCreatingManual(false);
    if (res.success) {
      setShowAddForm(false);
      setNewWorkshopName('');
      setNewWorkshopNameEn('');
      setNewInstructor('');
      setNewCloseTime('');
      onNotify(lang === 'ar' ? 'تمت إضافة تقييم الورشة بنجاح.' : 'Manual workshop feedback form added!');
    } else {
      onNotify(res.error || 'Failed to create manual workshop', 'error');
    }
  };

  const handleSaveDeadline = async (clearDeadline: boolean = false) => {
    setIsSavingDeadline(true);
    const isoDeadline = clearDeadline || !deadlineLocalInput
      ? null
      : new Date(deadlineLocalInput).toISOString();
    const res = await feedbackService.updateRegistrationConfig({
      registrationDeadline: isoDeadline,
    });
    setIsSavingDeadline(false);
    if (res.success) {
      onNotify(
        clearDeadline
          ? lang === 'ar'
            ? 'تمت إزالة الموعد النهائي للتسجيل.'
            : 'Registration deadline cleared.'
          : lang === 'ar'
          ? 'تم حفظ الموعد النهائي للتسجيل بنجاح.'
          : 'Registration deadline saved.'
      );
    } else {
      onNotify(res.error || 'Failed to save deadline', 'error');
    }
  };

  const handleArchiveCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsArchiving(true);
    const res = await feedbackService.archiveEventCycle({
      nextCycleName: nextCycleNameInput.trim() || undefined,
      nextEventName: eventNameEnInput.trim() || undefined,
      nextEventNameAr: eventNameArInput.trim() || undefined,
      nextEventDate: nextEventDateInput || undefined,
    });
    setIsArchiving(false);
    if (res.success) {
      setShowArchiveModal(false);
      setNextCycleNameInput('');
      onNotify(
        lang === 'ar'
          ? `تم أرشفة الدورة وبدء دورة جديدة (${res.nextCycleId}) مع الحفاظ على ${res.preservedCertificates ?? 0} شهادة و${res.preservedFeedbackSubmissions ?? 0} تقييم.`
          : `Archived cycle & started ${res.nextCycleId}. Preserved ${res.preservedCertificates ?? 0} certificates & ${res.preservedFeedbackSubmissions ?? 0} feedback submissions.`
      );
    } else {
      onNotify(res.error || 'Archive failed', 'error');
    }
  };

  const statusBadge =
    control.status === 'enabled'
      ? {
          cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
          label: lang === 'ar' ? 'مفعل ونشط' : 'Enabled',
        }
      : control.status === 'disabled'
      ? {
          cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
          label: lang === 'ar' ? 'متوقف مؤقتاً' : 'Paused / Disabled',
        }
      : {
          cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
          label: lang === 'ar' ? 'مغلق نهائياً للدورة الحالية' : 'Closed for Event',
        };

  return (
    <div className="space-y-6">
      {/* Top KPI Overview Grid (Tabular Numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label:
              lang === 'ar'
                ? `الورش الفريدة (${activeCycleConfigs.length} حصة)`
                : `Workshops (${activeCycleConfigs.length} Slots)`,
            value: uniqueWorkshopsCount,
            icon: Sliders,
            color: 'text-cyan-400',
          },
          {
            label: lang === 'ar' ? 'التقييمات المكتملة' : 'Completed Feedbacks',
            value: activeCycleSubmissions.length,
            icon: ClipboardCheck,
            color: 'text-emerald-400',
          },
          {
            label: lang === 'ar' ? 'تقييمات بانتظار الطلاب' : 'Pending Submissions',
            value: pendingRows.length,
            icon: Clock,
            color: 'text-amber-400',
          },
          {
            label: lang === 'ar' ? 'الشهادات الصادرة' : 'Certificates Issued',
            value: activeCycleCerts.length,
            icon: Award,
            color: 'text-purple-400',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-[#080d22] border border-slate-800 rounded-xl p-4 flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] text-slate-400 mb-1">{kpi.label}</div>
                <div className="text-2xl font-black font-mono tabular-nums text-white">
                  {kpi.value}
                </div>
              </div>
              <div className={`w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center ${kpi.color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Section A: Global Feedback Lifecycle & Event Date Controls */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
              <Power className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {lang === 'ar' ? 'التحكم العام في نظام التقييم والشهادات' : 'Global Feedback & Event Controls'}
                </h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {lang === 'ar'
                  ? `الدورة النشطة: ${control.eventCycleId} — إيقاف التقييم يحافظ على السجلات والشهادات السابقة`
                  : `Active Cycle: ${control.eventCycleId} — Closing feedback preserves all records and certificates`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isUpdatingControl}
              onClick={() => handleSetFeedbackStatus('enabled')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                control.status === 'enabled'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40'
                  : 'bg-slate-900 hover:bg-emerald-950/60 text-emerald-300 border border-emerald-700/40'
              }`}
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تفعيل / إعادة فتح' : 'Enable / Reopen'}</span>
            </button>

            <button
              type="button"
              disabled={isUpdatingControl}
              onClick={() => handleSetFeedbackStatus('disabled')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                control.status === 'disabled'
                  ? 'bg-amber-600 text-white shadow-md shadow-amber-950/40'
                  : 'bg-slate-900 hover:bg-amber-950/60 text-amber-300 border border-amber-700/40'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إيقاف مؤقت' : 'Disable'}</span>
            </button>

            <button
              type="button"
              disabled={isUpdatingControl}
              onClick={() => handleSetFeedbackStatus('closed')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                control.status === 'closed'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-950/40'
                  : 'bg-slate-900 hover:bg-rose-950/60 text-rose-300 border border-rose-700/40'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إغلاق للفعالية' : 'Close for Event'}</span>
            </button>
          </div>
        </div>

        {/* Event Date & Names + Save */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {lang === 'ar' ? 'تاريخ الفعالية (لتوقيت الفتح التلقائي)' : 'Event Date (Auto-Unlock Anchor)'}
            </label>
            <input
              type="date"
              value={eventDateInput}
              onChange={(e) => setEventDateInput(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {lang === 'ar' ? 'اسم الفعالية (للشهادة الإنجليزية)' : 'Event Title (English Certificate)'}
            </label>
            <input
              type="text"
              value={eventNameEnInput}
              onChange={(e) => setEventNameEnInput(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {lang === 'ar' ? 'اسم الفعالية (بالعربية)' : 'Event Title (Arabic UI)'}
            </label>
            <input
              type="text"
              value={eventNameArInput}
              onChange={(e) => setEventNameArInput(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 bg-[#050814] border border-slate-800 px-3 py-2 rounded-xl cursor-pointer select-none flex-1">
              <input
                type="checkbox"
                checked={requirePresentInput}
                onChange={(e) => setRequirePresentInput(e.target.checked)}
                className="accent-cyan-500"
              />
              <span className="text-[11px]">
                {lang === 'ar' ? 'اشتراط تسجيل الحضور للشهادة' : 'Require Checked-In Attendance'}
              </span>
            </label>

            <button
              type="button"
              disabled={isUpdatingControl}
              onClick={() => handleSetFeedbackStatus(control.status)}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
            >
              {isUpdatingControl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'حفظ' : 'Save'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Section B: Registration Deadline & Event Cycle Archive */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">{t.deadlineLabel}</h3>
              <p className="text-xs text-slate-400">
                {lang === 'ar'
                  ? 'يُغلق التسجيل تلقائياً بمجرد انتهاء هذا الموعد على الخادم وواجهة الموقع'
                  : 'Automatically blocks new registrations in both UI and Firestore rules after deadline'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="datetime-local"
              value={deadlineLocalInput}
              onChange={(e) => setDeadlineLocalInput(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-purple-500"
            />
            <button
              type="button"
              disabled={isSavingDeadline}
              onClick={() => handleSaveDeadline(false)}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSavingDeadline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t.deadlineSaveBtn}</span>
            </button>
            {eventConfig.registrationDeadline && (
              <button
                type="button"
                disabled={isSavingDeadline}
                onClick={() => handleSaveDeadline(true)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                {t.deadlineClearBtn}
              </button>
            )}
          </div>
        </div>

        {/* Event Cycle Archive */}
        <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                <Archive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {lang === 'ar' ? 'إدارة دورات الفعالية والأرشفة' : 'Event Cycle Management & Archive'}
                </h3>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? 'بدء دورة فعالية جديدة مع أرشفة الإحصائيات والحفاظ على الشهادات وسجل التقييمات'
                    : 'Archive current registrations for a new event while preserving all certificates & feedback records'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowArchiveModal(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'أرشفة وبدء دورة جديدة' : 'Archive & Start Next Event'}</span>
            </button>
          </div>

          {archivedCycles.length > 0 && (
            <div className="text-[11px] text-slate-400 bg-[#050814] border border-slate-800 rounded-xl p-3 space-y-1 max-h-24 overflow-y-auto">
              {archivedCycles.map((cyc) => (
                <div key={cyc.id} className="flex items-center justify-between gap-2 font-mono tabular-nums">
                  <span className="text-slate-200 font-semibold">{cyc.cycleName}</span>
                  <span>
                    {cyc.totalRegistered} {lang === 'ar' ? 'طالب' : 'students'} ·{' '}
                    {cyc.totalCertificatesIssued} {lang === 'ar' ? 'شهادة' : 'certs'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section C: Dynamic Workshop Feedback Configuration (Auto-Detected from Schedule) */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-cyan-400" />
              <span>
                {lang === 'ar'
                  ? 'إعدادات تقييم ورش العمل (مزامنة تلقائية مع الجدول)'
                  : 'Dynamic Workshop Feedback Configuration'}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {lang === 'ar'
                ? `تم رصد ${nonBreakScheduleCount} حصة غير استراحة في الجدول الحالي. حدد الدرجة القصوى والمدرب لكل ورشة دون أي حد ثابت لعدد الورش أو المجموعات.`
                : `Detected ${nonBreakScheduleCount} non-break sessions in live schedule. Configure custom max scores, instructors, and availability per group & period.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSyncingSchedule}
              onClick={handleSyncSchedule}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSyncingSchedule ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {lang === 'ar' ? 'مزامنة الورش من الجدول تلقائياً' : 'Sync Workshops from Schedule'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-400" />
              <span>{lang === 'ar' ? 'إضافة ورشة يدوياً' : 'Add Manual Workshop'}</span>
            </button>
          </div>
        </div>

        {/* Detailed Synchronization Summary / Error Feedback */}
        {lastSyncReport && (
          <div
            className={`rounded-xl border p-4 space-y-3 ${
              lastSyncReport.success
                ? 'bg-emerald-950/30 border-emerald-500/40'
                : 'bg-rose-950/40 border-rose-500/40'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                {lastSyncReport.success ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-200">
                      {lang === 'ar'
                        ? 'اكتملت مزامنة الورش والمجموعات من الجدول بنجاح'
                        : 'Workshop Schedule Synchronization Report'}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="text-rose-200">{t.syncFailedBannerTitle}</span>
                  </>
                )}
              </div>
              {lastSyncReport.stats?.syncedAt && (
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {new Date(lastSyncReport.stats.syncedAt).toLocaleTimeString(
                    lang === 'ar' ? 'ar-EG' : 'en-US'
                  )}
                </span>
              )}
            </div>

            {lastSyncReport.error && (
              <p className="text-xs text-rose-200">{lastSyncReport.error}</p>
            )}

            {lastSyncReport.stats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-[#050814] border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">{t.syncStatsDetectedWorkshops}</div>
                  <div className="text-lg font-black font-mono tabular-nums text-cyan-300">
                    {lastSyncReport.stats.uniqueWorkshopsDetected}
                  </div>
                </div>
                <div className="bg-[#050814] border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">{t.syncStatsSessionsSynced}</div>
                  <div className="text-lg font-black font-mono tabular-nums text-emerald-300">
                    {lastSyncReport.stats.syncedCount}{' '}
                    <span className="text-[10px] font-normal text-slate-400">
                      ({lastSyncReport.stats.createdCount} {t.syncStatsNewCreated} ·{' '}
                      {lastSyncReport.stats.updatedCount} {t.syncStatsUpdated})
                    </span>
                  </div>
                </div>
                <div className="bg-[#050814] border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">{t.syncStatsGroupsDetected}</div>
                  <div className="text-lg font-black font-mono tabular-nums text-purple-300">
                    {lastSyncReport.stats.groupsDetected}{' '}
                    {lastSyncReport.stats.detectedGroupNames.length > 0 && (
                      <span className="text-[10px] font-sans text-slate-300">
                        ({lastSyncReport.stats.detectedGroupNames.join(', ')})
                      </span>
                    )}
                  </div>
                </div>
                <div className="bg-[#050814] border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] text-slate-400">{t.syncStatsFailedRecords}</div>
                  <div
                    className={`text-lg font-black font-mono tabular-nums ${
                      lastSyncReport.stats.failedCount > 0 ? 'text-rose-400' : 'text-slate-300'
                    }`}
                  >
                    {lastSyncReport.stats.failedCount}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Manual Workshop Add Form */}
        {showAddForm && (
          <form
            onSubmit={handleCreateManualWorkshop}
            className="bg-[#050814] border border-cyan-500/30 rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'المجموعة' : 'Group'}
                </label>
                <select
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {getGroupDisplayName(g.id, groups, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'اسم الورشة' : 'Workshop Name'}
                </label>
                <input
                  type="text"
                  required
                  value={newWorkshopName}
                  onChange={(e) => setNewWorkshopName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'اسم الورشة بالإنجليزية (اختياري)' : 'English Title (For Certificate)'}
                </label>
                <input
                  type="text"
                  value={newWorkshopNameEn}
                  onChange={(e) => setNewWorkshopNameEn(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'المدرب / المقدم' : 'Instructor'}
                </label>
                <input
                  type="text"
                  value={newInstructor}
                  onChange={(e) => setNewInstructor(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'رقم الفترة' : 'Period #'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={newPeriodOrder}
                  onChange={(e) => setNewPeriodOrder(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'بداية الورشة (وقت الفتح التلقائي)' : 'Start Time (Auto-Unlock)'}
                </label>
                <input
                  type="time"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {t.endTime}
                </label>
                <input
                  type="time"
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'إغلاق التقييم (القاهرة)' : 'Close Time (Cairo)'}
                </label>
                <input
                  type="time"
                  value={newCloseTime}
                  onChange={(e) => setNewCloseTime(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-amber-300 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'الدرجة القصوى (مثال: 10 أو 15 أو 20)' : 'Maximum Score (e.g. 10, 15, 20)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step="any"
                  required
                  value={newMaxScore}
                  onChange={(e) => setNewMaxScore(e.target.value)}
                  className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={isCreatingManual}
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCreatingManual && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{lang === 'ar' ? 'حفظ الورشة' : 'Save Workshop Form'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Group Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              groupFilter === 'ALL'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
            }`}
          >
            {t.allGroups}
          </button>
          {groups.map((grp) => {
            const gTheme = getGroupThemeClasses(grp.color, groups);
            const active = groupFilter === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setGroupFilter(grp.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  active ? gTheme.badge : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {getGroupDisplayName(grp.id, groups, lang)}
              </button>
            );
          })}
        </div>

        {/* Detected Workshop Config List */}
        {activeCycleConfigs.length === 0 ? (
          <div className="py-10 px-6 text-center bg-[#050814] border border-dashed border-slate-800 rounded-xl space-y-3">
            <Sparkles className="w-7 h-7 text-cyan-400 mx-auto" />
            <div className="text-sm font-bold text-white">
              {lang === 'ar'
                ? 'لم تتم مزامنة نماذج التقييم من الجدول بعد'
                : 'No workshop feedback configurations detected yet'}
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {lang === 'ar'
                ? 'اضغط على زر "مزامنة الورش من الجدول تلقائياً" لاكتشاف جميع الورش والمجموعات وتجهيز التقييمات تلقائياً.'
                : 'Click "Sync Workshops from Schedule" to auto-detect all non-break workshops across every active group and period.'}
            </p>
            <button
              type="button"
              onClick={handleSyncSchedule}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'مزامنة الآن' : 'Sync Schedule Now'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeCycleConfigs.map((cfg) => {
              const gTheme = getGroupThemeClasses(cfg.groupId, groups);
              const draft = draftEdits[cfg.id] || {
                workshopName: cfg.workshopName,
                instructor: cfg.instructor,
                instructorRole: cfg.instructorRole || 'teacher',
                maxScore: String(cfg.maxScore),
                startTime: cfg.startTime || '08:00',
                endTime: cfg.endTime || '09:00',
                closeTime: cfg.closeTime || '',
                enabled: cfg.enabled,
              };
              const isUnlockedNow = Date.now() >= cfg.unlockTimestamp;

              return (
                <motion.div
                  key={cfg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`bg-[#050814] border ${gTheme.cardBorder} rounded-xl p-4 space-y-3`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${gTheme.badge}`}>
                        {getGroupDisplayName(cfg.groupId, groups, lang)}
                      </span>
                      <span className="text-[11px] font-mono text-cyan-300 font-bold">
                        {t.feedbackPeriodLabel} #{cfg.periodOrder}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                        {formatTimeRange(cfg.startTime, cfg.endTime, lang)}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        isUnlockedNow
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {isUnlockedNow
                        ? lang === 'ar'
                          ? 'مفتوح للطلاب'
                          : 'Unlocked'
                        : lang === 'ar'
                        ? `يفتح ${cfg.startTime}`
                        : `Unlocks ${cfg.startTime}`}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">
                        {lang === 'ar' ? 'اسم الورشة' : 'Workshop Name'}
                      </label>
                      <input
                        type="text"
                        value={draft.workshopName}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [cfg.id]: { ...draft, workshopName: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs font-bold text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {t.feedbackInstructorLabel}
                        </label>
                        <input
                          type="text"
                          value={draft.instructor}
                          placeholder={lang === 'ar' ? 'اسم المدرب' : 'Instructor'}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [cfg.id]: { ...draft, instructor: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-slate-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {lang === 'ar' ? 'الصفة' : 'Role'}
                        </label>
                        <select
                          value={draft.instructorRole}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [cfg.id]: {
                                ...draft,
                                instructorRole: e.target.value as InstructorRole,
                              },
                            }))
                          }
                          className="w-full px-2 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                        >
                          <option value="teacher">{t.roleTeacherLabel}</option>
                          <option value="young_instructor">{t.roleYoungInstructorLabel}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {lang === 'ar' ? 'الدرجة القصوى' : 'Max Score'}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          step="any"
                          value={draft.maxScore}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [cfg.id]: { ...draft, maxScore: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-[#080d22] border border-cyan-700/60 rounded-lg text-xs font-mono font-bold text-cyan-300 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {lang === 'ar' ? 'وقت الفتح (البداية)' : 'Unlock (Start)'}
                        </label>
                        <input
                          type="time"
                          value={draft.startTime}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [cfg.id]: { ...draft, startTime: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs font-mono text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {lang === 'ar' ? 'إغلاق التقييم (القاهرة)' : 'Close Time (Cairo)'}
                        </label>
                        <input
                          type="time"
                          value={draft.closeTime}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [cfg.id]: { ...draft, closeTime: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs font-mono text-amber-300"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [cfg.id]: { ...draft, enabled: e.target.checked },
                          }))
                        }
                        className="accent-emerald-500"
                      />
                      <span>{lang === 'ar' ? 'مفعل' : 'Enabled'}</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingConfigId === cfg.id}
                        onClick={() => handleDeleteConfig(cfg.id)}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 cursor-pointer"
                        title={lang === 'ar' ? 'حذف' : 'Delete'}
                      >
                        {deletingConfigId === cfg.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={savingConfigId === cfg.id}
                        onClick={() => handleSaveSingleConfig(cfg)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {savingConfigId === cfg.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{lang === 'ar' ? 'حفظ' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section C2: Core Workshops & Engineer Synchronization Across All Groups */}
      {coreWorkshopsList.length > 0 && (
        <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">{t.coreWorkshopsTitle}</h3>
              <p className="text-xs text-slate-400">{t.coreWorkshopsDesc}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {coreWorkshopsList.map((wk) => {
              const draft = coreEngineerDrafts[wk.key] || {
                engineerName: wk.engineerName,
                engineerRole: wk.engineerRole,
              };
              const isSavingWk = savingCoreWorkshopKey === wk.key;

              return (
                <div
                  key={wk.key}
                  className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        {localizeScheduleSubject(wk.workshopName, lang)}
                      </h4>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {wk.slots.map((slot, sIdx) => (
                          <span
                            key={`${wk.key}_${slot.groupId}_${sIdx}`}
                            className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-300"
                          >
                            {getGroupDisplayName(slot.groupId, groups, lang)} · {slot.startTime}–{slot.endTime}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {t.coreWorkshopsEngineerLabel}
                      </label>
                      <input
                        type="text"
                        list={`inst_suggestions_${wk.key}`}
                        value={draft.engineerName}
                        onChange={(e) =>
                          setCoreEngineerDrafts((prev) => ({
                            ...prev,
                            [wk.key]: { ...draft, engineerName: e.target.value },
                          }))
                        }
                        placeholder={lang === 'ar' ? 'اسم المهندس أو المدرب' : 'Engineer / Instructor name'}
                        className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                      />
                      <datalist id={`inst_suggestions_${wk.key}`}>
                        {instructors.map((inst) => (
                          <option key={inst.id} value={inst.name} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {lang === 'ar' ? 'الصفة' : 'Role'}
                      </label>
                      <select
                        value={draft.engineerRole}
                        onChange={(e) =>
                          setCoreEngineerDrafts((prev) => ({
                            ...prev,
                            [wk.key]: { ...draft, engineerRole: e.target.value as InstructorRole },
                          }))
                        }
                        className="w-full px-2.5 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                      >
                        <option value="teacher">{t.roleTeacherLabel}</option>
                        <option value="young_instructor">{t.roleYoungInstructorLabel}</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingWk}
                      onClick={() => handleSaveCoreWorkshopEngineer(wk)}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isSavingWk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{t.coreWorkshopsSaveBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section C1B: Customizable Evaluation Questions & Cairo Closing Deadline */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {lang === 'ar' ? 'تخصيص أسئلة التقييم ومواعيد الإغلاق (القاهرة)' : 'Custom Evaluation Questions & Cairo Closing Policy'}
              </h3>
              <p className="text-xs text-slate-400">
                {lang === 'ar'
                  ? 'أضف أو عدّل أسئلة التقييم التي تظهر للطلاب وحدد ما إذا كان وقت الإغلاق التلقائي إلزامياً.'
                  : 'Edit, enable/disable, or add evaluation questions and enforce automatic Africa/Cairo closing times.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#050814] border border-slate-800 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={requireClosingDeadline}
                onChange={(e) => setRequireClosingDeadline(e.target.checked)}
                className="accent-amber-500"
              />
              <span>
                {lang === 'ar' ? 'إغلاق تلقائي بعد وقت النهاية (القاهرة)' : 'Auto-close after end time (Cairo)'}
              </span>
            </label>

            <button
              type="button"
              onClick={() =>
                setEvalQuestions((prev) => [
                  ...prev,
                  {
                    id: `q_${Date.now().toString(36)}`,
                    labelAr: '',
                    labelEn: '',
                    required: true,
                    enabled: true,
                    order: prev.length + 1,
                  },
                ])
              }
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'سؤال جديد' : 'Add Question'}</span>
            </button>

            <button
              type="button"
              disabled={isSavingQuestions}
              onClick={handleSaveQuestions}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSavingQuestions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'حفظ الأسئلة' : 'Save Questions'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {evalQuestions.map((q, idx) => (
            <div
              key={q.id}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-[#050814] border border-slate-800 rounded-xl p-3"
            >
              <div className="md:col-span-4">
                <label className="block text-[10px] text-slate-500 mb-0.5">
                  {lang === 'ar' ? 'نص السؤال بالعربية' : 'Arabic Question Label'}
                </label>
                <input
                  type="text"
                  value={q.labelAr}
                  onChange={(e) =>
                    setEvalQuestions((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, labelAr: e.target.value } : item))
                    )
                  }
                  className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[10px] text-slate-500 mb-0.5">
                  {lang === 'ar' ? 'نص السؤال بالإنجليزية' : 'English Question Label'}
                </label>
                <input
                  type="text"
                  value={q.labelEn}
                  onChange={(e) =>
                    setEvalQuestions((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, labelEn: e.target.value } : item))
                    )
                  }
                  className="w-full px-2.5 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
              <div className="md:col-span-3 flex items-center gap-3 pt-2 md:pt-4">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={q.enabled}
                    onChange={(e) =>
                      setEvalQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, enabled: e.target.checked } : item))
                      )
                    }
                    className="accent-emerald-500"
                  />
                  <span>{lang === 'ar' ? 'مفعل' : 'Enabled'}</span>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) =>
                      setEvalQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, required: e.target.checked } : item))
                      )
                    }
                    className="accent-cyan-500"
                  />
                  <span>{lang === 'ar' ? 'إلزامي' : 'Required'}</span>
                </label>
              </div>
              <div className="md:col-span-1 flex justify-end pt-2 md:pt-4">
                {!q.coreKey && (
                  <button
                    type="button"
                    onClick={() => setEvalQuestions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 text-rose-400 border border-slate-800 cursor-pointer"
                    title={lang === 'ar' ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section C3: Instructors & Teacher Portal Access Management */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">
              {lang === 'ar' ? 'إدارة المدربين وبوابة التقييم' : 'Instructors & Portal Access'}
            </h3>
            <p className="text-xs text-slate-400">
              {lang === 'ar'
                ? 'أضف المدربين والمعلمين الشباب وحدد صلاحيات دخول كل مدرب لمراجعة تقييماته فقط.'
                : 'Manage Teachers and Young Instructors with scoped portal credentials for viewing their own workshop analytics.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveInstructor} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end bg-[#050814] border border-slate-800 rounded-xl p-4">
          <div>
            <label className="block text-[10px] font-bold text-slate-300 mb-1">
              {t.feedbackInstructorLabel} <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={newInstName}
              onChange={(e) => setNewInstName(e.target.value)}
              placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
              className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
              required
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-300 mb-1">
              {lang === 'ar' ? 'التصنيف' : 'Role'}
            </label>
            <select
              value={newInstRole}
              onChange={(e) => setNewInstRole(e.target.value as InstructorRole)}
              className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="teacher">{t.roleTeacherLabel}</option>
              <option value="young_instructor">{t.roleYoungInstructorLabel}</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-300 mb-1">
              {t.teacherIdentifierLabel}
            </label>
            <input
              type="text"
              value={newInstPortalId}
              onChange={(e) => setNewInstPortalId(e.target.value)}
              placeholder="e.g. inst_ahmed"
              className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-300 mb-1">
              {t.teacherPasscodeLabel}
            </label>
            <input
              type="password"
              value={newInstPasscode}
              onChange={(e) => setNewInstPasscode(e.target.value)}
              placeholder="••••••"
              className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white font-mono"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newInstPortalEnabled}
                onChange={(e) => setNewInstPortalEnabled(e.target.checked)}
                className="accent-purple-500"
              />
              <span>{lang === 'ar' ? 'بوابة' : 'Portal'}</span>
            </label>
            <button
              type="submit"
              disabled={isSavingInstructor}
              className="flex-1 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {isSavingInstructor ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'إضافة' : 'Add'}</span>
            </button>
          </div>
        </form>

        {instructors.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {instructors.map((inst) => (
              <div
                key={inst.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#050814] border border-slate-800 text-xs"
              >
                <span className="font-bold text-white">{inst.name}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    inst.role === 'young_instructor'
                      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                      : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                  }`}
                >
                  {inst.role === 'young_instructor' ? t.roleYoungInstructorLabel : t.roleTeacherLabel}
                </span>
                {inst.portalIdentifier && (
                  <span className="font-mono text-[10px] text-slate-400">({inst.portalIdentifier})</span>
                )}
                <button
                  type="button"
                  disabled={deletingInstructorId === inst.id}
                  onClick={() => handleDeleteInstructor(inst.id)}
                  className="text-rose-400 hover:text-rose-300 p-0.5 cursor-pointer"
                  title={t.deleteStudent}
                >
                  {deletingInstructorId === inst.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section D: Student Completion Progress, Submissions & Pending Tracker */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTrackingView('progress')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                trackingView === 'progress'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? `تقدم الشهادات (${filteredStudentProgress.length})`
                  : `Student Progress (${filteredStudentProgress.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTrackingView('submitted')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                trackingView === 'submitted'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? `الطلاب المُقيِّمون (${evaluatedStudentsList.length})`
                  : `Evaluated Students (${evaluatedStudentsList.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTrackingView('pending')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                trackingView === 'pending'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? `طلاب لم يسلموا بعد (${pendingRows.length})`
                  : `Pending Submissions (${pendingRows.length})`}
              </span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={trackingSearch}
              onChange={(e) => setTrackingSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث باسم الطالب أو الورشة...' : 'Filter by student or workshop...'}
              className="w-full ps-9 pe-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {trackingView === 'progress' ? (
          filteredStudentProgress.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-[#050814] border border-slate-800 rounded-xl">
              {lang === 'ar' ? 'لا يوجد طلاب مطابقون للبحث.' : 'No registered students match the filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-800 rounded-xl max-h-96">
              <table className="w-full text-xs text-left rtl:text-right">
                <thead className="bg-[#050814] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t.colName}</th>
                    <th className="px-4 py-3 font-semibold">{t.colGroup}</th>
                    <th className="px-4 py-3 font-semibold">
                      {lang === 'ar' ? 'تقدم التقييمات' : 'Feedback Progress'}
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      {lang === 'ar' ? 'حالة الشهادة' : 'Certificate Status'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredStudentProgress.map(({ student, progress }) => (
                    <tr key={student.id} className="hover:bg-slate-900/40">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-white">{student.fullName}</div>
                        <div className="text-[11px] font-mono text-cyan-400">
                          {formatStudentIdForDisplay(student.id, lang)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-200">
                        {getGroupDisplayName(student.group, groups, lang)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="font-bold text-cyan-300">
                            {progress.completedCount} / {progress.requiredCount}
                          </span>
                          <div className="w-20 h-1.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                            <div
                              className={`h-full ${
                                progress.certificateUnlocked ? 'bg-emerald-400' : 'bg-cyan-400'
                              }`}
                              style={{
                                width: `${
                                  progress.requiredCount > 0
                                    ? Math.min(100, Math.round((progress.completedCount / progress.requiredCount) * 100))
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {progress.certificateUnlocked && progress.certificate ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'متاحة' : 'Available'}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreviewCert(progress.certificate)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Award className="w-3 h-3" />
                              <span>{t.viewCertificateBtn}</span>
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-amber-300 text-[11px] font-bold">
                            <Lock className="w-3 h-3" />
                            <span>
                              {progress.allCompleted && !progress.attendanceEligible
                                ? lang === 'ar'
                                  ? 'مقفلة (بانتظار الحضور)'
                                  : 'Locked (Attendance)'
                                : lang === 'ar'
                                ? 'مقفلة'
                                : 'Locked'}
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : trackingView === 'submitted' ? (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#050814] border border-slate-800 rounded-xl p-3.5">
              <div>
                <h4 className="text-sm font-bold text-white">{t.studentEvalListTitle}</h4>
                <p className="text-[11px] text-slate-400">{t.studentEvalListSubtitle}</p>
              </div>
              <span className="text-xs font-mono text-emerald-300 font-bold">
                {evaluatedStudentsList.length} {lang === 'ar' ? 'طالب' : 'students'}
              </span>
            </div>

            {evaluatedStudentsList.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-[#050814] border border-slate-800 rounded-xl">
                {t.studentEvalEmpty}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-xs text-left rtl:text-right">
                    <thead className="bg-[#050814] text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-4 py-3 font-semibold">{t.colName}</th>
                        <th className="px-4 py-3 font-semibold">{t.colGroup}</th>
                        <th className="px-4 py-3 font-semibold">{t.studentEvalCompletedWorkshops}</th>
                        <th className="px-4 py-3 font-semibold">{t.studentEvalOverallOutOf10}</th>
                        <th className="px-4 py-3 font-semibold">{t.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {evaluatedStudentsList.map((entry) => {
                        const stProgress = studentProgressById.get(entry.studentId);
                        return (
                          <tr
                            key={entry.studentId}
                            onClick={() => setSelectedStudentEvalId(entry.studentId)}
                            className="hover:bg-slate-900/50 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-bold text-cyan-200 hover:underline">
                                {entry.studentName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {formatStudentIdForDisplay(entry.studentId, lang)}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-200">
                              {getGroupDisplayName(entry.groupId, groups, lang)}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-200">
                              {entry.submissions.length} / {stProgress?.requiredCount || entry.submissions.length}
                            </td>
                            <td className="px-4 py-3 font-mono font-black text-emerald-300 tabular-nums">
                              {entry.overallOutOf10.toFixed(1)} / 10
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedStudentEvalId(entry.studentId);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{t.studentEvalViewDetailsBtn}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Summary Footer showing each evaluated student's actual overall score /10 */}
                <div className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-300">
                    {t.studentEvalSummaryFooterTitle}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {evaluatedStudentsList.map((entry) => (
                      <button
                        key={`footer_${entry.studentId}`}
                        type="button"
                        onClick={() => setSelectedStudentEvalId(entry.studentId)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#080d22] hover:border-cyan-500/50 border border-slate-800 text-xs cursor-pointer transition-colors"
                      >
                        <span className="font-semibold text-white">{entry.studentName}</span>
                        <span className="font-mono font-bold text-emerald-300">
                          {entry.overallOutOf10.toFixed(1)} / 10
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : pendingRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-emerald-300 bg-[#050814] border border-slate-800 rounded-xl">
            {lang === 'ar'
              ? 'جميع الطلاب المسجلين أكملوا تقييماتهم المتاحة!'
              : 'All registered students have completed their assigned workshop feedback!'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050814] border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs">
              <span className="font-bold text-amber-200">
                {lang === 'ar'
                  ? `عدد الطلاب غير المسجلين لتقييماتهم: ${new Set(pendingRows.map((r) => r.student.id)).size} طالب (${pendingRows.length} تقييم معلق)`
                  : `${new Set(pendingRows.map((r) => r.student.id)).size} student(s) have not completed ${pendingRows.length} pending workshop evaluation(s)`}
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-800 rounded-xl max-h-96">
              <table className="w-full text-xs text-left rtl:text-right">
                <thead className="bg-[#050814] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t.colName}</th>
                    <th className="px-4 py-3 font-semibold">{t.colGroup}</th>
                    <th className="px-4 py-3 font-semibold">{lang === 'ar' ? 'الورشة المعلقة' : 'Pending Workshop'}</th>
                    <th className="px-4 py-3 font-semibold">{t.timeColumn}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {pendingRows.slice(0, 100).map(({ student, config }) => (
                    <tr key={`${student.id}_${config.id}`} className="hover:bg-slate-900/40">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-white">{student.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {formatStudentIdForDisplay(student.id, lang)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-200">
                        {getGroupDisplayName(student.group, groups, lang)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-200">
                        {localizeScheduleSubject(config.workshopName, lang)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-400">
                        {localizeScheduleDay(config.day, lang)} · {formatTimeRange(config.startTime, config.endTime, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Archive & Start Next Event Confirmation Modal */}
      {showArchiveModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#080d22] border border-amber-500/40 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {lang === 'ar' ? 'أرشفة الدورة وبدء فعالية جديدة' : 'Archive Event Cycle & Start Next Event'}
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {lang === 'ar'
                    ? 'سيتم حفظ إحصائيات الطلاب الحاليين في الأرشيف وتجهيز قائمة التسجيل للفعالية القادمة، مع الاحتفاظ الكامل بجميع الشهادات وسجل التقييمات السابقة.'
                    : 'Current event registrations will be summarized into Event Cycle History and cleared for the next event, while ALL previously earned Certificates and Feedback Records remain permanently preserved.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleArchiveCycle} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'معرف الدورة الجديدة (اختياري)' : 'Next Cycle ID (Optional)'}
                </label>
                <input
                  type="text"
                  value={nextCycleNameInput}
                  onChange={(e) => setNextCycleNameInput(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: دورة_2026_2' : 'e.g. cycle_2026_2'}
                  className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  {lang === 'ar' ? 'تاريخ الفعالية الجديدة' : 'Next Event Date'}
                </label>
                <input
                  type="date"
                  value={nextEventDateInput}
                  onChange={(e) => setNextEventDateInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowArchiveModal(false)}
                  disabled={isArchiving}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isArchiving}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isArchiving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{lang === 'ar' ? 'تأكيد الأرشفة والبدء' : 'Confirm Archive & Advance'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Individual Student Evaluation Detail Modal */}
      {selectedStudentEval && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#090f28] border-2 border-cyan-500/40 rounded-2xl p-6 max-w-3xl w-full shadow-2xl relative my-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setSelectedStudentEvalId(null)}
              className="sticky top-0 float-end w-8 h-8 rounded-full bg-slate-800/90 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-xs font-bold text-cyan-400 mb-1">{t.studentEvalModalTitle}</div>
                <h3 className="text-xl font-black text-white">{selectedStudentEval.studentName}</h3>
                <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-slate-400 mt-1">
                  <span className="text-cyan-300 font-bold">
                    {formatStudentIdForDisplay(selectedStudentEval.studentId, lang)}
                  </span>
                  <span>•</span>
                  <span>{getGroupDisplayName(selectedStudentEval.groupId, groups, lang)}</span>
                </div>
              </div>

              <div className="bg-[#050814] border border-emerald-500/40 rounded-xl px-4 py-2.5 text-center">
                <div className="text-[10px] text-slate-400">{t.studentEvalOverallOutOf10}</div>
                <div className="text-2xl font-black font-mono text-emerald-300">
                  {selectedStudentEval.overallOutOf10.toFixed(1)} / 10
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {selectedStudentEval.submissions.map((sub) => {
                const avg = computeSubmissionAverageRating(sub);
                const outOf10 = Math.round(avg * 2 * 10) / 10;
                const criteriaList: Array<[keyof FeedbackRatingsPayload, string]> = [
                  ['clarity', t.evalCriterionClarity],
                  ['subjectKnowledge', t.evalCriterionKnowledge],
                  ['communication', t.evalCriterionCommunication],
                  ['organization', t.evalCriterionOrganization],
                  ['questionHandling', t.evalCriterionQuestions],
                  ['overallExperience', t.evalCriterionOverall],
                ];

                return (
                  <div
                    key={sub.id}
                    className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
                      <div>
                        <h4 className="text-sm sm:text-base font-bold text-white">
                          {localizeScheduleSubject(sub.workshopName, lang)}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>
                            {sub.instructor
                              ? localizeInstructorName(sub.instructor, lang)
                              : '—'}
                          </span>
                          {sub.instructorRole && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 border border-slate-700 text-cyan-300">
                              {sub.instructorRole === 'young_instructor'
                                ? t.roleYoungInstructorLabel
                                : t.roleTeacherLabel}
                            </span>
                          )}
                          <span>·</span>
                          <span className="font-mono">
                            {new Date(sub.submittedAt).toLocaleString(
                              lang === 'ar' ? 'ar-EG' : 'en-US'
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono font-bold text-xs">
                          {outOf10.toFixed(1)} / 10
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {sub.questionAnswers && sub.questionAnswers.length > 0
                        ? sub.questionAnswers.map((qa) => (
                            <div
                              key={qa.id}
                              className="bg-[#080d22] border border-slate-800/80 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-slate-300">{lang === 'ar' ? qa.labelAr : qa.labelEn}</span>
                              <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 shrink-0">
                                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                <span>{qa.rating > 0 ? `${qa.rating} / 5` : '—'}</span>
                              </span>
                            </div>
                          ))
                        : criteriaList.map(([field, label]) => {
                            const val = Number((sub.ratings as any)?.[field] ?? 0);
                            return (
                              <div
                                key={field}
                                className="bg-[#080d22] border border-slate-800/80 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-300">{label}</span>
                                <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 shrink-0">
                                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                  <span>{val > 0 ? `${val} / 5` : '—'}</span>
                                </span>
                              </div>
                            );
                          })}
                    </div>

                    <div className="bg-[#080d22] border border-slate-800/80 rounded-lg p-3 text-xs space-y-1">
                      <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{t.studentEvalWrittenComment}</span>
                      </div>
                      <p className="text-slate-200 leading-relaxed">
                        {sub.comment?.trim() ? sub.comment : t.studentEvalNoComment}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}

      <CertificateModal
        certificate={previewCert}
        lang={lang}
        onClose={() => setPreviewCert(null)}
      />
    </div>
  );
};
