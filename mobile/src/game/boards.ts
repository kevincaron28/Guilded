// Trash Pull 1.4: friends and guild first on every board screen. The bot serves today's world board (public, the top runs of
// every guild that shows its runs) and, signed in, my guild's board of the day with my own row marked (me: true). It serves no
// friends board: the online hub's friends list (coop/relay.ts Friend) has names but no scores. So the phone ranks friends from
// what it already has: the runs on the world and guild boards whose player name is a friend's name. A large board (more than
// BAND_FROM rows) shows my rank band ("Top 10%") next to my own row instead of making me scroll to it. Pure, so it is tested
// without the screen.
import type { Lang } from "../i18n";

/** A board shows rank bands from this many rows (the bot's world board sends 20 today, so a band needs a bot that sends more). */
export const BAND_FROM = 50;
/** The bands, best first (percent of the board at or above my rank). */
export const BANDS = [1, 5, 10, 25, 50] as const;
export type Band = (typeof BANDS)[number];

/** "Top 10%" for rank 12 of 200; null on a small board, a rank off the board or the bottom half. */
export function rankBand(rank: number, total: number): Band | null {
  if (total <= BAND_FROM || !Number.isInteger(rank) || rank < 1 || rank > total) return null;
  const pct = (100 * rank) / total;
  return BANDS.find((b) => pct <= b) ?? null;
}
export const bandText = (lang: Lang, band: Band): string => (lang === "fr" ? `Top ${band} %` : `Top ${band}%`);

/** Names compare without case or outer spaces ("Lebowski" is "lebowski "). */
export const nameKey = (name: string): string => name.trim().toLocaleLowerCase();

/** My friends' names (accepted friends only, never requests, people I played with or blocks). */
export function friendNames(list: { name: string; state: string }[]): Set<string> {
  return new Set(list.filter((f) => f.state === "friend" && f.name.trim()).map((f) => nameKey(f.name)));
}

export interface ScoreRow { name: string; score: number }
/** A friend's run found on a board: the row, the board it came from and its rank there (1 = first). */
export interface FriendRun<T extends ScoreRow> { row: T; board: "world" | "guild"; rank: number }

/** Friends' runs on today's boards, best score first; a friend on both boards is shown once, with the world rank. */
export function friendRuns<W extends ScoreRow, G extends ScoreRow>(friends: Set<string>, world: W[], guild: G[]): FriendRun<W | G>[] {
  if (!friends.size) return [];
  const seen = new Map<string, FriendRun<W | G>>();
  world.forEach((row, i) => { const k = nameKey(row.name); if (friends.has(k) && !seen.has(k)) seen.set(k, { row, board: "world", rank: i + 1 }); });
  guild.forEach((row, i) => { const k = nameKey(row.name); if (friends.has(k) && !seen.has(k)) seen.set(k, { row, board: "guild", rank: i + 1 }); });
  return [...seen.values()].sort((a, b) => b.row.score - a.row.score || a.rank - b.rank);
}

/** My row on the world board (0-based), from my guild board's own row: the same player name and the same score. -1 when not on it. */
export function myWorldIndex<T extends ScoreRow>(world: T[], me: ScoreRow | null | undefined): number {
  if (!me) return -1;
  const k = nameKey(me.name);
  return world.findIndex((r) => nameKey(r.name) === k && r.score === me.score);
}

/** Where I stand on the world board: my rank and band, or "below" when I have a score but am past the rows the bot sent. */
export function worldStanding<T extends ScoreRow>(world: T[], me: ScoreRow | null | undefined): { rank: number; band: Band | null } | { below: true } | null {
  if (!me || me.score <= 0) return null;
  const i = myWorldIndex(world, me);
  if (i >= 0) return { rank: i + 1, band: rankBand(i + 1, world.length) };
  return world.length && me.score < world[world.length - 1]!.score ? { below: true } : null;
}

export const BOARD_WORDS = {
  podium: { en: "Today's best", fr: "Les meilleurs du jour" },
  friends: { en: "Friends", fr: "Amis" },
  guild: { en: "Guild", fr: "Guilde" },
  world: { en: "World", fr: "Monde" },
  you: { en: "You", fr: "Toi" },
  friendsNone: { en: "Add friends (Friends on the home screen) to see their runs here first.", fr: "Ajoute des amis (Amis sur l'écran d'accueil) pour voir leurs parties ici en premier." },
  friendsEmpty: { en: "None of your friends is on today's boards yet. A friend shows here when their run is on the world or guild board under the same name.", fr: "Aucun de tes amis n'est encore dans les classements du jour. Un ami apparaît ici quand sa partie est au classement mondial ou de guilde sous le même nom." },
  guildOut: { en: "Link your Guilded guild in Settings to see your guild's board here.", fr: "Lie ta guilde Guilded dans les Réglages pour voir le classement de ta guilde ici." },
  guildEmpty: { en: "No one in your guild has finished today's crypt yet.", fr: "Personne de ta guilde n'a encore fini la crypte du jour." },
  worldRank: { en: "World #{n}", fr: "Monde nº {n}" },
  guildRank: { en: "Guild #{n}", fr: "Guilde nº {n}" },
  yourPlace: { en: "Your place: #{n}", fr: "Ta place : nº {n}" },
  below: { en: "Your run today is below the top {n} shown here.", fr: "Ta partie du jour est sous les {n} premières affichées ici." }
} as const;
export type BoardWord = keyof typeof BOARD_WORDS;
export function bw(lang: Lang, key: BoardWord, vars?: Record<string, string | number>): string {
  let out: string = BOARD_WORDS[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out;
}
