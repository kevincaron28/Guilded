// Trash Pull 1.1 "Second Wind" (roadmap: "a quicker first fight, a clear next goal after it, and the first unlock in under
// 15 minutes"). A brand-new player's very first campaign fight is shorter: the pack leader comes sooner and has less Health.
// Only the first stage of the first zone, and only while no hero has won a stage yet; a replay is the stage as it always was.
// Campaign only: the daily crypt never reads any of this.
import { ZONES, type StageDef } from "./content";
import type { CampaignSave } from "./progress";
import { UNLOCKS, renownLevel, renownToLevel, type Unlock } from "./account";

/** The first fight's own pacing: seconds until the named foe comes (the stage's usual is 66), and the foe's Health in percent. */
export const FIRST_FIGHT = { bossAt: 35, bossHp: 70 } as const;

/** The stage every new player starts on. */
export const firstStageId = (): string => ZONES[0]!.stages[0]!.id;

/** Is this run a new player's very first fight: the first stage, and no hero with a won stage yet? */
export function firstFightOf(save: Pick<CampaignSave, "heroes">, stageId: string): boolean {
  return stageId === firstStageId() && Object.values(save.heroes).every((h) => !h || Object.keys(h.stars).length === 0);
}

/** The stage as the first fight plays it: the same stage, with the foe sooner and the run shortened by as much. */
export function quickStage(stage: StageDef): StageDef {
  const sooner = Math.max(0, stage.bossAt - FIRST_FIGHT.bossAt);
  return { ...stage, bossAt: stage.bossAt - sooner, length: stage.length - sooner };
}

/** After a first win in the first zone: the next stage to play, and how much renown the next account unlock still needs. */
export interface NextGoal { stageId: string; unlock: Unlock | null; renownLeft: number }

/** The "next goal" line on the result of a won first clear in the first zone (null for anything else, or with no next stage). */
export function nextGoalOf(stageId: string, won: boolean, firstClear: boolean, nextId: string | null, renown: number): NextGoal | null {
  if (!won || !firstClear || !nextId || !ZONES[0]!.stages.some((s) => s.id === stageId)) return null;
  const r = renownLevel(renown);
  const unlock = UNLOCKS.find((u) => u.level > r.level) ?? null;
  let left = 0;
  if (unlock) { left = r.need - r.into; for (let l = r.level + 1; l < unlock.level; l++) left += renownToLevel(l); }
  return { stageId: nextId, unlock, renownLeft: Math.max(0, left) };
}
