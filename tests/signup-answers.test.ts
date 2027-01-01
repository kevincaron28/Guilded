import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAddonExport } from "../companion/lua-export.mjs";
import { openRaidToLua, raidOutToLua, raidSeatsToLua, raidSignupsToLua } from "../companion/standings-format.mjs";
import { standingsToLua } from "../companion/standings.mjs";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { upcomingRaidsForAddon } from "../src/services/calendar-sync.js";

const raidService = vi.hoisted(() => ({ signup: vi.fn(), cancelSignup: vi.fn() }));
vi.mock("../src/services/raid.js", () => ({ createRaidService: () => raidService }));
const openRaid = vi.hoisted(() => ({ volunteerToLead: vi.fn(async () => ({ status: "leading" })) }));
vi.mock("../src/services/open-raid.js", () => openRaid);

import { addonSignupRows, applySignupAnswers, discordName, lastSignupChange, mergeSignupJobs, planSignupAnswers, type SignupAnswerJob } from "../src/services/signup-answers.js";

const T = (iso: string) => new Date(iso);
const answer = (extra: Partial<Parameters<typeof planSignupAnswers>[0][number]> = {}) => ({
  raidId: "r1", character: "Kev", realm: "Forever", status: "ACCEPTED" as const, role: "HEALER" as const, at: T("2026-11-10T12:00:00Z"), ...extra
});

describe("planSignupAnswers", () => {
  const characters = [
    { id: "c1", name: "Kev", realm: "Forever", memberId: "m1" },
    { id: "c2", name: "Kevtwo", realm: "Forever", memberId: "m1" },
    { id: "c3", name: "Ann", realm: "Forever", memberId: "m2" }
  ];

  it("turns each answer into a job for the member who owns the character", () => {
    expect(planSignupAnswers([answer(), answer({ character: "Ann", status: "TENTATIVE", role: "DPS" })], characters)).toEqual([
      { raidId: "r1", memberId: "m1", status: "ACCEPTED", role: "HEALER", at: "2026-11-10T12:00:00.000Z", characterId: "c1" },
      { raidId: "r1", memberId: "m2", status: "TENTATIVE", role: "DPS", at: "2026-11-10T12:00:00.000Z", characterId: "c3" }
    ]);
  });

  it("leaves out characters that are linked to nobody", () => {
    expect(planSignupAnswers([answer({ character: "Stranger" })], characters)).toEqual([]);
  });

  it("keeps the later click when two characters of one member answer the same raid", () => {
    const jobs = planSignupAnswers([answer({ at: T("2026-11-10T12:00:00Z") }), answer({ character: "Kevtwo", status: "DECLINED", at: T("2026-11-10T13:00:00Z") })], characters);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ memberId: "m1", status: "DECLINED" });
  });

  it("does not ask for a role when the answer has none", () => {
    const noRole: Record<string, unknown> = { ...answer() };
    delete noRole["role"];
    expect(planSignupAnswers([noRole as never], characters)[0]).not.toHaveProperty("role");
  });
});

