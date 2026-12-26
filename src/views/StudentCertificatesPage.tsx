import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EvaluationQuestionConfig,
  FeedbackControlConfig,
  FeedbackRatingsPayload,
  FeedbackSubmission,
  Language,
  PlatformStateResponse,
  ScheduleGroup,
  Student,
  StudentCertificate,
  WorkshopFeedbackConfig,
} from '../types';
import { translations } from '../translations';
import {
  computeStudentFeedbackProgress,
  feedbackService,
} from '../services/feedbackService';
import { scheduleService } from '../services/scheduleService';
import { getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { formatTimeRange } from '../utils/timeFormat';
import {
  formatStudentIdForDisplay,
  localizeInstructorName,
  localizeScheduleDay,
  localizeScheduleSubject,
} from '../utils/strictLocalization';
import {
  downloadCertificateAsPDF,
  downloadCertificateAsPNG,
  formatCertificateEnglishWorkshop,
} from '../utils/certificateGenerator';
import { CertificateModal } from '../components/CertificateModal';
import { BrandLogo } from '../components/BrandLogo';
import { AnimatedFeedbackCard } from '../components/AnimatedFeedbackCard';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquare,
  QrCode,
  Search,
  Sparkles,
  Star,
  User,
  UserPlus,
} from 'lucide-react';

interface StudentCertificatesPageProps {
  student: Student | null;
  lang: Language;
  platformState?: PlatformStateResponse | null;
  onNavigate: (view: string) => void;
  onOpenLookup: () => void;
  onSignOutPass?: () => void;
}

const EMPTY_RATINGS: FeedbackRatingsPayload = {
  clarity: 0,
  subjectKnowledge: 0,
  communication: 0,
  organization: 0,
  questionHandling: 0,
  overallExperience: 0,
};

