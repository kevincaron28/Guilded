// Stage twists (Trash Pull 0.10, owner 10 Dec 2026: "very repetitive"): most campaign stages roll one twist from the run's
// seed, shown on the briefing and at the start of the fight, so the same stage plays differently each time it is replayed.
// The idea is Vampire Survivors' stage gimmicks and Hades' room modifiers: a twist changes the monsters, the hero or the
// light, and the harder ones pay more experience and gold. Campaign and co-op only (the daily crypt has no mods, no twist).
// A twist is a pure function of the seed, so every member of a co-op party rolls the same one.
import type { RunMods, ShrineKind, SpawnEvent, Text } from "../play/engine";
import type { StageDef } from "./content";

export type TwistId = "blood_moon" | "elite_pack" | "frenzy" | "hulking" | "glass_cannon" | "swarm_night" | "ambush" | "gold_rush" | "blessed" | "fog" | "frost" | "great_pull";

export interface TwistDef {
  id: TwistId; name: Text; text: Text;
  /** Extra experience and gold for the stage (%), and extra gold only (%). */
  bonus: number; gold?: number;
  /** The briefing chip's and the fight banner's colour. */
  color: string;
  /** Not on hold stages (they have no named foe). */
  noHold?: boolean;
}

const t = (en: string, fr: string): Text => ({ en, fr });

