import { describe, expect, it } from "vitest";
import { anywhereCommand, ANYWHERE_COMMAND } from "../src/commands/anywhere.js";
import { commands } from "../src/commands/index.js";
import { loadAnywhere, profileCard, runsCard, visibleOf, type AnywhereCharacter, type AnywhereData, type AnywhereRun } from "../src/services/anywhere.js";

type Json = { name: string; description: string; integration_types?: number[]; contexts?: number[]; options?: { name: string; description: string; options?: { name: string; description: string; required?: boolean }[] }[] };

const character = (over: Partial<AnywhereCharacter> = {}): AnywhereCharacter => ({
  name: "Kev", realm: "Quebec", level: 40, className: "Mage", race: "Gnome", isMain: true, serverName: "Quebec Gold", boardHidden: false, ...over
});
const run = (over: Partial<AnywhereRun> = {}): AnywhereRun => ({
  runRef: "QG-1", dungeonName: "The Deadmines", instanceId: 36, difficultyId: 1, state: "COMPLETED", durationSec: 1500,
  endedAt: new Date("2026-12-10T20:00:00Z"), character: "Kev", deaths: 0, publicOk: true, ...over
});
const person = { name: "Kevin" };
const options = (share: boolean) => ({ share, lang: "en" as const, footer: "Guilded" });

describe("/guilded (10.1, user-installable)", () => {
  it("is installed to a person's account and works in servers, the bot's DMs and group DMs", () => {
    const json = anywhereCommand.toJSON() as unknown as Json;
    expect(json.name).toBe(ANYWHERE_COMMAND);
    expect(json.integration_types).toEqual([1]);
    expect(json.contexts).toEqual([0, 1, 2]);
    expect(json.options?.map((option) => option.name)).toEqual(["profile", "runs"]);
    for (const sub of json.options ?? []) {
      expect(sub.description.length).toBeLessThanOrEqual(100);
      expect(sub.options?.map((option) => [option.name, option.required ?? false])).toEqual([["share", false]]);
    }
  });

  it("is not one more command in every server", () => {
    expect(commands.map((command) => command.name)).not.toContain(ANYWHERE_COMMAND);
  });
});

describe("what a shared card may show", () => {
  const data: AnywhereData = {
    hidden: false,
    characters: [character(), character({ name: "Alt", isMain: false, boardHidden: true })],
    runs: [run(), run({ runRef: "QG-2", publicOk: false })]
  };

  it("shows everything privately, with server names", () => {
    const card = profileCard(person, data, options(false));
    expect(card.rows?.map((row) => row.name)).toEqual(["Kev", "Alt"]);
    expect(card.rows?.[0]?.sub).toContain("Quebec Gold");
    expect(card.stats.find((stat) => stat.label === "Dungeons cleared")?.value).toBe("2");
  });

  it("shares only public runs, no server names and no board-hidden character", () => {
    const card = profileCard(person, data, options(true));
    expect(card.rows?.map((row) => row.name)).toEqual(["Kev"]);
    expect(card.rows?.[0]?.sub).not.toContain("Quebec Gold");
    expect(card.stats.find((stat) => stat.label === "Dungeons cleared")?.value).toBe("1");
    expect(runsCard(person, data, options(true)).rows).toHaveLength(1);
  });

  it("shares no run of a board-hidden character", () => {
    const withHidden: AnywhereData = { ...data, runs: [run(), run({ runRef: "QG-3", character: "Alt", boardHidden: true })] };
    expect(runsCard(person, withHidden, options(true)).rows?.map((row) => row.sub)).toEqual(["Kev · 2026-12-10"]);
    expect(runsCard(person, withHidden, options(false)).rows).toHaveLength(2);
  });

  it("shares nothing while Hide my profile is on", () => {
    expect(visibleOf({ ...data, hidden: true }, true)).toEqual({ characters: [], runs: [] });
    expect(visibleOf({ ...data, hidden: true }, false).runs).toHaveLength(2);
  });

  it("never names another party member on a run row", () => {
    const rows = runsCard(person, { ...data, runs: [run({ character: "Kev" })] }, options(false)).rows ?? [];
    expect(rows[0]?.sub).toBe("Kev · 2026-12-10");
    expect(rows[0]?.right).toBe("25:00");
  });
});

