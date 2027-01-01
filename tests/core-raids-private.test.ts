/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord and the database */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { recruitScreen, stoppedNote } from "../src/commands/raid-recruit.js";
import { corePrivateChannel, isPrivateRaid, maySeeRaid, raidPingChannel, raidPostChannels, raidViewers, visibleRaidWhere } from "../src/services/core-privacy.js";
import { addAbsence, applyAbsencesToRaid } from "../src/services/mobile-absences.js";
import { raidLootFor } from "../src/services/mobile-raid-loot.js";
import { officerRaidRoster } from "../src/services/mobile-raid-officer.js";
import { raidRecapFor } from "../src/services/mobile-raid-recap.js";
import { syncRaidPosts } from "../src/services/raid-signup-posts.js";
import { startRecruiting, stopRecruiting, type RecruitState } from "../src/services/raid-recruit.js";
import { createRaidService } from "../src/services/raid.js";
import { withTransactionMock } from "./helpers/transaction.js";

// Owner, 27 December 2026: a raid core's raids are the core's. They reach the guild's public sign-up channel only when an
// officer asks to recruit, and leave it again when recruiting stops.

const settings = { raidSignupChannelId: "public", coreChannelId: "rosters", notifyChannelId: "news", wowChatChannelId: "chat" };
const core = { signupChannelId: "core-signups", chatChannelId: "core-chat" };
const now = new Date();

function world(over: Record<string, unknown> = {}) {
  const raid: any = { id: "raid", guildId: "guild", coreId: "core", recruitingAt: null, status: "PLANNED", scheduledAt: new Date(now.getTime() + 86_400_000),
    signupChannelId: null, signupMessageId: null, mirrorSignupChannelId: null, mirrorSignupMessageId: null, ...over };
  const posts = new Map<string, Set<string>>();
  const sent: string[] = [];
  const edited: string[] = [];
  const refuse = new Set<string>();
  let n = 0;
  const messages = (id: string) => posts.get(id) ?? posts.set(id, new Set()).get(id)!;
  const unknown = () => Object.assign(new Error("Unknown Message"), { code: 10008 });
  const guild = { channels: { fetch: async (id: string) => ({ isTextBased: () => true,
    send: async () => { const message = `m${++n}`; messages(id).add(message); sent.push(id); return { id: message, edit: async () => { edited.push(id); } }; },
    messages: {
      fetch: async (message: string) => { if (!messages(id).has(message)) throw unknown(); return { id: message, edit: async () => { edited.push(id); } }; },
      delete: async (message: string) => { if (refuse.has(id)) throw Object.assign(new Error("Missing Access"), { code: 50001 }); if (!messages(id).delete(message)) throw unknown(); }
    } }) } };
  const database = { raid: { updateMany: async ({ data }: any) => { Object.assign(raid, data); } } };
  const sync = (home: any = core) => {
    const channels = raidPostChannels(raid, home, settings);
    return syncRaidPosts(guild as never, database as never, { ...raid }, channels.main, channels.core, { embeds: [], components: [] }, undefined,
      { privateRaid: isPrivateRaid(raid), recruiting: !!raid.coreId && !isPrivateRaid(raid) });
  };
  return { raid, posts, sent, edited, refuse, messages, sync };
}

