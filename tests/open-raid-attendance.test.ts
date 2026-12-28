import { describe, expect, it, vi } from "vitest";
import { ATTENDANCE_POST_AFTER_MS, recordOpenRaidVoice, openRaidAttendanceKey, queueOpenRaidAttendance, raidOverAt, runOpenRaidAttendance, seenAtKills } from "../src/services/open-raid-attendance.js";

const start = new Date("2026-12-26T01:00:00Z");
const at = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
type Row = Record<string, unknown>;

const people = { ana: "100000000000000001", bob: "100000000000000002", cid: "100000000000000003", dan: "100000000000000004", eve: "100000000000000005" };
const member = (id: keyof typeof people) => ({ id, discordUserId: people[id], displayName: id });

function store(raid: Row = {}, options: { kills?: Row[]; settings?: Row | null; jobs?: string[] } = {}) {
  const row = {
    id: "raid1", guildId: "guild", title: "Barrow Deeps", open: true, isTest: false, status: "COMPLETED", scheduledAt: start, startedAt: start, endedAt: at(3), createdBy: "x",
    signups: (["ana", "bob", "cid"] as const).map(id => ({ memberId: id, characterName: `${id[0]!.toUpperCase()}${id.slice(1)} Storm`, member: member(id) })),
    attendance: [{ memberId: "ana", status: "PRESENT", member: member("ana") }],
    ...raid
  };
  const queued: Row[] = [];
  const marks: Row[] = [];
  const kills = options.kills ?? [];
  const database = {
    raid: { findMany: vi.fn(async () => [row]), findFirst: vi.fn(async () => row) },
    raidKill: { findMany: vi.fn(async ({ where }: { where: { killedAt: { gte: Date; lte: Date } } }) => kills.filter(kill => (kill["killedAt"] as Date) >= where.killedAt.gte && (kill["killedAt"] as Date) <= where.killedAt.lte)) },
    character: { findMany: vi.fn(async () => Object.keys(people).map(id => ({ name: `${id} storm`, memberId: id }))) },
    member: { findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map(id => ({ id }))) },
    raidAttendance: { createMany: vi.fn(async ({ data }: { data: { memberId: string; status: string }[] }) => {
      const rows = row.attendance as Row[];
      const fresh = data.filter(mark => !rows.some(known => known["memberId"] === mark.memberId));
      marks.push(...fresh);
      rows.push(...fresh.map(mark => ({ ...mark, member: member(mark.memberId as keyof typeof people) })));
      return { count: fresh.length };
    }) },
    guildSettings: { findUnique: vi.fn(async () => options.settings === undefined ? { attendanceChannelId: "presences", logChannelId: "log", language: "en" } : options.settings) },
    discordJob: {
      findUnique: vi.fn(async ({ where }: { where: { guildId_key: { key: string } } }) => [...(options.jobs ?? []), ...queued.map(job => job["key"])].includes(where.guildId_key.key) ? { id: "job" } : null),
      upsert: vi.fn(async ({ create }: { create: Row }) => { queued.push(create); return create; })
    }
  };
  const embed = () => (queued[0]!["payload"] as { message: { embeds: { title: string; description?: string; fields?: { name: string; value: string }[] }[] } }).message.embeds[0]!;
  return { database: database as never, queued, marks, embed, fake: database };
}

