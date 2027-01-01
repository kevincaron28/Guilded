import { describe, expect, it, vi } from "vitest";
import { fairBenchForAddon } from "../src/services/fair-bench-addon.js";
import { fairBenchToLua, standingsToLua } from "../companion/standings-format.mjs";

const now = new Date("2027-01-05T19:00:00Z");
const signup = (name: string, role: string, day: number, over: Record<string, unknown> = {}) => ({
  memberId: `m-${name}`, role, status: "SIGNED_UP", signedUpAt: new Date(`2027-01-0${day}T00:00:00Z`), characterName: null, spec: null,
  character: { name, className: "Mage" }, member: { displayName: `${name} on Discord`, characters: [] }, ...over
});
const night = (marks: Record<string, string>) => ({ attendance: Object.entries(marks).map(([name, status]) => ({ memberId: `m-${name}`, status })) });
const RAID = { id: "r1", title: "Hyjal Summit", scheduledAt: new Date("2027-01-07T00:00:00Z"), coreId: "c1", tankLimit: 2, healerLimit: null, dpsLimit: 2,
  signups: [signup("Amy", "DPS", 1), signup("Bob", "DPS", 2), signup("Cy", "DPS", 3, { status: "WAITLISTED" }), signup("Dee", "HEALER", 2), signup("Eli", "TANK", 1)] };
const HISTORY = [night({ Amy: "PRESENT", Cy: "BENCHED", Dee: "BENCHED", Bob: "ABSENT" }), night({ Amy: "BENCHED", Cy: "BENCHED", Dee: "LATE", Bob: "ABSENT" }), night({ Amy: "PRESENT" })];

function world(raids: unknown[] = [RAID], history: unknown[] = HISTORY) {
  const findMany = vi.fn(async (query: { where: { status: unknown } }) => query.where.status === "COMPLETED" ? history : raids);
  return { raid: { findMany } };
}
const bench = (db = world()) => fairBenchForAddon(db as never, "g1", now);

describe("the fair bench for the addon", () => {
  it("lists only who was benched, the most often first, by the name the officer sees in game", async () => {
    const [raid] = (await bench())!;
    expect(raid!.players).toEqual([
      { name: "Cy", role: "D", class: "MAGE", benches: 2, recorded: 2, waiting: true },
      { name: "Amy", role: "D", class: "MAGE", benches: 1, recorded: 3, waiting: false },
      { name: "Dee", role: "H", class: "MAGE", benches: 1, recorded: 2, waiting: false }
    ]);
    // Bob was absent twice: that is never a bench. Three DPS signed up for two places, no healer limit.
    expect(raid).toMatchObject({ nights: 3, signed: { T: 1, H: 1, D: 3 }, places: { T: 2, H: 0, D: 2 } });
  });

  it("looks at finished raids of the same core only, and never at test raids", async () => {
    const db = world();
    await bench(db);
    const [next, past] = db.raid.findMany.mock.calls.map(([query]) => query) as unknown as { where: Record<string, unknown>; take: number }[];
    expect(next!.where).toMatchObject({ guildId: "g1", isTest: false, coreId: { not: null } });
    expect(past).toMatchObject({ take: 8, where: { guildId: "g1", coreId: "c1", isTest: false, status: "COMPLETED", scheduledAt: { lt: RAID.scheduledAt } } });
  });

  it("is empty without a core raid, without sign-ups, without a history and when the database fails", async () => {
    expect(await bench(world([]))).toBeNull();
    expect(await bench(world([{ ...RAID, signups: [] }]))).toBeNull();
    expect(await bench(world([RAID], []))).toBeNull();
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await bench({ raid: { findMany: vi.fn(async () => { throw new Error("down"); }) } } as never)).toBeNull();
    quiet.mockRestore();
  });
});

describe("the file the companion writes", () => {
  it("holds the raids, cleaned and bounded", async () => {
    const lua = fairBenchToLua(await bench()).join("\n");
    expect(lua).toContain('{ id = "r1", title = "Hyjal Summit", at = "2027-01-07T00:00:00.000Z", nights = 3, signed = { T = 1, H = 1, D = 3 }, places = { T = 2, H = 0, D = 2 }, players = {');
    expect(lua).toContain('{ "Cy", "D", "MAGE", 2, 2, "W" },');
    const many = { id: "x", nights: 2, title: "A|cff", players: Array.from({ length: 30 }, (_, i) => ({ name: `P|${i}`, role: "?", class: "m;", benches: 1, recorded: 1 })) };
    const bounded = fairBenchToLua(Array.from({ length: 9 }, () => many));
    expect(bounded.filter((line: string) => line.includes("nights"))).toHaveLength(4);
    expect(bounded.filter((line: string) => line.includes('"P'))).toHaveLength(80);
    expect(bounded.join("\n")).not.toContain("|");
  });

  it("is nil for a member, an older bot and anything odd", () => {
    for (const nothing of [undefined, null, {}, [], [{ id: "bad id!", nights: 1 }], [{ id: "ok", nights: 0 }]]) expect(fairBenchToLua(nothing)).toEqual(["GuildedFairBench = nil"]);
    expect(standingsToLua({ updatedAt: "x", standings: [] })).toContain("GuildedFairBench = nil");
  });
});
