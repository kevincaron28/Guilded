// Consent-gated Google AdSense (docs/plans/ADS_CONSENT.md). Everything here is OFF until the Worker variable
// GUILDED_ADS is "on" (Cloudflare → guilded-wow → Settings → Variables; keep_vars is true so deploys keep it). The Worker
// answers every public page, static or bot-rendered, so this one switch covers both. Only ads.txt is always live (inert).
import { splitEditionPath } from "../site/nav.mjs";
import { CONSENT_SCRIPT } from "./consent-script.mjs";

export const ADS_TXT = "google.com, pub-6948243189424271, DIRECT, f08c47fec0942fa0\n";
export const adsOn = (env) => String(env?.GUILDED_ADS ?? "").trim().toLowerCase() === "on";

const CREATOR_HOSTS = ["kcaron.top", "www.kcaron.top"];
// Public reading pages only (AdSense "low value content" review, 5 Dec 2026): the home page, the guides hub, the content
// guides, the command reference and the player articles. Never downloads, the companion, install, sign-in, accounts,
// officers, anything a program fetches, nor the data pages (leaderboards, players, guild pages), which are mostly tables.
const GUIDES = /^\/(?:guide\/(?:|dungeons\/?|epgp\/?|discord-bot\/?|link-character\/?|troubleshooting\/?)|reference\/?)$/;
const ARTICLES = /^\/articles\/(?:[a-z0-9-]{1,60}\/?)?$/;
const FILE = /\.[a-z0-9]{2,5}$/i;

export function adPage(url) {
  if (CREATOR_HOSTS.includes(url.hostname)) return url.pathname === "/" || url.pathname === "/creator" || url.pathname.startsWith("/creator/");
  let path = url.pathname;
  if (path === "/fr" || path.startsWith("/fr/")) path = path.slice(3) || "/";
  if (path === "/") return true;
  const section = splitEditionPath(path);
  const page = section?.rest ? section.rest : path;
  if (FILE.test(page)) return false;
  return GUIDES.test(page) || ARTICLES.test(page);
}

// A page that asks search engines not to index it never gets ads, whatever its address.
const NOINDEX = /<meta\s+name="robots"\s+content="[^"]*noindex/i;

// Google's ad hosts, added only to the pages above.
const AD_HOSTS = {
  "script-src": ["https://pagead2.googlesyndication.com", "https://*.googlesyndication.com", "https://*.adtrafficquality.google", "https://www.googletagservices.com", "https://*.google.com"],
  "frame-src": ["https://googleads.g.doubleclick.net", "https://*.googlesyndication.com", "https://*.doubleclick.net", "https://*.google.com", "https://*.adtrafficquality.google"],
  "connect-src": ["https://pagead2.googlesyndication.com", "https://*.googlesyndication.com", "https://*.google.com", "https://*.doubleclick.net", "https://*.adtrafficquality.google"],
  "img-src": ["https:"]
};
export function adsCsp(policy) {
  const directives = new Map();
  for (const part of String(policy ?? "").split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) directives.set(name.toLowerCase(), values);
  }
  const fallback = (directives.get("default-src") ?? ["'self'"]).filter((value) => value !== "'none'");
  for (const [name, hosts] of Object.entries(AD_HOSTS)) {
    const base = directives.get(name) ?? (name === "frame-src" ? [] : fallback);
    const merged = [...base, ...hosts.filter((host) => !base.includes(host))];
    directives.set(name, name === "script-src" && !merged.includes("'self'") ? ["'self'", ...merged] : merged);
  }
  if (!directives.has("style-src")) directives.set("style-src", ["'unsafe-inline'"]);
  return [...directives].map(([name, values]) => [name, ...values].join(" ")).join("; ");
}

export const adsTxtResponse = (request) => new Response(request.method === "HEAD" ? null : ADS_TXT, {
  headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" }
});
// Loaded synchronously in <head> before the AdSense loader: non-personalised ads unless the visitor accepted.
export const ADS_CLIENT = "ca-pub-6948243189424271";
export const ADS_CONFIG_SCRIPT = `(function(){var w=window,c=null;w.adsbygoogle=w.adsbygoogle||[];try{c=w.localStorage.getItem("guilded_ad_consent")}catch(e){}if(c!=="accept")w.adsbygoogle.requestNonPersonalizedAds=1;})();\n`;
export const ADS_HEAD = `<script src="/ads-config.js"></script><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADS_CLIENT}" crossorigin="anonymous"></script>`;
export const adsConfigResponse = (request) => new Response(request.method === "HEAD" ? null : ADS_CONFIG_SCRIPT, {
  headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" }
});
export const consentScriptResponse = (request) => new Response(request.method === "HEAD" ? null : CONSENT_SCRIPT, {
  headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" }
});

// Supporters (src/services/supporters.ts, docs/plans/SUPPORTER_REMOVES_ADS.md): the bot sets this cookie on a signed-in supporter's
// page views, and no page gets the ad script for that browser. It is not signed: setting it by hand only hides ads for oneself.
export const NO_ADS_COOKIE = "__Host-guilded_noads";
export const supporterBrowser = (request) => new RegExp(`(?:^|;\\s*)${NO_ADS_COOKIE}=1(?:;|$)`).test(request.headers.get("cookie") ?? "");

// A page view on an ad page gets the AdSense loader in <head> (non-personalised until Accept), the banner script and the
// wider CSP; everything else passes untouched.
export async function withAds(request, env, response, url = new URL(request.url)) {
  if (!adsOn(env) || request.method !== "GET" || response.status !== 200 || supporterBrowser(request)) return response;
  if (!(response.headers.get("content-type") ?? "").includes("text/html") || !adPage(url)) return response;
  const html = await response.text();
  if (NOINDEX.test(html)) return new Response(html, { status: response.status, statusText: response.statusText, headers: response.headers });
  const tag = '<script src="/consent.js" defer></script>';
  const withHead = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${ADS_HEAD}</head>`) : ADS_HEAD + html;
  const body = /<\/body>/i.test(withHead) ? withHead.replace(/<\/body>/i, () => `${tag}</body>`) : withHead + tag;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  if (headers.has("content-security-policy")) headers.set("content-security-policy", adsCsp(headers.get("content-security-policy")));
  return new Response(body, { status: 200, headers });
}
