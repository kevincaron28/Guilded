import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readAddonExport } from "../companion/lua-export.mjs";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { guessRaidRole } from "../src/services/dps-kind.js";
import { rememberedRole } from "../src/services/calendar-sync.js";
import { planSignupAnswers } from "../src/services/signup-answers.js";

// (11 Dec 2026) Sign-ups made in game get a role: picked on the addon's panel, guessed by the addon, or guessed by the bot for a
// game calendar answer (no addon), and a guessed role is marked until the player picks one.

describe("the role of a player who picked none", () => {
  it("is certain for damage-only classes, else the recorded spec's role, marked as a guess", () => {
    expect(guessRaidRole("Rogue", null)).toEqual({ role: "DPS", guessed: false });
    expect(guessRaidRole("Priest", "Holy")).toEqual({ role: "HEALER", guessed: true });
    expect(guessRaidRole("Warrior", "Protection")).toEqual({ role: "TANK", guessed: true });
    expect(guessRaidRole("Shaman", "Elemental")).toEqual({ role: "DPS", guessed: true });
    expect(guessRaidRole("Druid", null)).toEqual({ role: "DPS", guessed: true });
  });

  it("takes the role the player last picked themselves before any guess", async () => {
    const database = {
      raidSignup: { findFirst: vi.fn(async () => ({ role: "HEALER" })) },
      character: { findUnique: vi.fn(async () => ({ className: "Warrior", spec: "Protection" })) }
    };
    expect(await rememberedRole(database as never, "m1", "c1")).toEqual({ role: "HEALER", guessed: false });
    expect(database.raidSignup.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId: "m1", roleGuessed: false, OR: [{ characterId: "c1" }, { characterId: null }] } }));
    database.raidSignup.findFirst.mockResolvedValueOnce(null as never);
    expect(await rememberedRole(database as never, "m1", "c1")).toEqual({ role: "TANK", guessed: true });
    expect(await rememberedRole({} as never, "m1")).toEqual({ role: "DPS", guessed: true });
  });
});

describe("the addon's sign-up panel answers", () => {
  it("carry the answering character, melee or ranged for DPS, and a guessed role", () => {
    const answers = parseAddonSnapshot({ source: "t", exportedAt: "2026-12-11T00:00:00Z", signupAnswers: [
      { raidId: "r1", character: "Kev", realm: "Forever", status: "ACCEPTED", role: "DPS", kind: "R", roleGuessed: true, at: "2026-12-11T00:00:00Z" },
      { raidId: "r2", character: "Kev", realm: "Forever", status: "ACCEPTED", role: "TANK", kind: "M", at: "2026-12-11T00:00:00Z" }
    ] }).signupAnswers;
    expect(planSignupAnswers(answers, [{ id: "c1", name: "Kev", realm: "Forever", memberId: "m1" }])).toEqual([
      { raidId: "r1", memberId: "m1", status: "ACCEPTED", role: "DPS", at: "2026-12-11T00:00:00.000Z", characterId: "c1", kind: "R", roleGuessed: true },
      // A kind only counts for DPS.
      { raidId: "r2", memberId: "m1", status: "ACCEPTED", role: "TANK", at: "2026-12-11T00:00:00.000Z", characterId: "c1" }
    ]);
  });
});

describe("the companion", () => {
  it("sends the panel's melee or ranged pick and a guessed role", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-guess-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["signupAnswers"] = {
        ["r1"] = { ["status"] = "ACCEPTED", ["role"] = "DPS", ["kind"] = "R", ["guessed"] = true, ["at"] = 1790000000, ["name"] = "Kev" },
        ["r2"] = { ["status"] = "ACCEPTED", ["role"] = "TANK", ["kind"] = "X", ["at"] = 1790000000, ["name"] = "Kev" },
      }, ["exports"] = {} }`, "utf8");
      const byRaid = Object.fromEntries(parseAddonSnapshot(await readAddonExport(file, "Forever")).signupAnswers.map(row => [row.raidId, row]));
      expect(byRaid["r1"]).toMatchObject({ role: "DPS", kind: "R", roleGuessed: true });
      expect(byRaid["r2"]?.kind).toBeUndefined();
      expect(byRaid["r2"]?.roleGuessed).toBeUndefined();
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
