import { describe, expect, it } from "vitest";
import { CoopRelay, type RelayConn } from "../src/services/coop-relay.js";
import { ENGINE_VERSION, choose, createDailyRun, createWeeklyCrypt, decodeLog, encodeLog, replay, scoreOf, step, type HeroId } from "../src/services/daily-run-engine.js";
import { TrashPullHub } from "../src/services/trash-pull-hub.js";
import { FIRST_RACE, MemoryRaceStore, RACE_TRIES, RaceService, raceEnds, raceOpen, raceWeek, type RaceView } from "../src/services/trash-pull-race.js";
import { MemoryStore } from "../src/services/trash-pull-store.js";

const MONDAY = Date.parse("2027-02-08T10:00:00Z"), MINUTE = 60_000, DAY = 86_400_000;

/** A scripted minute in the race's crypt: turns every `turn` steps and takes the first card. */
function play(seed: number, hero: HeroId, turn: number): { log: string; score: number } {
  const run = createWeeklyCrypt(seed, hero);
  for (let n = 0; run.phase !== "done";) { if (run.phase === "levelup") choose(run, 0); else step(run, 1 + (Math.floor(n++ / turn) * 5) % 16); }
  return { log: encodeLog(run.log), score: scoreOf(run) };
}

interface Msg { t: string; id?: string; key?: string; e?: string; score?: number; race?: boolean; seed?: number; hero?: HeroId; code?: string }
function harness(open = true) {
  let t = MONDAY, r = 0;
  const now = () => t, random = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  const players = new MemoryStore(), races = new MemoryRaceStore(), race = new RaceService(races, (ids) => players.players(ids), { now, ...(open ? { open: () => true } : {}) });
  const hub = new TrashPullHub(players, { now, random, relay: new CoopRelay({ now, random }), log: () => {}, race });
  const phone = async (name: string) => {
    const got: Msg[] = [];
    const conn: RelayConn = { send: (text) => got.push(JSON.parse(text) as Msg), close: () => {} };
    const io = hub.connect(conn);
    const say = async (m: object) => { io.message(JSON.stringify(m)); await hub.idle(); };
    const last = (k: string) => [...got].reverse().find((m) => m.t === k);
    await say({ t: "hello", name });
    const view = async () => { await say({ t: "race" }); return last("race") as unknown as RaceView; };
    /** A whole try: begun, played for a minute, sent. */
    const tryIt = async (turn: number, log?: string) => {
      await say({ t: "race-go", v: ENGINE_VERSION });
      const go = last("race-go")!;
      t += MINUTE + 3_000;
      const mine = play(go.seed!, go.hero!, turn);
      await say({ t: "race-run", id: go.id, log: log ?? mine.log });
      return { go, mine, end: last("race-end")! };
    };
    return { say, last, view, tryIt, me: last("me")! };
  };
  return { races, race, phone, pass: (ms: number) => { t += ms; } };
}

