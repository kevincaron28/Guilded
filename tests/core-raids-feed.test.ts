import { describe, expect, it, vi } from "vitest";

// The companion and phone feed. Every addon turns each raid of `raids` into an in-game event the whole guild sees, so a private
// core raid must never be in it, whatever the addon's version, and nobody outside the core may read it anywhere in the answer.
const soon = new Date(Date.now() + 3_600_000);
const raid = (id: string, title: string, over: object = {}) => ({ id, guildId: "g1", title, scheduledAt: soon, description: "secret note", status: "PLANNED", coreId: null, recruitingAt: null, core: null, signups: [], calendarUnlinked: [], open: false, createdBy: "a-x", guild: { discordId: "d1", name: "G" }, ...over });
const secret = { coreId: "core", createdBy: "a-boss", core: { name: "Pull", members: [{ memberId: "raider", character: { name: "Thrall", realm: "R" }, backups: [] }] } };
let raids = [raid("private", "Core night", secret), raid("open", "Open night", { scheduledAt: new Date(soon.getTime() + 60_000) })];
/** Raids the "who may see it" read (raidViewers, the one asking for running raids too) missed. */
const unread = new Set<string>();
/** Raids an officer pressed Recruit for just before that same read, after the raid list was read. */
const recruited = new Set<string>();
type Where = { id?: string; status?: { in?: string[] } | string; AND?: unknown[] };
const visible = (where: Where) => raids.filter((row) => (!where.id || row.id === where.id) && where.status !== "CANCELLED" && (!where.AND || !row.coreId || row.recruitingAt));
vi.mock("../src/database.js", () => {
  const prisma: Record<string, unknown> = new Proxy({}, { get: (_, model) => {
    if (typeof model !== "string") return undefined;
    if (model === "$transaction") return async (fn: (tx: unknown) => unknown) => fn(prisma);
    if (model.startsWith("$")) return async () => [];
    return new Proxy({}, { get: (_t, method) => async (args: { where: Where }) => {
      if (model === "raid" && method === "findMany") return visible(args.where).filter((row) => typeof args.where.status !== "object" || !unread.has(row.id))
        .map((row) => typeof args.where.status === "object" && recruited.has(row.id) ? { ...row, recruitingAt: new Date() as never } : row);
      if (model === "raid" && method === "findFirst") return visible(args.where)[0] ?? null;
      const m = String(method);
      return m === "findMany" || m === "groupBy" ? [] : m.startsWith("aggregate") ? {} : m === "count" ? 0 : null;
    } });
  } });
  return { prisma, createPrismaClient: () => prisma };
});

async function feed(memberId: string, over: object = {}) {
  const { standingsParts } = await import("../src/companion-api.js");
  const { markGuildChanged } = await import("../src/services/standings-feed.js");
  markGuildChanged("g1");
  const parts = await standingsParts({ id: "g1", discordId: "d1" }, { memberId, actorId: `a-${memberId}`, ...over });
  const answer = { ...parts.shared, ...parts.personal } as { raids: { id: string }[]; coreRaids?: { id: string }[]; nextRaid?: { id: string; private?: true } | null };
  return { answer, text: JSON.stringify(answer), raids: answer.raids.map((row) => row.id), coreRaids: answer.coreRaids?.map((row) => row.id), next: answer.nextRaid };
}

describe("a private core raid in the companion feed", () => {
  it("is nowhere in another member's answer", async () => {
    const out = await feed("stranger");
    expect(out.raids).toEqual(["open"]);
    expect(out.coreRaids).toBeUndefined();
    expect(out.next?.id).toBe("open");
    expect(out.text).not.toContain("Core night");
  });

  it("reaches its core and the leaders apart, never in the list the addon makes guild events from", async () => {
    for (const out of [await feed("raider"), await feed("boss", { officer: true }), await feed("lead", { raidLeader: true })]) {
      expect(out.raids).toEqual(["open"]);
      expect(out.coreRaids).toEqual(["private"]);
      // An id older addons never pass on to guildmates (OfficerBridge.lua skips "discord:").
      expect(out.next).toMatchObject({ id: "discord:core:private", private: true });
    }
  });

  it("asks only the raid's maker for its in-game event, with the core's characters to invite", async () => {
    const rows = async (id: string) => ((await feed(id, { officer: true })).answer.coreRaids ?? []) as { make?: true; invite?: string[] }[];
    expect((await rows("boss"))[0]).toMatchObject({ make: true, invite: ["Thrall"] });
    expect((await rows("other"))[0]).not.toHaveProperty("invite");
  });

  it("names who of the core has not answered to that core only, never beside a raid the whole guild sees", async () => {
    const core = ((await feed("raider")).answer.coreRaids ?? []) as { silent?: string[] }[];
    expect(core[0]?.silent).toEqual(["Thrall"]);
    expect((await feed("stranger")).text).not.toContain("silent");
    // Recruit was pressed between the two reads: the list read before it does not follow the raid out to the guild.
    recruited.add("private");
    const out = await feed("stranger");
    recruited.clear();
    expect(out.raids).toEqual(["private", "open"]);
    expect(out.text).not.toContain("silent");
    expect(out.text).not.toContain("Thrall");
  });

  it("is in the phone's one list for the core only: a phone makes no in-game events", async () => {
    expect((await feed("raider", { phone: true })).raids).toEqual(["private", "open"]);
    expect((await feed("stranger", { phone: true })).raids).toEqual(["open"]);
  });

  it("is left out while nobody knows yet who may see it: made between the two reads", async () => {
    unread.add("private");
    try {
      for (const out of [await feed("stranger"), await feed("stranger", { phone: true })]) {
        expect(out.raids).toEqual(["open"]);
        expect(out.text).not.toContain("Core night");
      }
      // Not even an officer's addon gets it as a guild raid.
      expect((await feed("boss", { officer: true })).raids).toEqual(["open"]);
      // A raid with no core is the guild's either way.
      unread.add("open");
      expect((await feed("stranger")).raids).toEqual(["open"]);
    } finally { unread.clear(); }
  });

  it("is an ordinary guild raid while an officer recruits", async () => {
    const before = raids;
    raids = raids.map((row) => row.id === "private" ? { ...row, recruitingAt: new Date() as never } : row);
    const out = await feed("stranger");
    expect(out.raids).toEqual(["private", "open"]);
    raids = before;
  });

  // 31 Dec 2026: a guildmate without the companion takes an officer's list only when its time is newer, so Recruit and Stop recruiting move it.
  it("gives the guild's list a new time when an officer recruits, and again when recruiting stops", async () => {
    const { standingsParts } = await import("../src/companion-api.js");
    const { markGuildChanged } = await import("../src/services/standings-feed.js");
    const stampOf = async () => {
      markGuildChanged("g1");
      return JSON.stringify((await standingsParts({ id: "g1", discordId: "d1" }, { memberId: "boss", actorId: "a-boss", officer: true })).stampOnly?.["privateRaids"]);
    };
    expect(await stampOf()).toBe('["private"]');
    const before = raids;
    raids = raids.map((row) => row.id === "private" ? { ...row, recruitingAt: new Date() as never } : row);
    expect(await stampOf()).toBe("[]");
    raids = before;
  });
});
