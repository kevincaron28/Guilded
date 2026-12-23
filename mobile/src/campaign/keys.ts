// Trash Pull 1.4 "The Sunken Court": keyed dungeons, a ladder for level-60 heroes (the idea of World of Warcraft's Mythic+).
// The account holds one key with a level (2 when Heroic first opens). A keyed run is a Heroic dungeon whose monsters grow
// tougher with every key level, under the week's twist (the same for everyone, it turns each Monday with the weekly crypt)
// and, from key 7, a second one. Beat the dungeon's boss before its time runs out: the key goes up one (two when a quarter
// of the time or more is left). Lose or run out of time: it drops one, never below 2. The best key won in each dungeon and
// the week's best are kept; higher keys move the loot odds up and pay more gold (never better item levels than Heroic's),
// and a new best in a dungeon pays embers. Pure: the save is plain data (progress.ts CampaignSave.keys).
import { fnv1a32, type RunMods } from "../play/engine";
import { ZONES, type StageDef } from "./content";
import { twistMods, type TwistId } from "./twists";

/** The lowest key, and the one a hero starts with once Heroic opens. */
export const KEY_MIN = 2;
/** A key never climbs past this (the numbers below are tuned up to about 20). */
export const KEY_MAX = 40;
/** The key level the second twist joins at. */
export const SECOND_TWIST_AT = 7;
/** Per key level, compounding (key 2 is one step): monsters' Health, monsters' damage, the boss's Health and damage (percent).
 * Tuned with scripts/trash-pull-keys-sim.ts: added in a straight line, the bot's win rate stayed near 35% from key 4 to key 30
 * (better loot from the keys kept up), so each level multiplies instead: key 5 is about +36% Health, key 10 +100%, key 15 +170%. */
export const KEY_SCALE = { foeHp: 8, foeDmg: 6, bossHp: 8, bossDmg: 5 };
/** A win with this share of the dungeon's time left or more is fast: the key goes up two. */
export const FAST_SHARE = 0.25;

/** The week's first twist comes from the twists that make a run harder (no Gold Rush, no Blessed Ground). */
export const KEY_TWISTS: TwistId[] = ["blood_moon", "elite_pack", "frenzy", "hulking", "glass_cannon", "swarm_night", "ambush", "fog"];
/** The second twist only from those that change the numbers or the waves after the stage is built, so two can stack. */
export const SECOND_TWISTS: TwistId[] = ["blood_moon", "frenzy", "hulking", "glass_cannon", "ambush"];

export interface KeySave {
  /** The key held now. */
  level: number;
  /** The highest key won in each dungeon (stage id). */
  best: Record<string, number>;
  /** The week (weeklyCrypt.ts weekKey: its Monday) the week's best belongs to, and that best (0: none yet). */
  week: string;
  weekBest: number;
  /** Keyed runs played and won, for the ladder card. */
  runs: number; wins: number;
}

export const newKeys = (): KeySave => ({ level: KEY_MIN, best: {}, week: "", weekBest: 0, runs: 0, wins: 0 });

const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback);

/** The dungeons a key opens: each zone's last stage. */
export const keyDungeons = (): StageDef[] => ZONES.map((z) => z.stages.find((s) => s.kind === "dungeon")).filter((s): s is StageDef => !!s);

/** A saved key ladder read back safely: anything missing or damaged takes its default (an old save has none at all). */
export function parseKeys(raw: unknown): KeySave {
  if (!raw || typeof raw !== "object") return newKeys();
  const r = raw as Record<string, unknown>;
  const ids = new Set(keyDungeons().map((s) => s.id));
  const best: Record<string, number> = {};
  if (r["best"] && typeof r["best"] === "object") {
    for (const [id, v] of Object.entries(r["best"] as Record<string, unknown>)) { const n = int(v, 0, KEY_MAX, 0); if (ids.has(id) && n >= KEY_MIN) best[id] = n; }
  }
  const week = typeof r["week"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r["week"]) ? r["week"] : "";
  return { level: int(r["level"], KEY_MIN, KEY_MAX, KEY_MIN), best, week, weekBest: week ? int(r["weekBest"], 0, KEY_MAX, 0) : 0, runs: int(r["runs"], 0, 1e9, 0), wins: int(r["wins"], 0, 1e9, 0) };
}

/** The week's best, or 0 when the saved best belongs to another week. */
export const weekBestOf = (keys: KeySave, week: string): number => (keys.week === week ? keys.weekBest : 0);

