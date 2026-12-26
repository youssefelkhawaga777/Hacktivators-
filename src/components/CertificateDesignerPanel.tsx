import React, { useEffect, useMemo, useState } from 'react';
import {
  CertificateBackgroundPreset,
  CertificateBorderStyle,
  CertificateFontStyle,
  CertificateLogoMode,
  CertificateSignatory,
  CertificateSignatoryPosition,
  CertificateTemplateConfig,
  CertificateTextAlign,
  Language,
  Student,
  StudentCertificate,
} from '../types';
import { feedbackService } from '../services/feedbackService';
import {
  BACKGROUND_PRESETS,
  DEFAULT_CERTIFICATE_TEMPLATE,
  DEFAULT_SIGNATORIES,
  downloadCertificateAsPDF,
  downloadCertificateAsPNG,
  resolveCertificateSignatories,
} from '../utils/certificateGenerator';
import { CertificateCanvasPreview } from './CertificateCanvasPreview';
import { HacktivatorsCrestLogo } from './HacktivatorsCrestLogo';
import { OFFICIAL_LOGO_URL } from '../config/branding';
import { translations } from '../translations';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  ImagePlus,
  Layout,
  Loader2,
  Palette,
  PenTool,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Type,
  Users,
} from 'lucide-react';

interface CertificateDesignerPanelProps {
  lang: Language;
  students: Student[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type DesignerSection = 'content' | 'style' | 'signatures';

const SAMPLE_STUDENTS = [
  { id: 'SAMPLE_AR', name: 'يوسف أحمد محمد إبراهيم', labelEn: 'Sample (Arabic Name)', labelAr: 'نموذج (اسم عربي)' },
  { id: 'SAMPLE_EN', name: 'Mariam Khaled El-Sayed', labelEn: 'Sample (English Name)', labelAr: 'نموذج (اسم إنجليزي)' },
];

export const CertificateDesignerPanel: React.FC<CertificateDesignerPanelProps> = ({
  lang,
  students,
  onNotify,
}) => {
  const t = translations[lang];
  const [draft, setDraft] = useState<CertificateTemplateConfig>(DEFAULT_CERTIFICATE_TEMPLATE);
  const [published, setPublished] = useState<CertificateTemplateConfig>(DEFAULT_CERTIFICATE_TEMPLATE);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [activeSection, setActiveSection] = useState<DesignerSection>('content');

  const [sampleMode, setSampleMode] = useState<string>('SAMPLE_AR');
  const [sampleWorkshop, setSampleWorkshop] = useState<string>('All 4 Required Workshops Completed');

  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isExporting, setIsExporting] = useState<'png' | 'pdf' | null>(null);

  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);

  useEffect(() => {
    const uDraft = feedbackService.subscribeToCertificateDraft((tpl) => {
      setDraft(tpl);
      setHasUnsavedChanges(false);
    });
    const uPub = feedbackService.subscribeToCertificatePublished((tpl) => {
      setPublished(tpl);
    });
    return () => {
      uDraft();
      uPub();
    };
  }, []);

  const updateDraft = (patch: Partial<CertificateTemplateConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setHasUnsavedChanges(true);
  };

  const applyPreset = (presetKey: CertificateBackgroundPreset) => {
    const preset = BACKGROUND_PRESETS[presetKey];
    updateDraft({
      backgroundPreset: presetKey,
      bgColorStart: preset.bgColorStart,
      bgColorEnd: preset.bgColorEnd,
      primaryAccentColor: preset.primaryAccentColor,
      secondaryAccentColor: preset.secondaryAccentColor,
      titleColor: preset.titleColor,
      studentNameColor: preset.studentNameColor,
      bodyTextColor: preset.bodyTextColor,
    });
  };

  const updateSignatoryAtPosition = (
    position: CertificateSignatoryPosition,
    patch: Partial<CertificateSignatory>
  ) => {
    const ordered = resolveCertificateSignatories(draft.signatories);
    const updated = ordered.map((sig) =>
      sig.position === position ? { ...sig, ...patch } : sig
    );
    updateDraft({ signatories: updated });
  };

