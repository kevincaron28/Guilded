// Scripted Trash Pull players for the balance sims: a kiter that dodges and gathers, and a greedy card picker.
import { ARENA, SUB, WEAPONS, dirOf, type Offer, type RunState } from "../mobile/src/play/engine.js";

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

export function greedyPick(run: RunState): number {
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