describe("a core raid's sign-up post", () => {
  it("never reaches the public channel without the recruit choice, however often it is refreshed", async () => {
    const w = world();
    for (let i = 0; i < 4; i++) await w.sync();
    expect(w.sent).toEqual(["core-signups"]);
    expect(w.raid).toMatchObject({ signupChannelId: "core-signups", mirrorSignupChannelId: null });
    // Not while it runs, ends or is cancelled either.
    for (const status of ["ACTIVE", "COMPLETED", "CANCELLED"]) { w.raid.status = status; await w.sync(); }
    expect(w.sent).not.toContain("public");
  });

  it("goes public when an officer recruits, and only the core keeps it when recruiting stops", async () => {
    const w = world();
    await w.sync();
    w.raid.recruitingAt = now;
    await w.sync();
    expect(w.messages("public").size).toBe(1);
    expect(w.messages("core-signups").size).toBe(1);
    w.raid.recruitingAt = null;
    await w.sync(); await w.sync();
    expect(w.messages("public").size).toBe(0);
    expect(w.messages("core-signups").size).toBe(1);
    expect(w.sent).toEqual(["core-signups", "public"]);
  });

  it("takes down a public post made before this change, and does not bring back one deleted by hand", async () => {
    const leaked = world({ signupChannelId: "public", signupMessageId: "old", mirrorSignupChannelId: "core-signups", mirrorSignupMessageId: "own" });
    leaked.messages("public").add("old"); leaked.messages("core-signups").add("own");
    await leaked.sync();
    expect(leaked.messages("public").size).toBe(0);
    expect(leaked.sent).toEqual([]);
    expect(leaked.raid).toMatchObject({ signupChannelId: "core-signups", signupMessageId: "own", mirrorSignupMessageId: null });
    const byHand = world({ signupChannelId: "public", signupMessageId: "old", mirrorSignupChannelId: "core-signups", mirrorSignupMessageId: "own" });
    byHand.messages("core-signups").add("own");
    await byHand.sync();
    expect(byHand.sent).toEqual([]);
  });

  it("keeps trying to remove a public post Discord refuses to delete, and still posts in the core", async () => {
    const w = world({ signupChannelId: "public", signupMessageId: "old" });
    w.messages("public").add("old"); w.refuse.add("public");
    await expect(w.sync()).rejects.toThrow("Missing Access");
    expect(w.raid).toMatchObject({ signupChannelId: "core-signups", mirrorSignupChannelId: "public", mirrorSignupMessageId: "old" });
    w.refuse.clear();
    await w.sync();
    expect(w.messages("public").size).toBe(0);
    expect(w.raid.mirrorSignupMessageId).toBeNull();
  });

  it("reads a recruiting post deleted by hand as stop: nothing is sent again", async () => {
    const w = world({ recruitingAt: now });
    await w.sync();
    w.messages("public").clear();
    expect(await w.sync()).toBe("public-post-deleted");
    expect(w.sent.filter((id) => id === "public")).toHaveLength(1);
  });

  it("uses the core's private chat without a sign-up channel, and posts nowhere rather than in public without either", async () => {
    const chat = world();
    await chat.sync({ signupChannelId: null, chatChannelId: "core-chat" });
    expect(chat.sent).toEqual(["core-chat"]);
    const none = world();
    await expect(none.sync({ signupChannelId: null, chatChannelId: null })).resolves.toBe("synced");
    expect(none.sent).toEqual([]);
    // A core pointed at a channel the whole guild uses has no channel of its own.
    for (const shared of Object.values(settings)) expect(corePrivateChannel({ signupChannelId: shared, chatChannelId: null }, settings)).toBeNull();
  });

  it("keeps the post in the core's chat up to date while recruiting, and makes no second one there when it stops", async () => {
    const w = world(), chatOnly = { signupChannelId: null, chatChannelId: "core-chat" };
    await w.sync(chatOnly);
    w.raid.recruitingAt = now;
    await w.sync(chatOnly); await w.sync(chatOnly);
    expect(w.edited.filter((id) => id === "core-chat")).toHaveLength(2);
    expect([w.messages("core-chat").size, w.messages("public").size]).toEqual([1, 1]);
    w.raid.recruitingAt = null;
    await w.sync(chatOnly);
    expect([w.messages("core-chat").size, w.messages("public").size]).toEqual([1, 0]);
    expect(w.sent).toEqual(["core-chat", "public"]);
  });

  it("leaves a raid with no core as it was", async () => {
    const w = world({ coreId: null });
    await w.sync(null);
    expect(w.sent).toEqual(["public"]);
  });

  it("pings a private raid's players beside its own post, never in the guild's channel", () => {
    const raid = { coreId: "core", recruitingAt: null };
    expect(raidPingChannel({ ...raid, signupChannelId: "core-signups" }, settings)).toBe("core-signups");
    expect(raidPingChannel({ ...raid, signupChannelId: null }, settings)).toBeNull();
    expect(raidPingChannel({ ...raid, signupChannelId: "public" }, settings)).toBeNull();
    expect(raidPingChannel({ coreId: null, recruitingAt: null, signupChannelId: null }, settings)).toBe("public");
  });
});

