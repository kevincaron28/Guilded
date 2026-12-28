// Which finger steers. The stick belongs to the finger that began it until that very finger lifts: a second one pressing the
// PULL or a card, and lifting again, never touches it (player's report, 28 December: the stick went away on every PULL).
//
// Fingers are followed by their own ids from the plain touch events. React Native's responder events cannot be trusted for this
// on Android: with two fingers down it calls onResponderRelease as soon as either lifts, because it no longer finds the view
// under the one that stays.
import { idleStick, moveStick, pressStick, type StickState } from "./stick";

/** A finger that lifts sooner than this (ms), having gone nowhere (points), was a tap. */
const TAP_MS = 230, TAP_REACH = 14;

export class Fingers {
  stick: StickState = idleStick();
  private steering: { id: string; at: number; x: number; y: number; loose?: boolean } | null = null;
  /** Fingers that landed on a button, or beside one that already steers: they never become the stick. */
  private busy = new Set<string>();

  /**
   * A finger lands. "steer": it has the stick now; "other": it is for a button. `button`: it landed on one that is ready.
   * `loose`: on one that is not ready yet. It may steer from there, but gives the stick up to the next finger if it has not moved.
   */
  down(id: string, x: number, y: number, now: number, button = false, loose = false): "steer" | "other" {
    if (this.steering?.id === id) this.lift();
    const s = this.steering;
    if (s?.loose && !button && Math.hypot(this.stick.x - s.x, this.stick.y - s.y) < TAP_REACH) { this.busy.add(s.id); this.lift(); }
    if (button || this.steering) { this.busy.add(id); return "other"; }
    this.busy.delete(id);
    this.steering = { id, at: now, x, y, loose };
    this.stick = pressStick(x, y);
    return "steer";
  }

  move(id: string, x: number, y: number): void {
    if (this.busy.has(id)) return;
    // a finger already down when the fight began (or came back from the pause) takes the stick where it is, and is no tap
    if (!this.steering) this.steering = { id, at: -Infinity, x, y };
    if (this.steering.id === id) this.stick = this.stick.active ? moveStick(this.stick, x, y) : pressStick(x, y);
  }

  /** A finger lifts. True when it was the steering one, and only a tap. */
  up(id: string, x: number, y: number, now: number): boolean {
    this.busy.delete(id);
    const s = this.steering;
    if (s?.id !== id) return false;
    this.lift();
    return now - s.at < TAP_MS && Math.hypot(x - s.x, y - s.y) < TAP_REACH;
  }

  /** Only these are still on the glass: forget the others, whose lift was never told. */
  keep(ids: readonly string[]): void {
    for (const id of this.busy) if (!ids.includes(id)) this.busy.delete(id);
    if (this.steering && !ids.includes(this.steering.id)) this.lift();
  }

  /** Let go of the stick (a pause, a level-up): the finger may still be down, and steers again once it moves. */
  rest(): void { this.stick = idleStick(); if (this.steering) this.steering.at = -Infinity; }

  private lift(): void { this.steering = null; this.stick = idleStick(); }
}
