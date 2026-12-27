import { CLASSES, FOREVER_CLASSES, FOREVER_SPECS, SPECS } from "../wow-data.js";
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

/** The class a person picked or typed ("death knight"), under its English name, or null when their guild's version does not have it. */
export function editionClass(value: string | null | undefined, edition: string | null | undefined): string | null {
  const wanted = (value ?? "").trim().toLowerCase();
  return editionClasses(edition).find((name) => name.toLowerCase() === wanted) ?? null;
}

/** The specs to suggest: the Classic talent trees, or the later ones (Outlaw replaced Combat on Retail only; Guardian druids came with Mists). */
export function editionSpecs(edition: string | null | undefined): Record<string, string[]> {
  if (edition !== "retail" && edition !== "classic-mists") return FOREVER_SPECS;
  const gone = edition === "retail" ? "Combat" : "Outlaw";
  return Object.fromEntries(editionClasses(edition).map((name) => [name, SPECS[name]!.filter((spec) => !(name === "Rogue" && spec === gone))]));
}
