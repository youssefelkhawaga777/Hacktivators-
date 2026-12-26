import React, { useState, useEffect } from 'react';
import { EducationalStage, EventConfig, Language, PlatformStateResponse, Student } from '../types';
import { translations } from '../translations';
import { storageService } from '../services/storageService';
import { feedbackService, isRegistrationEffectiveOpen } from '../services/feedbackService';
import { BrandLogo } from '../components/BrandLogo';
import { formatStudentIdForDisplay } from '../utils/strictLocalization';
import { isValidE164Phone, normalizeE164Phone } from '../utils/phoneUtils';
import {
  User,
  Phone,
  GraduationCap,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  Search,
  Loader2,
  Lock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface RegistrationPageProps {
  lang: Language;
  onRegistrationSuccess: (student: Student) => void;
  onOpenLookup: () => void;
  platformState?: PlatformStateResponse | null;
}

export const RegistrationPage: React.FC<RegistrationPageProps> = ({
  lang,
  onRegistrationSuccess,
  onOpenLookup,
  platformState = null,
}) => {
  const t = translations[lang];
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  const [fullName, setFullName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [stage, setStage] = useState<EducationalStage>('preparatory');
  const [classroom, setClassroom] = useState('');
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateStudent, setDuplicateStudent] = useState<Student | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRegistrationOpen, setIsRegistrationOpen] = useState<boolean>(true);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);
  const [eventConfig, setEventConfig] = useState<EventConfig | null>(null);
  const [completedRegistration, setCompletedRegistration] = useState<{
    student: Student;
    inviteLink: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Subscribe to real-time database registration status & deadline
  useEffect(() => {
    const unsubscribe = storageService.subscribeToRegistrationStatus((isOpen) => {
      setIsRegistrationOpen(isOpen);
      setIsLoadingStatus(false);
    });
    const unsubEvent = feedbackService.subscribeToEventConfig((cfg) => {
      setEventConfig(cfg);
      if (!isRegistrationEffectiveOpen(cfg)) {
        setIsRegistrationOpen(false);
      }
      setIsLoadingStatus(false);
    });

    const interval = setInterval(() => {
      setEventConfig((prev) => {
        if (prev && !isRegistrationEffectiveOpen(prev)) {
          setIsRegistrationOpen(false);
        }
        return prev;
      });
    }, 5000);

    return () => {
      unsubscribe();
      unsubEvent();
      clearInterval(interval);
    };
  }, []);

  const validateStep1 = (): boolean => {
    const errs: Record<string, string> = {};

    if (!fullName.trim() || fullName.trim().length < 3) {
      errs.fullName = t.errNameRequired;
    }

    const trimmedStudent = studentPhone.trim();
    const normalizedStudent = trimmedStudent ? normalizeE164Phone(trimmedStudent) : '';
    if (trimmedStudent && !isValidE164Phone(normalizedStudent)) {
      errs.studentPhone = t.errStudentPhoneInvalid;
    }

    const trimmedParent = parentPhone.trim();
    const normalizedParent = normalizeE164Phone(trimmedParent);
    if (!trimmedParent || !isValidE164Phone(normalizedParent)) {
      errs.parentPhone = t.errParentPhoneInvalid;
    } else if (normalizedStudent && normalizedParent === normalizedStudent) {
      errs.parentPhone = t.errPhonesSame;
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errs: Record<string, string> = {};

    if (!stage) {
      errs.stage = t.errStageRequired;
    }

    if (!classroom.trim()) {
      errs.classroom = t.errClassroomRequired;
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep === 1) {
      if (validateStep1()) {
        setCurrentStep(2);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep2()) return;

    setIsSubmitting(true);
    setDuplicateStudent(null);

    try {
      const result = await storageService.registerStudent({
        fullName,
        studentPhone,
        parentPhone,
        stage,
        classroom,
      });

      setIsSubmitting(false);

      if (!result.success) {
        if ((result.error === 'DUPLICATE_PHONE' || result.error === 'DUPLICATE_STUDENT') && result.student) {
          setDuplicateStudent(result.student);
          return;
        }
        if (result.error === 'REGISTRATION_CLOSED') {
          setErrors({
            form: t.errRegistrationClosed,
          });
          return;
        }
        if (result.error === 'INVALID_STUDENT_PHONE') {
          setErrors({ form: t.errStudentPhoneInvalid });
          setCurrentStep(1);
          return;
        }
        if (result.error === 'INVALID_PARENT_PHONE') {
          setErrors({ form: t.errParentPhoneInvalid });
          setCurrentStep(1);
          return;
        }
        if (result.error === 'SAME_PHONE') {
          setErrors({ form: t.errPhonesSame });
          setCurrentStep(1);
          return;
        }
        setErrors({
          form:
            lang === 'ar'
              ? 'فشل التسجيل. يرجى المحاولة مرة أخرى.'
              : result.error || 'Registration failed. Please try again.',
        });
        return;
      }

      if (result.student) {
        const inviteLink =
          result.groupInviteLink ||
          (platformState?.groupInvite?.enabled ? platformState.groupInvite.link : '');
        if (inviteLink) {
          setCompletedRegistration({ student: result.student, inviteLink });
          return;
        }
        onRegistrationSuccess(result.student);
      }
    } catch {
      setIsSubmitting(false);
      setErrors({
        form:
          lang === 'ar'
            ? 'فشل التسجيل. يرجى المحاولة مرة أخرى.'
            : 'Registration failed. Please try again.',
      });
    }
  };

  if (completedRegistration) {
    return (
      <div className="py-14 px-4 sm:px-6 lg:px-8 max-w-2xl mx-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-3xl aurora-card border border-emerald-500/40 p-7 sm:p-10 shadow-2xl space-y-6 text-center"
        >
          <BrandLogo lang={lang} size="md" className="mx-auto" />
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black text-white">{t.regSuccessTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-300">{t.regSuccessDesc}</p>
            <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs font-mono bg-slate-900/90 border border-slate-700 px-3.5 py-1.5 rounded-xl text-cyan-300 mt-1">
              <span>{completedRegistration.student.fullName}</span>
              <span>·</span>
              <span>{formatStudentIdForDisplay(completedRegistration.student.id, lang)}</span>
              <span>·</span>
              <span>
                {lang === 'ar' ? 'المجموعة:' : 'Group:'} {completedRegistration.student.group}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-cyan-950/35 border border-cyan-500/40 p-5 space-y-3 text-start">
            <div className="text-sm font-black text-cyan-300">{t.groupInviteBannerTitle}</div>
            <p className="text-xs text-slate-300">{t.groupInviteBannerDesc}</p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={completedRegistration.inviteLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs sm:text-sm font-bold shadow-lg"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{t.groupInviteOpenBtn}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(completedRegistration.inviteLink);
                  setCopiedInvite(true);
                  setTimeout(() => setCopiedInvite(false), 2000);
                }}
                className="px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-4 h-4 text-cyan-400" />
                <span>{copiedInvite ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}</span>
              </button>
            </div>
            <div className="text-[11px] font-mono text-slate-400 break-all" dir="ltr">
              {completedRegistration.inviteLink}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRegistrationSuccess(completedRegistration.student)}
            className="w-full py-3.5 px-6 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-500 shadow-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{t.goToDashboard}</span>
            <ArrowIcon className="w-4 h-4" />
          </button>
        </motion.div>
      </div>
    );
  }

  // Branded Loading State while verifying live Firestore status
  if (isLoadingStatus) {
    return (
      <div className="py-20 px-4 max-w-md mx-auto text-center space-y-4">
        <BrandLogo lang={lang} size="md" className="mx-auto animate-pulse" />
        <div className="flex items-center justify-center gap-2 text-xs sm:text-sm text-cyan-300 font-semibold">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>
            {lang === 'ar'
              ? 'جاري التحقق من حالة التسجيل...'
              : 'Checking live registration status...'}
          </span>
        </div>
      </div>
    );
  }

  // Closed Registration Announcement Screen
  if (!isRegistrationOpen) {
    return (
      <div className="py-16 px-4 sm:px-6 lg:px-8 max-w-2xl mx-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="relative rounded-3xl aurora-card border-2 border-cyan-500/30 p-8 sm:p-12 shadow-2xl shadow-cyan-950/50 text-center overflow-hidden"
        >
          {/* Ambient Glow Orbs */}
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />

          <BrandLogo lang={lang} size="md" className="mx-auto mb-5" />

          {/* Platform Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold text-cyan-300 bg-cyan-950/60 border border-cyan-700/50 mb-6 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>{t.platformTagline}</span>
          </div>

          {/* Glowing Animated Icon */}
          <div className="relative w-16 h-16 mx-auto mb-5">
            <div className="absolute inset-0 bg-gradient-to-tr from-cyan-500 to-purple-600 rounded-2xl blur-lg opacity-40 animate-pulse" />
            <div className="relative w-full h-full bg-[#0a1130] border border-cyan-400/40 rounded-2xl flex items-center justify-center text-cyan-300 shadow-xl">
              <Lock className="w-8 h-8 text-cyan-400" />
            </div>
          </div>

          {/* Announcement Text */}
          <div className="space-y-4 mb-8">
            <h1 className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-100 to-purple-300 tracking-tight">
              {t.regClosedTitle}
            </h1>

            <div className="max-w-lg mx-auto py-3 px-4 rounded-2xl bg-cyan-950/30 border border-cyan-800/40">
              <p className="text-base sm:text-lg font-bold text-white leading-relaxed">
                {t.regClosedMainMsg}
              </p>
            </div>

            <p className="text-sm sm:text-base text-slate-300 font-medium leading-relaxed">
              {t.regClosedSubMsg}
            </p>
          </div>

          {/* Helpful Action */}
          <div className="pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenLookup}
              className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-cyan-950/50 cursor-pointer transition-all hover:scale-[1.02]"
            >
              <Search className="w-4 h-4" />
              <span>{t.findMyRegistration}</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 mt-4">
            {t.regClosedNoticeHelp}
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="py-12 px-4 sm:px-6 lg:px-8 max-w-2xl mx-auto">
      {/* Title */}
      <div className="text-center mb-8">
        <BrandLogo lang={lang} size="md" className="mx-auto mb-4" />
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-cyan-400 bg-cyan-950/40 border border-cyan-800/40 mb-3"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t.platformTagline}</span>
        </motion.div>
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-2">
          {t.regTitle}
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          {t.regSubtitle}
        </p>
        {eventConfig?.registrationDeadline && (
          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-950/50 border border-amber-500/40 text-[11px] font-semibold text-amber-200">
            <span>
              {lang === 'ar' ? 'آخر موعد للتسجيل:' : 'Registration Deadline:'}{' '}
              {new Date(eventConfig.registrationDeadline).toLocaleString(
                lang === 'ar' ? 'ar-EG' : 'en-US'
              )}
            </span>
          </div>
        )}
      </div>

      {/* Steps Indicator */}
      <div className="flex items-center justify-center gap-3 mb-8">
        <button
          type="button"
          onClick={() => setCurrentStep(1)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            currentStep === 1
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] font-bold">
            1
          </span>
          <span>{t.step1}</span>
        </button>

        <span className="text-slate-600">―</span>

        <button
          type="button"
          onClick={() => {
            if (validateStep1()) setCurrentStep(2);
          }}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            currentStep === 2
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] font-bold">
            2
          </span>
          <span>{t.step2}</span>
        </button>
      </div>

      {/* Main Registration Card */}
      <div className="aurora-card border border-cyan-500/25 rounded-2xl p-6 sm:p-8 shadow-2xl relative">
        {errors.form && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errors.form}</span>
          </div>
        )}

        {duplicateStudent && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mb-6 p-4 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p className="text-xs sm:text-sm font-semibold">{t.errPhoneExists}</p>
                <p className="text-xs text-amber-300/80">
                  {lang === 'ar'
                    ? `المسجل باسم: ${duplicateStudent.fullName} (كود: ${formatStudentIdForDisplay(duplicateStudent.id, lang)})`
                    : `Registered to: ${duplicateStudent.fullName} (ID: ${duplicateStudent.id})`}
                </p>
                <button
                  type="button"
                  onClick={() => onRegistrationSuccess(duplicateStudent)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t.lookupExisting}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}

        <form onSubmit={currentStep === 1 ? handleNextStep : handleSubmit}>
          <AnimatePresence mode="wait">
            {currentStep === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.fullNameLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-400">
                      <User className="w-4 h-4 text-cyan-400" />
                    </div>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (errors.fullName) setErrors({ ...errors, fullName: '' });
                      }}
                      placeholder={t.fullNamePlaceholder}
                      className={`w-full ps-10 pe-4 py-3 bg-[#060a1c] border ${
                        errors.fullName ? 'border-rose-500' : 'border-slate-800 focus:border-cyan-500'
                      } rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors`}
                      required
                    />
                  </div>
                  {errors.fullName && (
                    <p className="text-rose-400 text-xs mt-1">{errors.fullName}</p>
                  )}
                </div>

                {/* Student Phone (OPTIONAL, supports international E.164) */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.studentPhoneLabel}{' '}
                    <span className="text-[11px] font-medium text-cyan-400">
                      ({lang === 'ar' ? 'اختياري' : 'Optional'})
                    </span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-400">
                      <Phone className="w-4 h-4 text-cyan-400" />
                    </div>
                    <input
                      type="tel"
                      dir="ltr"
                      value={studentPhone}
                      onChange={(e) => {
                        setStudentPhone(e.target.value);
                        if (errors.studentPhone) setErrors({ ...errors, studentPhone: '' });
                      }}
                      placeholder={t.studentPhonePlaceholder}
                      className={`w-full ps-10 pe-4 py-3 bg-[#060a1c] border ${
                        errors.studentPhone ? 'border-rose-500' : 'border-slate-800 focus:border-cyan-500'
                      } rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors text-left font-mono`}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {t.studentPhoneHint}
                  </p>
                  {errors.studentPhone && (
                    <p className="text-rose-400 text-xs mt-1">{errors.studentPhone}</p>
                  )}
                </div>

                {/* Parent Phone (REQUIRED, supports international E.164) */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.parentPhoneLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-slate-400">
                      <Phone className="w-4 h-4 text-purple-400" />
                    </div>
                    <input
                      type="tel"
                      dir="ltr"
                      value={parentPhone}
                      onChange={(e) => {
                        setParentPhone(e.target.value);
                        if (errors.parentPhone) setErrors({ ...errors, parentPhone: '' });
                      }}
                      placeholder={t.parentPhonePlaceholder}
                      className={`w-full ps-10 pe-4 py-3 bg-[#060a1c] border ${
                        errors.parentPhone ? 'border-rose-500' : 'border-slate-800 focus:border-cyan-500'
                      } rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors text-left font-mono`}
                      required
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {t.parentPhoneHint}
                  </p>
                  {errors.parentPhone && (
                    <p className="text-rose-400 text-xs mt-1">{errors.parentPhone}</p>
                  )}
                </div>

                {/* Next Button */}
                <div className="pt-2">
                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    className="w-full py-3.5 px-6 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <span>{lang === 'ar' ? 'التالي: البيانات الدراسية' : 'Next: Academic Placement'}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </motion.button>
                </div>
              </motion.div>
            )}

            {currentStep === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* Educational Stage */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-2">
                    {t.stageLabel} <span className="text-rose-400">*</span>
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {(['primary', 'preparatory', 'secondary'] as EducationalStage[]).map((stg) => {
                      const isSelected = stage === stg;
                      const stageLabel =
                        stg === 'primary'
                          ? t.stagePrimary
                          : stg === 'preparatory'
                          ? t.stagePrep
                          : t.stageSec;

                      return (
                        <button
                          key={stg}
                          type="button"
                          onClick={() => {
                            setStage(stg);
                            if (errors.stage) setErrors({ ...errors, stage: '' });
                          }}
                          className={`p-3.5 rounded-xl border text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-lg shadow-cyan-950/50'
                              : 'bg-[#060a1c] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <GraduationCap
                            className={`w-5 h-5 mx-auto mb-1.5 ${
                              isSelected ? 'text-cyan-400' : 'text-slate-500'
                            }`}
                          />
                          <div className="text-xs sm:text-sm font-bold">{stageLabel}</div>
                        </button>
                      );
                    })}
                  </div>
                  {errors.stage && <p className="text-rose-400 text-xs mt-1">{errors.stage}</p>}
                </div>

                {/* Classroom designation */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    {t.classroomLabel} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={classroom}
                    onChange={(e) => {
                      setClassroom(e.target.value);
                      if (errors.classroom) setErrors({ ...errors, classroom: '' });
                    }}
                    placeholder={t.classroomPlaceholder}
                    className={`w-full px-4 py-3 bg-[#060a1c] border ${
                      errors.classroom ? 'border-rose-500' : 'border-slate-800 focus:border-cyan-500'
                    } rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none transition-colors font-mono`}
                    required
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    {t.classroomHelp}
                  </p>
                  {errors.classroom && (
                    <p className="text-rose-400 text-xs mt-1">{errors.classroom}</p>
                  )}
                </div>

                {/* Balanced Group Allocation Notice */}
                <div className="bg-[#050814] border border-cyan-900/40 rounded-xl p-3.5 text-xs text-slate-400 flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {lang === 'ar'
                      ? 'يتم توزيع الطلاب تلقائياً عبر معاملة سحابية مؤمنة بين المجموعات النشطة لضمان التوازن الدقيق.'
                      : 'Students are automatically balanced across all active groups via concurrency-safe Cloud Firestore transactions.'}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {lang === 'ar' ? 'السابق' : 'Back'}
                  </button>

                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3.5 px-6 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 hover:from-cyan-400 hover:to-purple-500 shadow-xl shadow-cyan-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>{t.registering}</span>
                      </>
                    ) : (
                      <>
                        <span>{t.submitRegistration}</span>
                        <ArrowIcon className="w-4 h-4" />
                      </>
                    )}
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>

        {/* Existing registration lookup link */}
        <div className="mt-8 pt-6 border-t border-slate-800/80 text-center">
          <p className="text-xs text-slate-400 mb-2">{t.lookupPrompt}</p>
          <button
            type="button"
            onClick={onOpenLookup}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{t.lookupBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
