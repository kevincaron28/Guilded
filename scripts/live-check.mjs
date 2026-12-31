// Preview branch only: looks at the live site. Read-only.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const LIVE = "https://guildedwow.com", OUT = "live-out"; mkdirSync(OUT, { recursive: true });
const report = { at: new Date().toISOString(), redirects: [], pages: [] };
const ua = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36" };
for (const [path, lang] of [["/g/quebec-gold/", "en-US"], ["/g/quebec-gold/", "fr-CA,fr;q=0.9"], ["/g/quebec-gold", "en-US"], ["/g/quebec-gold/?lang=fr", "en-US"], ["/g/quebec-gold/?lang=en", "fr-CA"], ["/forever/g/quebec-gold/", "en-US"], ["/leaderboards/guild/quebec-gold", "en-US"], ["/forever/leaderboards/guild/quebec-gold", "en-US"], ["/g/no-such-guild-xyz/", "en-US"], ["/recruitment/guilds/sitemap.xml", "en-US"], ["/g/quebec-gold/guild.json", "en-US"]]) {
  let url = LIVE + path; const hops = [];
  for (let i = 0; i < 6; i++) { const res = await fetch(url, { redirect: "manual", headers: { ...ua, "accept-language": lang } }); const to = res.headers.get("location"); hops.push(`${res.status} ${url.replace(LIVE, "")}`); if (!to) { if (/sitemap|json/.test(path)) hops.push((await res.text()).slice(0, 700)); break; } url = new URL(to, url).href; }
  report.redirects.push({ path, lang, hops });
}
const list = [
  { name: "guild", en: "/g/quebec-gold/", fr: "/g/quebec-gold/", long: true }, { name: "roster", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr", at: "h2:text-matches('^(Roster|Effectif)$')" },
  { name: "home", en: "/", fr: "/fr/", at: "#live" }, { name: "hub", en: "/forever/", fr: "/fr/forever/", at: "[data-live=top]" },
  { name: "about", en: "/about/", fr: "/fr/about/", at: "text=/How the site is paid for|Comment le site est/" }, { name: "terms", en: "/terms/", fr: "/fr/terms/", at: "text=/How the site is paid for|Comment le site est/" },
  { name: "privacy", en: "/docs/PRIVACY.html", fr: "/docs/PRIVACY.html", at: "text=/^(Advertising and cookies)$/" }, { name: "privacy-fr", en: "/docs/PRIVACY.html", fr: "/docs/PRIVACY.html", at: "text=/^(Publicité et témoins)$/" },
  { name: "features", en: "/features/", fr: "/fr/features/", at: "figure:has(img[src*='discord/dungeon-run-'])" }, { name: "guide", en: "/guide/dungeons/", fr: "/fr/guide/dungeons/", at: "figure:has(img[src*='dungeon-run-'])" },
  { name: "duels", en: "/leaderboards/duels/", fr: "/leaderboards/duels/?lang=fr" }, { name: "levels", en: "/leaderboards/levels/?q=N%C3%B8", fr: "/leaderboards/levels/?q=N%C3%B8&lang=fr" }, { name: "race", en: "/leaderboards/levels/", fr: "/leaderboards/levels/?lang=fr" },
  { name: "roles", en: "/leaderboards/roles/?role=dps", fr: "/leaderboards/roles/?role=dps&lang=fr" }, { name: "guilds", en: "/leaderboards/guilds/?sort=members", fr: "/leaderboards/guilds/?sort=members&lang=fr" }, { name: "directory", en: "/recruitment/guilds/", fr: "/recruitment/guilds/?lang=fr" }];
const browser = await chromium.launch();
await Promise.all([390, 1280].flatMap((width) => ["en", "fr"].map(async (lang) => {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1, locale: lang === "fr" ? "fr-CA" : "en-US" });
  const page = await context.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  for (const shot of list) {
    try {
      const res = await page.goto(LIVE + shot[lang], { waitUntil: "load", timeout: 40_000 }); await page.waitForTimeout(1500);
      const decline = page.getByRole("button", { name: /^(Decline|Refuser)$/ }); if (await decline.count() && await decline.first().isVisible()) await decline.first().click();
      let top = 0, found = true;
      if (shot.at) { const spot = page.locator(shot.at + " >> visible=true").first(); found = await spot.count() > 0; if (found) { const box = await spot.boundingBox(); top = Math.max(0, (box?.y ?? 0) + await page.evaluate("scrollY") - 60); } }
      const facts = await page.evaluate(`(() => { const text = document.querySelector("main,body").innerText; const pick = (re) => [...new Set(text.match(re) || [])].slice(0, 12); return { lang: document.documentElement.lang, h1: document.querySelector("h1")?.innerText, overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, noindex: !!document.querySelector('meta[name=robots][content*=noindex]'), canonical: document.querySelector("link[rel=canonical]")?.href, no: pick(/N\\u00f8 \\S+/g), doubles: pick(/([A-Z]\\S+) \\1\\b/g), scores: pick(/score.\\d+/g), counts: pick(/(MEMBERS ON GUILDED|MEMBRES SUR GUILDED|CHARACTERS IN THE GUILD|PERSONNAGES DANS LA GUILDE|MEMBERS WITH A LINKED CHARACTER|MEMBRES AVEC UN PERSONNAGE LI\\u00c9|MEMBERS|MEMBRES)\\s+\\d+/gi), ads: pick(/[^.]*(consent choice|not personalised|pas personnalis\\u00e9es|choix de consentement)[^.]*\\./g) }; })()`);
      const h = shot.long ? (width === 390 ? 9000 : 6000) : shot.at ? (width === 390 ? 900 : 620) : (width === 390 ? 2000 : 1500);
      await page.screenshot({ path: `${OUT}/${shot.name}-${lang}-${width}.jpg`, type: "jpeg", quality: shot.long ? 60 : 78, fullPage: true, clip: { x: 0, y: top, width, height: Math.max(200, Math.min(h, facts.height - top)) } });
      report.pages.push({ name: shot.name, lang, width, status: res?.status(), url: page.url().replace(LIVE, ""), found, errors: errors.splice(0), facts });
    } catch (error) { report.pages.push({ name: shot.name, lang, width, failed: String(error).slice(0, 300) }); }
  }
  await context.close();
})));
await browser.close(); writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
