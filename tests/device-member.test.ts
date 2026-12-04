import { describe, expect, it } from "vitest";
import { applyDeviceMemberLanes, deviceMemberUserId, mergeDeviceMembers, reportedFaces, retireDeviceMembers } from "../src/services/device-member.js";
import { DEVICE_FEATURES, DEVICE_PVP_NOTICE, handleDeviceUpload, type DeviceRow, type DeviceStore, type ServerCandidate } from "../src/services/companion-device.js";
import { weekKeyOf, WEEKLY_KILL_CAP } from "../src/services/world-pvp.js";
import { DEVICE_MEMBER_LANES_FEATURE, deviceUploadBody, memberLanes } from "../companion/device-sync.mjs";

// (9.5.12, owner decision 4 December 2026) An unsigned companion's world PvP, PvP events, guild duels and milestones count under a hidden
// stand-in member per device and server (src/services/device-member.ts), and a Discord sign-in merges them into the member.

const NOW = new Date("2026-12-04T12:00:00Z");
const at = (minutesAgo: number) => Math.floor(NOW.getTime() / 1000) - minutesAgo * 60;

type Field = "guildId" | "deviceId" | "claimedMemberId" | "revokedAt" | "discordUserId" | "memberId" | "weekKey" | "eventId" | "at" | "reportKey" | "gameEdition" | "ref" | "key" | "status" | "level" | "name" | "kills" | "deaths" | "defends" | "helped" | "isTest" | "displayName" | "className" | "realm" | "wowId";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = { id: string; [key: string]: unknown } & Partial<Record<Field, any>>;
const matches = (row: Row, where: Record<string, unknown> = {}): boolean => Object.entries(where).every(([key, want]) => {
  if (key === "OR") return (want as Record<string, unknown>[]).some((branch) => matches(row, branch));
  const value = row[key];
  if (want && typeof want === "object" && !(want instanceof Date)) {
    const w = want as { in?: unknown; notIn?: unknown; not?: unknown; startsWith?: unknown; gte?: unknown; lte?: unknown; lt?: unknown };
    if ("in" in w) return (w.in as unknown[]).includes(value);
    if ("notIn" in w) return !(w.notIn as unknown[]).includes(value);
    if ("not" in w) return value !== w.not;
    if ("startsWith" in w) return typeof value === "string" && value.startsWith(w.startsWith as string);
    if ("gte" in w || "lte" in w || "lt" in w) {
      const v = (value as Date).getTime();
      return (!("gte" in w) || v >= (w.gte as Date).getTime()) && (!("lte" in w) || v <= (w.lte as Date).getTime()) && (!("lt" in w) || v < (w.lt as Date).getTime());
    }
    return true; // relation filters are not modelled
  }
  return value === want;
});

