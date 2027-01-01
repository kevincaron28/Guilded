import type { BracketedRules } from "./dungeon-november-rules.js";
import { displayCharacterName } from "./character-display.js";
import { ONE_REALM, oneRowPerPlayer, saysNoRealm } from "./one-row.js";
import type { LeaderRun } from "./public-leaderboard.js";
import { characterId, characterScores, type ScoreRow } from "./public-score.js";
import { normalizeLeaderRuns } from "./public-run-merge.js";

// Read-only: what reading a player's rows as one (one-row.ts) does to a period's scores and ranks. Pure; nothing is written.

export interface JoinedPlayer { bracket: string; character: string; /** The rows today, best first. */ rows: { realm: string; points: number; rank: number }[]; points: number; rank: number }
export interface JoinImpact { joined: JoinedPlayer[]; /** Same name and no realm, but two classes: left apart. */ apart: string[]; rowsBefore: number; rowsAfter: number;
  /** Players who were one row already and whose place moves. */ moved: { up: number; down: number } }

const name = (row: ScoreRow) => characterId({ character: row.player.character, realm: "" });
const ranked = (rows: ScoreRow[]) => { const at = new Map<string, number>(); return rows.map((row) => { const rank = (at.get(row.bracket) ?? 0) + 1; at.set(row.bracket, rank); return { row, rank }; }); };

export function joinImpact(runs: LeaderRun[], rules: BracketedRules, from: Date): JoinImpact {
  const before = ranked(characterScores(runs, rules)), after = ranked(characterScores(normalizeLeaderRuns(runs, from), rules));
  const joined: JoinedPlayer[] = [], alone = { up: 0, down: 0 };
  for (const { row, rank } of after) {
    const mine = before.filter((old) => old.row.bracket === row.bracket && name(old.row) === name(row) && (row.player.realm === ONE_REALM ? saysNoRealm(old.row.player.realm) : old.row.player.realm === row.player.realm));
    if (mine.length > 1) joined.push({ bracket: row.bracket, character: row.player.character, rows: mine.map((old) => ({ realm: old.row.player.realm, points: old.row.points, rank: old.rank })), points: row.points, rank });
    else if (mine[0] && mine[0].rank > rank) alone.up++;
    else if (mine[0] && mine[0].rank < rank) alone.down++;
  }
  const spellings = new Map<string, Set<string>>();
  for (const run of oneRowPerPlayer(runs, from)) for (const player of run.players) if (!player.hidden && !player.oneRow && saysNoRealm(player.realm)) {
    const key = player.character, seen = spellings.get(key) ?? new Set<string>();
    spellings.set(key, seen.add(player.realm.toLowerCase()));
  }
  return { joined, apart: [...spellings].filter(([, realms]) => realms.size > 1).map(([key]) => key).sort(), rowsBefore: before.length, rowsAfter: after.length, moved: alone };
}

/** The list as text: each level range, highest new place first. With `top`, only players in the first `top` before or after. */
export function joinImpactLines(impact: JoinImpact, top: number | null = null): string[] {
  const lines = [`${impact.joined.length} players become one row: ${impact.rowsBefore} rows today, ${impact.rowsAfter} after.`,
    `Players with one row already: ${impact.moved.up} move up, ${impact.moved.down} move down.`,
    ...(impact.apart.length ? [`Left apart (one name, two classes): ${impact.apart.join(", ")}.`] : [])];
  const shown = impact.joined.filter((player) => !top || player.rank <= top || player.rows[0]!.rank <= top);
  for (const bracket of [...new Set(shown.map((player) => player.bracket))].sort().reverse()) {
    lines.push("", `## Levels ${bracket}`, "| Player | Rows today (place) | One row | Place |", "|---|---|---|---|",
      ...shown.filter((player) => player.bracket === bracket).map((player) =>
        `| ${displayCharacterName({ name: player.character })} | ${player.rows.map((row) => `${row.points} (${row.rank})`).join(" + ")} | ${player.points} | ${player.rows[0]!.rank} -> ${player.rank} |`));
  }
  return lines;
}
