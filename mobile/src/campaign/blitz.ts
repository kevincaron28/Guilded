// Trash Pull's one-minute fights (Kevin, 24 December 2026: "make sure the game is fun, adrenaline, very quick for 1 minute
// breaks"). Every solo fight but the daily crypt starts in the crowd, gives a card every few seconds while the fight goes on,
// and charges the PULL (engine RunMods.blitz). Hunts, holds and elites last a minute; a zone's great foe takes a little more and
// a dungeon keeps its length. This file is the pacing: when things come, how many, and how tough next to the stage's own level.
// Pure numbers, tuned with scripts/trash-pull-blitz-sim.ts. Co-op and raids are left as they were (every phone steps them alike).
import { STEPS_PER_SECOND, monsterIndex, type BlitzMods, type RunMods, type SpawnEvent } from "../play/engine";
import type { StageDef, StageKind, ZoneDef } from "./content";
import type { TwistId } from "./twists";

const S = STEPS_PER_SECOND;

/** The phone's crowd setting, in percent (play/save.ts keeps the choice): "light" is the easy way down for a slower phone. */
export const CROWD = { full: 100, medium: 75, light: 55 } as const;
export type CrowdSize = keyof typeof CROWD;

/** Seconds from the boss landing to the end of the minute, and how long the overtime lasts. */
const BOSS_TIME: Record<StageKind, [number, number]> = { hunt: [18, 12], hold: [0, 0], elite: [18, 14], zone: [24, 16], dungeon: [55, 80], raid: [0, 0] };

/** Monsters around the hero at each second, up to the boss; then while it stands. */
const CURVE: Record<StageKind, [number, number][]> = {
  hunt: [[0, 60], [3, 88], [12, 84], [22, 104], [32, 122], [42, 132]],
  elite: [[0, 60], [3, 88], [12, 84], [22, 104], [32, 122], [42, 132]],
  hold: [[0, 60], [3, 88], [12, 94], [24, 108], [40, 128], [60, 145]],
  zone: [[0, 60], [3, 88], [14, 92], [28, 104], [44, 122], [60, 132]],
  dungeon: [[0, 58], [4, 78], [20, 82], [40, 94], [65, 106], [95, 118]],
  raid: [[0, 0]]
};
const WITH_BOSS: Record<StageKind, [number, number]> = { hunt: [84, 104], hold: [0, 0], elite: [84, 104], zone: [80, 100], dungeon: [70, 88], raid: [0, 0] };

/** Kills a run is paid for (experience, gold, renown, embers): a one-minute fight mows about nine times what a stage used to,
 * so an hour of play earns a little more than it did, not six times as much. The count on screen, the life totals and the goals are the real one. */
export const paidKills = (run: { kills: number; blitz?: unknown }): number => (run.blitz ? Math.ceil(run.kills / 9) : run.kills);

/** When the elites walk in (seconds). */
const ELITES: Record<StageKind, number[]> = { hunt: [21], hold: [18, 38], elite: [15, 29], zone: [18, 38], dungeon: [22, 48, 74], raid: [] };

/** When the ground opens all around the hero (seconds on the kind's usual length): the scare, never close to an elite or the boss. */
const RINGS: Record<StageKind, number[]> = { hunt: [30], hold: [27, 47], elite: [22], zone: [28, 48], dungeon: [35, 62, 86], raid: [] };
/** How many monsters it brings, and their Health next to the crowd's (percent). */
export const RING: [number, number] = [44, 260];

/** The stage's own scaling (progress.ts stageMods) times these, in percent. */
export const BLITZ_TUNE: Record<StageKind, { foeHp: number; foeDmg: number; bossHp: number; bossDmg: number }> = {
  // the boss meets a hero with five or six big cards and a crowd to hide in, and falls in ten seconds or so
  hunt: { foeHp: 100, foeDmg: 258, bossHp: 420, bossDmg: 183 },
  hold: { foeHp: 100, foeDmg: 285, bossHp: 420, bossDmg: 183 },
  elite: { foeHp: 100, foeDmg: 255, bossHp: 384, bossDmg: 170 },
  zone: { foeHp: 100, foeDmg: 222, bossHp: 420, bossDmg: 162 },
  dungeon: { foeHp: 100, foeDmg: 165, bossHp: 360, bossDmg: 157 },
  raid: { foeHp: 100, foeDmg: 100, bossHp: 100, bossDmg: 100 }
};

/** A crowd monster's Health in percent of its kind's: at the start, and what each second adds. */
export const CROWD_HP: [number, number] = [26, 3];
/** Experience each card asks for, and the kills each PULL does. */
export const CARDS = [55, 140, 300, 480, 700, 950, 1200];
/** With the class powers on, the first card waits two seconds more: a hand worth reading, once the crowd is met. */
export const POWER_CARDS = [110, 85, 300, 480, 700, 950, 1200];
export const PULLS = [0, 100, 240, 330, 400, 460];

/** How a twist changes the crowd's numbers (percent). */
export function twistCrowd(twist: TwistId | undefined): number {
  return twist === "blood_moon" ? 135 : twist === "hulking" ? 52 : twist === "great_pull" ? 150 : twist === "frost" ? 118 : twist === "swarm_night" ? 118 : 100;
}

