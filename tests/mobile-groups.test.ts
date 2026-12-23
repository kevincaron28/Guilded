import { describe, expect, it, vi } from "vitest";
import { createGroupFor, groupsFor, joinGroupFor, leaveGroupFor, setRulesetFor, type GroupsService } from "../src/services/mobile-groups.js";

const now = new Date("2026-12-10T20:00:00Z");
const member = { id: "m1", guildId: "g1", displayName: "Kev", guild: { name: "Québec Gold", gameEdition: "forever" } };
const group = (over: Record<string, unknown> = {}) => ({
  id: "grp1", guildId: "g1", title: "Deadmines tonight", kind: "DUNGEON", activity: null, maxSize: 5, minLevel: 15, maxLevel: 20, leaderId: "m2", status: "OPEN",
  createdAt: new Date("2026-12-10T18:00:00Z"),
  signups: [{ memberId: "m2", role: "TANK", status: "SIGNED_UP", member: { id: "m2", displayName: "Leader", characters: [{ name: "Borin", displayName: null }] } }], ...over
});
function db(options: { member?: unknown; groups?: unknown[]; settings?: unknown; board?: unknown; open?: unknown[] } = {}) {
  return {
    member: { findFirst: vi.fn().mockResolvedValue("member" in options ? options.member : member) },
    character: { findMany: vi.fn().mockResolvedValue([{ name: "Mira", displayName: null, className: "Mage", level: 60, raidRole: "DPS" }]) },
    dungeonGroup: {
      findMany: vi.fn(async ({ select }: { select?: unknown }) => select ? options.open ?? [] : options.groups ?? [group()]),
      findFirst: vi.fn(async () => (options.groups ?? [group()])[0])
    },
    guildSettings: { findUnique: vi.fn().mockResolvedValue("settings" in options ? options.settings : { dungeonSignupChannelId: "chan1", unifiedGroupFinder: true, language: "fr" }) },
    pugRequest: { findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null) },
    pugBoardGuild: { findUnique: vi.fn().mockResolvedValue(options.board ?? null) },
    pugBlock: { findMany: vi.fn().mockResolvedValue([]) },
    pugSignup: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) }
  };
}
const service = (): GroupsService & { join: ReturnType<typeof vi.fn>; leave: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> } => ({
  create: vi.fn(async (input: { title: string }) => ({ id: "new1", ...input })),
  join: vi.fn(async () => ({ group: group(), signup: { status: "SIGNED_UP" }, promoted: [] })),
  leave: vi.fn(async () => ({ removed: {}, promoted: [{ role: "TANK", member: { discordUserId: "d9" } }] }))
}) as never;
const base = { guildDiscordId: "123456" };

