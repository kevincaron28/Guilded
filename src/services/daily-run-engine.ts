// Daily Dungeon Run engine, version 4 (the one-minute crypt rush; version 3's six-minute crypt still replays): a survivors-like (docs/plans/DAILY_DUNGEON_RUN.md sections 1 to 5).
// Pure and deterministic: a fixed step of 1/30 s, integers only (positions in 1/16 units, directions from a 64-entry sine table,
// distances compared squared, square roots by integer Newton), the random numbers (mulberry32) live in the run state, and nothing
// reads a clock, Math.random or a float function. A run is fully described by { seed, hero, moves, picks, rerolls }.
// This file has no imports on purpose: mobile/src/play/engine.ts is a byte-identical copy made by `npm run daily-run:sync`
// (tests/daily-run-engine.test.ts checks it); edit only this file, then sync.
// Raise ENGINE_VERSION whenever a change can alter the result of the same log.

export const ENGINE_VERSION = 4;
/** Engine 3's six-minute crypt: its logs ("3.…") still replay unchanged, so phones not yet updated keep their own board. */
export const LEGACY_ENGINE = 3;
/** Every crypt version the bot scores. */
export const ENGINE_VERSIONS: readonly number[] = [LEGACY_ENGINE, ENGINE_VERSION];
/** A Dungeon day starts at 10:00 UTC (5:00 in Montréal in winter), so a morning and that evening's raid are the same day. */
export const DAY_START_UTC_HOUR = 10;
export const STEPS_PER_SECOND = 30;
/** Sub-units per arena unit: every position and speed in the state is in 1/16 units. */
export const SUB = 16;
export const ARENA_UNITS = 1600;
export const ARENA = ARENA_UNITS * SUB;
export const BOSS_AT = 240 * STEPS_PER_SECOND;
export const ENRAGE_AT = 300 * STEPS_PER_SECOND;
export const END_AT = 360 * STEPS_PER_SECOND;
export const MAX_MONSTERS = 180;
export const MAX_SHOTS = 150;
export const MAX_SHARDS = 120;
export const MAX_HAZARDS = 120;
export const MAX_SLOTS = 4;
export const MAX_LEVEL = 5;
/** A log is refused above this size (the bot's POST limit). */
export const MAX_LOG_BYTES = 64 * 1024;
/** Engine 4, the crypt rush: the Crypt Lord wakes at 0:38, the frenzy (double points, enraged monsters) starts at 0:50, the crypt shuts at 1:00. */
export const RUSH_BOSS_AT = 38 * STEPS_PER_SECOND;
export const RUSH_FRENZY_AT = 50 * STEPS_PER_SECOND;
export const RUSH_END_AT = 60 * STEPS_PER_SECOND;
/** A kill within this many steps of the last one keeps the combo going. */
export const COMBO_STEPS = 2 * STEPS_PER_SECOND;

/** sin(i * 2pi / 64) * 1024. Index 0 points east, 16 south (y grows downwards), 32 west, 48 north. */
export const SIN: readonly number[] = [
  0, 100, 200, 297, 392, 483, 569, 650, 724, 792, 851, 903, 946, 980, 1004, 1019, 1024, 1019, 1004, 980, 946, 903, 851, 792, 724, 650,
  569, 483, 392, 297, 200, 100, 0, -100, -200, -297, -392, -483, -569, -650, -724, -792, -851, -903, -946, -980, -1004, -1019, -1024,
  -1019, -1004, -980, -946, -903, -851, -792, -724, -650, -569, -483, -392, -297, -200, -100
];
export const COS = (i: number): number => SIN[(i + 16) & 63]!;
export const SINE = (i: number): number => SIN[i & 63]!;

export type Lang = "en" | "fr";
export type Text = { en: string; fr: string };
const t = (en: string, fr: string): Text => ({ en, fr });

// ---- integer helpers (no Math.*) ----

/** a / b rounded toward zero, exact for safe integers. */
export const idiv = (a: number, b: number): number => (a - (a % b)) / b;
const imin = (a: number, b: number): number => (a < b ? a : b);
const imax = (a: number, b: number): number => (a > b ? a : b);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Largest integer whose square is at most n. */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x < n) x *= 2;
  for (;;) {
    const y = idiv(x + idiv(n, x), 2);
    if (y >= x) break;
    x = y;
  }
  while (x * x > n) x--;
  return x;
}
/** The 64-step direction closest to (dx, dy), by the largest dot product. */
export function dirOf(dx: number, dy: number): number {
  let best = 0, top = -1;
  if (dx === 0 && dy === 0) return 0;
  for (let i = 0; i < 64; i++) {
    const dot = dx * COS(i) + dy * SINE(i);
    if (dot > top) { top = dot; best = i; }
  }
  return best;
}

// ---- days and seeds ----

/** The Dungeon day of a moment: the UTC date of (now - 10 h), "YYYY-MM-DD". */
export function dayKey(now: Date): string {
  return new Date(now.getTime() - DAY_START_UTC_HOUR * 3_600_000).toISOString().slice(0, 10);
}
/** When the next Dungeon day starts, in milliseconds since 1970. */
export function nextDayAt(day: string): number {
  return Date.parse(`${day}T${String(DAY_START_UTC_HOUR).padStart(2, "0")}:00:00Z`) + 86_400_000;
}
/** The day before a "YYYY-MM-DD" day. */
export function previousDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash >>> 0;
}
/** The same seed for every guild on a day. */
export const dailySeed = (day: string): number => fnv1a32(`guilded-daily-run:${day}`);

// ---- random numbers (mulberry32) ----

interface Rng { s: number }
function next(rng: Rng): number {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let x = rng.s;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return (x ^ (x >>> 14)) >>> 0;
}
const below = (rng: Rng, n: number): number => next(rng) % n;
/** A stream derived from the day's seed: "map", "wave", "offer", "chest" and "fx" never share numbers. */
const stream = (seed: number, salt: number, a = 0, b = 0): Rng =>
  ({ s: (seed ^ Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(a + 1, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35)) >>> 0 });
const MAP = 1, WAVE = 2, OFFER = 3, CHEST = 4, FX = 5, GOAL = 6, SHRINE = 7, FEAT = 8, OMEN = 9;

// ---- content ----

export type HeroId = "warrior" | "paladin" | "hunter" | "rogue" | "priest" | "shaman" | "mage" | "warlock" | "druid";
export type Role = "tank" | "healer" | "damage";
export type WeaponId = "cleave" | "ember_bolt" | "knives" | "frost_orbit" | "lantern" | "chain_spark" | "bone_spear" | "caltrops"
  // Trash Pull 1.3's arsenal (RunMods.arsenal, never the daily crypt)
  | "rime_glaive" | "frost_nova" | "storm_totem" | "hunting_spirits";
export type PassiveId = "whetstone" | "hourglass" | "swift_boots" | "heart_charm" | "iron_skin" | "lodestone" | "grave_dust" | "lucky_coin"
  // Trash Pull 1.3's arsenal relics
  | "frost_sigil" | "spirit_bell";
export type BossId = "ember_abbot" | "mother_ysolde" | "drowned_warden" | "old_grimjaw" | "countess_vael" | (string & { readonly campaign?: true });

/**
 * A hero class (engine 3: nine, so a member plays their own character's class). `regen` is Health regained per minute;
 * `role` and `color` are for the screens only (the role icon and the class colour).
 */
export interface HeroDef { id: HeroId; name: Text; role: Role; color: string; hp: number; speed: number; weapon: WeaponId;
  /** A second starting weapon (the Hunter's traps). */
  weapon2?: WeaponId; armour: number; haste: number; crit: number; regen: number;
  /** Extra damage (percent) with the class's own starting weapon, its signature. */
  sig: number; gift: Text }
export interface WeaponDef { id: WeaponId; name: Text; awakened: Text; pair: PassiveId; text: Text }
export interface PassiveDef { id: PassiveId; name: Text; text: Text }
export interface MonsterDef {
  id: string; name: Text; tier: 0 | 1 | 2 | 3 | 4; hp: number; speed: number; dmg: number; radius: number; xp: number;
  /** Bone Archers and the Mire Hag stop at this distance (units) and shoot. */
  range?: number; shot?: number;
  /** Steps between two aims: a high value makes a charger that overshoots. */
  aim?: number;
  /** Campaign only (Trash Pull's zones): never drawn into the daily crypt. */
  zone?: boolean;
  /** What a ranged campaign monster shoots (default: arrow, or a hex for an elite). */
  bolt?: HazardKind;
  /** Campaign monsters only (never the daily crypt): slam (a marked blow around itself), charge (winds up, then rushes),
   * fan (three bolts at once) or burst (blows up a moment after it falls). */
  skill?: "slam" | "charge" | "fan" | "burst";
}
export type AttackId = "fire_ring" | "imps" | "webs" | "spiderlings" | "tide" | "whirlpool" | "leap" | "bog" | "dash" | "bats"
  // campaign bosses only: their adds, a slow ring of their own shot, marked blasts around you, a cross of their shot
  | "summon" | "nova" | "barrage" | "spikes"
  // raid bosses only: one huge marked blast at a hero, and a marked blast under every hero at once (spread out!)
  | "meteor" | "spread"
  // campaign and raid bosses (engine 3.1): ward crystals that shield the boss, a breath everywhere but one safe circle, a
  // marked circle a hero must stand in when it lands (or everyone is hurt)
  | "shield" | "safe" | "soak"
  // raid bosses only (Trash Pull 1.4, The Sunken Court): a ring of water closing in on the boss with one marked gap to slip
  // out through, and a marked line of blasts from the boss to a hero that lands a moment later
  | "undertow" | "rift";
export interface BossDef { id: BossId; name: Text; hp: number; speed: number; dmg: number; radius: number; attacks: [AttackId, AttackId];
  /** Campaign only: never the daily crypt's boss. */
  zone?: boolean;
  /** The monster a "summon" brings (MONSTERS id) and the shot of "nova" and "spikes". */
  adds?: string; shot?: HazardKind;
  /** Raid bosses: up to three attacks for each third of their Health (above 2/3, above 1/3, the last third), in turn. */
  phases?: AttackId[][] }

export const HEROES: HeroDef[] = [
  { id: "warrior", name: t("Warrior", "Guerrier"), role: "tank", color: "#c69b6d", hp: 140, speed: 100, weapon: "cleave", armour: 2, haste: 0, crit: 0, regen: 0, sig: 0, gift: t("2 armour: each hit costs 2 less", "2 d'armure : chaque coup coûte 2 de moins") },
  { id: "paladin", name: t("Paladin", "Paladin"), role: "tank", color: "#f48cba", hp: 140, speed: 96, weapon: "lantern", armour: 1, haste: 0, crit: 0, regen: 6, sig: 400, gift: t("1 armour and a slow holy heal", "1 d'armure et un lent soin sacré") },
  { id: "hunter", name: t("Hunter", "Chasseur"), role: "damage", color: "#aad372", hp: 130, speed: 110, weapon: "bone_spear", weapon2: "caltrops", armour: 1, haste: 35, crit: 5, regen: 0, sig: 150, gift: t("Starts with traps too; shots 35% faster", "Commence aussi avec des pièges ; tirs 35 % plus rapides") },
  { id: "rogue", name: t("Rogue", "Voleur"), role: "damage", color: "#fff468", hp: 115, speed: 115, weapon: "knives", armour: 0, haste: 0, crit: 10, regen: 0, sig: 0, gift: t("10% chance to hit twice", "10 % de chances de frapper deux fois") },
  { id: "priest", name: t("Priest", "Prêtre"), role: "healer", color: "#ffffff", hp: 110, speed: 102, weapon: "frost_orbit", armour: 0, haste: 5, crit: 0, regen: 12, sig: 300, gift: t("Heals 12 Health a minute", "Rend 12 de Santé par minute") },
  { id: "shaman", name: t("Shaman", "Chaman"), role: "healer", color: "#0070dd", hp: 115, speed: 102, weapon: "chain_spark", armour: 1, haste: 0, crit: 0, regen: 6, sig: 120, gift: t("1 armour and a slow heal", "1 d'armure et un lent soin") },
  { id: "mage", name: t("Mage", "Mage"), role: "damage", color: "#3fc7eb", hp: 100, speed: 105, weapon: "ember_bolt", armour: 0, haste: 10, crit: 0, regen: 0, sig: 0, gift: t("Spells come 10% faster", "Les sorts reviennent 10 % plus vite") },
  { id: "warlock", name: t("Warlock", "Démoniste"), role: "damage", color: "#8788ee", hp: 135, speed: 100, weapon: "caltrops", armour: 0, haste: 20, crit: 0, regen: 10, sig: 360, gift: t("Curses 20% faster, drains Health back", "Malédictions 20 % plus rapides, draine de la Santé") },
  { id: "druid", name: t("Druid", "Druide"), role: "healer", color: "#ff7c0a", hp: 120, speed: 108, weapon: "frost_orbit", armour: 1, haste: 0, crit: 0, regen: 8, sig: 260, gift: t("1 armour and a regrowth heal", "1 d'armure et un soin de récupération") }
];

export const WEAPONS: WeaponDef[] = [
  { id: "cleave", name: t("Cleave", "Fendoir"), awakened: t("Reaper's Crescent", "Croissant du faucheur"), pair: "whetstone", text: t("A wide arc in front", "Un large arc devant soi") },
  { id: "ember_bolt", name: t("Ember Bolt", "Trait de braise"), awakened: t("Phoenix Volley", "Salve du phénix"), pair: "hourglass", text: t("A bolt at the nearest monster", "Un trait vers le monstre le plus proche") },
  { id: "knives", name: t("Throwing Knives", "Couteaux de lancer"), awakened: t("Storm of Steel", "Tempête d'acier"), pair: "swift_boots", text: t("Knives where you move, they pierce", "Des couteaux là où tu vas, qui transpercent") },
  { id: "frost_orbit", name: t("Frost Orbit", "Orbite de givre"), awakened: t("Winter's Crown", "Couronne d'hiver"), pair: "heart_charm", text: t("Ice shards circle you", "Des éclats de glace tournent autour de toi") },
  { id: "lantern", name: t("Lantern of Dawn", "Lanterne de l'aube"), awakened: t("Sun Shrine", "Autel du soleil"), pair: "iron_skin", text: t("Burns the monsters close by", "Brûle les monstres proches") },
  { id: "chain_spark", name: t("Chain Spark", "Étincelle en chaîne"), awakened: t("Thunder Choir", "Chœur du tonnerre"), pair: "lodestone", text: t("Lightning that jumps between monsters", "Un éclair qui saute d'un monstre à l'autre") },
  { id: "bone_spear", name: t("Bone Spear", "Lance d'os"), awakened: t("Ossuary Lance", "Lance de l'ossuaire"), pair: "grave_dust", text: t("A slow spear that pierces everything", "Une lance lente qui transperce tout") },
  { id: "caltrops", name: t("Caltrops", "Chausse-trappes"), awakened: t("Iron Garden", "Jardin de fer"), pair: "lucky_coin", text: t("Spikes left behind you", "Des pointes laissées derrière toi") }
];

export const PASSIVES: PassiveDef[] = [
  { id: "whetstone", name: t("Whetstone", "Pierre à aiguiser"), text: t("+15% damage", "+15 % de dégâts") },
  { id: "hourglass", name: t("Hourglass", "Sablier"), text: t("-10% cooldown", "-10 % de temps de recharge") },
  { id: "swift_boots", name: t("Swift Boots", "Bottes véloces"), text: t("+10% speed", "+10 % de vitesse") },
  { id: "heart_charm", name: t("Heart Charm", "Charme du cœur"), text: t("+20 max Health, slow regeneration", "+20 de Santé max, régénération lente") },
  { id: "iron_skin", name: t("Iron Skin", "Peau de fer"), text: t("+1 armour", "+1 d'armure") },
  { id: "lodestone", name: t("Lodestone", "Magnétite"), text: t("+25% pickup range", "+25 % de portée de ramassage") },
  { id: "grave_dust", name: t("Grave Dust", "Poussière de tombe"), text: t("+15% area", "+15 % de zone") },
  { id: "lucky_coin", name: t("Lucky Coin", "Pièce porte-bonheur"), text: t("+4% chance to hit twice", "+4 % de chances de frapper deux fois") }
];

/**
 * Trash Pull 1.3's arsenal (Season of Frost): four weapons and two relics offered only in runs whose mods turn on `arsenal`
 * (campaign stages, dungeons, raids, co-op, Endless Horde, the Frost Crypt), never in the daily crypt, whose pool, order and
 * draws stay exactly the lists above. They sit after the crypt's eight weapons in ALL_WEAPONS, so no crypt weapon's index moves.
 */
export const ARSENAL_WEAPONS: WeaponDef[] = [
  { id: "rime_glaive", name: t("Rime Glaive", "Glaive de givre"), awakened: t("Frozen Eclipse", "Éclipse gelée"), pair: "spirit_bell", text: t("Flies out and comes back, cutting both ways", "Part et revient, tranchant à l'aller comme au retour") },
  { id: "frost_nova", name: t("Frost Nova", "Nova de givre"), awakened: t("Absolute Zero", "Zéro absolu"), pair: "frost_sigil", text: t("A burst of frost that slows all close by", "Une explosion de givre qui ralentit tout autour") },
  { id: "storm_totem", name: t("Storm Totem", "Totem d'orage"), awakened: t("Thunderhead Spire", "Flèche du tonnerre"), pair: "hourglass", text: t("Plant a totem that zaps nearby monsters", "Plante un totem qui foudroie les monstres proches") },
  { id: "hunting_spirits", name: t("Hunting Spirits", "Esprits chasseurs"), awakened: t("The Wild Hunt", "La Chasse sauvage"), pair: "whetstone", text: t("Spirits that chase the nearest monster", "Des esprits qui pourchassent le monstre le plus proche") }
];
export const ARSENAL_PASSIVES: PassiveDef[] = [
  { id: "frost_sigil", name: t("Rime Sigil", "Sceau de givre"), text: t("+12% damage to slowed monsters", "+12 % de dégâts aux monstres ralentis") },
  { id: "spirit_bell", name: t("Spirit Bell", "Cloche des esprits"), text: t("+15% duration: missiles fly farther, totems and traps last longer", "+15 % de durée : les projectiles vont plus loin, totems et pièges durent plus") }
];
/** Every weapon by index (shots, damage dealt): the crypt's eight first, then the arsenal's. */
export const ALL_WEAPONS: WeaponDef[] = [...WEAPONS, ...ARSENAL_WEAPONS];
export const ALL_PASSIVES: PassiveDef[] = [...PASSIVES, ...ARSENAL_PASSIVES];

export const MONSTERS: MonsterDef[] = [
  { id: "crypt_rat", name: t("Crypt Rat", "Rat de crypte"), tier: 1, hp: 10, speed: 70, dmg: 4, radius: 10, xp: 1 },
  { id: "cinder_imp", name: t("Cinder Imp", "Diablotin de cendre"), tier: 1, hp: 14, speed: 85, dmg: 5, radius: 10, xp: 1 },
  { id: "bog_lurker", name: t("Bog Lurker", "Rôdeur des tourbières"), tier: 1, hp: 26, speed: 50, dmg: 6, radius: 14, xp: 1 },
  { id: "bone_archer", name: t("Bone Archer", "Archer d'os"), tier: 2, hp: 22, speed: 60, dmg: 5, radius: 11, xp: 3, range: 260, shot: 4 },
  { id: "grave_hound", name: t("Grave Hound", "Molosse des tombes"), tier: 2, hp: 28, speed: 125, dmg: 6, radius: 12, xp: 3, aim: 30 },
  { id: "ash_cultist", name: t("Ash Cultist", "Cultiste de cendre"), tier: 2, hp: 36, speed: 70, dmg: 8, radius: 12, xp: 3 },
  { id: "rust_golem", name: t("Rust Golem", "Golem de rouille"), tier: 3, hp: 70, speed: 45, dmg: 10, radius: 20, xp: 5 },
  { id: "storm_harpy", name: t("Storm Harpy", "Harpie de l'orage"), tier: 3, hp: 26, speed: 135, dmg: 7, radius: 12, xp: 4, aim: 12 },
  { id: "barrow_knight", name: t("Barrow Knight", "Chevalier des tertres"), tier: 3, hp: 48, speed: 75, dmg: 8, radius: 15, xp: 5 },
  { id: "ogre_brute", name: t("Ogre Brute", "Ogre brutal"), tier: 4, hp: 500, speed: 50, dmg: 15, radius: 28, xp: 25 },
  { id: "mire_hag", name: t("Mire Hag", "Sorcière du marais"), tier: 4, hp: 450, speed: 55, dmg: 12, radius: 24, xp: 25, range: 300, shot: 9 },
  { id: "spiderling", name: t("Spiderling", "Araignée"), tier: 0, hp: 8, speed: 110, dmg: 4, radius: 8, xp: 1 },
  { id: "bat", name: t("Bat", "Chauve-souris"), tier: 0, hp: 8, speed: 120, dmg: 4, radius: 8, xp: 1, aim: 10 }
];

export const BOSSES: BossDef[] = [
  { id: "ember_abbot", name: t("The Ember Abbot", "L'Abbé des braises"), hp: 2600, speed: 55, dmg: 24, radius: 40, attacks: ["fire_ring", "imps"] },
  { id: "mother_ysolde", name: t("Mother Ysolde of the Webs", "Mère Ysolde des toiles"), hp: 2500, speed: 60, dmg: 22, radius: 40, attacks: ["webs", "spiderlings"] },
  { id: "drowned_warden", name: t("The Drowned Warden", "Le Gardien noyé"), hp: 2700, speed: 50, dmg: 26, radius: 42, attacks: ["tide", "whirlpool"] },
  { id: "old_grimjaw", name: t("Old Grimjaw the Bog King", "Vieux Grimjaw, roi des tourbières"), hp: 2800, speed: 50, dmg: 28, radius: 44, attacks: ["leap", "bog"] },
  { id: "countess_vael", name: t("Countess Vael of the Iron Crypt", "Comtesse Vael de la crypte de fer"), hp: 2400, speed: 65, dmg: 22, radius: 38, attacks: ["dash", "bats"] }
];

export const ARENAS: { id: string; name: Text; zone?: boolean }[] = [
  { id: "crypt", name: t("The Sunken Crypt", "La crypte engloutie") },
  { id: "ossuary", name: t("The Ossuary Halls", "Les salles de l'ossuaire") },
  { id: "flooded", name: t("The Flooded Vault", "Le caveau inondé") }
];

/** The daily crypt draws only from these (campaign arenas and bosses are appended to the lists above). */
const DAILY_ARENAS = ARENAS.filter((a) => !a.zone);
const DAILY_BOSSES = BOSSES.filter((b) => !b.zone);

const WEAPON_INDEX = new Map(ALL_WEAPONS.map((w, i) => [w.id, i]));
const MONSTER_INDEX = new Map(MONSTERS.map((m, i) => [m.id, i]));
export const heroDef = (id: string): HeroDef | undefined => HEROES.find((hero) => hero.id === id);
export const weaponDef = (id: string): WeaponDef | undefined => ALL_WEAPONS.find((weapon) => weapon.id === id);
export const passiveDef = (id: string): PassiveDef | undefined => ALL_PASSIVES.find((passive) => passive.id === id);

/** One weapon's numbers at a level (1-5), or awakened. Distances in units, times in steps. */
export interface WeaponStats { dmg: number; cd: number; count: number; area: number; pierce: number; speed: number; life: number }
const L = (values: number[], level: number): number => values[level - 1]!;
export function weaponStats(id: WeaponId, level: number, awake: boolean): WeaponStats {
  switch (id) {
    case "cleave": return awake ? { dmg: 40, cd: 30, count: 1, area: 140, pierce: 0, speed: 0, life: 0 }
      : { dmg: L([20, 25, 30, 36, 44], level), cd: L([30, 29, 28, 26, 24], level), count: 1, area: L([110, 115, 120, 130, 140], level), pierce: 0, speed: 0, life: 0 };
    case "ember_bolt": return awake ? { dmg: 26, cd: 30, count: 8, area: 9, pierce: 0, speed: 300, life: 60 }
      : { dmg: L([18, 21, 24, 28, 32], level), cd: L([22, 21, 20, 19, 17], level), count: L([1, 2, 2, 3, 3], level), area: 8, pierce: L([0, 0, 1, 1, 2], level), speed: 300, life: 60 };
    case "knives": return awake ? { dmg: 18, cd: 18, count: 3, area: 7, pierce: 2, speed: 400, life: 36 }
      : { dmg: L([11, 13, 15, 18, 22], level), cd: L([18, 17, 16, 15, 14], level), count: L([2, 2, 3, 3, 4], level), area: 7, pierce: L([1, 1, 2, 2, 3], level), speed: 400, life: 36 };
    case "frost_orbit": return awake ? { dmg: 20, cd: 15, count: 6, area: 110, pierce: 0, speed: 0, life: 0 }
      : { dmg: L([8, 10, 12, 14, 17], level), cd: 15, count: L([2, 2, 3, 3, 4], level), area: L([70, 70, 75, 80, 85], level), pierce: 0, speed: 0, life: 0 };
    case "lantern": return awake ? { dmg: 14, cd: 20, count: 1, area: 130, pierce: 0, speed: 0, life: 0 }
      : { dmg: L([5, 6, 8, 10, 12], level), cd: 20, count: 1, area: L([60, 65, 70, 80, 90], level), pierce: 0, speed: 0, life: 0 };
    case "chain_spark": return awake ? { dmg: 34, cd: 40, count: 12, area: 130, pierce: 0, speed: 0, life: 0 }
      : { dmg: L([16, 19, 22, 26, 30], level), cd: L([60, 56, 52, 48, 44], level), count: L([2, 3, 3, 4, 5], level), area: 120, pierce: 0, speed: 0, life: 0 };
    case "bone_spear": return awake ? { dmg: 60, cd: 55, count: 2, area: 14, pierce: 999, speed: 180, life: 90 }
      : { dmg: L([24, 30, 36, 44, 52], level), cd: L([75, 70, 65, 60, 55], level), count: L([1, 1, 1, 2, 2], level), area: 12, pierce: 999, speed: 180, life: 75 };
    case "caltrops": return awake ? { dmg: 16, cd: 40, count: 4, area: 40, pierce: 0, speed: 0, life: 150 }
      : { dmg: L([6, 8, 10, 12, 14], level), cd: L([60, 55, 50, 45, 40], level), count: 1, area: L([24, 26, 28, 30, 32], level), pierce: 0, speed: 0, life: 120 };
    // the arsenal (Trash Pull 1.3): a glaive's life is three times its way out (it turns at a third); a nova's life is how long
    // it slows; a totem's area is its zap's reach and its count the monsters each zap strikes; a spirit's pierce, the extra
    // monsters it passes through
    case "rime_glaive": return awake ? { dmg: 40, cd: 36, count: 4, area: 16, pierce: 999, speed: 360, life: 72 }
      : { dmg: L([14, 18, 22, 27, 33], level), cd: L([50, 47, 44, 41, 38], level), count: L([1, 1, 2, 2, 3], level), area: 13, pierce: 999, speed: 330, life: 66 };
    case "frost_nova": return awake ? { dmg: 40, cd: 84, count: 1, area: 140, pierce: 0, speed: 0, life: 75 }
      : { dmg: L([14, 18, 22, 27, 33], level), cd: L([120, 112, 104, 96, 88], level), count: 1, area: L([95, 100, 105, 115, 125], level), pierce: 0, speed: 0, life: L([45, 50, 55, 60, 70], level) };
    case "storm_totem": return awake ? { dmg: 36, cd: 100, count: 4, area: 210, pierce: 0, speed: 0, life: 270 }
      : { dmg: L([14, 18, 22, 27, 33], level), cd: L([150, 140, 130, 120, 110], level), count: L([1, 1, 2, 2, 3], level), area: L([150, 160, 170, 180, 190], level), pierce: 0, speed: 0, life: L([180, 190, 200, 215, 230], level) };
    case "hunting_spirits": return awake ? { dmg: 32, cd: 34, count: 5, area: 12, pierce: 3, speed: 200, life: 150 }
      : { dmg: L([14, 17, 20, 24, 29], level), cd: L([45, 43, 41, 38, 35], level), count: L([1, 2, 2, 3, 3], level), area: 10, pierce: L([0, 0, 1, 1, 2], level), speed: 170, life: 120 };
  }
}

