import { describe, expect, it } from "vitest";
import { integrityPresence } from "../src/services/dungeon-integrity.js";
import { normalizeLeaderRuns, sameFinish, sameRun } from "../src/services/public-run-merge.js";
import { characterId } from "../src/services/public-score.js";
import { onRoster, rankCharacters, type LeaderPlayer, type LeaderRun } from "../src/services/public-leaderboard.js";

const END = new Date("2026-11-05T02:00:00Z");
const player = (character: string, extra: Partial<LeaderPlayer> = {}): LeaderPlayer =>
  ({ character, realm: "", className: "Warrior", role: "DAMAGER", level: 20, presentSec: 1600, ...extra });
function run(runId: string, players: LeaderPlayer[], extra: Partial<LeaderRun> = {}): LeaderRun {
  return { runId, instanceId: 389, routeKey: "389", difficultyId: 1, dungeonName: "Ragefire Chasm", durationSec: 1636, endedAt: END, confirmations: 1,
    deaths: null, bracket: "15-29", season: "2026-Q4", players, evidence: null, ...extra };
}
const names = (r: LeaderRun) => r.players.map((p) => p.displayName || p.character);

// The two rows the website showed for one Ragefire Chasm clear (27:16 and 27:17).
const first = () => run("run-a", ["Hulke Hogan", "Crashing Pally", "Mister Haragot", "Xaldin", "El Pirata"].map((n) => player(n)));
const second = () => run("run-b", [
  player("El Pirata"), player("Hulke Hogan"), player("Hulke", { displayName: "Hulke Hogan" }), player("Mister Haragot"),
  player("Xaldin"), player("Xaldin Xaldin"), player("El"), player("Crashing Pally")
], { durationSec: 1637, endedAt: new Date(END.getTime() + 1000), confirmations: 1 });

describe("one row per real run", () => {
  it("merges the 27:16 and 27:17 observer copies into one run with a 5-player party", () => {
    const merged = normalizeLeaderRuns([first(), second()]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.mergedIds).toEqual(["run-a", "run-b"]);
    expect(names(merged[0]!).sort()).toEqual(["Crashing Pally", "El Pirata", "Hulke Hogan", "Mister Haragot", "Xaldin"]);
    expect(merged[0]!.confirmations).toBe(2);
  });
  it("lists nobody twice inside a single stored copy of 8 entries", () => {
    const [only] = normalizeLeaderRuns([second()]);
    expect(only!.players).toHaveLength(5);
    expect(names(only!).sort()).toEqual(["Crashing Pally", "El Pirata", "Hulke Hogan", "Mister Haragot", "Xaldin"]);
  });
  it("keeps real back-to-back clears of the same dungeon apart", () => {
    const later = run("run-c", first().players, { endedAt: new Date(END.getTime() + 2000_000) });
    expect(normalizeLeaderRuns([first(), later])).toHaveLength(2);
  });
  it("keeps another party's simultaneous clear of the same dungeon apart", () => {
    const other = run("run-d", ["Aaa Bbb", "Ccc Ddd", "Eee Fff", "Ggg Hhh", "Iii Jjj"].map((n) => player(n)), { endedAt: new Date(END.getTime() + 1000) });
    expect(normalizeLeaderRuns([first(), other])).toHaveLength(2);
    expect(sameRun(first(), other)).toBe(false);
  });
  it("does not merge other dungeons or difficulties", () => {
    expect(normalizeLeaderRuns([first(), run("run-e", first().players, { instanceId: 36, routeKey: "36" })])).toHaveLength(2);
    expect(normalizeLeaderRuns([first(), run("run-f", first().players, { difficultyId: 2 })])).toHaveLength(2);
  });
  it("shows the best report: the one with evidence leads and the merged run keeps its id", () => {
    const evidence = { startedAt: new Date(END.getTime() - 1636_000), completedBy: "final boss", encounters: [] };
    const merged = normalizeLeaderRuns([first(), { ...second(), evidence }]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.runId).toBe("run-b");
    expect(merged[0]!.evidence).toBe(evidence);
  });
});

