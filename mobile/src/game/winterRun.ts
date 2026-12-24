// The Frostfall event's fight (game/winterEvent.ts): its Frosthollow stage with the "frost" twist, at the hero's level, with
// the Hall but no Heat (an event is the same for everyone). Kept apart from winterEvent.ts so the account's save code can read
// event records without loading the campaign.
// The Frost Crypt event (kind "crypt") builds its run with frostCryptRun (campaign/frostCrypt.ts) at the event's level, with
// the Hall and no Heat either.
import type { HeroId, RunState } from "../play/engine";
import { stageById, type StageDef } from "../campaign/content";
import { frostCryptRun, frostCryptStage } from "../campaign/frostCrypt";
import { stageRun, type HeroSave } from "../campaign/progress";
import type { Account } from "../campaign/account";
import { eventLevel, type EventDef } from "./winterEvent";

export function winterRun(hero: HeroId, h: HeroSave, seed: number, account: Pick<Account, "hall" | "renown"> | undefined, def: EventDef, thin?: number): RunState {
  if (def.kind === "crypt") return frostCryptRun(hero, h, seed, account ? { hall: account.hall, renown: account.renown, heat: {} } : undefined, eventLevel(def, h.level), thin);
  return stageRun(hero, h, def.stage, seed, false, account ? { hall: account.hall, renown: account.renown, heat: {} } : undefined, { twist: "frost", level: eventLevel(def, h.level), ...(thin !== undefined ? { thin } : {}) });
}

/** The stage a finished event run is judged against (won or lost). */
export function eventFight(def: EventDef, heroLevel: number): StageDef | null {
  return def.kind === "crypt" ? frostCryptStage(eventLevel(def, heroLevel)) : stageById(def.stage)?.stage ?? null;
}

/** The event stage as the account sees it (renown and embers as an elite stage at the event's level). */
export function eventStage(def: EventDef, heroLevel: number): { id: string; level: number; kind: string } {
  return { id: def.id, level: eventLevel(def, heroLevel), kind: def.kind === "crypt" ? "dungeon" : stageById(def.stage)?.stage.kind ?? "elite" };
}
