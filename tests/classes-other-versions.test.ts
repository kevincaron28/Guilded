import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ guild: { findUnique: vi.fn(), findMany: vi.fn() } }));
vi.mock("../src/database.js", () => ({ prisma: db }));
import { onServerClassesChanged, pickedClass, serverClasses, serverClassesChanged, withClassChoices } from "../src/commands/edition-choices.js";
import { commands } from "../src/commands/index.js";
import { offeredSlots } from "../src/commands/selfrole-menu.js";
import { FOREVER_CLASSES } from "../src/wow-data.js";
import { canonicalSpecialization, specDisplayName } from "../src/wow-specializations.js";
import { classSpecs, findClassSpec } from "../src/services/core-spec.js";
import { specsForRole } from "../src/services/dps-kind.js";
import { withEdition } from "../src/services/edition-context.js";
import { editionClass, editionSpecs } from "../src/services/edition-facts.js";
import { applyFormFor, submitApplication } from "../src/services/mobile-applications.js";
import { specSuggestions } from "../src/services/option-suggestions.js";
import { normalizeClass } from "../src/services/pug-requests.js";
import { rolesForClass } from "../src/services/raid-signup-extras.js";
import { createRaidService } from "../src/services/raid.js";
import { parseClasses, readFilters } from "../src/services/recruitment.js";
import { teamComposition } from "../src/services/team-composition.js";

// AN3: the class lists of a guild that plays another WoW version (docs/plans/OTHER_WOW_VERSIONS.md): Mists Classic adds Death Knight
// and Monk, Retail also Demon Hunter and Evoker. WoW Forever keeps its nine everywhere.

const names = (rows: { name: string }[]) => rows.map((row) => row.name);

describe("classes and specs of each version", () => {
  it("accepts a class only where it exists, in any spelling", () => {
    expect([editionClass("death knight", "forever"), editionClass(" death KNIGHT ", "classic-mists"), editionClass("Evoker", "classic-mists"), editionClass("evoker", "retail"), editionClass("", "retail")])
      .toEqual([null, "Death Knight", null, "Evoker", null]);
    expect([normalizeClass("Monk"), normalizeClass("monk", "classic-mists")]).toEqual([null, "Monk"]);
  });
  it("suggests the rogue tree of the version", () => {
    expect(editionSpecs("forever")["Rogue"]).toContain("Combat");
    expect(editionSpecs("classic-mists")["Rogue"]).not.toContain("Outlaw");
    expect(editionSpecs("retail")["Rogue"]).not.toContain("Combat");
    expect(Object.keys(editionSpecs("retail"))).toHaveLength(13);
    expect(specSuggestions("Rogue", "", "retail").map((row) => row.name)).toContain("Outlaw");
    expect(specSuggestions("Rogue", "").map((row) => row.name)).not.toContain("Outlaw");
  });
  it("offers the raid specs and roles of the newer classes", () => {
    expect(names(specsForRole("Rogue", "DPS", "retail"))).toContain("Outlaw");
    expect(names(specsForRole("Rogue", "DPS", "retail"))).not.toContain("Combat");
    expect(names(specsForRole("Rogue", "DPS"))).toContain("Combat");
    expect(names(specsForRole("Monk", "TANK", "classic-mists"))).toEqual(["Brewmaster"]);
    expect(rolesForClass("Death Knight")).toEqual(["TANK", "DPS"]);
    expect(rolesForClass("Monk")).toEqual(["TANK", "HEALER", "DPS"]);
    expect(rolesForClass("Demon Hunter")).toEqual(["TANK", "DPS"]);
    expect(rolesForClass("Evoker")).toEqual(["HEALER", "DPS"]);
    expect(withEdition("retail", () => findClassSpec("Rogue", "Outlaw")?.name)).toBe("Outlaw");
    expect(findClassSpec("Rogue", "Outlaw")).toBeNull();
    expect(withEdition("retail", () => names(classSpecs("Evoker")))).toContain("Augmentation");
  });
  it("calls the bear Guardian where the game does", () => {
    const bear = canonicalSpecialization("Druid", "Guardian")!;
    expect([specDisplayName(bear, "en"), specDisplayName(bear, "en", true, "retail"), specDisplayName(bear, "fr", true, "classic-mists")]).toEqual(["Feral (bear)", "Guardian", bear.french]);
  });
});