describe("recruiting for a core raid", () => {
  function store(over: Record<string, unknown> = {}, channel: string | null = "public") {
    const raid: any = { id: "raid", title: "Molten Core", coreId: "core", status: "PLANNED", scheduledAt: new Date(now.getTime() + 86_400_000), recruitingAt: null, publicPug: false, ...over };
    const request = { id: "pug", status: "OPEN", guildId: "guild", noticeMessageId: null };
    const db: any = {
      raid: { findFirst: vi.fn(async () => ({ ...raid })), update: vi.fn(async ({ data }: any) => Object.assign(raid, data)), updateMany: vi.fn(async ({ data }: any) => { Object.assign(raid, data); }) },
      guildSettings: { findUnique: vi.fn(async () => ({ raidSignupChannelId: channel })) }, auditLog: { create: vi.fn(async () => ({})) },
      raidSignup: { count: vi.fn(async () => 2), createMany: vi.fn(async ({ data }: any) => ({ count: data.length })) },
      memberAbsence: { findMany: vi.fn(async () => [{ memberId: "away" }]) }, raidAllianceSignup: { deleteMany: vi.fn(async () => ({ count: 1 })) },
      pugRequest: { findMany: vi.fn(async () => request.status === "OPEN" ? [request] : []), updateMany: vi.fn(async ({ data }: any) => { Object.assign(request, data); return { count: 1 }; }), findUnique: vi.fn(async () => null) },
      pugPost: { findMany: vi.fn(async () => []) }, pugBoardGuild: { findMany: vi.fn(async () => []) }, pugBlock: { findMany: vi.fn(async () => []) }
    };
    return { raid, request, db };
  }

  it("starts only for an upcoming core raid with a public channel to post in", async () => {
    const input = { guildId: "guild", raidId: "raid", by: "officer" };
    const ok = store();
    expect(await startRecruiting(ok.db, input, now)).toBe("started");
    expect(ok.raid).toMatchObject({ recruitingAt: now, recruitingBy: "officer" });
    expect(await startRecruiting(ok.db, input, now)).toBe("already");
    expect(await startRecruiting(store({ coreId: null }).db, input, now)).toBe("no-core");
    expect(await startRecruiting(store({ status: "CANCELLED" }).db, input, now)).toBe("closed");
    expect(await startRecruiting(store({}, null).db, input, now)).toBe("no-channel");
  });

  it("stops everything public at once: the post, the public sharing and the request to other guilds", async () => {
    const s = store({ recruitingAt: now, publicPug: true });
    expect(await stopRecruiting(s.db, { guildId: "guild", raidId: "raid", by: "officer" })).toEqual({ stopped: true, outsiders: 2, unshared: false });
    expect(s.raid).toMatchObject({ recruitingAt: null, publicPug: false });
    expect(s.request.status).toBe("CLOSED");
  });

  it("takes the raid off the alliance too, and leaves the copies' records for the post's refresh to take them down", async () => {
    const s = store({ recruitingAt: now, allianceId: "alliance" });
    expect(await stopRecruiting(s.db, { guildId: "guild", raidId: "raid", by: "officer" })).toMatchObject({ stopped: true, unshared: true });
    expect(s.raid).toMatchObject({ recruitingAt: null, allianceId: null });
    expect(s.db.raidAllianceSignup.deleteMany).toHaveBeenCalledWith({ where: { raidId: "raid" } });
    expect(s.db.raidAlliancePost).toBeUndefined();
  });

  it("marks the guild's away members as can't come once the raid is open to them, as on any guild raid", async () => {
    const s = store();
    await startRecruiting(s.db, { guildId: "guild", raidId: "raid", by: "officer" }, now);
    expect(s.db.raidSignup.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true, data: [expect.objectContaining({ memberId: "away", status: "CANCELLED" })] }));
    expect(s.db.memberAbsence.findMany.mock.calls[0][0].where.member).not.toHaveProperty("coreMemberships");
  });

  it("tells the officer who stops to clear the in-game calendar by hand, in both languages", () => {
    expect(stoppedNote(0, "en")).toBe("✅ Recruiting stopped: the public post is gone.\nIf this raid is already in the game's guild calendar, delete it there by hand.");
    expect(stoppedNote(1, "fr", true)).toContain("Les autres guildes de l'alliance ne l'ont plus");
    expect(stoppedNote(1, "fr")).toMatch(/\nSi ce raid est déjà dans le calendrier de guilde en jeu, supprime-le là-bas à la main\.$/);
  });

  const state = (over: Partial<RecruitState> = {}): RecruitState => ({ raid: { id: "raid", title: "Molten Core", scheduledAt: new Date(now.getTime() + 86_400_000), status: "PLANNED", coreId: "core", recruitingAt: null },
    coreName: "Pull", homeChannelId: "core-signups", publicChannelId: "public", board: { joined: true, guilds: 3 }, openRequestId: null, ...over });
  const ids = (screen: any) => screen.components.flatMap((row: any) => row.toJSON().components.map((b: any) => [b.custom_id, b.disabled === true]));

  it("says who will see the raid before anything is posted, in both languages", () => {
    const en = recruitScreen(state(), "en"), fr = recruitScreen(state(), "fr");
    expect(en.content).toContain("Only the core sees it, in <#core-signups>");
    expect(en.content).toContain("goes up in <#public>, for everyone who can read that channel. Nobody is pinged.");
    expect(en.content).toContain("3 other guilds on the PUG board");
    expect(fr.content).toContain("Seul le core le voit");
    expect(fr.content).toContain("3 autres guildes sur le tableau PUG");
    expect(ids(en)).toEqual([["offt:raid:raid:rec-in", false], ["pugb:ask:raid", false]]);
    expect(en.allowedMentions).toEqual({ parse: [] });
  });

  it("offers outside recruiting only to a guild on the PUG board, and Stop once recruiting", () => {
    const alone = recruitScreen(state({ board: { joined: false, guilds: 0 } }), "en");
    expect(alone.content).toContain("/raid pugs join");
    expect(ids(alone)[1]).toEqual(["pugb:ask:raid", true]);
    const live = recruitScreen(state({ raid: { ...state().raid, recruitingAt: now }, openRequestId: "pug" }), "en");
    expect(ids(live)).toEqual([["offt:raid:raid:rec-stop", false]]);
  });
});

