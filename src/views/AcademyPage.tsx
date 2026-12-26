import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AcademyCourse,
  AcademyEnrollmentExtended,
  AcademyGroup,
  AcademyGroupProgress,
  AcademyNotification,
  AcademySession,
  Language,
} from '../types';
import {
  clearAcademyPortalSession,
  loadAcademyPortalSession,
  saveAcademyPortalSession,
} from '../services/platformService';
import { tekvoryService } from '../services/tekvoryService';
import { AuroraCard, StatusIndicator } from '../components/ui/AuroraPrimitives';
import {
  AlertCircle,
  Bell,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Send,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';

interface AcademyPageProps {
  lang: Language;
}

export const AcademyPage: React.FC<AcademyPageProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [academyInfo, setAcademyInfo] = useState<{
    active: boolean;
    nameAr: string;
    nameEn: string;
    logoUrl: string | null;
  }>({
    active: false,
    nameAr: 'TEKVORY',
    nameEn: 'TEKVORY',
    logoUrl: null,
  });
  const [courses, setCourses] = useState<AcademyCourse[]>([]);
  const [groups, setGroups] = useState<AcademyGroup[]>([]);
  const [selectedGroupByCourse, setSelectedGroupByCourse] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);

  // Student Portal State
  const [portalCode, setPortalCode] = useState('');
  const [portalToken, setPortalToken] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalData, setPortalData] = useState<{
    enrollments: AcademyEnrollmentExtended[];
    courses: AcademyCourse[];
    unlockedGroups: Array<{
      id: string;
      courseId: string;
      nameAr: string;
      nameEn: string;
      scheduleSummary: string;
      whatsappLink: string;
    }>;
    sessions: AcademySession[];
    notifications: AcademyNotification[];
    progress: AcademyGroupProgress[];
  } | null>(null);

  // Enrollment Modal State
  const [enrollTarget, setEnrollTarget] = useState<{
    course: AcademyCourse;
    group: AcademyGroup | null;
  } | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [stage, setStage] = useState('secondary');
  const [grade, setGrade] = useState('');
  const [age, setAge] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentReceiptDataUrl, setPaymentReceiptDataUrl] = useState<string | null>(null);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [createdEnrollment, setCreatedEnrollment] = useState<AcademyEnrollmentExtended | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    const res = await tekvoryService.fetchPublicOverview();
    setAcademyInfo({
      ...res.academy,
      nameAr: (res.academy?.nameAr || 'TEKVORY').replace(/TEKVORY\s+Academy/gi, 'TEKVORY'),
      nameEn: (res.academy?.nameEn || 'TEKVORY').replace(/TEKVORY\s+Academy/gi, 'TEKVORY'),
    });
    setCourses(res.courses || []);
    setGroups(res.groups || []);
    setSelectedGroupByCourse((prev) => {
      const next = { ...prev };
      for (const c of res.courses || []) {
        if (!next[c.id]) {
          const firstGrp = (res.groups || []).find((g) => g.courseId === c.id);
          if (firstGrp) next[c.id] = firstGrp.id;
        }
      }
      return next;
    });
    setIsLoading(false);
  }, []);

  const loadPortal = useCallback(async (creds: { enrollmentCode?: string; accessToken: string; phone?: string }) => {
    setPortalLoading(true);
    setPortalError(null);
    const res = await tekvoryService.fetchMyPortal(creds);
    setPortalLoading(false);
    if (!res.success) {
      setPortalError(
        res.error || (isAr ? 'بيانات الدخول غير صحيحة.' : 'Invalid TEKVORY credentials.')
      );
      return;
    }
    setPortalData({
      enrollments: res.enrollments,
      courses: res.courses,
      unlockedGroups: res.unlockedGroups,
      sessions: res.sessions,
      notifications: res.notifications,
      progress: res.progress,
    });
    if (res.enrollments[0]) {
      saveAcademyPortalSession({
        enrollmentCode: res.enrollments[0].enrollmentCode,
        accessToken: res.enrollments[0].accessToken,
        phone: res.enrollments[0].phone,
      });
      window.dispatchEvent(new Event('academy-session-updated'));
    }
  }, [isAr]);

  useEffect(() => {
    void loadOverview();
    const saved = loadAcademyPortalSession();
    if (saved?.accessToken) {
      setPortalCode(saved.enrollmentCode || '');
      setPortalToken(saved.accessToken);
      void loadPortal(saved);
    }
  }, [loadOverview, loadPortal]);

  const groupsByCourse = useMemo(() => {
    const map = new Map<string, AcademyGroup[]>();
    for (const g of groups) {
      const arr = map.get(g.courseId) || [];
      arr.push(g);
      map.set(g.courseId, arr);
    }
    return map;
  }, [groups]);

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_900_000) {
      setEnrollError(isAr ? 'حجم صورة الإيصال يجب ألا يتجاوز 1.9 ميجابايت.' : 'Receipt image must be under 1.9MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPaymentReceiptDataUrl(reader.result);
        setEnrollError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollTarget) return;
    setEnrollError(null);
    const { course, group } = enrollTarget;
    const parsedAge = Number(age);
    if (!fullName.trim() || !phone.trim() || !Number.isFinite(parsedAge) || parsedAge < 4 || parsedAge > 60) {
      setEnrollError(
        isAr
          ? 'يرجى إدخال الاسم، رقم الهاتف، والعمر الصحيح.'
          : 'Please enter full name, phone number, and a valid age.'
      );
      return;
    }

    const isPaid = Boolean(group && !group.instapayInfo?.isFree && Number(group.instapayInfo?.amountEgp || 0) > 0);
    if (isPaid && (!paymentReceiptDataUrl || paymentReference.trim().length < 3)) {
      setEnrollError(
        isAr
          ? 'يرجى رفع صورة إيصال التحويل وإدخال رقم العملية / المرجع لتأكيد الحجز.'
          : 'Please upload the InstaPay transfer receipt image and enter the payment reference.'
      );
      return;
    }

    setIsEnrolling(true);
    const res = await tekvoryService.enroll({
      courseId: course.id,
      groupId: group?.id,
      fullName: fullName.trim(),
      phone: phone.trim(),
      parentPhone: parentPhone.trim() || undefined,
      stage,
      grade: grade.trim() || undefined,
      age: parsedAge,
      paymentReference: paymentReference.trim() || undefined,
      paymentReceiptDataUrl: paymentReceiptDataUrl || undefined,
    });
    setIsEnrolling(false);

    if (!res.success || !res.enrollment) {
      const code = res.error;
      setEnrollError(
        code === 'ALREADY_ENROLLED_IN_COURSE' || code === 'DUPLICATE_ACADEMY_ENROLLMENT'
          ? isAr
            ? 'أنت مسجل بالفعل في هذه المجموعة بنفس رقم الهاتف.'
            : 'You are already enrolled in this group with this phone number.'
          : code === 'GROUP_FULL'
          ? isAr
            ? 'المجموعة مكتملة العدد حالياً.'
            : 'This group has reached full capacity.'
          : code === 'RECEIPT_AND_REFERENCE_REQUIRED'
          ? isAr
            ? 'صورة الإيصال ورقم المرجع مطلوبان لإتمام التسجيل.'
            : 'Receipt image and payment reference are required.'
          : res.error || (isAr ? 'تعذر إتمام التسجيل.' : 'Enrollment failed.')
      );
      return;
    }

    setCreatedEnrollment(res.enrollment);
    setPortalCode(res.enrollment.enrollmentCode);
    setPortalToken(res.enrollment.accessToken);
    window.dispatchEvent(new Event('academy-session-updated'));
    await Promise.all([
      loadOverview(),
      loadPortal({
        enrollmentCode: res.enrollment.enrollmentCode,
        accessToken: res.enrollment.accessToken,
        phone: res.enrollment.phone,
      }),
    ]);
  };

  const handlePortalSignOut = () => {
    clearAcademyPortalSession();
    window.dispatchEvent(new Event('academy-session-updated'));
    setPortalData(null);
    setPortalCode('');
    setPortalToken('');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* TEKVORY Hero Banner */}
      <AuroraCard className="p-6 sm:p-8 border-purple-500/40 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {academyInfo.logoUrl ? (
            <img
              src={academyInfo.logoUrl}
              alt="TEKVORY"
              className="w-16 h-16 rounded-2xl object-contain bg-slate-950 border border-purple-500/40 p-1.5 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-600/30 to-cyan-500/30 border border-purple-400/50 text-purple-300 flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-8 h-8" />
            </div>
          )}
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-[10px] font-bold text-purple-300 mb-1.5">
              <Sparkles className="w-3 h-3" />
              <span>{isAr ? 'منظومة TEKVORY للتدريب التفاعلي والمجموعات' : 'TEKVORY Live Cohorts & Learning System'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              {isAr ? academyInfo.nameAr : academyInfo.nameEn}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              {isAr
                ? 'اختر الكورس والمجموعة المناسبة، وأرسل إيصال الدفع عبر InstaPay. تفتح مجموعة الواتساب والحصص تلقائياً فور تأكيد الإدارة.'
                : 'Select a course and group, submit your InstaPay transfer receipt, and access private WhatsApp & live sessions upon Admin confirmation.'}
            </p>
          </div>
        </div>

        <StatusIndicator
          tone={academyInfo.active ? 'emerald' : 'cyan'}
          label={
            academyInfo.active
              ? isAr
                ? 'مفتوحة الآن'
                : 'Active Now'
              : isAr
              ? 'بوابة TEKVORY'
              : 'TEKVORY Portal'
          }
        />
      </AuroraCard>

      {/* Enrolled Student Portal */}
      <AuroraCard className="p-6 border-purple-500/30 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-purple-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                {isAr ? 'بوابة الطالب في TEKVORY' : 'My TEKVORY Student Portal'}
              </h2>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'تظهر حالة تأكيد الدفع، رابط جروب الواتساب الخاص بالمجموعة (بعد التأكيد فقط)، والحصص ونسبة الحضور.'
                  : 'Track payment confirmation, unlock your group WhatsApp link once confirmed, and view sessions & progress.'}
              </p>
            </div>
          </div>

          {portalData && (
            <button
              type="button"
              onClick={handlePortalSignOut}
              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
            </button>
          )}
        </div>

        {!portalData ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadPortal({ enrollmentCode: portalCode.trim(), accessToken: portalToken.trim() });
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                {isAr ? 'كود التسجيل (مثل TKV-...)' : 'Enrollment Code (e.g. TKV-...)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={portalCode}
                onChange={(e) => setPortalCode(e.target.value)}
                placeholder="TKV-123456"
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                {isAr ? 'رمز الدخول (Access Token)' : 'Access Token'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={portalToken}
                onChange={(e) => setPortalToken(e.target.value)}
                placeholder="TKV-XXXXXXXX"
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
                required
              />
            </div>
            <button
              type="submit"
              disabled={portalLoading}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {portalLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
              <span>{isAr ? 'دخول بوابة TEKVORY' : 'Open My TEKVORY Portal'}</span>
            </button>
            {portalError && (
              <div className="sm:col-span-3 p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
                {portalError}
              </div>
            )}
          </form>
        ) : (
          <div className="space-y-5">
            {/* Enrollment Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {portalData.enrollments.map((en) => {
                const crs = portalData.courses.find((c) => c.id === en.courseId);
                const unlockedGroup = portalData.unlockedGroups.find((g) => g.id === en.groupId);
                const prog = portalData.progress.find((p) => p.enrollmentId === en.id);
                const isConfirmed = en.status === 'active';
                const isRejected = en.status === 'rejected';
                return (
                  <div
                    key={en.id}
                    className={`p-4 rounded-xl bg-slate-950/80 border space-y-2.5 text-xs ${
                      isConfirmed
                        ? 'border-emerald-500/40'
                        : isRejected
                        ? 'border-rose-500/40'
                        : 'border-amber-500/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white text-sm">
                        {crs ? (isAr ? crs.nameAr : crs.nameEn) : en.courseId}
                      </span>
                      <StatusIndicator
                        tone={isConfirmed ? 'emerald' : isRejected ? 'rose' : 'amber'}
                        label={
                          isConfirmed
                            ? isAr
                              ? 'مؤكد ونشط'
                              : 'Confirmed & Active'
                            : isRejected
                            ? isAr
                              ? 'مرفوض'
                              : 'Rejected'
                            : isAr
                            ? 'بانتظار مراجعة الدفع'
                            : 'Pending Payment Review'
                        }
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                      <span>{en.enrollmentCode}</span>
                      {(en.groupNameAr || en.groupNameEn) && (
                        <span className="text-purple-300">
                          · {isAr ? en.groupNameAr || en.groupNameEn : en.groupNameEn || en.groupNameAr}
                        </span>
                      )}
                    </div>

                    {isConfirmed ? (
                      <div className="space-y-2 pt-1">
                        {unlockedGroup?.whatsappLink ? (
                          <a
                            href={unlockedGroup.whatsappLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{isAr ? 'دخول جروب الواتساب للمجموعة' : 'Join Private WhatsApp Group'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {isAr ? 'اشتراكك مفعل. سيظهر رابط المجموعة فور إضافته.' : 'Active enrollment.'}
                          </span>
                        )}
                        {prog && (
                          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300 space-y-0.5">
                            <div className="font-bold text-cyan-300">
                              {isAr ? 'تقييم ومتابعة المشرف:' : 'Supervisor Progress:'}{' '}
                              {prog.attendancePercent}% ({prog.completedSessions}{' '}
                              {isAr ? 'حصص' : 'sessions'})
                            </div>
                            {prog.notes && <div className="text-slate-400">{prog.notes}</div>}
                          </div>
                        )}
                      </div>
                    ) : isRejected ? (
                      <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/30 text-rose-200 text-[11px]">
                        {en.rejectionReason ||
                          (isAr ? 'لم يتم اعتماد إيصال الدفع.' : 'Payment could not be confirmed.')}
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/30 text-amber-200 text-[11px] flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isAr
                            ? 'بانتظار مراجعة الإدارة لإيصال التحويل. سيتم فتح رابط الواتساب والحصص فور التأكيد.'
                            : 'Awaiting Administrator verification of your payment receipt. WhatsApp & live sessions unlock upon confirmation.'}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {portalData.notifications.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إشعارات وتنبيهات مجموعاتك' : 'Group Alerts & Announcements'}</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {portalData.notifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/30 space-y-1.5 text-xs"
                    >
                      <div className="font-bold text-white">{isAr ? n.titleAr : n.titleEn}</div>
                      <p className="text-slate-300">{isAr ? n.messageAr : n.messageEn}</p>
                      {n.meetingLink && (
                        <a
                          href={n.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-cyan-300 font-bold hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{isAr ? 'رابط الحصة الأونلاين' : 'Join Online Session'}</span>
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5" />
                <span>{isAr ? 'الحصص الأونلاين المجدولة لمجموعتك' : 'Confirmed Group Online Sessions'}</span>
              </h3>
              {portalData.sessions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {isAr
                    ? 'لا توجد حصص أونلاين متاحة حالياً (تظهر الحصص بعد تأكيد الاشتراك وجدولة الحصة).'
                    : 'No unlocked online sessions yet (sessions unlock once enrollment is confirmed).'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {portalData.sessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-white text-sm">
                          {isAr ? s.titleAr : s.titleEn}
                        </div>
                        <span className="font-mono text-[11px] text-cyan-300 shrink-0" dir="ltr">
                          {s.sessionDate} · {s.startTime}–{s.endTime}
                        </span>
                      </div>
                      {s.instructions && <p className="text-slate-400">{s.instructions}</p>}
                      <a
                        href={s.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isAr ? 'دخول الجلسة الآن' : 'Join Meeting Link'}</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </AuroraCard>

      {/* Courses & Dynamic Groups Catalog */}
      <div className="space-y-4">
        <h2 className="text-lg font-black text-white">
          {isAr ? 'الكورسات والمجموعات المتاحة في TEKVORY' : 'TEKVORY Courses & Groups'}
        </h2>
        {isLoading ? (
          <AuroraCard className="py-12 text-center">
            <Loader2 className="w-7 h-7 text-purple-400 animate-spin mx-auto" />
          </AuroraCard>
        ) : courses.length === 0 ? (
          <AuroraCard className="py-14 text-center border-dashed space-y-2">
            <BookOpenCheck className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-white">
              {isAr ? 'لا توجد كورسات منشورة حالياً' : 'No Published Courses Yet'}
            </p>
          </AuroraCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {courses.map((crs) => {
              const regOpen = Boolean(crs.effectiveRegistrationOpen);
              const crsGroups = groupsByCourse.get(crs.id) || [];
              const selectedGrpId = selectedGroupByCourse[crs.id] || crsGroups[0]?.id || '';
              const selectedGrp = crsGroups.find((g) => g.id === selectedGrpId) || null;
              const groupOpen = selectedGrp
                ? selectedGrp.enrollmentStatus === 'open' &&
                  (selectedGrp.capacity == null ||
                    Number(selectedGrp.enrolledCount || 0) < selectedGrp.capacity)
                : crsGroups.length === 0;
              const canEnroll = regOpen && groupOpen;

              return (
                <motion.div
                  key={crs.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-slate-900/75 backdrop-blur-xl border border-slate-800 hover:border-purple-500/40 rounded-2xl p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-bold text-white">
                        {isAr ? crs.nameAr : crs.nameEn}
                      </h3>
                      <StatusIndicator
                        tone={canEnroll ? 'emerald' : 'slate'}
                        label={
                          canEnroll
                            ? isAr
                              ? 'التسجيل مفتوح'
                              : 'Open'
                            : isAr
                            ? 'مغلق / مكتمل'
                            : 'Closed / Full'
                        }
                      />
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {isAr ? crs.descriptionAr : crs.descriptionEn}
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                      {crs.instructor && (
                        <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-purple-300">
                          {crs.instructor}
                        </span>
                      )}
                      {crs.startDate && (
                        <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800 flex items-center gap-1" dir="ltr">
                          <Calendar className="w-3 h-3" />
                          {crs.startDate}
                          {crs.endDate ? ` → ${crs.endDate}` : ''}
                        </span>
                      )}
                    </div>

                    {/* Dynamic Groups Selector */}
                    {crsGroups.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-800/80">
                        <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{isAr ? 'اختر المجموعة المتاحة:' : 'Select Available Group:'}</span>
                        </div>
                        <div className="space-y-1.5">
                          {crsGroups.map((grp) => {
                            const active = grp.id === selectedGrp?.id;
                            const grpFull =
                              grp.enrollmentStatus === 'full' ||
                              (grp.capacity != null && Number(grp.enrolledCount || 0) >= grp.capacity);
                            const isFree = grp.instapayInfo?.isFree || Number(grp.instapayInfo?.amountEgp || 0) <= 0;
                            return (
                              <button
                                key={grp.id}
                                type="button"
                                onClick={() =>
                                  setSelectedGroupByCourse((prev) => ({ ...prev, [crs.id]: grp.id }))
                                }
                                className={`w-full text-start p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 text-xs ${
                                  active
                                    ? 'bg-purple-500/15 border-purple-400/50 text-white'
                                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                <div className="space-y-0.5">
                                  <div className="font-bold">
                                    {isAr ? grp.nameAr : grp.nameEn}
                                  </div>
                                  {grp.scheduleSummary && (
                                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-cyan-400" />
                                      <span>{grp.scheduleSummary}</span>
                                    </div>
                                  )}
                                </div>
                                <div className="text-end shrink-0 space-y-0.5">
                                  <div className="font-mono text-[11px] font-bold text-cyan-300">
                                    {isFree
                                      ? isAr
                                        ? 'مجاني'
                                        : 'Free'
                                      : `${grp.instapayInfo.amountEgp} EGP`}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400">
                                    {grp.capacity != null
                                      ? `${grp.enrolledCount || 0}/${grp.capacity}`
                                      : `${grp.enrolledCount || 0} ${isAr ? 'مسجل' : 'enrolled'}`}
                                    {grpFull ? ` · ${isAr ? 'مكتمل' : 'FULL'}` : ''}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canEnroll}
                    onClick={() => {
                      setEnrollTarget({ course: crs, group: selectedGrp });
                      setEnrollError(null);
                      setCreatedEnrollment(null);
                      setPaymentReference('');
                      setPaymentReceiptDataUrl(null);
                    }}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {canEnroll
                        ? isAr
                          ? 'التسجيل في هذه المجموعة'
                          : 'Enroll in Selected Group'
                        : isAr
                        ? 'التسجيل غير متاح'
                        : 'Unavailable'}
                    </span>
                  </button>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Enrollment + InstaPay Payment Receipt Modal */}
      {enrollTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-purple-500/40 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-white">
                  {isAr ? enrollTarget.course.nameAr : enrollTarget.course.nameEn}
                </h3>
                <p className="text-xs text-purple-300">
                  {enrollTarget.group
                    ? isAr
                      ? enrollTarget.group.nameAr
                      : enrollTarget.group.nameEn
                    : 'TEKVORY'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnrollTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createdEnrollment ? (
              <div className="space-y-4 text-center py-2">
                <CheckCircle2
                  className={`w-12 h-12 mx-auto ${
                    createdEnrollment.status === 'active' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                />
                <h4 className="text-lg font-bold text-white">
                  {createdEnrollment.status === 'active'
                    ? isAr
                      ? 'تم تأكيد تسجيلك في TEKVORY!'
                      : 'TEKVORY Enrollment Active!'
                    : isAr
                    ? 'تم استلام طلبك وإيصال الدفع بنجاح!'
                    : 'Enrollment & Receipt Submitted!'}
                </h4>
                <p className="text-xs text-slate-300">
                  {createdEnrollment.status === 'active'
                    ? isAr
                      ? 'احتفظ بكود التسجيل ورمز الدخول لمتابعة المجموعة.'
                      : 'Save your Enrollment Code and Access Token below.'
                    : isAr
                    ? 'حالتك الآن: بانتظار تأكيد الدفع من الإدارة. فور المراجعة والتأكيد سيُفتح رابط جروب الواتساب والحصص الأونلاين داخل بوابتك.'
                    : 'Status: Pending Payment Verification. Once confirmed by an Administrator, your private WhatsApp group and live sessions will unlock.'}
                </p>
                <div className="bg-slate-950 border border-purple-500/40 rounded-xl p-3 text-xs font-mono space-y-1.5" dir="ltr">
                  <div>
                    <span className="text-slate-400">Code: </span>
                    <span className="text-cyan-300 font-bold">{createdEnrollment.enrollmentCode}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Token: </span>
                    <span className="text-purple-300 font-bold">{createdEnrollment.accessToken}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEnrollTarget(null)}
                  className="w-full py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'تم وحفظ البيانات' : 'Done'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleEnrollSubmit} className="space-y-3">
                {enrollError && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{enrollError}</span>
                  </div>
                )}

                {/* InstaPay Panel for Paid Groups */}
                {enrollTarget.group &&
                  !enrollTarget.group.instapayInfo?.isFree &&
                  Number(enrollTarget.group.instapayInfo?.amountEgp || 0) > 0 && (
                    <div className="p-4 rounded-xl bg-purple-950/40 border border-purple-500/40 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-purple-200 flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-cyan-400" />
                          <span>{isAr ? 'تفاصيل الدفع عبر InstaPay' : 'InstaPay Payment Details'}</span>
                        </div>
                        <span className="font-mono font-black text-cyan-300 text-sm">
                          {enrollTarget.group.instapayInfo.amountEgp} EGP
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-400">
                            {enrollTarget.group.instapayInfo.recipientName}
                          </div>
                          <div className="font-mono font-bold text-white" dir="ltr">
                            {enrollTarget.group.instapayInfo.handleOrPhone}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(enrollTarget.group?.instapayInfo?.handleOrPhone || '');
                            setCopiedHandle(true);
                            setTimeout(() => setCopiedHandle(false), 1800);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-cyan-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedHandle ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ' : 'Copy')}</span>
                        </button>
                      </div>
                      {(enrollTarget.group.instapayInfo.instructionsAr ||
                        enrollTarget.group.instapayInfo.instructionsEn) && (
                        <p className="text-[11px] text-slate-300">
                          {isAr
                            ? enrollTarget.group.instapayInfo.instructionsAr ||
                              enrollTarget.group.instapayInfo.instructionsEn
                            : enrollTarget.group.instapayInfo.instructionsEn ||
                              enrollTarget.group.instapayInfo.instructionsAr}
                        </p>
                      )}
                    </div>
                  )}

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    {isAr ? 'الاسم الكامل' : 'Full Name'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'رقم الهاتف (واتساب)' : 'Phone (WhatsApp)'} *
                    </label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'العمر' : 'Age'} *
                    </label>
                    <input
                      type="number"
                      required
                      min={4}
                      max={60}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm font-mono text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'المرحلة' : 'Stage'}
                    </label>
                    <select
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                    >
                      <option value="primary">{isAr ? 'ابتدائي' : 'Primary'}</option>
                      <option value="preparatory">{isAr ? 'إعدادي' : 'Preparatory'}</option>
                      <option value="secondary">{isAr ? 'ثانوي' : 'Secondary'}</option>
                      <option value="university">{isAr ? 'جامعي' : 'University'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'الصف الدراسي' : 'Grade'}
                    </label>
                    <input
                      type="text"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    {isAr ? 'هاتف ولي الأمر (اختياري)' : 'Parent Phone (Optional)'}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
                  />
                </div>

                {/* Receipt + Reference inputs for paid groups */}
                {enrollTarget.group &&
                  !enrollTarget.group.instapayInfo?.isFree &&
                  Number(enrollTarget.group.instapayInfo?.amountEgp || 0) > 0 && (
                    <div className="space-y-3 pt-2 border-t border-slate-800">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          {isAr ? 'رقم مرجع التحويل / اسم الحساب المحوِّل *' : 'InstaPay Reference / Sender *'}
                        </label>
                        <input
                          type="text"
                          required
                          placeholder={isAr ? 'مثال: مرجع 482910 أو @username' : 'e.g. Ref 482910 or @sender'}
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-slate-300">
                          {isAr ? 'صورة إيصال التحويل (PNG/JPG) *' : 'Transfer Receipt Image *'}
                        </label>
                        <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-dashed border-purple-500/50 text-xs font-bold text-purple-200 cursor-pointer">
                          <Upload className="w-4 h-4" />
                          <span>
                            {paymentReceiptDataUrl
                              ? isAr
                                ? 'تغيير صورة الإيصال'
                                : 'Change Receipt Image'
                              : isAr
                              ? 'رفع صورة الإيصال'
                              : 'Upload Receipt Screenshot'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleReceiptUpload}
                            className="hidden"
                          />
                        </label>
                        {paymentReceiptDataUrl && (
                          <img
                            src={paymentReceiptDataUrl}
                            alt="Receipt preview"
                            className="max-h-36 rounded-lg border border-slate-700 mx-auto object-contain"
                          />
                        )}
                      </div>
                    </div>
                  )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEnrollTarget(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isEnrolling}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isEnrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isAr ? 'إرسال طلب التسجيل' : 'Submit Enrollment'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
