import { describe, expect, it, vi } from "vitest";
import { NEW_RAID_FRESH_MS, claimNudge, mobileRaidChanges, noticeText, raidAlertText, runMobileAlerts, snowflakeTime } from "../src/services/mobile-alerts.js";
import { officerRaidRoster, sendOfficerReminder } from "../src/services/mobile-raid-officer.js";
import { hostedPilot } from "../src/hosted-pilot.js";

// Phone raid alerts (4 December 2026): the new-raid push, the one "not answered" push a day before, and the officer view.
const now = new Date("2026-12-05T12:00:00Z");
const RAID = "craidraidraidraidraid01";
const at = (ms: number) => ({ title: "Molten Core", at: new Date(now.getTime() + ms).toISOString(), revision: "r" });

describe("new raid detection", () => {
  const since = new Date(now.getTime() - 60_000);
  it("announces a raid made since the phone's last check, once it is in the snapshot never again", () => {
    const current = { [RAID]: at(3 * 86_400_000) };
    expect(mobileRaidChanges({}, current, now, { [RAID]: now.getTime() - 30_000 }, since).map(a => a.kind)).toEqual(["new"]);
    expect(mobileRaidChanges(current, current, now, { [RAID]: now.getTime() - 30_000 }, since)).toEqual([]);
  });
  it("does not announce older raids, past raids, or anything without a creation time", () => {
    const current = { [RAID]: at(3 * 86_400_000) };
    expect(mobileRaidChanges({}, current, now, { [RAID]: since.getTime() - 3_600_000 }, since)).toEqual([]);
    expect(mobileRaidChanges({}, current, now, { [RAID]: now.getTime() - NEW_RAID_FRESH_MS - 1 }, new Date(0))).toEqual([]);
    expect(mobileRaidChanges({}, { [RAID]: at(-60_000) }, now, { [RAID]: now.getTime() }, since)).toEqual([]);
    expect(mobileRaidChanges({}, current, now)).toEqual([]);
  });
  it("reads a Discord event's creation time from its snowflake", () => {
    expect(snowflakeTime("175928847299117063")).toBe(1462015105796);
    expect(snowflakeTime("discord:1")).toBeNull();
  });
});

describe("push texts", () => {
  it("says what happened, in English and French", () => {
    expect(raidAlertText({ kind: "new" }, false)).toBe("A new raid was posted. Tap to see it and answer.");
    expect(raidAlertText({ kind: "reminder", lead: 86_400_000 }, false, true)).toBe("You have not answered this raid yet. Tap to answer.");
    expect(raidAlertText({ kind: "reminder", lead: 86_400_000 }, true)).toBe("Le raid commence demain, dans 24 heures.");
    expect(noticeText({ kind: "nudge", raidId: RAID, state: { title: "MC", at: now.toISOString() } }, true)).toEqual({ title: "MC", body: "Tu n'as pas encore répondu pour ce raid. Touche pour répondre." });
  });
  it("claims a nudge once per phone and raid", async () => {
    const seen = new Set<string>();
    const database = { mobileRaidNudge: { create: vi.fn(async ({ data }) => {
      const key = `${data.deviceId}:${data.raidId}`;
      if (seen.has(key)) throw Object.assign(new Error("unique"), { code: "P2002" });
      seen.add(key);
    }) } };
    expect(await claimNudge(database as never, "phone", RAID, "officer")).toBe(true);
    expect(await claimNudge(database as never, "phone", RAID, "auto")).toBe(false);
    database.mobileRaidNudge.create.mockRejectedValueOnce(new Error("down"));
    await expect(claimNudge(database as never, "other", RAID, "auto")).rejects.toThrow("down");
  });
});

