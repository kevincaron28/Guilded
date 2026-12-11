import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readAddonExport } from "../companion/lua-export.mjs";
import { standingsToLua } from "../companion/standings.mjs";
import { parseAddonSnapshot } from "../src/integrations/addon.js";
import { applyGamePlan, calendarPlanHasWork, describeCalendar, eventPreset, MISSING_CONFIRM_MS, planCalendarSync, readEventChoices, unlinkedLeadOf, type GamePlan } from "../src/services/calendar-sync.js";
import { DEFAULT_OPEN_RAID_LOOT, OPEN_RAID_LOOT, lootLabel } from "../src/services/open-raid.js";

// (11 Dec 2026) In-game guild events with no Discord raid get one made by the bot; it follows the event and is cancelled with it.

const NOW = new Date("2026-12-11T12:00:00Z");
const SCAN = { scanAt: new Date("2026-12-11T11:55:00Z"), confirmed: true, cores: [{ id: "core-pbr", name: "Pull Before Ready" }, { id: "core-tue", name: "Tuesday" }] };
const CHARACTERS = [
  { id: "c1", name: "Kevin", realm: "Forever", memberId: "m-kevin" },
  { id: "c2", name: "Ann", realm: "Forever", memberId: "m-ann" }
];
const events = (...rows: Record<string, unknown>[]) => parseAddonSnapshot({
  source: "Guilded", exportedAt: NOW.toISOString(),
  calendarEvents: rows.map((row, index) => ({ ref: `e${index + 1}`, title: "Onyxia", startsAt: "2026-12-12T01:00:00Z", invites: [], ...row }))
}).calendarEvents;

type Row = { id: string; title: string; scheduledAt: Date; status?: string; isTest?: boolean; gameEventRef?: string | null; open?: boolean; leaderMemberId?: string | null };
function tx(rows: Row[]) {
  return { raid: { findMany: async ({ where }: { where: Record<string, unknown> }) => {
    if ("gameEventRef" in where) return rows.filter(row => row.gameEventRef).map(row => ({ status: "PLANNED", isTest: false, ...row }));
    if (where["id"]) return rows.filter(row => row.id === where["id"]);
    const range = where["scheduledAt"] as { gte: Date; lte: Date };
    return rows.filter(row => (row.status ?? "PLANNED") === "PLANNED" && row.scheduledAt >= range.gte && row.scheduledAt <= range.lte);
  } } };
}

describe("reading what an in-game event asks for", () => {
  it("takes Guilded's panel choices first, then words in the title or description, then the event's maker as leader", () => {
    expect(readEventChoices({ title: "Ony", core: "pull before ready", loot: "SOFT_RES", lead: "Ann", creator: "Kevin" }, SCAN.cores))
      .toEqual({ core: SCAN.cores[0], loot: "SOFT_RES", lead: "Ann" });
    expect(readEventChoices({ title: "Onyxia", description: "Bring fire resist\nCore: Tuesday\nLoot: SR", creator: "Kevin" }, SCAN.cores))
      .toEqual({ core: SCAN.cores[1], loot: "SOFT_RES", lead: "Kevin" });
    expect(readEventChoices({ title: "Pull Before Ready - Onyxia" }, SCAN.cores).core?.id).toBe("core-pbr");
    // "tuesday" inside another word is not the core; no core named means an open raid.
    expect(readEventChoices({ title: "Tuesdays are fun", description: "loot: ms > os +1" }, SCAN.cores)).toEqual({ loot: "MS_OS_PLUS1" });
    expect(readEventChoices({ title: "Onyxia", description: "Loot: council" }, SCAN.cores).loot).toBe("LOOT_COUNCIL");
    expect(readEventChoices({ title: "Onyxia", description: "Loot: need before greed" }, SCAN.cores).loot).toBe("GROUP_LOOT");
    expect(readEventChoices({ title: "Onyxia", description: "loot: MS>OS" }, SCAN.cores).loot).toBe("MS_OS");
  });

  it("picks the raid preset from the raid chosen in the event window, else a raid named in the title", () => {
    expect(eventPreset({ title: "Friday raid", instance: "Onyxia's Lair" })).toBe("onyxia");
    expect(eventPreset({ title: "Hyjal prog" })).toBe("hyjal");
    expect(eventPreset({ title: "Fun night" })).toBeUndefined();
  });
});

