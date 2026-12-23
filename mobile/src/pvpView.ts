// Page review 21 (22 Dec 2026, Kevin: "All 6"): the PvP board's search, kill/death line and map win rates, on the phone only.

const key = (text: string | null | undefined) => (text ?? "").trim().toLowerCase();

/** Players whose name or guild holds the search, any case. */
export function searchPvp<T extends { name: string; guild: string | null }>(rows: readonly T[], query: string): T[] {
  const q = key(query);
  return q ? rows.filter((r) => key(r.name).includes(q) || key(r.guild).includes(q)) : [...rows];
}

/** "K/D 3.2 · 4 defends · 2 helps" (a player with no death shows the kills as the ratio). */
export function worldLine(p: { kills: number; deaths: number; defends: number; helped: number }, lang: "en" | "fr"): string {
  const ratio = p.deaths > 0 ? (p.kills / p.deaths).toFixed(1) : String(p.kills);
  const parts = [`K/D ${ratio}`];
  if (p.defends > 0) parts.push(lang === "fr" ? `${p.defends} défense${p.defends > 1 ? "s" : ""}` : `${p.defends} defend${p.defends > 1 ? "s" : ""}`);
  if (p.helped > 0) parts.push(lang === "fr" ? `${p.helped} aide${p.helped > 1 ? "s" : ""}` : `${p.helped} help${p.helped > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

/** A map's win rate, 0 to 1 (0 without a game). */
export const mapRate = (m: { games: number; wins: number }): number => m.games > 0 ? Math.min(1, Math.max(0, m.wins / m.games)) : 0;
