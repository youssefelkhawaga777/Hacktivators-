import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildStructuredDataGraph,
  NOT_FOUND_SEO,
  PRIVATE_DISALLOWED_PATHS,
  PUBLIC_INDEXABLE_ROUTES,
  resolveRouteFromPathname,
  SEO_BRAND_NAME,
  SEO_DEFAULT_OG_IMAGE,
  SEO_FAQS,
  SEO_ROUTES,
  SEO_VERIFICATION_FILE,
  SeoRouteDefinition,
} from './src/config/seo.ts';

interface SeoRoutesDeps {
  rootDir: string;
  verifyAdminRequest: (req: express.Request) => Promise<{ authorized: boolean; proofHash?: string }>;
  listFsCollection: (collectionId: string) => Promise<Record<string, any>[]>;
}

interface CachedPublicEntities {
  fetchedAt: number;
  events: Array<{
    name: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    location?: string;
  }>;
  courses: Array<{
    name: string;
    description?: string;
  }>;
}

const ENTITY_CACHE_TTL_MS = 60_000;
const KEYWORDS_FILE_REL = path.join('data', 'seo-keywords.json');

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveOrigin(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = String(req.header('x-forwarded-proto') || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'https';
  const host = String(req.header('x-forwarded-host') || req.header('host') || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function buildSemanticFallbackHtml(route: SeoRouteDefinition): string {
  const navLinks = PUBLIC_INDEXABLE_ROUTES.map(
    (r) => `<a href="${escapeHtml(r.path)}">${escapeHtml(r.h1.en)}</a>`
  ).join(' | ');

  if (!route.indexable) {
    return `<main style="font-family:system-ui,sans-serif;max-width:720px;margin:0 auto;padding:32px 16px;"><h1>${escapeHtml(
      route.h1.ar
    )}</h1><p>${escapeHtml(route.description.ar)}</p><nav aria-label="Primary">${navLinks}</nav></main>`;
  }

  const bulletsHtml =
    route.summaryBullets && route.summaryBullets.length > 0
      ? `<ul>${route.summaryBullets
          .map((b) => `<li>${escapeHtml(b.ar)} — ${escapeHtml(b.en)}</li>`)
          .join('')}</ul>`
      : '';

  const faqHtml =
    route.view === 'faq'
      ? `<section><h2>${escapeHtml('الأسئلة الشائعة / Frequently Asked Questions')}</h2>${SEO_FAQS.map(
          (faq) =>
            `<article><h3>${escapeHtml(faq.question.ar)} / ${escapeHtml(
              faq.question.en
            )}</h3><p>${escapeHtml(faq.answer.ar)}</p><p>${escapeHtml(
              faq.answer.en
            )}</p></article>`
        ).join('')}</section>`
      : '';

  return [
    '<main style="font-family:system-ui,sans-serif;max-width:960px;margin:0 auto;padding:32px 16px;">',
    `<header><h1>${escapeHtml(route.h1.ar)}</h1><p>${escapeHtml(route.description.ar)}</p><p lang="en" dir="ltr">${escapeHtml(route.description.en)}</p></header>`,
    bulletsHtml,
    faqHtml,
    `<nav aria-label="Hacktivators public pages">${navLinks}</nav>`,
    '</main>',
  ].join('');
}

function injectRouteSeoIntoHtml(params: {
  templateHtml: string;
  origin: string;
  route: SeoRouteDefinition;
  publicEntities?: CachedPublicEntities;
}): string {
  const { templateHtml, origin, route, publicEntities } = params;
  const canonicalUrl = `${origin}${route.path}`;
  const ogImage = `${origin}${SEO_DEFAULT_OG_IMAGE}`;
  const title = route.title.ar;
  const description = route.description.ar;
  const robots = route.indexable ? 'index, follow' : 'noindex, nofollow';
  const keywords = route.keywords.map((k) => `${k.ar}, ${k.en}`).join(', ');

  let html = templateHtml;

  // Replace existing title and description cleanly
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );

  // Strip any previously duplicated OG/Twitter/canonical tags from template before injecting authoritative set
  html = html.replace(/<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>\s*/gi, '');
  html = html.replace(/<meta\s+name="twitter:[^"]*"\s+content="[^"]*"\s*\/?>\s*/gi, '');
  html = html.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>\s*/gi, '');
  html = html.replace(/<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>\s*/gi, '');
  html = html.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  html = html.replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>\s*/gi, '');
  html = html.replace(/<script\s+id="hv-jsonld"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const headAdditions: string[] = [
    `<meta name="robots" content="${robots}" />`,
    ...(route.indexable && keywords ? [`<meta name="keywords" content="${escapeHtml(keywords)}" />`] : []),
    ...(route.indexable
      ? [
          `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
          `<link rel="alternate" hreflang="ar" href="${escapeHtml(canonicalUrl)}" />`,
          `<link rel="alternate" hreflang="en" href="${escapeHtml(canonicalUrl)}" />`,
          `<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />`,
        ]
      : []),
    `<meta property="og:type" content="${route.ogType}" />`,
    `<meta property="og:site_name" content="${escapeHtml(SEO_BRAND_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
    `<meta property="og:locale" content="ar_EG" />`,
    `<meta property="og:locale:alternate" content="en_US" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
  ];

  const jsonLd = buildStructuredDataGraph({
    origin,
    route,
    lang: 'ar',
    activeEvents: route.view === 'events' ? publicEntities?.events : undefined,
    activeCourses: route.view === 'academy' ? publicEntities?.courses : undefined,
  });
  if (jsonLd) {
    const safeJson = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
    headAdditions.push(`<script id="hv-jsonld" type="application/ld+json">${safeJson}</script>`);
  }

  html = html.replace('</head>', `    ${headAdditions.join('\n    ')}\n  </head>`);

  // Inject semantic HTML fallback inside <div id="root"> so non-JS crawlers & AI agents read meaningful content immediately
  const semanticBody = buildSemanticFallbackHtml(route);
  html = html.replace(/<div\s+id="root"\s*><\/div>/i, `<div id="root">${semanticBody}</div>`);

  return html;
}

function getBundleMetrics(distDir: string): {
  totalJsKb: number;
  totalCssKb: number;
  jsChunkCount: number;
  largestJsChunkKb: number;
  largestJsChunkName: string | null;
} {
  const assetsDir = path.join(distDir, 'assets');
  let totalJsBytes = 0;
  let totalCssBytes = 0;
  let jsChunkCount = 0;
  let largestJsBytes = 0;
  let largestJsChunkName: string | null = null;

  try {
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir);
      for (const file of files) {
        const full = path.join(assetsDir, file);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        if (file.endsWith('.js')) {
          totalJsBytes += stat.size;
          jsChunkCount += 1;
          if (stat.size > largestJsBytes) {
            largestJsBytes = stat.size;
            largestJsChunkName = file;
          }
        } else if (file.endsWith('.css')) {
          totalCssBytes += stat.size;
        }
      }
    }
  } catch {
    // non-fatal
  }

  return {
    totalJsKb: Math.round((totalJsBytes / 1024) * 10) / 10,
    totalCssKb: Math.round((totalCssBytes / 1024) * 10) / 10,
    jsChunkCount,
    largestJsChunkKb: Math.round((largestJsBytes / 1024) * 10) / 10,
    largestJsChunkName,
  };
}

export function registerSeoRoutes(app: express.Express, deps: SeoRoutesDeps): void {
  const { rootDir, verifyAdminRequest, listFsCollection } = deps;
  const distDir = path.join(rootDir, 'dist');
  const keywordsFilePath = path.join(rootDir, KEYWORDS_FILE_REL);

  let templateCache: { html: string; mtimeMs: number } | null = null;
  let publicEntityCache: CachedPublicEntities | null = null;
  let keywordOverridesMemory: Record<string, string[]> = {};

  try {
    if (fs.existsSync(keywordsFilePath)) {
      const raw = JSON.parse(fs.readFileSync(keywordsFilePath, 'utf-8'));
      if (raw && typeof raw === 'object') {
        keywordOverridesMemory = raw;
      }
    }
  } catch {
    keywordOverridesMemory = {};
  }

  async function getPublicEntities(): Promise<CachedPublicEntities> {
    if (publicEntityCache && Date.now() - publicEntityCache.fetchedAt < ENTITY_CACHE_TTL_MS) {
      return publicEntityCache;
    }

    const fallback: CachedPublicEntities = {
      fetchedAt: Date.now(),
      events: [],
      courses: [],
    };

    try {
      const [eventsRaw, coursesRaw] = await Promise.all([
        listFsCollection('platformEvents').catch(() => []),
        listFsCollection('academyCourses').catch(() => []),
      ]);

      fallback.events = eventsRaw
        .filter((ev) => ev && (ev.status === 'published' || ev.status === 'open' || ev.status === 'active'))
        .slice(0, 8)
        .map((ev) => ({
          name: String(ev.titleEn || ev.titleAr || ev.name || '').trim(),
          description: String(ev.descriptionEn || ev.descriptionAr || '').trim() || undefined,
          startDate: ev.startDate ? String(ev.startDate).trim() : undefined,
          endDate: ev.endDate ? String(ev.endDate).trim() : undefined,
          location: String(ev.locationEn || ev.locationAr || '').trim() || undefined,
        }))
        .filter((ev) => ev.name && ev.startDate);

      fallback.courses = coursesRaw
        .filter((c) => c && c.active !== false && c.published !== false)
        .slice(0, 10)
        .map((c) => ({
          name: String(c.nameEn || c.nameAr || c.title || '').trim(),
          description: String(c.descriptionEn || c.descriptionAr || '').trim() || undefined,
        }))
        .filter((c) => c.name);
    } catch {
      // Safe public fallback: empty lists
    }

    publicEntityCache = fallback;
    return fallback;
  }

  function loadDistTemplate(): string | null {
    const indexPath = path.join(distDir, 'index.html');
    try {
      if (!fs.existsSync(indexPath)) return null;
      const stat = fs.statSync(indexPath);
      if (!templateCache || templateCache.mtimeMs !== stat.mtimeMs) {
        templateCache = {
          html: fs.readFileSync(indexPath, 'utf-8'),
          mtimeMs: stat.mtimeMs,
        };
      }
      return templateCache.html;
    } catch {
      return null;
    }
  }

  // Dynamic robots.txt
  app.get('/robots.txt', (req, res) => {
    const origin = resolveOrigin(req);
    const lines = [
      'User-agent: *',
      'Allow: /',
      ...PRIVATE_DISALLOWED_PATHS.map((p) => `Disallow: ${p}`),
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      `# AI Summary: ${origin}/llms.txt`,
      '',
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(lines.join('\n'));
  });

  // Dynamic sitemap.xml (public indexable routes only)
  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    const urlsXml = PUBLIC_INDEXABLE_ROUTES.map((route) => {
      const loc = `${origin}${route.path}`;
      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        `    <changefreq>${route.changefreq || 'weekly'}</changefreq>`,
        `    <priority>${route.sitemapPriority || '0.7'}</priority>`,
        `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(loc)}" />`,
        '  </url>',
      ].join('\n');
    }).join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      urlsXml,
      '</urlset>',
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(xml);
  });

  // Supplementary AI discovery summary (llms.txt)
  app.get('/llms.txt', (req, res) => {
    const origin = resolveOrigin(req);
    const lines = [
      '# Hacktivators',
      '',
      '> Hacktivators is an educational technology platform and student technology initiative supporting technical events, programming and ICT workshops, live scheduling, attendance, evaluations, certificates, and the TEKVORY educational system.',
      '',
      '## Key Public Pages',
      ...PUBLIC_INDEXABLE_ROUTES.map(
        (r) => `- [${r.h1.en}](${origin}${r.path}): ${r.description.en}`
      ),
      '',
      '## Frequently Asked Questions',
      ...SEO_FAQS.map((f) => `- **${f.question.en}** ${f.answer.en}`),
      '',
      '## Notes',
      '- Interface languages: Arabic (RTL) and English (LTR).',
      '- Private portals (student dashboards, certificates, instructor portals, and admin dashboards) are disallowed from crawling.',
      '',
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(lines.join('\n'));
  });

  // Authenticated Admin SEO Audit endpoint (real verified diagnostics only — zero fabricated rankings/traffic)
  app.get('/api/admin/seo/audit', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ success: false, error: 'Unauthorized administrator request.' });
      }

      const origin = resolveOrigin(req);
      const verificationPathPublic = path.join(rootDir, 'public', SEO_VERIFICATION_FILE.replace(/^\//, ''));
      const verificationPathDist = path.join(distDir, SEO_VERIFICATION_FILE.replace(/^\//, ''));
      const verificationPresent =
        fs.existsSync(verificationPathPublic) || fs.existsSync(verificationPathDist);

      const routeAudits = SEO_ROUTES.map((route) => {
        const titleLenAr = route.title.ar.length;
        const titleLenEn = route.title.en.length;
        const descLenAr = route.description.ar.length;
        const descLenEn = route.description.en.length;
        const hasH1 = Boolean(route.h1.ar.trim() && route.h1.en.trim());
        const issues: string[] = [];

        if (route.indexable) {
          if (titleLenEn < 25 || titleLenEn > 70) issues.push(`EN title length ${titleLenEn} (target 30–65)`);
          if (descLenEn < 90 || descLenEn > 175) issues.push(`EN description length ${descLenEn} (target 120–160)`);
          if (!hasH1) issues.push('Missing H1 definition');
          if (route.schemaTypes.length === 0) issues.push('No Schema.org types mapped');
        }

        const customKeywords = keywordOverridesMemory[route.path];
        const defaultKeywords = route.keywords.map((k) => `${k.en}`);

        return {
          view: route.view,
          path: route.path,
          url: `${origin}${route.path}`,
          indexable: route.indexable,
          robots: route.indexable ? 'index, follow' : 'noindex, nofollow',
          titleAr: route.title.ar,
          titleEn: route.title.en,
          titleLengthEn: titleLenEn,
          titleLengthAr: titleLenAr,
          descriptionLengthEn: descLenEn,
          descriptionLengthAr: descLenAr,
          hasH1,
          h1En: route.h1.en,
          h1Ar: route.h1.ar,
          canonicalConfigured: route.indexable,
          schemaTypes: route.schemaTypes,
          keywords: Array.isArray(customKeywords) ? customKeywords : defaultKeywords,
          issues,
          status: issues.length === 0 ? 'ok' : 'warning',
        };
      });

      const bundleMetrics = getBundleMetrics(distDir);
      const issuesList: Array<{ severity: 'warning' | 'info'; scope: string; message: string }> = [];

      for (const r of routeAudits) {
        for (const iss of r.issues) {
          issuesList.push({ severity: 'warning', scope: r.path, message: iss });
        }
      }
      if (!verificationPresent) {
        issuesList.push({
          severity: 'warning',
          scope: SEO_VERIFICATION_FILE,
          message: 'Google Search Console verification file not found in public/ or dist/.',
        });
      }
      if (bundleMetrics.largestJsChunkKb > 500) {
        issuesList.push({
          severity: 'info',
          scope: 'performance',
          message: `Largest JS chunk (${bundleMetrics.largestJsChunkName || 'bundle'}) is ${bundleMetrics.largestJsChunkKb} KB.`,
        });
      }

      const publicCount = routeAudits.filter((r) => r.indexable).length;
      const missingMetaCount = routeAudits.filter(
        (r) => r.indexable && (r.titleLengthEn === 0 || r.descriptionLengthEn === 0)
      ).length;
      const missingH1Count = routeAudits.filter((r) => r.indexable && !r.hasH1).length;
      const healthyPublicCount = routeAudits.filter((r) => r.indexable && r.issues.length === 0).length;

      const techChecks = [
        { key: 'sitemap', path: '/sitemap.xml', ok: true, label: 'Dynamic XML Sitemap' },
        { key: 'robots', path: '/robots.txt', ok: true, label: 'Dynamic robots.txt' },
        { key: 'llms', path: '/llms.txt', ok: true, label: 'AI Summary (llms.txt)' },
        { key: 'gsc', path: SEO_VERIFICATION_FILE, ok: verificationPresent, label: 'Google Verification File' },
        { key: 'ssr_meta', path: '/', ok: fs.existsSync(path.join(distDir, 'index.html')), label: 'Server Metadata & HTML Fallback' },
      ];
      const passedChecks =
        techChecks.filter((c) => c.ok).length + healthyPublicCount;
      const totalChecks = techChecks.length + publicCount;
      const healthScore = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;

      return res.json({
        success: true,
        generatedAt: new Date().toISOString(),
        origin,
        healthScore,
        summary: {
          publicRoutesCount: publicCount,
          privateNoindexCount: routeAudits.filter((r) => !r.indexable).length,
          missingMetaCount,
          missingH1Count,
          warningCount: issuesList.filter((i) => i.severity === 'warning').length,
          googleIndexingNote: 'External Google indexing & traffic metrics require Google Search Console verification and are not fabricated here.',
        },
        technicalChecks: techChecks,
        bundleMetrics,
        routes: routeAudits,
        issues: issuesList,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'SEO audit failed.' });
    }
  });

  // Save per-page keyword tracking fields (admin only, does not alter Firestore)
  app.put('/api/admin/seo/keywords', async (req, res) => {
    try {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.authorized) {
        return res.status(401).json({ success: false, error: 'Unauthorized administrator request.' });
      }

      const { path: routePath, keywords } = (req.body || {}) as {
        path?: string;
        keywords?: unknown;
      };
      if (!routePath || typeof routePath !== 'string' || !PUBLIC_INDEXABLE_ROUTES.some((r) => r.path === routePath)) {
        return res.status(400).json({ success: false, error: 'Invalid public route path.' });
      }
      if (!Array.isArray(keywords)) {
        return res.status(400).json({ success: false, error: 'Keywords must be an array of strings.' });
      }

      const cleaned = Array.from(
        new Set(
          keywords
            .map((k) => String(k || '').trim().slice(0, 80))
            .filter(Boolean)
        )
      ).slice(0, 15);

      keywordOverridesMemory[routePath] = cleaned;

      try {
        const dir = path.dirname(keywordsFilePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(keywordsFilePath, JSON.stringify(keywordOverridesMemory, null, 2), 'utf-8');
      } catch {
        // Non-fatal on read-only containers; remains in memory
      }

      return res.json({ success: true, path: routePath, keywords: cleaned });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save keywords.' });
    }
  });

  // Helper middleware for production HTML responses with injected metadata, JSON-LD, semantic fallback & real 404s
  app.use((req, res, next) => {
    if (process.env.NODE_ENV !== 'production') return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const reqPath = req.path || '/';
    if (reqPath.startsWith('/api/')) return next();
    // Let static files with extensions (js, css, png, jpg, html like google verification, xml, txt, ico, json) go through express.static
    if (path.extname(reqPath)) return next();

    const template = loadDistTemplate();
    if (!template) return next();

    const origin = resolveOrigin(req);
    const matched = resolveRouteFromPathname(reqPath);
    const isNotFound = matched.view === 'not_found';
    const statusCode = isNotFound ? 404 : 200;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', matched.indexable ? 'index, follow' : 'noindex, nofollow');

    void (async () => {
      const publicEntities =
        matched.view === 'events' || matched.view === 'academy' ? await getPublicEntities() : undefined;
      const html = injectRouteSeoIntoHtml({
        templateHtml: template,
        origin,
        route: isNotFound ? NOT_FOUND_SEO : matched,
        publicEntities,
      });
      res.status(statusCode).send(html);
    })().catch(() => {
      res.status(statusCode).send(
        injectRouteSeoIntoHtml({
          templateHtml: template,
          origin,
          route: isNotFound ? NOT_FOUND_SEO : matched,
        })
      );
    });
  });
}
