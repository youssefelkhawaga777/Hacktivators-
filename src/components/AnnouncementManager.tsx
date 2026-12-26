import React, { useState } from 'react';
import {
  AnnouncementPriority,
  Language,
  OrganizerAnnouncement,
  ScheduleGroup,
} from '../types';
import { translations } from '../translations';
import { announcementService } from '../services/announcementService';
import { getGroupDisplayName } from '../utils/groupTheme';
import { enforceStrictScript } from '../utils/strictLocalization';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Send,
  Trash2,
} from 'lucide-react';

interface AnnouncementManagerProps {
  lang: Language;
  groups: ScheduleGroup[];
  announcements: OrganizerAnnouncement[];
  onPreviewToast?: (kind: 'announcement' | 'reminder') => void;
}

export const AnnouncementManager: React.FC<AnnouncementManagerProps> = ({
  lang,
  groups,
  announcements,
  onPreviewToast,
}) => {
  const t = translations[lang];

  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [messageAr, setMessageAr] = useState('');
  const [messageEn, setMessageEn] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [targetGroup, setTargetGroup] = useState<string>('ALL');
  const [expiresAt, setExpiresAt] = useState('');

  const [isPublishing, setIsPublishing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const hasTitle = Boolean(titleAr.trim() || titleEn.trim());
    const hasMessage = Boolean(messageAr.trim() || messageEn.trim());
    if (!hasTitle || !hasMessage) {
      setNotice({
        type: 'error',
        message:
          lang === 'ar'
            ? 'يرجى إدخال عنوان الإعلان ونص الرسالة.'
            : 'Please provide an announcement title and message.',
      });
      return;
    }

    let expiresIso: string | null = null;
    if (expiresAt.trim()) {
      const parsed = Date.parse(expiresAt);
      if (!Number.isFinite(parsed)) {
        setNotice({
          type: 'error',
          message: lang === 'ar' ? 'تاريخ الانتهاء غير صالح.' : 'Invalid expiration date.',
        });
        return;
      }
      expiresIso = new Date(parsed).toISOString();
    }

    setIsPublishing(true);
    const res = await announcementService.createAnnouncement({
      titleAr: titleAr.trim(),
      titleEn: titleEn.trim(),
      messageAr: messageAr.trim(),
      messageEn: messageEn.trim(),
      priority,
      targetGroup,
      expiresAt: expiresIso,
    });
    setIsPublishing(false);

    if (!res.success) {
      setNotice({
        type: 'error',
        message:
          res.error ||
          (lang === 'ar' ? 'تعذر نشر الإعلان.' : 'Failed to publish announcement.'),
      });
      return;
    }

    setTitleAr('');
    setTitleEn('');
    setMessageAr('');
    setMessageEn('');
    setExpiresAt('');
    setPriority('normal');
    setTargetGroup('ALL');
    setNotice({ type: 'success', message: t.annPublishSuccess });
    setTimeout(() => setNotice(null), 4500);
  };

  const handleToggleEnabled = async (ann: OrganizerAnnouncement) => {
    setBusyId(ann.id);
    setNotice(null);
    const res = await announcementService.toggleAnnouncement(ann.id, !ann.enabled);
    setBusyId(null);
    if (!res.success) {
      setNotice({
        type: 'error',
        message:
          res.error ||
          (lang === 'ar' ? 'تعذر تحديث حالة الإعلان.' : 'Failed to update announcement status.'),
      });
    }
  };

  const handleDelete = async (annId: string) => {
    setBusyId(annId);
    setNotice(null);
    const res = await announcementService.deleteAnnouncement(annId);
    setBusyId(null);
    if (!res.success) {
      setNotice({
        type: 'error',
        message:
          res.error ||
          (lang === 'ar' ? 'تعذر حذف الإعلان.' : 'Failed to delete announcement.'),
      });
    }
  };

  const priorityLabel = (p: AnnouncementPriority) => {
    if (p === 'urgent') return t.annPriorityUrgent;
    if (p === 'important') return t.annPriorityImportant;
    return t.annPriorityNormal;
  };

  return (
    <div className="space-y-6">
      {/* Header & Automatic Workshop Reminders Info */}
      <div className="bg-[#080d22] border border-cyan-900/40 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white">{t.annManagerTitle}</h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
                {t.annManagerSubtitle}
              </p>
            </div>
          </div>

          {onPreviewToast && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onPreviewToast('reminder')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{t.annTestToastBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => onPreviewToast('announcement')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>{t.toastUrgentTag}</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-start gap-3 text-xs text-slate-300">
          <Clock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-emerald-300">{t.annAutoRemindersCardTitle}: </span>
            <span className="text-slate-400">{t.annAutoRemindersCardDesc}</span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2.5 ${
            notice.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* Composer + Live Announcements List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Publish Form */}
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
        >
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Bell className="w-4 h-4 text-cyan-400" />
            <h3 className="text-base font-bold text-white">{t.annCreateTitle}</h3>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-200 mb-1">
                {t.annTitleArLabel}
              </label>
              <input
                type="text"
                dir="rtl"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                maxLength={140}
                placeholder={t.annTitleArPlaceholder}
                className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-200 mb-1">
                {t.annTitleEnLabel}
              </label>
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                maxLength={140}
                placeholder={t.annTitleEnPlaceholder}
                className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-200 mb-1">
                {t.annMessageArLabel}
              </label>
              <textarea
                dir="rtl"
                rows={3}
                value={messageAr}
                onChange={(e) => setMessageAr(e.target.value)}
                maxLength={500}
                placeholder={t.annMessageArPlaceholder}
                className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-200 mb-1">
                {t.annMessageEnLabel}
              </label>
              <textarea
                dir="ltr"
                rows={3}
                value={messageEn}
                onChange={(e) => setMessageEn(e.target.value)}
                maxLength={500}
                placeholder={t.annMessageEnPlaceholder}
                className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-200 mb-1">
                  {t.annPriorityLabel}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                  className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                >
                  <option value="normal">{t.annPriorityNormal}</option>
                  <option value="important">{t.annPriorityImportant}</option>
                  <option value="urgent">{t.annPriorityUrgent}</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-200 mb-1">
                  {t.annTargetGroupLabel}
                </label>
                <select
                  value={targetGroup}
                  onChange={(e) => setTargetGroup(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 focus:outline-none"
                >
                  <option value="ALL">{t.toastAllGroupsLabel}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {getGroupDisplayName(g.id, groups, lang)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-200 mb-1">
                {t.annExpiresAtLabel}
              </label>
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#050814] border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPublishing}
            className="w-full py-3 px-4 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-cyan-900/30 cursor-pointer disabled:opacity-50"
          >
            {isPublishing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.annPublishingBtn}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{t.annPublishBtn}</span>
              </>
            )}
          </button>
        </form>

        {/* Published Announcements List */}
        <div className="lg:col-span-7 bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-base font-bold text-white">{t.annActiveListTitle}</h3>
            <span className="text-xs font-mono font-bold text-cyan-300 tabular-nums">
              {announcements.length}
            </span>
          </div>

          {announcements.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Megaphone className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">{t.annEmptyList}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {announcements.map((ann) => {
                const rawTitle =
                  lang === 'ar' ? ann.titleAr || ann.titleEn : ann.titleEn || ann.titleAr;
                const rawMsg =
                  lang === 'ar'
                    ? ann.messageAr || ann.messageEn
                    : ann.messageEn || ann.messageAr;
                const displayTitle = enforceStrictScript(rawTitle, lang) || rawTitle;
                const displayMsg = enforceStrictScript(rawMsg, lang) || rawMsg;

                const audienceDisplay =
                  !ann.targetGroup || ann.targetGroup.toUpperCase() === 'ALL'
                    ? t.toastAllGroupsLabel
                    : getGroupDisplayName(ann.targetGroup, groups, lang);

                const isBusy = busyId === ann.id;
                const isExpired =
                  ann.expiresAt &&
                  Number.isFinite(Date.parse(ann.expiresAt)) &&
                  Date.parse(ann.expiresAt) <= Date.now();

                return (
                  <div key={ann.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-400">
                          <span
                            className={
                              ann.priority === 'urgent'
                                ? 'text-rose-300 font-bold inline-flex items-center gap-1'
                                : ann.priority === 'important'
                                ? 'text-amber-300 font-bold'
                                : 'text-cyan-300 font-bold'
                            }
                          >
                            {ann.priority === 'urgent' && <AlertTriangle className="w-3 h-3" />}
                            {priorityLabel(ann.priority)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{audienceDisplay}</span>
                          <span aria-hidden="true">·</span>
                          <span className={ann.enabled && !isExpired ? 'text-emerald-400' : 'text-slate-500'}>
                            {ann.enabled ? t.annStatusActive : t.annStatusPaused}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-white break-words">{displayTitle}</h4>
                        <p className="text-xs text-slate-300 leading-relaxed break-words">
                          {displayMsg}
                        </p>

                        <div className="text-[11px] font-mono text-slate-500 tabular-nums pt-0.5">
                          {new Date(ann.createdAt).toLocaleString(
                            lang === 'ar' ? 'ar-EG' : 'en-US'
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleEnabled(ann)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            ann.enabled
                              ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-300'
                              : 'bg-emerald-950/60 hover:bg-emerald-900/60 border-emerald-700/60 text-emerald-300'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : ann.enabled ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>{ann.enabled ? t.annPauseBtn : t.annActivateBtn}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(ann.id)}
                          aria-label={t.annDeleteBtn}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/70 border border-rose-800/60 text-rose-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t.annDeleteBtn}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
