// Level-up cards in a party, the way the one-minute fight deals them: the whole party levels on the same step (experience is
// shared), so the world slows down for everyone at once while the cards are up. The relay keeps sending 30 steps a second; while
// the cards are up only one in four moves the world. Every phone gets the same steps and counts them the same way from the party's
// own state, never from a clock, so they stay in step. It is on only when every seat says its game knows it (SeatAccount.cards).
import { type PartyInput, type PartyRun } from "../play/engine";

/** One step of the world for this many of the relay's while the cards are up, for at most this many (2.2 seconds, as in a solo fight). */
export const CARD_SLOW = 4, CARD_FRAMES = 66;

export class CardPace {
  /** Steps of the relay the slow motion still lasts. */
  private left = 0;
  private held = 0;
  /** The party's levels, all added up: when they rise, cards were dealt. */
  private levels: number;
  private picks: number[];

  constructor(party: PartyRun, readonly on: boolean) {
    this.levels = sumLevels(party);
    this.picks = party.members.map(() => -1);
  }

  /** The next step's inputs from the relay: what the party plays now, or null while the world holds. A card tapped meanwhile is kept. */
  next(party: PartyRun, inputs: PartyInput[]): PartyInput[] | null {
    if (!this.on) return inputs;
    const levels = sumLevels(party), choosing = party.members.filter((m) => m.alive && m.offers.length > 0);
    if (levels > this.levels && choosing.length) { this.left = CARD_FRAMES; this.held = CARD_SLOW - 1; } // this step still plays, then every fourth
    this.levels = levels;
    inputs.forEach((x, i) => { if (x.pick >= 0 && this.picks[i] === -1) this.picks[i] = x.pick; });
    // everyone has chosen: the fight goes on at once
    if (this.left > 0 && party.members.every((m, i) => !m.alive || !m.offers.length || this.picks[i]! >= 0)) this.left = 0;
    if (this.left > 0) {
      this.left--;
      if (++this.held < CARD_SLOW) return null;
    }
    this.held = 0;
    const out = inputs.map((x, i) => ({ stick: x.stick, pick: this.picks[i]! }));
    this.picks.fill(-1);
    return out;
  }

  /** How far the picture is between two steps of the world, when a step of the relay is `part` (0 to 1) done. */
  alpha(part: number): number { return this.left > 0 || this.held > 0 ? Math.min(1, (this.held + part) / CARD_SLOW) : Math.min(1, part); }
}

const sumLevels = (party: PartyRun): number => party.members.reduce((n, m) => n + m.level, 0);
