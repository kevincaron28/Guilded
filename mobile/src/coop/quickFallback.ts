// Trash Pull 1.2 "Full Party" (roadmap: "Quick match: join a waiting party, or start with AI allies after 20 seconds").
// A quick-match search that finds no full party in 20 seconds counts down 10 more seconds, then starts the same fight on this
// phone with AI allies in the empty seats (coop/allies.ts). The player can stop the countdown and keep searching; the offer
// then stays as a button. The relay and the server are not involved.
import type { QueueFight } from "./relay";

/** Seconds of searching before AI allies are offered, and the countdown before they start by themselves. */
export const ALLY_FALLBACK_AFTER = 20;
export const ALLY_FALLBACK_COUNTDOWN = 10;

export type FallbackPhase =
  | { kind: "wait"; left: number }
  | { kind: "count"; left: number }
  | { kind: "go" }
  | { kind: "offer" };

/** Where a search stands after `waited` seconds: still waiting, counting down, time to start, or (countdown stopped) a button. */
export function fallbackPhase(waited: number, stopped: boolean): FallbackPhase {
  const w = Math.max(0, waited);
  if (w < ALLY_FALLBACK_AFTER) return { kind: "wait", left: Math.ceil(ALLY_FALLBACK_AFTER - w) };
  if (stopped) return { kind: "offer" };
  const left = ALLY_FALLBACK_AFTER + ALLY_FALLBACK_COUNTDOWN - w;
  return left > 0 ? { kind: "count", left: Math.ceil(left) } : { kind: "go" };
}

/** The fight the AI allies take: the first one the search asked for (the closest to the hero's level), or null. */
export const fallbackFight = (fights: readonly QueueFight[]): string | null => fights[0]?.id ?? null;
