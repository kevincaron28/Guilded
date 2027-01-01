// Trash Pull's campaign progress: one hero per class (each its own level, gear, talents and cleared stages, like an MMO's alts),
// gold shared by every hero, and the rules that turn a stage and a hero into a run (the engine's RunMods), and a finished run
// into experience, gold and loot. Plain data, saved as JSON (save.ts).
import { FEATS, HEROES, STEPS_PER_SECOND, createStageRun, heroDef, monsterIndex, type HeroId, type RunMods, type RunState, type SpawnEvent } from "../play/engine";
import { WAVE_PACE, ZONES, ensureCampaignContent, stageById, type StageDef, type StageKind, type ZoneDef } from "./content";
import { MAX_FORGE, SETS, SET_SLOTS, SLOTS, effectiveIlvl, forgePrice, gearEffects, itemScore, itemStats, lootRng, makeItem, seenUid, sellPrice, type Item, type Quality, type Slot, type Stat } from "./gear";
import { canLearn, resetPrice, talentTotals, type Ranks } from "./talents";
import { hallBonus, heatWaves, pactRank, withAccount, type Account } from "./account";
import { blitzMods, blitzWaves, paidKills, tuneBlitz } from "./blitz";
import { MAPS } from "./maps";
import { stageShrines, stageTwist, twistMods, twistReward, twistWaves, type TwistId } from "./twists";
import { FIRST_FIGHT, quickStage } from "./firstFight";
import { unlocked } from "../game/unlocks";
import { FALLEN_KEPT, bury, type Fallen } from "./hardcore";
import { keyGoldMult, keyLootShift, keyMods, parseKeys, type KeySave } from "./keys";

/** A stage's hand-made map: the zone's dungeon layout for its dungeon, the zone's own for the rest (raids keep a random room). */
export function layoutFor(zone: ZoneDef, stage: StageDef): readonly string[] | undefined {
  if (stage.kind === "raid") return undefined;
  return MAPS[stage.kind === "dungeon" ? `${zone.id}-dungeon` : zone.id];
}

export const MAX_HERO_LEVEL = 60;
export const BAG_SIZE = 40;
/** Heroic stages: every zone again at level 60, harder, with better loot (open once the last dungeon falls). */
export const HEROIC_LEVEL = 62;

export interface HeroSave {
  level: number; xp: number;
  gear: Partial<Record<Slot, Item>>;
  talents: Ranks;
  /** Best stars per stage id (0-3), normal and heroic. */
  stars: Record<string, number>;
  heroic: Record<string, number>;
  /** Stage wins and losses, for the character sheet. */
  wins: number; losses: number;
  /** Hardcore: where and when this hero lost its one life; it leaves the set at the next read (hardcore.ts). */
  fell?: { stage: string; day: string };
}
export interface CampaignSave {
  v: 1;
  gold: number;
  bag: Item[];
  heroes: Partial<Record<HeroId, HeroSave>>;
  /** The hero last played. */
  hero: HeroId;
  /** Dungeon and raid drops since the last epic (bad-luck protection). */
  dry?: number;
  /** Trash Pull 1.4: the keyed-dungeon ladder (keys.ts); missing in older saves. */
  keys?: KeySave;
  /** The Hardcore set (hardcore.ts), and the heroes who fell in it. */
  hc?: true;
  fallen?: Fallen[];
}

export const newHero = (hero: HeroId): HeroSave => {
  const rng = lootRng(0x7a11 + hero.length * 31 + hero.charCodeAt(0));
  // a starting weapon and chest, plain white, as in any MMO's first minutes
  return { level: 1, xp: 0, gear: { weapon: makeItem("weapon", 1, 3, -1, rng), chest: makeItem("chest", 1, 3, -1, rng) }, talents: {}, stars: {}, heroic: {}, wins: 0, losses: 0 };
};
export const newSave = (): CampaignSave => ({ v: 1, gold: 0, bag: [], heroes: {}, hero: "warrior" });

/** The save's hero for a class, created at level 1 when first played. */
export function heroSave(save: CampaignSave, hero: HeroId): HeroSave {
  let h = save.heroes[hero];
  if (!h) { h = newHero(hero); save.heroes[hero] = h; }
  return h;
}

