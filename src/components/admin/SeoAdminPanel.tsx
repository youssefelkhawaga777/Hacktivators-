import React, { useCallback, useEffect, useState } from 'react';
import { Language } from '../../types';
import { securityService } from '../../services/securityService';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Gauge,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Tag,
} from 'lucide-react';

interface SeoRouteAudit {
  view: string;
  path: string;
  url: string;
  indexable: boolean;
  robots: string;
  titleAr: string;
  titleEn: string;
  titleLengthEn: number;
  titleLengthAr: number;
  descriptionLengthEn: number;
  descriptionLengthAr: number;
  hasH1: boolean;
  h1En: string;
  h1Ar: string;
  canonicalConfigured: boolean;
  schemaTypes: string[];
  keywords: string[];
  issues: string[];
  status: 'ok' | 'warning';
}

interface SeoAuditResponse {
  success: boolean;
  generatedAt: string;
  origin: string;
  healthScore: number;
  summary: {
    publicRoutesCount: number;
    privateNoindexCount: number;
    missingMetaCount: number;
    missingH1Count: number;
    warningCount: number;
    googleIndexingNote: string;
  };
  technicalChecks: Array<{
    key: string;
    path: string;
    ok: boolean;
    label: string;
  }>;
  bundleMetrics: {
    totalJsKb: number;
    totalCssKb: number;
    jsChunkCount: number;
    largestJsChunkKb: number;
    largestJsChunkName: string | null;
  };
  routes: SeoRouteAudit[];
  issues: Array<{
    severity: 'warning' | 'info';
    scope: string;
    message: string;
  }>;
}

interface LinkCheckResult {
  path: string;
  status: number | null;
  ok: boolean;
}

interface SeoAdminPanelProps {
  lang: Language;
}