describe("one row per real player on the character board", () => {
  it("ranks El Pirata, Hulke Hogan and Xaldin once each, however an upload spelled them", () => {
    const bare = run("run-g", [player("El"), player("Hulke"), player("Xaldin Xaldin"), player("Crashing Pally"), player("Mister Haragot")],
      { instanceId: 36, routeKey: "36", dungeonName: "The Deadmines", durationSec: 1500, endedAt: new Date(END.getTime() + 3600_000) });
    const board = rankCharacters(normalizeLeaderRuns([first(), bare]), { className: null, role: null, confirmed: false });
    const shown = board.map((entry) => entry.player.displayName || entry.player.character);
    expect(shown.sort()).toEqual(["Crashing Pally", "El Pirata", "Hulke Hogan", "Mister Haragot", "Xaldin"]);
    expect(new Set(shown).size).toBe(shown.length);
  });
  it("leaves a first name alone when two different full names share it", () => {
    const rows = normalizeLeaderRuns([run("run-h", [player("Hulke Hogan"), player("Hulke Smith"), player("Hulke")])]);
    expect(names(rows[0]!).sort()).toEqual(["Hulke", "Hulke Hogan", "Hulke Smith"]);
  });
  it("resolves a shared first name inside its own party (owner report: El and El Pirata)", () => {
    // "El Veneking" elsewhere makes "El" ambiguous guild-wide, but this party has only one "El ...".
    const other = run("run-i", [player("El Veneking"), player("Aaa Bbb")], { instanceId: 43, routeKey: "43", dungeonName: "Wailing Caverns", endedAt: new Date(END.getTime() + 7200_000) });
    const party = run("run-j", [player("El Pirata"), player("Hulke Hogan"), player("Mister Haragot"), player("Xaldin"), player("El"), player("Crashing Pally")]);
    const rows = normalizeLeaderRuns([other, party]);
    const rfc = rows.find((r) => r.instanceId === 389)!;
    expect(names(rfc).sort()).toEqual(["Crashing Pally", "El Pirata", "Hulke Hogan", "Mister Haragot", "Xaldin"]);
    // A different class is a different character: no merge.
    const mixed = normalizeLeaderRuns([other, run("run-k", [player("El Pirata"), player("El", { className: "Priest" })])]);
    expect(names(mixed.find((r) => r.runId === "run-k")!).sort()).toEqual(["El", "El Pirata"]);
  });
  it("remembers the older name so a guild roster that lists the first name still matches", () => {
    const [merged] = normalizeLeaderRuns([first(), second()]);
    const hulke = merged!.players.find((p) => p.character === "Hulke Hogan")!;
    expect(hulke.aliases).toContain("hulke");
    expect(onRoster(new Set(["hulke"]), hulke, "forever")).toBe(true);
    expect(onRoster(new Set(["hulke hogan"]), hulke, "forever")).toBe(true);
    expect(onRoster(new Set(["someone else"]), hulke, "forever")).toBe(false);
  });
});

describe("a doubled in-game name is one character", () => {
  const roster = new Set(["xaldin xaldin", "hulke hogan"]);
  it("a run name \"Xaldin\" is the roster character \"Xaldin Xaldin\"", () => {
    expect(onRoster(roster, player("Xaldin"), "forever")).toBe(true);
    expect(onRoster(roster, player("Xaldin Xaldin"), "forever")).toBe(true);
  });
  it("\"Hulke\" is not \"Hulke Hogan\", and other editions are untouched", () => {
    expect(onRoster(new Set(["hulke hogan"]), player("Hulke"), "forever")).toBe(false);
    expect(onRoster(roster, player("Xaldin"), "classic")).toBe(false);
  });
  it("still displays as \"Xaldin\" and combines both spellings into one row", () => {
    const merged = normalizeLeaderRuns([run("a", [player("Xaldin"), player("Crashing Pally")]), run("b", [player("Xaldin Xaldin"), player("El Pirata")], { endedAt: new Date(END.getTime() + 7_200_000) })]);
    expect(merged.flatMap(names)).toContain("Xaldin");
    expect(merged.flatMap(names)).not.toContain("Xaldin Xaldin");
    expect(new Set(merged.flatMap((r) => r.players).filter((p) => p.character.startsWith("Xaldin")).map((p) => p.character)).size).toBe(1);
  });
});