/** Check a parsed save and keep only what makes sense (a damaged save starts over rather than crash the game). */
export function parseSave(text: string | null): CampaignSave {
  if (!text) return newSave();
  try {
    const raw = JSON.parse(text) as Partial<CampaignSave>;
    if (raw.v !== 1 || typeof raw.gold !== "number" || !Array.isArray(raw.bag) || typeof raw.heroes !== "object" || !raw.heroes) return newSave();
    const save: CampaignSave = { v: 1, gold: Math.max(0, Math.floor(raw.gold)), bag: raw.bag.filter(isItem).slice(0, BAG_SIZE), heroes: {}, hero: heroDef(String(raw.hero)) ? raw.hero as HeroId : "warrior", dry: clampInt(raw.dry ?? 0, 0, 1000) };
    for (const h of HEROES) {
      const r = (raw.heroes as Record<string, Partial<HeroSave>>)[h.id];
      if (!r || typeof r.level !== "number") continue;
      const gear: Partial<Record<Slot, Item>> = {};
      for (const slot of SLOTS) { const it = r.gear?.[slot]; if (isItem(it) && it.slot === slot) gear[slot] = it; }
      save.heroes[h.id] = {
        level: clampInt(r.level, 1, MAX_HERO_LEVEL), xp: clampInt(r.xp ?? 0, 0, 1e9), gear, talents: numbers(r.talents), stars: numbers(r.stars), heroic: numbers(r.heroic),
        wins: clampInt(r.wins ?? 0, 0, 1e9), losses: clampInt(r.losses ?? 0, 0, 1e9),
        ...(raw.hc === true && r.fell ? { fell: { stage: String(r.fell.stage), day: String(r.fell.day) } } : {})
      };
    }
    if (raw.keys !== undefined) save.keys = parseKeys(raw.keys);
    if (raw.hc === true) {
      save.hc = true;
      save.fallen = (Array.isArray(raw.fallen) ? raw.fallen : []).filter(isFallen).slice(0, FALLEN_KEPT);
      bury(save);
    }
    for (const it of save.bag) seenUid(it.uid);
    for (const h of Object.values(save.heroes)) for (const it of Object.values(h.gear)) if (it) seenUid(it.uid);
    return save;
  } catch { return newSave(); }
}
const clampInt = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : lo);
const numbers = (o: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.floor(v);
  return out;
};
const isFallen = (x: unknown): x is Fallen => {
  const f = x as Fallen;
  return !!f && typeof f === "object" && !!heroDef(String(f.hero)) && typeof f.level === "number" && typeof f.stage === "string" && typeof f.day === "string" && (f.best === null || typeof f.best === "string");
};
function isItem(x: unknown): x is Item {
  const it = x as Item;
  return !!it && typeof it === "object" && typeof it.uid === "number" && SLOTS.includes(it.slot) && typeof it.ilvl === "number" && [0, 1, 2, 3, 4].includes(it.quality) && typeof it.stats === "object";
}

// ---- levels ----

/** Experience from level n to n + 1: 400 at level 1, about 40,000 at level 59. */
export const xpToLevel = (level: number): number => Math.round(300 + 80 * level + 9 * level * level);

/** Add experience; returns how many levels were gained. Level 60 keeps no experience. */
export function gainXp(h: HeroSave, xp: number): number {
  let gained = 0;
  h.xp += Math.max(0, Math.round(xp));
  while (h.level < MAX_HERO_LEVEL && h.xp >= xpToLevel(h.level)) { h.xp -= xpToLevel(h.level); h.level++; gained++; }
  if (h.level >= MAX_HERO_LEVEL) h.xp = 0;
  return gained;
}

// ---- unlocks ----

/** A stage opens when the one before it was won; a zone's first stage when the zone before ended (its dungeon won). */
export function stageOpen(h: HeroSave, stageId: string, heroic = false): boolean {
  const found = stageById(stageId);
  if (!found) return false;
  const stars = heroic ? h.heroic : h.stars;
  if (heroic && !heroicOpen(h)) return false;
  if (found.index > 0) return (stars[found.zone.stages[found.index - 1]!.id] ?? 0) > 0;
  const z = ZONES.indexOf(found.zone);
  return z === 0 || (stars[ZONES[z - 1]!.stages[ZONES[z - 1]!.stages.length - 1]!.id] ?? 0) > 0;
}
/** Heroic opens for a hero at level 60 once the last dungeon (Blightmarch's) is won. */
export const heroicOpen = (h: HeroSave): boolean => h.level >= MAX_HERO_LEVEL && (h.stars[ZONES[ZONES.length - 1]!.stages[8]!.id] ?? 0) > 0;
export const zoneOpen = (h: HeroSave, zone: ZoneDef, heroic = false): boolean => stageOpen(h, zone.stages[0]!.id, heroic);
export const zoneStars = (h: HeroSave, zone: ZoneDef, heroic = false): number => zone.stages.reduce((n, s) => n + ((heroic ? h.heroic : h.stars)[s.id] ?? 0), 0);
/** The next stage to play: the first open stage not yet won. */
export function nextStage(h: HeroSave, heroic = false): StageDef | null {
  for (const z of ZONES) for (const s of z.stages) if (stageOpen(h, s.id, heroic) && !((heroic ? h.heroic : h.stars)[s.id])) return s;
  return null;
}

// ---- power: gear and talents into the engine's mods ----

export interface Power { dmg: number; hp: number; haste: number; crit: number; armour: number; regen: number; speed: number; area: number; pickup: number; xp: number; gold: number; luck: number;
  secondWind: boolean; opening: boolean; rerolls: number; chestHeal: boolean; stats: Record<Stat, number> }

