// Daily Dungeon Run engine (docs/plans/DAILY_DUNGEON_RUN.md). Pure and deterministic: integers only, the random numbers
// (mulberry32) live in the run state, nothing reads a clock or Math.random, and a run is fully described by { seed, picks }.
// This file has no imports on purpose: mobile/src/play/engine.ts is a byte-identical copy (tests/daily-run-engine.test.ts).
// Change both together, and raise ENGINE_VERSION whenever a change can alter the result of the same picks.

export const ENGINE_VERSION = 1;
/** A Dungeon day starts at 10:00 UTC (5:00 in Montréal in winter), so a morning and that evening's raid are the same day. */
export const DAY_START_UTC_HOUR = 10;
export const ROOMS = 5;
export const MAX_ROUNDS = 20;
/** From this round the enemy hits harder: +2 per hit for every round past ENRAGE_ROUND - 1. */
export const ENRAGE_ROUND = 10;
/** Balance knobs per enemy tier (index 1-4, boss = 4), in percent of the listed Health and of every listed hit. */
export const TIER_HP_PCT = [0, 60, 65, 50, 42];
export const TIER_DMG_PCT = [0, 65, 70, 60, 48];

export type Lang = "en" | "fr";
export type Text = { en: string; fr: string };
export type HeroId = "warrior" | "mage" | "rogue";

/** One effect. dmg, poison, weak and stun aim at the other side; block, heal, str and self at the side that acts. */
export type Fx =
  | { k: "dmg"; n: number; hits?: number; opener?: number; belowHalf?: number }
  | { k: "block"; n: number }
  | { k: "heal"; n: number }
  | { k: "poison"; n: number }
  | { k: "str"; n: number }
  | { k: "weak"; n: number }
  | { k: "stun" }
  | { k: "self"; n: number };

export interface CardDef { id: string; name: Text; cls: HeroId | "any"; starter?: boolean; fx: Fx[] }
export interface BlessingDef { id: string; name: Text; text: Text }
export interface MoveDef { name: Text; fx: Fx[] }
export interface EnemyDef { id: string; name: Text; tier: 1 | 2 | 3 | 4; hp: number; moves: MoveDef[] }
export interface HeroDef { id: HeroId; name: Text; hp: number; deck: string[] }

const t = (en: string, fr: string): Text => ({ en, fr });

export const HEROES: HeroDef[] = [
  { id: "warrior", name: t("Warrior", "Guerrier"), hp: 70, deck: ["strike", "strike", "raise_shield"] },
  { id: "mage", name: t("Mage", "Mage"), hp: 46, deck: ["firebolt", "frost_ward", "kindle"] },
  { id: "rogue", name: t("Rogue", "Voleur"), hp: 52, deck: ["quick_cut", "quick_cut", "venom_dart"] }
];

