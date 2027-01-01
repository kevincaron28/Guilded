import { foreverRealmParts } from "./realm-check.js";
import type { LeaderPlayer, LeaderRun } from "./public-leaderboard.js";
import { characterId, type ScorePlayer } from "./public-score.js";
import type { OfficialWindow } from "./official-seasons.js";

// One player, one row (ROADMAP WS18; Kevin, 1 January 2027: from Season 3 on, Season 2 stays as it is; off until he says yes, ONE_ROW_APPROVED).
// WoW Forever has no realms to pick, and since the 1.60.1 hotfix the game gives addons no realm at all: one client writes "Forever",
// another "WoW Forever", another nothing. The public boards key a character by name and realm, so one person could hold two rows, each
// with a part of their runs. In a season whose rules carry `onePlayer`, those spellings are read as one. Read-time only: nothing is
// rewritten in the database, and a run that ended before that season keeps the realm it was stored with.

/** The spelling a joined player is read under, and so the address of their page (the one most rows already have). */
export const ONE_REALM = "WoW Forever";

/** A realm that only says "this is WoW Forever", or nothing. A realm that names a region and a ruleset, or another game's realm, is its own. */
export function saysNoRealm(realm: string | null | undefined): boolean {
  const text = (realm ?? "").normalize("NFC").trim();
  if (!text || /^(wow\s*)?forever$/i.test(text)) return true;
  const { region, ruleset } = foreverRealmParts(text);
  return /camwow|forever|classic\s*beta/i.test(text) && !(region && ruleset);
}

/** When players are read as one row: the start of the first season whose rules say so, or null when none does. */
export function oneRowFrom(windows: readonly Pick<OfficialWindow, "start" | "rules">[]): Date | null {
  const starts = windows.filter((w) => w.rules?.rules.onePlayer === 1).map((w) => w.start.getTime());
  return starts.length ? new Date(Math.min(...starts)) : null;
}

const nameOf = (player: LeaderPlayer) => player.character.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The runs that ended at or after `from`, with every player whose realm says nothing read under one spelling. Two people can share a full
 * name (the US and the European servers): a name that two classes carry under different spellings keeps them apart.
 */
export function oneRowPerPlayer(runs: LeaderRun[], from: Date | null): LeaderRun[] {
  if (!from) return runs;
  const counts = (run: LeaderRun) => (run.gameEdition ?? "forever") === "forever" && run.endedAt >= from;
  const classes = new Map<string, Set<string>>();
  for (const run of runs) if (counts(run)) for (const player of run.players) {
    if (player.hidden || !player.className || !saysNoRealm(player.realm)) continue;
    const key = nameOf(player), seen = classes.get(key) ?? new Set<string>();
    classes.set(key, seen.add(player.className.toLowerCase()));
  }
  return runs.map((run) => !counts(run) ? run : { ...run, players: run.players.map((player): LeaderPlayer =>
    player.hidden || !saysNoRealm(player.realm) || (classes.get(nameOf(player))?.size ?? 0) > 1 ? player : { ...player, realm: ONE_REALM, oneRow: true }) });
}

/** Whether this player of a run is on the realm asked for (null: any). A joined player answers to every spelling they were joined from. */
export const onRealm = (player: Pick<LeaderPlayer, "realm" | "oneRow">, realm: string | null | undefined): boolean =>
  realm === null || realm === undefined || player.realm.toLowerCase() === realm.toLowerCase() || !!player.oneRow && saysNoRealm(realm);

/** Whether a player of a run is the character `me`, as one character is told from another on the public boards. */
export const isCharacter = (player: ScorePlayer, me: Pick<ScorePlayer, "character" | "realm">): boolean =>
  characterId({ character: player.character, realm: "" }) === characterId({ character: me.character, realm: "" }) && onRealm(player, me.realm);

/** The spellings to look a player up under: the one asked for and, when it says nothing, the others like it. */
export const realmSpellings = (realm: string | null): (string | null)[] =>
  realm === null || !saysNoRealm(realm) ? [realm] : [...new Map([realm, ONE_REALM, "Forever", ""].map((r) => [r.toLowerCase(), r])).values()];
