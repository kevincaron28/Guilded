// Scripted Trash Pull players for the balance sims: a kiter that dodges and gathers, and a greedy card picker.
import { ARENA, SUB, choose, dirOf, pull, pullNear, pullReady, step, weaponDef, type Offer, type RunState } from "./engine";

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

export function greedyPick(run: RunState): number {
  const value = (offer: Offer) => {
    if (offer.kind === "feat") return 36; // a class feat (campaign): about as good as a strong relic
    if (offer.kind === "weapon") {
      const owned = run.weapons.find((w) => w.id === offer.id);
      if (owned) return 50 + owned.level * 4 + (offer.level === 5 ? 20 : 0);
      return run.weapons.length < 3 ? 45 : 8;
    }
    const pairs = run.weapons.some((w) => weaponDef(w.id)!.pair === offer.id);
    const base: Record<string, number> = { heart_charm: 30, iron_skin: 28, whetstone: 30, hourglass: 26, swift_boots: 22, grave_dust: 20, lodestone: 14, lucky_coin: 12, frost_sigil: 16, spirit_bell: 14 };
    return (base[offer.id] ?? 10) + (pairs ? 25 : 0);
  };
  let best = 0;
  run.offers.forEach((offer, i) => { if (value(offer) > value(run.offers[best]!)) best = i; });
  return best;
}

/** One turn of any run, a one-minute fight included: takes a card (there, the middle one, about a second after it is dealt, as a
 * person in slow motion would), uses the PULL once a crowd is close, and steps. */
const dealt = new WeakMap<RunState, number>();
export function turn(run: RunState): void {
  if (run.phase === "levelup") { choose(run, greedyPick(run)); return; }
  if (run.offers.length) {
    const at = dealt.get(run) ?? run.tick;
    dealt.set(run, at);
    if (run.tick - at >= 7) { dealt.delete(run); choose(run, Math.min(1, run.offers.length - 1)); }
  }
  if (pullReady(run)) {
    if (pullNear(run) >= 14 || run.hp * 3 < run.maxHp) pull(run);
  }
  step(run, run.blitz ? thumb(run) : kiter(run));
}

/** An ordinary person's thumb in a one-minute fight: it looks again about four times a second, misses three dangers in ten and is a
 * little off three times in ten. Seeded by the run, so a report can be repeated. */
const thumbs = new WeakMap<RunState, { s: number; at: number; stick: number }>();
export function thumb(run: RunState): number {
  let t = thumbs.get(run);
  if (!t) { t = { s: (run.seed * 2654435761) >>> 0, at: 0, stick: 0 }; thumbs.set(run, t); }
  if (run.tick < t.at) return t.stick;
  const me = t, rnd = () => { me.s = (Math.imul(me.s ^ (me.s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return me.s / 4294967296; };
  t.stick = dodger(run, rnd, 0.7);
  if (t.stick && rnd() < 0.3) t.stick = 1 + ((t.stick - 1 + (rnd() < 0.5 ? 1 : 15)) & 15);
  t.at = run.tick + 6 + Math.floor(rnd() * 5);
  return t.stick;
}

/**
 * A player who fights instead of fleeing, for the one-minute fights: every way the thumb can go is tried a moment ahead (0.2, 0.45
 * and 0.8 s), and the best one stays close enough to the horde and the boss to hit them while stepping out of heaps, arrows and
 * marked circles. `sees` is how much of the danger the player notices (0 to 1).
 */
export function dodger(run: RunState, rnd: () => number = Math.random, sees = 1): number {
  const speed = 4.1 * SUB, looks = [6, 13, 24], boss = run.monsters.find((m) => m.boss), goal = run.objs?.find((o) => !o.got);
  const near = run.monsters.filter((m) => !m.boss && Math.abs(m.x - run.x) < 260 * SUB && Math.abs(m.y - run.y) < 260 * SUB);
  const marks = run.hazards.filter((h) => !h.slow && Math.abs(h.x - run.x) < 420 * SUB && Math.abs(h.y - run.y) < 420 * SUB && (sees >= 1 || rnd() < sees));
  let best = 0, least = Infinity;
  for (let stick = 0; stick <= 16; stick++) {
    const a = ((stick - 1) / 16) * Math.PI * 2, vx = stick ? Math.cos(a) * speed : 0, vy = stick ? Math.sin(a) * speed : 0;
    let cost = stick ? 0 : 0.3;
    for (const t of looks) {
      const x = run.x + vx * t, y = run.y + vy * t, w = t === 6 ? 1.4 : t === 13 ? 1 : 0.6;
      const cell = Math.floor(y / 1024) * 25 + Math.floor(x / 1024);
      if (x < 20 * SUB || y < 20 * SUB || x > ARENA - 20 * SUB || y > ARENA - 20 * SUB || run.blocked[cell]) { cost += 3 * w; continue; }
      let on = 0, inReach = 0;
      for (const m of near) {
        const dx = m.x + m.vx * t - x, dy = m.y + m.vy * t - y, d2 = dx * dx + dy * dy, r = 16 * SUB + m.r;
        if (d2 < r * r) on += m.elite ? 4 : 1; else if (d2 < (110 * SUB) ** 2) inReach++;
      }
      cost += w * (on * 0.8 + (on > 2 ? on * 0.6 : 0)) - w * Math.min(14, inReach) * 0.09;
      for (const h of marks) {
        const dx = h.x + h.vx * t - x, dy = h.y + h.vy * t - y, r = h.r + 16 * SUB;
        if (h.k === "breath") { if (h.delay <= t + 8 && dx * dx + dy * dy > h.r * h.r) cost += 5 * w; continue; }
        if ((h.delay > 0 ? h.delay <= t + 10 : true) && dx * dx + dy * dy < r * r) cost += (h.delay > 0 ? 4 : 2.6) * w;
      }
      if (boss) {
        const d = Math.hypot(boss.x + boss.vx * t - x, boss.y + boss.vy * t - y);
        if (d < boss.r + 24 * SUB) cost += 5 * w; else if (d > 135 * SUB) cost += Math.min(2.5, (d / SUB - 135) / 90) * w;
      } else if (goal) cost += (Math.hypot(goal.x - x, goal.y - y) / SUB / 220) * w;
    }
    cost += rnd() * 0.25;
    if (cost < least) { least = cost; best = stick; }
  }
  return best;
}

const G = globalThis as unknown as { __bot?: string; __run?: RunState };
let held = 0, at = -99;
/** An ordinary person's thumb, about four looks a second. "stand" barely moves (a loss). */
export function botDir(run: RunState): number | null {
  G.__run = run;
  if (!G.__bot) return null;
  if (G.__bot === "stand") return run.tick % 120 < 30 ? 1 + ((run.tick / 120) | 0) % 16 : 0;
  if (run.tick !== at) { at = run.tick; held = thumb(run); }
  return held;
}
export const botPull = (run: RunState): boolean => !!G.__bot && pullReady(run) && (pullNear(run) >= 16 || run.hp * 3 < run.maxHp);
