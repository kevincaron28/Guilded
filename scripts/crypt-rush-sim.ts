// Crypt rush balance report (engine 4, the one-minute daily crypt; docs/plans/CRYPT_RUSH.md). Plays many days with the scripted
// players of daily-run-sim.ts's kind and reports, per player and hero: how long runs last, the Crypt Lord kill rate and time,
// the card screens (when they come), the best combo and the score, plus the replay time and log size the bot sees.
// Usage: npm run crypt-rush:sim [-- --days 120] [--player greedy]
import {
  ARENA, HEROES, OMENS, RUSH_BOSS_AT, SUB, WEAPONS, choose, createDailyRun, dailySeed, decodeLog, dirOf, encodeLog, omenOf, replay, scoreOf, step,
  type HeroId, type Offer, type RunState
} from "../src/services/daily-run-engine.js";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const DAYS = Number(arg("--days") ?? 120);
const ONLY = arg("--player");
const toStick = (dir: number) => 1 + (((dir + 2) >> 2) & 15);

/** Steers away from the crowd and the boss's attacks, toward shards when safe, and toward the shrine while it stands. */
function kiter(run: RunState): number {
  let fx = 0, fy = 0, close = false;
  const push = (x: number, y: number, weight: number, reach: number) => {
    const dx = run.x - x, dy = run.y - y, d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return;
    const d = Math.sqrt(d2) + 1;
    fx += (dx / d) * weight * (reach / d); fy += (dy / d) * weight * (reach / d);
    if (d < 90 * SUB) close = true;
  };
  const reach = ["cleave", "lantern", "frost_orbit"].includes(run.weapons[0]!.id) ? 140 : 220;
  for (const m of run.monsters) push(m.x, m.y, m.boss ? 6 : m.elite ? 3 : 1, (m.boss ? 320 : reach) * SUB);
  for (const h of run.hazards) push(h.x, h.y, h.slow ? 2 : 3, h.r + 120 * SUB);
  const cx = ARENA / 2 - run.x, cy = ARENA / 2 - run.y, cd = Math.sqrt(cx * cx + cy * cy) + 1;
  fx += (cx / cd) * 0.6 * (cd / (500 * SUB)); fy += (cy / cd) * 0.6 * (cd / (500 * SUB));
  const goal = run.shrines?.find((s) => !s.got && run.tick > s.at && run.tick < s.at + 600);
  const target = goal ?? (run.shards.length ? run.shards.reduce((b, s) => ((s.x - run.x) ** 2 + (s.y - run.y) ** 2 < (b.x - run.x) ** 2 + (b.y - run.y) ** 2 ? s : b)) : null);
  if (target) {
    const d = Math.hypot(target.x - run.x, target.y - run.y) + 1, w = goal ? 2 : close ? 0.4 : 1.5;
    fx += ((target.x - run.x) / d) * w; fy += ((target.y - run.y) / d) * w;
  }
  if (Math.abs(fx) + Math.abs(fy) < 0.05) return 0;
  let dir = dirOf(Math.round(fx * 1000), Math.round(fy * 1000));
  for (const turn of [0, 4, -4, 8, -8, 12, -12, 16, -16]) {
    const d = (dir + turn) & 63, a = (d / 64) * 2 * Math.PI;
    const ax = run.x + Math.cos(a) * 40 * SUB, ay = run.y + Math.sin(a) * 40 * SUB;
    if (ax > 0 && ay > 0 && ax < ARENA && ay < ARENA && !run.blocked[Math.floor(ay / 1024) * 25 + Math.floor(ax / 1024)]) { dir = d; break; }
  }
  return toStick(dir);
}
function greedyPick(run: RunState): number {
  const value = (offer: Offer) => {
    if (offer.kind === "weapon") { const owned = run.weapons.find((w) => w.id === offer.id); return owned ? 50 + owned.level * 4 : run.weapons.length < 3 ? 45 : 8; }
    const pairs = run.weapons.some((w) => WEAPONS.find((d) => d.id === w.id)!.pair === offer.id);
    const base: Record<string, number> = { heart_charm: 30, iron_skin: 28, whetstone: 30, hourglass: 26, swift_boots: 22, grave_dust: 20, lodestone: 14, lucky_coin: 12 };
    return (base[offer.id] ?? 10) + (pairs ? 25 : 0);
  };
  let best = 0;
  run.offers.forEach((o, i) => { if (value(o) > value(run.offers[best]!)) best = i; });
  return best;
}
/** The kiter until the Crypt Lord rises, then it closes to its weapon's reach and circles the boss (backing off when low). */
function brave(run: RunState): number {
  const boss = run.monsters.find((m) => m.boss);
  if (!boss || run.hp * 10 < run.maxHp * 3) return kiter(run);
  const want = (["cleave", "lantern", "frost_orbit"].includes(run.weapons[0]!.id) ? 60 : 170) * SUB + boss.r;
  const dx = boss.x - run.x, dy = boss.y - run.y, d = Math.hypot(dx, dy);
  const toward = dirOf(dx, dy);
  if (d > want + 30 * SUB) return toStick(toward);
  if (d < want - 30 * SUB) return toStick((toward + 32) & 63);
  return toStick((toward + 16) & 63);
}
const PLAYERS: { name: string; stick: (run: RunState) => number; pick: (run: RunState) => number }[] = [
  { name: "still", stick: () => 0, pick: () => 0 },
  { name: "kiter", stick: kiter, pick: () => 0 },
  { name: "greedy", stick: kiter, pick: greedyPick },
  { name: "brave", stick: brave, pick: greedyPick }
];

