// Website picks WP5 and WP11 (23 December 2026, from phone PRs #1863 and #1858): a character's rank and "Top N%" in every level
// range, the best run among its recent runs, a duel summary, and two players' dungeon ranks side by side. Pure: rows in, numbers out,
// so the character page, the player profile and the duel compare share one set of rules and the tests drive them without a database.

/** One level range (bracket) where the character is rated: its place among every rated character of that range this season. */
export interface BracketStanding { bracket: string; rank: number; of: number; points: number; /** The character that holds it (a profile has several). */ character?: string }
/** The duel side of a summary: the current season of the global ladder. `rank` is 0 while still in placement. */
export interface DuelStanding { rating: number; rank: number; ranked: boolean; wins: number; losses: number; streak: number; bestStreak: number; lastAt: Date }
/** What a player profile shows at its top: the best place in each level range across its characters, and its best duel row. */
export interface ProfileStanding { brackets: BracketStanding[]; duel: DuelStanding | null }

/** "Top 12%" as a whole number from 1 to 100, or null without a field size (the phone's rule, characterView.ts). */
export function topPercent(rank: number, of: number): number | null {
  if (!(of > 0) || !(rank > 0)) return null;
  return Math.min(100, Math.max(1, Math.ceil((rank / of) * 100)));
}

/**
 * The character's place in each level range, in the order the ranges are given. `scores` is the season's ranking (highest first,
 * as characterScores returns it); a range where the character is not rated is left out.
 */
export function bracketStandings<R extends { bracket: string; points: number }>(scores: readonly R[], brackets: readonly string[], isWanted: (row: R) => boolean): BracketStanding[] {
  return brackets.flatMap((bracket) => {
    const rows = scores.filter((row) => row.bracket === bracket);
    const at = rows.findIndex(isWanted);
    return at < 0 ? [] : [{ bracket, rank: at + 1, of: rows.length, points: rows[at]!.points }];
  });
}

/** Several characters' standings merged: in each range the best place (lowest rank, then most points) and whose it is. */
export function mergeStandings(byCharacter: readonly { character: string; standings: readonly BracketStanding[] }[], brackets: readonly string[]): BracketStanding[] {
  return brackets.flatMap((bracket) => {
    let best: BracketStanding | null = null;
    for (const { character, standings } of byCharacter) {
      const row = standings.find((s) => s.bracket === bracket);
      if (row && (!best || row.rank < best.rank || (row.rank === best.rank && row.points > best.points))) best = { ...row, character };
    }
    return best ? [best] : [];
  });
}

/** The best single place across the ranges (lowest rank, then smallest Top N%), or null when nothing is rated. */
export function bestStanding(list: readonly BracketStanding[]): BracketStanding | null {
  let best: BracketStanding | null = null;
  for (const row of list) {
    if (!best || row.rank < best.rank || (row.rank === best.rank && (topPercent(row.rank, row.of) ?? 100) < (topPercent(best.rank, best.of) ?? 100))) best = row;
  }
  return best;
}

/** The index of the run with the most points ("Best run"), or -1 when no run was rated. The first one wins a tie. */
export function bestRunIndex(points: readonly (number | null | undefined)[]): number {
  let at = -1;
  points.forEach((value, i) => { if (typeof value === "number" && (at < 0 || value > (points[at] as number))) at = i; });
  return at;
}

/** Wins as a whole percent of counted duels, or null before any. */
export function winRatePercent(wins: number, losses: number): number | null {
  const total = wins + losses;
  return total > 0 ? Math.round((wins / total) * 100) : null;
}

/** The current streak in words: "3 wins in a row", "2 losses in a row", or null for one result or none. */
export function streakWords(streak: number, lang: "en" | "fr"): string | null {
  if (streak > 1) return lang === "fr" ? `${streak} victoires de suite` : `${streak} wins in a row`;
  if (streak < -1) return lang === "fr" ? `${-streak} défaites de suite` : `${-streak} losses in a row`;
  return null;
}

/** "Top 12%" in the reader's language (French puts a space before the sign). */
export const topText = (percent: number, lang: "en" | "fr") => (lang === "fr" ? `Top ${percent} %` : `Top ${percent}%`);