describe("7 runs as \"Xaldin\" and 3 as \"Xaldin Xaldin\"", () => {
  it("give one leaderboard row, one score and ten runs", () => {
    const at = (i: number) => new Date(END.getTime() + i * 3_600_000);
    const runs = Array.from({ length: 10 }, (_, i) => run(`r${i}`, [player(i < 7 ? "Xaldin" : "Xaldin Xaldin"), player("Hulke"), player("Hulke Hogan", { className: "Mage" })], { endedAt: at(i), durationSec: 1600 + i }));
    const filters = { className: null, role: null, confirmed: false };
    for (const input of [runs, normalizeLeaderRuns(runs)]) {
      expect(rankCharacters(input, filters).filter((e) => e.player.character.startsWith("Xaldin"))).toHaveLength(1);
      expect(new Set(input.flatMap((r) => r.players).filter((p) => p.character.startsWith("Xaldin")).map(characterId)).size).toBe(1);
    }
    expect(normalizeLeaderRuns(runs).filter((r) => r.players.some((p) => p.character === "Xaldin"))).toHaveLength(10);
    const board = rankCharacters(runs, filters);
    expect(board.some((e) => e.player.character === "Hulke")).toBe(true);
    expect(board.some((e) => e.player.character === "Hulke Hogan")).toBe(true);
  });
});

