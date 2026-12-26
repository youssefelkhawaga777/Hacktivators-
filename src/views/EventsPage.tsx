import React, { useEffect, useState } from 'react';
import {
  CanonicalGradeInfo,
  EventApplication,
  Language,
  PlatformEvent,
} from '../types';
import { platformService } from '../services/platformService';
import { uiSounds } from '../services/uiSoundEffects';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  Loader2,
  MapPin,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';

interface EventsPageProps {
  lang: Language;
  onNavigate?: (view: string) => void;
  initialEventId?: string | null;
  onClearInitialEvent?: () => void;
}

export const EventsPage: React.FC<EventsPageProps> = ({
  lang,
  initialEventId = null,
  onClearInitialEvent,
}) => {
  const isAr = lang === 'ar';
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [grades, setGrades] = useState<CanonicalGradeInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedEvent, setSelectedEvent] = useState<PlatformEvent | null>(null);
  const [fullName, setFullName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [age, setAge] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('');
  const [classroom, setClassroom] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<EventApplication | null>(null);

  const openModal = (ev: PlatformEvent, gradesList: CanonicalGradeInfo[] = grades) => {
    setSelectedEvent(ev);
    setError(null);
    setSubmittedApp(null);
    setSelectedGrade(ev.eligibleGrades?.[0] || gradesList?.[0]?.code || 'S1');
  };

  useEffect(() => {
    setIsLoading(true);
    void platformService.fetchPublicEvents().then((res) => {
      const evList = res.events || [];
      const gList = res.grades || [];
      setEvents(evList);
      setGrades(gList);
      setIsLoading(false);
      if (initialEventId) {
        const target =
          evList.find((e) => e.id === initialEventId && e.effectiveApplicationsOpen) ||
          evList.find((e) => e.effectiveApplicationsOpen);
        if (target) {
          openModal(target, gList);
        }
      }
    });
  }, [initialEventId]);

  const selectedGradeEligible = Boolean(
    selectedEvent &&
      (!selectedEvent.eligibleGrades?.length || selectedEvent.eligibleGrades.includes(selectedGrade))
  );

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setError(null);
    const parsedAge = Number(age);
    if (!fullName.trim() || !parentPhone.trim() || !Number.isFinite(parsedAge) || parsedAge < 5 || parsedAge > 30) {
      uiSounds.play('error');
      setError(
        isAr
          ? 'يرجى إدخال الاسم الكامل، رقم ولي الأمر، والعمر الصحيح (بين 5 و 30 سنة).'
          : 'Please enter full name, parent phone number, and a valid age (5–30).'
      );
      return;
    }

    if (!selectedGradeEligible) {
      uiSounds.play('error');
      setError(
        isAr
          ? 'الصف الدراسي المختار غير مؤهل للتقديم في هذه الفعالية.'
          : 'Selected grade is not eligible for this event.'
      );
      return;
    }

    setIsSubmitting(true);
    const res = await platformService.applyToEvent(selectedEvent.id, {
      fullName: fullName.trim(),
      studentPhone: studentPhone.trim() || undefined,
      parentPhone: parentPhone.trim(),
      age: parsedAge,
      grade: selectedGrade,
      classroom: classroom.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setIsSubmitting(false);

    if (!res.success || !res.application) {
      uiSounds.play('error');
      const code = res.error || '';
      setError(
        code === 'GRADE_NOT_ELIGIBLE'
          ? isAr
            ? 'عذراً، هذا الصف الدراسي غير مسموح به لهذه الفعالية.'
            : 'Sorry, this grade is not eligible for this event.'
          : code === 'EVENT_APPLICATIONS_CLOSED'
          ? isAr
            ? 'التقديم لهذه الفعالية مغلق حالياً.'
            : 'Applications for this event are currently closed.'
          : code === 'DUPLICATE_EVENT_APPLICATION'
          ? isAr
            ? 'تم تسجيل طلبك لهذه الفعالية مسبقاً.'
            : 'An application with this phone/name already exists for this event.'
          : code || (isAr ? 'تعذر إرسال الطلب.' : 'Application submission failed.')
      );
      return;
    }

    uiSounds.play('success');
    setSubmittedApp(res.application);
  };

  const formatGrade = (code: string) => {
    const info = grades.find((g) => g.code === code);
    if (!info) return code;
    return isAr ? info.labelAr : info.labelEn;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="aurora-card border-cyan-500/30 rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
            <CalendarRange className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr ? 'الفعاليات الميدانية والورش' : 'Physical Events & Workshops'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              {isAr
                ? 'استكشف فعاليات هاكتيفيتورز النشطة وتحقق من الصفوف الدراسية المؤهلة للتقديم.'
                : 'Explore active Hacktivators events, eligible school grades, and apply directly.'}
            </p>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="py-16 text-center aurora-card rounded-2xl">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">{isAr ? 'جاري تحميل الفعاليات...' : 'Loading events...'}</p>
        </div>
      ) : events.length === 0 ? (
        <div className="py-16 text-center aurora-card border-dashed rounded-2xl space-y-2">
          <Sparkles className="w-8 h-8 text-slate-500 mx-auto" />
          <h2 className="text-base font-bold text-white">
            {isAr ? 'لا توجد فعاليات متاحة حالياً' : 'No Active Events Right Now'}
          </h2>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'تابع الموقع للإعلان عن الفعاليات الميدانية القادمة.'
              : 'Stay tuned for upcoming physical events.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {events.map((ev) => {
            const isOpen = Boolean(ev.effectiveApplicationsOpen);
            return (
              <motion.div
                key={ev.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="aurora-card hover:border-cyan-500/40 rounded-2xl p-6 flex flex-col justify-between gap-4 shadow-xl"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-black text-white">
                      {isAr ? ev.nameAr : ev.nameEn}
                    </h2>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                        isOpen
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {isOpen ? (isAr ? 'التقديم متاح' : 'Open') : (isAr ? 'مغلق' : 'Closed')}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {isAr ? ev.descriptionAr : ev.descriptionEn}
                  </p>

                  {(ev.locationAr || ev.locationEn) && (
                    <div className="flex items-center gap-1.5 text-xs text-cyan-300">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? ev.locationAr || ev.locationEn : ev.locationEn || ev.locationAr}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                    {ev.startDate && (
                      <span className="px-2 py-1 rounded-lg bg-[#050814] border border-slate-800" dir="ltr">
                        {isAr ? 'الفعالية:' : 'Event:'} {ev.startDate}
                        {ev.endDate ? ` → ${ev.endDate}` : ''}
                      </span>
                    )}
                    {ev.appCloseDate && (
                      <span className="px-2 py-1 rounded-lg bg-[#050814] border border-slate-800 text-amber-300" dir="ltr">
                        {isAr ? 'ينتهي التقديم:' : 'Closes:'} {ev.appCloseDate}
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                      {isAr ? 'الصفوف الدراسية المؤهلة:' : 'Eligible School Grades:'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ev.eligibleGrades.map((gCode) => (
                        <span
                          key={gCode}
                          className="px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-semibold"
                        >
                          {formatGrade(gCode)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!isOpen}
                  onClick={() => openModal(ev)}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {isOpen
                      ? isAr
                        ? 'التقديم في هذه الفعالية'
                        : 'Apply for This Event'
                      : isAr
                      ? 'التقديم مغلق حالياً'
                      : 'Applications Closed'}
                  </span>
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Event Application Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#090f28] border border-cyan-500/40 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-white">
                  {isAr ? selectedEvent.nameAr : selectedEvent.nameEn}
                </h3>
                <p className="text-xs text-slate-400">
                  {isAr ? 'نموذج التقديم للفعالية (يتطلب تحديد الصف الدراسي والعمر)' : 'Event Registration (Grade & Age Required)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedEvent(null);
                  onClearInitialEvent?.();
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submittedApp ? (
              <div className="py-6 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h4 className="text-lg font-bold text-white">
                  {isAr ? 'تم تسجيل طلبك في الفعالية بنجاح!' : 'Event Application Submitted!'}
                </h4>
                <p className="text-xs text-slate-300">
                  {isAr
                    ? `رقم الطلب: ${submittedApp.id} — الصف: ${formatGrade(submittedApp.grade)}`
                    : `Reference: ${submittedApp.id} — Grade: ${formatGrade(submittedApp.grade)}`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEvent(null);
                    onClearInitialEvent?.();
                  }}
                  className="px-6 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Done'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleApply} className="space-y-4">
                {error && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    {isAr ? 'الاسم الكامل للطالب' : 'Student Full Name'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'هاتف ولي الأمر' : 'Parent Phone'} *
                    </label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'هاتف الطالب (اختياري)' : 'Student Phone (Optional)'}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'الصف الدراسي' : 'Grade'} *
                    </label>
                    <select
                      required
                      value={selectedGrade}
                      onChange={(e) => setSelectedGrade(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white"
                    >
                      {grades.map((g) => {
                        const eligible =
                          !selectedEvent.eligibleGrades?.length ||
                          selectedEvent.eligibleGrades.includes(g.code);
                        return (
                          <option key={g.code} value={g.code}>
                            {isAr ? g.labelAr : g.labelEn}
                            {!eligible ? (isAr ? ' (غير مؤهل)' : ' (Ineligible)') : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'العمر (إلزامي)' : 'Age (Required)'} *
                    </label>
                    <input
                      type="number"
                      required
                      min={5}
                      max={30}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="14"
                      className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white"
                    />
                  </div>
                </div>

                {!selectedGradeEligible && (
                  <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {isAr
                        ? 'تنبيه: هذا الصف الدراسي خارج الفئات المستهدفة لهذه الفعالية ولن يُقبل الطلب.'
                        : 'Notice: This grade is outside the eligible grades for this event.'}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'الفصل (اختياري)' : 'Classroom (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={classroom}
                      onChange={(e) => setClassroom(e.target.value)}
                      className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      {isAr ? 'ملاحظات (اختياري)' : 'Notes (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEvent(null);
                      onClearInitialEvent?.();
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !selectedGradeEligible}
                    className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isAr ? 'تأكيد التقديم' : 'Submit Application'}</span>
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
