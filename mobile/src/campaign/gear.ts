// Trash Pull's gear: eight slots, item levels, five qualities (grey, white, green, blue, purple, in an MMO's colours), stats
// that count for less as the hero outlevels them (ratings, like an MMO), and names made from a base, a zone and a suffix.
// All original names.
import { BOSSES, type Lang, type Text } from "../play/engine";
import type { Effect } from "./talents";

export type Slot = "weapon" | "head" | "shoulders" | "chest" | "hands" | "legs" | "feet" | "trinket";
export const SLOTS: Slot[] = ["weapon", "head", "shoulders", "chest", "hands", "legs", "feet", "trinket"];
export type Stat = "power" | "stamina" | "haste" | "crit" | "armor" | "spirit" | "swiftness";
export const STATS: Stat[] = ["power", "stamina", "haste", "crit", "armor", "spirit", "swiftness"];
/** 0 poor (grey), 1 common (white), 2 uncommon (green), 3 rare (blue), 4 epic (purple). */
export type Quality = 0 | 1 | 2 | 3 | 4;
export const QUALITY_COLOR = ["#9d9d9d", "#ffffff", "#1eff00", "#0070dd", "#a335ee"] as const;
const QUALITY_BUDGET = [0.55, 0.8, 1, 1.22, 1.45];

export interface Item {
  /** Unique within the save. */
  uid: number; slot: Slot; quality: Quality; ilvl: number;
  /** Which base, zone word and suffix name it (indexes into the tables below). */
  base: number; zone: number; suffix: number;
  stats: Partial<Record<Stat, number>>;
  /** Times the blacksmith has improved it (+1 item level each). */
  forged?: number;
  /** A zone set piece (index of the zone in SETS). */
  set?: number;
  /** A boss's own item (the boss id): one perk, see uniquePerk. */
  unique?: string;
}

const t = (en: string, fr: string): Text => ({ en, fr });

export const SLOT_NAME: Record<Slot, Text> = {
  weapon: t("Weapon", "Arme"), head: t("Head", "Tête"), shoulders: t("Shoulders", "Épaules"), chest: t("Chest", "Torse"),
  hands: t("Hands", "Mains"), legs: t("Legs", "Jambes"), feet: t("Feet", "Pieds"), trinket: t("Trinket", "Bijou")
};
export const STAT_NAME: Record<Stat, Text> = {
  power: t("Power", "Puissance"), stamina: t("Stamina", "Endurance"), haste: t("Haste", "Hâte"), crit: t("Critical", "Critique"),
  armor: t("Armor", "Armure"), spirit: t("Spirit", "Esprit"), swiftness: t("Swiftness", "Célérité")
};
export const QUALITY_NAME: Text[] = [t("Poor", "Médiocre"), t("Common", "Commun"), t("Uncommon", "Inhabituel"), t("Rare", "Rare"), t("Epic", "Épique")];

