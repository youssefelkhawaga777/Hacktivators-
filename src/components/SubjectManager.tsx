import React, { useState } from 'react';
import {
  GroupColorTheme,
  Language,
  ScheduleEntry,
  SubjectIconType,
  SubjectItem,
} from '../types';
import { translations } from '../translations';
import { ScheduleConflictInfo, subjectService } from '../services/subjectService';
import { GROUP_COLOR_ORDER, getGroupDisplayName, getGroupThemeClasses } from '../utils/groupTheme';
import { SUBJECT_ICON_OPTIONS, getSubjectIcon } from '../utils/subjectIcons';
import { formatTimeRange } from '../utils/timeFormat';
import {
  enforceStrictScript,
  localizeColorName,
  localizeInstructorName,
  localizeScheduleDay,
  localizeScheduleSubject,
  localizeSubjectDescription,
  localizeSubjectTitle,
} from '../utils/strictLocalization';
import {
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  User,
  MapPin,
  BookOpen,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  X,
  Save,
  Loader2,
  Layers,
} from 'lucide-react';

interface SubjectManagerProps {
  lang: Language;
  subjects: SubjectItem[];
  sessions: ScheduleEntry[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface BulkSubjectDraft {
  tempId: string;
  name: string;
  nameEn: string;
  description: string;
  instructor: string;
  lab: string;
  color: GroupColorTheme;
  icon: SubjectIconType;
}

export const SubjectManager: React.FC<SubjectManagerProps> = ({
  lang,
  subjects,
  sessions,
  onNotify,
}) => {
  const t = translations[lang];

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDescriptionEn, setFormDescriptionEn] = useState('');
  const [formInstructor, setFormInstructor] = useState('');
  const [formLab, setFormLab] = useState('');
  const [formSkillsText, setFormSkillsText] = useState('');
  const [formToolsText, setFormToolsText] = useState('');
  const [formColor, setFormColor] = useState<GroupColorTheme>('cyan');
  const [formIcon, setFormIcon] = useState<SubjectIconType>('code');
  const [isSaving, setIsSaving] = useState(false);

  // Single Delete Confirmation Modal
  const [deletingSubject, setDeletingSubject] = useState<SubjectItem | null>(null);
  const [singleConflicts, setSingleConflicts] = useState<ScheduleConflictInfo[]>([]);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);

  // Remove All Confirmation Modal
  const [removeAllModalOpen, setRemoveAllModalOpen] = useState(false);
  const [removeAllConflicts, setRemoveAllConflicts] = useState<ScheduleConflictInfo[]>([]);
  const [isRemovingAll, setIsRemovingAll] = useState(false);

