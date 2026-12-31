/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord and the database */
import { describe, expect, it, vi } from "vitest";
import { addonLootSchema } from "../src/integrations/addon.js";
import { lootRulesAnswer } from "../src/services/answers.js";
import {
  coreLootChangedText, correctAward, plusOneCounts, plusOneSnapshot, plusOneText, raidLootLine, recruitLootLine, refreshCoreLoot, refreshGuildLoot, withLootLine
} from "../src/services/core-loot.js";
import { asLootMode, coreLootText, describeRules, effectiveRules, extraLootRules, LOOT_MODE_HELP, LOOT_MODE_HELP_FR, LOOT_MODE_LABEL, LOOT_MODE_LABEL_FR, LOOT_MODES, namesOnlyAMethod } from "../src/services/core-rules.js";
import { shownSchedule } from "../src/services/core-weekly-time.js";
import { lootRulesForAddon } from "../src/services/loot-rules-export.js";
import { OPEN_RAID_LOOT } from "../src/services/open-raid.js";
import { coreRosterLayout } from "../src/services/raid-core.js";
import { applyAddonLoot } from "../src/services/raid-import.js";
import { signupLayout } from "../src/services/signup-layout.js";

// One loot method per raid core (owner, 31 December 2026: the Pull Before Ready card showed "Butin: MS>OS +1", a typed text, and
// "Butin Priorité EPGP", the setting; changing one left the other).

const textOf = (payload: any): string => {
  const out: string[] = [];
  const walk = (node: any) => { if (!node || typeof node !== "object") return; if (typeof node.content === "string") out.push(node.content); for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else walk(value); };
  payload.components.forEach((component: any) => walk(component.toJSON()));
  return out.join("\n");
};
const pbr = { id: "c1", name: "Pull Before Ready", description: "Progression", lootRulesNote: "MS>OS +1", schedule: "mercredi 07h00", weeklySchedule: "mercredi 07h00",
  weeklyStartDate: "2027-01-04", weeklyTimezone: "America/Toronto", raidSize: 10, separatePool: true, members: [] };

describe("the core card shows one loot method", () => {
  it("drops a typed method and keeps the setting", () => {
    const fr = textOf(coreRosterLayout({ ...pbr, lootMode: "PRIORITY" }, { lang: "fr" }));
    expect(fr).toContain("**🎲 Butin** Priorité EPGP — prix fixes");
    expect(fr).not.toContain("MS>OS");
    expect(fr.match(/Butin/g)).toHaveLength(1);
  });
  it("shows MS > OS with +1 once picked, without the points it does not use", () => {
    const fr = textOf(coreRosterLayout({ ...pbr, lootMode: "MS_OS_PLUS1" }, { lang: "fr" }));
    expect(fr).toContain("**🎲 Butin** Jets MS > OS, +1");
    expect(fr).not.toContain("EPGP");
    expect(fr).not.toContain("Réserve propre");
    expect(textOf(coreRosterLayout({ ...pbr, lootMode: "MS_OS_PLUS1" }, { lang: "en" }))).toContain("**🎲 Loot** MS > OS rolls, +1");
  });
  it("keeps real extra rules, labelled as extra and under the method", () => {
    const en = textOf(coreRosterLayout({ ...pbr, lootMode: "PRIORITY", lootRulesNote: "Tier tokens go to raiders first" }, { lang: "en" }));
    expect(en).toContain("-# 📝 Extra loot rules: Tier tokens go to raiders first");
    expect(en.indexOf("🎲 Loot")).toBeLessThan(en.indexOf("Extra loot rules"));
  });
  it("follows the guild's default while the core has no method of its own", () => {
    expect(textOf(coreRosterLayout({ ...pbr, lootMode: null }, { lang: "en", guildLootMode: "COUNCIL" }))).toContain("**🎲 Loot** loot council");
  });
});

describe("a text that only names a method", () => {
  it.each(["MS>OS +1", "ms > os", "MS/OS+1", "EPGP", "EPGP priority (set prices)", "Priorité EPGP — prix fixes", "Loot council", "Conseil de butin", "Soft reserve", "Soft res", "GP bids", "Jets MS > OS, +1", "main spec > off spec rolls", "DKP"])("%s", (text) => {
    expect(namesOnlyAMethod(text)).toBe(true);
    expect(extraLootRules(text)).toBeNull();
  });
  it.each(["2 SR", "Tier to raiders first", "MS>OS, legendaries by council vote", "BoE items go to the guild bank", "Les tokens aux mains du core d'abord", "Main tank first"])("is not: %s", (text) => {
    expect(extraLootRules(text)).toBe(text);
  });
  it("has nothing to show for an empty note", () => { for (const note of [null, undefined, "", "  "]) expect(extraLootRules(note)).toBeNull(); });
});