/** Just enough of Prisma for these lanes: plain arrays, unique keys checked by hand. */
function memoryDb(seed: { members?: Row[]; characters?: Row[]; deviceCharacters?: Row[]; devices?: Row[] } = {}) {
  let next = 0;
  const id = () => `r${++next}`;
  const t = {
    member: [...(seed.members ?? [])], character: [...(seed.characters ?? [])], deviceCharacter: [...(seed.deviceCharacters ?? [])], companionDevice: [...(seed.devices ?? [])],
    worldPvpWeek: [] as Row[], worldPvpEvent: [] as Row[], duelResult: [] as Row[], memberMilestone: [] as Row[], memberAchievement: [] as Row[], gameAchievement: [] as Row[], jobs: [] as Row[]
  };
  const pick = (row: Row | undefined, select?: Record<string, unknown>) => row && select ? Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])) : row ?? null;
  const table = (rows: Row[], unique?: (row: Row) => string) => ({
    findMany: async (args: { where?: Record<string, unknown> } = {}) => rows.filter((row) => matches(row, args.where)),
    findFirst: async (args: { where?: Record<string, unknown> } = {}) => rows.find((row) => matches(row, args.where)) ?? null,
    count: async (args: { where?: Record<string, unknown> } = {}) => rows.filter((row) => matches(row, args.where)).length,
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { const row = rows.find((r) => r.id === where.id)!; Object.assign(row, data); return row; },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const hit = rows.filter((row) => matches(row, where)); for (const row of hit) Object.assign(row, data); return { count: hit.length }; },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => { const hit = rows.filter((row) => matches(row, where)); for (const row of hit) rows.splice(rows.indexOf(row), 1); return { count: hit.length }; },
    createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
      let count = 0;
      for (const item of data) { const row = { id: id(), ...item } as Row; if (unique && rows.some((r) => unique(r) === unique(row))) continue; rows.push(row); count++; }
      return { count };
    }
  });
  const db = {
    tables: t,
    guild: { findUnique: async () => ({ gameEdition: "forever", wowSpace: { name: "Quebec Gold", realm: "" } }) },
    guildSettings: { findUnique: async () => ({ worldPvpEnabled: true, duelBoardEnabled: true, duelBoardChannelId: "c1", duelCardsEnabled: false, language: "en" }) },
    guildHelpCall: { count: async () => 0 },
    discordJob: { upsert: async (args: Row) => { t.jobs.push(args); return args; }, findUnique: async () => null },
    character: { findMany: async (args: { where?: { member?: { guildId?: string } } } = {}) => t.character.filter((row) => !args.where?.member?.guildId || row.guildId === args.where.member.guildId) },
    deviceCharacter: { findMany: async (args: { where: { deviceId: { in: string[] } } }) => t.deviceCharacter.filter((row) => args.where.deviceId.in.includes(row.deviceId as string) && !t.companionDevice.some((d) => d.id === row.deviceId && (d.claimedMemberId || d.revokedAt))) },
    member: {
      ...table(t.member),
      findUnique: async ({ where, select }: { where: { id?: string; guildId_discordUserId?: { guildId: string; discordUserId: string } }; select?: Record<string, unknown> }) =>
        pick(where.id ? t.member.find((row) => row.id === where.id) : t.member.find((row) => row.guildId === where.guildId_discordUserId!.guildId && row.discordUserId === where.guildId_discordUserId!.discordUserId), select),
      upsert: async ({ where, create, select }: { where: { guildId_discordUserId: { guildId: string; discordUserId: string } }; create: Record<string, unknown>; select?: Record<string, unknown> }) => {
        let row = t.member.find((r) => r.guildId === where.guildId_discordUserId.guildId && r.discordUserId === where.guildId_discordUserId.discordUserId);
        if (!row) { row = { id: id(), isTest: false, ...create } as Row; t.member.push(row); }
        return pick(row, select);
      }
    },
    worldPvpWeek: {
      ...table(t.worldPvpWeek),
      findUnique: async ({ where }: { where: { guildId_memberId_weekKey: { guildId: string; memberId: string; weekKey: number } } }) => t.worldPvpWeek.find((row) => row.guildId === where.guildId_memberId_weekKey.guildId && row.memberId === where.guildId_memberId_weekKey.memberId && row.weekKey === where.guildId_memberId_weekKey.weekKey) ?? null,
      upsert: async ({ where, create, update }: { where: { guildId_memberId_weekKey: { guildId: string; memberId: string; weekKey: number } }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
        const k = where.guildId_memberId_weekKey;
        const row = t.worldPvpWeek.find((r) => r.guildId === k.guildId && r.memberId === k.memberId && r.weekKey === k.weekKey);
        if (row) Object.assign(row, update); else t.worldPvpWeek.push({ id: id(), ...create } as Row);
      }
    },
    worldPvpEvent: table(t.worldPvpEvent, (row) => `${row.memberId}|${row.eventId}|${(row.at as Date).getTime()}`),
    duelResult: table(t.duelResult, (row) => `${row.guildId}|${row.reportKey}`),
    memberMilestone: table(t.memberMilestone, (row) => `${row.guildId}|${row.memberId}|${row.gameEdition}|${row.ref}`),
    memberAchievement: table(t.memberAchievement, (row) => `${row.guildId}|${row.memberId}|${row.key}`),
    gameAchievement: table(t.gameAchievement),
    $executeRaw: async () => 0,
    $transaction: async (work: (tx: unknown) => Promise<unknown>) => work(db)
  };
  return db;
}

const linkedAna = { id: "c-ana", guildId: "g1", name: "Ana Smith", realm: "", memberId: "m-ana", level: 40, wowId: null, className: "Mage", displayName: null, gameEdition: "forever", member: { raceHidden: false, isTest: false } };
const members = () => [{ id: "m-ana", guildId: "g1", discordUserId: "1001", displayName: "Ana", status: "ACTIVE", isTest: false }, { id: "m-leb", guildId: "g1", discordUserId: "2002", displayName: "Leb", status: "ACTIVE", isTest: false }];
const own = [{ name: "Lebowski Holyroller", realm: "", level: 30 }, { name: "Lebalt Second", realm: "", level: 12 }];
const week = (kills: number) => ({ weekKey: weekKeyOf(NOW), kills, defends: 0, responded: 0, deaths: 2, recent: [] });