export const CARDS: CardDef[] = [
  // Warrior
  { id: "strike", name: t("Strike", "Frappe"), cls: "warrior", starter: true, fx: [{ k: "dmg", n: 7 }] },
  { id: "raise_shield", name: t("Raise Shield", "Bouclier levé"), cls: "warrior", starter: true, fx: [{ k: "block", n: 7 }] },
  { id: "cleaving_blow", name: t("Cleaving Blow", "Coup fendant"), cls: "warrior", fx: [{ k: "dmg", n: 11 }] },
  { id: "shield_slam", name: t("Shield Slam", "Coup de bouclier"), cls: "warrior", fx: [{ k: "dmg", n: 6 }, { k: "block", n: 6 }] },
  { id: "battle_shout", name: t("Battle Shout", "Cri de guerre"), cls: "warrior", fx: [{ k: "str", n: 2 }, { k: "block", n: 3 }] },
  { id: "iron_wall", name: t("Iron Wall", "Mur de fer"), cls: "warrior", fx: [{ k: "block", n: 14 }] },
  { id: "rending_cut", name: t("Rending Cut", "Entaille"), cls: "warrior", fx: [{ k: "dmg", n: 5 }, { k: "poison", n: 3 }] },
  { id: "finishing_blow", name: t("Finishing Blow", "Coup de grâce"), cls: "warrior", fx: [{ k: "dmg", n: 7, belowHalf: 8 }] },
  { id: "second_breath", name: t("Second Breath", "Second souffle"), cls: "warrior", fx: [{ k: "heal", n: 10 }] },
  // Mage
  { id: "firebolt", name: t("Firebolt", "Trait de feu"), cls: "mage", starter: true, fx: [{ k: "dmg", n: 8 }] },
  { id: "frost_ward", name: t("Frost Ward", "Garde de givre"), cls: "mage", starter: true, fx: [{ k: "block", n: 6 }] },
  { id: "kindle", name: t("Kindle", "Étincelle"), cls: "mage", starter: true, fx: [{ k: "dmg", n: 3 }, { k: "poison", n: 3 }] },
  { id: "sunburst", name: t("Sunburst", "Éclat solaire"), cls: "mage", fx: [{ k: "dmg", n: 14 }] },
  { id: "rime_ring", name: t("Rime Ring", "Anneau de givre"), cls: "mage", fx: [{ k: "dmg", n: 5 }, { k: "stun" }] },
  { id: "arcane_volley", name: t("Arcane Volley", "Salve arcanique"), cls: "mage", fx: [{ k: "dmg", n: 3, hits: 3 }] },
  { id: "hex_of_the_toad", name: t("Hex of the Toad", "Maléfice du crapaud"), cls: "mage", fx: [{ k: "weak", n: 3 }, { k: "stun" }] },
  { id: "glacier_skin", name: t("Glacier Skin", "Peau de glacier"), cls: "mage", fx: [{ k: "block", n: 12 }, { k: "weak", n: 2 }] },
  { id: "starfall", name: t("Starfall", "Pluie d'étoiles"), cls: "mage", fx: [{ k: "dmg", n: 20 }, { k: "self", n: 4 }] },
  // Rogue
  { id: "quick_cut", name: t("Quick Cut", "Taillade"), cls: "rogue", starter: true, fx: [{ k: "dmg", n: 5 }] },
  { id: "venom_dart", name: t("Venom Dart", "Dard venimeux"), cls: "rogue", starter: true, fx: [{ k: "dmg", n: 2 }, { k: "poison", n: 3 }] },
  { id: "twin_fangs", name: t("Twin Fangs", "Crocs jumeaux"), cls: "rogue", fx: [{ k: "dmg", n: 6, hits: 2 }] },
  { id: "shadow_step", name: t("Shadow Step", "Pas de l'ombre"), cls: "rogue", fx: [{ k: "block", n: 9 }] },
  { id: "nerve_strike", name: t("Nerve Strike", "Coup aux nerfs"), cls: "rogue", fx: [{ k: "dmg", n: 6 }, { k: "stun" }] },
  { id: "blade_flurry", name: t("Blade Flurry", "Tourbillon de lames"), cls: "rogue", fx: [{ k: "dmg", n: 2, hits: 5 }] },
  { id: "opening_gambit", name: t("Opening Gambit", "Coup d'ouverture"), cls: "rogue", fx: [{ k: "dmg", n: 5, opener: 14 }] },
  { id: "dirty_trick", name: t("Dirty Trick", "Coup bas"), cls: "rogue", fx: [{ k: "dmg", n: 5 }, { k: "weak", n: 2 }] },
  { id: "ghost_veil", name: t("Ghost Veil", "Voile spectral"), cls: "rogue", fx: [{ k: "block", n: 6 }, { k: "heal", n: 4 }] },
  { id: "nightshade_vial", name: t("Nightshade Vial", "Fiole de belladone"), cls: "rogue", fx: [{ k: "poison", n: 7 }] },
  // Neutral
  { id: "healing_draught", name: t("Healing Draught", "Potion de soins"), cls: "any", fx: [{ k: "heal", n: 12 }] },
  { id: "whetstone", name: t("Whetstone", "Pierre à aiguiser"), cls: "any", fx: [{ k: "str", n: 1 }, { k: "dmg", n: 4 }] },
  { id: "torch", name: t("Torch", "Torche"), cls: "any", fx: [{ k: "dmg", n: 3 }, { k: "poison", n: 2 }] },
  { id: "buckler", name: t("Buckler", "Rondache"), cls: "any", fx: [{ k: "block", n: 8 }] },
  { id: "throwing_axe", name: t("Throwing Axe", "Hache de lancer"), cls: "any", fx: [{ k: "dmg", n: 8 }] },
  { id: "bandage_wrap", name: t("Bandage Wrap", "Bandage"), cls: "any", fx: [{ k: "heal", n: 6 }, { k: "block", n: 4 }] },
  { id: "smoke_bomb", name: t("Smoke Bomb", "Bombe fumigène"), cls: "any", fx: [{ k: "block", n: 5 }, { k: "weak", n: 2 }] },
  { id: "war_horn", name: t("War Horn", "Cor de guerre"), cls: "any", fx: [{ k: "str", n: 2 }] }
];

