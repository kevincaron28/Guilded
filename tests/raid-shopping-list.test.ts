import { describe, expect, it, vi } from "vitest";
import { RAID_CONSUMABLES, buildShoppingList, consumablesFor, itemLink, neededItems, shoppingListEmbed } from "../src/services/raid-shopping-list.js";
import { queueRaidNightChecks, type CheckRow, type RaidNightCheck } from "../src/services/raid-night-check.js";
import type { GoldCandleData, Latest } from "../src/services/goldcandle-prices.js";

const now = new Date("2026-12-16T20:00:00Z");
const row = (over: Partial<CheckRow>): CheckRow => ({ name: "X", className: "Warrior", role: "DPS", status: "PARTIAL", issues: [], late: false, lastSeenDays: 0, dpsKind: null, ...over });
const check = (rows: CheckRow[]): RaidNightCheck => ({ raidId: "r1", title: "Molten Core", scheduledAt: now, slots: [], rows, maybe: 0, waitlisted: 0 });

function data(prices: Partial<Latest> | null = {}, names: Map<number, [string, string]> = new Map()): GoldCandleData {
  return {
    json: vi.fn(),
    latest: vi.fn(async () => {
      if (!prices) throw new Error("down");
      return { t: Math.floor(now.getTime() / 1000) - 600, items: new Map(), ...prices } as Latest;
    }),
    names: vi.fn(async () => names)
  } as unknown as GoldCandleData;
}
const recipes = (rows: { character: string; itemKey: number }[]) => ({
  findMany: vi.fn(async (args: { where: { itemKey: { in: number[] } } }) => rows.filter(r => args.where.itemKey.in.includes(r.itemKey)).map(r => ({ ...r, scannedAt: now })))
});

describe("raid night shopping list: what each raider needs", () => {
  it("picks the flask and food by role, class and damage kind", () => {
    expect(consumablesFor(row({ role: "TANK" }))).toEqual({ flask: RAID_CONSUMABLES.titans, food: RAID_CONSUMABLES.chops });
    expect(consumablesFor(row({ role: "HEALER", className: "Priest" }))).toEqual({ flask: RAID_CONSUMABLES.wisdom, food: RAID_CONSUMABLES.nightfin });
    expect(consumablesFor(row({ className: "Mage" }))).toEqual({ flask: RAID_CONSUMABLES.supreme, food: RAID_CONSUMABLES.tuber });
    expect(consumablesFor(row({ className: "Hunter" }))).toEqual({ flask: RAID_CONSUMABLES.titans, food: RAID_CONSUMABLES.squid });
    expect(consumablesFor(row({ className: "Rogue" })).food).toBe(RAID_CONSUMABLES.squid);
    expect(consumablesFor(row({ className: "Warrior" })).food).toBe(RAID_CONSUMABLES.dumplings);
    expect(consumablesFor(row({ className: "Druid", dpsKind: "MELEE" })).food).toBe(RAID_CONSUMABLES.squid);
    expect(consumablesFor(row({ className: "Shaman", dpsKind: "RANGED" })).flask).toBe(RAID_CONSUMABLES.supreme);
    expect(consumablesFor(row({ className: "Druid" }))).toEqual({ flask: RAID_CONSUMABLES.titans, food: RAID_CONSUMABLES.wolf });
  });

  it("groups raiders by item, flasks first, and skips raiders the check never saw", () => {
    const needs = neededItems(check([
      row({ name: "Alda", role: "TANK", issues: ["NO_FOOD"] }),
      row({ name: "Bren", className: "Rogue", issues: ["NO_FLASK", "NO_FOOD"] }),
      row({ name: "Cyra", className: "Warrior", issues: ["NO_FLASK", "MISSING_ENCHANTS"] }),
      row({ name: "Dax", className: "Mage", status: "NO_CHECK", issues: ["NO_FLASK"] }),
      row({ name: "Eli", className: "Mage", status: "READY", issues: [] })
    ]));
    expect(needs.map(need => [need.item.name, need.raiders])).toEqual([
      ["Flask of the Titans", ["Bren", "Cyra"]], ["Dirge's Kickin' Chimaerok Chops", ["Alda"]], ["Grilled Squid", ["Bren"]]
    ]);
    expect(neededItems(check([row({ issues: ["MISSING_ENCHANTS"] })]))).toEqual([]);
  });
});