  // Replace Entire List Modal
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceDrafts, setReplaceDrafts] = useState<BulkSubjectDraft[]>([]);
  const [replaceConflicts, setReplaceConflicts] = useState<ScheduleConflictInfo[]>([]);
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [isReplacingAll, setIsReplacingAll] = useState(false);

  const [isReordering, setIsReordering] = useState(false);

  const openAddModal = () => {
    setEditingSubject(null);
    setFormName('');
    setFormNameEn('');
    setFormDescription('');
    setFormDescriptionEn('');
    setFormInstructor('');
    setFormLab('');
    setFormSkillsText('');
    setFormToolsText('');
    setFormColor(GROUP_COLOR_ORDER[subjects.length % GROUP_COLOR_ORDER.length]);
    setFormIcon('book');
    setModalOpen(true);
  };

  const openEditModal = (subj: SubjectItem) => {
    setEditingSubject(subj);
    setFormName(subj.name);
    setFormNameEn(subj.nameEn || '');
    setFormDescription(subj.description);
    setFormDescriptionEn(subj.descriptionEn || '');
    setFormInstructor(subj.instructor || '');
    setFormLab(subj.lab || '');
    setFormSkillsText((subj.skills || []).join('\n'));
    setFormToolsText((subj.tools || []).join(', '));
    setFormColor(subj.color);
    setFormIcon(subj.icon || 'book');
    setModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    setIsSaving(true);
    const skills = formSkillsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const tools = formToolsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await subjectService.saveSubject({
      id: editingSubject?.id,
      name: formName,
      nameEn: formNameEn,
      description: formDescription,
      descriptionEn: formDescriptionEn,
      instructor: formInstructor,
      lab: formLab,
      skills,
      tools,
      color: formColor,
      icon: formIcon,
      order: editingSubject ? editingSubject.order : subjects.length,
    });
    setIsSaving(false);

    if (res.success) {
      setModalOpen(false);
      onNotify(
        editingSubject
          ? lang === 'ar'
            ? 'تم تحديث المادة الدراسية ومزامنتها على الموقع.'
            : 'Subject updated and synced across the website.'
          : lang === 'ar'
          ? 'تمت إضافة المادة الجديدة وظهرت تلقائياً على الموقع.'
          : 'New subject added and published to the website.',
        'success'
      );
    } else {
      onNotify(
        lang === 'ar' ? 'تعذر حفظ المادة الدراسية.' : res.error || 'Failed to save subject',
        'error'
      );
    }
  };

  const handleMove = async (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= subjects.length) return;

    const copy = [...subjects];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);

    setIsReordering(true);
    const res = await subjectService.reorderSubjects(copy);
    setIsReordering(false);
    if (res.success) {
      onNotify(
        lang === 'ar' ? 'تم تحديث ترتيب عرض المواد بنجاح.' : 'Subject display order updated.',
        'success'
      );
    }
  };

  const promptSingleDelete = (subj: SubjectItem) => {
    const conflicts = subjectService.findScheduleConflicts([subj], sessions);
    setSingleConflicts(conflicts);
    setDeletingSubject(subj);
  };

  const handleConfirmSingleDelete = async () => {
    if (!deletingSubject) return;
    setIsDeletingSingle(true);
    const res = await subjectService.deleteSubject(deletingSubject.id);
    setIsDeletingSingle(false);
    setDeletingSubject(null);

    if (res.success) {
      onNotify(
        singleConflicts.length > 0
          ? lang === 'ar'
            ? `تم حذف المادة بنجاح. تنبيه: بقيت ${singleConflicts.length} حصة مرتبطة بها في الجداول دون مساس بسجلات الطلاب أو الحضور.`
            : `Subject removed. Note: ${singleConflicts.length} linked schedule session(s) and all attendance records were safely preserved.`
          : lang === 'ar'
          ? 'تم حذف المادة بنجاح من الموقع.'
          : 'Subject removed from the website.',
        'success'
      );
    } else {
      onNotify(
        lang === 'ar' ? 'تعذر حذف المادة.' : res.error || 'Failed to delete subject',
        'error'
      );
    }
  };

  const promptRemoveAll = () => {
    const conflicts = subjectService.findScheduleConflicts(subjects, sessions);
    setRemoveAllConflicts(conflicts);
    setRemoveAllModalOpen(true);
  };

  const handleConfirmRemoveAll = async () => {
    setIsRemovingAll(true);
    const res = await subjectService.removeAllSubjects();
    setIsRemovingAll(false);
    setRemoveAllModalOpen(false);

    if (res.success) {
      onNotify(
        lang === 'ar'
          ? `تم مسح جميع المواد (${res.deletedCount}) بنجاح مع الحفاظ الكامل على حسابات الطلاب وسجلات الحضور والجداول.`
          : `Removed all ${res.deletedCount} subject(s). Student accounts, attendance records, and schedules remain intact.`,
        'success'
      );
    } else {
      onNotify(
        lang === 'ar' ? 'تعذر حذف جميع المواد.' : res.error || 'Failed to remove all subjects',
        'error'
      );
    }
  };

  const openReplaceAllModal = () => {
    const conflicts = subjectService.findScheduleConflicts(subjects, sessions);
    setReplaceConflicts(conflicts);
    setConfirmReplaceChecked(false);
    setReplaceDrafts([
      {
        tempId: `rep_${Date.now()}_0`,
        name: '',
        nameEn: '',
        description: '',
        instructor: '',
        lab: '',
        color: 'cyan',
        icon: 'book',
      },
    ]);
    setReplaceModalOpen(true);
  };

  const addReplaceRow = () => {
    setReplaceDrafts((prev) => [
      ...prev,
      {
        tempId: `rep_${Date.now()}_${prev.length}`,
        name: '',
        nameEn: '',
        description: '',
        instructor: '',
        lab: '',
        color: GROUP_COLOR_ORDER[prev.length % GROUP_COLOR_ORDER.length],
        icon: 'book',
      },
    ]);
  };

  const updateReplaceRow = (
    tempId: string,
    field: keyof BulkSubjectDraft,
    value: string
  ) => {
    setReplaceDrafts((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
    );
  };

  const removeReplaceRow = (tempId: string) => {
    setReplaceDrafts((prev) => (prev.length > 1 ? prev.filter((r) => r.tempId !== tempId) : prev));
  };

  const handleConfirmReplaceAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmReplaceChecked) return;
    const valid = replaceDrafts.filter((r) => r.name.trim().length > 0);
    if (valid.length === 0) return;

    setIsReplacingAll(true);
    const res = await subjectService.replaceAllSubjects(
      valid.map((r) => ({
        name: r.name,
        nameEn: r.nameEn,
        description: r.description,
        instructor: r.instructor,
        lab: r.lab,
        color: r.color,
        icon: r.icon,
      }))
    );
    setIsReplacingAll(false);

    if (res.success) {
      setReplaceModalOpen(false);
      onNotify(
        lang === 'ar'
          ? `تم استبدال قائمة المواد بالكامل بنجاح (${res.savedCount} مواد جديدة).`
          : `Entire subjects list replaced with ${res.savedCount} new subject(s).`,
        'success'
      );
    } else {
      onNotify(
        lang === 'ar' ? 'تعذر استبدال قائمة المواد.' : res.error || 'Failed to replace subjects list',
        'error'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Bulk Actions Bar */}
      <div className="bg-[#080d22]/90 border border-cyan-900/40 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-400">
            <BookOpen className="w-4 h-4" />
            <span>{t.subjManagerTitle}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {t.subjManagerSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-cyan-950/40"
          >
            <Plus className="w-4 h-4" />
            <span>{t.subjAddBtn}</span>
          </button>

          <button
            type="button"
            onClick={openReplaceAllModal}
            className="px-3.5 py-2.5 rounded-xl bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.subjReplaceAllBtn}</span>
          </button>

          {subjects.length > 0 && (
            <button
              type="button"
              onClick={promptRemoveAll}
              className="px-3.5 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.subjRemoveAllBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Data Protection Assurance Banner */}
      <div className="bg-[#080d22] border border-slate-800 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-300">
        <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {lang === 'ar'
            ? 'حماية البيانات: تعديل أو حذف المواد لا يمس حسابات الطلاب أو سجلات الحضور أو الدرجات/النقاط التاريخية أبداً، ويتم تنبيهك تلقائياً في حال وجود تعارض مع جداول حالية.'
            : 'Data Protection: Modifying or removing subjects never deletes student accounts, historical attendance logs, grades, or points. Any linked schedule conflicts are flagged for review.'}
        </p>
      </div>

      {/* Live Ordered Subjects Grid */}
      {subjects.length === 0 ? (
        <div className="bg-[#080d22]/90 border border-dashed border-slate-800 rounded-2xl p-12 text-center space-y-4">
          <Layers className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">
              {lang === 'ar' ? 'لا توجد مواد رئيسية منشورة حالياً' : 'No Main Subjects Currently Configured'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {lang === 'ar'
                ? 'تم مسح قائمة المواد أو لم يتم إضافة مواد بعد. لن تظهر أي مواد ثابتة على الموقع حتى تضيف موادك الجديدة هنا.'
                : 'Your subjects list is currently empty. Add new subjects or use Replace List to publish subjects to the website.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.subjAddBtn}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {subjects.map((subj, idx) => {
            const theme = getGroupThemeClasses(subj.color);
            const IconComp = getSubjectIcon(subj.icon);
            const linkedCount = subjectService.findScheduleConflicts([subj], sessions).length;

            return (
              <div
                key={subj.id}
                className={`bg-[#080d22]/90 border ${theme.cardBorder} rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xl ${theme.cardGlow}`}
              >
                <div className="space-y-3">
                  {/* Top Bar: Order + Icon + Actions */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded bg-[#050814] border border-slate-700 text-slate-300">
                        #{idx + 1}
                      </span>
                      <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${theme.badge}`}>
                        <IconComp className="w-4 h-4" />
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isReordering || idx === 0}
                        onClick={() => handleMove(idx, 'up')}
                        className="p-1.5 rounded-lg bg-[#050814] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                        title={lang === 'ar' ? 'تقديم للأعلى' : 'Move Up'}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isReordering || idx === subjects.length - 1}
                        onClick={() => handleMove(idx, 'down')}
                        className="p-1.5 rounded-lg bg-[#050814] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                        title={lang === 'ar' ? 'تأخير للأسفل' : 'Move Down'}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(subj)}
                        className="p-1.5 rounded-lg bg-[#050814] border border-slate-800 text-amber-400 hover:bg-slate-800 cursor-pointer"
                        title={lang === 'ar' ? 'تعديل' : 'Edit'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => promptSingleDelete(subj)}
                        className="p-1.5 rounded-lg bg-[#050814] border border-slate-800 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                        title={lang === 'ar' ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Subject Title & Description */}
                  <div>
                    <h3 className="text-base font-bold text-white leading-snug">
                      {localizeSubjectTitle(subj, lang)}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed mt-2 line-clamp-3">
                      {localizeSubjectDescription(subj, lang) ||
                        (lang === 'ar' ? 'بدون وصف إضافي' : 'No description')}
                    </p>
                  </div>

                  {/* Optional Instructor & Lab */}
                  {(localizeInstructorName(subj.instructor, lang) || (subj.lab && enforceStrictScript(subj.lab, lang))) && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs">
                      {localizeInstructorName(subj.instructor, lang) && (
                        <div className="flex items-center gap-1.5 text-slate-300">
                          <User className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="truncate">{localizeInstructorName(subj.instructor, lang)}</span>
                        </div>
                      )}
                      {subj.lab && enforceStrictScript(subj.lab, lang) && (
                        <div className="flex items-center gap-1.5 text-slate-400">
                          <MapPin className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span className="truncate">{enforceStrictScript(subj.lab, lang)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Linked Schedule Status Footer */}
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-800/70 text-slate-400">
                  <span>
                    {linkedCount > 0
                      ? lang === 'ar'
                        ? `مرتبط بـ ${linkedCount} حصص في الجدول`
                        : `Linked to ${linkedCount} schedule session(s)`
                      : lang === 'ar'
                      ? 'غير مرتبط بجدول حالياً'
                      : 'No schedule links'}
                  </span>
                  {subj.tools && subj.tools.length > 0 && (
                    <span className="font-mono text-cyan-400">
                      {subj.tools.length} {lang === 'ar' ? 'أدوات' : 'tools'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Subject Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-[#090f28] border border-cyan-500/30 rounded-2xl w-full max-w-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingSubject
                  ? lang === 'ar'
                    ? 'تعديل بيانات المادة الرئيسية'
                    : 'Edit Main Subject'
                  : t.subjAddBtn}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'اسم المادة *' : 'Subject Name (Primary) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: الذكاء الاصطناعي والروبوت' : 'e.g. AI & Robotics'}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'الاسم بالإنجليزية (اختياري)' : 'English Name (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={formNameEn}
                    onChange={(e) => setFormNameEn(e.target.value)}
                    placeholder={lang === 'ar' ? 'اسم المادة باللغة الإنجليزية' : 'e.g. AI & Robotics'}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'وصف المادة *' : 'Description *'}
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder={lang === 'ar' ? 'شرح مختصر لأهداف ومحتوى المادة...' : 'Summary of topics and goals...'}
                    className="w-full px-3.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'الوصف بالإنجليزية (اختياري)' : 'English Description (Optional)'}
                  </label>
                  <textarea
                    rows={3}
                    value={formDescriptionEn}
                    onChange={(e) => setFormDescriptionEn(e.target.value)}
                    placeholder={lang === 'ar' ? 'الوصف باللغة الإنجليزية (اختياري)...' : 'Optional English description...'}
                    className="w-full px-3.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'اسم المدرب / المعلم (اختياري)' : 'Assigned Instructor (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={formInstructor}
                    onChange={(e) => setFormInstructor(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: م. أحمد طارق' : 'e.g. Eng. Ahmed Tarek'}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'القاعة / المعمل (اختياري)' : 'Lab / Location (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={formLab}
                    onChange={(e) => setFormLab(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: معمل الحاسب 2' : 'e.g. Computer Lab 2'}
                    className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'المهارات المكتسبة (سطر لكل مهارة)' : 'Skills Covered (one per line)'}
                  </label>
                  <textarea
                    rows={3}
                    value={formSkillsText}
                    onChange={(e) => setFormSkillsText(e.target.value)}
                    placeholder={lang === 'ar' ? 'التفكير المنطقي\nبناء المشاريع' : 'Problem Solving\nHands-on Projects'}
                    className="w-full px-3.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'الأدوات والبرمجيات (مفصولة بفاصلة)' : 'Tools / Software (comma separated)'}
                  </label>
                    <textarea
                    rows={3}
                    value={formToolsText}
                    onChange={(e) => setFormToolsText(e.target.value)}
                    placeholder={lang === 'ar' ? 'بايثون، سكراتش، أردوينو' : 'Python, Scratch, Arduino'}
                    className="w-full px-3.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'اللون المميز' : 'Accent Color'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {GROUP_COLOR_ORDER.map((clr) => {
                    const tokens = getGroupThemeClasses(clr);
                    return (
                      <button
                        key={clr}
                        type="button"
                        onClick={() => setFormColor(clr)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer flex items-center gap-1.5 ${
                          formColor === clr
                            ? `${tokens.badge} ring-2 ring-white/30`
                            : 'bg-[#050814] border-slate-800 text-slate-400'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${tokens.dot}`} />
                        <span>{localizeColorName(clr, lang)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'أيقونة المادة' : 'Subject Icon'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_ICON_OPTIONS.map(({ id, labelAr, labelEn, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFormIcon(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                        formIcon === id
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-[#050814] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? labelAr : labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{t.saveChanges}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single Subject Delete Confirmation Modal (with Schedule Conflict Warning) */}
      {deletingSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0b0d1e] border border-rose-500/40 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {lang === 'ar' ? 'تأكيد حذف المادة' : 'Confirm Subject Removal'}
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  {lang === 'ar'
                    ? `هل تريد حذف المادة "${localizeSubjectTitle(deletingSubject, lang)}" من الموقع؟`
                    : `Remove "${localizeSubjectTitle(deletingSubject, lang)}" from the website?`}
                </p>
              </div>
            </div>

            {singleConflicts.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `تنبيه تعارض جداول (${singleConflicts.length} حصص مرتبطة):`
                      : `Schedule Conflict Notice (${singleConflicts.length} linked sessions):`}
                  </span>
                </div>
                <ul className="space-y-1 text-[11px] text-amber-200/90 max-h-28 overflow-y-auto">
                  {singleConflicts.map((c) => (
                    <li key={c.sessionId} className="font-mono">
                      • {getGroupDisplayName(c.groupId, [], lang)}: {localizeScheduleSubject(c.subject, lang)} ({localizeScheduleDay(c.day, lang)} {formatTimeRange(c.startTime, c.endTime, lang)})
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-amber-300/80 pt-1">
                  {lang === 'ar'
                    ? 'ستبقى الحصص الحالية وسجلات الحضور والطلاب محفوظة بأمان دون حذف.'
                    : 'Existing schedule sessions, attendance logs, and student records will remain intact.'}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingSubject(null)}
                disabled={isDeletingSingle}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmSingleDelete}
                disabled={isDeletingSingle}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isDeletingSingle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{lang === 'ar' ? 'نعم، حذف المادة' : 'Confirm Remove'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove All Subjects Confirmation Modal */}
      {removeAllModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0b0d1e] border-2 border-rose-500/50 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {lang === 'ar' ? 'تأكيد مسح جميع المواد الرئيسية' : 'Confirm Removing All Subjects'}
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {lang === 'ar'
                    ? `سيتم حذف جميع المواد الـ (${subjects.length}) من الصفحة الرئيسية وصفحة المواد. لن يتم حذف حسابات الطلاب أو سجلات الحضور أو الدرجات/النقاط.`
                    : `This will remove all ${subjects.length} subject(s) from the website. Student accounts, attendance records, grades, and points will NOT be deleted.`}
                </p>
              </div>
            </div>

            {removeAllConflicts.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `يوجد ${removeAllConflicts.length} حصة في الجداول الحالية مرتبطة بهذه المواد`
                      : `${removeAllConflicts.length} existing schedule session(s) reference these subjects`}
                  </span>
                </div>
                <p className="text-[11px] text-amber-200/80">
                  {lang === 'ar'
                    ? 'سيتم الاحتفاظ بالجداول الحالية وسجلات الحضور دون مساس حتى تقوم بتحديثها يدوياً.'
                    : 'Your existing schedules and attendance history are preserved safely until you update them.'}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setRemoveAllModalOpen(false)}
                disabled={isRemovingAll}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveAll}
                disabled={isRemovingAll}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isRemovingAll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{lang === 'ar' ? 'تأكيد مسح جميع المواد' : 'Remove All Subjects'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Replace Entire Subjects List Modal */}
      {replaceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#090f28] border border-amber-500/40 rounded-2xl w-full max-w-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{t.subjReplaceAllBtn}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {lang === 'ar'
                    ? 'أدخل القائمة الجديدة بالكامل لاستبدال المواد الحالية دون التأثير على الطلاب أو سجلات الحضور.'
                    : 'Build the new list to replace all current subjects without touching students or attendance history.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplaceModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {replaceConflicts.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {lang === 'ar'
                    ? `تنبيه: توجد ${replaceConflicts.length} حصة في الجداول الحالية مرتبطة بالمواد القديمة؛ ستظل الجداول وسجلات الحضور محفوظة بأمان.`
                    : `Notice: ${replaceConflicts.length} existing schedule session(s) reference current subjects. Schedules and historical attendance will stay preserved.`}
                </span>
              </div>
            )}

            <form onSubmit={handleConfirmReplaceAll} className="space-y-4">
              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {replaceDrafts.map((row, index) => (
                  <div
                    key={row.tempId}
                    className="p-3.5 rounded-xl bg-[#050814] border border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-bold text-cyan-400">
                        #{index + 1}
                      </span>
                      {replaceDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeReplaceRow(row.tempId)}
                          className="text-rose-400 hover:text-rose-300 text-xs cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={row.name}
                        onChange={(e) => updateReplaceRow(row.tempId, 'name', e.target.value)}
                        placeholder={lang === 'ar' ? 'اسم المادة *' : 'Subject Name *'}
                        className="px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={row.instructor}
                        onChange={(e) => updateReplaceRow(row.tempId, 'instructor', e.target.value)}
                        placeholder={lang === 'ar' ? 'المدرب (اختياري)' : 'Instructor (Optional)'}
                        className="px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={row.lab}
                        onChange={(e) => updateReplaceRow(row.tempId, 'lab', e.target.value)}
                        placeholder={lang === 'ar' ? 'القاعة / المعمل' : 'Lab / Room'}
                        className="px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <input
                      type="text"
                      value={row.description}
                      onChange={(e) => updateReplaceRow(row.tempId, 'description', e.target.value)}
                      placeholder={lang === 'ar' ? 'وصف مختصر للمادة...' : 'Short subject description...'}
                      className="w-full px-3 py-2 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addReplaceRow}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة مادة أخرى للقائمة' : 'Add Another Subject Row'}</span>
              </button>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmReplaceChecked}
                  onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <span>
                  {lang === 'ar'
                    ? 'أؤكد استبدال قائمة المواد الحالية بالكامل بهذه القائمة الجديدة.'
                    : 'I explicitly confirm replacing the entire existing subjects list with this new list.'}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReplaceModalOpen(false)}
                  disabled={isReplacingAll}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isReplacingAll || !confirmReplaceChecked}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {isReplacingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{lang === 'ar' ? 'اعتماد واستبدال القائمة' : 'Confirm & Replace List'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
