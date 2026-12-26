import React, { useEffect, useMemo, useState } from 'react';
import {
  FeedbackControlConfig,
  FeedbackSubmission,
  Language,
  PlatformStateResponse,
  ScheduleEntry,
  ScheduleGroup,
  Student,
  StudentCertificate,
  WorkshopFeedbackConfig,
} from '../types';
import { translations } from '../translations';
import { QRCodeCard } from '../components/QRCodeCard';
import { CountdownTimer } from '../components/CountdownTimer';
import { BrandLogo } from '../components/BrandLogo';
import { CertificateModal } from '../components/CertificateModal';
import { scheduleService } from '../services/scheduleService';
import {
  computeStudentFeedbackProgress,
  feedbackService,
} from '../services/feedbackService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { formatPhoneForDisplay } from '../utils/phoneUtils';
import { formatTimeRange } from '../utils/timeFormat';
import {
  localizeInstructorName,
  localizeRawClassroomDisplay,
  localizeScheduleDay,
  localizeScheduleSubject,
  localizeSessionNotes,
} from '../utils/strictLocalization';
import {
  Calendar,
  Clock,
  Coffee,
  BookOpen,
  Sparkles,
  Phone,
  GraduationCap,
  DoorOpen,
  Search,
  UserPlus,
  User,
  FileText,
  Award,
  ArrowRight,
  ArrowLeft,
  Lock,
  CheckCircle2,
  ExternalLink,
  Copy,
} from 'lucide-react';

interface StudentDashboardPageProps {
  student: Student | null;
  lang: Language;
  onNavigate: (view: string) => void;
  onOpenLookup: () => void;
  onSignOutPass?: () => void;
  platformState?: PlatformStateResponse | null;
}