describe("planning the raids of in-game events", () => {
  it("makes an open raid (MS > OS +1, maker leads) for an event nobody made on Discord, with its answers", async () => {
    const plan = await planCalendarSync(tx([]) as never, "g1", events({ title: "Onyxia", creator: "Kevin", instance: "Onyxia's Lair", description: "Bring FR gear",
      invites: [{ character: "Ann", status: "ACCEPTED" }, { character: "Stranger", status: "TENTATIVE" }] }), CHARACTERS, NOW, SCAN);
    expect(plan.unmatched).toEqual([]);
    expect(plan.game?.creates).toEqual([expect.objectContaining({
      ref: "e1", title: "Onyxia", lootMethod: DEFAULT_OPEN_RAID_LOOT, leaderMemberId: "m-kevin", leaderName: "Kevin", preset: "onyxia", description: "Bring FR gear",
      // The maker comes too: signed up with the answers.
      entries: [expect.objectContaining({ memberId: "m-ann", availability: "AVAILABLE" }), expect.objectContaining({ memberId: "m-kevin", availability: "AVAILABLE" })], unlinkedAnswers: ["Stranger?"]
    })]);
    expect(plan.game?.creates[0]?.coreId).toBeUndefined();
    expect(calendarPlanHasWork(plan)).toBe(true);
  });

  it("makes a core raid when the event names a core", async () => {
    const plan = await planCalendarSync(tx([]) as never, "g1", events({ description: "core: Pull Before Ready" }), CHARACTERS, NOW, SCAN);
    expect(plan.game?.creates[0]).toMatchObject({ coreId: "core-pbr", coreName: "Pull Before Ready" });
    expect(plan.game?.creates[0]?.lootMethod).toBeUndefined();
  });

  it("never makes a second raid next to a Discord raid at the same time, and skips meetings, old reads and events about to start", async () => {
    const discord = [{ id: "r1", title: "Ony night", scheduledAt: new Date("2026-12-12T01:15:00Z") }];
    const near = await planCalendarSync(tx(discord) as never, "g1", events({}), CHARACTERS, NOW, SCAN);
    expect(near.game).toBeUndefined();
    expect(near.unmatched[0]?.reason).toMatch(/Ony night.*same time/);
    expect((await planCalendarSync(tx([]) as never, "g1", events({ title: "Officer meeting", kind: "MEETING" }), CHARACTERS, NOW, SCAN))).toEqual({ matches: [], unmatched: [] });
    const stale = await planCalendarSync(tx([]) as never, "g1", events({}), CHARACTERS, NOW, { ...SCAN, scanAt: new Date("2026-12-10T12:00:00Z") });
    expect(stale.game).toBeUndefined();
    expect(stale.unmatched).toHaveLength(1);
    const soon = await planCalendarSync(tx([]) as never, "g1", events({ startsAt: "2026-12-11T12:02:00Z" }), CHARACTERS, NOW, SCAN);
    expect(soon.game).toBeUndefined();
    // Without the scan details (older callers), nothing is made: the event is reported as before.
    expect((await planCalendarSync(tx([]) as never, "g1", events({}), CHARACTERS, NOW)).game).toBeUndefined();
  });

  it("follows the event's title and time, signs its answers up, and never remakes a cancelled raid", async () => {
    const made = [{ id: "g-raid", title: "Onyxia", scheduledAt: new Date("2026-12-12T01:00:00Z"), gameEventRef: "e1" }];
    const plan = await planCalendarSync(tx(made) as never, "g1", events({ title: "Onyxia + Ann", startsAt: "2026-12-12T02:00:00Z", invites: [{ character: "Ann", status: "ACCEPTED" }] }), CHARACTERS, NOW, SCAN);
    expect(plan.game?.edits).toEqual([{ raidId: "g-raid", title: "Onyxia + Ann", startsAt: new Date("2026-12-12T02:00:00Z") }]);
    expect(plan.game?.seen).toEqual(["g-raid"]);
    expect(plan.matches[0]).toMatchObject({ raidId: "g-raid", entries: [expect.objectContaining({ memberId: "m-ann" })] });
    const cancelled = await planCalendarSync(tx([{ ...made[0]!, status: "CANCELLED" }]) as never, "g1", events({}), CHARACTERS, NOW, SCAN);
    expect(cancelled).toEqual({ matches: [], unmatched: [] });
  });

  it("lists a made raid whose event is gone as missing, only when the read time is known and the read is believable", async () => {
    const made = [{ id: "g-raid", title: "Onyxia", scheduledAt: new Date("2026-12-12T01:00:00Z"), gameEventRef: "e-gone" }];
    const other = events({ title: "Something else", kind: "OTHER" });
    expect((await planCalendarSync(tx(made) as never, "g1", other, CHARACTERS, NOW, SCAN)).game?.missing).toEqual([{ raidId: "g-raid", title: "Onyxia" }]);
    // Older companions send no read time: a deleted event cannot be told from a calendar that was not read.
    expect((await planCalendarSync(tx(made) as never, "g1", other, CHARACTERS, NOW, { ...SCAN, confirmed: false })).game).toBeUndefined();
    // An empty read while two made raids are expected: most likely the calendar had not loaded.
    const two = [...made, { id: "g2", title: "BWL", scheduledAt: new Date("2026-12-13T01:00:00Z"), gameEventRef: "e-gone-2" }];
    expect((await planCalendarSync(tx(two) as never, "g1", [], CHARACTERS, NOW, SCAN)).game).toBeUndefined();
    // Renamed "CANCELLED - ..." in game: cancelled at once.
    const renamed = await planCalendarSync(tx([{ ...made[0]!, gameEventRef: "e1" }]) as never, "g1", events({ title: "CANCELLED - Onyxia" }), CHARACTERS, NOW, SCAN);
    expect(renamed.game?.missing).toEqual([{ raidId: "g-raid", title: "Onyxia", now: true }]);
  });
});