export const BLESSINGS: BlessingDef[] = [
  { id: "ember_heart", name: t("Ember Heart", "Cœur de braise"), text: t("Start every fight with 1 Strength.", "Commence chaque combat avec 1 Force.") },
  { id: "stoneskin", name: t("Stoneskin", "Peau de pierre"), text: t("Start every fight with 8 Block.", "Commence chaque combat avec 8 Armure.") },
  { id: "second_wind", name: t("Second Wind", "Second vent"), text: t("After a won fight, heal 25% instead of 10%.", "Après un combat gagné, soigne 25 % au lieu de 10 %.") },
  { id: "vigor", name: t("Vigor", "Vigueur"), text: t("+14 max Health, healed now.", "+14 Vie max, soignée tout de suite.") },
  { id: "venom_edge", name: t("Venom Edge", "Lame venimeuse"), text: t("Every damage card also adds 1 Poison.", "Chaque carte de dégâts ajoute aussi 1 Poison.") },
  { id: "thorns", name: t("Thorns", "Épines"), text: t("When an enemy's move hits you, it takes 3 damage.", "Quand l'attaque d'un ennemi te touche, il subit 3 dégâts.") },
  { id: "leech", name: t("Leech", "Sangsue"), text: t("Heal a quarter of the damage you deal.", "Soigne le quart des dégâts que tu infliges.") },
  { id: "quickened", name: t("Quickened", "Célérité"), text: t("Your first card of every fight is played twice.", "Ta première carte de chaque combat est jouée deux fois.") },
  { id: "last_stand", name: t("Last Stand", "Dernier rempart"), text: t("Once per run, a lethal blow leaves you at 1 Health.", "Une fois par partie, un coup fatal te laisse à 1 Vie.") },
  { id: "bulwark", name: t("Bulwark", "Rempart"), text: t("Your Block cards give 3 more Block.", "Tes cartes d'Armure donnent 3 Armure de plus.") },
  { id: "hunters_mark", name: t("Hunter's Mark", "Marque du chasseur"), text: t("Your first hit of every fight deals double.", "Ton premier coup de chaque combat inflige le double.") },
  { id: "iron_will", name: t("Iron Will", "Volonté de fer"), text: t("Ignore Weak; heal 3 at the start of every fight.", "Ignore Faiblesse ; soigne 3 au début de chaque combat.") }
];

const m = (en: string, fr: string, ...fx: Fx[]): MoveDef => ({ name: t(en, fr), fx });

