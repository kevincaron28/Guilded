import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import worker from "../worker/index.mjs";
import { GUIDE_REDIRECTS } from "../site/static-redirects.mjs";
import { frenchDocsHref, languageUrl, staticRedirect } from "../worker/localized-assets.mjs";

const env = { GUILDED_CANONICAL_HOST: "guildedwow.com", ASSETS: { fetch: vi.fn(async () => new Response("asset")) } };
const get = (url: string) => worker.fetch(new Request(url, { redirect: "manual" }), env);

describe("search-engine fixes in the Worker", () => {
  it("moves /index.html paths to the directory URL on every host and drops lang under /fr/", async () => {
    for (const [from, to] of [
      ["https://guildedwow.com/fr/index.html", "/fr/"],
      ["https://guildedwow.com/fr/index.html?lang=fr", "/fr/"],
      ["https://guildedwow.com/index.html", "/"],
      ["https://guildedwow.com/guide/start/index.html", "/guide/start/"],
    ] as const) {
      const response = await get(from);
      expect(response.status, from).toBe(301);
      expect(response.headers.get("location"), from).toBe(to);
    }
    expect((await get("https://www.guildedwow.com/fr/index.html")).status).toBe(301);
  });
  it("moves the old host's sitemap to guildedwow.com", async () => {
    const response = await get("https://guilded.kcaron.top/sitemap.xml");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://guildedwow.com/sitemap.xml");
  });
  it("does not move the API, downloads, health, feed, ads.txt or other .xml files on the old host", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    for (const path of ["/api/v1/ping", "/downloads/Guilded.Companion.Setup.exe", "/health", "/releases.json", "/ads.txt", "/recruitment/guilds/sitemap.xml"]) {
      const response = await get(`https://guilded.kcaron.top${path}`);
      expect(response.headers.get("location")?.startsWith("https://guildedwow.com") ?? false, path).toBe(false);
    }
    vi.unstubAllGlobals();
  });
});

describe("French addresses of clean pages without a slash", () => {
  it("resolves a French guide's relative links from the English page, not from /fr/docs/PRIVACY/ (17 Dec 2026 404s)", () => {
    expect(frenchDocsHref("../guide/start/?lang=fr", "/docs/PRIVACY/")).toBe("/guide/start/?lang=fr");
    expect(frenchDocsHref("../about/", "/docs/PRIVACY/")).toBe("/about/");
    expect(frenchDocsHref("HOSTED_PILOT.html#fr", "/docs/SUPPORT_GUILDED/")).toBe("/docs/HOSTED_PILOT.html#fr");
    expect(frenchDocsHref("../style.css", "/docs/PRIVACY/")).toBe("/style.css");
    expect(frenchDocsHref("#fr", "/docs/PRIVACY/")).toBe("#fr");
    expect(frenchDocsHref("https://ko-fi.com/wowguilded", "/docs/PRIVACY/")).toBe("https://ko-fi.com/wowguilded");
    expect(frenchDocsHref("../../download/", "/guide/start/")).toBe("../../download/");
  });

  it("names /fr/docs/PRIVACY/ as the French address of /docs/PRIVACY, matching the sitemap and hreflang", () => {
    expect(languageUrl("https://guildedwow.com/docs/PRIVACY", "fr")).toBe("https://guildedwow.com/fr/docs/PRIVACY/");
    expect(languageUrl("https://guildedwow.com/fr/docs/PRIVACY/", "fr")).toBe("https://guildedwow.com/fr/docs/PRIVACY/");
    expect(languageUrl("https://guildedwow.com/guide/start/", "fr")).toBe("https://guildedwow.com/fr/guide/start/");
  });
  it("lands the old French privacy address on the slash form in one hop", () => {
    expect(staticRedirect(new URL("https://guildedwow.com/fr/privacy"))).toBe("/fr/docs/PRIVACY/");
    expect(staticRedirect(new URL("https://guildedwow.com/privacy?lang=fr"))).toBe("/fr/docs/PRIVACY/");
    expect(staticRedirect(new URL("https://guildedwow.com/fr/docs/PRIVACY/"))).toBeNull();
  });
});