/** Gear stats count for less as the hero outlevels them (rating / (level + 10)), so old gear gets replaced. */
export function heroPower(hero: HeroId, h: HeroSave): Power {
  const stats: Record<Stat, number> = { power: 0, stamina: 0, haste: 0, crit: 0, armor: 0, spirit: 0, swiftness: 0 };
  for (const it of Object.values(h.gear)) if (it) for (const [k, v] of Object.entries(itemStats(it))) stats[k as Stat] += v ?? 0;
  const c = h.level + 10;
  const tal = talentTotals(hero, h.talents);
  // set bonuses and boss items count like talents
  for (const [k, v] of Object.entries(gearEffects(h.gear))) tal[k as keyof typeof tal] += v ?? 0;
  return {
    dmg: Math.round((stats.power * 9) / c) + tal.dmg,
    hp: Math.round((stats.stamina * 11) / c) + tal.hp,
    haste: Math.min(30, Math.round((stats.haste * 6) / c) + tal.haste),
    crit: Math.min(35, Math.round((stats.crit * 5) / c) + tal.crit),
    armour: Math.min(5, Math.round((stats.armor * 1.5) / c)) + tal.armor,
    regen: Math.round((stats.spirit * 12) / c) + tal.regen,
    speed: Math.min(25, Math.round((stats.swiftness * 5) / c) + tal.speed),
    area: tal.area, pickup: tal.pickup, xp: tal.xp, gold: tal.gold, luck: tal.luck,
    secondWind: tal.second_wind > 0, opening: tal.opening > 0, rerolls: tal.reroll, chestHeal: tal.chest_heal > 0, stats
  };
}

/** How hard a kind of stage is (percent of the daily crypt's monsters before levels and expected gear). */
const DIFFICULTY: Record<StageKind, number> = { hunt: 64, hold: 72, elite: 66, zone: 66, dungeon: 60, raid: 90 };
// balance 10 Dec 2026: elite 76 -> 66, zone 82 -> 66, dungeon 88 -> 60, hold 80 -> 72: the sim's bot won only 48%, 38% and 24% of them (targets 60-75, 55-70, 45-60)
/** The named foe's Health as a share of the stage's monsters' scale (a hunt's foe comes with fewer cards in hand). */
// dungeon 0.82 -> 0.66 with the shorter runs (9 Dec 2026): its boss fight was the longest, about 54 s
// balance 10 Dec 2026: elite 0.7 -> 0.5, zone 0.68 -> 0.45, dungeon 0.66 -> 0.35: boss fights took 45 s of a 140 s run and killed the bot
const BOSS_SHARE: Record<StageKind, number> = { hunt: 0.52, hold: 1, elite: 0.5, zone: 0.45, dungeon: 0.35, raid: 1.9 };
/** The named foe's damage as a share (a zone's great foe hits hard enough already). */
// balance 10 Dec 2026: elite 0.9 -> 0.85, zone 0.82 -> 0.75, dungeon 0.95 -> 0.8: dungeon deaths were 181 of 229 losses
const BOSS_HIT: Record<StageKind, number> = { hunt: 1, hold: 1, elite: 0.85, zone: 0.75, dungeon: 0.8, raid: 0.9 };
/** Gear an on-level hero is expected to wear (all green): the monsters are this much tougher, so gear above it is a gain. */
const EXPECTED_GEAR = 1.25;

/** `place`: where a stage outside its own rules is played. `zoneIndex`, the zone whose scaling a stage outside the zones
 * uses (1.3's Frost Crypt; found from the stage otherwise); `levelAt`, a level to play the stage at instead of its own (the
 * winter event meets each hero at their level). `arsenal`: whether the new weapons join (their day by default; a party run
 * passes what its seats agreed on, coop/party.ts). `powers`: the same for the class powers. */
