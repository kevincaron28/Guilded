// One public address; personal pairing and guild authorization remain on the bot.
import { createOwnerResources } from "./private-resources.mjs";
import { localizedAsset } from "./localized-assets.mjs";
import { editionSection, splitEditionPath } from "../site/nav.mjs";
import { POE_ENABLED } from "../companion/active-games.mjs";
import { adsConfigResponse, adsOn, adsTxtResponse, consentScriptResponse, withAds } from "./ads.mjs";
import { countVisit } from "./visits.mjs";

// WoW Forever's section (/forever/, /forever/leaderboards/...: site/nav.mjs). The cookie remembered a
// visitor's edition when there were several; only Forever is recognized now.
const EDITION_COOKIE = "guilded_edition";
function rememberedEdition(request) {
  const match = /(?:^|;\s*)guilded_edition=([a-z-]{1,20})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  return editionSection(match?.[1]);
}
const editionCookie = (slug) => `${EDITION_COOKIE}=${slug}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`;

const ownerResources = createOwnerResources({ resources: [
  { filename: "approved-brand-kit-v2.zip", key: "brand/approved-v2/kit.zip", type: "application/zip", title: "Approved brand kit v2", description: "Original ribbon logo, transparent emblem, brand styles and usage guide." },
  { filename: "discord-channel-copy.md", key: "discord/channel-copy.md", type: "text/markdown; charset=utf-8", title: "Discord channel copy — EN / FR", description: "Bilingual channel descriptions and reporting guidance." },
  { filename: "discord-topics-pins.json", key: "discord/topics-pins.json", type: "application/json", title: "Discord topics and pins", description: "Structured copy for the community channels." },
  { filename: "discord-research.md", key: "discord/research.md", type: "text/markdown; charset=utf-8", title: "Discord design research", description: "Public-source references behind the community structure." },
  { filename: "00-wow-forever-teaser_en_9x16.mp4", key: "clips/00-wow-forever-teaser_en_9x16.mp4", type: "video/mp4", title: "Promo clip: WoW Forever teaser (EN, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "00-wow-forever-teaser_fr_9x16.mp4", key: "clips/00-wow-forever-teaser_fr_9x16.mp4", type: "video/mp4", title: "Promo clip: Teaser WoW Forever (FR, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "01-epgp-loot_en_9x16.mp4", key: "clips/01-epgp-loot_en_9x16.mp4", type: "video/mp4", title: "Promo clip: EP/GP and loot (EN, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "01-epgp-loot_fr_9x16.mp4", key: "clips/01-epgp-loot_fr_9x16.mp4", type: "video/mp4", title: "Promo clip: EP/GP et butin (FR, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "02-crafters-readiness_en_9x16.mp4", key: "clips/02-crafters-readiness_en_9x16.mp4", type: "video/mp4", title: "Promo clip: Crafters and readiness (EN, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "02-crafters-readiness_fr_9x16.mp4", key: "clips/02-crafters-readiness_fr_9x16.mp4", type: "video/mp4", title: "Promo clip: Artisans et préparation (FR, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "03-dungeons_en_9x16.mp4", key: "clips/03-dungeons_en_9x16.mp4", type: "video/mp4", title: "Promo clip: Dungeons (EN, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "03-dungeons_fr_9x16.mp4", key: "clips/03-dungeons_fr_9x16.mp4", type: "video/mp4", title: "Promo clip: Donjons (FR, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "04-discord-signups_en_9x16.mp4", key: "clips/04-discord-signups_en_9x16.mp4", type: "video/mp4", title: "Promo clip: Discord and sign-ups (EN, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "04-discord-signups_fr_9x16.mp4", key: "clips/04-discord-signups_fr_9x16.mp4", type: "video/mp4", title: "Promo clip: Discord et inscriptions (FR, vertical)", description: "Vertical 1080x1920 clip for TikTok, Reels and Shorts. Addon screenshots, not gameplay footage." },
  { filename: "promo-captions.txt", key: "clips/captions.txt", type: "text/plain; charset=utf-8", title: "Promo clip captions", description: "Captions and hashtags in English and French for each clip." }
] });
// The bot's address. GUILDED_ORIGIN_URL (a Worker variable) can name a hostname in the site owner's
// own DNS zone; the free DuckDNS name stays as the fallback. Cloudflare sometimes fails to look up
// the DuckDNS name (error 1016, status 530): docs/SITE_RELIABILITY_2026-10-29.md.
const defaultOrigin = "https://guildedqc.duckdns.org";
function botOrigins(env) {
  const list = [];
  try {
    const configured = new URL(env.GUILDED_ORIGIN_URL ?? "");
    if (configured.protocol === "https:" && !configured.username && !configured.password && configured.pathname === "/" && !configured.search && !configured.hash) list.push(configured.origin);
  } catch { /* not configured */ }
  if (!list.includes(defaultOrigin)) list.push(defaultOrigin);
  return list;
}
const ATTEMPTS = 3;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
// Public data pages (leaderboards, player and run pages) are kept so a bot restart or a short database outage shows the last
// good copy instead of a 502/503 (docs/plans/POLISH_AUDIT_2026-11-20.md item 2). Only anonymous GET page views are stored.
export const PAGE_FRESH_SECONDS = 60;
export const PAGE_STALE_SECONDS = 24 * 3600;
/* global caches */
const ORIGIN_FAILURES = new Set([502, 503, 504, 530]);
const SESSION_COOKIE_NAME = "__Host-guilded_session";
// The Worker is cut off after about 20 seconds (CLAUDE.md): retries share one budget.
const ORIGIN_BUDGET_MS = 17_000;
export function pageCacheKey(request, url, pagePath) {
  if (request.method !== "GET" || !/^\/(?:leaderboards|players)(?:\/|$)/.test(pagePath)) return null;
  if (!(request.headers.get("accept") ?? "").includes("text/html")) return null;
  // A signed-in visitor's page can differ (their own character, menus): never stored, never answered from a copy.
  if (request.headers.has("authorization") || request.headers.get("cookie")?.includes(SESSION_COOKIE_NAME)) return null;
  const chosen = url.searchParams.get("lang");
  const fr = chosen === "fr" || (chosen !== "en" && /^\s*fr\b/i.test(request.headers.get("accept-language") ?? ""));
  const key = new URL(url.origin + url.pathname + url.search);
  // A ?ref= source tag (marketing links) never changes the page: one cached copy serves every source.
  key.searchParams.delete("ref");
  key.searchParams.set("__wl", fr ? "fr" : "en");
  return new Request(key.href);
}
async function cacheLookup(key) {
  try {
    const hit = await caches.default.match(key);
    if (!hit) return null;
    const age = (Date.now() - Number(hit.headers.get("x-guilded-stored-at") ?? 0)) / 1000;
    return age >= 0 && age <= PAGE_STALE_SECONDS ? { response: hit, age } : null;
  } catch { return null; }
}
function cacheStore(ctx, key, response) {
  try {
    const headers = new Headers(response.headers);
    headers.set("x-guilded-stored-at", String(Date.now()));
    headers.set("cache-control", `public, max-age=${PAGE_STALE_SECONDS}`);
    const put = caches.default.put(key, new Response(response.body, { status: 200, headers })).catch(() => {});
    ctx?.waitUntil?.(put);
  } catch { /* no cache available: pages still load from the bot */ }
}
function servedFromCache(request, hit, stale) {
  const headers = new Headers(hit.headers);
  headers.delete("x-guilded-stored-at");
  headers.set("cache-control", "no-store");
  headers.set("x-guilded-cache", stale ? "stale" : "fresh");
  return new Response(request.method === "HEAD" ? null : hit.body, { status: 200, headers });
}
const apiMethods = new Map([
  ["/api/v1/addon-imports", ["POST"]],
  ["/api/v1/addon-pairings", ["POST"]],
  // Zero-setup companion (docs/ZERO_SETUP_COMPANION.md): device key, unsigned uploads, claim after sign-in.
  ["/api/v1/device/register", ["POST"]],
  ["/api/v1/device/uploads", ["POST"]],
  ["/api/v1/device/claim", ["POST"]],
  ["/api/v1/public-runs", ["POST"]],
  // Ko-fi payments (src/services/kofi-webhook.ts): the bot checks Ko-fi's verification token.
  ["/api/v1/kofi-webhook", ["POST"]],
  ["/api/v1/standings", ["GET"]],
  // 8.5: the Google Sheets statistics feed (IMPORTDATA); the key travels in the query and is checked by the bot.
  ["/api/v1/stats-feed", ["GET"]],
  ["/api/v1/poe/visits", ["GET", "POST"]],
  ["/api/v1/poe/levels", ["POST"]],
  ["/api/v1/poe/status", ["GET"]],
  ["/api/v1/companion/logout", ["POST"]],
  ["/api/v1/companion/leave", ["POST"]],
  // Delete my data from the phone app (and the companion): the member's own sign-in plus the confirm word.
  ["/api/v1/companion/delete-my-data", ["POST"]],
  ["/api/v1/companion/sign-in", ["POST"]],
  ["/api/v1/companion/sign-in/poll", ["POST"]],
  ["/api/v1/companion/renew", ["POST"]],
  ["/api/v1/mobile/device", ["GET", "POST"]],
  // Phone raid alerts (4 Dec 2026): an officer's view of one raid's sign-ups and "Send a reminder" (the bot checks the officer role).
  ["/api/v1/mobile/raid-roster", ["GET"]],
  ["/api/v1/mobile/raid-reminder", ["POST"]],
  // Phone officer tools (December 2026): raid templates, post a raid from one, start a raid and take attendance.
  ["/api/v1/mobile/raid-templates", ["GET"]],
  ["/api/v1/mobile/raid-create", ["POST"]],
  ["/api/v1/mobile/raid-attendance", ["GET", "POST"]],
  // Phone app 0.4.0: "Send error report" on its friendly error screen (a person taps it; nothing is sent automatically).
  ["/api/v1/mobile/report", ["POST"]],
  // 8.5 Track L: who is signed in and the join invite for the member's in-game guild.
  ["/api/v1/companion/me", ["GET"]],
  // One-click claim: the characters this PC's zero-setup install reported, offered to the signed-in member (Link / Not now).
  ["/api/v1/companion/claim-offers", ["GET", "POST"]],
  // Phone badge album: the signed-in member's own achievements (read-only).
  ["/api/v1/companion/achievements", ["GET"]],
  // Phone app 0.5.0: my characters (Make main, Unlink) and my promotion progress, the member's own data under the companion sign-in.
  ["/api/v1/me/market-ledger", ["POST"]],
  // GoldCandle prices shared between guildmates (GP8): the member's own scans in, the guild's freshest prices out.
  ["/api/v1/me/goldcandle-prices", ["POST"]],
  ["/api/v1/goldcandle/ledger", ["GET"]],
  ["/api/v1/me/characters", ["GET"]],
  ["/api/v1/me/characters/main", ["POST"]],
  ["/api/v1/me/characters/unlink", ["POST"]],
  ["/api/v1/me/promotion", ["GET"]],
  ["/api/v1/me/raid-signups", ["GET"]],
  ["/api/v1/me/raid-recap", ["GET"]],
  ["/api/v1/me/raid-signup", ["POST"]],
  // Phone app: ask for or take back a soft reserve on the loot keeper's open list.
  ["/api/v1/me/reserve", ["POST"]],
  // Phone app 0.6.0: the guild activity feed (joins, departures, ranks, bank gifts, raid kills) of the member's own guild.
  ["/api/v1/me/guild-feed", ["GET"]],
  // Phone app (December 2026): the guild's member list, the guild bank (read-only) and a bank request, loot on raid night.
  ["/api/v1/me/guild-roster", ["GET"]],
  ["/api/v1/me/guild-bank", ["GET"]],
  ["/api/v1/me/bank-request", ["POST"]],
  ["/api/v1/me/raid-loot", ["GET"]],
  // Phone app 1.0 (December 2026): src/mobile-v1/.
  ["/api/v1/me/groups", ["GET"]],
  ["/api/v1/me/groups/join", ["POST"]],
  ["/api/v1/me/groups/leave", ["POST"]],
  ["/api/v1/me/groups/create", ["POST"]],
  ["/api/v1/me/groups/ruleset", ["POST"]],
  ["/api/v1/me/groups/filter", ["POST"]],
  ["/api/v1/me/raid-record", ["GET"]],
  ["/api/v1/me/absences", ["GET", "POST"]],
  ["/api/v1/me/absences/delete", ["POST"]],
  ["/api/v1/me/polls", ["GET"]],
  ["/api/v1/me/polls/vote", ["POST"]],
  ["/api/v1/me/polls/create", ["POST"]],
  ["/api/v1/me/polls/close", ["POST"]],
  ["/api/v1/me/apply-form", ["GET"]],
  ["/api/v1/me/gank-log", ["GET"]],
  ["/api/v1/me/guild-health", ["GET"]],
  ["/api/v1/me/applications", ["GET"]],
  ["/api/v1/me/apply", ["POST"]],
  ["/api/v1/me/applications/decide", ["POST"]],
  ["/api/v1/me/raid-prep", ["GET"]],
  ["/api/v1/me/raid-supplies", ["GET", "POST"]],
  ["/api/v1/me/attunement", ["POST"]],
  ["/api/v1/me/world-buff", ["POST"]],
  ["/api/v1/me/announcements", ["GET", "POST"]],
  ["/api/v1/me/announcements/delete", ["POST"]],
  ["/api/v1/me/announcements/pin", ["POST"]],
  ["/api/v1/me/announcements/edit", ["POST"]],
  // Guilded 10.1: the member's next raid for their Discord status; officers' server switch.
  ["/api/v1/me/raid-status", ["GET", "POST"]],
  ["/api/v1/me/open-raid", ["GET", "POST"]],
  // Phone app: am I a supporter (supporters see no ad banner in the app either).
  ["/api/v1/me/supporter", ["GET"]],
  // Phone app: the Daily Dungeon Run (today's seed, my run and the guild's boards; a run's picks).
  ["/api/v1/me/daily-run", ["GET", "POST"]],
  // Phone app 0.6.0: who in my guild can craft an item, my open requests, and a new craft request.
  ["/api/v1/me/crafting", ["GET"]],
  ["/api/v1/me/craft-request", ["POST"]],
  ["/api/v1/me/craft-request/cancel", ["POST"]],
  // Phone page review 5: open guild orders one of my characters can make, and claiming one.
  ["/api/v1/me/craft-orders", ["GET"]],
  ["/api/v1/me/craft-orders/claim", ["POST"]],
  ["/api/v1/me/map/coming", ["POST"]],
  ["/api/v1/me/bank-request/cancel", ["POST"]],
  // Guilded Collection (phone card game): read, open the daily pack, craft.
  ["/api/v1/companion/cards", ["GET"]],
  ["/api/v1/companion/cards/open", ["POST"]],
  ["/api/v1/companion/cards/craft", ["POST"]],
  // Guilded Clash matches against the AI and the PvE gauntlet (ids travel in the query string or body).
  ["/api/v1/companion/clash/start", ["POST"]],
  ["/api/v1/companion/clash/match", ["GET"]],
  ["/api/v1/companion/clash/intent", ["POST"]],
  ["/api/v1/companion/clash/concede", ["POST"]],
  ["/api/v1/companion/clash/matches", ["GET"]],
  ["/api/v1/companion/clash/pve", ["GET"]],
  // Guild-only card trading (ids travel in the query string or body).
  ["/api/v1/companion/clash/trade/partners", ["GET"]],
  ["/api/v1/companion/clash/trade/cards", ["GET"]],
  ["/api/v1/companion/clash/trades", ["GET"]],
  ["/api/v1/companion/clash/trade", ["GET"]],
  ["/api/v1/companion/clash/trade/offer", ["POST"]],
  ["/api/v1/companion/clash/trade/edit", ["POST"]],
  ["/api/v1/companion/clash/trade/confirm", ["POST"]],
  ["/api/v1/companion/clash/trade/cancel", ["POST"]],
  ["/api/v1/companion/clash/trade/settings", ["POST"]],
  ["/api/v1/companion/clash/challenge", ["POST"]],
  ["/api/v1/companion/clash/accept", ["POST"]],
  ["/api/v1/companion/clash/decline", ["POST"]],
  ["/api/v1/companion/clash/challenge/partners", ["GET"]],
  ["/api/v1/companion/clash/duels", ["GET"]],
  ["/api/v1/companion/clash/duel", ["GET"]],
  ["/api/v1/companion/clash/duel/intent", ["POST"]],
  ["/api/v1/companion/clash/duel/concede", ["POST"]],
  ["/api/v1/companion/clash/ranked", ["GET"]],
  ["/api/v1/companion/clash/ranked/join", ["POST"]],
  ["/api/v1/companion/clash/ranked/leave", ["POST"]],
  ["/api/v1/companion/clash/leaderboard", ["GET"]],
  // Track M phone guildmate map (guild members only, never public) and the member's sharing switch.
  ["/api/v1/companion/guild-map", ["GET", "POST"]],
  ["/api/v1/manage", ["GET", "POST"]],
  // The Windows companion and the phone app both call this on the public site.
  // Characters, guild rank and reserves live here; the other companion routes were already forwarded.
  ["/api/v1/hub", ["GET", "POST"]]
]);
const failure = (status, error) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

// Expo web on a developer's computer calls the public site from localhost. Phone and
// desktop apps are not subject to browser CORS. Only these paths, and only a loopback
// page, receive the header. Website cookies are not included.
function mobileDevCors(request) {
  const origin = request.headers.get("origin") ?? "";
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return null;
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/") && path !== "/leaderboards/summary.json") return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "accept, authorization, content-type, if-none-match, x-companion-credential",
    "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
    "access-control-max-age": "600",
    vary: "origin"
  };
}
function withMobileDevCors(request, response) {
  const cors = mobileDevCors(request);
  if (!cors) return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function limitedBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); throw new Error("body-limit"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

// Only the bot's own website cookies (__Host-guilded_*) reach the browser, never anything else.
function hostCookies(upstream) {
  const all = typeof upstream.headers.getSetCookie === "function" ? upstream.headers.getSetCookie() : [];
  return all.filter((cookie) => /^__Host-guilded_[a-z]{1,20}=[^;]*; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax$/.test(cookie));
}
function withCookies(headers, upstream) {
  const result = new Headers(headers);
  for (const cookie of hostCookies(upstream)) result.append("set-cookie", cookie);
  return result;
}

// A visitor's page view while the bot cannot be reached: a branded page that retries by itself,
// instead of Cloudflare's bare "error code" text. API callers keep a JSON error.
function unavailablePage(request, url) {
  const chosen = url.searchParams.get("lang");
  const fr = chosen === "fr" || (chosen !== "en" && /^\s*fr\b/i.test(request.headers.get("accept-language") ?? ""));
  const t = (en, frText) => (fr ? frText : en);
  const again = (url.pathname + url.search).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  const home = fr ? "/?lang=fr" : "/";
  const html = `<!doctype html><html lang="${fr ? "fr" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="20"><title>${t("Back in a moment", "De retour dans un instant")} · Guilded</title><link rel="icon" href="/favicon.png" type="image/png">`
    + `<style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111312;color:#f4f1e8;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:560px;padding:40px 20px}.brand{display:inline-flex;align-items:center;gap:10px;color:#f4f1e8;font-weight:800;letter-spacing:.15em;text-decoration:none}h1{font-size:clamp(32px,6vw,48px);line-height:1.1;margin:28px 0 14px}p{color:#afb4ad}a{color:#e8c47c}.actions{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin:26px 0}.button{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:5px;background:#e8c47c;color:#1b2019;font-weight:650;text-decoration:none}.small{font-size:13px}:focus-visible{outline:3px solid #9dc7f0;outline-offset:4px}</style></head>`
    + `<body><main><a class="brand" href="${home}"><img src="/logo-88.webp" alt="" width="44" height="44">GUILDED</a><h1>${t("Back in a moment", "De retour dans un instant")}</h1>`
    + `<p>${t("Leaderboards, guild pages, player profiles and the companion are taking a short break. This page tries again by itself in 20 seconds.", "Les classements, les pages de guilde, les profils et le compagnon font une courte pause. Cette page réessaie toute seule dans 20 secondes.")}</p>`
    + `<div class="actions"><a class="button" href="${again}">${t("Try again now", "Réessayer maintenant")}</a><a href="${home}">${t("Home", "Accueil")}</a><a href="/editions/${fr ? "?lang=fr" : ""}">${t("Download the addon", "Télécharger l’addon")}</a></div>`
    + `<p class="small">${t("Downloads and guides still work. Still down after a few minutes?", "Les téléchargements et les guides fonctionnent toujours. Encore en panne dans quelques minutes ?")} <a href="https://discord.gg/YjzFwtP64V">${t("Tell us on Discord", "Dites-le-nous sur Discord")} ↗</a></p></main></body></html>`;
  return new Response(request.method === "HEAD" ? null : html, { status: 503, headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "20",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin"
  } });
}

// The companion installer. GitHub release downloads returned 504 for hours on 8 November 2026, and streaming it from KV
// in pieces broke on the free plan (the Worker was cut off mid-download). The bot's server now keeps the installer
// (Caddy file_server at /downloads/, behind the origin gate) and the Worker hands its response body straight through:
// no JavaScript runs per chunk, so nothing cuts it off. Range requests pass through, so a browser can resume.
// If the server cannot be reached or does not have it, the visitor goes to the GitHub release instead.
const HOSTED_DOWNLOAD = /^\/downloads\/(Guilded\.Companion\.Setup(?:\.\d{1,3}\.\d{1,3}\.\d{1,4})?\.exe)$/;
const GITHUB_INSTALLER = "https://github.com/kevincaron28/Guilded/releases/latest/download/Guilded.Companion.Setup.exe";
function mirrorUrl(env) {
  try {
    const u = new URL(env.GUILDED_DOWNLOAD_MIRROR_URL ?? "");
    if (u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash) return u.origin + u.pathname.replace(/\/+$/, "");
  } catch { /* not configured */ }
  return null;
}
const PASSED_HEADERS = ["content-length", "content-range", "accept-ranges", "last-modified", "etag", "x-sha256"];
export async function hostedDownload(request, env, ctx, url = new URL(request.url)) {
  const match = HOSTED_DOWNLOAD.exec(url.pathname);
  if (!match) return null;
  if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
  const latest = match[1] === "Guilded.Companion.Setup.exe";
  // A versioned name falls back to that exact release's asset, never to whatever "latest" is by then.
  const version = /^Guilded\.Companion\.Setup\.(\d{1,3}\.\d{1,3}\.\d{1,4})\.exe$/.exec(match[1])?.[1];
  const github = () => new Response(null, { status: 302, headers: { location: version ? `https://github.com/kevincaron28/Guilded/releases/download/v${version}/${match[1]}` : GITHUB_INSTALLER, "cache-control": "no-store" } });
  const mirrorBase = mirrorUrl(env);
  if (mirrorBase) {
    // Optional second copy (Cloudflare R2 on a custom domain: docs/DOWNLOADS_RELIABILITY.md). A short HEAD probe confirms it
    // has the file; the visitor is then redirected, so the bytes never pass through this Worker.
    const target = `${mirrorBase}/${match[1]}`;
    try {
      const probe = await fetch(target, { method: "HEAD", signal: AbortSignal.timeout(4_000), cf: { cacheTtl: 0, cacheEverything: false } });
      if (probe.status === 200) {
        // The mirror's edge keeps a fixed name (Guilded.Companion.Setup.exe) for hours, so a new release would still serve the old
        // file. The object's ETag in the query gives each new file its own cache key (R2 ignores the query).
        const tag = (probe.headers.get("etag") ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 64);
        return new Response(null, { status: 302, headers: { location: tag ? `${target}?e=${tag}` : target, "cache-control": "no-store" } });
      }
    } catch { /* fall through to the server, then GitHub */ }
  }
  const headers = new Headers();
  if (env.GUILDED_ORIGIN_TOKEN) headers.set("x-guilded-origin", env.GUILDED_ORIGIN_TOKEN);
  for (const name of ["range", "if-none-match", "if-modified-since", "if-range"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  for (const origin of botOrigins(env)) {
    // Give up on an origin that has not started answering in 8 seconds; once it answers, the download runs as long as it needs.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const upstream = await fetch(`${origin}/downloads/${match[1]}`, { method: request.method, headers, redirect: "manual", signal: controller.signal, cf: { cacheTtl: 0, cacheEverything: false } });
      clearTimeout(timer);
      if (![200, 206, 304, 416].includes(upstream.status)) { await upstream.body?.cancel(); continue; }
      const out = new Headers({
        "content-type": "application/vnd.microsoft.portable-executable",
        "content-disposition": `attachment; filename="${match[1]}"`,
        "cache-control": latest ? "no-cache" : "public, max-age=86400",
        "x-content-type-options": "nosniff"
      });
      for (const name of PASSED_HEADERS) {
        const value = upstream.headers.get(name);
        if (value) out.set(name, value);
      }
      return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: out });
    } catch {
      clearTimeout(timer);
    }
  }
  return github();
}

// The Android app comes from Google Play only (26 November 2026). The old APK addresses, short and versioned, move there
// for good so links already shared keep working.
const ANDROID_APK = /^\/downloads\/Guilded-Android(?:-\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-z]+-\d{1,3})?)?\.apk$/;
const ANDROID_STORE = "https://play.google.com/store/apps/details?id=top.kcaron.guilded";
export function androidDownload(request, url = new URL(request.url)) {
  if (!ANDROID_APK.test(url.pathname)) return null;
  if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
  return new Response(null, { status: 301, headers: { location: ANDROID_STORE, "cache-control": "public, max-age=3600" } });
}

// Guilded's own public home. guildedwow.com is canonical (docs/plans/GUILDEDWOW_DOMAIN.md); guilded.kcaron.top keeps
// answering forever, because released companions, addons and phone apps contain it. GUILDED_CANONICAL_HOST (a Worker
// variable, unset = off) turns on one rule: a browser page view (GET/HEAD) on the old host, or on www., moves permanently
// to the canonical host. Nothing a program calls moves: the API (POSTs included), downloads, the release feed, health and
// any .json/.xml file are answered in place, on every host.
const LEGACY_PRODUCT_HOSTS = ["guilded.kcaron.top"];
const NEVER_REDIRECTED = /^\/(?:api\/|downloads\/|health$|releases\.json$|ads\.txt$)|\.(?:json|xml)$/;
export function canonicalRedirect(request, env, url = new URL(request.url)) {
  const canonical = String(env.GUILDED_CANONICAL_HOST ?? "").trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(canonical) || url.hostname === canonical) return null;
  if (!["GET", "HEAD"].includes(request.method)) return null;
  const www = url.hostname === `www.${canonical}`;
  if (!www && !LEGACY_PRODUCT_HOSTS.includes(url.hostname)) return null;
  // The old host's sitemap would list the same pages twice: it moves, like its robots.txt. Other .xml files stay.
  if (!www && url.pathname !== "/sitemap.xml" && NEVER_REDIRECTED.test(url.pathname)) return null;
  return new Response(null, { status: 301, headers: { location: `https://${canonical}${url.pathname}${url.search}`, "cache-control": "public, max-age=3600" } });
}