// ---- run state ----

/** A card: the level it brings the weapon or relic to. A rare card (engine 3) skips a level: +2, or a new item at level 2. */
export type Offer = { kind: "weapon"; id: WeaponId; level: number; rare?: boolean; /** One-minute fights only: the card evolves the weapon at once. */ awake?: boolean } | { kind: "passive"; id: PassiveId; level: number; rare?: boolean }
  | { kind: "feat"; id: string; level: number; rare?: boolean };

/**
 * Trash Pull's class feats (campaign and co-op only, never the daily crypt): three cards per class, three levels each, offered
 * beside the weapons and relics when RunMods.feats lists them, and not counting against the four slots. Each is one effect
 * (fx) with a value per level (vals); a weapon feat names the weapon it changes.
 */
export type FeatFx = "killHeal" | "shield" | "berserk" | "pulseHeal" | "thorns" | "count" | "wdmg" | "execute" | "dodge" | "nova" | "explode" | "lifesteal" | "crit" | "maxhp"
  // the class powers (RunMods.powers): one rule a class, never two classes with the same one
  | "spin" | "ground" | "wolf" | "momentum" | "overheal" | "totem" | "meteor" | "curse" | "bear";
export interface FeatDef { id: string; hero: HeroId; fx: FeatFx; vals: [number, number, number]; weapon?: WeaponId; name: Text; text: Text }
export const FEAT_MAX = 3;
const f = (id: string, hero: HeroId, fx: FeatFx, vals: [number, number, number], name: Text, text: Text, weapon?: WeaponId): FeatDef => ({ id, hero, fx, vals, name, text, ...(weapon ? { weapon } : {}) });
/** {n}: the value at the card's level. */
export const FEATS: FeatDef[] = [
  f("battle_hunger", "warrior", "killHeal", [8, 6, 4], t("Battle Hunger", "Faim de bataille"), t("Every {n} kills heal you 4", "Toutes les {n} victimes, tu récupères 4 de Santé")),
  f("iron_wall", "warrior", "shield", [9, 7, 5], t("Iron Wall", "Mur de fer"), t("Block one hit every {n} s", "Bloque un coup toutes les {n} s")),
  f("red_fury", "warrior", "berserk", [30, 50, 80], t("Red Fury", "Fureur rouge"), t("+{n}% damage below half Health", "+{n} % de dégâts sous la moitié de ta Santé")),
  f("dawns_mercy", "paladin", "pulseHeal", [8, 14, 20], t("Dawn's Mercy", "Grâce de l'aube"), t("Heal {n} every 12 s", "Rend {n} de Santé toutes les 12 s")),
  f("burning_halo", "paladin", "thorns", [10, 18, 30], t("Burning Halo", "Halo ardent"), t("Monsters that touch you take {n}", "Les monstres qui te touchent subissent {n}")),
  f("sun_lantern", "paladin", "wdmg", [30, 60, 100], t("Sun Lantern", "Lanterne solaire"), t("Lantern of Dawn +{n}% damage", "Lanterne de l'aube +{n} % de dégâts"), "lantern"),
  f("twin_spears", "hunter", "count", [1, 2, 3], t("Twin Spears", "Lances jumelles"), t("Bone Spear throws {n} more", "Lance d'os : {n} de plus"), "bone_spear"),
  f("barbed_traps", "hunter", "wdmg", [35, 70, 110], t("Barbed Traps", "Pièges barbelés"), t("Caltrops +{n}% damage", "Chausse-trappes +{n} % de dégâts"), "caltrops"),
  f("hawk_eye", "hunter", "crit", [6, 12, 18], t("Hawk's Eye", "Œil de faucon"), t("+{n}% chance to hit twice", "+{n} % de chances de frapper deux fois")),
  f("flurry_of_steel", "rogue", "count", [1, 2, 3], t("Flurry of Steel", "Rafale d'acier"), t("Throwing Knives: {n} more", "Couteaux de lancer : {n} de plus"), "knives"),
  f("final_cut", "rogue", "execute", [12, 20, 30], t("Final Cut", "Coup final"), t("Monsters under {n}% Health fall at your hit (not elites)", "Achève sous {n} % de Santé, sauf les élites")),
  f("smoke_step", "rogue", "dodge", [8, 14, 20], t("Smoke Step", "Pas de fumée"), t("{n}% chance to dodge a hit", "{n} % de chances d'esquiver un coup")),
  f("radiant_burst", "priest", "nova", [20, 35, 55], t("Radiant Burst", "Éclat radieux"), t("Every 6 s, light burns all close by for {n}", "Toutes les 6 s, la lumière brûle tout autour pour {n}")),
  f("quiet_prayer", "priest", "pulseHeal", [10, 16, 24], t("Quiet Prayer", "Prière silencieuse"), t("Heal {n} every 12 s", "Rend {n} de Santé toutes les 12 s")),
  f("veil_of_light", "priest", "shield", [10, 8, 6], t("Veil of Light", "Voile de lumière"), t("Block one hit every {n} s", "Bloque un coup toutes les {n} s")),
  f("storm_chorus", "shaman", "count", [1, 2, 3], t("Storm Chorus", "Chœur d'orage"), t("Chain Spark jumps {n} more", "Étincelle en chaîne : {n} sauts de plus"), "chain_spark"),
  f("spring_water", "shaman", "pulseHeal", [8, 14, 20], t("Spring Water", "Eau de source"), t("Heal {n} every 12 s", "Rend {n} de Santé toutes les 12 s")),
  f("static_skin", "shaman", "thorns", [10, 18, 30], t("Static Skin", "Peau statique"), t("Monsters that touch you take {n}", "Les monstres qui te touchent subissent {n}")),
  f("winters_breath", "mage", "nova", [18, 32, 50], t("Winter's Breath", "Souffle d'hiver"), t("Every 6 s, frost hits all close by for {n} and slows them", "Toutes les 6 s, le givre frappe tout autour pour {n} et ralentit")),
  f("kindled_mind", "mage", "wdmg", [30, 60, 100], t("Kindled Mind", "Esprit embrasé"), t("Ember Bolt +{n}% damage", "Trait de braise +{n} % de dégâts"), "ember_bolt"),
  f("ember_seed", "mage", "explode", [8, 14, 22], t("Ember Seed", "Graine de braise"), t("Monsters you kill burst for {n}", "Les monstres que tu tues explosent pour {n}")),
  f("soul_siphon", "warlock", "lifesteal", [60, 40, 25], t("Soul Siphon", "Siphon d'âme"), t("Heal 1 for every {n} damage you deal", "Rend 1 de Santé tous les {n} dégâts infligés")),
  f("hex_bloom", "warlock", "explode", [8, 14, 22], t("Hex Bloom", "Floraison maudite"), t("Monsters you kill burst for {n}", "Les monstres que tu tues explosent pour {n}")),
  f("demon_hide", "warlock", "maxhp", [25, 50, 80], t("Demon Hide", "Peau de démon"), t("+{n} max Health", "+{n} de Santé max")),
  f("oak_bark", "druid", "shield", [9, 7, 5], t("Oak Bark", "Écorce de chêne"), t("Block one hit every {n} s", "Bloque un coup toutes les {n} s")),
  f("bramble_hide", "druid", "thorns", [10, 18, 30], t("Bramble Hide", "Peau de ronces"), t("Monsters that touch you take {n}", "Les monstres qui te touchent subissent {n}")),
  f("moonlit_ring", "druid", "count", [1, 2, 3], t("Moonlit Ring", "Anneau lunaire"), t("Frost Orbit: {n} more shards", "Orbite de givre : {n} éclats de plus"), "frost_orbit")
];
/**
 * Trash Pull's class powers (docs/plans/TRASH_PULL_CLASS_POWERS.md): each class's signature, one new rule you can see. They play by
 * themselves (tickPowers) once taken, and are dealt only in runs whose mods turn `powers` on: never in the daily crypt.
 */
export const POWERS: FeatDef[] = [
  f("full_circle", "warrior", "spin", [33, 50, 100], t("Full Circle", "Tour complet"), t("{n}% of swings spin around", "{n} % des coups tournoient")),
  f("circle_of_light", "paladin", "ground", [60, 100, 150], t("Circle of Light", "Cercle de lumière"), t("Inside it: +{n}% damage", "Dedans : +{n} % de dégâts")),
  f("loyal_wolf", "hunter", "wolf", [60, 100, 160], t("Loyal Wolf", "Loup fidèle"), t("Your wolf bites: {n}", "Ton loup mord : {n}")),
  f("never_still", "rogue", "momentum", [60, 100, 150], t("Never Still", "Jamais immobile"), t("Keep moving: attack speed +{n}%", "Bouge : cadence +{n} %")),
  f("overflowing_light", "priest", "overheal", [15, 22, 30], t("Overflowing Light", "Lumière débordante"), t("Light shield: {n}% of Health", "Bouclier : {n} % de Santé")),
  f("totem_ring", "shaman", "totem", [80, 125, 190], t("Totem Ring", "Cercle de totems"), t("A totem every 5 s: {n}", "Un totem toutes les 5 s : {n}")),
  f("falling_star", "mage", "meteor", [260, 420, 620], t("Falling Star", "Étoile filante"), t("Every 6th cast: {n}", "Tous les 6 sorts : {n}")),
  f("creeping_curse", "warlock", "curse", [6, 10, 16], t("Creeping Curse", "Malédiction rampante"), t("Hits rot and spread: {n}", "Tes coups pourrissent : {n}")),
  f("great_bear", "druid", "bear", [6, 8, 10], t("Great Bear", "Grand ours"), t("A PULL: bear for {n} s", "Un PULL : ours {n} s"))
];
/** What each class's PULL leaves behind (classEnding). In a party, which has no PULL, it comes by itself after every SURGE_KILLS kills. */
export const ENDINGS: Record<HeroId, { name: Text; text: Text }> = {
  warrior: { name: t("Ground Slam", "Choc au sol"), text: t("Elites and bosses are stunned for 2 s", "Élites et boss étourdis 2 s") },
  paladin: { name: t("Sunrise", "Lever du soleil"), text: t("Burning light stays for 5 s", "Une lumière brûlante reste 5 s") },
  hunter: { name: t("Snare Ring", "Cercle de pièges"), text: t("Six traps spring up around you", "Six pièges surgissent autour de toi") },
  rogue: { name: t("Into Smoke", "Dans la fumée"), text: t("Nothing can touch you for 2 s", "Rien ne peut te toucher pendant 2 s") },
  priest: { name: t("Mercy", "Miséricorde"), text: t("Heals everyone, the rest becomes a shield", "Soigne tout le monde, le reste devient bouclier") },
  shaman: { name: t("Sky Strike", "Foudre du ciel"), text: t("Each monster pulled feeds one bolt on the strongest", "Chaque monstre attiré nourrit un éclair sur le plus fort") },
  mage: { name: t("Frozen Heap", "Tas gelé"), text: t("Elites and bosses freeze for 2 s and take more", "Élites et boss gelés 2 s, et plus fragiles") },
  warlock: { name: t("Soul Toll", "Glas des âmes"), text: t("Every 10 pulled: +1% damage to the end (30% at most)", "Tous les 10 attirés : +1 % de dégâts jusqu'à la fin (30 % au plus)") },
  druid: { name: t("Deep Roots", "Racines profondes"), text: t("Roots hold all that is left for 2 s", "Des racines retiennent tout ce qui reste 2 s") }
};
/** Kills between two class endings in a run without a PULL (an elite counts ten). */
export const SURGE_KILLS = 100;
/** The spells a class may be offered with its powers on: its own and those that suit it (the last two are the arsenal's). */
export const CLASS_SPELLS: Record<HeroId, WeaponId[]> = {
  warrior: ["cleave", "bone_spear", "caltrops", "knives", "rime_glaive", "frost_nova"],
  paladin: ["lantern", "cleave", "chain_spark", "frost_orbit", "storm_totem", "rime_glaive"],
  hunter: ["bone_spear", "caltrops", "knives", "ember_bolt", "hunting_spirits", "rime_glaive"],
  rogue: ["knives", "caltrops", "cleave", "chain_spark", "rime_glaive", "hunting_spirits"],
  priest: ["frost_orbit", "lantern", "ember_bolt", "chain_spark", "frost_nova", "hunting_spirits"],
  shaman: ["chain_spark", "ember_bolt", "lantern", "cleave", "storm_totem", "hunting_spirits"],
  mage: ["ember_bolt", "frost_orbit", "chain_spark", "bone_spear", "frost_nova", "rime_glaive"],
  warlock: ["caltrops", "ember_bolt", "bone_spear", "lantern", "hunting_spirits", "frost_nova"],
  druid: ["frost_orbit", "caltrops", "lantern", "knives", "hunting_spirits", "storm_totem"]
};
/** What the powers' balance adds to a class, in percent (scripts/trash-pull-blitz-sim.ts --powers): damage and Health in a one-minute fight. `party`:
 * how much of its power's own damage counts where there is no crowd of a hundred to mow, a dungeon or a raid with others (percent). */
export const POWER_TUNE: Record<HeroId, { dmg: number; hp: number; party: number }> = {
  warrior: { dmg: -60, hp: -14, party: 100 },
  paladin: { dmg: -50, hp: -20, party: 100 },
  hunter: { dmg: 0, hp: -20, party: 18 },
  rogue: { dmg: -60, hp: -22, party: 100 },
  priest: { dmg: 25, hp: -26, party: 100 },
  shaman: { dmg: 10, hp: 36, party: 12 },
  mage: { dmg: 15, hp: 10, party: 50 },
  warlock: { dmg: 0, hp: -10, party: 100 },
  druid: { dmg: 0, hp: -14, party: 100 }
};
export const powerOf = (hero: HeroId): FeatDef => POWERS.find((x) => x.hero === hero)!;
/** A power's number at a level: in a party's fight, its damage by the class's own share (POWER_TUNE). */
export function powerValue(def: FeatDef, level: number, party: boolean): number {
  const v = def.vals[level - 1]!;
  return party && (def.fx === "wolf" || def.fx === "totem" || def.fx === "meteor" || def.fx === "curse") ? imax(1, idiv(v * POWER_TUNE[def.hero].party, 100)) : v;
}
const FEAT_BY_ID = new Map([...FEATS, ...POWERS].map((x) => [x.id, x]));
export const featDef = (id: string): FeatDef | undefined => FEAT_BY_ID.get(id);
/** The value of a run's feat with this effect (0 when it holds none). */
const featVal = (run: RunState, fx: FeatFx): number => { if (!run.feats) return 0; for (const o of run.feats) { const d = featDef(o.id)!; if (d.fx === fx) return d.vals[o.level - 1]!; } return 0; };
/** The value of a run's weapon feat with this effect for this weapon. */
const featFor = (run: RunState, fx: FeatFx, weapon: WeaponId): number => { if (!run.feats) return 0; for (const o of run.feats) { const d = featDef(o.id)!; if (d.fx === fx && d.weapon === weapon) return d.vals[o.level - 1]!; } return 0; };
export interface OwnedWeapon { id: WeaponId; level: number; cd: number; awake: boolean }
export interface OwnedPassive { id: PassiveId; level: number }
export interface Monster {
  id: number; k: number; x: number; y: number; vx: number; vy: number; hp: number; maxHp: number; dmg: number; spd: number; r: number;
  /** Next step this monster may hurt the hero by touch. */
  touch: number;
  /** Per weapon (WEAPONS index): next step it may be hurt again by a lingering weapon (orbit, lantern, caltrops). */
  hitAt: number[];
  slowUntil: number; shotAt: number; elite: boolean; boss: boolean; dead: boolean;
  /** Boss only: the attack being wound up, its target and when it lands. */
  act: number; actAt: number; tx: number; ty: number;
  /** A ward crystal (a boss's "shield"): while one stands, the boss takes a fifth of the damage. */
  ward?: boolean;
  /** The arsenal's Absolute Zero (never the daily crypt): frozen solid, it neither moves, shoots nor bites until this step. */
  frozen?: number;
  /** What holds a `frozen` one when it isn't ice (class endings): 1 stunned, 2 rooted. */
  bind?: number;
  /** Creeping Curse: it rots until this step. */
  curse?: number;
  /** Swarm trash (SpawnEvent.h): weak, a softer bite, and only every third one drops a shard. */
  trash?: boolean;
}
export interface Shot { w: number; x: number; y: number; vx: number; vy: number; r: number; dmg: number; pierce: number; life: number; age: number; hit: number[]; ground: boolean; ret: boolean;
  /** The arsenal's shots only (never the daily crypt): moved by moveArsenalShot instead of flying straight. */
  a?: ArsenalShot }
/**
 * An arsenal shot: a glaive (turns back toward its hero at age `turn`, slowing what it cuts for `chill` steps), a spirit (flies on
 * heading `dir`, turning toward the nearest monster) or a storm totem (zaps `n` monsters within `reach` every `every` steps,
 * the next in `zap`). `spd` is its speed in sub-units a step.
 */
export interface ArsenalShot { k: "glaive" | "spirit" | "totem"; spd: number; turn: number; dir: number; zap: number; every: number; n: number; reach: number; chill: number }
export type HazardKind = "arrow" | "hex" | "fire" | "web" | "tide" | "water" | "slam" | "puddle" | "breath" | "soak";
export interface Hazard { k: HazardKind; x: number; y: number; vx: number; vy: number; r: number; dmg: number; life: number; slow: number; delay: number }
export interface Shard { x: number; y: number; v: number; pull: boolean }
/** Short-lived drawing hints for the renderer; the rules never read them. */
export interface Effect { k: "swing" | "ring" | "pulse" | "chain" | "warn" | "chest" | "heal" | "levelup" | "safe" | "soak"
  // one-minute fights: the PULL's blast (d: how many fell) and a card's burst (d 1: it evolved a spell)
  | "boom" | "burst"
  // the arsenal: a frost nova's ring (d 1: it freezes), a storm totem's zaps (pts: the totem, then each monster struck)
  | "frost" | "zap"
  // the class powers: a PULL's ending (d: the class, HEROES index), a falling star's landing, a light shield that breaks, and
  // the shaman's bolt from the sky
  | "ending" | "star" | "shatter" | "bolt"; x: number; y: number; r: number; d: number; ttl: number; pts?: number[] }
/**
 * One spawn of the schedule. `p` is the shape: a line along an edge (gate), a ring around the hero, a row across the arena, or
 * a pack (a tight crowd pouring in from one edge). `h` (campaign and co-op only, never the daily crypt) makes the monsters
 * "trash": that share of their Health (in %), 60% of their bite, and only every third one drops a shard, so big swarms melt without flooding
 * the level-ups.
 */
export interface SpawnEvent { t: number; m: number; n: number; g: number; o: number; p: "gate" | "ring" | "row" | "pack" | "arc"; h?: number }
export interface Obstacle { x: number; y: number; w: number; h: number; k: "pillar" | "grave" }
export interface RunLog { hero: HeroId; moves: number[]; picks: number[]; rerolls: number[];
  /** The crypt version the log was played on (absent: 3, the six-minute crypt). */
  v?: number }

/**
 * Trash Pull's campaign (never the daily crypt, whose runs have no mods): the hero's bonuses from level, gear and talents, and
 * the stage's monsters as percents of their base. All integers; 0 / 100 change nothing.
 */
export interface RunMods {
  hp: number; dmg: number; haste: number; crit: number; armour: number; regen: number; speed: number; area: number; pickup: number;
  foeHp: number; foeDmg: number; foeSpeed: number; bossHp: number; bossDmg: number;
  /** Steps until the boss comes and until the stage ends (enrage one minute before the end). */
  bossAt: number; endAt: number;
  /** Cards the account has not unlocked yet (Trash Pull's renown): never offered as a new card; one already held still levels. */
  locked?: string[];
  /** Trash Pull's objective stages: reach the gate across the map, or claim the rune stones; the boss comes only after. */
  goal?: "gate" | "relics";
  /** Trash Pull's stage twist (campaign/twists.ts): already folded into the numbers above and the waves; the renderer reads it
   * for the light (a red moon, fog), the screens for its name. The engine itself never looks at it. */
  twist?: string;
  /** Trash Pull's shrines (solo campaign only, never a party or the daily crypt): one rises at even times before the boss for
   * each kind listed, stands for SHRINE_LIFE steps, and grants its deal to the hero who steps on it. */
  shrines?: ShrineKind[];
  /** Trash Pull's class feats offered in this run (FEATS ids, the hero's class's). */
  feats?: string[];
  /** Trash Pull's class powers (POWERS, ENDINGS, CLASS_SPELLS): the class's signature, its PULL's ending, a class card in every
   * hand and only the spells that suit the class. */
  powers?: boolean;
  /** Trash Pull 1.3: the arsenal's weapons and relics join the level-up cards (never set for the daily crypt). */
  arsenal?: boolean;
  /** Trash Pull's one-minute fights (solo only, never the daily crypt or a party): the PULL, cards taken while the fight goes
   * on, and a crowd kept around the hero. */
  blitz?: BlitzMods;
}

/**
 * How a one-minute fight runs. `fuse` is the step the minute is up (what follows is overtime), `frenzy` when the hero's spells
 * speed up. `cards` and `pulls` are the experience each card and the kills each PULL ask for (past the end of a list, the last
 * one grows by a quarter each time). `thin` is the phone's own crowd setting (100: all of it): fewer monsters, and each counts
 * for more, so a lighter crowd costs a slow phone nothing. `crowd` keeps monsters coming: `curve` is how many to have around
 * the hero at a step (a straight line between two points), `share` a crowd monster's Health in percent at the start and what
 * each second adds, `pct` the twists' and Heat's say on the numbers, `tiers` when the tougher kinds join (steps). `ring` is the
 * scare: at these steps `n` monsters (tougher by `share` percent) climb out of the ground all around the hero, and the PULL is
 * charged to answer them.
 */
export interface BlitzMods {
  fuse: number; frenzy: number; cards: number[]; pulls: number[]; thin: number;
  crowd?: { curve: [number, number][]; share: [number, number]; pct: number; pool: [number[], number[], number[]]; tiers: [number, number] };
  ring?: { at: number[]; n: number; share: number };
  /** Endless: how much harder everything hits with every minute that passes (percent), so nobody holds out for ever. */
  rise?: number;
}
/** A one-minute fight's own state: the PULL's charge (kills), how many were used, the step one in progress lands, the biggest
 * and the last one's count; the kill combo; the step until which the hero can't be hurt; the crowd's side and random numbers. */
export interface BlitzState {
  charge: number; pulls: number; pullAt: number; /** Monsters close by when the last PULL was used, and the charge left over for the next. */ near: number; spare: number; bigPull: number; lastPull: number;
  combo: number; comboUntil: number; best: number; safe: number; cardAt: number; cards: number; side: number; rng: number; /** The step the boss landed. */ landed: number;
  /** Health sipped (killHeal, lifesteal) in this moment, and when the next one starts. */ sipped: number; sipUntil: number;
  /** Rings sprung so far, the step the next one springs (0: none announced) and where. */ ring: number; ringAt: number; ringX: number; ringY: number;
}

/** A shrine's deal: fury (+60% damage, take 40% more, 25 s), storm (spells 35% faster, 3 less armour, 25 s), greed (double
 * experience for 30 s, and a ring of monsters now), blood (lose 30% Health, gain a level now), chance (a full heal and a chest,
 * or an elite). */
export type ShrineKind = "fury" | "storm" | "greed" | "blood" | "chance";

export interface RunState {
  v: number;
  /** Campaign runs only (absent from daily runs). */
  mods?: RunMods;
  seed: number;
  hero: HeroId;
  arena: string;
  boss: BossId;
  obstacles: Obstacle[];
  /** 25 x 25 cells of 64 units: 1 where an obstacle stands. */
  blocked: number[];
  torches: { x: number; y: number; r: number }[];
  waves: SpawnEvent[];
  wave: number;
  tick: number;
  phase: "play" | "levelup" | "done";
  x: number; y: number; face: number; moving: boolean;
  /** Percent the hero is slowed by a web or a puddle (from the last step). */
  slow: number;
  hp: number; maxHp: number; regen: number;
  level: number; xp: number; xpNext: number;
  weapons: OwnedWeapon[];
  passives: OwnedPassive[];
  offers: Offer[];
  /** Co-op: how much harm the shield of a choosing hero still takes (see CARD_SHIELD); none in a solo run. */
  guard?: number;
  rerollsLeft: number;
  rerolled: boolean;
  monsters: Monster[];
  shots: Shot[];
  hazards: Hazard[];
  shards: Shard[];
  effects: Effect[];
  nextId: number;
  fx: number;
  chests: number;
  kills: number;
  elites: number;
  bossSpawned: boolean;
  bossDown: boolean;
  bossTick: number;
  alive: boolean;
  won: boolean;
  /** Who landed the killing blow, for the result screen. */
  killedBy: string;
  /** Damage dealt per weapon (WEAPONS index), for "best weapon". */
  dealt: number[];
  log: RunLog;
  /** Objective stages only (mods.goal): the gate or the rune stones, and whether each is claimed. */
  objs?: { k: "gate" | "relic"; x: number; y: number; got: boolean }[];
  /** Ward crystals standing (a boss's shield). */
  wards?: number;
  /** Shrines (mods.shrines): when each rises (step), where (placed as it rises, 170-280 units from the hero, mostly on screen), and whether it was taken. */
  shrines?: { k: ShrineKind; at: number; x: number; y: number; got: boolean }[];
  /** A shrine's timed deal and the step it ends. */
  boon?: { k: ShrineKind; until: number };
  /** Class feats taken (FEATS ids, levels 1-3), and their counters: kills toward a heal, the step a shield is back, the next
   * heal and burst, damage toward a siphoned point of Health. */
  feats?: { id: string; level: number }[];
  featState?: { kills: number; shieldAt: number; pulseAt: number; novaAt: number; drain: number };
  /** Runs with class powers only (mods.powers). */
  pow?: PowerState;
  /** Engine 4's crypt rush only (the daily crypt): the day's omen, the kill combo and the points it has earned. */
  rush?: RushState;
  /** One-minute fights only (mods.blitz). */
  blitz?: BlitzState;
}