describe("class lists in Discord commands", () => {
  const json = commands.map((command) => command.toJSON());
  type Option = { name: string; choices?: { value: unknown }[]; options?: Option[] };
  const lists = (options: Option[] = []): unknown[][] => options.flatMap((o) => [...(o.name === "class" && o.choices ? [o.choices.map((c) => c.value)] : []), ...lists(o.options)]);
  const all = (body: unknown[]) => body.flatMap((command) => lists((command as Option).options));

  it("gives a server the classes of every version its guilds play", async () => {
    const server = async (...editions: string[]) => { db.guild.findMany.mockResolvedValueOnce(editions.map((gameEdition) => ({ gameEdition }))); return serverClasses(db as never, "1"); };
    expect(await server("forever", "classic-tbc")).toEqual([...FOREVER_CLASSES]);
    expect(await server()).toEqual([...FOREVER_CLASSES]);
    expect(await server("forever", "classic-mists")).toEqual(expect.arrayContaining(["Death Knight", "Monk"]));
    expect(await server("forever", "retail")).toHaveLength(13);
    db.guild.findMany.mockRejectedValueOnce(new Error("down"));
    expect(await serverClasses(db as never, "1")).toEqual([...FOREVER_CLASSES]);
  });
  it("swaps only the class lists, and nothing on a WoW Forever server", () => {
    expect(withClassChoices(json, FOREVER_CLASSES)).toEqual(json);
    const before = JSON.stringify(json), classes = [...FOREVER_CLASSES, "Death Knight", "Monk"], changed = withClassChoices(json, classes);
    expect(all(json).length).toBeGreaterThan(1);
    expect(all(changed)).toHaveLength(all(json).length);
    for (const list of all(changed)) expect(list).toEqual(classes);
    expect(JSON.stringify(json)).toBe(before);
    expect(JSON.stringify(withClassChoices(changed, FOREVER_CLASSES))).toBe(JSON.stringify(changed));
  });
  it("refuses a class the guild's version does not have, naming the ones it has", () => {
    expect(pickedClass("Monk", "classic-mists")).toBe("Monk");
    expect(() => pickedClass("Monk", "forever")).toThrow(/WoW Forever has no Monk\. Pick one of: .*Warrior/);
  });
  it("asks for the server's lists again after a guild is added", async () => {
    await expect(serverClassesChanged("7")).resolves.toBeUndefined();
    const listener = vi.fn(async () => undefined);
    onServerClassesChanged(listener);
    await serverClassesChanged("7");
    expect(listener).toHaveBeenCalledWith("7");
  });
  it("offers the version's class roles, and a posted panel keeps its own", () => {
    const classes = (slots: { kind: string; en: string }[]) => slots.filter((slot) => slot.kind === "class").map((slot) => slot.en);
    expect(classes(offeredSlots())).toHaveLength(9);
    expect(classes(withEdition("classic-mists", () => offeredSlots()))).toHaveLength(11);
    expect(classes(withEdition("retail", () => offeredSlots()))).toHaveLength(13);
    expect(classes(offeredSlots(new Map([["evoker", "1"]])))).toHaveLength(13);
    expect(classes(offeredSlots(new Map([["monk", "1"]])))).toHaveLength(11);
    expect(offeredSlots(new Map([["evoker", "1"]])).length).toBeLessThanOrEqual(25);
  });
});

describe("sign-ups, applications and recruitment", () => {
  it("saves a Death Knight's raid sign-up only in a guild that has them", async () => {
    const attempt = (gameEdition: string) => {
      const signup = { id: "s", role: "DPS", status: "SIGNED_UP", spec: null, member: { id: "m", signupClass: null, characters: [] }, character: null };
      const database = {
        guild: { findUnique: vi.fn(async () => ({ gameEdition })) },
        raid: { findFirst: vi.fn(async () => null), findUnique: vi.fn(async () => null) }, raidSignup: { findUnique: vi.fn(async () => signup) }
      };
      return createRaidService({ ...database, $transaction: async (work: (tx: unknown) => unknown) => work(database) } as never).setSignupClass("r", "g", "m", "Death Knight").then(() => "ok", (error: Error) => error.message);
    };
    expect(await attempt("forever")).toBe("Unknown class.");
    expect(await attempt("classic-mists")).not.toBe("Unknown class.");
  });
  it("the phone's application follows the guild", async () => {
    const guild = { id: "g1", discordId: "123456", name: "Quebec Gold", isTestServer: false };
    const database = (gameEdition: string) => ({
      guild: { findMany: vi.fn(async () => [guild]), findFirst: vi.fn(async () => guild), findUnique: vi.fn(async () => ({ gameEdition })) },
      recruitmentListing: { findMany: vi.fn(async () => [{ coreId: null, classes: [], roles: ["DPS"], note: "", core: null }]) },
      member: { findFirst: vi.fn(async () => ({ id: "m1" })) },
      application: { count: vi.fn(async () => 0), create: vi.fn(async ({ data }: { data: object }) => ({ id: "a", coreId: null, ...data })), findMany: vi.fn(async () => []) },
      raidCore: { findFirst: vi.fn(async () => null) }, guildSettings: { findUnique: vi.fn(async () => null) }
    });
    const send = (edition: string, className: string) => submitApplication(database(edition) as never, "user", { guildDiscordId: "123456", character: "Mira", answers: { className, spec: "Frost", experience: "Cleared MC", availability: "Wed 8pm", role: "DPS" } });
    expect((await applyFormFor(database("retail") as never, "user", { guildDiscordId: "123456" }))).toMatchObject({ classes: expect.arrayContaining(["Evoker", "Demon Hunter"]) });
    expect(await send("classic-mists", "death knight")).toMatchObject({ status: "ok", created: { className: "Death Knight" } });
    expect(await send("classic-mists", "Evoker")).toEqual({ status: "invalid" });
    expect(await send("forever", "Death Knight")).toEqual({ status: "invalid" });
  });
  it("reads the newer classes in recruitment lists, in English and French", () => {
    expect(parseClasses("moine, death knight", "classic-mists")).toEqual(expect.arrayContaining(["Monk", "Death Knight"]));
    expect(() => parseClasses("Monk")).toThrow();
    expect(readFilters(new URLSearchParams("class=Evoker"), "retail")).toMatchObject({ className: "Evoker" });
    expect(readFilters(new URLSearchParams("class=Evoker"))).not.toMatchObject({ className: "Evoker" });
  });
  it("counts a Monk in a Mists team", () => {
    const core = { truncated: false, members: [{ bench: false, assigned: true, characterId: "c", name: "Mira", className: "Monk" }] } as never;
    expect(teamComposition(core, "classic-mists")).toMatchObject({ classes: [["MONK", ["Mira"]]], unknown: 0 });
    expect(teamComposition(core, "forever")).toMatchObject({ classes: [], unknown: 1 });
  });
});
