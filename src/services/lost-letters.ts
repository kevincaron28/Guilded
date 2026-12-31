import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { isHiddenPlayer, NOBODY_HIDDEN, type HiddenIdentity } from "./profile-privacy.js";

/**
 * Names whose first letter the addon cut off (31 December 2026). Up to 10.4.0 its `capitalized()` (Util.lua) takes a name's first BYTE, and a
 * letter such as "Ð" or "É" is two bytes: "Nø Ðøubt" is uploaded as "Nø øubt", and as "Nø ubt" once the name went through twice. The runs,
 * grades and rosters already stored keep those spellings. Where exactly one character Guilded knows by its real name would be cut into the
 * stored spelling, the public pages show the real name. Display only: keys, links, scores and ranks keep the stored one, and no name is guessed.
 */
export interface LostLetterBook { restore(name: string): string }

const key = (name: string) => name.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
/** One pass of the addon's cut over a name: every word that starts with a letter outside ASCII loses it. */
const cut = (name: string) => name.split(" ").map((word) => (/^[^\x00-\x7f]/.test(word) ? [...word].slice(1).join("") : word)).join(" ");

export function lostLetterBook(names: Iterable<string | null | undefined>, hidden: HiddenIdentity = NOBODY_HIDDEN): LostLetterBook {
  const real = new Map<string, string>();
  for (const name of names) { const text = (name ?? "").trim().normalize("NFC").replace(/\s+/g, " "); if (text) real.set(key(text), text); }
  const found = new Map<string, string | null>();
  for (const [own, name] of real) {
    if (isHiddenPlayer(hidden, name, "")) continue;
    for (let last = own, next = cut(own); next !== last && next.split(" ").every(Boolean); last = next, next = cut(next)) {
      // A spelling that is somebody's real name, or that two names would be cut into, says nothing.
      if (!real.has(next)) found.set(next, found.has(next) && found.get(next) !== name ? null : name);
    }
  }
  return { restore: (name) => found.get(key(name)) ?? name };
}

type NameDb = { character?: { findMany: (args: never) => Promise<{ name: string; displayName?: string | null }[]> } };
const TTL_MS = 10 * 60_000;
const books = new WeakMap<object, Map<string, { at: number; value: Promise<LostLetterBook> }>>();
let generation = 0;
registerLeaderboardCache(() => { generation++; });

/** The book of one edition's linked characters (`hidden`: a public page's book, without the players who hid their profile), kept ten minutes and dropped with every leaderboard cache. Never throws: no book leaves names as stored. */
export function loadLostLetters(db: NameDb, edition: string, hidden?: () => Promise<HiddenIdentity>, now = Date.now()): Promise<LostLetterBook> {
  const id = `${generation}:${edition}:${hidden ? "public" : "all"}`, own = books.get(db) ?? new Map<string, { at: number; value: Promise<LostLetterBook> }>();
  books.set(db, own);
  const hit = own.get(id);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const value = (async () => {
    const [rows, hiding] = await Promise.all([db.character?.findMany({ where: { gameEdition: edition }, select: { name: true, displayName: true }, take: 50_000 } as never) ?? [], hidden?.() ?? NOBODY_HIDDEN]);
    return lostLetterBook(rows.flatMap((row) => [row.name, row.displayName]), hiding);
  })().catch((): LostLetterBook => { own.delete(id); return { restore: (name) => name }; });
  for (const old of own.keys()) if (!old.startsWith(`${generation}:`)) own.delete(old);
  own.set(id, { at: now, value });
  return value;
}
