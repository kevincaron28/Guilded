import { describe, expect, it } from "vitest";
import { dungeonRunSchema } from "../src/services/dungeon-rules.js";
import { disputedRuns, judgeDispute, readRepairBackup, repairable, repairBackup, undoRepair, type DisputedRun } from "../src/services/public-run-repair.js";
import { agrees, evidenceUpgrade, reconcileSummaries, summarize, uploadStatements } from "../src/services/public-runs.js";

// The live case of 27 December 2026: a level 60 Scholomance in 22:17 (1,337 s), five players, uploaded by a carried copy (realm "Forever")
// and by the guild (realm "WoW Forever"). Same clocks, bosses, levels and presence; the bot found nobody in common and hid the run.
const END = Date.parse("2026-12-11T02:22:17Z") / 1000;
const START = END - 1337;
const PARTY = ["Tank Onefold", "Heal Twofold", "Mage Threefold", "Rogue Fourfold", "Hunter Fivefold"];
const KILLS: [number, number][] = [[2813, 178], [2809, 188], [2808, 338], [2806, 626], [2807, 746], [2812, 906], [2802, 1036], [2803, 1215], [2801, 1337]];

function report(realm: string, over: Record<string, unknown> = {}, level = 60) {
  return summarize(dungeonRunSchema.parse({
    id: "QG-20261211-015833-Tank Onefold", protocolVersion: 1, state: "COMPLETED", instanceId: 289, name: "Scholomance", difficultyId: 0,
    startedAt: START, endedAt: END, completedBy: "final boss", recorder: PARTY[0], reporterNames: [PARTY[0]],
    integrity: { version: 2, startWitness: "unknown", observer: PARTY[0], detectedAt: START, combatAt: START, startTrigger: "first combat", continuous: true },
    encounters: KILLS.map(([id, at]) => ({ id, success: true, at: START + at, source: "native" })),
    players: PARTY.map((character) => ({ character, realm, level, minLevel: level, presentSec: 1244, deaths: 0, inGuild: character === PARTY[0],
      integrity: { knownSec: 1244, unknownSec: 93, mixedRole: false, knownIntervals: [[START, START + 1244]] } })),
    ...over
  }), new Date(END * 1000 + 60_000));
}
const upload = (statement: unknown, historyOnly = false) => ({ historyOnly, evidence: JSON.parse(JSON.stringify(statement)) as unknown });