function fakeDb(raids: Record<string, { title: string; status: string; gameEventRef?: string; gameEventSeenAt?: Date | null; gameEventMissingAt?: Date | null; scheduledAt?: Date }>) {
  const calls: string[] = [];
  const signedUp = new Set<string>();
  const database = {
    raid: {
      findFirst: async ({ where }: { where: { id?: string; gameEventRef?: string | { not: null }; status?: string } }) => {
        if (typeof where.gameEventRef === "string") return Object.entries(raids).some(([, raid]) => raid.gameEventRef === where.gameEventRef) ? { id: "x" } : null;
        const raid = where.id ? raids[where.id] : undefined;
        return raid && (!where.status || raid.status === where.status) ? raid : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { Object.assign(raids[where.id]!, data); calls.push(`update:${where.id}`); return raids[where.id]; },
      updateMany: async ({ where, data }: { where: { id: string | { in: string[] }; leaderMemberId?: null }; data: Record<string, unknown> }) => {
        if (typeof where.id === "string") {
          const raid = raids[where.id] as Record<string, unknown> | undefined;
          if (!raid || raid["leaderMemberId"]) return { count: 0 };
          Object.assign(raid, data); calls.push(`lead:${where.id}`); return { count: 1 };
        }
        for (const id of where.id.in) Object.assign(raids[id]!, data); calls.push(`seen:${where.id.in.join(",")}`); return { count: where.id.in.length };
      }
    },
    member: { findFirst: async () => ({ discordUserId: "111" }) },
    raidSignup: { findFirst: async ({ where }: { where: { raidId: string; memberId: string } }) => signedUp.has(`${where.raidId}:${where.memberId}`) ? { id: "s" } : null }
  };
  const service = {
    create: async (input: Record<string, unknown>) => {
      if (Object.values(raids).some(raid => raid.gameEventRef === input["gameEventRef"])) throw Object.assign(new Error("dup"), { code: "P2002" });
      const id = `new-${Object.keys(raids).length}`;
      raids[id] = { title: String(input["title"]), status: "PLANNED", gameEventRef: String(input["gameEventRef"]), scheduledAt: input["scheduledAt"] as Date };
      calls.push(`create:${JSON.stringify({ open: input["open"], lootMethod: input["lootMethod"], coreId: input["coreId"], leaderMemberId: input["leaderMemberId"], createdBy: input["createdBy"], preset: input["preset"] })}`);
      return { id, title: String(input["title"]), scheduledAt: input["scheduledAt"] as Date };
    },
    edit: async (id: string, _guild: string, input: { title?: string; scheduledAt?: Date }) => { calls.push(`edit:${id}:${input.title ?? ""}`); Object.assign(raids[id]!, input); return { title: raids[id]!.title }; },
    cancel: async (id: string) => { raids[id]!.status = "CANCELLED"; calls.push(`cancel:${id}`); return raids[id]; }
  };
  return { database, service, calls, raids, signedUp };
}

const gamePlan = (over: Partial<GamePlan> = {}): GamePlan => ({ scanAt: new Date("2026-12-11T11:55:00Z"), confirmed: true, creates: [], edits: [], seen: [], missing: [], ...over });

describe("the event's maker (11 Dec 2026)", () => {
  const LINKED = [...CHARACTERS, { id: "c9", name: "Nekthrax Doomfist", realm: "Forever", memberId: "m-nek" }];

  it("signs the maker up on the raid made from the event, and leads it", async () => {
    const plan = await planCalendarSync(tx([]) as never, "g1", events({ title: "Raid", creator: "Nekthrax Doomfist", description: "Barrow deep, soyez preparer.", kind: "PVP" }), LINKED, NOW, SCAN);
    // Made as PvP in game by mistake, but it says raid and names Barrow Deeps: still a raid.
    expect(plan.game?.creates[0]).toMatchObject({ leaderMemberId: "m-nek", preset: "barrow", entries: [{ memberId: "m-nek", availability: "AVAILABLE" }] });
  });

  it("makes the maker lead an open raid made before the maker was known, once", async () => {
    const made = [{ id: "g-raid", title: "Raid", scheduledAt: new Date("2026-12-12T01:00:00Z"), gameEventRef: "e1", open: true, leaderMemberId: null }];
    const plan = await planCalendarSync(tx(made) as never, "g1", events({ title: "Raid", creator: "Nekthrax Doomfist" }), LINKED, NOW, SCAN);
    expect(plan.game?.leads).toEqual([{ raidId: "g-raid", memberId: "m-nek", name: "Nekthrax Doomfist" }]);
    expect(plan.matches[0]?.entries).toEqual([expect.objectContaining({ memberId: "m-nek", availability: "AVAILABLE" })]);
    const led = await planCalendarSync(tx([{ ...made[0]!, leaderMemberId: "m-ann" }]) as never, "g1", events({ title: "Raid", creator: "Nekthrax Doomfist" }), LINKED, NOW, SCAN);
    expect(led.game?.leads).toBeUndefined();
  });

  it("shows a maker linked to nobody as the lead by character name, until they link (then they lead for real)", async () => {
    const made = [{ id: "g-raid", title: "Raid", scheduledAt: new Date("2026-12-12T01:00:00Z"), gameEventRef: "e1", open: true, leaderMemberId: null }];
    const raid = events({ title: "Raid", creator: "Nekthrax-Forever", invites: [{ character: "Nekthrax", realm: "Forever", status: "TENTATIVE" }, { character: "Bob", realm: "Forever", status: "ACCEPTED" }] });
    const plan = await planCalendarSync(tx(made) as never, "g1", raid, CHARACTERS, NOW, SCAN);
    expect(plan.game?.leads).toBeUndefined();
    expect(plan.matches[0]?.unlinkedAnswers).toEqual(["Nekthrax \u{1F451}", "Bob"]);
    expect(unlinkedLeadOf(plan.matches[0]?.unlinkedAnswers)).toBe("Nekthrax");
    const fresh = await planCalendarSync(tx([]) as never, "g1", events({ title: "Raid", creator: "Nekthrax" }), CHARACTERS, NOW, SCAN);
    expect(fresh.game?.creates[0]).toMatchObject({ unlinkedAnswers: ["Nekthrax \u{1F451}"] });
    expect(fresh.game?.creates[0]?.leaderMemberId).toBeUndefined();
    // Linked later: a member leads, and the in-game list no longer names them.
    const linked = await planCalendarSync(tx(made) as never, "g1", raid, [...CHARACTERS, { id: "c9", name: "Nekthrax", realm: "Forever", memberId: "m-nek" }], NOW, SCAN);
    expect(linked.game?.leads).toEqual([{ raidId: "g-raid", memberId: "m-nek", name: "Nekthrax" }]);
    expect(linked.matches[0]?.unlinkedAnswers).toEqual(["Bob"]);
    // A raid that already has a leader, a core raid, or "Lead: volunteer" names nobody.
    expect((await planCalendarSync(tx([{ ...made[0]!, leaderMemberId: "m-ann" }]) as never, "g1", raid, CHARACTERS, NOW, SCAN)).matches[0]?.unlinkedAnswers).toEqual(["Nekthrax?", "Bob"]);
    expect((await planCalendarSync(tx([]) as never, "g1", events({ creator: "Nekthrax", description: "Core: Tuesday" }), CHARACTERS, NOW, SCAN)).game?.creates[0]?.unlinkedAnswers).toEqual([]);
    expect((await planCalendarSync(tx([]) as never, "g1", events({ creator: "Nekthrax", description: "Lead: volunteer" }), CHARACTERS, NOW, SCAN)).game?.creates[0]?.unlinkedAnswers).toEqual([]);
  });

  it("skips a PvP or meeting event that does not say raid", async () => {
    expect((await planCalendarSync(tx([]) as never, "g1", events({ title: "Warsong premade", kind: "PVP" }), LINKED, NOW, SCAN)).game).toBeUndefined();
  });
});

describe("applying the raids of in-game events", () => {
  it("makes the raid once (a second run, or a P2002 race, changes nothing), as an open raid led by the maker", async () => {
    const { database, service, calls } = fakeDb({});
    const create = { ref: "e1", title: "Onyxia", startsAt: new Date("2026-12-12T01:00:00Z"), lootMethod: "MS_OS_PLUS1" as const, leaderMemberId: "m-kevin", leaderName: "Kevin", preset: "onyxia",
      entries: [{ memberId: "m-ann", name: "Ann", availability: "AVAILABLE" as const }], unlinkedAnswers: [] };
    const first = await applyGamePlan(database as never, "g1", gamePlan({ creates: [create] }), service as never);
    expect(first.created).toEqual([{ raidId: "new-0", title: "Onyxia", startsAt: create.startsAt, loot: "MS_OS_PLUS1", leader: "Kevin" }]);
    expect(first.matches[0]).toMatchObject({ raidId: "new-0", entries: create.entries });
    expect(calls[0]).toBe(`create:${JSON.stringify({ open: true, lootMethod: "MS_OS_PLUS1", leaderMemberId: "m-kevin", createdBy: "111", preset: "onyxia" })}`);
    const again = await applyGamePlan(database as never, "g1", gamePlan({ creates: [create] }), service as never);
    expect(again.created).toEqual([]);
    expect(describeCalendar({ matched: 1, signedUp: 0, maybe: 0, waitlisted: 0, alreadyOnDiscord: 0, failed: 0, declined: 0, unlinked: [], unmatched: [], changedRaidIds: [], created: first.created }))
      .toContain("Made Discord raid **Onyxia**");
  });

  it("moves the raid with its event, but never back with an older read", async () => {
    const { database, service, calls } = fakeDb({ r1: { title: "Onyxia", status: "PLANNED", gameEventRef: "e1", gameEventSeenAt: new Date("2026-12-11T12:30:00Z") } });
    await applyGamePlan(database as never, "g1", gamePlan({ edits: [{ raidId: "r1", title: "Old title" }] }), service as never);
    expect(calls).toEqual([]);
    const { database: db2, service: s2, calls: c2 } = fakeDb({ r1: { title: "Onyxia", status: "PLANNED", gameEventRef: "e1", gameEventSeenAt: new Date("2026-12-11T11:00:00Z") } });
    const out = await applyGamePlan(db2 as never, "g1", gamePlan({ edits: [{ raidId: "r1", title: "Onyxia 2" }], seen: ["r1"] }), s2 as never);
    expect(c2).toEqual(["edit:r1:Onyxia 2", "seen:r1"]);
    expect(out.edited).toEqual(["Onyxia 2"]);
  });

  it("sets the maker as leader only while the open raid has none", async () => {
    const { database, service, calls } = fakeDb({ r1: { title: "Raid", status: "PLANNED", gameEventRef: "e1" } });
    const out = await applyGamePlan(database as never, "g1", gamePlan({ leads: [{ raidId: "r1", memberId: "m-nek", name: "Nekthrax Doomfist" }] }), service as never);
    expect(out.leads).toEqual(["Nekthrax Doomfist"]);
    expect(calls).toEqual(["lead:r1"]);
    const again = await applyGamePlan(database as never, "g1", gamePlan({ leads: [{ raidId: "r1", memberId: "m-nek", name: "Nekthrax Doomfist" }] }), service as never);
    expect(again.leads).toEqual([]);
  });

  it("never makes the maker lead again once they answered on the raid (stepped down, can't come)", async () => {
    const { database, service, calls, signedUp } = fakeDb({ r1: { title: "Raid", status: "PLANNED", gameEventRef: "e1" } });
    signedUp.add("r1:m-nek");
    const out = await applyGamePlan(database as never, "g1", gamePlan({ leads: [{ raidId: "r1", memberId: "m-nek", name: "Nekthrax Doomfist" }] }), service as never);
    expect(out.leads).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("does not lead or sign up the maker who picked Not me in the panel", async () => {
    const plan = await planCalendarSync(tx([]) as never, "g1", events({ creator: "Kevin", description: "Core: none | Loot: MS > OS +1 | Lead: volunteer" }), CHARACTERS, NOW, SCAN);
    expect(plan.game?.creates[0]?.leaderMemberId).toBeUndefined();
    expect(plan.game?.creates[0]?.entries).toEqual([]);
  });

  it("cancels the raid only after two reads at least ten minutes apart missed its event", async () => {
    const { database, service, calls, raids } = fakeDb({ r1: { title: "Onyxia", status: "PLANNED", gameEventRef: "e1", gameEventSeenAt: new Date("2026-12-11T11:00:00Z") } });
    const missing = [{ raidId: "r1", title: "Onyxia" }];
    await applyGamePlan(database as never, "g1", gamePlan({ missing }), service as never);
    expect(raids["r1"]!.gameEventMissingAt).toEqual(new Date("2026-12-11T11:55:00Z"));
    // The same read again (the upload's follow-up and a retry): still not cancelled.
    await applyGamePlan(database as never, "g1", gamePlan({ missing }), service as never);
    await applyGamePlan(database as never, "g1", gamePlan({ missing, scanAt: new Date(new Date("2026-12-11T11:55:00Z").getTime() + MISSING_CONFIRM_MS - 1000) }), service as never);
    expect(raids["r1"]!.status).toBe("PLANNED");
    const out = await applyGamePlan(database as never, "g1", gamePlan({ missing, scanAt: new Date("2026-12-11T12:10:00Z") }), service as never);
    expect(out.cancelled).toEqual(["Onyxia"]);
    expect(calls).toContain("cancel:r1");
  });

  it("forgets a miss when a later read sees the event again, and cancels at once when renamed CANCELLED", async () => {
    const { database, service, raids } = fakeDb({ r1: { title: "Onyxia", status: "PLANNED", gameEventRef: "e1", gameEventSeenAt: null, gameEventMissingAt: new Date("2026-12-11T11:00:00Z") } });
    await applyGamePlan(database as never, "g1", gamePlan({ seen: ["r1"] }), service as never);
    expect(raids["r1"]!.gameEventMissingAt).toBeNull();
    const now = await applyGamePlan(database as never, "g1", gamePlan({ scanAt: new Date("2026-12-11T12:30:00Z"), missing: [{ raidId: "r1", title: "Onyxia", now: true }] }), service as never);
    expect(now.cancelled).toEqual(["Onyxia"]);
  });
});

describe("open raid loot", () => {
  it("defaults to MS > OS with +1 and keeps soft reserve as an option", () => {
    expect(DEFAULT_OPEN_RAID_LOOT).toBe("MS_OS_PLUS1");
    expect(OPEN_RAID_LOOT[0]).toBe("MS_OS_PLUS1");
    expect(OPEN_RAID_LOOT).toContain("SOFT_RES");
    expect(lootLabel("en", "MS_OS_PLUS1")).toMatch(/\+1/);
    expect(lootLabel("fr", "SOFT_RES")).toMatch(/loot reserve/);
  });
});

describe("the companion's part", () => {
  it("sends the event details and the read time, even when the read found no event", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qg-game-raids-"));
    try {
      const file = join(dir, "Guilded.lua");
      await writeFile(file, `GuildedDB = { ["calendarEvents"] = { ["scannedAt"] = "2026-12-11T11:55:00Z", ["events"] = {
        [1] = { ["ref"] = "9", ["title"] = "Onyxia", ["startsAt"] = 1797000000, ["kind"] = "RAID", ["creator"] = "Kevin", ["instance"] = "Onyxia's Lair",
          ["description"] = "Core: none | Loot: Soft reserve | Lead: Kevin", ["invites"] = {} } } }, ["exports"] = {} }`, "utf8");
      const snapshot = parseAddonSnapshot(await readAddonExport(file, "Forever"));
      expect(snapshot.calendarScannedAt).toEqual(new Date("2026-12-11T11:55:00Z"));
      expect(snapshot.calendarEvents[0]).toMatchObject({ kind: "RAID", creator: "Kevin", instance: "Onyxia's Lair", description: "Core: none | Loot: Soft reserve | Lead: Kevin" });
      await writeFile(file, `GuildedDB = { ["calendarEvents"] = { ["scannedAt"] = "2026-12-11T11:55:00Z", ["events"] = {} }, ["exports"] = {} }`, "utf8");
      const empty = await readAddonExport(file, "Forever");
      expect(empty.calendarEvents).toBeUndefined();
      expect(empty.calendarScannedAt).toBe("2026-12-11T11:55:00Z");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });

  it("names the in-game event of a raid the bot made from it, for the addon", () => {
    const base = { updatedAt: "2026-10-01T00:00:00Z", baseGp: 0, standings: [], nextRaid: null };
    expect(standingsToLua({ ...base, raids: [{ id: "r1", title: "Onyxia", at: "2026-10-02T18:00:00.000Z", core: "", note: "", gref: "501" }] })).toContain('note = "", gref = "501"');
  });
});

describe("unlinked in-game answers and the loot default (11 Dec 2026)", () => {
  it("keeps the class of characters linked to nobody and shows it with the likely role", async () => {
    const { parseUnlinkedAnswer, unlinkedAnswerText } = await import("../src/services/calendar-sync.js");
    const made = [{ id: "g-raid", title: "Raid", scheduledAt: new Date("2026-12-12T01:00:00Z"), gameEventRef: "e1", open: true, leaderMemberId: null }];
    const plan = await planCalendarSync(tx(made) as never, "g1", events({ title: "Raid", creator: "Nekthrax", creatorClass: "WARRIOR",
      invites: [{ character: "Bob", realm: "Forever", status: "TENTATIVE", class: "MAGE" }, { character: "Cy", realm: "Forever", status: "ACCEPTED" }] }), CHARACTERS, NOW, SCAN);
    expect(plan.matches[0]?.unlinkedAnswers).toEqual(["Nekthrax [WARRIOR] \u{1F451}", "Bob [MAGE]?", "Cy"]);
    expect(unlinkedLeadOf(plan.matches[0]?.unlinkedAnswers)).toBe("Nekthrax");
    expect(parseUnlinkedAnswer("Bob [MAGE]?")).toEqual({ name: "Bob", className: "MAGE", tentative: true, lead: false });
    expect(unlinkedAnswerText("Nekthrax [WARRIOR] \u{1F451}", "fr")).toBe("Nekthrax (Guerrier, rôle ❔) \u{1F451}");
    expect(unlinkedAnswerText("Bob [MAGE]?", "en")).toBe("Bob (Mage, DPS)?");
    expect(unlinkedAnswerText("Cy", "en")).toBe("Cy");
  });

  it("marks the loot method as the default when the event picked none, with a note to check with the leader", async () => {
    const { lootText } = await import("../src/services/open-raid.js");
    const plain = await planCalendarSync(tx([]) as never, "g1", events({ creator: "Kevin" }), CHARACTERS, NOW, SCAN);
    expect(plain.game?.creates[0]).toMatchObject({ lootMethod: "MS_OS_PLUS1", lootDefault: true });
    const picked = await planCalendarSync(tx([]) as never, "g1", events({ creator: "Kevin", description: "Loot: SR" }), CHARACTERS, NOW, SCAN);
    expect(picked.game?.creates[0]?.lootDefault).toBeUndefined();
    expect(lootText("en", "MS_OS_PLUS1", true, true)).toBe("Need roll MS > OS, +1 (one MS item each first) (default: check with the raid leader)");
    expect(lootText("fr", null, false, true)).toMatch(/^Jet Besoin MS > OS, \+1 \(un objet MS chacun d.abord\) \(par défaut\s:\svérifie avec le meneur\)$/u);
    expect(lootText("en", "SOFT_RES", false, true)).toBe("Soft reserve (/loot reserve)");
    expect(lootText("en", null, false, false)).toBeNull();
  });
});

describe("in-game sign-ups on the raid post (11 Dec 2026)", () => {
  it("go in the role columns with their class, counted, marked 🎮 and ❔ when the role is a guess", async () => {
    const { gameSignupRows } = await import("../src/services/calendar-sync.js");
    expect(gameSignupRows(["Nekthrax [WARRIOR] \u{1F451}", "Bob [MAGE]?", "Cy"])).toEqual([
      { memberId: "game:Nekthrax", characterId: null, character: { className: "WARRIOR" }, displayName: "Nekthrax 🎮 \u{1F451}", role: "DPS", status: "SIGNED_UP", roleGuessed: true, fromGame: true, kind: "MELEE" },
      { memberId: "game:Bob", characterId: null, character: { className: "MAGE" }, displayName: "Bob 🎮", role: "DPS", status: "MAYBE", roleGuessed: false, fromGame: true, kind: "RANGED" },
      { memberId: "game:Cy", characterId: null, character: null, displayName: "Cy 🎮", role: "DPS", status: "SIGNED_UP", roleGuessed: true, fromGame: true, kind: null }
    ]);
    expect(gameSignupRows(null)).toEqual([]);
  });
});