export function stageMods(hero: HeroId, h: HeroSave, stage: StageDef, heroic: boolean, twist?: TwistId, place: { zoneIndex?: number; levelAt?: number; arsenal?: boolean; powers?: boolean } = {}): RunMods {
  const p = heroPower(hero, h);
  const zoneIndex = place.zoneIndex ?? ZONES.findIndex((z) => z.stages.includes(stage));
  const stageLevel = place.levelAt ?? (heroic ? HEROIC_LEVEL : stage.level);
  // the first zone teaches the game: much easier, getting harder stage by stage, and the second zone a little easier
  const step = Number(stage.id.split("-")[1]);
  // balance 10 Dec 2026: zone two 0.88 -> 0.74: Harrowfields was the sim's worst zone (38% first-try, stages 2, 5, 9 under 25%)
  const firstSteps = zoneIndex === 0 ? 0.62 + 0.03 * step : zoneIndex === 1 ? 0.74 + 0.012 * step : 1;
  const diff = (DIFFICULTY[stage.kind] / 100) * firstSteps * (heroic ? 1.3 : 1);
  // a level gap: 5% a level either way, at most ten levels
  const gap = Math.max(-10, Math.min(10, stageLevel - h.level));
  const levelK = Math.pow(1.05, gap);
  const growth = 1 + Math.min(0.25, zoneIndex * 0.035); // later zones bring meaner monsters, with gear to match
  const foe = Math.round(100 * diff * levelK * EXPECTED_GEAR * growth);
  const mods: RunMods = {
    hp: Math.round((heroDef(hero)!.hp * p.hp) / 100), dmg: p.dmg, haste: p.haste, crit: p.crit, armour: p.armour, regen: p.regen, speed: p.speed, area: p.area, pickup: p.pickup,
    foeHp: foe, foeDmg: Math.round(100 * (0.7 + 0.3 * diff) * levelK * EXPECTED_GEAR * growth), foeSpeed: 100 + Math.min(14, zoneIndex * 2) + (heroic ? 5 : 0),
    bossHp: Math.round(foe * BOSS_SHARE[stage.kind]), bossDmg: Math.round(100 * (0.7 + 0.3 * diff) * levelK * EXPECTED_GEAR * growth * BOSS_HIT[stage.kind]),
    bossAt: stage.kind === "hold" ? 1_000_000 : stage.bossAt * STEPS_PER_SECOND, endAt: stage.length * STEPS_PER_SECOND,
    ...(goalOf(stage) ? { goal: goalOf(stage) } : {}),
    // the class's three feats join its level-up cards (Trash Pull 0.10: each class plays its own way)
    feats: FEATS.filter((f) => f.hero === hero).map((f) => f.id),
    // Trash Pull 1.3's arsenal (four weapons, two relics) joins every campaign, co-op and Endless run from its day
    // (game/unlocks.ts); never the daily crypt
    ...((place.arsenal ?? unlocked("arsenal")) ? { arsenal: true } : {}),
    // the class powers (engine RunMods.powers), from their day
    ...((place.powers ?? unlocked("powers")) ? { powers: true } : {})
  };
  return twistMods(mods, twist, heroDef(hero)!.hp + mods.hp);
}

/** Objective stages (engine 3.1): a zone's third and seventh stages cross the map to a gate, its sixth claims four rune stones;
 * the named foe comes only once that is done (and never before half its usual time). */
export function goalOf(stage: Pick<StageDef, "id" | "kind">): "gate" | "relics" | undefined {
  if (stage.kind !== "hunt") return undefined;
  const step = Number(stage.id.split("-")[1]);
  return step === 3 || step === 7 ? "gate" : step === 6 ? "relics" : undefined;
}

// ---- the spawn schedule ----

function rngFor(seed: number) { return lootRng(seed ^ 0x5a17); }

/** Swarm trash keeps this share of its Health (%), and one swarm is at most this many monsters. */
export const SWARM_HP = 34;
export const SWARM_MAX = 42;

