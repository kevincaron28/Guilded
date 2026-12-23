// Trash Pull 1.3 "Season of Frost": Frostfall, a limited winter event inside the season (9 to 23 February 2027, local days).
// While it runs the hub shows its tile: a Frosthollow fight (Trapper Hrolf's stage) under the event's own "frost" twist
// (campaign/twists.ts: icy ground slows the monsters and the hero, and more of them come), met at the hero's own level.
// Each run pays season points (game/season.ts); the first win pays the event's title. The run is built in game/winterRun.ts.
// All on the phone, saved in the account.
import type { Text } from "../play/engine";
import type { Account } from "../campaign/account";
import { grantCosmetic } from "./cosmetics";

export interface EventDef { id: string; name: Text; about: Text; start: string; end: string; stage: string; title: string; minLevel: number }
export const FROSTFALL: EventDef = {
  id: "frostfall-2027",
  name: { en: "Frostfall", fr: "Tombée du givre" },
  about: {
    en: "The cold came down the mountain overnight. In Frosthollow the ground has turned to ice: everything slides, and the trapper's pack comes in numbers. Win once for the Frostfall Legend title.",
    fr: "Le froid est descendu de la montagne pendant la nuit. À Creux-de-Givre, le sol est devenu glace : tout glisse, et la meute du trappeur arrive en nombre. Gagne une fois pour le titre Légende de la Tombée du givre."
  },
  start: "2027-02-09", end: "2027-02-23", stage: "frosthollow-4", title: "frostfall_legend", minLevel: 10
};

export type EventPhase = "soon" | "live" | "over";
/** `preview` (dev builds only, game/seasonRun.ts) opens it whatever the date. */
export function eventPhase(def: EventDef, today: string, preview = false): EventPhase {
  if (preview) return "live";
  return today < def.start ? "soon" : today <= def.end ? "live" : "over";
}
/** The level the event's monsters are met at: the hero's own, from the event's lowest level, at most 60. */
export const eventLevel = (def: EventDef, heroLevel: number): number => Math.max(def.minLevel, Math.min(60, Math.floor(heroLevel)));

export interface EventRecord { runs: number; wins: number }
/** A finished event run: counts it, and the first win gives the event's title. Nothing outside the event's days. */
export function finishEvent(a: Account, def: EventDef, won: boolean, today: string, preview = false): { counted: boolean; firstWin: boolean } {
  if (eventPhase(def, today, preview) !== "live") return { counted: false, firstWin: false };
  const before = a.events?.[def.id] ?? { runs: 0, wins: 0 };
  const rec: EventRecord = { runs: before.runs + 1, wins: before.wins + (won ? 1 : 0) };
  a.events = { ...(a.events ?? {}), [def.id]: rec };
  const firstWin = won && before.wins === 0;
  if (won) grantCosmetic(a, "title", def.title);
  return { counted: true, firstWin };
}

export function parseEvents(raw: unknown): Record<string, EventRecord> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, EventRecord> = {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{1,24}$/.test(id) || !v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const runs = num(r["runs"]);
    out[id] = { runs, wins: Math.min(runs, num(r["wins"])) };
  }
  return Object.keys(out).length ? out : null;
}