// /index.html (and /fr/index.html) is the directory address under another name: one permanent move to the folder URL, on
// every host, so search engines index one address. /fr/ pages are French by their path, so ?lang is dropped there.
export function indexHtmlRedirect(request, url = new URL(request.url)) {
  if (!["GET", "HEAD"].includes(request.method) || !/\/index\.html$/.test(url.pathname)) return null;
  if (/^\/(?:api|downloads|companion)\//.test(url.pathname)) return null; // the companion page has its own rule below
  const query = new URLSearchParams(url.search);
  if (url.pathname.startsWith("/fr/")) query.delete("lang");
  const rest = query.toString();
  return new Response(null, { status: 301, headers: { location: `${url.pathname.slice(0, -"index.html".length)}${rest ? `?${rest}` : ""}`, "cache-control": "public, max-age=3600" } });
}

// Same value as site/_headers (static pages). Added to every Worker response, redirects and errors too.
const HSTS = "max-age=31536000; includeSubDomains";
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()";
// /health and the JSON API are not pages: keep them out of search results.
const NOINDEX_PATH = /^\/(?:api\/|health$)/;
export function withSecurityHeaders(request, response) {
  const headers = new Headers(response.headers);
  headers.set("strict-transport-security", HSTS);
  if (NOINDEX_PATH.test(new URL(request.url).pathname)) headers.set("x-robots-tag", "noindex");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Last resort (3 December 2026): a visitor sometimes got Cloudflare's bare "error code: 1101" after 17 s, the Worker having
// thrown. Nothing may escape the handler: a thrown error becomes the stored copy, the branded 503 page or the JSON 502.
export async function lastResort(request) {
  try {
    const url = new URL(request.url);
    const pageView = ["GET", "HEAD"].includes(request.method) && (request.headers.get("accept") ?? "").includes("text/html");
    if (pageView) {
      const pagePath = splitEditionPath(url.pathname)?.rest || url.pathname;
      const key = pageCacheKey(request, url, pagePath);
      const cached = key ? await cacheLookup(key) : null;
      return withSecurityHeaders(request, cached ? servedFromCache(request, cached.response, true) : unavailablePage(request, url));
    }
    return withSecurityHeaders(request, failure(502, "The guild bot is temporarily unavailable. Try again shortly."));
  } catch {
    return failure(502, "The guild bot is temporarily unavailable. Try again shortly.");
  }
}

/**
 * A guild page's only query is its language: the visitor's choice, else French for a browser set to French, else none (English).
 * The guild's own language never decides it, and any other query is dropped, so Cloudflare keeps two copies of a page at most.
 */
function guildPageSearch(request, url) {
  const chosen = url.searchParams.get("lang");
  const french = chosen === "fr" || (chosen !== "en" && /^\s*fr\b/i.test(request.headers.get("accept-language") ?? ""));
  return french ? "?lang=fr" : "";
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (error) {
      console.error("worker: unhandled error", error?.name, error?.message);
      return lastResort(request);
    }
  }
};

// Trash Pull co-op (src/services/coop-relay.ts): one WebSocket path, handed to the bot untouched (Cloudflare carries the
// socket; the 101 answer must not be rebuilt, so this runs before the page wrappers below). Guilded host only.
const COOP_SOCKET = "/api/v1/coop/ws";
async function coopSocket(request, env) {
  if (request.method !== "GET" || (request.headers.get("upgrade") ?? "").toLowerCase() !== "websocket") return failure(426, "This address takes a WebSocket only.");
  if (env.API_WRITES) {
    try {
      if (!(await env.API_WRITES.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" })).success) return failure(429, "Too many requests. Try again shortly.");
    } catch { return failure(503, "Request protection is temporarily unavailable. Try again shortly."); }
  }
  const headers = new Headers();
  for (const name of ["upgrade", "sec-websocket-key", "sec-websocket-version"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (env.GUILDED_ORIGIN_TOKEN) headers.set("x-guilded-origin", env.GUILDED_ORIGIN_TOKEN);
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) headers.set("x-guilded-client-ip", clientIp);
  const target = new URL(botOrigins(env)[0]);
  target.pathname = COOP_SOCKET;
  try {
    return await fetch(target.href, { headers });
  } catch {
    return failure(503, "The guild bot is temporarily unavailable. Try again shortly.");
  }
}

async function handle(request, env, ctx) {
    if (new URL(request.url).pathname === COOP_SOCKET && !["kcaron.top", "www.kcaron.top"].includes(new URL(request.url).hostname)) return coopSocket(request, env);
    if (request.method === "OPTIONS" && mobileDevCors(request)) {
      return withSecurityHeaders(request, new Response(null, { status: 204, headers: { ...mobileDevCors(request), "cache-control": "no-store" } }));
    }
    let response = await route(request, env, ctx);
    // A page inside an edition's section remembers that edition for the next visit.
    const url = new URL(request.url);
    const section = ["kcaron.top", "www.kcaron.top"].includes(url.hostname) ? null : splitEditionPath(url.pathname);
    if (section && response.status < 400) {
      const remembered = new Response(response.body, response);
      remembered.headers.append("set-cookie", editionCookie(section.slug));
      response = remembered;
    }
    response = withSecurityHeaders(request, withMobileDevCors(request, await withAds(request, env, response, url)));
    // Page views and downloads, when the optional SITE_VISITS Analytics Engine binding exists (worker/visits.mjs).
    countVisit(env, request, response, url);
    return response;
}

async function route(request, env, ctx) {
    // Guard every hostname, including workers.dev, before any static fallback.
    const privateResponse = await ownerResources(request, env);
    if (privateResponse) return privateResponse;
    const url = new URL(request.url);
    // ads.txt and app-ads.txt (AdMob, the phone app) answer on every host and is inert on its own (docs/plans/ADS_CONSENT.md); the consent script only while ads are on.
    if ((url.pathname === "/ads.txt" || url.pathname === "/app-ads.txt") && ["GET", "HEAD"].includes(request.method)) return adsTxtResponse(request);
    if (url.pathname === "/consent.js" && adsOn(env) && ["GET", "HEAD"].includes(request.method)) return consentScriptResponse(request);
    if (url.pathname === "/ads-config.js" && adsOn(env) && ["GET", "HEAD"].includes(request.method)) return adsConfigResponse(request);
    const moved = canonicalRedirect(request, env, url);
    if (moved) return moved;
    // The French address of a bot-served public page (/fr/forever/leaderboards/...: the canonical and hreflang the bot
    // writes, like the static site's /fr/ pages) is that page with ?lang=fr. Files (.json, .xml, .png) stay English.
    if (["GET", "HEAD"].includes(request.method) && /^\/fr\/(?:forever\/)?(?:leaderboards|recruitment|players)(?:\/|$)/.test(url.pathname)
      && !/\.[a-z]{2,4}$/.test(url.pathname) && !["kcaron.top", "www.kcaron.top"].includes(url.hostname)) {
      const inner = new URL(url);
      inner.pathname = url.pathname.slice(3);
      inner.searchParams.set("lang", "fr");
      return route(new Request(inner, request), env, ctx);
    }
    const directory = indexHtmlRedirect(request, url);
    if (directory) return directory;
    const download = await hostedDownload(request, env, ctx, url);
    if (download) return download;
    const apk = androidDownload(request, url);
    if (apk) return apk;
    // Keep Google's exact verification filename at HTTP 200 despite clean HTML URLs.
    if (/^\/google[a-f0-9]{8,64}\.html$/.test(url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      const asset = new URL(url);
      asset.pathname = asset.pathname.slice(0, -5);
      return env.ASSETS.fetch(new Request(asset, { method: request.method }));
    }
    // The selected creator domain shares this Worker with the existing Guilded
    // website. DNS/custom-domain activation is a separate owner setup step.
    const creator = ["kcaron.top", "www.kcaron.top"].includes(url.hostname);
    // Association endpoints must be exact JSON responses, never HTML/clean-URL redirects.
    if (!creator && ["/.well-known/assetlinks.json", "/.well-known/apple-app-site-association"].includes(url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      const asset = await env.ASSETS.fetch(new Request(url, { method: request.method }));
      if (asset.status !== 200) return failure(404, "Mobile association is not configured");
      return new Response(request.method === "HEAD" ? null : asset.body, { status: 200, headers: {
        "content-type": "application/json", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff"
      } });
    }
    // Verified links open native screens when installed; browsers retain a useful destination.
    if (!creator && (url.pathname === "/app" || url.pathname.startsWith("/app/"))) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      const screen = url.pathname.replace(/^\/app\/?/, "").replace(/\/$/, "");
      const targets = { ranks: "/leaderboards/", profile: "/me/", characters: "/me/", reserves: "/", wishlist: "/", raids: "/leaderboards/", alerts: "/leaderboards/", guild: "/me/", home: "/" };
      const target = Object.hasOwn(targets, screen) ? targets[screen] : "/me/";
      const language = url.searchParams.get("lang");
      return new Response(null, { status: 302, headers: {
        location: target + (language === "en" || language === "fr" ? `?lang=${language}` : ""), "cache-control": "no-store"
      } });
    }
    if (creator && ["/support", "/support/"].includes(url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      return Response.redirect("https://ko-fi.com/wowguilded", 302);
    }
    const creatorAssets = { "/": "/creator/", "/robots.txt": "/creator/robots.txt", "/sitemap.xml": "/creator/sitemap.xml" };
    if (creator && Object.hasOwn(creatorAssets, url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      const asset = new URL(creatorAssets[url.pathname], url);
      asset.search = url.search;
      return localizedAsset(new Request(asset, { method: request.method }), env);
    }
    // Quebec Gold's hand-written WoW pages were replaced by its live guild page on 16 October 2026.
    if (!creator && /^\/quebec-gold\/(cores|wow)\/?$/.test(url.pathname)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      return new Response(null, { status: 301, headers: { location: "/g/quebec-gold/", "cache-control": "public, max-age=86400" } });
    }
    // The edition section: /forever → /forever/ (the hub page); /forever/leaderboards/... is the bot's
    // /leaderboards/... page with ?edition=forever.
    const section = creator ? null : splitEditionPath(url.pathname);
    // Guilded supports WoW Forever only (docs/plans/FOREVER_ONLY_REMOVAL.md): the removed editions' old addresses
    // lead permanently to the Forever equivalent. PoE2 pages are held (companion/active-games.mjs): temporary redirect.
    if (!creator && ["GET", "HEAD"].includes(request.method)) {
      const held = (target) => new Response(null, { status: 302, headers: { location: target + url.search, "cache-control": "no-store" } });
      const moved = (target) => new Response(null, { status: 301, headers: { location: target + url.search, "cache-control": "public, max-age=86400" } });
      if (section?.retired) return moved(`/forever${section.rest || "/"}`);
      if (/^\/editions\/(classic-era|classic-tbc|classic-mists|retail)\/?$/.test(url.pathname)) return moved("/editions/forever/");
      if (!POE_ENABLED && /^\/quebec-gold\/poe2\/?$/.test(url.pathname)) return held("/quebec-gold/");
    }
    if (section && !section.rest) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      return new Response(null, { status: 301, headers: { location: `/${section.slug}/${url.search}`, "cache-control": "public, max-age=86400" } });
    }
    const pagePath = section ? section.rest : url.pathname;
    // Pages that exist only with a trailing slash (the bot would redirect the other form, through ?edition=).
    const DATA_DIRECTORY = /^\/(?:leaderboards(?:\/(?:dungeons|guilds|characters|duels|pvp|raids|levels|roles|scoring|guilds\/realms))?|recruitment(?:\/guilds)?|players)$/;
    const dataPage = /^\/(?:leaderboards|recruitment|players)(?:\/|$)/.test(pagePath);
    // A page view that still names its edition in the address (?edition=retail: older links and
    // the filter forms) moves into that edition's section; one without a section goes to the
    // visitor's remembered edition, Forever by default. Files (.json, .xml, .png) are never moved.
    // One permanent hop to the canonical address of a public data page (docs/AI_HANDOFF.md SEO3/SEO4): into the
    // edition's section (/leaderboards/ -> /forever/leaderboards/), to the trailing-slash form of a directory page,
    // and without ?edition= and ?lang=en (English is the default; ?lang=fr and filters stay). All at once, never a chain.
    // Long cache: Forever is the only edition, so the answer no longer depends on the visitor.
    if (!creator && dataPage && ["GET", "HEAD"].includes(request.method) && !/\.[a-z]{2,4}$/.test(pagePath)) {
      const slug = section ? section.slug : (rememberedEdition(request) ?? editionSection("forever")).slug;
      const directory = DATA_DIRECTORY.test(pagePath) ? `${pagePath}/` : pagePath;
      const query = new URLSearchParams(url.search);
      const changed = !section || query.has("edition") || query.get("lang") === "en" || directory !== pagePath;
      query.delete("edition");
      if (query.get("lang") === "en") query.delete("lang");
      if (changed) {
        const rest = query.toString();
        return new Response(null, { status: 301, headers: { location: `/${slug}${directory}${rest ? `?${rest}` : ""}`, "cache-control": "public, max-age=86400" } });
      }
    }
    if (section && !dataPage) {
      // The hub page (/retail/) is a static page; anything else in a section does not exist.
      if (url.pathname.startsWith("/api/")) return failure(404, "Not found");
      return localizedAsset(request, env);
    }
    // The browser companion was removed: its old addresses lead to the static download page at
    // /companion/ (EN/FR), which is served from the site's own assets like any other page.
    if (!creator && (url.pathname === "/companion" || url.pathname.startsWith("/companion/") && url.pathname.length > 11)) {
      if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed");
      const lang = url.searchParams.get("lang");
      return new Response(null, { status: 301, headers: { location: `/companion/${lang === "fr" || lang === "en" ? `?lang=${lang}` : ""}`, "cache-control": "public, max-age=3600" } });
    }
    const api = apiMethods.has(url.pathname);
    const health = url.pathname === "/health";
    // Public guild pages, served by the bot (docs/GUILD_PAGES_DESIGN.md). Guilded host only.
    // guild.json is the same page as data for the phone app (guild-page.ts); until 31 December 2026 it was 404 here, so the app's guild page never opened.
    const guildPage = !creator && /^\/g\/[a-z0-9-]{1,40}(?:\/|\/guild\.json)?$/.test(url.pathname);
    // Signed-in website pages (7.0): Discord sign-in, recruitment, the player's page and the public
    // dungeon leaderboards. Rendered by the bot; the session cookie is for this host only.
    // Inside an edition's section only the public data pages exist (checked above).
    const web = !creator && url.pathname.length <= 200
      && /^\/(?:auth\/(?:login|callback|logout|linked-roles(?:\/callback)?|google-sheet(?:\/callback)?|battlenet(?:\/callback)?|email(?:\/verify)?)|recruitment(?:\/[A-Za-z0-9._~/-]*)?|me(?:\/[A-Za-z0-9._~/-]*)?|players(?:\/[A-Za-z0-9._~/-]*)?|leaderboards(?:\/[A-Za-z0-9._~%/-]*)?)$/.test(pagePath);
    // The phone app's News tab (GET /news/headlines.json): public headlines and links, read-only, no cookies.
    const newsFeed = !creator && url.pathname === "/news/headlines.json";
    if (!api && !health && !guildPage && !web && !newsFeed) {
      if (url.pathname.startsWith("/api/")) return failure(404, "Not found");
      return localizedAsset(request, env);
    }
    const methods = api ? apiMethods.get(url.pathname) : web ? ["GET", "HEAD", "POST"] : ["GET", "HEAD"];
    if (!methods.includes(request.method)) return failure(405, "Method not allowed");
    if (api && request.method === "POST") {
      const pairing = /\/(?:addon-pairings|companion\/sign-in|device\/register)$/.test(url.pathname);
      const limiter = pairing ? env.PAIRING_ATTEMPTS : env.API_WRITES;
      if (limiter) {
        // Cloudflare supplies this header; caller-controlled forwarding headers
        // and credentials must not let an attacker choose a fresh throttle key.
        const key = request.headers.get("cf-connecting-ip") || "unknown";
        try {
          if (!(await limiter.limit({ key })).success) return new Response(JSON.stringify({ error: "Too many requests. Try again shortly." }), {
            status: 429, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": "60" }
          });
        } catch { return failure(503, "Request protection is temporarily unavailable. Try again shortly."); }
      }
    }
    const headers = new Headers();
    // content-encoding: compressed uploads; if-none-match: "nothing changed" standings answers.
    // Web pages: the session cookie, Origin/Referer for the bot's CSRF check on form posts, and
    // User-Agent so a companion sign-in can name the device ("Windows PC (Chrome)") by itself.
    const forwarded = api ? ["content-type", "content-encoding", "x-companion-credential", "authorization", "accept", "if-none-match"]
      : web ? ["accept", "accept-language", "content-type", "cookie", "origin", "referer", "user-agent"] : ["accept"];
    for (const name of forwarded) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    // Guilded's own headers (x-guilded-*, x-companion-*) pass through, so a new bot feature does
    // not wait for a Worker redeploy. Proxy/address headers (x-forwarded-for...) never do: the
    // bot trusts those only from its own reverse proxy.
    if (api) {
      for (const [name, value] of request.headers) {
        if (name !== 'x-guilded-origin' && /^x-(guilded|companion)-[a-z0-9-]{1,40}$/.test(name) && value.length <= 512) headers.set(name, value);
      }
    }
    // This credential belongs to the proxy, never the caller.
    if (env.GUILDED_ORIGIN_TOKEN) headers.set('x-guilded-origin', env.GUILDED_ORIGIN_TOKEN);
    // The caller's address as Cloudflare saw it. A caller-supplied value never survives (dropped here, whatever the
    // pass-through above let in); the bot trusts it only with a valid x-guilded-origin from its own reverse proxy.
    headers.delete("x-guilded-client-ip");
    const clientIp = request.headers.get("cf-connecting-ip");
    if (clientIp) headers.set("x-guilded-client-ip", clientIp);
    if (web && url.search.length > 2_000) return failure(414, "Address is too long");
    const origins = botOrigins(env);
    // A visitor's page view (not an API call or an image) gets the branded page when the bot is unreachable.
    const pageView = (web || guildPage) && ["GET", "HEAD"].includes(request.method) && (request.headers.get("accept") ?? "").includes("text/html");
    const cacheKey = web ? pageCacheKey(request, url, pagePath) : null;
    const cached = cacheKey ? await cacheLookup(cacheKey) : null;
    if (cached && cached.age < PAGE_FRESH_SECONDS) return servedFromCache(request, cached.response, false);
    const staleOr = (fallback) => (cached ? servedFromCache(request, cached.response, true) : fallback());
    const startedAt = Date.now();
    try {
      const body = request.method === "POST" ? await limitedBody(request) : undefined;
      let upstream, target;
      for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        if (attempt) await pause(200 * attempt);
        // Build from a fixed origin and the path, never a user-supplied destination.
        target = new URL(origins[attempt % origins.length]);
        target.pathname = pagePath;
        target.search = guildPage ? guildPageSearch(request, url) : health || newsFeed ? "" : url.search;
        // A removed edition's old section (a form post; page views were redirected above) is served as WoW Forever.
        if (section) target.searchParams.set("edition", section.retired ? "forever" : section.edition);
        const remaining = ORIGIN_BUDGET_MS - (Date.now() - startedAt);
        if (attempt && remaining < 1_500) break;
        try {
          upstream = await fetch(target.href, {
            method: request.method, headers, ...(body ? { body } : {}),
            redirect: "manual", signal: AbortSignal.timeout(request.method === "POST" ? 20_000 : Math.max(1_500, remaining)),
            // A guild page is the same for every visitor: Cloudflare keeps it briefly so visits rarely reach the bot.
            cf: guildPage ? { cacheEverything: true, cacheTtlByStatus: { "200-299": 300, "301": 300, "404": 60, "500-599": 0 } } : { cacheTtl: 0, cacheEverything: false }
          });
        } catch (error) {
          // A timeout is not retried (the visitor already waited); other network failures are, for reads only.
          if (error?.name === "TimeoutError" || !["GET", "HEAD"].includes(request.method) || attempt === ATTEMPTS - 1) throw error;
          continue;
        }
        // 530 means Cloudflare never reached the bot (error 1016 is a failed address lookup), so even
        // a POST did not arrive and is safe to send again.
        // A 502/503/504 from the bot's own proxy (it is restarting, or its database was busy) is a read worth one more try.
        const retryable = upstream.status === 530 || (["GET", "HEAD"].includes(request.method) && [502, 503, 504].includes(upstream.status));
        if (!retryable || attempt === ATTEMPTS - 1) break;
        await upstream.body?.cancel();
      }
      if (!upstream) throw new Error("origin-unreachable");
      // Page views get the stored copy or the branded page. An API call or /health keeps the bot's own 5xx (body and
      // retry-after: the companion honours it); only 530 (the bot was never reached) has no answer of the bot's to pass on.
      if (upstream.status === 530 || (ORIGIN_FAILURES.has(upstream.status) && (pageView || cached))) {
        await upstream.body?.cancel();
        return staleOr(() => pageView ? unavailablePage(request, url) : failure(503, "The guild bot is temporarily unavailable. Try again shortly."));
      }
      // 304 Not Modified is a conditional answer, not a redirect: the standings long poll gets it
      // whenever nothing changed, and must reach the companion as 304 (not "Unexpected server redirect").
      if (api && upstream.status === 304) {
        const etag = upstream.headers.get("etag");
        return new Response(null, { status: 304, headers: { "cache-control": "no-store", ...(etag ? { etag } : {}) } });
      }
      if (upstream.status >= 300 && upstream.status < 400) {
        // Never follow a redirect with credentials. Only the guild pages' local
        // canonical redirects may be returned to the browser.
        const location = upstream.headers.get("location");
        const redirect = location ? new URL(location, target) : null;
        // Only the initiating auth route may redirect the browser to its provider.
        if (web && redirect && redirect.origin === "https://discord.com" && redirect.pathname === "/oauth2/authorize" && (url.pathname === "/auth/login" || url.pathname === "/auth/linked-roles")) {
          return new Response(null, { status: upstream.status, headers: withCookies({ location: redirect.href, "cache-control": "no-store" }, upstream) });
        }
        // Raid sheet creation (/core sheet action:create): only its start page may send the browser to Google's consent screen.
        if (web && redirect && redirect.origin === "https://accounts.google.com" && redirect.pathname === "/o/oauth2/v2/auth" && url.pathname === "/auth/google-sheet") {
          return new Response(null, { status: upstream.status, headers: withCookies({ location: redirect.href, "cache-control": "no-store" }, upstream) });
        }
        // Linked sign-ins (docs/LINKED_SIGN_INS.md): only /auth/battlenet may send the browser to Battle.net's sign-in.
        if (web && redirect && redirect.origin === "https://oauth.battle.net" && redirect.pathname === "/authorize" && url.pathname === "/auth/battlenet") {
          return new Response(null, { status: upstream.status, headers: withCookies({ location: redirect.href, "cache-control": "no-store" }, upstream) });
        }
        if (web && request.method === "POST" && url.pathname === "/me/battlenet/start"
          && redirect?.origin === "https://oauth.battle.net" && redirect.pathname === "/authorize") {
          return new Response(null, { status: 303, headers: withCookies({ location: redirect.href, "cache-control": "no-store" }, upstream) });
        }
        const allowed = guildPage ? ["/g/", "/leaderboards/guild/"] : web ? ["/recruitment", "/me/", "/players", "/leaderboards", "/auth/"] : null;
        // The bot's own links include the edition's section (/retail/leaderboards/...).
        const redirectPage = splitEditionPath(redirect?.pathname ?? "")?.rest ?? redirect?.pathname;
        if (!allowed || !redirect || !origins.includes(redirect.origin) || !allowed.some((prefix) => redirectPage.startsWith(prefix))) {
          return failure(502, "Unexpected server redirect");
        }
        return new Response(null, { status: upstream.status, headers: web
          ? withCookies({ location: redirect.pathname + redirect.search, "cache-control": "no-store" }, upstream)
          : { location: redirect.pathname + redirect.search, "cache-control": "no-store" } });
      }
      const responseHeaders = new Headers(upstream.headers);
      if (!guildPage) responseHeaders.set("cache-control", "no-store");
      else responseHeaders.set("vary", "accept-language");
      responseHeaders.delete("set-cookie");
      // Bot-rendered pages are never embedded (nothing of ours iframes them): no framing, no powerful browser features.
      if ((responseHeaders.get("content-type") ?? "").toLowerCase().startsWith("text/html")) {
        responseHeaders.set("x-frame-options", "DENY");
        responseHeaders.set("permissions-policy", PERMISSIONS_POLICY);
      }
      if (web) for (const cookie of hostCookies(upstream)) responseHeaders.append("set-cookie", cookie);
      // A page view's HTML is read whole here, inside the try and the origin budget: the timeout signal also cuts the body,
      // and a body cut off later (by withAds reading it, or mid-stream) threw outside this catch: Cloudflare's bare 1101.
      if (pageView && upstream.status === 200 && upstream.body && (responseHeaders.get("content-type") ?? "").toLowerCase().startsWith("text/html")) {
        const bytes = await upstream.arrayBuffer();
        // Keep a copy of a good anonymous page (never one that sets a cookie).
        if (cacheKey && !upstream.headers.has("set-cookie") && !responseHeaders.has("set-cookie")) {
          cacheStore(ctx, cacheKey, new Response(bytes.slice(0), { status: 200, headers: responseHeaders }));
        }
        return new Response(bytes, { status: 200, headers: responseHeaders });
      }
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch (error) {
      return error.message === "body-limit" ? failure(413, "Request body is too large")
        : staleOr(() => pageView ? unavailablePage(request, url) : failure(502, "The guild bot is temporarily unavailable. Try again shortly."));
    }
}
