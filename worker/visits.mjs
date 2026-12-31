// Page views and download counts for the website, including the pages the bot renders (leaderboards, characters,
// runs, guilds, players), which carry no Cloudflare beacon (their CSP blocks it). See docs/SITE_VISIT_COUNTS.md.
//
// One Workers Analytics Engine data point per counted response, written to the optional SITE_VISITS binding. Without the
// binding (it needs an owner step in the Cloudflare dashboard) this does nothing. Nothing personal is stored: no address,
// no cookie, no user agent; only the kind, host, path without its query, language, country, a crawler flag, the ?ref= source tag
// and whether a person's browser seems to have opened it, and if not, why.

const CRAWLER = /bot|crawl|spider|slurp|preview|facebookexternalhit|bingpreview|headless|lighthouse|curl|wget|python|node-fetch|guilded-uptime/i;
const DOWNLOAD = /^\/downloads\/[A-Za-z0-9._-]{1,120}$/;
const MAX_PATH = 200;
// Marketing plan step 10 (12 December 2026): links Guilded puts outside the site carry ?ref=<source> (curseforge, discord-help,
// x, facebook, ...). Only a short lower-case word is kept; anything else counts as no source.
const REF = /^[a-z0-9][a-z0-9_-]{0,31}$/;

// Every browser since 2023 (Safari 16.4 was the last) says with each request how the page is being opened. Robots that only borrow a
// browser's name leave that out, or give away that a script asked: Node's own fetch() adds "sec-fetch-mode: cors" by itself, where a
// person opening a page always sends "navigate" and "document". (25 December 2026: 32,290 "visitor" pages with the home page as quiet as
// ever; 28 to 30 December, with only the first check in place: 10,000 a day, 4,000 of them on two leaderboard pages.)
const pageOpened = headers => headers.get("sec-fetch-mode") === "navigate" && headers.get("sec-fetch-dest") === "document";

// Networks that rent out servers (autonomous system numbers). A robot that drives a real browser sends a browser's headers, but from
// here; people browse from a home, phone or work network. Left out on purpose, because people do come through them: Cloudflare, Akamai and
// Fastly (iCloud Private Relay, WARP), Google's and Microsoft's own networks, and the hosts most VPNs use (M247, Datacamp).
const HOSTING = new Set([
  16509, 14618, 396982, 14061, 24940, 213230, 212317, 16276, 63949, 20473, 51167, 40021, 141995, 45102, 37963, 132203, 45090,
  136907, 55990, 31898, 12876, 396986, 138699, 32934, 36352, 53667, 8560, 197540
]);

/** Pure: why this was probably not a person ("headers" or "hosting"), or "" when nothing says so. A download may be asked for in other ways than opening a page. */
export function robotSign(request, kind = "page") {
  if (kind === "download" ? !request.headers.get("sec-fetch-mode") : !pageOpened(request.headers)) return "headers";
  return HOSTING.has(Number(request.cf?.asn)) ? "hosting" : "";
}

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
  const sign = robotSign(request, kind);
  return {
    indexes: [kind],
    blobs: [kind, url.hostname, url.pathname.slice(0, MAX_PATH), french ? "fr" : "en", country, crawler ? "crawler" : "visitor", refSource(url), sign ? "plain" : "browser", sign],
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
