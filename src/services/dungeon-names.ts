import type { Lang } from "../i18n.js";
import { dungeonDisplayName } from "./dungeon-card.js";

// A dungeon name, always English. A run stores the name the UPLOADER's client reported (a French client says "Mortemines"), so a
// public table that shows run.dungeonName shows the first uploader's language. The canonical English name comes from the instance
// (and route) id (dungeon-name-table.ts), and the name stays English on French pages (owner decision, 20 Nov 2026).

type Encounters = readonly { id?: number | undefined; kind?: string | undefined; name?: string | undefined; success?: boolean | undefined }[];
interface NamedRun { instanceId: number; dungeonName: string; routeKey?: string | null | undefined; evidence?: { encounters?: readonly unknown[] | undefined } | null }

const asDisplay = (run: NamedRun) => ({ dungeonName: run.dungeonName, instanceId: run.instanceId, routeKey: run.routeKey, encounters: run.evidence?.encounters as Encounters });

/** The canonical English name of the dungeon (or route); the uploaded name only when the instance is unknown. */
export function englishDungeonName(run: NamedRun): string {
  return dungeonDisplayName(asDisplay(run), "en");
}

/** The English name, wing included, of a run as the bot stores it: its kills are in `competitionData`. */
export function storedDungeonName(run: { dungeonName: string; instanceId?: number | null | undefined; competitionData?: unknown }): string {
  const encounters = (run.competitionData as { encounters?: unknown } | null | undefined)?.encounters;
  return dungeonDisplayName({ dungeonName: run.dungeonName, instanceId: run.instanceId, encounters: Array.isArray(encounters) ? encounters as Encounters : undefined });
}

/** The dungeon name, always English, whichever language the uploader's client used. */
export function localDungeonName(run: NamedRun, lang: Lang): string {
  return dungeonDisplayName(asDisplay(run), lang);
}