export const ENEMIES: EnemyDef[] = [
  // Tier 1
  { id: "crypt_rats", name: t("Crypt Rats", "Rats de crypte"), tier: 1, hp: 26, moves: [m("Gnaw", "Rongement", { k: "dmg", n: 2, hits: 2 }), m("Swarm", "Nuée", { k: "dmg", n: 5 }), m("Skitter", "Détalade", { k: "block", n: 4 }, { k: "dmg", n: 2 })] },
  { id: "bog_lurker", name: t("Bog Lurker", "Rôdeur des tourbières"), tier: 1, hp: 30, moves: [m("Lash", "Fouet", { k: "dmg", n: 5 }), m("Submerge", "Plongée", { k: "block", n: 8 }), m("Bog Spit", "Crachat de vase", { k: "dmg", n: 2 }, { k: "poison", n: 2 })] },
  { id: "bandit_cutthroat", name: t("Bandit Cutthroat", "Bandit égorgeur"), tier: 1, hp: 26, moves: [m("Slash", "Entaille", { k: "dmg", n: 6 }), m("Dirty Kick", "Coup de pied vicieux", { k: "dmg", n: 3 }, { k: "weak", n: 1 }), m("Slash", "Entaille", { k: "dmg", n: 6 }), m("Catch Breath", "Reprendre son souffle", { k: "block", n: 5 })] },
  { id: "cinder_imp", name: t("Cinder Imp", "Diablotin des cendres"), tier: 1, hp: 22, moves: [m("Spark", "Étincelle", { k: "dmg", n: 4 }), m("Cackle", "Ricanement", { k: "str", n: 1 }), m("Scorch", "Brûlure", { k: "dmg", n: 3 }, { k: "poison", n: 1 })] },
  { id: "thornback_boar", name: t("Thornback Boar", "Sanglier épineux"), tier: 1, hp: 32, moves: [m("Gore", "Coup de défense", { k: "dmg", n: 7 }), m("Snort", "Ébrouement", { k: "str", n: 1 }, { k: "block", n: 3 }), m("Trample", "Piétinement", { k: "dmg", n: 4 })] },
  // Tier 2
  { id: "bone_archer", name: t("Bone Archer", "Archer d'os"), tier: 2, hp: 38, moves: [m("Volley", "Volée", { k: "dmg", n: 3, hits: 2 }), m("Aimed Shot", "Tir visé", { k: "dmg", n: 9 }), m("Step Back", "Pas en arrière", { k: "block", n: 6 })] },
  { id: "ash_cultist", name: t("Ash Cultist", "Cultiste des cendres"), tier: 2, hp: 40, moves: [m("Ember Rite", "Rite de braise", { k: "str", n: 2 }), m("Ash Bolt", "Trait de cendre", { k: "dmg", n: 7 }), m("Ash Bolt", "Trait de cendre", { k: "dmg", n: 7 }), m("Dark Mending", "Soin sombre", { k: "heal", n: 6 })] },
  { id: "mire_hag", name: t("Mire Hag", "Sorcière du marais"), tier: 2, hp: 42, moves: [m("Curse", "Malédiction", { k: "weak", n: 2 }, { k: "dmg", n: 3 }), m("Hex", "Maléfice", { k: "poison", n: 4 }), m("Claw", "Griffe", { k: "dmg", n: 7 })] },
  { id: "grave_hound", name: t("Grave Hound", "Molosse des tombes"), tier: 2, hp: 36, moves: [m("Bite", "Morsure", { k: "dmg", n: 6 }), m("Maul", "Déchiquetage", { k: "dmg", n: 3, hits: 3 }), m("Howl", "Hurlement", { k: "str", n: 2 })] },
  { id: "rust_golem", name: t("Rust Golem", "Golem de rouille"), tier: 2, hp: 54, moves: [m("Slam", "Écrasement", { k: "dmg", n: 9 }), m("Harden", "Durcissement", { k: "block", n: 10 }), m("Grind", "Broyage", { k: "dmg", n: 5 })] },
  // Tier 3
  { id: "barrow_knight", name: t("Barrow Knight", "Chevalier du tertre"), tier: 3, hp: 62, moves: [m("Cleave", "Fendoir", { k: "dmg", n: 10 }), m("Shield Up", "Bouclier en place", { k: "block", n: 12 }), m("Crushing Strike", "Frappe écrasante", { k: "dmg", n: 6 }, { k: "weak", n: 1 })] },
  { id: "venomweaver", name: t("Venomweaver", "Tisse-venin"), tier: 3, hp: 54, moves: [m("Venom Bite", "Morsure venimeuse", { k: "dmg", n: 5 }, { k: "poison", n: 3 }), m("Cocoon", "Cocon", { k: "weak", n: 2 }, { k: "block", n: 6 }), m("Fangs", "Crochets", { k: "dmg", n: 4, hits: 2 })] },
  { id: "storm_harpy", name: t("Storm Harpy", "Harpie des tempêtes"), tier: 3, hp: 50, moves: [m("Talons", "Serres", { k: "dmg", n: 4, hits: 3 }), m("Gale", "Bourrasque", { k: "weak", n: 2 }), m("Dive", "Piqué", { k: "dmg", n: 11 })] },
  { id: "ogre_brute", name: t("Ogre Brute", "Brute ogre"), tier: 3, hp: 72, moves: [m("Club", "Gourdin", { k: "dmg", n: 12 }), m("Roar", "Rugissement", { k: "str", n: 3 }), m("Belly Laugh", "Gros rire", { k: "heal", n: 6 })] },
  // Bosses
  { id: "ember_abbot", name: t("The Ember Abbot", "L'Abbé des braises"), tier: 4, hp: 120, moves: [m("Sermon of Flame", "Sermon de flammes", { k: "dmg", n: 6, hits: 2 }), m("Ash Blessing", "Bénédiction de cendre", { k: "heal", n: 10 }, { k: "str", n: 2 }), m("Pyre", "Bûcher", { k: "dmg", n: 14 }, { k: "poison", n: 2 }), m("Kindling Prayer", "Prière du petit bois", { k: "block", n: 15 })] },
  { id: "mother_ysolde", name: t("Mother Ysolde of the Webs", "Mère Ysolde des Toiles"), tier: 4, hp: 100, moves: [m("Silk Snare", "Lacet de soie", { k: "weak", n: 2 }, { k: "stun" }), m("Brood Bite", "Morsure de la couvée", { k: "dmg", n: 6 }, { k: "poison", n: 4 }), m("Many Legs", "Mille pattes", { k: "dmg", n: 3, hits: 4 }), m("Molt", "Mue", { k: "block", n: 12 }, { k: "heal", n: 6 })] },
  { id: "drowned_warden", name: t("The Drowned Warden", "Le Gardien noyé"), tier: 4, hp: 145, moves: [m("Tide Strike", "Frappe de marée", { k: "dmg", n: 13 }), m("Undertow", "Ressac", { k: "weak", n: 2 }, { k: "dmg", n: 5 }), m("Barnacle Hide", "Peau de bernacles", { k: "block", n: 16 }), m("Chains of the Deep", "Chaînes des abysses", { k: "dmg", n: 4, hits: 3 })] },
  { id: "old_grimjaw", name: t("Old Grimjaw, the Bog King", "Vieux Grimjaw, roi des tourbières"), tier: 4, hp: 115, moves: [m("Swamp Stomp", "Piétinement du marais", { k: "dmg", n: 15 }), m("Gulp", "Gloups", { k: "heal", n: 10 }), m("Bog Belch", "Rot de tourbe", { k: "poison", n: 5 }, { k: "dmg", n: 3 }), m("Wallow", "Vautrage", { k: "block", n: 10 }, { k: "str", n: 2 })] },
  { id: "countess_vael", name: t("Countess Vael of the Iron Crypt", "Comtesse Vael de la Crypte de fer"), tier: 4, hp: 115, moves: [m("Iron Kiss", "Baiser de fer", { k: "dmg", n: 9 }, { k: "heal", n: 5 }), m("Rusted Blades", "Lames rouillées", { k: "dmg", n: 4, hits: 3 }), m("Crypt Command", "Ordre de la crypte", { k: "str", n: 3 }, { k: "block", n: 8 }), m("Crimson Toll", "Glas pourpre", { k: "dmg", n: 16 })] }
];

