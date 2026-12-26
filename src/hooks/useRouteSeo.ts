import { useEffect } from 'react';
import { Language } from '../types';
import {
  buildStructuredDataGraph,
  getSeoRouteByView,
  SEO_BRAND_NAME,
  SEO_DEFAULT_OG_IMAGE,
} from '../config/seo';

const JSONLD_SCRIPT_ID = 'hv-jsonld';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function useRouteSeo(params: {
  currentView: string;
  lang: Language;
  customBrandTitle?: string;
}): void {
  const { currentView, lang, customBrandTitle } = params;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const route = getSeoRouteByView(currentView);
    const origin = window.location.origin;
    const canonicalUrl = route.indexable
      ? `${origin}${route.path}`
      : `${origin}${window.location.pathname || route.path}`;

    const pageTitle =
      currentView === 'welcome' && customBrandTitle
        ? `${customBrandTitle} — ${lang === 'ar' ? 'منصة التكنولوجيا التعليمية والفعاليات' : 'Educational Technology & Events Platform'}`
        : route.title[lang];

    const description = route.description[lang];
    const robots = route.indexable ? 'index, follow' : 'noindex, nofollow';
    const ogImage = `${origin}${SEO_DEFAULT_OG_IMAGE}`;
    const keywords = route.keywords.map((k) => k[lang]).filter(Boolean).join(', ');

    document.title = pageTitle;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);

    if (keywords) {
      upsertMeta('name', 'keywords', keywords);
    } else {
      const existingKw = document.querySelector('meta[name="keywords"]');
      if (existingKw) existingKw.remove();
    }

    // OpenGraph
    upsertMeta('property', 'og:type', route.ogType);
    upsertMeta('property', 'og:site_name', SEO_BRAND_NAME);
    upsertMeta('property', 'og:title', pageTitle);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', ogImage);
    upsertMeta('property', 'og:locale', lang === 'ar' ? 'ar_EG' : 'en_US');
    upsertMeta('property', 'og:locale:alternate', lang === 'ar' ? 'en_US' : 'ar_EG');

    // Twitter Cards
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', pageTitle);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', ogImage);

    // Canonical & hreflang alternates (only indexable routes get canonical/alternates)
    if (route.indexable) {
      upsertLink('canonical', canonicalUrl);
      upsertLink('alternate', canonicalUrl, 'ar');
      upsertLink('alternate', canonicalUrl, 'en');
      upsertLink('alternate', canonicalUrl, 'x-default');
    } else {
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.remove();
      document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((n) => n.remove());
    }

    // Deduplicated Schema.org JSON-LD
    const graph = buildStructuredDataGraph({ origin, route, lang });
    const existingScript = document.getElementById(JSONLD_SCRIPT_ID);
    if (!graph) {
      if (existingScript) existingScript.remove();
      return;
    }

    let scriptEl = existingScript as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = JSONLD_SCRIPT_ID;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(graph);
  }, [currentView, lang, customBrandTitle]);
}