describe("delivery", () => {
  const state = at(86_400_000 - 60_000);
  const run = async (opts: { signups?: { status: string }[]; payload: Record<string, unknown>; claimed?: boolean; device?: Record<string, unknown>; createdBy?: string; fail?: boolean; status?: string; gone?: boolean }) => {
    vi.spyOn(hostedPilot, "allows").mockReturnValue(true);
    const raid = { id: RAID, title: state.title, scheduledAt: new Date(state.at), updatedAt: now, signupChannelId: null, status: opts.status ?? "PLANNED", createdBy: opts.createdBy ?? "officer", signups: opts.signups ?? [] };
    const device = { id: "phone", enabled: true, generation: 1, expoPushToken: "ExpoPushToken[abcdefghijk]", locale: "en", raidNudges: true, newRaids: true, raidSpots: true, helpCalls: true, snapshot: {}, ...opts.device,
      credential: { revokedAt: null, member: { id: "m", guildId: "g", discordUserId: "u", status: "ACTIVE", guild: { discordId: "discord" } } } };
    const update = vi.fn();
    const create = vi.fn(async () => { if (opts.claimed) throw Object.assign(new Error("unique"), { code: "P2002" }); });
    const database = {
      guild: { findFirst: vi.fn().mockResolvedValue({ id: "g", scopeKey: "default" }) },
      raid: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(opts.gone ? null : raid) },
      mobileDevice: { findFirst: vi.fn().mockResolvedValue({ id: "phone" }), count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(device) },
      mobileRaidNudge: { create, deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      mobileDelivery: { deleteMany: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }), update, findMany: vi.fn(async ({ where }) => where.status === "PENDING" ? [{ id: "d", deviceId: "phone", generation: 1, attempts: 0, payload: opts.payload }] : []) }
    };
    const member = { guild: { channels: { fetch: vi.fn() } } };
    const client = { rest: { get: vi.fn().mockResolvedValue([]) }, guilds: { fetch: vi.fn().mockResolvedValue({ members: { fetch: vi.fn().mockResolvedValue(member) } }) } };
    const send = opts.fail ? vi.fn().mockResolvedValue(new Response("busy", { status: 503 })) : vi.fn().mockResolvedValue(Response.json({ data: { status: "ok", id: "ticket" } }));
    await runMobileAlerts(database as never, client as never, now, send);
    vi.restoreAllMocks();
    return { send, create, update, database, bodies: send.mock.calls.map(call => JSON.parse(call[1].body)) };
  };
  const dayBefore = { raidId: RAID, kind: "reminder", state, lead: 86_400_000 };

  it("turns the day-before reminder into the nudge for a member with no answer, and claims it", async () => {
    const { bodies, create } = await run({ payload: dayBefore });
    expect(bodies[0]).toMatchObject({ body: "You have not answered this raid yet. Tap to answer.", data: { kind: "nudge", raidId: RAID } });
    expect(create).toHaveBeenCalledWith({ data: { deviceId: "phone", raidId: RAID, source: "auto" } });
  });
  it("sends the plain reminder to a signed-up member, and nothing more to a member with no answer once the nudge is used or off", async () => {
    expect((await run({ payload: dayBefore, signups: [{ status: "SIGNED_UP" }] })).bodies[0]).toMatchObject({ body: "Your raid starts in 24 hours.", data: { kind: "reminder" } });
    for (const opts of [{ claimed: true }, { device: { raidNudges: false } }]) {
      const { send, update } = await run({ payload: dayBefore, ...opts });
      expect(send).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "DROPPED" }) }));
    }
  });
  // Raid notification settings (22 Dec 2026, owner: "Only alert if i signed up for that raid and when one is posted").
  it("sends changes only to members signed up for the raid, with the switch on", async () => {
    const payload = { raidId: RAID, kind: "changed", state };
    for (const status of ["SIGNED_UP", "WAITLISTED", "MAYBE"]) expect((await run({ payload, signups: [{ status }] })).bodies[0]).toMatchObject({ body: "Raid details changed.", data: { kind: "changed" } });
    for (const opts of [{}, { signups: [{ status: "CANCELLED" }] }, { signups: [{ status: "SIGNED_UP" }], device: { raidChanges: false } }]) {
      const { send, update } = await run({ payload, ...opts });
      expect(send).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "DROPPED" }) }));
    }
  });
  it("sends a cancellation to signed-up members, from the snapshot when the raid was deleted", async () => {
    const payload = { raidId: RAID, kind: "cancelled", state };
    expect((await run({ payload, status: "CANCELLED", signups: [{ status: "SIGNED_UP" }] })).bodies[0]).toMatchObject({ body: "This raid was cancelled.", data: { kind: "cancelled" } });
    expect((await run({ payload, status: "CANCELLED" })).send).not.toHaveBeenCalled();
    expect((await run({ payload: { ...payload, state: { ...state, mine: true } }, gone: true })).send).toHaveBeenCalledOnce();
    expect((await run({ payload, gone: true })).send).not.toHaveBeenCalled();
    expect((await run({ payload: { ...payload, state: { ...state, mine: true } }, gone: true, device: { raidChanges: false } })).send).not.toHaveBeenCalled();
  });
  it("gives the nudge back when the send fails, so the retry is still the nudge", async () => {
    const failed = await run({ payload: dayBefore, fail: true });
    expect(failed.database.mobileRaidNudge.deleteMany).toHaveBeenCalledWith({ where: { deviceId: "phone", raidId: RAID, source: "auto" } });
    expect(failed.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "DROPPED" }) }));
    expect((await run({ payload: dayBefore })).database.mobileRaidNudge.deleteMany).not.toHaveBeenCalled();
  });
  it("sends a new raid only with the switch on and to members who have not answered or made it", async () => {
    const payload = { raidId: RAID, kind: "new", state };
    expect((await run({ payload })).bodies[0]).toMatchObject({ body: "A new raid was posted. Tap to see it and answer.", data: { type: "raid", raidId: RAID, kind: "new" } });
    for (const opts of [{ device: { newRaids: false } }, { signups: [{ status: "MAYBE" }] }, { createdBy: "u" }]) {
      const { send, update } = await run({ payload, ...opts });
      expect(send).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "DROPPED" }) }));
    }
  });
  it("delivers an officer's reminder only while the member still has not answered", async () => {
    const payload = { raidId: RAID, kind: "nudge", state };
    expect((await run({ payload })).bodies[0]).toMatchObject({ body: "You have not answered this raid yet. Tap to answer.", data: { kind: "nudge", raidId: RAID } });
    expect((await run({ payload, signups: [{ status: "SIGNED_UP" }] })).send).not.toHaveBeenCalled();
    expect((await run({ payload, device: { raidNudges: false } })).send).not.toHaveBeenCalled();
  });
});