/** A stage's waves, like the daily crypt's: fodder first, fighters from the first minute, heavies from the second, elites. */
export function stageWaves(zone: ZoneDef, stage: StageDef, seed: number, heroic: boolean, twist?: TwistId): SpawnEvent[] {
  const rng = rngFor(seed);
  const pick = <T,>(a: T[]): T => a[Math.floor(rng() * a.length)]!;
  const tier = (n: 1 | 2 | 3) => zone.pool[n].map(monsterIndex);
  const [t1, t2, t3] = [tier(1), tier(2), tier(3)];
  const zoneIndex = ZONES.indexOf(zone);
  const step = Number(stage.id.split("-")[1]);
  // balance 10 Dec 2026: hold density 1.5 -> 1.35: holds were lost 4 times in 10 after the pace squeeze
  const density = (stage.kind === "hold" ? 1.35 : stage.kind === "dungeon" ? 1.15 : 1) * (zoneIndex === 0 ? 0.75 + 0.05 * step : 1) * (heroic ? 1.15 : 1);
  // The schedule is written on the 0.9 timeline (virtual steps) and squeezed before the boss by WAVE_PACE (content.ts).
  const pace = WAVE_PACE[stage.kind];
  const realEnd = stage.length * STEPS_PER_SECOND, realBoss = stage.kind === "hold" ? realEnd : stage.bossAt * STEPS_PER_SECOND;
  const bossAt = Math.round(realBoss / pace), end = stage.kind === "hold" ? bossAt : bossAt + realEnd - realBoss;
  const toReal = (t: number) => (t < bossAt ? Math.round(t * pace) : realBoss + t - bossAt);
  const events: SpawnEvent[] = [];
  const blocks = Math.ceil(end / STEPS_PER_SECOND / 30);
  for (let block = 0; block < blocks; block++) {
    const minute = block >> 1;
    const pool = [...t1, ...(minute >= 1 ? t2 : []), ...(minute >= 2 && t3.length ? t3 : []), ...(minute >= 2 ? t2 : [])];
    const fresh = minute >= 2 && t3.length ? t3 : minute >= 1 ? t2 : t1;
    const mix = [pick(pool), pick(fresh)];
    for (let k = 0; k < 15; k++) {
      const at = block * 900 + k * 60 + 15;
      if (at >= end) break;
      let n = 1 + (block < 4 ? block >> 1 : Math.floor((4 * block) / 5) - 1) + (k & 1);
      n = Math.max(1, Math.round(n * density));
      if (at >= bossAt) n = Math.max(2, n >> 2);
      events.push({ t: at, m: mix[k % 2]!, n, g: Math.floor(rng() * 4), o: 150 + Math.floor(rng() * 700), p: "gate" });
    }
    if (block % 2 === 1) {
      const ring = (block >> 1) % 2 === 0;
      events.push({ t: block * 900 + 450, m: ring ? pick(t1) : pick(t2.length ? t2 : t1), n: Math.round((ring ? 14 + 4 * minute : 10 + 2 * minute) * density), g: Math.floor(rng() * 4), o: 500, p: ring ? "ring" : "row" });
    }
  }
  // elites: none in the first three stages of the first zone; then one a stage, two in elite and boss stages, three in dungeons
  const eliteCount = (zoneIndex === 0 && step <= 3 ? 0 : stage.kind === "dungeon" ? 3 : stage.kind === "hunt" || stage.kind === "hold" ? 1 : 2) + (twist === "elite_pack" ? 2 : 0);
  const elites = zone.pool.elite.map(monsterIndex);
  for (let i = 0; i < eliteCount; i++) {
    const second = Math.round((end / STEPS_PER_SECOND * (i + 1)) / (eliteCount + 1.5));
    events.push({ t: second * 30, m: pick(elites), n: 1, g: Math.floor(rng() * 4), o: 300 + Math.floor(rng() * 400), p: "gate" });
  }
  // the trash pulls (Trash Pull 0.9): every 20 seconds a swarm of weak fodder at a third of its Health pours in from one edge,
  // or every third time closes in as a ring, growing by the minute, so the hero mows through crowds instead of picking off
  // a few. Only every third one drops a shard (engine SpawnEvent.h), so level-ups keep their pace. Drawn after the elites so
  // the rest of the schedule is the same as before.
  const swarmEnd = (stage.kind === "hold" ? end : bossAt) - 5 * STEPS_PER_SECOND;
  const every = twist === "swarm_night" ? 12 : 20;
  for (let i = 1; i * every * STEPS_PER_SECOND < swarmEnd; i++) {
    const at = i * every * STEPS_PER_SECOND, minute = Math.floor(at / (60 * STEPS_PER_SECOND));
    const n = Math.min(SWARM_MAX, Math.round((10 + 5 * minute + 2 * Math.min(zoneIndex, 4)) * density));
    events.push({ t: at, m: pick(t1), n, g: Math.floor(rng() * 4), o: 300 + Math.floor(rng() * 1000), p: i % 3 === 0 ? "ring" : "pack", h: SWARM_HP });
  }
  // squeezed waves come thinner (pace 0.5: three quarters as many), so the hero is not swamped by the faster schedule
  const thin = (0.5 + 0.5 * pace);
  for (const e of events) { if (e.t < bossAt && e.n > 1) e.n = Math.max(1, Math.round(e.n * thin)); e.t = toReal(e.t); }
  // an opening pull two seconds in: a ring of trash around the hero, so a stage starts with a fight, not a walk to the edge
  events.push({ t: 2 * STEPS_PER_SECOND, m: t1[0]!, n: Math.round(8 * density), g: 0, o: 500, p: "ring", h: SWARM_HP });
  return twistWaves(events, twist).sort((a, b) => a.t - b.t || a.m - b.m);
}

/** A keyed run (keys.ts): the key's level and the week's twists (the first one shown, the second from key 7). */
export interface KeyRun { level: number; twists: TwistId[] }

/** How a run differs from the stage's own: a new player's very first fight (firstFight.ts: the named foe sooner and with
 * less Health), a keyed run (always Heroic, with the week's twists in place of the seed's), or an event's set twist and
 * level (1.3's winter event). */
export interface StageRunOpts { quick?: boolean; key?: KeyRun; twist?: TwistId; level?: number;
  /** Scale it as this zone's, whatever zone it is in (the launch event's headliners, met at any level), and the boss's own
   * and the monsters' Health and damage as a share (percent). */
  zoneIndex?: number; bossHp?: number; bossDmg?: number; foeHp?: number; foeDmg?: number;
  /** The phone's crowd setting in percent (blitz.ts CROWD; 100 unless set). */
  thin?: number;
  /** The class powers on or off whatever the day (the balance scripts and tests). */
  powers?: boolean }