interface Tally { runs: number; seconds: number[]; boss: number[]; alive: number; scores: number[]; cards: number[][]; best: number[] }
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))}%`;
const tallies = new Map<string, Tally>();
const omens = new Map<string, { runs: number; score: number; boss: number; died: number }>();
const replayMs: number[] = [], logBytes: number[] = [];
const start = Date.parse("2026-12-12T00:00:00Z");
for (let d = 0; d < DAYS; d++) {
  const seed = dailySeed(new Date(start + d * 864e5).toISOString().slice(0, 10));
  for (const player of PLAYERS) {
    if (ONLY && player.name !== ONLY) continue;
    for (const hero of HEROES) {
      const run = createDailyRun(seed, hero.id as HeroId);
      const cards: number[] = [];
      while (run.phase !== "done") {
        if (run.phase === "levelup") { cards.push(run.tick / 30); choose(run, player.pick(run)); } else step(run, player.stick(run));
      }
      const key = `${player.name} ${hero.id}`;
      const t = tallies.get(key) ?? { runs: 0, seconds: [], boss: [], alive: 0, scores: [], cards: [], best: [] };
      t.runs++; t.seconds.push(run.tick / 30); if (run.bossDown) t.boss.push(run.bossTick / 30); if (run.alive) t.alive++;
      t.scores.push(scoreOf(run)); t.cards.push(cards); t.best.push(run.rush!.best);
      tallies.set(key, t);
      if (player.name === "brave") {
        const o = omens.get(run.rush!.omen) ?? { runs: 0, score: 0, boss: 0, died: 0 };
        o.runs++; o.score += scoreOf(run); o.boss += run.bossDown ? 1 : 0; o.died += run.alive ? 0 : 1; omens.set(run.rush!.omen, o);
        if (d % 5 === 0) {
          const text = encodeLog(run.log); logBytes.push(text.length);
          const began = performance.now(); const again = replay(seed, decodeLog(text)!); replayMs.push(performance.now() - began);
          if (!again || scoreOf(again) !== scoreOf(run)) throw new Error(`Replay differs on day ${d} for ${key}`);
        }
      }
    }
  }
}
console.log(`Crypt rush (engine 4), ${DAYS} days, every hero. Boss at ${RUSH_BOSS_AT / 30} s, crypt shuts at 60 s.\n`);
console.log("player hero        median s  died<38s  boss down  boss at  alive@60  cards  1st card  median score  best combo");
for (const [key, t] of tallies) {
  const died = t.seconds.filter((s, i) => s < 38).length;
  console.log(`${key.padEnd(18)} ${median(t.seconds).toFixed(0).padStart(5)}   ${pct(died, t.runs).padStart(6)}   ${pct(t.boss.length, t.runs).padStart(7)}   ${median(t.boss).toFixed(0).padStart(5)}   ${pct(t.alive, t.runs).padStart(6)}   ${(t.cards.reduce((a, c) => a + c.length, 0) / t.runs).toFixed(1).padStart(4)}   ${median(t.cards.map((c) => c[0] ?? 0)).toFixed(1).padStart(5)}   ${String(median(t.scores)).padStart(8)}   ${String(median(t.best)).padStart(6)}`);
}
console.log("\nBrave by omen: runs, average score, boss down, died");
for (const o of OMENS) { const x = omens.get(o.id); if (x) console.log(`${o.id.padEnd(13)} ${String(x.runs).padStart(4)}  ${String(Math.round(x.score / x.runs)).padStart(6)}  ${pct(x.boss, x.runs).padStart(5)}  ${pct(x.died, x.runs).padStart(5)}`); }
if (replayMs.length) console.log(`\nreplay: median ${median(replayMs).toFixed(1)} ms, worst ${Math.max(...replayMs).toFixed(1)} ms; log median ${median(logBytes)} bytes, largest ${Math.max(...logBytes)}`);
void omenOf;
