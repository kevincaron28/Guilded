import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../worker/index.mjs";
import { ADS_CONFIG_SCRIPT, ADS_HEAD, ADS_TXT, adPage, adsCsp, withAds } from "../worker/ads.mjs";
import { CONSENT_SCRIPT } from "../worker/consent-script.mjs";

afterEach(() => vi.unstubAllGlobals());
const STRICT = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const page = (head = "", csp = STRICT) => new Response(`<html><head>${head}</head><body><main>hi</main><footer></footer></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": csp } });
const envWith = (extra: Record<string, string> = {}) => ({ ASSETS: { fetch: vi.fn(async () => page()) }, ...extra });
const get = (host: string, path: string) => new Request(`https://${host}${path}`);

describe("ads.txt", () => {
  it("is exactly the AdSense line on every host, with ads off, and is never redirected", async () => {
    expect(ADS_TXT).toBe("google.com, pub-6948243189424271, DIRECT, f08c47fec0942fa0\n");
    for (const host of ["guildedwow.com", "guilded.kcaron.top", "kcaron.top", "www.kcaron.top"]) {
      const response = await worker.fetch(get(host, "/ads.txt"), { ...envWith(), GUILDED_CANONICAL_HOST: "guildedwow.com" });
      expect(response.status, host).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(await response.text()).toBe(ADS_TXT);
      const app = await worker.fetch(get(host, "/app-ads.txt"), { ...envWith(), GUILDED_CANONICAL_HOST: "guildedwow.com" });
      expect(app.status, host).toBe(200);
      expect(await app.text()).toBe(ADS_TXT);
    }
  });
});

describe("the switch is off by default", () => {
  it("adds no banner script and keeps the strict policy on an ad-eligible page", async () => {
    const response = await worker.fetch(get("guildedwow.com", "/guide/dungeons/"), envWith());
    const html = await response.text();
    expect(html).not.toContain("consent.js");
    expect(response.headers.get("content-security-policy")).toBe(STRICT);
    const script = await worker.fetch(get("guildedwow.com", "/consent.js"), envWith());
    expect(await script.text()).not.toContain("guilded_ad_consent");
  });
  it("also stays off for any value but on", async () => {
    const out = await withAds(get("guildedwow.com", "/"), { GUILDED_ADS: "false" }, page());
    expect(await out.text()).not.toContain("consent.js");
  });
});

describe("page allow-list", () => {
  const url = (host: string, path: string) => new URL(`https://${host}${path}`);
  it("allows the public pages", () => {
    for (const path of ["/", "/fr/", "/guide/dungeons/", "/guide/epgp/", "/fr/guide/dungeons/", "/guide/troubleshooting/", "/reference/", "/fr/reference/", "/forever/reference/", "/articles/", "/articles/forever-raids/", "/fr/articles/group-roles/"]) expect(adPage(url("guildedwow.com", path)), path).toBe(true);
    for (const path of ["/", "/creator/"]) expect(adPage(url("kcaron.top", path)), path).toBe(true);
  });
  it("shows no ads on the data pages: leaderboards, players and guild pages (AdSense low value content, 5 Dec 2026)", () => {
    for (const path of ["/leaderboards/", "/leaderboards/?lang=fr", "/forever/leaderboards/", "/leaderboards/character/Kevin-Forever", "/leaderboards/levels/?class=Mage&page=2", "/leaderboards/levels/?source=armory", "/players/x", "/g/quebec-gold/"]) expect(adPage(url("guildedwow.com", path)), path).toBe(false);
  });
  it("refuses downloads, install, companion, sign-in, accounts, officers and program fetches", () => {
    for (const path of ["/download/", "/companion/", "/start/", "/guide/install/", "/guide/companion/", "/guide/start/", "/guide/officers/", "/guide/self-host/", "/me/", "/me/settings", "/auth/login", "/owner/", "/officers/", "/recruitment/", "/docs/PRIVACY", "/forever/", "/api/v1/hub", "/downloads/Guilded.Companion.Setup.exe", "/releases.json", "/leaderboards/summary.json", "/leaderboards/run/r1/card.png", "/health", "/g/quebec-gold/extra", "/community/", "/reference/commands.json", "/mobile/", "/delete-my-data/", "/quebec-gold/"]) expect(adPage(url("guildedwow.com", path)), path).toBe(false);
    expect(adPage(url("kcaron.top", "/support"))).toBe(false);
    expect(adPage(url("kcaron.top", "/ads.txt"))).toBe(false);
  });
});

describe("switch on", () => {
  const on = { GUILDED_ADS: "on" };
  it("injects the banner script and widens the policy only on allowed HTML pages", async () => {
    const out = await withAds(get("guildedwow.com", "/guide/dungeons/"), on, page());
    const html = await out.text();
    expect(html).toContain('<script src="/consent.js" defer></script></body>');
    // The AdSense loader sits in <head> from the start, after the non-personalised config (AdSense review, 11 Dec 2026).
    expect(html).toContain(`${ADS_HEAD}</head>`);
    expect(ADS_HEAD).toBe('<script src="/ads-config.js"></script><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6948243189424271" crossorigin="anonymous"></script>');
    const csp = out.headers.get("content-security-policy")!;
    expect(csp).toContain("script-src 'self' https://pagead2.googlesyndication.com");
    expect(csp).toContain("frame-src https://googleads.g.doubleclick.net");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    const noindex = await withAds(get("guildedwow.com", "/guide/dungeons/"), on, page('<meta name="robots" content="noindex,follow">'));
    expect(await noindex.text()).not.toContain("adsbygoogle");
    const refused = await withAds(get("guildedwow.com", "/download/"), on, page());
    expect(await refused.text()).not.toContain("adsbygoogle");
    expect(refused.headers.get("content-security-policy")).toBe(STRICT);
  });
  it("leaves POSTs, errors and non-HTML alone", async () => {
    const post = await withAds(new Request("https://guildedwow.com/leaderboards/", { method: "POST" }), on, page());
    expect(await post.text()).not.toContain("consent.js");
    const json = new Response("{}", { headers: { "content-type": "application/json" } });
    expect(await (await withAds(get("guildedwow.com", "/leaderboards/"), on, json)).text()).toBe("{}");
    const missing = new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
    expect((await withAds(get("guildedwow.com", "/leaderboards/"), on, missing)).status).toBe(404);
  });
  it("widens a bot page's default-src 'none' policy only for Google's hosts", () => {
    const bot = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
    const csp = adsCsp(bot);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self' https://pagead2.googlesyndication.com");
    expect(csp).toContain("img-src 'self' data: https:");
    expect(csp).not.toMatch(/script-src[^;]*\*(?:[ ;]|$)/);
  });
  it("serves the script and answers through the Worker on an allowed page and the creator page", async () => {
    const env = envWith(on);
    expect((await (await worker.fetch(get("guildedwow.com", "/consent.js"), env)).text())).toContain("guilded_ad_consent");
    expect((await (await worker.fetch(get("guildedwow.com", "/ads-config.js"), env)).text())).toBe(ADS_CONFIG_SCRIPT);
    const creator = await worker.fetch(get("kcaron.top", "/"), env);
    expect(await creator.text()).toContain("consent.js");
  });
});

describe("ads config script", () => {
  const run = (stored: string | null, throws = false) => {
    const win: Record<string, unknown> = { localStorage: throws ? { getItem() { throw new Error("blocked"); } } : { getItem: () => stored } };
    vm.runInNewContext(ADS_CONFIG_SCRIPT, { window: win });
    return (win["adsbygoogle"] as { requestNonPersonalizedAds?: number }).requestNonPersonalizedAds;
  };
  it("keeps ads non-personalised unless the visitor accepted", () => {
    expect(run(null)).toBe(1);
    expect(run("decline")).toBe(1);
    expect(run(null, true)).toBe(1);
    expect(run("accept")).toBeUndefined();
  });
});

interface Fake { tag: string; className?: string; alt?: string; textContent?: string; src?: string; async?: boolean; crossOrigin?: string; children: Fake[]; listeners: Record<string, () => void>; style: object; parentNode: null; setAttribute(): void; appendChild(child: Fake): Fake; addEventListener(type: string, fn: () => void): void }
describe("consent script", () => {
  function run(lang: string, stored: string | null, storageThrows = false) {
    const make = (tag: string): Fake => ({ tag, children: [], listeners: {}, style: {}, parentNode: null, setAttribute() {}, appendChild(child: Fake) { this.children.push(child); return child; }, addEventListener(type: string, fn: () => void) { this.listeners[type] = fn; } });
    const head = make("head"); const body = make("body"); const footer = make("footer");
    const store = new Map<string, string>(stored ? [["guilded_ad_consent", stored]] : []);
    const events: Record<string, (event: { detail: string }) => void> = {};
    const document = { documentElement: { lang }, readyState: "complete", head, body, getElementById: () => null, createElement: make, querySelector: () => footer, addEventListener: (type: string, fn: (event: { detail: string }) => void) => { events[type] = fn; } };
    const win: Record<string, unknown> = {};
    const localStorage = storageThrows ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } : { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    const reload = vi.fn();
    vm.runInNewContext(CONSENT_SCRIPT, { window: Object.assign(win, { localStorage, location: { reload }, document }), document });
    const scripts = () => head.children.filter((c) => c.tag === "script");
    // The fake has no parentNode, so a closed banner stays in the list: the newest one is the shown one.
    const banner = () => [...body.children].reverse().find((c) => c.className === "gc-banner");
    const buttons = () => banner()?.children.find((c) => c.className === "gc-row")?.children ?? [];
    const click = (index: number) => buttons()[index]?.listeners["click"]?.();
    return { footer, store, scripts, banner, buttons, click, win, events, reload };
  }
  it("loads no script itself, shows both buttons and the chef mascot", () => {
    const { scripts, buttons, footer, banner } = run("en", null);
    expect(scripts()).toHaveLength(0);
    expect(buttons().map((b) => b.textContent)).toEqual(["Accept", "Decline"]);
    expect(buttons()[0]?.className).toBe(buttons()[1]?.className);
    const chef = banner()?.children[0];
    expect(chef?.src).toBe("/images/web/cookie-chef.webp");
    expect(chef?.alt).toBe("");
    expect(footer.children.length).toBe(1);
  });
  it("is French on a French page", () => {
    expect(run("fr-CA", null).buttons().map((b) => b.textContent)).toEqual(["Accepter", "Refuser"]);
  });
  it("remembers the choice and reloads only when personalisation changes", () => {
    const a = run("en", null);
    a.click(0);
    expect(a.store.get("guilded_ad_consent")).toBe("accept");
    expect(a.reload).toHaveBeenCalledTimes(1);
    expect(a.scripts()).toHaveLength(0);
    const d = run("en", null);
    d.click(1);
    expect(d.store.get("guilded_ad_consent")).toBe("decline");
    expect(d.reload).not.toHaveBeenCalled();
    expect(run("en", "decline").banner()).toBeUndefined();
    expect(run("en", "accept").banner()).toBeUndefined();
  });
  it("follows the site's EN/FR switch (kc-language) without a reload", () => {
    const r = run("en", null);
    r.events["kc-language"]?.({ detail: "fr" });
    expect(r.buttons().map((b) => b.textContent)).toEqual(["Accepter", "Refuser"]);
    expect(r.footer.children[0]?.children[0]?.textContent).toBe("Choix de témoins");
    expect(r.scripts()).toHaveLength(0);
    r.events["kc-language"]?.({ detail: "en" });
    expect(r.buttons().map((b) => b.textContent)).toEqual(["Accept", "Decline"]);
  });
  it("uses the site's design tokens, with the same values as fallbacks", () => {
    expect(CONSENT_SCRIPT).toContain("var(--kc-accent,#d9b66f)");
    expect(CONSENT_SCRIPT).toContain("var(--kc-surface,#1a2023)");
  });
  it("survives blocked storage", () => {
    const r = run("en", null, true);
    expect(r.banner()).toBeDefined();
    r.click(0);
    expect(r.reload).toHaveBeenCalledTimes(1);
  });
});

describe("configuration in wrangler.jsonc", () => {
  it("sets the canonical host and the ads switch, and keeps the other variables and all Guilded domains", async () => {
    const { readFileSync } = await import("node:fs");
    const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
    expect(config.vars.GUILDED_CANONICAL_HOST).toBe("guildedwow.com");
    expect(config.vars.GUILDED_ADS).toBe("on");
    expect(config.vars.GUILDED_ORIGIN_URL).toBe("https://bot.kcaron.top");
    expect(config.keep_vars).toBe(true);
    // A static ad page only gets the banner if the Worker answers it before the asset store.
    expect(config.assets.run_worker_first).toEqual(expect.arrayContaining(["/", "/guide/*", "/fr/*", "/reference", "/reference/", "/g/*", "/forever/*"]));
    expect(config.routes.map((route: { pattern: string }) => route.pattern).sort()).toEqual(["guilded.kcaron.top", "guildedwow.com", "www.guildedwow.com"]);
  });
});
