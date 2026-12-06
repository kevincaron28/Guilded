import vm from "node:vm";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { hashToken, SESSION_COOKIE, sign } from "../src/services/web-auth.js";
import { NO_ADS_COOKIE, noAdsCookie, noAdsUntil, recordSupporterPayment, supporterStatusFor, type SupporterRow, type SupporterStore } from "../src/services/supporters.js";
import { supporterAction, ownerConsoleCommand } from "../src/commands/owner-console.js";
import { NO_ADS_COOKIE as WORKER_COOKIE, withAds } from "../worker/ads.mjs";
import { CONSENT_SCRIPT } from "../worker/consent-script.mjs";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const NOW = new Date("2026-12-04T18:00:00Z");
const DAY = 86_400_000;
const USER = "123456789012345678";
const SECRET = "s".repeat(40);

function memorySupporters(): SupporterStore & { rows: Map<string, SupporterRow> } {
  const rows = new Map<string, SupporterRow>();
  return {
    rows,
    async get(id) { return rows.get(id) ?? null; },
    async upsert(row) { rows.set(row.discordUserId, { discordUserId: row.discordUserId, source: row.source, reference: row.reference ?? null, note: row.note ?? null, until: row.until ?? null, addedBy: row.addedBy ?? null, createdAt: NOW }); },
    async remove(id) { return rows.delete(id); },
    async list() { return [...rows.values()]; }
  };
}

async function webApp(supporters: SupporterStore) {
  const memory = memoryWebStore().store;
  const account = await memory.upsertAccount({ id: USER, username: "Tester", displayName: "Tester" }, NOW);
  await memory.createSession(account.id, hashToken("session"), new Date(NOW.getTime() + DAY));
  const app = createWebApp({ store: memory, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: SECRET }, allows: () => true, postApplication: async () => null, now: () => NOW, supporters });
  return async (path: string, { signedIn = true, extraCookie = "", method = "GET", body }: { signedIn?: boolean; extraCookie?: string; method?: string; body?: string } = {}) => {
    const cookie = [signedIn ? `${SESSION_COOKIE}=${sign(SECRET, "session")}` : "", extraCookie].filter(Boolean).join("; ");
    return (await app.respond({ method, path, query: new URLSearchParams(), headers: { ...(cookie ? { cookie } : {}), origin: "https://guildedwow.com", "content-type": "application/x-www-form-urlencoded" }, ...(body ? { body } : {}) })) as WebResponse;
  };
}
const cookies = (response: WebResponse) => [response.headers["set-cookie"] ?? []].flat();
const noAds = (response: WebResponse) => cookies(response).find(line => line.startsWith(`${NO_ADS_COOKIE}=`));

