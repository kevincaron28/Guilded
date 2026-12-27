// What happened in one engine step, for the sounds, haptics and particles: found by comparing a small snapshot taken before the
// step with the run after it. The engine itself never reports these (it stays the bot's exact rules), so this is renderer-only.
import { HEROES, MONSTERS, SUB, WEAPONS, pullReady, type RunState } from "./engine";

export interface Before {
  hp: number; level: number; kills: number; elites: number; shards: number; xp: number; bossSpawned: boolean; phase: RunState["phase"];
  chests: number;
  /** One-minute fights: the step the PULL in progress lands (0: none), and whether the next one is charged. */
  pullAt: number; ready: boolean; combo: number;
  /** The step, and the wait left on the hero's own weapon: it went back up when the weapon struck. */
  tick: number; mainCd: number;
  /** Monster id -> [x, y, hp, kind index, elite or boss]. */
  monsters: Map<number, [number, number, number, number, number]>;
}

export type StepEvent =
  | { k: "hurt"; amount: number }
  | { k: "heal"; amount: number }
  | { k: "hit"; id: number; x: number; y: number; amount: number; big: boolean }
  | { k: "kill"; id: number; x: number; y: number; monster: string; size: number; elite: boolean; boss: boolean }
  | { k: "shard"; count: number }
  | { k: "levelup"; level: number }
  | { k: "boss" }
  | { k: "chest" }
  /** The hero's own weapon struck, with monsters near: which way (radians; null: all around), and how many it hit at once. */
  | { k: "cast"; dir: number | null; hits: number }
  /** One-minute fights: the PULL is charged, blows up (`count` monsters fell), the combo passed a round number. */
  | { k: "ready" } | { k: "boom"; count: number } | { k: "combo"; count: number }
  | { k: "end"; won: boolean; alive: boolean };

/** Combos worth a cheer. */
export const COMBO_MARKS = [50, 100, 200, 300, 500, 750, 1000, 1500, 2000];

/** The hero's own weapon, wherever it stands in the build. */
const mainOf = (run: RunState) => { const id = HEROES.find((h) => h.id === run.hero)?.weapon; return run.weapons.find((w) => w.id === id); };
/** An orbit has no wait of its own: it strikes once a turn (32 steps). */
const TURN = 32, CLOSE = 260 * SUB;

/** Which way the main weapon just struck: its swing, its bolt's first leg, its newest shot; null for one that strikes all around. */
function castDir(run: RunState, weapon: string, hits: StepEvent[]): number | null {
  if (weapon === "cleave") { const e = run.effects.filter((x) => x.k === "swing" && x.x === run.x && x.y === run.y).pop(); return e && e.d >= 0 ? (e.d / 64) * Math.PI * 2 : null; }
  if (weapon === "chain_spark") { const e = run.effects.filter((x) => x.k === "chain").pop(); return e?.pts && e.pts.length >= 4 ? Math.atan2(e.pts[3]! - e.pts[1]!, e.pts[2]! - e.pts[0]!) : null; }
  if (weapon === "ember_bolt" || weapon === "knives" || weapon === "bone_spear") {
    const w = WEAPONS.findIndex((x) => x.id === weapon);
    let shot: RunState["shots"][number] | undefined;
    for (const s of run.shots) if (s.w === w && !s.a && s.age <= 1) { shot = s; break; }
    if (shot) return Math.atan2(shot.vy, shot.vx);
    // it struck at arm's length and is already gone: toward the one it hit, else the way the hero faces
    let near = Infinity, dir = (run.face / 64) * Math.PI * 2;
    for (const e of hits) if (e.k === "hit") { const dx = e.x - run.x, dy = e.y - run.y, d = Math.hypot(dx, dy); if (d < near && d > 0) { near = d; dir = Math.atan2(dy, dx); } }
    return dir;
  }
  return null;
}

