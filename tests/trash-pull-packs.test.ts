import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { CoopRelay, type RelayConn } from "../src/services/coop-relay.js";
import type { Fetch } from "../src/services/google-sheets.js";
import { TrashPullHub } from "../src/services/trash-pull-hub.js";
import { PACKAGE, PACK_COINS, REFUND_EVERY_MS, createPacks, packsFromEnv, tokenHash, type PackService } from "../src/services/trash-pull-packs.js";
import { MemoryStore } from "../src/services/trash-pull-store.js";

interface Msg { t: string; id?: string; key?: string; token?: string; ok?: boolean; shop?: { ready: boolean; bought: number } }
const TOKEN = "abcdefghijklmnopqrstuvwx.AO-J1Oz", OTHER = "zyxwvutsrqponmlkjihgfedc.AO-J1Oy";

/** A pretend Google: what was paid, used up and refunded. */
function google(paid: Record<string, number> = { [TOKEN]: 1, [OTHER]: 1 }) {
  const g = { paid, down: false, used: [] as string[], back: [] as string[], asked: 0 };
  const service: PackService = {
    async paid(_p, token) { g.asked++; if (g.down) throw new Error("down"); const n = paid[token]; return { paid: !!n, quantity: n ?? 1 }; },
    async consume(_p, token) { g.used.push(token); },
    async voided() { return g.back; }
  };
  return { g, service };
}
function harness(packs: PackService | null, store = new MemoryStore()) {
  let t = 1_800_000_000_000, r = 0;
  const now = () => t, random = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  const hub = new TrashPullHub(store, { now, random, relay: new CoopRelay({ now, random }), log: () => {}, packs });
  const phone = async (hello: object = { name: "Lebowski" }) => {
    const got: Msg[] = [];
    const conn: RelayConn = { send: (text) => got.push(JSON.parse(text) as Msg), close: () => {} };
    const io = hub.connect(conn);
    const say = async (m: unknown) => { io.message(JSON.stringify(m)); await hub.idle(); };
    const last = (k: string) => [...got].reverse().find((m) => m.t === k);
    await say({ t: "hello", ...hello });
    return { say, last, me: last("me")!, close: () => io.closed() };
  };
  return { hub, store, phone, advance: async (ms: number) => { t += ms; hub.tick(); await hub.idle(); await new Promise((done) => setTimeout(done, 5)); } };
}