describe("device member lanes", () => {
  it("counts a device's world PvP, events, guild duels and milestones under its hidden stand-in, with the signed path's caps", async () => {
    const db = memoryDb({ members: members(), characters: [linkedAna] });
    const result = await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: own, now: NOW, upload: {
      worldPvp: [week(WEEKLY_KILL_CAP + 100)],
      pvpEvents: [{ k: "kill", t: at(30), m: 1429, s: 7 }],
      duelResults: [{ winner: "Lebowski", loser: "Ana", at: at(20), reason: "knockout" }, { winner: "Ana", loser: "Stranger", at: at(10), reason: "knockout" }],
      milestones: [{ character: "Lebowski Holyroller", kind: "level", ref: "level:30", value: 30, at: at(60) }, { character: "Ana Smith", kind: "level", ref: "level:40", value: 40, at: at(60) }]
    } });
    const standIn = db.tables.member.find((row) => row.discordUserId === deviceMemberUserId("dev1"))!;
    expect(standIn).toMatchObject({ guildId: "g1", status: "REPORTED", displayName: "Lebowski Holyroller", isTest: false });
    expect(result.worldPvp).toBe(true);
    expect(db.tables.worldPvpWeek).toEqual([expect.objectContaining({ memberId: standIn.id, kills: WEEKLY_KILL_CAP, deaths: 2 })]);
    expect(result.pvpEvents).toBe(1);
    expect(db.tables.worldPvpEvent[0]).toMatchObject({ memberId: standIn.id, kind: "kill", mapId: 1429 });
    // The duel the device's character fought counts (reporter = stand-in); one between others is refused, as for a member.
    expect(result.duels).toMatchObject({ recorded: 1, counted: 1, rejected: 1 });
    expect(db.tables.duelResult[0]).toMatchObject({ winnerId: standIn.id, loserId: "m-ana", reporterId: standIn.id, winnerCharacter: "Lebowski Holyroller", loserCharacter: "Ana Smith" });
    expect(db.tables.jobs).toHaveLength(1); // the duel board refresh
    // Only the device's own characters' milestones.
    expect(result.milestones).toBe(1);
    expect(db.tables.memberMilestone).toEqual([expect.objectContaining({ memberId: standIn.id, ref: "level:30" })]);
  });

  it("never speaks for a character a member linked", async () => {
    const db = memoryDb({ members: members(), characters: [linkedAna] });
    const result = await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: [{ name: "Ana Smith", realm: "" }], now: NOW, upload: { worldPvp: [week(5)] } });
    expect(result.skipped).toBe("no-own-character");
    expect(db.tables.member.some((row) => String(row.discordUserId).startsWith("device-"))).toBe(false);
    expect(db.tables.worldPvpWeek).toEqual([]);
  });

  it("does nothing for an empty upload and never revives a retired stand-in", async () => {
    const db = memoryDb({ members: [...members(), { id: "m-old", guildId: "g1", discordUserId: deviceMemberUserId("dev1"), displayName: "Lebowski", status: "LEFT", isTest: true }] });
    expect((await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: own, now: NOW, upload: {} })).skipped).toBe("nothing");
    expect((await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: own, now: NOW, upload: { worldPvp: [week(5)] } })).skipped).toBe("merged");
    expect(db.tables.worldPvpWeek).toEqual([]);
    expect(db.tables.member.find((row) => row.id === "m-old")!["status"]).toBe("LEFT");
  });

  it("finds another unsigned player as the other side of a duel", async () => {
    const db = memoryDb({ members: [...members(), { id: "m-dev2", guildId: "g1", discordUserId: deviceMemberUserId("dev2"), displayName: "Bob", status: "REPORTED", isTest: false }],
      characters: [linkedAna], devices: [{ id: "dev2", claimedMemberId: null, revokedAt: null }], deviceCharacters: [{ id: "dc2", deviceId: "dev2", name: "Bob Builder", realm: "", level: 20, wowId: null }] });
    const result = await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: own, now: NOW, upload: { duelResults: [{ winner: "Bob", loser: "Lebowski", at: at(5), reason: "knockout" }] } });
    expect(result.duels).toMatchObject({ counted: 1 });
    expect(db.tables.duelResult[0]).toMatchObject({ winnerId: "m-dev2", loserCharacter: "Lebowski Holyroller" });
  });

  it("shows a stand-in on name boards under its highest reported character", async () => {
    const db = memoryDb({ members: [{ id: "m-dev1", guildId: "g1", discordUserId: deviceMemberUserId("dev1"), displayName: "x", status: "REPORTED", isTest: false }, ...members()],
      devices: [{ id: "dev1", claimedMemberId: null, revokedAt: null }],
      deviceCharacters: [{ id: "a", deviceId: "dev1", name: "Lebalt Second", displayName: null, realm: "", className: "Rogue", level: 12 }, { id: "b", deviceId: "dev1", name: "Lebowski Holyroller", displayName: null, realm: "", className: "Paladin", level: 30 }] });
    // The fake keeps insertion order; the real query orders by level.
    db.deviceCharacter.findMany = async () => db.tables.deviceCharacter.slice().sort((a, b) => Number(b.level) - Number(a.level));
    expect(await reportedFaces(db as never, ["m-dev1", "m-ana"])).toEqual([expect.objectContaining({ memberId: "m-dev1", name: "Lebowski Holyroller", className: "Paladin", level: 30 })]);
  });
});