/**
 * What a class's power and its PULL's ending are doing. `kills` since the last ending where there is no PULL. Full Circle: `swings`.
 * Circle of Light: where it lies (gx, gy), the step it goes out and the next one comes. Never Still: `run`, steps moved unhurt (120 at
 * most). `shield`: the light still held. Totem Ring: the step of the next. Falling Star: `casts`, and the `stars` on their way (the
 * light shield's burst uses one too: r, its reach in units). Great Bear: the step it ends, the wait to the next claw. Loyal Wolf: where it is, its
 * step (for its side), the wait to its next bite. Endings: the sunrise, the traps (gone at `trapsEnd`), the smoke's last step and the toll (percent).
 */
export interface PowerState {
  kills: number; swings: number; gx: number; gy: number; groundEnd: number; groundAt: number; run: number; shield: number; totemAt: number; casts: number;
  stars: { x: number; y: number; at: number; dmg: number; r: number }[]; bear: number; claw: number; wx: number; wy: number; wvx: number; bite: number;
  sx: number; sy: number; sunEnd: number; traps: { x: number; y: number }[]; trapsEnd: number; smoke: number; toll: number;
}
const freshPower = (x: number, y: number): PowerState => ({ kills: 0, swings: 0, gx: 0, gy: 0, groundEnd: 0, groundAt: 0, run: 0, shield: 0, totemAt: 0, casts: 0, stars: [], bear: 0, claw: 0,
  wx: x, wy: y, wvx: 1, bite: 0, sx: 0, sy: 0, sunEnd: 0, traps: [], trapsEnd: 0, smoke: 0, toll: 0 });

/**
 * The crypt rush's score keeping. `combo` kills in a row, each within COMBO_STEPS of the last (a hit halves it); `mult` the
 * multiplier in tenths (10 = x1 up to 50 = x5, +0.5 every 8 kills); `points` what the kills earned so far; `lost` the Health
 * lost in each 10 seconds (for the share strip).
 */
export interface RushState { omen: OmenId; combo: number; comboUntil: number; best: number; mult: number; points: number; lost: number[] }

const CELL_SHIFT = 10; // 64 units * 16 = 1024 sub-units
const CELLS = 25;
const HERO_R = 12 * SUB;
const SHARD_R = 16 * SUB;

function buildMap(seed: number): Pick<RunState, "arena" | "boss" | "obstacles" | "blocked" | "torches"> {
  const rng = stream(seed, MAP);
  const arena = DAILY_ARENAS[below(rng, DAILY_ARENAS.length)]!.id;
  const boss = DAILY_BOSSES[below(rng, DAILY_BOSSES.length)]!.id;
  const blocked = new Array<number>(CELLS * CELLS).fill(0);
  const obstacles: Obstacle[] = [];
  const free = (cx: number, cy: number, w: number, h: number) => {
    for (let x = cx - 1; x <= cx + w; x++) for (let y = cy - 1; y <= cy + h; y++) if (blocked[y * CELLS + x]) return false;
    // keep the middle (the hero's start) and two cells along every wall open
    for (let x = cx; x < cx + w; x++) for (let y = cy; y < cy + h; y++) if (x >= 10 && x <= 14 && y >= 10 && y <= 14) return false;
    return cx >= 2 && cy >= 2 && cx + w <= CELLS - 2 && cy + h <= CELLS - 2;
  };
  const place = (k: Obstacle["k"], size: number, count: number) => {
    for (let n = 0, tries = 0; n < count && tries < 200; tries++) {
      const cx = 2 + below(rng, CELLS - 4), cy = 2 + below(rng, CELLS - 4);
      if (!free(cx, cy, size, size)) continue;
      for (let x = cx; x < cx + size; x++) for (let y = cy; y < cy + size; y++) blocked[y * CELLS + x] = 1;
      obstacles.push({ x: (cx << CELL_SHIFT), y: (cy << CELL_SHIFT), w: size << CELL_SHIFT, h: size << CELL_SHIFT, k });
      n++;
    }
  };
  place("pillar", 2, 6);
  place("grave", 1, 8);
  const torches: RunState["torches"] = [];
  for (let i = 0; i < 8; i++) {
    const side = i & 3, along = (200 + below(rng, ARENA_UNITS - 400)) * SUB;
    const x = side === 0 ? along : side === 1 ? ARENA - 8 * SUB : side === 2 ? along : 8 * SUB;
    const y = side === 0 ? 8 * SUB : side === 1 ? along : side === 2 ? ARENA - 8 * SUB : along;
    torches.push({ x, y, r: (160 + below(rng, 80)) * SUB });
  }
  return { arena, boss, obstacles, blocked, torches };
}

/**
 * A hand-made map (Trash Pull's campaign): CELLS rows of CELLS characters, P a 2x2 prop, g a 1x1 prop, T a light. Read in
 * order, so the same layout always gives the same obstacles.
 */
export function mapFromLayout(layout: readonly string[]): Pick<RunState, "obstacles" | "blocked" | "torches"> {
  const blocked = new Array<number>(CELLS * CELLS).fill(0);
  const obstacles: Obstacle[] = [];
  const torches: RunState["torches"] = [];
  const at = (x: number, y: number) => layout[y]?.[x] ?? ".";
  for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
    const c = at(x, y);
    if (c === "T") torches.push({ x: ((x << CELL_SHIFT) + (1 << (CELL_SHIFT - 1))), y: ((y << CELL_SHIFT) + (1 << (CELL_SHIFT - 1))), r: 200 * SUB });
    else if (c === "g") { blocked[y * CELLS + x] = 1; obstacles.push({ x: x << CELL_SHIFT, y: y << CELL_SHIFT, w: 1 << CELL_SHIFT, h: 1 << CELL_SHIFT, k: "grave" }); }
    else if (c === "P" && !blocked[y * CELLS + x]) {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) blocked[(y + j) * CELLS + x + i] = 1;
      obstacles.push({ x: x << CELL_SHIFT, y: y << CELL_SHIFT, w: 2 << CELL_SHIFT, h: 2 << CELL_SHIFT, k: "pillar" });
    }
  }
  return { obstacles, blocked, torches };
}

/** The day's spawn schedule, drawn before the run starts (the wave stream): how you move never changes it. */
function buildWaves(seed: number): SpawnEvent[] {
  const rng = stream(seed, WAVE);
  const tiers = [1, 2, 3].map((tier) => MONSTERS.map((m, i) => ({ m, i })).filter((e) => e.m.tier === tier && !e.m.zone).map((e) => e.i));
  const events: SpawnEvent[] = [];
  for (let block = 0; block < 12; block++) {
    const minute = block >> 1;
    const pool = [...tiers[0]!, ...(minute >= 1 ? tiers[1]! : []), ...(minute >= 2 ? tiers[2]! : []), ...(minute >= 2 ? tiers[1]! : [])];
    const fresh = minute >= 2 ? tiers[2]! : minute >= 1 ? tiers[1]! : tiers[0]!;
    const mix = [pool[below(rng, pool.length)]!, fresh[below(rng, fresh.length)]!];
    for (let k = 0; k < 15; k++) {
      const at = block * 900 + k * 60 + 15;
      let n = 1 + (block < 4 ? block >> 1 : idiv(4 * block, 5) - 1) + (k & 1);
      if (at >= BOSS_AT) n = imax(2, n >> 2);
      events.push({ t: at, m: mix[k % 2]!, n, g: below(rng, 4), o: 150 + below(rng, 700), p: "gate" });
    }
    if (block % 2 === 1 && block < 8) {
      const ring = (block >> 1) % 2 === 0;
      const m = ring ? MONSTER_INDEX.get("crypt_rat")! : MONSTER_INDEX.get(minute >= 2 ? "barrow_knight" : "ash_cultist")!;
      events.push({ t: block * 900 + 450, m, n: ring ? 16 + 4 * minute : 12 + 2 * minute, g: below(rng, 4), o: 500, p: ring ? "ring" : "row" });
    }
  }
  const elites = [MONSTER_INDEX.get("ogre_brute")!, MONSTER_INDEX.get("mire_hag")!];
  for (const second of [90, 150, 210]) events.push({ t: second * 30, m: elites[below(rng, 2)]!, n: 1, g: below(rng, 4), o: 300 + below(rng, 400), p: "gate" });
  return events.sort((a, b) => a.t - b.t || a.m - b.m);
}

export function createRun(seed: number, hero: HeroId): RunState {
  const def = heroDef(hero);
  if (!def) throw new Error("No such hero.");
  const run: RunState = {
    v: LEGACY_ENGINE, seed: seed >>> 0, hero, ...buildMap(seed >>> 0), waves: buildWaves(seed >>> 0), wave: 0, tick: 0, phase: "play",
    x: ARENA >> 1, y: ARENA >> 1, face: 0, moving: false, slow: 0, hp: def.hp, maxHp: def.hp, regen: 0, level: 1, xp: 0, xpNext: xpFor(1),
    weapons: def.weapon2 ? [{ id: def.weapon, level: 1, cd: 15, awake: false }, { id: def.weapon2, level: 1, cd: 30, awake: false }] : [{ id: def.weapon, level: 1, cd: 15, awake: false }], passives: [], offers: [], rerollsLeft: 1, rerolled: false,
    monsters: [], shots: [], hazards: [], shards: [], effects: [], nextId: 1, fx: stream(seed >>> 0, FX).s, chests: 0, kills: 0, elites: 0,
    bossSpawned: false, bossDown: false, bossTick: 0, alive: true, won: false, killedBy: "", dealt: WEAPONS.map(() => 0),
    log: { hero, moves: [], picks: [], rerolls: [] }
  };
  return run;
}

/**
 * A campaign stage's run (Trash Pull): the seed still lays out the arena's stones and the cards, but the stage chooses the
 * arena, the boss, the spawn schedule and the mods. Never scored on a board: only the daily crypt is replayed by the bot.
 */
export function createStageRun(seed: number, hero: HeroId, stage: { arena: string; boss: BossId; waves: SpawnEvent[]; mods: RunMods; layout?: readonly string[] }): RunState {
  const run = createRun(seed, hero);
  run.arena = stage.arena;
  if (stage.layout) Object.assign(run, mapFromLayout(stage.layout));
  run.boss = stage.boss;
  run.waves = [...stage.waves].sort((a, b) => a.t - b.t || a.m - b.m);
  run.mods = { ...stage.mods };
  run.maxHp += stage.mods.hp;
  run.hp = run.maxHp;
  if (stage.mods.arsenal) run.dealt = ALL_WEAPONS.map(() => 0);
  if (stage.mods.goal) placeGoal(run, stage.mods.goal);
  if (stage.mods.powers) run.pow = freshPower(run.x, run.y);
  const kinds = stage.mods.shrines ?? [];
  if (kinds.length) {
    const span = imin(stage.mods.bossAt, stage.mods.endAt);
    run.shrines = kinds.map((k, i) => ({ k, at: imax(10 * STEPS_PER_SECOND, idiv(span * (i + 1), kinds.length + 1)), x: 0, y: 0, got: false }));
  }
  if (stage.mods.blitz) startBlitz(run, stage.mods.blitz);
  return run;
}

// ---- Trash Pull's one-minute fights (RunMods.blitz: solo only, never the daily crypt or a party) ----

/** The PULL: how far it reaches (units), how long the crowd is dragged in (steps), the blast's reach, and what it takes from
 * an elite and a boss (percent of their Health; everything else falls). */
export const PULL_REACH = 330, PULL_STEPS = 15, PULL_BLAST = 185;
const PULL_ELITE = 45;
/** What a PULL gives back (percent of the hero's Health) and takes from a boss (percent of its own): a little for a hasty one, a
 * lot for one that let them come close. `near`: how many stood within PULL_CLOSE units when it was used. */
export const PULL_CLOSE = 160;
export const pullHeal = (near: number): number => imin(24, 2 + idiv(near * 3, 5));
const pullBoss = (near: number): number => imin(14, 3 + idiv(near, 3));
/** How many monsters stand close enough to count for the PULL's Health. */
export function pullNear(run: RunState): number {
  let n = 0;
  for (const m of run.monsters) if (!m.dead && !m.boss) { const dx = m.x - run.x, dy = m.y - run.y; if (dx * dx + dy * dy < PULL_CLOSE * SUB * PULL_CLOSE * SUB) n++; }
  return n;
}
/** How hard a crowd bites (percent) when `n` monsters are on the hero at once: one that slips past is a scratch, a heap is not. */
const mobbed = (n: number): number => imin(210, 55 + 22 * (n - 1));
/** The horde's own arrows and hexes in the air at once, at most: volleys to slip through, never a wall. */
const BLITZ_BOLTS = 7;
/** What a spell counts for in the hands of a hero it isn't the own spell of (percent; 100 if not listed), so no card always wins. */
export const BLITZ_SPELL: Partial<Record<WeaponId, number>> = { knives: 56, ember_bolt: 72, chain_spark: 146, lantern: 136, frost_orbit: 122, cleave: 106 };
/** The scare's ring: how long the ground warns (steps) and how far around the hero it opens (units). */
export const RING_WARN = 40, RING_R = 165;
/** A blow lands on the hero at most this often (steps): a crowd is a danger, not a shredder. */
const BLITZ_SAFE = 11;
/** Steps the hero can't be hurt once cards are dealt (three seconds of slow motion, and a moment more). */
const CARD_SAFE = 34;
/** The fewest steps a one-minute fight's boss stands (about nine seconds). */
const BOSS_LEAST = 270;
/** Each hero's starting spell in a one-minute fight, so all nine mow from the first second: extra damage, area, haste and Health (percent). */
export const BLITZ_HERO: Record<HeroId, { dmg: number; area: number; haste: number; hp: number }> = {
  warrior: { dmg: 48, area: 30, haste: 10, hp: 7 },
  paladin: { dmg: 44, area: 40, haste: 14, hp: -9 },
  hunter: { dmg: 58, area: 0, haste: 0, hp: 80 },
  rogue: { dmg: 32, area: 8, haste: 5, hp: 42 },
  priest: { dmg: 66, area: 40, haste: 12, hp: 12 },
  shaman: { dmg: 112, area: 34, haste: 30, hp: 74 },
  mage: { dmg: 46, area: 8, haste: 5, hp: 75 },
  warlock: { dmg: 36, area: 0, haste: 0, hp: 20 },
  druid: { dmg: 76, area: 38, haste: 20, hp: 26 }
};
/** The n-th number of a list that goes on: past its end the last one grows by a quarter each time. */
const grows = (list: number[], n: number): number => {
  if (n < list.length) return list[n]!;
  let v = list[list.length - 1]!;
  for (let i = list.length; i <= n; i++) v = idiv(v * 5, 4);
  return v;
};
/** Damage after the minutes' rise (BlitzMods.rise; unchanged in every other fight). */
const risen = (run: RunState, dmg: number): number => { const up = run.mods?.blitz?.rise; return up ? idiv(dmg * (6000 + idiv(up * run.tick, 30)), 6000) : dmg; };
const thinned = (run: RunState, n: number): number => imax(1, idiv(n * run.mods!.blitz!.thin, 100));
/** Experience this fight's next card asks for. */
const blitzXpFor = (run: RunState): number => thinned(run, grows(run.mods!.blitz!.cards, run.blitz!.cards));
/** Kills the next PULL asks for, and whether it is charged. */
export const pullNeed = (run: RunState): number => (run.blitz ? thinned(run, grows(run.mods!.blitz!.pulls, run.blitz.pulls)) : 0);
export const pullReady = (run: RunState): boolean => !!run.blitz && run.phase === "play" && !run.blitz.pullAt && !run.offers.length && run.blitz.charge >= pullNeed(run);

/** How many monsters the crowd should have around the hero at this step (never so many that an elite or the boss's own can't come). */
export function crowdAt(mods: BlitzMods, tick: number): number {
  const c = mods.crowd;
  if (!c) return 0;
  let v = c.curve[c.curve.length - 1]![1];
  for (let i = 0; i < c.curve.length; i++) {
    const [t1, n1] = c.curve[i]!;
    if (tick > t1) continue;
    if (i === 0) { v = n1; break; }
    const [t0, n0] = c.curve[i - 1]!;
    v = n0 + idiv((n1 - n0) * (tick - t0), imax(1, t1 - t0));
    break;
  }
  return imin(MAX_MONSTERS - 30, idiv(v * c.pct * mods.thin, 10000));
}

function startBlitz(run: RunState, mods: BlitzMods): void {
  const rng = stream(run.seed, WAVE, 6);
  run.blitz = { charge: 0, pulls: 0, pullAt: 0, near: 0, spare: 0, bigPull: 0, lastPull: 0, combo: 0, comboUntil: 0, best: 0, safe: 20, cardAt: 0, cards: 0, side: below(rng, 64), rng: rng.s, landed: 0, sipped: 0, sipUntil: 0, ring: 0, ringAt: 0, ringX: 0, ringY: 0 };
  run.xpNext = blitzXpFor(run);
  run.maxHp = run.hp = idiv(run.maxHp * (100 + BLITZ_HERO[run.hero].hp + (run.pow ? POWER_TUNE[run.hero].hp : 0)), 100);
  if (run.weapons[0]) run.weapons[0].level = 2;
  if (!mods.crowd) return;
  // the crowd is already there: a loose ring around the hero, all of it on screen
  const n = crowdAt(mods, 0), r = { s: run.blitz.rng };
  for (let i = 0; i < n; i++) {
    const a = (idiv(64 * i, n) + below(r, 3)) & 63, d = (125 + below(r, 80)) * SUB;
    const x = run.x + ((COS(a) * d) >> 10), y = run.y + ((SINE(a) * d * 5) >> 12);
    if (!isBlocked(run, x, y)) crowdMonster(run, mods.crowd, r, x, y);
  }
  run.blitz.rng = r.s;
}

/** One monster of the crowd: fodder, the tougher kinds as the minute goes on. */
function crowdMonster(run: RunState, c: NonNullable<BlitzMods["crowd"]>, r: Rng, x: number, y: number): void {
  const roll = below(r, 100);
  const tier = run.tick >= c.tiers[1] && roll < 7 && c.pool[2].length ? 2 : run.tick >= c.tiers[0] && roll < 27 && c.pool[1].length ? 1 : 0;
  const pool = c.pool[tier]!;
  spawnMonster(run, pool[below(r, pool.length)]!, x, y, c.share[0] + idiv(c.share[1] * run.tick, STEPS_PER_SECOND));
}

/** Where a newcomer steps in: just off a phone's screen (wider up and down than sideways), on a side that keeps turning. */
function crowdSpot(run: RunState, r: Rng, side = run.blitz!.side): [number, number] {
  let x = run.x, y = run.y;
  for (let i = 0; i < 5; i++) {
    const a = (side + below(r, 14) - 7 + 13 * i) & 63, far = 16 * SUB * below(r, 6);
    x = run.x + ((COS(a) * (205 * SUB + far)) >> 10); y = run.y + ((SINE(a) * (375 * SUB + far)) >> 10);
    if (x > 0 && y > 0 && x < ARENA && y < ARENA && !isBlocked(run, x, y)) break;
  }
  return [x, y];
}

/** The crowd, every fifth of a second: newcomers fill it back up, and whoever was left far behind comes back into the fight. */
function tickCrowd(run: RunState): void {
  const b = run.blitz!, mods = run.mods!.blitz!, c = mods.crowd;
  if (!c || run.tick % 6 !== 0 || run.bossDown) return;
  const r = { s: b.rng };
  let live = 0;
  // just out of view on every side: a hero who runs meets the horde again ahead, never an empty field
  const farX = 330 * SUB, farY = 520 * SUB;
  for (const m of run.monsters) {
    if (m.boss || m.ward) continue;
    const dx = m.x - run.x, dy = m.y - run.y;
    if (dx > farX || dx < -farX || dy > farY || dy < -farY) { [m.x, m.y] = crowdSpot(run, r, run.moving ? run.face : b.side); m.vx = 0; m.vy = 0; }
    live++;
  }
  const want = crowdAt(mods, run.tick) - live;
  if (want > 0) {
    b.side = (b.side + 9 + below(r, 14)) & 63;
    for (let i = imin(24, want); i > 0; i--) { const [x, y] = crowdSpot(run, r); crowdMonster(run, c, r, x, y); }
  }
  b.rng = r.s;
}

/** The scare: the ground cracks all around the hero, then a ring of tougher monsters climbs out and closes in, with the PULL
 * charged to answer it. Never while cards are up, during a PULL, or once the boss is here. */
function tickRing(run: RunState): void {
  const b = run.blitz!, mods = run.mods!.blitz!, q = mods.ring, c = mods.crowd;
  if (!q || !c || run.bossSpawned) return;
  if (!b.ringAt) {
    const at = q.at[b.ring];
    if (at === undefined || run.tick < at || run.offers.length || b.pullAt) return;
    b.ringAt = run.tick + RING_WARN; b.ringX = run.x; b.ringY = run.y;
    b.cardAt = imax(b.cardAt, b.ringAt + 45);
    return;
  }
  if (run.tick < b.ringAt) return;
  b.ringAt = 0; b.ring++;
  const n = imax(8, idiv(q.n * c.pct * mods.thin, 10000)), r = { s: b.rng }, tough = idiv((c.share[0] + idiv(c.share[1] * run.tick, STEPS_PER_SECOND)) * q.share, 100);
  for (let i = 0; i < n; i++) {
    const a = (idiv(64 * i, n) + below(r, 2)) & 63, d = (RING_R - 18 + below(r, 36)) * SUB;
    const x = b.ringX + ((COS(a) * d) >> 10), y = b.ringY + ((SINE(a) * d) >> 10);
    const pool = c.pool[run.tick >= c.tiers[0] && below(r, 3) === 0 && c.pool[1].length ? 1 : 0];
    if (x > 0 && y > 0 && x < ARENA && y < ARENA && !isBlocked(run, x, y)) spawnMonster(run, pool[below(r, pool.length)]!, x, y, tough);
  }
  b.rng = r.s;
  b.charge = imax(b.charge, pullNeed(run));
  run.effects.push({ k: "pulse", x: b.ringX, y: b.ringY, r: (RING_R + 30) * SUB, d: 1, ttl: 12 });
}

/** Use the PULL: every monster in reach is dragged to the hero, then the heap blows up. False when it isn't charged. */
export function pull(run: RunState): boolean {
  if (!pullReady(run)) return false;
  const b = run.blitz!;
  // what was charged past the brim goes to the next one (up to half of it), so holding a PULL for the crowd costs little
  const extra = b.charge - pullNeed(run);
  b.near = pullNear(run); b.pulls++; b.pullAt = run.tick + PULL_STEPS;
  b.spare = imin(extra, idiv(pullNeed(run), 2)); b.charge = 0;
  b.safe = imax(b.safe, b.pullAt + 18);
  return true;
}

/** The PULL's own step: drag, then the blast. */
function tickPull(run: RunState): void {
  const b = run.blitz!;
  if (!b.pullAt) return;
  const left = b.pullAt - run.tick;
  if (left > 0) {
    const reach = PULL_REACH * SUB;
    for (const m of run.monsters) {
      if (m.dead || m.boss || m.ward) continue;
      const dx = run.x - m.x, dy = run.y - m.y, d = isqrt(dx * dx + dy * dy), keep = (16 + (m.id % 7) * 5) * SUB;
      if (d > reach || d <= keep) continue;
      const go = idiv(d - keep, imax(1, m.elite ? left * 2 : left));
      m.x += idiv(dx * go, d); m.y += idiv(dy * go, d); m.vx = 0; m.vy = 0;
    }
    return;
  }
  b.pullAt = 0;
  let n = 0;
  let boss: Monster | null = null;
  bursting = true; // the monsters' grid is not built yet at this point of the step: no blast sets off another
  const reach = PULL_BLAST * SUB, w = WEAPON_INDEX.get(heroOf(run).weapon)!;
  for (const m of run.monsters) {
    if (m.dead) continue;
    const dx = m.x - run.x, dy = m.y - run.y, rr = reach + m.r;
    if (dx * dx + dy * dy > rr * rr) continue;
    if (m.boss) { boss = m; continue; }
    const cut = m.ward ? idiv(m.maxHp, 2) : m.elite ? idiv(m.maxHp * PULL_ELITE, 100) : m.hp;
    m.hp -= cut; run.dealt[w] = (run.dealt[w] ?? 0) + cut;
    if (m.hp <= 0) { kill(run, m); n++; } else shove(run, m, 14);
  }
  if (boss) { const cut = idiv(boss.maxHp * pullBoss(b.near), run.wards ? 500 : 100); boss.hp -= cut; run.dealt[w] = (run.dealt[w] ?? 0) + cut; if (boss.hp <= 0) kill(run, boss); }
  bursting = false;
  b.charge = b.spare; b.lastPull = n;
  if (n > b.bigPull) b.bigPull = n;
  heal(run, idiv(run.maxHp * pullHeal(b.near), 100));
  b.cardAt = run.tick + 18;
  if (run.pow) classEnding(run, n);
  run.effects.push({ k: "boom", x: run.x, y: run.y, r: reach, d: n, ttl: 16 });
}

/** Push a monster away from the hero by `units`, unless a stone is in the way. */
function shove(run: RunState, m: Monster, units: number): void {
  const dx = m.x - run.x, dy = m.y - run.y, d = isqrt(dx * dx + dy * dy);
  if (!d) return;
  const x = clamp(m.x + idiv(dx * units * SUB, d), m.r, ARENA - m.r), y = clamp(m.y + idiv(dy * units * SUB, d), m.r, ARENA - m.r);
  if (!isBlocked(run, x, y)) { m.x = x; m.y = y; }
}

/** A card taken in a one-minute fight ends in a burst that clears some room. */
function cardBurst(run: RunState, evolved: boolean): void {
  const reach = (evolved ? 165 : 115) * SUB, b = run.blitz!;
  bursting = true; // between two steps the monsters' grid is out of date: no blast sets off another
  for (const m of run.monsters) {
    if (m.dead || m.boss) continue;
    const dx = m.x - run.x, dy = m.y - run.y, rr = reach + m.r;
    if (dx * dx + dy * dy > rr * rr) continue;
    if (evolved && m.trash) { m.hp = 0; kill(run, m); } else shove(run, m, m.elite ? 20 : 55);
  }
  bursting = false;
  run.monsters = run.monsters.filter((m) => !m.dead);
  b.safe = imax(b.safe, run.tick + 20);
  run.effects.push({ k: "burst", x: run.x, y: run.y, r: reach, d: evolved ? 1 : 0, ttl: 12 });
}