describe("supporter no-ads cookie rules", () => {
  it("lasts 30 days at most, or until the support ends", () => {
    expect(noAdsUntil(null, NOW)).toBeNull();
    expect(noAdsUntil({ until: null }, NOW)).toEqual(new Date(NOW.getTime() + 30 * DAY));
    expect(noAdsUntil({ until: new Date(NOW.getTime() + 5 * DAY) }, NOW)).toEqual(new Date(NOW.getTime() + 5 * DAY));
    expect(noAdsUntil({ until: new Date(NOW.getTime() - 1) }, NOW)).toBeNull();
  });
  it("sets, clears or leaves the cookie", () => {
    const until = new Date(NOW.getTime() + DAY);
    expect(noAdsCookie({ cookieHeader: undefined, signedIn: true, signingOut: false, until, now: NOW })).toBe(`${NO_ADS_COOKIE}=1; Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax`);
    expect(noAdsCookie({ cookieHeader: `${NO_ADS_COOKIE}=1`, signedIn: true, signingOut: false, until: null, now: NOW })).toContain("Max-Age=0");
    expect(noAdsCookie({ cookieHeader: undefined, signedIn: true, signingOut: false, until: null, now: NOW })).toBeNull();
    expect(noAdsCookie({ cookieHeader: `${NO_ADS_COOKIE}=1`, signedIn: false, signingOut: false, until: null, now: NOW })).toBeNull();
    expect(noAdsCookie({ cookieHeader: `${NO_ADS_COOKIE}=1`, signedIn: true, signingOut: true, until, now: NOW })).toContain("Max-Age=0");
  });
  it("uses the cookie name the Worker reads, in the form the Worker lets through", () => {
    expect(WORKER_COOKIE).toBe(NO_ADS_COOKIE);
    const line = noAdsCookie({ cookieHeader: undefined, signedIn: true, signingOut: false, until: new Date(NOW.getTime() + DAY), now: NOW })!;
    expect(line).toMatch(/^__Host-guilded_[a-z]{1,20}=[^;]*; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });
});

describe("bot pages and the supporter cookie", () => {
  it("gives a signed-in supporter the cookie on a page view", async () => {
    const supporters = memorySupporters();
    await supporters.upsert({ discordUserId: USER, source: "owner" });
    const get = await webApp(supporters);
    expect(noAds(await get("/me/"))).toMatch(/=1; Max-Age=2592000;/);
  });
  it("gives nothing to a member who is not a supporter, and clears an old cookie", async () => {
    const get = await webApp(memorySupporters());
    expect(noAds(await get("/me/"))).toBeUndefined();
    expect(noAds(await get("/me/", { extraCookie: `${NO_ADS_COOKIE}=1` }))).toContain("Max-Age=0");
    expect(noAds(await get("/me/", { signedIn: false }))).toBeUndefined();
  });
  it("clears it on sign-out", async () => {
    const supporters = memorySupporters();
    await supporters.upsert({ discordUserId: USER, source: "owner" });
    const get = await webApp(supporters);
    const csrf = /name="csrf" value="([^"]+)"/.exec((await get("/me/")).body)?.[1];
    expect(csrf).toBeTruthy();
    const out = await get("/auth/logout", { method: "POST", body: `csrf=${encodeURIComponent(csrf!)}`, extraCookie: `${NO_ADS_COOKIE}=1` });
    expect(noAds(out)).toContain("Max-Age=0");
  });
  it("never breaks a page when the lookup fails", async () => {
    const get = await webApp({ ...memorySupporters(), get: async () => { throw new Error("db down"); } });
    const page = await get("/me/");
    expect(page.status).toBe(200);
    expect(noAds(page)).toBeUndefined();
  });
});

describe("the Worker skips ads for supporters", () => {
  const page = () => new Response("<html><body><footer></footer></body></html>", { headers: { "content-type": "text/html; charset=utf-8" } });
  const request = (cookie?: string) => new Request("https://guildedwow.com/guide/dungeons/", cookie ? { headers: { cookie } } : {});
  it("adds the ad script for everyone else, and none for a supporter browser", async () => {
    expect(await (await withAds(request(), { GUILDED_ADS: "on" }, page())).text()).toContain("consent.js");
    expect(await (await withAds(request("other=1"), { GUILDED_ADS: "on" }, page())).text()).toContain("consent.js");
    expect(await (await withAds(request(`a=b; ${NO_ADS_COOKIE}=1`), { GUILDED_ADS: "on" }, page())).text()).not.toContain("consent.js");
    expect(await (await withAds(request(`${NO_ADS_COOKIE}=0`), { GUILDED_ADS: "on" }, page())).text()).toContain("consent.js");
  });
  it("puts a Remove ads link beside Cookie choices, in English and French, and never a close button", () => {
    for (const [lang, text, href] of [["en", "Remove ads", "/supporter/"], ["fr", "Retirer les publicités", "/fr/supporter/"]] as const) {
      const made: { tag: string; textContent?: string; href?: string; className?: string; children: unknown[] }[] = [];
      const element = (tag: string) => { const node = { tag, children: [] as unknown[], style: {}, setAttribute() {}, addEventListener() {}, appendChild(child: unknown) { node.children.push(child); return child; } }; made.push(node); return node; };
      const footer = element("footer");
      const document = { documentElement: { lang }, readyState: "complete", head: element("head"), body: element("body"), createElement: element, querySelector: () => footer, getElementById: () => null, addEventListener() {} };
      vm.runInNewContext(CONSENT_SCRIPT, { document, window: { localStorage: { getItem: () => "decline", setItem() {} }, addEventListener() {} } });
      const link = made.find(node => node.tag === "a" && node.className?.includes("gc-remove"));
      expect(link?.textContent, lang).toBe(text);
      expect(link?.href, lang).toBe(href);
    }
    expect(CONSENT_SCRIPT).not.toMatch(/×|"Close|"Fermer/);
  });
});

