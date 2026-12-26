import React, { useEffect, useState } from 'react';
import { Language, PlatformConfig, PlatformStateResponse } from '../../types';
import { platformService } from '../../services/platformService';
import {
  CalendarClock,
  Globe,
  Link as LinkIcon,
  Loader2,
  Save,
  Sparkles,
  Trophy,
  UserPlus,
} from 'lucide-react';

interface PlatformIdentityAdminPanelProps {
  lang: Language;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PlatformIdentityAdminPanel: React.FC<PlatformIdentityAdminPanelProps> = ({
  lang,
  onNotify,
}) => {
  const isAr = lang === 'ar';
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [liveState, setLiveState] = useState<PlatformStateResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const loadAll = async () => {
    setIsLoading(true);
    const [adminRes, pubState] = await Promise.all([
      platformService.fetchAdminPlatformSettings(),
      platformService.fetchPlatformState(),
    ]);
    if (adminRes?.config) setConfig(adminRes.config);
    setLiveState(pubState);
    setIsLoading(false);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;

    if (config.groupInviteLink.trim() && !/^https?:\/\//i.test(config.groupInviteLink.trim())) {
      onNotify(
        isAr ? 'رابط دعوة الجروب يجب أن يبدأ بـ http:// أو https://' : 'Group invite link must start with http:// or https://',
        'error'
      );
      return;
    }
    if (config.competitionUrl.trim() && !/^https?:\/\//i.test(config.competitionUrl.trim())) {
      onNotify(
        isAr ? 'رابط المسابقة يجب أن يبدأ بـ http:// أو https://' : 'Competition URL must start with http:// or https://',
        'error'
      );
      return;
    }

    setIsSaving(true);
    const res = await platformService.saveAdminPlatformSettings({
      groupInviteEnabled: config.groupInviteEnabled,
      groupInviteLink: config.groupInviteLink.trim(),
      membershipOpen: config.membershipOpen,
      membershipOpenAt: config.membershipOpenAt || null,
      membershipCloseAt: config.membershipCloseAt || null,
      membershipTitleAr: config.membershipTitleAr,
      membershipTitleEn: config.membershipTitleEn,
      membershipDescAr: config.membershipDescAr,
      membershipDescEn: config.membershipDescEn,
      competitionEnabled: config.competitionEnabled,
      competitionNameAr: config.competitionNameAr,
      competitionNameEn: config.competitionNameEn,
      competitionUrl: config.competitionUrl.trim(),
      competitionStartAt: config.competitionStartAt || null,
      competitionEndAt: config.competitionEndAt || null,
    });
    setIsSaving(false);

    if (!res.success) {
      onNotify(res.error || 'Failed to save platform settings', 'error');
      return;
    }

    if (res.config) setConfig(res.config);
    window.dispatchEvent(new Event('platform-state-updated'));
    const nextPub = await platformService.fetchPlatformState();
    setLiveState(nextPub);
    onNotify(
      isAr
        ? 'تم حفظ إعدادات الهوية الديناميكية، رابط الجروب، الانضمام والمسابقة بنجاح.'
        : 'Platform identity, invite link, membership, and competition settings saved.'
    );
  };

  if (isLoading || !config) {
    return (
      <div className="py-12 text-center bg-[#080d22] border border-slate-800 rounded-2xl">
        <Loader2 className="w-7 h-7 text-cyan-400 animate-spin mx-auto" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Live Dynamic Identity Banner */}
      <div className="bg-gradient-to-r from-[#09122e] via-[#080d22] to-[#120b26] border border-cyan-500/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-cyan-300">
              {isAr ? 'الهوية النشطة للموقع الآن (أولوية تلقائية)' : 'Live Dynamic Website Identity'}
            </div>
            <div className="text-lg font-black text-white mt-0.5">
              {liveState?.activeIdentity
                ? isAr
                  ? liveState.activeIdentity.nameAr
                  : liveState.activeIdentity.nameEn
                : isAr
                ? 'هاكتيفيتورز'
                : 'Hacktivators'}
            </div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#050814] border border-slate-700 font-mono text-xs text-amber-300">
          mode: {liveState?.activeIdentity?.mode || 'normal'} · Africa/Cairo
        </span>
      </div>

      {/* 1. Group Invitation Link */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <LinkIcon className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr ? 'رابط دعوة الجروب الرسمي للطلاب' : 'Official Student Group Invitation Link'}
              </h3>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'يظهر مباشرة فور إتمام الطالب للتسجيل وفي لوحة تحكم الطالب.'
                  : 'Shown immediately after a student completes registration and in their Student Dashboard.'}
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={config.groupInviteEnabled}
              onChange={(e) => setConfig({ ...config, groupInviteEnabled: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>{isAr ? 'تفعيل العرض' : 'Enabled'}</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1.5">
            {isAr ? 'رابط الدعوة (WhatsApp / Telegram / Discord)' : 'Invitation URL (HTTP/HTTPS)'}
          </label>
          <input
            type="url"
            dir="ltr"
            value={config.groupInviteLink}
            onChange={(e) => setConfig({ ...config, groupInviteLink: e.target.value })}
            placeholder="https://chat.whatsapp.com/..."
            className="w-full px-3.5 py-2.5 bg-[#050814] border border-slate-700 rounded-xl text-sm font-mono text-cyan-300"
          />
        </div>
      </div>

      {/* 2. Competition Link & Identity Override */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr ? 'إعدادات المسابقة (أعلى أولوية للهوية)' : 'Competition Link & Identity Override'}
              </h3>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'عند تفعيلها يتحول اسم الموقع مؤقتاً لاسم المسابقة ويظهر رابطها بالصفحة الرئيسية والقائمة.'
                  : 'When active, shifts website identity to the competition name and exposes the external link.'}
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={config.competitionEnabled}
              onChange={(e) => setConfig({ ...config, competitionEnabled: e.target.checked })}
              className="accent-amber-500"
            />
            <span>{isAr ? 'تفعيل المسابقة' : 'Active'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'اسم المسابقة (بالعربية)' : 'Competition Name (Arabic)'}
            </label>
            <input
              type="text"
              value={config.competitionNameAr}
              onChange={(e) => setConfig({ ...config, competitionNameAr: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'اسم المسابقة (بالإنجليزية)' : 'Competition Name (English)'}
            </label>
            <input
              type="text"
              value={config.competitionNameEn}
              onChange={(e) => setConfig({ ...config, competitionNameEn: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الرابط الخارجي للمسابقة' : 'External Competition URL'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.competitionUrl}
              onChange={(e) => setConfig({ ...config, competitionUrl: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-amber-300"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'تاريخ البداية (اختياري - القاهرة)' : 'Start Date/Time (Cairo - Optional)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={config.competitionStartAt || ''}
              onChange={(e) => setConfig({ ...config, competitionStartAt: e.target.value || null })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'تاريخ النهاية (اختياري - القاهرة)' : 'End Date/Time (Cairo - Optional)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={config.competitionEndAt || ''}
              onChange={(e) => setConfig({ ...config, competitionEndAt: e.target.value || null })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
        </div>
      </div>

      {/* 3. Team Membership Open/Close & Schedule */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr ? 'التقديم للانضمام للفريق ("Join Hacktivators")' : 'Team Membership Window ("Join Hacktivators")'}
              </h3>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'فتح أو غلق التقديم للفريق مع جدولة تلقائية بتوقيت القاهرة.'
                  : 'Control membership open/close state and Africa/Cairo schedule window.'}
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={config.membershipOpen}
              onChange={(e) => setConfig({ ...config, membershipOpen: e.target.checked })}
              className="accent-cyan-500"
            />
            <span>{isAr ? 'فتح التقديم للفريق' : 'Membership Open'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              <CalendarClock className="w-3.5 h-3.5 inline me-1 text-cyan-400" />
              {isAr ? 'تاريخ فتح التقديم (القاهرة)' : 'Open Date/Time (Cairo)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={config.membershipOpenAt || ''}
              onChange={(e) => setConfig({ ...config, membershipOpenAt: e.target.value || null })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              <CalendarClock className="w-3.5 h-3.5 inline me-1 text-amber-400" />
              {isAr ? 'تاريخ إغلاق التقديم (القاهرة)' : 'Close Date/Time (Cairo)'}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={config.membershipCloseAt || ''}
              onChange={(e) => setConfig({ ...config, membershipCloseAt: e.target.value || null })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'عنوان صفحة الانضمام (عربي)' : 'Membership Title (AR)'}
            </label>
            <input
              type="text"
              value={config.membershipTitleAr}
              onChange={(e) => setConfig({ ...config, membershipTitleAr: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'عنوان صفحة الانضمام (إنجليزي)' : 'Membership Title (EN)'}
            </label>
            <input
              type="text"
              value={config.membershipTitleEn}
              onChange={(e) => setConfig({ ...config, membershipTitleEn: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (عربي)' : 'Description (AR)'}
            </label>
            <textarea
              rows={2}
              value={config.membershipDescAr}
              onChange={(e) => setConfig({ ...config, membershipDescAr: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isAr ? 'الوصف (إنجليزي)' : 'Description (EN)'}
            </label>
            <textarea
              rows={2}
              value={config.membershipDescEn}
              onChange={(e) => setConfig({ ...config, membershipDescEn: e.target.value })}
              className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{isAr ? 'حفظ جميع إعدادات المنصة والهوية' : 'Save Platform & Identity Settings'}</span>
        </button>
      </div>
    </form>
  );
};