describe("the method itself", () => {
  it("has a name and an explanation in both languages, and the open raids' id for MS > OS +1", () => {
    for (const mode of LOOT_MODES) for (const table of [LOOT_MODE_LABEL, LOOT_MODE_LABEL_FR, LOOT_MODE_HELP, LOOT_MODE_HELP_FR]) expect(table[mode]).toBeTruthy();
    expect(OPEN_RAID_LOOT).toContain("MS_OS_PLUS1");
    expect(asLootMode("MS_OS_PLUS1")).toBe("MS_OS_PLUS1");
    expect(coreLootText("fr", "RESERVE", 2)).toBe("Réservations souples (2 réserves/joueur)");
  });
  it("keeps the points and prices of the core", () => {
    const rules = effectiveRules({ lootMode: "EPGP" }, { lootMode: "MS_OS_PLUS1", separatePool: true, baseGp: 100, decayPercent: 0.1 });
    expect(rules).toMatchObject({ separatePool: true, baseGp: 100, decayPercent: 0.1 });
    expect(describeRules(rules, "PBR")).toContain("kept, not used for loot");
  });
});

describe("a raid's post", () => {
  const raid = { id: "r1", title: "Barrow Deeps", description: null, status: "PLANNED" as const, scheduledAt: new Date("2027-01-05T01:00:00Z"), tankLimit: 2, healerLimit: 2, dpsLimit: 6 };
  it("shows its core's method, whatever the raid row says", () => {
    expect(raidLootLine("fr", { open: false, lootMethod: null }, { lootMode: "MS_OS_PLUS1" })).toBe("Jets MS > OS, +1");
    expect(raidLootLine("en", { open: false, lootMethod: "GROUP_LOOT" }, { lootMode: null }, "PRIORITY")).toBe("EPGP priority (set prices)");
    const text = textOf(signupLayout({ lang: "en", raid, signups: [], core: { name: "PBR", members: [], loot: "MS > OS rolls, +1" }, openRaid: { open: false, loot: "Group loot", leader: null } }, []));
    expect(text).toContain("MS > OS rolls, +1");
    expect(text).not.toContain("Group loot");
  });
  it("an open raid keeps its own method, a plain raid shows none", () => {
    expect(raidLootLine("en", { open: true, lootMethod: "LOOT_COUNCIL" }, null, "EPGP")).toBe("Loot council");
    expect(raidLootLine("en", { open: false, lootMethod: null }, null, "EPGP")).toBeNull();
  });
});

describe("the recruiting post", () => {
  it("names the method, then the extra rules", () => {
    expect(recruitLootLine({ lootMode: "MS_OS_PLUS1", lootRulesNote: "MS>OS +1" }, null, "fr")).toBe("💰 **Butin :** Jets MS > OS, +1.");
    expect(recruitLootLine({ lootMode: null, lootRulesNote: "Tokens to\nraiders" }, "COUNCIL", "en")).toBe("💰 **Loot:** loot council. Tokens to raiders");
  });
  it("is corrected in place, and left alone when nothing changed", () => {
    const post = "⚔️ **PBR recrute !**\n\nBonjour\n💰 **Butin :** MS>OS +1\n\nFin";
    const line = recruitLootLine({ lootMode: "PRIORITY", lootRulesNote: null }, null, "fr");
    const next = withLootLine(post, line)!;
    expect(next).toBe("⚔️ **PBR recrute !**\n\nBonjour\n💰 **Butin :** Priorité EPGP — prix fixes.\n\nFin");
    expect(withLootLine(next, line)).toBeNull();
    expect(withLootLine("no such line", line)).toBeNull();
  });
});

