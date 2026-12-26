import React, { useEffect, useState } from 'react';
import {
  CanonicalGradeInfo,
  EventApplication,
  Language,
  PlatformEvent,
  PlatformEventStatus,
} from '../../types';
import { platformService } from '../../services/platformService';
import {
  CalendarRange,
  Check,
  Eye,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';

interface EventsAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const EventsAdminPanel: React.FC<EventsAdminPanelProps> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [grades, setGrades] = useState<CanonicalGradeInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [locationAr, setLocationAr] = useState('');
  const [locationEn, setLocationEn] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appOpenDate, setAppOpenDate] = useState('');
  const [appCloseDate, setAppCloseDate] = useState('');
  const [status, setStatus] = useState<PlatformEventStatus>('draft');
  const [applicationsEnabled, setApplicationsEnabled] = useState(true);
  const [eligibleGrades, setEligibleGrades] = useState<string[]>([]);

  const [inspectEvent, setInspectEvent] = useState<PlatformEvent | null>(null);
  const [eventApps, setEventApps] = useState<EventApplication[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);

  const load = async () => {
    setIsLoading(true);
    const res = await platformService.fetchAdminEvents();
    setEvents(res.events || []);
    setGrades(res.grades || []);
    if (!editingId && eligibleGrades.length === 0 && res.grades?.length) {
      setEligibleGrades(res.grades.map((g) => g.code));
    }
    setIsLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setNameAr('');
    setNameEn('');
    setDescriptionAr('');
    setDescriptionEn('');
    setLocationAr('');
    setLocationEn('');
    setStartDate('');
    setEndDate('');
    setAppOpenDate('');
    setAppCloseDate('');
    setStatus('draft');
    setApplicationsEnabled(true);
    setEligibleGrades(grades.map((g) => g.code));
  };

  const startEdit = (ev: PlatformEvent) => {
    setEditingId(ev.id);
    setNameAr(ev.nameAr);
    setNameEn(ev.nameEn);
    setDescriptionAr(ev.descriptionAr);
    setDescriptionEn(ev.descriptionEn);
    setLocationAr(ev.locationAr || '');
    setLocationEn(ev.locationEn || '');
    setStartDate(ev.startDate || '');
    setEndDate(ev.endDate || '');
    setAppOpenDate(ev.appOpenDate || '');
    setAppCloseDate(ev.appCloseDate || '');
    setStatus(ev.status);
    setApplicationsEnabled(ev.applicationsEnabled);
    setEligibleGrades(ev.eligibleGrades || []);
  };

  const toggleGrade = (code: string) => {
    setEligibleGrades((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleStageGroup = (stage: 'primary' | 'preparatory' | 'secondary') => {
    const stageCodes = grades.filter((g) => g.stage === stage).map((g) => g.code);
    const allSelected = stageCodes.every((c) => eligibleGrades.includes(c));
    setEligibleGrades((prev) =>
      allSelected
        ? prev.filter((c) => !stageCodes.includes(c))
        : Array.from(new Set([...prev, ...stageCodes]))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() && !nameEn.trim()) {
      onNotify(isAr ? 'يرجى إدخال اسم الفعالية.' : 'Event name is required.', 'error');
      return;
    }
    if (eligibleGrades.length === 0) {
      onNotify(isAr ? 'اختر صفاً دراسياً مؤهلاً واحداً على الأقل.' : 'Select at least one eligible grade.', 'error');
      return;
    }

    setIsSaving(true);
    const res = await platformService.saveAdminEvent({
      id: editingId || undefined,
      nameAr: nameAr.trim() || nameEn.trim(),
      nameEn: nameEn.trim() || nameAr.trim(),
      descriptionAr: descriptionAr.trim(),
      descriptionEn: descriptionEn.trim(),
      locationAr: locationAr.trim() || undefined,
      locationEn: locationEn.trim() || undefined,
      startDate: startDate || null,
      endDate: endDate || null,
      appOpenDate: appOpenDate || null,
      appCloseDate: appCloseDate || null,
      status,
      applicationsEnabled,
      eligibleGrades,
    });
    setIsSaving(false);

    if (!res.success) {
      onNotify(res.error || 'Failed to save event', 'error');
      return;
    }

    resetForm();
    await load();
    window.dispatchEvent(new Event('platform-state-updated'));
    onNotify(isAr ? 'تم حفظ الفعالية بنجاح.' : 'Event saved successfully.');
  };

  const handleQuickStatus = async (evId: string, nextStatus: PlatformEventStatus) => {
    const res = await platformService.updateEventStatus(evId, { status: nextStatus });
    if (res.success) {
      await load();
      window.dispatchEvent(new Event('platform-state-updated'));
      onNotify(isAr ? 'تم تحديث حالة الفعالية.' : 'Event status updated.');
    }
  };

  const handleClearSchedule = async (ev: PlatformEvent) => {
    const ok = await platformService.clearAdminEventSchedule(ev.id);
    if (ok) {
      if (editingId === ev.id) {
        setStartDate('');
        setEndDate('');
        setAppOpenDate('');
        setAppCloseDate('');
        setStatus('inactive');
        setApplicationsEnabled(false);
      }
      await load();
      window.dispatchEvent(new Event('platform-state-updated'));
      onNotify(
        isAr
          ? 'تم مسح مواعيد وجدول الفعالية وإعادة الموقع للهوية الطبيعية مع الحفاظ على السجلات.'
          : 'Event schedule cleared and site restored cleanly with records preserved.'
      );
    } else {
      onNotify(isAr ? 'تعذر مسح مواعيد الفعالية.' : 'Failed to clear event schedule.', 'error');
    }
  };

  const handleInspectApps = async (ev: PlatformEvent) => {
    setInspectEvent(ev);
    setLoadingApps(true);
    const list = await platformService.fetchEventApplications(ev.id);
    setEventApps(list);
    setLoadingApps(false);
  };

  const handleAppDecision = async (appId: string, decision: 'accepted' | 'rejected') => {
    const ok = await platformService.updateEventApplicationStatus(appId, decision);
    if (ok) {
      setEventApps((prev) => prev.map((a) => (a.id === appId ? { ...a, status: decision } : a)));
      onNotify(isAr ? 'تم تحديث حالة المتقدم.' : 'Applicant status updated.');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <CalendarRange className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {editingId
                ? isAr
                  ? 'تعديل بيانات الفعالية'
                  : 'Edit Physical Event'
                : isAr
                ? 'إضافة فعالية ميدانية جديدة'
                : 'Create New Physical Event'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
            >
              {isAr ? 'إلغاء التعديل' : 'Cancel Edit'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'اسم الفعالية (عربي)' : 'Event Name (AR)'} *
            </label>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'اسم الفعالية (إنجليزي)' : 'Event Name (EN)'} *
            </label>
            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (عربي)' : 'Description (AR)'}
            </label>
            <textarea
              rows={2}
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (إنجليزي)' : 'Description (EN)'}
            </label>
            <textarea
              rows={2}
              value={descriptionEn}
              onChange={(e) => setDescriptionEn(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'المكان (عربي)' : 'Location (AR)'}
            </label>
            <input
              type="text"
              value={locationAr}
              onChange={(e) => setLocationAr(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'المكان (إنجليزي)' : 'Location (EN)'}
            </label>
            <input
              type="text"
              value={locationEn}
              onChange={(e) => setLocationEn(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {isAr ? 'بداية الفعالية' : 'Event Start Date'}
            </label>
            <input
              type="date"
              dir="ltr"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {isAr ? 'نهاية الفعالية' : 'Event End Date'}
            </label>
            <input
              type="date"
              dir="ltr"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {isAr ? 'فتح التقديم (القاهرة)' : 'App Open (Cairo)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={appOpenDate}
              onChange={(e) => setAppOpenDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              {isAr ? 'إغلاق التقديم (القاهرة)' : 'App Close (Cairo)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={appCloseDate}
              onChange={(e) => setAppCloseDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
        </div>

        {/* Grade Eligibility Picker */}
        <div className="bg-[#050814] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-cyan-300">
              {isAr ? 'الصفوف الدراسية المسموح لها بالتقديم:' : 'Eligible School Grades:'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['primary', 'preparatory', 'secondary'] as const).map((stg) => (
                <button
                  key={stg}
                  type="button"
                  onClick={() => toggleStageGroup(stg)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer"
                >
                  {stg === 'primary'
                    ? isAr
                      ? 'الابتدائية'
                      : 'Primary'
                    : stg === 'preparatory'
                    ? isAr
                      ? 'الإعدادية'
                      : 'Prep'
                    : isAr
                    ? 'الثانوية'
                    : 'Secondary'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {grades.map((g) => {
              const checked = eligibleGrades.includes(g.code);
              return (
                <label
                  key={g.code}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    checked
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                      : 'bg-[#080d22] border-slate-800 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleGrade(g.code)}
                    className="accent-cyan-500"
                  />
                  <span>{isAr ? g.labelAr : g.labelEn}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as PlatformEventStatus)}
              className="px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white font-bold"
            >
              <option value="draft">{isAr ? 'مسودة (Draft)' : 'Draft'}</option>
              <option value="active">{isAr ? 'نشط (Active — يغير هوية الموقع)' : 'Active (Updates Identity)'}</option>
              <option value="inactive">{isAr ? 'غير نشط (Inactive)' : 'Inactive'}</option>
              <option value="archived">{isAr ? 'مؤرشف (Archived)' : 'Archived'}</option>
            </select>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={applicationsEnabled}
                onChange={(e) => setApplicationsEnabled(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>{isAr ? 'السماح باستقبال الطلبات' : 'Accept Applications'}</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? (isAr ? 'حفظ التعديلات' : 'Update Event') : (isAr ? 'إنشاء الفعالية' : 'Create Event')}</span>
          </button>
        </div>
      </form>

      {/* Events List */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-white">
          {isAr ? `الفعاليات المسجلة (${events.length})` : `Managed Events (${events.length})`}
        </h3>
        {isLoading ? (
          <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
        ) : events.length === 0 ? (
          <p className="text-xs text-slate-400">{isAr ? 'لا توجد فعاليات بعد.' : 'No events created yet.'}</p>
        ) : (
          <div className="space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="bg-[#050814] border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{isAr ? ev.nameAr : ev.nameEn}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        ev.status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : ev.status === 'archived'
                          ? 'bg-slate-800 text-slate-400 border-slate-700'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {ev.status}
                    </span>
                    <span className="text-[11px] font-mono text-cyan-300">
                      {ev.applicationsCount ?? 0} {isAr ? 'متقدم' : 'apps'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Grades: {(ev.eligibleGrades || []).join(', ')}
                    {(ev.startDate || ev.endDate || ev.appCloseDate) && (
                      <span className="ms-2 text-cyan-300">
                        · {[ev.startDate, ev.endDate].filter(Boolean).join(' → ') || (isAr ? 'تقديم محدد' : 'Window set')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {ev.status !== 'active' ? (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(ev.id, 'active')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer"
                    >
                      {isAr ? 'تفعيل' : 'Activate'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(ev.id, 'inactive')}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                    >
                      {isAr ? 'إيقاف' : 'Deactivate'}
                    </button>
                  )}
                  {(ev.status === 'active' || ev.startDate || ev.endDate || ev.appOpenDate || ev.appCloseDate) && (
                    <button
                      type="button"
                      onClick={() => handleClearSchedule(ev)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-950/70 border border-slate-700 hover:border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'مسح المواعيد' : 'Clear Schedule'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleInspectApps(ev)}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{isAr ? 'المتقدمون' : 'Applicants'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(ev)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    {isAr ? 'تعديل' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await platformService.deleteAdminEvent(ev.id)) {
                        await load();
                        window.dispatchEvent(new Event('platform-state-updated'));
                        onNotify(isAr ? 'تم حذف الفعالية مع حفظ السجلات.' : 'Event deleted.');
                      }
                    }}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 text-rose-400 border border-slate-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Event Applicants Modal */}
      {inspectEvent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#090f28] border border-cyan-500/40 rounded-2xl max-w-3xl w-full p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {isAr ? `متقدمو: ${inspectEvent.nameAr}` : `Applicants: ${inspectEvent.nameEn}`}
              </h3>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {loadingApps ? (
              <Loader2 className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
            ) : eventApps.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                {isAr ? 'لا يوجد متقدمون لهذه الفعالية بعد.' : 'No applicants yet.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {eventApps.map((ap) => (
                  <div
                    key={ap.id}
                    className="bg-[#050814] border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {ap.fullName}{' '}
                        <span className="font-mono text-cyan-300">({ap.grade} · {isAr ? `العمر ${ap.age}` : `Age ${ap.age}`})</span>
                      </div>
                      <div className="font-mono text-slate-400" dir="ltr">
                        Parent: {ap.parentPhone} {ap.studentPhone ? `· Student: ${ap.studentPhone}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-bold">
                        {ap.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAppDecision(ap.id, 'accepted')}
                        className="p-1.5 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAppDecision(ap.id, 'rejected')}
                        className="p-1.5 rounded bg-rose-600/20 text-rose-300 border border-rose-500/40 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
