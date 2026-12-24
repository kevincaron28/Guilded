import { describe, expect, it, vi } from "vitest";
import { raidCheckForAddon } from "../src/services/raid-check-addon.js";
import type { GoldCandleData, Latest } from "../src/services/goldcandle-prices.js";
import { raidCheckToLua, standingsToLua } from "../companion/standings-format.mjs";

const now = new Date("2026-12-26T19:42:00Z");
const seconds = Math.floor(now.getTime() / 1000);
const signup = (name: string, className: string, role: string, over: Record<string, unknown> = {}) => ({
  role, status: "SIGNED_UP", signedUpAt: new Date("2026-12-20T00:00:00Z"), characterName: null, memberId: `m-${name}`, spec: null,
  character: { name, className }, member: { displayName: name, characters: [{ name, className }] }, ...over
});
const scan = (character: string, over: Record<string, unknown> = {}) => ({ character, realm: "", flask: null, elixirs: [], food: null, weapon: null, scannedAt: new Date(now.getTime() - 600_000), scannedBy: "Kev", ...over });

function world(over: { signups?: unknown[]; scans?: unknown[]; unlinked?: string[]; raid?: null } = {}) {
  return {
    raid: { findFirst: vi.fn(async () => over.raid === null ? null : { id: "r1", title: "Molten Core", scheduledAt: new Date("2026-12-26T20:00:00Z"), calendarUnlinked: over.unlinked ?? [], signups: over.signups ?? [
      signup("Amy", "Priest", "HEALER"), signup("Bob", "Rogue", "DPS"), signup("Cy", "Warrior", "TANK"), signup("Dee", "Mage", "DPS", { status: "MAYBE" }), signup("Eli", "Mage", "DPS")
    ] }) },
    consumableCheck: { findMany: vi.fn(async () => over.scans ?? [scan("Amy", { food: "Well Fed" }), scan("bob"), scan("Cy", { elixirs: ["Elixir of Fortitude"], food: "Well Fed" })]) },
    recipeKnown: { findMany: vi.fn(async () => [{ character: "Moss", itemKey: 13510, scannedAt: now }]) },
    guildSettings: { findUnique: vi.fn(async () => ({ goldCandleRegion: "us", goldCandleHouse: 116 })) }
  };
}
const prices = (latest: () => Promise<Latest>) => ({ latest: vi.fn(latest) }) as unknown as GoldCandleData;
const fresh = prices(async () => ({ t: seconds - 600, items: new Map([
  [13510, { min: 1_850_000, market: 1_900_000, listed: 4, prev24h: null }], [13511, { min: 0, market: 1_240_000, listed: 0, prev24h: null }]]) }) as Latest);
const check = (db: ReturnType<typeof world>, data = fresh, edition = "forever", wait = 4_000) => raidCheckForAddon(db as never, data, "g1", now, edition, wait);

