import { describe, expect, it, vi } from "vitest";
vi.mock("../src/database.js", () => ({ prisma: {} }));
vi.mock("../src/services/guild.js", () => ({ createGuildService: () => ({}) }));
import { compareCopies, compareProfessions, copyKey, firstNameGhosts, professionsOf, sameStoredCharacter, withoutOldCopies } from "../src/services/character-copies.js";
import { copyBackup, loadCopies, planCopies, putCopiesAway, readCopyBackup, undoCopies, type StoredCopy } from "../src/services/character-copy-repair.js";
import { findCharacter } from "../src/services/character-match.js";
import { claimCharacter, linkUnclaimed, soleNewcomer } from "../src/services/character-autolink.js";
import { linkView } from "../src/services/character-panel.js";
import { linkPairedCharacter } from "../src/services/character-pairing.js";
import { applyDiscoveredCharacters } from "../src/services/roster-discovery.js";
import { loadGuildSkills } from "../src/services/profession-search.js";
import { mainProfessionsFirst } from "../src/services/profession-names.js";
import { editHallEntry, hallEmbed, loadRaceBoardData, refreshHallProfessions, type HallStored, type RaceRow } from "../src/services/race-board.js";

// Owner report, 28 December 2026: the level 60 card of "Lebowski Holyroller" showed First Aid 57, Mining 15 and Cooking 14, the skills of an
// old level 11 row stored as "Lebowski" (docs/FOREVER_NAMES.md).
const d = (text: string) => new Date(text);
const old = { id: "old", guildId: "g", memberId: "kev", name: "Lebowski", displayName: "Lebowski Holyroller", realm: "WoW Forever", gameEdition: "forever", wowId: null, level: 11, lastSeenAt: d("2026-11-07T00:00:00Z"), professionsUpdatedAt: d("2026-11-07T00:00:00Z") };
const real = { ...old, id: "real", name: "Lebowski Holyroller", realm: "", wowId: 0x6a7bd5n, level: 60, lastSeenAt: d("2026-12-28T10:00:00Z"), professionsUpdatedAt: d("2026-12-28T10:00:00Z") };
const alt = { ...old, id: "alt", name: "Lebowski Greenleaf", displayName: null, realm: "", wowId: 7n, level: 20 };
const oldSkills = [{ profession: "First Aid", skillLevel: 57 }, { profession: "Mining", skillLevel: 15 }, { profession: "Cooking", skillLevel: 14 }];
const realSkills = [{ profession: "Blacksmithing", skillLevel: 300 }, { profession: "Mining", skillLevel: 290 }];

describe("which stored rows are one character", () => {
  it("joins a first-name row to the full name it is shown under, and two realm spellings of one name", () => {
    expect(copyKey(old)).toBe("lebowski holyroller");
    expect(sameStoredCharacter(old, real)).toBe(true);
    expect(sameStoredCharacter({ ...real, realm: "Forever", wowId: null } as never, real)).toBe(true);
  });
  it("never joins another alt, another member, an unknown member, two game ids or another WoW version", () => {
    expect(sameStoredCharacter(old, alt)).toBe(false);
    expect(sameStoredCharacter(old, { ...real, memberId: "someone" })).toBe(false);
    expect(sameStoredCharacter({ ...old, memberId: null }, { ...real, memberId: null })).toBe(false);
    expect(sameStoredCharacter({ ...real, wowId: 1n }, real)).toBe(false);
    expect(sameStoredCharacter({ ...real, gameEdition: "retail" }, real)).toBe(false);
  });
  it("keeps the full-name row whatever the order, and an old row's fresh date does not win", () => {
    const touched = { ...old, lastSeenAt: d("2026-12-29T00:00:00Z"), professionsUpdatedAt: d("2026-12-29T00:00:00Z") };
    for (const rows of [[touched, real, alt], [alt, real, touched]]) expect(withoutOldCopies(rows, row => row).map(row => row.id).sort()).toEqual(["alt", "real"]);
    expect(compareCopies(real, touched)).toBeLessThan(0);
    expect(compareProfessions(real, touched)).toBeLessThan(0);
  });
  it("takes the professions of the newest list between two realm spellings, even when the other row holds the game id", () => {
    const other = { ...real, id: "other", realm: "Forever", wowId: null, professionsUpdatedAt: d("2026-12-28T12:00:00Z") };
    expect(compareCopies(real, other)).toBeLessThan(0);
    expect(professionsOf([real, other], real).id).toBe("other");
  });
  it("lists a first name as a leftover only beside a full name", () => {
    expect([...firstNameGhosts(["Lebowski", "Lebowski Holyroller", "Chad"])]).toEqual(["lebowski"]);
  });
});

