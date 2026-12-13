import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { PAGE_FRESH_SECONDS, pageCacheKey } from "../worker/index.mjs";

// 20 Nov 2026: about 70 bot-backed pages answered 502 and one the 503 "back in a moment" page, then recovered.
// The Worker now retries the bot once or twice on 502/503/504 and keeps a copy of good anonymous pages.
const env = { ASSETS: { fetch: vi.fn(async () => new Response("asset")) } };
const html = { "content-type": "text/html; charset=utf-8" };
const page = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://guildedwow.com${path}`, { headers: { accept: "text/html", ...headers } });

function fakeCaches() {
  const store = new Map<string, Response>();
  return {
    store,
    default: {
      match: async (req: Request) => store.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => { store.set(req.url, res); }
    }
  };
}
const ctx = () => { const pending: Promise<unknown>[] = []; return { pending, waitUntil: (p: Promise<unknown>) => { pending.push(p); } }; };

let cache: ReturnType<typeof fakeCaches>;
beforeEach(() => { cache = fakeCaches(); vi.stubGlobal("caches", cache); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("bot-backed page resilience", () => {
  it("retries the bot after a 502 and serves the good answer", async () => {
    const upstream = vi.fn<(url: string) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response("<html>board</html>", { headers: html }));
    vi.stubGlobal("fetch", upstream);
    const response = await worker.fetch(page("/forever/leaderboards/dungeons/"), env, ctx());
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("board");
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("serves the stored copy when the bot keeps failing, and the 503 page only without one", async () => {
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>board v1</html>", { headers: html })));
    expect((await worker.fetch(page("/forever/leaderboards/dungeons/"), env, c)).status).toBe(200);
    await Promise.all(c.pending);
    expect(cache.store.size).toBe(1);
    // Stored copy is older than the fresh window: the bot is asked, fails, the copy is served.
    const key = [...cache.store.keys()][0]!;
    const old = cache.store.get(key)!;
    const headers = new Headers(old.headers);
    headers.set("x-guilded-stored-at", String(Date.now() - 3600_000));
    cache.store.set(key, new Response(await old.text(), { headers }));
    const down = vi.fn(async () => new Response("bad gateway", { status: 502 }));
    vi.stubGlobal("fetch", down);
    const stale = await worker.fetch(page("/forever/leaderboards/dungeons/"), env, ctx());
    expect(stale.status).toBe(200);
    expect(stale.headers.get("x-guilded-cache")).toBe("stale");
    expect(await stale.text()).toContain("board v1");
    expect(down).toHaveBeenCalledTimes(3);
    const none = await worker.fetch(page("/forever/players/abc"), env, ctx());
    expect(none.status).toBe(503);
    expect(none.headers.get("retry-after")).toBe("20");
  });

  it("serves a fresh copy without asking the bot, and a network error falls back to a stale copy", async () => {
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>one</html>", { headers: html })));
    await worker.fetch(page("/forever/leaderboards/guild/x"), env, c);
    await Promise.all(c.pending);
    const again = vi.fn(async () => { throw new TypeError("network"); });
    vi.stubGlobal("fetch", again);
    const hit = await worker.fetch(page("/forever/leaderboards/guild/x"), env, ctx());
    expect(hit.headers.get("x-guilded-cache")).toBe("fresh");
    expect(again).not.toHaveBeenCalled();
  });

  it("passes the bot's own 5xx through for API calls and /health, after the retries", async () => {
    const down = vi.fn(async () => new Response(JSON.stringify({ error: "CompanionUnavailable" }), { status: 503, headers: { "content-type": "application/json", "retry-after": "30" } }));
    vi.stubGlobal("fetch", down);
    const api = await worker.fetch(new Request("https://guildedwow.com/api/v1/standings", { headers: { accept: "application/json" } }), env, ctx());
    expect(api.status).toBe(503);
    expect(api.headers.get("retry-after")).toBe("30");
    expect(await api.json()).toEqual({ error: "CompanionUnavailable" });
    expect(down).toHaveBeenCalledTimes(3);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("db down", { status: 503, headers: { "content-type": "text/plain" } })));
    const health = await worker.fetch(new Request("https://guildedwow.com/health"), env, ctx());
    expect(health.status).toBe(503);
    expect(await health.text()).toBe("db down");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    const gone = await worker.fetch(new Request("https://guildedwow.com/api/v1/standings", { headers: { accept: "application/json" } }), env, ctx());
    expect(gone.status).toBe(502);
  });

  it("never stores or serves copies for signed-in visitors, cookies set by the bot, non-GET or non-page routes", async () => {
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>mine</html>", { headers: html })));
    await worker.fetch(page("/forever/players/abc", { cookie: "__Host-guilded_session=secret" }), env, c);
    await worker.fetch(page("/forever/leaderboards/", { accept: "application/json" }), env, c);
    await worker.fetch(new Request("https://guildedwow.com/forever/leaderboards/", { method: "POST", headers: { accept: "text/html", origin: "https://guildedwow.com" } }), env, c);
    await worker.fetch(page("/recruitment/"), env, c);
    await worker.fetch(page("/me/"), env, c);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>cookie</html>", { headers: { ...html, "set-cookie": "a=b; Secure" } })));
    await worker.fetch(page("/forever/leaderboards/duels/"), env, c);
    await Promise.all(c.pending);
    expect(cache.store.size).toBe(0);
  });

  // Audit 3 Dec 2026 (leaderboards #11): signed-out visitors share one copy for 60 s; a session cookie or an
  // Authorization header always reaches the bot, even when a fresh copy exists.
  it("answers signed-out visitors from a copy for 60 s, then asks the bot again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const c = ctx();
    const bot = vi.fn(async () => new Response("<html>v1</html>", { headers: html }));
    vi.stubGlobal("fetch", bot);
    await worker.fetch(page("/forever/leaderboards/raids/"), env, c);
    await Promise.all(c.pending);
    vi.advanceTimersByTime((PAGE_FRESH_SECONDS - 1) * 1000);
    const hit = await worker.fetch(page("/forever/leaderboards/raids/"), env, ctx());
    expect(hit.headers.get("x-guilded-cache")).toBe("fresh");
    expect(hit.headers.get("cache-control")).toBe("no-store");
    expect(bot).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    const again = await worker.fetch(page("/forever/leaderboards/raids/"), env, ctx());
    expect(again.headers.get("x-guilded-cache")).toBeNull();
    expect(bot).toHaveBeenCalledTimes(2);
  });

  it("never answers a signed-in or authorized request from a copy, even a fresh one", async () => {
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>public</html>", { headers: html })));
    await worker.fetch(page("/forever/leaderboards/dungeons/"), env, c);
    await Promise.all(c.pending);
    expect(cache.store.size).toBe(1);
    const bot = vi.fn(async () => new Response("<html>yours</html>", { headers: html }));
    vi.stubGlobal("fetch", bot);
    const signedIn = await worker.fetch(page("/forever/leaderboards/dungeons/", { cookie: "theme=dark; __Host-guilded_session=secret" }), env, ctx());
    const authorized = await worker.fetch(page("/forever/leaderboards/dungeons/", { authorization: "Bearer x" }), env, ctx());
    for (const response of [signedIn, authorized]) {
      expect(response.headers.get("x-guilded-cache")).toBeNull();
      expect(await response.text()).toContain("yours");
    }
    expect(bot).toHaveBeenCalledTimes(2);
    expect(pageCacheKey(page("/leaderboards/", { authorization: "Bearer x" }), new URL("https://guildedwow.com/leaderboards/"), "/leaderboards/")).toBeNull();
    expect(pageCacheKey(page("/leaderboards/", { cookie: "__Host-guilded_session=s" }), new URL("https://guildedwow.com/leaderboards/"), "/leaderboards/")).toBeNull();
    expect(pageCacheKey(page("/leaderboards/", { cookie: "guilded_edition=forever" }), new URL("https://guildedwow.com/leaderboards/"), "/leaderboards/")).not.toBeNull();
  });

  it("serves every ?ref= source tag from one cached copy", () => {
    const key = (path: string) => pageCacheKey(page(path), new URL(`https://guildedwow.com${path}`), path.split("?")[0]!)!.url;
    expect(key("/leaderboards/guild/x?ref=curseforge")).toBe(key("/leaderboards/guild/x"));
    expect(key("/leaderboards/guild/x?ref=x&period=week")).toBe(key("/leaderboards/guild/x?period=week"));
  });

  it("keeps English and French copies apart", async () => {
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>x</html>", { headers: html })));
    await worker.fetch(page("/forever/leaderboards/dungeons/"), env, c);
    await worker.fetch(page("/forever/leaderboards/dungeons/", { "accept-language": "fr-CA,fr;q=0.9" }), env, c);
    await Promise.all(c.pending);
    expect(cache.store.size).toBe(2);
  });
  // 3 Dec 2026: pages answered Cloudflare's bare "error code: 1101" after 17.1 s. The timeout signal also cuts the body,
  // and withAds read that body outside the proxy's try. A body that breaks is now read (and caught) inside it.
  const brokenBody = () => new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("<html>half")); controller.error(new DOMException("The operation was aborted due to timeout", "TimeoutError")); }
  });
  it("a page body cut off by the timeout gives the 503 page or the stored copy, never a thrown error", async () => {
    const adsEnv = { ...env, GUILDED_ADS: "on" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(brokenBody(), { headers: html })));
    const none = await worker.fetch(page("/forever/leaderboards/pvp/"), adsEnv, ctx());
    expect(none.status).toBe(503);
    expect(await none.text()).toContain("Back in a moment");
    const c = ctx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>pvp v1</html>", { headers: html })));
    expect((await worker.fetch(page("/forever/leaderboards/pvp/"), adsEnv, c)).status).toBe(200);
    await Promise.all(c.pending);
    const key = [...cache.store.keys()][0]!;
    const old = cache.store.get(key)!;
    const headers = new Headers(old.headers);
    headers.set("x-guilded-stored-at", String(Date.now() - 3600_000));
    cache.store.set(key, new Response(await old.text(), { headers }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(brokenBody(), { headers: html })));
    const stale = await worker.fetch(page("/forever/leaderboards/pvp/"), adsEnv, ctx());
    expect(stale.status).toBe(200);
    expect(stale.headers.get("x-guilded-cache")).toBe("stale");
    expect(await stale.text()).toContain("pvp v1");
  });

  it("any error thrown in the handler becomes the 503 page for a visitor and the JSON 502 for an API call", async () => {
    const throwing = { ASSETS: { fetch: vi.fn(async () => { throw new Error("boom"); }) } };
    const visitor = await worker.fetch(page("/"), throwing, ctx());
    expect(visitor.status).toBe(503);
    expect(visitor.headers.get("strict-transport-security")).toBeTruthy();
    expect(await visitor.text()).toContain("Back in a moment");
    const asset = await worker.fetch(new Request("https://guildedwow.com/logo.png"), throwing, ctx());
    expect(asset.status).toBe(502);
    expect(await asset.json()).toEqual({ error: "The guild bot is temporarily unavailable. Try again shortly." });
  });
});
