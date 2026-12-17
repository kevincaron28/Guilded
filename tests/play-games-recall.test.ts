import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { automaticDiagnostic } from "../src/services/diagnostic-privacy.js";
import { CoopRelay, type RelayConn } from "../src/services/coop-relay.js";
import { createRecall, RECALL_PAUSE_MS, recallFromEnv, recallCodec, recallErrorName, RecallHttpError, recallRefusalLine, type RecallService } from "../src/services/play-games-recall.js";
import { TrashPullHub } from "../src/services/trash-pull-hub.js";
import { MemoryStore } from "../src/services/trash-pull-store.js";

const SECRET = "x".repeat(40);
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done)); };

/** Google's Recall store in memory: one token per Play Games player (CREATE_NEW_LINK replaces). */
function fakeRecall() {
  const tokens = new Map<string, string>(); // player -> token
  const codec = recallCodec(SECRET);
  const player = (session: string) => session.split(".")[0]!;
  const links: string[] = [];
  const service: RecallService = {
    async find(session) { const t = tokens.get(player(session)); return t ? codec.open(t) : null; },
    async link(session, id, key) { tokens.set(player(session), codec.seal(id, key)); links.push(`${player(session)}>${id}`); return true; }
  };
  return { service, links, tokens };
}

interface Msg { t: string; id?: string; key?: string; recalled?: boolean; name?: string; tag?: string; e?: string }
function harness(recall: RecallService | null) {
  const store = new MemoryStore();
  const hub = new TrashPullHub(store, { relay: new CoopRelay(), log: () => {}, recall });
  const phone = () => {
    const got: Msg[] = [];
    const conn: RelayConn = { send: (text) => got.push(JSON.parse(text) as Msg), close: () => {} };
    const io = hub.connect(conn);
    const say = async (m: unknown) => { io.message(JSON.stringify(m)); await hub.idle(); await flush(); };
    const last = (k: string) => [...got].reverse().find((m) => m.t === k);
    return { got, say, last };
  };
  return { hub, store, phone };
}

