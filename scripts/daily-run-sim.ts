// Daily Dungeon Run balance report (docs/plans/DAILY_DUNGEON_RUN.md). Plays many days with two pickers:
// - random: every reward chosen at random (a player who does not read the cards);
// - best: every path of the day searched, the best score kept (a perfect player).
// Usage: npm run daily-run:sim [-- --days 1000]
import { CARDS, BLESSINGS, ENEMIES, HEROES, dailySeed, pick, createRun, scoreOf, type RunState } from "../src/services/daily-run-engine.js";

const argDays = process.argv.indexOf("--days");
const DAYS = argDays > 0 ? Number(process.argv[argDays + 1]) : 1000;
const RANDOM_RUNS = 10;

let rng = 12345;
const random = (n: number) => { rng = (Math.imul(rng, 1103515245) + 12345) >>> 0; return (rng >>> 8) % n; };

function playRandom(seed: number, hero: number): RunState {
  let run = pick(createRun(seed), hero);
  while (run.phase !== "done") run = pick(run, random(run.offers.length));
  return run;
}

function best(run: RunState): RunState {
  if (run.phase === "done") return run;
  let top: RunState | null = null;
  for (let i = 0; i < run.offers.length; i++) {
    const end = best(pick(run, i));
    if (!top || scoreOf(end) > scoreOf(top)) top = end;
  }
  return top!;
}

interface Tally { runs: number; wins: number; rooms: number; score: number; rounds: number; deaths: Record<string, number> }
const tally = (): Tally => ({ runs: 0, wins: 0, rooms: 0, score: 0, rounds: 0, deaths: {} });
function add(t: Tally, run: RunState) {
  t.runs++; t.wins += run.won ? 1 : 0; t.rooms += run.cleared; t.score += scoreOf(run); t.rounds += run.rounds;
  if (!run.won) { const enemy = run.rooms[run.cleared]!; t.deaths[enemy] = (t.deaths[enemy] ?? 0) + 1; }
}
const pct = (a: number, b: number) => `${(100 * a / Math.max(1, b)).toFixed(1)}%`;

const randomBy = HEROES.map(() => tally());
const bestBy = HEROES.map(() => tally());
const bestOfDay = tally();
const pickedCards: Record<string, number> = {};
const pickedBlessings: Record<string, number> = {};
const bossWins: Record<string, [number, number]> = {};

const start = Date.parse("2026-12-07T00:00:00Z");
for (let d = 0; d < DAYS; d++) {
  const day = new Date(start + d * 86_400_000).toISOString().slice(0, 10);
  const seed = dailySeed(day);
  let dayBest: RunState | null = null;
  HEROES.forEach((_hero, h) => {
    for (let i = 0; i < RANDOM_RUNS; i++) add(randomBy[h]!, playRandom(seed, h));
    const top = best(pick(createRun(seed), h));
    add(bestBy[h]!, top);
    if (!dayBest || scoreOf(top) > scoreOf(dayBest)) dayBest = top;
  });
  const top = dayBest as unknown as RunState;
  add(bestOfDay, top);
  for (const id of top.deck) pickedCards[id] = (pickedCards[id] ?? 0) + 1;
  for (const id of top.blessings) pickedBlessings[id] = (pickedBlessings[id] ?? 0) + 1;
  const boss = top.rooms[4]!;
  const entry = bossWins[boss] ?? [0, 0];
  entry[1]++; if (top.won) entry[0]++;
  bossWins[boss] = entry;
}

console.log(`Daily Dungeon Run balance, ${DAYS} days\n`);
console.log("Picker  Hero     Win     Rooms  Score  Rounds");
const line = (label: string, hero: string, t: Tally) =>
  console.log(`${label.padEnd(7)} ${hero.padEnd(8)} ${pct(t.wins, t.runs).padStart(6)}  ${(t.rooms / t.runs).toFixed(2).padStart(5)}  ${Math.round(t.score / t.runs).toString().padStart(5)}  ${(t.rounds / t.runs).toFixed(1).padStart(6)}`);
HEROES.forEach((hero, h) => line("random", hero.id, randomBy[h]!));
HEROES.forEach((hero, h) => line("best", hero.id, bestBy[h]!));
line("best", "any", bestOfDay);

console.log("\nWhere random runs fall (all heroes):");
const deaths: Record<string, number> = {};
for (const t of randomBy) for (const [id, n] of Object.entries(t.deaths)) deaths[id] = (deaths[id] ?? 0) + n;
const randomRuns = randomBy.reduce((sum, t) => sum + t.runs, 0);
for (const enemy of ENEMIES) if (deaths[enemy.id]) console.log(`  tier ${enemy.tier} ${enemy.id.padEnd(18)} ${pct(deaths[enemy.id]!, randomRuns)}`);

console.log("\nBest run of the day, boss won:");
for (const [boss, [won, met]] of Object.entries(bossWins)) console.log(`  ${boss.padEnd(18)} ${pct(won, met)} of ${met}`);

console.log("\nIn the best run's deck (starters included):");
for (const card of CARDS) console.log(`  ${card.id.padEnd(18)} ${pickedCards[card.id] ?? 0}`);
console.log("\nIn the best run's blessings:");
for (const blessing of BLESSINGS) console.log(`  ${blessing.id.padEnd(18)} ${pickedBlessings[blessing.id] ?? 0}`);