/** The cards of a one-minute fight: six or so in the minute, so each one is big. A weapon in every hand, the fourth hand and
 * later offer the hero's own spell evolved, and the best card for this build sits in the middle (it is taken when time runs out). */
function blitzOffers(run: RunState, reroll: number): Offer[] {
  const n = run.blitz!.cards + 1, rng = stream(run.seed, OFFER, 100 + n, reroll), powers = !!run.pow;
  const locked = powers ? [...(run.mods!.locked ?? []), ...strangers(run.hero)] : run.mods!.locked;
  const main = heroOf(run).weapon;
  const shuffle = <T,>(list: T[]): T[] => { for (let i = list.length - 1; i > 0; i--) { const j = below(rng, i + 1); const x = list[i]!; list[i] = list[j]!; list[j] = x; } return list; };
  const strong: Offer[] = [], spells: Offer[] = [], rest: Offer[] = [];
  for (const w of run.weapons) {
    if (w.awake) continue;
    if (n >= (w.id === main ? (powers ? 3 : 4) : 6) || w.level >= MAX_LEVEL) strong.push({ kind: "weapon", id: w.id, level: MAX_LEVEL, awake: true });
    else spells.push({ kind: "weapon", id: w.id, level: imin(MAX_LEVEL, w.level + 2) });
  }
  strong.sort((a, b) => (a.id === main ? -1 : b.id === main ? 1 : 0));
  if (run.weapons.length < MAX_SLOTS) for (const w of run.mods!.arsenal ? ALL_WEAPONS : WEAPONS) if (!locked?.includes(w.id) && !run.weapons.some((o) => o.id === w.id)) spells.push({ kind: "weapon", id: w.id, level: 3 });
  if (!powers) for (const id of run.mods!.feats ?? []) { const had = run.feats?.find((x) => x.id === id)?.level ?? 0; if (had < FEAT_MAX) rest.push({ kind: "feat", id, level: imin(FEAT_MAX, had + 2) }); }
  for (const p of run.mods!.arsenal ? ALL_PASSIVES : PASSIVES) {
    // shards fly to the hero by themselves here, so the Lodestone stays home
    if (p.id === "lodestone" || p.id === "spirit_bell") continue;
    if (p.id === "frost_sigil" && !run.weapons.some((w) => w.id === "frost_orbit" || w.id === "frost_nova")) continue; // nothing slows them yet
    const had = passiveLevel(run, p.id);
    if (had ? had < MAX_LEVEL : run.passives.length < MAX_SLOTS && !locked?.includes(p.id)) rest.push({ kind: "passive", id: p.id, level: imin(MAX_LEVEL, had + (p.id === "lucky_coin" || p.id === "whetstone" || p.id === "frost_sigil" ? 5 : p.id === "swift_boots" ? 4 : 3)) });
  }
  if (powers) {
    // the first hand is all class with its signature in the middle; then every hand has a class card, one of its spells (evolved: in
    // the middle) and a relic
    const mine = classCards(run, shuffle, 2);
    shuffle(spells); shuffle(rest);
    const hand = n === 1 ? [...mine, ...spells, ...rest].slice(0, 3) : [...mine.slice(0, 1), ...strong.slice(0, 1), ...spells.slice(0, strong.length ? 0 : 1), ...rest, ...spells.slice(strong.length ? 0 : 1), ...mine.slice(1)].slice(0, 3);
    rarer(rng, hand);
    return hand.length < 3 || (n > 1 && strong.length) ? hand : [hand[1]!, hand[0]!, hand[2]!];
  }
  shuffle(spells); shuffle(rest);
  // the first hands bring new spells to see; later ones may double down
  if (n <= 2) spells.sort((a, b) => (a.level === 3 ? 0 : 1) - (b.level === 3 ? 0 : 1));
  const hand = [...strong.slice(0, 1), ...spells.slice(0, strong.length ? 1 : 2), ...rest.slice(0, 1), ...spells.slice(strong.length ? 1 : 2), ...rest.slice(1), ...strong.slice(1)].slice(0, 3);
  rarer(rng, hand);
  return hand.length === 3 ? [hand[1]!, hand[0]!, hand[2]!] : hand;
}
/** About one card in five skips a level. */
function rarer(rng: Rng, hand: Offer[]): void {
  for (const o of hand) if (!(o.kind === "weapon" && o.awake) && below(rng, 100) < RARE_PCT && o.level < (o.kind === "feat" ? FEAT_MAX : MAX_LEVEL)) { o.level++; o.rare = true; }
}

// ---- the class powers' cards (RunMods.powers) ----

/** The spells a class is never offered. */
const STRANGERS = new Map(HEROES.map((h) => [h.id, ALL_WEAPONS.map((w) => w.id).filter((id) => !CLASS_SPELLS[h.id].includes(id))]));
const strangers = (hero: HeroId): string[] => STRANGERS.get(hero)!;
/** The class cards that can still grow, shuffled. The signature comes first until it is held, and grows a level at a time; the others
 * by `by` (two in a one-minute fight, whose cards are few and big). */
function classCards(run: Pick<RunState, "hero"> & { feats?: RunState["feats"] | undefined; mods?: Pick<RunMods, "feats"> | undefined }, shuffle: (list: Offer[]) => Offer[], by: number): Offer[] {
  const own = powerOf(run.hero).id, level = (id: string) => run.feats?.find((x) => x.id === id)?.level ?? 0;
  const cards = shuffle([own, ...(run.mods?.feats ?? [])].filter((id) => level(id) < FEAT_MAX).map((id): Offer => ({ kind: "feat", id, level: imin(FEAT_MAX, level(id) + (id === own ? 1 : by)) })));
  return level(own) ? cards : [...cards.filter((c) => c.id === own), ...cards.filter((c) => c.id !== own)];
}
/** A level-up's hand outside a one-minute fight: a class card in the middle, beside two of the class's spells and the relics. */
function classHand(run: Pick<RunState, "seed" | "weapons" | "passives" | "hero"> & { feats?: RunState["feats"] | undefined; mods: Pick<RunMods, "locked" | "feats" | "arsenal"> }, level: number, reroll: number): Offer[] {
  const rng = stream(run.seed, OFFER, 1000 + level, reroll), { locked, arsenal } = run.mods, spells = CLASS_SPELLS[run.hero];
  const shuffle = (list: Offer[]): Offer[] => { for (let i = list.length - 1; i > 0; i--) { const j = below(rng, i + 1); const x = list[i]!; list[i] = list[j]!; list[j] = x; } return list; };
  const mine = classCards(run, shuffle, 1), rest: Offer[] = [];
  for (const w of arsenal ? ALL_WEAPONS : WEAPONS) {
    const had = run.weapons.find((o) => o.id === w.id);
    if (had ? had.level < MAX_LEVEL : run.weapons.length < MAX_SLOTS && spells.includes(w.id) && !locked?.includes(w.id)) rest.push({ kind: "weapon", id: w.id, level: had ? had.level + 1 : 1 });
  }
  for (const p of arsenal ? ALL_PASSIVES : PASSIVES) {
    const had = run.passives.find((o) => o.id === p.id);
    if (had ? had.level < MAX_LEVEL : run.passives.length < MAX_SLOTS && !locked?.includes(p.id)) rest.push({ kind: "passive", id: p.id, level: had ? had.level + 1 : 1 });
  }
  const hand = [...mine.slice(0, 1), ...shuffle(rest), ...mine.slice(1)].slice(0, 3);
  rarer(rng, hand);
  return hand.length === 3 ? [hand[1]!, hand[0]!, hand[2]!] : hand;
}

/** Deal the next card once enough experience is in (one hand at a time, none during a PULL). */
function checkCards(run: RunState): void {
  const b = run.blitz!;
  // nothing covers the boss as it lands
  if (!run.bossSpawned && run.mods!.bossAt < run.mods!.endAt && run.tick > run.mods!.bossAt - 50) return;
  if (run.offers.length || b.pullAt || run.tick < b.cardAt || run.xp < run.xpNext) return;
  run.xp -= run.xpNext;
  run.level++;
  run.offers = blitzOffers(run, 0);
  b.cards++;
  run.xpNext = blitzXpFor(run);
  run.rerolled = false;
  b.safe = imax(b.safe, run.tick + CARD_SAFE);
  if (run.offers.length) run.effects.push({ k: "levelup", x: run.x, y: run.y, r: 0, d: 0, ttl: 20 });
  else heal(run, 20);
}

// ---- engine 4: the crypt rush (the daily crypt in one minute) ----

export type OmenId = "blood_moon" | "glass_cannon" | "rat_king" | "golden_tithe" | "bone_storm" | "elite_night" | "quickening" | "iron_vigil";
/**
 * The day's omen: one rule for everyone, drawn from the seed. `mods` replace values of the rush's base mods (RUSH_MODS), `hpPct` the hero's Health,
 * `points` adds to every kill's points (percent), `xp` to every shard (percent); `rats` makes every swarm crypt rats (two more
 * each), `elites` adds elites at these seconds.
 */
export interface OmenDef { id: OmenId; name: Text; text: Text; mods?: Partial<RunMods>; hpPct?: number; points?: number; xp?: number; rats?: boolean; elites?: number[] }
export const OMENS: OmenDef[] = [
  { id: "blood_moon", name: t("Blood Moon", "Lune de sang"), text: t("Monsters run faster, every kill is worth half again", "Les monstres courent plus vite, chaque victime vaut moitié plus"), mods: { foeSpeed: 125 }, points: 50 },
  { id: "glass_cannon", name: t("Glass Cannon", "Canon de verre"), text: t("Your spells hit far harder, but your Health is low", "Tes sorts frappent bien plus fort, mais ta Santé est basse"), mods: { dmg: 60 }, hpPct: -40 },
  { id: "rat_king", name: t("The Rat King", "Le Roi des rats"), text: t("Every swarm is rats, and there are more of them", "Chaque essaim est fait de rats, et ils sont plus nombreux"), rats: true },
  { id: "golden_tithe", name: t("Golden Tithe", "Dîme dorée"), text: t("Shards give double experience: more cards", "Les éclats donnent le double d'expérience : plus de cartes"), xp: 100 },
  { id: "bone_storm", name: t("Bone Storm", "Tempête d'os"), text: t("Bigger spells, tougher monsters", "Des sorts plus grands, des monstres plus coriaces"), mods: { area: 40, foeHp: 130 }, points: 20 },
  { id: "elite_night", name: t("Night of Elites", "Nuit des élites"), text: t("Two more elites, two more chests", "Deux élites de plus, deux coffres de plus"), elites: [12, 30] },
  { id: "quickening", name: t("The Quickening", "L'Accélération"), text: t("You and your spells are faster, so are they", "Toi et tes sorts êtes plus rapides, eux aussi"), mods: { speed: 30, haste: 20, foeSpeed: 115 } },
  { id: "iron_vigil", name: t("Iron Vigil", "Veille de fer"), text: t("Two more armour, but the Crypt Lord is tougher", "Deux d'armure de plus, mais le Seigneur de la crypte est plus coriace"), mods: { armour: 2, bossHp: 21 }, points: 20 }
];
export const omenDef = (id: string): OmenDef | undefined => OMENS.find((o) => o.id === id);
/** The day's omen: the same for every player of that day's crypt. */
export const omenOf = (seed: number): OmenDef => OMENS[below(stream(seed >>> 0, OMEN), OMENS.length)]!;

/** Experience from level n to n + 1 in the crypt rush: a first card at about 0:05, then four or five more in the minute. */
export const rushXpFor = (level: number): number => (level <= 1 ? 2 : 12 * level - 8);
/** The rush's mods before the omen: a little stronger hero, a Crypt Lord sized for a minute. */
const RUSH_MODS: RunMods = { hp: 20, dmg: 0, haste: 0, crit: 0, armour: 0, regen: 0, speed: 0, area: 0, pickup: 60, foeHp: 100, foeDmg: 80, foeSpeed: 100,
  bossHp: 18, bossDmg: 70, bossAt: RUSH_BOSS_AT, endAt: RUSH_END_AT };
/** The rush's shrine (one, at 0:20): fury, greed or chance, from the seed. */
const RUSH_SHRINES: ShrineKind[] = ["fury", "greed", "chance"];

/**
 * Today's crypt for a crypt version: 3 is the six-minute crypt (createRun, unchanged), 4 the one-minute crypt rush. The seed
 * lays out the arena, the boss, the swarms, the cards, the omen and the shrine, so every player of a day plays the same crypt.
 */
export function createDailyRun(seed: number, hero: HeroId, version: number = ENGINE_VERSION): RunState {
  if (version === LEGACY_ENGINE) return createRun(seed, hero);
  if (version !== ENGINE_VERSION) throw new Error("No such crypt version.");
  const run = createRun(seed >>> 0, hero);
  const omen = omenOf(seed);
  run.v = ENGINE_VERSION;
  run.log.v = ENGINE_VERSION;
  run.mods = { ...RUSH_MODS, ...omen.mods };
  run.maxHp += run.mods.hp;
  if (omen.hpPct) run.maxHp = imax(30, run.maxHp + idiv(run.maxHp * omen.hpPct, 100));
  run.hp = run.maxHp;
  run.waves = buildRushWaves(seed >>> 0, omen);
  run.xpNext = rushXpFor(1);
  run.shrines = [{ k: RUSH_SHRINES[below(stream(seed >>> 0, SHRINE, 99), RUSH_SHRINES.length)]!, at: 20 * STEPS_PER_SECOND, x: 0, y: 0, got: false }];
  run.rush = { omen: omen.id, combo: 0, comboUntil: 0, best: 0, mult: 10, points: 0, lost: [0, 0, 0, 0, 0, 0] };
  return run;
}

/** How much tougher a weekly crypt is than a daily one: monsters' Health and damage, and the Crypt Lord's Health (percent points). */
export const WEEKLY_HARDER = { foeHp: 30, foeDmg: 20, bossHp: 6 };
/** A weekly crypt (Trash Pull's own, and the race the bot scores): the one-minute crypt of a seed, made tougher. */
export function createWeeklyCrypt(seed: number, hero: HeroId): RunState {
  const run = createDailyRun(seed, hero);
  const mods = run.mods!;
  run.mods = { ...mods, foeHp: mods.foeHp + WEEKLY_HARDER.foeHp, foeDmg: mods.foeDmg + WEEKLY_HARDER.foeDmg, bossHp: mods.bossHp + WEEKLY_HARDER.bossHp };
  return run;
}

/**
 * The rush's swarms: a ring around the hero at once, then a crowd every second from just off screen (bigger as the minute goes,
 * tougher monsters from 0:15 and 0:28), a big swarm every 8 seconds, an elite at 0:22 (its chest), quieter while the Crypt Lord
 * stands. The frenzy's rings come from rushTick.
 */
function buildRushWaves(seed: number, omen: OmenDef): SpawnEvent[] {
  const rng = stream(seed, WAVE, 4);
  const S = STEPS_PER_SECOND;
  const tiers = [0, 1, 2, 3].map((tier) => MONSTERS.map((m, i) => ({ m, i })).filter((e) => e.m.tier === tier && !e.m.zone).map((e) => e.i));
  const rat = MONSTER_INDEX.get("crypt_rat")!;
  const swarm = (): number => (omen.rats ? rat : [...tiers[0]!, ...tiers[1]!][below(rng, tiers[0]!.length + tiers[1]!.length)]!);
  const more = omen.rats ? 2 : 0;
  const events: SpawnEvent[] = [];
  events.push({ t: 10, m: omen.rats ? rat : tiers[1]![below(rng, tiers[1]!.length)]!, n: 10 + more, g: 0, o: 0, p: "ring", h: 60 });
  for (let s = 1; s < 50; s++) {
    const boss = s >= 38;
    if (boss && s % 2) continue;
    const pool = s < 15 ? tiers[1]! : s < 28 ? [...tiers[1]!, ...tiers[2]!] : [...tiers[2]!, ...tiers[3]!];
    const tough = !omen.rats && (s >= 15 && (s & 1) === 0);
    const m = tough ? pool[below(rng, pool.length)]! : omen.rats ? rat : pool[below(rng, pool.length)]!;
    const n = boss ? 2 : 3 + idiv(s, 7) + more;
    events.push({ t: s * S + 5, m, n, g: 0, o: below(rng, 64), p: "arc", h: tough ? 0 : 55 });
  }
  for (const s of [8, 16, 24, 32]) events.push({ t: s * S + 15, m: swarm(), n: 16 + (s >> 1) + more, g: 0, o: below(rng, 64), p: "arc", h: 40 });
  const elites = [MONSTER_INDEX.get("ogre_brute")!, MONSTER_INDEX.get("mire_hag")!];
  for (const s of [22, ...(omen.elites ?? [])]) events.push({ t: s * S, m: elites[below(rng, 2)]!, n: 1, g: 0, o: below(rng, 64), p: "arc" });
  return events.sort((a, b) => a.t - b.t || a.m - b.m);
}

/** The combo multiplier (tenths) of a combo: x1, then +0.5 every 8 kills, up to x5. */
export const comboMult = (combo: number): number => imin(50, 10 + 5 * idiv(combo, 8));

/** When the frenzy starts: 0:50, or sooner when the Crypt Lord falls sooner (a fast kill buys a longer frenzy). */
export const frenzyAt = (run: Pick<RunState, "bossDown" | "bossTick">): number => (run.bossDown ? imin(run.bossTick, RUSH_FRENZY_AT) : RUSH_FRENZY_AT);
const FRENZY_EVERY = 75;

/** The rush's own step: during the frenzy, a ring of trash around the hero every 2.5 seconds (rats on the Rat King's day). */
function rushTick(run: RunState): void {
  const at = frenzyAt(run);
  if (run.tick < at || (run.tick - at) % FRENZY_EVERY !== 0 || run.tick >= RUSH_END_AT - STEPS_PER_SECOND) return;
  const omen = omenDef(run.rush!.omen)!;
  const rng = stream(run.seed, WAVE, 5, run.tick);
  const pool = MONSTERS.map((m, i) => ({ m, i })).filter((e) => (e.m.tier === 0 || e.m.tier === 1) && !e.m.zone).map((e) => e.i);
  const k = omen.rats ? MONSTER_INDEX.get("crypt_rat")! : pool[below(rng, pool.length)]!, n = 14 + (omen.rats ? 2 : 0);
  for (let i = 0; i < n; i++) { const a = idiv(64 * i, n); spawnMonster(run, k, run.x + ((COS(a) * 300 * SUB) >> 10), run.y + ((SINE(a) * 300 * SUB) >> 10), 35); }
}

/** A kill in the rush: the combo grows (or starts again), and the kill earns its points times the multiplier (doubled in the frenzy). */
function rushKill(run: RunState, m: Monster): void {
  const r = run.rush!;
  r.combo = run.tick <= r.comboUntil ? r.combo + 1 : 1;
  r.comboUntil = run.tick + COMBO_STEPS;
  if (r.combo > r.best) r.best = r.combo;
  r.mult = comboMult(r.combo);
  const base = m.boss ? 0 : m.elite ? 250 : m.trash ? 10 : 10 * MONSTERS[m.k]!.xp;
  const bonus = 100 + (omenDef(r.omen)!.points ?? 0);
  r.points += idiv(base * r.mult * bonus * (run.tick >= frenzyAt(run) ? 2 : 1), 1000);
}

/** A hit in the rush halves the combo and counts toward the 10-second strip. */
function rushHurt(run: RunState, lost: number): void {
  const r = run.rush!;
  r.lost[imin(5, idiv(run.tick, 10 * STEPS_PER_SECOND))]! += lost;
  r.combo >>= 1;
  r.mult = comboMult(r.combo);
}

/**
 * The rush's score: kill points, the Crypt Lord (2,500 plus 40 a second before 1:00; the run goes on in a frenzy until then),
 * 500 for being alive when the crypt shuts.
 */
function rushScore(run: RunState): number {
  let score = run.rush!.points;
  if (run.bossDown) score += 2500 + 40 * idiv(RUSH_END_AT - run.bossTick, STEPS_PER_SECOND);
  if (run.phase === "done" && run.alive) score += 500;
  return score;
}

/** Class feats that act on a timer: a heal every 12 s, a burst around the hero every 6 s (frost also slows). */
function tickFeats(run: RunState): void {
  const st = run.featState;
  if (!run.feats || !st) return;
  const mend = featVal(run, "pulseHeal");
  if (mend && run.tick >= st.pulseAt) { st.pulseAt = run.tick + 12 * STEPS_PER_SECOND; heal(run, mend); run.effects.push({ k: "heal", x: run.x, y: run.y, r: 0, d: 0, ttl: 20 }); }
  const nova = featVal(run, "nova");
  if (nova && run.tick >= st.novaAt) {
    st.novaAt = run.tick + 6 * STEPS_PER_SECOND;
    const reach = idiv(110 * SUB * areaPct(run), 100), w = WEAPON_INDEX.get(heroOf(run).weapon)!, frost = run.feats.some((x) => x.id === "winters_breath");
    near(run.monsters, run.x, run.y, reach + BIGGEST, (m) => {
      const dx = m.x - run.x, dy = m.y - run.y, rr = reach + m.r;
      if (dx * dx + dy * dy > rr * rr) return;
      if (frost) m.slowUntil = run.tick + 45;
      hit(run, m, nova, w);
    });
    run.effects.push({ k: "pulse", x: run.x, y: run.y, r: reach, d: 0, ttl: 8 });
  }
}

/** How long a shrine stands, and how long fury, storm and greed last. */
export const SHRINE_LIFE = 20 * STEPS_PER_SECOND;
export const BOON_LIFE: Record<ShrineKind, number> = { fury: 25 * STEPS_PER_SECOND, storm: 25 * STEPS_PER_SECOND, greed: 30 * STEPS_PER_SECOND, blood: 0, chance: 0 };
const boonOn = (run: RunState, k: ShrineKind): boolean => run.boon !== undefined && run.boon.k === k && run.tick < run.boon.until;
/** Raise a shrine at its time (170-280 units from the hero, on a free cell), and give its deal to a hero who steps on it. */
function tickShrines(run: RunState): void {
  if (!run.shrines) return;
  run.shrines.forEach((sh, i) => {
    if (sh.got) return;
    if (run.tick === sh.at) {
      const rng = stream(run.seed, SHRINE, i);
      const a = below(rng, 64), d = (170 + below(rng, 110)) * SUB;
      const x = clamp(run.x + ((COS(a) * d) >> 10), 2 << CELL_SHIFT, ARENA - (2 << CELL_SHIFT)), y = clamp(run.y + ((SINE(a) * d) >> 10), 2 << CELL_SHIFT, ARENA - (2 << CELL_SHIFT));
      [sh.x, sh.y] = freeCell(run, x >> CELL_SHIFT, y >> CELL_SHIFT);
      run.effects.push({ k: "ring", x: sh.x, y: sh.y, r: GOAL_R * 2, d: 0, ttl: 12 });
      return;
    }
    if (run.tick < sh.at || run.tick >= sh.at + SHRINE_LIFE) return;
    const dx = run.x - sh.x, dy = run.y - sh.y;
    if (dx * dx + dy * dy > GOAL_R * GOAL_R) return;
    sh.got = true;
    run.effects.push({ k: "ring", x: sh.x, y: sh.y, r: GOAL_R * 3, d: 0, ttl: 14 });
    if (BOON_LIFE[sh.k]) run.boon = { k: sh.k, until: run.tick + BOON_LIFE[sh.k] };
    if (sh.k === "greed") {
      const m = run.waves.length ? run.waves[0]!.m : 0;
      for (let j = 0; j < 18; j++) { const b = idiv(64 * j, 18); spawnMonster(run, m, run.x + ((COS(b) * 300 * SUB) >> 10), run.y + ((SINE(b) * 300 * SUB) >> 10), 40); }
    } else if (sh.k === "blood") {
      run.hp = imax(1, run.hp - idiv(run.maxHp * 30, 100));
      run.effects.push({ k: "pulse", x: run.x, y: run.y, r: GOAL_R * 2, d: 0, ttl: 12 });
      run.xp += run.xpNext; // the step's end deals the cards
    } else if (sh.k === "chance") {
      const rng = stream(run.seed, SHRINE, i, 1);
      if (below(rng, 2) === 0) {
        run.hp = run.maxHp;
        openChest(run, { x: sh.x, y: sh.y } as Monster);
      } else {
        let k = -1;
        for (const e of run.waves) if (MONSTERS[e.m]!.tier === 4) { k = e.m; break; }
        if (k < 0) for (const e of run.waves) if (MONSTERS[e.m]!.tier === 3) { k = e.m; break; }
        if (k >= 0) spawnMonster(run, k, sh.x, sh.y - 120 * SUB);
        run.effects.push({ k: "warn", x: sh.x, y: sh.y, r: GOAL_R * 2, d: 1, ttl: 20 });
      }
    }
  });
}

const GOAL_R = 52 * SUB;
/** A free cell's centre near (cx, cy), searching outwards (the edge cells are walls on a hand-made map). */
function freeCell(run: RunState, cx: number, cy: number): [number, number] {
  for (let d = 0; d < CELLS; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x < 1 || y < 1 || x >= CELLS - 1 || y >= CELLS - 1 || run.blocked[y * CELLS + x] === 1) continue;
    return [(x << CELL_SHIFT) + (1 << (CELL_SHIFT - 1)), (y << CELL_SHIFT) + (1 << (CELL_SHIFT - 1))];
  }
  return [ARENA >> 1, ARENA >> 1];
}
/** Lay out an objective stage: the hero starts at the bottom and the gate stands at the top, or four rune stones, one a corner. */
function placeGoal(run: RunState, goal: "gate" | "relics"): void {
  const rng = stream(run.seed, GOAL, 0);
  if (run.mods?.blitz) { // a minute leaves no time to cross the map: a short dash, or four stones close around
    if (goal === "gate") [run.x, run.y] = freeCell(run, 12, 18);
    const spots = goal === "gate" ? [[7 + below(rng, 11), 6]] : [[7, 8], [17, 7], [8, 17], [16, 17]].map(([x, y]) => [x! + below(rng, 2), y! + below(rng, 2)]);
    run.objs = spots.map(([cx, cy]) => { const [x, y] = freeCell(run, cx!, cy!); return { k: goal === "gate" ? "gate" as const : "relic" as const, x, y, got: false }; });
    return;
  }
  if (goal === "gate") {
    [run.x, run.y] = freeCell(run, 12, 22);
    const [x, y] = freeCell(run, 4 + below(rng, 17), 2);
    run.objs = [{ k: "gate", x, y, got: false }];
  } else {
    run.objs = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = freeCell(run, (i & 1 ? 16 : 3) + below(rng, 6), (i & 2 ? 16 : 3) + below(rng, 6));
      run.objs.push({ k: "relic", x, y, got: false });
    }
  }
}
/** Claim what a hero at (x, y) touches; true when the stage's objective is done. */
function claimGoals(run: RunState, spots: number[]): void {
  if (!run.objs) return;
  for (const o of run.objs) {
    if (o.got) continue;
    for (let i = 0; i + 1 < spots.length; i += 2) {
      const dx = spots[i]! - o.x, dy = spots[i + 1]! - o.y;
      if (dx * dx + dy * dy > GOAL_R * GOAL_R) continue;
      o.got = true;
      run.effects.push({ k: "ring", x: o.x, y: o.y, r: GOAL_R * 2, d: 0, ttl: 10 }, { k: "heal", x: o.x, y: o.y, r: 0, d: 0, ttl: 30 });
      if (o.k === "relic" && !partyTargets) heal(run, 15);
      if (run.blitz) run.blitz.charge += o.k === "relic" ? 15 : 60; // the way to it charges the PULL
      break;
    }
  }
}
const goalDone = (run: RunState): boolean => !run.objs || run.objs.every((o) => o.got);