describe("changing the method", () => {
  const world = (cores: any[]) => {
    const jobs: string[] = [];
    const db: any = {
      guildSettings: { findUnique: vi.fn(async () => ({ lootMode: "EPGP", language: "en" })) },
      raidCore: { findFirst: vi.fn(async ({ where }: any) => cores.find((core) => core.id === where.id) ?? null), findMany: vi.fn(async () => cores) },
      raid: { findMany: vi.fn(async ({ where }: any) => (where.coreId === "c1" ? [{ id: "r1" }, { id: "r2" }] : [])) },
      discordJob: { upsert: vi.fn(async ({ create }: any) => { jobs.push(create.key); return create; }) }
    };
    return { db, jobs };
  };
  it("queues the core's planned and running raids again", async () => {
    const { db, jobs } = world([{ id: "c1", name: "PBR", lootMode: "MS_OS_PLUS1", lootRulesNote: null, recruitPostChannelId: null, recruitPostMessageId: null }]);
    expect(await refreshCoreLoot(null, db, "g1", "c1")).toEqual({ card: false, raids: 2, recruitPost: "none" });
    expect(jobs).toEqual(["raid:r1", "raid:r2"]);
    expect(db.raid.findMany.mock.calls[0][0].where).toMatchObject({ guildId: "g1", coreId: "c1", isTest: false, status: { in: ["PLANNED", "ACTIVE"] } });
  });
  it("says what changed and what did not, in both languages", () => {
    const core = { name: "PBR", lootMode: "MS_OS_PLUS1" };
    const en = coreLootChangedText("en", core, "EPGP", { card: true, raids: 2, recruitPost: "updated" });
    expect(en).toContain("**PBR** now uses **MS > OS rolls, +1**");
    expect(en).toContain("its core card, its 2 upcoming raids, its recruiting post");
    expect(en).toContain("Not changed: the other cores, open raids");
    expect(coreLootChangedText("fr", core, "EPGP", { card: false, raids: 1, recruitPost: "failed" })).toMatch(/ses 1 raid à venir[\s\S]*Je n'ai pas pu modifier/);
  });
  it("the guild's default reaches the cores that follow it, and names the others", async () => {
    const { db, jobs } = world([{ id: "c1", name: "PBR", lootMode: null }, { id: "c2", name: "Alts", lootMode: "RESERVE", reservesPerPlayer: 2 }]);
    expect(await refreshGuildLoot(null, db, "g1")).toEqual({ followed: ["PBR"], own: ["Alts (soft reserves (2 reserves/player))"] });
    expect(jobs).toEqual(["raid:r1", "raid:r2"]);
  });
});

describe("the +1 count", () => {
  const award = (memberId: string, snapshot: unknown = null) => ({ memberId, pricingSnapshot: snapshot, member: { displayName: memberId } });
  it("counts main-spec wins of the raid only; off-spec never counts", async () => {
    const findMany = vi.fn(async () => [award("Ana", plusOneSnapshot("main", "discord")), award("Ana", plusOneSnapshot("offspec", "addon")), award("Bob", plusOneSnapshot("other", "discord")), award("Ana"), award("Cy")]);
    const rows = await plusOneCounts({ lootAward: { findMany } } as any, "g1", "r1");
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { guildId: "g1", raidId: "r1" } }));
    expect(rows.map((row) => [row.name, row.plus, row.offspec])).toEqual([["Ana", 2, 1], ["Cy", 1, 0], ["Bob", 0, 1]]);
    expect(plusOneText("en", "Barrow", rows)).toContain("• Ana: **+2** · 1 not counted (off-spec, bank)");
    expect(plusOneText("fr", "Barrow", [])).toContain("Personne n'a encore de +1");
  });
  it("reads the addon's main or off-spec mark, and ignores one it does not know", () => {
    const row = { ref: "a", character: "Ana", item: "Sword" };
    expect(addonLootSchema.parse({ ...row, response: "offspec" }).response).toBe("offspec");
    expect(addonLootSchema.parse({ ...row, response: "greed" }).response).toBeUndefined();
    expect(addonLootSchema.parse(row).response).toBeUndefined();
  });
});