describe("the race board and the level 60 card", () => {
  const board = (rows: unknown[], unclaimed: unknown[] = []) => loadRaceBoardData({
    character: { findMany: vi.fn(async () => rows) }, unclaimedCharacter: { findMany: vi.fn(async () => unclaimed) },
    levelRaceEntry: { findMany: vi.fn(async () => []), upsert: vi.fn(), deleteMany: vi.fn() } } as never, "g", "forever", d("2026-12-28T11:00:00Z"));
  const oldRow = { ...old, className: "Paladin", race: "Undead", member: { discordUserId: "1" }, professions: oldSkills };
  const realRow = { ...real, className: "Paladin", race: "Undead", member: { discordUserId: "1" }, professions: realSkills };
  it("shows the real character's professions whichever row is read first", async () => {
    for (const rows of [[oldRow, realRow], [realRow, oldRow]]) {
      const data = await board(rows);
      expect(data.rows).toHaveLength(1);
      expect(data.rows[0]).toMatchObject({ name: "Lebowski Holyroller", level: 60, professions: ["Blacksmithing 300", "Mining 290"] });
    }
  });
  it("does the same for one name under two realm spellings", async () => {
    const twin = { ...oldRow, name: "Lebowski Holyroller", displayName: null };
    for (const rows of [[twin, realRow], [realRow, twin]]) expect((await board(rows)).rows).toMatchObject([{ level: 60, professions: ["Blacksmithing 300", "Mining 290"] }]);
  });
  it("falls back to the old copy's professions when the real row has none yet", async () => {
    expect((await board([oldRow, { ...realRow, professions: [], professionsUpdatedAt: null }])).rows[0]?.professions).toEqual(["First Aid 57", "Mining 15", "Cooking 14"]);
  });
  it("takes a newer list heard for the unlinked copy of the same name", async () => {
    const heard = { nameKey: "lebowski holyroller", name: "Lebowski Holyroller", displayName: null, className: "Paladin", race: "Undead", level: 58, professions: [{ name: "Blacksmithing", skillLevel: 300 }], professionsUpdatedAt: d("2026-12-28T10:30:00Z"), lastSeenAt: d("2026-12-28T10:30:00Z") };
    expect((await board([realRow], [heard])).rows[0]).toMatchObject({ level: 60, memberId: "kev", professions: ["Blacksmithing 300"] });
  });

  const entry = (over: Partial<HallStored> = {}): HallStored => ({ id: "e97", nameKey: "lebowski holyroller", order: 97, name: "Lebowski Holyroller", className: "Paladin", race: "Undead", reachedAt: d("2026-12-28T10:59:00Z"), firstSeenAt: d("2026-11-07T00:00:00Z"),
    professions: "First Aid 57, Mining 15, Cooking 14", memberDiscordId: null, messageId: "m97", posted: true, backfilled: false, removed: false, ...over });
  const boardRow = (over: Partial<RaceRow> = {}): RaceRow => ({ key: "lebowski holyroller", name: "Lebowski Holyroller", className: "Paladin", race: "Undead", level: 60, reachedMaxAt: d("2026-12-28T10:59:00Z"), firstSeenAt: d("2026-11-07T00:00:00Z"), weekGain: 1, memberId: "kev", discordId: null,
    professions: ["Blacksmithing 300", "Mining 290"], professionsAt: d("2026-12-28T13:00:00Z"), lastSeenAt: null, ...over });
  const post = () => { const edit = vi.fn<(payload: { embeds: { toJSON(): { description?: string } }[] }) => Promise<object>>(async () => ({})); return { edit, channel: { send: vi.fn(), messages: { fetch: vi.fn(async () => ({ id: "m97", edit })) } } }; };
  const hallDb = () => ({ raceHallEntry: { update: vi.fn(async () => ({})), findMany: vi.fn(async () => [entry()]) } });

  it("corrects a fresh post once the character's own game sent a list written after the level-up", async () => {
    const { edit, channel } = post(), db = hallDb(), entries = [entry()];
    expect(await refreshHallProfessions(db as never, channel as never, "g", entries, [boardRow()], "fr", d("2026-12-28T14:00:00Z"))).toBe(1);
    expect(edit.mock.calls[0]![0].embeds[0]!.toJSON().description).toContain("Forge 300, Minage 290");
    expect(db.raceHallEntry.update).toHaveBeenCalledWith({ where: { id: "e97" }, data: { professions: "Blacksmithing 300, Mining 290" } });
    // Said once: the same list changes nothing the next time.
    expect(await refreshHallProfessions(db as never, channel as never, "g", entries, [boardRow()], "fr", d("2026-12-28T14:10:00Z"))).toBe(0);
  });
  it("leaves a post alone after two days, for an older list, for the first summary and for a removed entry", async () => {
    const { edit, channel } = post(), db = hallDb();
    const run = (stored: HallStored, row: RaceRow, now = "2026-12-28T14:00:00Z") => refreshHallProfessions(db as never, channel as never, "g", [stored], [row], "en", d(now));
    expect(await run(entry(), boardRow(), "2026-12-31T00:00:00Z")).toBe(0);
    expect(await run(entry(), boardRow({ professionsAt: d("2026-12-27T00:00:00Z") }))).toBe(0);
    expect(await run(entry({ backfilled: true }), boardRow())).toBe(0);
    expect(await run(entry({ removed: true }), boardRow())).toBe(0);
    expect(edit).not.toHaveBeenCalled();
  });
  it("an officer's hall-edit that only names the entry corrects its professions", async () => {
    const { edit, channel } = post(), db = hallDb();
    const result = await editHallEntry(db as never, channel as never, "g", "97", {}, [boardRow({ professionsAt: null })], "fr");
    expect(result).toMatchObject({ ok: true, entry: { professions: "Blacksmithing 300, Mining 290" } });
    expect(edit).toHaveBeenCalledTimes(1);
  });
  it("puts the main professions before Cooking and First Aid", async () => {
    const { channel } = post(), db = hallDb();
    const row = boardRow({ professions: ["First Aid 300", "Cooking 300", "Engineering 265", "Blacksmithing 250", "Fishing 225"] });
    await refreshHallProfessions(db as never, channel as never, "g", [entry()], [row], "fr", d("2026-12-28T14:00:00Z"));
    expect(db.raceHallEntry.update).toHaveBeenCalledWith({ where: { id: "e97" }, data: { professions: "Engineering 265, Blacksmithing 250, Cooking 300" } });
    expect(mainProfessionsFirst(["Cuisine 300", "Forge 20", "Pêche"])).toEqual(["Forge 20", "Cuisine 300", "Pêche"]);
  });
  it("names the class and race in the server's language", () => {
    expect(hallEmbed(entry(), "fr").toJSON().description).toContain("Paladin Mort-vivant");
    expect(hallEmbed(entry(), "en").toJSON().description).toContain("Paladin Undead");
  });
});

