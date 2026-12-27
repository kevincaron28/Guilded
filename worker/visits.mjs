// Page views and download counts for the website, including the pages the bot renders (leaderboards, characters,
// runs, guilds, players), which carry no Cloudflare beacon (their CSP blocks it). See docs/SITE_VISIT_COUNTS.md.
//
// One Workers Analytics Engine data point per counted response, written to the optional SITE_VISITS binding. Without the
// binding (it needs an owner step in the Cloudflare dashboard) this does nothing. Nothing personal is stored: no address,
// no cookie, no user agent; only the kind, host, path without its query, language, country, a crawler flag, the ?ref= source tag
// and whether the request looked like a browser's.

const CRAWLER = /bot|crawl|spider|slurp|preview|facebookexternalhit|bingpreview|headless|lighthouse|curl|wget|python|node-fetch|guilded-uptime/i;
const DOWNLOAD = /^\/downloads\/[A-Za-z0-9._-]{1,120}$/;
const MAX_PATH = 200;
// Marketing plan step 10 (12 December 2026): links Guilded puts outside the site carry ?ref=<source> (curseforge, discord-help,
// x, facebook, ...). Only a short lower-case word is kept; anything else counts as no source.
const REF = /^[a-z0-9][a-z0-9_-]{0,31}$/;

// Every browser since 2023 (Safari 16.4 was the last) says with each request how the page is being opened. Robots that only borrow a
// browser's name mostly leave that out. (25 December 2026: 32,290 "visitor" pages, seven times a usual day, with the home page as quiet as ever.)
const opener = headers => headers.get("sec-fetch-mode") || headers.get("sec-fetch-dest") ? "browser" : "plain";

/** Pure: the ?ref= source tag of an address, or "" when it has none or it is not a short plain word. */
export function refSource(url) {
  const ref = (url.searchParams.get("ref") ?? "").trim().toLowerCase();
  return REF.test(ref) ? ref : "";
}

/** Pure: the data point for this request and its response, or null when it is not a page view or a download. */
export function visitEvent(request, response, url = new URL(request.url)) {
  // 206 is a resumed part of a download already counted; 304 a revisit the browser had cached.
  if (request.method !== "GET" || response.status >= 400 || response.status === 206 || response.status === 304) return null;
  let kind;
  if (DOWNLOAD.test(url.pathname)) kind = "download";
  else if (response.status === 200 && (response.headers.get("content-type") ?? "").includes("text/html")) kind = "page";
  else return null;
  const french = url.pathname === "/fr" || url.pathname.startsWith("/fr/") || url.searchParams.get("lang") === "fr";
  const crawler = CRAWLER.test(request.headers.get("user-agent") ?? "");
  const country = typeof request.cf?.country === "string" ? request.cf.country : "";
  return {
    indexes: [kind],
    blobs: [kind, url.hostname, url.pathname.slice(0, MAX_PATH), french ? "fr" : "en", country, crawler ? "crawler" : "visitor", refSource(url), opener(request.headers)],
    doubles: [response.status]
  };
}

/** Writes the data point when the SITE_VISITS binding exists; never throws and never delays the response. */
export function countVisit(env, request, response, url) {
  const dataset = env?.SITE_VISITS;
  if (!dataset || typeof dataset.writeDataPoint !== "function") return false;
  try {
    const event = visitEvent(request, response, url);
    if (!event) return false;
    dataset.writeDataPoint(event);
    return true;
  } catch { return false; }
}
