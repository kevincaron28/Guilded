import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { signupButtons, signupExtrasOf } from "../src/commands/raid.js";
import { addonSnapshotSchema } from "../src/integrations/addon.js";
import type { GoldCandleData, Latest } from "../src/services/goldcandle-prices.js";
import { applySupplyAnswers, offerSupply, planSupplyAnswers, raidSupplies, suppliesCost, suppliesEmbed, suppliesForAddon, supplyItems } from "../src/services/raid-supplies.js";
import { parseAddonExportText } from "../companion/lua-export-content.mjs";
import { raidSuppliesToLua, standingsToLua } from "../companion/standings-format.mjs";

// Raid supplies (roadmap NV1): one list of the flasks and food a planned raid needs, with "I'll bring it" from Discord and the game.
const now = new Date("2026-12-26T19:42:00Z");
const seconds = Math.floor(now.getTime() / 1000);
const signup = (name: string, className: string, role: string) => ({
  role, status: "SIGNED_UP", signedUpAt: new Date("2026-12-20T00:00:00Z"), characterName: null, memberId: `m-${name}`, spec: null,
  character: { name, className }, member: { displayName: name, characters: [{ name, className }] }
});
const offer = (memberId: string, name: string, itemId: number, quantity: number) => ({ memberId, itemId, quantity, member: { displayName: name, characters: [] } });
function world(over: { settings?: Record<string, unknown>; offers?: unknown[]; raid?: null } = {}) {
  return {
    raid: { findFirst: vi.fn(async () => over.raid === null ? null : { id: "r1", title: "Molten Core", scheduledAt: new Date("2026-12-26T20:00:00Z"), calendarUnlinked: [], signups: [
      signup("Amy", "Priest", "HEALER"), signup("Bob", "Rogue", "DPS"), signup("Cy", "Warrior", "TANK"), signup("Eli", "Mage", "DPS")
    ] }) },
    consumableCheck: { findMany: vi.fn(async () => []) },
    recipeKnown: { findMany: vi.fn(async () => [{ character: "Moss", itemKey: 13510, scannedAt: now }]) },
    guildBankContents: { findUnique: vi.fn(async () => ({ tabs: [] })) },
    raidSupplyOffer: { findMany: vi.fn(async () => over.offers ?? [offer("m-Amy", "Amy", 13510, 1), offer("m-Bob", "Bob", 13510, 3)]) },
    guildSettings: { findUnique: vi.fn(async () => ({ goldCandleRegion: "us", goldCandleHouse: 116, ...over.settings })) }
  };
}
const prices = { latest: vi.fn(async () => ({ t: seconds - 600, items: new Map([[13510, { min: 1_850_000, market: 1_900_000, listed: 4, prev24h: null }]]) }) as Latest) } as unknown as GoldCandleData;
const read = (db: ReturnType<typeof world>) => raidSupplies(db as never, prices, "g1", { now, edition: "forever" });