/** `again` is a snapshot that is no longer needed: its table and rows are filled again (a crowd's worth of them thirty times a second was a lot to throw away). */
export function snapshot(run: RunState, again?: Before): Before {
  const table: Before["monsters"] = again?.monsters ?? new Map();
  for (const row of table.values()) SPARE.push(row);
  table.clear();
  for (const m of run.monsters) {
    const rank = m.boss ? 2 : m.elite ? 1 : 0, row = SPARE.pop();
    if (row) { row[0] = m.x; row[1] = m.y; row[2] = m.hp; row[3] = m.k; row[4] = rank; table.set(m.id, row); } else table.set(m.id, [m.x, m.y, m.hp, m.k, rank]);
  }
  return { hp: run.hp, level: run.level, kills: run.kills, elites: run.elites, shards: run.shards.length, xp: run.xp, bossSpawned: run.bossSpawned, phase: run.phase, chests: run.chests, monsters: table, pullAt: run.blitz?.pullAt ?? 0, ready: pullReady(run), tick: run.tick, mainCd: mainOf(run)?.cd ?? 0, combo: run.blitz?.combo ?? 0 };
}
const SPARE: [number, number, number, number, number][] = [];

export function eventsOf(before: Before, run: RunState): StepEvent[] {
  const out: StepEvent[] = [];
  if (run.hp < before.hp) out.push({ k: "hurt", amount: before.hp - run.hp });
  else if (run.hp > before.hp) out.push({ k: "heal", amount: run.hp - before.hp });
  const seen = new Set<number>();
  for (const m of run.monsters) {
    seen.add(m.id);
    const was = before.monsters.get(m.id);
    if (was && m.hp < was[2]) out.push({ k: "hit", id: m.id, x: m.x, y: m.y, amount: was[2] - m.hp, big: m.boss || m.elite });
  }
  for (const [id, [x, y, hp, kind, rank]] of before.monsters) {
    if (seen.has(id)) continue;
    // gone from the list: slain (the engine only removes the dead), with the last blow's damage shown too
    if (hp > 0) out.push({ k: "hit", id, x, y, amount: hp, big: rank > 0 });
    const def = MONSTERS[kind];
    out.push({ k: "kill", id, x, y, monster: rank === 2 ? "boss" : def?.id ?? "?", size: def?.radius ?? 12, elite: rank === 1, boss: rank === 2 });
  }
  const main = run.tick > before.tick && run.phase === "play" ? mainOf(run) : undefined;
  if (main && (main.id === "frost_orbit" ? Math.floor(run.tick / TURN) !== Math.floor(before.tick / TURN) : main.cd > before.mainCd)) {
    const hits = out.reduce((n, e) => n + (e.k === "hit" ? 1 : 0), 0);
    // nobody near: the hero does not wave at the air
    if (hits || run.monsters.some((m) => Math.abs(m.x - run.x) < CLOSE && Math.abs(m.y - run.y) < CLOSE)) out.push({ k: "cast", dir: castDir(run, main.id, out), hits });
  }
  const picked = before.shards - run.shards.length;
  // shards collected: the xp went up (a level-up spends xp, so count the drop of the shard list instead)
  if (picked > 0 && (run.xp !== before.xp || run.level !== before.level)) out.push({ k: "shard", count: picked });
  if (run.level > before.level) out.push({ k: "levelup", level: run.level });
  if (run.bossSpawned && !before.bossSpawned) out.push({ k: "boss" });
  if (run.chests > before.chests) out.push({ k: "chest" });
  const b = run.blitz;
  if (b) {
    if (before.pullAt && !b.pullAt) out.push({ k: "boom", count: b.lastPull });
    if (!before.ready && pullReady(run)) out.push({ k: "ready" });
    const mark = COMBO_MARKS.find((n) => before.combo < n && b.combo >= n);
    if (mark) out.push({ k: "combo", count: mark });
  }
  if (run.phase === "done" && before.phase !== "done") out.push({ k: "end", won: run.won, alive: run.alive });
  return out;
}