const CARD_BY_ID = new Map(CARDS.map((card) => [card.id, card]));
const BLESSING_BY_ID = new Map(BLESSINGS.map((blessing) => [blessing.id, blessing]));
const ENEMY_BY_ID = new Map(ENEMIES.map((enemy) => [enemy.id, enemy]));
const HERO_BY_ID = new Map(HEROES.map((hero) => [hero.id, hero]));
export const cardDef = (id: string): CardDef | undefined => CARD_BY_ID.get(id);
export const blessingDef = (id: string): BlessingDef | undefined => BLESSING_BY_ID.get(id);
export const enemyDef = (id: string): EnemyDef | undefined => ENEMY_BY_ID.get(id);
export const heroDef = (id: string): HeroDef | undefined => HERO_BY_ID.get(id as HeroId);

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

// ---- random numbers (mulberry32, state kept in the run) ----

function rngNext(run: { rng: number }): number {
  run.rng = (run.rng + 0x6d2b79f5) >>> 0;
  let x = run.rng;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return (x ^ (x >>> 14)) >>> 0;
}
const rngInt = (run: { rng: number }, n: number): number => rngNext(run) % n;
function takeRandom<T>(run: { rng: number }, list: T[]): T { return list.splice(rngInt(run, list.length), 1)[0]!; }

// ---- run state ----

export type Offer = { kind: "hero"; id: HeroId } | { kind: "card"; id: string } | { kind: "blessing"; id: string };

export interface FightEvent {
  /** Round number, from 1. */
  r: number;
  side: "hero" | "foe";
  kind: "card" | "move" | "poison" | "stunned" | "laststand" | "thorns";
  /** Card id for a hero card, the move's English name for an enemy move. */
  ref: string;
  /** Damage this action took off the other side's Health and Block (Poison: off the poisoned side). */
  dealt: number;
  block: number;
  healed: number;
  hero: number;
  heroBlock: number;
  foe: number;
  foeBlock: number;
}

export interface FightLog { room: number; enemy: string; won: boolean; rounds: number; heroStart: number; heroMax: number; foeMax: number; events: FightEvent[] }

export interface RunState {
  v: number;
  seed: number;
  rng: number;
  rooms: string[];
  phase: "hero" | "reward" | "done";
  hero: HeroId | null;
  maxHp: number;
  hp: number;
  deck: string[];
  blessings: string[];
  cleared: number;
  won: boolean;
  lastStandUsed: boolean;
  rounds: number;
  offers: Offer[];
  picks: number[];
  fights: FightLog[];
  /** Percent of the last enemy's Health taken, for a lost run's partial score. */
  lastFoePct: number;
}