/** Item bases per slot: [English, French, French is feminine]. */
const BASES: Record<Slot, [string, string, boolean][]> = {
  weapon: [["Blade", "Lame", true], ["Warhammer", "Marteau de guerre", false], ["Longbow", "Arc long", false], ["Staff", "Bâton", false], ["Axe", "Hache", true], ["Dagger", "Dague", true], ["Scepter", "Sceptre", false], ["Spear", "Lance", true]],
  head: [["Helm", "Heaume", false], ["Hood", "Capuche", true], ["Circlet", "Diadème", false], ["Cap", "Coiffe", true]],
  shoulders: [["Pauldrons", "Spallières", true], ["Mantle", "Mantelet", false], ["Shoulderguards", "Protège-épaules", false], ["Epaulets", "Épaulettes", true]],
  chest: [["Breastplate", "Cuirasse", true], ["Robe", "Robe", true], ["Jerkin", "Pourpoint", false], ["Hauberk", "Haubert", false]],
  hands: [["Gauntlets", "Gantelets", false], ["Gloves", "Gants", false], ["Grips", "Poignes", true], ["Handwraps", "Bandelettes", true]],
  legs: [["Legplates", "Jambières", true], ["Leggings", "Chausses", true], ["Trousers", "Braies", true], ["Kilt", "Kilt", false]],
  feet: [["Sabatons", "Solerets", false], ["Boots", "Bottes", true], ["Treads", "Semelles", true], ["Sandals", "Sandales", true]],
  trinket: [["Charm", "Charme", false], ["Idol", "Idole", true], ["Talisman", "Talisman", false], ["Totem", "Totem", false]]
};
/** Words for the zone an item came from (index = zone; the last is for items with no zone). */
const ZONE_WORDS: [string, string][] = [
  ["Brightvale", "de Clairval"], ["Harrowfield", "des Champs-Herses"], ["Gloamwood", "du Bois-Crépuscule"], ["Mirefen", "de Fange-Marais"],
  ["Sunscar", "du Soleil-Balafre"], ["Frosthollow", "de Creux-de-Givre"], ["Cinderdeep", "du Gouffre-Braise"], ["Blightmarch", "de Marche-Rouille"]
];
/** Suffixes and the two stats they bring (after power or stamina). */
export const SUFFIXES: { name: Text; stats: [Stat, Stat] }[] = [
  { name: t("of the Ox", "du bœuf"), stats: ["stamina", "armor"] },
  { name: t("of the Hawk", "du faucon"), stats: ["crit", "haste"] },
  { name: t("of the Stag", "du cerf"), stats: ["power", "swiftness"] },
  { name: t("of the Badger", "du blaireau"), stats: ["power", "stamina"] },
  { name: t("of the Heron", "du héron"), stats: ["spirit", "stamina"] },
  { name: t("of the Lynx", "du lynx"), stats: ["power", "crit"] },
  { name: t("of the Hare", "du lièvre"), stats: ["swiftness", "haste"] },
  { name: t("of the Tortoise", "de la tortue"), stats: ["armor", "spirit"] },
  { name: t("of the Viper", "de la vipère"), stats: ["power", "haste"] }
];

// ---- sets and boss items (Kevin, 10 Dec 2026: more loot and gear) ----

/** The armour slots a set covers. */
export const SET_SLOTS: Slot[] = ["head", "shoulders", "chest", "legs"];
export interface SetDef { name: Text; two: Partial<Record<Effect, number>>; four: Partial<Record<Effect, number>> }
/** One set per zone (index = zone index), dropping from its elites, its great foe and its dungeon at rare or better. */
export const SETS: SetDef[] = [
  { name: t("Vigil of Brightvale", "Veille de Clairval"), two: { hp: 6 }, four: { regen: 6, hp: 6 } },
  { name: t("Harrowfield Reaper's Garb", "Tenue du moissonneur des Champs-Herses"), two: { dmg: 4 }, four: { crit: 5, dmg: 3 } },
  { name: t("Gloamwood Stalker", "Traqueur du Bois-Crépuscule"), two: { crit: 4 }, four: { haste: 5, speed: 4 } },
  { name: t("Mirefen Bogwalker", "Arpenteur de Fange-Marais"), two: { regen: 6 }, four: { hp: 10, armor: 1 } },
  { name: t("Sunscar Nomad", "Nomade du Soleil-Balafre"), two: { speed: 5 }, four: { dmg: 6, pickup: 30 } },
  { name: t("Frosthollow Bulwark", "Rempart de Creux-de-Givre"), two: { armor: 1 }, four: { hp: 12, regen: 4 } },
  { name: t("Cinderdeep Forgeborn", "Né-de-la-forge du Gouffre-Braise"), two: { dmg: 5 }, four: { area: 10, dmg: 3 } },
  { name: t("Blightmarch Plaguewarden", "Garde-peste de Marche-Rouille"), two: { haste: 5 }, four: { dmg: 8, crit: 3 } }
];
/** What a boss's own item does: picked from the boss id, so the same boss always gives the same perk. */
const PERKS: Partial<Record<Effect, number>>[] = [
  { reroll: 1 }, { second_wind: 1 }, { opening: 1 }, { chest_heal: 1 }, { area: 12 }, { pickup: 40 }, { luck: 12 }, { gold: 20 }, { xp: 12 }, { crit: 6 }, { haste: 6 }, { dmg: 8 }
];
export function uniquePerk(boss: string): Partial<Record<Effect, number>> {
  let h = 0;
  for (let i = 0; i < boss.length; i++) h = (h * 31 + boss.charCodeAt(i)) >>> 0;
  return PERKS[h % PERKS.length]!;
}
/** Set pieces worn per set. */
export function setCounts(gear: Partial<Record<Slot, Item>>): Map<number, number> {
  const n = new Map<number, number>();
  for (const it of Object.values(gear)) if (it && it.set !== undefined && SETS[it.set]) n.set(it.set, (n.get(it.set) ?? 0) + 1);
  return n;
}
/** Everything worn gear adds beyond its stats: set bonuses and boss perks, in talent effects. */
export function gearEffects(gear: Partial<Record<Slot, Item>>): Partial<Record<Effect, number>> {
  const out: Partial<Record<Effect, number>> = {};
  const add = (e: Partial<Record<Effect, number>>) => { for (const [k, v] of Object.entries(e)) out[k as Effect] = (out[k as Effect] ?? 0) + (v ?? 0); };
  for (const [set, n] of setCounts(gear)) { if (n >= 2) add(SETS[set]!.two); if (n >= 4) add(SETS[set]!.four); }
  for (const it of Object.values(gear)) if (it?.unique) add(uniquePerk(it.unique));
  return out;
}