describe("the supporter page and owner command", () => {
  it("has an English and a French page, linked to the existing Ko-fi page and Discord sign-in", () => {
    const pages = JSON.parse(readFileSync("site/pages.json", "utf8")) as { path: string; source: string; sourceFr?: string }[];
    const entry = pages.find(row => row.path === "supporter/");
    expect(entry?.sourceFr).toBe("supporter.fr.md");
    for (const file of ["site/pages/supporter.md", "site/pages/supporter.fr.md"]) {
      const html = readFileSync(file, "utf8");
      expect(html).toContain("https://ko-fi.com/wowguilded");
      expect(html).toContain("/auth/login?return=/me/");
    }
  });
  it("adds with an optional end date, lists and removes", async () => {
    const store = memorySupporters();
    expect(await supporterAction(store, { action: "add", userId: "nope", days: null, note: null, ownerId: "o", now: NOW })).toContain("Give the supporter");
    expect(await supporterAction(store, { action: "add", userId: USER, days: 365, note: "Ko-fi 3 Dec", ownerId: "o", now: NOW })).toContain("until <t:");
    expect(store.rows.get(USER)?.until).toEqual(new Date(NOW.getTime() + 365 * DAY));
    expect(await supporterAction(store, { action: "list", userId: null, days: null, note: null, ownerId: "o", now: NOW })).toContain("Ko-fi 3 Dec");
    expect(await supporterAction(store, { action: "remove", userId: USER, days: null, note: null, ownerId: "o", now: NOW })).toContain("no longer");
    expect(store.rows.size).toBe(0);
  });
  it("registers the subcommand on /guilded-console", () => {
    const json = ownerConsoleCommand.toJSON() as { options: { name: string }[] };
    expect(json.options.map(option => option.name)).toContain("supporter");
  });
  it("records a future payment through the same row", async () => {
    const store = memorySupporters();
    await recordSupporterPayment(store, { discordUserId: USER, provider: "kofi", reference: "txn-1", until: null });
    expect(store.rows.get(USER)).toMatchObject({ source: "kofi", reference: "txn-1" });
    await expect(recordSupporterPayment(store, { discordUserId: "x", provider: "kofi", reference: "r", until: null })).rejects.toThrow();
  });
});

describe("phone app supporter status", () => {
  it("says only whether the member's own support is active and until when", async () => {
    const store = memorySupporters();
    expect(await supporterStatusFor(store, USER, NOW)).toEqual({ supporter: false, until: null });
    await store.upsert({ discordUserId: USER, source: "code", reference: "secret-ref", note: "raffle", until: new Date(NOW.getTime() + 10 * DAY) });
    const answer = await supporterStatusFor(store, USER, NOW);
    expect(answer).toEqual({ supporter: true, until: new Date(NOW.getTime() + 10 * DAY).toISOString() });
    expect(JSON.stringify(answer)).not.toContain("secret-ref");
    await store.upsert({ discordUserId: USER, source: "owner", until: null });
    expect(await supporterStatusFor(store, USER, NOW)).toEqual({ supporter: true, until: null });
    await store.upsert({ discordUserId: USER, source: "code", until: new Date(NOW.getTime() - DAY) });
    expect(await supporterStatusFor(store, USER, NOW)).toEqual({ supporter: false, until: null });
  });
});
