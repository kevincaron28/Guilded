import { STEPS_PER_SECOND, stepsOf, type RunLog } from "./daily-run-engine.js";

// Two checks the bot makes on a scored crypt run besides replaying it (Kevin's "Can Trash Pull be a competitive game?", 26 December
// 2026): a run counts only for the player who played it, and it can't be shorter in real time than in the game.

/** Turns of the stick two runs must share, to the step, before one is a copy. Nobody plays twelve turns alike by chance. */
const SAME_TURNS = 12;
const OPENING = new RegExp(`^\\d\\.[a-z]\\.(?:[A-Q][0-9a-z]{1,4}){${SAME_TURNS}}`);

/** How a run opens, as its encoded log begins: version, hero and the first twelve turns. Null for a run with fewer (a hero left standing is no copy). */
export const openingOf = (log: string): string | null => OPENING.exec(log)?.[0] ?? null;

/** For a slow answer or a clock that was just corrected. */
const SLACK_MS = 5_000;
/** True when `log` holds more seconds of play than have passed since the run started. Cards and pauses only make a run longer. */
export const tooFast = (log: RunLog, startedAt: Date, now: Date): boolean =>
  (stepsOf(log) / STEPS_PER_SECOND) * 1000 > now.getTime() - startedAt.getTime() + SLACK_MS;
