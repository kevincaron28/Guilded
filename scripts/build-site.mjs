// Compile only repository-owned public guides. This does not publish or start a bot.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, existsSync, readdirSync } from "node:fs";
import { dirname, posix } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { marked } from "marked";
import { EDITION_SECTIONS, editionHref, editionMenu, editionSection, editionSwitchHref, FOOTER_COLUMNS, footerLinks, localizedHref, navLinks } from "../site/nav.mjs";
import { WOW_EDITIONS, editionCards, editionHubs, editionPages } from "../site/editions.mjs";
import { GUIDE_REDIRECTS } from "../site/static-redirects.mjs";
import { keepPage, stripPoe, withoutPoe } from "../site/focus.mjs";
import { withPlaySigning, writeMobileAssociations } from "./mobile-associations.mjs";
import { releaseDay } from "../site/release-line.mjs";
import { deepenShallowClone } from "./git-history.mjs";
import { buildDungeonThumbs } from "./dungeon-thumbs.mjs";
import { rootAssets } from "./root-assets.mjs";
import { appsBlock, showsApps } from "../site/apps.mjs";
import { CONSENT_SCRIPT } from "../worker/consent-script.mjs";
import { ADS_CONFIG_SCRIPT, ADS_TXT } from "../worker/ads.mjs";