/**
 * Add Trash Pull's campaign monsters, bosses and arenas (each marked `zone`, so the daily crypt never draws them; the daily
 * lists above are fixed at load). Ids already known are skipped, so calling it twice changes nothing.
 */
export function addCampaignContent(content: { monsters: MonsterDef[]; bosses: BossDef[]; arenas: { id: string; name: Text }[] }): void {
  for (const m of content.monsters) if (!MONSTER_INDEX.has(m.id)) { MONSTER_INDEX.set(m.id, MONSTERS.length); MONSTERS.push({ ...m, zone: true }); }
  for (const b of content.bosses) if (!BOSSES.some((x) => x.id === b.id)) BOSSES.push({ ...b, zone: true });
  for (const a of content.arenas) if (!ARENAS.some((x) => x.id === a.id)) ARENAS.push({ ...a, zone: true });
}

/** The monster list's index of a monster id (for building a spawn schedule). */
export const monsterIndex = (id: string): number => { const i = MONSTER_INDEX.get(id); if (i === undefined) throw new Error(`No such monster: ${id}`); return i; };

/**
 * Experience from level n to n + 1 (engine 3): 2 for the first card (about 12 s in), then n * n + 7n - 6 (12, 24, 38, 54, 72, ...),
 * so a good run sees about 11 card screens before the boss instead of 18: fewer, bigger choices (section 5c).
 */
export const xpFor = (level: number): number => (level <= 1 ? 2 : level * level + 7 * level - 6);

// ---- stats from the hero and passives ----

/** What one level of each relic adds (engine 3), for the cards: percent, or Health / armour points. */
export const PASSIVE_STEP: Record<PassiveId, number> = { whetstone: 15, hourglass: 10, swift_boots: 10, heart_charm: 20, iron_skin: 1, lodestone: 25, grave_dust: 15, lucky_coin: 4,
  frost_sigil: 12, spirit_bell: 15 };
const passiveLevel = (run: RunState, id: PassiveId): number => { for (const p of run.passives) if (p.id === id) return p.level; return 0; };
const heroOf = (run: RunState): HeroDef => heroDef(run.hero)!;
/** The bear's armour, the light circle's reach (units). */
const BEAR_ARMOUR = 4;
export const LIGHT_R = 115, SUN_R = 130, TRAP_R = 70;
export const isBear = (run: Pick<RunState, "pow" | "tick">): boolean => !!run.pow && run.tick < run.pow.bear;
/** The other heroes of a party's fight (Mercy heals them); none in a solo run. */
let partyFriends: PartyMember[] | null = null;
/** The light circles lying in a party's fight: each shields whoever stands in it (none in a solo run). */
let partyLights: PowerState[] | null = null;
const lit = (run: RunState, p: PowerState): boolean => { if (run.tick >= p.groundEnd) return false; const dx = run.x - p.gx, dy = run.y - p.gy, r = LIGHT_R * SUB; return dx * dx + dy * dy < r * r; };
const powerDmg = (run: RunState, p: PowerState): number => p.toll + (run.blitz ? POWER_TUNE[run.hero].dmg : 0) + (lit(run, p) ? featVal(run, "ground") : 0);
const dmgPct = (run: RunState) => 100 + (run.blitz ? BLITZ_HERO[run.hero].dmg : 0) + PASSIVE_STEP.whetstone * passiveLevel(run, "whetstone") + (run.mods ? run.mods.dmg : 0) + (boonOn(run, "fury") ? 60 : 0)
  + (run.feats && run.hp * 2 < run.maxHp ? featVal(run, "berserk") : 0)
  + (run.pow ? powerDmg(run, run.pow) : 0);
const cdPct = (run: RunState) => { const quick = run.pow && run.pow.run ? idiv(featVal(run, "momentum") * run.pow.run, 120) : 0; return quick ? idiv(100 * cdBase(run), 100 + quick) : cdBase(run); };
const cdBase = (run: RunState) => imax(boonOn(run, "storm") ? 26 : 40, 100 - heroOf(run).haste - PASSIVE_STEP.hourglass * passiveLevel(run, "hourglass") - (run.mods ? run.mods.haste : 0) - (boonOn(run, "storm") ? 35 : 0)
  - (run.blitz ? BLITZ_HERO[run.hero].haste + (run.tick >= run.mods!.blitz!.frenzy ? 20 : 0) : 0));
const areaPct = (run: RunState) => 100 + PASSIVE_STEP.grave_dust * passiveLevel(run, "grave_dust") + (run.mods ? run.mods.area : 0) + (run.blitz ? BLITZ_HERO[run.hero].area : 0);
const critPct = (run: RunState) => heroOf(run).crit + PASSIVE_STEP.lucky_coin * passiveLevel(run, "lucky_coin") + (run.mods ? run.mods.crit : 0) + featVal(run, "crit");
const armour = (run: RunState) => heroOf(run).armour + PASSIVE_STEP.iron_skin * passiveLevel(run, "iron_skin") + (run.mods ? run.mods.armour : 0) - (boonOn(run, "storm") ? 3 : 0) + (isBear(run) ? BEAR_ARMOUR : 0);
/** Hero speed in sub-units per step. */
const heroSpeed = (run: RunState) => {
  const base = idiv(120 * SUB * heroOf(run).speed * (100 + PASSIVE_STEP.swift_boots * passiveLevel(run, "swift_boots")), 30 * 100 * 100);
  return run.mods ? idiv(base * (100 + run.mods.speed), 100) : base;
};
const pickup = (run: RunState) => idiv(100 * SUB * (100 + PASSIVE_STEP.lodestone * passiveLevel(run, "lodestone") + (run.mods ? run.mods.pickup : 0)), 100);
/** When the boss comes, when the run ends and when the monsters enrage (the daily crypt: 4:00, 6:00, 5:00). */
// a one-minute fight's boss never waits for the objective: done, it comes at once (and hurt, spawnBoss); not done, at its time
const bossAtOf = (run: RunState) => (run.blitz && run.objs ? (goalDone(run) ? idiv(run.mods!.bossAt * 2, 5) : run.mods!.bossAt) : run.mods ? (goalDone(run) ? (run.objs ? run.mods.bossAt >> 1 : run.mods.bossAt) : 1_000_000_000) : BOSS_AT);
const endAtOf = (run: RunState) => (run.mods ? run.mods.endAt : END_AT);
const enrageAtOf = (run: RunState) => (run.rush ? frenzyAt(run) : run.blitz ? run.mods!.blitz!.fuse : run.mods ? run.mods.endAt - 60 * STEPS_PER_SECOND : ENRAGE_AT);

// ---- offers ----

export const RARE_PCT = 20;
const POOL: { kind: "weapon" | "passive"; id: string }[] = [...WEAPONS.map((w) => ({ kind: "weapon" as const, id: w.id })), ...PASSIVES.map((p) => ({ kind: "passive" as const, id: p.id }))];
/** The crypt's pool, then the arsenal's cards (RunMods.arsenal): the first sixteen keep their places. */
const ARSENAL_POOL: { kind: "weapon" | "passive"; id: string }[] = [...POOL, ...ARSENAL_WEAPONS.map((w) => ({ kind: "weapon" as const, id: w.id })), ...ARSENAL_PASSIVES.map((p) => ({ kind: "passive" as const, id: p.id }))];

/** The level-up offer: a shuffle drawn from (seed, level, reroll), then the first 3 cards you can take, in that order. */
export function offersFor(run: Pick<RunState, "seed" | "weapons" | "passives"> & { hero?: HeroId; feats?: RunState["feats"]; mods?: Pick<RunMods, "locked" | "feats" | "arsenal" | "powers"> | undefined }, level: number, reroll: number): Offer[] {
  if (run.mods?.powers && run.hero) return classHand({ ...run, hero: run.hero, mods: run.mods }, level, reroll);
  const locked = run.mods?.locked;
  const rng = stream(run.seed, OFFER, level, reroll);
  // class feats and the arsenal join the shuffle only in runs whose mods ask for them (the daily crypt's pool and order are unchanged)
  const feats = run.mods?.feats;
  const base = run.mods?.arsenal ? ARSENAL_POOL : POOL;
  const pool: { kind: "weapon" | "passive" | "feat"; id: string }[] = feats?.length ? [...base, ...feats.map((id) => ({ kind: "feat" as const, id }))] : base;
  const order = pool.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = below(rng, i + 1); const tmp = order[i]!; order[i] = order[j]!; order[j] = tmp; }
  const offers: Offer[] = [];
  for (const i of order) {
    const entry = pool[i]!;
    if (entry.kind === "feat") {
      const owned = run.feats?.find((x) => x.id === entry.id);
      if (!owned || owned.level < FEAT_MAX) offers.push({ kind: "feat", id: entry.id, level: owned ? owned.level + 1 : 1 });
    } else if (entry.kind === "weapon") {
      const owned = run.weapons.find((w) => w.id === entry.id);
      if (owned ? owned.level < MAX_LEVEL : run.weapons.length < MAX_SLOTS && !locked?.includes(entry.id)) offers.push({ kind: "weapon", id: entry.id as WeaponId, level: owned ? owned.level + 1 : 1 });
    } else {
      const owned = run.passives.find((p) => p.id === entry.id);
      if (owned ? owned.level < MAX_LEVEL : run.passives.length < MAX_SLOTS && !locked?.includes(entry.id)) offers.push({ kind: "passive", id: entry.id as PassiveId, level: owned ? owned.level + 1 : 1 });
    }
    if (offers.length === 3) break;
  }
  // rare cards: about one card in five skips a level (drawn after the shuffle, from the same stream, so the offer stays a pure
  // function of seed, level, reroll and what you hold)
  for (const offer of offers) {
    if (below(rng, 100) < RARE_PCT && offer.level < (offer.kind === "feat" ? FEAT_MAX : MAX_LEVEL)) { offer.level++; offer.rare = true; }
  }
  return offers;
}

function heal(run: RunState, n: number): void {
  const over = run.hp + n - run.maxHp, full = over > 0 && run.pow ? featVal(run, "overheal") : 0;
  if (full && run.pow!.shield < idiv(run.maxHp * full, 100)) run.pow!.shield = imin(idiv(run.maxHp * full, 100), run.pow!.shield + over);
  run.hp = imin(run.maxHp, run.hp + n);
}
/** Health drawn from blows and kills. A one-minute fight's horde would make it endless, so there it gives at most 1% of the hero's
 * Health every two thirds of a second. */
function sip(run: RunState, n: number): void {
  const b = run.blitz;
  if (!b) { heal(run, n); return; }
  if (run.tick >= b.sipUntil) { b.sipUntil = run.tick + 20; b.sipped = 0; }
  const give = imin(n, imax(1, idiv(run.maxHp, 100)) - b.sipped);
  if (give > 0) { b.sipped += give; heal(run, give); }
}

function checkLevel(run: RunState): void {
  if (run.blitz) { checkCards(run); return; }
  while (run.phase === "play" && run.xp >= run.xpNext) {
    run.xp -= run.xpNext;
    run.level++;
    run.xpNext = run.rush ? rushXpFor(run.level) : xpFor(run.level);
    run.rerolled = false;
    run.offers = offersFor(run, run.level, 0);
    if (run.offers.length) { run.phase = "levelup"; run.effects.push({ k: "levelup", x: run.x, y: run.y, r: 0, d: 0, ttl: 20 }); }
    else heal(run, 20);
  }
}

function awaken(run: RunState): void {
  for (const w of run.weapons) if (!w.awake && w.level === MAX_LEVEL && passiveLevel(run, weaponDef(w.id)!.pair) > 0) w.awake = true;
}

function grant(run: RunState, offer: Offer): void {
  if (offer.kind === "feat") {
    run.feats ??= [];
    run.featState ??= { kills: 0, shieldAt: 0, pulseAt: run.tick + 12 * STEPS_PER_SECOND, novaAt: run.tick + 6 * STEPS_PER_SECOND, drain: 0 };
    const owned = run.feats.find((x) => x.id === offer.id);
    const def = featDef(offer.id)!;
    if (def.fx === "maxhp") { const gained = def.vals[offer.level - 1]! - (owned ? def.vals[owned.level - 1]! : 0); run.maxHp += gained; heal(run, gained); }
    if (owned) owned.level = offer.level; else run.feats.push({ id: offer.id, level: offer.level });
    return;
  }
  if (offer.kind === "weapon") {
    const owned = run.weapons.find((w) => w.id === offer.id);
    if (owned) owned.level = offer.level; else run.weapons.push({ id: offer.id, level: offer.level, cd: 10, awake: false });
    if (offer.awake) for (const w of run.weapons) if (w.id === offer.id) w.awake = true;
  } else {
    const owned = run.passives.find((p) => p.id === offer.id);
    const gained = offer.level - (owned ? owned.level : 0);
    if (owned) owned.level = offer.level; else run.passives.push({ id: offer.id, level: offer.level });
    if (offer.id === "heart_charm") { run.maxHp += PASSIVE_STEP.heart_charm * gained; heal(run, PASSIVE_STEP.heart_charm * gained); }
  }
  awaken(run);
}

/** Take level-up card `index` (0-2). Throws when there is no such choice. */
export function choose(run: RunState, index: number): RunState {
  const live = !!run.blitz && run.phase === "play" && run.offers.length > 0;
  if (run.phase !== "levelup" && !live) throw new Error("No level-up to choose from.");
  if (!Number.isInteger(index) || index < 0 || index >= run.offers.length) throw new Error("No such choice.");
  const card = run.offers[index]!;
  grant(run, card);
  run.log.picks.push(index);
  run.offers = [];
  if (live) { cardBurst(run, card.kind === "weapon" && card.awake === true); return run; }
  run.phase = "play";
  checkLevel(run);
  return run;
}

/** Use the run's one reroll on the current level-up. Throws when it is spent. */
export function reroll(run: RunState): RunState {
  const live = !!run.blitz && run.phase === "play" && run.offers.length > 0;
  if ((run.phase !== "levelup" && !live) || run.rerollsLeft < 1) throw new Error("No reroll left.");
  run.rerollsLeft--;
  run.rerolled = true;
  run.log.rerolls.push(run.log.picks.length);
  if (live) run.blitz!.cards--; // the same hand, dealt again
  const fresh = live ? blitzOffers(run, 1 + run.log.rerolls.length) : offersFor(run, run.level, 1);
  if (live) run.blitz!.cards++;
  if (fresh.length) run.offers = fresh;
  return run;
}

// ---- spatial grid (scratch, rebuilt every step; never part of the state) ----

const gridHead = new Int32Array(CELLS * CELLS);
let gridNext = new Int32Array(256);
const cellOf = (v: number) => clamp(v >> CELL_SHIFT, 0, CELLS - 1);
function buildGrid(monsters: Monster[]): void {
  gridHead.fill(-1);
  if (gridNext.length < monsters.length) gridNext = new Int32Array(monsters.length * 2);
  for (let i = 0; i < monsters.length; i++) {
    const c = cellOf(monsters[i]!.y) * CELLS + cellOf(monsters[i]!.x);
    gridNext[i] = gridHead[c]!;
    gridHead[c] = i;
  }
}
/** Calls fn for every live monster whose cell is within `reach` sub-units of (x, y); stops when fn returns true. */
function near(monsters: Monster[], x: number, y: number, reach: number, fn: (m: Monster) => boolean | void): void {
  const x0 = cellOf(x - reach), x1 = cellOf(x + reach), y0 = cellOf(y - reach), y1 = cellOf(y + reach);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    for (let i = gridHead[cy * CELLS + cx]!; i >= 0; i = gridNext[i]!) {
      const m = monsters[i]!;
      if (!m.dead && fn(m) === true) return;
    }
  }
}
const BIGGEST = 48 * SUB;

const isBlocked = (run: RunState, x: number, y: number) =>
  x < 0 || y < 0 || x >= ARENA || y >= ARENA || run.blocked[(y >> CELL_SHIFT) * CELLS + (x >> CELL_SHIFT)] === 1;

// ---- combat ----

function hit(run: RunState, m: Monster, base: number, w: number): void {
  if (m.dead) return;
  const hero = heroOf(run);
  let dmg = idiv(base * (dmgPct(run) + (w === WEAPON_INDEX.get(hero.weapon) ? hero.sig : 0)), 100);
  if (run.blitz && ALL_WEAPONS[w]!.id !== hero.weapon) { const share = BLITZ_SPELL[ALL_WEAPONS[w]!.id]; if (share) dmg = imax(1, idiv(dmg * share, 100)); }
  const crit = critPct(run);
  if (crit > 0) { const rng = { s: run.fx }; if (below(rng, 100) < crit) dmg *= 2; run.fx = rng.s; }
  if (m.boss && run.wards) dmg = imax(1, idiv(dmg, 5));
  // the arsenal's Rime Sigil: slowed or frozen monsters take more (no relic, no change: the daily crypt never holds it)
  if (run.tick < m.slowUntil || (m.frozen !== undefined && run.tick < m.frozen)) { const sig = passiveLevel(run, "frost_sigil"); if (sig) dmg += idiv(dmg * PASSIVE_STEP.frost_sigil * sig, 100); }
  if (run.pow) {
    // Frozen Heap's ice makes them brittle; what a warlock hits rots
    if (m.frozen !== undefined && run.tick < m.frozen && !m.bind && run.hero === "mage") dmg += dmg >> 1;
    if (!rotting && featVal(run, "curse")) m.curse = run.tick + CURSE_STEPS;
  }
  // a one-minute fight's boss is a fight, never a flash: it can't fall faster than BOSS_LEAST allows
  if (run.blitz && m.boss) { const floor = m.maxHp - idiv(m.maxHp * (run.tick - run.blitz.landed + 15), BOSS_LEAST); if (m.hp - dmg < floor) dmg = imax(0, m.hp - floor); }
  m.hp -= dmg;
  run.dealt[w] = (run.dealt[w] ?? 0) + dmg;
  if (run.feats && run.featState) {
    const cut = featVal(run, "execute");
    if (cut && m.hp > 0 && !m.elite && !m.boss && !m.ward && m.hp * 100 < m.maxHp * cut) m.hp = 0;
    const per = featVal(run, "lifesteal");
    if (per) { run.featState.drain += dmg; if (run.featState.drain >= per) { sip(run, idiv(run.featState.drain, per)); run.featState.drain %= per; } }
  }
  if (m.hp <= 0) kill(run, m);
  else if (run.blitz && !m.boss && !m.ward) shove(run, m, m.elite ? 1 : 5);
}

const CURSE_STEPS = 3 * STEPS_PER_SECOND;
let rotting = false;
let bursting = false;
function kill(run: RunState, m: Monster): void {
  m.dead = true;
  if (run.pow && !run.blitz) run.pow.kills += m.elite ? 10 : 1;
  if (run.rush) rushKill(run, m);
  if (run.blitz) {
    const b = run.blitz;
    b.combo = run.tick <= b.comboUntil ? b.combo + 1 : 1;
    b.comboUntil = run.tick + COMBO_STEPS;
    if (b.combo > b.best) b.best = b.combo;
    b.charge += m.elite ? 10 : 1;
  }
  if (m.boss) { run.bossDown = true; run.bossTick = run.tick; return; }
  if (run.feats && run.featState) {
    const every = featVal(run, "killHeal");
    if (every && ++run.featState.kills >= every) { run.featState.kills = 0; sip(run, 4); }
    const burst = featVal(run, "explode");
    // a kill's burst hurts the monsters around it, but a monster the burst kills does not burst again
    if (burst && !bursting) {
      bursting = true;
      const w = WEAPON_INDEX.get(heroOf(run).weapon)!, reach = 60 * SUB;
      near(run.monsters, m.x, m.y, reach + BIGGEST, (o) => { if (o === m || o.dead) return; const dx = o.x - m.x, dy = o.y - m.y, rr = reach + o.r; if (dx * dx + dy * dy <= rr * rr) hit(run, o, burst, w); });
      run.effects.push({ k: "pulse", x: m.x, y: m.y, r: reach, d: 0, ttl: 6 });
      bursting = false;
    }
  }
  if (m.ward) run.wards = imax(0, (run.wards ?? 0) - 1);
  if (run.mods && MONSTERS[m.k]!.skill === "burst") mark(run, m.x, m.y, 50 * SUB, m.dmg, 25);
  if (m.elite) {
    run.elites++;
    openChest(run, m);
  } else run.kills++;
  if (m.trash && !run.blitz && m.id % 3 !== 0) return;
  const v = MONSTERS[m.k]!.xp;
  if (run.shards.length >= MAX_SHARDS) run.shards[0]!.v += v;
  else run.shards.push({ x: m.x, y: m.y, v, pull: false });
}

function openChest(run: RunState, m: Monster): void {
  const rng = stream(run.seed, CHEST, run.chests++);
  const items: Offer[] = [];
  for (const w of run.weapons) if (w.level < MAX_LEVEL) items.push({ kind: "weapon", id: w.id, level: w.level + 1 });
  for (const p of run.passives) if (p.level < MAX_LEVEL) items.push({ kind: "passive", id: p.id, level: p.level + 1 });
  // engine 3: a chest raises two different things you hold by a level each, with no card screen (one of them twice when it is
  // the only thing that can still grow)
  if (items.length) {
    const first = items.splice(below(rng, items.length), 1)[0]!;
    grant(run, first);
    const second = items.length ? items[below(rng, items.length)]! : first.level < MAX_LEVEL ? { ...first, level: first.level + 1 } : null;
    if (second) grant(run, second);
  }
  heal(run, 30);
  run.effects.push({ k: "chest", x: m.x, y: m.y, r: 0, d: 0, ttl: 30 });
}

function hurtHero(run: RunState, dmg: number, by: string): void {
  if (dmg <= 0 || run.phase === "done" || (run.pow && run.tick < run.pow.smoke)) return;
  // one-minute fights: no blow lands for a moment after cards are dealt, during a PULL, or right after the last one
  if (run.blitz) { if (run.tick < run.blitz.safe) return; run.blitz.safe = run.tick + BLITZ_SAFE; run.blitz.combo >>= 1; }
  if (run.feats && run.featState) {
    const every = featVal(run, "shield");
    if (every && run.tick >= run.featState.shieldAt) { run.featState.shieldAt = run.tick + every * STEPS_PER_SECOND; run.effects.push({ k: "ring", x: run.x, y: run.y, r: 40 * SUB, d: 0, ttl: 8 }); return; }
    const dodge = featVal(run, "dodge");
    if (dodge && below(stream(run.seed, FEAT, run.tick, run.hp), 100) < dodge) return;
  }
  let lost = imax(1, (boonOn(run, "fury") ? idiv(dmg * 140, 100) : dmg) - armour(run));
  if (run.pow) {
    run.pow.run = 0;
    if (lit(run, run.pow) || partyLights?.some((p) => lit(run, p))) lost = imax(1, idiv(lost * 7, 10));
  }
  if (run.guard) {
    // co-op: the shield of a hero whose player is choosing a card takes it first
    const held = imin(lost, run.guard);
    run.guard -= held; lost -= held;
    if (!lost) return;
  }
  if (run.pow?.shield) {
    const p = run.pow, held = imin(lost, p.shield), burst = featVal(run, "overheal");
    p.shield -= held; lost -= held;
    if (!p.shield) { run.effects.push({ k: "shatter", x: run.x, y: run.y, r: STAR_R * SUB, d: 0, ttl: 10 }); if (burst) p.stars.push({ x: run.x, y: run.y, at: run.tick + 1, dmg: 18 * burst, r: STAR_R }); }
    if (!lost) return;
  }
  run.hp -= lost;
  if (run.rush) rushHurt(run, lost);
  if (run.hp <= 0) { run.hp = 0; run.killedBy = by; }
}

function addShot(run: RunState, w: number, x: number, y: number, dir: number, s: WeaponStats, dmg: number, extra: Partial<Shot> = {}): Shot | null {
  if (run.shots.length >= MAX_SHOTS) return null;
  const speed = idiv(s.speed * SUB, STEPS_PER_SECOND);
  // the arsenal's Spirit Bell: every missile and ground spell lasts longer (no relic, no change)
  const bell = passiveLevel(run, "spirit_bell");
  const shot: Shot = {
    w, x, y, vx: (COS(dir) * speed) >> 10, vy: (SINE(dir) * speed) >> 10, r: idiv(s.area * SUB * areaPct(run), 100), dmg, pierce: s.pierce,
    life: bell ? idiv(s.life * (100 + PASSIVE_STEP.spirit_bell * bell), 100) : s.life, age: 0, hit: [], ground: false, ret: false, ...extra
  };
  run.shots.push(shot);
  return shot;
}

/** Up to n nearest live monsters, nearest first. */
function nearest(run: RunState, x: number, y: number, n: number, maxD2: number): Monster[] {
  const out: Monster[] = [];
  const taken = new Set<number>();
  for (let k = 0; k < n; k++) {
    let best: Monster | null = null, bestD = maxD2;
    for (const m of run.monsters) {
      if (m.dead || taken.has(m.id)) continue;
      const dx = m.x - x, dy = m.y - y, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) break;
    taken.add(best.id);
    out.push(best);
  }
  return out;
}

/** Where the hero swings and throws: at the nearest monster within 250 units, else where they face. */
function aimOf(run: RunState): number {
  const m = nearest(run, run.x, run.y, 1, (250 * SUB) * (250 * SUB))[0];
  return m ? dirOf(m.x - run.x, m.y - run.y) : run.face;
}

