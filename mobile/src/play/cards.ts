// What a level-up card changes, in numbers, and what an elite's chest raised: so a choice takes a glance, not a read
// (engine 3 has fewer, bigger cards: docs/plans/DAILY_DUNGEON_RUN.md section 5c). Renderer-only: the engine stays the bot's rules.
import type { Lang } from "../i18n";
import { PASSIVE_STEP, STEPS_PER_SECOND, SURGE_KILLS, featDef, powerValue, weaponStats, type Offer, type PassiveId, type WeaponStats } from "./engine";

/** How long a hand stays before the middle card is taken (ms): with the class powers there is more worth reading. A tap ends it. */
export const cardMs = (run: { pow?: unknown }): number => (run.pow ? 3500 : 2200);

type Held = { weapons: { id: string; level: number }[]; passives: { id: string; level: number }[]; feats?: { id: string; level: number }[]; /** A one-minute fight; without it, a party's, where a class power has its own numbers. */ blitz?: unknown };

const LABEL = {
  dmg: { en: "Damage", fr: "Dégâts" },
  cd: { en: "Every", fr: "Toutes les" },
  count: { en: "Count", fr: "Nombre" },
  area: { en: "Area", fr: "Zone" },
  pierce: { en: "Pierce", fr: "Perce" }
} as const;

const PASSIVE_LABEL: Record<PassiveId, { en: string; fr: string; unit: "%" | ""; minus?: boolean }> = {
  whetstone: { en: "damage", fr: "de dégâts", unit: "%" },
  hourglass: { en: "cooldown", fr: "de recharge", unit: "%", minus: true },
  swift_boots: { en: "speed", fr: "de vitesse", unit: "%" },
  heart_charm: { en: "max Health", fr: "de Santé max", unit: "" },
  iron_skin: { en: "armour", fr: "d'armure", unit: "" },
  lodestone: { en: "pickup range", fr: "de portée de ramassage", unit: "%" },
  grave_dust: { en: "area", fr: "de zone", unit: "%" },
  lucky_coin: { en: "chance to hit twice", fr: "de chances de frapper deux fois", unit: "%" },
  // Trash Pull 1.3's arsenal relics
  frost_sigil: { en: "damage to slowed monsters", fr: "de dégâts aux monstres ralentis", unit: "%" },
  spirit_bell: { en: "duration", fr: "de durée", unit: "%" }
};

const seconds = (steps: number, lang: Lang) => {
  const s = String(Number((steps / STEPS_PER_SECOND).toFixed(2)));
  return lang === "fr" ? `${s.replace(".", ",")} s` : `${s}s`;
};

/** The numbers a card changes, as short "label a → b" parts (at most three). Empty for a new weapon: its text says what it does. */
export function cardChanges(offer: Offer, held: Held, lang: Lang): string[] {
  if (offer.kind === "feat") return [featText(offer.id, offer.level, lang, held.feats?.find((x) => x.id === offer.id)?.level ?? 0, !held.blitz)];
  if (offer.kind === "weapon") {
    const owned = held.weapons.find((w) => w.id === offer.id);
    if (!owned) return [];
    const a = weaponStats(offer.id, owned.level, false), b = weaponStats(offer.id, offer.level, false);
    const out: string[] = [];
    const keys: (keyof WeaponStats)[] = ["dmg", "count", "cd", "pierce", "area"];
    for (const k of keys) {
      if (a[k] === b[k] || out.length >= 3) continue;
      const label = LABEL[k as keyof typeof LABEL][lang];
      if (k === "cd") out.push(`${label} ${seconds(a.cd, lang)} → ${seconds(b.cd, lang)}`);
      else out.push(`${label} ${a[k]} → ${b[k]}`);
    }
    return out;
  }
  const owned = held.passives.find((p) => p.id === offer.id)?.level ?? 0;
  const step = PASSIVE_STEP[offer.id], label = PASSIVE_LABEL[offer.id];
  const sign = label.minus ? "-" : "+";
  const fmt = (level: number) => `${sign}${step * level}${label.unit === "%" ? (lang === "fr" ? " %" : "%") : ""}`;
  return owned ? [`${fmt(owned)} → ${fmt(offer.level)} ${label[lang]}`] : [`${fmt(offer.level)} ${label[lang]}`];
}

/** Levels that rose between two moments (an elite's chest): what to show in the chest banner, weapons first. */
export function raised(before: Held, after: Held): { id: string; level: number }[] {
  const out: { id: string; level: number }[] = [];
  for (const list of ["weapons", "passives"] as const) {
    for (const item of after[list]) {
      const was = before[list].find((x) => x.id === item.id)?.level ?? 0;
      if (item.level > was) out.push({ id: item.id, level: item.level });
    }
  }
  return out;
}

/** A copy of what the hero holds, for raised(). */
export const heldOf = (run: Held): Held => ({ weapons: run.weapons.map((w) => ({ id: w.id, level: w.level })), passives: run.passives.map((p) => ({ id: p.id, level: p.level })) });

/** A class feat's rule at a level, its number shown as "a → b" when it is an upgrade of the level held. */
export function featText(id: string, level: number, lang: Lang, had = 0, party = false): string {
  const def = featDef(id);
  if (!def) return id;
  const n = String(powerValue(def, level, party)), was = had && had !== level ? String(powerValue(def, had, party)) : "";
  // a party has no PULL: there the bear comes with the class's ending, after so many kills
  const text = party && def.fx === "bear" ? { en: `Every ${SURGE_KILLS} kills: bear for {n} s`, fr: `Tous les ${SURGE_KILLS} ennemis : ours {n} s` } : def.text;
  return text[lang].replace("{n}", was ? `${was} → ${n}` : n);
}
