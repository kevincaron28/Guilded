import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { isHiddenPlayer, NOBODY_HIDDEN, type HiddenIdentity } from "./profile-privacy.js";

/**
 * Names whose first letter the addon cut off (31 December 2026). Up to 10.4.0 its `capitalized()` (Util.lua) takes a name's first BYTE, and a
 * letter such as "Ð" or "É" is two bytes: "Nø Ðøubt" is uploaded as "Nø øubt", and as "Nø ubt" once the name went through twice. The runs,
 * grades and rosters already stored keep those spellings. Where exactly one character Guilded knows by its real name would be cut into the
 * stored spelling, the public pages show the real name. Display only: keys, links, scores and ranks keep the stored one, and no name is guessed.
 */
export interface LostLetterBook {
  restore(name: string): string;
  /** The stored spellings (lower case) this whole name may have been cut into, so its own address finds them. Check each with `restore` before showing it. */
  spellings?(name: string): string[];
}

const key = (name: string) => name.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
/** One pass of the addon's cut over a name: every word that starts with a letter outside ASCII loses it. */
const cut = (name: string) => name.split(" ").map((word) => (word.charCodeAt(0) > 127 ? [...word].slice(1).join("") : word)).join(" ");

const cased = (word: string, upper: boolean) => { const first = word.charAt(0); return first.toLowerCase() !== first.toUpperCase() && first === (upper ? first.toUpperCase() : first.toLowerCase()); };
/** "Nø øubt": the game starts every word of a name with a capital, so one word with it and one without is a cut spelling, never a character's own name (a name typed all in small letters is). */
const looksCut = (name: string) => { const words = name.trim().normalize("NFC").split(/\s+/); return words.some((word) => cased(word, true)) && words.some((word) => cased(word, false)); };

/**
 * `linked`: names of linked characters. `reported`: names an addon sent without a linked member behind them; anyone can send those, so they only
 * mend a spelling that is visibly cut. `rosters`: names on a server's guild roster, used only as proof: once a linked character or a roster holds
 * the visibly cut "Nø øubt", the shorter "Nø Ubt" a second pass leaves (the addon gives it its capital back, so it looks whole) is mended too.
 */
export function lostLetterBook(linked: Iterable<string | null | undefined>, hidden: HiddenIdentity = NOBODY_HIDDEN, reported: Iterable<string | null | undefined> = [], rosters: Iterable<string | null | undefined> = []): LostLetterBook {
  const known = [...linked], seenCut = new Set<string>();
  for (const names of [known, rosters]) for (const name of names) if (name && looksCut(name)) seenCut.add(key(name));
  const real = new Map<string, { name: string; linked: boolean }>();
  const learn = (names: Iterable<string | null | undefined>, isLinked: boolean) => {
    for (const name of names) {
      const text = (name ?? "").trim().normalize("NFC").replace(/\s+/g, " ");
      // The cut spellings are stored as characters too: they are what needs mending, not names to go by.
      if (text && !looksCut(text) && (isLinked || !real.has(key(text)))) real.set(key(text), { name: text, linked: isLinked });
    }
  };
  learn(known, true);
  learn(reported, false);
  const found = new Map<string, { name: string; sure: boolean } | null>();
  for (const [own, entry] of real) {
    if (isHiddenPlayer(hidden, entry.name, "")) continue;
    let sure = entry.linked;
    for (let last = own, next = cut(own); next !== last && next.split(" ").every(Boolean); last = next, next = cut(next)) {
      // A spelling that is somebody's real name, or that two names would be cut into, says nothing.
      if (!real.has(next)) found.set(next, found.has(next) && found.get(next)?.name !== entry.name ? null : { name: entry.name, sure });
      if (seenCut.has(next)) sure = true;
    }
  }
  return { restore: (name) => { const hit = found.get(key(name)); return hit && (hit.sure || looksCut(name)) ? hit.name : name; },
    spellings: (name) => [...found].flatMap(([cutName, hit]) => (hit && key(hit.name) === key(name) ? [cutName] : [])) };
}

/** Rows of one list with their names whole. A name the list already shows is never shown twice: that row keeps its stored spelling. */
export function withWholeNames<T extends { name: string }>(rows: T[], book: LostLetterBook): T[] {
  const shown = new Set(rows.map((row) => key(row.name)));
  return rows.map((row) => {
    const name = book.restore(row.name);
    if (name === row.name || shown.has(key(name))) return row;
    shown.add(key(name));
    return { ...row, name };
  });
}

/** A run's players as a page lists and counts them: without a second spelling of somebody already in the party (withLostLetters marks it). */
export const shownParty = <T extends { repeat?: boolean }>(players: T[]): T[] => (players.some((p) => p.repeat) ? players.filter((p) => !p.repeat) : players);

type NameTable = { findMany: (args: never) => Promise<{ name: string; displayName?: string | null }[]> };
type NameDb = { character?: NameTable; deviceCharacter?: NameTable; guildRosterEntry?: NameTable };
const TTL_MS = 10 * 60_000;
const books = new WeakMap<object, Map<string, { at: number; value: Promise<LostLetterBook> }>>();
let generation = 0;
registerLeaderboardCache(() => { generation++; });

/** The book of one edition's linked characters and of those a member's addon reported before anyone linked them (`hidden`: a public page's book, without the players who hid their profile), kept ten minutes and dropped with every leaderboard cache. Never throws: no book leaves names as stored. */
export function loadLostLetters(db: NameDb, edition: string, hidden?: () => Promise<HiddenIdentity>, now = Date.now()): Promise<LostLetterBook> {
  const id = `${generation}:${edition}:${hidden ? "public" : "all"}`, own = books.get(db) ?? new Map<string, { at: number; value: Promise<LostLetterBook> }>();
  books.set(db, own);
  const hit = own.get(id);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const value = (async () => {
    const select = { name: true, displayName: true }, names = (rows: { name: string; displayName?: string | null }[]) => rows.flatMap((row) => [row.name, row.displayName]);
    const [linked, reported, rosters, hiding] = await Promise.all([
      db.character?.findMany({ where: { gameEdition: edition }, select, take: 50_000 } as never) ?? [],
      db.deviceCharacter?.findMany({ where: { gameEdition: edition, device: { revokedAt: null } }, select, take: 50_000 } as never) ?? [],
      // Proof only: without it the book is as good as before.
      (async () => (await db.guildRosterEntry?.findMany({ where: { gameEdition: edition, inGuild: true }, select: { name: true }, take: 50_000 } as never)) ?? [])().catch(() => []),
      hidden?.() ?? NOBODY_HIDDEN
    ]);
    return lostLetterBook(names(linked), hiding, names(reported), names(rosters));
  })().catch((): LostLetterBook => { own.delete(id); return { restore: (name) => name }; });
  for (const old of own.keys()) if (!old.startsWith(`${generation}:`)) own.delete(old);
  own.set(id, { at: now, value });
  return value;
}
