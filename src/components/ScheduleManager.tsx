import React, { useEffect, useMemo, useState } from 'react';
import {
  ExtractedScheduleEntryDraft,
  ExtractedScheduleResponse,
  GroupColorTheme,
  Language,
  ScheduleEntry,
  ScheduleGroup,
  SubjectItem,
} from '../types';
import { translations } from '../translations';
import { scheduleService } from '../services/scheduleService';
import { securityService } from '../services/securityService';
import { subjectService } from '../services/subjectService';
import { feedbackService } from '../services/feedbackService';
import { InstructorProfile } from '../types';
import {
  GROUP_COLOR_ORDER,
  getGroupDisplayName,
  getGroupThemeClasses,
} from '../utils/groupTheme';
import { formatTimeRange } from '../utils/timeFormat';
import {
  localizeColorName,
  localizeGroupDescription,
  localizeGroupLetter,
  localizeInstructorName,
  localizeScheduleDay,
  localizeScheduleSubject,
  localizeSessionNotes,
} from '../utils/strictLocalization';
import {
  Plus,
  Minus,
  Edit3,
  Trash2,
  Calendar,
  Clock,
  User,
  FileText,
  Sparkles,
  Upload,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Coffee,
  BookOpen,
  Layers,
  X,
  Save,
  Image as ImageIcon,
  ShieldAlert,
} from 'lucide-react';

interface ScheduleManagerProps {
  lang: Language;
  groups: ScheduleGroup[];
  sessions: ScheduleEntry[];
  onNotify: (msg: string) => void;
}

