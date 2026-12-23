// The Frostfall event's fight (game/winterEvent.ts): its Frosthollow stage with the "frost" twist, at the hero's level, with
// the Hall but no Heat (an event is the same for everyone). Kept apart from winterEvent.ts so the account's save code can read
// event records without loading the campaign.
// Later: the "Frost Crypt" arena and boss (campaign/frostCrypt.ts, another 1.3 change) could replace FROSTFALL.stage here:
// build the run with frostCryptRun and keep the twist, the level and finishEvent as they are.
import type { HeroId, RunState } from "../play/engine";
import { stageById } from "../campaign/content";
import { stageRun, type HeroSave } from "../campaign/progress";
import type { Account } from "../campaign/account";
import { FROSTFALL, eventLevel, type EventDef } from "./winterEvent";

export function winterRun(hero: HeroId, h: HeroSave, seed: number, account?: Pick<Account, "hall" | "renown">, def: EventDef = FROSTFALL): RunState {
  return stageRun(hero, h, def.stage, seed, false, account ? { hall: account.hall, renown: account.renown, heat: {} } : undefined, { twist: "frost", level: eventLevel(def, h.level) });
}

/** The event stage as the account sees it (renown and embers as an elite stage at the event's level). */
export function eventStage(def: EventDef, heroLevel: number): { id: string; level: number; kind: string } {
  return { id: def.id, level: eventLevel(def, heroLevel), kind: stageById(def.stage)?.stage.kind ?? "elite" };
}
