import { describe, expect, it } from "vitest";
import { withTransactionMock } from "./helpers/transaction.js";
import { classSpecs, findClassSpec, fittingCoreSpec, specRaidRole } from "../src/services/core-spec.js";
import { coreRosterEmbed, coreRosterLayout, createRaidCoreService } from "../src/services/raid-core.js";
import { createRaidService } from "../src/services/raid.js";
import { playerChange } from "../src/commands/core-players.js";
import { specDisplayName } from "../src/wow-specializations.js";
import { SPEC_ROLE_EMOJI, specRole } from "../src/services/dps-kind.js";

// Officers and raid leaders decide who plays what in a core (owner, 21 December 2026): role, main
// roster or bench, and the spec the player brings, which wins over the spec the addon reports.

type Spot = { id: string; coreId: string; memberId: string; role: string; bench: boolean; trial: boolean; spec: string | null; characterId: string | null;
  member: { displayName: string }; character: { id: string; name: string; className: string; spec: string | null; realm: string } | null; backups: never[] };

function fakeCore(spots: Spot[]) {
  return {
    spots,
    raidCore: { findFirst: async () => ({ id: "c1", guildId: "g", name: "Tuesday MC", members: spots }) },
    raidCoreMember: {
      update: async ({ where, data }: { where: { id: string }; data: Partial<Spot> }) => Object.assign(spots.find((spot) => spot.id === where.id)!, data)
    }
  };
}
const spot = (over: Partial<Spot> = {}): Spot => ({
  id: "s1", coreId: "c1", memberId: "m1", role: "DPS", bench: false, trial: false, spec: null, characterId: "ch1",
  member: { displayName: "Kevin" }, character: { id: "ch1", name: "Thrall", className: "Warrior", spec: "Fury", realm: "Forever" }, backups: [], ...over
});

describe("core specs", () => {
  it("lists a class's Forever specs and the role each plays", () => {
    expect(classSpecs("Rogue").map((spec) => spec.name)).toEqual(["Assassination", "Combat", "Subtlety"]);
    // One Feral tree on Forever: a bear (tank) pick and a cat (damage) pick, so a Druid has 4 picks (owner, 22 December 2026).
    expect(classSpecs("Druid").map((spec) => spec.name)).toEqual(["Guardian", "Restoration", "Balance", "Feral"]);
    expect(classSpecs("Druid").map((spec) => specDisplayName(spec, "fr", true))).toEqual(["Farouche (ours)", "Restauration", "Équilibre", "Farouche (félin)"]);
    expect(classSpecs("Druid").map((spec) => SPEC_ROLE_EMOJI[specRole(spec)])).toEqual(["🛡️", "💚", "🏹", "⚔️"]);
    expect(fittingCoreSpec("Druid", "Guardian", "TANK")).toBe("Guardian");
    expect(fittingCoreSpec("Druid", "Feral", "TANK")).toBeNull();
    expect(specDisplayName(findClassSpec("Druid", "Feral")!, "en")).toBe("Feral");
    expect(specRaidRole(findClassSpec("Warrior", "prot")!)).toBe("TANK");
    expect(specRaidRole(findClassSpec("Priest", "Sacré")!)).toBe("HEALER");
    expect(findClassSpec("Mage", "Holy")).toBeNull();
    expect(fittingCoreSpec("Warrior", "Protection", "DPS")).toBeNull();
    expect(fittingCoreSpec("Warrior", "Arms", "DPS")).toBe("Arms");
  });
});