describe("who came to an open raid, posted for the officers", () => {
  it("posts the list in the raid attendance channel half an hour after the raid ended, once", async () => {
    const { database, queued, embed } = store();
    expect(await runOpenRaidAttendance(database, {}, new Date(at(3).getTime() + ATTENDANCE_POST_AFTER_MS - 1))).toBe(0);
    expect(await runOpenRaidAttendance(database, {}, at(3.5))).toBe(1);
    expect(queued[0]).toMatchObject({ guildId: "guild", key: openRaidAttendanceKey("raid1"), kind: "MESSAGE", payload: { channelId: "presences", route: "attendance", coreId: null } });
    expect(embed().title).toBe("🧾 Attendance — Barrow Deeps");
    expect(embed().description).toBeUndefined();
    expect(embed().fields).toEqual([
      { name: "✅ Present (1)", value: `<@${people.ana}>` },
      { name: "❓ Signed up, not recorded (2)", value: `<@${people.bob}> <@${people.cid}>` }
    ]);
    expect(await runOpenRaidAttendance(database, {}, at(5))).toBe(0);
    expect(queued).toHaveLength(1);
  });

  it("posts a raid nobody started or ended too, and says so", async () => {
    for (const status of ["PLANNED", "ACTIVE"]) {
      const { database, embed } = store({ status, startedAt: null, endedAt: null, attendance: [] });
      expect(await runOpenRaidAttendance(database, {}, at(4.4))).toBe(0);
      expect(await runOpenRaidAttendance(database, {}, at(4.5))).toBe(1);
      expect(embed().description).toContain("No attendance was recorded");
      expect(embed().description).toContain("Nobody pressed End");
      expect(embed().fields).toEqual([{ name: "❓ Signed up, not recorded (3)", value: `<@${people.ana}> <@${people.bob}> <@${people.cid}>` }]);
    }
    expect(raidOverAt({ status: "ACTIVE", scheduledAt: start, startedAt: at(1), endedAt: null })).toEqual(at(5));
  });

  it("marks present the players the addon saw at this raid's boss kills, walk-ins included, and names the unlinked ones", async () => {
    const { database, embed, marks } = store({}, { kills: [
      { killedAt: at(1), members: ["ana storm", "bob storm", "dan storm", "zoe o'neil"] },
      // Another raid that evening (a core's): only one of its players signed up here.
      { killedAt: at(2), members: ["cid storm", "dan storm", "eve storm"] },
      { killedAt: at(-20), members: ["cid storm"] }
    ] });
    expect(await runOpenRaidAttendance(database, {}, at(4))).toBe(1);
    expect(embed().fields).toEqual([
      { name: "✅ Present (3)", value: `<@${people.ana}> <@${people.bob}> <@${people.dan}>` },
      { name: "❓ Signed up, not recorded (1)", value: `<@${people.cid}>` },
      { name: "🎮 Seen in game, character not linked (1)", value: "Zoe O'Neil" }
    ]);
    expect(marks).toEqual(["bob", "dan"].map(memberId => ({ raidId: "raid1", memberId, status: "PRESENT", recordedBy: "bot", notes: "boss kill (addon)" })));
  });

  it("never changes a record an officer made", async () => {
    const { database, embed, marks } = store({ attendance: [{ memberId: "ana", status: "ABSENT", member: member("ana") }] }, { kills: [{ killedAt: at(1), members: ["ana storm", "bob storm"] }] });
    expect(await runOpenRaidAttendance(database, {}, at(4))).toBe(1);
    expect(marks.map(mark => mark["memberId"])).toEqual(["bob"]);
    expect(embed().fields).toContainEqual({ name: "❌ Absent (1)", value: `<@${people.ana}>` });
  });

  it("only takes a kill where at least half of the linked players belong to the raid", () => {
    const memberByName = new Map([["a", "1"], ["b", "2"], ["c", "3"]]);
    const raidMembers = new Set(["1"]);
    expect(seenAtKills({ killRosters: [["a", "b", "x"]], memberByName, raidMembers })).toEqual({ memberIds: ["1", "2"], names: ["x"] });
    expect(seenAtKills({ killRosters: [["a", "b", "c"], ["x", "y"]], memberByName, raidMembers })).toEqual({ memberIds: [], names: [] });
  });

  it("falls back to the officer log, and posts nothing without a channel, for a cancelled raid or when nobody signed up", async () => {
    const log = store({}, { settings: { attendanceChannelId: null, logChannelId: "log", language: "fr" } });
    expect(await queueOpenRaidAttendance(log.database, "raid1")).toBe(true);
    expect(log.queued[0]).toMatchObject({ payload: { channelId: "log" } });
    expect(log.embed().title).toBe("🧾 Présences — Barrow Deeps");
    for (const { database, queued } of [store({}, { settings: { attendanceChannelId: null, logChannelId: null } }), store({}, { settings: null }), store({ status: "CANCELLED" }), store({ signups: [], attendance: [] })]) {
      expect(await queueOpenRaidAttendance(database, "raid1")).toBe(false);
      expect(queued).toHaveLength(0);
    }
  });

  it("asks only for open, real raids of the last week that are over, and one failure does not stop the others", async () => {
    const { database, fake } = store();
    await runOpenRaidAttendance(database, { guildId: "guild" }, at(5));
    expect(fake.raid.findMany.mock.calls[0]).toMatchObject([{ where: { guildId: "guild", open: true, isTest: false, status: { not: "CANCELLED" }, scheduledAt: { gte: new Date(at(5).getTime() - 7 * 86_400_000) } } }]);
    const two = store();
    const row = (await two.fake.raid.findMany())[0]!;
    two.fake.raid.findMany.mockResolvedValue([{ ...row, id: "broken" }, row]);
    two.fake.raid.findFirst.mockRejectedValueOnce(new Error("down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await runOpenRaidAttendance(two.database, {}, at(5))).toBe(1);
    warn.mockRestore();
  });
});

describe("who is in an open raid's voice channel, marked present by itself", () => {
  const person = (id: string, bot = false) => [id, { id, user: { bot } }] as const;
  function voice(raid: Row, inVoice: () => (readonly [string, unknown])[]) {
    const created: Row[] = [];
    const row = { id: "raid1", guildId: "guild", status: "PLANNED", scheduledAt: start, startedAt: null, endedAt: null, tempVoiceChannelId: "voice", guild: { discordId: "server" }, ...raid };
    const database = {
      raid: { findMany: vi.fn(async () => [row]) },
      member: { findMany: vi.fn(async ({ where }: { where: { discordUserId: { in: string[] } } }) => where.discordUserId.in.filter(id => id !== "stranger").map(id => ({ id: `m-${id}` }))) },
      raidAttendance: { createMany: vi.fn(async ({ data }: { data: Row[] }) => { const fresh = data.filter(mark => !created.some(known => known["memberId"] === mark["memberId"])); created.push(...fresh); return { count: fresh.length }; }) }
    };
    const fetch = vi.fn(async () => ({ name: "🔊 Barrow Deeps", isVoiceBased: () => true, members: new Map(inVoice()) }));
    const client = { user: { id: "bot-id" }, guilds: { cache: new Map([["server", { channels: { fetch } }]]) } };
    return { run: (now: Date, seen: Map<string, number>) => recordOpenRaidVoice(client as never, database as never, {}, now, seen), created, fetch, database };
  }

  it("needs two checks, skips bots and strangers, and marks each member once with the button's own note", async () => {
    let present = [person("ana"), person("bob"), person("music", true), person("stranger")];
    const { run, created } = voice({}, () => present);
    const seen = new Map<string, number>();
    expect(await run(at(0), seen)).toBe(0);
    // bob was only passing by; cid came late.
    present = [person("ana"), person("cid"), person("stranger")];
    expect(await run(at(0.1), seen)).toBe(1);
    expect(created).toEqual([{ raidId: "raid1", memberId: "m-ana", status: "PRESENT", recordedBy: "bot-id", notes: "voice: 🔊 Barrow Deeps" }]);
    expect(await run(at(0.2), seen)).toBe(1);
    expect(created.map(mark => mark["memberId"])).toEqual(["m-ana", "m-cid"]);
  });

  it("stops four hours after the start and forgets the raid", async () => {
    const { run, fetch } = voice({ status: "ACTIVE", startedAt: start }, () => [person("ana")]);
    const seen = new Map([["raid1:ana", 1]]);
    expect(await run(at(4), seen)).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(seen.size).toBe(0);
  });

  it("looks only at open raids that are on and have their own voice channel", async () => {
    const { run, database } = voice({}, () => []);
    await run(at(1), new Map());
    expect(database.raid.findMany.mock.calls[0]).toMatchObject([{ where: { open: true, isTest: false, status: { in: ["PLANNED", "ACTIVE"] }, OR: [{ scheduledAt: { lte: at(1) } }, { status: "ACTIVE" }] } }]);
  });
});
