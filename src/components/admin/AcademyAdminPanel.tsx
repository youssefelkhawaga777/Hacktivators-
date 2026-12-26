import React, { useCallback, useEffect, useState } from 'react';
import {
  AcademyCourse,
  AcademyEnrollmentExtended,
  AcademyGroup,
  AcademySession,
  Language,
  PlatformConfig,
} from '../../types';
import { platformService } from '../../services/platformService';
import { mediaStorageService } from '../../services/mediaStorageService';
import { tekvoryService } from '../../services/tekvoryService';
import { StatusIndicator } from '../ui/AuroraPrimitives';
import {
  BookOpenCheck,
  CheckCircle2,
  Edit3,
  Eye,
  Layers,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';

interface AcademyAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const AcademyAdminPanel: React.FC<AcademyAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'payments' | 'groups' | 'courses' | 'sessions' | 'settings'>('payments');
  const [settings, setSettings] = useState<Partial<PlatformConfig>>({
    academyEnabled: false,
    academyOpenAt: null,
    academyCloseAt: null,
    academyNameAr: 'TEKVORY',
    academyNameEn: 'TEKVORY',
    academyLogoUrl: null,
  });
  const [courses, setCourses] = useState<AcademyCourse[]>([]);
  const [groups, setGroups] = useState<AcademyGroup[]>([]);
  const [supervisors, setSupervisors] = useState<
    Array<{ id: string; username: string; displayNameAr: string; displayNameEn: string }>
  >([]);
  const [enrollments, setEnrollments] = useState<AcademyEnrollmentExtended[]>([]);
  const [sessions, setSessions] = useState<Array<AcademySession & { groupId?: string | null }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  // Payment inspection modal
  const [inspectEnrollment, setInspectEnrollment] = useState<AcademyEnrollmentExtended | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [enrollFilter, setEnrollFilter] = useState<'all' | 'pending_verification' | 'active' | 'rejected'>('all');

  // Course form
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [crsNameAr, setCrsNameAr] = useState('');
  const [crsNameEn, setCrsNameEn] = useState('');
  const [crsDescAr, setCrsDescAr] = useState('');
  const [crsDescEn, setCrsDescEn] = useState('');
  const [crsInstructor, setCrsInstructor] = useState('');
  const [crsPublished, setCrsPublished] = useState(true);
  const [crsActive, setCrsActive] = useState(true);
  const [crsRegOpen, setCrsRegOpen] = useState(true);
  const [crsRegOpenDate, setCrsRegOpenDate] = useState('');
  const [crsRegCloseDate, setCrsRegCloseDate] = useState('');
  const [isSavingCourse, setIsSavingCourse] = useState(false);

  // Group form
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [grpCourseId, setGrpCourseId] = useState('');
  const [grpNameAr, setGrpNameAr] = useState('');
  const [grpNameEn, setGrpNameEn] = useState('');
  const [grpSchedule, setGrpSchedule] = useState('');
  const [grpCapacity, setGrpCapacity] = useState<string>('');
  const [grpStatus, setGrpStatus] = useState<'open' | 'closed' | 'full'>('open');
  const [grpWhatsapp, setGrpWhatsapp] = useState('');
  const [grpSupIds, setGrpSupIds] = useState<string[]>([]);
  const [grpIsFree, setGrpIsFree] = useState(false);
  const [grpAmountEgp, setGrpAmountEgp] = useState<number>(350);
  const [grpInstapayHandle, setGrpInstapayHandle] = useState('');
  const [grpInstapayName, setGrpInstapayName] = useState('');
  const [grpInstapayInstrAr, setGrpInstapayInstrAr] = useState('');
  const [grpInstapayInstrEn, setGrpInstapayInstrEn] = useState('');
  const [isSavingGroup, setIsSavingGroup] = useState(false);

  // Session form
  const [sessCourseId, setSessCourseId] = useState('');
  const [sessGroupId, setSessGroupId] = useState('');
  const [sessTitleAr, setSessTitleAr] = useState('');
  const [sessTitleEn, setSessTitleEn] = useState('');
  const [sessDate, setSessDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sessStart, setSessStart] = useState('18:00');
  const [sessEnd, setSessEnd] = useState('19:30');
  const [sessLink, setSessLink] = useState('');
  const [sessInstructions, setSessInstructions] = useState('');
  const [sessNotify, setSessNotify] = useState(true);
  const [isSavingSession, setIsSavingSession] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    const data = await tekvoryService.fetchAdminOverview();
    if (data) {
      setSettings(data.settings);
      setCourses(data.courses || []);
      setGroups(data.groups || []);
      setSupervisors(data.supervisors || []);
      setEnrollments(data.enrollments || []);
      setSessions(data.sessions || []);
      if (!sessCourseId && data.courses?.[0]) {
        setSessCourseId(data.courses[0].id);
      }
      if (!grpCourseId && data.courses?.[0]) {
        setGrpCourseId(data.courses[0].id);
      }
    }
    setIsLoading(false);
  }, [grpCourseId, sessCourseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    const res = await platformService.saveAdminPlatformSettings({
      academyEnabled: Boolean(settings.academyEnabled),
      academyOpenAt: settings.academyOpenAt || null,
      academyCloseAt: settings.academyCloseAt || null,
      academyNameAr: (settings.academyNameAr || 'TEKVORY').replace(/TEKVORY\s+Academy/gi, 'TEKVORY'),
      academyNameEn: (settings.academyNameEn || 'TEKVORY').replace(/TEKVORY\s+Academy/gi, 'TEKVORY'),
      academyLogoUrl: settings.academyLogoUrl || null,
      academyLogoPath: settings.academyLogoPath || null,
    });
    setIsSavingSettings(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save TEKVORY settings', 'error');
      return;
    }
    window.dispatchEvent(new Event('platform-state-updated'));
    onNotify(isAr ? 'تم حفظ إعدادات TEKVORY.' : 'TEKVORY settings saved.');
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await mediaStorageService.uploadImage(file, 'academy');
      setSettings((prev) => ({
        ...prev,
        academyLogoUrl: uploaded.url,
        academyLogoPath: uploaded.storagePath,
      }));
      onNotify(isAr ? 'تم رفع شعار TEKVORY. اضغط حفظ الإعدادات.' : 'TEKVORY logo uploaded. Click Save Settings.');
    } catch (err: any) {
      onNotify(err?.message || 'Logo upload failed', 'error');
    } finally {
      setIsUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crsNameAr.trim() && !crsNameEn.trim()) return;
    setIsSavingCourse(true);
    const res = await platformService.saveAcademyCourse({
      id: editingCourseId || undefined,
      nameAr: crsNameAr.trim() || crsNameEn.trim(),
      nameEn: crsNameEn.trim() || crsNameAr.trim(),
      descriptionAr: crsDescAr.trim(),
      descriptionEn: crsDescEn.trim(),
      instructor: crsInstructor.trim(),
      published: crsPublished,
      active: crsActive,
      registrationOpen: crsRegOpen,
      regOpenDate: crsRegOpenDate || null,
      regCloseDate: crsRegCloseDate || null,
    });
    setIsSavingCourse(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save course', 'error');
      return;
    }
    setEditingCourseId(null);
    setCrsNameAr('');
    setCrsNameEn('');
    setCrsDescAr('');
    setCrsDescEn('');
    setCrsInstructor('');
    await load();
    window.dispatchEvent(new Event('platform-state-updated'));
    onNotify(isAr ? 'تم حفظ الكورس بنجاح.' : 'TEKVORY course saved.');
  };

  const resetGroupForm = () => {
    setEditingGroupId(null);
    setGrpNameAr('');
    setGrpNameEn('');
    setGrpSchedule('');
    setGrpCapacity('');
    setGrpStatus('open');
    setGrpWhatsapp('');
    setGrpSupIds([]);
    setGrpIsFree(false);
    setGrpAmountEgp(350);
    setGrpInstapayHandle('');
    setGrpInstapayName('');
    setGrpInstapayInstrAr('');
    setGrpInstapayInstrEn('');
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpCourseId || !grpNameAr.trim()) {
      onNotify(isAr ? 'اختر الكورس واكتب اسم المجموعة.' : 'Select course and enter group name.', 'error');
      return;
    }
    setIsSavingGroup(true);
    const res = await tekvoryService.saveGroup({
      id: editingGroupId || undefined,
      courseId: grpCourseId,
      nameAr: grpNameAr.trim(),
      nameEn: grpNameEn.trim() || grpNameAr.trim(),
      scheduleSummary: grpSchedule.trim(),
      capacity: grpCapacity.trim() ? Number(grpCapacity) : null,
      enrollmentStatus: grpStatus,
      supervisorUserIds: grpSupIds,
      whatsappLink: grpWhatsapp.trim(),
      instapayInfo: {
        isFree: grpIsFree,
        handleOrPhone: grpInstapayHandle.trim(),
        recipientName: grpInstapayName.trim(),
        amountEgp: grpIsFree ? 0 : Number(grpAmountEgp || 0),
        instructionsAr: grpInstapayInstrAr.trim(),
        instructionsEn: grpInstapayInstrEn.trim(),
      },
      active: true,
    });
    setIsSavingGroup(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save group', 'error');
      return;
    }
    resetGroupForm();
    await load();
    onNotify(isAr ? 'تم حفظ المجموعة وإعدادات الدفع والمشرفين بنجاح.' : 'TEKVORY group saved.');
  };

  const handleVerifyPayment = async (enrollmentId: string, decision: 'approve' | 'reject') => {
    setVerifyingId(enrollmentId);
    const res = await tekvoryService.verifyEnrollmentPayment(
      enrollmentId,
      decision,
      decision === 'reject' ? rejectReason.trim() : undefined
    );
    setVerifyingId(null);
    if (!res.success) {
      onNotify(res.error || 'Verification failed', 'error');
      return;
    }
    setInspectEnrollment(null);
    setRejectReason('');
    await load();
    onNotify(
      decision === 'approve'
        ? isAr
          ? 'تم تأكيد الدفع وتفعيل اشتراك الطالب بنجاح.'
          : 'Payment confirmed and student activated.'
        : isAr
        ? 'تم رفض الإيصال وتسجيل السبب.'
        : 'Payment receipt rejected.'
    );
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessCourseId || !sessLink.trim()) {
      onNotify(isAr ? 'اختر الكورس وأدخل رابط الاجتماع.' : 'Select course and meeting link.', 'error');
      return;
    }
    setIsSavingSession(true);
    const res = await tekvoryService.saveSession({
      courseId: sessCourseId,
      groupId: sessGroupId || null,
      titleAr: sessTitleAr.trim() || sessTitleEn.trim() || 'حصة أونلاين',
      titleEn: sessTitleEn.trim() || sessTitleAr.trim() || 'Online Session',
      sessionDate: sessDate,
      startTime: sessStart,
      endTime: sessEnd,
      meetingLink: sessLink.trim(),
      instructions: sessInstructions.trim(),
      sendNotification: sessNotify,
    });
    setIsSavingSession(false);
    if (!res.success) {
      onNotify(res.error || 'Failed to save session', 'error');
      return;
    }
    setSessTitleAr('');
    setSessTitleEn('');
    setSessLink('');
    setSessInstructions('');
    await load();
    onNotify(
      isAr
        ? 'تم حفظ الحصة الأونلاين وإرسال إشعار للطلاب المؤكدين.'
        : 'Online session saved and sent to confirmed students.'
    );
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center bg-slate-900/60 border border-slate-800 rounded-2xl">
        <Loader2 className="w-7 h-7 text-purple-400 animate-spin mx-auto" />
      </div>
    );
  }

  const pendingPaymentsCount = enrollments.filter((e) => e.status === 'pending_verification').length;
  const visibleEnrollments = enrollments.filter((e) =>
    enrollFilter === 'all' ? true : e.status === enrollFilter
  );

  return (
    <div className="space-y-6">
      {/* TEKVORY Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            id: 'payments',
            labelAr: `مراجعة المدفوعات والطلاب (${pendingPaymentsCount})`,
            labelEn: `Payment Queue & Enrollments (${pendingPaymentsCount})`,
            icon: ShieldCheck,
          },
          { id: 'groups', labelAr: `المجموعات الدنيا/الديناميكية (${groups.length})`, labelEn: `Dynamic Groups (${groups.length})`, icon: Layers },
          { id: 'courses', labelAr: `الكورسات (${courses.length})`, labelEn: `Courses (${courses.length})`, icon: BookOpenCheck },
          { id: 'sessions', labelAr: `الحصص الأونلاين (${sessions.length})`, labelEn: `Online Sessions (${sessions.length})`, icon: Video },
          { id: 'settings', labelAr: 'إعدادات TEKVORY', labelEn: 'TEKVORY Settings', icon: Edit3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border cursor-pointer transition-all ${
                active
                  ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{isAr ? item.labelAr : item.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Payment Verification Queue & Enrollments */}
      {subTab === 'payments' && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-purple-400" />
              <h3 className="text-base font-bold text-white">
                {isAr
                  ? `طلبات التسجيل ومراجعة إيصالات InstaPay (${visibleEnrollments.length})`
                  : `Enrollments & Payment Verification Queue (${visibleEnrollments.length})`}
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['all', isAr ? 'الكل' : 'All'],
                  ['pending_verification', isAr ? `قيد المراجعة (${pendingPaymentsCount})` : `Pending (${pendingPaymentsCount})`],
                  ['active', isAr ? 'مفعل' : 'Active'],
                  ['rejected', isAr ? 'مرفوض' : 'Rejected'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setEnrollFilter(k)}
                  className={`px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                    enrollFilter === k
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {visibleEnrollments.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              {isAr ? 'لا توجد طلبات مطابقة للفلتر.' : 'No matching enrollments.'}
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[34rem] overflow-y-auto">
              {visibleEnrollments.map((en) => {
                const crs = courses.find((c) => c.id === en.courseId);
                return (
                  <div
                    key={en.id}
                    className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white text-sm">{en.fullName}</span>
                        <StatusIndicator
                          tone={
                            en.status === 'active'
                              ? 'emerald'
                              : en.status === 'rejected'
                              ? 'rose'
                              : 'amber'
                          }
                          label={en.status}
                        />
                        {en.paymentReference && (
                          <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-500/30 text-purple-200 font-mono text-[11px]">
                            Ref: {en.paymentReference}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400">
                        {crs ? (isAr ? crs.nameAr : crs.nameEn) : en.courseId}
                        {(en.groupNameAr || en.groupNameEn) &&
                          ` · ${isAr ? en.groupNameAr || en.groupNameEn : en.groupNameEn || en.groupNameAr}`}
                      </div>
                      <div className="font-mono text-slate-500 text-[11px]" dir="ltr">
                        {en.phone} · {en.enrollmentCode} · {en.accessToken}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {en.paymentReceiptDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setInspectEnrollment(en);
                            setRejectReason('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-purple-500/20 border border-purple-400/40 text-purple-200 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isAr ? 'مراجعة الإيصال' : 'Inspect Receipt'}</span>
                        </button>
                      )}
                      {en.status === 'pending_verification' && (
                        <button
                          type="button"
                          disabled={verifyingId === en.id}
                          onClick={() => handleVerifyPayment(en.id, 'approve')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isAr ? 'تأكيد وتفعيل' : 'Confirm Payment'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (await platformService.deleteAcademyEnrollment(en.id)) {
                            await load();
                            onNotify(isAr ? 'تم حذف التسجيل.' : 'Enrollment removed.');
                          }
                        }}
                        className="p-1.5 rounded bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. Dynamic Groups Management */}
      {subTab === 'groups' && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white">
              {editingGroupId
                ? isAr
                  ? 'تعديل مجموعة TEKVORY'
                  : 'Edit TEKVORY Group'
                : isAr
                ? 'إنشاء وإدارة المجموعات (سعة، InstaPay، واتساب، مشرفين)'
                : 'Dynamic Groups Manager'}
            </h3>
            {editingGroupId && (
              <button
                type="button"
                onClick={resetGroupForm}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                {isAr ? 'إلغاء التعديل' : 'Cancel Edit'}
              </button>
            )}
          </div>

          <form onSubmit={handleSaveGroup} className="space-y-4 bg-slate-950/80 border border-slate-800 rounded-xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={grpCourseId}
                onChange={(e) => setGrpCourseId(e.target.value)}
                required
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              >
                <option value="">{isAr ? 'اختر الكورس *' : 'Select Course *'}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder={isAr ? 'اسم المجموعة (عربي) *' : 'Group Name (AR) *'}
                value={grpNameAr}
                onChange={(e) => setGrpNameAr(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'اسم المجموعة (إنجليزي)' : 'Group Name (EN)'}
                value={grpNameEn}
                onChange={(e) => setGrpNameEn(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'المواعيد (مثال: السبت والثلاثاء 7م)' : 'Schedule (e.g. Sat/Tue 7 PM)'}
                value={grpSchedule}
                onChange={(e) => setGrpSchedule(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="number"
                min={1}
                placeholder={isAr ? 'الحد الأقصى للطلاب (فارغ = مفتوح)' : 'Capacity (empty = unlimited)'}
                value={grpCapacity}
                onChange={(e) => setGrpCapacity(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <select
                value={grpStatus}
                onChange={(e) => setGrpStatus(e.target.value as any)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              >
                <option value="open">{isAr ? 'التسجيل مفتوح' : 'Enrollment Open'}</option>
                <option value="closed">{isAr ? 'مغلق' : 'Closed'}</option>
                <option value="full">{isAr ? 'مكتمل' : 'Full'}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="url"
                dir="ltr"
                placeholder={
                  isAr
                    ? 'رابط جروب الواتساب الخاص (مخفي حتى تأكيد الدفع)'
                    : 'Private WhatsApp Group URL (hidden until confirmed)'
                }
                value={grpWhatsapp}
                onChange={(e) => setGrpWhatsapp(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-emerald-300"
              />
              <div className="flex items-center gap-3 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-white font-bold">
                  <input
                    type="checkbox"
                    checked={grpIsFree}
                    onChange={(e) => setGrpIsFree(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>{isAr ? 'مجموعة مجانية (بدون InstaPay)' : 'Free Group'}</span>
                </label>
                {!grpIsFree && (
                  <input
                    type="number"
                    min={1}
                    value={grpAmountEgp}
                    onChange={(e) => setGrpAmountEgp(Number(e.target.value))}
                    placeholder="Amount EGP"
                    className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-cyan-300"
                  />
                )}
              </div>
            </div>

            {!grpIsFree && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 rounded-xl bg-purple-950/30 border border-purple-500/30">
                <input
                  type="text"
                  dir="ltr"
                  placeholder={isAr ? 'حساب / رقم InstaPay' : 'InstaPay Handle / Phone'}
                  value={grpInstapayHandle}
                  onChange={(e) => setGrpInstapayHandle(e.target.value)}
                  className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white"
                />
                <input
                  type="text"
                  placeholder={isAr ? 'اسم المستلم' : 'Recipient Name'}
                  value={grpInstapayName}
                  onChange={(e) => setGrpInstapayName(e.target.value)}
                  className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
                <input
                  type="text"
                  placeholder={isAr ? 'تعليمات التحويل (عربي)' : 'Payment Instructions (AR)'}
                  value={grpInstapayInstrAr}
                  onChange={(e) => setGrpInstapayInstrAr(e.target.value)}
                  className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
                <input
                  type="text"
                  placeholder={isAr ? 'تعليمات التحويل (إنجليزي)' : 'Payment Instructions (EN)'}
                  value={grpInstapayInstrEn}
                  onChange={(e) => setGrpInstapayInstrEn(e.target.value)}
                  className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>
            )}

            {/* Assigned Supervisors */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-300">
                {isAr ? 'المشرفون المخصصون لهذه المجموعة (tekvory_supervisor):' : 'Assigned TEKVORY Supervisors:'}
              </div>
              {supervisors.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? 'أنشئ حسابات بدور tekvory_supervisor من تبويب فريق العمل لتظهر هنا.'
                    : 'Create users with role tekvory_supervisor in Team Management to assign them here.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {supervisors.map((sup) => {
                    const checked = grpSupIds.includes(sup.id);
                    return (
                      <label
                        key={sup.id}
                        className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer flex items-center gap-1.5 ${
                          checked
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setGrpSupIds((prev) =>
                              e.target.checked ? [...prev, sup.id] : prev.filter((id) => id !== sup.id)
                            )
                          }
                          className="accent-cyan-500"
                        />
                        <span>{isAr ? sup.displayNameAr : sup.displayNameEn}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSavingGroup}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {isSavingGroup ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{editingGroupId ? (isAr ? 'حفظ تعديلات المجموعة' : 'Save Group') : (isAr ? 'إضافة مجموعة' : 'Create Group')}</span>
            </button>
          </form>

          {/* Existing Groups List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {groups.map((g) => {
              const crs = courses.find((c) => c.id === g.courseId);
              return (
                <div
                  key={g.id}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-white text-sm">
                      {isAr ? g.nameAr : g.nameEn}
                    </div>
                    <div className="text-purple-300">
                      {crs ? (isAr ? crs.nameAr : crs.nameEn) : g.courseId}
                    </div>
                    <div className="text-slate-400">
                      {g.scheduleSummary || '—'} ·{' '}
                      {g.instapayInfo?.isFree ? (isAr ? 'مجاني' : 'Free') : `${g.instapayInfo?.amountEgp} EGP`} ·{' '}
                      {g.enrolledCount || 0}
                      {g.capacity != null ? `/${g.capacity}` : ''}
                    </div>
                    {g.supervisorNames && g.supervisorNames.length > 0 && (
                      <div className="text-[11px] text-cyan-300">
                        {isAr ? 'المشرفين:' : 'Supervisors:'} {g.supervisorNames.join(', ')}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroupId(g.id);
                        setGrpCourseId(g.courseId);
                        setGrpNameAr(g.nameAr);
                        setGrpNameEn(g.nameEn);
                        setGrpSchedule(g.scheduleSummary || '');
                        setGrpCapacity(g.capacity != null ? String(g.capacity) : '');
                        setGrpStatus(g.enrollmentStatus);
                        setGrpWhatsapp(g.whatsappLink || '');
                        setGrpSupIds(g.supervisorUserIds || []);
                        setGrpIsFree(Boolean(g.instapayInfo?.isFree));
                        setGrpAmountEgp(Number(g.instapayInfo?.amountEgp || 0));
                        setGrpInstapayHandle(g.instapayInfo?.handleOrPhone || '');
                        setGrpInstapayName(g.instapayInfo?.recipientName || '');
                        setGrpInstapayInstrAr(g.instapayInfo?.instructionsAr || '');
                        setGrpInstapayInstrEn(g.instapayInfo?.instructionsEn || '');
                      }}
                      className="p-1.5 rounded bg-slate-900 text-amber-400 border border-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await tekvoryService.deleteGroup(g.id)) {
                          await load();
                          onNotify(isAr ? 'تم حذف المجموعة.' : 'Group deleted.');
                        }
                      }}
                      className="p-1.5 rounded bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Courses CRUD */}
      {subTab === 'courses' && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white">
            {editingCourseId ? (isAr ? 'تعديل الكورس' : 'Edit Course') : isAr ? 'إدارة كورسات TEKVORY' : 'Manage TEKVORY Courses'}
          </h3>
          <form onSubmit={handleSaveCourse} className="space-y-3 bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder={isAr ? 'اسم الكورس (عربي) *' : 'Course Name (AR) *'}
                value={crsNameAr}
                onChange={(e) => setCrsNameAr(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                required
                placeholder={isAr ? 'اسم الكورس (إنجليزي) *' : 'Course Name (EN) *'}
                value={crsNameEn}
                onChange={(e) => setCrsNameEn(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'المدرب (اختياري)' : 'Instructor'}
                value={crsInstructor}
                onChange={(e) => setCrsInstructor(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'وصف الكورس (عربي)' : 'Description (AR)'}
                value={crsDescAr}
                onChange={(e) => setCrsDescAr(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                placeholder={isAr ? 'وصف الكورس (إنجليزي)' : 'Description (EN)'}
                value={crsDescEn}
                onChange={(e) => setCrsDescEn(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  dir="ltr"
                  value={crsRegOpenDate}
                  onChange={(e) => setCrsRegOpenDate(e.target.value)}
                  className="px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-[11px] font-mono text-white"
                />
                <input
                  type="date"
                  dir="ltr"
                  value={crsRegCloseDate}
                  onChange={(e) => setCrsRegCloseDate(e.target.value)}
                  className="px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-[11px] font-mono text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={crsPublished} onChange={(e) => setCrsPublished(e.target.checked)} className="accent-purple-500" />
                  <span>{isAr ? 'منشور' : 'Published'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={crsActive} onChange={(e) => setCrsActive(e.target.checked)} className="accent-cyan-500" />
                  <span>{isAr ? 'نشط' : 'Active'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={crsRegOpen} onChange={(e) => setCrsRegOpen(e.target.checked)} className="accent-emerald-500" />
                  <span>{isAr ? 'التسجيل مفتوح' : 'Registration Open'}</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={isSavingCourse}
                className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingCourse ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{editingCourseId ? (isAr ? 'حفظ الكورس' : 'Save Course') : (isAr ? 'إضافة كورس' : 'Add Course')}</span>
              </button>
            </div>
          </form>

          {courses.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {courses.map((c) => (
                <div key={c.id} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-white">{isAr ? c.nameAr : c.nameEn}</div>
                    <div className="text-slate-400">
                      {c.instructor || '—'} · {c.published ? 'Published' : 'Draft'} ·{' '}
                      {c.registrationOpen ? 'Reg Open' : 'Reg Closed'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCourseId(c.id);
                        setCrsNameAr(c.nameAr);
                        setCrsNameEn(c.nameEn);
                        setCrsDescAr(c.descriptionAr);
                        setCrsDescEn(c.descriptionEn);
                        setCrsInstructor(c.instructor || '');
                        setCrsPublished(c.published);
                        setCrsActive(c.active);
                        setCrsRegOpen(c.registrationOpen);
                      }}
                      className="p-1.5 rounded bg-slate-900 text-amber-400 border border-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await platformService.deleteAcademyCourse(c.id)) {
                          await load();
                          window.dispatchEvent(new Event('platform-state-updated'));
                          onNotify(isAr ? 'تم حذف الكورس.' : 'Course deleted.');
                        }
                      }}
                      className="p-1.5 rounded bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Online Sessions (Course + Optional Group Scope) */}
      {subTab === 'sessions' && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Video className="w-5 h-5 text-cyan-400" />
            <h3 className="text-base font-bold text-white">
              {isAr ? 'الحصص الأونلاين وإشعارات المجموعات' : 'Group & Course Online Sessions'}
            </h3>
          </div>
          <form onSubmit={handleSaveSession} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950 border border-slate-800 rounded-xl p-4">
            <select
              value={sessCourseId}
              onChange={(e) => {
                setSessCourseId(e.target.value);
                setSessGroupId('');
              }}
              required
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="">{isAr ? 'اختر الكورس...' : 'Select Course...'}</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {isAr ? c.nameAr : c.nameEn}
                </option>
              ))}
            </select>
            <select
              value={sessGroupId}
              onChange={(e) => setSessGroupId(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="">{isAr ? 'كل مجموعات الكورس' : 'All Course Groups'}</option>
              {groups
                .filter((g) => !sessCourseId || g.courseId === sessCourseId)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.nameAr : g.nameEn}
                  </option>
                ))}
            </select>
            <input
              type="text"
              placeholder={isAr ? 'عنوان الحصة (عربي)' : 'Session Title (AR)'}
              value={sessTitleAr}
              onChange={(e) => setSessTitleAr(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
            />
            <input
              type="text"
              placeholder={isAr ? 'عنوان الحصة (إنجليزي)' : 'Session Title (EN)'}
              value={sessTitleEn}
              onChange={(e) => setSessTitleEn(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
            />
            <input
              type="date"
              dir="ltr"
              value={sessDate}
              onChange={(e) => setSessDate(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                dir="ltr"
                value={sessStart}
                onChange={(e) => setSessStart(e.target.value)}
                className="px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white"
              />
              <input
                type="time"
                dir="ltr"
                value={sessEnd}
                onChange={(e) => setSessEnd(e.target.value)}
                className="px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white"
              />
            </div>
            <input
              type="url"
              required
              dir="ltr"
              placeholder="https://meet.google.com/... or Zoom"
              value={sessLink}
              onChange={(e) => setSessLink(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-cyan-300"
            />
            <input
              type="text"
              placeholder={isAr ? 'تعليمات الحضور (اختياري)' : 'Instructions (Optional)'}
              value={sessInstructions}
              onChange={(e) => setSessInstructions(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                <input type="checkbox" checked={sessNotify} onChange={(e) => setSessNotify(e.target.checked)} className="accent-amber-500" />
                <span>{isAr ? 'إشعار المؤكدين' : 'Notify Confirmed'}</span>
              </label>
              <button
                type="submit"
                disabled={isSavingSession}
                className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
              >
                {isSavingSession ? '...' : isAr ? 'حفظ الحصة' : 'Add Session'}
              </button>
            </div>
          </form>

          {sessions.length > 0 && (
            <div className="space-y-2">
              {sessions.map((s) => (
                <div key={s.id} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white">{isAr ? s.titleAr : s.titleEn}</span>{' '}
                    <span className="font-mono text-cyan-300" dir="ltr">
                      ({s.sessionDate} {s.startTime}–{s.endTime})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await platformService.deleteAcademySession(s.id)) {
                        await load();
                        onNotify(isAr ? 'تم حذف الحصة.' : 'Session deleted.');
                      }
                    }}
                    className="p-1.5 rounded bg-slate-900 text-rose-400 border border-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. TEKVORY Global Settings */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="bg-slate-900/75 border border-purple-500/40 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <BookOpenCheck className="w-5 h-5 text-purple-400" />
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white">TEKVORY Settings</h2>
                <p className="text-xs text-slate-400">
                  {isAr
                    ? 'إعدادات الهوية والشعار وتوقيت تفعيل TEKVORY بتوقيت القاهرة.'
                    : 'Dedicated TEKVORY branding, logo, and Cairo activation schedule.'}
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-purple-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.academyEnabled)}
                onChange={(e) => setSettings({ ...settings, academyEnabled: e.target.checked })}
                className="accent-purple-500"
              />
              <span>{isAr ? 'تفعيل TEKVORY' : 'Activate TEKVORY'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isAr ? 'الاسم (عربي)' : 'Name (AR)'}
              </label>
              <input
                type="text"
                value={settings.academyNameAr || 'TEKVORY'}
                onChange={(e) => setSettings({ ...settings, academyNameAr: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isAr ? 'الاسم (إنجليزي)' : 'Name (EN)'}
              </label>
              <input
                type="text"
                value={settings.academyNameEn || 'TEKVORY'}
                onChange={(e) => setSettings({ ...settings, academyNameEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isAr ? 'فتح البوابة (القاهرة)' : 'Open At (Cairo)'}
              </label>
              <input
                type="datetime-local"
                dir="ltr"
                value={settings.academyOpenAt || ''}
                onChange={(e) => setSettings({ ...settings, academyOpenAt: e.target.value || null })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isAr ? 'إغلاق البوابة (القاهرة)' : 'Close At (Cairo)'}
              </label>
              <input
                type="datetime-local"
                dir="ltr"
                value={settings.academyCloseAt || ''}
                onChange={(e) => setSettings({ ...settings, academyCloseAt: e.target.value || null })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              {settings.academyLogoUrl && (
                <img
                  src={settings.academyLogoUrl}
                  alt="TEKVORY Logo"
                  className="w-12 h-12 rounded-xl object-contain bg-slate-950 border border-purple-500/40 p-1"
                />
              )}
              <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-purple-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer">
                {isUploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{isAr ? 'رفع شعار TEKVORY' : 'Upload TEKVORY Logo'}</span>
                <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
              </label>
            </div>

            <button
              type="submit"
              disabled={isSavingSettings}
              className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSavingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isAr ? 'حفظ إعدادات TEKVORY' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Payment Receipt Inspection & Admin Verification Modal */}
      {inspectEnrollment && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-purple-500/40 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-white">{inspectEnrollment.fullName}</h3>
                <p className="text-xs font-mono text-cyan-300">
                  {inspectEnrollment.enrollmentCode} · Ref: {inspectEnrollment.paymentReference || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectEnrollment(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inspectEnrollment.paymentReceiptDataUrl ? (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-2 text-center">
                <img
                  src={inspectEnrollment.paymentReceiptDataUrl}
                  alt="Payment Receipt"
                  className="max-h-80 mx-auto rounded-lg object-contain"
                />
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                {isAr ? 'لا توجد صورة إيصال مرفقة.' : 'No receipt image attached.'}
              </p>
            )}

            <div className="space-y-2">
              <input
                type="text"
                placeholder={isAr ? 'سبب الرفض (في حالة رفض الإيصال)...' : 'Rejection reason (optional if approving)...'}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={verifyingId === inspectEnrollment.id}
                  onClick={() => handleVerifyPayment(inspectEnrollment.id, 'reject')}
                  className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>{isAr ? 'رفض الدفع' : 'Reject'}</span>
                </button>
                <button
                  type="button"
                  disabled={verifyingId === inspectEnrollment.id}
                  onClick={() => handleVerifyPayment(inspectEnrollment.id, 'approve')}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isAr ? 'تأكيد الدفع وتفعيل الحساب' : 'Approve & Activate'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
