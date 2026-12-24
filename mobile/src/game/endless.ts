// Trash Pull 1.2 "Full Party": Endless Horde. Survive as long as you can: no boss, no gate, only a horde that grows every
// minute and brings in the next zones' monsters as time goes on. The hero is the campaign hero (level, gear, talents, the
// Hall) on their zone's hold stage, so a stronger hero lasts longer. The run ends when the hero falls (or at 30 minutes, the
// cap). The phone keeps the best time; the account earns renown and embers like any campaign run. Nothing leaves the phone.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { STEPS_PER_SECOND, monsterIndex, type HeroId, type RunState, type SpawnEvent } from "../play/engine";
import { ZONES, ensureCampaignContent, type ZoneDef } from "../campaign/content";
import { stageRun, type HeroSave } from "../campaign/progress";
import type { Account } from "../campaign/account";
import { ZONE_HIT } from "../campaign/blitz";

/** The longest an endless run lasts (the engine's enrage starts a minute before). */
export const ENDLESS_MINUTES = 30;
/** Every this many minutes the next zone's monsters join the horde. */
export const ZONE_EVERY = 4;

/** The zone a hero of this level fights in (its level band), the last one above 60. */
export function zoneFor(level: number): number {
  const i = ZONES.findIndex((z) => level >= z.levels[0] && level <= z.levels[1]);
  return i >= 0 ? i : level < ZONES[0]!.levels[0] ? 0 : ZONES.length - 1;
}

function rngFor(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * The horde: a gate of monsters every two seconds, growing each minute; a ring every 30 seconds; a swarm of weak fodder every
 * 20 seconds; an elite every 90 seconds. Every ZONE_EVERY minutes the next zone's monsters join (the last zone stays).
 */
export function endlessWaves(start: number, seed: number): SpawnEvent[] {
  ensureCampaignContent();
  const rng = rngFor(seed);
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rng() * a.length)]!;
  const zoneAt = (minute: number): ZoneDef => ZONES[Math.min(ZONES.length - 1, start + Math.floor(minute / ZONE_EVERY))]!;
  const S = STEPS_PER_SECOND, events: SpawnEvent[] = [];
  for (let sec = 2; sec < ENDLESS_MINUTES * 60; sec += 2) {
    const minute = Math.floor(sec / 60), zone = zoneAt(minute), into = minute % ZONE_EVERY;
    const tier = into < 1 ? zone.pool[1] : into < 2 ? [...zone.pool[1], ...zone.pool[2]] : [...zone.pool[2], ...(zone.pool[3].length ? zone.pool[3] : zone.pool[2])];
    const n = Math.min(16, 1 + Math.floor(sec / 40));
    events.push({ t: sec * S, m: monsterIndex(pick(tier)), n, g: Math.floor(rng() * 4), o: 150 + Math.floor(rng() * 700), p: "gate" });
    if (sec % 30 === 0) events.push({ t: sec * S + 15, m: monsterIndex(pick(zone.pool[1])), n: Math.min(36, 12 + 2 * minute), g: Math.floor(rng() * 4), o: 500, p: "ring" });
    if (sec % 20 === 10) events.push({ t: sec * S, m: monsterIndex(pick(zone.pool[1])), n: Math.min(40, 12 + 3 * minute), g: Math.floor(rng() * 4), o: 300 + Math.floor(rng() * 1000), p: "pack", h: 35 });
    if (sec % 90 === 0) events.push({ t: sec * S + 20, m: monsterIndex(pick(zone.pool.elite)), n: 1, g: Math.floor(rng() * 4), o: 300 + Math.floor(rng() * 400), p: "gate" });
  }
  return events;
}

/** The horde around the hero at each second, and a horde monster's Health in percent (at the start, and what each second adds). */
export const ENDLESS_CROWD: [number, number][] = [[0, 60], [4, 76], [60, 84], [180, 96], [420, 110], [900, 130], [1800, 145]];
export const ENDLESS_HP: [number, number] = [26, 4];
/** The horde hits softer than a hold of one minute does (percent): this one is meant to last. */
const ENDLESS_HIT = 34;
/** The ground opens around the hero this often (seconds). */
const ENDLESS_RING = 50;
/** How much harder the horde hits with every minute (percent): five minutes is a good run, ten a story to tell. */
export const ENDLESS_RISE = 38;
/** The horde enrages here (seconds): nobody holds out for ever. */
export const ENDLESS_RAGE = 480;

/** An endless run for a campaign hero: their zone's hold stage with the horde in place of its waves, no boss, 30 minutes. */
export function createEndlessRun(hero: HeroId, h: HeroSave, seed: number, account?: Pick<Account, "hall" | "renown" | "heat">, thin?: number): RunState {
  ensureCampaignContent();
  const start = zoneFor(h.level);
  const hold = ZONES[start]!.stages.find((s) => s.kind === "hold") ?? ZONES[start]!.stages[0]!;
  const run = stageRun(hero, h, hold.id, seed, false, account ? { ...account, heat: {} } : undefined, thin !== undefined ? { thin } : {});
  // the crowd (campaign/blitz.ts) carries the fodder, so the schedule keeps what is special: rings, swarms and elites
  run.waves = endlessWaves(start, seed).filter((w) => w.p !== "gate" || w.t % (90 * STEPS_PER_SECOND) === 20).sort((a, b) => a.t - b.t || a.m - b.m);
  const end = ENDLESS_MINUTES * 60 * STEPS_PER_SECOND, b = run.mods!.blitz!;
  run.mods = { ...run.mods!, bossAt: 1_000_000_000, endAt: end, foeDmg: Math.max(1, Math.round((run.mods!.foeDmg * ENDLESS_HIT * ZONE_HIT[0]!) / (100 * ZONE_HIT[start]!))),
    blitz: { ...b, fuse: ENDLESS_RAGE * STEPS_PER_SECOND, frenzy: end, rise: ENDLESS_RISE, crowd: { ...b.crowd!, curve: ENDLESS_CROWD.map(([s, n]) => [s * STEPS_PER_SECOND, n]), share: ENDLESS_HP },
      ring: { ...b.ring!, at: Array.from({ length: Math.floor((ENDLESS_MINUTES * 60) / ENDLESS_RING) - 1 }, (_, i) => (i + 1) * ENDLESS_RING * STEPS_PER_SECOND) } } };
  delete run.mods.goal;
  return run;
}

/** Seconds survived. */
export const survived = (run: RunState): number => Math.floor(run.tick / STEPS_PER_SECOND);

const KEY = "trashpull.endless.v1";
export interface EndlessBest { seconds: number; kills: number; hero: string }
export function parseBest(raw: unknown): EndlessBest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const seconds = n(r["seconds"]), kills = n(r["kills"]);
  return seconds !== null && kills !== null && typeof r["hero"] === "string" ? { seconds, kills, hero: r["hero"] } : null;
}
export async function readEndlessBest(): Promise<EndlessBest | null> {
  try { return parseBest(JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null")); } catch { return null; }
}
/** Keeps the longer run (more kills on a tie). Returns whether it is a new best. */
export async function saveEndlessBest(run: RunState): Promise<boolean> {
  const now: EndlessBest = { seconds: survived(run), kills: run.kills, hero: run.hero };
  const old = await readEndlessBest();
  if (old && (old.seconds > now.seconds || (old.seconds === now.seconds && old.kills >= now.kills))) return false;
  try { await AsyncStorage.setItem(KEY, JSON.stringify(now)); } catch { /* not kept */ }
  return true;
}
