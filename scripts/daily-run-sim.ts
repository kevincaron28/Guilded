// Daily Dungeon Run balance report (docs/plans/DAILY_DUNGEON_RUN.md sections 5b and 5c). Plays many days with scripted
// players and reports survival time, boss kills and score per hero, and the time the bot needs to replay a run's log.
// - still:  never moves, takes the first card;
// - runner: runs from the nearest monster, takes the first card;
// - kiter:  steers away from the crowd and the boss's attacks, picks up shards when it is safe, takes the first card;
// - greedy: the kiter, choosing cards well (its weapons first, then their paired passives).
// Usage: npm run daily-run:sim [-- --days 300]
import {
  ARENA, END_AT, ENGINE_VERSION, HEROES, SUB, WEAPONS, choose, createRun, dailySeed, dirOf, encodeLog, decodeLog, replay, scoreOf, secondsOf, step,
  type HeroId, type Offer, type RunState
} from "../src/services/daily-run-engine.js";

const argDays = process.argv.indexOf("--days");
const DAYS = argDays > 0 ? Number(process.argv[argDays + 1]) : 300;
const argOnly = process.argv.indexOf("--player");
const ONLY = argOnly > 0 ? process.argv[argOnly + 1] : null;

type Player = { name: string; stick: (run: RunState) => number; pick: (run: RunState) => number };

const toStick = (dir: number) => 1 + ((((dir + 2) >> 2) & 15));

function runner(run: RunState): number {
  let best = null as null | { dx: number; dy: number; d: number };
  for (const m of run.monsters) {
    const dx = run.x - m.x, dy = run.y - m.y, d = dx * dx + dy * dy;
    if (!best || d < best.d) best = { dx, dy, d };
  }
  if (!best) return 0;
  let { dx, dy } = best;
  const margin = 120 * SUB;
  if (run.x < margin) dx += margin; if (run.x > ARENA - margin) dx -= margin;
  if (run.y < margin) dy += margin; if (run.y > ARENA - margin) dy -= margin;
  return toStick(dirOf(dx, dy));
}

function kiter(run: RunState): number {
  // Repulsion from every monster and hazard (1 / d), attraction to the nearest shard when nothing is close, pull to the centre.
  let fx = 0, fy = 0, close = false;
  const push = (x: number, y: number, weight: number, reach: number) => {
    const dx = run.x - x, dy = run.y - y, d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return;
    const d = Math.sqrt(d2) + 1;
    fx += (dx / d) * weight * (reach / d); fy += (dy / d) * weight * (reach / d);
    if (d < 90 * SUB) close = true;
  };
  // close-range heroes (Cleave, the Lantern, the Frost Orbit) stay within their weapon's reach
  const reach = ["cleave", "lantern", "frost_orbit"].includes(run.weapons[0]!.id) ? 140 : 220;
  for (const m of run.monsters) push(m.x, m.y, m.boss ? 6 : m.elite ? 3 : 1, (m.boss ? 320 : reach) * SUB);
  for (const h of run.hazards) push(h.x, h.y, h.slow ? 2 : 3, h.r + 120 * SUB);
  const cx = ARENA / 2 - run.x, cy = ARENA / 2 - run.y, cd = Math.sqrt(cx * cx + cy * cy) + 1;
  fx += (cx / cd) * 0.6 * (cd / (500 * SUB)); fy += (cy / cd) * 0.6 * (cd / (500 * SUB));
  if (run.shards.length) {
    let best = run.shards[0]!, bd = Infinity;
    for (const s of run.shards) { const d = (s.x - run.x) ** 2 + (s.y - run.y) ** 2; if (d < bd) { bd = d; best = s; } }
    const d = Math.sqrt(bd) + 1;
    const w = close ? 0.4 : 1.5;
    fx += ((best.x - run.x) / d) * w; fy += ((best.y - run.y) / d) * w;
  }
  // feel the obstacles ahead: try the chosen direction, and turn if it is blocked
  if (Math.abs(fx) + Math.abs(fy) < 0.05) return 0;
  let dir = dirOf(Math.round(fx * 1000), Math.round(fy * 1000));
  for (const turn of [0, 4, -4, 8, -8, 12, -12, 16, -16]) {
    const d = (dir + turn) & 63, a = (d / 64) * 2 * Math.PI;
    const ax = run.x + Math.cos(a) * 40 * SUB, ay = run.y + Math.sin(a) * 40 * SUB;
    const cell = (Math.floor(ay / 1024)) * 25 + Math.floor(ax / 1024);
    if (ax > 0 && ay > 0 && ax < ARENA && ay < ARENA && !run.blocked[cell]) { dir = d; break; }
  }
  return toStick(dir);
}

const first = () => 0;
function greedyPick(run: RunState): number {
  const value = (offer: Offer) => {
    if (offer.kind === "weapon") {
      const owned = run.weapons.find((w) => w.id === offer.id);
      if (owned) return 50 + owned.level * 4 + (offer.level === 5 ? 20 : 0);
      return run.weapons.length < 3 ? 45 : 8;
    }
    const pairs = run.weapons.some((w) => WEAPONS.find((d) => d.id === w.id)!.pair === offer.id);
    const base: Record<string, number> = { heart_charm: 30, iron_skin: 28, whetstone: 30, hourglass: 26, swift_boots: 22, grave_dust: 20, lodestone: 14, lucky_coin: 12 };
    return (base[offer.id] ?? 10) + (pairs ? 25 : 0);
  };
  let best = 0;
  run.offers.forEach((offer, i) => { if (value(offer) > value(run.offers[best]!)) best = i; });
  return best;
}