describe("officer raid view", () => {
  const signup = (memberId: string, status: string, role: string, name: string) => ({ memberId, status, role, late: false, characterName: null, character: { name, displayName: null }, member: { displayName: name } });
  const fake = (opts: { coreId?: string | null; seats?: { memberId: string; member: { displayName: string } }[]; closesAt?: Date | null; nudged?: string[] } = {}) => {
    const raid = { id: RAID, title: "Molten Core", scheduledAt: new Date(now.getTime() + 2 * 86_400_000), status: "PLANNED", coreId: opts.coreId === undefined ? "core" : opts.coreId, signupsCloseAt: opts.closesAt ?? null,
      tankLimit: 2, healerLimit: 4, dpsLimit: null, core: { name: "Main" },
      signups: [signup("a", "SIGNED_UP", "TANK", "Ada"), signup("b", "SIGNED_UP", "DPS", "Bo"), signup("c", "MAYBE", "HEALER", "Cy"), signup("d", "CANCELLED", "DPS", "Di"), signup("e", "WAITLISTED", "DPS", "Ed")] };
    const seats = opts.seats ?? ["a", "b", "x", "y"].map(memberId => ({ memberId, member: { displayName: memberId.toUpperCase() } }));
    const nudged = new Set(opts.nudged ?? []);
    const deliveries: unknown[] = [];
    const database = {
      raid: { findFirst: vi.fn().mockResolvedValue(raid) },
      raidCoreMember: { findMany: vi.fn().mockResolvedValue(seats) },
      raidSignup: { findMany: vi.fn().mockResolvedValue([{ memberId: "r1", member: { displayName: "Recent" } }]) },
      mobileDevice: { findMany: vi.fn().mockResolvedValue([{ id: "phone-x", generation: 2, credential: { memberId: "x" } }]) },
      mobileRaidNudge: {
        findMany: vi.fn(async () => [...nudged].map(memberId => ({ device: { credential: { memberId } } }))),
        create: vi.fn(async ({ data }) => { if (nudged.has("x") && data.deviceId === "phone-x") throw Object.assign(new Error("unique"), { code: "P2002" }); nudged.add("x"); })
      },
      mobileDelivery: { upsert: vi.fn(async ({ create }) => { deliveries.push(create); }) }
    };
    return { database, deliveries, raid };
  };

  it("lists sign-ups by role and the core members who have not answered, with their phones", async () => {
    const { database } = fake();
    const result = await officerRaidRoster(database as never, "g", RAID, now);
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.roster.signedUp.TANK.map(p => p.name)).toEqual(["Ada"]);
    expect(result.roster.signedUp.DPS.map(p => p.name)).toEqual(["Bo"]);
    expect(result.roster.maybe.map(p => p.name)).toEqual(["Cy"]);
    expect(result.roster.cantCome.map(p => p.name)).toEqual(["Di"]);
    expect(result.roster.waitlist.map(p => p.name)).toEqual(["Ed"]);
    expect(result.roster.unanswered).toEqual([{ name: "X", phone: true, reminded: false }, { name: "Y", phone: false, reminded: false }]);
    expect(result.roster).toMatchObject({ expected: "core", reachable: 1, officer: true });
    expect(database.raidCoreMember.findMany.mock.calls[0]![0].where.coreId).toBe("core");
  });
  it("shows a member who is coming but never who has not answered, nor anyone's phone", async () => {
    const { database } = fake();
    const result = await officerRaidRoster(database as never, "g", RAID, now, { officer: false, memberId: "a" });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.roster.signedUp.TANK.map(p => p.name)).toEqual(["Ada"]);
    expect(result.roster.cantCome.map(p => p.name)).toEqual(["Di"]);
    expect(result.roster).toMatchObject({ unanswered: [], reachable: 0, officer: false });
    expect(database.raidCoreMember.findMany).not.toHaveBeenCalled();
    expect(database.mobileDevice.findMany).not.toHaveBeenCalled();
  });
  it("lists in-game answers of unlinked characters in their role column with class, and names the leader (12 Dec 2026)", async () => {
    const { database, raid } = fake();
    Object.assign(raid, { open: true, leaderMemberId: null, calendarUnlinked: ["Nekthrax [WARLOCK] \u{1F451}", "Tinyheals [PRIEST]?", "Ada [WARRIOR]", "Mystery"] });
    raid.signups[1] = { ...raid.signups[1]!, character: { name: "Bo", displayName: null, className: "Mage" } } as never;
    const result = await officerRaidRoster(database as never, "g", RAID, now, { officer: false, memberId: "a" });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.roster.signedUp.DPS).toEqual([
      { name: "Bo", role: "DPS", late: false, className: "MAGE", kind: "RANGED" },
      { name: "Mystery", role: "DPS", late: false, game: true, guessed: true },
      { name: "Nekthrax", role: "DPS", late: false, game: true, className: "WARLOCK", kind: "RANGED", lead: true }
    ]);
    // A tentative in-game answer is a maybe; a name already on the post (Ada) is not doubled.
    expect(result.roster.maybe.map(p => [p.name, p.game, p.guessed])).toEqual([["Cy", undefined, undefined], ["Tinyheals", true, true]]);
    expect(result.roster.signedUp.TANK.map(p => p.name)).toEqual(["Ada"]);
    expect(result.roster).toMatchObject({ leader: "Nekthrax", open: true });
  });
  it("falls back to every core's members, then to recent raiders", async () => {
    expect(await officerRaidRoster(fake({ coreId: null }).database as never, "g", RAID, now)).toMatchObject({ roster: { expected: "cores" } });
    const recent = await officerRaidRoster(fake({ coreId: null, seats: [] }).database as never, "g", RAID, now);
    expect(recent).toMatchObject({ roster: { expected: "recent", unanswered: [{ name: "Recent" }] } });
  });
  it("refuses bad or foreign raid ids", async () => {
    const { database } = fake();
    expect(await officerRaidRoster(database as never, "g", "../x", now)).toEqual({ status: "invalid" });
    database.raid.findFirst.mockResolvedValueOnce(null);
    expect(await officerRaidRoster(database as never, "g", RAID, now)).toEqual({ status: "gone" });
    expect(database.raid.findFirst.mock.calls[0]![0].where).toEqual({ id: RAID, guildId: "g", isTest: false });
  });
  it("sends one reminder per member and raid, never twice", async () => {
    const { database, deliveries } = fake();
    expect(await sendOfficerReminder(database as never, "g", RAID, now)).toEqual({ status: "ok", sent: 1, alreadyReminded: 0, withoutPhone: 1 });
    expect(deliveries).toEqual([expect.objectContaining({ deviceId: "phone-x", generation: 2, payload: { kind: "nudge", raidId: RAID, state: { title: "Molten Core", at: new Date(now.getTime() + 2 * 86_400_000).toISOString() } } })]);
    expect(await sendOfficerReminder(database as never, "g", RAID, now)).toEqual({ status: "ok", sent: 0, alreadyReminded: 1, withoutPhone: 1 });
    expect(deliveries).toHaveLength(1);
  });
  it("sends nothing once sign-ups are closed", async () => {
    const { database, deliveries } = fake({ closesAt: new Date(now.getTime() - 1) });
    expect(await sendOfficerReminder(database as never, "g", RAID, now)).toEqual({ status: "closed" });
    expect(deliveries).toEqual([]);
  });
});

