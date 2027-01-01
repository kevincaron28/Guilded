import { canonicalClass } from "./character-display.js";
import type { WowClass } from "../wow-specializations.js";

// What each class can do in WoW Forever that the game's damage meter counts as an interrupt or a dispel, and from which level. Role grades
// leave a part out for a class that has nothing for it (role-grades.ts), instead of giving it the lowest place for a spell it does not have.
//
// Read on 31 December 2026, for WoW Forever and not for another version:
//   Interrupts every player of the class has: Shield Bash 12 and Pummel 38, Kick 12, Counterspell 24, Earth Shock 4.
//   Interrupts only some players of the class have, by a talent or a pet: a druid's Feral Charge in bear form (talent of the third row, so from level 20;
//   the cat's version "does not interrupt"), a priest's Silence (Shadow talent from level 30) and the warlock felhunter's Spell Lock (36; guides play the
//   imp or the sayaad in dungeons). A run does not say who has the talent or which demon was out. This season's runs with the game's meter agree:
//   an interrupt in 15% of the druid runs, 16% of the priest runs and none of the 83 warlock runs, against 65 to 84% for the four classes above.
//   No interrupt at all: Paladins "have no interrupt", Hunters "cannot Stun or Interrupt" (Blizzard's class deep dives, news.blizzard.com 24302099 and
//   24301515; none in 233 runs). A stun (Hammer of Justice, Bash) is not an interrupt for the meter.
//   Dispels. All four healing classes have one: Purify 8 and Cleanse 42, Cure Disease 14 and Dispel Magic 18, Cure Poison 14 and Remove Curse 24,
//   Purge 12, Cure Poison 16 and Cure Disease 22 (warcraft.wiki.gg, "<Class> abilities (Forever)", as the levels above).
// The specialization is not used: a run only knows it for some players.

/** Who can interrupt: every player of the class, only some of them (a talent or a pet), or nobody. */
export type InterruptBy = "class" | "some" | "none";
const INTERRUPTS: Partial<Record<WowClass, { by: InterruptBy; from: number }>> = {
  Warrior: { by: "class", from: 12 }, Rogue: { by: "class", from: 12 }, Mage: { by: "class", from: 24 }, Shaman: { by: "class", from: 4 },
  Druid: { by: "some", from: 20 }, Priest: { by: "some", from: 30 }, Warlock: { by: "some", from: 36 },
  Paladin: { by: "none", from: 0 }, Hunter: { by: "none", from: 0 }
};
const DISPEL_FROM: Partial<Record<WowClass, number>> = { Paladin: 8, Priest: 14, Druid: 14, Shaman: 12 };
const below = (level: number | null | undefined, from: number) => typeof level === "number" && level >= 1 && level < from;

/** "none" below the level of the spell; an unknown level counts as high enough, and an unknown class may or may not have one. */
export function interruptBy(className: string | null | undefined, level?: number | null): InterruptBy {
  const name = canonicalClass(className), known = name ? INTERRUPTS[name] : undefined;
  return !known ? "some" : below(level, known.from) ? "none" : known.by;
}
/** False only when it is certain that this class cannot do it at this level; an unknown class or level counts as able. */
export function canDispel(className: string | null | undefined, level?: number | null): boolean {
  const name = canonicalClass(className), from = name ? DISPEL_FROM[name] : undefined;
  return from === undefined || !below(level, from);
}
