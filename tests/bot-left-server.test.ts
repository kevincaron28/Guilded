import { once } from "node:events";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ db: {
  $queryRaw: vi.fn(), companionCredential: { findFirst: vi.fn(), updateMany: vi.fn(async () => ({ count: 0 })) }, errorReport: { create: vi.fn(), findFirst: vi.fn(async () => null) },
  guild: { findFirst: vi.fn(async () => ({ name: "Night Watch" })), findUnique: vi.fn(async () => null) }, guildSettings: { findUnique: vi.fn(async () => ({ language: "en" })) }
} }));
vi.mock("../src/database.js", () => ({ prisma: world.db }));
vi.mock("../src/config.js", () => ({ config: { COMPANION_API_PORT: 0, COMPANION_API_HOST: "127.0.0.1" } }));

import { startCompanionApi } from "../src/companion-api.js";
import { CONFIRM_MS, GONE_TOGETHER_MAX, createLeftServers, isUnknownServer, leftServerRetrySeconds, leftServerText } from "../src/services/bot-left-server.js";
import { BotLeftServer, CompanionUnavailable, companionAccess } from "../src/services/companion-access.js";
import { companionProblems } from "../companion/problems.mjs";

const unknownGuild = () => Object.assign(new Error("Unknown Guild"), { code: 10004, status: 404 });
const servers = (...ids: string[]) => new Map(ids.map((id) => [id, {}]));
const bot = (cache: Map<string, unknown>, ready = true) => ({ isReady: () => ready, guilds: { cache } }) as never;