describe("raid night shopping list: prices and crafters", () => {
  const rows = [row({ name: "Bren", className: "Rogue", issues: ["NO_FLASK", "NO_FOOD"] }), row({ name: "Cyra", role: "HEALER", className: "Priest", issues: ["NO_FLASK"] })];

  it("adds the house's lowest buyout and up to three guild crafters", async () => {
    const items = new Map([[13510, { min: 125_000, market: 130_000, listed: 12, prev24h: null }], [13511, { min: 0, market: 90_000, listed: 0, prev24h: null }]]);
    const db = { recipeKnown: recipes([{ character: "Alda", itemKey: 13510 }, { character: "alda", itemKey: 13510 }, { character: "Moss", itemKey: 13510 }, { character: "Pip", itemKey: 13928 }]) };
    const list = (await buildShoppingList(db as never, data({ items }), "g1", check(rows), "en", { region: "us", house: 116 }, now))!;
    expect(list.house).toBe(116);
    expect(list.items.map(item => [item.item.id, item.quote?.min ?? null, item.crafters])).toEqual([
      [13510, 125_000, ["Alda", "Moss"]], [13511, 0, []], [13928, null, ["Pip"]]
    ]);
    const text = shoppingListEmbed(list, "en").data.description!;
    expect(text).toContain(`[Flask of the Titans](${itemLink("us", 116, 13510)}) ×1 · **12g 50s** on the AH · 🔨 Alda, Moss`);
    expect(text).toContain("none listed (last seen 9g)");
    expect(text).toContain("no fresh price · 🔨 Pip");
    expect(text).toContain("for Bren");
    expect(text).toContain("US · PvP · Blackwater");
  });

  it("uses the server's house from its settings, French names, and survives GoldCandle being down", async () => {
    const db = { recipeKnown: recipes([]), guildSettings: { findUnique: vi.fn(async () => ({ goldCandleRegion: "eu", goldCandleHouse: 111 })) } };
    const source = data(null, new Map<number, [string, string]>([[13510, ["Flask of the Titans", "Flacon des Titans"]]]));
    const list = (await buildShoppingList(db as never, source, "g1", check(rows), "fr", null, now))!;
    expect(source.latest).toHaveBeenCalledWith("eu", 111, now.getTime());
    expect(list.pricesAt).toBeNull();
    const embed = shoppingListEmbed(list, "fr");
    expect(embed.data.title).toBe("🛒 Liste d'achats du raid · Molten Core");
    expect(embed.data.description).toContain("[Flacon des Titans]");
    expect(embed.data.description).toContain("Prix GoldCandle indisponibles");
    expect(embed.data.description).toContain("aucun artisan connu");
  });

  it("ignores prices older than three hours and returns nothing when nobody is missing anything", async () => {
    const items = new Map([[13510, { min: 125_000, market: 130_000, listed: 12, prev24h: null }]]);
    const list = (await buildShoppingList({ recipeKnown: recipes([]) } as never, data({ t: Math.floor(now.getTime() / 1000) - 4 * 3600, items }), "g1", check(rows), "en", { region: "us", house: 113 }, now))!;
    expect(list.items[0]!.quote).toBeNull();
    expect(await buildShoppingList({ recipeKnown: recipes([]) } as never, data(), "g1", check([row({ issues: [] })]), "en", null, now)).toBeNull();
  });
});

describe("raid night check post", () => {
  it("carries the shopping list under the check", async () => {
    const signups = [{ status: "SIGNED_UP", role: "DPS", spec: null, late: false, characterName: "Bren", memberId: "m2",
      character: { id: "c2", name: "Bren", displayName: null, className: "Rogue", spec: null, level: 60, lastSeenAt: now, gameEdition: "forever" }, member: { displayName: "Bren" } }];
    const snapshot = { status: "READY", inspectedAt: now, characterId: "c2", findings: [], character: { level: 60, className: "Rogue", lastSeenAt: now, gameEdition: "forever" } };
    const payloads: { message: { embeds: { title: string }[] } }[] = [];
    const store = {
      raid: { findFirst: vi.fn(async () => ({ id: "r1", title: "Onyxia", scheduledAt: new Date(now.getTime() + 3_600_000), tankLimit: null, healerLimit: null, dpsLimit: null, meleeLimit: null, rangedLimit: null, signups })),
        findMany: vi.fn(async () => [{ id: "r1" }]) },
      inspectedCharacterSnapshot: { findFirst: vi.fn(async () => snapshot) },
      consumableCheck: { findMany: vi.fn(async () => [{ character: "Bren", flask: null, elixirs: [], food: null }]) },
      recipeKnown: recipes([{ character: "Alda", itemKey: 13928 }]),
      guildSettings: { findMany: vi.fn(async () => [{ guildId: "g1", language: "en", timezone: "UTC", goldCandleRegion: "us", goldCandleHouse: 113 }]) },
      discordJob: { findUnique: vi.fn(async () => null), upsert: vi.fn(async (args: { create: { payload: (typeof payloads)[number] } }) => { payloads.push(args.create.payload); return { id: "j" }; }) }
    };
    expect(await queueRaidNightChecks(store as never, now, {}, data({ items: new Map([[13928, { min: 5_000, market: 5_500, listed: 40, prev24h: null }]]) }))).toBe(1);
    expect(payloads[0]!.message.embeds.map(embed => embed.title)).toEqual(["🛡️ Raid night check · Onyxia", "🛒 Raid night shopping list · Onyxia"]);
  });
});