/** gear.ts's lootRng, kept here so the fight screen can read twists without loading the campaign's gear code. */
function rngOf(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

export const TWISTS: TwistDef[] = [
  { id: "blood_moon", name: t("Blood Moon", "Lune de sang"), text: t("Half again as many monsters. +50% experience and gold.", "Moitié plus de monstres. +50 % d'expérience et d'or."), bonus: 50, color: "#ff5a4a" },
  { id: "elite_pack", name: t("Elite Pack", "Meute d'élite"), text: t("Two extra elites roam the stage. +35% experience and gold.", "Deux élites de plus rôdent. +35 % d'expérience et d'or."), bonus: 35, color: "#b06cff" },
  { id: "frenzy", name: t("Frenzy", "Frénésie"), text: t("Monsters are faster but frailer. +20% experience and gold.", "Les monstres sont plus rapides mais plus fragiles. +20 % d'expérience et d'or."), bonus: 20, color: "#ff9a3a" },
  { id: "hulking", name: t("Hulking Foes", "Colosses"), text: t("Fewer monsters, but much tougher. +20% experience and gold.", "Moins de monstres, mais bien plus coriaces. +20 % d'expérience et d'or."), bonus: 20, color: "#a08060" },
  { id: "glass_cannon", name: t("Glass Cannon", "Canon de verre"), text: t("You hit 40% harder with 30% less Health. +25% experience and gold.", "Tu frappes 40 % plus fort avec 30 % de Santé en moins. +25 % d'expérience et d'or."), bonus: 25, color: "#6fd3ff" },
  { id: "swarm_night", name: t("Swarm Night", "Nuit de la nuée"), text: t("Trash swarms pour in almost twice as often. +30% experience and gold.", "Les nuées arrivent presque deux fois plus souvent. +30 % d'expérience et d'or."), bonus: 30, color: "#9bc45a" },
  { id: "ambush", name: t("Ambush", "Embuscade"), text: t("The named foe comes much sooner, a little weaker. +15% experience and gold.", "L'ennemi nommé arrive bien plus tôt, un peu affaibli. +15 % d'expérience et d'or."), bonus: 15, color: "#ff5f7a", noHold: true },
  { id: "gold_rush", name: t("Gold Rush", "Ruée vers l'or"), text: t("Every monster carries coin: double gold.", "Chaque monstre porte des pièces : or doublé."), bonus: 0, gold: 100, color: "#f2c94c" },
  { id: "blessed", name: t("Blessed Ground", "Terre bénie"), text: t("A shrine watches over you: +25% Health and a steady heal.", "Un autel veille sur toi : +25 % de Santé et un soin constant."), bonus: 0, color: "#fff2b0" },
  { id: "fog", name: t("Thick Fog", "Brouillard épais"), text: t("You only see what's close. +25% experience and gold.", "Tu ne vois que ce qui est proche. +25 % d'expérience et d'or."), bonus: 25, color: "#b8c4cc" }
];

/** Events' own twists (game/winterEvent.ts): kept out of TWISTS, so a stage never rolls one and the stages' rolls stay as they were. */
export const EVENT_TWISTS: TwistDef[] = [
  // Trash Pull 1.3 winter event: icy ground slows everyone, and the cold brings more of them
  { id: "frost", name: t("Frostfall", "Tombée du givre"), text: t("Icy ground: monsters are 18% slower, you are 10% slower, and a quarter more of them come.", "Sol glacé : les monstres sont 18 % plus lents, toi 10 % plus lent, et il en vient un quart de plus."), bonus: 30, color: "#8fd0ee" },
  // the launch event (game/events.ts): the biggest pulls in the game, made of soft targets
  { id: "great_pull", name: t("The Great Pull", "Le Grand Ménage"), text: t("Twice as many monsters, each with far less Health. Mow them down.", "Deux fois plus de monstres, chacun avec bien moins de Santé. Fauche-les."), bonus: 0, color: "#ffc94a" }
];

export const twistDef = (id: string | undefined): TwistDef | undefined => (id ? TWISTS.find((x) => x.id === id) ?? EVENT_TWISTS.find((x) => x.id === id) : undefined);

/** Share of stages with no twist (a calm one now and then keeps the twists special). */
const CALM = 0.2;

/** The twist a run of this stage gets from its seed: none in the first zone's first three stages (they teach the game), in
 * raids (their bosses are the twist) or on a calm roll. */
export function stageTwist(stage: Pick<StageDef, "id" | "kind">, seed: number): TwistId | undefined {
  if (stage.kind === "raid") return undefined;
  const [zoneId, step] = stage.id.split("-");
  if (zoneId === "brightvale" && Number(step) <= 3) return undefined;
  const rng = rngOf((seed ^ 0x7715a1) >>> 0);
  if (rng() < CALM) return undefined;
  const allowed = TWISTS.filter((x) => !(x.noHold && stage.kind === "hold"));
  return allowed[Math.floor(rng() * allowed.length)]!.id;
}

/** The Great Pull: twice the monsters, their Health and damage as a share of the stage's own (tuned with scripts/trash-pull-event-sim.ts). */
export const GREAT_PULL = { count: 2, foeHp: 0.5, foeDmg: 0.75 };

/** A twist's changes to the hero and the monsters (heroHp: the hero's Health before the twist, class and gear). */
export function twistMods(mods: RunMods, twist: TwistId | undefined, heroHp: number): RunMods {
  if (!twist) return mods;
  const m = { ...mods, twist };
  switch (twist) {
    case "frenzy": m.foeSpeed += 18; m.foeHp = Math.round(m.foeHp * 0.85); break;
    case "hulking": m.foeHp = Math.round(m.foeHp * 1.6); m.foeDmg = Math.round(m.foeDmg * 1.15); break;
    case "glass_cannon": m.dmg += 40; m.hp -= Math.round(heroHp * 0.3); break;
    case "ambush": if (m.bossAt < 1_000_000) { m.bossAt = Math.round(m.bossAt * 0.6); m.bossHp = Math.round(m.bossHp * 0.8); } break;
    case "blessed": m.hp += Math.round(heroHp * 0.25); m.regen += 8; break;
    case "great_pull": m.foeHp = Math.round(m.foeHp * GREAT_PULL.foeHp); m.foeDmg = Math.round(m.foeDmg * GREAT_PULL.foeDmg); break;
    case "frost": m.foeSpeed = Math.round(m.foeSpeed * 0.82); m.speed -= 10; break;
    default: break;
  }
  return m;
}

/** A twist's changes to the spawn schedule (h: a swarm's Health share marks the trash swarms). */
export function twistWaves(events: SpawnEvent[], twist: TwistId | undefined): SpawnEvent[] {
  if (twist === "blood_moon") for (const e of events) { if (e.n > 1 || e.h) e.n = Math.round(e.n * 1.5); }
  if (twist === "hulking") for (const e of events) { if (e.n > 1) e.n = Math.max(1, Math.round(e.n * 0.6)); }
  if (twist === "great_pull") for (const e of events) { if (e.n > 1 || e.h) e.n = Math.round(e.n * GREAT_PULL.count); }
  if (twist === "frost") for (const e of events) { if (e.n > 1 || e.h) e.n = Math.round(e.n * 1.25); }
  return events;
}

/** Experience and gold multipliers for a finished run of a twisted stage. */
export function twistReward(twist: string | undefined): { xp: number; gold: number } {
  const d = twistDef(twist);
  if (!d) return { xp: 1, gold: 1 };
  return { xp: 1 + d.bonus / 100, gold: 1 + (d.bonus + (d.gold ?? 0)) / 100 };
}

// ---- shrines (Trash Pull 0.10, part B): a deal in the middle of the fight, taken or left (Hades' Chaos gates) ----

export const SHRINES: { id: ShrineKind; name: Text; text: Text; color: string }[] = [
  { id: "fury", name: t("Shrine of Fury", "Autel de la fureur"), text: t("+60% damage for 25 s, but you take 40% more", "+60 % de dégâts pendant 25 s, mais tu en subis 40 % de plus"), color: "#ff5a3a" },
  { id: "storm", name: t("Shrine of Storms", "Autel des tempêtes"), text: t("Spells 35% faster for 25 s, but 3 less armour", "Sorts 35 % plus rapides pendant 25 s, mais 3 d'armure en moins"), color: "#6fb8ff" },
  { id: "greed", name: t("Shrine of Greed", "Autel de l'avidité"), text: t("Double experience for 30 s, and a ring of monsters now", "Expérience doublée pendant 30 s, et un cercle de monstres tout de suite"), color: "#f2c94c" },
  { id: "blood", name: t("Blood Shrine", "Autel du sang"), text: t("Lose 30% of your Health, gain a level now", "Perds 30 % de ta Santé, gagne un niveau tout de suite"), color: "#d0304a" },
  { id: "chance", name: t("Shrine of Chance", "Autel du hasard"), text: t("Heads: a full heal and a chest. Tails: an elite", "Pile : soin complet et un coffre. Face : une élite"), color: "#b06cff" }
];
export const shrineDef = (id: string): (typeof SHRINES)[number] | undefined => SHRINES.find((x) => x.id === id);

/** The shrines a solo run of this stage raises, from its seed: none in the first two stages or raids; one, two in a zone
 * boss's stage or a dungeon; never the same kind twice. Co-op runs have none (party.ts never asks). */
export function stageShrines(stage: Pick<StageDef, "id" | "kind">, seed: number): ShrineKind[] {
  if (stage.kind === "raid") return [];
  const [zoneId, step] = stage.id.split("-");
  if (zoneId === "brightvale" && Number(step) <= 2) return [];
  const rng = rngOf((seed ^ 0x5e1f3) >>> 0);
  const pool = SHRINES.map((x) => x.id);
  const n = stage.kind === "zone" || stage.kind === "dungeon" ? 2 : 1;
  const out: ShrineKind[] = [];
  for (let i = 0; i < n; i++) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  return out;
}