/** When a paced stage's minute is up (seconds): the boss's own time after it lands, a hold's whole length. */
export const fuseOf = (stage: Pick<StageDef, "kind" | "bossAt" | "length">): number => (stage.kind === "hold" ? stage.length : Math.min(stage.length, stage.bossAt + BOSS_TIME[stage.kind][0]));

export interface BlitzOpts { heroic: boolean; twists: (TwistId | undefined)[]; /** The Hordes pact, a party... (percent). */ crowd?: number; thin?: number; /** The class powers are on. */ powers?: boolean }

/** The one-minute mods of a stage: its crowd from its zone's monsters. */
export function blitzMods(zone: ZoneDef, stage: StageDef, opts: BlitzOpts): BlitzMods {
  const kind = stage.kind, hold = kind === "hold";
  const usual = CURVE[kind], last = usual[usual.length - 1]![0];
  const end = hold ? stage.length : stage.bossAt;
  // a stage paced shorter or longer than its kind (a first fight, an ambush) keeps the shape of its curve
  const curve: [number, number][] = usual.map(([t, n]) => [Math.round((t * end * S) / last), n]);
  if (!hold) curve.push([(end + 2) * S, WITH_BOSS[kind][0]], [stage.length * S, WITH_BOSS[kind][1]]);
  const pct = opts.twists.reduce((n, t) => (n * twistCrowd(t)) / 100, (opts.crowd ?? 100) * (opts.heroic ? 1.1 : 1));
  const fuse = fuseOf(stage);
  return {
    fuse: fuse * S, frenzy: Math.round((hold ? fuse - 14 : stage.bossAt + 8) * S), cards: opts.powers ? POWER_CARDS : CARDS, pulls: PULLS, thin: opts.thin ?? 100,
    crowd: { curve, share: CROWD_HP, pct: Math.round(pct), pool: [zone.pool[1].map(monsterIndex), zone.pool[2].map(monsterIndex), zone.pool[3].map(monsterIndex)], tiers: [10 * S, 26 * S] },
    ring: { at: RINGS[kind].map((t) => Math.round((t * end * S) / last)), n: RING[0], share: RING[1] }
  };
}

/** What the schedule still brings by itself: the elites, and a twist's own swarms. */
export function blitzWaves(zone: ZoneDef, stage: StageDef, rng: () => number, twist: TwistId | undefined): SpawnEvent[] {
  const elites = zone.pool.elite.map(monsterIndex), t1 = zone.pool[1].map(monsterIndex);
  const end = stage.kind === "hold" ? stage.length : stage.bossAt;
  const usual = CURVE[stage.kind][CURVE[stage.kind].length - 1]![0];
  const at = ELITES[stage.kind].map((s) => Math.round((s * end) / usual));
  if (twist === "elite_pack") at.push(Math.round(end * 0.25), Math.round(end * 0.65));
  const out: SpawnEvent[] = at.map((s) => ({ t: s * S, m: elites[Math.floor(rng() * elites.length)]!, n: 1, g: 0, o: Math.floor(rng() * 64), p: "arc" as const }));
  if (twist === "swarm_night") for (let s = 7; s < end - 3; s += 7) out.push({ t: s * S, m: t1[Math.floor(rng() * t1.length)]!, n: 14, g: 0, o: Math.floor(rng() * 64), p: "arc", h: CROWD_HP[0] + CROWD_HP[1] * s });
  return out;
}

/** The climb: how hard each zone hits (percent), and how much Health its named foes have (percent), on top of the stage's own
 * level. A hero's gear, talents and cards outgrow the levels, so each zone needs its own push to stay a fight. */
export const ZONE_HIT = [150, 147, 182, 188, 196, 246, 268, 256];
export const ZONE_BOSS = [150, 150, 170, 180, 185, 190, 215, 215];
/** The very first fights are kind (the first zone's stages one to four), and every zone climbs a little to its dungeon. */
export const FIRST_STEPS = [55, 65, 75, 88];

/** The stage's mods, made for the crowd (BLITZ_TUNE, then the climb). */
export function tuneBlitz(mods: RunMods, kind: StageKind, zoneIndex: number, step: number): RunMods {
  const k = BLITZ_TUNE[kind], z = Math.min(ZONE_HIT.length - 1, Math.max(0, zoneIndex));
  const climb = zoneIndex === 0 && step <= FIRST_STEPS.length ? FIRST_STEPS[step - 1]! : 93 + 1.5 * Math.min(9, step);
  const by = (v: number, pct: number, zone: number) => Math.max(1, Math.round((v * pct * zone * climb) / 1_000_000));
  return { ...mods, foeHp: Math.max(1, Math.round((mods.foeHp * k.foeHp) / 100)), foeDmg: by(mods.foeDmg, k.foeDmg, ZONE_HIT[z]!), bossHp: by(mods.bossHp, k.bossHp, ZONE_BOSS[z]!), bossDmg: by(mods.bossDmg, k.bossDmg, ZONE_HIT[z]!) };
}
