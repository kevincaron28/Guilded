// A member's own character as the hero: their WoW class picks the Daily Dungeon Run class, and the name and class colour show on
// the unit frame. Class names are plain words (and the colours plain colours); no game art or names are used.
import type { HeroId, Role } from "./engine";

const CLASS_WORDS: Record<HeroId, string[]> = {
  warrior: ["warrior", "guerrier", "krieger", "guerrero"],
  paladin: ["paladin", "paladín"],
  hunter: ["hunter", "chasseur", "jäger", "jager", "cazador"],
  rogue: ["rogue", "voleur", "schurke", "pícaro", "picaro"],
  priest: ["priest", "prêtre", "pretre", "priester", "sacerdote"],
  shaman: ["shaman", "chaman", "schamane", "chamán"],
  mage: ["mage", "magier", "mago"],
  warlock: ["warlock", "démoniste", "demoniste", "hexenmeister", "brujo"],
  druid: ["druid", "druide", "druida"]
};

/** The hero class for a character's class name (English, French, German or Spanish), or null for a class the game does not have. */
export function heroOfClass(className: string): HeroId | null {
  const key = className.trim().toLowerCase();
  if (!key) return null;
  for (const [hero, words] of Object.entries(CLASS_WORDS) as [HeroId, string[]][]) if (words.includes(key)) return hero;
  return null;
}

/** A small role mark drawn in text: a shield, a cross, a sword. */
export const ROLE_MARK: Record<Role, string> = { tank: "🛡", healer: "✚", damage: "⚔" };
export const ROLE_COLOR: Record<Role, string> = { tank: "#6fa8ff", healer: "#7de07d", damage: "#ff7a6a" };

/** Item quality colours, the MMO way: common, uncommon, rare, epic, legendary. */
export const QUALITY = { common: "#ffffff", uncommon: "#1eff00", rare: "#0070dd", epic: "#a335ee", legendary: "#ff8000" } as const;

export interface PlayAs { id: string; name: string; level: number | null; hero: HeroId }
/** The characters a member can play as: those of a class the game has, main first. */
export function playableCharacters(list: { id: string; name: string; level: number | null; className: string; isMain: boolean }[]): PlayAs[] {
  return list
    .flatMap((c) => { const hero = heroOfClass(c.className); return hero ? [{ id: c.id, name: c.name, level: c.level, hero, main: c.isMain }] : []; })
    .sort((a, b) => Number(b.main) - Number(a.main) || (b.level ?? 0) - (a.level ?? 0))
    .map(({ id, name, level, hero }) => ({ id, name, level, hero }));
}