/** A run of a stage for a hero. */
export function stageRun(hero: HeroId, h: HeroSave, stageId: string, seed: number, heroic = false, account?: Pick<Account, "hall" | "renown" | "heat">, opts: StageRunOpts = {}): RunState {
  ensureCampaignContent();
  const found = stageById(stageId);
  if (!found) throw new Error("No such stage.");
  const { zone, stage } = found;
  const key = opts.key;
  if (key) heroic = true;
  const twist = key ? key.twists[0] : opts.twist ?? stageTwist(stage, seed), shrines = stageShrines(stage, seed);
  const second = key?.twists[1];
  // the first fight keeps the stage's difficulty (stageMods reads the stage itself) and only moves the foe and the end sooner
  const paced = opts.quick && !heroic ? quickStage(stage) : stage;
  const mods0 = stageMods(hero, h, stage, heroic, twist,
    { ...(opts.level !== undefined ? { levelAt: opts.level } : {}), ...(opts.zoneIndex !== undefined ? { zoneIndex: opts.zoneIndex } : {}), ...(opts.powers !== undefined ? { powers: opts.powers } : {}) });
  let base = paced === stage ? mods0 : { ...mods0, bossAt: paced.bossAt * STEPS_PER_SECOND, endAt: paced.length * STEPS_PER_SECOND, bossHp: Math.round((mods0.bossHp * FIRST_FIGHT.bossHp) / 100) };
  for (const k of ["bossHp", "bossDmg", "foeHp", "foeDmg"] as const) { const share = opts[k]; if (share !== undefined) base = { ...base, [k]: Math.round((base[k] * share) / 100) }; }
  if (key) base = keyMods(base, key.level, second, heroDef(hero)!.hp + base.hp);
  const heat = account?.heat ?? {};
  // the one-minute fight (blitz.ts): the crowd from the first second, cards on the go, the PULL. An ambush moves the foe.
  const zoneAt = opts.zoneIndex ?? ZONES.indexOf(zone), step = Number(stage.id.split("-")[1]);
  const shown = { ...paced, bossAt: paced.kind === "hold" ? paced.bossAt : Math.round(base.bossAt / STEPS_PER_SECOND) };
  // a minute is short against monsters this tough: Hulking Foes takes back some of its Health (scripts/trash-pull-blitz-sim.ts)
  if (twist === "hulking" || second === "hulking") base = { ...base, foeHp: Math.round(base.foeHp * 0.8), bossHp: Math.round(base.bossHp * 0.9) };
  base = { ...tuneBlitz(base, stage.kind, zoneAt, step),
    blitz: blitzMods(zone, shown, { heroic, twists: [twist, second], crowd: 100 + 15 * pactRank(heat, "hordes"), ...(opts.thin !== undefined ? { thin: opts.thin } : {}), ...(base.powers ? { powers: true } : {}) }) };
  let waves = blitzWaves(zone, shown, lootRng(seed ^ 0x5a17), twist);
  if (second) waves = twistWaves(waves, second);
  const run = createStageRun(seed, hero, {
    arena: stage.arena, boss: stage.boss ?? zone.stages.find((s) => s.boss)!.boss!, waves: heatWaves(waves, heat), layout: layoutFor(zone, stage),
    mods: { ...(account ? withAccount(base, heroDef(hero)!.hp, account.hall, account.renown, heat) : base), ...(shrines.length ? { shrines } : {}) }
  });
  const p = heroPower(hero, h);
  run.rerollsLeft += p.rerolls + (account ? hallBonus(account.hall).reroll : 0);
  if (p.opening && run.weapons[0]) run.weapons[0].level = 2;
  return run;
}

// ---- the result ----

export interface StageResult { won: boolean; stars: number; timeLeft: number }

/** Won: the boss fell (hunt, elite, zone, dungeon) or the hero lived to the end (hold). Stars: 1 won, 2 with half Health or
 * more left, 3 also with the boss down before the minute is up (a co-op or older run: within 60 s of coming; a hold: with
 * three quarters of Health left). */
export function judge(run: RunState, stage: StageDef): StageResult {
  const won = stage.kind === "hold" ? run.alive && run.phase === "done" : run.bossDown && run.alive;
  if (!won) return { won: false, stars: 0, timeLeft: 0 };
  const half = run.hp * 2 >= run.maxHp;
  const quick = stage.kind === "hold" ? run.hp * 4 >= run.maxHp * 3 : run.mods?.blitz ? run.bossTick <= run.mods.blitz.fuse : run.bossTick - (run.mods?.bossAt ?? stage.bossAt * STEPS_PER_SECOND) <= 60 * STEPS_PER_SECOND;
  return { won: true, stars: 1 + (half ? 1 : 0) + (half && quick ? 1 : 0), timeLeft: Math.max(0, stage.length * STEPS_PER_SECOND - run.tick) };
}

/** Dungeon and raid drops without an epic before the next one is sure to be. */
export const DRY_EPIC = 8;
/** Chance a rare or better drop from a zone's elite, great foe or dungeon is a piece of the zone's set. */
const SET_CHANCE = 0.35;
/** Chance a won zone, dungeon or raid boss leaves its own item (once you own it, much less). */
const UNIQUE_CHANCE: Partial<Record<StageKind, number>> = { zone: 0.12, dungeon: 0.18, raid: 0.25 };

