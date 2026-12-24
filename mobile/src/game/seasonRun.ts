// Trash Pull 1.3: what a finished run brings to the season track (game/season.ts) and the codex (game/codex.ts). Each place
// that already pays a run's rewards calls afterRun on the same account it writes: a campaign stage (campaign/CampaignPage),
// a co-op or raid fight with friends or AI allies (coop/CoopPage settle), an Endless Horde run (game/EndlessPage), a
// Frostfall run (game/WinterEventPage). The crypts (daily, practice, weekly) end on play/ResultView and play/PlayTab, which
// call cryptAfterRun and weeklyAfterRun here (Trash Pull only: the Guilded app's Play tab is left as it was).
import Constants from "expo-constants";
import type { RunState } from "../play/engine";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import { earnSeason, pointsFor, type Source } from "./season";
import { discover, type CodexGain, type CodexRun } from "./codex";
import { countFestivals, type FestivalFacts } from "./events";
import { gameDay, previewUnlocks, unlocked } from "./unlocks";

/**
 * The season preview for testing before 9 February 2027: in a development build (__DEV__) the season and the Frostfall
 * event are open whatever the date. Release builds (closed testing and production) always go by the dates.
 */
export const SEASON_PREVIEW_IN_DEV = true;
export const seasonPreview = (): boolean => typeof __DEV__ !== "undefined" && __DEV__ && SEASON_PREVIEW_IN_DEV;

// a development build also opens everything the calendar holds back (game/unlocks.ts)
if (seasonPreview()) previewUnlocks(true);

const isGame = (): boolean => Constants.expoConfig?.extra?.["variant"] === "game";

export interface SeasonGain { points: number; codex: CodexGain }

/** Season points, codex finds and the live event's counts for one finished run, on the account (it is changed in place).
 * `event`: what only the caller knows about the run (a headliner beaten, a key won). */
export function afterRun(a: Account, run: CodexRun & { kills?: number }, source: Source, won: boolean, today: string = gameDay(), opts: { minutes?: number; preview?: boolean; event?: Partial<FestivalFacts> } = {}): SeasonGain {
  const points = earnSeason(a, pointsFor(source, won, opts.minutes ?? 0), today, opts.preview ?? seasonPreview());
  countFestivals(a, {
    kills: run.kills ?? 0, ...(source === "endless" ? { endlessMinutes: opts.minutes ?? 0 } : {}),
    ...(won && (source === "coop" || source === "raid") ? { coopWin: true } : {}), ...(won && source === "raid" ? { raidWin: true } : {}), ...opts.event
  }, today);
  // the codex opens on its day (game/unlocks.ts): nothing is written, or paid, before it
  return { points, codex: unlocked("codex", today) ? discover(a, run, today) : { found: [], embers: 0 } };
}

// Account writes from the crypt's result screen and the weekly crypt's chest come at the same moment: one at a time.
let chain: Promise<unknown> = Promise.resolve();
export function lockAccount<T>(task: () => Promise<T>): Promise<T> {
  const next = chain.then(task, task);
  chain = next.catch(() => undefined);
  return next;
}

const counted = new Set<string>();
/** A finished crypt (daily or practice; a weekly crypt is a practice run) on the result screen. Once per run. */
export function cryptAfterRun(run: RunState, mode: string, score: number): Promise<SeasonGain | null> {
  if (!isGame() || score <= 0 || (mode !== "daily" && mode !== "practice")) return Promise.resolve(null);
  const key = `${run.seed}:${run.tick}:${score}`;
  if (counted.has(key)) return Promise.resolve(null);
  counted.add(key);
  return lockAccount(async () => {
    const a = await readAccount();
    const gain = afterRun(a, run, mode === "daily" ? "crypt" : "practice", run.won);
    await writeAccount(a);
    return gain;
  }).catch(() => null);
}

/** The weekly crypt's own share (its first finished run of the week pays more), on top of the crypt's. */
export function weeklyAfterRun(firstOfWeek: boolean): Promise<number> {
  if (!isGame()) return Promise.resolve(0);
  return lockAccount(async () => {
    const a = await readAccount();
    const today = gameDay();
    const points = earnSeason(a, pointsFor("weekly", firstOfWeek), today, seasonPreview());
    // the run's monsters were counted with the crypt's own result (cryptAfterRun); this adds the week
    const counted = countFestivals(a, { kills: 0, newWeek: firstOfWeek }, today);
    if (points || counted) await writeAccount(a);
    return points;
  }).catch(() => 0);
}
