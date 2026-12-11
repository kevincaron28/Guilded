import { describe, expect, it, vi } from "vitest";
import {
  OPEN_RAID_LOOT, OPEN_RAID_POINTS, RAID_POINTS_MIN_MINUTES, RAID_POINTS_WEEK_CAP, inviteLines, raidCommunityPoints, leaderBriefText, lootLabel, missingRolesText, raidPointAwards, runLeaderPrompts, runsOpenRaid,
  stepDown, volunteerToLead
} from "../src/services/open-raid.js";
import { buildSignupEmbed } from "../src/services/signup-embed.js";
import { signupLayout } from "../src/services/signup-layout.js";

const raidRow = (over: Record<string, unknown> = {}) => ({ open: true, status: "PLANNED", leaderMemberId: null as string | null, leader: null as { displayName: string } | null, ...over });

function leadDb(raid: ReturnType<typeof raidRow> | null, signup: { status: string } | null) {
  const state = { raid };
  return {
    state,
    raid: {
      findFirst: vi.fn(async () => state.raid),
      updateMany: vi.fn(async ({ where, data }: { where: { leaderMemberId: string | null }; data: { leaderMemberId: string | null } }) => {
        if (!state.raid || state.raid.leaderMemberId !== where.leaderMemberId) return { count: 0 };
        state.raid = { ...state.raid, leaderMemberId: data.leaderMemberId };
        return { count: 1 };
      })
    },
    raidSignup: { findUnique: vi.fn(async () => signup) }
  };
}

describe("open raid loot methods", () => {
  it("defaults to need roll, main spec over off spec with +1 (Kevin, 11 Dec 2026), and names every method in English and French", () => {
    expect(OPEN_RAID_LOOT[0]).toBe("MS_OS_PLUS1");
    for (const method of OPEN_RAID_LOOT) {
      expect(lootLabel("en", method)).toBeTruthy();
      expect(lootLabel("fr", method)).toBeTruthy();
    }
    expect(lootLabel("en", "MS_OS")).toBe("Need roll, main spec > off spec");
    expect(lootLabel("en", "GDKP")).toBeNull();
    expect(lootLabel("en", null)).toBeNull();
  });
});

describe("volunteering as the leader", () => {
  it("makes a signed-up member the leader of an open raid with none", async () => {
    const db = leadDb(raidRow(), { status: "SIGNED_UP" });
    expect(await volunteerToLead(db as never, "raid1", "g", "m1")).toEqual({ status: "leading" });
    expect(db.state.raid?.leaderMemberId).toBe("m1");
  });

  it("asks for a sign-up first, and refuses core raids, ended raids and a taken seat", async () => {
    expect(await volunteerToLead(leadDb(raidRow(), null) as never, "raid1", "g", "m1")).toEqual({ status: "not-signed-up" });
    expect(await volunteerToLead(leadDb(raidRow(), { status: "MAYBE" }) as never, "raid1", "g", "m1")).toEqual({ status: "not-signed-up" });
    expect(await volunteerToLead(leadDb(raidRow({ open: false }), { status: "SIGNED_UP" }) as never, "raid1", "g", "m1")).toEqual({ status: "not-open" });
    expect(await volunteerToLead(leadDb(raidRow({ status: "COMPLETED" }), { status: "SIGNED_UP" }) as never, "raid1", "g", "m1")).toEqual({ status: "closed" });
    expect(await volunteerToLead(leadDb(raidRow({ leaderMemberId: "m2", leader: { displayName: "Bo" } }), { status: "SIGNED_UP" }) as never, "raid1", "g", "m1"))
      .toEqual({ status: "taken", leader: "Bo" });
    expect(await volunteerToLead(leadDb(raidRow({ leaderMemberId: "m1" }), { status: "SIGNED_UP" }) as never, "raid1", "g", "m1")).toEqual({ status: "already" });
  });

  it("lets only one of two members pressing at once take the seat", async () => {
    const db = leadDb(raidRow(), { status: "SIGNED_UP" });
    // The second press read the raid while it was still free.
    db.state.raid = { ...db.state.raid!, leaderMemberId: null };
    const first = await volunteerToLead(db as never, "raid1", "g", "m1");
    db.raid.findFirst.mockResolvedValueOnce(raidRow() as never);
    const second = await volunteerToLead(db as never, "raid1", "g", "m2");
    expect(first.status).toBe("leading");
    expect(second.status).toBe("taken");
    expect(db.state.raid?.leaderMemberId).toBe("m1");
  });

  it("steps down only the current leader", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    expect(await stepDown({ raid: { updateMany } } as never, "raid1", "g", "m1")).toBe(true);
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "raid1", guildId: "g", leaderMemberId: "m1" }, data: { leaderMemberId: null, leaderPromptAt: null } });
  });

  it("lets the leader and the poster run an open raid, nobody on a core raid", () => {
    const raid = { open: true, createdBy: "111", leaderMemberId: "m1" };
    expect(runsOpenRaid(raid, { id: "m1", discordUserId: "999" })).toBe(true);
    expect(runsOpenRaid(raid, { id: "m9", discordUserId: "111" })).toBe(true);
    expect(runsOpenRaid(raid, { id: "m9", discordUserId: "999" })).toBe(false);
    expect(runsOpenRaid({ ...raid, open: false }, { id: "m1", discordUserId: "111" })).toBe(false);
  });
});

