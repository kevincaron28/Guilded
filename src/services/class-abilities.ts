import { canonicalClass } from "./character-display.js";
import type { WowClass } from "../wow-specializations.js";

// What each class can do in WoW Forever that the game's damage meter counts as an interrupt or a dispel, and from which level. Role grades
// leave a part out for a class that has nothing for it (role-grades.ts), instead of giving it the lowest place for a spell it does not have.
//
// Read on 31 December 2026, for WoW Forever and not for another version:
//   Interrupts. Blizzard's class deep dives say who has none: Paladins "have no interrupt", Hunters "cannot Stun or Interrupt", Druids "cannot
//   Silence or Interrupt" (news.blizzard.com 24302099 and 24301515). A bear's Feral Charge talent can still stop a cast; it is rare, so the part
//   stays out for every druid. A stun (Hammer of Justice, Bash) is not an interrupt for the meter.
//   The others: Shield Bash 12 and Pummel 38, Kick 12, Counterspell 24, Earth Shock 4, the felhunter's Spell Lock 36 (a pet's interrupts count for
//   its owner), and Silence, a Shadow talent from level 30 (warcraft.wiki.gg, "<Class> abilities (Forever)").
//   Dispels. All four healing classes have one: Purify 8 and Cleanse 42, Cure Disease 14 and Dispel Magic 18, Cure Poison 14 and Remove Curse 24,
//   Purge 12, Cure Poison 16 and Cure Disease 22 (same pages).
// The specialization is not used: a run only knows it for some players.
const INTERRUPT_FROM: Partial<Record<WowClass, number | null>> = {
  Warrior: 12, Rogue: 12, Mage: 24, Shaman: 4, Warlock: 36, Priest: 30, Paladin: null, Hunter: null, Druid: null
};
const DISPEL_FROM: Partial<Record<WowClass, number | null>> = { Paladin: 8, Priest: 14, Druid: 14, Shaman: 12 };

/** False only when it is certain that this class cannot do it at this level; an unknown class or level counts as able. */
function able(table: Partial<Record<WowClass, number | null>>, className: string | null | undefined, level: number | null | undefined): boolean {
  const name = canonicalClass(className), from = name ? table[name] : undefined;
  if (from === undefined) return true;
  return from !== null && !(typeof level === "number" && level >= 1 && level < from);
}
export const canInterrupt = (className: string | null | undefined, level?: number | null): boolean => able(INTERRUPT_FROM, className, level);
export const canDispel = (className: string | null | undefined, level?: number | null): boolean => able(DISPEL_FROM, className, level);