describe("two copies that spell the realm differently", () => {
  it("agree: WoW Forever has one realm, whatever a client calls it", () => {
    for (const [a, b] of [["Forever", "WoW Forever"], ["WoW Forever", "Forever"], ["", "WoW Forever"], ["-", "Forever"], ["Classic Beta PvP", "forever"], ["CAMWOW US2 Realm 4 PvP", "WoW Forever"], ["CAMWOW US2 Realm 4 PvP", "CAMWOW US1 Realm 2 PvP"]] as const) {
      expect(agrees(report(a), report(b)), `${a} / ${b}`).toBe(true);
    }
  });

  it("still disagree on a real difference, and on two realms that are not the same", () => {
    const stored = report("Forever");
    expect(agrees(stored, report("WoW Forever", {}, 59))).toBe(false);
    expect(agrees(stored, report("WoW Forever", { startedAt: START - 200 }))).toBe(false);
    expect(agrees(report("CAMWOW US2 Realm 4 PvP"), report("CAMWOW EU1 Realm 1 PvP"))).toBe(false);
    expect(agrees(report("Doomhowl"), report("Stitches"))).toBe(false);
    const others = report("WoW Forever");
    expect(agrees(stored, { ...others, players: others.players.map((p, i) => ({ ...p, character: `Other Player${i}` })) })).toBe(false);
  });

  it("merge into one party of five, not ten", () => {
    const merged = reconcileSummaries([report("Forever"), report("WoW Forever", { recorder: PARTY[1], reporterNames: [PARTY[1]] })]);
    expect(merged?.players.map((p) => p.character)).toEqual([...PARTY].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
    expect(merged?.players.every((p) => p.presentSec === 1244)).toBe(true);
  });

  it("let the fuller copy complete the stored one", () => {
    const partial = { ...report("Forever"), players: report("Forever").players.map((p) => ({ ...p, level: null, minLevel: null })) };
    expect(evidenceUpgrade(partial, report("WoW Forever"))).toBe(true);
  });
});

describe("the repair of runs hidden by the realm's spelling", () => {
  it("finds the live case and leaves everything else hidden", () => {
    const stored = report("Forever");
    expect(judgeDispute(stored, [upload(report("Forever")), upload(report("WoW Forever"))])).toBe("realm-only");
    // The other spelling may sit in an earlier revision of the same upload.
    expect(judgeDispute(stored, [upload(report("Forever")), upload({ ...report("Forever"), previousRevisions: [report("WoW Forever")] })])).toBe("realm-only");
    expect(judgeDispute(stored, [upload(report("Forever")), upload(report("WoW Forever", {}, 59))])).toBe("real");
    expect(judgeDispute(stored, [upload(report("Forever")), upload(report("WoW Forever")), upload(report("WoW Forever", { startedAt: START - 200 }))])).toBe("real");
    expect(judgeDispute(stored, [upload(report("Forever")), upload(report("Forever"))])).toBe("other");
    expect(judgeDispute(stored, [upload(report("Forever")), { historyOnly: false, evidence: null }])).toBe("unreadable");
    expect(judgeDispute(stored, [])).toBe("unreadable");
    // A report that came after its season closed never hid the run, so it does not keep it hidden.
    expect(judgeDispute(stored, [upload(report("Forever")), upload(report("WoW Forever")), upload(report("WoW Forever", {}, 59), true)])).toBe("realm-only");
  });

  it("reads every timely statement of an upload", () => {
    const evidence = { ...report("Forever"), previousRevisions: [{ ...report("WoW Forever"), canonicalEligible: false }, report("")] };
    expect(uploadStatements(JSON.parse(JSON.stringify(evidence)))?.map((s) => s.players[0]!.realm)).toEqual(["", "Forever"]);
    expect(uploadStatements({ ...evidence, startedAt: "never" })).toBeNull();
  });

  /** The same report of a clear that ended at another moment. */
  const moved = (statement: ReturnType<typeof report>, endedAt: Date) => ({ ...statement, endedAt, startedAt: new Date(endedAt.getTime() - 1_337_000) });
  const row = (id: string, end: string, copies: ReturnType<typeof report>[]) => {
    const endedAt = new Date(end), run = moved(report("Forever"), endedAt);
    return { ...run, id, challenge: null, confirmations: 2, evidenceReceivedAt: null, reviewedAt: null, status: "DISPUTED", updatedAt: endedAt, uploads: copies.map((copy) => upload(moved(copy, endedAt))),
      players: run.players.map((p) => ({ ...p, displayName: null, guild: null })) };
  };
  const database = (rows: unknown[]) => ({
    officialSeason: { findMany: async () => [{ number: 1, name: "Season 1", startsAt: new Date("2026-11-04T23:00:00Z"), rules: null }, { number: 2, name: "Season 2", startsAt: new Date("2026-12-09T23:00:00Z"), rules: null }] },
    publicRun: { findMany: async () => rows }
  }) as never;

  it("lists what it would show, the running season first and finished ones only when asked", async () => {
    const pair = [report("Forever"), report("WoW Forever")];
    const runs = await disputedRuns(database([row("old", "2026-11-20T02:22:17Z", pair), row("new", "2026-12-11T02:22:17Z", pair), row("real", "2026-12-12T02:22:17Z", [report("Forever"), report("WoW Forever", {}, 59)])]), new Date("2026-12-28T00:00:00Z"));
    expect(runs.map((r) => [r.id, r.verdict, r.season, r.running])).toEqual([["old", "realm-only", "Season 1", false], ["new", "realm-only", "Season 2", true], ["real", "real", "Season 2", true]]);
    expect(runs[1]).toMatchObject({ dungeon: "Scholomance", durationSec: 1337, confirmations: 2, party: PARTY });
    expect(repairable(runs).map((r) => r.id)).toEqual(["new"]);
    expect(repairable(runs, true).map((r) => r.id)).toEqual(["old", "new"]);
  });

  it("keeps a backup that its way back reads, and refuses any other file", async () => {
    const run = { id: "a", runKey: "289:x", confirmations: 2, updatedAt: new Date(END * 1000) } as DisputedRun;
    const backup = readRepairBackup(JSON.stringify(repairBackup([run], new Date(END * 1000))));
    expect(backup.runs).toEqual([{ id: "a", runKey: "289:x", status: "DISPUTED", confirmations: 2, updatedAt: "2026-12-11T02:22:17.000Z" }]);
    expect(() => readRepairBackup("{}")).toThrow("not a backup");
    const calls: unknown[] = [];
    const db = { publicRun: { count: async (input: unknown) => { calls.push(["count", input]); return 1; }, updateMany: async (input: unknown) => { calls.push(["update", input]); return { count: 1 }; } } } as never;
    expect(await undoRepair(db, backup, false)).toBe(1);
    expect(await undoRepair(db, backup, true)).toBe(1);
    // Only runs still shown are hidden again: one an officer voided since stays voided.
    const where = { id: { in: ["a"] }, status: "ACCEPTED" };
    expect(calls).toEqual([["count", { where }], ["update", { where, data: { status: "DISPUTED" } }]]);
  });
});
