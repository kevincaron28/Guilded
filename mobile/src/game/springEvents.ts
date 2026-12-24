// Trash Pull 1.4 "The Sunken Court": the two events after the Season of Frost, both on the phone and saved in the account's
// event records (game/winterEvent.ts), with nothing that adds power.
// - Tidebreak (9 to 23 March 2027, local days, the Sunken Court's first two weeks): the first win against each of the
//   Court's four bosses during the event pays embers, and beating all four gives the Tidebreaker title. Co-op, with friends
//   or AI allies (coop/CoopPage.tsx records it).
// - The Key Cup (23 March to 5 April 2027): two weeks of keyed dungeons (campaign/keys.ts). The highest key won during the
//   cup is kept, and a key 10 or higher won gives the Key Cup frame (campaign/CampaignPage.tsx records it).
import type { Text } from "../play/engine";
import type { Account } from "../campaign/account";
import { grantCosmetic } from "./cosmetics";
import { eventPhase, type EventPhase, type EventRecord } from "./winterEvent";

export interface TideDef { id: string; name: Text; start: string; end: string; zone: string; bosses: string[]; embers: number; title: string }
export const TIDEBREAK: TideDef = {
  id: "tidebreak-2027",
  name: { en: "Tidebreak", fr: "Brise-marée" },
  start: "2027-03-09", end: "2027-03-23", zone: "sunkencourt",
  bosses: ["sunkencourt-1", "sunkencourt-2", "sunkencourt-3", "sunkencourt-4"],
  embers: 150, title: "tidebreaker"
};

export interface CupDef { id: string; name: Text; start: string; end: string; goal: number; frame: string }
export const KEY_CUP: CupDef = {
  id: "keycup-2027",
  name: { en: "Key Cup", fr: "Coupe des clés" },
  start: "2027-03-23", end: "2027-04-05", goal: 10, frame: "keycup"
};

export const tidePhase = (today: string, preview = false, def: TideDef = TIDEBREAK): EventPhase => eventPhase(def, today, preview);
export const cupPhase = (today: string, preview = false, def: CupDef = KEY_CUP): EventPhase => eventPhase(def, today, preview);

/** A boss's record id in the account's events (fits parseEvents' 24 characters). */
export const tideRecordId = (stageId: string): string => `tide-${stageId}`;
const rec = (a: Account, id: string): EventRecord => a.events?.[id] ?? { runs: 0, wins: 0 };
const put = (a: Account, id: string, r: EventRecord) => { a.events = { ...(a.events ?? {}), [id]: r }; };

/** How many of the Court's bosses this account has beaten during Tidebreak. */
export const tideCleared = (a: Account, def: TideDef = TIDEBREAK): number => def.bosses.filter((b) => rec(a, tideRecordId(b)).wins > 0).length;

/**
 * A finished party fight. Only a Sunken Court boss during Tidebreak counts: a first win against that boss pays the event's
 * embers (added to the account here), and the fourth boss beaten gives the title. Anything else changes nothing.
 */
export function finishTidebreak(a: Account, stageId: string, won: boolean, today: string, preview = false, def: TideDef = TIDEBREAK):
  { counted: boolean; embers: number; firstClear: boolean; allCleared: boolean } {
  if (tidePhase(today, preview, def) !== "live" || !def.bosses.includes(stageId)) return { counted: false, embers: 0, firstClear: false, allCleared: false };
  const id = tideRecordId(stageId), before = rec(a, id);
  put(a, id, { runs: before.runs + 1, wins: before.wins + (won ? 1 : 0) });
  const firstClear = won && before.wins === 0;
  const embers = firstClear ? def.embers : 0;
  a.embers += embers;
  const allCleared = firstClear && tideCleared(a, def) === def.bosses.length;
  if (allCleared) grantCosmetic(a, "title", def.title);
  return { counted: true, embers, firstClear, allCleared };
}

/** The best key won during the cup (0: none yet). */
export const cupBest = (a: Account, def: CupDef = KEY_CUP): number => rec(a, def.id).best ?? 0;

/**
 * A finished keyed run at `keyLevel` (the key it was played at). During the cup it is counted, a win keeps the highest key,
 * and the first win at the goal key or higher gives the frame.
 */
export function finishKeyCup(a: Account, keyLevel: number, won: boolean, today: string, preview = false, def: CupDef = KEY_CUP):
  { counted: boolean; best: number; frameNow: boolean } {
  if (cupPhase(today, preview, def) !== "live" || !(keyLevel > 0)) return { counted: false, best: cupBest(a, def), frameNow: false };
  const before = rec(a, def.id), oldBest = before.best ?? 0;
  const best = won ? Math.max(oldBest, Math.floor(keyLevel)) : oldBest;
  put(a, def.id, { runs: before.runs + 1, wins: before.wins + (won ? 1 : 0), ...(best ? { best } : {}) });
  const frameNow = best >= def.goal && oldBest < def.goal;
  if (frameNow) grantCosmetic(a, "frame", def.frame);
  return { counted: true, best, frameNow };
}