describe("the raid night check for the addon", () => {
  it("lists the signed-up raiders with their flask and food and what the last scan saw", async () => {
    const db = world();
    const result = (await check(db))!;
    expect(result.players.map(row => [row.name, row.role, row.flask, row.food, row.scan > 0, row.noFlask, row.noFood])).toEqual([
      ["Amy", "H", 13511, 13931, true, true, false], ["Bob", "D", 13510, 13928, true, true, true],
      ["Cy", "T", 13510, 21023, true, false, false], ["Eli", "D", 13512, 18254, false, false, false]
    ]);
    // The scans asked for are the ones of the last three hours.
    const where = (db.consumableCheck.findMany.mock.calls as unknown as { where: { scannedAt: { gte: Date } } }[][])[0]![0]!.where;
    expect(where.scannedAt.gte.toISOString()).toBe("2026-12-26T16:42:00.000Z");
  });

  it("gives each item its lowest buyout, what it was last seen at and the guild's crafters", async () => {
    const result = (await check(world()))!;
    expect(result.pricesAt).toBe(seconds - 600);
    expect(result.house).toBe("US · PvP · Blackwater");
    expect(result.items.find(item => item.id === 13510)).toEqual({ id: 13510, kind: "flask", name: "Flask of the Titans", price: 1_850_000, last: 1_900_000, crafters: ["Moss"] });
    expect(result.items.find(item => item.id === 13511)).toEqual({ id: 13511, kind: "flask", name: "Flask of Distilled Wisdom", price: 0, last: 1_240_000, crafters: [] });
  });

  it("counts the players who answered in the game's calendar only, as the Raid sign-up page does", async () => {
    const result = (await check(world({ signups: [signup("Amy", "Priest", "HEALER")], unlinked: ["Zed"], scans: [] })))!;
    expect(result.players.map(row => row.name)).toEqual(["Amy", "Zed"]);
  });

  it("still answers without prices when GoldCandle is down, slow or old", async () => {
    const down = (await check(world(), prices(async () => { throw new Error("down"); })))!;
    const slow = (await check(world(), prices(() => new Promise<Latest>(() => undefined)), "forever", 10))!;
    const old = (await check(world(), prices(async () => ({ t: seconds - 4 * 3_600, items: new Map() }) as Latest)))!;
    for (const result of [down, slow, old]) {
      expect(result.pricesAt).toBe(0);
      expect(result.players).toHaveLength(4);
      expect(result.items.find(item => item.id === 13510)!.crafters).toEqual(["Moss"]);
    }
  });

  it("reads no Forever price for another WoW version, and names no Classic item where there is none", async () => {
    const data = prices(async () => ({ t: seconds, items: new Map() }) as Latest);
    const era = (await check(world(), data, "classic-era"))!;
    expect(era.items.length).toBeGreaterThan(0);
    const retail = (await check(world(), data, "retail"))!;
    expect(retail.items).toEqual([]);
    expect(retail.players[1]).toMatchObject({ name: "Bob", flask: 0, food: 0, noFlask: true, noFood: true });
    expect((data.latest as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(0);
  });

  it("is null with no raid planned, and when the database fails", async () => {
    expect(await check(world({ raid: null }))).toBeNull();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = world();
    broken.raid.findFirst = vi.fn(async () => { throw new Error("db"); }) as never;
    expect(await check(broken)).toBeNull();
    warn.mockRestore();
  });
});

describe("the companion writes it for the addon", () => {
  it("as GuildedRaidCheck, cleaned and bounded", async () => {
    const lua = raidCheckToLua(await check(world())).join("\n");
    expect(lua).toContain('GuildedRaidCheck = { id = "r1", title = "Molten Core", at = "2026-12-26T20:00:00.000Z"');
    expect(lua).toContain(`{ "Bob", "D", "ROGUE", 13510, 13928, ${seconds - 600}, "FD" },`);
    expect(lua).toContain('[13510] = { kind = "flask", name = "Flask of the Titans", price = 1850000, last = 1900000, crafters = { "Moss" } },');
    const hostile = raidCheckToLua({ id: "r1", title: 'M|cffC" }', at: "x", players: [{ name: 'A"b|r', role: "X", class: "ma ge", flask: -1, food: 1.5, scan: "9", noFlask: "yes" }, { name: "" }], items: [{ id: 1, kind: "gun" }] }).join("\n");
    expect(hostile).toContain('title = "McffC\\" }"');
    expect(hostile).toContain('{ "A\\"br", "D", "", 0, 0, 0, "" },');
    expect(hostile).not.toContain("gun");
  });

  it("nil for a member, an older bot or no raid", () => {
    for (const nothing of [undefined, null, {}, { id: "bad id!" }]) expect(raidCheckToLua(nothing)).toEqual(["GuildedRaidCheck = nil"]);
    expect(standingsToLua({ updatedAt: "x", standings: [] })).toContain("GuildedRaidCheck = nil");
  });
});