// 26 December 2026: four dungeons of the owner's were listed as eight runs, because each addon had started its clock at another moment.
describe("one clear timed from different moments is one run", () => {
  const sec = (minutes: number, seconds: number) => minutes * 60 + seconds;
  const kills = (count: number) => Array.from({ length: count }, (_, i) => ({ id: 100 + i, success: true, at: 1000 + i }));
  const copy = (id: string, durationSec: number, endOffset: number, names: string[], bosses = 6, extra: Partial<LeaderRun> = {}): LeaderRun => {
    const endedAt = new Date(END.getTime() + endOffset * 1000);
    return run(id, names.map((name) => player(name, { presentSec: durationSec, level: 54 })), { instanceId: 109, routeKey: "109", dungeonName: "Sunken Temple", durationSec, endedAt,
      evidence: { startedAt: new Date(endedAt.getTime() - durationSec * 1000), completedBy: "final boss", encounters: kills(bosses) }, ...extra });
  };
  const five = ["Aaa Bbb", "Ccc Ddd", "Eee Fff", "Ggg Hhh", "Iii Jjj"];
  const temple = () => [copy("t1", sec(80, 8), 0, five), copy("t2", sec(79, 37), 1, five), copy("t3", sec(78, 59), 1, five)];
  it("three copies of one Sunken Temple (78:59, 79:37, 80:08) are one run with the time that already scored best", () => {
    const merged = normalizeLeaderRuns(temple());
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ runId: "t3", durationSec: sec(78, 59), mergedIds: ["t1", "t2", "t3"], confirmations: 3 });
    expect(merged[0]!.players).toHaveLength(5);
  });
  it("two clocks twenty minutes apart (82:32 and 102:24) are one run, whichever comes first", () => {
    const pair = [copy("b1", sec(102, 24), 0, five), copy("b2", sec(82, 32), 1, five)];
    for (const list of [pair, [...pair].reverse()]) expect(normalizeLeaderRuns(list).map((r) => r.durationSec)).toEqual([sec(82, 32)]);
    expect(sameRun(pair[0]!, pair[1]!)).toBe(false);
    expect(sameFinish(pair[0]!, pair[1]!)).toBe(true);
  });
  it("a late joiner's copy without the first bosses does not give the party its short time", () => {
    const merged = normalizeLeaderRuns([copy("full", sec(80, 0), 0, five), copy("late", sec(25, 0), 1, five, 2)]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ runId: "full", durationSec: sec(80, 0) });
  });
  it("someone who left before the end is not made present by the longer clock", () => {
    const long = copy("long", sec(102, 0), 0, five), short = copy("short", sec(82, 0), 1, five);
    long.players[0]!.presentSec = sec(82, 0); short.players[0]!.presentSec = sec(62, 0);
    const [merged] = normalizeLeaderRuns([long, short]);
    expect(merged!.players.find((p) => p.character === "Aaa Bbb")!.presentSec).toBe(sec(62, 0));
  });
  it("a report whose addon saw the start wins over a shorter one that did not, and a member only another addon saw keeps their presence", () => {
    const seen = (r: LeaderRun, combat: number): LeaderRun => {
      const began = r.endedAt.getTime() / 1000 - r.durationSec, end = r.endedAt.getTime() / 1000;
      return { ...r, evidence: { ...r.evidence!, integrity: { version: 2, startWitness: "unknown", observer: "Aaa Bbb", detectedAt: began, combatAt: began + combat, startTrigger: "first combat", continuous: true } },
        players: r.players.map((p) => ({ ...p, integrity: { knownSec: end - began, unknownSec: 0, lockedRole: "DPS", mixedRole: false, knownIntervals: [[began, end]] } })) };
    };
    const long = seen(copy("long", sec(82, 0), 0, five), 3), short = seen(copy("short", sec(76, 0), 0, five), 3);
    const unseen = { ...short, evidence: { ...short.evidence!, integrity: { ...(short.evidence!.integrity as object), detectedAt: short.endedAt.getTime() / 1000 - 60 } } };
    expect(normalizeLeaderRuns([long, unseen])[0]).toMatchObject({ runId: "long", durationSec: sec(82, 0) });
    // The kept report lost sight of one member; the other addon saw them all along.
    short.players[2] = { ...short.players[2]!, presentSec: 600, integrity: { knownSec: 600, unknownSec: 0, mixedRole: false, knownIntervals: [[END.getTime() / 1000 - 600, END.getTime() / 1000]] } };
    const [merged] = normalizeLeaderRuns([long, short]);
    expect(merged!.runId).toBe("short");
    const member = merged!.players.find((p) => p.character === "Eee Fff")!;
    expect(member.presentSec).toBe(sec(76, 0));
    expect(integrityPresence(member.integrity, merged!.durationSec, END.getTime() / 1000 - sec(76, 0))).toBe(true);
  });
  it("back-to-back clears, another party's finish, another difficulty and keystone runs stay apart", () => {
    const base = copy("x1", sec(6, 0), 0, five, 2);
    expect(normalizeLeaderRuns([base, copy("x2", sec(6, 0), sec(6, 30), five, 2)])).toHaveLength(2);
    expect(normalizeLeaderRuns([base, copy("x3", sec(9, 0), 5, ["Kkk Lll", "Mmm Nnn", "Ooo Ppp", "Qqq Rrr", "Aaa Bbb"], 2)])).toHaveLength(2);
    expect(normalizeLeaderRuns([base, copy("x4", sec(9, 0), 5, five, 2, { difficultyId: 2 })])).toHaveLength(2);
    expect(sameFinish({ ...base, challenge: {} as never }, { ...copy("x5", sec(9, 0), 5, five, 2), challenge: {} as never })).toBe(false);
  });
  it("nobody's best time changes when the reports are equally full", () => {
    const filters = { className: null, role: null, confirmed: false };
    const before = rankCharacters(temple(), filters), after = rankCharacters(normalizeLeaderRuns(temple()), filters);
    expect(after.map((e) => [e.player.character, e.run.durationSec]).sort()).toEqual(before.map((e) => [e.player.character, e.run.durationSec]).sort());
  });
});
