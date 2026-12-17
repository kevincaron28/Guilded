import { localizedHref } from '../site/nav.mjs';
import { decodeHTML } from 'entities';
import { GUIDE_REDIRECTS } from '../site/static-redirects.mjs';

/** Static-page redirects applied before an asset is read.
 * /editions/ is the old one-card chooser; the downloads are on /download/.
 * /editions/forever/ stays a real page. Old PoE2 and Diablo pages live on Quebec Gold.
 * Query (including ?lang=) is kept. worker/index.mjs is left to the mobile-launch PR.
 * @param {URL} url
 * @returns {string | null}
 */
// The table lives in site/static-redirects.mjs so the site build can leave redirecting pages out of the sitemap.


// French copies live at /fr/<same path>. Data pages, the companion and edition roots stay on ?lang=
// because the Worker routes those itself (worker/index.mjs, PR #345).
const FRENCH_SKIP = /^\/(?:companion|forever|classic-era|tbc|mists|retail|leaderboards|recruitment|players|me|auth|g|health|api|downloads)(?:\/|$)/;

function isFolderPage(pathname) {
  if (FRENCH_SKIP.test(pathname)) return false;
  if (pathname === "/") return true;
  if (/\.(?:css|js|mjs|json|png|jpe?g|gif|webp|svg|ico|woff2?|map|txt|xml)$/i.test(pathname)) return false;
  return pathname.endsWith("/") || pathname.endsWith(".html") || !pathname.split("/").pop().includes(".");
}

function stripFr(pathname) {
  if (pathname === "/fr" || pathname === "/fr/") return "/";
  if (pathname.startsWith("/fr/")) return pathname.slice(3);
  return null;
}

function toFr(pathname) {
  if (pathname === "/fr" || pathname.startsWith("/fr/")) return pathname.endsWith("/") || pathname.includes(".") ? pathname : `${pathname}/`;
  if (pathname === "/") return "/fr/";
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  // A clean page address without its slash (/docs/PRIVACY) is served in French at /fr/docs/PRIVACY/ (staticRedirect moves
  // the slashless form there). Name that address directly, so the French canonical, og:url and redirects match the sitemap
  // and the English page's hreflang (scripts/build-site.mjs) instead of pointing at a redirect.
  return `/fr${path.endsWith("/") || path.split("/").pop().includes(".") ? path : `${path}/`}`;
}

function searchWithoutLang(url) {
  const query = new URLSearchParams(url.searchParams);
  query.delete("lang");
  const rest = query.toString();
  return rest ? `?${rest}` : "";
}

export function staticRedirect(url) {
  if (/^\/quebec-gold\/(?:poe2|diablo)\/?$/.test(url.pathname)) return `/quebec-gold/${url.search}`;
  // /editions/forever/ stays a real page: the Worker already sends removed-edition addresses there
  // in one hop (worker/index.mjs, owned by PR #345).
  const stripped = stripFr(url.pathname);
  const path = stripped ?? url.pathname;
  const french = stripped !== null || url.searchParams.get("lang") === "fr";
  let target = null;
  if (GUIDE_REDIRECTS[path]) target = GUIDE_REDIRECTS[path];
  if (target) {
    const dest = french && isFolderPage(target) ? toFr(target) : target;
    const search = dest.startsWith("/fr") ? searchWithoutLang(url) : url.search;
    return `${dest}${search}`;
  }
  if (stripped === null && url.searchParams.get("lang") === "fr" && isFolderPage(path)) {
    const normalized = path === "/" || path.endsWith("/") || path.endsWith(".html") ? path : `${path}/`;
    return `${toFr(normalized)}${searchWithoutLang(url)}`;
  }
  if (stripped !== null && isFolderPage(path) && path !== "/" && !path.endsWith("/") && !path.endsWith(".html")) {
    return `${toFr(`${path}/`)}${searchWithoutLang(url)}`;
  }
  return null;
}

