// Guildmates' ghosts: today's best finished runs of the guild, replayed step by step beside mine on the same day's seed.
// They are pictures only: a ghost never touches my run (each plays in its own copy of the crypt), and they show on the map and
// as party frames. The bot sends their logs with the board (GET /api/v1/me/daily-run, `ghosts`).
import { LEGACY_ENGINE, choose, createDailyRun, decodeLog, reroll, step, type HeroId, type RunLog, type RunState } from "./engine";

export interface GhostSource { name: string; hero: string; log: string }

export class Ghost {
  readonly name: string;
  readonly run: RunState;
  private readonly log: RunLog;
  private move = 0;
  private left = 0;
  private pick = 0;
  /** The ghost's own log ended (it fell, won, or stopped): it stays where it stood. */
  ended = false;

  constructor(seed: number, source: GhostSource) {
    const log = decodeLog(source.log);
    if (!log) throw new Error("Not a log.");
    this.name = source.name;
    this.log = log;
    // The crypt the log was played in (the short crypt rush since engine 4), as replay() does for the score.
    this.run = createDailyRun(seed, log.hero, log.v ?? LEGACY_ENGINE);
    this.left = log.moves[1] ?? 0;
  }

  get hero(): HeroId { return this.run.hero; }
  get alive(): boolean { return this.run.alive; }

  /** Play the ghost until its run reaches `tick` (at most `budget` steps this call). */
  catchUp(tick: number, budget = 8): void {
    let n = 0;
    while (!this.ended && this.run.tick < tick && n < budget) {
      if (this.run.phase === "done") { this.ended = true; break; }
      if (this.run.phase === "levelup") {
        if (this.pick >= this.log.picks.length) { this.ended = true; break; }
        if (this.log.rerolls.length && this.log.rerolls[0] === this.pick && !this.run.rerolled) reroll(this.run);
        try { choose(this.run, this.log.picks[this.pick++]!); } catch { this.ended = true; }
        continue;
      }
      while (this.left <= 0 && this.move + 2 < this.log.moves.length) { this.move += 2; this.left = this.log.moves[this.move + 1]!; }
      if (this.left <= 0) { this.ended = true; break; }
      step(this.run, this.log.moves[this.move]!);
      this.left--;
      n++;
    }
  }
}

/** Ghosts for a daily run: at most three, each a well-formed log; a bad one is left out, never thrown on. */
export function ghostsFor(seed: number, sources: GhostSource[]): Ghost[] {
  return sources.slice(0, 3).flatMap((source) => { try { return [new Ghost(seed, source)]; } catch { return []; } });
}
