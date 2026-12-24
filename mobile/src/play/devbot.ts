// Only on the filming branch: a scripted thumb, so a fight can be filmed without a person.
import { ARENA, SUB, dirOf, pullReady, type RunState } from "./engine";
const toStick = (dir: number) => 1 + ((((dir + 2) >> 2) & 15));
export function kiter(run: RunState): number {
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
  // objective hunts (engine 3.1): walk to the nearest unclaimed gate or rune stone while few monsters are close, else kite as before
  const goal = run.objs?.filter((o) => !o.got).sort((a, b) => ((a.x - run.x) ** 2 + (a.y - run.y) ** 2) - ((b.x - run.x) ** 2 + (b.y - run.y) ** 2))[0];
  let crowd = 0;
  for (const m of run.monsters) if ((m.x - run.x) ** 2 + (m.y - run.y) ** 2 < (130 * SUB) ** 2) crowd++;
  // a one-minute fight never empties: the bot pushes through to the objective
  if (goal && (run.blitz || (!close && crowd <= 3))) {
    const gx = goal.x - run.x, gy = goal.y - run.y, gd = Math.sqrt(gx * gx + gy * gy) + 1;
    fx += (gx / gd) * 4; fy += (gy / gd) * 4;
  } else if (goal && crowd <= 6) {
    const gx = goal.x - run.x, gy = goal.y - run.y, gd = Math.sqrt(gx * gx + gy * gy) + 1;
    fx += (gx / gd) * 1.2; fy += (gy / gd) * 1.2;
  }
  if (run.shards.length && !(goal && !close)) {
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


const G = globalThis as unknown as { __bot?: string; __run?: RunState };
let held = 0, at = -99;
/** A person's thumb: looks again about three times a second. "stand" barely moves (a loss). */
export function botDir(run: RunState): number | null {
  G.__run = run;
  if (!G.__bot) return null;
  if (G.__bot === "stand") return run.tick % 120 < 30 ? 1 + ((run.tick / 120) | 0) % 16 : 0;
  if (run.tick < at || run.tick - at >= 9) { at = run.tick; held = kiter(run); }
  return held;
}
export function botPull(run: RunState): boolean {
  if (!G.__bot || !pullReady(run)) return false;
  let n = 0;
  for (const m of run.monsters) if ((m.x - run.x) ** 2 + (m.y - run.y) ** 2 < (300 * SUB) ** 2) n++;
  return n >= 12;
}
G.__bot = "kite";