describe("built site", () => {
  const out = "dist/site";
  const locs = () => [...readFileSync(`${out}/sitemap.xml`, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]!);
  it("names the AdSense account once in the head of every built page", () => {
    const pages = ["index.html", "download/index.html", "guide/dungeons/index.html", "reference/index.html", "docs/PRIVACY.html", "companion/index.html", "404.html"];
    for (const page of pages) {
      const html = readFileSync(`${out}/${page}`, "utf8");
      const head = html.slice(0, html.indexOf("</head>"));
      expect(head.match(/<meta name="google-adsense-account" content="ca-pub-6948243189424271">/g), page).toHaveLength(1);
      // The tag alone loads nothing: no Google script is ever written into a built page.
      expect(html, page).not.toContain("googlesyndication");
    }
  });
  it("lists only https://guildedwow.com URLs and no redirecting page", () => {
    const urls = locs();
    expect(urls.length).toBeGreaterThan(5);
    for (const url of urls) {
      expect(url.startsWith("https://guildedwow.com/"), url).toBe(true);
      const path = new URL(url).pathname.replace(/^\/fr(?=\/)/, "");
      expect(Object.hasOwn(GUIDE_REDIRECTS, path), url).toBe(false);
      expect(url).not.toContain("index.html");
    }
  });
  it("lists no address that any redirect rule answers (shared table, static rules and the Worker)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    for (const url of locs()) {
      const { pathname, search } = new URL(url);
      expect(Object.hasOwn(GUIDE_REDIRECTS, pathname), url).toBe(false);
      expect(staticRedirect(new URL(url)), url).toBeNull();
      const response = await get(url);
      expect(response.status, `${url} -> ${response.headers.get("location")}`).toBeLessThan(300);
      // The bot pages' French alternates are the only sitemap entries with a query (self-canonical, hreflang pair).
      expect(search === "" || (search === "?lang=fr" && /^\/forever\/(?:leaderboards|recruitment|players)/.test(pathname)), url).toBe(true);
    }
    vi.unstubAllGlobals();
  });
  it("declares en, fr and x-default alternates with one self canonical", () => {
    const html = readFileSync(`${out}/guide/start/index.html`, "utf8");
    expect(html.match(/rel="canonical"/g)).toHaveLength(1);
    expect(html).toContain('rel="canonical" href="https://guildedwow.com/guide/start/"');
    expect(html).toContain('hreflang="en" href="https://guildedwow.com/guide/start/"');
    expect(html).toContain('hreflang="fr" href="https://guildedwow.com/fr/guide/start/"');
    expect(html).toContain('hreflang="x-default" href="https://guildedwow.com/guide/start/"');
    expect(html).not.toContain("/fr/fr/");
  });
  it("lists the dungeon and character boards, never the unlisted internal guides", () => {
    const urls = locs();
    for (const path of ["/forever/leaderboards/dungeons/", "/forever/leaderboards/characters/"]) expect(urls, path).toContain(`https://guildedwow.com${path}`);
    for (const name of ["DEPLOY_ORACLE", "AI_SETUP_HELP", "AUTOMATION_QUICK_START"]) {
      expect(urls.some(url => url.includes(name)), name).toBe(false);
      // Still built, so the links to it keep working, but not indexed.
      expect(readFileSync(`${out}/docs/${name}.html`, "utf8"), name).toContain('<meta name="robots" content="noindex,follow">');
    }
    expect(urls).toContain("https://guildedwow.com/docs/PRIVACY");
  });
  it("serves the Google Play badge from the site itself, with no request to Google", () => {
    for (const page of ["index.html", "mobile/index.html"]) {
      const html = readFileSync(`${out}/${page}`, "utf8");
      expect(html, page).not.toContain("play.google.com/intl");
    }
    expect(readFileSync(`${out}/index.html`, "utf8")).toContain('src="/images/play/en_badge_web_generic.png"');
    for (const name of ["en", "fr-ca"]) expect(existsSync(`${out}/images/play/${name}_badge_web_generic.png`), name).toBe(true);
  });
  it("references the guild sitemap from robots.txt", () => {
    expect(readFileSync(`${out}/robots.txt`, "utf8")).toContain("Sitemap: https://guildedwow.com/recruitment/guilds/sitemap.xml");
    expect(readFileSync(`${out}/robots.txt`, "utf8")).toContain("Sitemap: https://guildedwow.com/leaderboards/sitemap.xml");
  });
});