  const moveSignatoryPosition = (
    fromPos: CertificateSignatoryPosition,
    toPos: CertificateSignatoryPosition
  ) => {
    if (fromPos === toPos) return;
    const ordered = resolveCertificateSignatories(draft.signatories);
    const fromSig = ordered.find((s) => s.position === fromPos);
    const toSig = ordered.find((s) => s.position === toPos);
    if (!fromSig || !toSig) return;
    const swapped = ordered.map((sig) => {
      if (sig.position === fromPos) return { ...toSig, position: fromPos };
      if (sig.position === toPos) return { ...fromSig, position: toPos };
      return sig;
    });
    updateDraft({ signatories: swapped });
  };

  const handleUploadCustomLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const { dataUrl, mimeType } = await feedbackService.compressCertificateLogoFile(file);
      updateDraft({
        logoMode: 'custom',
        customLogoDataUrl: dataUrl,
        customLogoMime: mimeType,
        showLogo: true,
      });
    } catch (err: any) {
      onNotify(err?.message || (lang === 'ar' ? 'تعذر تحميل الشعار' : 'Failed to load logo image'), 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveDraft = async () => {
    setIsSavingDraft(true);
    const res = await feedbackService.saveCertificateDraft(draft);
    setIsSavingDraft(false);
    if (res.success && res.template) {
      setDraft(res.template);
      setHasUnsavedChanges(false);
      onNotify(
        lang === 'ar'
          ? 'تم حفظ مسودة تصميم الشهادة بنجاح.'
          : 'Certificate design draft saved successfully.'
      );
    } else {
      onNotify(res.error || 'Failed to save draft', 'error');
    }
  };

  const handlePublishDesign = async () => {
    setIsPublishing(true);
    const res = await feedbackService.publishCertificateTemplate(draft);
    setIsPublishing(false);
    if (res.success && res.template) {
      setPublished(res.template);
      setDraft(res.template);
      setHasUnsavedChanges(false);
      onNotify(
        lang === 'ar'
          ? 'تم نشر تصميم الشهادة! ستصدر جميع الشهادات الجديدة بهذا التصميم مع بقاء الشهادات السابقة محفوظة بتصميمها الأصلي.'
          : 'Certificate design published! New certificates will use this design while past certificates retain their original snapshot.'
      );
    } else {
      onNotify(res.error || 'Failed to publish design', 'error');
    }
  };

  const handleRestoreDefault = async () => {
    setIsResetting(true);
    const res = await feedbackService.resetCertificateTemplate('both');
    setIsResetting(false);
    if (res.success && res.template) {
      setDraft(res.template);
      setPublished(res.template);
      setHasUnsavedChanges(false);
      onNotify(
        lang === 'ar'
          ? 'تمت استعادة التصميم الافتراضي الرسمي بنجاح.'
          : 'Restored official default certificate design.'
      );
    } else {
      onNotify(res.error || 'Failed to restore default design', 'error');
    }
  };

  const handleRegeneratePastCertificates = async () => {
    setIsRegenerating(true);
    const res = await feedbackService.regenerateExistingCertificates();
    setIsRegenerating(false);
    setShowRegenerateConfirm(false);
    if (res.success) {
      onNotify(
        lang === 'ar'
          ? `تم تحديث تصميم ${res.regeneratedCount ?? 0} شهادة صادرة مسبقاً بالتصميم المنشور الحالي.`
          : `Updated ${res.regeneratedCount ?? 0} previously issued certificates to the current published design.`
      );
    } else {
      onNotify(res.error || 'Failed to update past certificates', 'error');
    }
  };

  const previewStudentName = useMemo(() => {
    if (sampleMode === 'SAMPLE_AR') return SAMPLE_STUDENTS[0].name;
    if (sampleMode === 'SAMPLE_EN') return SAMPLE_STUDENTS[1].name;
    const found = students.find((s) => s.id === sampleMode);
    return found ? found.fullName : SAMPLE_STUDENTS[0].name;
  }, [sampleMode, students]);

  const previewCertificate: StudentCertificate = useMemo(
    () => ({
      id: 'PREVIEW_CERT',
      certificateCode: 'HV-CERT-2026-SAMPLE',
      eventCycleId: 'preview',
      workshopConfigId: 'preview',
      sourceSubmissionId: 'preview',
      studentId: 'HV-2026-0001',
      studentName: previewStudentName,
      groupId: 'A',
      eventName: 'techvibe',
      workshopName: sampleWorkshop,
      instructor: 'Organizing Team',
      achievedScore: 10,
      maxScore: 10,
      issuedAt: new Date().toISOString(),
      signatories: resolveCertificateSignatories(draft.signatories),
      designSnapshot: draft,
    }),
    [draft, previewStudentName, sampleWorkshop]
  );

  const handleSampleDownload = async (type: 'png' | 'pdf') => {
    setIsExporting(type);
    try {
      if (type === 'png') await downloadCertificateAsPNG(previewCertificate);
      else await downloadCertificateAsPDF(previewCertificate);
    } finally {
      setIsExporting(null);
    }
  };

  const orderedSignatories = resolveCertificateSignatories(draft.signatories);

  return (
    <div className="space-y-6">
      {/* Header & Lifecycle Toolbar */}
      <div className="bg-[#080d22] border border-slate-800 rounded-2xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-white tracking-tight">
                {t.certDesignerTitle}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 tabular-nums">
                {lang === 'ar'
                  ? `المنشور v${published.version || 1}`
                  : `Published v${published.version || 1}`}
              </span>
              {hasUnsavedChanges && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                  {t.certDraftUnsavedBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              {t.certDesignerSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isResetting}
            onClick={handleRestoreDefault}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isResetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>{t.certRestoreDefaultBtn}</span>
          </button>

          <button
            type="button"
            disabled={isSavingDraft}
            onClick={handleSaveDraft}
            className="px-3.5 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-200 border border-cyan-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSavingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{t.certSaveDraftBtn}</span>
          </button>

          <button
            type="button"
            disabled={isPublishing}
            onClick={handlePublishDesign}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg shadow-amber-950/40 whitespace-nowrap shrink-0"
          >
            {isPublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{t.certPublishDesignBtn}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Live Preview (Left/Top) + Customization Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Live Large Certificate Preview */}
        <div className="xl:col-span-7 bg-[#080d22] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
              <Eye className="w-4 h-4" />
              <span>{t.certLivePreviewLabel}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sampleMode}
                onChange={(e) => setSampleMode(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#050814] border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {SAMPLE_STUDENTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'ar' ? s.labelAr : s.labelEn}: {s.name}
                  </option>
                ))}
                {students.slice(0, 12).map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isExporting !== null}
                onClick={() => handleSampleDownload('png')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {isExporting === 'png' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                <span>PNG</span>
              </button>

              <button
                type="button"
                disabled={isExporting !== null}
                onClick={() => handleSampleDownload('pdf')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {isExporting === 'pdf' ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileText className="w-3 h-3" />}
                <span>PDF</span>
              </button>
            </div>
          </div>

          <div dir="ltr">
            <CertificateCanvasPreview
              certificate={previewCertificate}
              className="border border-slate-700/70"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
            <span>{t.certSnapshotNotice}</span>
            <button
              type="button"
              onClick={() => setShowRegenerateConfirm(true)}
              className="text-amber-300 hover:text-amber-200 font-semibold underline underline-offset-2 cursor-pointer"
            >
              {t.certRegeneratePastBtn}
            </button>
          </div>
        </div>

        {/* Customization Controls Panel */}
        <div className="xl:col-span-5 bg-[#080d22] border border-slate-800 rounded-2xl overflow-hidden">
          {/* Sub-editor Section Switcher */}
          <div className="grid grid-cols-3 border-b border-slate-800 bg-[#050814]">
            {[
              { id: 'content' as const, icon: Type, label: t.certSectionContent },
              { id: 'style' as const, icon: Palette, label: t.certSectionStyle },
              { id: 'signatures' as const, icon: PenTool, label: t.certSectionSignatures },
            ].map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`py-3 px-2 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'border-amber-400 text-amber-300 bg-[#080d22]'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-5 max-h-[760px] overflow-y-auto">
            {activeSection === 'content' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    {t.certFieldTeamName}
                  </label>
                  <input
                    type="text"
                    value={draft.teamName}
                    onChange={(e) => updateDraft({ teamName: e.target.value })}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    {t.certFieldTitle}
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => updateDraft({ title: e.target.value })}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    {t.certFieldSubtitle}
                  </label>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => updateDraft({ subtitle: e.target.value })}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    {t.certFieldMessage}
                  </label>
                  <textarea
                    rows={3}
                    value={draft.appreciationMessage}
                    onChange={(e) => updateDraft({ appreciationMessage: e.target.value })}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500 leading-relaxed"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    {lang === 'ar' ? 'ورشة المعاينة (اختياري للمعاينة)' : 'Preview Workshop Name'}
                  </label>
                  <input
                    type="text"
                    value={sampleWorkshop}
                    onChange={(e) => setSampleWorkshop(e.target.value)}
                    className="w-full px-3 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-cyan-500"
                    dir="ltr"
                  />
                </div>

                {/* Official Logo / Emblem Selector */}
                <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{t.certFieldLogoMode}</span>
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showLogo}
                        onChange={(e) => updateDraft({ showLogo: e.target.checked })}
                        className="accent-cyan-500"
                      />
                      <span>{lang === 'ar' ? 'إظهار الشعار' : 'Show Logo'}</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      {
                        mode: 'official' as CertificateLogoMode,
                        label: lang === 'ar' ? 'الشعار الرسمي' : 'Official Logo',
                        preview: (
                          <img
                            src={OFFICIAL_LOGO_URL}
                            alt="Official"
                            className="w-9 h-9 rounded-lg object-cover mx-auto"
                          />
                        ),
                      },
                      {
                        mode: 'emblem' as CertificateLogoMode,
                        label: lang === 'ar' ? 'درع هندسي جديد' : 'Crest Emblem',
                        preview: (
                          <HacktivatorsCrestLogo
                            className="w-9 h-9 mx-auto"
                            primaryColor={draft.primaryAccentColor}
                            secondaryColor={draft.secondaryAccentColor}
                          />
                        ),
                      },
                      {
                        mode: 'custom' as CertificateLogoMode,
                        label: lang === 'ar' ? 'شعار مخصص' : 'Custom Upload',
                        preview: draft.customLogoDataUrl ? (
                          <img
                            src={draft.customLogoDataUrl}
                            alt="Custom"
                            className="w-9 h-9 rounded-lg object-cover mx-auto"
                          />
                        ) : (
                          <ImagePlus className="w-7 h-7 text-cyan-400 mx-auto my-1" />
                        ),
                      },
                    ].map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => updateDraft({ logoMode: opt.mode, showLogo: true })}
                        className={`p-2.5 rounded-xl border text-center space-y-1.5 cursor-pointer transition-all ${
                          draft.logoMode === opt.mode
                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                            : 'bg-[#050814] border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {opt.preview}
                        <div className="text-[11px] font-bold truncate">{opt.label}</div>
                      </button>
                    ))}
                  </div>

                  <label className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-2 cursor-pointer">
                    {isUploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5 text-cyan-400" />}
                    <span>{lang === 'ar' ? 'رفع شعار فريق مخصص (PNG / JPG)' : 'Upload Custom Team Logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      onChange={handleUploadCustomLogo}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeSection === 'style' && (
              <div className="space-y-5">
                {/* Background Presets */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-white">
                    {lang === 'ar' ? 'قوالب الخلفية الجاهزة' : 'Background Design Presets'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(BACKGROUND_PRESETS) as CertificateBackgroundPreset[]).map((key) => {
                      const p = BACKGROUND_PRESETS[key];
                      const active = draft.backgroundPreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyPreset(key)}
                          className={`p-2.5 rounded-xl border text-left rtl:text-right cursor-pointer transition-all ${
                            active
                              ? 'border-amber-400 bg-amber-500/10 text-white'
                              : 'border-slate-800 bg-[#050814] text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{p.label}</div>
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span
                              className={`w-4 h-4 rounded border border-white/20 inline-block ${
                                key === 'royal-navy'
                                  ? 'bg-[#070b1e]'
                                  : key === 'midnight-emerald'
                                  ? 'bg-[#031514]'
                                  : key === 'obsidian-gold'
                                  ? 'bg-[#0b0a09]'
                                  : 'bg-[#fdfbf7]'
                              }`}
                            />
                            <span
                              className={`w-4 h-4 rounded border border-white/20 inline-block ${
                                key === 'royal-navy'
                                  ? 'bg-[#fbbf24]'
                                  : key === 'midnight-emerald'
                                  ? 'bg-[#34d399]'
                                  : key === 'obsidian-gold'
                                  ? 'bg-[#f59e0b]'
                                  : 'bg-[#b45309]'
                              }`}
                            />
                            <span
                              className={`w-4 h-4 rounded border border-white/20 inline-block ${
                                key === 'royal-navy'
                                  ? 'bg-[#38bdf8]'
                                  : key === 'midnight-emerald'
                                  ? 'bg-[#fbbf24]'
                                  : key === 'obsidian-gold'
                                  ? 'bg-[#fcd34d]'
                                  : 'bg-[#0e7490]'
                              }`}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Color Pickers */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                  {[
                    { key: 'bgColorStart' as const, label: lang === 'ar' ? 'لون الخلفية 1' : 'Bg Start' },
                    { key: 'bgColorEnd' as const, label: lang === 'ar' ? 'لون الخلفية 2' : 'Bg End' },
                    { key: 'primaryAccentColor' as const, label: lang === 'ar' ? 'لون الإطار/الذهبي' : 'Primary Accent' },
                    { key: 'secondaryAccentColor' as const, label: lang === 'ar' ? 'لون التمييز الثانوي' : 'Secondary Accent' },
                    { key: 'titleColor' as const, label: lang === 'ar' ? 'لون العنوان' : 'Title Color' },
                    { key: 'studentNameColor' as const, label: lang === 'ar' ? 'لون اسم الطالب' : 'Name Color' },
                    { key: 'bodyTextColor' as const, label: lang === 'ar' ? 'لون النص' : 'Body Color' },
                  ].map((item) => (
                    <label key={item.key} className="bg-[#050814] border border-slate-800 rounded-xl p-2 flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] text-slate-300 truncate">{item.label}</span>
                      <input
                        type="color"
                        value={draft[item.key]}
                        onChange={(e) => updateDraft({ [item.key]: e.target.value } as Partial<CertificateTemplateConfig>)}
                        className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer shrink-0"
                      />
                    </label>
                  ))}
                </div>

                {/* Border Style & Font Family */}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      {lang === 'ar' ? 'نمط الإطار' : 'Border Style'}
                    </label>
                    <select
                      value={draft.borderStyle}
                      onChange={(e) => updateDraft({ borderStyle: e.target.value as CertificateBorderStyle })}
                      className="w-full px-2.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
                    >
                      <option value="double-gold">Double Gold</option>
                      <option value="architectural-corners">Architectural Corners</option>
                      <option value="ornate-cyan-gold">Ornate Dual Accent</option>
                      <option value="minimal-frame">Minimal Single Frame</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      {lang === 'ar' ? 'نوع الخط' : 'Font Style'}
                    </label>
                    <select
                      value={draft.fontStyle}
                      onChange={(e) => updateDraft({ fontStyle: e.target.value as CertificateFontStyle })}
                      className="w-full px-2.5 py-2 bg-[#050814] border border-slate-700 rounded-xl text-xs text-white"
                    >
                      <option value="outfit">Outfit Modern Sans</option>
                      <option value="playfair">Playfair Display Serif</option>
                      <option value="georgia">Classic Academic Georgia</option>
                      <option value="manrope">Manrope Clean Geometric</option>
                    </select>
                  </div>
                </div>

                {/* Alignment & Event Box Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                  <div className="flex items-center gap-1 bg-[#050814] border border-slate-800 rounded-xl p-1">
                    {[
                      { align: 'left' as CertificateTextAlign, icon: AlignLeft },
                      { align: 'center' as CertificateTextAlign, icon: AlignCenter },
                      { align: 'right' as CertificateTextAlign, icon: AlignRight },
                    ].map(({ align, icon: Icon }) => (
                      <button
                        key={align}
                        type="button"
                        onClick={() => updateDraft({ textAlign: align })}
                        className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                          draft.textAlign === align
                            ? 'bg-cyan-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showEventBox}
                      onChange={(e) => updateDraft({ showEventBox: e.target.checked })}
                      className="accent-cyan-500"
                    />
                    <span>{lang === 'ar' ? 'إظهار صندوق الورشة والفعالية' : 'Show Workshop Box'}</span>
                  </label>
                </div>

                {/* Sliders: Sizes, Logo Scale, Spacing */}
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  {[
                    { key: 'titleSize' as const, label: lang === 'ar' ? 'حجم العنوان الرئيسي' : 'Title Size', min: 70, max: 140 },
                    { key: 'studentNameSize' as const, label: lang === 'ar' ? 'حجم اسم الطالب' : 'Student Name Size', min: 70, max: 140 },
                    { key: 'messageSize' as const, label: lang === 'ar' ? 'حجم نص التقدير' : 'Message Size', min: 75, max: 135 },
                    { key: 'signatureSize' as const, label: lang === 'ar' ? 'حجم صف التوقيعات' : 'Signatures Scale', min: 75, max: 130 },
                    { key: 'logoSize' as const, label: lang === 'ar' ? 'حجم الشعار' : 'Logo Size', min: 48, max: 128 },
                    { key: 'elementSpacing' as const, label: lang === 'ar' ? 'التباعد العمودي' : 'Vertical Spacing', min: 75, max: 135 },
                  ].map((slider) => (
                    <div key={slider.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300 font-semibold">{slider.label}</span>
                        <span className="font-mono text-cyan-300 tabular-nums">{draft[slider.key]}%</span>
                      </div>
                      <input
                        type="range"
                        min={slider.min}
                        max={slider.max}
                        value={draft[slider.key]}
                        onChange={(e) =>
                          updateDraft({ [slider.key]: Number(e.target.value) } as Partial<CertificateTemplateConfig>)
                        }
                        className="w-full accent-amber-400 cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSection === 'signatures' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                  {lang === 'ar'
                    ? 'التوقيعات مرتبة أفقياً في 3 أعمدة (يسار / وسط مميز للقيادة الرئيسية / يمين) مع إظهار المسمى الوظيفي دائماً أسفل كل توقيع.'
                    : 'Signatures strictly render horizontally across 3 columns (Left / Emphasized Center / Right) with each job title permanently displayed underneath.'}
                </div>

                {orderedSignatories.map((sig) => {
                  const pos = sig.position || 'center';
                  const posBadge =
                    pos === 'left'
                      ? lang === 'ar'
                        ? 'اليسار (Left)'
                        : 'LEFT COLUMN'
                      : pos === 'center'
                      ? lang === 'ar'
                        ? 'الوسط — قيادة رئيسية (Center)'
                        : 'CENTER COLUMN (PRIMARY)'
                      : lang === 'ar'
                      ? 'اليمين (Right)'
                      : 'RIGHT COLUMN';

                  return (
                    <div
                      key={pos}
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        pos === 'center'
                          ? 'bg-amber-950/20 border-amber-500/40'
                          : 'bg-[#050814] border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold font-mono ${
                            pos === 'center' ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        >
                          {posBadge}
                        </span>

                        <select
                          value={pos}
                          onChange={(e) =>
                            moveSignatoryPosition(pos, e.target.value as CertificateSignatoryPosition)
                          }
                          className="px-2 py-1 bg-[#080d22] border border-slate-700 rounded-lg text-[11px] text-slate-200"
                        >
                          <option value="left">{lang === 'ar' ? 'نقل لليسار' : 'Position: Left'}</option>
                          <option value="center">{lang === 'ar' ? 'نقل للوسط' : 'Position: Center'}</option>
                          <option value="right">{lang === 'ar' ? 'نقل لليمين' : 'Position: Right'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">
                          {lang === 'ar' ? 'اسم صاحب التوقيع' : 'Signatory Name'}
                        </label>
                        <input
                          type="text"
                          value={sig.name}
                          onChange={(e) => updateSignatoryAtPosition(pos, { name: e.target.value })}
                          className="w-full px-3 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs font-bold text-white"
                          dir="ltr"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">
                          {lang === 'ar' ? 'المسمى الوظيفي' : 'Job Title / Role'}
                        </label>
                        <input
                          type="text"
                          value={sig.role}
                          onChange={(e) => updateSignatoryAtPosition(pos, { role: e.target.value })}
                          className="w-full px-3 py-1.5 bg-[#080d22] border border-slate-700 rounded-lg text-xs text-cyan-300 font-semibold uppercase"
                          dir="ltr"
                        />
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => updateDraft({ signatories: DEFAULT_SIGNATORIES.map((s) => ({ ...s })) })}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {lang === 'ar'
                      ? 'استعادة التوقيعات الافتراضية (سلمى / سيليا / عمر)'
                      : 'Reset Signatories (Salma Left · Celia Center · Omar Right)'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Optional Past Certificate Regeneration */}
      {showRegenerateConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#080d22] border border-amber-500/40 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">{t.certRegeneratePastBtn}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {t.certRegeneratePastDesc}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isRegenerating}
                onClick={() => setShowRegenerateConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={isRegenerating}
                onClick={handleRegeneratePastCertificates}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isRegenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>{t.confirm}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