function fireWeapons(run: RunState): void {
  const cdScale = cdPct(run), area = areaPct(run);
  for (const owned of run.weapons) {
    const w = WEAPON_INDEX.get(owned.id)!;
    let s = weaponStats(owned.id, owned.level, owned.awake);
    if (run.feats) {
      const more = featFor(run, "count", owned.id), pct = featFor(run, "wdmg", owned.id);
      if (more || pct) s = { ...s, count: s.count + more, dmg: idiv(s.dmg * (100 + pct), 100) };
    }
    // with only their own kind of spells, a shaman's sparks need to reach a crowd from the first second
    if (run.pow && run.blitz && run.hero === "shaman" && owned.id === "chain_spark") s = { ...s, count: s.count + 2 };
    const radius = idiv(s.area * SUB * area, 100);
    if (owned.id === "frost_orbit") { orbit(run, owned, w, s, radius); continue; }
    if (owned.cd > 0) { owned.cd--; continue; }
    const cd = imax(6, idiv(s.cd * cdScale, 100));
    switch (owned.id) {
      case "cleave": {
        const share = run.pow ? featVal(run, "spin") : 0, spin = share > 0 && ++run.pow!.swings % idiv(100, share) === 0;
        const wide = spin ? idiv(radius * 13, 10) : radius;
        const aim = aimOf(run), fx = COS(aim), fy = SINE(aim), r2 = wide * wide;
        near(run.monsters, run.x, run.y, wide + BIGGEST, (m) => {
          const dx = m.x - run.x, dy = m.y - run.y, d2 = dx * dx + dy * dy, reach = wide + m.r;
          if (d2 > reach * reach && d2 > r2) return;
          if (!owned.awake && !spin) { const dot = dx * fx + dy * fy; if (dot < 0 || 4 * dot * dot < d2 * 1024 * 1024) return; }
          hit(run, m, spin ? 3 * s.dmg : s.dmg, w);
        });
        run.effects.push({ k: "swing", x: run.x, y: run.y, r: wide, d: spin ? -2 : owned.awake ? -1 : aim, ttl: 8 });
        break;
      }
      case "ember_bolt": {
        const targets = nearest(run, run.x, run.y, s.count, (600 * SUB) * (600 * SUB));
        if (!targets.length) continue;
        for (let i = 0; i < s.count; i++) {
          const m = targets[i % targets.length]!;
          addShot(run, w, run.x, run.y, (dirOf(m.x - run.x, m.y - run.y) + (i >= targets.length ? 2 * (i - targets.length + 1) : 0)) & 63, s, s.dmg);
        }
        break;
      }
      case "knives": {
        const fans = owned.awake ? [0, 21, 43] : [0], aim = aimOf(run);
        for (const fan of fans) for (let i = 0; i < s.count; i++) {
          const spread = i === 0 ? 0 : (i & 1 ? -2 : 2) * ((i + 1) >> 1);
          addShot(run, w, run.x, run.y, (aim + fan + spread) & 63, s, s.dmg);
        }
        break;
      }
      case "lantern": {
        const r2 = radius * radius;
        let touched = 0;
        near(run.monsters, run.x, run.y, radius + BIGGEST, (m) => {
          const dx = m.x - run.x, dy = m.y - run.y, reach = radius + m.r;
          if (dx * dx + dy * dy > reach * reach && dx * dx + dy * dy > r2) return;
          hit(run, m, s.dmg, w); touched++;
        });
        if (owned.awake && touched) heal(run, 1);
        run.effects.push({ k: "pulse", x: run.x, y: run.y, r: radius, d: 0, ttl: 6 });
        break;
      }
      case "chain_spark": {
        const first = nearest(run, run.x, run.y, 1, (300 * SUB) * (300 * SUB))[0];
        if (!first) continue;
        const pts = [run.x, run.y];
        const seen = new Set<number>();
        let at: Monster | undefined = first;
        for (let j = 0; at && j <= s.count; j++) {
          seen.add(at.id);
          pts.push(at.x, at.y);
          hit(run, at, s.dmg, w);
          const from: Monster = at;
          at = undefined;
          let bestD = radius * radius;
          near(run.monsters, from.x, from.y, radius, (m) => {
            if (seen.has(m.id)) return;
            const dx = m.x - from.x, dy = m.y - from.y, d = dx * dx + dy * dy;
            if (d < bestD) { bestD = d; at = m; }
          });
        }
        run.effects.push({ k: "chain", x: run.x, y: run.y, r: 0, d: 0, ttl: 6, pts });
        break;
      }
      case "bone_spear": {
        for (let i = 0; i < s.count; i++) addShot(run, w, run.x, run.y, (run.face + 32 * i) & 63, s, s.dmg, { ret: owned.awake });
        break;
      }
      case "caltrops": {
        const spots = owned.awake ? [[-60, -60], [60, -60], [-60, 60], [60, 60]] : [[0, 0]];
        for (const [ox, oy] of spots) {
          addShot(run, w, clamp(run.x + ox! * SUB, 0, ARENA - 1), clamp(run.y + oy! * SUB, 0, ARENA - 1), 0, s, s.dmg, { ground: true, vx: 0, vy: 0 });
        }
        break;
      }
      default:
        if (!fireArsenal(run, owned, w, s, radius)) continue;
    }
    owned.cd = cd;
    if (run.pow && owned.id === "ember_bolt" && featVal(run, "meteor") && ++run.pow.casts % 6 === 0) dropStar(run);
  }
}

// ---- the class powers (RunMods.powers): the signatures that act by themselves, and what each class's PULL leaves behind ----

/** A falling star's reach (units), and the steps it takes to land. */
export const STAR_R = 95, STAR_FALL = 18;
/** The Great Bear's claws: their reach (units), and what they do at each level. */
const CLAW_R = 105, CLAWS = [70, 105, 150];
/** How long an ending holds, burns and hides (steps), how far it holds (units), and the sunrise's and a trap's damage. */
const HOLD_STEPS = 60, HOLD_R = 260, SUN_STEPS = 150, SUN_DMG = 30, TRAP_DMG = 160, TRAP_STEPS = 12 * STEPS_PER_SECOND;

/** Everything within `reach` units of a spot takes `dmg` from the hero's own weapon (the monsters' grid must be built). */
function blast(run: RunState, x: number, y: number, reach: number, dmg: number): void {
  const w = WEAPON_INDEX.get(heroOf(run).weapon)!, r = reach * SUB;
  near(run.monsters, x, y, r + BIGGEST, (m) => { const dx = m.x - x, dy = m.y - y, rr = r + m.r; if (dx * dx + dy * dy <= rr * rr) hit(run, m, dmg, w); });
}

/** Falling Star: on the thickest heap in sight. */
function dropStar(run: RunState): void {
  let best = -1, bx = 0, by = 0;
  const sight = 260 * SUB, heap = 85 * SUB;
  for (let i = 0; i < run.monsters.length; i += 5) {
    const c = run.monsters[i]!, dx = c.x - run.x, dy = c.y - run.y;
    if (c.dead || dx * dx + dy * dy > sight * sight) continue;
    let n = c.boss ? 12 : 0;
    near(run.monsters, c.x, c.y, heap, (m) => { n += m.boss ? 12 : m.elite ? 4 : 1; });
    if (n > best) { best = n; bx = c.x; by = c.y; }
  }
  if (best >= 0) run.pow!.stars.push({ x: bx, y: by, at: run.tick + STAR_FALL, dmg: powerValue(powerOf("mage"), run.feats!.find((x) => x.id === "falling_star")!.level, !run.blitz), r: STAR_R });
}

/** What the class's PULL leaves behind (`n`: how many it took). A party has no PULL: there it comes after every SURGE_KILLS kills, with a
 * blow of its own to those close by. */
function classEnding(run: RunState, n: number): void {
  const p = run.pow!, w = WEAPON_INDEX.get(heroOf(run).weapon)!, was = bursting;
  const within = (m: Monster, reach: number) => { const dx = m.x - run.x, dy = m.y - run.y, rr = reach * SUB + m.r; return dx * dx + dy * dy <= rr * rr; };
  const hold = (reach: number, bind: number, all: boolean) => {
    for (const m of run.monsters) if (!m.dead && !m.ward && (all || m.elite || m.boss) && within(m, reach)) { m.frozen = run.tick + HOLD_STEPS; if (bind) m.bind = bind; else delete m.bind; m.vx = 0; m.vy = 0; }
  };
  bursting = true; // the monsters' grid may be out of date here: no blast sets off another
  switch (run.hero) {
    case "warrior": hold(HOLD_R, 1, false); break;
    case "mage": hold(HOLD_R, 0, false); break;
    case "druid": hold(HOLD_R, 2, true); break;
    case "paladin": p.sx = run.x; p.sy = run.y; p.sunEnd = run.tick + SUN_STEPS; break;
    case "hunter": p.traps = [0, 1, 2, 3, 4, 5].map((i) => ({ x: clamp(run.x + ((COS(5 + 11 * i) * 95 * SUB) >> 10), 0, ARENA - 1), y: clamp(run.y + ((SINE(5 + 11 * i) * 95 * SUB) >> 10), 0, ARENA - 1) })); p.trapsEnd = run.tick + TRAP_STEPS; break;
    case "rogue": p.smoke = run.tick + HOLD_STEPS; break;
    case "warlock": p.toll = imin(30, p.toll + idiv(n + 5, 10)); break;
    case "priest": {
      const mend = (who: { hp: number; maxHp: number; pow?: PowerState | undefined }) => {
        const gift = idiv(who.maxHp * 18, 100), missing = who.maxHp - who.hp;
        who.hp += imin(gift, missing);
        if (who.pow && gift > missing) who.pow.shield = imax(who.pow.shield, imin(idiv(who.maxHp * 30, 100), who.pow.shield + gift - missing));
      };
      mend(run);
      if (partyFriends) for (const o of partyFriends) if (o.alive && o.pow !== p) mend(o);
      break;
    }
    case "shaman": {
      let top: Monster | null = null;
      for (const m of run.monsters) if (!m.dead && !m.ward && within(m, 420) && (!top || m.maxHp > top.maxHp)) top = m;
      if (top) { run.effects.push({ k: "bolt", x: top.x, y: top.y, r: 0, d: n, ttl: 12 }); hit(run, top, 60 + 14 * imin(n, 70), w); for (const m of run.monsters) if (m !== top && !m.dead && !m.boss) { const dx = m.x - top.x, dy = m.y - top.y, rr = 110 * SUB + m.r; if (dx * dx + dy * dy <= rr * rr) hit(run, m, 90, w); } }
      break;
    }
  }
  const bear = featVal(run, "bear");
  if (bear) { p.bear = run.tick + bear * STEPS_PER_SECOND; p.claw = 0; }
  bursting = was;
  run.effects.push({ k: "ending", x: run.x, y: run.y, r: HOLD_R * SUB, d: HEROES.findIndex((h) => h.id === run.hero), ttl: 20 });
}

/** One step of a hero's power, after their spells (the monsters' grid is built). */
function tickPowers(run: RunState): void {
  const p = run.pow!;
  if (!run.blitz && p.kills >= SURGE_KILLS) {
    p.kills -= SURGE_KILLS;
    blast(run, run.x, run.y, 130, 60);
    classEnding(run, SURGE_KILLS);
  }
  // the endings
  if (run.tick < p.sunEnd && (p.sunEnd - run.tick) % 10 === 0) blast(run, p.sx, p.sy, SUN_R, SUN_DMG);
  if (p.traps.length) {
    if (run.tick >= p.trapsEnd) p.traps = [];
    else {
      const sprung = p.traps.filter((q) => { let on = false; near(run.monsters, q.x, q.y, 24 * SUB + BIGGEST, (m) => { const dx = m.x - q.x, dy = m.y - q.y, rr = 24 * SUB + m.r; return (on = dx * dx + dy * dy <= rr * rr); }); return on; });
      if (sprung.length && run.tick >= p.trapsEnd - TRAP_STEPS + 20) for (const q of sprung.slice(0, 2)) { p.traps = p.traps.filter((o) => o !== q); blast(run, q.x, q.y, TRAP_R, TRAP_DMG); run.effects.push({ k: "star", x: q.x, y: q.y, r: TRAP_R * SUB, d: 1, ttl: 12 }); }
    }
  }
  for (const s of p.stars) if (run.tick >= s.at) { blast(run, s.x, s.y, s.r, s.dmg); if (run.hero === "mage") run.effects.push({ k: "star", x: s.x, y: s.y, r: s.r * SUB, d: 0, ttl: 12 }); }
  if (p.stars.length) p.stars = p.stars.filter((s) => s.at > run.tick);
  if (!run.feats) return;
  // the signatures
  const def = powerOf(run.hero), power = run.feats.find((x) => x.id === def.id);
  if (!power) return;
  const n = powerValue(def, power.level, !run.blitz);
  switch (def.fx) {
    case "ground":
      if (run.tick >= p.groundAt) { p.gx = run.x; p.gy = run.y; p.groundEnd = run.tick + 6 * STEPS_PER_SECOND; p.groundAt = run.tick + 8 * STEPS_PER_SECOND; run.effects.push({ k: "pulse", x: p.gx, y: p.gy, r: LIGHT_R * SUB, d: 0, ttl: 8 }); }
      if (run.tick < p.groundEnd && run.tick % 15 === 0) blast(run, p.gx, p.gy, LIGHT_R, 20);
      break;
    case "momentum": p.run = run.moving ? imin(120, p.run + 1) : imax(0, p.run - 4); break;
    case "overheal": if (run.tick % STEPS_PER_SECOND === 0) p.shield = imax(p.shield, imin(idiv(run.maxHp * n, 100), p.shield + idiv(run.maxHp * 5, 100))); break;
    case "totem":
      if (run.tick >= p.totemAt) {
        p.totemAt = run.tick + 5 * STEPS_PER_SECOND;
        addShot(run, WEAPON_INDEX.get("chain_spark")!, run.x, run.y, 0, { dmg: n, cd: 0, count: 4, area: 14, pierce: 0, speed: 0, life: 300 }, n, { ground: true, vx: 0, vy: 0, a: { k: "totem", spd: 0, turn: 0, dir: 0, zap: 8, every: 10, n: 6, reach: 180 * SUB, chill: 0 } });
      }
      break;
    case "wolf": {
      const prey = nearest(run, p.wx, p.wy, 1, (280 * SUB) * (280 * SUB))[0], hx = run.x - p.wx, hy = run.y - p.wy, stray = hx * hx + hy * hy > (230 * SUB) * (230 * SUB);
      const back = stray || !prey, dx = (back ? run.x : prey.x) - p.wx, dy = (back ? run.y : prey.y) - p.wy, d = isqrt(dx * dx + dy * dy);
      // it comes to heel when there is nothing to hunt
      if (d > (back ? 45 : 14) * SUB) { const go = imin(d, 9 * SUB); p.wx += idiv(dx * go, d); p.wy += idiv(dy * go, d); if (dx) p.wvx = dx > 0 ? 1 : -1; }
      if (p.bite > 0) p.bite--;
      else if (prey && !stray && d < 40 * SUB) { p.bite = 9; blast(run, p.wx, p.wy, 55, n); }
      break;
    }
    case "bear":
      if (!isBear(run)) break;
      if (p.claw > 0) { p.claw--; break; }
      p.claw = 9;
      blast(run, run.x, run.y, CLAW_R, idiv(CLAWS[power.level - 1]! * (run.blitz ? 100 : POWER_TUNE.druid.party), 100));
      run.effects.push({ k: "swing", x: run.x, y: run.y, r: CLAW_R * SUB, d: (run.tick * 5) & 63, ttl: 7 });
      break;
    case "curse":
      if (run.tick % 10) break;
      rotting = true;
      for (const m of run.monsters) {
        if (m.dead || m.curse === undefined || run.tick >= m.curse) continue;
        hit(run, m, n, WEAPON_INDEX.get("caltrops")!);
        // the fallen pass it on to two more
        if (m.dead) { let on = 0; near(run.monsters, m.x, m.y, 90 * SUB, (o) => { if (o.curse === undefined || o.curse <= run.tick) { o.curse = run.tick + CURSE_STEPS; return ++on >= 2; } return false; }); }
      }
      rotting = false;
      break;
  }
}

// ---- the arsenal (Trash Pull 1.3, never the daily crypt) ----

/** The steps between two zaps of a storm totem (awakened, faster). */
const ZAP_EVERY = 20, ZAP_EVERY_AWAKE = 15;
/** Storm totems one hero may have standing; planting one more crumbles the oldest. */
export const MAX_TOTEMS = 3;
/** How long Absolute Zero freezes a monster (bosses and ward crystals are only slowed). */
const FREEZE_STEPS = 36;

/** Fire an arsenal weapon. False when it holds its fire (nothing in reach): its cooldown is not spent. */
function fireArsenal(run: RunState, owned: OwnedWeapon, w: number, s: WeaponStats, radius: number): boolean {
  const spd = idiv(s.speed * SUB, STEPS_PER_SECOND);
  const arm = (k: ArsenalShot["k"], more: Partial<ArsenalShot> = {}): ArsenalShot => ({ k, spd, turn: 0, dir: 0, zap: 0, every: 0, n: 0, reach: 0, chill: 0, ...more });
  switch (owned.id) {
    case "rime_glaive": {
      // thrown at the nearest monster; more glaives fan out (awakened: all around), each turns back at a third of its life
      const first = nearest(run, run.x, run.y, 1, (320 * SUB) * (320 * SUB))[0];
      if (!first) return false;
      const aim = dirOf(first.x - run.x, first.y - run.y);
      for (let i = 0; i < s.count; i++) {
        const dir = owned.awake ? (aim + idiv(64 * i, s.count)) & 63 : (aim + (i === 0 ? 0 : (i & 1 ? -5 : 5) * ((i + 1) >> 1))) & 63;
        const shot = addShot(run, w, run.x, run.y, dir, s, s.dmg, { a: arm("glaive", { chill: owned.awake ? 40 : 0 }) });
        if (shot) shot.a!.turn = idiv(shot.life, 3);
      }
      return true;
    }
    case "frost_nova": {
      const hits: Monster[] = [];
      near(run.monsters, run.x, run.y, radius + BIGGEST, (m) => {
        const dx = m.x - run.x, dy = m.y - run.y, reach = radius + m.r;
        if (dx * dx + dy * dy <= reach * reach) hits.push(m);
      });
      if (!hits.length) return false;
      for (const m of hits) {
        m.slowUntil = imax(m.slowUntil, run.tick + s.life);
        if (owned.awake && !m.boss && !m.ward) { m.frozen = run.tick + FREEZE_STEPS; delete m.bind; m.vx = 0; m.vy = 0; }
        hit(run, m, s.dmg, w);
      }
      run.effects.push({ k: "frost", x: run.x, y: run.y, r: radius, d: owned.awake ? 1 : 0, ttl: 14 });
      return true;
    }
    case "storm_totem": {
      if (!nearest(run, run.x, run.y, 1, (320 * SUB) * (320 * SUB)).length) return false;
      let standing = 0, oldest: Shot | null = null;
      for (const sh of run.shots) if (sh.a?.k === "totem" && sh.w === w && sh.age < sh.life) { standing++; if (!oldest || sh.age > oldest.age) oldest = sh; }
      if (standing >= MAX_TOTEMS && oldest) oldest.age = oldest.life;
      addShot(run, w, run.x, run.y, 0, s, s.dmg, { ground: true, vx: 0, vy: 0, r: 14 * SUB,
        a: arm("totem", { zap: 10, every: owned.awake ? ZAP_EVERY_AWAKE : ZAP_EVERY, n: s.count, reach: radius }) });
      return true;
    }
    case "hunting_spirits": {
      // they leave in a ring, the first straight at the nearest monster, then each hunts on its own
      const first = nearest(run, run.x, run.y, 1, (400 * SUB) * (400 * SUB))[0];
      if (!first) return false;
      const aim = dirOf(first.x - run.x, first.y - run.y);
      for (let i = 0; i < s.count; i++) {
        const dir = (aim + idiv(64 * i, s.count)) & 63;
        addShot(run, w, run.x, run.y, dir, s, s.dmg, { a: arm("spirit", { dir }) });
      }
      return true;
    }
    default: return false;
  }
}

/** Move an arsenal shot one step: a totem's zaps, a glaive's flight out and back, a spirit's hunt; then what it touches. */
function moveArsenalShot(run: RunState, shot: Shot, a: ArsenalShot): void {
  if (a.k === "totem") {
    if (--a.zap > 0) return;
    const targets = nearest(run, shot.x, shot.y, a.n, a.reach * a.reach);
    if (!targets.length) { a.zap = 1; return; } // nothing in reach: look again next step
    a.zap = a.every;
    const pts = [shot.x, shot.y];
    for (const m of targets) { pts.push(m.x, m.y); hit(run, m, shot.dmg, shot.w); }
    run.effects.push({ k: "zap", x: shot.x, y: shot.y, r: 0, d: 0, ttl: 6, pts });
    return;
  }
  if (a.k === "glaive") {
    if (shot.age === a.turn) shot.hit = []; // the way back cuts everything again
    if (shot.age >= a.turn) {
      const dx = run.x - shot.x, dy = run.y - shot.y, d = imax(1, isqrt(dx * dx + dy * dy));
      if (d <= HERO_R + 8 * SUB) { shot.age = shot.life; return; } // caught
      shot.vx = idiv(dx * a.spd, d); shot.vy = idiv(dy * a.spd, d);
    }
  } else if (shot.age % 3 === 1) {
    // a spirit turns (at most a few degrees a look) toward the nearest monster it has not struck yet
    let best: Monster | null = null, bestD = (360 * SUB) * (360 * SUB);
    for (const m of run.monsters) {
      if (m.dead || shot.hit.includes(m.id)) continue;
      const dx = m.x - shot.x, dy = m.y - shot.y, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = m; }
    }
    if (best) {
      const want = dirOf(best.x - shot.x, best.y - shot.y), turn = clamp(((want - a.dir + 96) & 63) - 32, -5, 5);
      a.dir = (a.dir + turn) & 63;
      shot.vx = (COS(a.dir) * a.spd) >> 10; shot.vy = (SINE(a.dir) * a.spd) >> 10;
    }
  }
  shot.x += shot.vx; shot.y += shot.vy;
  if (shot.x < 0 || shot.y < 0 || shot.x >= ARENA || shot.y >= ARENA) {
    shot.x = clamp(shot.x, 0, ARENA - 1); shot.y = clamp(shot.y, 0, ARENA - 1);
    if (a.k === "glaive" && shot.age < a.turn) a.turn = shot.age + 1; // a wall sends a glaive home early
    else if (a.k !== "glaive") { shot.age = shot.life; return; }
  }
  near(run.monsters, shot.x, shot.y, shot.r + BIGGEST, (m) => {
    if (shot.pierce < 0 || shot.hit.includes(m.id)) return;
    const dx = m.x - shot.x, dy = m.y - shot.y, reach = shot.r + m.r;
    if (dx * dx + dy * dy > reach * reach) return;
    shot.hit.push(m.id);
    if (a.chill) m.slowUntil = imax(m.slowUntil, run.tick + a.chill);
    hit(run, m, shot.dmg, shot.w);
    shot.pierce--;
    return shot.pierce < 0;
  });
}

function orbit(run: RunState, owned: OwnedWeapon, w: number, s: WeaponStats, radius: number): void {
  const shard = idiv(14 * SUB * areaPct(run), 100);
  for (let k = 0; k < s.count; k++) {
    const a = (run.tick * 2 + idiv(64 * k, s.count)) & 63;
    const ox = run.x + ((COS(a) * radius) >> 10), oy = run.y + ((SINE(a) * radius) >> 10);
    near(run.monsters, ox, oy, shard + BIGGEST, (m) => {
      if (run.tick < m.hitAt[w]!) return;
      const dx = m.x - ox, dy = m.y - oy, reach = shard + m.r;
      if (dx * dx + dy * dy > reach * reach) return;
      m.hitAt[w] = run.tick + s.cd;
      if (owned.awake) m.slowUntil = run.tick + 60;
      hit(run, m, s.dmg, w);
    });
  }
}

/** One-minute fights: a missile's blow bursts on the monsters packed around the one it struck. */
function splash(run: RunState, m: Monster, dmg: number, w: number): void {
  const reach = 34 * SUB;
  near(run.monsters, m.x, m.y, reach + BIGGEST, (o) => {
    if (o === m) return;
    const dx = o.x - m.x, dy = o.y - m.y, rr = reach + o.r;
    if (dx * dx + dy * dy <= rr * rr) hit(run, o, dmg, w);
  });
}

function moveShots(run: RunState): void {
  for (const shot of run.shots) {
    shot.age++;
    if (shot.a) { moveArsenalShot(run, shot, shot.a); continue; }
    if (shot.ground) {
      if (shot.age % 10 !== 0) continue;
      near(run.monsters, shot.x, shot.y, shot.r + BIGGEST, (m) => {
        const dx = m.x - shot.x, dy = m.y - shot.y, reach = shot.r + m.r;
        if (dx * dx + dy * dy <= reach * reach) hit(run, m, shot.dmg, shot.w);
      });
      continue;
    }
    if (shot.ret && shot.age === shot.life >> 1) { shot.vx = -shot.vx; shot.vy = -shot.vy; shot.hit = []; }
    shot.x += shot.vx; shot.y += shot.vy;
    if (shot.x < 0 || shot.y < 0 || shot.x >= ARENA || shot.y >= ARENA) { shot.age = shot.life; continue; }
    near(run.monsters, shot.x, shot.y, shot.r + BIGGEST, (m) => {
      if (shot.pierce < 0 || shot.hit.includes(m.id)) return;
      const dx = m.x - shot.x, dy = m.y - shot.y, reach = shot.r + m.r;
      if (dx * dx + dy * dy > reach * reach) return;
      shot.hit.push(m.id);
      hit(run, m, shot.dmg, shot.w);
      if (run.blitz) splash(run, m, idiv(shot.dmg * 60, 100), shot.w);
      shot.pierce--;
      return shot.pierce < 0;
    });
  }
  run.shots = run.shots.filter((shot) => shot.age < shot.life && shot.pierce >= 0);
}

// ---- monsters ----

function spawnMonster(run: RunState, k: number, x: number, y: number, trashHp = 0): Monster | null {
  if (run.monsters.length >= MAX_MONSTERS) return null;
  const def = MONSTERS[k]!;
  const minute = idiv(run.tick, 1800);
  let hp = idiv(def.hp * (100 + 12 * minute), 100), dmg = def.dmg + (minute >> 1), spd = idiv(def.speed * SUB * (100 + 3 * minute), 100 * STEPS_PER_SECOND);
  // swarm trash: a share of the Health and 60% of the bite, so a crowd is a mowing, not a wall
  if (trashHp > 0) { hp = imax(1, idiv(hp * trashHp, 100)); dmg = imax(1, idiv(dmg * 60, 100)); }
  if (run.mods) { hp = imax(1, idiv(hp * run.mods.foeHp, 100)); dmg = risen(run, imax(1, idiv(dmg * run.mods.foeDmg, 100))); spd = idiv(spd * run.mods.foeSpeed, 100); }
  const m: Monster = {
    id: run.nextId++, k, x: clamp(x, def.radius * SUB, ARENA - def.radius * SUB), y: clamp(y, def.radius * SUB, ARENA - def.radius * SUB), vx: 0, vy: 0,
    hp, maxHp: hp, dmg, spd, r: def.radius * SUB,
    touch: 0, hitAt: WEAPONS.map(() => 0), slowUntil: 0, shotAt: run.tick + 45, elite: def.tier === 4, boss: false, dead: false, act: 0, actAt: 0, tx: 0, ty: 0
  };
  if (trashHp > 0) m.trash = true;
  run.monsters.push(m);
  return m;
}

function gatePoint(g: number, along: number): [number, number] {
  const a = along * SUB, edge = 24 * SUB;
  return g === 0 ? [a, edge] : g === 1 ? [ARENA - edge, a] : g === 2 ? [a, ARENA - edge] : [edge, a];
}