/** The week's two twists, the same on every phone: the first from KEY_TWISTS, the second (from key 7) a different one from SECOND_TWISTS. */
export function weeklyTwists(week: string): { first: TwistId; second: TwistId } {
  const h = fnv1a32(`trashpull-keys:${week}`);
  const first = KEY_TWISTS[h % KEY_TWISTS.length]!;
  const pool = SECOND_TWISTS.filter((t) => t !== first);
  const second = pool[Math.floor(h / KEY_TWISTS.length) % pool.length]!;
  return { first, second };
}
/** The twists a key of this level plays under this week. */
export function keyTwists(week: string, level: number): TwistId[] {
  const { first, second } = weeklyTwists(week);
  return level >= SECOND_TWIST_AT ? [first, second] : [first];
}

/** How much tougher than Heroic a key level makes the monsters (percent added), for the key card. */
export function keyScale(level: number): { foeHp: number; foeDmg: number; bossHp: number; bossDmg: number } {
  const steps = Math.max(0, Math.min(KEY_MAX, level) - KEY_MIN + 1);
  const up = (per: number) => Math.round(100 * (Math.pow(1 + per / 100, steps) - 1));
  return { foeHp: up(KEY_SCALE.foeHp), foeDmg: up(KEY_SCALE.foeDmg), bossHp: up(KEY_SCALE.bossHp), bossDmg: up(KEY_SCALE.bossDmg) };
}

/** A key's changes to a Heroic dungeon's mods (already built with the first twist): the key's scaling, then the second twist. */
export function keyMods(mods: RunMods, level: number, second: TwistId | undefined, heroHp: number): RunMods {
  const k = keyScale(level);
  const scaled: RunMods = {
    ...mods,
    foeHp: Math.round((mods.foeHp * (100 + k.foeHp)) / 100), foeDmg: Math.round((mods.foeDmg * (100 + k.foeDmg)) / 100),
    bossHp: Math.round((mods.bossHp * (100 + k.bossHp)) / 100), bossDmg: Math.round((mods.bossDmg * (100 + k.bossDmg)) / 100)
  };
  if (!second) return scaled;
  // the second twist's numbers, but the fight still names (and draws) the first
  const shown = scaled.twist;
  const both = twistMods(scaled, second, heroHp);
  return shown ? { ...both, twist: shown } : both;
}

// ---- rewards ----

/** Loot odds moved up (the same "shift" as luck and Heroic in progress.ts reward), by key level. */
export const keyLootShift = (level: number): number => Math.min(45, 3 * Math.max(0, level - 1));
/** Gold multiplier by key level. */
export const keyGoldMult = (level: number): number => 1 + 0.1 * Math.max(0, Math.min(KEY_MAX, level) - 1);
/** Embers for a new best key in a dungeon. */
export const keyBestEmbers = (level: number): number => 5 * level;

// ---- a finished keyed run ----

export interface KeyOutcome {
  /** The key the run was played at, and the key held after it. */
  played: number; after: number;
  won: boolean; fast: boolean;
  /** A new best in this dungeon, or a new best this week. */
  newBest: boolean; newWeekBest: boolean;
  embers: number;
}

/** Settle a keyed run: the key goes up or down, the bests move, embers for a new dungeon best. `timeLeft` and `length` in steps. */
export function settleKey(keys: KeySave, dungeonId: string, played: number, won: boolean, timeLeft: number, length: number, week: string): { keys: KeySave; outcome: KeyOutcome } {
  const fast = won && length > 0 && timeLeft >= length * FAST_SHARE;
  const after = won ? Math.min(KEY_MAX, played + (fast ? 2 : 1)) : Math.max(KEY_MIN, played - 1);
  const oldBest = keys.best[dungeonId] ?? 0;
  const weekBest = weekBestOf(keys, week);
  const newBest = won && played > oldBest;
  const newWeekBest = won && played > weekBest;
  const embers = newBest ? keyBestEmbers(played) : 0;
  const next: KeySave = {
    level: after,
    best: newBest ? { ...keys.best, [dungeonId]: played } : keys.best,
    week, weekBest: newWeekBest ? played : weekBest,
    runs: keys.runs + 1, wins: keys.wins + (won ? 1 : 0)
  };
  return { keys: next, outcome: { played, after, won, fast, newBest, newWeekBest, embers } };
}