describe("the weekly crypt race", () => {
  it("stays shut until it is switched on, and never opens before its first Monday", () => {
    expect(new Date(`${FIRST_RACE}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(raceOpen(new Date(MONDAY), {})).toBe(false);
    expect(raceOpen(new Date(MONDAY), { TRASH_PULL_RACE: "on" })).toBe(true);
    expect(raceOpen(new Date(MONDAY - 1), { TRASH_PULL_RACE: "on" })).toBe(false);
    expect(raceWeek(new Date(MONDAY + 7 * DAY - 1))).toBe(FIRST_RACE);
    expect(raceEnds(FIRST_RACE)).toBe(MONDAY + 7 * DAY);
  });

  it("says nothing of a race to a phone while it is shut", async () => {
    const a = await harness(false).phone("Ana");
    expect(a.me.race).toBeUndefined();
    for (const t of ["race", "race-go"]) { await a.say({ t, v: ENGINE_VERSION }); expect(a.last("race-no")).toMatchObject({ e: "closed" }); }
  });

  it("gives everyone the same crypt and class, and another class the week after", async () => {
    const h = harness(), a = await h.phone("Ana"), b = await h.phone("Ben");
    expect(a.me.race).toBe(true);
    const one = await a.view(), two = await b.view();
    expect({ seed: two.seed, hero: two.hero, week: two.week }).toEqual({ seed: one.seed, hero: one.hero, week: FIRST_RACE });
    expect(one).toMatchObject({ tries: 0, max: RACE_TRIES, total: 0, place: null, players: 0, rows: [], last: null, ends: MONDAY + 7 * DAY, v: ENGINE_VERSION });
    h.pass(7 * DAY);
    const next = await a.view();
    expect(next.week).toBe("2027-02-15");
    expect(next.hero).not.toBe(one.hero);
  });

  it("adds up the best three of ten tries by its own replay, then says there are none left", async () => {
    const h = harness(), a = await h.phone("Ana"), scores: number[] = [];
    for (let i = 0; i < RACE_TRIES; i++) { const { mine, end } = await a.tryIt(11 + i); expect(end.score).toBe(mine.score); scores.push(mine.score); }
    const best = scores.sort((x, y) => y - x).slice(0, 3), view = await a.view();
    expect(view).toMatchObject({ tries: RACE_TRIES, best, total: best[0]! + best[1]! + best[2]!, place: 1, players: 1 });
    expect(view.rows).toMatchObject([{ id: a.me.id, name: "Ana", me: true, friend: false, total: view.total }]);
    await a.say({ t: "race-go", v: ENGINE_VERSION });
    expect(a.last("race-no")).toMatchObject({ e: "tries" });
  });

  it("plays the weekly crypt's harder numbers, not the daily crypt's", () => {
    const daily = createDailyRun(7, "mage").mods!, weekly = createWeeklyCrypt(7, "mage").mods!;
    expect(weekly.foeHp).toBeGreaterThan(daily.foeHp);
    expect([weekly.foeDmg, weekly.bossHp]).toEqual([daily.foeDmg + 20, daily.bossHp + 6]);
    const run = play(7, "warrior", 20), log = decodeLog(run.log)!;
    expect(scoreOf(replay(7, log, createWeeklyCrypt)!)).toBe(run.score);
  });

  it("refuses a copied run, an impossible time, another class and another game version", async () => {
    const h = harness(), a = await h.phone("Ana"), b = await h.phone("Ben");
    const { go, mine } = await a.tryIt(13);
    expect((await b.tryIt(17, mine.log)).end).toMatchObject({ e: "copy" });
    await b.say({ t: "race-go", v: ENGINE_VERSION });
    const quick = b.last("race-go")!, run = play(go.seed!, go.hero!, 19);
    h.pass(5_000);
    await b.say({ t: "race-run", id: quick.id, log: run.log });
    expect(b.last("race-end")).toMatchObject({ e: "clock" });
    // the same run a minute later is honest, and sent twice it counts once
    h.pass(MINUTE);
    for (let i = 0; i < 2; i++) { await b.say({ t: "race-run", id: quick.id, log: run.log }); expect(b.last("race-end")).toMatchObject({ score: run.score }); }
    expect((await b.view()).best).toEqual([run.score]);
    const other = play(go.seed!, go.hero === "mage" ? "warrior" : "mage", 13);
    expect((await b.tryIt(1, other.log)).end).toMatchObject({ e: "invalid" });
    await a.say({ t: "race-run", id: quick.id, log: run.log });
    expect(a.last("race-end")).toMatchObject({ e: "invalid" });
    await a.say({ t: "race-go", v: ENGINE_VERSION - 1 });
    expect(a.last("race-no")).toMatchObject({ e: "version" });
  });

  it("marks friends, tells last week's place, and takes a try begun before the week ended", async () => {
    const h = harness(), a = await h.phone("Ana"), b = await h.phone("Ben");
    await a.say({ t: "friend", id: b.me.id }); await b.say({ t: "accept", id: a.me.id });
    const first = await a.tryIt(13), second = await b.tryIt(29);
    const rows = (await a.view()).rows, winner = first.mine.score > second.mine.score ? "Ana" : "Ben";
    expect(rows.map((x) => x.name)[0]).toBe(winner);
    expect(rows.find((x) => x.name === "Ben")).toMatchObject({ friend: true, me: false });
    h.pass(MONDAY + 7 * DAY - MINUTE - Date.parse("2027-02-08T10:02:06Z"));
    await a.say({ t: "race-go", v: ENGINE_VERSION });
    const go = a.last("race-go")!, run = play(go.seed!, go.hero!, 37);
    h.pass(2 * MINUTE);
    await a.say({ t: "race-run", id: go.id, log: run.log });
    expect(a.last("race-end")).toMatchObject({ score: run.score });
    expect((await a.view())).toMatchObject({ week: "2027-02-15", tries: 0, total: 0, last: { week: FIRST_RACE, players: 2, runs: 2 } });
  });

  it("deletes a player's tries and results with the account", async () => {
    const h = harness(), a = await h.phone("Ana");
    await a.tryIt(13);
    expect(h.races.entries.size).toBe(1);
    await a.say({ t: "forget" });
    expect([h.races.entries.size, h.races.tryRows.size]).toEqual([0, 0]);
  });
});
