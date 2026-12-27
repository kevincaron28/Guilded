import { CLASSES, FOREVER_CLASSES } from "../wow-data.js";
import { EDITION_LABELS, type GameEdition } from "./game-edition.js";

// What a guild's boards and cards say differently in each WoW version (docs/plans/OTHER_WOW_VERSIONS.md, stage S2c): the level cap a
// levelling race runs to, the version's name, and the classes it has. Everything unknown reads as WoW Forever, as everywhere else.

/** Level caps, checked 2 November 2026: WoW Forever and Classic Era 60, TBC Anniversary 70, Mists Classic and Retail (Midnight) 90. */
const LEVEL_CAPS: Record<GameEdition, number> = { forever: 60, "classic-era": 60, "classic-tbc": 70, "classic-mists": 90, retail: 90 };
export const editionLevelCap = (edition: string | null | undefined): number => LEVEL_CAPS[edition as GameEdition] ?? LEVEL_CAPS.forever;
/** Every cap a race board can run to (its titles and channel names carry it). */
export const LEVEL_CAP_VALUES: readonly number[] = [...new Set(Object.values(LEVEL_CAPS))];

export const editionName = (edition: string | null | undefined): string => EDITION_LABELS[edition as keyof typeof EDITION_LABELS] ?? EDITION_LABELS.forever;

/** The nine original classes everywhere, plus the ones the later versions added. */
export function editionClasses(edition: string | null | undefined): readonly string[] {
  if (edition === "retail") return CLASSES;
  if (edition === "classic-mists") return [...FOREVER_CLASSES, "Death Knight", "Monk"];
  return FOREVER_CLASSES;
}
