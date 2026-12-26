import React, { useEffect, useMemo, useState } from 'react';
import { Language, TeamApplication } from '../../types';
import { platformService } from '../../services/platformService';
import {
  COUNTRY_CALLING_CODES,
  buildSecondStageWhatsAppMessage,
  buildValidatedWhatsappPhone,
  buildWhatsAppDirectUrl,
  detectMeetingPlatform,
  formatInterviewDateArabic,
  formatInterviewTimeArabic,
  splitPhoneNumber,
} from '../../utils/interviewWhatsappUtils';
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  GraduationCap,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';

interface MembershipAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface InterviewDraftState {
  day: string;
  month: string;
  year: string;
  time: string;
  meetingUrl: string;
  interviewerName: string;
  countryCode: string;
  localPhone: string;
}

const INTERVIEWER_SESSION_KEY = 'hv_interviewer_label_v1';

function localizeStage(stage: string | undefined, isAr: boolean): string {
  const s = String(stage || '').trim().toLowerCase();
  if (s === 'primary') return isAr ? 'المرحلة الابتدائية' : 'Primary';
  if (s === 'preparatory') return isAr ? 'المرحلة الإعدادية' : 'Preparatory';
  if (s === 'secondary') return isAr ? 'المرحلة الثانوية' : 'Secondary';
  if (s === 'university') return isAr ? 'جامعي / خريج' : 'University / Graduate';
  return stage || '—';
}

function createInitialDraft(app: TeamApplication): InterviewDraftState {
  const existing = app.interviewSchedule;
  const now = new Date();
  const basePhone = existing?.whatsappPhone || app.phone || '';
  const split = splitPhoneNumber(basePhone, existing?.whatsappCountryCode);

  return {
    day: existing ? String(existing.day) : String(now.getDate()),
    month: existing ? String(existing.month) : String(now.getMonth() + 1),
    year: existing ? String(existing.year) : String(now.getFullYear()),
    time: existing?.time || '19:00',
    meetingUrl: existing?.meetingUrl || '',
    interviewerName: existing?.interviewerName || '',
    countryCode: split.countryCode,
    localPhone: split.nationalNumber,
  };
}

