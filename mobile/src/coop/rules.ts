// The co-op rules' version: every phone in a room steps the same party run, so a member on another version of the game
// would fall out of step. Each member's save carries it; the bot lists lobbies and matches quick-match tickets only with
// the same number (src/services/trash-pull-hub.ts), and a room that mixes versions cannot start (CoopPage.tsx).
// Raise it with any change to what a party run does. rules.test.ts pins a party run's result to this number, so a change
// that alters party runs fails that test until the number is raised and the pin updated.

/** 2: engine 3.1 (monster skills, boss mechanics); 3: Trash Pull 0.9 swarms; 4: shorter stages (WAVE_PACE, 9 Dec 2026);
 * 5: balance patch (10 Dec 2026); 6: stage twists; 7: class feats (10 Dec 2026); 8: Trash Pull 1.3 and 1.4 (four new
 * weapons and two relics in party runs, the Sunken Court's undertow and rift, 23 Dec 2026); 9: the launch version (the new
 * weapons join a party run only when every seat says they are open, 24 Dec 2026). */
export const COOP_RULES = 9;

/** The rules version a member's save carries (0 from a phone too old to send one). */
export function rulesOf(save: unknown): number {
  const v = save && typeof save === "object" ? (save as { rules?: unknown }).rules : undefined;
  return typeof v === "number" && Number.isInteger(v) ? v : 0;
}

/** Whether this member's phone steps the same party runs as mine. */
export const sameRules = (save: unknown): boolean => rulesOf(save) === COOP_RULES;