const guides = ["PRIVACY", "HOSTED_PILOT", "SUPPORT_GUILDED", "OWNER_WALKTHROUGH", "QUICK_START", "MEMBER_INSTALL", "DUNGEONS_GUIDE", "EPGP_GUIDE", "GUILD_OWNER_SETUP", "DEPLOY_ORACLE", "AI_SETUP_HELP", "AUTOMATION_QUICK_START"];
// Self-hosting, setup-prompt and automation notes: still built so existing links work, but kept out of search
// (noindex) and out of the sitemap, which lists only member-facing pages (audit 3 Dec 2026).
const UNLISTED_GUIDES = new Set(["DEPLOY_ORACLE", "AI_SETUP_HELP", "AUTOMATION_QUICK_START", "HOSTED_PILOT", "OWNER_WALKTHROUGH"]);
// The public address written into canonical links, the sitemap and robots.txt (docs/plans/GUILDEDWOW_DOMAIN.md).
// guildedwow.com is the main site (12 November 2026). SITE_ORIGIN (https only) overrides it; rollback = revert that PR.
const OLD_ORIGIN = "https://guilded.kcaron.top";
const DEFAULT_ORIGIN = "https://guildedwow.com";
const origin = /^https:\/\/[a-z0-9.-]+$/.test(process.env.SITE_ORIGIN ?? "") ? process.env.SITE_ORIGIN : DEFAULT_ORIGIN;
const guideDescriptions = {
  AUTOMATION_QUICK_START: "Optional member and officer automation: setup, status and stopping delivery. English and French.",
  PRIVACY: "Guilded privacy: data, permissions, retention and private support requests. English and French.",
  DUNGEONS_GUIDE: "Set up Guilded Dungeons, sync runs with Discord sign-in, manage your player profile and find open raids. English and French.",
  HOSTED_PILOT: "Free hosted Guilded bot: start with Guilded Lite, set up your server and connect with Discord sign-in after approval. English and French guide.",
  SUPPORT_GUILDED: "Optional coffee support for Guilded. Downloads and hosted access stay free; support never buys approval. English and French information.",
  OWNER_WALKTHROUGH: "Illustrated independent-hosting walkthrough for Guilded owners, with setup prerequisites and checks.",
  QUICK_START: "Choose addon-only play, EPGP or optional Discord sync for Guilded on WoW Forever. English and French quick setup.",
  MEMBER_INSTALL: `Install Guilded for WoW Forever and connect the optional companion. English and French instructions.`,
  EPGP_GUIDE: "Use Guilded EP/GP, core pools, loot methods and standings, with or without Discord. Practical English and French raid workflow.",
  GUILD_OWNER_SETUP: "Configure Guilded roles, permissions and optional Discord synchronization for your own guild.",
  DEPLOY_ORACLE: "Independent Guilded hosting on Ubuntu: prerequisites, installation, maintenance and service checks.",
  AI_SETUP_HELP: "Troubleshoot Guilded setup with safe diagnostic prompts and clear member and owner checks."
};
const sources = new Set(guides.map(name => `docs/${name}.md`));
const out = "dist/site";
writeMobileAssociations(out, withPlaySigning(process.env));
mkdirSync(`${out}/docs`, { recursive: true });
// The creator's static JSON-LD remains allowed without enabling arbitrary inline scripts.
const structuredData = [...readFileSync("site/creator/index.html", "utf8").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
const hashes = structuredData.map(match => `'sha256-${createHash("sha256").update(match[1]).digest("base64")}'`).join(" ");
// Optional Cloudflare Web Analytics (cookie-free page counts): set its public beacon token in
// site/analytics.json. Empty means no analytics script and an unchanged security policy.
const analyticsToken = JSON.parse(readFileSync("site/analytics.json", "utf8")).cloudflareBeaconToken ?? "";
if (analyticsToken && !/^[a-f0-9]{32}$/.test(analyticsToken)) throw new Error("site/analytics.json: cloudflareBeaconToken must be 32 hexadecimal characters");
const ADSENSE_ACCOUNT = '<meta name="google-adsense-account" content="ca-pub-6948243189424271">';
const beacon = analyticsToken ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${analyticsToken}"}'></script>` : "";
let headersFile = readFileSync("site/_headers", "utf8").replace("script-src 'self'", `script-src 'self' ${hashes}${analyticsToken ? " https://static.cloudflareinsights.com" : ""}`);
if (analyticsToken) headersFile = headersFile.replace("connect-src 'self'", "connect-src 'self' https://cloudflareinsights.com");
writeFileSync(`${out}/_headers`, headersFile);
// Published provider versions are independent of a local candidate/package bump.
const { guilded: publishedGuilded, mobile: publishedMobile } = JSON.parse(readFileSync("site/releases.json", "utf8"));
const version = publishedGuilded.github.version;
// The Start page's download button (WoW Forever only), never from the markdown.
const startEditions = french => {
  const query = french ? "?lang=fr" : "";
  const buttons = WOW_EDITIONS.map(edition => `<a class="button secondary" href="/editions/${edition.id}/${query}">${edition.name} <span aria-hidden="true">→</span></a>`).join("");
  return `<div class="start-editions">${buttons}</div><p class="small">${french ? "Fermez WoW avant d’installer." : "Close WoW before you install."}</p>`;
};
const renderVersions = content => content.replaceAll("{{GUILDED_VERSION}}", version).replaceAll("{{GUILDED_CURSEFORGE_VERSION}}", publishedGuilded.curseforge.version)
  .replaceAll("{{COMPANION_DIRECT_URL}}", publishedGuilded.companionDirect.siteUrl ?? publishedGuilded.companionDirect.url).replaceAll("{{COMPANION_DIRECT_VERSION}}", publishedGuilded.companionDirect.version).replaceAll("{{COMPANION_DIRECT_SHA256}}", publishedGuilded.companionDirect.sha256);
// The Android app comes from Google Play only: Google's own badge (unaltered, a copy in site/images/play so no request
// reaches Google before consent) linking to the listing.
// While releases.json says stage "testing", a line under it links to the closed test; "production" removes that line.
const playBadge = french => {
  const { stage, storeUrl, testingUrl } = publishedMobile.android;
  const image = `/images/play/${french ? "fr-ca" : "en"}_badge_web_generic.png`;
  const testing = stage === "testing" ? `<p class="small play-testing">${french ? "En test : " : "In testing: "}<a href="${testingUrl}">${french ? "rejoindre le test" : "join the test"}</a></p>` : "";
  const legal = french ? "Google Play et le logo Google Play sont des marques de commerce de Google LLC." : "Google Play and the Google Play logo are trademarks of Google LLC.";
  return `<div class="play-download"><a class="play-badge" href="${storeUrl}"><img src="${image}" alt="${french ? "L’obtenir sur Google Play" : "Get it on Google Play"}" width="194" height="75" loading="lazy"></a>${testing}<p class="small play-legal">${legal}</p></div>`;
};
// The home page is one document for both languages: both badges, the language switch shows one.
const homePlayBadge = `<div class="android-phone"><div data-language-copy="en" lang="en">${playBadge(false)}</div><div data-language-copy="fr" lang="fr" hidden>${playBadge(true)}</div></div>`;
// Static pages link relative to the site root (so a project subpath works); bot pages stay absolute.
const staticHref = prefix => item => item.bot || item.key === "companion" || /^(?:https?:|\/#)/.test(item.href) ? item.href : prefix + item.href.slice(1);
const bilingualLabel = ({ en, fr }) => en === fr ? en : `<span data-en="${en}" data-fr="${fr}">${en}</span>`;
// The header's WoW version switcher (site/nav.mjs). A page of one edition shows "Playing: Retail";
// elsewhere it reads "Your WoW" until site.js finds the visitor's remembered edition.
const versionMenu = (path, edition, { french = false, bilingual = false } = {}) => {
  const label = (en, fr) => bilingual ? bilingualLabel({ en, fr }) : french ? fr : en;
  const section = editionSection(edition);
  const title = section ? `${label("Playing:", "Je joue à :")} <strong>${label(section.en, section.fr)}</strong>`
    : `<span data-edition-none>${label("Choose your WoW", "Choisir votre WoW")}</span><span data-edition-playing hidden>${label("Playing:", "Je joue à :")} <strong></strong></span>`;
  return editionMenu({ current: section?.id ?? null, title, label: other => label(other.en, other.fr), href: other => editionSwitchHref(path, other.id) });
};
// The day the shown version came out (releases.json guilded.github.publishedAt), beside the version on the home page.
const releaseDate = releaseDay(publishedGuilded.github.publishedAt, "en") ? `<time datetime="${publishedGuilded.github.publishedAt}" data-en="${releaseDay(publishedGuilded.github.publishedAt, "en")}" data-fr="${releaseDay(publishedGuilded.github.publishedAt, "fr")}">${releaseDay(publishedGuilded.github.publishedAt, "en")}</time>` : "";
const homeNav = versionMenu("/", null, { bilingual: true }) + navLinks({ href: staticHref(""), label: bilingualLabel });
const homeFooter = footerLinks({ href: staticHref(""), label: bilingualLabel, columnLabel: key => bilingualLabel(FOOTER_COLUMNS[key]), ariaLabel: "Site map" }).replace("<nav ", '<nav data-label-en="Site map" data-label-fr="Plan du site" ');
for (const name of ["index.html", "style.css", "site.js", "design-tokens.css", "atelier.css", "language.js", "nav.mjs"]) {
  // The home page's version cards open each edition's hub (/forever/, /retail/...).
  const content = renderVersions(readFileSync(`site/${name}`, "utf8")).replace("{{RELEASE_DATE}}", releaseDate).replace("{{HOME_PLAY_BADGE}}", homePlayBadge).replace("{{OUR_APPS}}", appsBlock("bilingual")).replace("{{SITE_NAV}}", homeNav).replace("{{FOOTER_COLS}}", homeFooter).replace("{{EDITION_CARDS}}", editionCards({ hubs: true }));
  // Files a page loads get root addresses as it is written (scripts/root-assets.mjs): a /fr/ copy then asks for the
  // same static files, not for /fr/ ones that only the Worker can answer.
  writeFileSync(`${out}/${name}`, name === "index.html" ? rootAssets(content.replaceAll(OLD_ORIGIN, origin).replaceAll("/images/social/guilded-card.png", "/images/social/og-home.jpg"), "/index.html") : content);
}
// Only the web fonts: the Discord-card TTFs (Carlito, Pirata One, Source Serif TTF) and fonts.conf are read by the bot
// from site/fonts and no page asks for them (site/fonts/README.md), so they stay out of the deployed site (1.5 MB).
cpSync("site/fonts", `${out}/fonts`, { recursive: true, filter: (src) => !/\.(ttf|conf)$/i.test(src) });
// The header logo (88 px, 3 KB instead of the 324 KB original), favicons and the 1200 × 630 link-preview card.
for (const name of ["logo-88.webp", "favicon.png", "apple-touch-icon.png"]) copyFileSync(`site/brand/${name}`, `${out}/${name}`);
cpSync("site/images/social", `${out}/images/social`, { recursive: true });
cpSync("site/images/cards", `${out}/images/cards`, { recursive: true });
cpSync("site/images/addon", `${out}/images/addon`, { recursive: true });
cpSync("site/images/discord", `${out}/images/discord`, { recursive: true });
cpSync("site/images/phone", `${out}/images/phone`, { recursive: true });
cpSync("site/images/play", `${out}/images/play`, { recursive: true });
cpSync("site/images/streamer-kit", `${out}/images/streamer-kit`, { recursive: true });
cpSync("site/images/hero", `${out}/images/hero`, { recursive: true });
// Painted website pictures (banner, tiles, section headers, medals): site/images/web.
cpSync("site/images/web", `${out}/images/web`, { recursive: true });
// Continent pictures behind the PvP zone map (src/services/pvp-zone-rects.ts CONTINENT_IMAGES).
cpSync("site/images/pvp-map", `${out}/images/pvp-map`, { recursive: true });
// Painted badge frames and emblems (scripts/build-badge-art.mjs): the achievements page layers them as images.
cpSync("site/badge-art", `${out}/badge-art`, { recursive: true });
// The painted crown of the season titles (src/services/season-titles-web.ts).
cpSync("site/podium-art/crown.webp", `${out}/podium-art/crown.webp`);
// Painted card backdrops (site/card-art): Discord season embeds load their pictures from here.
cpSync("site/card-art", `${out}/card-art`, { recursive: true });
// The dungeon paintings as 480 px thumbnails and 1200 px covers (scripts/dungeon-thumbs.mjs) for the leaderboards.
await buildDungeonThumbs("site/dungeon-art", `${out}/images/dungeons`);
cpSync("site/creator", `${out}/creator`, { recursive: true });
// Guide screenshots (docs/SCREENSHOT_SHOTLIST.md): captured later; until a file exists the page shows a marked placeholder.
if (existsSync("site/assets")) cpSync("site/assets", `${out}/assets`, { recursive: true });
writeFileSync(`${out}/creator/index.html`, renderVersions(readFileSync("site/creator/index.html", "utf8")));
mkdirSync(`${out}/images/showcase`, { recursive: true });
for (const name of readdirSync("site/images/showcase")) {
  if (/\.(png|jpe?g|webp)$/.test(name)) copyFileSync(`site/images/showcase/${name}`, `${out}/images/showcase/${name}`);
}
// The released addon zips, served from this site so a download never depends on GitHub release downloads
// (GitHub returned 504s for hours on 8 November 2026). Bytes are the published release files; release steps copy them here.
if (existsSync("site/downloads")) cpSync("site/downloads", `${out}/downloads`, { recursive: true });
// The companion reads /releases.json before GitHub: the installer's version, size and SHA-256 and the
// addon zips' SHA-256 (companion-app/update-check.cjs, addon-installer.cjs).
copyFileSync("site/releases.json", `${out}/releases.json`);
// Trash Pull's calendar: the days its raids, season and events open (mobile/src/game/calendarSync.ts reads it, so a date can
// move without a new Play upload).
copyFileSync("site/trash-pull-calendar.json", `${out}/trash-pull-calendar.json`);
// Google's public ownership files are curated separately from other local files.
// They are served on both sites by the existing static asset binding.
if (existsSync("site/verification")) {
  for (const name of readdirSync("site/verification")) {
    if (!/^google[a-f0-9]{8,64}\.html$/.test(name)) continue;
    const source = `site/verification/${name}`;
    if (readFileSync(source, "utf8").trim() !== `google-site-verification: ${name}`) {
      throw new Error(`Unexpected Google verification content: ${source}`);
    }
    copyFileSync(source, `${out}/${name}`);
  }
}
// Same 400 px logo as docs/branding/guilded-logo-400.png, saved with a palette (90 KB instead of 324 KB).
copyFileSync("site/brand/logo-400.png", `${out}/logo.png`);
cpSync("docs/images/owner-setup", `${out}/docs/images/owner-setup`, { recursive: true });
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
// Painted header under the menu of guide articles, /start/ and /reference/ (site/images/web/guide-header-*.webp); decorative.
const guideHeader = prefix => `<img class="guide-header" src="${prefix}images/web/guide-header-1600.webp" srcset="${prefix}images/web/guide-header-800.webp 800w, ${prefix}images/web/guide-header-1600.webp 1600w" sizes="(max-width:900px) 100vw, 900px" alt="" width="1600" height="360" fetchpriority="high">`;
const siteNav = (prefix, { french = false, current = null, bilingual = false, edition = null } = {}) => navLinks({ href: item => french ? localizedHref(editionHref(staticHref(prefix)(item), edition), "fr") : editionHref(staticHref(prefix)(item), edition), current, label: item => bilingual ? bilingualLabel(item) : french ? item.fr : item.en });
// The footer columns under every page (site/nav.mjs): the places the header no longer lists.
const siteFooterCols = (prefix, { french = false, bilingual = false, edition = null } = {}) => footerLinks({ href: item => french ? localizedHref(editionHref(staticHref(prefix)(item), edition), "fr") : editionHref(staticHref(prefix)(item), edition), label: item => bilingual ? bilingualLabel(item) : french ? item.fr : item.en, columnLabel: key => bilingual ? bilingualLabel(FOOTER_COLUMNS[key]) : FOOTER_COLUMNS[key][french ? "fr" : "en"], ariaLabel: french ? "Plan du site" : "Site map" });
const languageControls = `<div class="language-switch" role="group" aria-label="Language / Langue"><button type="button" data-set-language="en" aria-pressed="true">EN</button><button type="button" data-set-language="fr" aria-pressed="false">FR</button></div>`;
const siteHeader = (prefix, french = false, current = null, bilingual = false, edition = null, path = "/") => `<header class="site-header"><div class="header-inner"><a class="brand" href="${prefix}${french ? 'quebec-gold/' : 'index.html'}"><img src="${prefix}logo-88.webp" alt="" width="44" height="44"><span>${french ? 'QUEBEC GOLD' : 'GUILDED'}<span class="brand-caption">${french ? 'ON SE RETROUVE EN JEU.' : bilingual ? '<span data-en="YOUR GUILD, CONNECTED." data-fr="VOTRE GUILDE, CONNECTÉE.">YOUR GUILD, CONNECTED.</span>' : 'YOUR GUILD, CONNECTED.'}</span></span></a><button class="menu-toggle" type="button" aria-controls="main-navigation" aria-expanded="false" hidden>Menu <span aria-hidden="true">☰</span></button><nav id="main-navigation" aria-label="${french ? 'Navigation principale' : 'Main navigation'}"${bilingual ? ' data-label-en="Main navigation" data-label-fr="Navigation principale"' : ""}>${versionMenu(path, edition, { french, bilingual })}${siteNav(prefix, { french, current, bilingual, edition })}${bilingual ? languageControls : ""}</nav></div></header>`;
for (const source of sources) {
  const md = readFileSync(source, "utf8");
  const title = md.match(/^# (.+)$/m)?.[1] || "Guilded guide";
  const description = escape(guideDescriptions[source.slice(5, -3)]);
  const canonical = `${origin}/${source.replace(/\.md$/, "")}`;
  // The four main guides, with this one marked; the guide sources no longer repeat these links.
  const guideLinks = [["QUICK_START", "Quick start", "Démarrage"], ["MEMBER_INSTALL", "Install", "Installation"], ["DUNGEONS_GUIDE", "Dungeons", "Donjons"], ["EPGP_GUIDE", "EPGP", "EPGP"], ["HOSTED_PILOT", "Discord bot", "Bot Discord"]]
    .map(([name, label, fr]) => `<a href="/docs/${name}.html"${source === `docs/${name}.md` ? ' aria-current="page"' : ''}><span data-en="${label}" data-fr="${fr}">${label}</span></a>`).join('');
  const relatedGuides = `<nav class="guide-nav" aria-label="Guilded guides">${guideLinks}${md.includes('id="fr"') ? '<a class="guide-fr" href="#fr" lang="fr">Français ↓</a>' : ''}</nav>`;
  let body = marked.parse(md, { walkTokens(token) {
    if ((token.type !== "link" && token.type !== "image") || /^(https?:|#|mailto:)/.test(token.href)) return;
    const [path, fragment] = token.href.split("#");
    const target = posix.normalize(posix.join(dirname(source).replaceAll("\\", "/"), path));
    if (!existsSync(target)) throw new Error(`Missing guide target: ${source} -> ${target}`);
    if (sources.has(target)) token.href = path.replace(/\.md$/, ".html") + (fragment ? `#${fragment}` : "");
    else if (token.type === "link") token.href = `https://github.com/kevincaron28/Guilded/blob/main/${target}` + (fragment ? `#${fragment}` : "");
  }}).replace(/<h([1-6])>(.*?)<\/h\1>/g, (_, level, content) => {
    const slug = content.replace(/<[^>]*>/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-");
    return `<h${level} id="${slug}">${content}</h${level}>`;
  });
  if (source === "docs/AUTOMATION_QUICK_START.md") body = body.replace('id="français"', 'id="fr"');
  if (source === "docs/QUICK_START.md") body = body.replace('<section id="fr"', '</div><section data-language-copy="fr" id="fr"').replace(/^/, '<div data-language-copy="en">');
  writeFileSync(`${out}/${source.replace(/\.md$/, ".html")}`, rootAssets(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111312"><title>${escape(title)} · Guilded</title><meta name="description" content="${description}">${UNLISTED_GUIDES.has(source.slice(5, -3)) ? '<meta name="robots" content="noindex,follow">' : ""}<link rel="canonical" href="${canonical}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${description}"><meta property="og:type" content="article"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${origin}/images/social/guilded-card.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="../favicon.png" type="image/png"><link rel="apple-touch-icon" href="../apple-touch-icon.png"><link rel="stylesheet" href="../design-tokens.css"><link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="../atelier.css"><script src="../site.js" defer></script><script src="../language.js" type="module"></script></head><body class="site-page docs-page"><a class="skip" href="#main">Skip to content</a>${siteHeader('../', false, 'guides', true)}<main class="guide" id="main" tabindex="-1">${guideHeader('../')}${relatedGuides}${body}</main><footer class="site-footer">${siteFooterCols('../', { bilingual: true })}<div class="footer-bottom"><a href="../index.html"><span data-en="Guilded · The product" data-fr="Guilded · Le produit">Guilded · The product</span></a><a href="https://ko-fi.com/wowguilded"><span data-en="Buy me a coffee ↗" data-fr="Offrir un café ↗">Buy me a coffee ↗</span></a><p><span data-en="Free for noncommercial use. Not affiliated with Blizzard Entertainment." data-fr="Gratuit pour un usage non commercial. Sans affiliation avec Blizzard Entertainment.">Free for noncommercial use. Not affiliated with Blizzard Entertainment.</span></p></div></footer></body></html>`, `/${source.replace(/\.md$/, ".html")}`));
}
// Public content is explicitly curated; never import guild/database data here.

// Pages of another WoW edition or of a held game (companion/active-games.mjs) are not built; the Worker redirects
// their old addresses (worker/index.mjs).
const pages = [...JSON.parse(readFileSync("site/pages.json", "utf8")), ...editionPages(version, publishedGuilded.curseforge), ...editionHubs(version, publishedGuilded.curseforge)].filter(page => keepPage(page)).map(page => withoutPoe(page));
// The bot-served public pages too, in each edition's section; published guild pages have their
// own sitemap, served by the bot.
// Share image per section (scripts/build-og-images.mjs); other pages keep the generic card.
const OG_SECTIONS = [["guide/", "og-guide.jpg"], ["forever/", "og-forever.jpg"], ["start/", "og-start.jpg"], ["reference/", "og-start.jpg"], ["g/", "og-guild.jpg"], ["companion/", "og-companion.jpg"], ["community/", "og-community.jpg"], ["quebec-gold/", "og-community.jpg"], ["features/", "og-home.jpg"], ["officers/", "og-guild.jpg"], ["status/", "og-home.jpg"], ["delete-my-data/", "og-home.jpg"], ["supporter/", "og-home.jpg"], ["mobile/", "og-download.jpg"], ["download/", "og-download.jpg"], ["editions/", "og-download.jpg"]];
const ogImage = path => OG_SECTIONS.find(([prefix]) => path.startsWith(prefix))?.[1] ?? "guilded-card.png";
const isRedirected = path => Object.hasOwn(GUIDE_REDIRECTS, path) || Object.hasOwn(GUIDE_REDIRECTS, path.replace(/\/$/, ""));
// The bot-served public pages: each one canonicalizes to itself in English (clean URL) and in French (/fr/ path), with
// hreflang pointing at the pair (src/services/web-layout.ts), so both are valid sitemap entries.
// Source file of each static sitemap URL, for its lastmod (a page's markdown).
const pageSources = new Map();
// Single players and runs are noindex and in no sitemap (AdSense review, 5 Dec 2026); the bot's /leaderboards/sitemap.xml
// lists guild pages only. A dungeon's ranking is the board with
// ?dungeon=, whose canonical is the board itself, so it is not listed apart.
const BOT_SECTION_PAGES = ["leaderboards/", "leaderboards/dungeons/", "leaderboards/characters/", "leaderboards/guilds/", "leaderboards/scoring/", "leaderboards/raids/", "leaderboards/duels/", "leaderboards/pvp/", "leaderboards/levels/", "recruitment/", "recruitment/guilds/", "players/"];
const publicUrls = ["/", ...guides.filter(name => !UNLISTED_GUIDES.has(name)).map(name => `/docs/${name}`), ...EDITION_SECTIONS.flatMap(({ slug }) => BOT_SECTION_PAGES.flatMap(page => [`/${slug}/${page}`, `/fr/${slug}/${page}`]))].filter(path => !isRedirected(path));
// Markdown headings on site pages get an id, so "Jump to" links such as /reference/#wow-addon land (HTML headings keep theirs).
const headingIds = (html) => html.replace(/<h([2-4])>(.*?)<\/h\1>/g, (_, level, content) => {
  const slug = content.replace(/<[^>]*>/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");
  return slug ? `<h${level} id="${slug}">${content}</h${level}>` : `<h${level}>${content}</h${level}>`;
});
for (const page of pages) {
  const prefix = "../".repeat(page.path.split("/").filter(Boolean).length);
  const french = page.lang === "fr";
  const bilingual = !!page.sourceFr || !!page.bilingual;
  const pageText = (en, fr) => bilingual ? `<span data-en="${escape(en)}" data-fr="${escape(fr)}">${en}</span>` : french ? fr : en;
  const descriptionAttributes = bilingual ? ` data-content-en="${escape(page.description)}" data-content-fr="${escape(page.descriptionFr)}"` : '';
  const titleAttributes = bilingual ? ` data-content-en="${escape(page.title)}" data-content-fr="${escape(page.titleFr)}"` : '';
  const fill = (markdown, fr) => renderVersions(stripPoe(markdown)).replaceAll("{{START_EDITIONS}}", startEditions(fr)).replaceAll("{{PLAY_BADGE}}", playBadge(fr));
  const enBody = page.body ?? headingIds(marked.parse(fill(readFileSync(`site/pages/${page.source}`, "utf8"), french)));
  const body = page.sourceFr ? `<div data-language-copy="en" lang="en">${enBody}</div><div data-language-copy="fr" lang="fr" hidden>${headingIds(marked.parse(fill(readFileSync(`site/pages/${page.sourceFr}`, "utf8"), true)))}</div>` : enBody;
  const communityLabel = (en, fr) => page.community ? `<span data-en="${en}" data-fr="${fr}">${en}</span>` : fr;
  const communityNav = french || page.community ? `<nav class="community-subnav" aria-label="${page.community ? 'Quebec Gold' : 'Dans Quebec Gold'}">${[['quebec-gold/', communityLabel('The community', 'La communauté')], ['g/quebec-gold/', 'World of Warcraft']].map(([path, label]) => `<a href="${prefix}${path}"${page.path === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>` : '';
  mkdirSync(`${out}/${page.path}`, { recursive: true });
  writeFileSync(`${out}/${page.path}index.html`, rootAssets(`<!doctype html>
<html lang="${page.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111312"><title${bilingual ? ` data-en="${escape(page.title)}" data-fr="${escape(page.titleFr)}"` : ""}>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"${descriptionAttributes}><link rel="canonical" href="${origin}/${page.path}">${page.draft || page.noindex ? '<meta name="robots" content="noindex,follow">' : ''}<meta property="og:title" content="${escape(page.title)}"${titleAttributes}><meta property="og:description" content="${escape(page.description)}"${descriptionAttributes}><meta property="og:type" content="website"><meta property="og:url" content="${origin}/${page.path}"><meta property="og:image" content="${origin}/images/social/${ogImage(page.path)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="${prefix}favicon.png" type="image/png"><link rel="apple-touch-icon" href="${prefix}apple-touch-icon.png"><link rel="stylesheet" href="${prefix}design-tokens.css"><link rel="stylesheet" href="${prefix}style.css"><link rel="stylesheet" href="${prefix}atelier.css"><script src="${prefix}site.js" defer></script>${bilingual ? `<script src="${prefix}language.js" type="module"></script>` : ""}</head>
<body class="site-page ${page.hub ? 'edition-page hub-page' : page.path.startsWith('editions/') ? 'edition-page' : french || page.community ? 'community-page' : 'features-page'}"><a class="skip" href="#main">${pageText('Skip to content', 'Aller au contenu')}</a>${siteHeader(prefix, french, page.path.startsWith('editions/') ? 'download' : { 'start/': 'start', 'features/': 'features', 'officers/': 'features' }[page.path] ?? null, bilingual, page.gameEdition, `/${page.path}`)}<main class="guide recruitment" id="main" tabindex="-1">${communityNav}${page.draft ? '<aside class="note"><strong>Aperçu de recrutement</strong><p>Les informations de guilde et le contact public restent à confirmer avant publication.</p></aside>' : ''}${["guide/", "start/", "reference/"].some(start => page.path.startsWith(start)) ? guideHeader(prefix) : ""}${body}${showsApps(page.path) ? appsBlock(bilingual ? "bilingual" : french ? "fr" : "en") : ""}</main><footer class="site-footer">${siteFooterCols(prefix, { french, bilingual, edition: page.gameEdition })}<div class="footer-bottom"><a href="${prefix}index.html">Guilded · ${pageText('The product', 'Le produit')}</a><a href="${prefix}quebec-gold/">Quebec Gold · ${pageText('The community', 'La communauté')}</a><a href="https://kcaron.top/">${pageText('By', 'Par')} KCaron ↗</a><a href="https://ko-fi.com/wowguilded">${pageText('Buy me a coffee', 'Offrir un café')} ↗</a><p>${pageText('Free for noncommercial use. Not affiliated with Blizzard Entertainment.', 'Gratuit pour un usage non commercial. Sans affiliation avec Blizzard Entertainment.')}</p></div></footer></body></html>`, `/${page.path}index.html`));
  // A page whose address redirects (worker/localized-assets.mjs) is not a sitemap entry; its target is listed once.
  if (!page.draft && !page.noindex && !isRedirected(`/${page.path}`)) publicUrls.push(`/${page.path}`);
  if (page.source) pageSources.set(`/${page.path}`, `site/pages/${page.source}`);
}
// Styled 404: a header, one sentence and a way home (the Worker serves it, with status 404, for an address nobody serves: worker/localized-assets.mjs notFoundPage).
{
  const b = (en, fr) => `<span data-en="${escape(en)}" data-fr="${escape(fr)}">${en}</span>`;
  writeFileSync(`${out}/404.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111312"><meta name="robots" content="noindex"><title data-en="Page not found · Guilded" data-fr="Page introuvable · Guilded">Page not found · Guilded</title><link rel="icon" href="/favicon.png" type="image/png"><link rel="stylesheet" href="/design-tokens.css"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/atelier.css"><script src="/site.js" defer></script><script src="/language.js" type="module"></script></head><body class="site-page features-page"><a class="skip" href="#main">${b('Skip to content', 'Aller au contenu')}</a>${siteHeader('/', false, null, true)}<main class="guide not-found" id="main" tabindex="-1"><img class="nf-art" src="/images/web/404-1200.webp" srcset="/images/web/404-800.webp 800w, /images/web/404-1200.webp 1200w" sizes="(max-width:1000px) 100vw, 1000px" alt="" width="1200" height="675" fetchpriority="high"><div class="nf-text"><span class="nf-code">404</span><h1>${b('This page wandered off', 'Cette page s’est égarée')}</h1><p>${b('The address may be old or mistyped. Head back to the start and pick up from there.', 'L’adresse est peut-être ancienne ou mal écrite. Revenez à l’accueil et reprenez à partir de là.')}</p><p><a class="button" href="/">${b('Go home', 'Retour à l’accueil')}</a></p></div></main><footer class="site-footer">${siteFooterCols('/', { bilingual: true })}</footer></body></html>`);
}
writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${publicUrls.map(path => `<url><loc>${origin}${path}</loc></url>`).join('')}</urlset>\n`);
// The ad consent banner as a plain file (25 Nov 2026): served by Cloudflare's static assets, it no longer runs the Worker on
// every ad page view. Pages name it only while GUILDED_ADS is on (worker/ads.mjs withAds); the Worker keeps its own copy.
writeFileSync(`${out}/consent.js`, CONSENT_SCRIPT);
writeFileSync(`${out}/ads-config.js`, ADS_CONFIG_SCRIPT);
// app-ads.txt (1 Dec 2026): AdMob checks it on the developer website named on the Play listing (guildedwow.com) for the phone
// app's banner. Same publisher line as ads.txt; the Worker answers it too.
writeFileSync(`${out}/app-ads.txt`, ADS_TXT);
// ads.txt too (2 Dec 2026, docs/WORKER_QUOTA.md): the same bytes on every host, so the static assets answer it.
writeFileSync(`${out}/ads.txt`, ADS_TXT);
// Crawl-delay (25 Nov 2026): every crawled leaderboard page is a Worker request (free plan: 100,000 a day) and crawlers made
// a third of them. Bing, Yandex and most AI crawlers honour it; Google ignores it.
writeFileSync(`${out}/robots.txt`, `User-agent: *\nCrawl-delay: 10\nAllow: /\nDisallow: /me\nDisallow: /me/\nDisallow: /auth/\nDisallow: /api/\nDisallow: /health\nDisallow: /owner\nDisallow: /owner/\nSitemap: ${origin}/sitemap.xml\nSitemap: ${origin}/recruitment/guilds/sitemap.xml\nSitemap: ${origin}/leaderboards/sitemap.xml\n`);
// Each bilingual public page has crawlable EN/FR alternatives. The Worker
// renders ?lang=fr on the server, including for clients without JavaScript.
function languageAlternates(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) { languageAlternates(path); continue; }
    if (!entry.name.endsWith('.html')) continue;
    let html = readFileSync(path, 'utf8');
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
    if (beacon && !path.includes("/creator/") && !html.includes("cloudflareinsights")) { html = html.replace("</head>", `${beacon}</head>`); writeFileSync(path, html); }
    // AdSense site ownership: Google's reviewer reads this tag in the page head (docs/plans/ADS_CONSENT.md). Inert on
    // its own; the Worker adds the ad script, non-personalised until the visitor accepts, on its allowed pages.
    if (/<head[\s>]/i.test(html) && !html.includes('name="google-adsense-account"')) { html = html.replace(/<head(\s[^>]*)?>/i, (head) => `${head}${ADSENSE_ACCOUNT}`); writeFileSync(path, html); }
    if (!canonical || !html.includes('data-fr=')) continue;
    const french = new URL(canonical);
    if (canonical.startsWith(origin)) {
      let path = french.pathname;
      if (path !== "/" && !path.endsWith("/") && !path.endsWith(".html")) path += "/";
      french.pathname = path === "/" ? "/fr/" : `/fr${path}`;
      french.search = "";
    } else french.searchParams.set("lang", "fr");
    html = html.replace('</head>', `<link rel="alternate" hreflang="en" href="${escape(canonical)}"><link rel="alternate" hreflang="fr" href="${escape(french.href)}"><link rel="alternate" hreflang="x-default" href="${escape(canonical)}"></head>`);
    writeFileSync(path, html);
    const frenchLoc = french.pathname + french.search;
    if (canonical.startsWith(origin) && !/name="robots" content="noindex/.test(html) && !isRedirected(new URL(canonical).pathname) && !publicUrls.includes(frenchLoc)) publicUrls.push(frenchLoc);
  }
}
languageAlternates(out);
// lastmod is a real date, never invented: the last commit that touched the page's own source file (guide or page
// markdown, the creator page), else the date of the commit being built (stable across rebuilds of one commit); the
// build date outside a git checkout. Never later than today. Bot-served pages (leaderboards, recruitment, players)
// have no source file: they take the build commit's date.
const today = new Date().toISOString().slice(0, 10);
const gitDay = (...args) => { try { const day = execFileSync("git", ["log", "-1", "--format=%cs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null; } catch { return null; } };
// Cloudflare clones shallowly, so without file history every page would take the build date. Best effort: never fails the build.
const history = deepenShallowClone();
if (history !== "not-shallow") console.log(`git history: ${history}`);
const buildDay = gitDay() ?? today;
const lastmodOf = (sourceFile) => { const day = (sourceFile && existsSync(sourceFile) ? gitDay("--", sourceFile) : null) ?? buildDay; return day > today ? today : day; };
const sourceOfUrl = (path) => path === "/" ? "site/index.html" : pageSources.get(path.split("?")[0].replace(/^\/fr(?=\/)/, "")) ?? (/^\/docs\/[A-Za-z0-9_-]+$/.test(path) ? `docs/${path.slice(6)}.md` : null);
writeFileSync(`${out}/creator/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://kcaron.top/</loc><lastmod>${lastmodOf("site/creator/index.html")}</lastmod></url><url><loc>https://kcaron.top/?lang=fr</loc><lastmod>${lastmodOf("site/creator/index.html")}</lastmod></url></urlset>\n`);
writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${publicUrls.map(path => `<url><loc>${escape(origin + path)}</loc><lastmod>${lastmodOf(sourceOfUrl(path))}</lastmod></url>`).join('')}</urlset>\n`);
// The iPhone web app (guildedwow.com/webapp/, mobile/scripts/build-web.mjs). Built when the phone app's dependencies are
// installed; Cloudflare's build (WORKERS_CI) installs them first. GUILDED_WEBAPP=0 skips it. It never fails the site
// build: the website deploys without the web app and says so in the log.
if (process.env.GUILDED_WEBAPP !== "0") {
  try {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    if (!existsSync("mobile/node_modules/expo") && process.env.WORKERS_CI) execFileSync(npm, ["ci", "--no-audit", "--no-fund"], { cwd: "mobile", stdio: "inherit", shell: process.platform === "win32" });
    if (existsSync("mobile/node_modules/expo")) execFileSync(process.execPath, ["scripts/build-web.mjs", `../${out}/webapp`], { cwd: "mobile", stdio: "inherit" });
    else console.log("iPhone web app skipped: run npm install in mobile/ to include it.");
  } catch (error) {
    console.warn(`iPhone web app NOT built, the site deploys without it: ${error.message}`);
  }
}
console.log(`Built ${out}: landing page, ${pages.length} feature/community pages and ${sources.size} guides. No deployment performed.`);