describe("weekly core raids", () => {
  const base = { id: "r1", guildId: "guild", title: "Raid", coreId: "core", description: null, createdBy: "u", status: "CANCELLED", isTest: false, repeatWeekly: true, weeklyOccurrence: null, open: false, lootMethod: null,
    tankLimit: 2, healerLimit: 3, dpsLimit: 5, meleeLimit: null, rangedLimit: null, signupsCloseAt: null, bosses: [], recruitingAt: now, recruitingBy: "officer", publicPug: true };

  it("starts next week's raid private, also after a week an officer recruited for", async () => {
    const create = vi.fn(async ({ data }: any) => data);
    const db: any = { raid: { findFirst: async () => ({ ...base, scheduledAt: new Date("2026-12-28T00:00:00Z") }), findMany: async () => [], create } };
    await createRaidService(db).createNextRepeat("r1", "guild", new Date("2026-12-28T05:00:00Z"));
    const data = create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ coreId: "core", repeatWeekly: true, scheduledAt: new Date("2027-01-04T00:00:00Z") });
    for (const field of ["recruitingAt", "recruitingBy", "publicPug"]) expect(data).not.toHaveProperty(field);
    // The core's own raid dates (core-weekly-raids.ts) never write it either.
    expect(readFileSync("src/services/core-weekly-raids.ts", "utf8")).not.toMatch(/recruiting|publicPug/);
  });

  const reopening = (over: Record<string, unknown>, taken: unknown = null) => {
    const raid: any = { ...base, repeatWeekly: false, ...over };
    const tx: any = { $executeRaw: async () => 0, raid: { findFirst: async ({ where }: any) => where.id ? raid : taken, update: async ({ data }: any) => Object.assign(raid, data) },
      raidDmReminder: { updateMany: async () => ({ count: 0 }) } };
    return createRaidService(withTransactionMock(tx) as never);
  };

  it("brings a cancelled raid back every week and private, although its repeat was ended", async () => {
    const at = new Date("2027-01-03T01:00:00Z");
    const raid = await reopening({ scheduledAt: at }).reopen("r1", "guild", { weekly: true }, new Date("2026-12-28T00:00:00Z"));
    expect(raid).toMatchObject({ status: "PLANNED", repeatWeekly: true, recruitingAt: null, publicPug: false, scheduledAt: at });
  });

  it("comes back out of the alliance it was shared with", async () => {
    const raid: any = { ...base, scheduledAt: new Date("2027-01-03T01:00:00Z"), allianceId: "alliance" };
    const removed = vi.fn(async () => ({ count: 0 }));
    const tx: any = { $executeRaw: async () => 0, raid: { findFirst: async () => raid, update: async ({ data }: any) => Object.assign(raid, data) }, raidAllianceSignup: { deleteMany: removed } };
    await createRaidService(withTransactionMock(tx) as never).reopen("r1", "guild", {}, new Date("2026-12-28T00:00:00Z"));
    expect(raid).toMatchObject({ status: "PLANNED", recruitingAt: null, allianceId: null });
    expect(removed).toHaveBeenCalledWith({ where: { raidId: "r1" } });
  });

  it("comes back on the same evening of the next week when its own date has passed, unless that week is already there", async () => {
    const at = new Date("2026-12-28T01:00:00Z"), later = new Date("2027-01-05T00:00:00Z");
    expect(await reopening({ scheduledAt: at }).reopen("r1", "guild", { weekly: true }, later)).toMatchObject({ scheduledAt: new Date("2027-01-11T01:00:00Z"), repeatWeekly: true, reminderSentAt: null, nudgeSentAt: null, leaderPromptAt: null });
    await expect(reopening({ scheduledAt: at }, { id: "other" }).reopen("r1", "guild", { weekly: true }, later)).rejects.toThrow("already there");
    await expect(reopening({ scheduledAt: at }).reopen("r1", "guild", {}, later)).rejects.toThrow("passed");
  });
});