describe("loadAnywhere", () => {
  const since = new Date("2026-12-01T00:00:00Z");
  const db = {
    publicProfileHidden: { findUnique: async () => null },
    member: { findMany: async () => [
      { id: "m1", guildId: "g1", guild: { name: "Public", isTestServer: false, settings: { publicDungeonRuns: true, publicDungeonRunsSince: since } } },
      { id: "m2", guildId: "g2", guild: { name: "Private", isTestServer: false, settings: { publicDungeonRuns: false, publicDungeonRunsSince: null } } }
    ] },
    character: { findMany: async () => [
      { name: "Kev", displayName: "Kev Caron", realm: "Quebec", level: 40, className: "Mage", race: "Gnome", isMain: true, memberId: "m1" },
      { name: "Kev", displayName: null, realm: "Quebec", level: 40, className: "Mage", race: "Gnome", isMain: true, memberId: "m2" }
    ] },
    publicBoardHide: { findMany: async () => [] },
    dungeonRun: { findMany: async () => [
      { runRef: "A", guildId: "g1", dungeonName: "The Deadmines", instanceId: 36, difficultyId: 1, state: "COMPLETED", durationSec: 900, startedAt: new Date("2026-12-05T00:00:00Z"), endedAt: new Date("2026-12-05T00:15:00Z"), players: [{ character: "Kev", deaths: 0 }] },
      { runRef: "B", guildId: "g1", dungeonName: "The Deadmines", instanceId: 36, difficultyId: 1, state: "COMPLETED", durationSec: 900, startedAt: new Date("2026-11-20T00:00:00Z"), endedAt: new Date("2026-11-20T00:15:00Z"), players: [{ character: "Kev", deaths: 1 }] },
      { runRef: "C", guildId: "g2", dungeonName: "Wailing Caverns", instanceId: 43, difficultyId: 1, state: "COMPLETED", durationSec: 1200, startedAt: new Date("2026-12-06T00:00:00Z"), endedAt: new Date("2026-12-06T00:20:00Z"), players: [{ character: "Kev", deaths: 0 }] },
      { runRef: "C", guildId: "g1", dungeonName: "Wailing Caverns", instanceId: 43, difficultyId: 1, state: "COMPLETED", durationSec: 1200, startedAt: new Date("2026-12-06T00:00:00Z"), endedAt: new Date("2026-12-06T00:20:00Z"), players: [{ character: "Kev", deaths: 0 }] }
    ] }
  };

  it("joins every server, counts a shared run once and marks only the publicly shared window", async () => {
    const data = await loadAnywhere(db as never, "u1");
    expect(data.characters).toHaveLength(1);
    expect(data.characters[0]?.name).toBe("Kev Caron");
    expect(data.runs.map((row) => [row.runRef, row.publicOk])).toEqual([["A", true], ["B", false], ["C", true]]);
  });

  it("names the wing of a run on a map with several", async () => {
    const spire = { runRef: "S", guildId: "g1", dungeonName: "Blackrock Spire", instanceId: 229, difficultyId: 0, state: "COMPLETED", durationSec: 2016, startedAt: new Date("2026-12-28T20:13:00Z"),
      endedAt: new Date("2026-12-28T20:47:00Z"), players: [{ character: "Kev", deaths: 0 }], competitionData: { encounters: [{ id: 275, name: "Overlord Wyrmthalak", success: true }] } };
    const data = await loadAnywhere({ ...db, dungeonRun: { findMany: async () => [spire] } } as never, "u1");
    expect(data.runs.map((row) => row.dungeonName)).toEqual(["Lower Blackrock Spire"]);
  });

  it("marks runs of a character an officer took off the public pages, looked up by the run's name", async () => {
    let asked: string[] = [];
    const data = await loadAnywhere({ ...db, publicBoardHide: { findMany: async ({ where }: { where: { nameKey: { in: string[] } } }) => {
      asked = where.nameKey.in;
      return [{ nameKey: "kev", realmKey: "" }];
    } } } as never, "u1");
    expect(asked).toContain("kev");
    expect(asked).toContain("kev caron");
    expect(data.characters[0]?.boardHidden).toBe(true);
    expect(data.runs.every((row) => row.boardHidden)).toBe(true);
    expect(visibleOf(data, true).runs).toEqual([]);
  });
});
