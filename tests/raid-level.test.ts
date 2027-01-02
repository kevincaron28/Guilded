import { describe, expect, it } from "vitest";
import { asLang } from "../src/i18n.js";
import { LEVEL_CLOSE_MS, LEVEL_FRESH_MS, levelProblemText, RAID_MIN_LEVEL, raidLevelMarks, raidLevelOf, signupLevelProblem, tooLow } from "../src/services/raid-level.js";
import { RAID_CATALOG } from "../src/services/raid-progress.js";
import { signupLayout } from "../src/services/signup-layout.js";

// 2 January 2027, owner: "make sure for raids in order to sign up a character has the minimums, so for Hyjal it's level 60, and ask the
// person to sign up with the appropriate character if not". The whole flow on Discord, the phone and in game, against PostgreSQL:
// scripts/verify-raid-one-player.ts.
const now = new Date("2027-01-02T04:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const HOUR = 3_600_000;

describe("which raids have a minimum", () => {
  it("is level 60 for the three raids Blizzard lists, by the name in the title", () => {
    expect(Object.keys(RAID_MIN_LEVEL).sort()).toEqual(Object.keys(RAID_CATALOG).sort());
    for (const title of ["Hyjal Summit", "HYJAL mardi 20h", "Barrow Deeps", "Barrow deep, soyez preparer.", "Onyxia's Lair", "Ony PUG"]) expect(raidLevelOf(title, "forever")?.min).toBe(60);
  });
  it("is nothing for another title, another WoW version, or a size alone", () => {
    for (const title of ["Raid", "Soirée 20 joueurs", "Stratholme", "Anthony's night"]) expect(raidLevelOf(title, "forever")).toBeNull();
    expect(raidLevelOf("Hyjal Summit", "classic-tbc")).toBeNull();
  });
});

describe("a level that is known to be too low", () => {
  it("needs a recent reading, and a very recent one when it is almost there", () => {
    expect(tooLow({ level: 48, at: ago(HOUR) }, 60, now)).toBe(48);
    expect(tooLow({ level: 48, at: ago(LEVEL_FRESH_MS + 1) }, 60, now)).toBeNull();
    expect(tooLow({ level: 59, at: ago(HOUR) }, 60, now)).toBe(59);
    expect(tooLow({ level: 58, at: ago(LEVEL_CLOSE_MS + 1) }, 60, now)).toBeNull();
  });
  it("is never an unknown level, one with no date, or one that is high enough", () => {
    for (const reading of [null, { level: null, at: now }, { level: 0, at: now }, { level: 48, at: null }, { level: 60, at: now }, { level: 70, at: now }]) expect(tooLow(reading, 60, now)).toBeNull();
  });
});

type Row = { id: string; memberId: string; name: string; displayName: string | null; realm: string; className: string; level: number | null; lastSeenAt: Date | null };
const character = (id: string, memberId: string, name: string, level: number | null, hours = 1): Row => ({ id, memberId, name, displayName: null, realm: "WoW Forever", className: "Warrior", level, lastSeenAt: ago(hours * HOUR) });
const database = (characters: Row[], roster: { nameKey: string; level: number; observedAt: Date }[] = [], unclaimed: Partial<Row>[] = []) => ({
  character: { findMany: async ({ where }: { where: { memberId: string | { in: string[] } } }) => characters.filter(row => typeof where.memberId === "string" ? row.memberId === where.memberId : where.memberId.in.includes(row.memberId)) },
  guildRosterEntry: { findMany: async () => roster }, unclaimedCharacter: { findMany: async () => unclaimed }
}) as never;
const problem = (db: never, characterId: string | null = null, title = "Hyjal Summit") => signupLevelProblem(db, "g", "m", characterId, title, "forever", now);

describe("a player's own sign-up", () => {
  it("names the character, and only their own characters that can go, highest first", async () => {
    const db = database([character("a", "m", "Low One", 48), character("b", "m", "High One", 60, 900), character("c", "m", "Mystery One", null), character("d", "other", "Not Theirs", 60)]);
    expect(await problem(db, "a")).toMatchObject({ raid: "Hyjal Summit", min: 60, name: "Low One", level: 48, fitting: [{ id: "b", name: "High One", level: 60 }] });
    expect(await problem(db, "b")).toBeNull();
    expect(await problem(db, "c")).toBeNull();
    expect(await problem(db, "a", "Raid du mardi")).toBeNull();
  });
  it("without a character named, stops only a player whose every character is too low", async () => {
    expect(await problem(database([character("a", "m", "Low One", 48), character("b", "m", "High One", 60)]))).toBeNull();
    expect(await problem(database([character("a", "m", "Low One", 48), character("c", "m", "Mystery One", null)]))).toBeNull();
    expect(await problem(database([character("a", "m", "Low One", 48), character("e", "m", "Lower One", 20)]))).toMatchObject({ name: "Low One", fitting: [] });
    expect(await problem(database([]))).toBeNull();
  });
  it("believes the guild roster when it is newer or higher", async () => {
    const old = [character("a", "m", "Low One", 48, 500)];
    expect(await problem(database(old, [{ nameKey: "low one", level: 48, observedAt: ago(HOUR) }]), "a")).toMatchObject({ level: 48 });
    expect(await problem(database([character("a", "m", "Low One", 48)], [{ nameKey: "low one", level: 60, observedAt: ago(HOUR) }]), "a")).toBeNull();
    expect(await problem(database(old, [{ nameKey: "low one", level: 48, observedAt: ago(500 * HOUR) }]), "a")).toBeNull();
  });
  it("fits the phone's 200 characters in both languages, even with long names", () => {
    const long = { raid: "Onyxia's Lair", min: 60, name: "N".repeat(40), level: 48, fitting: [{ id: "b", name: "M".repeat(40), className: "Mage", level: 60 }] };
    for (const lang of ["en", "fr"]) for (const entry of [long, { ...long, fitting: [] }]) expect(levelProblemText(asLang(lang), entry).length).toBeLessThanOrEqual(200);
  });
});

describe("the marks on the post", () => {
  it("covers Discord sign-ups and in-game answers, never someone who can't come or is unknown", async () => {
    const db = database([character("a", "m", "Low One", 48), character("b", "m2", "Gone One", 30), character("c", "m3", "Mystery One", null)], [],
      [{ name: "Game Only", displayName: "Game Only", realm: "WoW Forever", level: 41, lastSeenAt: ago(HOUR) }]);
    const low = await raidLevelMarks(db, "g", "Hyjal", "forever", [{ memberId: "m", characterId: "a", status: "SIGNED_UP" }, { memberId: "m2", characterId: "b", status: "CANCELLED" }, { memberId: "m3", characterId: "c" }], ["Game Only", "Passing Stranger"], now);
    expect([...low!.levels]).toEqual([["m", 48], ["game:Game Only", 41]]);
    expect(await raidLevelMarks(db, "g", "Raid", "forever", [{ memberId: "m", characterId: "a" }], ["Game Only"], now)).toBeNull();
  });
  it("shows the level beside the name and one line that explains it, and nothing on a raid where everyone can go", () => {
    const post = (tooLow?: number) => JSON.stringify(signupLayout({ lang: "en", minLevel: tooLow ? 60 : undefined, raid: { id: "r1", title: "Hyjal", description: null, status: "PLANNED", scheduledAt: now, tankLimit: null, healerLimit: null, dpsLimit: null },
      signups: [{ memberId: "m", displayName: "Low One", role: "TANK", status: "SIGNED_UP", ...(tooLow ? { tooLow } : {}) }] } as never, []).components.map(row => (row as unknown as { toJSON(): unknown }).toJSON()));
    expect(post(48)).toContain("Low One `⬆️ 48`");
    expect(post(48)).toContain("⬆️ N: level N, and this raid needs level 60");
    expect(post()).not.toContain("⬆️");
  });
});