describe("Play Games Recall codec", () => {
  it("seals the account so only the bot can read it, within Google's 256 characters", () => {
    const c = recallCodec(SECRET);
    const token = c.seal("0123456789abcdef", "ab".repeat(24));
    expect(token.length).toBeLessThanOrEqual(256);
    expect(token).not.toContain("0123456789abcdef");
    expect(c.open(token)).toEqual({ id: "0123456789abcdef", key: "ab".repeat(24) });
    expect(recallCodec("y".repeat(40)).open(token)).toBeNull();
    expect(c.open(token.slice(0, -2) + "AA")).toBeNull();
    expect(c.persona("0123456789abcdef")).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("Play Games Recall in the hub", () => {
  it("links a new account and brings it back on a new phone", async () => {
    const g = fakeRecall();
    const h = harness(g.service);
    const a = h.phone();
    await a.say({ t: "hello", name: "Ana", recall: "player1.s1" });
    const me = a.last("me")!;
    expect(a.last("linked")).toBeTruthy();
    expect(g.links).toEqual([`player1>${me.id}`]);
    const b = h.phone();
    await b.say({ t: "hello", name: "Other", recall: "player1.s2" });
    expect(b.last("me")).toMatchObject({ id: me.id, key: me.key, recalled: true, name: "Ana" });
  });

  it("links an existing account, and offers instead of replacing a different linked one", async () => {
    const g = fakeRecall();
    const h = harness(g.service);
    const a = h.phone();
    await a.say({ t: "hello", name: "Ana" });
    const ana = a.last("me")!;
    await a.say({ t: "hello", id: ana.id, key: ana.key, recall: "p.s1" });
    expect(a.last("linked")).toBeTruthy();
    // a second phone made its own guest before Play Games answered
    const b = h.phone();
    await b.say({ t: "hello", name: "Bob" });
    const bob = b.last("me")!;
    await b.say({ t: "hello", id: bob.id, key: bob.key, recall: "p.s2" });
    expect(b.last("recall-offer")).toMatchObject({ name: "Ana", tag: ana.tag });
    expect(g.links).toEqual([`p>${ana.id}`]);
  });

  it("makes a guest when Play Games has no account or the linked one was deleted, and ignores recall when off", async () => {
    const g = fakeRecall();
    const h = harness(g.service);
    const a = h.phone();
    await a.say({ t: "hello", name: "Ana", recall: "p.s1" });
    await a.say({ t: "forget" });
    const b = h.phone();
    await b.say({ t: "hello", name: "Bob", recall: "p.s2" });
    expect(b.last("me")!.name).toBe("Bob");
    expect(b.last("me")!.recalled).toBeUndefined();
    const off = harness(null).phone();
    await off.say({ t: "hello", name: "Cyra", recall: "p.s3" });
    expect(off.last("me")!.name).toBe("Cyra");
    expect(off.last("linked")).toBeUndefined();
  });
});

describe("Play Games Recall REST calls", () => {
  it("signs in with the androidpublisher scope, reads tokens and links personas", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const account = { client_email: "bot@x.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
    const calls: { url: string; body?: string; auth?: string }[] = [];
    let stored: string | null = null;
    const fetcher = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | undefined }) => {
      calls.push({ url, ...(init?.body ? { body: init.body } : {}), ...(init?.headers?.["authorization"] ? { auth: init.headers["authorization"] } : {}) });
      const ok = (v: unknown) => ({ ok: true, status: 200, json: async () => v, text: async () => JSON.stringify(v) });
      if (url.includes("oauth2")) return ok({ access_token: "tok", expires_in: 3600 });
      if (url.endsWith(":linkPersona")) { stored = (JSON.parse(init!.body!) as { token: string }).token; return ok({ state: "LINK_CREATED" }); }
      return ok({ tokens: stored ? [{ token: "garbage" }, { token: stored }] : [] });
    };
    const r = createRecall(account, SECRET, fetcher);
    expect(await r.find("session-1")).toBeNull();
    expect(await r.link("session-1", "0123456789abcdef", "cd".repeat(24))).toBe(true);
    expect(await r.find("session-2")).toEqual({ id: "0123456789abcdef", key: "cd".repeat(24) });
    const claims = JSON.parse(Buffer.from(new URLSearchParams(calls[0]!.body).get("assertion")!.split(".")[1]!, "base64url").toString()) as { scope: string };
    expect(claims.scope).toBe("https://www.googleapis.com/auth/androidpublisher");
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);
    expect(calls[1]!.url).toBe("https://games.googleapis.com/games/v1/recall/tokens/session-1");
    expect(JSON.parse(calls[2]!.body!)).toMatchObject({ sessionId: "session-1", cardinalityConstraint: "ONE_PERSONA_TO_ONE_PLAYER", conflictingLinksResolutionPolicy: "CREATE_NEW_LINK" });
    expect(await r.find("bad session!")).toBeNull();
  });

  it("keeps Google's status as the error code and pauses after a refusal retrying won't fix (14 Dec 2026)", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const account = { client_email: "bot@x.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
    let now = new Date("2026-12-14T23:00:00Z");
    let status = 403;
    const calls: string[] = [];
    const fetcher = async (url: string) => {
      calls.push(url);
      if (url.includes("oauth2")) return { ok: true, status: 200, json: async () => ({ access_token: "tok", expires_in: 36000 }), text: async () => "" };
      return status === 200 ? { ok: true, status, json: async () => ({ tokens: [] }), text: async () => "" }
        : { ok: false, status, json: async () => ({}), text: async () => "The caller does not have permission" };
    };
    const warn = console.warn;
    const warned: string[] = [];
    console.warn = (text: string) => { warned.push(text); };
    try {
      const r = createRecall(account, SECRET, fetcher, () => now);
      await expect(r.find("session-1")).rejects.toMatchObject({ code: 403 });
      expect(r.paused).toBe(true);
      expect(warned.join()).toContain("403");
      const before = calls.length;
      expect(await r.find("session-2")).toBeNull();
      expect(await r.link("session-2", "0123456789abcdef", "cd".repeat(24))).toBe(false);
      expect(calls.length).toBe(before); // nothing sent to Google while paused
      now = new Date(now.getTime() + RECALL_PAUSE_MS + 1);
      status = 200;
      expect(await r.find("session-3")).toBeNull();
      expect(r.paused).toBe(false);
      // A server error (Google's own fault) is thrown with its code but does not pause.
      status = 500;
      await expect(r.find("session-4")).rejects.toMatchObject({ code: 500 });
      expect(r.paused).toBe(false);
      // (15 Dec 2026) One phone's bad or expired session (400, 404) is thrown but never pauses Recall for every other player.
      for (const code of [400, 404]) {
        status = code;
        await expect(r.find("session-5")).rejects.toMatchObject({ code });
        expect(r.paused).toBe(false);
      }
    } finally { console.warn = warn; }
  });

  it("names Google's error status in the class name the log keeps (15 Dec 2026, every lookup answered 410)", () => {
    expect(recallErrorName(JSON.stringify({ error: { code: 410, message: "x", status: "FAILED_PRECONDITION" } }))).toBe("RecallFailedPreconditionError");
    expect(automaticDiagnostic(new RecallHttpError(410, JSON.stringify({ error: { status: "NOT_FOUND" } }))).message).toMatch(/^RecallNotFoundError code=410 /);
    expect(recallErrorName("<html>gone</html>")).toBe("RecallHttpError");
    expect(recallErrorName(JSON.stringify({ error: { status: "bad status; drop table" } }))).toBe("RecallHttpError");
  });

  it("says in one log line what Google sent with a refusal, without the session id (15 Dec 2026)", () => {
    const url = "https://games.googleapis.com/games/v1/recall/tokens/SeSsIoN_abc123XYZ";
    expect(recallRefusalLine(410, "text/html; charset=UTF-8", "<html><b>Gone</b> SeSsIoN_abc123XYZ expired</html>", url))
      .toBe('Play Games Recall refused: HTTP 410, text/html; charset=UTF-8, 50 bytes, text="<html><b>Gone</b> [id] expired</html>"');
    expect(recallRefusalLine(410, "application/json", JSON.stringify({ error: { code: 410, message: "Session expired.", errors: [{ reason: "gone" }] } })))
      .toContain('json status=- reason=gone message="Session expired."');
    expect(recallRefusalLine(410, "", "")).toBe('Play Games Recall refused: HTTP 410, no content type, 0 bytes, text=""');
  });

  it("prefers the game project's own account file over the raid sheet one (17 Dec 2026, session id invalid)", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const dir = mkdtempSync(join(tmpdir(), "recall-"));
    const good = join(dir, "trash-pull.json");
    writeFileSync(good, JSON.stringify({ client_email: "recall@trash-pull.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }));
    const missing = join(dir, "missing.json");
    expect(recallFromEnv({ TRASH_PULL_RECALL_ACCOUNT_FILE: good, GOOGLE_SERVICE_ACCOUNT_FILE: missing, TRASH_PULL_RECALL_SECRET: SECRET })).not.toBeNull();
    expect(recallFromEnv({ GOOGLE_SERVICE_ACCOUNT_FILE: good, TRASH_PULL_RECALL_SECRET: SECRET })).not.toBeNull();
    expect(recallFromEnv({ TRASH_PULL_RECALL_ACCOUNT_FILE: good })).toBeNull();
  });
});