/** Every item the save holds (bag and every hero's gear). */
const allItems = (save: CampaignSave): Item[] => [...save.bag, ...Object.values(save.heroes).flatMap((x) => Object.values(x?.gear ?? {}) as Item[])];

/** Which slot a drop fills, and whether it is a set piece or the boss's own item. Smart loot: half the drops go to the slot the
 *  hero is weakest in (empty, or the lowest item level), and set pieces fill the set's missing slots first. */
export function pickLoot(save: CampaignSave, h: HeroSave, stage: StageDef, zoneIndex: number, quality: Quality, rng: () => number): { slot: Slot; set?: number; unique?: string } {
  const owned = allItems(save);
  const chance = UNIQUE_CHANCE[stage.kind];
  if (quality === 4 && stage.boss && chance) {
    const have = owned.some((it) => it.unique === stage.boss);
    if (rng() < (have ? chance / 4 : chance)) return { slot: rng() < 0.5 ? "weapon" : "trinket", unique: stage.boss };
  }
  if (quality >= 3 && zoneIndex >= 0 && SETS[zoneIndex] && (stage.kind === "elite" || stage.kind === "zone" || stage.kind === "dungeon") && rng() < SET_CHANCE) {
    const worn = SET_SLOTS.filter((s) => h.gear[s]?.set === zoneIndex);
    const missing = SET_SLOTS.filter((s) => !worn.includes(s));
    const from = missing.length ? missing : SET_SLOTS;
    return { slot: from[Math.floor(rng() * from.length)]!, set: zoneIndex };
  }
  if (rng() < 0.5) {
    let worst: Slot = SLOTS[0]!, low = Infinity;
    for (const s of SLOTS) { const it = h.gear[s]; const v = it ? effectiveIlvl(it) + it.quality * 2 : -1; if (v < low || (v === low && rng() < 0.5)) { low = v; worst = s; } }
    return { slot: worst };
  }
  return { slot: SLOTS[Math.floor(rng() * SLOTS.length)]! };
}

export interface Reward { xp: number; gold: number; items: Item[]; levels: number; firstClear: boolean; bagFull: boolean }

const KIND_XP: Record<StageKind, number> = { hunt: 1, hold: 1, elite: 1.15, zone: 1.3, dungeon: 1.6, raid: 2.2 };
/** Loot quality chances by stage kind (grey, white, green, blue, purple, in percent). */
const QUALITY_ODDS: Record<StageKind, number[]> = {
  hunt: [20, 30, 42, 7.5, 0.5], hold: [20, 30, 42, 7.5, 0.5], elite: [5, 20, 55, 18, 2], zone: [0, 0, 55, 40, 5], dungeon: [0, 0, 0, 82, 18], raid: [0, 0, 0, 45, 55]
};