describe("the leader's brief", () => {
  const brief = {
    title: "Barrow Deeps", scheduledAt: new Date("2026-12-09T01:00:00Z"), lootMethod: "MS_OS",
    caps: { TANK: 2, HEALER: 2, DPS: 6 },
    signups: [
      { role: "TANK" as const, status: "SIGNED_UP", name: "Thrak" },
      { role: "HEALER" as const, status: "SIGNED_UP", name: "Mirelle", late: true },
      { role: "DPS" as const, status: "SIGNED_UP", name: "Kevin" },
      { role: "DPS" as const, status: "MAYBE", name: "Ana" },
      { role: "DPS" as const, status: "SIGNED_UP", name: "Discord Name" }
    ]
  };

  it("lists the missing roles", () => {
    expect(missingRolesText("en", brief)).toBe("1 Tank · 1 Healer · 4 DPS");
    expect(missingRolesText("en", { caps: { TANK: null, HEALER: null, DPS: null }, signups: [] })).toBeNull();
  });

  it("gives /invite lines for signed-up characters only, never the leader or a name with spaces", () => {
    expect(inviteLines(brief.signups, "Kevin")).toEqual(["/invite Thrak", "/invite Mirelle"]);
  });

  it("puts roles, late players, the loot method and the invite lines in one message under Discord's limit", () => {
    const text = leaderBriefText("en", brief, "Kevin");
    expect(text).toContain("1 Tank · 1 Healer · 4 DPS");
    expect(text).toContain("Arriving late: Mirelle");
    expect(text).toContain("Loot: Need roll, main spec > off spec");
    expect(text).toContain("/invite Thrak");
    const many = { ...brief, signups: Array.from({ length: 40 }, (_, i) => ({ role: "DPS" as const, status: "SIGNED_UP", name: `Longcharactername${i}`.padEnd(40, "x") })) };
    expect(leaderBriefText("fr", many).length).toBeLessThanOrEqual(1990);
  });
});

describe("raid community points", () => {
  const members = new Map([["m1", "u1"], ["m2", "u2"], ["m3", "u3"], ["m4", "u4"], ["m5", "u5"], ["m6", "u6"], ["m7", "u7"]]);
  const base = { raidId: "r1", title: "Barrow", leaderMemberId: "m1", members };
  const present = (...ids: string[]) => ids.map(memberId => ({ memberId, status: "PRESENT" }));

  it("gives everyone who showed up points and the leader a bonus", () => {
    const awards = raidPointAwards({ ...base,
      attendance: [...present("m1"), { memberId: "m2", status: "LATE" }, { memberId: "m3", status: "ABSENT" }, ...present("m4", "m5", "m6")],
      signups: [], killRosters: [] });
    expect(awards.slice(0, 3)).toEqual([
      { userId: "u1", amount: OPEN_RAID_POINTS.present, reference: "raid:r1:u1", reason: "Raid: Barrow" },
      { userId: "u1", amount: OPEN_RAID_POINTS.leaderBonus, reference: "raidlead:r1:u1", reason: "Raid leader: Barrow" },
      { userId: "u2", amount: OPEN_RAID_POINTS.present, reference: "raid:r1:u2", reason: "Raid: Barrow" }
    ]);
    expect(awards.map(award => award.userId)).not.toContain("u3");
  });

  it("counts a signed-up character named in a boss kill roster, unless marked absent", () => {
    const awards = raidPointAwards({ ...base, leaderMemberId: null,
      attendance: [{ memberId: "m3", status: "ABSENT" }, ...present("m5", "m6", "m7")],
      signups: [
        { memberId: "m2", status: "SIGNED_UP", characterName: "Mirelle" },
        { memberId: "m3", status: "SIGNED_UP", characterName: "Thrak" },
        { memberId: "m4", status: "CANCELLED", characterName: "Ana" },
        { memberId: "m1", status: "SIGNED_UP", characterName: "Kael" }
      ],
      killRosters: [["mirelle-forever", "thrak", "ana", "kael"]] });
    expect(awards.map(award => award.userId).sort()).toEqual(["u1", "u2", "u5", "u6", "u7"]);
  });

  it("gives no leader bonus to a leader who did not show up", () => {
    const awards = raidPointAwards({ ...base, attendance: present("m2", "m3", "m4", "m5", "m6"), signups: [], killRosters: [] });
    expect(awards.some(award => award.reference.startsWith("raidlead:"))).toBe(false);
  });

  it("gives nothing, leader bonus included, when fewer than 5 members showed up", () => {
    expect(raidPointAwards({ ...base, attendance: present("m1", "m2", "m3", "m4"), signups: [], killRosters: [] })).toEqual([]);
  });

  it("counts only voice attendance on an open raid", () => {
    const voice = (memberId: string) => ({ memberId, status: "PRESENT", notes: "voice:42m" });
    const awards = raidPointAwards({ ...base, verifiedOnly: true, attendance: [voice("m1"), voice("m2"), voice("m3"), voice("m4"), ...present("m5", "m6")], signups: [], killRosters: [] });
    expect(awards).toEqual([]);
    const enough = raidPointAwards({ ...base, verifiedOnly: true, attendance: [voice("m1"), voice("m2"), voice("m3"), voice("m4"), voice("m5"), ...present("m6")], signups: [], killRosters: [] });
    expect(enough.map(award => award.userId)).toEqual(["u1", "u1", "u2", "u3", "u4", "u5"]);
  });
});