describe("correcting an award", () => {
  const world = (award: any) => {
    const tx: any = {
      lootAward: { findFirst: vi.fn(async ({ where }: any) => (award && where.id === award.id && where.guildId === "g1" && where.amount === 0 ? award : null)), update: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
      addonHeldEntry: { upsert: vi.fn(async () => ({})) }
    };
    return { tx, db: { ...tx, $transaction: async (run: any) => run(tx) } as any };
  };
  const award = { id: "a1", itemName: "Sword", sourceRef: "qg-loot:9", member: { displayName: "Ana" } };
  it("takes an award recorded in game out for good: the next upload does not bring it back", async () => {
    const { tx, db } = world(award);
    expect(await correctAward(db, "g1", "a1", "remove", "u1")).toEqual({ item: "Sword", name: "Ana" });
    expect(tx.lootAward.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
    expect(tx.addonHeldEntry.upsert.mock.calls[0][0]).toMatchObject({ where: { guildId_kind_sourceRef: { guildId: "g1", kind: "LOOT", sourceRef: "qg-loot:9" } }, create: { dismissedBy: "u1", dismissedAt: expect.any(Date) } });
  });
  it("one from Discord is just removed, and a +1 can be dropped or added without removing the item", async () => {
    const { tx, db } = world({ ...award, sourceRef: null });
    await correctAward(db, "g1", "a1", "remove", "u1");
    expect(tx.addonHeldEntry.upsert).not.toHaveBeenCalled();
    await correctAward(db, "g1", "a1", "uncount", "u1");
    expect(tx.lootAward.update.mock.calls[0][0].data.pricingSnapshot.response).toBe("other");
    await correctAward(db, "g1", "a1", "count", "u1");
    expect(tx.lootAward.update.mock.calls[1][0].data.pricingSnapshot.response).toBe("main");
    expect(tx.lootAward.delete).toHaveBeenCalledTimes(1);
  });
  it("never touches another server's award", async () => {
    const { tx, db } = world(award);
    expect(await correctAward(db, "g2", "a1", "remove", "u1")).toBeNull();
    expect(tx.lootAward.delete).not.toHaveBeenCalled();
  });
  it("an award voided in game leaves the history, and is not stored when it was not there yet", async () => {
    const tx: any = { lootAward: { findMany: vi.fn(async () => []), deleteMany: vi.fn(async () => ({ count: 1 })), create: vi.fn() } };
    const out = await applyAddonLoot(tx, "g1", [{ ref: "qg-loot:9", character: "Ana", realm: "", item: "Sword", gp: 0, voided: true } as any], [], new Map(), "u1");
    expect(tx.lootAward.deleteMany).toHaveBeenCalledWith({ where: { guildId: "g1", amount: 0, sourceRef: { in: ["qg-loot:9"] } } });
    expect(tx.lootAward.create).not.toHaveBeenCalled();
    expect(out).toMatchObject({ recorded: 0, unmatched: [] });
  });
});

describe("the addon's rules", () => {
  it("keeps a mode older addons know, and adds the real method", async () => {
    const db: any = {
      guildSettings: { findUnique: async () => ({ lootMode: "MS_OS_PLUS1" }) }, coreItemValue: { findMany: async () => [] },
      raidCore: { findMany: async () => [{ id: "c1", name: "PBR", lootMode: "MS_OS_PLUS1", separatePool: true, members: [] }, { id: "c2", name: "Alts", lootMode: "RESERVE", members: [] }] }
    };
    const out = await lootRulesForAddon(db, "g1", async () => []);
    expect(out).toMatchObject({ default: "COUNCIL", defaultMethod: "MS_OS_PLUS1", cores: [{ mode: "COUNCIL", method: "MS_OS_PLUS1" }, { mode: "RESERVE" }] });
    expect(out.cores[1]).not.toHaveProperty("method");
  });
});

describe("the bot's answer about loot rules", () => {
  const settings = { lootMode: "EPGP", baseGp: 0, epgpDecayPercent: 0, epgpDecayIntervalHours: 0 };
  it("lists the cores' own methods and never names a private core", () => {
    const answer = lootRulesAnswer(settings, "en", [{ name: "Open", lootMode: "MS_OS_PLUS1", membersOnly: false }, { name: "Secret", lootMode: "RESERVE", membersOnly: true }])!;
    expect(answer).toContain("**Open** — MS > OS rolls, +1");
    expect(answer).not.toContain("Secret");
    expect(answer).not.toContain("EPGP");
  });
  it("explains MS > OS +1 when it is the guild's method", () => { expect(lootRulesAnswer({ ...settings, lootMode: "MS_OS_PLUS1" }, "fr")).toContain("Jets MS > OS, +1"); });
});

describe("the schedule line", () => {
  it("speaks the server's language when the schedule is the saved automatic one", () => {
    expect(shownSchedule(pbr, "fr")).toBe("mercredi 07h00");
    expect(shownSchedule(pbr, "en")).toBe("Wednesday 07:00");
    expect(shownSchedule({ schedule: "lundi 20h00; jeudi 20h00", weeklySchedule: "lundi 20h00; jeudi 20h00" }, "en")).toBe("Monday 20:00; Thursday 20:00");
  });
  it("leaves an officer's own words alone", () => {
    expect(shownSchedule({ schedule: "Mon/Thu 8-11pm", weeklySchedule: "lundi 20h00" }, "en")).toBe("Mon/Thu 8-11pm");
    expect(shownSchedule({ schedule: " " }, "en")).toBeNull();
  });
});