/** Experience, gold and loot for a finished stage; applied to the save (stars, level, bag). */
export function reward(save: CampaignSave, hero: HeroId, stageId: string, run: RunState, result: StageResult, heroic = false, key = 0): Reward {
  const found = stageById(stageId)!;
  const { zone, stage } = found;
  const h = heroSave(save, hero);
  const p = heroPower(hero, h);
  const stars = heroic ? h.heroic : h.stars;
  const firstClear = result.won && !stars[stage.id];
  const level = heroic ? HEROIC_LEVEL : stage.level;
  // experience: most of a level for a first clear on level, a quarter on a repeat, a tenth on a loss; little when outlevelled
  const grey = h.level - level >= 6 ? 0.2 : h.level - level >= 3 ? 0.6 : 1;
  // a first clear of every stage of a zone is worth about the zone's span of levels (the rest comes from repeats and kills)
  const span = (zone.levels[1] - zone.levels[0]) / zone.stages.length;
  const base = xpToLevel(Math.max(1, Math.min(MAX_HERO_LEVEL - 1, level))) * span * 0.6 * KIND_XP[stage.kind];
  const share = !result.won ? 0.08 : firstClear ? 1 : 0.25;
  const tw = twistReward(run.mods?.twist);
  const xp = Math.round(tw.xp * base * share * grey * (1 + p.xp / 100) * (1 + 0.1 * (result.stars - 1)) + (paidKills(run) * xpToLevel(level) * span) / 2500);
  // gold: copper from every kill, more from elites and the boss
  const gold = Math.round(((paidKills(run) * (1 + level * 0.6)) + run.elites * level * 30 + (result.won ? level * level * 4 * KIND_XP[stage.kind] : 0)) * (1 + p.gold / 100) * (heroic ? 1.5 : 1) * tw.gold * (key ? keyGoldMult(key) : 1));
  const items: Item[] = [];
  let bagFull = false;
  if (result.won) {
    const rng = lootRng((run.seed ^ (run.tick * 2654435761)) >>> 0);
    const drops = stage.kind === "raid" ? 3 : stage.kind === "dungeon" ? 2 : firstClear || stage.kind !== "hunt" && stage.kind !== "hold" ? 1 : rng() < 0.45 ? 1 : 0;
    const zoneIndex = ZONES.indexOf(zone);
    for (let i = 0; i < drops; i++) {
      const odds = QUALITY_ODDS[stage.kind].slice();
      // luck and heroic move chances from the low qualities to the high ones
      // a keyed run (keys.ts) moves them further, by its level; item levels stay Heroic's
      const shift = p.luck + (heroic ? 25 : 0) + (result.stars - 1) * 3 + (key ? keyLootShift(key) : 0);
      for (let q = 0; q < 4 && shift > 0; q++) { const moved = Math.min(odds[q]!, (odds[q]! * shift) / 100); odds[q]! -= moved; odds[q + 1]! += moved; }
      let roll = rng() * 100, quality: Quality = 0;
      for (let q = 0; q < 5; q++) { roll -= odds[q]!; if (roll <= 0) { quality = q as Quality; break; } quality = q as Quality; }
      // bad-luck protection: a dungeon or raid drop is an epic after DRY_EPIC drops without one
      if (stage.kind === "dungeon" || stage.kind === "raid") {
        if (quality < 4 && (save.dry ?? 0) >= DRY_EPIC) quality = 4;
        save.dry = quality === 4 ? 0 : (save.dry ?? 0) + 1;
      }
      const pick = pickLoot(save, h, stage, zoneIndex, quality, rng);
      const ilvl = level + [-3, -1, 0, 2, 4][quality]! + (heroic ? 8 : 0) + (stage.kind === "dungeon" ? 2 : stage.kind === "raid" ? 6 : 0) + (pick.unique ? 2 : 0);
      // a hero's very first win always brings something green, and better than what is worn
      const firstWin = h.wins === 0 && i === 0 && !heroic;
      let item = makeItem(pick.slot, firstWin ? (Math.max(2, quality) as Quality) : quality, ilvl, zoneIndex, rng);
      const worn = h.gear[pick.slot] ? itemScore(h.gear[pick.slot]!) : 0;
      for (let up = 1; firstWin && itemScore(item) <= worn && up <= 12; up++) item = makeItem(pick.slot, item.quality, Math.max(1, ilvl) + up, zoneIndex, rng);
      if (pick.set !== undefined) item.set = pick.set;
      if (pick.unique) item.unique = pick.unique;
      if (save.bag.length >= BAG_SIZE) { bagFull = true; save.gold += sellPrice(item); } else save.bag.push(item);
      items.push(item);
    }
  }
  // apply
  if (result.won) { stars[stage.id] = Math.max(stars[stage.id] ?? 0, result.stars); h.wins++; } else h.losses++;
  const levels = gainXp(h, xp);
  save.gold += gold;
  save.hero = hero;
  return { xp, gold, items, levels, firstClear, bagFull };
}

// ---- gear changes ----

/** Wear an item from the bag (what was worn goes to the bag). */
export function equip(save: CampaignSave, hero: HeroId, uid: number): void {
  const i = save.bag.findIndex((it) => it.uid === uid);
  if (i < 0) return;
  const h = heroSave(save, hero);
  const item = save.bag[i]!;
  const old = h.gear[item.slot];
  save.bag.splice(i, 1);
  if (old) save.bag.push(old);
  h.gear[item.slot] = item;
}

/** Sell an item from the bag to the vendor. */
export function sell(save: CampaignSave, uid: number): number {
  const i = save.bag.findIndex((it) => it.uid === uid);
  if (i < 0) return 0;
  const price = sellPrice(save.bag[i]!);
  save.bag.splice(i, 1);
  save.gold += price;
  return price;
}
/** Sell every grey item in the bag; returns the copper gained. */
export function sellGreys(save: CampaignSave): number {
  let n = 0;
  for (const it of save.bag.filter((x) => x.quality === 0)) n += sell(save, it.uid);
  return n;
}
/** The blacksmith improves a worn or carried item by one item level, for gold. False when it cannot. */
export function forge(save: CampaignSave, hero: HeroId, uid: number): boolean {
  const h = heroSave(save, hero);
  const item = save.bag.find((it) => it.uid === uid) ?? Object.values(h.gear).find((it) => it?.uid === uid);
  if (!item || (item.forged ?? 0) >= MAX_FORGE) return false;
  const price = forgePrice(item);
  if (save.gold < price) return false;
  save.gold -= price;
  item.forged = (item.forged ?? 0) + 1;
  return true;
}
/** Spend one talent point. */
export function learn(save: CampaignSave, hero: HeroId, talentId: string): boolean {
  const h = heroSave(save, hero);
  if (!canLearn(hero, h.level, h.talents, talentId)) return false;
  h.talents[talentId] = (h.talents[talentId] ?? 0) + 1;
  return true;
}
/** Take every talent point back, for gold. */
export function resetTalents(save: CampaignSave, hero: HeroId): boolean {
  const h = heroSave(save, hero);
  const price = resetPrice(h.level);
  if (!Object.keys(h.talents).length || save.gold < price) return false;
  save.gold -= price;
  h.talents = {};
  return true;
}