type Point = { id: string; seasonId: string; userId: string; amount: number; kind: string; reference: string; reason: string; actorId: string; createdAt: Date };
type PointWhere = { userId?: { in: string[] }; createdAt?: { gte?: Date; lt?: Date }; NOT?: { id: { in: string[] } }; OR?: { reference: string | { startsWith: string } }[] };

function pointsDb(raid: Record<string, unknown>, ledger: Point[] = []) {
  const matches = (row: Point, where: PointWhere) =>
    (!where.userId || where.userId.in.includes(row.userId))
    && (!where.createdAt?.gte || row.createdAt >= where.createdAt.gte)
    && (!where.createdAt?.lt || row.createdAt < where.createdAt.lt)
    && (!where.NOT || !where.NOT.id.in.includes(row.id))
    && (!where.OR || where.OR.some(({ reference }) => typeof reference === "string" ? row.reference === reference : row.reference.startsWith(reference.startsWith)));
  const tx = {
    $executeRaw: vi.fn(async () => 0),
    communityPoint: {
      findMany: vi.fn(async ({ where }: { where: PointWhere }) => ledger.filter(row => matches(row, where))),
      create: vi.fn(async ({ data }: { data: Omit<Point, "id"> }) => {
        if (ledger.some(row => row.reference === data.reference)) throw new Error("duplicate reference");
        const row = { ...data, id: `p${ledger.length + 1}` };
        ledger.push(row);
        return row;
      })
    },
    communityBadgeConfig: { findUnique: vi.fn(async () => null) }
  };
  const ids = [...new Set([...(raid["attendance"] as { memberId: string }[]).map(row => row.memberId)])];
  return {
    ledger, tx,
    raid: { findUnique: vi.fn(async () => raid) },
    communitySeason: { findFirst: vi.fn(async () => ({ id: "s1" })) },
    raidKill: { findMany: vi.fn(async () => []) },
    member: { findMany: vi.fn(async () => ids.map(id => ({ id, discordUserId: id.replace("m", "u") }))) },
    $transaction: vi.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx))
  };
}