describe("the raid supplies list", () => {
  it("counts one flask and five food for each raider, with who brings them", async () => {
    const list = (await read(world()))!;
    expect(list.raiders).toBe(4);
    const titans = list.items.find(item => item.id === 13510)!;
    expect(titans).toMatchObject({ kind: "flask", need: 2, price: 1_850_000, crafters: ["Moss"], offered: 4, left: 0, bank: 0 });
    expect(titans.offers.map(row => `${row.name}${row.quantity}`)).toEqual(["Bob3", "Amy1"]);
    expect(list.items.filter(item => item.kind === "flask").reduce((sum, item) => sum + item.need, 0)).toBe(4);
    expect(list.items.filter(item => item.kind === "food").reduce((sum, item) => sum + item.need, 0)).toBe(20);
    expect(list.items.map(item => item.kind).join()).toMatch(/^(flask,)+(food,?)+$/);
  });

  it("is empty when officers turned it off or no raid is planned, and hides the bank where members may not search it", async () => {
    expect(await read(world({ settings: { raidSupplies: false } }))).toBeNull();
    expect(await read(world({ raid: null }))).toBeNull();
    const db = world({ settings: { guildBankMemberSearch: false } });
    expect((await read(db))!.items.every(item => item.bank === null)).toBe(true);
    expect(db.guildBankContents.findUnique).not.toHaveBeenCalled();
  });

  it("costs what is left after the bank, or nothing when a price is missing", () => {
    const players = [{ flask: 13510, food: 13928 }, { flask: 13510, food: 13928 }, { flask: 13510, food: 13928 }];
    const item = (price: number) => [{ id: 13510, kind: "flask" as const, name: "Flask of the Titans", price, last: 0, crafters: [] }];
    expect(suppliesCost(supplyItems({ players, items: item(100) }, new Map([[13510, 1]]), []))).toBe(200);
    expect(suppliesCost(supplyItems({ players, items: item(0) }, null, []))).toBeNull();
    expect(suppliesCost(supplyItems({ players, items: item(0) }, null, [{ memberId: "a", name: "A", itemId: 13510, quantity: 3 }]))).toBe(0);
  });

  it("gives an addon the member's own offer apart and no member ids", async () => {
    const list = suppliesForAddon(await read(world()), "m-Amy")!;
    const titans = list.items.find(item => item.id === 13510)!;
    expect(titans).toMatchObject({ mine: 1, offered: 4, others: [{ name: "Bob", quantity: 3 }] });
    expect(JSON.stringify(list)).not.toContain("m-");
    const lua = raidSuppliesToLua(list, now.toISOString()).join("\n");
    expect(lua).toContain('GuildedRaidSupplies = { id = "r1", title = "Molten Core"');
    expect(lua).toContain('need = 2, price = 1850000, last = 1900000, bank = 0, mine = 1, offered = 4, others = { { "Bob", 3 } }, crafters = { "Moss" }');
  });

  it("writes nothing for an older bot or a broken list", () => {
    expect(raidSuppliesToLua(undefined, "")).toEqual(["GuildedRaidSupplies = nil"]);
    expect(raidSuppliesToLua({ id: "bad id", items: [] }, "")).toEqual(["GuildedRaidSupplies = nil"]);
    expect(standingsToLua({ baseGp: 100, standings: [] })).toContain("GuildedRaidSupplies = nil");
  });

  it("shows the panel in both languages", async () => {
    const list = (await read(world()))!;
    const en = suppliesEmbed(list, "m-Amy", "en").toJSON(), fr = suppliesEmbed(list, "m-Amy", "fr").toJSON();
    expect(en.description).toContain("**Flask of the Titans** · 4 of 2");
    expect(en.description).toContain("Bringing it: Bob ×3, you ×1");
    expect(fr.title).toContain("Provisions du raid");
    expect(fr.description).toContain("Bob ×3, toi ×1");
    expect(fr.description).toContain("Flask of the Titans");
  });
});