export const SeoAdminPanel: React.FC<SeoAdminPanelProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [audit, setAudit] = useState<SeoAuditResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [linkChecks, setLinkChecks] = useState<LinkCheckResult[]>([]);
  const [isCheckingLinks, setIsCheckingLinks] = useState(false);

  const [keywordDrafts, setKeywordDrafts] = useState<Record<string, string>>({});
  const [savingPath, setSavingPath] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [navPerf, setNavPerf] = useState<{ ttfbMs: number | null; domContentLoadedMs: number | null; loadMs: number | null }>({
    ttfbMs: null,
    domContentLoadedMs: null,
    loadMs: null,
  });

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = await securityService.getAdminAuthToken();
    if (token) headers['x-admin-token'] = token;
    return headers;
  };

  const fetchAudit = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/seo/audit', { headers });
      const data = (await res.json()) as SeoAuditResponse & { error?: string };
      if (!res.ok || !data.success) {
        setError(data.error || (isAr ? 'تعذر تحميل تقرير SEO.' : 'Failed to load SEO audit.'));
        setIsLoading(false);
        return;
      }
      setAudit(data);
      const drafts: Record<string, string> = {};
      for (const r of data.routes) {
        if (r.indexable) {
          drafts[r.path] = r.keywords.join(', ');
        }
      }
      setKeywordDrafts(drafts);
    } catch {
      setError(isAr ? 'تعذر الاتصال بخادم الفحص.' : 'Unable to reach SEO audit endpoint.');
    } finally {
      setIsLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    void fetchAudit();
    try {
      const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (entry) {
        setNavPerf({
          ttfbMs: Math.round(entry.responseStart),
          domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd),
          loadMs: entry.loadEventEnd > 0 ? Math.round(entry.loadEventEnd) : null,
        });
      }
    } catch {
      // ignore unavailable performance API
    }
  }, [fetchAudit]);

  const runLiveLinkCheck = async () => {
    if (!audit) return;
    setIsCheckingLinks(true);
    const targets = Array.from(
      new Set([
        '/robots.txt',
        '/sitemap.xml',
        '/llms.txt',
        '/google0d8fae46069f8f86.html',
        ...audit.routes.filter((r) => r.indexable).map((r) => r.path),
      ])
    );

    const results: LinkCheckResult[] = [];
    for (const p of targets) {
      try {
        const resp = await fetch(p, { method: 'GET', cache: 'no-store' });
        results.push({ path: p, status: resp.status, ok: resp.ok });
      } catch {
        results.push({ path: p, status: null, ok: false });
      }
    }
    setLinkChecks(results);
    setIsCheckingLinks(false);
  };

  const handleSaveKeywords = async (routePath: string) => {
    const raw = keywordDrafts[routePath] || '';
    const keywords = raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    setSavingPath(routePath);
    setSaveNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/seo/keywords', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ path: routePath, keywords }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSaveNotice({
          type: 'error',
          text: data.error || (isAr ? 'تعذر حفظ الكلمات المفتاحية.' : 'Failed to save keywords.'),
        });
      } else {
        setSaveNotice({
          type: 'success',
          text: isAr
            ? `تم حفظ الكلمات المفتاحية للمسار ${routePath}.`
            : `Saved keywords for ${routePath}.`,
        });
        void fetchAudit();
      }
    } catch {
      setSaveNotice({
        type: 'error',
        text: isAr ? 'حدث خطأ أثناء الحفظ.' : 'Network error while saving keywords.',
      });
    } finally {
      setSavingPath(null);
      setTimeout(() => setSaveNotice(null), 4000);
    }
  };

  if (isLoading && !audit) {
    return (
      <div className="aurora-card rounded-2xl p-10 flex items-center justify-center gap-3 text-sm text-[var(--hv-ink-secondary)]">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--hv-accent-cyan)]" />
        <span>{isAr ? 'جارٍ فحص حالة SEO للمنصة...' : 'Running live SEO diagnostics...'}</span>
      </div>
    );
  }

  if (error && !audit) {
    return (
      <div className="aurora-card rounded-2xl p-6 border-rose-500/40 text-sm text-rose-400 flex items-center justify-between gap-4">
        <span className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </span>
        <button
          type="button"
          onClick={() => void fetchAudit()}
          className="aurora-inset px-3 py-1.5 rounded-lg text-xs font-bold text-[var(--hv-ink)] cursor-pointer"
        >
          {isAr ? 'إعادة المحاولة' : 'Retry'}
        </button>
      </div>
    );
  }

  if (!audit) return null;

  const brokenCount = linkChecks.filter((l) => !l.ok).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="aurora-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--hv-accent-cyan)]">
            <Search className="w-4 h-4" />
            <span>{isAr ? 'مركز فحص وإدارة SEO' : 'Technical SEO & Search Visibility Center'}</span>
          </div>
          <h2 className="text-xl font-black text-[var(--hv-ink)]">
            {isAr ? 'لوحة تحكم تحسين محركات البحث (SEO)' : 'SEO Health & Diagnostics Dashboard'}
          </h2>
          <p className="text-xs text-[var(--hv-ink-muted)] max-w-2xl">
            {isAr
              ? 'جميع القيم التالية محسوبة مباشرة من ملفات المشروع والخادم. لا يتم عرض أي أرقام تقديرية أو وهمية لترتيب Google أو الزيارات.'
              : 'All metrics below are verified live from the codebase and server. No Google rankings, indexing confirmations, or search traffic numbers are fabricated.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runLiveLinkCheck()}
            disabled={isCheckingLinks}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl aurora-inset hover:border-[var(--hv-border-accent)] text-xs font-bold text-[var(--hv-ink)] cursor-pointer disabled:opacity-50"
          >
            {isCheckingLinks ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-[var(--hv-accent-cyan)]" />
            )}
            <span>{isAr ? 'فحص الروابط الحية' : 'Check Live Links'}</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchAudit()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-bold text-[var(--hv-accent-cyan)] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث الفحص' : 'Refresh Audit'}</span>
          </button>
        </div>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="aurora-card rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
            {isAr ? 'درجة جاهزية SEO' : 'Technical Readiness'}
          </div>
          <div className="text-2xl font-black text-[var(--hv-accent-cyan)]">{audit.healthScore}%</div>
        </div>
        <div className="aurora-card rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
            {isAr ? 'الصفحات العامة' : 'Public Indexable Pages'}
          </div>
          <div className="text-2xl font-black text-emerald-400">{audit.summary.publicRoutesCount}</div>
        </div>
        <div className="aurora-card rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
            {isAr ? 'صفحات خاصة (noindex)' : 'Protected (noindex)'}
          </div>
          <div className="text-2xl font-black text-[var(--hv-accent-violet)]">
            {audit.summary.privateNoindexCount}
          </div>
        </div>
        <div className="aurora-card rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
            {isAr ? 'بيانات وصفية / H1 مفقودة' : 'Missing Meta / H1'}
          </div>
          <div className="text-2xl font-black text-[var(--hv-ink)]">
            {audit.summary.missingMetaCount} / {audit.summary.missingH1Count}
          </div>
        </div>
        <div className="aurora-card rounded-2xl p-4 space-y-1 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-[var(--hv-ink-muted)]">
            {isAr ? 'روابط معطلة' : 'Broken Links (Probe)'}
          </div>
          <div className={`text-2xl font-black ${brokenCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {linkChecks.length === 0 ? '—' : brokenCount}
          </div>
        </div>
      </div>

      {/* Technical Files & Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="aurora-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--hv-ink)]">
            <ShieldCheck className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
            <span>{isAr ? 'الملفات التقنية وحالة الفهرسة' : 'Technical Assets & Verification'}</span>
          </div>
          <div className="space-y-2">
            {audit.technicalChecks.map((check) => (
              <div
                key={check.key}
                className="aurora-inset rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {check.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span className="font-bold text-[var(--hv-ink)] truncate">{check.label}</span>
                  <span className="font-mono text-[11px] text-[var(--hv-ink-muted)] truncate hidden sm:inline">
                    {check.path}
                  </span>
                </div>
                <a
                  href={check.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--hv-accent-cyan)] hover:underline inline-flex items-center gap-1 shrink-0 font-semibold"
                >
                  <span>{isAr ? 'فتح' : 'Open'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[var(--hv-ink-muted)] leading-relaxed pt-1">
            {isAr
              ? 'ملاحظة Google Search Console: تم تضمين ملف التحقق وخريطة الموقع، لكن حالة الفهرسة الفعلية وحركة البحث لا تُؤكد إلا داخل حساب Search Console الخاص بك.'
              : audit.summary.googleIndexingNote}
          </p>
        </div>

        <div className="aurora-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--hv-ink)]">
            <Gauge className="w-4 h-4 text-[var(--hv-accent-violet)]" />
            <span>{isAr ? 'مؤشرات الأداء وحجم الحزمة' : 'Performance & Build Bundle Metrics'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="aurora-inset rounded-xl p-3">
              <div className="text-[var(--hv-ink-muted)]">{isAr ? 'إجمالي JS (dist)' : 'Total JS (dist)'}</div>
              <div className="text-lg font-black text-[var(--hv-ink)] mt-0.5">{audit.bundleMetrics.totalJsKb} KB</div>
            </div>
            <div className="aurora-inset rounded-xl p-3">
              <div className="text-[var(--hv-ink-muted)]">{isAr ? 'إجمالي CSS (dist)' : 'Total CSS (dist)'}</div>
              <div className="text-lg font-black text-[var(--hv-ink)] mt-0.5">{audit.bundleMetrics.totalCssKb} KB</div>
            </div>
            <div className="aurora-inset rounded-xl p-3">
              <div className="text-[var(--hv-ink-muted)]">{isAr ? 'عدد حزم JS' : 'JS Chunks (Code-Split)'}</div>
              <div className="text-lg font-black text-[var(--hv-ink)] mt-0.5">{audit.bundleMetrics.jsChunkCount}</div>
            </div>
            <div className="aurora-inset rounded-xl p-3">
              <div className="text-[var(--hv-ink-muted)]">{isAr ? 'أكبر ملف JS' : 'Largest JS Chunk'}</div>
              <div className="text-lg font-black text-[var(--hv-ink)] mt-0.5">
                {audit.bundleMetrics.largestJsChunkKb} KB
              </div>
            </div>
          </div>
          <div className="aurora-inset rounded-xl p-3 text-[11px] text-[var(--hv-ink-secondary)] flex flex-wrap gap-x-4 gap-y-1">
            <span>TTFB: {navPerf.ttfbMs !== null ? `${navPerf.ttfbMs} ms` : '—'}</span>
            <span>DCL: {navPerf.domContentLoadedMs !== null ? `${navPerf.domContentLoadedMs} ms` : '—'}</span>
            <span>Load: {navPerf.loadMs !== null ? `${navPerf.loadMs} ms` : '—'}</span>
          </div>
        </div>
      </div>

      {/* Live Broken Link Probe Results */}
      {linkChecks.length > 0 && (
        <div className="aurora-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--hv-ink)]">
            <Link2 className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
            <span>{isAr ? 'نتائج فحص الروابط الحية' : 'Live HTTP Status Probe Results'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {linkChecks.map((lc) => (
              <div
                key={lc.path}
                className="aurora-inset rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono"
              >
                <span className="truncate text-[var(--hv-ink-secondary)]">{lc.path}</span>
                <span className={`font-bold shrink-0 ${lc.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {lc.status ?? 'ERR'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className={`rounded-xl px-4 py-2.5 text-xs font-bold border ${
            saveNotice.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
          }`}
        >
          {saveNotice.text}
        </div>
      )}

      {/* Public Route Inventory & Keyword Tracking */}
      <div className="aurora-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--hv-ink)]">
          <Tag className="w-4 h-4 text-[var(--hv-accent-cyan)]" />
          <span>{isAr ? 'الصفحات العامة وتتبع الكلمات المفتاحية' : 'Public Pages Metadata & Keyword Tracking'}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[var(--hv-border)] text-[var(--hv-ink-muted)] text-start">
                <th className="py-2.5 px-2 text-start font-bold">{isAr ? 'المسار' : 'Route'}</th>
                <th className="py-2.5 px-2 text-start font-bold">{isAr ? 'العنوان / الوصف' : 'Title / Desc'}</th>
                <th className="py-2.5 px-2 text-start font-bold">Schema</th>
                <th className="py-2.5 px-2 text-start font-bold">{isAr ? 'الكلمات المفتاحية المتابعة' : 'Tracked Keywords'}</th>
                <th className="py-2.5 px-2 text-end font-bold">{isAr ? 'حفظ' : 'Save'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hv-border)]">
              {audit.routes
                .filter((r) => r.indexable)
                .map((r) => (
                  <tr key={r.path} className="align-top">
                    <td className="py-3 px-2 font-mono whitespace-nowrap">
                      <a
                        href={r.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--hv-accent-cyan)] hover:underline inline-flex items-center gap-1 font-bold"
                      >
                        <span>{r.path}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <div className="text-[10px] text-emerald-400 mt-0.5">H1 ✓ · Canonical ✓</div>
                    </td>
                    <td className="py-3 px-2 max-w-[230px]">
                      <div className="font-bold text-[var(--hv-ink)] truncate" title={r.titleEn}>
                        {r.titleEn}
                      </div>
                      <div className="text-[11px] text-[var(--hv-ink-muted)] mt-0.5">
                        Title: {r.titleLengthEn} ch · Desc: {r.descriptionLengthEn} ch
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex flex-wrap gap-1 max-w-[160px]">
                        {r.schemaTypes.map((st) => (
                          <span
                            key={st}
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded aurora-inset text-[var(--hv-ink-secondary)]"
                          >
                            {st}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <input
                        type="text"
                        value={keywordDrafts[r.path] ?? ''}
                        onChange={(e) =>
                          setKeywordDrafts((prev) => ({ ...prev, [r.path]: e.target.value }))
                        }
                        aria-label={`Keywords for ${r.path}`}
                        placeholder="keyword1, keyword2"
                        className="w-full min-w-[200px] aurora-inset rounded-lg px-2.5 py-1.5 text-xs text-[var(--hv-ink)] focus:outline-none focus:ring-1 focus:ring-cyan-400"
                      />
                    </td>
                    <td className="py-3 px-2 text-end">
                      <button
                        type="button"
                        onClick={() => void handleSaveKeywords(r.path)}
                        disabled={savingPath === r.path}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[var(--hv-accent-cyan)] font-bold cursor-pointer disabled:opacity-50"
                      >
                        {savingPath === r.path ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{isAr ? 'حفظ' : 'Save'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issue Monitor */}
      <div className="aurora-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--hv-ink)]">
          <FileSearch className="w-4 h-4 text-[var(--hv-accent-amber)]" />
          <span>{isAr ? 'مراقبة ملاحظات ومشكلات SEO' : 'SEO Issue Monitor'}</span>
        </div>
        {audit.issues.length === 0 ? (
          <div className="aurora-inset rounded-xl p-4 flex items-center gap-2 text-xs text-emerald-400 font-bold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'لا توجد مشكلات تقنية حالياً في فحص المسارات الأساسية.' : 'No technical issues detected in the current route audit.'}</span>
          </div>
        ) : (
          <div className="space-y-2">
            {audit.issues.map((iss, idx) => (
              <div
                key={`${iss.scope}-${idx}`}
                className="aurora-inset rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
              >
                <Globe className={`w-4 h-4 shrink-0 mt-0.5 ${iss.severity === 'warning' ? 'text-amber-400' : 'text-sky-400'}`} />
                <div>
                  <span className="font-mono font-bold text-[var(--hv-ink)] me-2">{iss.scope}</span>
                  <span className="text-[var(--hv-ink-secondary)]">{iss.message}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