// The guides built from docs/*.md are files one folder deep (/docs/PRIVACY.html, links written as ../guide/start/), but their
// French copy is served one folder deeper, at /fr/docs/PRIVACY/. Resolved from there, ../guide/start/ became
// /fr/docs/guide/start/, a 404 (Google listed them, 17 December 2026). On such a page a relative address is resolved from the
// English page instead and written as an absolute one. Bare #fragments stay as they are.
export function frenchDocsHref(href, strippedPath) {
  const page = /^\/docs\/[^/]+\/$/.test(strippedPath || "") ? strippedPath.slice(0, -1) : null;
  if (!page || !href || /^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(href)) return href;
  const url = new URL(href, `https://guilded.invalid${page}`);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function languageUrl(raw, language) {
  const target = new URL(decodeHTML(raw));
  if (language === "fr" && isFolderPage(target.pathname)) {
    target.pathname = toFr(target.pathname);
    target.searchParams.delete("lang");
  } else if (language === "fr") target.searchParams.set("lang", "fr");
  else target.searchParams.delete("lang");
  return target.href;
}

// Translate the authored bilingual markup before sending HTML to crawlers and
// browsers. User-generated bot pages retain their own server-side translations.
// An address nobody serves (the Worker and the bot have already passed on it) answers with the styled page built as
// 404.html; wrangler.jsonc keeps not_found_handling "none", because Worker-only addresses must reach the Worker.
async function notFoundPage(request, env, original) {
  const url = new URL(request.url);
  const wantsPage = (request.method === "GET" || request.method === "HEAD") && (request.headers.get("accept") || "").includes("text/html")
    && !/\.[a-z0-9]{2,5}$/i.test(url.pathname) && !url.pathname.startsWith("/api/");
  if (!wantsPage) return original;
  for (const path of ["/404", "/404.html"]) {
    const page = await env.ASSETS.fetch(new Request(new URL(path, url), { method: "GET" }));
    if (page.status === 200) return new Response(request.method === "HEAD" ? null : page.body, { status: 404, headers: page.headers });
  }
  return original;
}

export async function localizedAsset(request, env) {
  const url = new URL(request.url);
  if (request.method === "GET" || request.method === "HEAD") {
    const location = staticRedirect(url);
    if (location) return new Response(null, { status: 301, headers: { location, "cache-control": "public, max-age=86400" } });
  }
  const stripped = stripFr(url.pathname);
  let assetRequest = request;
  let language = url.searchParams.get("lang");
  if (stripped && (request.method === "GET" || request.method === "HEAD")) {
    const assetUrl = new URL(request.url);
    assetUrl.pathname = stripped;
    assetRequest = new Request(assetUrl, { method: request.method });
    language = language || "fr";
  }
  const response = await env.ASSETS.fetch(assetRequest);
  // The asset store's own clean-URL moves (html_handling "auto-trailing-slash": /guide/start -> /guide/start/,
  // /docs/PRIVACY.html -> /docs/PRIVACY) are temporary 307s and cannot be configured: answer them permanently instead.
  // (Addresses the Worker does not run first, wrangler.jsonc run_worker_first, never get here and keep the 307.)
  if (response.status === 307 && response.headers.get("location") && (request.method === "GET" || request.method === "HEAD")) {
    return new Response(null, { status: 301, headers: { location: response.headers.get("location"), "cache-control": "public, max-age=86400" } });
  }
  if (response.status === 404) return notFoundPage(request, env, response);
  if (!['en', 'fr'].includes(language) || !response.headers.get('content-type')?.startsWith('text/html')) return response;
  const rewrite = new HTMLRewriter()
    .on('html', { element(el) { el.setAttribute('lang', language); } })
    .on('[data-en][data-fr]', { element(el) { el.setInnerContent(decodeHTML(el.getAttribute(`data-${language}`))); } })
    .on('[data-language-copy]', { element(el) {
      if (el.getAttribute('data-language-copy') === language) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
    } })
    .on('[data-alt-en][data-alt-fr]', { element(el) { el.setAttribute('alt', decodeHTML(el.getAttribute(`data-alt-${language}`))); } })
    .on('[data-label-en][data-label-fr]', { element(el) { el.setAttribute('aria-label', decodeHTML(el.getAttribute(`data-label-${language}`))); } })
    .on('meta[data-content-en][data-content-fr]', { element(el) { el.setAttribute('content', decodeHTML(el.getAttribute(`data-content-${language}`))); } })
    .on('meta[property="og:url"]', { element(el) { el.setAttribute('content', languageUrl(el.getAttribute('content'), language)); } })
    .on('[data-set-language]', { element(el) { el.setAttribute('aria-pressed', String(el.getAttribute('data-set-language') === language)); } })
    .on('a[href]', { element(el) { el.setAttribute('href', localizedHref(frenchDocsHref(decodeHTML(el.getAttribute('href')), stripped), language)); } })
    .on('link[href], script[src], img[src]', { element(el) {
      for (const name of ['href', 'src']) if (el.hasAttribute(name)) el.setAttribute(name, frenchDocsHref(el.getAttribute(name), stripped));
    } })
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', languageUrl(el.getAttribute('href'), language)); } })
    .on('link[rel="alternate"]', { element(el) {
      if (el.getAttribute('hreflang') === 'fr') el.setAttribute('href', languageUrl(el.getAttribute('href'), 'fr'));
    } });
  const headers = new Headers(response.headers);
  headers.set('content-language', language);
  headers.delete('content-length');
  headers.delete('etag');
  return rewrite.transform(new Response(response.body, { status: response.status, headers }));
}
