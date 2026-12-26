import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import {
  Student,
  Language,
  EducationalStage,
  GroupType,
  AttendanceStatus,
  ScheduleGroup,
  ScheduleEntry,
  SubjectItem,
  EventConfig,
  FeedbackControlConfig,
  WorkshopFeedbackConfig,
  FeedbackSubmission,
  StudentCertificate,
  OrganizerAnnouncement,
  ExcelImportSummary,
} from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { securityService } from '../services/securityService';
import { scheduleService } from '../services/scheduleService';
import { subjectService } from '../services/subjectService';
import {
  computeStudentFeedbackProgress,
  feedbackService,
} from '../services/feedbackService';
import { QRCodeCard } from '../components/QRCodeCard';
import { ScheduleManager } from '../components/ScheduleManager';
import { SubjectManager } from '../components/SubjectManager';
import { FeedbackAdminPanel } from '../components/FeedbackAdminPanel';
import { CertificateDesignerPanel } from '../components/CertificateDesignerPanel';

const QRScannerView = lazy(() =>
  import('../components/QRScannerView').then((m) => ({ default: m.QRScannerView }))
);
const AdminAnalyticsCharts = lazy(() =>
  import('../components/AdminAnalyticsCharts').then((m) => ({ default: m.AdminAnalyticsCharts }))
);
const EvaluationAnalyticsDashboard = lazy(() =>
  import('../components/EvaluationAnalyticsDashboard').then((m) => ({
    default: m.EvaluationAnalyticsDashboard,
  }))
);
const ExcelStudentImportModal = lazy(() =>
  import('../components/ExcelStudentImportModal').then((m) => ({
    default: m.ExcelStudentImportModal,
  }))
);
import { BrandLogo } from '../components/BrandLogo';
import { brandingService, SiteBrandingConfig } from '../services/brandingService';
import { countdownService, CountdownConfig } from '../services/countdownService';
import { announcementService } from '../services/announcementService';
import { AnnouncementManager } from '../components/AnnouncementManager';
import { PlatformIdentityAdminPanel } from '../components/admin/PlatformIdentityAdminPanel';
import { MembershipAdminPanel } from '../components/admin/MembershipAdminPanel';
import { EventsAdminPanel } from '../components/admin/EventsAdminPanel';
import { TeamMembersAdminPanel } from '../components/admin/TeamMembersAdminPanel';
import { VideosAdminPanel } from '../components/admin/VideosAdminPanel';
import { GalleryAdminPanel } from '../components/admin/GalleryAdminPanel';
import { AcademyAdminPanel } from '../components/admin/AcademyAdminPanel';
import { PushNotificationsAdminPanel } from '../components/admin/PushNotificationsAdminPanel';
import { SeoAdminPanel } from '../components/admin/SeoAdminPanel';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { formatPhoneForDisplay, isValidE164Phone, normalizeE164Phone } from '../utils/phoneUtils';
import {
  formatStudentIdForDisplay,
  localizeAttendanceStatus,
  localizeGradeLabel,
  localizeRawClassroomDisplay,
  localizeStandardClassLabel,
} from '../utils/strictLocalization';
import {
  Calendar,
  Users,
  UserCheck,
  UserX,
  Clock,
  Search,
  Download,
  Trash2,
  LogOut,
  Camera,
  Settings,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  X,
  AlertTriangle,
  QrCode,
  Sparkles,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Loader2,
  Pencil,
  Power,
  ArrowUpDown,
  RotateCcw,
  SlidersHorizontal,
  Layers,
  BookOpen,
  ImagePlus,
  Upload,
  Award,
  Palette,
  UserPlus,
  Phone,
  GraduationCap,
  Megaphone,
  FileSpreadsheet,
  BarChart3,
  HardDrive,
  Save,
  Globe,
  CalendarRange,
  Video,
  Images,
  BookOpenCheck,
  BellRing,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  normalizeClassroom,
  compareClasses,
  extractUniqueGrades,
  extractUniqueClasses,
  matchesGradeFilter,
  matchesClassFilter,
} from '../utils/classNormalizer';