/** One line of the compare table: a level range and each player's place there (null when that player is not rated in it). */
export interface CompareRow { bracket: string; a: BracketStanding | null; b: BracketStanding | null }
/** Two players' places side by side, in the ranges' order, keeping only ranges where at least one of them is rated. */
export function compareStandings(a: readonly BracketStanding[], b: readonly BracketStanding[], brackets: readonly string[]): CompareRow[] {
  return brackets.flatMap((bracket) => {
    const left = a.find((s) => s.bracket === bracket) ?? null, right = b.find((s) => s.bracket === bracket) ?? null;
    return left || right ? [{ bracket, a: left, b: right }] : [];
  });
}
/** Who is ahead in one range: "a", "b" or null (a tie, or only one of them rated). */
export const aheadIn = (row: CompareRow): "a" | "b" | null => !row.a || !row.b || row.a.rank === row.b.rank ? null : row.a.rank < row.b.rank ? "a" : "b";

// ----- HTML shared by the character page, the player profile and the compare (EN/FR through the page's t) -----------------------

type Words = { t: (en: string, fr: string) => string; lang: "en" | "fr" };

/** What a character page or a profile asks the leaderboards for: one character by any of its names (short, full), on a realm when known. */
export interface StandingQuery { names: string[]; realm: string | null }

/** "Levels 15–29" or "Level 60", as the leaderboards write a level range. */
export const bracketLabel = (key: string, t: Words["t"]) => key === "60" ? t("Level 60", "Niveau 60") : `${t("Levels", "Niveaux")} ${key.replace("-", "–")}`;

export const STANDING_CSS = `<style>.psum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0 18px}`
  + `.psum .ptile{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;min-width:0}.psum .k{color:var(--muted);font-size:13px}`
  + `.psum .v{font-size:24px;font-weight:700;color:var(--gold);line-height:1.2}.psum .s{font-size:13px;overflow-wrap:anywhere}`
  + `.topbar{display:inline-block;width:80px;height:6px;border-radius:3px;background:rgba(128,128,128,.28);overflow:hidden;vertical-align:middle}.topbar>span{display:block;height:100%;background:var(--gold)}`
  + `.best-run{background:var(--gold);color:#111;border-radius:4px;padding:1px 6px;font-size:12px;font-weight:700;white-space:nowrap}.cmp-ahead{color:var(--gold);font-weight:700}`
  // The top of a character's page (leaderboards upgrade 3): the score, its place, the runs behind it as bars, the easiest next points.
  + `.phead{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;margin:0 0 12px}.phead h1{margin:0;font-size:clamp(25px,4vw,34px);line-height:1.15}.phead .pline{flex-basis:100%;margin:0;color:var(--muted)}`
  + `.pscore{margin:0 0 14px;padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}.pbig{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin:0 0 12px}.pbig .score{font-size:46px;line-height:1}.pbig b{display:block;font-size:18px}.pbig .muted{font-size:14px}`
  + `.pruns{list-style:none;margin:0;padding:0}.pruns a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;align-items:center;min-height:44px;align-content:center;color:inherit;text-decoration:none}.pruns a:hover{color:var(--gold)}.pruns b{font-variant-numeric:tabular-nums}.pruns i{grid-column:1/-1;height:6px;border-radius:3px;background:linear-gradient(90deg,var(--gold) var(--w),rgba(128,128,128,.25) var(--w))}`
  + `.pnext{margin:14px 0 0;padding:12px 14px;border-left:3px solid var(--gold);border-radius:0 8px 8px 0;background:rgba(232,196,124,.08)}.pnext p{margin:0}.pnext .k{color:var(--gold);font-weight:700}`
  + `details.pfold{margin:14px 0;border:1px solid var(--line);border-radius:12px;background:var(--panel)}details.pfold>summary{display:flex;align-items:center;justify-content:space-between;min-height:50px;padding:0 16px;cursor:pointer;font-weight:700;list-style:none}details.pfold>summary::-webkit-details-marker{display:none}details.pfold>summary::after{content:"";width:8px;height:8px;border-right:2px solid var(--gold);border-bottom:2px solid var(--gold);transform:rotate(45deg)}details.pfold[open]>summary::after{transform:rotate(225deg)}details.pfold>div{padding:0 14px 14px}`
  + `@media(min-width:760px){.pruns{display:grid;grid-template-columns:1fr 1fr;gap:0 28px}}</style>`;

/** A short gold bar: full for the very top of a range, shorter further down. Decorative: the percent is written beside it. */
export const topBar = (percent: number | null) => percent === null ? "" : `<span class="topbar" aria-hidden="true"><span style="width:${Math.max(4, 101 - percent)}%"></span></span>`;