/** The name of an item in a language. */
export function itemName(item: Item, lang: Lang): string {
  if (item.unique) {
    const boss = BOSSES.find((b) => b.id === item.unique)?.name[lang];
    const [en, fr] = BASES[item.slot][item.base % BASES[item.slot].length]!;
    if (boss) return lang === "fr" ? `${fr} de ${boss}` : `${boss}'s ${en}`;
  }
  if (item.set !== undefined && SETS[item.set]) {
    const [en, fr] = BASES[item.slot][item.base % BASES[item.slot].length]!;
    const set = SETS[item.set]!.name;
    return lang === "fr" ? `${fr} : ${set.fr}` : `${set.en} ${en}`;
  }
  const [en, fr, fem] = BASES[item.slot][item.base % BASES[item.slot].length]!;
  const zone = ZONE_WORDS[item.zone] ?? null;
  const suffix = SUFFIXES[item.suffix % SUFFIXES.length]!.name;
  if (item.quality === 0) return lang === "fr" ? `${fr} ${fem ? "usée" : "usé"}` : `Worn ${en}`;
  if (item.quality === 1) return lang === "fr" ? `${fr} ${fem ? "simple" : "simple"}` : `Plain ${en}`;
  if (item.quality === 2) return lang === "fr" ? `${fr} ${suffix.fr}` : `${en} ${suffix.en}`;
  if (lang === "fr") return zone ? `${fr} ${zone[1]} ${suffix.fr}` : `${fr} ${suffix.fr}`;
  return zone ? `${zone[0]} ${en} ${suffix.en}` : `${en} ${suffix.en}`;
}

/** The item level an item counts at, with the blacksmith's work. */
export const effectiveIlvl = (item: Item): number => item.ilvl + (item.forged ?? 0);