describe("an officer sets a core player's role, place and spec", () => {
  it("a tank spec makes them a tank, and a role change drops a spec that no longer fits", async () => {
    const database = fakeCore([spot()]);
    const service = createRaidCoreService(database as never);
    const set = await service.setSpot("g", "c1", "m1", { spec: "Protection" });
    expect(database.spots[0]).toMatchObject({ role: "TANK", spec: "Protection" });
    expect(set.roleChanged).toBe(true);
    const moved = await service.setSpot("g", "c1", "m1", { role: "DPS" });
    expect(database.spots[0]).toMatchObject({ role: "DPS", spec: null });
    expect(moved.specCleared).toBe(true);
    await service.setSpot("g", "c1", "m1", { spec: "Arms" });
    expect(database.spots[0]).toMatchObject({ role: "DPS", spec: "Arms" });
    await service.setSpot("g", "c1", "m1", { spec: null });
    expect(database.spots[0]?.spec).toBeNull();
  });
  it("moves a player to the bench or back, which ends a trial", async () => {
    const database = fakeCore([spot({ trial: true })]);
    const service = createRaidCoreService(database as never);
    await service.setSpot("g", "c1", "m1", { bench: true });
    expect(database.spots[0]).toMatchObject({ bench: true, trial: false });
    await service.setSpot("g", "c1", "m1", { bench: false });
    expect(database.spots[0]?.bench).toBe(false);
  });
  it("refuses a spec of another class, or with no character to know the class", async () => {
    const service = createRaidCoreService(fakeCore([spot(), spot({ id: "s2", memberId: "m2", characterId: null, character: null })]) as never);
    await expect(service.setSpot("g", "c1", "m1", { spec: "Fire" })).rejects.toThrow(/not a Warrior spec/);
    await expect(service.setSpot("g", "c1", "m2", { spec: "Fire" })).rejects.toThrow(/character they bring/);
    await expect(service.setSpot("g", "c1", "m3", { role: "TANK" })).rejects.toThrow(/not in Tuesday MC/);
  });
  it("a Druid in a tank spot can be set to Feral (bear) and stays a tank", async () => {
    const database = fakeCore([spot({ role: "TANK", character: { id: "ch1", name: "Hulke", className: "Druid", spec: null, realm: "Forever" } })]);
    const service = createRaidCoreService(database as never);
    const set = await service.setSpot("g", "c1", "m1", { spec: "Guardian" });
    expect(database.spots[0]).toMatchObject({ role: "TANK", spec: "Guardian" });
    expect(set.roleChanged).toBe(false);
    await service.setSpot("g", "c1", "m1", { spec: "Feral" });
    expect(database.spots[0]).toMatchObject({ role: "DPS", spec: "Feral" });
  });
  it("reads the editor's menus as changes for the picked player only", () => {
    expect(playerChange("corepl:role:m1", "HEALER", "m1")).toEqual({ role: "HEALER" });
    expect(playerChange("corepl:place:m1", "bench", "m1")).toEqual({ bench: true });
    expect(playerChange("corepl:place:m1", "trial", "m1")).toEqual({});
    expect(playerChange("corepl:spec:m1", "__own__", "m1")).toEqual({ spec: null });
    expect(playerChange("corepl:spec:m1", "Arms", "m1")).toEqual({ spec: "Arms" });
    expect(playerChange("corepl:role:m1", "HEALER", "m2")).toBeNull();
    expect(playerChange("corepl:role:m1", "HEALER", null)).toBeNull();
  });
});

describe("the roster shows the officer's spec", () => {
  const members = [
    { role: "DPS" as const, bench: false, spec: "Balance", member: { displayName: "Kevin" }, character: { name: "Moonie", className: "Druid", spec: "Feral" } },
    { role: "DPS" as const, bench: false, spec: null, member: { displayName: "Amy" }, character: { name: "Stabby", className: "Rogue", spec: "Combat" } }
  ];
  it("counts melee and ranged from it", () => {
    const embed = coreRosterEmbed({ name: "X", description: null, members }).toJSON();
    expect(embed.fields?.find((field) => field.name.startsWith("⚔️"))?.name).toContain("1 melee · 1 ranged");
    const layout = JSON.stringify(coreRosterLayout({ id: "c1", name: "X", description: null, members }, { lang: "en" }).components[0]!.toJSON());
    expect(layout).toContain("1 melee · 1 ranged");
  });
});

describe("a core raid sign-up starts with the officer's spec", () => {
  function fakeRaidDb(coreSpot: { role: string; spec: string | null; characterId: string | null; character: { className: string } | null }) {
    const signups: Record<string, unknown>[] = [];
    const raid = { id: "r1", guildId: "g", status: "PLANNED", coreId: "c1", tankLimit: null, healerLimit: null, dpsLimit: null };
    return {
      signups,
      raid: { findFirst: async () => raid, findUnique: async () => raid },
      raidCoreMember: { findMany: async () => [{ memberId: "m1" }], findFirst: async () => coreSpot },
      raidSignup: {
        findUnique: async () => signups[0] ? { ...signups[0] } : null,
        count: async () => 0,
        findMany: async () => [],
        upsert: async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
          if (signups[0]) return Object.assign(signups[0], update);
          const row = { id: "s1", signedUpAt: new Date(), member: { discordUserId: "d1", displayName: "Kevin" }, ...create };
          signups.push(row);
          return row;
        }
      }
    };
  }
  it("when the role is the one the officer set", async () => {
    const database = fakeRaidDb({ role: "DPS", spec: "Arms", characterId: "ch1", character: { className: "Warrior" } });
    await createRaidService(withTransactionMock(database as never)).signup("r1", "g", "m1", "DPS");
    expect(database.signups[0]?.["spec"]).toBe("Arms");
  });
  it("not for another role", async () => {
    const database = fakeRaidDb({ role: "DPS", spec: "Arms", characterId: "ch1", character: { className: "Warrior" } });
    await createRaidService(withTransactionMock(database as never)).signup("r1", "g", "m1", "TANK");
    expect(database.signups[0]?.["spec"] ?? null).toBeNull();
  });
});
