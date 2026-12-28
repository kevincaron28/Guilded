import { describe, expect, it, vi } from "vitest";

const reconcile = vi.fn(async () => new Map<string, number>());
vi.mock("../src/services/dungeon-evidence-awards.js", () => ({ reconcileEvidenceAwards: reconcile }));

const { creditHeldRunPlayers, describeRunCredit, HELD_CREDIT_RUNS } = await import("../src/services/dungeon-held-credit.js");

// A Ragefire party: Crashin (linked uploader) plus two guildmates who were not linked at import.
const heldRows = [
  { id: "p-xaldin", runId: "run-1", character: "Xaldin" },
  { id: "p-pirata", runId: "run-1", character: "El Pirata" },
  { id: "p-stranger", runId: "run-1", character: "Randomguy" }
];

function fakeTx(rows = heldRows) {
  const updates: { id: string; memberId: string }[] = [];
  const tx = {
    dungeonRunPlayer: {
      groupBy: vi.fn(async () => [...new Set(rows.map((row) => row.character))].map((character) => ({ character }))),
      findMany: vi.fn(async ({ where, take }: { where: { character: { in: string[] } }; take: number }) => rows.filter((row) => where.character.in.includes(row.character)).slice(0, take)),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { memberId: string } }) => { updates.push({ id: where.id, memberId: data.memberId }); })
    }
  };
  return { tx, updates };
}

describe("held dungeon credit", () => {
  it("credits guildmates once they are linked, including a two-word Forever name", async () => {
    reconcile.mockClear();
    const { tx, updates } = fakeTx();
    const characters = [
      { name: "Crashin", realm: "", memberId: "m-crashin" },
      { name: "Xaldin", realm: "", memberId: "m-xaldin" },
      { name: "El Pirata", realm: "", memberId: "m-pirata" }
    ];
    const result = await creditHeldRunPlayers(tx as never, "g", characters, "bot");
    expect(result).toEqual({ players: 2, runs: 1 });
    expect(updates).toEqual([{ id: "p-xaldin", memberId: "m-xaldin" }, { id: "p-pirata", memberId: "m-pirata" }]);
    expect(reconcile).toHaveBeenCalledWith(tx, "g", "run-1", ["m-xaldin", "m-pirata"], "bot", expect.any(Date), expect.anything());
  });

  it("matches a pre-8.5 first-name row to the full name in the run", async () => {
    reconcile.mockClear();
    const { tx, updates } = fakeTx();
    const result = await creditHeldRunPlayers(tx as never, "g", [{ name: "El", realm: "", memberId: "m-pirata" }], "bot");
    expect(result.players).toBe(1);
    expect(updates).toEqual([{ id: "p-pirata", memberId: "m-pirata" }]);
  });

  it("keeps holding while nobody is linked, and does nothing when nothing is held", async () => {
    reconcile.mockClear();
    const { tx, updates } = fakeTx();
    expect(await creditHeldRunPlayers(tx as never, "g", [{ name: "Crashin", realm: "", memberId: "m" }], "bot")).toEqual({ players: 0, runs: 0 });
    expect(updates).toEqual([]);
    expect(reconcile).not.toHaveBeenCalled();
    tx.dungeonRunPlayer.groupBy.mockResolvedValueOnce([]);
    expect(await creditHeldRunPlayers(tx as never, "g", [], "bot")).toEqual({ players: 0, runs: 0 });
  });
});

describe("held dungeon credit in a busy guild", () => {
  it("reaches a newly linked member however many players nobody links are in the guild's runs", async () => {
    reconcile.mockClear();
    const strangers = Array.from({ length: 600 }, (_, i) => ({ id: `s${i}`, runId: `run-${i}`, character: `Stranger${i} Nobody` }));
    const { tx, updates } = fakeTx([...strangers, { id: "kev", runId: "run-600", character: "Kev Gold" }]);
    expect(await creditHeldRunPlayers(tx as never, "g", [{ name: "Kev Gold", realm: "", memberId: "m" }], "bot")).toEqual({ players: 1, runs: 1 });
    expect(updates).toEqual([{ id: "kev", memberId: "m" }]);
  });
});

describe("a backlog of held runs (28 Dec 2026: every upload timed out)", () => {
  it("credits a bounded number of runs per upload, all of a run's members, and the rest on the next uploads", async () => {
    reconcile.mockClear();
    let rows = Array.from({ length: 60 }, (_, i) => [{ id: `k${i}`, runId: `run-${i}`, character: "Kev Gold" }, { id: `x${i}`, runId: `run-${i}`, character: "Xal Din" }]).flat();
    const characters = [{ name: "Kev Gold", realm: "", memberId: "m-kev" }, { name: "Xal Din", realm: "", memberId: "m-xal" }];
    const runs: number[] = [];
    for (let upload = 0; upload < 4; upload++) {
      const { tx, updates } = fakeTx(rows);
      runs.push((await creditHeldRunPlayers(tx as never, "g", characters, "bot")).runs);
      rows = rows.filter((row) => !updates.some((update) => update.id === row.id));
    }
    expect(runs).toEqual([HELD_CREDIT_RUNS, HELD_CREDIT_RUNS, 60 - 2 * HELD_CREDIT_RUNS, 0]);
    expect(rows).toEqual([]);
    expect(reconcile.mock.calls.every((call) => (call as unknown[])[3]!.toString() === "m-kev,m-xal")).toBe(true);
  });

  it("shares the runs it read between all runs of one upload, never between two uploads", async () => {
    reconcile.mockClear();
    const rows = [1, 2, 3].map((i) => ({ id: `k${i}`, runId: `run-${i}`, character: "Kev Gold" }));
    const characters = [{ name: "Kev Gold", realm: "", memberId: "m-kev" }];
    await creditHeldRunPlayers(fakeTx(rows).tx as never, "g", characters, "bot");
    await creditHeldRunPlayers(fakeTx(rows).tx as never, "g", characters, "bot");
    const shared = reconcile.mock.calls.map((call) => (call as unknown[])[6]);
    expect(shared[0]).toBeDefined();
    expect(shared[1]).toBe(shared[0]);
    expect(shared[2]).toBe(shared[0]);
    expect(shared[3]).not.toBe(shared[0]);
  });
});

describe("describeRunCredit", () => {
  const run = {
    dungeonName: "Ragefire Chasm", state: "COMPLETED", valid: true, invalidReason: null,
    players: [
      { character: "Crashin", memberId: "m-crashin", inGuild: true, presentSec: 900, member: { displayName: "Crash" } },
      { character: "Xaldin", memberId: null, inGuild: true, presentSec: 900 },
      { character: "El Pirata", memberId: null, inGuild: true, presentSec: 900 },
      { character: "Randomguy", memberId: null, inGuild: false, presentSec: 900 }
    ]
  };
  it("says who earned points and why the others did not", () => {
    const text = describeRunCredit(run, [{ memberId: "m-crashin", amount: 12 }]);
    expect(text).toContain("Crashin (Crash): +12 point(s)");
    expect(text).toMatch(/Xaldin: guildmate, not linked.*DM the bot/);
    expect(text).toMatch(/El Pirata: guildmate, not linked/);
    expect(text).toMatch(/Randomguy: not linked and not flagged/);
  });
  it("explains a linked player with no points and an invalid run", () => {
    expect(describeRunCredit({ ...run, players: [{ ...run.players[0]!, memberId: "m" }] }, [])).toContain("linked, no points from this run");
    expect(describeRunCredit({ ...run, valid: false, invalidReason: "too short (30s)" }, [])).toContain("not counted (too short (30s))");
  });
});