describe("claim merges the stand-in into the member", () => {
  async function seeded() {
    const db = memoryDb({ members: members(), characters: [linkedAna] });
    await applyDeviceMemberLanes(db as never, { guildId: "g1", deviceId: "dev1", characters: own, now: NOW, upload: {
      worldPvp: [week(9)], pvpEvents: [{ k: "kill", t: at(30), m: 1429, s: 7 }, { k: "death", t: at(25), m: 1429, s: 8 }],
      duelResults: [{ winner: "Lebowski", loser: "Ana", at: at(20), reason: "knockout" }],
      milestones: [{ character: "Lebowski Holyroller", kind: "level", ref: "level:30", value: 30, at: at(60) }, { character: "Lebowski Holyroller", kind: "hk", ref: "hk:100", value: 100, at: at(50) }]
    } });
    return { db, standIn: db.tables.member.find((row) => row.discordUserId === deviceMemberUserId("dev1"))! };
  }

  it("moves every row to the member and retires the stand-in without deleting anything", async () => {
    const { db, standIn } = await seeded();
    const rows = () => db.tables.worldPvpWeek.length + db.tables.worldPvpEvent.length + db.tables.duelResult.length + db.tables.memberMilestone.length;
    const before = rows();
    const result = await mergeDeviceMembers(db as never, "dev1", "m-leb");
    expect(result).toMatchObject({ merged: 1, weeks: 1, events: 2, duels: 1, milestones: 2 });
    expect(rows()).toBe(before);
    expect(db.tables.worldPvpWeek[0]).toMatchObject({ memberId: "m-leb", kills: 9 });
    expect(db.tables.worldPvpEvent.every((row) => row.memberId === "m-leb")).toBe(true);
    expect(db.tables.duelResult[0]).toMatchObject({ winnerId: "m-leb", loserId: "m-ana", reporterId: "m-leb", counted: true });
    expect(db.tables.memberMilestone.every((row) => row.memberId === "m-leb")).toBe(true);
    expect(db.tables.member.find((row) => row.id === standIn.id)).toMatchObject({ status: "LEFT", isTest: true });
    // A second claim call changes nothing.
    expect((await mergeDeviceMembers(db as never, "dev1", "m-leb")).merged).toBe(0);
  });

  it("never counts twice what the member already has: higher week numbers win, duplicates stay with the retired stand-in", async () => {
    const { db, standIn } = await seeded();
    db.tables.worldPvpWeek.push({ id: "w-mine", guildId: "g1", memberId: "m-leb", weekKey: weekKeyOf(NOW), kills: 12, defends: 0, helped: 0, deaths: 1 });
    db.tables.memberMilestone.push({ id: "ms-mine", guildId: "g1", memberId: "m-leb", gameEdition: "forever", kind: "level", ref: "level:30", value: 30, reachedAt: NOW });
    await mergeDeviceMembers(db as never, "dev1", "m-leb");
    const weeks = db.tables.worldPvpWeek.filter((row) => row.memberId === "m-leb");
    expect(weeks).toEqual([expect.objectContaining({ id: "w-mine", kills: 12, deaths: 2 })]);
    expect(db.tables.worldPvpWeek.find((row) => row.memberId === standIn.id)).toBeTruthy(); // kept, hidden with the stand-in
    expect(db.tables.memberMilestone.filter((row) => row.memberId === "m-leb" && row.ref === "level:30")).toHaveLength(1);
    expect(db.tables.memberMilestone.filter((row) => row.memberId === "m-leb")).toHaveLength(2);
  });

  it("a duel between the device and the claiming member themself stops counting", async () => {
    const { db } = await seeded();
    // The device's character beat the member's own linked character: after the claim it is one person.
    const merged = await mergeDeviceMembers(db as never, "dev1", "m-ana");
    expect(merged.merged).toBe(1);
    expect(db.tables.duelResult[0]).toMatchObject({ counted: false });
  });

  it("leaves a server where the account has no member untouched", async () => {
    const { db, standIn } = await seeded();
    db.tables.member.push({ id: "m-elsewhere", guildId: "g2", discordUserId: "3003", displayName: "Other", status: "ACTIVE", isTest: false });
    expect((await mergeDeviceMembers(db as never, "dev1", "m-elsewhere")).merged).toBe(0);
    expect(db.tables.member.find((row) => row.id === standIn.id)!["status"]).toBe("REPORTED");
  });

  it("an idle device's stand-in is hidden, never deleted", async () => {
    const { db, standIn } = await seeded();
    expect(await retireDeviceMembers(db as never, ["dev1"])).toBe(1);
    expect(db.tables.member.find((row) => row.id === standIn.id)).toMatchObject({ status: "LEFT", isTest: true });
    expect(db.tables.worldPvpWeek).toHaveLength(1);
  });
});