describe("applySignupAnswers: the latest change per member wins", () => {
  let signup: Record<string, unknown> | null;
  let raid: unknown;
  const database = {
    raid: { findFirst: vi.fn(async () => raid) },
    raidSignup: { findUnique: vi.fn(async () => signup), updateMany: vi.fn(async () => ({ count: 1 })), createMany: vi.fn(async () => ({ count: 1 })) },
    raidCoreMember: { count: vi.fn(async () => coreSpots) }
  };
  let coreSpots = 0;
  const job = (extra: Partial<SignupAnswerJob> = {}): SignupAnswerJob => ({ raidId: "r1", memberId: "m1", status: "ACCEPTED", role: "HEALER", at: "2026-11-10T12:00:00.000Z", ...extra });
  const run = (...jobs: SignupAnswerJob[]) => applySignupAnswers(database as never, "g1", jobs);

  beforeEach(() => {
    vi.clearAllMocks();
    signup = null;
    coreSpots = 0;
    raid = { id: "r1", coreId: null, recruitingAt: null };
    raidService.signup.mockResolvedValue({ status: "SIGNED_UP" });
    raidService.cancelSignup.mockResolvedValue({});
  });

  it("signs a member up who has no signup, with the role they picked, and respects the signup deadline", async () => {
    const summary = await run(job());
    expect(raidService.signup).toHaveBeenCalledWith("r1", "g1", "m1", "HEALER", "AVAILABLE", undefined, true, false, { roleGuessed: false });
    expect(summary).toEqual({ applied: 1, unchanged: 0, failed: 0, changedRaidIds: ["r1"] });
    // Only a raid of this guild that is still planned and real is looked at.
    expect(database.raid.findFirst).toHaveBeenCalledWith({ where: { id: "r1", guildId: "g1", status: "PLANNED", isTest: false }, select: { id: true, coreId: true, recruitingAt: true } });
  });

  it("Tentative becomes a Maybe signup", async () => {
    await run(job({ status: "TENTATIVE" }));
    expect(raidService.signup).toHaveBeenCalledWith("r1", "g1", "m1", "HEALER", "MAYBE", undefined, true, false, { roleGuessed: false });
  });

  it("applies an answer given after the Discord signup last changed", async () => {
    signup = { status: "SIGNED_UP", role: "DPS", signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    const summary = await run(job({ role: "TANK" }));
    expect(raidService.signup).toHaveBeenCalledWith("r1", "g1", "m1", "TANK", "AVAILABLE", undefined, true, false, { roleGuessed: false });
    expect(summary.applied).toBe(1);
  });

  it("skips an answer older than the member's last Discord change", async () => {
    signup = { status: "SIGNED_UP", role: "DPS", signedUpAt: T("2026-11-10T13:00:00Z"), cancelledAt: null };
    const summary = await run(job({ role: "TANK" }));
    expect(raidService.signup).not.toHaveBeenCalled();
    expect(summary).toEqual({ applied: 0, unchanged: 1, failed: 0, changedRaidIds: [] });
  });

  it("does not undo a later cancellation on Discord with an older in-game signup, but a newer one signs up again", async () => {
    signup = { status: "CANCELLED", role: "DPS", signedUpAt: T("2026-11-09T10:00:00Z"), cancelledAt: T("2026-11-10T13:00:00Z") };
    expect((await run(job())).unchanged).toBe(1);
    expect(raidService.signup).not.toHaveBeenCalled();
    expect((await run(job({ at: "2026-11-10T14:00:00.000Z" }))).applied).toBe(1);
    expect(raidService.signup).toHaveBeenCalledTimes(1);
  });

  it("sending the same answer again changes nothing (the signup was written after the click)", async () => {
    signup = { status: "SIGNED_UP", role: "HEALER", signedUpAt: T("2026-11-10T12:00:05Z"), cancelledAt: null };
    expect((await run(job())).unchanged).toBe(1);
    // And an equal state with a newer click is not rewritten either (no churn, no new embed).
    signup = { status: "WAITLISTED", role: "HEALER", signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    expect((await run(job())).unchanged).toBe(1);
    expect(raidService.signup).not.toHaveBeenCalled();
  });

  it("a click made before the character was linked does not replace the sign-up of the member's other character", async () => {
    const row = { createdAt: T("2026-11-10T12:30:00Z"), isMain: false };
    const withCharacter = { ...database, character: { findUnique: vi.fn(async () => row) } };
    const go = (extra: Partial<SignupAnswerJob> = {}) => applySignupAnswers(withCharacter as never, "g1", [job({ role: "DPS", characterId: "alt", ...extra })]);
    signup = { status: "SIGNED_UP", role: "HEALER", characterId: "main", signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    expect((await go()).unchanged).toBe(1);
    expect((await go({ status: "DECLINED" })).unchanged).toBe(1);
    expect(raidService.signup).not.toHaveBeenCalled();
    expect(raidService.cancelSignup).not.toHaveBeenCalled();
    // Once linked, the later click is the member's own choice.
    expect((await go({ at: "2026-11-10T12:31:00.000Z" })).applied).toBe(1);
    // The same character, or a sign-up with no character by a member whose first character this is: applied as before.
    signup = { ...signup, characterId: "alt" };
    expect((await go()).applied).toBe(1);
    signup = { ...signup, characterId: null };
    expect((await go()).unchanged).toBe(1);
    row.isMain = true;
    expect((await go()).applied).toBe(1);
  });

  it("Can't cancels an active signup and does nothing when there is none", async () => {
    signup = { status: "SIGNED_UP", role: "DPS", signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    expect((await run(job({ status: "DECLINED" }))).applied).toBe(1);
    expect(raidService.cancelSignup).toHaveBeenCalledWith("r1", "g1", "m1");
    signup = null;
    expect((await run(job({ status: "DECLINED" }))).unchanged).toBe(1);
    expect(raidService.cancelSignup).toHaveBeenCalledTimes(1);
  });

  it("marks a player late from the game without moving them in the order, once, and only while the click is fresh", async () => {
    const at = new Date(Date.now() - 60_000).toISOString();
    signup = { status: "WAITLISTED", role: "HEALER", roleGuessed: true, late: false, signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    expect(await run(job({ at, late: true }))).toMatchObject({ applied: 1, changedRaidIds: ["r1"] });
    expect(raidService.signup).not.toHaveBeenCalled();
    expect(database.raidSignup.updateMany).toHaveBeenCalledWith({ where: { raidId: "r1", memberId: "m1", late: false, status: { not: "CANCELLED" } }, data: { late: true } });
    // Already so on Discord: nothing changes.
    database.raidSignup.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await run(job({ at, late: true }))).toMatchObject({ applied: 0, unchanged: 1 });
    // A click from days ago no longer undoes what Discord says.
    database.raidSignup.updateMany.mockClear();
    expect((await run(job({ at: new Date(Date.now() - 3 * 86_400_000).toISOString(), late: true }))).unchanged).toBe(1);
    expect(database.raidSignup.updateMany).not.toHaveBeenCalled();
    // With a new sign-up the mark follows it.
    signup = null;
    expect((await run(job({ at, late: true }))).applied).toBe(1);
    expect(raidService.signup).toHaveBeenCalledTimes(1);
    expect(database.raidSignup.updateMany).toHaveBeenCalledTimes(1);
  });

  it("keeps a core player's can't come even when they never signed up, so nobody waits for them", async () => {
    raid = { id: "r1", coreId: "core", recruitingAt: null };
    coreSpots = 1;
    expect(await run(job({ status: "DECLINED" }))).toMatchObject({ applied: 1, changedRaidIds: ["r1"] });
    const at = T("2026-11-10T12:00:00Z");
    expect(database.raidSignup.createMany).toHaveBeenCalledWith({ data: [{ raidId: "r1", memberId: "m1", status: "CANCELLED", role: "HEALER", signedUpAt: at, cancelledAt: at }], skipDuplicates: true });
    // Somebody who is not in the core: nothing to keep.
    coreSpots = 0;
    expect((await run(job({ status: "DECLINED" }))).unchanged).toBe(1);
    expect(database.raidSignup.createMany).toHaveBeenCalledTimes(1);
  });

  it("lets nobody into a private core raid from outside it by a click passed on or sent by a member's own companion", async () => {
    raid = { id: "r1", coreId: "core", recruitingAt: null };
    expect(await run(job({ insidersOnly: true }))).toMatchObject({ applied: 0, failed: 1 });
    // A "can't come" row does not open it either: an officer's removal leaves one.
    signup = { status: "CANCELLED", role: "DPS", signedUpAt: T("2026-11-09T10:00:00Z"), cancelledAt: T("2026-11-09T11:00:00Z") };
    expect(await run(job({ insidersOnly: true }))).toMatchObject({ applied: 0, failed: 1 });
    expect(raidService.signup).not.toHaveBeenCalled();
    // Down for it as a pug, in the core, an officer's own click, or a raid an officer recruits for: as before.
    signup = { status: "MAYBE", role: "HEALER", signedUpAt: T("2026-11-09T10:00:00Z"), cancelledAt: null };
    expect((await run(job({ insidersOnly: true }))).applied).toBe(1);
    signup = null;
    expect((await run(job())).applied).toBe(1);
    coreSpots = 1;
    expect((await run(job({ insidersOnly: true }))).applied).toBe(1);
    coreSpots = 0;
    raid = { id: "r1", coreId: "core", recruitingAt: new Date() };
    expect((await run(job({ insidersOnly: true }))).applied).toBe(1);
  });

  it("takes one answer per member from the uploader's own clicks and the ones they heard, the later one", () => {
    const own = job({ at: "2026-11-10T12:00:00.000Z" }), heard = job({ at: "2026-11-10T12:05:00.000Z", status: "DECLINED", insidersOnly: true });
    expect(mergeSignupJobs([own], [heard, job({ memberId: "m2" })])).toEqual([heard, job({ memberId: "m2" })]);
    expect(mergeSignupJobs([heard], [own])).toEqual([heard]);
  });

  it("keeps the signup's role when the answer names none, and falls back to DPS", async () => {
    signup = { status: "MAYBE", role: "TANK", signedUpAt: T("2026-11-10T11:00:00Z"), cancelledAt: null };
    const noRole: Record<string, unknown> = { ...job() };
    delete noRole["role"];
    await run(noRole as unknown as SignupAnswerJob);
    expect(raidService.signup).toHaveBeenLastCalledWith("r1", "g1", "m1", "TANK", "AVAILABLE", undefined, true, false, { roleGuessed: false });
    signup = null;
    await run(noRole as unknown as SignupAnswerJob);
    expect(raidService.signup).toHaveBeenLastCalledWith("r1", "g1", "m1", "DPS", "AVAILABLE", undefined, true, false, { roleGuessed: false });
  });

  it("counts a closed or missing raid and a refused signup as failed, without stopping the others", async () => {
    raid = null;
    expect((await run(job())).failed).toBe(1);
    raid = { id: "r1" };
    raidService.signup.mockRejectedValueOnce(new Error("Signups are closed for this raid.")).mockResolvedValueOnce({ status: "SIGNED_UP" });
    const summary = await run(job(), job({ raidId: "r1", memberId: "m2" }));
    expect(summary).toMatchObject({ applied: 1, failed: 1 });
    expect(await run(job({ at: "not a date" }))).toMatchObject({ failed: 1 });
  });

  it("reads a signup's last change from its cancellation when it was cancelled", () => {
    expect(lastSignupChange({ status: "CANCELLED", signedUpAt: T("2026-11-09T00:00:00Z"), cancelledAt: T("2026-11-10T00:00:00Z") })).toBe(T("2026-11-10T00:00:00Z").getTime());
    expect(lastSignupChange({ status: "SIGNED_UP", signedUpAt: T("2026-11-09T00:00:00Z"), cancelledAt: null })).toBe(T("2026-11-09T00:00:00Z").getTime());
  });
});

describe("Discord signups on their way to the addon", () => {
  it("turns signups into compact rows with the character's name, class, role and status", () => {
    const rows = addonSignupRows([
      { role: "TANK", status: "SIGNED_UP", signedUpAt: T("2026-11-10T10:00:00Z"), character: { name: "Ann", className: "Death Knight" } },
      { role: "HEALER", status: "MAYBE", signedUpAt: T("2026-11-10T10:05:00Z"), characterName: "Bea", member: { characters: [{ name: "Beamain", className: "Priest" }] } },
      { role: "DPS", status: "WAITLISTED", signedUpAt: T("2026-11-10T10:06:00Z"), member: { characters: [{ name: "Cy", className: "Rogue" }] } },
      { role: "DPS", status: "SIGNED_UP", signedUpAt: T("2026-11-10T10:07:00Z") },
      { role: "DPS", status: "CANCELLED", signedUpAt: T("2026-11-10T10:08:00Z"), characterName: "Gone" }
    ]);
    expect(rows).toEqual([
      { name: "Ann", role: "T", class: "DEATHKNIGHT", status: "S", at: Math.floor(T("2026-11-10T10:00:00Z").getTime() / 1000) },
      { name: "Bea", role: "H", class: "PRIEST", status: "M", at: Math.floor(T("2026-11-10T10:05:00Z").getTime() / 1000) },
      { name: "Cy", role: "D", class: "ROGUE", status: "W", at: Math.floor(T("2026-11-10T10:06:00Z").getTime() / 1000), kind: "M" }
    ]);
  });

  it("keeps a sign-up with no character under its Discord name (13 Dec 2026: Vaquero missing in game)", () => {
    const rows = addonSignupRows([
      { role: "DPS", status: "SIGNED_UP", signedUpAt: T("2026-12-11T10:00:00Z"), member: { displayName: "Vaquero 🤠", characters: [] } },
      { role: "DPS", status: "SIGNED_UP", signedUpAt: T("2026-12-11T10:01:00Z"), member: { displayName: "🎮🎮", characters: [] } }
    ]);
    expect(rows).toEqual([{ name: "Vaquero", role: "D", class: "", status: "S", at: Math.floor(T("2026-12-11T10:00:00Z").getTime() / 1000) }]);
    expect(discordName("  Ève  d'Arc-Ciel!! ")).toBe("Ève d'Arc-Ciel");
  });

  it("puts each of the nearest raids' signups in the raid list, and omits the key when nobody signed up", async () => {
    const signups = [{ role: "TANK", status: "SIGNED_UP", signedUpAt: T("2026-11-10T10:00:00Z"), character: { name: "Ann", className: "Warrior" } }];
    const database = { raid: { findMany: async () => [
      { id: "r1", title: "MC", scheduledAt: T("2026-11-12T02:00:00Z"), description: "", core: null, signups },
      { id: "r2", title: "BWL", scheduledAt: T("2026-11-13T02:00:00Z"), description: "", core: null, signups: [] }
    ] } };
    const rows = await upcomingRaidsForAddon(database as never, "g1", T("2026-11-10T00:00:00Z"));
    expect(rows[0]).toMatchObject({ id: "r1", signups: [{ name: "Ann", role: "T", class: "WARRIOR", status: "S" }] });
    expect(rows[1]).not.toHaveProperty("signups");
  });

  it("sends the names of who said can't come apart from the signup list, and writes them as out", async () => {
    const signups = [
      { role: "TANK", status: "SIGNED_UP", signedUpAt: T("2026-11-10T10:00:00Z"), character: { name: "Ann", className: "Warrior" } },
      { role: "DPS", status: "CANCELLED", signedUpAt: T("2026-11-10T10:01:00Z"), characterName: "Lebowski" },
      { role: "DPS", status: "CANCELLED", signedUpAt: T("2026-11-10T10:02:00Z"), member: { characters: [{ name: "Cy", className: "Rogue" }] } }
    ];
    const database = { raid: { findMany: async () => [{ id: "r1", title: "MC", scheduledAt: T("2026-11-12T02:00:00Z"), description: "", core: null, signups }] } };
    const [row] = await upcomingRaidsForAddon(database as never, "g1", T("2026-11-10T00:00:00Z"));
    expect(row).toMatchObject({ signups: [{ name: "Ann" }], out: ["Lebowski", "Cy"] });
    expect(row?.signups).toHaveLength(1);
    expect(raidOutToLua(["Lebowski", 'A"b', "", 3])).toBe(', out = { "Lebowski", "A\\"b" }');
    expect(raidOutToLua(undefined)).toBe("");
    const lua = standingsToLua({ updatedAt: "x", baseGp: 0, standings: [], nextRaid: null, raids: [{ id: "r1", title: "MC", at: "2026-11-12T02:00:00.000Z", core: null, note: "", out: ["Lebowski"] }] });
    expect(lua).toContain('note = "", out = { "Lebowski" } },');
  });

  it("sends the seats an officer set, who will be late, and a core's silent members on its own raid only (31 Dec 2026)", async () => {
    const member = (memberId: string, name: string, over: object = {}) => ({ memberId, bench: false, character: { name }, member: { characters: [] }, ...over });
    const raid = {
      id: "r1", title: "MC", scheduledAt: T("2026-11-12T02:00:00Z"), description: "", coreId: "core", recruitingAt: null as Date | null, tankLimit: 2, healerLimit: 0, dpsLimit: null, meleeLimit: 3, rangedLimit: null,
      core: { name: "Pull", members: [member("m1", "Ann"), member("m2", "Bea"), member("m3", "Cy"), member("m4", "Benchy", { bench: true }), member("m5", "x", { character: null, member: { characters: [{ name: "Mainy" }] } })] },
      signups: [
        { memberId: "m1", role: "TANK", status: "SIGNED_UP", late: true, signedUpAt: T("2026-11-10T10:00:00Z"), character: { name: "Ann", className: "Warrior" } },
        { memberId: "m3", role: "DPS", status: "CANCELLED", signedUpAt: T("2026-11-10T10:01:00Z"), characterName: "Cy" }
      ]
    };
    const read = async () => (await upcomingRaidsForAddon({ raid: { findMany: async () => [raid] } } as never, "g1", T("2026-11-10T00:00:00Z")))[0];
    const row = await read();
    expect(row).toMatchObject({ seats: { t: 2, h: 0, m: 3 }, silent: ["Bea", "Mainy"], crew: ["Ann", "Bea", "Cy", "Benchy", "Mainy"], out: ["Cy"], signups: [{ name: "Ann", late: true }] });
    const lua = standingsToLua({ updatedAt: "x", baseGp: 0, standings: [], nextRaid: null, raids: [], coreRaids: [row] });
    expect(lua).toContain(', "S", 1794304800, "", "L" } }, out = { "Cy" }, seats = { t = 2, h = 0, m = 3 }, silent = { "Bea", "Mainy" }, crew = { "Ann", "Bea", "Cy", "Benchy", "Mainy" } },');
    // A planned end is written only when the raid has one, and only when it is after the start.
    const withEnd = (endAt: string) => standingsToLua({ updatedAt: "x", baseGp: 0, standings: [], nextRaid: null, raids: [{ ...row, endAt }] });
    expect(lua).not.toContain("endAt");
    expect(withEnd("2026-11-12T05:30:00.000Z")).toContain(', endAt = "2026-11-12T05:30:00.000Z", core = ');
    // The bot sends it from the raid itself.
    expect((await upcomingRaidsForAddon({ raid: { findMany: async () => [{ ...raid, plannedEndAt: T("2026-11-12T05:30:00Z") }] } } as never, "g1", T("2026-11-10T00:00:00Z")))[0]).toMatchObject({ endAt: "2026-11-12T05:30:00.000Z" });
    expect(withEnd("2026-11-12T01:00:00.000Z")).not.toContain("endAt");
    expect(withEnd('2026" }')).not.toContain("endAt");
    // An officer recruits for it: the whole guild sees the raid, never who of the core has not answered.
    raid.recruitingAt = T("2026-11-10T09:00:00Z");
    expect(await read()).not.toHaveProperty("silent");
    expect(await read()).not.toHaveProperty("crew");
    expect(raidSeatsToLua({ t: -1, h: "2", d: 5000 })).toBe(", seats = { d = 100 }");
    expect(raidSeatsToLua(undefined)).toBe("");
  });

  it("names the unlinked event maker as leader and counts unlinked in-game answers (owner, 12 Dec 2026)", async () => {
    const signups = [{ role: "TANK", status: "SIGNED_UP", signedUpAt: T("2026-11-10T10:00:00Z"), character: { name: "Ann", className: "Warrior" } }];
    const database = { raid: { findMany: async () => [{
      id: "r1", title: "Raid", scheduledAt: T("2026-11-12T02:00:00Z"), description: "", core: null, signups, open: true, lootMethod: null, leaderMemberId: null,
      calendarUnlinked: ["Nekthrax [WARRIOR] \u{1F451}", "Bob [MAGE]?", "Ann", "Cy"]
    }] } };
    const [row] = await upcomingRaidsForAddon(database as never, "g1", T("2026-11-10T00:00:00Z"));
    expect(row).toMatchObject({ open: true, lead: "Nekthrax" });
    expect(row?.signups).toEqual([
      { name: "Ann", role: "T", class: "WARRIOR", status: "S", at: expect.any(Number) },
      { name: "Nekthrax", role: "D", class: "WARRIOR", status: "S", at: 0, kind: "M" },
      { name: "Bob", role: "D", class: "MAGE", status: "M", at: 0, kind: "R" },
      { name: "Cy", role: "D", class: "", status: "S", at: 0 }
    ]);
    expect(openRaidToLua(row)).toBe(', open = true, lead = "Nekthrax"');
  });

  it("writes the list into GuildedRaids for the addon, safely quoted, and nothing when empty", () => {
    const base = { updatedAt: "2026-11-10T00:00:00Z", baseGp: 0, standings: [], nextRaid: null };
    const signups = [{ name: 'An"n', role: "T", class: "DEATHKNIGHT", status: "S", at: 1790000000 }, { name: "Bea", role: "H", class: "PRIEST", status: "M", at: 1790000100 }];
    const lua = standingsToLua({ ...base, raids: [{ id: "r1", title: "MC", at: "2026-11-12T02:00:00.000Z", core: null, note: "", signups }] });
    expect(lua).toContain('note = "", signups = { { "An\\"n", "T", "DEATHKNIGHT", "S", 1790000000, "" }, { "Bea", "H", "PRIEST", "M", 1790000100, "" } } },');
    expect(standingsToLua({ ...base, raids: [{ id: "r2", title: "MC", at: "2026-11-12T02:00:00.000Z", core: null, note: "" }] })).not.toContain("signups");
    // Bad values are replaced, not written through.
    expect(raidSignupsToLua([{ name: "X", role: "Z", class: "bad;class", status: "?", at: "soon" }])).toBe(', signups = { { "X", "D", "", "S", 0, "" } }');
    // Melee or ranged DPS rides as a sixth value an older addon ignores.
    expect(raidSignupsToLua([{ name: "Mo", role: "D", class: "MAGE", status: "S", at: 1, kind: "R" }])).toBe(', signups = { { "Mo", "D", "MAGE", "S", 1, "R" } }');
    expect(raidSignupsToLua([{ role: "T" }, null])).toBe("");
  });
});

describe("private core raids in the standings file", () => {
  it("are written apart from GuildedRaids, with the names to invite only for their maker", () => {
    const base = { updatedAt: "2026-12-27T00:00:00Z", baseGp: 0, standings: [], nextRaid: null };
    const raid = { id: "c1", title: "Core night", at: "2026-12-30T00:00:00.000Z", core: "Pull", note: "" };
    const lua = standingsToLua({ ...base, raids: [], coreRaids: [{ ...raid, make: true, invite: ['An"n', 3, ""] }, { ...raid, id: "c2", invite: ["Bea"] }] });
    expect(lua).toContain("GuildedRaids = nil");
    expect(lua).toContain('GuildedCoreRaids = {\n  { id = "c1", title = "Core night", at = "2026-12-30T00:00:00.000Z", core = "Pull", note = "", make = true, invite = { "An\\"n" } },');
    expect(lua).not.toContain("Bea");
    expect(standingsToLua({ ...base, raids: [raid] })).toContain("GuildedCoreRaids = nil");
  });
});

describe("the in-game answers the companion uploads", () => {
  let dir = "";
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

  const LUA = `
GuildedDB = {
  ["guildKey"] = "Quebec Gold-Forever",
  ["signupAnswers"] = {
    ["r1"] = { ["status"] = "ACCEPTED", ["role"] = "HEALER", ["at"] = 1790000000, ["name"] = "Kev", ["late"] = true },
    ["r2"] = { ["status"] = "DECLINED", ["at"] = 1790000100, ["name"] = "Kev", ["late"] = "yes" },
    ["bad id!"] = { ["status"] = "ACCEPTED", ["at"] = 1790000000, ["name"] = "Kev" },
    ["r3"] = { ["status"] = "SOON", ["at"] = 1790000000, ["name"] = "Kev" },
    ["r4"] = { ["status"] = "ACCEPTED", ["role"] = "WIZARD", ["at"] = 1790000000, ["name"] = "Kev" },
  },
  ["sharedAnswers"] = {
    ["r1"] = { ["Ann"] = { ["status"] = "TENTATIVE", ["role"] = "DPS", ["kind"] = "R", ["at"] = 1790000200, ["late"] = false, ["savedAt"] = 1790000300 },
      ["Bea"] = { ["status"] = "MAYBE", ["at"] = 1790000200 } },
    ["bad id!"] = { ["Ann"] = { ["status"] = "ACCEPTED", ["at"] = 1790000000 } },
  },
  ["exports"] = { ["2026-10-01T19:00:00Z"] = true },
}
`;

  it("sends each valid answer with its time, and the bot's schema accepts it", async () => {
    dir = await mkdtemp(join(tmpdir(), "qg-signup-"));
    const file = join(dir, "Guilded.lua");
    await writeFile(file, LUA, "utf8");
    const snapshot = parseAddonSnapshot(await readAddonExport(file, "Forever"));
    const byRaid = Object.fromEntries(snapshot.signupAnswers.map((row) => [row.raidId, row]));
    expect(Object.keys(byRaid).sort()).toEqual(["r1", "r2", "r4"]);
    expect(byRaid["r1"]).toMatchObject({ character: "Kev", realm: "Forever", status: "ACCEPTED", role: "HEALER", late: true });
    expect(byRaid["r2"]).not.toHaveProperty("late");
    expect(byRaid["r1"]!.at.getTime()).toBe(1790000000 * 1000);
    expect(byRaid["r2"]).toMatchObject({ status: "DECLINED" });
    // What guildmates answered in game, heard by this PC's addon, goes apart: the bot takes it from an officer only.
    expect(snapshot.relayedAnswers).toEqual([{ raidId: "r1", character: "Ann", realm: "Forever", status: "TENTATIVE", role: "DPS", kind: "R", late: false, at: new Date(1790000200 * 1000) }]);
    // A role the bot does not know is dropped by the schema's row check, never sent as something else.
    expect(byRaid["r4"]?.role).toBeUndefined();
  });

  it("sends nothing when the player never answered", async () => {
    dir = await mkdtemp(join(tmpdir(), "qg-signup-"));
    const file = join(dir, "Guilded.lua");
    await writeFile(file, `GuildedDB = { ["exports"] = {} }`, "utf8");
    expect((await readAddonExport(file, "Forever")).signupAnswers).toBeUndefined();
  });

  it("leaves one malformed answer out of a snapshot instead of rejecting the upload", () => {
    const snapshot = parseAddonSnapshot({ source: "t", exportedAt: "2026-11-10T00:00:00Z", signupAnswers: [
      { raidId: "r1", character: "Kev", realm: "Forever", status: "ACCEPTED", at: "2026-11-10T12:00:00Z" },
      { raidId: "no good", character: "Kev", realm: "Forever", status: "ACCEPTED", at: "2026-11-10T12:00:00Z" }
    ] });
    expect(snapshot.signupAnswers).toHaveLength(1);
    expect(snapshot.rejected).toEqual([expect.objectContaining({ section: "signupAnswers" })]);
  });
});

describe("open raids in the addon sync (December 2026)", () => {
  it("writes open, the loot method and the leader for open raids only", () => {
    expect(openRaidToLua({ open: true, loot: "MS_OS", lead: "Thrak" })).toBe(', open = true, loot = "MS_OS", lead = "Thrak"');
    expect(openRaidToLua({ open: true })).toBe(", open = true");
    expect(openRaidToLua({ open: true, loot: "bad;loot" })).toBe(", open = true");
    expect(openRaidToLua({ core: "Tuesday" })).toBe("");
  });

  it("uploads Lead pressed in game, and the bot keeps it only on a sign-up", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-lead-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["signupAnswers"] = { ["r1"] = { ["status"] = "ACCEPTED", ["role"] = "TANK", ["at"] = 1790000000, ["name"] = "Kev", ["lead"] = true } }, ["exports"] = {} }`, "utf8");
      const snapshot = parseAddonSnapshot(await readAddonExport(file, "Forever"));
      expect(snapshot.signupAnswers[0]).toMatchObject({ raidId: "r1", lead: true });
      const characters = [{ id: "c1", name: "Kev", realm: "Forever", memberId: "m1" }];
      expect(planSignupAnswers(snapshot.signupAnswers, characters)[0]).toMatchObject({ lead: true });
      expect(planSignupAnswers([{ ...snapshot.signupAnswers[0]!, status: "DECLINED" }], characters)[0]).not.toHaveProperty("lead");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("volunteers a fresh Lead request after applying the answer, never an old one", async () => {
    const database = { raid: { findFirst: vi.fn(async () => ({ id: "r1" })) }, raidSignup: { findUnique: vi.fn(async () => ({ status: "SIGNED_UP", role: "TANK", signedUpAt: new Date(), cancelledAt: null })) } };
    openRaid.volunteerToLead.mockClear();
    const fresh = new Date().toISOString();
    const summary = await applySignupAnswers(database as never, "g1", [{ raidId: "r1", memberId: "m1", status: "ACCEPTED", role: "TANK", at: fresh, lead: true }]);
    expect(openRaid.volunteerToLead).toHaveBeenCalledWith(database, "r1", "g1", "m1");
    expect(summary.changedRaidIds).toEqual(["r1"]);
    openRaid.volunteerToLead.mockClear();
    await applySignupAnswers(database as never, "g1", [{ raidId: "r1", memberId: "m1", status: "ACCEPTED", role: "TANK", at: "2026-01-01T00:00:00.000Z", lead: true }]);
    expect(openRaid.volunteerToLead).not.toHaveBeenCalled();
  });
});