describe("groups from the phone", () => {
  it("lists open groups with slots, names and my characters for a member", async () => {
    const answer = await groupsFor(db() as never, "user", "123456", () => true, now);
    expect(answer?.groups).toHaveLength(1);
    expect(answer?.groups[0]).toMatchObject({ id: "grp1", kind: "dungeon", activity: "DUNGEON", filled: 1, mine: false, joined: null, slots: { TANK: { filled: 1, wanted: 1 }, HEALER: { filled: 0, wanted: 1 }, DPS: { filled: 0, wanted: 3 } }, members: [{ name: "Borin", role: "TANK", waitlisted: false }] });
    expect(answer?.characters).toMatchObject([{ name: "Mira", className: "Mage", level: 60, role: "DPS", needsRuleset: true, hardcore: false }]);
    expect(answer?.groups[0]).toMatchObject({ dungeon: "Deadmines", visibility: "guild", guild: { name: "Québec Gold", mine: true }, openRoles: ["HEALER", "DPS"], members: [{ name: "Borin", leader: true, guildmate: true }] });
    expect(answer?.pugBoard).toBe(false);
  });
  it("answers nothing to a non-member or a server the pilot does not serve, and hides expired groups", async () => {
    expect(await groupsFor(db({ member: null }) as never, "user", "123456", () => true, now)).toBeNull();
    expect(await groupsFor(db() as never, "user", "123456", () => false, now)).toBeNull();
    expect(await groupsFor(db() as never, "user", "nope", () => true, now)).toBeNull();
    const old = group({ createdAt: new Date("2026-12-09T10:00:00Z") });
    expect((await groupsFor(db({ groups: [old] }) as never, "user", "123456", () => true, now))?.groups).toEqual([]);
  });
  it("joins with my own character and role, and reports a waitlist", async () => {
    const groups = service();
    const outcome = await joinGroupFor(db() as never, groups, "user", { ...base, kind: "dungeon", groupId: "grp1", character: "mira", role: "dps" }, () => true, now);
    expect(outcome).toMatchObject({ status: "ok", waitlisted: false, groupId: "grp1", guildId: "g1" });
    expect(groups.join).toHaveBeenCalledWith("grp1", "g1", "m1", "DPS");
    groups.join.mockResolvedValueOnce({ group: group(), signup: { status: "WAITLISTED" }, promoted: [] });
    expect(await joinGroupFor(db() as never, groups, "user", { ...base, kind: "dungeon", groupId: "grp1", character: "Mira", role: "DPS" }, () => true, now)).toMatchObject({ status: "ok", waitlisted: true });
  });
  it("refuses bad input, a stranger, someone else's character, a wrong kind and closed groups", async () => {
    const groups = service();
    const join = (body: Record<string, unknown>, database = db()) => joinGroupFor(database as never, groups, "user", { ...base, ...body }, () => true, now);
    expect(await join({ kind: "x", groupId: "grp1", character: "Mira", role: "DPS" })).toEqual({ status: "invalid" });
    expect(await join({ kind: "dungeon", groupId: "grp1", character: "Mira", role: "BARD" })).toEqual({ status: "invalid" });
    expect(await join({ kind: "dungeon", groupId: "grp1", character: "Mira", role: "DPS" }, db({ member: null }))).toEqual({ status: "gone" });
    expect(await join({ kind: "dungeon", groupId: "grp1", character: "Someone", role: "DPS" })).toMatchObject({ status: "refused" });
    expect(await join({ kind: "pvp", groupId: "grp1", character: "Mira", role: "DPS" })).toEqual({ status: "gone" });
    expect(await join({ kind: "dungeon", groupId: "grp1", character: "Mira", role: "DPS" }, db({ groups: [group({ status: "CLOSED" })] }))).toEqual({ status: "gone" });
    expect(groups.join).not.toHaveBeenCalled();
    groups.join.mockRejectedValueOnce(new Error("That dungeon group is closed."));
    expect(await join({ kind: "dungeon", groupId: "grp1", character: "Mira", role: "DPS" })).toEqual({ status: "refused", message: "That dungeon group is closed." });
  });
  it("leaves a group and returns the waitlist promotions to tell", async () => {
    const outcome = await leaveGroupFor(db() as never, service(), "user", { ...base, kind: "dungeon", groupId: "grp1" });
    expect(outcome).toMatchObject({ status: "ok", promoted: [{ discordUserId: "d9", role: "TANK", title: "Deadmines tonight" }] });
    expect(await leaveGroupFor(db({ member: null }) as never, service(), "user", { ...base, kind: "dungeon", groupId: "grp1" })).toEqual({ status: "gone" });
  });
  it("posts a dungeon group in the finder channel with me in it", async () => {
    const groups = service();
    const outcome = await createGroupFor(db() as never, groups, "user", { ...base, kind: "dungeon", dungeon: "Deadmines", when: "tonight 9pm", note: "need tank", role: "HEALER", character: "Mira" }, () => true, now);
    expect(outcome).toMatchObject({ status: "ok", groupId: "new1", channelId: "chan1", lang: "fr" });
    expect(groups.create.mock.calls[0]![0]).toMatchObject({ guildId: "g1", leaderId: "m1", channelId: "chan1", kind: "DUNGEON", title: "Deadmines, tonight 9pm, need tank", size: 5 });
    expect(groups.join).toHaveBeenCalledWith("new1", "g1", "m1", "HEALER");
  });
  it("posts a PvP group, validates the form, and refuses a stranger, no channel and too many open groups", async () => {
    const groups = service();
    const create = (body: Record<string, unknown>, database = db()) => createGroupFor(database as never, groups, "user", { ...base, ...body }, () => true, now);
    expect(await create({ kind: "pvp", activity: "arena", size: 3 })).toMatchObject({ status: "ok" });
    expect(groups.create.mock.calls[0]![0]).toMatchObject({ kind: "PVP", activity: "arena", size: 3, title: "Arena" });
    expect(await create({ kind: "dungeon" })).toEqual({ status: "invalid" });
    expect(await create({ kind: "party" })).toEqual({ status: "invalid" });
    expect(await create({ kind: "pvp", role: "BARD" })).toEqual({ status: "invalid" });
    expect(await create({ kind: "pvp" }, db({ member: null }))).toEqual({ status: "gone" });
    expect(await create({ kind: "pvp" }, db({ settings: { dungeonSignupChannelId: null } }))).toMatchObject({ status: "refused" });
    const open = [1, 2].map(() => ({ kind: "PVP", createdAt: new Date("2026-12-10T19:00:00Z") }));
    expect(await create({ kind: "pvp" }, db({ open }))).toMatchObject({ status: "refused" });
    expect(groups.create).toHaveBeenCalledTimes(1);
  });
  it("lists the PUG board for a guild that takes part, and withdraws a pending sign-up", async () => {
    const database = db({ board: { guildId: "g1" } });
    database.pugRequest.findMany.mockResolvedValue([{ id: "pug1", guildId: "g2", raidTitle: "Molten Core", scheduledAt: new Date("2026-12-12T01:00:00Z"), expiresAt: new Date("2026-12-12T01:00:00Z"), note: null, wantTank: 1, wantHealer: 0, wantDps: 2,
      guild: { name: "Other", discordId: "999999" }, signups: [{ role: "DPS", status: "ACCEPTED", discordUserId: "u2" }, { role: "TANK", status: "PENDING", discordUserId: "user" }] }]);
    const answer = await groupsFor(database as never, "user", "123456", () => true, now);
    expect(answer?.pugs).toEqual([expect.objectContaining({ id: "pug1", guildName: "Other", open: { TANK: 1, HEALER: 0, DPS: 1 }, joined: { role: "TANK", status: "PENDING" } })]);
    const left = await leaveGroupFor(database as never, service(), "user", { ...base, kind: "pug", groupId: "pug1" });
    expect(left).toMatchObject({ status: "ok" });
    expect(database.pugSignup.deleteMany).toHaveBeenCalledWith({ where: { requestId: "pug1", discordUserId: "user", status: "PENDING" } });
    database.pugSignup.deleteMany.mockResolvedValue({ count: 0 });
    expect(await leaveGroupFor(database as never, service(), "user", { ...base, kind: "pug", groupId: "pug1" })).toMatchObject({ status: "refused" });
  });
  it("finder stage 1: lists only the characters that could join, with scores, and refuses a character that cannot", async () => {
    const database = db({ groups: [group({ minLevel: 15, maxLevel: 20, faction: "HORDE", ruleset: "americas:pvp" })] });
    database.character.findMany = vi.fn().mockResolvedValue([
      { id: "c1", name: "Mira", displayName: null, className: "Mage", level: 18, raidRole: "DPS", realm: "CAMWOW US2 Realm 4 PvP", race: "Orc", ruleset: null },
      { id: "c2", name: "Elda", displayName: null, className: "Priest", level: 18, raidRole: "HEALER", realm: "", race: "Human", ruleset: null },
      { id: "c3", name: "Grom", displayName: null, className: "Warrior", level: 40, raidRole: "TANK", realm: "", race: "Tauren", ruleset: "pvp" }
    ]);
    const scores = { of: (name: string, role: string | null) => name === "Borin" ? { rating: 530, dungeon: 120, grade: role === "TANK" ? 64 : null } : { rating: null, dungeon: null, grade: null } };
    const answer = await groupsFor(database as never, "user", "123456", () => true, now, async () => scores);
    expect(answer?.groups[0]).toMatchObject({ fits: ["Mira"], unfit: { Elda: "faction", Grom: "level" }, members: [{ name: "Borin", rating: 530, dungeonRating: 120, grade: 64 }] });
    expect(answer?.characters.find(c => c.name === "Mira")).toMatchObject({ ruleset: "americas:pvp", needsRuleset: false, faction: "HORDE" });
    expect(answer?.characters.find(c => c.name === "Elda")).toMatchObject({ needsRuleset: true, faction: "ALLIANCE" });
    const groups = service();
    database.dungeonGroup.findFirst = vi.fn(async (args: { where: { signups?: unknown } }) => args.where.signups ? null : group({ minLevel: 15, maxLevel: 20, faction: "HORDE", ruleset: "americas:pvp" })) as never;
    expect(await joinGroupFor(database as never, groups, "user", { ...base, kind: "dungeon", groupId: "grp1", character: "Elda", role: "HEALER" }, () => true, now)).toMatchObject({ status: "refused", message: expect.stringContaining("other faction") });
    expect(groups.join).not.toHaveBeenCalled();
    expect(await joinGroupFor(database as never, groups, "user", { ...base, kind: "dungeon", groupId: "grp1", character: "Mira", role: "DPS" }, () => true, now)).toMatchObject({ status: "ok" });
    expect(groups.join).toHaveBeenCalledWith("grp1", "g1", "m1", "DPS", "c1");
  });
  it("finder stage 1: a new listing carries the dungeon, the leader's character and the leader's wishes", async () => {
    const database = db();
    database.character.findMany = vi.fn().mockResolvedValue([{ id: "c1", name: "Mira", displayName: null, className: "Mage", level: 18, realm: "", race: "Orc", ruleset: "pvp" }]);
    const groups = service();
    await createGroupFor(database as never, groups, "user", { ...base, kind: "dungeon", dungeon: "Deadmines", role: "DPS", character: "Mira", minRating: 300, minGrade: 50, voiceOptional: true, note: "fast" }, () => true, now);
    expect(groups.create.mock.calls[0]![0]).toMatchObject({ dungeonName: "Deadmines", leaderCharacterId: "c1", ruleset: "?:pvp", faction: "HORDE", minRating: 300, minGrade: 50, voiceOptional: true });
    expect(groups.join).toHaveBeenCalledWith("new1", "g1", "m1", "DPS", "c1");
    await createGroupFor(database as never, groups, "user", { ...base, kind: "dungeon", dungeon: "Deadmines", minRating: -4, minGrade: 500, voiceOptional: "yes" }, () => true, now);
    expect(groups.create.mock.calls[1]![0]).not.toHaveProperty("minRating");
    expect(groups.create.mock.calls[1]![0]).not.toHaveProperty("minGrade");
    expect(groups.create.mock.calls[1]![0]).not.toHaveProperty("voiceOptional");
  });
  it("finder stage 1: saves the ruleset of my own character only", async () => {
    const database = { ...db(), character: { findMany: vi.fn().mockResolvedValue([{ id: "c1", name: "Lebowski", displayName: null }]), update: vi.fn().mockResolvedValue({}) } };
    expect(await setRulesetFor(database as never, "user", { ...base, character: "lebowski", ruleset: "RPPVP" })).toEqual({ status: "ok", guildId: "g1" });
    expect(database.character.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { ruleset: "rppvp" } });
    expect(await setRulesetFor(database as never, "user", { ...base, character: "Lebowski", ruleset: "pve" })).toEqual({ status: "invalid" });
    expect(await setRulesetFor(database as never, "user", { ...base, character: "Someone", ruleset: "pvp" })).toMatchObject({ status: "refused" });
  });
});