export const MembershipAdminPanel: React.FC<MembershipAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [apps, setApps] = useState<TeamApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    | 'all'
    | 'pending'
    | 'accepted'
    | 'second_stage_interview'
    | 'rejected'
    | 'interviewed'
    | 'not_interviewed'
  >('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [interviewerName, setInterviewerName] = useState<string>(() => {
    try {
      return sessionStorage.getItem(INTERVIEWER_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });

  // Second-stage scheduling UI state per accepted applicant
  const [openScheduleIds, setOpenScheduleIds] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, InterviewDraftState>>({});
  const [phoneOverrides, setPhoneOverrides] = useState<
    Record<string, { countryCode: string; localPhone: string }>
  >({});
  const [previewWhatsappIds, setPreviewWhatsappIds] = useState<Record<string, boolean>>({});
  const [savingScheduleId, setSavingScheduleId] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    const list = await platformService.fetchTeamApplications();
    setApps(list);
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void platformService.fetchTeamApplications().then((list) => {
        if (list.length > 0 || apps.length === 0) setApps(list);
      });
    }, 25000);
    return () => window.clearInterval(timer);
  }, []);

  const handleInterviewerChange = (value: string) => {
    setInterviewerName(value);
    try {
      sessionStorage.setItem(INTERVIEWER_SESSION_KEY, value);
    } catch {
      // ignore storage errors
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let accepted = 0;
    let secondStage = 0;
    let interviewed = 0;
    for (const a of apps) {
      if (a.status === 'second_stage_interview') {
        secondStage++;
        accepted++;
      } else if (a.status === 'accepted') {
        accepted++;
      } else if (a.status === 'pending') {
        pending++;
      }
      if (a.interviewed) interviewed++;
    }
    return { total: apps.length, pending, accepted, secondStage, interviewed };
  }, [apps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (statusFilter === 'pending' && a.status !== 'pending') return false;
      if (
        statusFilter === 'accepted' &&
        a.status !== 'accepted' &&
        a.status !== 'second_stage_interview'
      ) {
        return false;
      }
      if (statusFilter === 'second_stage_interview' && a.status !== 'second_stage_interview') {
        return false;
      }
      if (statusFilter === 'rejected' && a.status !== 'rejected') return false;
      if (statusFilter === 'interviewed' && !a.interviewed) return false;
      if (statusFilter === 'not_interviewed' && Boolean(a.interviewed)) return false;

      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        a.roleInterest.toLowerCase().includes(q) ||
        (a.grade || '').toLowerCase().includes(q) ||
        (a.skills || '').toLowerCase().includes(q)
      );
    });
  }, [apps, search, statusFilter]);

  const handleAccept = async (app: TeamApplication) => {
    const isAlreadyAcceptedMember =
      app.status === 'accepted' || Boolean(app.acceptedMemberId);
    if (busyId || isAlreadyAcceptedMember) return;
    setBusyId(app.id);
    const res = await platformService.acceptTeamApplication(app.id);
    setBusyId(null);
    if (!res.success || !res.application) {
      onNotify(res.error || (isAr ? 'تعذر قبول الطلب.' : 'Failed to accept application.'), 'error');
      return;
    }
    setApps((prev) => prev.map((a) => (a.id === app.id ? res.application! : a)));
    onNotify(
      isAr
        ? `تم قبول ${app.fullName} وإضافته كعضو رسمي في فريق هاكتيفيتورز.`
        : `${app.fullName} accepted and registered as an official Hacktivators team member.`
    );
  };

  const handleReject = async (app: TeamApplication) => {
    if (busyId) return;
    setBusyId(app.id);
    const res = await platformService.rejectTeamApplication(app.id);
    setBusyId(null);
    if (!res.success) {
      onNotify(res.error || (isAr ? 'تعذر رفض الطلب.' : 'Failed to reject application.'), 'error');
      return;
    }
    setApps((prev) => prev.filter((a) => a.id !== app.id));
    onNotify(
      isAr
        ? `تم رفض طلب ${app.fullName} وحذف سجله نهائياً.`
        : `Application for ${app.fullName} rejected and permanently removed.`
    );
  };

  const handleToggleInterviewed = async (app: TeamApplication) => {
    if (busyId) return;
    const nextInterviewed = !Boolean(app.interviewed);
    setBusyId(app.id);
    const res = await platformService.setTeamApplicationInterviewed(
      app.id,
      nextInterviewed,
      interviewerName.trim() || undefined
    );
    setBusyId(null);
    if (!res.success || !res.application) {
      onNotify(
        res.error || (isAr ? 'تعذر تحديث حالة المقابلة.' : 'Failed to update interview status.'),
        'error'
      );
      return;
    }
    setApps((prev) => prev.map((a) => (a.id === app.id ? res.application! : a)));
    onNotify(
      nextInterviewed
        ? isAr
          ? `تم تأكيد التواصل / إتمام المقابلة مع ${app.fullName}.`
          : `Marked ${app.fullName} as contacted / interviewed.`
        : isAr
        ? `تم إلغاء علامة المقابلة لـ ${app.fullName}.`
        : `Cleared interview confirmation for ${app.fullName}.`
    );
  };

  const openScheduleEditor = (app: TeamApplication) => {
    setDrafts((prev) => ({
      ...prev,
      [app.id]: createInitialDraft(app),
    }));
    setOpenScheduleIds((prev) => ({ ...prev, [app.id]: true }));
  };

  const closeScheduleEditor = (appId: string) => {
    setOpenScheduleIds((prev) => ({ ...prev, [appId]: false }));
  };

  const updateDraftField = (
    appId: string,
    field: keyof InterviewDraftState,
    value: string
  ) => {
    setDrafts((prev) => {
      const base = prev[appId];
      if (!base) return prev;
      return {
        ...prev,
        [appId]: { ...base, [field]: value },
      };
    });
  };

  const handleSaveInterviewSchedule = async (app: TeamApplication) => {
    const draft = drafts[app.id] || createInitialDraft(app);
    const day = Number(draft.day);
    const month = Number(draft.month);
    const year = Number(draft.year);
    const time = String(draft.time || '').trim();
    const meetingUrl = String(draft.meetingUrl || '').trim();

    if (!Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2024 || year > 2050) {
      onNotify(isAr ? 'يرجى إدخال يوم وشهر وسنة صحيحة للمقابلة.' : 'Please enter a valid interview day, month, and year.', 'error');
      return;
    }
    const dtCheck = new Date(Date.UTC(year, month - 1, day));
    if (dtCheck.getUTCFullYear() !== year || dtCheck.getUTCMonth() !== month - 1 || dtCheck.getUTCDate() !== day) {
      onNotify(isAr ? 'التاريخ غير صحيح لهذا الشهر.' : 'Invalid calendar date for the selected month.', 'error');
      return;
    }
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
      onNotify(isAr ? 'يرجى إدخال وقت المقابلة بشكل صحيح (HH:MM).' : 'Please enter a valid interview time (HH:MM).', 'error');
      return;
    }
    try {
      const parsed = new URL(meetingUrl);
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname.includes('.')) {
        throw new Error('bad url');
      }
    } catch {
      onNotify(
        isAr
          ? 'يرجى إدخال رابط اجتماع صحيح (Google Meet أو Zoom أو غيره).'
          : 'Please enter a valid meeting URL (Google Meet, Zoom, etc.).',
        'error'
      );
      return;
    }

    const phoneValidation = buildValidatedWhatsappPhone(draft.countryCode, draft.localPhone);
    if (!phoneValidation.valid) {
      onNotify(
        (isAr ? phoneValidation.errorAr : phoneValidation.errorEn) || 'Invalid WhatsApp phone number.',
        'error'
      );
      return;
    }

    setSavingScheduleId(app.id);
    const res = await platformService.scheduleTeamApplicationInterview(app.id, {
      day,
      month,
      year,
      time,
      meetingUrl,
      interviewerName: draft.interviewerName.trim() || null,
      whatsappCountryCode: draft.countryCode,
      whatsappPhone: phoneValidation.e164,
    });
    setSavingScheduleId(null);

    if (!res.success || !res.application) {
      onNotify(
        res.error || (isAr ? 'تعذر حفظ موعد المقابلة.' : 'Failed to save interview schedule.'),
        'error'
      );
      return;
    }

    setApps((prev) => prev.map((a) => (a.id === app.id ? res.application! : a)));
    setPhoneOverrides((prev) => ({
      ...prev,
      [app.id]: {
        countryCode: draft.countryCode,
        localPhone: draft.localPhone,
      },
    }));
    setOpenScheduleIds((prev) => ({ ...prev, [app.id]: false }));
    setPreviewWhatsappIds((prev) => ({ ...prev, [app.id]: true }));
    onNotify(
      isAr
        ? `تم حفظ موعد المقابلة وتحديث حالة ${app.fullName} إلى: المرحلة الثانية (المقابلة الشخصية) وتجهيز رسالة واتساب.`
        : `Interview scheduled. ${app.fullName} updated to Second Stage: Personal Interview and WhatsApp message prepared.`
    );
  };

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(isAr ? 'تم نسخ نص رسالة الواتساب.' : 'WhatsApp message copied to clipboard.');
    } catch {
      onNotify(isAr ? 'تعذر النسخ التلقائي، يمكنك تحديد النص ونسخه.' : 'Could not copy automatically.', 'error');
    }
  };

  return (
    <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">
              {isAr ? 'طلبات الانضمام للفريق' : 'Team Membership Applications'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-0.5">
              <span>{isAr ? `الإجمالي: ${counts.total}` : `Total: ${counts.total}`}</span>
              <span>·</span>
              <span className="text-amber-300 font-semibold">
                {isAr ? `قيد المراجعة: ${counts.pending}` : `Pending: ${counts.pending}`}
              </span>
              <span>·</span>
              <span className="text-emerald-300 font-semibold">
                {isAr ? `مقبول (عضو رسمي): ${counts.accepted}` : `Accepted Members: ${counts.accepted}`}
              </span>
              <span>·</span>
              <span className="text-indigo-300 font-semibold">
                {isAr ? `المرحلة الثانية (مقابلة): ${counts.secondStage}` : `Second Stage Interview: ${counts.secondStage}`}
              </span>
              <span>·</span>
              <span className="text-cyan-300 font-semibold">
                {isAr ? `تمت المقابلة: ${counts.interviewed}` : `Interviewed: ${counts.interviewed}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={interviewerName}
            onChange={(e) => handleInterviewerChange(e.target.value)}
            placeholder={isAr ? 'اسم مسؤول المقابلة (اختياري)' : 'Interviewer name (optional)'}
            className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white w-48"
          />
          <button
            type="button"
            onClick={load}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isAr
                ? 'بحث بالاسم أو الهاتف أو البريد أو المسار...'
                : 'Search by name, phone, email, or role...'
            }
            className="w-full ps-9 pe-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
        >
          <option value="all">{isAr ? 'جميع الحالات' : 'All Statuses'}</option>
          <option value="pending">{isAr ? 'قيد المراجعة' : 'Pending Applications'}</option>
          <option value="accepted">{isAr ? 'مقبول — عضو رسمي بالفريق' : 'Accepted — Official Member'}</option>
          <option value="second_stage_interview">
            {isAr ? 'المرحلة الثانية: المقابلة الشخصية' : 'Second Stage: Personal Interview'}
          </option>
          <option value="interviewed">{isAr ? 'تم التواصل / المقابلة ✓' : 'Contacted / Interviewed ✓'}</option>
          <option value="not_interviewed">{isAr ? 'لم تتم المقابلة بعد' : 'Not Interviewed Yet'}</option>
          <option value="rejected">{isAr ? 'مرفوض' : 'Rejected'}</option>
        </select>
      </div>

      {isLoading ? (
        <div className="py-10 text-center">
          <Loader2 className="w-7 h-7 text-cyan-400 animate-spin mx-auto" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-[#050814] border border-slate-800 rounded-xl">
          {isAr ? 'لا توجد طلبات انضمام مطابقة للبحث.' : 'No team applications found.'}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((app) => {
            const isBusy = busyId === app.id;
            const isSecondStage = app.status === 'second_stage_interview';
            const isOfficiallyAccepted = app.status === 'accepted' || Boolean(app.acceptedMemberId);
            const isAccepted = isOfficiallyAccepted;
            const isInterviewed = Boolean(app.interviewed);
            const isScheduleEditorOpen = Boolean(openScheduleIds[app.id]);
            const draft = drafts[app.id] || createInitialDraft(app);
            const schedule = app.interviewSchedule || null;

            const savedPhoneSplit = splitPhoneNumber(
              schedule?.whatsappPhone || app.phone,
              schedule?.whatsappCountryCode
            );
            const activeWaCountry =
              phoneOverrides[app.id]?.countryCode ?? savedPhoneSplit.countryCode;
            const activeWaLocal =
              phoneOverrides[app.id]?.localPhone ?? savedPhoneSplit.nationalNumber;
            const waCheck = buildValidatedWhatsappPhone(activeWaCountry, activeWaLocal);
            const whatsappMessage = schedule ? buildSecondStageWhatsAppMessage(schedule) : '';
            const whatsappUrl =
              schedule && waCheck.valid ? buildWhatsAppDirectUrl(waCheck.waDigits, whatsappMessage) : '';

            return (
              <div
                key={app.id}
                className={`bg-[#050814] border rounded-xl p-4 space-y-4 transition-colors ${
                  isSecondStage
                    ? 'border-indigo-500/50'
                    : isAccepted
                    ? 'border-emerald-500/40'
                    : isInterviewed
                    ? 'border-cyan-500/35'
                    : 'border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2.5 text-xs flex-1 min-w-0">
                    {/* Top Row: Name + Status Badges */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{app.fullName}</span>
                      <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 font-semibold">
                        {app.roleInterest}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          isSecondStage
                            ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/50'
                            : isAccepted
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : app.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {isSecondStage ? (
                          <CalendarClock className="w-3 h-3" />
                        ) : isAccepted ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : null}
                        <span>
                          {isSecondStage
                            ? isAr
                              ? 'المرحلة الثانية: المقابلة الشخصية'
                              : 'Second Stage: Personal Interview'
                            : isAccepted
                            ? isAr
                              ? 'مقبول — عضو رسمي بالفريق'
                              : 'Accepted — Official Team Member'
                            : app.status === 'rejected'
                            ? isAr
                              ? 'مرفوض'
                              : 'Rejected'
                            : isAr
                            ? 'طلب قيد المراجعة'
                            : 'Pending Application'}
                        </span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          isInterviewed
                            ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {isInterviewed && <CheckCircle2 className="w-3 h-3 text-cyan-300" />}
                        <span>
                          {isInterviewed
                            ? isAr
                              ? 'تم التواصل / المقابلة ✓'
                              : 'Contacted / Interview Completed ✓'
                            : isAr
                            ? 'بانتظار المقابلة'
                            : 'Awaiting Interview'}
                        </span>
                      </span>
                    </div>

                    {/* Complete Submitted Details */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-1.5 bg-[#080d22] border border-slate-800/80 rounded-lg p-3">
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Phone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="text-slate-500">{isAr ? 'الهاتف:' : 'Phone:'}</span>
                        <span className="font-mono text-cyan-300" dir="ltr">
                          {app.phone}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-300">
                        <Mail className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="text-slate-500">{isAr ? 'البريد:' : 'Email:'}</span>
                        <span className="font-mono truncate" dir="ltr">
                          {app.email || '—'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-300">
                        <UserCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="text-slate-500">{isAr ? 'العمر:' : 'Age:'}</span>
                        <span className="font-mono">{app.age}</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-300">
                        <GraduationCap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="text-slate-500">{isAr ? 'المرحلة:' : 'Stage:'}</span>
                        <span>{localizeStage(app.stage, isAr)}</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-300">
                        <span className="text-slate-500">{isAr ? 'الصف / التخصص:' : 'Grade / Track:'}</span>
                        <span className="truncate">{app.grade || '—'}</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-slate-400">
                        <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="text-slate-500">{isAr ? 'تاريخ التقديم:' : 'Submitted:'}</span>
                        <span className="font-mono text-[11px]" dir="ltr">
                          {app.submittedAt
                            ? new Date(app.submittedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')
                            : '—'}
                        </span>
                      </div>
                    </div>

                    {app.skills && (
                      <p className="text-slate-200 leading-relaxed">
                        <span className="text-slate-500 font-semibold">{isAr ? 'المهارات: ' : 'Skills: '}</span>
                        {app.skills}
                      </p>
                    )}
                    {app.motivation && (
                      <p className="text-slate-300 leading-relaxed">
                        <span className="text-slate-500 font-semibold">
                          {isAr ? 'الدافع للانضمام: ' : 'Motivation: '}
                        </span>
                        {app.motivation}
                      </p>
                    )}

                    {isInterviewed && (app.interviewedBy || app.interviewedAt) && (
                      <p className="text-[11px] text-cyan-300/90 font-mono">
                        ✓ {isAr ? 'تأكيد المقابلة:' : 'Interviewed:'}{' '}
                        {app.interviewedBy || (isAr ? 'مسؤول المقابلات' : 'Authorized Interviewer')}
                        {app.interviewedAt
                          ? ` · ${new Date(app.interviewedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')}`
                          : ''}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons: Accept, Reject, Individual Interview (blue button), and Independent Contact/Completed Checkmark (✓) */}
                  <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0 self-start">
                    <button
                      type="button"
                      disabled={isBusy || isAccepted}
                      onClick={() => handleAccept(app)}
                      className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                        isAccepted
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 cursor-default'
                          : 'bg-emerald-600/20 hover:bg-emerald-600/40 border-emerald-500/40 text-emerald-300 cursor-pointer'
                      } disabled:opacity-70`}
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{isAccepted ? (isAr ? 'تم القبول' : 'Accepted') : isAr ? 'قبول' : 'Accept'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReject(app)}
                      className="px-3 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                      <span>{isAr ? 'رفض' : 'Reject'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || app.status === 'rejected'}
                      onClick={() =>
                        isScheduleEditorOpen ? closeScheduleEditor(app.id) : openScheduleEditor(app)
                      }
                      aria-expanded={isScheduleEditorOpen}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${
                        isScheduleEditorOpen || schedule
                          ? 'bg-blue-600 text-white border-blue-400 shadow-sm shadow-blue-500/30 hover:bg-blue-500'
                          : 'bg-blue-600/25 hover:bg-blue-600/45 border-blue-500/50 text-blue-200'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>{isAr ? 'مقابلة' : 'Interview'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleInterviewed(app)}
                      aria-pressed={isInterviewed}
                      title={
                        isInterviewed
                          ? isAr
                            ? 'تم التواصل / إتمام المقابلة (اضغط للتعديل)'
                            : 'Contacted / Interview Completed (click to toggle)'
                          : isAr
                          ? 'تأكيد التواصل / إتمام المقابلة'
                          : 'Confirm Contacted / Interviewed'
                      }
                      className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${
                        isInterviewed
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm shadow-cyan-500/30'
                          : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-300'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isInterviewed ? '✓' : isAr ? 'تأكيد ✓' : '✓'}</span>
                    </button>
                  </div>
                </div>

                {/* Individual Per-Applicant Second-Stage Interview Scheduling & WhatsApp Preparation */}
                {(schedule || isScheduleEditorOpen) && (
                  <div className="border-t border-slate-800/90 pt-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
                        <CalendarClock className="w-4 h-4 text-blue-400" />
                        <span>
                          {isAr
                            ? `جدولة المقابلة الفردية: ${app.fullName}`
                            : `Individual Interview Schedule: ${app.fullName}`}
                        </span>
                      </div>

                      {!isScheduleEditorOpen && schedule && (
                        <button
                          type="button"
                          onClick={() => openScheduleEditor(app)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/40 text-blue-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>
                            {isAr ? 'تعديل موعد المقابلة' : 'Edit Interview Details'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Saved Interview Summary + WhatsApp Controls */}
                    {schedule && !isScheduleEditorOpen && (
                      <div className="bg-[#080d22] border border-blue-500/35 rounded-xl p-3.5 space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="flex items-center gap-2 text-slate-200">
                            <Calendar className="w-4 h-4 text-blue-400 shrink-0" />
                            <div>
                              <div className="text-[10px] text-slate-400">
                                {isAr ? 'تاريخ المقابلة' : 'Interview Date'}
                              </div>
                              <div className="font-bold text-white">
                                {formatInterviewDateArabic(schedule.day, schedule.month, schedule.year)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-slate-200">
                            <Clock className="w-4 h-4 text-blue-400 shrink-0" />
                            <div>
                              <div className="text-[10px] text-slate-400">
                                {isAr ? 'وقت المقابلة' : 'Interview Time'}
                              </div>
                              <div className="font-bold text-white">
                                {formatInterviewTimeArabic(schedule.time)} ({schedule.time})
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-slate-200 min-w-0">
                            <Link2 className="w-4 h-4 text-blue-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-400">
                                {detectMeetingPlatform(schedule.meetingUrl)}
                              </div>
                              <a
                                href={schedule.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                dir="ltr"
                                className="font-mono text-cyan-300 hover:underline truncate block"
                              >
                                {schedule.meetingUrl}
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-slate-200 min-w-0">
                            <UserCheck className="w-4 h-4 text-blue-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-400">
                                {isAr ? 'القائم بالمقابلة' : 'Interviewer'}
                              </div>
                              <div className="font-bold text-white truncate">
                                {schedule.interviewerName || (isAr ? 'غير محدد' : 'Not specified')}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* International WhatsApp Phone Number Override + Prepare WhatsApp Message Button */}
                        <div className="border-t border-slate-800 pt-3 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                          <div className="flex flex-wrap items-end gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                {isAr ? 'كود الدولة' : 'Country Code'}
                              </label>
                              <select
                                value={
                                  COUNTRY_CALLING_CODES.some((c) => c.code === activeWaCountry)
                                    ? activeWaCountry
                                    : '__custom__'
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setPhoneOverrides((prev) => ({
                                    ...prev,
                                    [app.id]: {
                                      countryCode: val === '__custom__' ? activeWaCountry : val,
                                      localPhone: activeWaLocal,
                                    },
                                  }));
                                }}
                                dir="ltr"
                                className="px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                              >
                                {COUNTRY_CALLING_CODES.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {isAr ? c.labelAr : c.labelEn}
                                  </option>
                                ))}
                                {!COUNTRY_CALLING_CODES.some((c) => c.code === activeWaCountry) && (
                                  <option value="__custom__">{activeWaCountry}</option>
                                )}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                {isAr ? 'كود مخصص' : 'Custom Code'}
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                value={activeWaCountry}
                                onChange={(e) =>
                                  setPhoneOverrides((prev) => ({
                                    ...prev,
                                    [app.id]: {
                                      countryCode: e.target.value,
                                      localPhone: activeWaLocal,
                                    },
                                  }))
                                }
                                placeholder="+20"
                                className="w-20 px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                {isAr ? 'رقم واتساب المتقدم' : 'Applicant WhatsApp Number'}
                              </label>
                              <input
                                type="tel"
                                dir="ltr"
                                value={activeWaLocal}
                                onChange={(e) =>
                                  setPhoneOverrides((prev) => ({
                                    ...prev,
                                    [app.id]: {
                                      countryCode: activeWaCountry,
                                      localPhone: e.target.value,
                                    },
                                  }))
                                }
                                className="w-40 px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-cyan-300"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewWhatsappIds((prev) => ({
                                  ...prev,
                                  [app.id]: !prev[app.id],
                                }))
                              }
                              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                            >
                              {previewWhatsappIds[app.id]
                                ? isAr
                                  ? 'إخفاء معاينة الرسالة'
                                  : 'Hide Preview'
                                : isAr
                                ? 'معاينة الرسالة'
                                : 'Preview Message'}
                            </button>

                            {waCheck.valid ? (
                              <a
                                href={whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  setPreviewWhatsappIds((prev) => ({ ...prev, [app.id]: true }))
                                }
                                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm shadow-emerald-600/25"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <span>
                                  {isAr ? 'تجهيز رسالة واتساب' : 'Prepare WhatsApp Message'}
                                </span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onNotify(
                                    (isAr ? waCheck.errorAr : waCheck.errorEn) ||
                                      'Invalid WhatsApp phone number.',
                                    'error'
                                  )
                                }
                                className="px-3.5 py-2 rounded-lg bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <span>
                                  {isAr ? 'تجهيز رسالة واتساب' : 'Prepare WhatsApp Message'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        {!waCheck.valid && (
                          <p className="text-[11px] text-rose-400 font-semibold">
                            {isAr ? waCheck.errorAr : waCheck.errorEn}
                          </p>
                        )}

                        {previewWhatsappIds[app.id] && (
                          <div className="bg-[#050814] border border-emerald-500/30 rounded-lg p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-emerald-300">
                                {isAr
                                  ? `الرسالة الجاهزة للإرسال عبر واتساب (${waCheck.valid ? waCheck.e164 : 'رقم غير صالح'}) — راجع الرسالة ثم اضغط إرسال يدوياً في واتساب.`
                                  : `Prepared WhatsApp message (${waCheck.valid ? waCheck.e164 : 'invalid number'}) — review in WhatsApp and press Send manually.`}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(whatsappMessage)}
                                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{isAr ? 'نسخ النص' : 'Copy'}</span>
                              </button>
                            </div>
                            <pre
                              dir="rtl"
                              className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed bg-[#080d22] border border-slate-800 rounded-lg p-3"
                            >
                              {whatsappMessage}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Individual Inline Interview Schedule / Edit Panel */}
                    {isScheduleEditorOpen && (
                      <div className="bg-[#080d22] border border-blue-500/45 rounded-xl p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050814] border border-blue-500/30 rounded-lg px-3 py-2">
                          <div className="flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-blue-400 shrink-0" />
                            <span className="font-bold text-white">{app.fullName}</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-cyan-300" dir="ltr">
                            <Phone className="w-3.5 h-3.5 text-blue-400" />
                            <span>{app.phone}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr ? 'اليوم' : 'Day'} *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              dir="ltr"
                              value={draft.day}
                              onChange={(e) => updateDraftField(app.id, 'day', e.target.value)}
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr ? 'الشهر' : 'Month'} *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              dir="ltr"
                              value={draft.month}
                              onChange={(e) => updateDraftField(app.id, 'month', e.target.value)}
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr ? 'السنة' : 'Year'} *
                            </label>
                            <input
                              type="number"
                              min={2024}
                              max={2050}
                              dir="ltr"
                              value={draft.year}
                              onChange={(e) => updateDraftField(app.id, 'year', e.target.value)}
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr ? 'الوقت' : 'Time'} *
                            </label>
                            <input
                              type="time"
                              dir="ltr"
                              value={draft.time}
                              onChange={(e) => updateDraftField(app.id, 'time', e.target.value)}
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr
                                ? 'لينك المقابلة (Google Meet / Zoom / غيره)'
                                : 'Meeting URL (Google Meet / Zoom / Other)'}{' '}
                              *
                            </label>
                            <input
                              type="url"
                              dir="ltr"
                              value={draft.meetingUrl}
                              onChange={(e) => updateDraftField(app.id, 'meetingUrl', e.target.value)}
                              placeholder="https://meet.google.com/xxx-xxxx-xxx"
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-cyan-300"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              {isAr ? 'اسم القائم بالمقابلة (اختياري)' : 'Interviewer Name (Optional)'}
                            </label>
                            <input
                              type="text"
                              value={draft.interviewerName}
                              onChange={(e) => updateDraftField(app.id, 'interviewerName', e.target.value)}
                              placeholder={isAr ? 'مثال: م. يوسف / فريق التنظيم' : 'e.g., Eng. Youssef'}
                              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs text-white"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                                {isAr ? 'كود الدولة' : 'Code'}
                              </label>
                              <select
                                value={
                                  COUNTRY_CALLING_CODES.some((c) => c.code === draft.countryCode)
                                    ? draft.countryCode
                                    : '__custom__'
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val !== '__custom__') {
                                    updateDraftField(app.id, 'countryCode', val);
                                  }
                                }}
                                dir="ltr"
                                className="w-full px-2 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                              >
                                {COUNTRY_CALLING_CODES.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.code}
                                  </option>
                                ))}
                                {!COUNTRY_CALLING_CODES.some((c) => c.code === draft.countryCode) && (
                                  <option value="__custom__">{draft.countryCode}</option>
                                )}
                              </select>
                            </div>
                            <div className="col-span-2">
                              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                                {isAr ? 'رقم الواتساب' : 'WhatsApp Phone'}
                              </label>
                              <input
                                type="tel"
                                dir="ltr"
                                value={draft.localPhone}
                                onChange={(e) => updateDraftField(app.id, 'localPhone', e.target.value)}
                                className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-white"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => closeScheduleEditor(app.id)}
                            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            disabled={savingScheduleId === app.id}
                            onClick={() => handleSaveInterviewSchedule(app)}
                            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {savingScheduleId === app.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isAr ? 'حفظ الموعد وتجهيز رسالة واتساب' : 'Save Interview & Prepare WhatsApp'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