describe("when the bot is really out of a server", () => {
  const setup = () => {
    let clock = 1_000_000;
    const log = vi.fn(), alarm = vi.fn();
    return { left: createLeftServers({ now: () => clock, log, alarm }), log, alarm, later: (ms: number) => { clock += ms; } };
  };

  it("needs Discord to say it twice, five minutes apart, and logs each step once", () => {
    const { left, log, later } = setup();
    const client = bot(servers("other"));
    expect(left.unknown(client, "gone")).toBe(false);
    later(CONFIRM_MS - 1);
    expect(left.unknown(client, "gone")).toBe(false);
    later(1);
    for (let i = 0; i < 5; i++) expect(left.unknown(client, "gone")).toBe(true);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("starts over when the server is found again", () => {
    const { left, later } = setup();
    const client = bot(servers("other"));
    left.unknown(client, "gone"); later(CONFIRM_MS);
    expect(left.unknown(client, "gone")).toBe(true);
    left.found("gone");
    expect(left.size()).toBe(0);
    expect(left.unknown(client, "gone")).toBe(false);
  });

  it("is never sure while the bot is connecting, or while the server is in its list (an outage keeps it there)", () => {
    const { left, later } = setup();
    for (let i = 0; i < 4; i++) {
      expect(left.unknown(bot(servers("other"), false), "gone")).toBe(false);
      expect(left.unknown(bot(servers("other", "gone")), "gone")).toBe(false);
      expect(left.unknown({ guilds: {} } as never, "gone")).toBe(false);
      later(CONFIRM_MS);
    }
  });

  it("blames the bot, once, when many servers are gone together (a wrong token)", () => {
    const { left, alarm, later } = setup();
    const client = bot(servers("one"));
    const ids = Array.from({ length: GONE_TOGETHER_MAX + 1 }, (_, i) => `s${i}`);
    for (const id of ids) left.unknown(client, id);
    later(CONFIRM_MS);
    for (const id of ids) expect(left.unknown(client, id)).toBe(false);
    expect(alarm).toHaveBeenCalledTimes(1);
    // The same number beside a bot that still is in many servers is believable.
    expect(left.unknown(bot(servers(...Array.from({ length: 40 }, (_, i) => `live${i}`))), "s0")).toBe(true);
  });

  it("reads only Discord's own code", () => {
    expect(isUnknownServer(unknownGuild())).toBe(true);
    for (const other of [Object.assign(new Error("x"), { code: 50001, status: 403 }), Object.assign(new Error("x"), { code: 10007, status: 404 }), Object.assign(new Error("x"), { status: 503 }), Object.assign(new Error("x"), { code: 10004, status: 500 }), new Error("10004"), null, "10004"]) expect(isUnknownServer(other)).toBe(false);
  });

  it("words the answer in the server's language, and an older companion still reads it as a wait", () => {
    expect(leftServerText("Night Watch", "en")).toContain("Discord server Night Watch.");
    expect(leftServerText("Night Watch", "fr")).toContain("serveur Discord Night Watch.");
    for (const lang of ["en", "fr"] as const) {
      const found = companionProblems({ config: { companionCredential: "x".repeat(43) }, state: { uploadError: `Upload failed (503): ${leftServerText("Night Watch", lang)}` } });
      expect(found.map((problem) => problem.id)).toContain("bot-unreachable");
      expect(found.map((problem) => problem.id)).not.toContain("sign-in-expired");
    }
    expect([leftServerRetrySeconds(() => 0), leftServerRetrySeconds(() => 1)]).toEqual([240, 300]);
  });
});

describe("the companion's authorization", () => {
  const db = { companionCredential: { findFirst: async () => ({ memberId: "m", member: { discordUserId: "u" } }) } };
  const ask = (fetch: () => Promise<unknown>, leftServers: ReturnType<typeof createLeftServers>) =>
    companionAccess(db as never, { isReady: () => true, guilds: { cache: servers("other"), fetch } } as never, "g", "d", "x".repeat(43), false, { leftServers });

  it("says an outage first, then that the bot left; any other failure passes as it was", async () => {
    let clock = 0;
    const left = createLeftServers({ now: () => clock, log: () => undefined });
    const gone = async () => { throw unknownGuild(); };
    await expect(ask(gone, left)).rejects.toBeInstanceOf(CompanionUnavailable);
    clock += CONFIRM_MS;
    await expect(ask(async () => { throw Object.assign(new Error("busy"), { status: 503 }); }, left)).rejects.toThrow("busy");
    await expect(ask(gone, left)).rejects.toBeInstanceOf(BotLeftServer);
    // Back: a member missing from a server the bot is in is a lost membership, never a lost server.
    expect(await ask(async () => ({ members: { fetch: async () => { throw { code: 10007 }; } } }), left)).toBeNull();
    await expect(ask(gone, left)).rejects.toBeInstanceOf(CompanionUnavailable);
  });
});

describe("over HTTP", () => {
  let server: ReturnType<typeof startCompanionApi>;
  let address = "";
  const fetchGuild = vi.fn();
  const realNow = Date.now.bind(Date);
  let ahead = 0;
  const clock = vi.fn(() => realNow() + ahead);
  const secret = "x".repeat(43);
  const ask = (path: string, headers: Record<string, string> = {}, body?: unknown) => fetch(`${address}${path}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { "x-companion-credential": secret, "content-type": "application/json", ...headers } });
  const knows = { "x-companion-left-server": "1" };

  beforeAll(async () => {
    vi.spyOn(Date, "now").mockImplementation(clock);
    server = startCompanionApi({ isReady: () => true, guilds: { cache: servers("other"), fetch: fetchGuild } } as never);
    await once(server, "listening");
    const bound = server.address();
    if (!bound || typeof bound === "string") throw new Error("Test server address unavailable");
    address = `http://127.0.0.1:${bound.port}`;
  });
  afterAll(async () => { vi.restoreAllMocks(); server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });
  beforeEach(() => {
    world.db.errorReport.create.mockClear();
    world.db.companionCredential.findFirst.mockResolvedValue({ memberId: "m", mobileDevice: null, member: { discordUserId: "u", guild: { id: "g", discordId: "123", name: "Night Watch", scopeKey: "default", wowSpace: null } } });
  });

  it("waits for the second answer, then tells new companions, calms old ones, and reports no error", async () => {
    const quiet = [vi.spyOn(console, "error").mockImplementation(() => undefined), vi.spyOn(console, "log").mockImplementation(() => undefined)];
    fetchGuild.mockRejectedValue(unknownGuild());
    const first = await ask("/api/v1/standings?guild=123", knows);
    expect(first.status).toBe(503);
    expect(Number(first.headers.get("retry-after"))).toBeLessThanOrEqual(45);
    ahead += CONFIRM_MS;

    for (const answer of [await ask("/api/v1/standings?guild=123", knows), await ask("/api/v1/companion/claim-offers?guild=123", knows), await ask("/api/v1/addon-imports", knows, { guildDiscordId: "123", export: {} }), await ask("/api/v1/hub?guild=123")]) {
      expect(answer.status).toBe(410);
      expect(answer.headers.get("cache-control")).toBe("no-store");
      expect(await answer.json()).toEqual({ code: "bot-not-in-server", server: "Night Watch", error: leftServerText("Night Watch", "en") });
    }
    for (const answer of [await ask("/api/v1/standings?guild=123"), await ask("/api/v1/companion/claim-offers?guild=123"), await ask("/api/v1/addon-imports", {}, { guildDiscordId: "123", export: {} })]) {
      expect(answer.status).toBe(503);
      expect(Number(answer.headers.get("retry-after"))).toBeGreaterThanOrEqual(240);
      expect(Number(answer.headers.get("retry-after"))).toBeLessThanOrEqual(300);
      expect((await answer.json() as { error: string }).error).toContain("no longer in the Discord server Night Watch");
    }
    expect(world.db.errorReport.create).not.toHaveBeenCalled();
    expect(quiet[0]).not.toHaveBeenCalled();
    for (const spy of quiet) spy.mockRestore();
  });

  it("still answers and reports a real Discord failure as before", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    world.db.errorReport.create.mockResolvedValue({ id: "report-12345678" });
    fetchGuild.mockRejectedValue(Object.assign(new Error("Service Unavailable"), { status: 503 }));
    const answer = await ask("/api/v1/standings?guild=123", knows);
    expect(answer.status).toBe(503);
    expect(Number(answer.headers.get("retry-after"))).toBeLessThanOrEqual(45);
    await vi.waitFor(() => expect(world.db.errorReport.create).toHaveBeenCalledTimes(1));
    quiet.mockRestore();
  });
});
