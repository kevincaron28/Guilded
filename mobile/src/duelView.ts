// Page review 19 (22 Dec 2026, Kevin: "All 6"): the Duels board's filters, search and each player's form, on the phone only.
import type { DuelPlayer } from "./publicApi";

const key = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

/** The classes on the ladder, for its chips (in ladder order, each once). */
export const duelClasses = (rows: readonly DuelPlayer[]): string[] => [...new Set(rows.map((r) => r.className).filter((c): c is string => Boolean(c)))];

/** The players that match the picked class, "Ranked only" and the search (a name or a guild, any case). */
export function filterDuels(rows: readonly DuelPlayer[], pick: { className?: string | null; rankedOnly?: boolean; query?: string }): DuelPlayer[] {
  const q = key(pick.query);
  return rows.filter((r) => (!pick.className || r.className === pick.className) && (!pick.rankedOnly || r.ranked)
    && (!q || key(r.name).includes(q) || key(r.guild).includes(q)));
}

/** "62% · 3 wins in a row": the win rate (sent 0 to 1) and a streak of two or more, either way. */
export function duelForm(p: Pick<DuelPlayer, "winRate" | "streak" | "wins" | "losses">, lang: "en" | "fr"): string | null {
  if (p.wins + p.losses === 0) return null;
  const rate = `${Math.round(Math.min(1, Math.max(0, p.winRate)) * 100)}%`;
  const streak = p.streak > 1 ? (lang === "fr" ? `${p.streak} victoires de suite` : `${p.streak} wins in a row`)
    : p.streak < -1 ? (lang === "fr" ? `${-p.streak} défaites de suite` : `${-p.streak} losses in a row`) : null;
  return streak ? `${rate} · ${streak}` : rate;
}

/** "Aelira beat Borin · +12 / −12" for the latest duels list; an unrated duel shows no rating change, a fled one says so. */
export function duelLine(d: { winner: string; loser: string; winnerChange: number; loserChange: number; rated: boolean; fled: boolean }, lang: "en" | "fr"): string {
  const beat = d.fled ? (lang === "fr" ? `${d.loser} a fui devant ${d.winner}` : `${d.loser} fled from ${d.winner}`) : (lang === "fr" ? `${d.winner} a battu ${d.loser}` : `${d.winner} beat ${d.loser}`);
  const sign = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
  return d.rated ? `${beat} · ${sign(d.winnerChange)} / ${sign(d.loserChange)}` : beat;
}