describe("saving what an upload says", () => {
  const self = (over: Record<string, unknown> = {}) => ({ name: "Lebowski", realm: "WoW Forever", class: "PALADIN", race: "Scourge", level: 11, spec: "", professions: [], gameEdition: "forever", ...over });
  const pairing = (rows: unknown[]) => {
    const tx = { character: { findMany: vi.fn(async () => rows), update: vi.fn(), create: vi.fn(), count: vi.fn(async () => 0) }, characterVerifyClaim: { findFirst: vi.fn(async () => null) } };
    return { tx, database: { $transaction: async (run: (client: typeof tx) => unknown) => run(tx) } };
  };
  it("an old saved file's bare first name makes no new row and touches none, beside the member's full names", async () => {
    const { tx, database } = pairing([real, alt]);
    expect(await linkPairedCharacter(database as never, "g", "kev", self() as never)).toBe("first-name-only");
    expect(tx.character.create).not.toHaveBeenCalled();
    expect(tx.character.update).not.toHaveBeenCalled();
  });
  it("finds one member's character under another realm spelling instead of giving up, but never picks between two members", () => {
    const twin = { ...real, id: "twin", realm: "Forever", wowId: null };
    expect(findCharacter([twin, real], "Lebowski Holyroller", "WoW Forever", "forever")?.id).toBe("real");
    expect(findCharacter([{ ...twin, memberId: "other" }, real], "Lebowski Holyroller", "WoW Forever", "forever")).toBeUndefined();
  });

  const discovery = () => ({ character: { update: vi.fn<(args: { where: { id: string }; data: Record<string, unknown> }) => Promise<object>>(async () => ({})), findUnique: vi.fn() }, professionSkill: { deleteMany: vi.fn(), upsert: vi.fn<(args: { create: { characterId: string } }) => Promise<object>>(async () => ({})) }, recipeKnown: { deleteMany: vi.fn() }, professionCooldown: { deleteMany: vi.fn() },
    unclaimedCharacter: { findMany: vi.fn(async () => []), upsert: vi.fn(), updateMany: vi.fn() } });
  const linkedRow = (row: typeof real | typeof old) => ({ ...row, className: "Paladin", race: "Undead", spec: null, guildRankName: null, guildRankIndex: null, guildRankAt: null });
  it("the professions go to the row that holds the game id, like the level", async () => {
    const tx = discovery(), twin = { ...linkedRow(real), id: "twin", realm: "WoW Forever", wowId: null };
    await applyDiscoveredCharacters(tx as never, "g", [self({ name: "Lebowski Holyroller", id: "6a7bd5", level: 60, professions: [{ name: "Blacksmithing", skillLevel: 300 }], professionsComplete: true, professionsAt: d("2026-12-28T13:00:00Z") })] as never, [twin, linkedRow(real)]);
    expect(tx.professionSkill.upsert.mock.calls.map(([args]) => args.create.characterId)).toEqual(["real"]);
  });
  it("a bare first name beside the full name in one file is ignored, and an undated list never replaces a dated one", async () => {
    const tx = discovery();
    await applyDiscoveredCharacters(tx as never, "g", [self({ professions: [{ name: "Mining", skillLevel: 15 }], professionsComplete: true }),
      self({ name: "Lebowski Holyroller", professions: [{ name: "Mining", skillLevel: 15 }], professionsComplete: true })] as never, [linkedRow(real), linkedRow(old)]);
    expect(tx.professionSkill.upsert).not.toHaveBeenCalled();
    expect(tx.professionSkill.deleteMany).not.toHaveBeenCalled();
    expect(tx.character.update.mock.calls.every(([args]) => args.where.id === "real")).toBe(true);
  });
  it("who has a profession: the old copy is not a second crafter", async () => {
    const member = { displayName: "Kev" };
    const rows = [...oldSkills.map(skill => ({ ...skill, character: { ...old, isMain: false, member } })), ...realSkills.map(skill => ({ ...skill, character: { ...real, isMain: true, member } }))];
    const skills = await loadGuildSkills({ professionSkill: { findMany: vi.fn(async () => rows) } } as never, "g");
    expect(skills.map(skill => `${skill.character} ${skill.profession} ${skill.skillLevel}`)).toEqual(["Lebowski Holyroller Blacksmithing 300", "Lebowski Holyroller Mining 290"]);
  });
});