function spawnWaves(run: RunState): void {
  while (run.wave < run.waves.length && run.waves[run.wave]!.t <= run.tick) {
    const e = run.waves[run.wave++]!;
    const h = e.h ?? 0;
    if (e.p === "ring") {
      for (let i = 0; i < e.n; i++) {
        const a = idiv(64 * i, e.n);
        spawnMonster(run, e.m, run.x + ((COS(a) * 320 * SUB) >> 10), run.y + ((SINE(a) * 320 * SUB) >> 10), h);
      }
    } else if (e.p === "row") {
      for (let i = 0; i < e.n; i++) {
        const [x, y] = gatePoint(e.g, 100 + idiv(1400 * i, imax(1, e.n - 1)));
        spawnMonster(run, e.m, x, y, h);
      }
    } else if (e.p === "arc") {
      // engine 4's crypt rush: a crowd on a quarter circle just off screen, centred on direction o (0-63), so it arrives in seconds
      for (let i = 0; i < e.n; i++) {
        const a = (e.o + idiv(16 * i, imax(1, e.n - 1)) - 8) & 63, d = (300 + 18 * (i & 3)) * SUB;
        spawnMonster(run, e.m, run.x + ((COS(a) * d) >> 10), run.y + ((SINE(a) * d) >> 10), h);
      }
    } else if (e.p === "pack") {
      // a crowd five abreast, rank behind rank, pouring in from one edge toward the middle
      const [gx, gy] = gatePoint(e.g, clamp(e.o, 120, ARENA_UNITS - 120));
      const inX = e.g === 1 ? -1 : e.g === 3 ? 1 : 0, inY = e.g === 0 ? 1 : e.g === 2 ? -1 : 0;
      for (let i = 0; i < e.n; i++) {
        const across = (i % 5) - 2, back = idiv(i, 5);
        const x = gx + (inX ? -inX * back * 22 * SUB : across * 22 * SUB), y = gy + (inY ? -inY * back * 22 * SUB : across * 22 * SUB);
        spawnMonster(run, e.m, x, y, h);
      }
    } else {
      for (let i = 0; i < e.n; i++) {
        const [x, y] = gatePoint(e.g, clamp(e.o + 24 * (i - (e.n >> 1)), 60, ARENA_UNITS - 60));
        spawnMonster(run, e.m, x, y, h);
      }
    }
  }
}

// ---- co-op hooks (set only while a party steps, see stepParty; a solo run never sets them) ----

/** The live heroes' positions (x, y pairs) monsters may chase. */
let partyTargets: number[] | null = null;
/** Hurt every live hero within reach of (x, y) (a boss's leap). */
let partyHurt: ((x: number, y: number, reach: number, dmg: number, by: string) => void) | null = null;
let aimX = 0, aimY = 0;
/** Where monster m goes: the hero in a solo run, the nearest live hero in a party. Sets aimX and aimY. */
function aimAt(run: RunState, m: Monster): void {
  if (!partyTargets) { aimX = run.x; aimY = run.y; return; }
  let best = 0, bestD = -1;
  for (let i = 0; i < partyTargets.length; i += 2) {
    const dx = partyTargets[i]! - m.x, dy = partyTargets[i + 1]! - m.y, d = dx * dx + dy * dy;
    if (bestD < 0 || d < bestD) { bestD = d; best = i; }
  }
  aimX = partyTargets[best]!; aimY = partyTargets[best + 1]!;
}

function moveMonsters(run: RunState): void {
  for (const m of run.monsters) {
    if (m.dead) continue;
    if (m.frozen !== undefined && run.tick < m.frozen) { m.vx = 0; m.vy = 0; continue; } // the arsenal's Absolute Zero
    if (m.boss) { bossAct(run, m); if (m.act === 4 && run.tick < m.actAt) { stepMonster(run, m); continue; } }
    const def = MONSTERS[m.k];
    if (!m.boss && run.mods && def!.skill && monsterSkill(run, m, def!.skill)) { stepMonster(run, m); continue; }
    aimAt(run, m);
    const dx = aimX - m.x, dy = aimY - m.y;
    const aimEvery = m.boss ? 6 : def!.aim ?? 6;
    if ((m.id + run.tick) % aimEvery === 0 || (m.vx === 0 && m.vy === 0)) {
      const d = imax(1, isqrt(dx * dx + dy * dy));
      let spd = m.spd;
      if (run.tick < m.slowUntil) spd >>= 1;
      if (!m.boss && run.tick >= enrageAtOf(run)) spd = idiv(spd * 115, 100);
      const range = !m.boss && def!.range ? def!.range * SUB : 0;
      if (range && d < range) { m.vx = 0; m.vy = 0; }
      else { m.vx = idiv(dx * spd, d); m.vy = idiv(dy * spd, d); }
    }
    if (!m.boss && def!.range && run.tick >= m.shotAt) {
      const d2 = dx * dx + dy * dy, range = (def!.range + 40) * SUB;
      if (d2 < range * range && (m.elite || !manyBolts(run))) {
        m.shotAt = run.tick + (m.elite ? 75 : 120);
        const dir = dirOf(dx, dy), fan = run.mods && def!.skill === "fan";
        for (let j = fan ? -1 : 0; j <= (fan ? 1 : 0); j++) hazard(run, def!.bolt ?? (m.elite ? "hex" : "arrow"), m.x, m.y, (dir + 4 * j) & 63, m.elite ? 170 : 170, m.elite ? 10 : 6, def!.shot! + idiv(run.tick, 1800), 90);
      }
    }
    stepMonster(run, m);
  }
}

/** One-minute fights: the horde's own blasts come a few at a time (none from a PULL's dead), so a red circle still means something. */
const BLITZ_MARKS = 4;
function crowdedMarks(run: RunState): boolean {
  if (!run.blitz) return false;
  if (bursting) return true;
  let n = 0;
  for (const e of run.effects) if (e.k === "warn" && e.d === 1) n++;
  return n >= BLITZ_MARKS;
}

/** One-minute fights: enough of the horde's arrows are in the air already (an elite's always fly). */
function manyBolts(run: RunState): boolean {
  if (!run.blitz) return false;
  let n = 0;
  for (const h of run.hazards) if (h.vx || h.vy) n++;
  return n >= BLITZ_BOLTS;
}

/** A marked blast that lands `delay` steps later (damage already scaled). d: 1 marks a monster's (the boss does not glow). */
function mark(run: RunState, x: number, y: number, r: number, dmg: number, delay: number): void {
  if (run.hazards.length >= MAX_HAZARDS || crowdedMarks(run)) return;
  run.hazards.push({ k: "slam", x, y, vx: 0, vy: 0, r, dmg, life: delay + 1, slow: 0, delay });
  run.effects.push({ k: "warn", x, y, r, d: 1, ttl: delay });
}

/** Campaign monsters' own moves (never the daily crypt): act 5 winding up, 6 charging. True while the move holds the monster. */
function monsterSkill(run: RunState, m: Monster, skill: NonNullable<MonsterDef["skill"]>): boolean {
  if (m.act === 5) {
    if (run.tick < m.actAt) { m.vx = 0; m.vy = 0; return true; }
    m.act = 0;
    if (skill !== "charge") return false;
    const dx = m.tx - m.x, dy = m.ty - m.y, d = imax(1, isqrt(dx * dx + dy * dy)), v = m.spd * 3;
    m.vx = idiv(dx * v, d); m.vy = idiv(dy * v, d);
    m.act = 6; m.actAt = run.tick + imin(30, imax(6, idiv(d, imax(1, v)) + 6));
    return true;
  }
  if (m.act === 6) { if (run.tick < m.actAt) return true; m.act = 0; m.shotAt = run.tick + 150; return false; }
  if (skill === "fan" || skill === "burst" || run.tick < m.shotAt) return false;
  aimAt(run, m);
  const dx = aimX - m.x, dy = aimY - m.y, d2 = dx * dx + dy * dy;
  if (skill === "slam") {
    const reach = 64 * SUB + m.r, near2 = reach + 24 * SUB;
    if (d2 > near2 * near2 || crowdedMarks(run)) return false;
    mark(run, m.x, m.y, reach, idiv(m.dmg * 3, 2), 30);
    m.act = 5; m.actAt = run.tick + 30; m.shotAt = run.tick + 165; m.vx = 0; m.vy = 0;
    return true;
  }
  const lo = 110 * SUB, hi = 330 * SUB;
  if (d2 < lo * lo || d2 > hi * hi || crowdedMarks(run)) return false;
  m.tx = aimX; m.ty = aimY; m.act = 5; m.actAt = run.tick + 24; m.shotAt = run.tick + 180; m.vx = 0; m.vy = 0;
  run.effects.push({ k: "warn", x: m.x, y: m.y, r: m.r * 2, d: 1, ttl: 24 });
  return true;
}

function stepMonster(run: RunState, m: Monster): void {
  const nx = m.x + m.vx, ny = m.y + m.vy;
  if (m.boss || !isBlocked(run, nx, ny)) { m.x = nx; m.y = ny; }
  else if (!isBlocked(run, nx, m.y)) m.x = nx;
  else if (!isBlocked(run, m.x, ny)) m.y = ny;
  else { m.x += m.vy; m.y -= m.vx; } // walk along the obstacle
  m.x = clamp(m.x, m.r, ARENA - m.r); m.y = clamp(m.y, m.r, ARENA - m.r);
}

/** Light pushing apart of monsters that share a grid cell, so the swarm reads as a crowd instead of one blob. */
function separate(run: RunState): void {
  for (let c = 0; c < CELLS * CELLS; c++) {
    let a = gridHead[c]!, count = 0;
    while (a >= 0 && count < 6) {
      const ma = run.monsters[a]!;
      let b = gridNext[a]!, inner = 0;
      while (b >= 0 && inner < 6) {
        const mb = run.monsters[b]!;
        const dx = mb.x - ma.x, dy = mb.y - ma.y, reach = ma.r + mb.r;
        if (dx * dx + dy * dy < reach * reach && !ma.boss && !mb.boss) {
          const px = dx > 0 ? 8 : dx < 0 ? -8 : (ma.id & 1 ? 8 : -8), py = dy > 0 ? 8 : dy < 0 ? -8 : 0;
          ma.x -= px; ma.y -= py; mb.x += px; mb.y += py;
        }
        b = gridNext[b]!; inner++;
      }
      a = gridNext[a]!; count++;
    }
  }
}

function touchHero(run: RunState): void {
  const enrageAt = enrageAtOf(run);
  const enrage = run.tick >= enrageAt ? 100 + 10 * (1 + idiv(run.tick - enrageAt, 450)) : 100;
  // a one-minute fight: the blow counts everyone who is on the hero, so slipping through is cheap and being swarmed is not
  let bite = 100;
  if (run.blitz) {
    let on = 0;
    near(run.monsters, run.x, run.y, HERO_R + BIGGEST + 16 * SUB, (m) => { const dx = m.x - run.x, dy = m.y - run.y, reach = HERO_R + m.r + 6 * SUB; if (!m.boss && dx * dx + dy * dy <= reach * reach) on++; });
    bite = mobbed(imax(1, on));
  }
  near(run.monsters, run.x, run.y, HERO_R + BIGGEST + 16 * SUB, (m) => {
    if (run.tick < m.touch || (m.frozen !== undefined && run.tick < m.frozen)) return;
    const dx = m.x - run.x, dy = m.y - run.y, reach = HERO_R + m.r;
    if (dx * dx + dy * dy > reach * reach) return;
    m.touch = run.tick + 30;
    hurtHero(run, m.boss ? idiv(m.dmg * enrage, 100) : run.blitz ? imax(1, idiv(m.dmg * bite, 100)) : m.dmg, m.boss ? run.boss : MONSTERS[m.k]!.id);
    const thorns = run.feats ? featVal(run, "thorns") : 0;
    if (thorns && !m.dead) hit(run, m, thorns, WEAPON_INDEX.get(heroOf(run).weapon)!);
  });
}

// ---- boss ----

function hazard(run: RunState, k: HazardKind, x: number, y: number, dir: number, speed: number, r: number, dmg: number, life: number, slow = 0, delay = 0): void {
  if (run.hazards.length >= MAX_HAZARDS) return;
  const v = idiv(speed * SUB, STEPS_PER_SECOND);
  run.hazards.push({ k, x, y, vx: (COS(dir) * v) >> 10, vy: (SINE(dir) * v) >> 10, r: r * SUB, dmg: run.mods ? risen(run, imax(1, idiv(dmg * run.mods.foeDmg, 100))) : dmg, life, slow, delay });
}

function spawnBoss(run: RunState): void {
  const def = BOSSES.find((b) => b.id === run.boss)!;
  const hp = run.mods ? idiv(def.hp * run.mods.bossHp, 100) : def.hp, dmg = run.mods ? imax(1, idiv(def.dmg * run.mods.bossDmg, 100)) : def.dmg;
  const m: Monster = {
    id: run.nextId++, k: -1, x: run.objs?.[0]?.k === "gate" ? run.objs[0].x : ARENA >> 1, y: run.objs?.[0]?.k === "gate" ? run.objs[0].y : 60 * SUB, vx: 0, vy: 0, hp, maxHp: hp, dmg, spd: idiv(def.speed * SUB, STEPS_PER_SECOND),
    r: def.radius * SUB, touch: 0, hitAt: WEAPONS.map(() => 0), slowUntil: 0, shotAt: 0, elite: false, boss: true, dead: false, act: 0, actAt: run.tick + 90, tx: 0, ty: 0
  };
  // the crypt rush has no time for a walk: the Crypt Lord rises a short way from the hero, on the side with more room
  // and its roar shatters the swarm (every monster but the elites falls, and counts toward the combo), leaving a duel
  if (run.rush) {
    m.x = run.x; m.y = clamp(run.y + (run.y > ARENA >> 1 ? -240 : 240) * SUB, m.r, ARENA - m.r);
    for (const o of run.monsters) if (!o.dead && !o.elite) { o.hp = 0; kill(run, o); }
    run.effects.push({ k: "pulse", x: run.x, y: run.y, r: 400 * SUB, d: 1, ttl: 18 });
  }
  // a one-minute fight: it lands on the crowd, a short way from the hero, on the side with more room, and the crowd stays
  if (run.blitz) { m.x = clamp(run.x + (run.x > ARENA >> 1 ? -40 : 40) * SUB, m.r, ARENA - m.r); m.y = clamp(run.y + (run.y > ARENA >> 1 ? -210 : 210) * SUB, m.r, ARENA - m.r); m.actAt = run.tick + 45; run.blitz.landed = run.tick; run.blitz.cardAt = run.tick + 75; run.blitz.safe = imax(run.blitz.safe, run.tick + 40); if (run.objs && goalDone(run)) m.hp = idiv(m.maxHp * 3, 4); }
  run.monsters.push(m);
  run.bossSpawned = true;
  run.effects.push({ k: "warn", x: m.x, y: m.y, r: m.r, d: 0, ttl: 45 });
}

/** act: 0 idle, 1 first attack winding up, 2 second attack winding up, 4 dashing. Attacks alternate every 4 seconds. */
function bossAct(run: RunState, m: Monster): void {
  const def = BOSSES.find((b) => b.id === run.boss)!;
  if (m.act === 4) { if (run.tick >= m.actAt) { m.act = 0; m.vx = 0; m.vy = 0; m.actAt = run.tick + 90; } return; }
  if (run.tick < m.actAt) return;
  // a raid boss's attacks change with each third of its Health; every other boss alternates its two
  const list = def.phases ? (def.phases[m.hp * 3 > m.maxHp * 2 ? 0 : m.hp * 3 > m.maxHp ? 1 : 2] ?? def.attacks) : def.attacks;
  if (m.act === 0) {
    m.act = def.phases ? (idiv(run.tick, 120) % imin(3, list.length)) + 1 : (idiv(run.tick, run.blitz ? 90 : 120) & 1) + 1;
    aimAt(run, m);
    m.tx = aimX; m.ty = aimY;
    m.actAt = run.tick + 30;
    const leaps = list[m.act - 1] === "leap" || list[m.act - 1] === "meteor";
    run.effects.push({ k: "warn", x: leaps ? m.tx : m.x, y: leaps ? m.ty : m.y, r: m.r * 2, d: 0, ttl: 30 });
    return;
  }
  const attack = list[(m.act - 1) % list.length]!;
  m.act = 0;
  m.actAt = run.tick + (run.blitz ? 60 : 120); // a one-minute fight's boss never stands idle
  const fx = { s: run.fx };
  switch (attack) {
    case "fire_ring": for (let i = 0; i < 16; i++) hazard(run, "fire", m.x, m.y, i * 4 + (idiv(run.tick, 120) & 3), 150, 10, 14, 120); break;
    case "whirlpool": for (let i = 0; i < 12; i++) hazard(run, "water", m.x, m.y, (i * 16 + idiv(run.tick, 30)) & 63, 110, 14, 16, 150); break;
    case "imps": for (let i = 0; i < 6; i++) spawnMonster(run, MONSTER_INDEX.get("cinder_imp")!, m.x + ((COS(i * 10) * 80 * SUB) >> 10), m.y + ((SINE(i * 10) * 80 * SUB) >> 10)); break;
    case "spiderlings": for (let i = 0; i < 8; i++) spawnMonster(run, MONSTER_INDEX.get("spiderling")!, m.x + ((COS(i * 8) * 60 * SUB) >> 10), m.y + ((SINE(i * 8) * 60 * SUB) >> 10)); break;
    case "bats": aimAt(run, m); for (let i = 0; i < 10; i++) spawnMonster(run, MONSTER_INDEX.get("bat")!, aimX + ((COS(i * 6 + 3) * 260 * SUB) >> 10), aimY + ((SINE(i * 6 + 3) * 260 * SUB) >> 10)); break;
    case "webs":
      for (let i = 0; i < 3; i++) if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "web", x: m.tx + (i - 1) * 90 * SUB, y: m.ty + ((i & 1) * 60 - 30) * SUB, vx: 0, vy: 0, r: 60 * SUB, dmg: 0, life: 240, slow: 50, delay: 0 });
      break;
    case "bog":
      for (let i = 0; i < 4; i++) if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "puddle", x: m.tx + ((COS(i * 16 + 8) * 120 * SUB) >> 10), y: m.ty + ((SINE(i * 16 + 8) * 120 * SUB) >> 10), vx: 0, vy: 0, r: 70 * SUB, dmg: 0, life: 180, slow: 40, delay: 0 });
      break;
    case "tide": {
      const gap = 150 + below(fx, ARENA_UNITS - 300);
      for (let x = 20; x < ARENA_UNITS; x += 40) if (x < gap - 90 || x > gap + 90) hazard(run, "tide", x * SUB, 20 * SUB, 16, 160, 20, 20, 300);
      break;
    }
    case "leap": {
      m.x = clamp(m.tx, m.r, ARENA - m.r); m.y = clamp(m.ty, m.r, ARENA - m.r);
      const reach = 90 * SUB;
      if (partyHurt) partyHurt(m.x, m.y, reach, m.dmg, run.boss);
      else { const dx = run.x - m.x, dy = run.y - m.y; if (dx * dx + dy * dy < reach * reach) hurtHero(run, m.dmg, run.boss); }
      if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "puddle", x: m.x, y: m.y, vx: 0, vy: 0, r: 70 * SUB, dmg: 0, life: 180, slow: 40, delay: 0 });
      run.effects.push({ k: "ring", x: m.x, y: m.y, r: reach, d: 0, ttl: 10 });
      break;
    }
    case "dash": {
      const dx = m.tx - m.x, dy = m.ty - m.y, d = imax(1, isqrt(dx * dx + dy * dy)), v = idiv(450 * SUB, STEPS_PER_SECOND);
      m.vx = idiv(dx * v, d); m.vy = idiv(dy * v, d);
      m.act = 4; m.actAt = run.tick + imin(24, imax(4, idiv(d, v) + 4));
      break;
    }
    case "summon": {
      const k = MONSTER_INDEX.get(def.adds ?? "crypt_rat") ?? 0;
      const n = MONSTERS[k]!.range ? 3 : 6; // archers and hexers come three at a time
      for (let i = 0; i < n; i++) spawnMonster(run, k, m.x + ((COS(i * 10 + 5) * 90 * SUB) >> 10), m.y + ((SINE(i * 10 + 5) * 90 * SUB) >> 10));
      break;
    }
    case "nova": for (let i = 0; i < 20; i++) hazard(run, def.shot ?? "fire", m.x, m.y, (i * 16 + idiv(run.tick, 60)) & 63, 95, 12, 15, 200); break;
    case "barrage":
      for (let i = 0; i < 4; i++) {
        const x = i === 0 ? m.tx : m.tx + ((COS(i * 16 + below(fx, 16)) * 140 * SUB) >> 10), y = i === 0 ? m.ty : m.ty + ((SINE(i * 16 + below(fx, 16)) * 140 * SUB) >> 10);
        if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "slam", x, y, vx: 0, vy: 0, r: 56 * SUB, dmg: idiv(m.dmg, 2), life: 46, slow: 0, delay: 45 });
        run.effects.push({ k: "warn", x, y, r: 56 * SUB, d: 0, ttl: 45 });
      }
      break;
    case "spikes": for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) hazard(run, def.shot ?? "arrow", m.x, m.y, (i * 16 + idiv(run.tick, 120) * 8 + j - 1) & 63, 190 + 30 * j, 10, 14, 150); break;
    case "meteor":
      if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "slam", x: m.tx, y: m.ty, vx: 0, vy: 0, r: 110 * SUB, dmg: m.dmg * 2, life: 66, slow: 0, delay: 65 });
      run.effects.push({ k: "warn", x: m.tx, y: m.ty, r: 110 * SUB, d: 0, ttl: 65 });
      break;
    case "shield": {
      const k = MONSTER_INDEX.get("ward_crystal");
      if (k === undefined || run.wards) { for (let i = 0; i < 20; i++) hazard(run, def.shot ?? "fire", m.x, m.y, (i * 16 + idiv(run.tick, 60)) & 63, 95, 12, 15, 200); break; }
      let n = 0;
      for (let i = 0; i < 3; i++) {
        const w = spawnMonster(run, k, m.x + ((COS(i * 21 + 5) * 210 * SUB) >> 10), m.y + ((SINE(i * 21 + 5) * 210 * SUB) >> 10));
        if (w) { w.ward = true; w.hp = w.maxHp = imax(60, idiv(m.maxHp, 16)); w.dmg = 0; n++; }
      }
      run.wards = (run.wards ?? 0) + n;
      run.effects.push({ k: "pulse", x: m.x, y: m.y, r: m.r * 3, d: 0, ttl: 24 });
      break;
    }
    case "safe": case "soak": {
      // a spot some way from a hero: stand in it when it lands (the breath burns everything else; the soak hurts all if empty)
      const safe = attack === "safe", r = (safe ? 120 : 72) * SUB, far = (safe ? 270 : 220) * SUB, a = below(fx, 64);
      const x = clamp(m.tx + ((COS(a) * far) >> 10), r, ARENA - r), y = clamp(m.ty + ((SINE(a) * far) >> 10), r, ARENA - r);
      if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: safe ? "breath" : "soak", x, y, vx: 0, vy: 0, r, dmg: safe ? idiv(m.dmg * 3, 2) : m.dmg * 2, life: 91, slow: 0, delay: 90 });
      run.effects.push({ k: safe ? "safe" : "soak", x, y, r, d: 0, ttl: 90 });
      break;
    }
    case "undertow": {
      // a ring of water closes in on the boss: 32 drops less three, and the gap (marked green) is the way out
      // (d 2 on its marks and on the rift's: the game screen names the move)
      const R = 300, gap = below(fx, 32) * 2, life = idiv(R * STEPS_PER_SECOND, 105) - 4;
      for (let i = 0; i < 32; i++) {
        const a = i * 2, off = (a - gap + 64) & 63;
        if (off <= 2 || off >= 62) continue;
        hazard(run, "water", m.x + ((COS(a) * R * SUB) >> 10), m.y + ((SINE(a) * R * SUB) >> 10), (a + 32) & 63, 105, 16, 18, life);
      }
      run.effects.push({ k: "warn", x: m.x, y: m.y, r: R * SUB, d: 0, ttl: 30 });
      run.effects.push({ k: "safe", x: m.x + ((COS(gap) * R * SUB) >> 10), y: m.y + ((SINE(gap) * R * SUB) >> 10), r: 70 * SUB, d: 2, ttl: 75 });
      break;
    }
    case "rift": {
      // a line of blasts from the boss to one hero (in a party, each hero in turn), landing from the boss outward
      const spots = partyTargets ?? [run.x, run.y], n = spots.length >> 1, j = (idiv(run.tick, 120) % n) * 2;
      const dx = spots[j]! - m.x, dy = spots[j + 1]! - m.y, d = isqrt(dx * dx + dy * dy);
      const ux = d ? idiv(dx * 1024, d) : 0, uy = d ? idiv(dy * 1024, d) : 1024;
      const step = 70 * SUB, count = imin(10, imax(4, idiv(d + 60 * SUB, step) + 1));
      for (let i = 0; i < count; i++) {
        const far = m.r + 20 * SUB + i * step, x = clamp(m.x + ((ux * far) >> 10), 0, ARENA), y = clamp(m.y + ((uy * far) >> 10), 0, ARENA), wait = 50 + i * 4;
        if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "slam", x, y, vx: 0, vy: 0, r: 44 * SUB, dmg: idiv(m.dmg * 3, 4), life: wait + 1, slow: 0, delay: wait });
        run.effects.push({ k: "warn", x, y, r: 44 * SUB, d: 2, ttl: wait });
      }
      break;
    }
    case "spread": {
      // a blast under every hero: heroes standing together take each other's blast too
      const spots = partyTargets ?? [run.x, run.y];
      for (let i = 0; i + 1 < spots.length; i += 2) {
        if (run.hazards.length < MAX_HAZARDS) run.hazards.push({ k: "slam", x: spots[i]!, y: spots[i + 1]!, vx: 0, vy: 0, r: 64 * SUB, dmg: idiv(m.dmg * 3, 4), life: 56, slow: 0, delay: 55 });
        run.effects.push({ k: "warn", x: spots[i]!, y: spots[i + 1]!, r: 64 * SUB, d: 0, ttl: 55 });
      }
      break;
    }
  }
  run.fx = fx.s;
}

/** A breath (hurts every hero outside its circle) or a soak (shared by the heroes inside; everyone hurt when it is empty) lands. */
function landSpot(run: RunState, h: Hazard, spots: number[], hurt: (i: number, dmg: number) => void): void {
  const inside: boolean[] = [];
  let n = 0;
  for (let i = 0; i + 1 < spots.length; i += 2) {
    const dx = spots[i]! - h.x, dy = spots[i + 1]! - h.y, v = dx * dx + dy * dy <= h.r * h.r;
    inside.push(v);
    if (v) n++;
  }
  inside.forEach((v, i) => {
    const dmg = h.k === "breath" ? (v ? 0 : h.dmg) : n ? (v ? imax(1, idiv(h.dmg, 2 * n)) : 0) : h.dmg;
    if (dmg) hurt(i, dmg);
  });
  run.effects.push({ k: "ring", x: h.x, y: h.y, r: h.r, d: 0, ttl: 10 });
}

