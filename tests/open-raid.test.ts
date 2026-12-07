import { describe, expect, it, vi } from "vitest";
import {
  OPEN_RAID_LOOT, OPEN_RAID_POINTS, inviteLines, leaderBriefText, lootLabel, missingRolesText, raidPointAwards, runLeaderPrompts, runsOpenRaid,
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
  it("defaults to need roll, main spec over off spec, and names every method in English and French", () => {
    expect(OPEN_RAID_LOOT[0]).toBe("MS_OS");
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
  const members = new Map([["m1", "u1"], ["m2", "u2"], ["m3", "u3"], ["m4", "u4"]]);
  const base = { raidId: "r1", title: "Barrow", leaderMemberId: "m1", members };

  it("gives everyone who showed up points and the leader a bonus", () => {
    const awards = raidPointAwards({ ...base,
      attendance: [{ memberId: "m1", status: "PRESENT" }, { memberId: "m2", status: "LATE" }, { memberId: "m3", status: "ABSENT" }],
      signups: [], killRosters: [] });
    expect(awards).toEqual([
      { userId: "u1", amount: OPEN_RAID_POINTS.present, reference: "raid:r1:u1", reason: "Raid: Barrow" },
      { userId: "u1", amount: OPEN_RAID_POINTS.leaderBonus, reference: "raidlead:r1", reason: "Raid leader: Barrow" },
      { userId: "u2", amount: OPEN_RAID_POINTS.present, reference: "raid:r1:u2", reason: "Raid: Barrow" }
    ]);
  });

  it("counts a signed-up character named in a boss kill roster, unless marked absent", () => {
    const awards = raidPointAwards({ ...base, leaderMemberId: null,
      attendance: [{ memberId: "m3", status: "ABSENT" }],
      signups: [
        { memberId: "m2", status: "SIGNED_UP", characterName: "Mirelle" },
        { memberId: "m3", status: "SIGNED_UP", characterName: "Thrak" },
        { memberId: "m4", status: "CANCELLED", characterName: "Ana" }
      ],
      killRosters: [["mirelle-forever", "thrak", "ana"]] });
    expect(awards.map(award => award.userId)).toEqual(["u2"]);
  });

  it("gives no leader bonus to a leader who did not show up", () => {
    const awards = raidPointAwards({ ...base, attendance: [{ memberId: "m2", status: "PRESENT" }], signups: [], killRosters: [] });
    expect(awards.some(award => award.reference.startsWith("raidlead:"))).toBe(false);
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
