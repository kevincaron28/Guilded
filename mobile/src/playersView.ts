// Page review 22 (22 Dec 2026, Kevin: "All 6"): Players page helpers, on the phone only.

export const MAX_RECENT_SEARCHES = 5;

/** The last searches, newest first, each once (any case), at most five. */
export function addRecentSearch(list: readonly string[], query: string): string[] {
  const clean = query.trim().slice(0, 40);
  if (clean.length < 2) return [...list];
  return [clean, ...list.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT_SEARCHES);
}

export function parseRecentSearches(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((q): q is string => typeof q === "string" && q.trim().length >= 2).map((q) => q.trim().slice(0, 40)).slice(0, MAX_RECENT_SEARCHES) : [];
  } catch { return []; }
}

/** Followed players by best rank (lowest number first); unranked and not yet read go last, in the order they were followed. */
export function sortFollowed<T extends { name: string }>(list: readonly T[], ranks: Record<string, number | null | undefined>): T[] {
  const rankOf = (f: T) => ranks[f.name.toLowerCase()];
  return [...list].map((f, i) => ({ f, i })).sort((a, b) => {
    const ra = rankOf(a.f), rb = rankOf(b.f);
    const ka = typeof ra === "number" ? ra : Infinity, kb = typeof rb === "number" ? rb : Infinity;
    return ka - kb || a.i - b.i;
  }).map(({ f }) => f);
}

/** Picks up to two players to compare: a third pick replaces the older one; picking one again drops it. */
export function pickToCompare(picked: readonly string[], name: string): string[] {
  const key = name.toLowerCase();
  if (picked.some((p) => p.toLowerCase() === key)) return picked.filter((p) => p.toLowerCase() !== key);
  return [...picked, name].slice(-2);
}