function moveHazards(run: RunState): void {
  let slow = 0;
  for (const h of run.hazards) {
    h.life--;
    if (h.delay > 0) { h.delay--; continue; } // a marked blast (campaign bosses): harmless until it lands
    h.x += h.vx; h.y += h.vy;
    if (h.k === "breath" || h.k === "soak") { landSpot(run, h, [run.x, run.y], (_i, dmg) => hurtHero(run, dmg, run.boss)); h.life = 0; continue; }
    const dx = h.x - run.x, dy = h.y - run.y, reach = h.r + HERO_R;
    if (dx * dx + dy * dy > reach * reach) continue;
    if (h.slow) { slow = imax(slow, h.slow); continue; }
    hurtHero(run, h.dmg, h.k === "arrow" ? "bone_archer" : h.k === "hex" ? "mire_hag" : run.boss);
    h.life = 0;
  }
  run.hazards = run.hazards.filter((h) => h.life > 0 && h.x > -h.r && h.y > -h.r && h.x < ARENA + h.r && h.y < ARENA + h.r);
  run.slow = slow;
}

// ---- hero and shards ----

function moveHero(run: RunState, stick: number): void {
  run.moving = stick > 0;
  if (!stick) return;
  run.face = ((stick - 1) * 4) & 63;
  let spd = heroSpeed(run);
  if (run.slow) spd = idiv(spd * (100 - run.slow), 100);
  if (run.blitz && run.blitz.pullAt) spd = idiv(spd, 4);
  const nx = clamp(run.x + ((COS(run.face) * spd) >> 10), HERO_R, ARENA - HERO_R);
  const ny = clamp(run.y + ((SINE(run.face) * spd) >> 10), HERO_R, ARENA - HERO_R);
  const clear = (x: number, y: number) => !isBlocked(run, x - HERO_R, y - HERO_R) && !isBlocked(run, x + HERO_R, y - HERO_R) && !isBlocked(run, x - HERO_R, y + HERO_R) && !isBlocked(run, x + HERO_R, y + HERO_R);
  if (clear(nx, run.y)) run.x = nx;
  if (clear(run.x, ny)) run.y = ny;
}

function collectShards(run: RunState): void {
  const range = pickup(run), r2 = range * range, grab = SHARD_R + HERO_R, pull = idiv((run.blitz ? 620 : 360) * SUB, STEPS_PER_SECOND);
  for (const s of run.shards) {
    const dx = run.x - s.x, dy = run.y - s.y, d2 = dx * dx + dy * dy;
    if (d2 <= grab * grab) { run.xp += (boonOn(run, "greed") ? 2 * s.v : s.v) * (run.rush && run.rush.omen === "golden_tithe" ? 2 : 1); s.v = 0; continue; }
    if (!s.pull && (d2 <= r2 || (run.blitz && (run.tick + s.x) % 9 === 0))) s.pull = true; // one-minute fights: every shard comes by itself
    if (s.pull) { const d = imax(1, isqrt(d2)); s.x += idiv(dx * pull, d); s.y += idiv(dy * pull, d); }
  }
  run.shards = run.shards.filter((s) => s.v > 0);
}

function regenerate(run: RunState): void {
  // Heart Charm: 1 Health every 120 steps a level (15 a minute); a class's regen: n Health a minute (n / 15 of a Heart Charm level)
  const level = 8 * passiveLevel(run, "heart_charm") + idiv(8 * heroOf(run).regen, 15) + (run.mods ? idiv(8 * run.mods.regen, 15) : 0);
  if (!level) return;
  run.regen += level;
  if (run.regen >= 960) { run.regen -= 960; heal(run, 1); }
}

// ---- the step ----

/** Directions on the stick: 0 still, 1-16 one of 16 directions clockwise from east. */
export const STICK_DIRECTIONS = 16;

/** Advance the run by one step of 1/30 s with the stick at `stick`. Throws when the run is waiting for a level-up choice or over. */
export function step(run: RunState, stick: number): RunState {
  if (run.phase !== "play") throw new Error(run.phase === "levelup" ? "Choose a card first." : "The run is over.");
  if (!Number.isInteger(stick) || stick < 0 || stick > STICK_DIRECTIONS) throw new Error("No such direction.");
  const moves = run.log.moves;
  if (moves.length && moves[moves.length - 2] === stick) moves[moves.length - 1]!++;
  else moves.push(stick, 1);

  moveHero(run, stick);
  regenerate(run);
  if (run.objs) claimGoals(run, [run.x, run.y]);
  if (run.shrines) tickShrines(run);
  spawnWaves(run);
  if (run.rush) rushTick(run);
  if (run.blitz) { tickCrowd(run); tickRing(run); tickPull(run); }
  if (!run.bossSpawned && run.tick >= bossAtOf(run)) spawnBoss(run);
  moveMonsters(run);
  buildGrid(run.monsters);
  separate(run);
  fireWeapons(run);
  if (run.feats) tickFeats(run); // after the grid is built (near)
  if (run.pow) tickPowers(run);
  moveShots(run);
  touchHero(run);
  moveHazards(run);
  run.monsters = run.monsters.filter((m) => !m.dead);
  collectShards(run);
  for (const e of run.effects) e.ttl--;
  run.effects = run.effects.filter((e) => e.ttl > 0);
  run.tick++;

  if (run.hp <= 0) { run.alive = false; run.phase = "done"; }
  else if (run.bossDown && !run.rush) { run.won = true; run.phase = "done"; }
  else if (run.tick >= endAtOf(run)) { run.won = run.bossDown; run.phase = "done"; }
  else { if (run.bossDown) run.won = true; checkLevel(run); }
  return run;
}

// ---- co-op: a party of heroes in one run (Trash Pull's co-op dungeons) ----
//
// Every player's phone steps the same party with the same inputs (a relay stamps each step's sticks and card picks), so the
// world stays in lockstep without sending the state. The world (monsters, hazards, shards, the boss) is one RunState; each
// hero's own fields live in a PartyMember and are swapped into the RunState while that hero acts, so a hero's weapons, cards,
// Health and gear use the same code as a solo run. The solo step above never sets the party hooks: the daily crypt is unchanged.

/** The RunState fields that belong to one hero. */
const HERO_FIELDS = ["hero", "x", "y", "face", "moving", "slow", "hp", "maxHp", "regen", "level", "xp", "xpNext", "weapons", "passives", "offers",
  "rerollsLeft", "rerolled", "alive", "killedBy", "dealt", "shots", "mods", "feats", "featState", "guard", "pow"] as const;
type HeroFields = Pick<RunState, (typeof HERO_FIELDS)[number]>;
export interface PartyMember extends HeroFields {
  name: string;
  /** Level-ups still to choose a card for (the first one's cards are in `offers`). */
  pending: number;
  /** Cards taken so far (seeds the next offers). */
  picks: number;
  /** A downed hero is raised by a partner standing next to them for 3 seconds. */
  downAt: number; raise: number;
  kills: number;
  /** With `PartyRun.shield`: the step this hand of cards came up, and the step the shield did. */
  cardsAt?: number; guardAt?: number;
}
export interface PartyRun {
  run: RunState; members: PartyMember[]; /** The world's mods (monster scaling). */ world: RunMods;
  /** The party's cards come at full speed behind a shield (CARD_SHIELD): set when every phone in the party knows how. */
  shield?: boolean;
  /** Cards know the class cards a hero already holds, as they do in a solo fight: set when every phone in the party knows how. */
  held?: boolean;
}
/**
 * Choosing a card in a party of real players: nobody is slowed down, and the hero who chooses stands behind a shield.
 * `steps`: it ends with the choice or after 2 seconds, when the game itself takes the middle card, on the same step on every
 * phone (so a slow or lost line cannot stretch it). `rest`: two hands in a row share one shield. `pct`: it takes at most this much
 * of full Health, so a boss's big blow still hurts whoever saved a level-up for it (scripts/trash-pull-card-sim.ts has the
 * numbers). `early`: a tap that comes sooner than this was meant for the hand before.
 */
export const CARD_SHIELD = { steps: 60, rest: 90, pct: 15, early: 10 } as const;
/** One step's input from one player: the stick (0-16), and a card to take (0-2) or -1. */
export interface PartyInput { stick: number; pick: number }

const RAISE_STEPS = 3 * STEPS_PER_SECOND;
const RAISE_R = 48 * SUB;

function swapIn(run: RunState, m: PartyMember): void { const r = run as unknown as Record<string, unknown>, src = m as unknown as Record<string, unknown>; for (const k of HERO_FIELDS) r[k] = src[k]; }
function swapOut(run: RunState, m: PartyMember): void { const r = run as unknown as Record<string, unknown>, dst = m as unknown as Record<string, unknown>; for (const k of HERO_FIELDS) dst[k] = r[k]; }

/** A member's next cards: the run's seed salted by their seat, so two partners with the same class see different cards. Without
 * `held`, a class card came back at level 1 or 2 whatever level the hero had: taking it did nothing, or cost levels. */
function memberOffers(run: RunState, m: PartyMember, seat: number, held: boolean | undefined): Offer[] {
  return offersFor({ hero: m.hero, seed: (run.seed ^ Math.imul(seat + 1, 0x9e3779b1)) >>> 0, weapons: m.weapons, passives: m.passives, mods: m.mods, ...(held || m.mods?.powers ? { feats: m.feats } : {}) }, m.level - m.pending + 1, m.picks & 1);
}

/**
 * A party run: the stage's arena, boss, waves and the world's mods (monster scaling for the party's size); each member brings
 * their hero and their own mods (gear and talents). Heroes start in a small circle in the middle.
 */
export function createPartyRun(seed: number, stage: { arena: string; boss: BossId; waves: SpawnEvent[]; mods: RunMods },
  players: { name: string; hero: HeroId; mods?: RunMods }[], shield = false, held = false): PartyRun {
  if (!players.length || players.length > 5) throw new Error("A party is 1 to 5 heroes.");
  const run = createStageRun(seed, players[0]!.hero, stage);
  const cx = run.x, cy = run.y; // the arena's middle, or an objective stage's start
  const members = players.map((p, i): PartyMember => {
    const solo = createRun(seed, p.hero);
    const mods = p.mods ? { ...p.mods } : { ...stage.mods };
    const a = idiv(64 * i, players.length);
    const m: PartyMember = {
      hero: p.hero, x: cx + (players.length > 1 ? (COS(a) * 40 * SUB) >> 10 : 0), y: cy + (players.length > 1 ? (SINE(a) * 40 * SUB) >> 10 : 0),
      face: 0, moving: false, slow: 0, hp: solo.maxHp + mods.hp, maxHp: solo.maxHp + mods.hp, regen: 0, level: 1, xp: 0, xpNext: xpFor(1),
      weapons: solo.weapons, passives: [], offers: [], rerollsLeft: solo.rerollsLeft, rerolled: false, alive: true, killedBy: "", dealt: mods.arsenal ? ALL_WEAPONS.map(() => 0) : solo.dealt, shots: [], mods,
      name: p.name.slice(0, 24), pending: 0, picks: 0, downAt: 0, raise: 0, kills: 0
    };
    if (mods.powers) m.pow = freshPower(m.x, m.y);
    return m;
  });
  swapIn(run, members[0]!);
  run.mods = { ...stage.mods };
  return { run, members, world: { ...stage.mods }, ...(shield ? { shield } : {}), ...(held ? { held } : {}) };
}

/** The run as member i sees it (their hero's fields swapped in): for drawing their screen and for a bot player's choices. */
export function viewAs(party: PartyRun, i: number): RunState {
  swapIn(party.run, party.members[i]!);
  return party.run;
}

/** A hand of cards comes up for a hero: its two seconds start, behind a shield unless one has just been up. */
function dealBehindShield(run: RunState, m: PartyMember): void {
  m.cardsAt = run.tick;
  if (m.guardAt !== undefined && run.tick - m.guardAt < CARD_SHIELD.rest) return;
  m.guardAt = run.tick; m.guard = idiv(m.maxHp * CARD_SHIELD.pct, 100);
}

/** Step a party once. `inputs[i]` is member i's input for this step (a missing one is a still stick and no pick). */
export function stepParty(party: PartyRun, inputs: (PartyInput | undefined)[]): PartyRun {
  const { run, members, world } = party;
  if (run.phase === "done") throw new Error("The run is over.");
  // cards picked this step (a pick for cards not on screen is ignored, as a late tap would be)
  members.forEach((m, i) => {
    let pick = inputs[i]?.pick ?? -1;
    if (party.shield && m.offers.length) {
      const up = run.tick - (m.cardsAt ?? run.tick);
      if (!m.alive) pick = -1; // a fallen hero's cards wait until they are raised
      else if (up < CARD_SHIELD.early) pick = -1;
      else if (up >= CARD_SHIELD.steps && !(pick >= 0 && pick < m.offers.length)) pick = imin(1, m.offers.length - 1);
    }
    if (pick < 0 || !m.offers.length || pick >= m.offers.length) return;
    swapIn(run, m);
    grant(run, run.offers[pick]!);
    swapOut(run, m);
    m.picks++; m.pending--;
    m.offers = m.pending > 0 ? memberOffers(run, m, i, party.held) : [];
    if (party.shield && m.offers.length) dealBehindShield(run, m);
  });
  if (party.shield) for (const m of members) if (m.guard && (!m.offers.length || !m.alive || run.tick - (m.guardAt ?? 0) > CARD_SHIELD.steps)) m.guard = 0;
  // heroes move and mend
  members.forEach((m, i) => {
    if (!m.alive) return;
    const stick = inputs[i]?.stick ?? 0;
    swapIn(run, m); moveHero(run, Number.isInteger(stick) && stick >= 0 && stick <= STICK_DIRECTIONS ? stick : 0); regenerate(run); swapOut(run, m);
  });
  const live = members.filter((m) => m.alive);
  // the world: waves (rings around the party's middle), the boss, the monsters chasing the nearest hero
  run.mods = world;
  run.x = idiv(live.reduce((n, m) => n + m.x, 0), imax(1, live.length));
  run.y = idiv(live.reduce((n, m) => n + m.y, 0), imax(1, live.length));
  partyTargets = live.flatMap((m) => [m.x, m.y]);
  if (run.objs) claimGoals(run, partyTargets);
  partyHurt = (x, y, reach, dmg, by) => {
    for (const m of members) {
      if (!m.alive) continue;
      const dx = m.x - x, dy = m.y - y;
      if (dx * dx + dy * dy < reach * reach) { swapIn(run, m); hurtHero(run, dmg, by); swapOut(run, m); }
    }
  };
  if (world.powers) { partyFriends = members; partyLights = members.flatMap((m) => (m.pow && m.hero === "paladin" ? [m.pow] : [])); }
  try {
    spawnWaves(run);
    if (!run.bossSpawned && run.tick >= bossAtOf(run)) spawnBoss(run);
    moveMonsters(run);
    buildGrid(run.monsters);
    separate(run);
    // each hero fights: weapons, shots, monsters' touch
    for (const m of members) {
      if (!m.alive) continue;
      const kills = run.kills + run.elites;
      swapIn(run, m); fireWeapons(run); if (run.feats) tickFeats(run); if (run.pow) tickPowers(run); moveShots(run); touchHero(run); swapOut(run, m);
      m.kills += run.kills + run.elites - kills;
    }
    // hazards fly once, then hit whoever they reach
    const alive = members.filter((m) => m.alive);
    for (const h of run.hazards) {
      h.life--;
      if (h.delay > 0) { h.delay--; continue; }
      h.x += h.vx; h.y += h.vy;
      if (h.k === "breath" || h.k === "soak") {
        landSpot(run, h, alive.flatMap((m) => [m.x, m.y]), (i, dmg) => { const m = alive[i]!; swapIn(run, m); hurtHero(run, dmg, run.boss); swapOut(run, m); });
        h.life = 0;
      }
    }
    for (const m of members) {
      if (!m.alive) continue;
      let slow = 0;
      for (const h of run.hazards) {
        if (h.life <= 0 || h.delay > 0) continue;
        const dx = h.x - m.x, dy = h.y - m.y, reach = h.r + HERO_R;
        if (dx * dx + dy * dy > reach * reach) continue;
        if (h.slow) { slow = imax(slow, h.slow); continue; }
        swapIn(run, m); hurtHero(run, h.dmg, h.k === "arrow" ? "bone_archer" : h.k === "hex" ? "mire_hag" : run.boss); swapOut(run, m);
        h.life = 0;
      }
      m.slow = slow;
    }
    run.hazards = run.hazards.filter((h) => h.life > 0 && h.x > -h.r && h.y > -h.r && h.x < ARENA + h.r && h.y < ARENA + h.r);
  } finally {
    partyTargets = null; partyHurt = null; partyFriends = null; partyLights = null;
  }
  run.monsters = run.monsters.filter((m) => !m.dead);
  // shards: whoever touches one, the whole party gains its experience (an MMO group's shared kills)
  let gained = 0;
  for (const m of members) {
    if (!m.alive) continue;
    swapIn(run, m);
    const range = pickup(run), r2 = range * range, grab = SHARD_R + HERO_R, pull = idiv(360 * SUB, STEPS_PER_SECOND);
    for (const sh of run.shards) {
      if (sh.v <= 0) continue;
      const dx = m.x - sh.x, dy = m.y - sh.y, d2 = dx * dx + dy * dy;
      if (d2 <= grab * grab) { gained += sh.v; sh.v = 0; continue; }
      if (!sh.pull && d2 <= r2) sh.pull = true;
      if (sh.pull) { const d = imax(1, isqrt(d2)); sh.x += idiv(dx * pull, d); sh.y += idiv(dy * pull, d); }
    }
  }
  run.shards = run.shards.filter((sh) => sh.v > 0);
  members.forEach((m, i) => {
    if (gained) m.xp += gained;
    let levels = 0;
    while (m.xp >= m.xpNext) { m.xp -= m.xpNext; m.level++; m.xpNext = xpFor(m.level); levels++; }
    if (!levels) return;
    run.effects.push({ k: "levelup", x: m.x, y: m.y, r: 0, d: 0, ttl: 20 });
    const had = m.pending;
    m.pending += levels;
    if (!had) {
      m.offers = memberOffers(run, m, i, party.held);
      if (!m.offers.length) { m.pending = 0; m.hp = imin(m.maxHp, m.hp + 20 * levels); }
      else if (party.shield && m.alive) dealBehindShield(run, m);
    }
  });
  // the fallen, and partners raising them
  for (const m of members) if (m.alive && m.hp <= 0) { m.alive = false; m.downAt = run.tick; m.raise = 0; m.shots = []; }
  for (const m of members) {
    if (m.alive) continue;
    const helped = members.some((o) => o.alive && (o.x - m.x) * (o.x - m.x) + (o.y - m.y) * (o.y - m.y) <= RAISE_R * RAISE_R);
    m.raise = helped ? m.raise + 1 : imax(0, m.raise - 2);
    if (m.raise >= RAISE_STEPS) { m.alive = true; m.hp = imax(1, idiv(m.maxHp * 40, 100)); m.killedBy = ""; m.raise = 0; run.effects.push({ k: "heal", x: m.x, y: m.y, r: 0, d: 0, ttl: 30 }); if (party.shield && m.offers.length) dealBehindShield(run, m); }
  }
  for (const e of run.effects) e.ttl--;
  run.effects = run.effects.filter((e) => e.ttl > 0);
  run.tick++;
  const anyAlive = members.some((m) => m.alive);
  run.alive = anyAlive;
  if (!anyAlive) run.phase = "done";
  else if (run.bossDown) { run.won = true; run.phase = "done"; }
  else if (run.tick >= endAtOf(run)) run.phase = "done";
  return party;
}

// ---- score ----

export const secondsOf = (run: Pick<RunState, "tick">): number => idiv(imin(run.tick, END_AT), STEPS_PER_SECOND);

/**
 * 10 per second survived, 5 per monster, 100 per elite, 3,000 for the boss plus 10 per second left before 6:00 when it fell,
 * and 1,000 for being alive at the end. A run still going scores what it has so far, without the end bonus.
 */
export function scoreOf(run: RunState): number {
  if (run.rush) return rushScore(run);
  let score = 10 * secondsOf(run) + 5 * run.kills + 100 * run.elites;
  if (run.bossDown) score += 3000 + 10 * idiv(END_AT - run.bossTick, STEPS_PER_SECOND);
  if (run.phase === "done" && run.alive) score += 1000;
  return score;
}

/** The weapon that dealt the most damage, for the result screen. */
export function bestWeapon(run: RunState): WeaponId | null {
  let best = -1, top = 0;
  run.dealt.forEach((d, i) => { if (d > top) { top = d; best = i; } });
  return best >= 0 ? ALL_WEAPONS[best]!.id : null;
}

// ---- the log ----

const HERO_CODE: Record<HeroId, string> = { warrior: "w", paladin: "p", hunter: "h", rogue: "r", priest: "i", shaman: "s", mage: "m", warlock: "k", druid: "d" };
const HERO_OF_CODE: Record<string, HeroId> = Object.fromEntries(Object.entries(HERO_CODE).map(([hero, code]) => [code, hero as HeroId]));

/**
 * "<version>.<hero>.<moves>.<picks>.<rerolls>": the crypt version (3 or 4), moves as a direction letter (A still, B-Q) and a
 * base-36 step count, picks as digits.
 */
export function encodeLog(log: RunLog): string {
  let moves = "";
  for (let i = 0; i < log.moves.length; i += 2) moves += String.fromCharCode(65 + log.moves[i]!) + log.moves[i + 1]!.toString(36);
  return `${log.v ?? LEGACY_ENGINE}.${HERO_CODE[log.hero]}.${moves}.${log.picks.join("")}.${log.rerolls.join(",")}`;
}

const LOG_SHAPE = /^([34])\.([wphrismkd])\.((?:[A-Q][0-9a-z]{1,4})*)\.([0-2]*)\.(\d{0,4})$/;
/** The last step of a crypt version. */
export const endOfVersion = (version: number): number => (version === ENGINE_VERSION ? RUSH_END_AT : END_AT);

/** The log of an encoded string, or null when it is not a well-formed version 3 or 4 log. */
export function decodeLog(text: unknown): RunLog | null {
  if (typeof text !== "string" || text.length > MAX_LOG_BYTES) return null;
  const match = LOG_SHAPE.exec(text);
  if (!match) return null;
  const v = Number(match[1]), end = endOfVersion(v);
  const moves: number[] = [];
  const pairs = /([A-Q])([0-9a-z]{1,4})/g;
  for (let m = pairs.exec(match[3]!); m; m = pairs.exec(match[3]!)) {
    const count = parseInt(m[2]!, 36);
    if (!(count > 0) || count > end) return null;
    moves.push(m[1]!.charCodeAt(0) - 65, count);
  }
  const log: RunLog = { hero: HERO_OF_CODE[match[2]!]!, moves, picks: match[4]!.split("").map(Number), rerolls: match[5] ? [Number(match[5])] : [] };
  if (v !== LEGACY_ENGINE) log.v = v;
  return log;
}

/** Step count of a log. */
export const stepsOf = (log: RunLog): number => { let n = 0; for (let i = 1; i < log.moves.length; i += 2) n += log.moves[i]!; return n; };

/**
 * Replay a log from the day's seed: the bot's only way to a score. Null when the log is not a run this engine can play
 * (a move after the end or during a level-up without a pick, a pick that does not exist, a reroll out of place, or picks left over).
 * `start` makes the crypt the log was played in, the day's unless told otherwise.
 */
export function replay(seed: number, log: RunLog, start: (seed: number, hero: HeroId, version: number) => RunState = createDailyRun): RunState | null {
  const v = log.v ?? LEGACY_ENGINE;
  if (!heroDef(log.hero) || !ENGINE_VERSIONS.includes(v) || stepsOf(log) > endOfVersion(v) || log.rerolls.length > 1) return null;
  const run = start(seed, log.hero, v);
  let pick = 0;
  const choosePending = (): boolean => {
    while (run.phase === "levelup") {
      if (pick >= log.picks.length) return false;
      if (log.rerolls.length && log.rerolls[0] === pick && !run.rerolled) reroll(run);
      try { choose(run, log.picks[pick++]!); } catch { return false; }
    }
    return true;
  };
  try {
    for (let i = 0; i < log.moves.length; i += 2) {
      const stick = log.moves[i]!, count = log.moves[i + 1]!;
      if (stick < 0 || stick > STICK_DIRECTIONS || !(count > 0)) return null;
      for (let n = 0; n < count; n++) {
        if (!choosePending()) return null;
        if (run.phase !== "play") return null;
        step(run, stick);
      }
    }
    // a log may end on a level-up with its pick (or without one: a checkpoint taken while the cards are shown)
    while (run.phase === "levelup" && pick < log.picks.length) {
      if (log.rerolls.length && log.rerolls[0] === pick && !run.rerolled) reroll(run);
      choose(run, log.picks[pick++]!);
    }
  } catch { return null; }
  if (pick !== log.picks.length) return null;
  if (log.rerolls.length && run.log.rerolls[0] !== log.rerolls[0]) return null;
  return run;
}

// ---- for the renderer ----

export interface Sprite { k: string; x: number; y: number; r: number; d: number; hp?: number | undefined }

/** Everything to draw this step, in sub-units, in drawing order (ground, shards, monsters, hero, shots, hazards). */
export function sprites(run: RunState): Sprite[] {
  const out: Sprite[] = [];
  for (const h of run.hazards) if (h.slow) out.push({ k: `hz:${h.k}`, x: h.x, y: h.y, r: h.r, d: 0 });
  for (const s of run.shots) if (s.ground) out.push({ k: `shot:${ALL_WEAPONS[s.w]!.id}`, x: s.x, y: s.y, r: s.r, d: 0 });
  for (const s of run.shards) out.push({ k: s.v >= 20 ? "shard:large" : s.v >= 2 ? "shard:medium" : "shard:small", x: s.x, y: s.y, r: SHARD_R >> 1, d: 0 });
  for (const m of run.monsters) out.push({ k: m.boss ? `boss:${run.boss}` : `m:${MONSTERS[m.k]!.id}`, x: m.x, y: m.y, r: m.r, d: dirOf(m.vx, m.vy), hp: m.boss || m.elite ? idiv(100 * m.hp, m.maxHp) : undefined });
  out.push({ k: `hero:${run.hero}`, x: run.x, y: run.y, r: HERO_R, d: run.face });
  for (const s of run.shots) if (!s.ground) out.push({ k: `shot:${ALL_WEAPONS[s.w]!.id}`, x: s.x, y: s.y, r: s.r, d: dirOf(s.vx, s.vy) });
  for (const h of run.hazards) if (!h.slow) out.push({ k: `hz:${h.k}`, x: h.x, y: h.y, r: h.r, d: dirOf(h.vx, h.vy) });
  return out;
}