describe("Trash Pull's packs of Shinies", () => {
  it("holds the same packs as the game", () => {
    const game = readFileSync(new URL("../mobile/src/ads/packs.ts", import.meta.url), "utf8");
    expect(Object.fromEntries([...game.matchAll(/id: "(shinies_\d+)", n: (\d+)/g)].map((m) => [m[1], Number(m[2])]))).toEqual(PACK_COINS);
    expect(readFileSync(new URL("../mobile/app.config.js", import.meta.url), "utf8")).toContain(`package: '${PACKAGE}'`);
  });

  it("says nothing of a shop, and counts nothing, without its key file", async () => {
    expect(packsFromEnv({})).toBeNull();
    const p = await harness(null).phone();
    expect(p.me.shop).toBeUndefined();
    await p.say({ t: "pack", product: "shinies_400", token: TOKEN });
    expect(p.last("packed")).toMatchObject({ ok: false });
  });

  it("counts a paid pack once, uses it up, and tells the player's other phones", async () => {
    const { g, service } = google(), h = harness(service);
    const a = await h.phone(), b = await h.phone({ id: a.me.id, key: a.me.key });
    expect(a.me.shop).toEqual({ ready: true, bought: 0 });
    for (let i = 0; i < 3; i++) await a.say({ t: "pack", product: "shinies_400", token: TOKEN });
    expect(a.last("packed")).toMatchObject({ token: TOKEN, ok: true, shop: { bought: 400 } });
    expect(b.last("me")!.shop).toEqual({ ready: true, bought: 400 });
    expect([g.used, g.asked]).toEqual([[TOKEN], 1]);
    // the token itself is never kept
    expect(JSON.stringify([...h.store.packs])).not.toContain(TOKEN);
    const again = await h.phone({ id: a.me.id, key: a.me.key });
    expect(again.me.shop!.bought).toBe(400);
  });

  it("gives nothing for another player's purchase, an unpaid one, an unknown pack or while Google is away", async () => {
    const { g, service } = google({ [TOKEN]: 1 }), h = harness(service), a = await h.phone(), b = await h.phone({ name: "Walter" });
    await a.say({ t: "pack", product: "shinies_200", token: TOKEN });
    await b.say({ t: "pack", product: "shinies_200", token: TOKEN });
    expect(b.last("packed")).toMatchObject({ ok: false, shop: { bought: 0 } });
    await b.say({ t: "pack", product: "shinies_200", token: OTHER });
    expect(b.last("packed")!.ok).toBe(false);
    await b.say({ t: "pack", product: "toString", token: `${OTHER}1` });
    expect([b.last("packed")!.ok, g.asked]).toEqual([false, 2]);
    g.paid[OTHER] = 1; g.down = true;
    await b.say({ t: "pack", product: "shinies_200", token: OTHER });
    expect([b.last("packed")!.ok, g.used]).toEqual([false, [TOKEN]]);
    // the phone hands it over again at its next start
    g.down = false;
    await b.say({ t: "pack", product: "shinies_200", token: OTHER });
    expect(b.last("packed")).toMatchObject({ ok: true, shop: { bought: 200 } });
  });

  it("takes a refund's coins back once, and leaves a deleted account's packs counted", async () => {
    const { g, service } = google(), h = harness(service), a = await h.phone();
    await a.say({ t: "pack", product: "shinies_400", token: TOKEN });
    await a.say({ t: "pack", product: "shinies_200", token: OTHER });
    g.back = [TOKEN, "never-seen-here"];
    await h.advance(REFUND_EVERY_MS + 1);
    expect(a.last("me")!.shop!.bought).toBe(200);
    await h.advance(REFUND_EVERY_MS + 1);
    expect(a.last("me")!.shop!.bought).toBe(200);
    await a.say({ t: "forget" });
    expect(h.store.packs.get(tokenHash(OTHER))!.playerId).toBeNull();
    const b = await h.phone({ name: "Donny" });
    await b.say({ t: "pack", product: "shinies_200", token: OTHER });
    expect(b.last("packed")!.ok).toBe(false);
  });

  it("asks Google at most ten times a minute for one phone", async () => {
    const { g, service } = google({}), h = harness(service), a = await h.phone();
    for (let i = 0; i < 14; i++) await a.say({ t: "pack", product: "shinies_200", token: `${TOKEN}${i}` });
    expect(g.asked).toBe(10);
  });

  it("asks Google for the purchase, uses it up and reads every page of refunds", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    const seen: string[] = [];
    const fetcher = vi.fn(async (url: string, init?: { method?: string }) => {
      seen.push(`${init?.method ?? "GET"} ${url.replace(/^.*\/applications/, "").replace(/startTime=\d+/, "startTime=T")}`);
      const body = url.includes("oauth2") ? { access_token: "x", expires_in: 3600 } : url.includes("voided") ? url.includes("token=p2") ? { voidedPurchases: [{ purchaseToken: "b" }] } : { voidedPurchases: [{ purchaseToken: "a" }], tokenPagination: { nextPageToken: "p2" } } : { purchaseState: url.includes("bad") ? 1 : 0, quantity: 2 };
      return { ok: !url.includes("gone"), status: 404, json: async () => body, text: async () => "" };
    });
    const s = createPacks({ client_email: "a@b", private_key: privateKey }, fetcher as unknown as Fetch);
    expect(await s.paid("shinies_200", "good")).toEqual({ paid: true, quantity: 2 });
    expect((await s.paid("shinies_200", "bad")).paid).toBe(false);
    await s.consume("shinies_200", "good");
    expect(await s.voided(new Date(0))).toEqual(["a", "b"]);
    await expect(s.paid("shinies_200", "gone-secret")).rejects.toThrow(/^Google Play answered 404 when asked to check a purchase\.$/);
    expect(seen.filter((x) => !x.includes("oauth2")).slice(0, 4)).toEqual([
      `GET /${PACKAGE}/purchases/products/shinies_200/tokens/good`, `GET /${PACKAGE}/purchases/products/shinies_200/tokens/bad`, `POST /${PACKAGE}/purchases/products/shinies_200/tokens/good:consume`,
      `GET /${PACKAGE}/purchases/voidedpurchases?startTime=T&type=0&pageSelection.maxResults=1000`]);
  });
});