describe("device upload wiring", () => {
  const quebec: ServerCandidate = { guildId: "g-qg", discordId: "111111111", serverName: "Quebec Gold", officerLinked: true };
  const store = (): DeviceStore => ({
    async create() { return { id: "d1" }; }, async find() { return null; },
    async candidates() { return [quebec]; }, async characterKeys() { return []; }, async saveUpload() { /* kept in memory elsewhere */ }, async claim() { return true; }
  });
  const device: DeviceRow = { id: "d1", guildId: null, chosenGuildId: null, claimedMemberId: null, revokedAt: null, uploads: 0 };
  const body = (extra: Record<string, unknown> = {}) => ({ guild: { name: "Quebec Gold", realm: "" }, characters: [{ name: "Lebowski Holyroller", level: 30 }], ...extra });

  it("hands the member lanes to the server the upload went to, with the device's kept characters", async () => {
    const calls: unknown[] = [];
    const answer = await handleDeviceUpload(store(), device, body({ worldPvp: [week(3)], duelResults: [{ winner: "Lebowski", loser: "Ana", at: at(1), reason: "knockout" }] }),
      { applyMemberLanes: async (lanes, source) => { calls.push({ lanes, source }); } });
    expect(answer.status).toBe("synced");
    expect(calls).toEqual([{ lanes: { worldPvp: [week(3)], pvpEvents: [], duelResults: [expect.any(Object)], milestones: [] }, source: { deviceId: "d1", guildId: "g-qg", characters: [expect.objectContaining({ name: "Lebowski Holyroller", level: 30 })] } }]);
    expect((answer as { notice: unknown }).notice).toEqual(DEVICE_PVP_NOTICE);
  });

  it("skips a runs-only upload and an upload with nothing to count", async () => {
    const calls: unknown[] = [];
    const apply = { applyMemberLanes: async (lanes: unknown) => { calls.push(lanes); } };
    await handleDeviceUpload(store(), device, body(), apply);
    await handleDeviceUpload(store(), device, body({ runsOnly: true, worldPvp: [week(3)] }), apply);
    expect(calls).toEqual([]);
  });

  it("announces the feature, and the companion sends the lanes only to a bot that announced it", () => {
    expect(DEVICE_FEATURES).toContain(DEVICE_MEMBER_LANES_FEATURE);
    expect(DEVICE_PVP_NOTICE.en).toContain("count");
    const full = {
      wowGuild: "Quebec Gold-", character: { name: "Lebowski Holyroller", realm: "", level: 30 },
      worldPvp: [week(4)], pvpEvents: [{ k: "kill", t: at(3), m: 1429, s: 1 }],
      duelResults: [{ winner: "Lebowski", loser: "Ana", at: at(2), reason: "knockout" }, { winner: "Ana", loser: "Bob", at: at(2), reason: "knockout" }],
      milestones: [{ character: "Lebowski Holyroller", kind: "level", ref: "level:30", value: 30, at: at(9) }, { character: "Ana Smith", kind: "level", ref: "level:40", value: 40, at: at(9) }]
    };
    const old = deviceUploadBody(full);
    expect(old).not.toHaveProperty("worldPvp");
    expect(old).not.toHaveProperty("milestones");
    const sent = deviceUploadBody(full, { memberLanes: true }) as Record<string, unknown>;
    expect(sent["worldPvp"]).toEqual(full.worldPvp);
    expect(sent["pvpEvents"]).toEqual(full.pvpEvents);
    expect(sent["duelResults"]).toEqual([full.duelResults[0]]);
    expect(sent["milestones"]).toEqual([full.milestones[0]]);
    expect(memberLanes({}, [{ name: "Lebowski Holyroller" }])).toEqual({});
  });
});