describe("a raid check that fails for a while", () => {
  // One phone, checked every minute; Discord is down from minute 2 to 12.
  const min = (m: number) => new Date(now.getTime() + m * 60_000);
  const world = () => {
    vi.spyOn(hostedPilot, "allows").mockReturnValue(true);
    const raids: Record<string, unknown>[] = [];
    const device: Record<string, unknown> = { id: `phone-${Math.random()}`, enabled: true, generation: 1, expoPushToken: "ExpoPushToken[abcdefghijk]", locale: "en", snapshot: {}, checkedAt: now,
      credential: { revokedAt: null, member: { id: "m", guildId: "g", discordUserId: "u", status: "ACTIVE", guild: { discordId: "d" } } } };
    const queued: string[] = [];
    const database = { guild: { findFirst: async () => ({ id: "g", scopeKey: "default" }) }, raid: { findMany: async () => [...raids], findFirst: async () => null },
      mobileDevice: { findFirst: async () => ({ id: device["id"] }), findMany: async () => [{ ...device }], findUnique: async () => device, update: async () => ({}), updateMany: async ({ data }: { data: object }) => { Object.assign(device, data); return { count: 1 }; } },
      mobileDelivery: { deleteMany: async () => ({}), findMany: async () => [], updateMany: async () => ({ count: 0 }), upsert: async ({ create }: { create: { payload: { kind: string; raidId: string } } }) => { queued.push(`${create.payload.kind}:${create.payload.raidId}`); } },
      $transaction: async (work: (tx: unknown) => Promise<unknown>): Promise<unknown> => work(database) };
    const member = { guild: { channels: { fetch: async () => ({ permissionsFor: () => ({ has: () => true }) }) } }, permissions: { has: () => true }, roles: { cache: new Map() } };
    let down = false;
    const client = { rest: { get: async () => [] }, guilds: { fetch: async () => { if (down) throw new Error("HTTP 503"); return { members: { fetch: async () => member } }; } } };
    const check = async (from: number, to: number, failing: boolean) => { down = failing; for (let m = from; m <= to; m++) await runMobileAlerts(database as never, client as never, min(m), vi.fn() as never); };
    const raid = (id: string, createdAt: Date) => raids.push({ id, title: "Barrow", scheduledAt: min(3 * 1440), createdAt, updatedAt: createdAt, signupChannelId: "c", status: "PLANNED", signups: [] });
    return { device, queued, check, raid };
  };

  it("still announces a raid made meanwhile as new, once, and never an older one", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const w = world();
    await w.check(1, 1, false);
    w.raid("made-meanwhile", min(3));
    w.raid("made-yesterday", min(-1440)); // visible to this member only since the outage
    await w.check(2, 12, true);
    expect(w.queued).toEqual([]);
    await w.check(13, 20, false);
    expect(w.queued).toEqual(["new:made-meanwhile"]);
    w.raid("older-again", min(5)); // the clock is the last check again, not the start of the outage
    await w.check(21, 22, false);
    expect(w.queued).toEqual(["new:made-meanwhile"]);
  });

  it("starts over when push was turned on again during the failure", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const w = world();
    await w.check(1, 1, false);
    w.raid("before-enrolling", min(3));
    await w.check(2, 8, true);
    Object.assign(w.device, { generation: 2, checkedAt: min(8), snapshot: {} });
    await w.check(13, 14, false);
    expect(w.queued).toEqual([]);
  });
});