// The live look of 28 December 2026: the copy was reported on 6 November and linked to Kevin on 17 December, beside the real character.
describe("linking an old first-name report", () => {
  const report = { id: "u1", guildId: "g", nameKey: "lebowski", name: "Lebowski", displayName: "Lebowski Holyroller", realm: "WoW Forever", gameEdition: "forever", className: "Paladin", race: "Undead", spec: null, level: 11, professions: oldSkills.map(skill => ({ name: skill.profession, skillLevel: skill.skillLevel })), professionsUpdatedAt: d("2026-11-06T00:00:00Z"), lastSeenAt: d("2026-11-06T00:00:00Z") };
  type Row = Record<string, unknown>;
  const text = (value: unknown) => String(value).toLowerCase();
  const world = (characters: Row[], unclaimed: Row[] = [report], members: Row[] = []) => {
    const holds = (row: Row, where: Row) => where["name"] === undefined || (typeof where["name"] === "object" ? text((where["name"] as { equals: string }).equals) === text(row["name"]) : where["name"] === row["name"]);
    const database = {
      character: {
        findFirst: vi.fn<(args: { where: Row }) => Promise<Row | null>>(async ({ where }) => characters.find(row => holds(row, where)) ?? null),
        findMany: vi.fn<(args: { where: Row }) => Promise<Row[]>>(async ({ where }) => where["detachedFromMemberId"] ? characters.filter(row => row["detachedAt"]) : characters.filter(row => !row["detachedAt"] && ((where["OR"] ?? [{}]) as Row[]).some(one => holds(row, one)))),
        count: vi.fn(async () => 1), create: vi.fn(async () => ({})), update: vi.fn<(args: { where: { id: string }; data: Row }) => Promise<object>>(async () => ({}))
      },
      unclaimedCharacter: { findFirst: vi.fn(async () => unclaimed[0] ?? null), findMany: vi.fn(async () => [...unclaimed]), delete: vi.fn<(args: { where: { id: string } }) => Promise<void>>(async ({ where }) => { unclaimed.splice(unclaimed.findIndex(row => row["id"] === where.id), 1); }) },
      member: { findMany: vi.fn(async () => members) }, characterVerifyClaim: { findFirst: vi.fn(async () => null), deleteMany: vi.fn(async () => ({})) }, professionSkill: { upsert: vi.fn(async () => ({})) }, guildRosterEntry: { findMany: vi.fn(async () => []) }
    };
    return { database, unclaimed };
  };
  const mine = { ...real, isMain: true, detachedAt: null, className: "Paladin", member: { displayName: "Kev" } };
  it("gives the member the character they have, and never a second copy", async () => {
    const { database, unclaimed } = world([mine], [{ ...report }]);
    const result = await claimCharacter(database as never, "g", "kev", "u1");
    expect(result).toMatchObject({ row: { id: "real", name: "Lebowski Holyroller" }, isMain: true });
    expect(unclaimed).toEqual([]);
    expect(database.character.create).not.toHaveBeenCalled();
    expect(database.professionSkill.upsert).not.toHaveBeenCalled();
  });
  it("does not hand another member's character over under its first name", async () => {
    const { database, unclaimed } = world([mine], [{ ...report }]);
    let said = "";
    try { await claimCharacter(database as never, "g", "someone", "u1"); } catch (error) { said = (error as Error).message; }
    expect(said).toContain("Lebowski Holyroller is already linked to Kev");
    expect(unclaimed).toHaveLength(1);
    expect(database.character.create).not.toHaveBeenCalled();
  });
  it("an officer's link confirms the character the report stands for", async () => {
    const { database, unclaimed } = world([mine], [{ ...report }]);
    expect(await linkUnclaimed(database as never, "kev", report as never, { confirmed: true })).toEqual({ isMain: true });
    expect(database.character.update.mock.calls.map(([args]) => [args.where.id, args.data["linkEvidence"]])).toEqual([["real", "officer"]]);
    expect(unclaimed).toEqual([]);
  });
  it("asks nobody whether it is theirs, and leaves it out of the link menu", async () => {
    const asked = world([mine], [{ ...report }], [{ id: "new", displayName: "New", discordUserId: "9" }]);
    expect(await soleNewcomer(asked.database as never, "g", d("2026-11-01T00:00:00Z"))).toBe(null);
    expect(asked.unclaimed).toEqual([]);
    const free = { ...report, id: "u2", nameKey: "chad", name: "Chad", displayName: "Chad Ho" };
    const { database } = world([mine, { ...mine, ...old, detachedAt: d("2026-12-28T00:00:00Z") }], [{ ...report }, free]);
    const view = await linkView(database as never, { member: { id: "kev", guildId: "g", guild: { name: "QG", discordId: "d1" } }, lang: "en" } as never);
    const menu = view.components[0]!.components[0]!.toJSON() as { options?: { label: string }[] };
    expect(menu.options?.map(option => option.label)).toEqual(["Chad Ho"]);
  });
});