describe("I'll bring it", () => {
  function store(over: { raid?: null; off?: boolean } = {}) {
    const rows = new Map<string, { quantity: number; changedAt: Date }>();
    type Where = { raidId_memberId_itemId: { memberId: string; itemId: number } };
    const key = (where: Where) => `${where.raidId_memberId_itemId.memberId}:${where.raidId_memberId_itemId.itemId}`;
    return { rows, db: {
      raid: { findFirst: vi.fn(async () => over.raid === null ? null : { id: "r1" }) },
      guildSettings: { findUnique: vi.fn(async () => ({ raidSupplies: !over.off })) },
      raidSupplyOffer: {
        findUnique: vi.fn(async ({ where }: { where: Where }) => rows.get(key(where)) ?? null),
        upsert: vi.fn(async ({ where, update }: { where: Where; update: { quantity: number; changedAt: Date } }) => { rows.set(key(where), update); return update; })
      }
    } as never };
  }
  const input = { guildId: "g1", raidId: "r1", memberId: "m1", itemId: 13510 };

  it("keeps the latest change of each member and item", async () => {
    const { db, rows } = store();
    expect(await offerSupply(db, { ...input, quantity: 0, at: now })).toBe("unchanged");
    expect(await offerSupply(db, { ...input, quantity: 2, at: now })).toBe("saved");
    expect(await offerSupply(db, { ...input, quantity: 5, at: new Date(now.getTime() - 60_000) })).toBe("unchanged");
    expect(await offerSupply(db, { ...input, quantity: 0, at: new Date(now.getTime() + 60_000) })).toBe("saved");
    expect(rows.get("m1:13510")!.quantity).toBe(0);
  });

  it("takes nothing for another item, a finished raid or a list that is off", async () => {
    expect(await offerSupply(store().db, { ...input, itemId: 19019, quantity: 1 })).toBe("item");
    expect(await offerSupply(store({ raid: null }).db, { ...input, quantity: 1 })).toBe("closed");
    expect(await offerSupply(store({ off: true }).db, { ...input, quantity: 1 })).toBe("off");
  });

  it("brings the game's offers to the member they belong to: the later click of two characters, never from the future", async () => {
    const at = (offset: number) => new Date(now.getTime() + offset);
    const answer = (character: string, quantity: number, offset: number, itemId = 13510) => ({ raidId: "r1", itemId, quantity, character, realm: "", at: at(offset) });
    const characters = [{ name: "Amy", realm: "Dreamscythe", memberId: "m1" }, { name: "Alt", realm: "Dreamscythe", memberId: "m1" }];
    const jobs = planSupplyAnswers([answer("Amy", 1, -60_000), answer("Alt", 3, 3_600_000), answer("Stranger", 9, 0), answer("Amy", 1, 0, 19019)], characters, now);
    expect(jobs).toEqual([{ raidId: "r1", memberId: "m1", itemId: 13510, quantity: 3, at: now.toISOString() }]);
    const { db, rows } = store();
    expect(await applySupplyAnswers(db, "g1", jobs)).toBe(1);
    expect(await applySupplyAnswers(db, "g1", jobs)).toBe(0);
    expect(rows.get("m1:13510")!.quantity).toBe(3);
  });

  it("reads them from the addon's saved file and passes the upload schema", () => {
    const saved = (rows: string) => `GuildedDB = { ["supplyAnswers"] = { ${rows} } }`;
    const snapshot = parseAddonExportText(saved(`["r1:13510"] = { ["qty"] = 2, ["at"] = ${seconds}, ["name"] = "Amy" }, ["r1:20452"] = { ["qty"] = 999, ["at"] = ${seconds}, ["name"] = "Amy" }, ["broken"] = 1`), "Dreamscythe") as { supplyAnswers?: unknown[] };
    expect(snapshot.supplyAnswers).toHaveLength(1);
    expect(addonSnapshotSchema.shape.supplyAnswers.parse(snapshot.supplyAnswers)[0]).toMatchObject({ raidId: "r1", itemId: 13510, quantity: 2, character: "Amy" });
    expect(addonSnapshotSchema.shape.supplyAnswers.parse(undefined)).toEqual([]);
  });
});

describe("the Supplies button on a raid post", () => {
  const ids = (rows: ReturnType<typeof signupButtons>) => rows.map(row => row.components.map(button => (button.toJSON() as { custom_id: string }).custom_id));
  it("is there unless officers turned it off, and never makes a row longer than five", () => {
    const all = signupExtrasOf({});
    expect(ids(signupButtons("r1", "PLANNED", "en", all)).flat()).toContain("raidsupply:r1:open");
    expect(ids(signupButtons("r1", "PLANNED", "en", signupExtrasOf({ raidSupplies: false }))).flat()).not.toContain("raidsupply:r1:open");
    const open = ids(signupButtons("r1", "PLANNED", "en", { ...all, lead: true }));
    expect(open.every(row => row.length <= 5)).toBe(true);
    expect(open.at(-1)).toEqual(["raidsupply:r1:open"]);
  });
  it("has its handler in main.ts", () => {
    expect(readFileSync("src/main.ts", "utf8")).toContain("handleRaidSupplies(interaction)");
  });
});