/** A small deterministic random for loot (mulberry32). */
export function lootRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** Stats an item of this quality and item level carries: power or stamina first, then its suffix's two. */
export function rollStats(slot: Slot, quality: Quality, ilvl: number, suffix: number, rng: () => number): Partial<Record<Stat, number>> {
  const budget = Math.max(1, Math.round(ilvl * QUALITY_BUDGET[quality]!));
  const stats: Partial<Record<Stat, number>> = {};
  const add = (s: Stat, n: number) => { if (n > 0) stats[s] = (stats[s] ?? 0) + n; };
  if (quality <= 1) {
    // grey and white: one main stat (weapons and trinkets lean to power, armour to stamina, with a little armor)
    const main: Stat = slot === "weapon" || slot === "trinket" ? "power" : rng() < 0.5 ? "stamina" : "power";
    add(main, Math.round(budget * 0.75));
    if (slot !== "weapon" && slot !== "trinket") add("armor", Math.round(budget * 0.25));
    return stats;
  }
  const [a, b] = SUFFIXES[suffix % SUFFIXES.length]!.stats;
  const main: Stat = slot === "weapon" ? "power" : a === "power" || b === "power" ? "stamina" : rng() < 0.5 ? "power" : "stamina";
  add(main, Math.round(budget * 0.4));
  add(a, Math.round(budget * 0.32));
  add(b, Math.round(budget * 0.28));
  return stats;
}

let nextUid = 1;
/** Keep new uids above every item already in a save. */
export const seenUid = (uid: number): void => { if (uid >= nextUid) nextUid = uid + 1; };

/** A new item. `zone` is the index of the zone it dropped in (-1 for none). */
export function makeItem(slot: Slot, quality: Quality, ilvl: number, zone: number, rng: () => number): Item {
  const suffix = Math.floor(rng() * SUFFIXES.length);
  return {
    uid: nextUid++, slot, quality, ilvl: Math.max(1, Math.round(ilvl)), base: Math.floor(rng() * BASES[slot].length), zone: zone >= 0 ? zone : 99, suffix,
    stats: rollStats(slot, quality, ilvl, suffix, rng)
  };
}

/** What an item's stats are worth after the blacksmith (stats grow with the item level). */
export function itemStats(item: Item): Partial<Record<Stat, number>> {
  if (!item.forged) return item.stats;
  const k = effectiveIlvl(item) / Math.max(1, item.ilvl);
  const out: Partial<Record<Stat, number>> = {};
  for (const s of STATS) if (item.stats[s]) out[s] = Math.round(item.stats[s]! * k);
  return out;
}

/** A rough worth of an item for comparing two (the sum of its stats, power and stamina counted a little more). */
export function itemScore(item: Item): number {
  const s = itemStats(item);
  let n = 0;
  for (const k of STATS) n += (s[k] ?? 0) * (k === "power" ? 1.2 : k === "stamina" ? 1.1 : 1);
  return Math.round(n * 10) / 10;
}

/** What a vendor pays for an item, in copper. */
export const sellPrice = (item: Item): number => Math.round((5 + item.ilvl * item.ilvl * 0.6) * [1, 2, 4, 8, 16][item.quality]!);
/** What the blacksmith asks to improve an item by one item level (at most 10 times), in copper. */
export const forgePrice = (item: Item): number => Math.round((40 + effectiveIlvl(item) ** 2 * 3) * [1, 1, 1.5, 2.5, 4][item.quality]!);
export const MAX_FORGE = 10;

/** Gold, silver and copper, an MMO's way: 1 g = 100 s = 10,000 c. */
export function money(copper: number): { g: number; s: number; c: number } {
  const n = Math.max(0, Math.floor(copper));
  return { g: Math.floor(n / 10000), s: Math.floor((n % 10000) / 100), c: n % 100 };
}

/** Which painted look the worn armour earns: 3 four epic armour pieces, 2 a full set or four rare, 1 four uncommon, else 0. */
export function gearTier(gear: Partial<Record<Slot, Item>>): number {
  const armour = (["head", "shoulders", "chest", "hands", "legs", "feet"] as Slot[]).map((s) => gear[s]).filter((x): x is Item => !!x);
  const atLeast = (q: number) => armour.filter((x) => x.quality >= q).length;
  if (atLeast(4) >= 4) return 3;
  if ([...setCounts(gear).values()].some((n) => n >= 4) || atLeast(3) >= 4) return 2;
  return atLeast(2) >= 4 ? 1 : 0;
}