const HERO_OFFERS: Offer[] = HEROES.map((hero) => ({ kind: "hero", id: hero.id }));

export function createRun(seed: number): RunState {
  const run: RunState = {
    v: ENGINE_VERSION, seed: seed >>> 0, rng: seed >>> 0, rooms: [], phase: "hero", hero: null, maxHp: 0, hp: 0, deck: [], blessings: [],
    cleared: 0, won: false, lastStandUsed: false, rounds: 0, offers: HERO_OFFERS.map((offer) => ({ ...offer })), picks: [], fights: [], lastFoePct: 0
  };
  const ids = (tier: number) => ENEMIES.filter((enemy) => enemy.tier === tier).map((enemy) => enemy.id);
  const t1 = ids(1), t2 = ids(2);
  const room1 = takeRandom(run, t1);
  const room2 = takeRandom(run, [...t1, ...t2]);
  const room3 = takeRandom(run, t2.filter((id) => id !== room2));
  run.rooms = [room1, room2, room3, takeRandom(run, ids(3)), takeRandom(run, ids(4))];
  return run;
}

const clone = (run: RunState): RunState => JSON.parse(JSON.stringify(run)) as RunState;

/** Choose offer `index` (hero first, then a reward after each won room); the next fight plays itself. Throws on an invalid pick. */
export function pick(previous: RunState, index: number): RunState {
  if (previous.phase === "done") throw new Error("The run is over.");
  if (!Number.isInteger(index) || index < 0 || index >= previous.offers.length) throw new Error("No such choice.");
  const run = clone(previous);
  const offer = run.offers[index]!;
  run.picks.push(index);
  if (offer.kind === "hero") {
    const hero = HERO_BY_ID.get(offer.id)!;
    run.hero = hero.id; run.maxHp = hero.hp; run.hp = hero.hp; run.deck = [...hero.deck];
  } else if (offer.kind === "card") {
    run.deck.push(offer.id);
  } else {
    run.blessings.push(offer.id);
    if (offer.id === "vigor") { run.maxHp += 14; run.hp += 14; }
  }
  run.offers = [];
  fightNextRoom(run);
  return run;
}

/** Replay picks from a seed; null when a pick is not valid. */
export function replay(seed: number, picks: readonly number[]): RunState | null {
  let run = createRun(seed);
  for (const index of picks) {
    if (run.phase === "done") return null;
    try { run = pick(run, index); } catch { return null; }
  }
  return run;
}

export function scoreOf(run: RunState): number {
  if (run.won) return run.cleared * 1000 + 2000 + run.hp * 20 + Math.max(0, 60 - run.rounds) * 25;
  return run.cleared * 1000 + (run.phase === "done" ? run.lastFoePct * 5 : 0);
}

// ---- fights ----

interface Fighter { hp: number; max: number; block: number; str: number; poison: number; weak: number; stun: boolean; boss: boolean }