export const StudentDashboardPage: React.FC<StudentDashboardPageProps> = ({
  student,
  lang,
  onNavigate,
  onOpenLookup,
  onSignOutPass,
  platformState = null,
}) => {
  const t = translations[lang];
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => scheduleService.getCachedGroups());
  const [sessions, setSessions] = useState<ScheduleEntry[]>(() => scheduleService.getCachedSessions());
  const [control, setControl] = useState<FeedbackControlConfig | null>(null);
  const [configs, setConfigs] = useState<WorkshopFeedbackConfig[]>([]);
  const [submissions, setSubmissions] = useState<FeedbackSubmission[]>([]);
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);
  const [selectedCert, setSelectedCert] = useState<StudentCertificate | null>(null);

  useEffect(() => {
    const unsubGroups = scheduleService.subscribeToGroups(setGroups);
    const unsubSessions = scheduleService.subscribeToSessions(setSessions);
    const unsubCtrl = feedbackService.subscribeToFeedbackControl(setControl);
    const unsubCfg = feedbackService.subscribeToFeedbackConfigs(setConfigs);
    return () => {
      unsubGroups();
      unsubSessions();
      unsubCtrl();
      unsubCfg();
    };
  }, []);

  useEffect(() => {
    if (!student) {
      setSubmissions([]);
      setCertificates([]);
      return;
    }
    const uSub = feedbackService.subscribeToStudentSubmissions(
      student.id,
      setSubmissions,
      student.token
    );
    const uCert = feedbackService.subscribeToStudentCertificates(
      student.id,
      setCertificates,
      student.token
    );
    return () => {
      uSub();
      uCert();
    };
  }, [student?.id, student?.token, student?.group]);

  const progress = useMemo(
    () =>
      computeStudentFeedbackProgress(
        student,
        groups,
        configs,
        submissions,
        certificates,
        control
      ),
    [student, groups, configs, submissions, certificates, control]
  );

  const studentGroupSessions = useMemo(() => {
    if (!student) return [];
    const targetGroup = student.group.trim().toLowerCase();
    const matchedGroupObj = groups.find(
      (g) => g.id.toLowerCase() === targetGroup || g.name.toLowerCase() === targetGroup
    );
    const validIds = new Set(
      [student.group, matchedGroupObj?.id, matchedGroupObj?.name]
        .filter(Boolean)
        .map((s) => String(s).trim().toLowerCase())
    );

    const isPrimaryDay = (d: string) => d === 'techvibe' || d === 'يوم الشرح التقني';

    return sessions
      .filter((s) => validIds.has(s.groupId.trim().toLowerCase()))
      .sort((a, b) => {
        if (isPrimaryDay(a.day) && !isPrimaryDay(b.day)) return -1;
        if (isPrimaryDay(b.day) && !isPrimaryDay(a.day)) return 1;
        if (a.day !== b.day) return a.day.localeCompare(b.day);
        if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
        return (a.order || 0) - (b.order || 0);
      });
  }, [student, groups, sessions]);

  if (!student) {
    return (
      <div className="py-20 px-4 text-center max-w-lg mx-auto">
        <div className="flex justify-center mb-4">
          <BrandLogo lang={lang} size="md" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">{t.studentDashboardTitle}</h2>
        <p className="text-sm text-slate-400 mb-8 leading-relaxed">
          {lang === 'ar'
            ? 'لم يتم تحديد بطاقة طالب حالياً. يمكنك البحث عن بطاقتك المسجلة أو تسجيل طالب جديد.'
            : 'No student pass is currently selected. You can look up your registration or register a new student.'}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={onOpenLookup}
            className="w-full sm:w-auto px-6 py-3 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-cyan-900/40"
          >
            <Search className="w-4 h-4" />
            <span>{t.findMyRegistration}</span>
          </button>

          <button
            onClick={() => onNavigate(platformState?.membership?.open ? 'membership' : 'register')}
            className="w-full sm:w-auto px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>
              {platformState?.membership?.open
                ? lang === 'ar'
                  ? 'انضم للفريق'
                  : 'Join the Team'
                : t.registerNow}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const stageName =
    student.stage === 'primary'
      ? t.stagePrimary
      : student.stage === 'preparatory'
      ? t.stagePrep
      : t.stageSec;

  const groupLabel = getGroupDisplayName(student.group, groups, lang);
  const groupTheme = getGroupThemeClasses(student.group, groups);
  const displayClassroom = localizeRawClassroomDisplay(student.classroom, lang);

  return (
    <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
      {/* Personalized Greeting Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="flex items-start gap-3.5">
          <BrandLogo lang={lang} size="sm" className="mt-1 hidden sm:flex" />
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-400 mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.platformTagline}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
              <span>{t.studentGreeting} </span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-200 to-purple-400">
                {student.fullName}
              </span>
              <span>!</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {lang === 'ar'
                ? 'هذه بطاقتك الرسمية للفعالية. يرجى الاحتفاظ بها أو تصوير الشاشة للحضور.'
                : 'This is your official event pass. Please save or take a screenshot for attendance.'}
            </p>
          </div>
        </div>

        {/* Action button to switch/lookup + Student Card & Certificates */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('certificates')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-amber-500/20 to-cyan-500/20 hover:from-amber-500/30 hover:to-cyan-500/30 text-amber-200 border border-amber-500/40 rounded-lg text-xs font-bold transition-all cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span>{t.navCertificates}</span>
          </button>

          <button
            onClick={onOpenLookup}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-cyan-400" />
            <span>{lang === 'ar' ? 'تبديل البطاقة' : 'Switch Pass'}</span>
          </button>

          <button
            onClick={() => onNavigate('register')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-purple-400" />
            <span>{lang === 'ar' ? 'تسجيل طالب آخر' : 'Register Another'}</span>
          </button>

          {onSignOutPass && (
            <button
              onClick={onSignOutPass}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>{t.signOutPassBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Prominent QR Pass Card on Left/Right + Student Details & Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Prominent QR Code Card (5 cols on desktop) */}
        <div className="lg:col-span-5 order-1 lg:order-2 lg:sticky lg:top-24">
          <QRCodeCard student={student} lang={lang} groups={groups} />
        </div>

        {/* Details & Personal Schedule (7 cols on desktop) */}
        <div className="lg:col-span-7 order-2 lg:order-1 space-y-8">
          {/* Student Quick Meta Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="aurora-card border border-slate-700/70 rounded-xl p-3.5">
              <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                <GraduationCap className="w-3.5 h-3.5 text-cyan-400" />
                <span>{t.stageLabel}</span>
              </div>
              <div className="text-sm font-bold text-white">{stageName}</div>
            </div>

            <div className="aurora-card border border-slate-700/70 rounded-xl p-3.5">
              <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                <DoorOpen className="w-3.5 h-3.5 text-purple-400" />
                <span>{t.classroomLabel}</span>
              </div>
              <div className="text-sm font-bold text-white font-mono">{displayClassroom}</div>
            </div>

            <div className="aurora-card border border-slate-700/70 rounded-xl p-3.5">
              <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                <Sparkles className={`w-3.5 h-3.5 ${groupTheme.text}`} />
                <span>{t.assignedGroup}</span>
              </div>
              <div className={`text-sm font-bold font-mono ${groupTheme.text}`}>{groupLabel}</div>
            </div>

            <div className="aurora-card border border-slate-700/70 rounded-xl p-3.5">
              <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                <Phone className="w-3.5 h-3.5 text-emerald-400" />
                <span>{lang === 'ar' ? 'هاتف الطالب' : 'Student Phone'}</span>
              </div>
              <div className="text-xs font-bold text-white font-mono truncate" dir="ltr">
                {formatPhoneForDisplay(student.studentPhone, lang)}
              </div>
            </div>
          </div>

          {/* Dynamic Platform / Event Status Banner */}
          <div className="aurora-card border border-cyan-500/30 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-cyan-300">
                  {platformState?.activeEvent
                    ? lang === 'ar'
                      ? platformState.activeEvent.nameAr || platformState.activeEvent.nameEn
                      : platformState.activeEvent.nameEn || platformState.activeEvent.nameAr
                    : lang === 'ar'
                    ? platformState?.activeIdentity?.nameAr || t.eventNameOnly
                    : platformState?.activeIdentity?.nameEn || t.eventNameOnly}
                </div>
                <div className="text-sm sm:text-base font-bold text-white">
                  {platformState?.activeEvent?.startDate
                    ? platformState.activeEvent.endDate
                      ? `${platformState.activeEvent.startDate} — ${platformState.activeEvent.endDate}`
                      : platformState.activeEvent.startDate
                    : lang === 'ar'
                    ? `${groupLabel} · جدولك محدّث مباشرة`
                    : `${groupLabel} · Live Synced Schedule`}
                </div>
              </div>
            </div>

            {platformState?.activeEvent &&
              (platformState.activeEvent.locationAr || platformState.activeEvent.locationEn) && (
                <div className="flex items-center gap-2 text-xs sm:text-sm text-cyan-300 bg-cyan-950/60 border border-cyan-800/50 px-3 py-1.5 rounded-lg">
                  <Clock className="w-4 h-4 text-cyan-400" />
                  <span>
                    {lang === 'ar'
                      ? platformState.activeEvent.locationAr || platformState.activeEvent.locationEn
                      : platformState.activeEvent.locationEn || platformState.activeEvent.locationAr}
                  </span>
                </div>
              )}
          </div>

          {/* Official Group Invitation Link Banner (when enabled & configured by Admin) */}
          {platformState?.groupInvite?.enabled && platformState?.groupInvite?.link && (
            <div className="bg-cyan-950/35 border border-cyan-500/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="text-sm font-black text-cyan-300">{t.groupInviteBannerTitle}</div>
                <p className="text-xs text-slate-300">{t.groupInviteBannerDesc}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={platformState.groupInvite.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t.groupInviteOpenBtn}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(platformState.groupInvite.link);
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{copiedInvite ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Interactive Feedback Progress & Certificate Status Card */}
          <div className="aurora-card border border-amber-500/40 rounded-2xl p-5 space-y-4 shadow-lg shadow-amber-950/15">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  progress.certificateUnlocked
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                }`}>
                  {progress.certificateUnlocked ? (
                    <Award className="w-5 h-5" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <div className="text-sm sm:text-base font-bold text-white">
                    {t.studentCardAndCertsTitle}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {lang === 'ar'
                      ? `تقدم التقييمات: ${progress.completedCount} / ${progress.requiredCount} ورش مكتملة`
                      : `Feedback Progress: ${progress.completedCount} / ${progress.requiredCount} Workshops Completed`}
                  </p>
                </div>
              </div>

              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                progress.certificateUnlocked
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-slate-900/90 border-slate-700 text-amber-300'
              }`}>
                {progress.certificateUnlocked ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar' ? 'حالة الشهادة: متاحة' : 'Certificate Status: Available'}
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar' ? 'حالة الشهادة: مقفلة' : 'Certificate Status: Locked'}
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-500 ${
                  progress.certificateUnlocked
                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                    : 'bg-gradient-to-r from-cyan-500 to-amber-400'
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

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                {progress.certificateUnlocked
                  ? lang === 'ar'
                    ? 'أتممت جميع التقييمات المطلوبة! شهادتك جاهزة للعرض والتحميل.'
                    : 'All required workshop feedback completed. Your certificate is ready!'
                  : progress.allCompleted && !progress.attendanceEligible
                  ? lang === 'ar'
                    ? 'أكملت التقييمات، بانتظار تسجيل حضورك الفعلي لفتح الشهادة.'
                    : 'All feedback saved. Checked-in attendance is required to unlock your certificate.'
                  : lang === 'ar'
                  ? 'أكمل تقييم كل ورش مجموعتك أولاً لفتح شهادة الفعالية.'
                  : 'Complete feedback for every workshop in your schedule to unlock your certificate.'}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {progress.certificateUnlocked && progress.certificate && (
                  <button
                    type="button"
                    onClick={() => setSelectedCert(progress.certificate)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>{t.viewCertificateBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('certificates')}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {progress.certificateUnlocked
                      ? lang === 'ar'
                        ? 'صفحة الشهادات والتقييمات'
                        : 'Certificates & Feedback'
                      : lang === 'ar'
                      ? 'الانتقال لتقييم الورش'
                      : 'Go to Workshop Feedback'}
                  </span>
                  {lang === 'ar' ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Mini Countdown */}
          <div>
            <CountdownTimer lang={lang} />
          </div>

          {/* Personal Workshop / Class Schedule (Live from Firestore) */}
          <div className="aurora-card border border-slate-700/70 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {t.personalScheduleTitle}
                </h3>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? `الجدول الخاص بـ ${groupLabel} — يتم تحديثه مباشرة من إدارة المنصة`
                    : `Live schedule for ${groupLabel} — synchronized in real time`}
                </p>
              </div>

              <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded-md border ${groupTheme.badge}`}>
                {groupLabel}
              </span>
            </div>

            {studentGroupSessions.length === 0 ? (
              <div className="text-center py-8 bg-[#050814] border border-slate-800/80 rounded-xl text-xs text-slate-400">
                {lang === 'ar'
                  ? 'لم يتم نشر حصص لهذا الجدول بعد. يرجى مراجعة صفحة الجدول الكامل أو الانتظار لتحديث الإدارة.'
                  : 'No sessions are scheduled for this group yet. Check back soon for live updates.'}
              </div>
            ) : (
              <div className="space-y-3.5">
                {studentGroupSessions.map((item) => {
                  const IconComponent = item.isBreak ? Coffee : BookOpen;
                  const displaySubject = localizeScheduleSubject(item.subject, lang, item.isBreak);
                  const displayInstructor = localizeInstructorName(item.instructor, lang);
                  const displayNotes = localizeSessionNotes(item.notes, lang);
                  const displayDay = localizeScheduleDay(item.day, lang);

                  return (
                    <div
                      key={item.id}
                      className={`border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        item.isBreak
                          ? 'bg-slate-900/50 border-dashed border-cyan-500/30'
                          : `bg-[#060a1a] ${groupTheme.cardBorder} hover:border-slate-600`
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                            item.isBreak
                              ? 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30'
                              : `${groupTheme.text} ${groupTheme.bgSoft} ${groupTheme.cardBorder}`
                          }`}
                        >
                          <IconComponent className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-white">{displaySubject}</h4>
                            {item.isBreak && (
                              <span className="text-[10px] font-bold text-cyan-300 bg-cyan-950 px-1.5 py-0.5 rounded border border-cyan-800">
                                {lang === 'ar' ? 'استراحة' : 'BREAK'}
                              </span>
                            )}
                          </div>
                          {displayInstructor && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-300">
                              <User className="w-3 h-3 text-slate-400" />
                              <span>{displayInstructor}</span>
                            </div>
                          )}
                          {displayNotes && (
                            <div className="flex items-start gap-1.5 text-[11px] text-slate-400">
                              <FileText className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                              <span>{displayNotes}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right rtl:text-left sm:text-right rtl:sm:text-left shrink-0 space-y-0.5">
                        <div className="text-xs font-mono font-bold text-cyan-300" dir="ltr">
                          {formatTimeRange(item.startTime, item.endTime, lang)}
                        </div>
                        <div className="text-[11px] text-slate-400">{displayDay}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <CertificateModal
        certificate={selectedCert}
        lang={lang}
        onClose={() => setSelectedCert(null)}
      />
    </div>
  );
};