describe("putting the old copies away", () => {
  const stored = (row: Omit<typeof old, "displayName" | "wowId"> & { displayName: string | null; wowId: bigint | null }, over: Partial<StoredCopy> = {}): StoredCopy => ({ ...row, isMain: false, linkEvidence: "named", professions: [], uses: [], ...over });
  it("plans the old row away in favour of the full-name one, and leaves the other characters", () => {
    const plan = planCopies([stored(old), stored(alt), stored(real)]);
    expect(plan.copies.map(({ old: row, keep }) => [row.id, keep.id])).toEqual([["old", "real"]]);
    expect(plan.review).toEqual([]);
  });
  it("only lists a first name that could be another alt, and a copy still on a raid list", () => {
    expect(planCopies([stored({ ...old, displayName: null }), stored(real), stored(alt)]).review).toMatchObject([{ row: { id: "old" }, reason: "could be another character" }]);
    const used = planCopies([stored(old, { uses: ["raid core spot"] }), stored(real)]);
    expect(used.copies).toEqual([]);
    expect(used.review).toMatchObject([{ row: { id: "old" }, reason: "still used" }]);
    expect(planCopies([stored({ ...old, name: "Solo", displayName: null })])).toEqual({ copies: [], review: [] });
  });
  // The first dry run on the live data, 28 December 2026.
  it("leaves a first name above the level of its full name, and a copy with the newer professions", () => {
    const bank = { ...real, id: "bank", name: "Crashing Bank", level: 1 }, crashing = { ...old, id: "crashing", name: "Crashing", displayName: "Crashing Bank", level: 20 };
    expect(sameStoredCharacter(crashing, bank)).toBe(false);
    expect(withoutOldCopies([crashing, bank], row => row)).toHaveLength(2);
    expect(planCopies([stored(crashing), stored(bank)])).toMatchObject({ copies: [], review: [{ row: { id: "crashing" }, reason: "could be another character" }] });
    const kept = { ...real, id: "kept", name: "Crashing Warlock", level: 6, professionsUpdatedAt: d("2026-11-20T00:00:00Z") }, newer = { ...kept, id: "newer", realm: "Forever", wowId: null, professionsUpdatedAt: d("2026-12-01T00:00:00Z") };
    const list = { professions: [{ profession: "Tailoring", skillLevel: 40 }] };
    expect(planCopies([stored(newer, list), stored(kept)])).toMatchObject({ copies: [], review: [{ row: { id: "newer" }, reason: "has the newer professions" }] });
    expect(planCopies([stored(newer, list), stored({ ...kept, professionsUpdatedAt: d("2026-12-28T00:00:00Z") })]).copies.map(({ old: row, keep }) => [row.id, keep.id])).toEqual([["newer", "kept"]]);
  });
  it("keeps exactly one of three copies", () => {
    const plan = planCopies([stored(old), stored({ ...real, id: "twin", realm: "Forever", wowId: null, professionsUpdatedAt: d("2026-11-20T00:00:00Z") }), stored(real)]);
    expect(plan.copies.map(({ old: row, keep }) => [row.id, keep.id])).toEqual([["old", "real"], ["twin", "real"]]);
  });
  it("reads only characters that share a member and first name", async () => {
    const _count = { coreSpots: 1, coreBackups: 0, activityCoreSpots: 0, coreApplications: 0, raidSignups: 2, allianceSignups: 0 };
    const findMany = vi.fn(async () => [{ ...stored(old), _count }, { ...stored(real), _count }, { ...stored({ ...real, id: "x", name: "Highpriest Cheech" }), _count }]);
    expect((await loadCopies({ character: { findMany } } as never)).map(row => [row.id, row.uses])).toEqual([["old", ["raid core spot", "coming raid sign-up x2"]], ["real", ["raid core spot", "coming raid sign-up x2"]]]);
  });

  /** A small in-memory database: enough of Prisma for the move and its way back. */
  function memory() {
    const rows = new Map<string, Record<string, unknown>>([stored(old, { isMain: true }), stored(real)].map(row => [row.id, { ...row, detachedAt: null, detachedFromMemberId: null, confirmedAt: null, mainChosenAt: null }]));
    const claims = new Map<string, string>([["kev|lebowski", "LINKED"]]);
    const fits = (row: Record<string, unknown>, where: Record<string, unknown>) => Object.entries(where).every(([key, want]) => want !== null && typeof want === "object" && !(want instanceof Date) ? ("not" in want ? row[key] !== want.not : true) : row[key] === want);
    const list = (where: Record<string, unknown>) => [...rows.values()].filter(row => fits(row, where));
    const tx = {
      $executeRaw: vi.fn(async () => 0),
      character: {
        findUnique: async ({ where, include }: { where: { id: string }; include?: unknown }) => { const row = rows.get(where.id); return row ? { ...row, ...(include ? { member: { guildId: "g" } } : {}) } : null; },
        findFirst: async ({ where }: { where: Record<string, unknown> }) => list(where).map(row => ({ ...row }))[0] ?? null,
        findMany: async ({ where }: { where: Record<string, unknown> }) => list(where),
        count: async ({ where }: { where: Record<string, unknown> }) => list(where).length,
        update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(rows.get(where.id)!, data),
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const hit = list(where); hit.forEach(row => Object.assign(row, data)); return { count: hit.length }; }
      },
      member: { upsert: async () => ({ id: "holding" }) },
      characterLinkConflict: { updateMany: async () => ({ count: 0 }) },
      unclaimedCharacter: { deleteMany: async () => ({ count: 0 }) },
      characterVerifyClaim: {
        findFirst: async ({ where }: { where: { memberId: string; nameKey: string } }) => { const status = claims.get(`${where.memberId}|${where.nameKey}`); return status ? { status } : null; },
        findMany: async () => [], deleteMany: async () => ({ count: 0 }),
        upsert: async ({ create }: { create: { memberId: string; nameKey: string; status: string } }) => { claims.set(`${create.memberId}|${create.nameKey}`, create.status); return {}; }
      }
    };
    return { rows, claims, database: { ...tx, $transaction: async (run: (client: typeof tx) => unknown) => run(tx) } };
  }
  it("unlinks the old copy with its history, hands over the main flag, and --undo puts everything back", async () => {
    const { rows, claims, database } = memory();
    const plan = planCopies([...rows.values()] as unknown as StoredCopy[]);
    const backup = readCopyBackup(JSON.stringify(await copyBackup(database as never, plan.copies, d("2026-12-28T15:00:00Z"))));
    expect(backup.copies).toMatchObject([{ id: "old", keepId: "real", memberId: "kev", isMain: true, claim: "LINKED" }]);
    expect(await putCopiesAway(database as never, backup.copies)).toEqual({ done: ["old"], skipped: [] });
    expect(rows.get("old")).toMatchObject({ memberId: "holding", detachedFromMemberId: "kev", isMain: false, level: 11 });
    expect(rows.get("real")).toMatchObject({ memberId: "kev", isMain: true });
    // Run twice: nothing left to do.
    expect(await putCopiesAway(database as never, backup.copies)).toEqual({ done: [], skipped: ["old"] });
    expect(await undoCopies(database as never, backup, false)).toBe(1);
    expect(rows.get("old")).toMatchObject({ memberId: "holding" });
    expect(await undoCopies(database as never, backup, true)).toBe(1);
    expect(rows.get("old")).toMatchObject({ memberId: "kev", isMain: true, detachedAt: null, linkEvidence: "named" });
    expect(rows.get("real")).toMatchObject({ isMain: false });
    expect(claims.get("kev|lebowski")).toBe("LINKED");
  });
  it("refuses a file that is not its backup", () => { expect(() => readCopyBackup('{"version":1,"runs":[]}')).toThrow("not a backup"); });
});