function formatCountdownMs(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StudentCertificatesPage: React.FC<StudentCertificatesPageProps> = ({
  student,
  lang,
  platformState = null,
  onNavigate,
  onOpenLookup,
  onSignOutPass,
}) => {
  const t = translations[lang];
  const [groups, setGroups] = useState<ScheduleGroup[]>(() => scheduleService.getCachedGroups());
  const [control, setControl] = useState<FeedbackControlConfig | null>(null);
  const [configs, setConfigs] = useState<WorkshopFeedbackConfig[]>([]);
  const [serverConfigs, setServerConfigs] = useState<WorkshopFeedbackConfig[] | null>(null);
  const [evaluationQuestions, setEvaluationQuestions] = useState<EvaluationQuestionConfig[]>([]);
  const [submissions, setSubmissions] = useState<FeedbackSubmission[]>([]);
  const [certificates, setCertificates] = useState<StudentCertificate[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [ratingsMap, setRatingsMap] = useState<Record<string, Record<string, number>>>({});
  const [commentsMap, setCommentsMap] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [justSubmittedId, setJustSubmittedId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [selectedCert, setSelectedCert] = useState<StudentCertificate | null>(null);
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);

  useEffect(() => {
    const uGroups = scheduleService.subscribeToGroups(setGroups);
    const uCtrl = feedbackService.subscribeToFeedbackControl(setControl);
    const uCfg = feedbackService.subscribeToFeedbackConfigs(setConfigs);
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      uGroups();
      uCtrl();
      uCfg();
      clearInterval(timer);
    };
  }, []);

  const refreshStudentEvaluations = useCallback(async () => {
    if (!student?.id || !student?.token) {
      setSubmissions([]);
      setCertificates([]);
      setServerConfigs(null);
      return;
    }
    const res = await feedbackService.fetchStudentEvaluations(student.id, student.token);
    if (res) {
      setSubmissions(res.submissions);
      setCertificates(res.certificates);
      setServerConfigs(res.requiredConfigs);
      if (Array.isArray(res.evaluationQuestions) && res.evaluationQuestions.length > 0) {
        setEvaluationQuestions(res.evaluationQuestions);
      }
      if (res.feedbackControl) {
        setControl(res.feedbackControl);
      }
    }
  }, [student?.id, student?.token]);

  useEffect(() => {
    void refreshStudentEvaluations();
    if (!student?.id || !student?.token) return;
    const poll = setInterval(() => {
      void refreshStudentEvaluations();
    }, 10000);
    return () => clearInterval(poll);
  }, [refreshStudentEvaluations, student?.group]);

  const effectiveConfigs = useMemo(() => {
    if (serverConfigs !== null) return serverConfigs;
    return configs;
  }, [serverConfigs, configs]);

  const progress = useMemo(
    () =>
      computeStudentFeedbackProgress(
        student,
        groups,
        effectiveConfigs,
        submissions,
        certificates,
        control
      ),
    [student, groups, effectiveConfigs, submissions, certificates, control]
  );

  const studentGroupWorkshops = progress.requiredConfigs;

  const completedConfigSet = useMemo(
    () => new Set(progress.completedConfigIds),
    [progress.completedConfigIds]
  );

  const archivedCertificates = useMemo(() => {
    const activeCycle = control?.eventCycleId;
    if (!activeCycle) return [];
    return certificates.filter((c) => c.eventCycleId && c.eventCycleId !== activeCycle);
  }, [certificates, control?.eventCycleId]);

  const visibleCertificates = useMemo(() => {
    const list: StudentCertificate[] = [];
    if (progress.certificateUnlocked && progress.certificate) {
      list.push(progress.certificate);
    }
    for (const arch of archivedCertificates) {
      if (!list.some((c) => c.id === arch.id)) {
        list.push(arch);
      }
    }
    return list;
  }, [progress.certificateUnlocked, progress.certificate, archivedCertificates]);

  useEffect(() => {
    if (
      !student ||
      !progress.allCompleted ||
      !progress.attendanceEligible ||
      progress.certificate
    ) {
      return;
    }
    feedbackService
      .syncStudentCertificateEligibility({
        studentId: student.id,
        studentToken: student.token,
      })
      .then(() => refreshStudentEvaluations())
      .catch(() => {});
  }, [
    student,
    progress.allCompleted,
    progress.attendanceEligible,
    progress.certificate,
    refreshStudentEvaluations,
  ]);

  if (!student) {
    return (
      <div className="py-20 px-4 text-center max-w-lg mx-auto">
        <div className="flex justify-center mb-4">
          <BrandLogo lang={lang} size="md" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">{t.studentCardAndCertsTitle}</h2>
        <p className="text-sm text-slate-400 mb-8 leading-relaxed">
          {lang === 'ar'
            ? 'يرجى تسجيل الدخول أو البحث عن بطاقة الطالب أولاً لعرض تقييمات الورش وشهاداتك المعتمدة.'
            : 'Please select or look up your registered student card first to access workshop feedback and certificates.'}
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={onOpenLookup}
            className="w-full sm:w-auto px-6 py-3 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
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

  const groupLabel = getGroupDisplayName(student.group, groups, lang);
  const groupTheme = getGroupThemeClasses(student.group, groups);
  const globalStatus = control?.status || 'enabled';
  const isGlobalOpen = globalStatus === 'enabled';

  const activeQuestions = useMemo<EvaluationQuestionConfig[]>(() => {
    const src =
      evaluationQuestions.length > 0
        ? evaluationQuestions
        : control?.evaluationQuestions && control.evaluationQuestions.length > 0
        ? control.evaluationQuestions
        : [
            { id: 'clarity', coreKey: 'clarity', labelAr: 'وضوح الشرح', labelEn: t.evalCriterionClarity, required: true, enabled: true, order: 1 },
            { id: 'subjectKnowledge', coreKey: 'subjectKnowledge', labelAr: 'الإلمام بالمادة العلمية', labelEn: t.evalCriterionKnowledge, required: true, enabled: true, order: 2 },
            { id: 'communication', coreKey: 'communication', labelAr: 'التواصل والتفاعل', labelEn: t.evalCriterionCommunication, required: true, enabled: true, order: 3 },
            { id: 'organization', coreKey: 'organization', labelAr: 'تنظيم الورشة', labelEn: t.evalCriterionOrganization, required: true, enabled: true, order: 4 },
            { id: 'questionHandling', coreKey: 'questionHandling', labelAr: 'القدرة على الإجابة عن الأسئلة', labelEn: t.evalCriterionQuestions, required: true, enabled: true, order: 5 },
            { id: 'overallExperience', coreKey: 'overallExperience', labelAr: 'التجربة التعليمية الشاملة', labelEn: t.evalCriterionOverall, required: true, enabled: true, order: 6 },
          ];
    return src.filter((q) => q.enabled !== false).sort((a, b) => a.order - b.order);
  }, [evaluationQuestions, control?.evaluationQuestions, t]);

  const handleSetRating = (
    configId: string,
    questionId: string,
    val: number
  ) => {
    setRatingsMap((prev) => ({
      ...prev,
      [configId]: {
        ...(prev[configId] || {}),
        [questionId]: val,
      },
    }));
  };

  const areAllRequiredRated = (ratings: Record<string, number>): boolean => {
    const req = activeQuestions.filter((q) => q.required !== false);
    const list = req.length > 0 ? req : activeQuestions;
    return list.every((q) => {
      const val = ratings[q.id];
      return typeof val === 'number' && val >= 1 && val <= 5;
    });
  };

  const handleSubmitFeedback = async (cfg: WorkshopFeedbackConfig) => {
    const rawRatings = ratingsMap[cfg.id] || {};
    if (!areAllRequiredRated(rawRatings)) {
      setFeedbackNotice({
        type: 'error',
        message: t.evalSelectAllRatingsPrompt,
      });
      return;
    }

    setSubmittingId(cfg.id);
    setFeedbackNotice(null);

    const coreRatings: Partial<FeedbackRatingsPayload> & Record<string, number> = { ...EMPTY_RATINGS };
    for (const q of activeQuestions) {
      const val = rawRatings[q.id];
      if (typeof val === 'number' && val >= 1 && val <= 5) {
        if (q.coreKey && q.coreKey in coreRatings) {
          coreRatings[q.coreKey] = val;
        } else if (q.id in coreRatings) {
          coreRatings[q.id] = val;
        }
      }
    }

    const comment = (commentsMap[cfg.id] || '').trim();

    const res = await feedbackService.submitStudentFeedback({
      studentId: student.id,
      studentToken: student.token,
      workshopConfigId: cfg.id,
      ratings: coreRatings,
      customRatings: rawRatings,
      comment,
    });

    setSubmittingId(null);

    if (!res.success) {
      let msg = res.error || 'Submission failed';
      if (res.error === 'WORKSHOP_NOT_UNLOCKED_YET') {
        msg =
          lang === 'ar'
            ? 'لم يحن وقت فتح تقييم هذه الورشة بعد. يفتح التقييم تلقائياً عند موعد بداية الورشة بتوقيت القاهرة.'
            : 'This workshop evaluation is not unlocked yet. It opens automatically at the scheduled Cairo start time.';
      } else if (res.error === 'WORKSHOP_EVALUATION_CLOSED') {
        msg =
          lang === 'ar'
            ? 'انتهى الوقت المحدد لإغلاق تقييم هذه الورشة.'
            : 'The evaluation window for this workshop has closed.';
      } else if (res.error === 'FEEDBACK_CLOSED') {
        msg = t.feedbackDisabledNotice;
      } else if (res.error === 'GROUP_MISMATCH') {
        msg =
          lang === 'ar'
            ? 'هذا التقييم غير مخصص لمجموعتك.'
            : 'This feedback form belongs to another group.';
      } else if (res.error === 'ALREADY_SUBMITTED') {
        msg =
          lang === 'ar'
            ? 'لقد قمت بتسليم تقييم هذه الورشة مسبقاً.'
            : 'Feedback for this workshop has already been submitted.';
      } else if (res.error === 'INVALID_RATINGS') {
        msg = t.evalSelectAllRatingsPrompt;
      }
      setFeedbackNotice({ type: 'error', message: msg });
      return;
    }

    await refreshStudentEvaluations();

    setJustSubmittedId(cfg.id);
    setTimeout(() => {
      setJustSubmittedId((prev) => (prev === cfg.id ? null : prev));
    }, 2200);

    const serverDone =
      res.progress?.completedCount ?? Math.min(progress.requiredCount, progress.completedCount + 1);
    const serverTotal = res.progress?.requiredCount ?? progress.requiredCount;

    setFeedbackNotice({
      type: 'success',
      message: res.certificate
        ? lang === 'ar'
          ? `تم حفظ التقييم وإكمال جميع الورش (${serverDone}/${serverTotal})! شهادتك متاحة الآن.`
          : `All required workshops completed (${serverDone}/${serverTotal})! Your certificate is now available.`
        : res.progress?.allCompleted && res.progress?.attendanceEligible === false
        ? lang === 'ar'
          ? `تم حفظ التقييم (${serverDone}/${serverTotal}). يتطلب تسجيل حضورك الفعلي لفتح الشهادة.`
          : `Feedback saved (${serverDone}/${serverTotal}). Checked-in attendance is required to unlock your certificate.`
        : lang === 'ar'
        ? `تم حفظ التقييم بنجاح في قاعدة البيانات (${serverDone}/${serverTotal}). أكمل جميع الورش المتبقية لفتح الشهادة.`
        : `Feedback saved in Firestore (${serverDone}/${serverTotal}). Complete all remaining workshops to unlock your certificate.`,
    });

    if (res.certificate) {
      setSelectedCert(res.certificate);
    }
  };

  const handleDirectDownload = async (
    cert: StudentCertificate,
    type: 'png' | 'pdf'
  ) => {
    setDownloadingCertId(`${cert.id}_${type}`);
    try {
      if (type === 'png') await downloadCertificateAsPNG(cert);
      else await downloadCertificateAsPDF(cert);
    } finally {
      setDownloadingCertId(null);
    }
  };

  return (
    <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="flex items-start gap-3.5">
          <BrandLogo lang={lang} size="sm" className="hidden sm:flex mt-1" />
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-400 mb-1.5">
              <Award className="w-4 h-4 text-amber-400" />
              <span>{t.platformTagline}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {t.studentCardAndCertsTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {t.studentCardAndCertsSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('dashboard')}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-cyan-400" />
            <span>{t.navDashboard}</span>
          </button>

          {onSignOutPass && (
            <button
              onClick={onSignOutPass}
              className="px-3.5 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 text-xs font-semibold cursor-pointer"
            >
              {t.signOutPassBtn}
            </button>
          )}
        </div>
      </div>

      {/* Compact Student Card Banner + Feedback Progress */}
      <div className={`aurora-card border ${groupTheme.cardBorder} rounded-2xl p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                {t.eventNameOnly}
              </span>
              <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                progress.certificateUnlocked
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-amber-300'
              }`}>
                {progress.certificateUnlocked ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'حالة الشهادة: متاحة' : 'Certificate Status: Available'}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'حالة الشهادة: مقفلة' : 'Certificate Status: Locked'}</span>
                  </>
                )}
              </span>
            </div>
            <div className="text-lg sm:text-xl font-black text-white" dir="auto">
              {student.fullName}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400 font-mono">
              <span className="text-cyan-300 font-bold">
                {formatStudentIdForDisplay(student.id, lang)}
              </span>
              <span>•</span>
              <span className={`px-2 py-0.5 rounded-full border font-sans font-bold ${groupTheme.badge}`}>
                {groupLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
            <div className="bg-[#050814] border border-slate-800 rounded-xl px-4 py-2.5 text-center">
              <div className="text-[10px] font-sans text-slate-400">
                {lang === 'ar' ? 'تقدم التقييمات' : 'Feedback Progress'}
              </div>
              <div className="text-lg font-black text-emerald-400">
                {progress.completedCount} / {progress.requiredCount}
              </div>
            </div>
            <div className="bg-[#050814] border border-slate-800 rounded-xl px-4 py-2.5 text-center">
              <div className="text-[10px] font-sans text-slate-400">
                {lang === 'ar' ? 'الشهادات' : 'Certificates'}
              </div>
              <div className="text-lg font-black text-amber-400">{visibleCertificates.length}</div>
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-200">
              {lang === 'ar'
                ? `تقدم التقييمات: ${progress.completedCount} / ${progress.requiredCount} ورش مكتملة`
                : `Feedback Progress: ${progress.completedCount} / ${progress.requiredCount} Workshops Completed`}
            </span>
            {progress.certificateUnlocked && progress.certificate && (
              <button
                type="button"
                onClick={() => setSelectedCert(progress.certificate)}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Award className="w-3.5 h-3.5" />
                <span>{t.viewCertificateBtn}</span>
              </button>
            )}
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#050814] border border-slate-800 overflow-hidden">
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
        </div>
      </div>

      {feedbackNotice && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
            feedbackNotice.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/50 text-rose-200'
          }`}
        >
          {feedbackNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedbackNotice.message}</span>
        </motion.div>
      )}

      {/* Section 1: Certificates Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <span>{t.certificatesSectionTitle}</span>
          </h2>
          {progress.certificateUnlocked && progress.certificate && (
            <button
              type="button"
              onClick={() => setSelectedCert(progress.certificate)}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="w-4 h-4" />
              <span>{t.viewCertificateBtn}</span>
            </button>
          )}
        </div>

        {visibleCertificates.length === 0 ? (
          <div className="aurora-card border border-dashed border-slate-700/80 rounded-2xl p-8 text-center space-y-3">
            <Lock className="w-7 h-7 text-amber-400/80 mx-auto" />
            <div className="text-sm font-bold text-white">
              {lang === 'ar'
                ? `حالة الشهادة: مقفلة (${progress.completedCount} / ${progress.requiredCount})`
                : `Certificate Status: Locked (${progress.completedCount} / ${progress.requiredCount})`}
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
              {progress.allCompleted && !progress.attendanceEligible
                ? lang === 'ar'
                  ? 'أكملت جميع التقييمات المطلوبة! يجب تسجيل حضورك الفعلي في الفعالية لفتح الشهادة.'
                  : 'All workshop feedback is complete. Checked-in attendance is required to unlock your certificate.'
                : t.noCertificatesYet}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleCertificates.map((cert) => (
              <motion.div
                key={cert.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="aurora-card border border-amber-400/40 rounded-2xl p-5 shadow-lg space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-amber-300 font-bold">
                      {cert.certificateCode}
                    </div>
                    <h3 className="text-base font-black text-white">
                      {formatCertificateEnglishWorkshop(cert.workshopName)}
                    </h3>
                    <div className="text-xs text-slate-300" dir="auto">
                      {cert.studentName}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold tabular-nums">
                    {cert.achievedScore} / {cert.maxScore}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSelectedCert(cert)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>{t.viewCertificateBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingCertId === `${cert.id}_png`}
                    onClick={() => handleDirectDownload(cert, 'png')}
                    className="px-3 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {downloadingCertId === `${cert.id}_png` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{t.downloadCertPngBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingCertId === `${cert.id}_pdf`}
                    onClick={() => handleDirectDownload(cert, 'pdf')}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {downloadingCertId === `${cert.id}_pdf` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    <span>{t.downloadCertPdfBtn}</span>
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Group-Matched Workshop Feedback Forms (6 un-defaulted criteria) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-cyan-400" />
            <span>
              {t.feedbackAvailableTab} ({groupLabel})
            </span>
          </h2>
        </div>

        {!isGlobalOpen && (
          <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs sm:text-sm flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{t.feedbackDisabledNotice}</span>
          </div>
        )}

        {studentGroupWorkshops.length === 0 ? (
          <div className="aurora-card border border-slate-700/70 rounded-2xl p-8 text-center text-xs sm:text-sm text-slate-400">
            {lang === 'ar'
              ? 'لا توجد نماذج تقييم مضافة لمجموعتك حتى الآن.'
              : 'No workshop feedback forms are configured for your group yet.'}
          </div>
        ) : (
          <div className="space-y-4">
            {studentGroupWorkshops.map((cfg, idx) => {
              const alreadyDone = completedConfigSet.has(cfg.id);
              const isUnlocked = nowMs >= cfg.unlockTimestamp;
              const isClosedByDeadline =
                typeof cfg.closeTimestamp === 'number' &&
                Number.isFinite(cfg.closeTimestamp) &&
                (Boolean(cfg.closeTime) || Boolean(control?.requireClosingDeadline)) &&
                nowMs > cfg.closeTimestamp;
              const ratings = ratingsMap[cfg.id] || {};
              const allRated = areAllRequiredRated(ratings);
              const unlockTimeFormatted = new Date(cfg.unlockTimestamp).toLocaleTimeString(
                lang === 'ar' ? 'ar-EG' : 'en-US',
                { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }
              );
              const closeTimeFormatted =
                typeof cfg.closeTimestamp === 'number' && Number.isFinite(cfg.closeTimestamp)
                  ? new Date(cfg.closeTimestamp).toLocaleTimeString(
                      lang === 'ar' ? 'ar-EG' : 'en-US',
                      { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }
                    )
                  : '';
              const countdownText = !isUnlocked
                ? formatCountdownMs(cfg.unlockTimestamp - nowMs)
                : '';

              return (
                <AnimatedFeedbackCard
                  key={cfg.id}
                  index={idx}
                  justSubmitted={justSubmittedId === cfg.id}
                >
                <div
                  className={`aurora-card border rounded-2xl p-5 sm:p-6 space-y-4 ${
                    alreadyDone
                      ? 'border-emerald-500/40'
                      : isClosedByDeadline
                      ? 'border-rose-500/40'
                      : isUnlocked && isGlobalOpen
                      ? 'border-cyan-500/40'
                      : 'border-slate-700/70'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                        <span className={`px-2 py-0.5 rounded-md border font-sans font-bold ${groupTheme.badge}`}>
                          {groupLabel}
                        </span>
                        <span className="text-cyan-300 font-bold">
                          {t.feedbackPeriodLabel} #{cfg.periodOrder}
                        </span>
                        <span className="text-slate-400" dir="ltr">
                          {formatTimeRange(cfg.startTime, cfg.endTime, lang)}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">{localizeScheduleDay(cfg.day, lang)}</span>
                      </div>

                      <h3 className="text-base sm:text-lg font-bold text-white">
                        {localizeScheduleSubject(cfg.workshopName, lang)}
                      </h3>

                      {cfg.instructor && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                          <span className="inline-flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span>{localizeInstructorName(cfg.instructor, lang)}</span>
                          </span>
                          {cfg.instructorRole && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                cfg.instructorRole === 'young_instructor'
                                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                  : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                              }`}
                            >
                              {cfg.instructorRole === 'young_instructor'
                                ? t.roleYoungInstructorLabel
                                : t.roleTeacherLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      {alreadyDone ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t.feedbackSubmittedBadge}</span>
                        </span>
                      ) : !isGlobalOpen ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold">
                          <Lock className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'مغلق من الإدارة' : 'Closed by Admin'}</span>
                        </span>
                      ) : isClosedByDeadline ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold">
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'ar'
                              ? `أغلق التقييم (${closeTimeFormatted})`
                              : `Evaluation Closed (${closeTimeFormatted})`}
                          </span>
                        </span>
                      ) : isUnlocked ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-xs font-bold">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{t.feedbackReadyBadge}</span>
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold font-mono">
                            <Clock className="w-3.5 h-3.5 text-amber-400" />
                            <span>
                              {t.feedbackLockedUntil} {unlockTimeFormatted}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                            {t.evalStartsCountdownLabel}: {countdownText}
                          </span>
                        </div>
                      )}

                      {!alreadyDone &&
                        !isClosedByDeadline &&
                        closeTimeFormatted &&
                        (Boolean(cfg.closeTime) || Boolean(control?.requireClosingDeadline)) && (
                          <span className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                            {lang === 'ar'
                              ? `يغلق عند ${closeTimeFormatted} (توقيت القاهرة)`
                              : `Closes at ${closeTimeFormatted} (Cairo)`}
                          </span>
                        )}

                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {lang === 'ar' ? `الحد الأقصى للدرجة: ${cfg.maxScore}` : `Max Score: ${cfg.maxScore}`}
                      </span>
                    </div>
                  </div>

                  {!alreadyDone && isUnlocked && !isClosedByDeadline && isGlobalOpen && (
                    <div className="space-y-4">
                      <p className="text-[11px] text-cyan-300 font-semibold">
                        {t.evalSelectAllRatingsPrompt}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {activeQuestions.map((q) => {
                          const qLabel =
                            lang === 'ar' ? q.labelAr || q.labelEn : q.labelEn || q.labelAr;
                          const val = ratings[q.id] || 0;
                          return (
                            <div
                              key={q.id}
                              className={`bg-[#050814] border rounded-xl p-3 flex items-center justify-between gap-2 ${
                                val > 0 ? 'border-amber-500/40' : 'border-slate-800'
                              }`}
                            >
                              <span className="text-xs font-semibold text-slate-200">
                                {qLabel}
                                {q.required !== false && <span className="text-rose-400 ms-1">*</span>}
                              </span>
                              <div className="flex items-center gap-1" dir="ltr">
                                {[1, 2, 3, 4, 5].map((starVal) => (
                                  <button
                                    key={starVal}
                                    type="button"
                                    aria-label={`${qLabel} ${starVal}`}
                                    onClick={() => handleSetRating(cfg.id, q.id, starVal)}
                                    className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                                  >
                                    <Star
                                      className={`w-4 h-4 ${
                                        val >= starVal
                                          ? 'text-amber-400 fill-amber-400'
                                          : 'text-slate-600'
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                          {t.feedbackCommentLabel}
                        </label>
                        <textarea
                          rows={2}
                          value={commentsMap[cfg.id] || ''}
                          onChange={(e) =>
                            setCommentsMap((prev) => ({ ...prev, [cfg.id]: e.target.value }))
                          }
                          placeholder={t.feedbackCommentPlaceholder}
                          className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-xs text-white focus:outline-none"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={submittingId === cfg.id || !allRated}
                          onClick={() => handleSubmitFeedback(cfg)}
                          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-lg shadow-cyan-950/50 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {submittingId === cfg.id ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t.submittingFeedback}</span>
                            </>
                          ) : (
                            <>
                              <Award className="w-4 h-4" />
                              <span>{t.submitFeedbackBtn}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                </AnimatedFeedbackCard>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Workshop Feedback History Table */}
      <section className="space-y-4">
        <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
          <History className="w-5 h-5 text-emerald-400" />
          <span>{t.feedbackHistoryTab}</span>
        </h2>

        {submissions.length === 0 ? (
          <div className="aurora-card border border-slate-700/70 rounded-2xl p-8 text-center text-xs sm:text-sm text-slate-400">
            {lang === 'ar'
              ? 'لا يوجد سجل تقييمات مكتملة حتى الآن.'
              : 'No completed workshop feedback submissions recorded yet.'}
          </div>
        ) : (
          <div className="aurora-card border border-slate-700/70 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left rtl:text-right">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{lang === 'ar' ? 'الورشة' : 'Workshop'}</th>
                    <th className="px-4 py-3 font-semibold">{t.feedbackInstructorLabel}</th>
                    <th className="px-4 py-3 font-semibold">{t.feedbackScoreLabel}</th>
                    <th className="px-4 py-3 font-semibold">{t.colStatus}</th>
                    <th className="px-4 py-3 font-semibold">{t.feedbackCompletionDate}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-900/40">
                      <td className="px-4 py-3 font-bold text-white">
                        {localizeScheduleSubject(sub.workshopName, lang)}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {sub.instructor ? localizeInstructorName(sub.instructor, lang) : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-300 tabular-nums">
                        {sub.achievedScore} / {sub.maxScore}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t.feedbackSubmittedBadge}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">
                        {new Date(sub.submittedAt).toLocaleString(
                          lang === 'ar' ? 'ar-EG' : 'en-US'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <CertificateModal
        certificate={selectedCert}
        lang={lang}
        onClose={() => setSelectedCert(null)}
      />
    </div>
  );
};
