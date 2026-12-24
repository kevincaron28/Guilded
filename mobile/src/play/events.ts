// What happened in one engine step, for the sounds, haptics and particles: found by comparing a small snapshot taken before the
// step with the run after it. The engine itself never reports these (it stays the bot's exact rules), so this is renderer-only.
import { MONSTERS, pullReady, type RunState } from "./engine";

export interface Before {
  hp: number; level: number; kills: number; elites: number; shards: number; xp: number; bossSpawned: boolean; phase: RunState["phase"];
  chests: number;
  /** One-minute fights: the step the PULL in progress lands (0: none), and whether the next one is charged. */
  pullAt: number; ready: boolean; combo: number;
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
  /** One-minute fights: the PULL is charged, blows up (`count` monsters fell), the combo passed a round number. */
  | { k: "ready" } | { k: "boom"; count: number } | { k: "combo"; count: number }
  | { k: "end"; won: boolean; alive: boolean };

/** Combos worth a cheer. */
export const COMBO_MARKS = [50, 100, 200, 300, 500, 750, 1000, 1500, 2000];

export function snapshot(run: RunState): Before {
  const monsters = new Map<number, [number, number, number, number, number]>();
  for (const m of run.monsters) monsters.set(m.id, [m.x, m.y, m.hp, m.k, m.boss ? 2 : m.elite ? 1 : 0]);
  return { hp: run.hp, level: run.level, kills: run.kills, elites: run.elites, shards: run.shards.length, xp: run.xp, bossSpawned: run.bossSpawned, phase: run.phase, chests: run.chests, monsters, pullAt: run.blitz?.pullAt ?? 0, ready: pullReady(run), combo: run.blitz?.combo ?? 0 };
}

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