export const ScheduleManager: React.FC<ScheduleManagerProps> = ({
  lang,
  groups,
  sessions,
  onNotify,
}) => {
  const t = translations[lang];

  const [managedSubjects, setManagedSubjects] = useState<SubjectItem[]>(() =>
    subjectService.getCachedSubjects()
  );
  const [instructors, setInstructors] = useState<InstructorProfile[]>([]);

  useEffect(() => {
    void feedbackService.fetchInstructors().then(setInstructors);
    return subjectService.subscribeToSubjects((live) => {
      setManagedSubjects(live);
    });
  }, []);

  // Selected group tab
  const [activeGroupId, setActiveGroupId] = useState<string>(() => groups[0]?.id || 'A');

  // Ensure activeGroupId stays valid if groups change
  const effectiveGroupId = useMemo(() => {
    if (groups.some((g) => g.id === activeGroupId)) return activeGroupId;
    return groups[0]?.id || 'A';
  }, [groups, activeGroupId]);

  // Group Count Control
  const [targetGroupCount, setTargetGroupCount] = useState<number>(groups.length || 3);
  const [isUpdatingCount, setIsUpdatingCount] = useState(false);

  // Add/Edit Group Modal
  const [groupModalMode, setGroupModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupFormName, setGroupFormName] = useState('');
  const [groupFormColor, setGroupFormColor] = useState<GroupColorTheme>('cyan');
  const [groupFormDesc, setGroupFormDesc] = useState('');
  const [isSavingGroup, setIsSavingGroup] = useState(false);

  // Add/Edit Session Modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessGroupId, setSessGroupId] = useState<string>(effectiveGroupId);
  const [sessSubject, setSessSubject] = useState('');
  const [sessInstructor, setSessInstructor] = useState('');
  const [sessDay, setSessDay] = useState('techvibe');
  const [sessSessionDate, setSessSessionDate] = useState('');
  const [sessStart, setSessStart] = useState('09:00');
  const [sessEnd, setSessEnd] = useState('10:00');
  const [sessCloseTime, setSessCloseTime] = useState('');
  const [sessNotes, setSessNotes] = useState('');
  const [sessIsBreak, setSessIsBreak] = useState(false);
  const [duplicateToAllGroups, setDuplicateToAllGroups] = useState(false);
  const [isSavingSession, setIsSavingSession] = useState(false);

  // AI Image Upload & Editable Preview State
  const [selectedImageDataUrl, setSelectedImageDataUrl] = useState<string | null>(null);
  const [selectedImageMime, setSelectedImageMime] = useState<string>('image/png');
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractWarnings, setExtractWarnings] = useState<string[]>([]);
  const [importDrafts, setImportDrafts] = useState<ExtractedScheduleEntryDraft[] | null>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [isApplyingImport, setIsApplyingImport] = useState(false);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === effectiveGroupId) || groups[0],
    [groups, effectiveGroupId]
  );

  const activeGroupSessions = useMemo(() => {
    const isPrimaryDay = (d: string) => d === 'techvibe' || d === 'يوم الشرح التقني';
    return sessions
      .filter((s) => s.groupId === effectiveGroupId)
      .sort((a, b) => {
        if (isPrimaryDay(a.day) && !isPrimaryDay(b.day)) return -1;
        if (isPrimaryDay(b.day) && !isPrimaryDay(a.day)) return 1;
        if (a.day !== b.day) return a.day.localeCompare(b.day);
        if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
        return (a.order || 0) - (b.order || 0);
      });
  }, [sessions, effectiveGroupId]);

  const handleApplyGroupCount = async (nextCount: number) => {
    const clamped = Math.max(1, Math.min(26, nextCount));
    setTargetGroupCount(clamped);

    if (clamped < groups.length) {
      const removedCount = groups.length - clamped;
      const msg =
        lang === 'ar'
          ? `سيؤدي تقليل عدد المجموعات إلى حذف آخر ${removedCount} مجموعة وجداولها. هل تريد المتابعة؟`
          : `Reducing group count will remove the last ${removedCount} group(s) and their sessions. Continue?`;
      if (!window.confirm(msg)) {
        setTargetGroupCount(groups.length);
        return;
      }
    }

    setIsUpdatingCount(true);
    const res = await scheduleService.setGroupCount(clamped);
    setIsUpdatingCount(false);

    if (res.success) {
      onNotify(
        lang === 'ar'
          ? `تم تحديث عدد المجموعات إلى ${clamped} بنجاح.`
          : `Active groups updated to ${clamped}.`
      );
    } else {
      onNotify(res.error || 'Failed to update group count.');
    }
  };

  const openCreateGroupModal = () => {
    setGroupModalMode('create');
    setEditingGroupId(null);
    setGroupFormName('');
    setGroupFormColor(GROUP_COLOR_ORDER[groups.length % GROUP_COLOR_ORDER.length]);
    setGroupFormDesc('');
  };

  const openEditGroupModal = (grp: ScheduleGroup) => {
    setGroupModalMode('edit');
    setEditingGroupId(grp.id);
    setGroupFormName(grp.name);
    setGroupFormColor(grp.color);
    setGroupFormDesc(grp.description || '');
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGroup(true);

    if (groupModalMode === 'create') {
      const created = await scheduleService.addGroup(groupFormName, groupFormColor, groupFormDesc);
      setActiveGroupId(created.id);
      setTargetGroupCount(groups.length + 1);
      onNotify(
        lang === 'ar'
          ? `تمت إضافة المجموعة "${created.name}" بنجاح.`
          : `Group "${created.name}" created successfully.`
      );
    } else if (groupModalMode === 'edit' && editingGroupId) {
      const res = await scheduleService.updateGroup(editingGroupId, {
        name: groupFormName,
        color: groupFormColor,
        description: groupFormDesc,
      });
      if (res.success) {
        onNotify(
          lang === 'ar'
            ? `تم تحديث إعدادات المجموعة بنجاح.`
            : `Group updated successfully.`
        );
      }
    }

    setIsSavingGroup(false);
    setGroupModalMode(null);
  };

  const handleDeleteGroup = async (grp: ScheduleGroup) => {
    if (groups.length <= 1) {
      onNotify(
        lang === 'ar'
          ? 'يجب الاحتفاظ بمجموعة واحدة على الأقل.'
          : 'At least one group must remain active.'
      );
      return;
    }
    const ok = window.confirm(
      lang === 'ar'
        ? `هل أنت متأكد من حذف المجموعة "${grp.name}" وجميع الحصص الخاصة بها؟`
        : `Delete group "${grp.name}" and all of its scheduled sessions?`
    );
    if (!ok) return;

    const res = await scheduleService.deleteGroup(grp.id);
    if (res.success) {
      setTargetGroupCount(Math.max(1, groups.length - 1));
      onNotify(
        lang === 'ar' ? `تم حذف المجموعة "${grp.name}".` : `Group "${grp.name}" deleted.`
      );
    } else if (res.error) {
      onNotify(res.error);
    }
  };

  const openAddSessionModal = (presetGroupId?: string) => {
    setEditingSessionId(null);
    setSessGroupId(presetGroupId || effectiveGroupId);
    setSessSubject('');
    setSessInstructor('');
    setSessDay('techvibe');
    setSessSessionDate('');
    setSessStart('09:00');
    setSessEnd('10:00');
    setSessCloseTime('');
    setSessNotes('');
    setSessIsBreak(false);
    setDuplicateToAllGroups(false);
    setSessionModalOpen(true);
  };

  const openEditSessionModal = (entry: ScheduleEntry) => {
    setEditingSessionId(entry.id);
    setSessGroupId(entry.groupId);
    setSessSubject(entry.subject);
    setSessInstructor(entry.instructor || '');
    setSessDay(entry.day);
    setSessSessionDate(entry.sessionDate || '');
    setSessStart(entry.startTime);
    setSessEnd(entry.endTime);
    setSessCloseTime(entry.closeTime || '');
    setSessNotes(entry.notes || '');
    setSessIsBreak(Boolean(entry.isBreak));
    setDuplicateToAllGroups(false);
    setSessionModalOpen(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessSubject.trim() || !sessDay.trim() || !sessStart.trim() || !sessEnd.trim()) return;

    setIsSavingSession(true);

    if (editingSessionId) {
      const res = await scheduleService.saveSession({
        id: editingSessionId,
        groupId: sessGroupId,
        subject: sessSubject,
        instructor: sessInstructor,
        day: sessDay,
        sessionDate: sessSessionDate.trim() || undefined,
        startTime: sessStart,
        endTime: sessEnd,
        closeTime: sessCloseTime.trim() || undefined,
        notes: sessNotes,
        isBreak: sessIsBreak,
      });
      setIsSavingSession(false);
      if (res.success) {
        setSessionModalOpen(false);
        onNotify(lang === 'ar' ? 'تم تحديث الحصة في الجدول بنجاح.' : 'Session updated successfully.');
      } else {
        onNotify(res.error || 'Failed to update session');
      }
      return;
    }

    const targetIds = duplicateToAllGroups ? groups.map((g) => g.id) : [sessGroupId];
    for (const gid of targetIds) {
      await scheduleService.saveSession({
        groupId: gid,
        subject: sessSubject,
        instructor: sessInstructor,
        day: sessDay,
        sessionDate: sessSessionDate.trim() || undefined,
        startTime: sessStart,
        endTime: sessEnd,
        closeTime: sessCloseTime.trim() || undefined,
        notes: sessNotes,
        isBreak: sessIsBreak,
      });
    }

    setIsSavingSession(false);
    setSessionModalOpen(false);
    onNotify(
      lang === 'ar'
        ? `تمت إضافة الحصة إلى ${targetIds.length} مجموعة بنجاح.`
        : `Session added to ${targetIds.length} group(s).`
    );
  };

  const handleDeleteSession = async (entry: ScheduleEntry) => {
    const ok = window.confirm(
      lang === 'ar'
        ? `حذف "${entry.subject}" من الجدول؟`
        : `Delete "${entry.subject}" from the schedule?`
    );
    if (!ok) return;

    const res = await scheduleService.deleteSession(entry.id);
    if (res.success) {
      onNotify(lang === 'ar' ? 'تم حذف الحصة بنجاح.' : 'Session deleted.');
    }
  };

  // AI Image Upload Handlers
  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setExtractError(null);
    if (!file) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setExtractError(
        lang === 'ar'
          ? 'يرجى اختيار صورة بصيغة PNG أو JPG أو WebP فقط.'
          : 'Please select a valid PNG, JPG, or WebP image.'
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setExtractError(
        lang === 'ar'
          ? 'حجم الصورة يتجاوز الحد المسموح (10 ميجابايت).'
          : 'Image size must be under 10MB.'
      );
      return;
    }

    setSelectedFileName(file.name);
    setSelectedImageMime(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExtractFromImage = async () => {
    if (!selectedImageDataUrl) return;
    setIsExtracting(true);
    setExtractError(null);
    setExtractWarnings([]);

    try {
      const adminToken = await securityService.getAdminAuthToken();
      const response = await fetch('/api/schedule/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({
          imageBase64: selectedImageDataUrl,
          mimeType: selectedImageMime,
          existingGroupNames: groups.map((g) => g.name),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Extraction failed');
      }

      const extracted = data as ExtractedScheduleResponse;
      const drafts: ExtractedScheduleEntryDraft[] = (extracted.entries || []).map((item, idx) => ({
        tempId: `draft_${Date.now()}_${idx}`,
        groupName: item.groupName || groups[0]?.name || 'A',
        subject: item.subject || '',
        instructor: item.instructor || '',
        day: item.day || (lang === 'ar' ? 'اليوم الأول / Day 1' : 'Day 1'),
        startTime: item.startTime || '09:00',
        endTime: item.endTime || '10:00',
        notes: item.notes || '',
        isBreak: Boolean(item.isBreak),
      }));

      setImportDrafts(drafts);
      setExtractWarnings(extracted.warnings || []);
      setImportMode('append');
      setConfirmReplaceChecked(false);
    } catch (err: any) {
      setExtractError(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر تحليل الصورة. يرجى التأكد من وضوح الجدول والمحاولة مجدداً.'
            : 'Failed to analyze timetable image. Please try a clearer image.')
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const updateDraftField = (
    tempId: string,
    field: keyof ExtractedScheduleEntryDraft,
    value: string | boolean
  ) => {
    setImportDrafts((prev) =>
      prev
        ? prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
        : null
    );
  };

  const removeDraftRow = (tempId: string) => {
    setImportDrafts((prev) => (prev ? prev.filter((r) => r.tempId !== tempId) : null));
  };

  const addEmptyDraftRow = () => {
    const newRow: ExtractedScheduleEntryDraft = {
      tempId: `draft_${Date.now()}_new`,
      groupName: groups[0]?.name || 'A',
      subject: '',
      instructor: '',
      day: lang === 'ar' ? 'اليوم الأول / Day 1' : 'Day 1',
      startTime: '09:00',
      endTime: '10:00',
      notes: '',
      isBreak: false,
    };
    setImportDrafts((prev) => (prev ? [...prev, newRow] : [newRow]));
  };

  const handleApplyImport = async () => {
    if (!importDrafts || importDrafts.length === 0) return;
    if (importMode === 'replace' && !confirmReplaceChecked) return;

    setIsApplyingImport(true);
    const res = await scheduleService.applyImportedSchedule(importDrafts, importMode);
    setIsApplyingImport(false);

    if (res.success) {
      setImportDrafts(null);
      setSelectedImageDataUrl(null);
      setSelectedFileName('');
      setConfirmReplaceChecked(false);
      onNotify(
        lang === 'ar'
          ? `تم حفظ ${res.savedEntries} حصة بنجاح (${res.createdGroups} مجموعة جديدة تم إنشاؤها).`
          : `Saved ${res.savedEntries} schedule entries (${res.createdGroups} new group(s) created).`
      );
    } else {
      setExtractError(res.error || 'Failed to save imported schedule');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-[#080d22]/90 border border-cyan-900/40 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-cyan-400">
            <Layers className="w-4 h-4" />
            <span>{t.schedManagerTitle}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {t.schedManagerSubtitle}
          </p>
        </div>

        {/* Dynamic Group Count Control */}
        <div className="flex flex-wrap items-center gap-3 bg-[#050814] border border-slate-800 rounded-xl p-3 shrink-0">
          <span className="text-xs font-semibold text-slate-300">{t.schedGroupCountLabel}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isUpdatingCount || groups.length <= 1}
              onClick={() => handleApplyGroupCount(groups.length - 1)}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer transition-colors"
              title={lang === 'ar' ? 'تقليل المجموعات' : 'Decrease groups'}
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              type="number"
              min={1}
              max={26}
              value={targetGroupCount}
              onChange={(e) => setTargetGroupCount(Number(e.target.value) || 1)}
              className="w-14 text-center py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-sm font-mono font-bold text-cyan-300 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              disabled={isUpdatingCount || groups.length >= 26}
              onClick={() => handleApplyGroupCount(groups.length + 1)}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer transition-colors"
              title={lang === 'ar' ? 'زيادة المجموعات' : 'Increase groups'}
            >
              <Plus className="w-4 h-4" />
            </button>
            {targetGroupCount !== groups.length && (
              <button
                type="button"
                disabled={isUpdatingCount}
                onClick={() => handleApplyGroupCount(targetGroupCount)}
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {isUpdatingCount ? '...' : lang === 'ar' ? 'تطبيق' : 'Apply'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openCreateGroupModal}
            className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-cyan-950/50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.schedAddGroupBtn}</span>
          </button>
        </div>
      </div>

      {/* Group Tabs + Group Settings Cards */}
      <div className="bg-[#080d22]/90 border border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {groups.map((grp) => {
              const theme = getGroupThemeClasses(grp.color, groups);
              const isSelected = grp.id === effectiveGroupId;
              const count = sessions.filter((s) => s.groupId === grp.id).length;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setActiveGroupId(grp.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                    isSelected
                      ? `${theme.badge} shadow-lg`
                      : 'bg-[#050814] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                  <span>{getGroupDisplayName(grp.id, groups, lang)}</span>
                  <span className="text-[10px] font-mono opacity-80 bg-black/30 px-1.5 py-0.5 rounded">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeGroup && (
              <>
                <button
                  type="button"
                  onClick={() => openEditGroupModal(activeGroup)}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                  <span>{lang === 'ar' ? 'تخصيص المجموعة' : 'Customize Group'}</span>
                </button>

                {groups.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteGroup(activeGroup)}
                    className="px-3 py-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title={lang === 'ar' ? 'حذف المجموعة' : 'Delete Group'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => openAddSessionModal(effectiveGroupId)}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950/40"
            >
              <Plus className="w-4 h-4" />
              <span>{t.schedAddSessionBtn}</span>
            </button>
          </div>
        </div>

        {/* Active Group Independent Schedule List */}
        {activeGroup && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className={`font-bold ${getGroupThemeClasses(activeGroup.color, groups).text}`}>
                  {getGroupDisplayName(activeGroup.id, groups, lang)}
                </span>
                {localizeGroupDescription(activeGroup.description, activeGroup.id, lang) && (
                  <>
                    <span>·</span>
                    <span>{localizeGroupDescription(activeGroup.description, activeGroup.id, lang)}</span>
                  </>
                )}
              </div>
              <span className="font-mono">
                {activeGroupSessions.length}{' '}
                {lang === 'ar' ? 'حصة مسجلة' : 'session(s) scheduled'}
              </span>
            </div>

            {activeGroupSessions.length === 0 ? (
              <div className="py-12 text-center bg-[#050814] border border-dashed border-slate-800 rounded-xl space-y-3">
                <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs sm:text-sm text-slate-400">
                  {lang === 'ar'
                    ? `لا توجد حصص مضافة حالياً للمجموعة ${localizeGroupLetter(activeGroup.name, lang)}. ابدأ بإضافة حصة يدوياً أو استخرجها من صورة.`
                    : `No sessions added for "${activeGroup.name}" yet. Add one manually or extract from a timetable image below.`}
                </p>
                <button
                  type="button"
                  onClick={() => openAddSessionModal(activeGroup.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.schedAddSessionBtn}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {activeGroupSessions.map((entry) => {
                  const theme = getGroupThemeClasses(activeGroup.color, groups);
                  const IconComp = entry.isBreak ? Coffee : BookOpen;
                  const dispSubj = localizeScheduleSubject(entry.subject, lang, entry.isBreak);
                  const dispInst = localizeInstructorName(entry.instructor, lang);
                  const dispNotes = localizeSessionNotes(entry.notes, lang);
                  const dispDay = localizeScheduleDay(entry.day, lang);

                  return (
                    <div
                      key={entry.id}
                      className={`rounded-xl p-4 border flex flex-col justify-between gap-3 ${
                        entry.isBreak
                          ? 'bg-cyan-950/20 border-dashed border-cyan-500/40'
                          : 'bg-[#050814] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                              entry.isBreak
                                ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400'
                                : `${theme.bgSoft} ${theme.cardBorder} ${theme.text}`
                            }`}
                          >
                            <IconComp className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-white truncate">
                                {dispSubj}
                              </h4>
                              {entry.isBreak && (
                                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                  {lang === 'ar' ? 'استراحة' : 'BREAK'}
                                </span>
                              )}
                            </div>
                            {dispInst && (
                              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                                <User className="w-3 h-3 text-slate-500 shrink-0" />
                                <span className="truncate">{dispInst}</span>
                              </div>
                            )}
                            {dispNotes && (
                              <div className="flex items-start gap-1.5 text-[11px] text-slate-400">
                                <FileText className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{dispNotes}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditSessionModal(entry)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-400 border border-slate-800 cursor-pointer"
                            title={lang === 'ar' ? 'تعديل' : 'Edit'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(entry)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 text-rose-400 border border-slate-800 cursor-pointer"
                            title={lang === 'ar' ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t border-slate-800/80">
                        <div className="flex items-center gap-2 text-slate-400 font-medium">
                          <span>{dispDay}</span>
                          {entry.sessionDate && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300" dir="ltr">
                              {entry.sessionDate}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-cyan-300 flex items-center gap-1" dir="ltr">
                            <Clock className="w-3 h-3" />
                            {formatTimeRange(entry.startTime, entry.endTime, lang)}
                          </span>
                          {entry.closeTime && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300" dir="ltr">
                              {lang === 'ar' ? `إغلاق ${entry.closeTime}` : `Close ${entry.closeTime}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* AI Timetable Image Upload & Editable Preview */}
      <div className="bg-[#080d22]/90 border border-purple-500/30 rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-black text-purple-300">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>{t.schedUploadImageBtn}</span>
            </div>
              <p className="text-xs text-slate-400 leading-relaxed">
              {lang === 'ar'
                ? 'ارفع صورة جدول دراسي أو ورش عمل وسنقوم باستخراج المجموعات والمواعيد وتحويلها إلى مسودة رقمية قابلة للتعديل قبل الحفظ.'
                : 'Upload a timetable image (PNG, JPG, WebP) to extract groups, subjects, instructors, days, and times into an editable preview before saving.'}
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-lg shadow-purple-950/50 shrink-0">
            <Upload className="w-4 h-4" />
            <span>{lang === 'ar' ? 'اختيار صورة جدول' : 'Choose Schedule Image'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelected}
              className="hidden"
            />
          </label>
        </div>

        {extractError && (
          <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{extractError}</span>
          </div>
        )}

        {selectedImageDataUrl && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-[#050814] border border-slate-800 rounded-xl p-4">
            <div className="lg:col-span-5">
              <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-black/40 max-h-64 flex items-center justify-center">
                <img
                  src={selectedImageDataUrl}
                  alt={lang === 'ar' ? 'معاينة صورة الجدول المرفوعة' : 'Uploaded timetable preview'}
                  className="max-h-64 w-auto object-contain"
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5 truncate">
                  <ImageIcon className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="truncate">{selectedFileName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedImageDataUrl(null);
                    setSelectedFileName('');
                    setImportDrafts(null);
                    setExtractError(null);
                  }}
                  className="text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                >
                  {lang === 'ar' ? 'إزالة' : 'Remove'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="text-xs text-slate-300 leading-relaxed space-y-2">
                <p className="font-semibold text-white">
                  {lang === 'ar'
                    ? 'الخطوة التالية: تحليل الصورة بالذكاء الاصطناعي'
                    : 'Next step: Extract timetable structure'}
                </p>
                <p className="text-slate-400">
                  {lang === 'ar'
                    ? 'لن يتم تعديل أو مسح جدولك الحالي تلقائياً. ستظهر لك معاينة رقمية لتعديل أي حقل قبل الحفظ.'
                    : 'Your existing schedule will NOT be overwritten automatically. You will review and edit every extracted item first.'}
                </p>
              </div>

              <button
                type="button"
                disabled={isExtracting}
                onClick={handleExtractFromImage}
                className="px-5 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-lg shadow-purple-950/50"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {lang === 'ar'
                        ? 'جاري قراءة وتحليل الجدول من الصورة...'
                        : 'Analyzing timetable image...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {lang === 'ar'
                        ? 'استخراج الجدول للمعاينة والتعديل'
                        : 'Extract Schedule to Editable Preview'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Editable Digital Preview */}
        {importDrafts && (
          <div className="space-y-4 bg-[#050814] border border-cyan-500/30 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-black text-cyan-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    {lang === 'ar'
                      ? `معاينة رقمية قابلة للتعديل (${importDrafts.length} حصة مستخرجة)`
                      : `Editable Digital Preview (${importDrafts.length} extracted entries)`}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {lang === 'ar'
                    ? 'راجع وعدّل أي حقل قبل الحفظ في قاعدة البيانات.'
                    : 'Review and correct any recognized fields before saving to Firestore.'}
                </p>
              </div>

              <button
                type="button"
                onClick={addEmptyDraftRow}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-cyan-300 border border-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة صف' : 'Add Row'}</span>
              </button>
            </div>

            {extractWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs space-y-1">
                {extractWarnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {importDrafts.map((row) => (
                <div
                  key={row.tempId}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-xl bg-[#080d22] border border-slate-800 items-center"
                >
                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      {lang === 'ar' ? 'المجموعة' : 'Group'}
                    </label>
                    <input
                      type="text"
                      value={row.groupName}
                      onChange={(e) => updateDraftField(row.tempId, 'groupName', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      {t.schedSubjectLabel}
                    </label>
                    <input
                      type="text"
                      value={row.subject}
                      onChange={(e) => updateDraftField(row.tempId, 'subject', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      {t.schedInstructorLabel}
                    </label>
                    <input
                      type="text"
                      value={row.instructor}
                      onChange={(e) => updateDraftField(row.tempId, 'instructor', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      {t.schedDayLabel}
                    </label>
                    <input
                      type="text"
                      value={row.day}
                      onChange={(e) => updateDraftField(row.tempId, 'day', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2 grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        {lang === 'ar' ? 'من' : 'Start'}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={row.startTime}
                        onChange={(e) => updateDraftField(row.tempId, 'startTime', e.target.value)}
                        className="w-full px-2 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-cyan-300 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        {lang === 'ar' ? 'إلى' : 'End'}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={row.endTime}
                        onChange={(e) => updateDraftField(row.tempId, 'endTime', e.target.value)}
                        className="w-full px-2 py-1.5 bg-[#050814] border border-slate-700 rounded-lg text-xs font-mono text-cyan-300 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-1 flex items-end justify-end gap-1 pt-3 md:pt-0">
                    <button
                      type="button"
                      onClick={() => updateDraftField(row.tempId, 'isBreak', !row.isBreak)}
                      className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                        row.isBreak
                          ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                          : 'bg-[#050814] border-slate-700 text-slate-500'
                      }`}
                      title={t.schedIsBreakLabel}
                    >
                      <Coffee className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraftRow(row.tempId)}
                      className="p-1.5 rounded-lg bg-[#050814] border border-slate-700 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                      title={lang === 'ar' ? 'حذف الصف' : 'Remove row'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="md:col-span-12">
                    <input
                      type="text"
                      value={row.notes || ''}
                      onChange={(e) => updateDraftField(row.tempId, 'notes', e.target.value)}
                      placeholder={t.schedNotesLabel}
                      className="w-full px-2.5 py-1 bg-[#050814] border border-slate-800 rounded-lg text-[11px] text-slate-300 placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Safe Save Mode Selection (Never Overwrite Without Confirmation) */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('append');
                    setConfirmReplaceChecked(false);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    importMode === 'append'
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#080d22] border-slate-800 text-slate-400'
                  }`}
                >
                  {lang === 'ar'
                    ? 'دمج وإضافة إلى الجدول الحالي (آمن)'
                    : 'Merge / Append to Existing Schedule (Safe)'}
                </button>

                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                    importMode === 'replace'
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : 'bg-[#080d22] border-slate-800 text-slate-400'
                  }`}
                >
                  {lang === 'ar'
                    ? 'استبدال الجدول الحالي بالكامل'
                    : 'Replace Entire Existing Schedule'}
                </button>
              </div>

              {importMode === 'replace' && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplaceChecked}
                    onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'أؤكد رغبتي في مسح الحصص الحالية واستبدالها بهذا الجدول المستخرج.'
                        : 'I explicitly confirm replacing all existing schedule sessions with this extracted schedule.'}
                    </span>
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportDrafts(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={
                    isApplyingImport ||
                    importDrafts.length === 0 ||
                    (importMode === 'replace' && !confirmReplaceChecked)
                  }
                  onClick={handleApplyImport}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  {isApplyingImport ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {lang === 'ar' ? 'حفظ الجدول المعتمد في قاعدة البيانات' : 'Save Approved Schedule'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create / Customize Group Modal */}
      {groupModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-[#090f28] border border-cyan-500/30 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {groupModalMode === 'create'
                  ? t.schedAddGroupBtn
                  : lang === 'ar'
                  ? 'تخصيص المجموعة'
                  : 'Customize Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalMode(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'اسم المجموعة (مثال: د، فريق الروبوت)' : 'Group Name (e.g. A, D, Robotics Track)'}
                </label>
                <input
                  type="text"
                  value={groupFormName}
                  onChange={(e) => setGroupFormName(e.target.value)}
                  placeholder={lang === 'ar' ? (groupModalMode === 'create' ? 'د' : 'أ') : (groupModalMode === 'create' ? 'D' : 'A')}
                  required={groupModalMode === 'edit'}
                  className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'لون المجموعة المميز' : 'Group Accent Color'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {GROUP_COLOR_ORDER.map((clr) => {
                    const tokens = getGroupThemeClasses(clr);
                    return (
                      <button
                        key={clr}
                        type="button"
                        onClick={() => setGroupFormColor(clr)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer flex items-center gap-1.5 ${
                          groupFormColor === clr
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
                  {lang === 'ar' ? 'وصف مختصر (اختياري)' : 'Short Description (Optional)'}
                </label>
                <input
                  type="text"
                  value={groupFormDesc}
                  onChange={(e) => setGroupFormDesc(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: مسار الذكاء الاصطناعي والبرمجة' : 'e.g. AI & Coding Track'}
                  className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGroupModalMode(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingGroup}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                >
                  {isSavingGroup ? '...' : t.saveChanges}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Session Modal */}
      {sessionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-[#090f28] border border-cyan-500/30 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingSessionId
                  ? lang === 'ar'
                    ? 'تعديل بيانات الحصة'
                    : 'Edit Schedule Session'
                  : t.schedAddSessionBtn}
              </h3>
              <button
                type="button"
                onClick={() => setSessionModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSession} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'المجموعة' : 'Group'}
                  </label>
                  <select
                    value={sessGroupId}
                    onChange={(e) => setSessGroupId(e.target.value)}
                    disabled={duplicateToAllGroups && !editingSessionId}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {getGroupDisplayName(g.id, groups, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {t.schedDayLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    list="hacktivators-days-list"
                    value={sessDay}
                    onChange={(e) => setSessDay(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <datalist id="hacktivators-days-list">
                    {lang === 'ar' ? (
                      <>
                        <option value="techvibe" />
                        <option value="اليوم الأول" />
                        <option value="اليوم الثاني" />
                        <option value="السبت" />
                        <option value="الأحد" />
                        <option value="الإثنين" />
                        <option value="الثلاثاء" />
                        <option value="الأربعاء" />
                        <option value="الخميس" />
                      </>
                    ) : (
                      <>
                        <option value="techvibe" />
                        <option value="Day 1" />
                        <option value="Day 2" />
                        <option value="Saturday" />
                        <option value="Sunday" />
                        <option value="Monday" />
                        <option value="Tuesday" />
                        <option value="Wednesday" />
                        <option value="Thursday" />
                      </>
                    )}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {t.schedSubjectLabel} *
                </label>
                <input
                  type="text"
                  required
                  list="hacktivators-subjects-list"
                  value={sessSubject}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSessSubject(nextVal);
                    if (!sessInstructor.trim()) {
                      const matched = managedSubjects.find(
                        (s) => s.name === nextVal || s.nameEn === nextVal
                      );
                      if (matched?.instructor) {
                        setSessInstructor(matched.instructor);
                      }
                    }
                  }}
                  placeholder={lang === 'ar' ? 'مثال: ورشة البرمجة والذكاء الاصطناعي' : 'e.g. AI & Robotics Workshop'}
                  className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
                {managedSubjects.length > 0 && (
                  <datalist id="hacktivators-subjects-list">
                    {managedSubjects.map((subj) => (
                      <option key={subj.id} value={lang === 'en' && subj.nameEn ? subj.nameEn : subj.name} />
                    ))}
                  </datalist>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {t.schedInstructorLabel}
                </label>
                <input
                  type="text"
                  list="hacktivators-instructors-list"
                  value={sessInstructor}
                  onChange={(e) => setSessInstructor(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: م. سارة أحمد' : 'e.g. Eng. Sara Ahmed'}
                  className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
                {instructors.length > 0 && (
                  <datalist id="hacktivators-instructors-list">
                    {instructors.map((inst) => (
                      <option key={inst.id} value={inst.name} />
                    ))}
                  </datalist>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {t.schedStartTimeLabel} *
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={sessStart}
                    onChange={(e) => setSessStart(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-cyan-300 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {t.schedEndTimeLabel} *
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={sessEnd}
                    onChange={(e) => setSessEnd(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-cyan-300 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {lang === 'ar' ? 'إغلاق التقييم (القاهرة)' : 'Eval Close (Cairo)'}
                  </label>
                  <input
                    type="time"
                    dir="ltr"
                    value={sessCloseTime}
                    onChange={(e) => setSessCloseTime(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-amber-300 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {lang === 'ar' ? 'تاريخ الحصة (بتوقيت القاهرة - اختياري)' : 'Session Date (Africa/Cairo - Optional)'}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  value={sessSessionDate}
                  onChange={(e) => setSessSessionDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  {t.schedNotesLabel}
                </label>
                <textarea
                  rows={2}
                  value={sessNotes}
                  onChange={(e) => setSessNotes(e.target.value)}
                  placeholder={lang === 'ar' ? 'القاعة، متطلبات الحصة، إلخ...' : 'Lab room, tools required, etc.'}
                  className="w-full px-3.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sessIsBreak}
                    onChange={(e) => setSessIsBreak(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <span>{t.schedIsBreakLabel}</span>
                </label>

                {!editingSessionId && groups.length > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={duplicateToAllGroups}
                      onChange={(e) => setDuplicateToAllGroups(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>
                      {lang === 'ar'
                        ? `تطبيق هذه الحصة على جميع المجموعات (${groups.length})`
                        : `Apply this session to all ${groups.length} groups`}
                    </span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSessionModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingSession}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  {isSavingSession ? '...' : t.saveChanges}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