/** "#4 of 120 · Top 4%" for one range. */
export function placeText(row: BracketStanding, words: Words): string {
  const top = topPercent(row.rank, row.of);
  return `#${row.rank} ${words.t(`of ${row.of}`, `sur ${row.of}`)}${top !== null ? ` · ${topText(top, words.lang)}` : ""}`;
}

/** "1st of 2,299" / "1er sur 2 299": a place in plain words. */
export function placeWords(row: Pick<BracketStanding, "rank" | "of">, words: Words): string {
  const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, words.t(",", "\u00a0"));
  const tail = row.rank % 100 >= 11 && row.rank % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][row.rank % 10] ?? "th";
  return words.t(`${count(row.rank)}${tail} of ${count(row.of)}`, `${count(row.rank)}${row.rank === 1 ? "er" : "e"} sur ${count(row.of)}`);
}

/** The rank table: one row per level range, with the place, Top N%, the gold bar and the score (and whose it is on a profile). */
export function standingsTable(rows: readonly BracketStanding[], words: Words, escape: (text: string) => string): string {
  if (!rows.length) return "";
  const withChar = rows.some((row) => row.character);
  const { t } = words;
  return `<div class="table-wrap"><table class="dense"><thead><tr><th>${t("Levels", "Niveaux")}</th><th class="num">${t("Rank", "Rang")}</th><th>${t("Top", "Top")}</th><th class="num">${t("Score", "Score")}</th>${withChar ? `<th>${t("Character", "Personnage")}</th>` : ""}</tr></thead><tbody>`
    + rows.map((row) => {
      const top = topPercent(row.rank, row.of);
      return `<tr><td>${escape(bracketLabel(row.bracket, t))}</td><td class="num">#${row.rank} <span class="muted">/ ${row.of}</span></td><td>${top !== null ? `${topText(top, words.lang)} ${topBar(top)}` : ""}</td><td class="num score">${row.points}</td>${withChar ? `<td>${escape(row.character ?? "")}</td>` : ""}</tr>`;
    }).join("") + `</tbody></table></div>`;
}

/** The duel line under a rating: win rate, the current streak, the best streak and the last duel's day. */
export function duelDetails(duel: Pick<DuelStanding, "wins" | "losses" | "streak" | "bestStreak" | "lastAt">, words: Words): string {
  const { t, lang } = words;
  const rate = winRatePercent(duel.wins, duel.losses);
  return [rate !== null ? `${t("Win rate", "Taux de victoire")} ${lang === "fr" ? `${rate} %` : `${rate}%`}` : null, streakWords(duel.streak, lang),
    duel.bestStreak > 1 ? t(`best streak ${duel.bestStreak}`, `meilleure série ${duel.bestStreak}`) : null,
    `${t("last duel", "dernier duel")} ${duel.lastAt.toISOString().slice(0, 10)}`].filter(Boolean).join(" · ");
}

/** The compare table: each level range with both players' places, the one ahead in gold, then their duel numbers this season. */
export function compareTable(input: { a: string; b: string; rows: readonly CompareRow[]; duelA: DuelStanding | null; duelB: DuelStanding | null }, words: Words, escape: (text: string) => string): string {
  const { t } = words;
  const cell = (row: BracketStanding | null, ahead: boolean) => row ? `<span class="${ahead ? "cmp-ahead" : ""}">${escape(placeText(row, words))}</span> <span class="muted">· ${row.points}</span>` : `<span class="muted">${t("not rated", "non classé")}</span>`;
  const duel = (d: DuelStanding | null) => d ? `${d.rank ? `#${d.rank} · ` : ""}${d.rating} · ${d.wins}–${d.losses}` : `<span class="muted">${t("no duel this season", "aucun duel cette saison")}</span>`;
  const body = input.rows.map((row) => { const ahead = aheadIn(row); return `<tr><td>${escape(bracketLabel(row.bracket, t))}</td><td>${cell(row.a, ahead === "a")}</td><td>${cell(row.b, ahead === "b")}</td></tr>`; }).join("")
    + `<tr><td>${t("Duel rating", "Cote en duel")}</td><td>${duel(input.duelA)}</td><td>${duel(input.duelB)}</td></tr>`;
  return `<h3>${t("Dungeon ranks and duels", "Rangs en donjon et duels")}</h3>`
    + (input.rows.length ? "" : `<p class="muted">${t("Neither player is rated in a dungeon this season.", "Aucun des deux joueurs n'est classé en donjon cette saison.")}</p>`)
    + `<div class="table-wrap"><table class="dense"><thead><tr><th>${t("This season", "Cette saison")}</th><th>${escape(input.a)}</th><th>${escape(input.b)}</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