function fightNextRoom(run: RunState): void {
  const room = run.cleared;
  const enemy = ENEMY_BY_ID.get(run.rooms[room]!)!;
  const has = (id: string) => run.blessings.includes(id);
  const hero: Fighter = { hp: run.hp, max: run.maxHp, block: has("stoneskin") ? 8 : 0, str: has("ember_heart") ? 1 : 0, poison: 0, weak: 0, stun: false, boss: false };
  const foeHp = Math.floor(enemy.hp * TIER_HP_PCT[enemy.tier]! / 100);
  const foe: Fighter = { hp: foeHp, max: foeHp, block: 0, str: 0, poison: 0, weak: 0, stun: false, boss: enemy.tier === 4 };
  if (has("iron_will")) hero.hp = Math.min(hero.max, hero.hp + 3);
  const log: FightLog = { room: room + 1, enemy: enemy.id, won: false, rounds: 0, heroStart: hero.hp, heroMax: hero.max, foeMax: foe.max, events: [] };
  const moveOffset = rngInt(run, enemy.moves.length);
  let cursor = 0;
  let firstHit = has("hunters_mark");
  let round = 0;
  const snap = (r: number, side: FightEvent["side"], kind: FightEvent["kind"], ref: string, dealt = 0, block = 0, healed = 0) =>
    log.events.push({ r, side, kind, ref, dealt, block, healed, hero: hero.hp, heroBlock: hero.block, foe: foe.hp, foeBlock: foe.block });
  const heroDown = () => {
    if (hero.hp > 0) return false;
    if (has("last_stand") && !run.lastStandUsed) { run.lastStandUsed = true; hero.hp = 1; snap(round, "hero", "laststand", "last_stand"); return false; }
    return true;
  };

  /** Apply one action's effects; returns what it did. */
  const act = (side: "hero" | "foe", fx: Fx[], opener: boolean) => {
    const self = side === "hero" ? hero : foe;
    const other = side === "hero" ? foe : hero;
    let dealt = 0, block = 0, healed = 0, thorns = 0, damaging = false;
    for (const effect of fx) {
      if (other.hp <= 0 || self.hp <= 0) break;
      switch (effect.k) {
        case "dmg": {
          damaging = true;
          let base = effect.n + (opener && effect.opener ? effect.opener : 0) + (effect.belowHalf && other.hp * 2 < other.max ? effect.belowHalf : 0);
          if (side === "foe") base = Math.max(1, Math.floor(base * TIER_DMG_PCT[enemy.tier]! / 100));
          if (side === "foe" && round >= ENRAGE_ROUND) base += 2 * (round - ENRAGE_ROUND + 1);
          for (let i = 0; i < (effect.hits ?? 1) && other.hp > 0; i++) {
            let amount = base + self.str;
            if (self.weak > 0 && !(side === "hero" && has("iron_will"))) amount = Math.floor(amount * 3 / 4);
            if (side === "hero" && firstHit) { amount *= 2; firstHit = false; }
            amount = Math.max(0, amount);
            const absorbed = Math.min(other.block, amount);
            other.block -= absorbed;
            const through = amount - absorbed;
            other.hp -= through;
            dealt += amount;
            if (side === "hero" && has("leech") && through > 0) { const gain = Math.min(hero.max - hero.hp, Math.floor(through / 4)); hero.hp += gain; healed += gain; }
            if (side === "foe") heroDown();
          }
          break;
        }
        case "block": { const n = effect.n + (side === "hero" && has("bulwark") ? 3 : 0); self.block += n; block += n; break; }
        case "heal": { const gain = Math.min(self.max - self.hp, effect.n); self.hp += gain; healed += gain; break; }
        case "poison": other.poison += effect.n; break;
        case "str": self.str += effect.n; break;
        case "weak": if (!(side === "foe" && has("iron_will"))) other.weak += effect.n; break;
        case "stun": if (!other.boss) other.stun = true; break;
        case "self": self.hp = Math.max(1, self.hp - effect.n); break;
      }
    }
    if (side === "hero" && damaging && has("venom_edge") && foe.hp > 0) foe.poison += 1;
    if (side === "foe" && damaging && dealt > 0 && has("thorns")) { foe.hp -= 3; thorns = 3; }
    return { dealt, block, healed, thorns };
  };

  /** Start of a side's turn: its Block fades (not in round 1) and its Poison ticks. Returns false when that side fell. */
  const startTurn = (side: "hero" | "foe"): boolean => {
    const self = side === "hero" ? hero : foe;
    if (round > 1) self.block = 0;
    if (self.poison > 0) {
      const amount = self.poison;
      self.hp -= amount; self.poison -= 1;
      snap(round, side, "poison", "poison", amount);
      if (side === "hero") return !heroDown();
      return self.hp > 0;
    }
    return true;
  };

  let result: "won" | "lost" | null = null;
  for (round = 1; round <= MAX_ROUNDS && !result; round++) {
    // Hero turn
    if (!startTurn("hero")) { result = "lost"; break; }
    if (hero.stun) { hero.stun = false; snap(round, "hero", "stunned", ""); }
    else {
      const plays = round === 1 && has("quickened") ? 2 : 1;
      const cardId = run.deck[cursor % run.deck.length]!;
      cursor++;
      for (let i = 0; i < plays && foe.hp > 0 && hero.hp > 0; i++) {
        const done = act("hero", CARD_BY_ID.get(cardId)!.fx, round === 1);
        snap(round, "hero", "card", cardId, done.dealt, done.block, done.healed);
      }
    }
    if (hero.weak > 0) hero.weak--;
    if (foe.hp <= 0) { result = "won"; break; }
    // Enemy turn
    if (!startTurn("foe")) { result = "won"; break; }
    if (foe.stun) { foe.stun = false; snap(round, "foe", "stunned", ""); }
    else {
      const move = enemy.moves[(moveOffset + round - 1) % enemy.moves.length]!;
      const done = act("foe", move.fx, false);
      snap(round, "foe", "move", move.name.en, done.dealt, done.block, done.healed);
      if (done.thorns > 0) snap(round, "hero", "thorns", "thorns", done.thorns);
    }
    if (foe.weak > 0) foe.weak--;
    if (foe.hp <= 0) { result = "won"; break; }
    if (hero.hp <= 0) { result = "lost"; break; }
  }
  const rounds = Math.min(round, MAX_ROUNDS);
  log.rounds = rounds;
  run.rounds += rounds;
  if (result !== "won") {
    log.won = false;
    run.fights.push(log);
    run.hp = Math.max(0, hero.hp);
    run.phase = "done";
    run.won = false;
    run.lastFoePct = Math.max(0, Math.min(100, Math.floor((foe.max - Math.max(0, foe.hp)) * 100 / foe.max)));
    return;
  }
  log.won = true;
  run.fights.push(log);
  run.cleared++;
  run.hp = Math.max(1, hero.hp);
  if (run.cleared >= ROOMS) { run.phase = "done"; run.won = true; return; }
  run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * (has("second_wind") ? 25 : 10) / 100));
  run.offers = makeOffers(run);
  run.phase = "reward";
}