describe("who may see a core raid", () => {
  it("is the core, those who answered, officers and raid leaders until an officer recruits", async () => {
    const row = (id: string, over: object) => ({ id, scheduledAt: now, coreId: "core", recruitingAt: null, core: { members: [{ memberId: "raider" }] }, signups: [{ memberId: "guest" }], ...over });
    const [closed, open, noCore] = await raidViewers({ raid: { findMany: async () => [row("a", {}), row("b", { recruitingAt: now }), row("c", { coreId: null, core: null })] } } as never, "guild", now);
    const sees = (raid: any, memberId: string, leads = false) => maySeeRaid(raid, { memberId, leads });
    expect([sees(closed, "raider"), sees(closed, "guest"), sees(closed, "stranger"), sees(closed, "stranger", true)]).toEqual([true, true, false, true]);
    expect([sees(open, "stranger"), sees(noCore, "stranger")]).toEqual([true, true]);
  });

  it("is not somebody whose only answer is can't come: an away mark or an officer's removal", async () => {
    const raid = { id: "r".repeat(24), title: "Core night", scheduledAt: now, coreId: "core", recruitingAt: null, status: "PLANNED", calendarUnlinked: [], leaderMemberId: null, core: { name: "Pull", members: [{ memberId: "raider" }] },
      signups: [{ memberId: "stranger", status: "CANCELLED", role: "DPS", member: { displayName: "S" } }, { memberId: "raider", status: "CANCELLED", role: "DPS", member: { displayName: "R" } }, { memberId: "guest", status: "MAYBE", role: "DPS", member: { displayName: "G" } }] };
    const [seen] = await raidViewers({ raid: { findMany: async () => [raid] } } as never, "guild", now);
    expect(["stranger", "raider", "guest"].map((memberId) => maySeeRaid(seen!, { memberId, leads: false }))).toEqual([false, true, true]);
    expect(visibleRaidWhere("stranger").OR).toContainEqual({ signups: { some: { memberId: "stranger", status: { not: "CANCELLED" } } } });
    const phone = { raid: { findFirst: async () => raid }, raidCoreMember: { count: async ({ where }: any) => where.memberId === "raider" ? 1 : 0 }, raidSamePerson: { findMany: async () => [] } };
    const roster = async (memberId: string) => (await officerRaidRoster(phone as never, "guild", raid.id, now, { officer: false, memberId })).status;
    expect([await roster("stranger"), await roster("raider"), await roster("guest")]).toEqual(["gone", "ok", "ok"]);
  });

  it("an absence says nothing on a private raid for a member outside its core, and still does for the core and on open raids", async () => {
    const at = new Date(now.getTime() + 2 * 86_400_000), day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const raid = (id: string, over: object = {}) => ({ id, guildId: "g", isTest: false, coreId: "core", recruitingAt: null, createdBy: "x", status: "PLANNED", scheduledAt: at, core: { members: [{ memberId: "raider", character: null }] }, signups: [], ...over });
    const raids = [raid("private"), raid("recruiting", { recruitingAt: now }), raid("open", { coreId: null, core: null })];
    const made = vi.fn(async ({ data }: any) => ({ count: data.length })), away = vi.fn<(args: any) => Promise<{ memberId: string }[]>>(async () => [{ memberId: "raider" }]);
    const database = (memberId: string): any => ({ member: { findFirst: async () => ({ id: memberId, guildId: "g", displayName: "O" }) }, guildSettings: { findUnique: async () => ({ timezone: "America/Toronto" }) },
      memberAbsence: { count: async () => 0, create: async ({ data }: any) => ({ id: "a", ...data }), findMany: away }, raid: { findMany: async () => raids }, raidSignup: { createMany: made } });
    const plan = (memberId: string) => addAbsence(database(memberId), "u1", { guildDiscordId: "123456789012345678", startsOn: day(1), endsOn: day(4) }, undefined, now);
    expect(await plan("stranger")).toMatchObject({ status: "ok", raidIds: ["recruiting", "open"] });
    expect(await plan("raider")).toMatchObject({ status: "ok", raidIds: ["private", "recruiting", "open"] });
    // The same for a raid made later: only the core's own absences are asked for.
    const asked = async (index: number) => { away.mockClear(); await applyAbsencesToRaid(database("x"), raids[index]!); return away.mock.calls[0]![0].where.member.coreMemberships; };
    expect([await asked(0), await asked(1), await asked(2)]).toEqual([{ some: { coreId: "core" } }, undefined, undefined]);
  });

  it("is what the phone's loot and last-raid cards ask for, during and after the raid", async () => {
    const wheres: any[] = [];
    const database: any = { member: { findFirst: async () => ({ id: "stranger", guildId: "g" }) }, raid: { findFirst: async ({ where }: any) => { wheres.push(where); return null; } }, wishlistEntry: { findMany: async () => [] } };
    await raidLootFor(database, "u", "123456789012345678", undefined, now);
    await raidRecapFor(database, "u", "123456789012345678", undefined, now);
    expect(wheres.map((where) => where.status)).toEqual(["ACTIVE", "PLANNED", "COMPLETED", "COMPLETED"]);
    for (const where of wheres) expect(where.AND).toEqual([visibleRaidWhere("stranger")]);
  });

  it("makes every core members only, and keeps raids public that an officer already offered to others", () => {
    const sql = readFileSync("prisma/migrations/20270515130000_core_raids_private/migration.sql", "utf8");
    expect(sql).toContain('ALTER COLUMN "membersOnly" SET DEFAULT true');
    expect(sql).toMatch(/UPDATE "RaidCore" SET "membersOnly" = true/);
    expect(sql).toMatch(/"publicPug" = true OR EXISTS/);
  });
});