describe("raid community points in the ledger", () => {
  const started = new Date("2026-12-09T23:00:00Z");
  const ended = new Date("2026-12-10T01:30:00Z");
  const raid = (attendance: { memberId: string; status: string; notes?: string }[], over: Record<string, unknown> = {}) => ({
    id: "r1", guildId: "g1", title: "Barrow", status: "COMPLETED", isTest: false, startedAt: started, endedAt: ended, scheduledAt: started,
    leaderMemberId: "m1", open: false, attendance, signups: [], ...over
  });
  const present = (...ids: string[]) => ids.map(memberId => ({ memberId, status: "PRESENT" }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const run = (db: ReturnType<typeof pointsDb>) => raidCommunityPoints(db as any, "r1", "officer");

  it("awards under the community lock and never doubles on a second run", async () => {
    const db = pointsDb(raid(present("m1", "m2", "m3", "m4", "m5")));
    expect(await run(db)).toEqual({ members: 5, leader: true, tooShort: false });
    expect(db.tx.$executeRaw).toHaveBeenCalled();
    expect(db.ledger).toHaveLength(6);
    await run(db);
    expect(db.ledger).toHaveLength(6);
  });

  it("writes a reversal instead of deleting when a member no longer counts, and a new award when they count again", async () => {
    const attendance = present("m1", "m2", "m3", "m4", "m5", "m6");
    const row = raid(attendance);
    const db = pointsDb(row);
    await run(db);
    attendance[5] = { memberId: "m6", status: "ABSENT" };
    await run(db);
    const m6 = db.ledger.filter(point => point.userId === "u6");
    expect(m6.map(point => [point.kind, point.amount, point.reference])).toEqual([["AWARD", 15, "raid:r1:u6"], ["REVERSAL", -15, "raid:r1:u6#1"]]);
    attendance[5] = { memberId: "m6", status: "PRESENT" };
    await run(db);
    expect(db.ledger.filter(point => point.userId === "u6").map(point => point.reference)).toEqual(["raid:r1:u6", "raid:r1:u6#1", "raid:r1:u6#2"]);
    expect(db.ledger.filter(point => point.userId === "u6").reduce((sum, point) => sum + point.amount, 0)).toBe(15);
  });

  it("gives nothing for a raid shorter than an hour", async () => {
    const db = pointsDb(raid(present("m1", "m2", "m3", "m4", "m5"), { endedAt: new Date(started.getTime() + (RAID_POINTS_MIN_MINUTES - 1) * 60_000) }));
    expect(await run(db)).toEqual({ members: 0, leader: false, tooShort: true });
    expect(db.ledger).toHaveLength(0);
  });

  it("stops at the weekly cap, leader bonus included", async () => {
    const earlier = (n: number): Point => ({ id: `old${n}`, seasonId: "s1", userId: "u1", amount: 15, kind: "AWARD", reference: `raid:old${n}:u1`, reason: "Raid", actorId: "x", createdAt: new Date("2026-12-09T16:00:00Z") });
    const db = pointsDb(raid(present("m1", "m2", "m3", "m4", "m5")), [earlier(1), earlier(2)]);
    await run(db);
    const u1 = db.ledger.filter(point => point.userId === "u1").reduce((sum, point) => sum + point.amount, 0);
    expect(u1).toBe(RAID_POINTS_WEEK_CAP);
    expect(db.ledger.some(point => point.reference === "raidlead:r1:u1")).toBe(false);
  });
});

describe("the leader's pre-raid message", () => {
  const now = new Date("2026-12-08T23:30:00Z");
  const row = (over: Record<string, unknown> = {}) => ({
    id: "r1", title: "Barrow", scheduledAt: new Date("2026-12-09T01:00:00Z"), createdBy: "222222222222222222", lootMethod: "MS_OS",
    tankLimit: 2, healerLimit: 2, dpsLimit: 6, leader: { discordUserId: "111111111111111111" },
    guild: { settings: { language: "en" } },
    signups: [{ role: "TANK", status: "SIGNED_UP", late: false, characterName: "Thrak", member: { displayName: "T", discordUserId: "333333333333333333" } }],
    ...over
  });

  it("messages the leader once, and the poster when nobody leads", async () => {
    const send = vi.fn(async () => undefined);
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findMany = vi.fn(async () => [row(), row({ id: "r2", leader: null })]);
    expect(await runLeaderPrompts({ users: { send } } as never, { raid: { findMany, updateMany } } as never, {}, now)).toBe(2);
    expect(send).toHaveBeenNthCalledWith(1, "111111111111111111", expect.objectContaining({ content: expect.stringContaining("/invite Thrak") }));
    expect(send).toHaveBeenNthCalledWith(2, "222222222222222222", expect.objectContaining({ content: expect.stringContaining("nobody leads it yet") }));
    const where = (findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({ open: true, status: "PLANNED", leaderPromptAt: null });
  });

  it("sends nothing when another loop claimed the raid first", async () => {
    const send = vi.fn(async () => undefined);
    const db = { raid: { findMany: vi.fn(async () => [row()]), updateMany: vi.fn(async () => ({ count: 0 })) } };
    expect(await runLeaderPrompts({ users: { send } } as never, db as never, {}, now)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("the signup post of an open raid", () => {
  const input = {
    lang: "en" as const,
    raid: { id: "r1", title: "Barrow", description: null, status: "PLANNED" as const, scheduledAt: new Date("2026-12-09T01:00:00Z"), tankLimit: 2, healerLimit: 2, dpsLimit: 6 },
    signups: [],
    openRaid: { open: true, loot: "Need roll, main spec > off spec", leader: null }
  };

  it("shows the loot method and asks for a leader", () => {
    const fields = buildSignupEmbed(input).data.fields ?? [];
    expect(fields).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Loot", value: "Need roll, main spec > off spec" }),
      expect.objectContaining({ name: "👑 Leader", value: "wanted: press 👑 Lead" })
    ]));
    expect(JSON.stringify(signupLayout(input, []))).toContain("wanted: press 👑 Lead");
  });

  it("names the leader once there is one", () => {
    const fields = buildSignupEmbed({ ...input, openRaid: { ...input.openRaid, leader: "Kevin" } }).data.fields ?? [];
    expect(fields).toEqual(expect.arrayContaining([expect.objectContaining({ name: "👑 Leader", value: "Kevin" })]));
  });
});