function makeOffers(run: RunState): Offer[] {
  const cardCount = run.cleared % 2 === 1 ? 3 : 1;
  const cards = CARDS.filter((card) => !card.starter && (card.cls === run.hero || card.cls === "any")).map((card) => card.id);
  const blessings = BLESSINGS.filter((blessing) => !run.blessings.includes(blessing.id)).map((blessing) => blessing.id);
  const offers: Offer[] = [];
  for (let i = 0; i < cardCount && cards.length; i++) offers.push({ kind: "card", id: takeRandom(run, cards) });
  for (let i = 0; i < 3 - cardCount && blessings.length; i++) offers.push({ kind: "blessing", id: takeRandom(run, blessings) });
  // Every blessing owned: more cards fill the row. Cards first, then blessings, for a steady layout.
  while (offers.length < 3 && cards.length) offers.push({ kind: "card", id: takeRandom(run, cards) });
  return [...offers.filter((offer) => offer.kind === "card"), ...offers.filter((offer) => offer.kind === "blessing")];
}

// ---- words ----

const FX_WORDS: Record<Lang, Record<Fx["k"], (fx: Fx) => string>> = {
  en: {
    dmg: (fx) => { const d = fx as Extract<Fx, { k: "dmg" }>; return `Deal ${d.n} damage${d.hits && d.hits > 1 ? ` ${d.hits} times` : ""}${d.opener ? ` (+${d.opener} as the first card of a fight)` : ""}${d.belowHalf ? ` (+${d.belowHalf} if the enemy is below half Health)` : ""}.`; },
    block: (fx) => `Gain ${(fx as { n: number }).n} Block.`,
    heal: (fx) => `Heal ${(fx as { n: number }).n}.`,
    poison: (fx) => `Add ${(fx as { n: number }).n} Poison.`,
    str: (fx) => `Gain ${(fx as { n: number }).n} Strength.`,
    weak: (fx) => `Weaken for ${(fx as { n: number }).n} turn${(fx as { n: number }).n > 1 ? "s" : ""}.`,
    stun: () => "Stun (bosses resist).",
    self: (fx) => `Lose ${(fx as { n: number }).n} Health.`
  },
  fr: {
    dmg: (fx) => { const d = fx as Extract<Fx, { k: "dmg" }>; return `Inflige ${d.n} dégâts${d.hits && d.hits > 1 ? ` ${d.hits} fois` : ""}${d.opener ? ` (+${d.opener} en première carte du combat)` : ""}${d.belowHalf ? ` (+${d.belowHalf} si l'ennemi est sous la moitié de sa Vie)` : ""}.`; },
    block: (fx) => `Gagne ${(fx as { n: number }).n} Armure.`,
    heal: (fx) => `Soigne ${(fx as { n: number }).n}.`,
    poison: (fx) => `Ajoute ${(fx as { n: number }).n} Poison.`,
    str: (fx) => `Gagne ${(fx as { n: number }).n} Force.`,
    weak: (fx) => `Affaiblit pendant ${(fx as { n: number }).n} tour${(fx as { n: number }).n > 1 ? "s" : ""}.`,
    stun: () => "Étourdit (les boss résistent).",
    self: (fx) => `Perds ${(fx as { n: number }).n} Vie.`
  }
};

/** A card's rules text in the app language. */
export function fxText(fx: Fx[], lang: Lang): string {
  return fx.map((effect) => FX_WORDS[lang][effect.k](effect)).join(" ");
}