interface AdminDashboardPageProps {
  lang: Language;
  onLogout: () => void;
  onSelectStudent: (student: Student) => void;
  onPreviewToast?: (kind: 'announcement' | 'reminder') => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  lang,
  onLogout,
  onSelectStudent,
  onPreviewToast,
}) => {
  const t = translations[lang];

  const [activeTab, setActiveTab] = useState<
    | 'students'
    | 'subjects'
    | 'schedule'
    | 'announcements'
    | 'scanner'
    | 'feedback'
    | 'analytics'
    | 'certificate_designer'
    | 'platform_identity'
    | 'events_mgr'
    | 'membership_apps'
    | 'team_mgr'
    | 'videos_mgr'
    | 'gallery_mgr'
    | 'academy_mgr'
    | 'push_mgr'
    | 'seo_mgr'
    | 'settings'
  >('students');
  const [eventConfig, setEventConfig] = useState<EventConfig>({
    registrationOpen: true,
    registrationDeadline: null,
    activeCycleId: 'cycle_2026_1',
    eventName: 'techvibe',
    eventNameAr: 'techvibe',
  });
  const [students, setStudents] = useState<Student[]>(storageService.getCachedStudents());
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => scheduleService.getCachedGroups());
  const [sessions, setSessions] = useState<ScheduleEntry[]>(() => scheduleService.getCachedSessions());
  const [subjects, setSubjects] = useState<SubjectItem[]>(() => subjectService.getCachedSubjects());
  const [feedbackControl, setFeedbackControl] = useState<FeedbackControlConfig | null>(null);
  const [feedbackConfigs, setFeedbackConfigs] = useState<WorkshopFeedbackConfig[]>([]);
  const [feedbackSubmissions, setFeedbackSubmissions] = useState<FeedbackSubmission[]>([]);
  const [studentCertificates, setStudentCertificates] = useState<StudentCertificate[]>([]);
  const [announcements, setAnnouncements] = useState<OrganizerAnnouncement[]>(() =>
    announcementService.getCachedAnnouncements()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | EducationalStage>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AttendanceStatus>('ALL');
  const [isSyncing, setIsSyncing] = useState(false);

  // Smart Class & Grade Recognition Filters and Natural Sorting
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [classSortOrder, setClassSortOrder] = useState<'none' | 'asc' | 'desc'>('asc');

  // Registration Open / Close Control
  const [isRegistrationOpen, setIsRegistrationOpen] = useState<boolean>(true);
  const [isUpdatingRegStatus, setIsUpdatingRegStatus] = useState<boolean>(false);

  // Password Change Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passwordChangeStatus, setPasswordChangeStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Danger Zone / Delete All Data State
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deleteAdminPassword, setDeleteAdminPassword] = useState('');
  const [deleteConfirmationPhrase, setDeleteConfirmationPhrase] = useState('');
  const [isDeletingData, setIsDeletingData] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccessNotice, setDeleteSuccessNotice] = useState<string | null>(null);
  const [showDeletePasswordToggle, setShowDeletePasswordToggle] = useState(false);

  // Modals
  const [viewingStudent, setViewingStudent] = useState<Student | null>(null);
  const [confirmStatusChange, setConfirmStatusChange] = useState<{
    student: Student;
    newStatus: AttendanceStatus;
  } | null>(null);

  // Edit Student State
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editStudentPhone, setEditStudentPhone] = useState('');
  const [editParentPhone, setEditParentPhone] = useState('');
  const [editStage, setEditStage] = useState<EducationalStage>('primary');
  const [editClassroom, setEditClassroom] = useState('');
  const [editGroup, setEditGroup] = useState<GroupType>('A');
  const [editAttendanceStatus, setEditAttendanceStatus] = useState<AttendanceStatus>('not_checked');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccessNotice, setEditSuccessNotice] = useState<string | null>(null);

  // Admin Manual Student Registration Modal State
  const [showAdminRegisterModal, setShowAdminRegisterModal] = useState(false);
  const [adminRegFullName, setAdminRegFullName] = useState('');
  const [adminRegStudentPhone, setAdminRegStudentPhone] = useState('');
  const [adminRegParentPhone, setAdminRegParentPhone] = useState('');
  const [adminRegStage, setAdminRegStage] = useState<EducationalStage>('preparatory');
  const [adminRegClassroom, setAdminRegClassroom] = useState('');
  const [isAdminRegistering, setIsAdminRegistering] = useState(false);
  const [adminRegError, setAdminRegError] = useState<string | null>(null);
  const [adminRegSuccessStudent, setAdminRegSuccessStudent] = useState<Student | null>(null);

  // Individual Delete Student State
  const [deletingStudent, setDeletingStudent] = useState<Student | null>(null);
  const [isDeletingSingleStudent, setIsDeletingSingleStudent] = useState(false);
  const [deleteSingleError, setDeleteSingleError] = useState<string | null>(null);

  // Site Branding / Homepage Visual Showcase (Staged Preview + Publish)
  const [siteBranding, setSiteBranding] = useState<SiteBrandingConfig>(() =>
    brandingService.getCachedBranding()
  );
  const [stagedShowcaseImage, setStagedShowcaseImage] = useState<{
    dataUrl: string;
    mime: string;
  } | null>(null);
  const [isUploadingShowcase, setIsUploadingShowcase] = useState(false);
  const [showcaseNotice, setShowcaseNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Dynamic Countdown Timer Control
  const [liveCountdown, setLiveCountdown] = useState<CountdownConfig>(() =>
    countdownService.getCachedCountdown()
  );
  const [cdYear, setCdYear] = useState<number>(() => countdownService.getCachedCountdown().year);
  const [cdMonth, setCdMonth] = useState<number>(() => countdownService.getCachedCountdown().month);
  const [cdDay, setCdDay] = useState<number>(() => countdownService.getCachedCountdown().day);
  const [cdHour, setCdHour] = useState<number>(() => countdownService.getCachedCountdown().hour);
  const [cdMinute, setCdMinute] = useState<number>(() => countdownService.getCachedCountdown().minute);
  const cdFormSyncedRef = useRef(false);
  const [isSavingCountdown, setIsSavingCountdown] = useState(false);
  const [countdownNotice, setCountdownNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [adminNowTick, setAdminNowTick] = useState<number>(() => Date.now());

  // Excel Student Import Modal
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);

  // System Backup & Recovery
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Global Table Feedback Toast
  const [tableNotice, setTableNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Connect real-time Firestore listener with clean unsubscribe
  useEffect(() => {
    storageService
      .ensureAdminSession()
      .then((valid) => {
        if (!valid) onLogout();
      })
      .catch(() => {});
    setIsSyncing(true);
    const unsubscribeStudents = storageService.subscribeToStudents((liveStudents) => {
      setStudents(liveStudents);
      setIsSyncing(false);
    });

    const unsubscribeRegStatus = storageService.subscribeToRegistrationStatus((isOpen) => {
      setIsRegistrationOpen(isOpen);
    });

    const unsubscribeGroups = scheduleService.subscribeToGroups((liveGroups) => {
      setGroups(liveGroups);
    });

    const unsubscribeSessions = scheduleService.subscribeToSessions((liveSessions) => {
      setSessions(liveSessions);
    });

    const unsubscribeSubjects = subjectService.subscribeToSubjects((liveSubjects) => {
      setSubjects(liveSubjects);
    });

    const unsubscribeBranding = brandingService.subscribeToSiteBranding((nextBranding) => {
      setSiteBranding(nextBranding);
    });

    const unsubscribeCountdown = countdownService.subscribeToCountdownConfig((nextCd) => {
      setLiveCountdown(nextCd);
      if (!cdFormSyncedRef.current && nextCd.updatedAt) {
        cdFormSyncedRef.current = true;
        setCdYear(nextCd.year);
        setCdMonth(nextCd.month);
        setCdDay(nextCd.day);
        setCdHour(nextCd.hour);
        setCdMinute(nextCd.minute);
      }
    });

    const unsubscribeEventConfig = feedbackService.subscribeToEventConfig((cfg) => {
      setEventConfig(cfg);
    });

    const unsubscribeFeedbackCtrl = feedbackService.subscribeToFeedbackControl(setFeedbackControl);
    const unsubscribeFeedbackCfgs = feedbackService.subscribeToFeedbackConfigs(setFeedbackConfigs);
    const unsubscribeFeedbackSubs = feedbackService.subscribeToAllSubmissions(setFeedbackSubmissions);
    const unsubscribeAllCerts = feedbackService.subscribeToAllCertificates(setStudentCertificates);
    const unsubscribeAnnouncements = announcementService.subscribeToAnnouncements(setAnnouncements);

    return () => {
      unsubscribeStudents();
      unsubscribeRegStatus();
      unsubscribeGroups();
      unsubscribeSessions();
      unsubscribeSubjects();
      unsubscribeBranding();
      unsubscribeCountdown();
      unsubscribeEventConfig();
      unsubscribeFeedbackCtrl();
      unsubscribeFeedbackCfgs();
      unsubscribeFeedbackSubs();
      unsubscribeAllCerts();
      unsubscribeAnnouncements();
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'settings') return;
    const timer = setInterval(() => setAdminNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeTab]);

  // Keep day valid when month/year changes
  const daysInSelectedMonth = useMemo(() => {
    return new Date(cdYear, cdMonth, 0).getDate();
  }, [cdYear, cdMonth]);

  useEffect(() => {
    if (cdDay > daysInSelectedMonth) {
      setCdDay(daysInSelectedMonth);
    }
  }, [daysInSelectedMonth, cdDay]);

  const datePickerValue = `${String(cdYear).padStart(4, '0')}-${String(cdMonth).padStart(2, '0')}-${String(
    Math.min(cdDay, daysInSelectedMonth)
  ).padStart(2, '0')}`;
  const timePickerValue = `${String(cdHour).padStart(2, '0')}:${String(cdMinute).padStart(2, '0')}`;

  const handleDatePickerChange = (val: string) => {
    const parts = val.split('-').map((n) => parseInt(n, 10));
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      setCdYear(parts[0]);
      setCdMonth(parts[1]);
      setCdDay(parts[2]);
    }
  };

  const handleTimePickerChange = (val: string) => {
    const parts = val.split(':').map((n) => parseInt(n, 10));
    if (parts.length === 2 && !parts.some(Number.isNaN)) {
      setCdHour(Math.max(0, Math.min(23, parts[0])));
      setCdMinute(Math.max(0, Math.min(59, parts[1])));
    }
  };

  const handleSaveCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCountdownNotice(null);
    setIsSavingCountdown(true);

    const res = await countdownService.saveCountdownConfig({
      enabled: true,
      year: cdYear,
      month: cdMonth,
      day: Math.min(cdDay, daysInSelectedMonth),
      hour: cdHour,
      minute: cdMinute,
    });

    setIsSavingCountdown(false);

    if (!res.success) {
      setCountdownNotice({
        type: 'error',
        message:
          res.error === 'UNAUTHORIZED_ADMIN'
            ? lang === 'ar'
              ? 'انتهت صلاحية جلسة المسؤول. يرجى تسجيل الدخول مجدداً.'
              : 'Administrator authorization required. Please log in again.'
            : t.countdownInvalidDate,
      });
      setTimeout(() => setCountdownNotice(null), 5000);
      return;
    }

    cdFormSyncedRef.current = true;
    setCountdownNotice({
      type: 'success',
      message: t.countdownSaveSuccess,
    });
    setTimeout(() => setCountdownNotice(null), 4500);
  };

  const handleDisableCountdown = async () => {
    setCountdownNotice(null);
    setIsSavingCountdown(true);

    const res = await countdownService.saveCountdownConfig({
      enabled: false,
      year: cdYear,
      month: cdMonth,
      day: Math.min(cdDay, daysInSelectedMonth),
      hour: cdHour,
      minute: cdMinute,
    });

    setIsSavingCountdown(false);

    if (!res.success) {
      setCountdownNotice({
        type: 'error',
        message:
          res.error === 'UNAUTHORIZED_ADMIN'
            ? lang === 'ar'
              ? 'انتهت صلاحية جلسة المسؤول. يرجى تسجيل الدخول مجدداً.'
              : 'Administrator authorization required. Please log in again.'
            : t.countdownInvalidDate,
      });
      setTimeout(() => setCountdownNotice(null), 5000);
      return;
    }

    setCountdownNotice({
      type: 'success',
      message: t.countdownDisableSuccess,
    });
    setTimeout(() => setCountdownNotice(null), 4500);
  };

  const handleSelectShowcaseImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setShowcaseNotice(null);
    setIsUploadingShowcase(true);
    const res = await brandingService.prepareImagePreview(file);
    setIsUploadingShowcase(false);

    if (!res.success || !res.dataUrl || !res.mime) {
      let msg =
        lang === 'ar'
          ? 'تعذر تجهيز الصورة للمعاينة. تأكد من الصيغة المدعومة والحجم المناسب.'
          : 'Failed to prepare image preview. Ensure format is supported and size is under 10MB.';
      if (res.error === 'INVALID_IMAGE_TYPE') {
        msg =
          lang === 'ar'
            ? 'يُسمح فقط باختيار ملفات الصور المعتمدة.'
            : 'Only PNG, JPG, and WEBP image files are accepted.';
      }
      setShowcaseNotice({ type: 'error', message: msg });
      setTimeout(() => setShowcaseNotice(null), 5000);
      return;
    }

    setStagedShowcaseImage({ dataUrl: res.dataUrl, mime: res.mime });
  };

  const handlePublishStagedImage = async () => {
    if (!stagedShowcaseImage) return;
    setShowcaseNotice(null);
    setIsUploadingShowcase(true);
    const res = await brandingService.publishHomepageImage(
      stagedShowcaseImage.dataUrl,
      stagedShowcaseImage.mime
    );
    setIsUploadingShowcase(false);

    if (!res.success) {
      setShowcaseNotice({
        type: 'error',
        message:
          res.error === 'UNAUTHORIZED_ADMIN'
            ? lang === 'ar'
              ? 'صلاحية المسؤول مطلوبة لنشر الصورة.'
              : 'Administrator authorization required to publish image.'
            : lang === 'ar'
            ? 'تعذر نشر الصورة في قاعدة البيانات.'
            : 'Failed to publish homepage image.',
      });
      setTimeout(() => setShowcaseNotice(null), 5000);
      return;
    }

    setStagedShowcaseImage(null);
    setShowcaseNotice({
      type: 'success',
      message:
        lang === 'ar'
          ? 'تم نشر الصورة الرئيسية للموقع بنجاح ومزامنتها فوراً لدى جميع الزوار.'
          : 'Homepage showcase image published and synced live to all visitors.',
    });
    setTimeout(() => setShowcaseNotice(null), 4000);
  };

  const handleDiscardStagedImage = () => {
    setStagedShowcaseImage(null);
    setShowcaseNotice(null);
  };

  const handleRemoveShowcaseImage = async () => {
    setShowcaseNotice(null);
    setIsUploadingShowcase(true);
    const res = await brandingService.removeHomepageImage();
    setIsUploadingShowcase(false);

    if (!res.success) {
      setShowcaseNotice({
        type: 'error',
        message:
          res.error === 'UNAUTHORIZED_ADMIN'
            ? lang === 'ar'
              ? 'صلاحية المسؤول مطلوبة لإزالة الصورة.'
              : 'Administrator authorization required.'
            : lang === 'ar'
            ? 'تعذر إزالة الصورة.'
            : 'Failed to remove showcase image.',
      });
      setTimeout(() => setShowcaseNotice(null), 4000);
      return;
    }

    setStagedShowcaseImage(null);
    setShowcaseNotice({
      type: 'success',
      message:
        lang === 'ar'
          ? 'تمت إزالة الصورة المخصصة واستعادة الإطار الرسمي للشعار.'
          : 'Custom homepage image removed; official brand frame restored.',
    });
    setTimeout(() => setShowcaseNotice(null), 4000);
  };

  const handleDownloadFullBackup = async () => {
    setBackupNotice(null);
    setIsExportingBackup(true);
    const res = await feedbackService.exportFullBackup();
    setIsExportingBackup(false);

    if (!res.success || !res.backup) {
      setBackupNotice({
        type: 'error',
        message:
          res.error ||
          (lang === 'ar' ? 'فشل تصدير النسخة الاحتياطية.' : 'Failed to export database backup.'),
      });
      setTimeout(() => setBackupNotice(null), 5000);
      return;
    }

    try {
      const jsonStr = JSON.stringify(res.backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `techvibe-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setBackupNotice({
        type: 'success',
        message:
          lang === 'ar'
            ? 'تم تنزيل ملف النسخة الاحتياطية الكاملة بنجاح.'
            : 'Full JSON backup downloaded successfully.',
      });
      setTimeout(() => setBackupNotice(null), 4500);
    } catch {
      setBackupNotice({
        type: 'error',
        message: lang === 'ar' ? 'تعذر إنشاء ملف التنزيل.' : 'Failed to trigger backup download.',
      });
    }
  };

  const handleMergeRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupNotice(null);
    setIsRestoringBackup(true);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
        setIsRestoringBackup(false);
        setBackupNotice({
          type: 'error',
          message:
            lang === 'ar'
              ? 'ملف النسخة الاحتياطية غير صالح أو لا يحتوي على مجموعات بيانات.'
              : 'Invalid backup JSON file: missing collections object.',
        });
        return;
      }

      const res = await feedbackService.restoreFullBackup({
        backup: parsed,
        mode: 'merge',
      });
      setIsRestoringBackup(false);

      if (!res.success) {
        setBackupNotice({
          type: 'error',
          message:
            res.error ||
            (lang === 'ar' ? 'فشل استعادة النسخة الاحتياطية.' : 'Backup merge-restore failed.'),
        });
        return;
      }

      setBackupNotice({
        type: 'success',
        message:
          lang === 'ar'
            ? `تمت استعادة ودمج ${res.restoredDocs ?? 0} سجل بنجاح دون حذف البيانات الحالية.`
            : `Successfully merge-restored ${res.restoredDocs ?? 0} records without deleting existing data.`,
      });
      setTimeout(() => setBackupNotice(null), 5500);
    } catch {
      setIsRestoringBackup(false);
      setBackupNotice({
        type: 'error',
        message:
          lang === 'ar'
            ? 'تعذر قراءة ملف JSON المحدد.'
            : 'Unable to parse the selected JSON backup file.',
      });
    }
  };

  const handleToggleRegistration = async () => {
    setIsUpdatingRegStatus(true);
    const targetStatus = !isRegistrationOpen;
    const res = await storageService.toggleRegistrationStatus(targetStatus);
    setIsUpdatingRegStatus(false);

    if (!res.success) {
      setTableNotice({
        type: 'error',
        message: res.error || 'Failed to update registration status',
      });
      setTimeout(() => setTableNotice(null), 4000);
      return;
    }

    setTableNotice({
      type: 'success',
      message: targetStatus ? t.registrationOpenSuccess : t.registrationClosedSuccess,
    });
    setTimeout(() => setTableNotice(null), 4500);
  };

  // Compute Statistics
  const totalCount = students.length;
  const presentCount = students.filter((s) => s.attendanceStatus === 'present').length;
  const absentCount = students.filter((s) => s.attendanceStatus === 'absent').length;
  const notCheckedCount = students.filter((s) => s.attendanceStatus === 'not_checked').length;
  const attendanceRate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  const allKnownGroups = useMemo(() => {
    const map = new Map<string, ScheduleGroup>();
    groups.forEach((g) => map.set(g.id, g));
    students.forEach((s) => {
      if (s.group && !map.has(s.group)) {
        map.set(s.group, {
          id: s.group,
          name: s.group,
          color: 'cyan',
          order: 999,
        });
      }
    });
    return Array.from(map.values());
  }, [groups, students]);

  // Dynamic smart grades and classes computed from all live students
  const availableGrades = React.useMemo(() => extractUniqueGrades(students, lang), [students, lang]);
  const availableClasses = React.useMemo(
    () => extractUniqueClasses(students, gradeFilter, lang),
    [students, gradeFilter, lang]
  );

  // Filtered Students
  const filteredStudents = React.useMemo(() => {
    return students.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = s.fullName.toLowerCase().includes(q);
        const matchId = s.id.toLowerCase().includes(q);
        const matchStudentPhone = s.studentPhone.includes(q);
        const matchParentPhone = s.parentPhone.includes(q);
        const classInfo = normalizeClassroom(s.classroom);
        const matchClass =
          s.classroom.toLowerCase().includes(q) ||
          classInfo.standardizedClass.toLowerCase().includes(q) ||
          classInfo.standardizedGrade.toLowerCase().includes(q);
        if (!matchName && !matchId && !matchStudentPhone && !matchParentPhone && !matchClass) {
          return false;
        }
      }

      if (stageFilter !== 'ALL' && s.stage !== stageFilter) return false;
      if (groupFilter !== 'ALL' && s.group !== groupFilter) return false;
      if (statusFilter !== 'ALL' && s.attendanceStatus !== statusFilter) return false;

      // Smart Grade Filter (e.g. S3, S4, etc.)
      if (gradeFilter !== 'ALL' && !matchesGradeFilter(s, gradeFilter)) return false;

      // Smart Class Filter (e.g. S3/1, S4/1, etc.)
      if (classFilter !== 'ALL' && !matchesClassFilter(s, classFilter)) return false;

      return true;
    });
  }, [students, searchQuery, stageFilter, groupFilter, statusFilter, gradeFilter, classFilter]);

  // Naturally Sorted Students (Grade number first: S1, S2, S3... then section: S3/1, S3/2...)
  const displayStudents = React.useMemo(() => {
    const list = [...filteredStudents];
    if (classSortOrder === 'asc') {
      list.sort((a, b) => compareClasses(normalizeClassroom(a.classroom), normalizeClassroom(b.classroom)));
    } else if (classSortOrder === 'desc') {
      list.sort((a, b) => compareClasses(normalizeClassroom(b.classroom), normalizeClassroom(a.classroom)));
    }
    return list;
  }, [filteredStudents, classSortOrder]);

  const studentProgressMap = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentFeedbackProgress>>();
    for (const s of students) {
      map.set(
        s.id,
        computeStudentFeedbackProgress(
          s,
          allKnownGroups,
          feedbackConfigs,
          feedbackSubmissions,
          studentCertificates,
          feedbackControl
        )
      );
    }
    return map;
  }, [students, allKnownGroups, feedbackConfigs, feedbackSubmissions, studentCertificates, feedbackControl]);

  const handleGradeFilterChange = (newGrade: string) => {
    setGradeFilter(newGrade);
    if (newGrade !== 'ALL' && classFilter !== 'ALL') {
      const cls = availableClasses.find((c) => c.standardizedClass === classFilter);
      if (!cls || cls.grade !== newGrade) {
        setClassFilter('ALL');
      }
    }
  };

  const handleClassFilterChange = (newClass: string) => {
    setClassFilter(newClass);
    if (newClass !== 'ALL') {
      const info = normalizeClassroom(newClass);
      if (info.standardizedGrade && info.standardizedGrade !== 'Other') {
        setGradeFilter(info.standardizedGrade);
      }
    }
  };

  const handleToggleClassSort = () => {
    setClassSortOrder((prev) => {
      if (prev === 'none') return 'asc';
      if (prev === 'asc') return 'desc';
      return 'none';
    });
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStageFilter('ALL');
    setGroupFilter('ALL');
    setStatusFilter('ALL');
    setGradeFilter('ALL');
    setClassFilter('ALL');
    setClassSortOrder('asc');
  };

  const handleUpdateStatus = async (studentId: string, status: AttendanceStatus) => {
    const res = await storageService.updateAttendance(studentId, status, 'Admin Manual');
    if (!res.success) {
      setTableNotice({ type: 'error', message: res.error || 'Failed to update attendance' });
      setTimeout(() => setTableNotice(null), 4000);
      return;
    }

    setTableNotice({
      type: 'success',
      message: lang === 'ar' ? 'تم تحديث حالة الحضور في قاعدة البيانات بنجاح' : 'Attendance updated in database successfully',
    });
    setTimeout(() => setTableNotice(null), 3000);

    if (viewingStudent && viewingStudent.id === studentId) {
      const updated = await storageService.getStudentById(studentId);
      setViewingStudent(updated);
    }
  };

  const handlePromptStatusChange = (student: Student, newStatus: AttendanceStatus) => {
    if (student.attendanceStatus !== 'not_checked') {
      setConfirmStatusChange({ student, newStatus });
    } else {
      handleUpdateStatus(student.id, newStatus);
    }
  };

  const handleRefreshData = async () => {
    setIsSyncing(true);
    setTableNotice(null);
    try {
      const valid = await storageService.ensureAdminSession();
      if (!valid) {
        onLogout();
        return;
      }
      const live = await storageService.refreshAdminStudents();
      setStudents(live);
    } catch {
      // ignore
    } finally {
      setIsSyncing(false);
    }
  };

  const mapStudentMutationError = (errorCode?: string): string | null => {
    if (!errorCode) return null;
    if (errorCode === 'INVALID_NAME') return t.errNameRequired;
    if (errorCode === 'INVALID_STUDENT_PHONE') return t.errStudentPhoneInvalid;
    if (errorCode === 'INVALID_PARENT_PHONE') return t.errParentPhoneInvalid;
    if (errorCode === 'SAME_PHONE') return t.errPhonesSame;
    if (errorCode === 'INVALID_STAGE') return t.errStageRequired;
    if (errorCode === 'INVALID_CLASSROOM') return t.errClassroomRequired;
    if (errorCode === 'DUPLICATE_PHONE') return t.errPhoneExists;
    if (errorCode === 'DUPLICATE_STUDENT') return t.errDuplicateStudent;
    if (errorCode === 'REGISTRATION_CLOSED') return t.errRegistrationClosed;
    return errorCode;
  };

  const handleOpenAdminRegisterModal = () => {
    setAdminRegFullName('');
    setAdminRegStudentPhone('');
    setAdminRegParentPhone('');
    setAdminRegStage('preparatory');
    setAdminRegClassroom('');
    setAdminRegError(null);
    setAdminRegSuccessStudent(null);
    setShowAdminRegisterModal(true);
  };

  const handleSubmitAdminRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminRegError(null);
    setAdminRegSuccessStudent(null);

    if (!adminRegFullName.trim() || adminRegFullName.trim().length < 2) {
      setAdminRegError(t.errNameRequired);
      return;
    }

    const trimmedStudent = adminRegStudentPhone.trim();
    const normalizedStudent = trimmedStudent ? normalizeE164Phone(trimmedStudent) : '';
    if (trimmedStudent && !isValidE164Phone(normalizedStudent)) {
      setAdminRegError(t.errStudentPhoneInvalid);
      return;
    }

    const trimmedParent = adminRegParentPhone.trim();
    const normalizedParent = normalizeE164Phone(trimmedParent);
    if (!trimmedParent || !isValidE164Phone(normalizedParent)) {
      setAdminRegError(t.errParentPhoneInvalid);
      return;
    }

    if (normalizedStudent && normalizedStudent === normalizedParent) {
      setAdminRegError(t.errPhonesSame);
      return;
    }

    if (!adminRegClassroom.trim()) {
      setAdminRegError(t.errClassroomRequired);
      return;
    }

    setIsAdminRegistering(true);
    const res = await storageService.registerStudent(
      {
        fullName: adminRegFullName,
        studentPhone: adminRegStudentPhone,
        parentPhone: adminRegParentPhone,
        stage: adminRegStage,
        classroom: adminRegClassroom,
      },
      { isAdmin: true }
    );
    setIsAdminRegistering(false);

    if (!res.success || !res.student) {
      setAdminRegError(mapStudentMutationError(res.error) || t.errEditFailed);
      return;
    }

    setAdminRegSuccessStudent(res.student);
    setStudents(storageService.getCachedStudents());
    setAdminRegFullName('');
    setAdminRegStudentPhone('');
    setAdminRegParentPhone('');
    setAdminRegClassroom('');
    setTableNotice({ type: 'success', message: t.adminRegisterSuccess });
    setTimeout(() => setTableNotice(null), 4000);
  };

  const handleStartEditStudent = (student: Student) => {
    setEditingStudent(student);
    setEditFullName(student.fullName);
    setEditStudentPhone(student.studentPhone || '');
    setEditParentPhone(student.parentPhone || '');
    setEditStage(student.stage);
    setEditClassroom(student.classroom);
    setEditGroup(student.group);
    setEditAttendanceStatus(student.attendanceStatus);
    setEditError(null);
    setEditSuccessNotice(null);
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    setIsSavingEdit(true);
    setEditError(null);
    setEditSuccessNotice(null);

    const res = await storageService.updateStudent(editingStudent.id, {
      fullName: editFullName,
      studentPhone: editStudentPhone,
      parentPhone: editParentPhone,
      stage: editStage,
      classroom: editClassroom,
      group: editGroup,
      attendanceStatus: editAttendanceStatus,
    });

    setIsSavingEdit(false);

    if (!res.success) {
      setEditError(mapStudentMutationError(res.error) || t.errEditFailed);
      return;
    }

    setEditSuccessNotice(t.studentUpdatedSuccess);
    if (viewingStudent && viewingStudent.id === editingStudent.id && res.student) {
      setViewingStudent(res.student);
    }

    setTimeout(() => {
      setEditingStudent(null);
      setTableNotice({ type: 'success', message: t.studentUpdatedSuccess });
      setTimeout(() => setTableNotice(null), 4000);
    }, 900);
  };

  const handleConfirmDeleteSingleStudent = async () => {
    if (!deletingStudent) return;

    setIsDeletingSingleStudent(true);
    setDeleteSingleError(null);

    const res = await storageService.deleteStudent(deletingStudent.id);
    setIsDeletingSingleStudent(false);

    if (!res.success) {
      setDeleteSingleError(res.error || t.errDeleteFailed);
      return;
    }

    setDeletingStudent(null);
    setTableNotice({
      type: 'success',
      message: t.studentDeletedSuccess,
    });
    setTimeout(() => setTableNotice(null), 4000);
  };

  const isGoogleAdminOwner = securityService.isGoogleAdminSignedIn();

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeStatus(null);

    // Validation
    if (!isGoogleAdminOwner && !currentPassword) {
      setPasswordChangeStatus({ type: 'error', message: t.errCurrentPasswordIncorrect });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordChangeStatus({ type: 'error', message: t.errNewPasswordLength });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordChangeStatus({ type: 'error', message: t.errPasswordsDoNotMatch });
      return;
    }
    if (currentPassword && newPassword === currentPassword) {
      setPasswordChangeStatus({ type: 'error', message: t.errSameAsCurrent });
      return;
    }

    setIsUpdatingPassword(true);

    try {
      const result = await securityService.changePassword(currentPassword, newPassword);
      setIsUpdatingPassword(false);

      if (!result.success) {
        if (result.error === 'INCORRECT_CURRENT_PASSWORD') {
          setPasswordChangeStatus({ type: 'error', message: t.errCurrentPasswordIncorrect });
        } else if (result.error === 'SAME_AS_CURRENT') {
          setPasswordChangeStatus({ type: 'error', message: t.errSameAsCurrent });
        } else {
          setPasswordChangeStatus({ type: 'error', message: t.errNewPasswordLength });
        }
        return;
      }

      // Success
      setPasswordChangeStatus({
        type: 'success',
        message: t.passwordChangedSuccess,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setIsUpdatingPassword(false);
      setPasswordChangeStatus({
        type: 'error',
        message: 'Failed to update security credentials.',
      });
    }
  };

  const handleDeleteAllData = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    const trimmedPhrase = deleteConfirmationPhrase.trim();
    if (trimmedPhrase !== t.deletePhraseExpected && trimmedPhrase !== 'DELETE ALL DATA' && trimmedPhrase !== 'حذف جميع البيانات') {
      setDeleteError(t.errDeletePhrase);
      return;
    }

    if (!deleteAdminPassword) {
      setDeleteError(t.errDeletePassword);
      return;
    }

    setIsDeletingData(true);

    try {
      const result = await storageService.deleteAllEventData(
        deleteAdminPassword,
        deleteConfirmationPhrase
      );

      if (!result.success) {
        setIsDeletingData(false);
        if (result.error === 'INVALID_PASSWORD') {
          setDeleteError(t.errDeletePassword);
        } else if (result.error === 'INVALID_CONFIRMATION_PHRASE') {
          setDeleteError(t.errDeletePhrase);
        } else {
          setDeleteError(
            lang === 'ar'
              ? 'تعذر مسح بيانات الفعالية من قاعدة البيانات.'
              : result.error || 'Failed to delete event data.'
          );
        }
        return;
      }

      // Success
      setStudents([]);
      setIsDeletingData(false);
      setShowDeleteAllModal(false);
      setDeleteAdminPassword('');
      setDeleteConfirmationPhrase('');
      setDeleteSuccessNotice(t.deleteSuccessMessage);
    } catch (err: any) {
      setIsDeletingData(false);
      setDeleteError(
        lang === 'ar'
          ? 'حدث خطأ أثناء تصفير البيانات.'
          : err?.message || 'Error occurred while resetting data.'
      );
    }
  };

  return (
    <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Top Banner & Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3.5">
          <BrandLogo lang={lang} size="sm" />
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-cyan-400 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.platformTagline}</span>
              <span className="text-slate-600">·</span>
              <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{lang === 'ar' ? 'قاعدة البيانات السحابية متصلة' : 'Cloud Firestore Active'}</span>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {lang === 'ar' ? 'لوحة تحكم المسؤول وإدارة الحضور' : 'Admin Operations & Attendance Portal'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          {/* Logout */}
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            title={t.logoutBtn}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.logoutBtn}</span>
          </button>
        </div>
      </div>

      {/* Horizontal Administrator Navigation Cards (Replaces Admin Native Menu) */}
      <nav aria-label={t.adminNavHeader} className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-bold text-[var(--hv-ink-muted)]">
            {t.adminNavHeader}
          </span>
        </div>
        {(() => {
          const adminDestinations: Array<{
            id:
              | 'students'
              | 'subjects'
              | 'schedule'
              | 'announcements'
              | 'scanner'
              | 'feedback'
              | 'analytics'
              | 'certificate_designer'
              | 'platform_identity'
              | 'events_mgr'
              | 'membership_apps'
              | 'team_mgr'
              | 'videos_mgr'
              | 'gallery_mgr'
              | 'academy_mgr'
              | 'push_mgr'
              | 'seo_mgr'
              | 'settings';
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            accent?: 'amber' | 'cyan';
          }> = [
            { id: 'students', label: t.tabStudents, icon: Users },
            { id: 'subjects', label: t.tabSubjects, icon: BookOpen },
            { id: 'schedule', label: t.tabSchedule, icon: Calendar },
            { id: 'announcements', label: t.tabAnnouncements, icon: Megaphone, accent: 'cyan' },
            { id: 'scanner', label: t.tabScanner, icon: Camera },
            { id: 'feedback', label: t.tabFeedbackSettings, icon: Award, accent: 'amber' },
            { id: 'analytics', label: t.tabEvaluationAnalytics, icon: BarChart3, accent: 'cyan' },
            { id: 'certificate_designer', label: t.tabCertificateDesigner, icon: Palette, accent: 'amber' },
            { id: 'platform_identity', label: lang === 'ar' ? 'الهوية، الجروب والمسابقة' : 'Identity, Invite & Competition', icon: Globe, accent: 'cyan' },
            { id: 'events_mgr', label: lang === 'ar' ? 'إدارة الفعاليات الميدانية' : 'Events Manager', icon: CalendarRange, accent: 'cyan' },
            { id: 'membership_apps', label: lang === 'ar' ? 'طلبات الانضمام للفريق' : 'Team Applications', icon: UserPlus },
            { id: 'team_mgr', label: lang === 'ar' ? 'إدارة أعضاء الفريق' : 'Team Members Directory', icon: Users },
            { id: 'videos_mgr', label: lang === 'ar' ? 'الفيديوهات التعليمية' : 'Educational Videos', icon: Video },
            { id: 'gallery_mgr', label: lang === 'ar' ? 'معرض صور الفعاليات' : 'Events Gallery', icon: Images },
            { id: 'academy_mgr', label: 'TEKVORY', icon: BookOpenCheck, accent: 'amber' },
            { id: 'push_mgr', label: lang === 'ar' ? 'الإشعارات الفورية (Push)' : 'Web Push Center', icon: BellRing, accent: 'cyan' },
            { id: 'seo_mgr', label: lang === 'ar' ? 'تحسين محركات البحث (SEO)' : 'SEO Diagnostics', icon: Search, accent: 'cyan' },
            { id: 'settings', label: t.tabSettings, icon: Settings },
          ];

          return (
            <div className="flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1.5 no-scrollbar sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:overflow-visible">
              {adminDestinations.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    data-active={isActive ? 'true' : 'false'}
                    aria-current={isActive ? 'page' : undefined}
                    className="group hv-nav-card min-w-[150px] sm:min-w-0 snap-start rounded-2xl px-3 py-2.5 flex flex-col justify-between gap-2 min-h-[64px] cursor-pointer text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                          item.accent === 'amber'
                            ? 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/30'
                            : 'bg-cyan-500/12 text-[var(--hv-accent-cyan)] border-cyan-500/25'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      {isActive && (
                        <span className="w-2 h-2 rounded-full bg-[var(--hv-accent-cyan)] shrink-0" />
                      )}
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold leading-snug line-clamp-1 w-full">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })()}
      </nav>

      {/* Dynamic Registration Open / Close Database Control */}
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        className={`p-4 sm:p-5 rounded-2xl border transition-all ${
          isRegistrationOpen
            ? 'bg-gradient-to-r from-emerald-950/30 via-[#07131e] to-[#080d22] border-emerald-500/30 shadow-lg shadow-emerald-950/20'
            : 'bg-gradient-to-r from-rose-950/40 via-[#18090f] to-[#080d22] border-rose-500/40 shadow-lg shadow-rose-950/30'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                isRegistrationOpen
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
              }`}
            >
              <Power className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 className="text-base font-bold text-white tracking-tight">
                  {t.registrationControlTitle}
                </h2>
                {/* Live Status Badge */}
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    isRegistrationOpen
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isRegistrationOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                    }`}
                  />
                  <span>
                    {isRegistrationOpen ? t.registrationOpenBadge : t.registrationClosedBadge}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                {t.registrationControlDesc}
              </p>
            </div>
          </div>

          {/* Single Toggle Button */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleToggleRegistration}
              disabled={isUpdatingRegStatus}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all shadow-md disabled:opacity-50 ${
                isRegistrationOpen
                  ? 'bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white shadow-rose-950/50'
                  : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-950/50'
              }`}
            >
              {isUpdatingRegStatus ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>{t.updatingRegistrationStatus}</span>
                </>
              ) : isRegistrationOpen ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>{t.closeRegistrationBtn}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{t.openRegistrationBtn}</span>
                </>
              )}
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* KPI & Summary Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: t.totalStudents, val: totalCount, color: 'text-white', icon: Users, iconColor: 'text-cyan-400', border: 'border-slate-800' },
          { label: t.presentCount, val: presentCount, color: 'text-emerald-300', icon: UserCheck, iconColor: 'text-emerald-400', border: 'border-emerald-500/30' },
          { label: t.absentCount, val: absentCount, color: 'text-rose-300', icon: UserX, iconColor: 'text-rose-400', border: 'border-rose-500/30' },
          { label: t.pendingCount, val: notCheckedCount, color: 'text-slate-300', icon: Clock, iconColor: 'text-slate-400', border: 'border-slate-800' },
          ...allKnownGroups.map((grp) => {
            const theme = getGroupThemeClasses(grp.color, allKnownGroups);
            const count = students.filter((s) => s.group === grp.id).length;
            return {
              label: getGroupDisplayName(grp.id, allKnownGroups, lang),
              val: count,
              color: theme.text,
              icon: Sparkles,
              iconColor: theme.text,
              border: theme.cardBorder,
            };
          }),
        ].map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03, duration: 0.3 }}
              className={`aurora-card border ${card.border} rounded-xl p-3.5 shadow-sm hover:border-cyan-500/40 transition-all`}
            >
              <div className="flex items-center gap-1.5 text-slate-400 text-[11px] mb-1 truncate">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${card.iconColor}`} />
                <span className="truncate">{card.label}</span>
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono tabular-nums ${card.color}`}>
                {card.val}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Global Admin Feedback Notice */}
      {tableNotice && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2.5 ${
            tableNotice.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {tableNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{tableNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setTableNotice(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* Tab: Dynamic Main Subjects Management */}
      {activeTab === 'subjects' && (
        <SubjectManager
          lang={lang}
          subjects={subjects}
          sessions={sessions}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {/* Tab: Dynamic Schedule & Groups */}
      {activeTab === 'schedule' && (
        <ScheduleManager
          lang={lang}
          groups={groups}
          sessions={sessions}
          onNotify={(msg) => {
            setTableNotice({ type: 'success', message: msg });
            setTimeout(() => setTableNotice(null), 4500);
          }}
        />
      )}

      {/* Tab: Organizer Announcements & Live Toast Alerts */}
      {activeTab === 'announcements' && (
        <AnnouncementManager
          lang={lang}
          groups={allKnownGroups}
          announcements={announcements}
          onPreviewToast={onPreviewToast}
        />
      )}

      {/* Tab: Feedback & Settings */}
      {activeTab === 'feedback' && (
        <FeedbackAdminPanel
          lang={lang}
          students={students}
          groups={groups}
          sessions={sessions}
          eventConfig={eventConfig}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {/* Tab: Evaluation Analytics */}
      {activeTab === 'analytics' && (
        <Suspense fallback={<div className="aurora-card rounded-2xl p-10 text-center text-sm text-[var(--hv-ink-muted)]">{lang === 'ar' ? 'جارٍ تحميل التحليلات...' : 'Loading analytics...'}</div>}>
          <EvaluationAnalyticsDashboard scope="admin" lang={lang} groups={allKnownGroups} />
        </Suspense>
      )}

      {/* Tab: Certificate Design Editor */}
      {activeTab === 'certificate_designer' && (
        <CertificateDesignerPanel
          lang={lang}
          students={students}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5500);
          }}
        />
      )}

      {/* Tab: Live QR Scanner */}
      {activeTab === 'scanner' && (
        <Suspense fallback={<div className="aurora-card rounded-2xl p-10 text-center text-sm text-[var(--hv-ink-muted)]">{lang === 'ar' ? 'جارٍ تحميل ماسح QR...' : 'Loading QR scanner...'}</div>}>
          <QRScannerView lang={lang} onStudentUpdated={() => {}} />
        </Suspense>
      )}

      {activeTab === 'platform_identity' && (
        <PlatformIdentityAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'events_mgr' && (
        <EventsAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'membership_apps' && (
        <MembershipAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'team_mgr' && (
        <TeamMembersAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'videos_mgr' && (
        <VideosAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'gallery_mgr' && (
        <GalleryAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'academy_mgr' && (
        <AcademyAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'push_mgr' && (
        <PushNotificationsAdminPanel
          lang={lang}
          onNotify={(msg, type = 'success') => {
            setTableNotice({ type, message: msg });
            setTimeout(() => setTableNotice(null), 5000);
          }}
        />
      )}

      {activeTab === 'seo_mgr' && <SeoAdminPanel lang={lang} />}

      {/* Tab: Admin Settings (Change Password & Registration Control) */}
      {activeTab === 'settings' && (
        <div className="max-w-xl mx-auto space-y-6">
          {/* Registration Access Database Control Card */}
          <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-3 mb-5 border-b border-slate-800 pb-4">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                  isRegistrationOpen
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                <Power className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-white">{t.registrationControlTitle}</h3>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      isRegistrationOpen
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isRegistrationOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                      }`}
                    />
                    <span>
                      {isRegistrationOpen ? t.registrationOpenBadge : t.registrationClosedBadge}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{t.registrationControlDesc}</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#050814] border border-slate-800 mb-5 text-xs text-slate-300 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{t.registrationStatusLabel}</span>
                <span className="font-bold text-white">
                  {isRegistrationOpen
                    ? (lang === 'ar' ? 'مفتوح (يُسمح بالتسجيل)' : 'OPEN (Accepting Students)')
                    : (lang === 'ar' ? 'مغلق (حظر التسجيل وعرض التنبيه)' : 'CLOSED (Blocked & Announcement Visible)')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'يتم حفظ هذه الحالة مباشرة في قاعدة البيانات السحابية وتتحدث فورياً لدى جميع زوار الموقع.'
                  : 'Saved to Firestore (adminSettings/eventConfig.registrationOpen) and updates in real-time across all visitors.'}
              </p>
            </div>

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleToggleRegistration}
              disabled={isUpdatingRegStatus}
              className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg disabled:opacity-50 ${
                isRegistrationOpen
                  ? 'bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white shadow-rose-950/40'
                  : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-950/40'
              }`}
            >
              {isUpdatingRegStatus ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>{t.updatingRegistrationStatus}</span>
                </>
              ) : isRegistrationOpen ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>{t.closeRegistrationBtn}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{t.openRegistrationBtn}</span>
                </>
              )}
            </motion.button>
          </div>

          {/* Homepage Visual Showcase Image Manager Card (Exclusive to Admin Dashboard) */}
          <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 flex items-center justify-center shrink-0">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">{t.homepageImageTitle}</h3>
                  <p className="text-xs text-slate-400">{t.homepageImageDesc}</p>
                </div>
              </div>

              {stagedShowcaseImage ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t.homepageImagePendingBadge}</span>
                </span>
              ) : (
                siteBranding.homepageImageDataUrl && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t.homepageImagePublishedBadge}</span>
                  </span>
                )
              )}
            </div>

            {showcaseNotice && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                  showcaseNotice.type === 'success'
                    ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                    : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
                }`}
              >
                {showcaseNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{showcaseNotice.message}</span>
              </div>
            )}

            <div className="rounded-2xl bg-[#040712] border border-slate-800 p-4 flex items-center justify-center min-h-[180px] max-h-[280px] overflow-hidden relative">
              {stagedShowcaseImage ? (
                <img
                  src={stagedShowcaseImage.dataUrl}
                  alt={t.homepageImagePendingBadge}
                  className="max-h-[240px] w-auto object-contain rounded-xl ring-2 ring-amber-400/50"
                />
              ) : siteBranding.homepageImageDataUrl ? (
                <img
                  src={siteBranding.homepageImageDataUrl}
                  alt={t.homepageImagePublishedBadge}
                  className="max-h-[240px] w-auto object-contain rounded-xl"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2.5 text-center py-4">
                  <BrandLogo lang={lang} size="lg" />
                  <p className="text-xs text-slate-400">
                    {lang === 'ar'
                      ? 'يتم حالياً عرض الإطار الرسمي للشعار دون صورة مخصصة.'
                      : 'Currently displaying the official logo showcase frame.'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all">
                {isUploadingShowcase ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-cyan-400" />
                )}
                <span>
                  {siteBranding.homepageImageDataUrl || stagedShowcaseImage
                    ? t.homepageImageReplaceBtn
                    : t.homepageImageSelectBtn}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  disabled={isUploadingShowcase}
                  onChange={handleSelectShowcaseImage}
                  className="hidden"
                />
              </label>

              {stagedShowcaseImage && (
                <>
                  <button
                    type="button"
                    disabled={isUploadingShowcase}
                    onClick={handlePublishStagedImage}
                    className="flex-1 min-w-[170px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-emerald-950/40"
                  >
                    {isUploadingShowcase ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>{t.homepageImagePublishBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isUploadingShowcase}
                    onClick={handleDiscardStagedImage}
                    className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span>{t.homepageImageDiscardBtn}</span>
                  </button>
                </>
              )}

              {siteBranding.homepageImageDataUrl && (
                <button
                  type="button"
                  disabled={isUploadingShowcase}
                  onClick={handleRemoveShowcaseImage}
                  className="py-2.5 px-4 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 disabled:opacity-50 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.homepageImageRemoveBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Dynamic Editable Countdown Timer Control Card */}
          <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">{t.countdownControlTitle}</h3>
                  <p className="text-xs text-slate-400 max-w-md">{t.countdownControlDesc}</p>
                </div>
              </div>

              {(() => {
                const isActive = liveCountdown.enabled && liveCountdown.targetTimestamp > adminNowTick;
                const hasStarted = liveCountdown.enabled && liveCountdown.targetTimestamp > 0 && liveCountdown.targetTimestamp <= adminNowTick;
                return (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : hasStarted
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isActive ? 'bg-emerald-400 animate-pulse' : hasStarted ? 'bg-cyan-400' : 'bg-slate-500'
                      }`}
                    />
                    <span>
                      {isActive
                        ? t.countdownStatusActive
                        : hasStarted
                        ? t.countdownStatusStarted
                        : t.countdownStatusDisabled}
                    </span>
                  </span>
                );
              })()}
            </div>

            {countdownNotice && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                  countdownNotice.type === 'success'
                    ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                    : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
                }`}
              >
                {countdownNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{countdownNotice.message}</span>
              </div>
            )}

            <form onSubmit={handleSaveCountdown} className="space-y-4">
              {/* Native Date & Time Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.countdownDatePickerLabel}
                  </label>
                  <input
                    type="date"
                    value={datePickerValue}
                    onChange={(e) => handleDatePickerChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.countdownTimePickerLabel}
                  </label>
                  <input
                    type="time"
                    value={timePickerValue}
                    onChange={(e) => handleTimePickerChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Explicit Day, Month, Year, Hour, Minute Selectors */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    {t.countdownDayLabel}
                  </label>
                  <select
                    value={Math.min(cdDay, daysInSelectedMonth)}
                    onChange={(e) => setCdDay(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white font-mono focus:outline-none"
                  >
                    {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {String(d).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    {t.countdownMonthLabel}
                  </label>
                  <select
                    value={cdMonth}
                    onChange={(e) => setCdMonth(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white font-mono focus:outline-none"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    {t.countdownYearLabel}
                  </label>
                  <select
                    value={cdYear}
                    onChange={(e) => setCdYear(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white font-mono focus:outline-none"
                  >
                    {Array.from({ length: 10 }, (_, i) => 2025 + i).map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    {t.countdownHourLabel}
                  </label>
                  <select
                    value={cdHour}
                    onChange={(e) => setCdHour(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white font-mono focus:outline-none"
                  >
                    {Array.from({ length: 24 }, (_, i) => i).map((hr) => (
                      <option key={hr} value={hr}>
                        {String(hr).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    {t.countdownMinuteLabel}
                  </label>
                  <select
                    value={cdMinute}
                    onChange={(e) => setCdMinute(Number(e.target.value))}
                    className="w-full px-2.5 py-2 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white font-mono focus:outline-none"
                  >
                    {Array.from({ length: 60 }, (_, i) => i).map((min) => (
                      <option key={min} value={min}>
                        {String(min).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Selected Target Summary & Live Preview */}
              {(() => {
                const draftTarget = new Date(
                  cdYear,
                  cdMonth - 1,
                  Math.min(cdDay, daysInSelectedMonth),
                  cdHour,
                  cdMinute,
                  0,
                  0
                );
                const draftDiff = draftTarget.getTime() - adminNowTick;
                const dDays = Math.max(0, Math.floor(draftDiff / 86400000));
                const dHours = Math.max(0, Math.floor((draftDiff % 86400000) / 3600000));
                const dMins = Math.max(0, Math.floor((draftDiff % 3600000) / 60000));
                const dSecs = Math.max(0, Math.floor((draftDiff % 60000) / 1000));

                return (
                  <div className="p-3.5 rounded-xl bg-[#050814] border border-slate-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-slate-300 flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>
                        {draftTarget.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-cyan-300">
                      {draftDiff > 0
                        ? lang === 'ar'
                          ? `${dDays}ي : ${String(dHours).padStart(2, '0')}س : ${String(dMins).padStart(2, '0')}د : ${String(dSecs).padStart(2, '0')}ث`
                          : `${dDays}d : ${String(dHours).padStart(2, '0')}h : ${String(dMins).padStart(2, '0')}m : ${String(dSecs).padStart(2, '0')}s`
                        : lang === 'ar'
                        ? 'موعد قديم أو حالي (سيظهر رسالة الانطلاق)'
                        : 'Past/Current (Shows Event Started)'}
                    </div>
                  </div>
                );
              })()}

              {/* Action Buttons (Always Editable, Zero Lock) */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={isSavingCountdown}
                  className="flex-1 min-w-[190px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-cyan-950/40"
                >
                  {isSavingCountdown ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.countdownSavingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-4 h-4" />
                      <span>{t.countdownSaveActivateBtn}</span>
                    </>
                  )}
                </button>

                {liveCountdown.enabled && (
                  <button
                    type="button"
                    disabled={isSavingCountdown}
                    onClick={handleDisableCountdown}
                    className="py-2.5 px-4 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 disabled:opacity-50 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Power className="w-4 h-4" />
                    <span>{t.countdownDisableBtn}</span>
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-3 mb-6 border-b border-slate-800 pb-4">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">{t.changePasswordTitle}</h3>
                <p className="text-xs text-slate-400">{t.changePasswordDesc}</p>
              </div>
            </div>

            {/* Notification Banner */}
            {passwordChangeStatus && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`mb-6 p-4 rounded-xl border flex items-start gap-3 ${
                  passwordChangeStatus.type === 'success'
                    ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                    : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
                }`}
              >
                {passwordChangeStatus.type === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <span className="text-xs sm:text-sm font-medium leading-relaxed">
                  {passwordChangeStatus.message}
                </span>
              </motion.div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-5">
              {/* Current Password */}
              {!isGoogleAdminOwner ? (
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.currentPasswordLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                      <Lock className="w-4 h-4 text-slate-400" />
                    </div>
                    <input
                      type={showCurrentPass ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={t.currentPasswordPlaceholder}
                      className="w-full ps-10 pe-11 py-2.5 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass(!showCurrentPass)}
                      className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-cyan-200 text-xs">
                  {lang === 'ar'
                    ? 'تم التحقق من هويتك كمالك عبر Google؛ يمكنك تعيين كلمة مرور جديدة للوحة التحكم مباشرة.'
                    : 'Verified via Owner Google Sign-In — you can set a new dashboard password directly.'}
                </div>
              )}

              {/* New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1.5">
                  {t.newPasswordLabel} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                    <KeyRound className="w-4 h-4 text-cyan-400" />
                  </div>
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t.newPasswordPlaceholder}
                    className="w-full ps-10 pe-11 py-2.5 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {lang === 'ar' ? 'يجب أن لا تقل عن 6 أحرف أو أرقام' : 'Minimum 6 characters'}
                </p>
              </div>

              {/* Confirm New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1.5">
                  {t.confirmNewPasswordLabel} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t.confirmNewPasswordPlaceholder}
                    className="w-full ps-10 pe-11 py-2.5 bg-[#050814] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass(!showConfirmPass)}
                    className="absolute inset-y-0 end-0 flex items-center pe-3.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <motion.button
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="w-full py-3 px-4 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                >
                  {isUpdatingPassword ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{t.savingPassword}</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>{t.saveNewPassword}</span>
                    </>
                  )}
                </motion.button>
              </div>
            </form>
          </div>

          {/* System Backup & Recovery Card */}
          <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">{t.backupTitle}</h3>
                <p className="text-xs text-slate-400">{t.backupSubtitle}</p>
              </div>
            </div>

            {backupNotice && (
              <div
                className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs ${
                  backupNotice.type === 'success'
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                }`}
              >
                {backupNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{backupNotice.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadFullBackup}
                disabled={isExportingBackup || isRestoringBackup}
                className="py-3 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-cyan-950/40"
              >
                {isExportingBackup ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{t.backupDownloadBtn}</span>
              </button>

              <label className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all">
                {isRestoringBackup ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                ) : (
                  <Upload className="w-4 h-4 text-emerald-400" />
                )}
                <span>{t.backupRestoreBtn}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={isRestoringBackup || isExportingBackup}
                  onChange={handleMergeRestoreBackupFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Danger Zone Card */}
          <div className="bg-gradient-to-b from-[#18090d] to-[#080d22] border-2 border-rose-500/40 rounded-2xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="flex items-center gap-3 mb-6 border-b border-rose-900/40 pb-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-rose-200">{t.dangerZoneTitle}</h3>
                <p className="text-xs text-rose-300/70">{t.dangerZoneSubtitle}</p>
              </div>
            </div>

            {/* Success notification if just wiped */}
            {deleteSuccessNotice && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6 p-4 rounded-xl border bg-emerald-950/70 border-emerald-500/50 text-emerald-200 flex items-start gap-3"
              >
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-xs sm:text-sm font-medium leading-relaxed">
                  {deleteSuccessNotice}
                </span>
              </motion.div>
            )}

            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/40 text-xs text-rose-200/90 leading-relaxed mb-6 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <span>{t.dangerZoneWarningNotice}</span>
            </div>

            <div className="pt-1">
              <motion.button
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteAdminPassword('');
                  setDeleteConfirmationPhrase('');
                  setShowDeleteAllModal(true);
                }}
                className="w-full py-3 px-4 bg-gradient-to-r from-rose-700 to-red-600 hover:from-rose-600 hover:to-red-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-rose-900/30 flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t.deleteAllDataBtn}</span>
              </motion.button>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Student Management & Attendance */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          {/* Registration Trends & Workshop Participation Analytics (Recharts) */}
          <Suspense fallback={<div className="aurora-card rounded-2xl p-8 text-center text-xs text-[var(--hv-ink-muted)]">{lang === 'ar' ? 'جارٍ تحميل الرسوم البيانية...' : 'Loading charts...'}</div>}>
            <AdminAnalyticsCharts
              students={students}
              groups={allKnownGroups}
              lang={lang}
            />
          </Suspense>

          {/* Action Toolbar */}
          <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Search Bar */}
              <div className="relative flex-1">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-500">
                  <Search className="w-4 h-4 text-cyan-400" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full ps-10 pe-4 py-2.5 bg-[#040714] border border-slate-800 focus:border-cyan-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
                />
              </div>

              {/* Data Operations */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenAdminRegisterModal}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md shadow-emerald-950/40"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t.adminRegisterBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowExcelImportModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t.excelImportBtn}</span>
                </button>

                <button
                  onClick={() => storageService.exportCSV(displayStudents, lang)}
                  disabled={students.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 bg-cyan-700 hover:bg-cyan-600 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-sm shadow-cyan-950"
                  title={t.exportCSV}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.exportCSV}</span>
                </button>

                <button
                  onClick={handleRefreshData}
                  disabled={isSyncing}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  title={lang === 'ar' ? 'تحديث السجلات من قاعدة البيانات' : 'Refresh records from Cloud Firestore'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-cyan-400' : 'text-slate-400'}`} />
                  <span className="hidden sm:inline">{lang === 'ar' ? 'تحديث السجلات' : 'Refresh Data'}</span>
                </button>
              </div>
            </div>

            {/* Smart Filters and Sorting Control Bar */}
            <div className="space-y-3 pt-3 border-t border-slate-800/80 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* 1. Smart Grade Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-cyan-400 font-semibold flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{t.filterGrade}</span>
                  </span>
                  <select
                    value={gradeFilter}
                    onChange={(e) => handleGradeFilterChange(e.target.value)}
                    className={`border rounded-lg px-2.5 py-1 text-xs focus:outline-none font-semibold ${
                      gradeFilter !== 'ALL'
                        ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200 shadow-sm shadow-cyan-950'
                        : 'bg-[#040714] border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="ALL">{t.allGrades}</option>
                    {availableGrades.map((g) => (
                      <option key={g.grade} value={g.grade}>
                        {g.label} ({g.count})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Smart Standardized Class Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-cyan-400 font-semibold flex items-center gap-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{t.filterClass}</span>
                  </span>
                  <select
                    value={classFilter}
                    onChange={(e) => handleClassFilterChange(e.target.value)}
                    className={`border rounded-lg px-2.5 py-1 text-xs focus:outline-none font-bold font-mono ${
                      classFilter !== 'ALL'
                        ? 'bg-cyan-950/90 border-cyan-400 text-cyan-200 shadow-sm shadow-cyan-950'
                        : 'bg-[#040714] border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="ALL">{t.allClasses}</option>
                    {availableClasses.map((c) => (
                      <option key={c.standardizedClass} value={c.standardizedClass}>
                        {c.label} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Stage Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">{t.filterStage}</span>
                  <select
                    value={stageFilter}
                    onChange={(e) => setStageFilter(e.target.value as 'ALL' | EducationalStage)}
                    className="bg-[#040714] border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">{t.allStages}</option>
                    <option value="primary">{t.stagePrimary}</option>
                    <option value="preparatory">{t.stagePrep}</option>
                    <option value="secondary">{t.stageSec}</option>
                  </select>
                </div>

                {/* 4. Group Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">{t.filterGroup}</span>
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value as 'ALL' | GroupType)}
                    className="bg-[#040714] border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">{t.allGroups}</option>
                    {allKnownGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {getGroupDisplayName(g.id, allKnownGroups, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 5. Status Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">{t.filterStatus}</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AttendanceStatus)}
                    className="bg-[#040714] border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">{t.allStatuses}</option>
                    <option value="present">{t.statusPresent}</option>
                    <option value="absent">{t.statusAbsent}</option>
                    <option value="not_checked">{t.statusNotChecked}</option>
                  </select>
                </div>

                {/* Natural Sorting Toggle Button */}
                <button
                  type="button"
                  onClick={handleToggleClassSort}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                    classSortOrder !== 'none'
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'bg-[#040714] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                  title={t.sortNatural}
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span>
                    {classSortOrder === 'asc'
                      ? (lang === 'ar' ? 'الترتيب: تصاعدي الفصول (١، ٢، ٣...)' : 'Order: Classes Ascending (S1, S2...)')
                      : classSortOrder === 'desc'
                      ? (lang === 'ar' ? 'الترتيب: تنازلي الفصول' : 'Order: Classes Descending')
                      : (lang === 'ar' ? 'ترتيب الفصول' : 'Sort by Class')}
                  </span>
                </button>

                {/* Reset Filters Button */}
                {(gradeFilter !== 'ALL' || classFilter !== 'ALL' || stageFilter !== 'ALL' || groupFilter !== 'ALL' || statusFilter !== 'ALL' || searchQuery.trim() || classSortOrder !== 'asc') && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 text-xs font-semibold transition-colors cursor-pointer"
                    title={t.resetFilters}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.resetFilters}</span>
                  </button>
                )}

                <div className="ms-auto text-slate-400 text-xs flex items-center gap-2">
                  {isSyncing && <RefreshCw className="w-3 h-3 text-cyan-400 animate-spin" />}
                  <span>
                    {lang === 'ar'
                      ? `عرض ${displayStudents.length} من أصل ${students.length} طالب`
                      : `Showing ${displayStudents.length} of ${students.length} students`}
                  </span>
                </div>
              </div>

              {/* Quick Class Chips Bar */}
              {availableClasses.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] scrollbar-thin">
                  <span className="text-slate-500 font-semibold shrink-0">
                    {gradeFilter !== 'ALL'
                      ? `${localizeGradeLabel(gradeFilter, lang)} — ${lang === 'ar' ? 'الفصول:' : 'Classes:'}`
                      : (lang === 'ar' ? 'فصول سريعة:' : 'Quick Classes:')}
                  </span>
                  {availableClasses.slice(0, 16).map((cls) => {
                    const isSelected = classFilter === cls.standardizedClass;
                    return (
                      <button
                        key={cls.standardizedClass}
                        onClick={() => handleClassFilterChange(isSelected ? 'ALL' : cls.standardizedClass)}
                        className={`shrink-0 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-md shadow-cyan-950'
                            : 'bg-[#050814] text-slate-300 border-slate-800 hover:border-cyan-700/60 hover:text-white'
                        }`}
                      >
                        {cls.label} <span className="opacity-70 text-[10px]">({cls.count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Student Table */}
          <div className="bg-[#080d22] border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left rtl:text-right">
                <thead className="bg-[#050814] border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3.5 px-4 font-bold">{t.colStudentId}</th>
                    <th className="py-3.5 px-4 font-bold">{t.colName}</th>
                    <th
                      onClick={handleToggleClassSort}
                      className="py-3.5 px-4 font-bold cursor-pointer hover:text-cyan-300 transition-colors select-none"
                      title={t.sortNatural}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{t.colClass}</span>
                        <ArrowUpDown className={`w-3 h-3 ${classSortOrder !== 'none' ? 'text-cyan-400' : 'text-slate-600'}`} />
                        {classSortOrder === 'asc' && <span className="text-[10px] text-cyan-400 font-mono">↑</span>}
                        {classSortOrder === 'desc' && <span className="text-[10px] text-cyan-400 font-mono">↓</span>}
                      </div>
                    </th>
                    <th className="py-3.5 px-4 font-bold">{t.colPhones}</th>
                    <th className="py-3.5 px-4 font-bold text-center">{t.colGroup}</th>
                    <th className="py-3.5 px-4 font-bold text-center">{t.colStatus}</th>
                    <th className="py-3.5 px-4 font-bold text-center">
                      {lang === 'ar' ? 'التقييم والشهادة' : 'Feedback & Cert'}
                    </th>
                    <th className="py-3.5 px-4 font-bold text-center">{t.colQR}</th>
                    <th className="py-3.5 px-4 font-bold text-center">{t.colActions}</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800/80">
                  {displayStudents.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-500">
                        {t.noStudentsFound}
                      </td>
                    </tr>
                  ) : (
                    displayStudents.map((student) => {
                      const groupColors = getGroupThemeClasses(student.group, allKnownGroups).badge;
                      const groupDisplay = getGroupDisplayName(student.group, allKnownGroups, lang);
                      const stProgress = studentProgressMap.get(student.id);

                      const stageName =
                        student.stage === 'primary'
                          ? t.stagePrimary
                          : student.stage === 'preparatory'
                          ? t.stagePrep
                          : t.stageSec;

                      const classInfo = normalizeClassroom(student.classroom);

                      return (
                        <tr
                          key={student.id}
                          className="hover:bg-[#060a1c] transition-colors group"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-cyan-300">
                            {formatStudentIdForDisplay(student.id, lang)}
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-bold text-white text-xs sm:text-sm">
                              {student.fullName}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {lang === 'ar' ? 'التسجيل:' : 'Reg:'}{' '}
                              {new Date(student.registeredAt).toLocaleDateString(
                                lang === 'ar' ? 'ar-EG' : 'en-US'
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-slate-300 font-medium">{stageName}</span>
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-cyan-950/80 text-cyan-300 border border-cyan-700/60 shadow-sm"
                                title={`${t.smartClassBadge}: ${localizeStandardClassLabel(student.classroom, lang)}`}
                              >
                                {localizeStandardClassLabel(student.classroom, lang)}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              <span className="text-slate-500">{lang === 'ar' ? 'الأصل:' : 'Raw:'}</span>{' '}
                              <span className="text-slate-300 font-semibold">
                                {localizeRawClassroomDisplay(student.classroom, lang)}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 font-mono text-[11px]">
                            <div className="text-slate-300" dir="ltr">
                              <span className="text-slate-500">{lang === 'ar' ? 'ط:' : 'S:'}</span>{' '}
                              {formatPhoneForDisplay(student.studentPhone, lang)}
                            </div>
                            <div className="text-slate-500" dir="ltr">
                              <span>{lang === 'ar' ? 'و:' : 'P:'}</span> {student.parentPhone}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-mono font-bold border ${groupColors}`}
                            >
                              {groupDisplay}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-center">
                            {student.attendanceStatus === 'present' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-500/40">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                <span>{t.statusPresent}</span>
                              </span>
                            ) : student.attendanceStatus === 'absent' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-950/60 text-rose-300 border border-rose-500/40">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                                <span>{t.statusAbsent}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-900 text-slate-400 border border-slate-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                <span>{t.statusNotChecked}</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center">
                            {stProgress ? (
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="text-[11px] font-mono font-bold text-cyan-300 tabular-nums">
                                  {stProgress.completedCount} / {stProgress.requiredCount}
                                </span>
                                {stProgress.certificateUnlocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                                    <Award className="w-2.5 h-2.5" />
                                    <span>{lang === 'ar' ? 'متاحة' : 'Available'}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-amber-300 border border-slate-700">
                                    <Lock className="w-2.5 h-2.5" />
                                    <span>{lang === 'ar' ? 'مقفلة' : 'Locked'}</span>
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => setViewingStudent(student)}
                              className="p-1.5 rounded-lg bg-cyan-950/40 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-800/60 transition-colors cursor-pointer"
                              title={t.viewCard}
                            >
                              <QrCode className="w-4 h-4" />
                            </button>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              {student.attendanceStatus !== 'present' && (
                                <button
                                  onClick={() => handlePromptStatusChange(student, 'present')}
                                  className="px-2 py-1 bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/60 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                                  title={t.markPresent}
                                >
                                  {t.markPresent}
                                </button>
                              )}

                              {student.attendanceStatus !== 'absent' && (
                                <button
                                  onClick={() => handlePromptStatusChange(student, 'absent')}
                                  className="px-2 py-1 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-700/60 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                                  title={t.markAbsent}
                                >
                                  {t.markAbsent}
                                </button>
                              )}

                              {student.attendanceStatus !== 'not_checked' && (
                                <button
                                  onClick={() => handlePromptStatusChange(student, 'not_checked')}
                                  className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-700 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                                  title={t.resetStatus}
                                >
                                  {t.resetStatus}
                                </button>
                              )}

                              {/* Edit Student Button */}
                              <button
                                onClick={() => handleStartEditStudent(student)}
                                className="p-1.5 bg-blue-950/60 hover:bg-blue-900/80 text-blue-300 border border-blue-700/60 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                                title={t.editStudent}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              {/* Individual Delete Student Button */}
                              <button
                                onClick={() => {
                                  setDeleteSingleError(null);
                                  setDeletingStudent(student);
                                }}
                                className="p-1.5 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-700/60 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                                title={t.deleteStudent}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* View Individual Student Pass Modal */}
      {viewingStudent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative w-full max-w-lg my-8">
            <button
              onClick={() => setViewingStudent(null)}
              className="absolute -top-3 -end-3 z-10 w-8 h-8 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center border border-slate-700 cursor-pointer shadow-lg"
            >
              <X className="w-4 h-4" />
            </button>

            <QRCodeCard student={viewingStudent} lang={lang} groups={allKnownGroups} />

            <div className="mt-4 flex items-center justify-center gap-3">
              <button
                onClick={() => {
                  onSelectStudent(viewingStudent);
                  setViewingStudent(null);
                }}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                {lang === 'ar' ? 'فتح في لوحة الطالب' : 'Open in Student Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Attendance Change */}
      {confirmStatusChange && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#080d22] border border-cyan-900/50 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-white mb-1">
                  {t.confirmResetTitle}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {t.confirmResetDesc}
                </p>
                <div className="mt-3 p-2.5 rounded-lg bg-[#040714] text-xs font-mono text-cyan-300 border border-slate-800">
                  {confirmStatusChange.student.fullName} ({formatStudentIdForDisplay(confirmStatusChange.student.id, lang)}) → {localizeAttendanceStatus(confirmStatusChange.newStatus, lang)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmStatusChange(null)}
                className="px-4 py-2 bg-slate-900 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                onClick={() => {
                  handleUpdateStatus(confirmStatusChange.student.id, confirmStatusChange.newStatus);
                  setConfirmStatusChange(null);
                }}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {t.confirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Data Reset Confirmation Modal */}
      {showDeleteAllModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#0b0c16] border-2 border-rose-500/60 rounded-2xl p-6 sm:p-7 max-w-lg w-full shadow-2xl relative my-8"
          >
            <button
              onClick={() => {
                if (!isDeletingData) setShowDeleteAllModal(false);
              }}
              disabled={isDeletingData}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-slate-800/80 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5 mb-5">
              <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {t.deleteModalTitle}
                </h3>
                <p className="text-[11px] text-rose-400 font-mono mt-0.5">
                  {lang === 'ar' ? 'إجراء إداري بالغ الخطورة' : 'CRITICAL ADMINISTRATIVE ACTION'}
                </p>
              </div>
            </div>

            {/* Warning Text Card */}
            <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-700/50 text-xs text-rose-200 leading-relaxed mb-5">
              <p className="font-semibold text-rose-100 mb-1 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{lang === 'ar' ? 'إجراء تدميري نهائي:' : 'Destructive Permanent Action:'}</span>
              </p>
              <p>{t.deleteModalWarning}</p>
            </div>

            {/* Error Banner */}
            {deleteError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-900/60 border border-rose-500 text-rose-100 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <form onSubmit={handleDeleteAllData} className="space-y-4">
              {/* Admin Password Input */}
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  {t.deletePasswordPrompt} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showDeletePasswordToggle ? 'text' : 'password'}
                    value={deleteAdminPassword}
                    onChange={(e) => setDeleteAdminPassword(e.target.value)}
                    placeholder={t.passwordPlaceholder}
                    disabled={isDeletingData}
                    className="w-full ps-3.5 pe-10 py-2.5 bg-[#050814] border border-slate-700 focus:border-rose-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePasswordToggle(!showDeletePasswordToggle)}
                    className="absolute inset-y-0 end-0 flex items-center pe-3 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showDeletePasswordToggle ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirmation Phrase Input */}
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  {t.deletePhrasePrompt}
                </label>
                <div className="mb-2 p-2 rounded-lg bg-[#050814] border border-rose-900/50 text-center font-mono font-bold text-rose-300 text-sm tracking-wider select-all">
                  {t.deletePhraseExpected}
                </div>
                <input
                  type="text"
                  value={deleteConfirmationPhrase}
                  onChange={(e) => setDeleteConfirmationPhrase(e.target.value)}
                  placeholder={t.deletePhrasePlaceholder}
                  disabled={isDeletingData}
                  className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 focus:border-rose-500 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono text-center tracking-wider"
                  required
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowDeleteAllModal(false)}
                  disabled={isDeletingData}
                  className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={
                    isDeletingData ||
                    !deleteAdminPassword ||
                    (deleteConfirmationPhrase.trim() !== t.deletePhraseExpected &&
                      deleteConfirmationPhrase.trim() !== 'DELETE ALL DATA' &&
                      deleteConfirmationPhrase.trim() !== 'حذف جميع البيانات')
                  }
                  className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-2 shadow-lg shadow-rose-900/40"
                >
                  {isDeletingData ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{t.deletingData}</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      <span>{t.confirmDeleteBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Edit Student Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#090e24] border border-cyan-800/60 rounded-2xl p-6 sm:p-7 max-w-lg w-full shadow-2xl relative my-8"
          >
            <button
              onClick={() => {
                if (!isSavingEdit) setEditingStudent(null);
              }}
              disabled={isSavingEdit}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-slate-800/80 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5 mb-5 border-b border-slate-800 pb-4">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
                <Pencil className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {t.editStudent}
                </h3>
                <p className="text-xs font-mono text-cyan-300 mt-0.5">
                  {formatStudentIdForDisplay(editingStudent.id, lang)} ·{' '}
                  {lang === 'ar' ? 'الرمز:' : 'Token:'}{' '}
                  {formatStudentIdForDisplay(editingStudent.token, lang)}
                </p>
              </div>
            </div>

            {/* Edit Success Banner */}
            {editSuccessNotice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{editSuccessNotice}</span>
              </div>
            )}

            {/* Edit Error Banner */}
            {editError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditStudent} className="space-y-4 text-xs">
              {/* Full Name */}
              <div>
                <label className="block font-bold text-slate-200 mb-1">
                  {t.fullNameLabel} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                  required
                />
              </div>

              {/* Phones row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.studentPhoneLabel}{' '}
                    <span className="text-[11px] font-medium text-cyan-400">
                      ({lang === 'ar' ? 'اختياري' : 'Optional'})
                    </span>
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={editStudentPhone}
                    onChange={(e) => setEditStudentPhone(e.target.value)}
                    placeholder={t.studentPhonePlaceholder}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-left focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.parentPhoneLabel} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={editParentPhone}
                    onChange={(e) => setEditParentPhone(e.target.value)}
                    placeholder={t.parentPhonePlaceholder}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-left focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Stage & Classroom row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.stageLabel} <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as EducationalStage)}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                  >
                    <option value="primary">{t.stagePrimary}</option>
                    <option value="preparatory">{t.stagePrep}</option>
                    <option value="secondary">{t.stageSec}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.classroomLabel} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={editClassroom}
                    onChange={(e) => setEditClassroom(e.target.value)}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Group & Attendance Status row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.assignedGroup} <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={editGroup}
                    onChange={(e) => setEditGroup(e.target.value as GroupType)}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none font-bold"
                  >
                    {allKnownGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {getGroupDisplayName(g.id, allKnownGroups, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.colStatus} <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={editAttendanceStatus}
                    onChange={(e) => setEditAttendanceStatus(e.target.value as AttendanceStatus)}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                  >
                    <option value="not_checked">{t.statusNotChecked}</option>
                    <option value="present">{t.statusPresent}</option>
                    <option value="absent">{t.statusAbsent}</option>
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  disabled={isSavingEdit}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl font-semibold cursor-pointer disabled:opacity-40"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl font-bold cursor-pointer flex items-center gap-2 shadow-lg shadow-cyan-900/30 disabled:opacity-50"
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{t.savingChanges}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t.saveChanges}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Individual Delete Student Confirmation Modal */}
      {deletingStudent && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#0e070a] border-2 border-rose-600/70 rounded-2xl p-6 sm:p-7 max-w-md w-full shadow-2xl relative my-8"
          >
            <button
              onClick={() => {
                if (!isDeletingSingleStudent) setDeletingStudent(null);
              }}
              disabled={isDeletingSingleStudent}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-slate-800/80 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {t.deleteStudentTitle}
                </h3>
                <p className="text-xs text-rose-400 font-mono">
                  {formatStudentIdForDisplay(deletingStudent.id, lang)}
                </p>
              </div>
            </div>

            {/* Student Info Card */}
            <div className="p-3.5 rounded-xl bg-[#070a18] border border-slate-800 mb-4 space-y-1 text-xs">
              <div className="font-bold text-white text-sm">
                {deletingStudent.fullName}
              </div>
              <div className="text-slate-400 flex items-center gap-2">
                <span>
                  {lang === 'ar' ? 'الفصل:' : 'Class:'}{' '}
                  {localizeRawClassroomDisplay(deletingStudent.classroom, lang)}
                </span>
                <span>·</span>
                <span className="text-cyan-400 font-bold">
                  {getGroupDisplayName(deletingStudent.group, allKnownGroups, lang)}
                </span>
              </div>
              <div className="text-slate-500 font-mono text-[11px]" dir="ltr">
                {lang === 'ar' ? 'الهاتف:' : 'Phone:'}{' '}
                {deletingStudent.studentPhone
                  ? formatPhoneForDisplay(deletingStudent.studentPhone, lang)
                  : deletingStudent.parentPhone}
              </div>
            </div>

            {/* Warning Text */}
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/50 text-xs text-rose-200 leading-relaxed mb-4 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{t.deleteStudentWarning}</span>
            </div>

            {/* Error Banner */}
            {deleteSingleError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-900/60 border border-rose-500 text-rose-100 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>{deleteSingleError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingStudent(null)}
                disabled={isDeletingSingleStudent}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingleStudent}
                disabled={isDeletingSingleStudent}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-2 shadow-lg shadow-rose-950/50 disabled:opacity-50"
              >
                {isDeletingSingleStudent ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>{t.deletingStudent}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>{t.confirmDeleteStudentBtn}</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Admin Manual Student Registration Modal */}
      {showAdminRegisterModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-[#090f28] border-2 border-emerald-500/40 rounded-2xl p-6 sm:p-7 max-w-lg w-full shadow-2xl relative my-8"
          >
            <button
              type="button"
              onClick={() => {
                if (!isAdminRegistering) setShowAdminRegisterModal(false);
              }}
              disabled={isAdminRegistering}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-slate-800/80 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5" />
              </div>
              <div className="pe-6">
                <h3 className="text-lg font-bold text-white">{t.adminRegisterTitle}</h3>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  {t.adminRegisterSubtitle}
                </p>
              </div>
            </div>

            {adminRegSuccessStudent && (
              <div className="mb-4 p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200 text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t.adminRegisterSuccess}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050814]/80 border border-emerald-800/50 rounded-lg px-3 py-2">
                  <div>
                    <div className="font-bold text-white">{adminRegSuccessStudent.fullName}</div>
                    <div className="font-mono text-[11px] text-cyan-300">
                      {formatStudentIdForDisplay(adminRegSuccessStudent.id, lang)} ·{' '}
                      {getGroupDisplayName(adminRegSuccessStudent.group, allKnownGroups, lang)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const created = adminRegSuccessStudent;
                      setShowAdminRegisterModal(false);
                      setViewingStudent(created);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[11px] cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{t.viewCard}</span>
                  </button>
                </div>
              </div>
            )}

            {adminRegError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{adminRegError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitAdminRegister} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-200 mb-1">
                  {t.fullNameLabel} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={adminRegFullName}
                  onChange={(e) => setAdminRegFullName(e.target.value)}
                  placeholder={t.fullNamePlaceholder}
                  className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.studentPhoneLabel}{' '}
                    <span className="text-[11px] font-medium text-cyan-400">
                      ({lang === 'ar' ? 'اختياري' : 'Optional'})
                    </span>
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-cyan-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <input
                      type="tel"
                      dir="ltr"
                      value={adminRegStudentPhone}
                      onChange={(e) => setAdminRegStudentPhone(e.target.value)}
                      placeholder={t.studentPhonePlaceholder}
                      className="w-full ps-8 pe-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-left focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.parentPhoneLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-purple-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <input
                      type="tel"
                      dir="ltr"
                      value={adminRegParentPhone}
                      onChange={(e) => setAdminRegParentPhone(e.target.value)}
                      placeholder={t.parentPhonePlaceholder}
                      className="w-full ps-8 pe-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-left focus:outline-none"
                      required
                    />
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 -mt-1">{t.parentPhoneHint}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.stageLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <GraduationCap className="w-3.5 h-3.5 text-cyan-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <select
                      value={adminRegStage}
                      onChange={(e) => setAdminRegStage(e.target.value as EducationalStage)}
                      className="w-full ps-8 pe-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                    >
                      <option value="primary">{t.stagePrimary}</option>
                      <option value="preparatory">{t.stagePrep}</option>
                      <option value="secondary">{t.stageSec}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-200 mb-1">
                    {t.classroomLabel} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={adminRegClassroom}
                    onChange={(e) => setAdminRegClassroom(e.target.value)}
                    placeholder={t.classroomPlaceholder}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAdminRegisterModal(false)}
                  disabled={isAdminRegistering}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl font-semibold cursor-pointer disabled:opacity-40"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isAdminRegistering}
                  className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white rounded-xl font-bold cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-900/30 disabled:opacity-50"
                >
                  {isAdminRegistering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{t.registering}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>{t.adminRegisterSubmit}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {showExcelImportModal && (
        <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 text-sm text-white">{lang === 'ar' ? 'جارٍ تحميل مستورد Excel...' : 'Loading Excel importer...'}</div>}>
          <ExcelStudentImportModal
            lang={lang}
            students={students}
            groups={allKnownGroups}
            onClose={() => setShowExcelImportModal(false)}
            onImportSuccess={(summary: ExcelImportSummary) => {
              setStudents(storageService.getCachedStudents());
              setTableNotice({
                type: 'success',
                message:
                  lang === 'ar'
                    ? `تم استيراد ${summary.importedCount} طالب جديد من Excel (تم تخطي ${summary.skippedDuplicates.length} مكرر و ${summary.invalidRows.length} غير صالح).`
                    : `Imported ${summary.importedCount} new students from Excel (${summary.skippedDuplicates.length} duplicate skipped, ${summary.invalidRows.length} invalid).`,
              });
              setTimeout(() => setTableNotice(null), 6000);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