const PLAYERS: Player[] = [
  { name: "still", stick: () => 0, pick: first },
  { name: "runner", stick: runner, pick: first },
  { name: "kiter", stick: kiter, pick: first },
  { name: "greedy", stick: kiter, pick: greedyPick }
];

const TRACE = process.argv.includes("--trace");
/** --pace: when each card screen comes (seconds into the run), per player, to check the upgrade cadence (section 5c). */
const PACE = process.argv.includes("--pace");
const paceTicks = new Map<string, number[][]>();
function play(seed: number, hero: HeroId, player: Player): RunState {
  const run = createRun(seed, hero);
  const cards: number[] = [];
  if (PACE) { const list = paceTicks.get(player.name) ?? []; list.push(cards); paceTicks.set(player.name, list); }
  while (run.phase !== "done") {
    if (PACE && run.phase === "levelup") cards.push(run.tick / 30);
    if (TRACE && run.phase === "play" && run.tick % 450 === 0) console.log(`${player.name} ${hero} ${clock(run.tick / 30)} hp ${run.hp}/${run.maxHp} lvl ${run.level} kills ${run.kills} alive ${run.monsters.length} shards ${run.shards.length} weapons ${run.weapons.map((w) => w.id + w.level).join(" ")} passives ${run.passives.map((p) => p.id + p.level).join(" ")}`);
    if (run.phase === "levelup") choose(run, player.pick(run));
    else step(run, player.stick(run));
  }
  return run;
}

interface Tally { runs: number; seconds: number[]; boss: number; alive: number; score: number; level: number; kills: number; killers: Record<string, number> }
const tally = (): Tally => ({ runs: 0, seconds: [], boss: 0, alive: 0, score: 0, level: 0, kills: 0, killers: {} });
const pct = (a: number, b: number) => `${(100 * a / Math.max(1, b)).toFixed(0)}%`;
const median = (list: number[]) => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const results = new Map<string, Tally>();
const replayMs: number[] = [];
const logBytes: number[] = [];
const start = Date.parse("2026-12-07T00:00:00Z");
for (let d = 0; d < DAYS; d++) {
  const seed = dailySeed(new Date(start + d * 86_400_000).toISOString().slice(0, 10));
  for (const player of PLAYERS) {
    if (ONLY && player.name !== ONLY) continue;
    for (const hero of HEROES) {
      const run = play(seed, hero.id, player);
      const key = `${player.name} ${hero.id}`;
      const t = results.get(key) ?? tally();
      t.runs++; t.seconds.push(secondsOf(run)); t.boss += run.bossDown ? 1 : 0; t.alive += run.alive ? 1 : 0; t.score += scoreOf(run);
      t.level += run.level; t.kills += run.kills;
      if (!run.alive) t.killers[run.killedBy] = (t.killers[run.killedBy] ?? 0) + 1;
      results.set(key, t);
      if (d % 10 === 0 && (player.name === "greedy" || player.name === "kiter")) {
        const text = encodeLog(run.log);
        logBytes.push(text.length);
        const began = performance.now();
        const again = replay(seed, decodeLog(text)!);
        replayMs.push(performance.now() - began);
        if (!again || scoreOf(again) !== scoreOf(run)) throw new Error(`Replay differs on day ${d} for ${key}`);
      }
    }
  }
}

console.log(`Daily Dungeon Run engine ${ENGINE_VERSION}, ${DAYS} days, every hero, every player (run ends at ${clock(END_AT / 30)})\n`);
console.log("player  hero     median time  died before 2:30  2:30-4:00  boss down  alive at end  avg score  avg level  avg kills  top killers");
for (const [key, t] of results) {
  const early = t.seconds.filter((s) => s < 150).length, mid = t.seconds.filter((s) => s >= 150 && s < 240).length;
  const killers = Object.entries(t.killers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(", ");
  console.log(`${key.padEnd(16)} ${clock(median(t.seconds)).padStart(5)}        ${pct(early, t.runs).padStart(5)}        ${pct(mid, t.runs).padStart(5)}     ${pct(t.boss, t.runs).padStart(5)}      ${pct(t.alive, t.runs).padStart(5)}     ${String(Math.round(t.score / t.runs)).padStart(6)}     ${(t.level / t.runs).toFixed(1).padStart(5)}     ${String(Math.round(t.kills / t.runs)).padStart(5)}   ${killers}`);
}
if (replayMs.length) {
  console.log(`\nreplay of a full log: median ${median(replayMs).toFixed(1)} ms, worst ${Math.max(...replayMs).toFixed(1)} ms over ${replayMs.length} runs`);
  console.log(`log size: median ${median(logBytes)} bytes, largest ${Math.max(...logBytes)} bytes`);
}
if (PACE) {
  console.log("\nCard screens (level-ups) by minute, average per run, and the median gap between two screens:");
  for (const [name, runs] of paceTicks) {
    const perMinute = [0, 0, 0, 0, 0, 0];
    const gaps: number[] = [];
    for (const list of runs) {
      list.forEach((s, i) => { perMinute[Math.min(5, Math.floor(s / 60))]!++; if (i) gaps.push(s - list[i - 1]!); });
    }
    const firstFive = runs.map((list) => list.filter((s) => s < 60).length);
    console.log(`${name.padEnd(7)} per minute ${perMinute.map((n) => (n / runs.length).toFixed(1)).join(" / ")}  total ${(runs.reduce((a, l) => a + l.length, 0) / runs.length).toFixed(1)}  median gap ${median(gaps).toFixed(1)} s  first card at ${median(runs.map((l) => l[0] ?? 0)).toFixed(1)} s  cards in minute 1 ${median(firstFive)}`);
  }
}
