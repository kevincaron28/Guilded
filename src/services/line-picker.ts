// Picks one line of a pool for one occurrence, and keeps the congratulations from repeating (owner request, 3 December 2026).
//
// - The same occurrence (key) keeps the same line while it is remembered: a redrawn card or an edited post does not change.
// - A new occurrence never takes one of the last few lines used for that server and kind.
// - The memory is small (indexes and key hashes, no names) and is saved by line-memory.ts so a restart keeps it.

export type Picked = [keyHash: number, index: number];

/** How many of the latest lines a new occurrence avoids (never more than half the pool). */
export const AVOID_LAST = 8;
/** How many occurrences keep their line, per server and kind. */
export const REMEMBERED = 100;

const memory = new Map<string, Picked[]>();
let saver: ((slot: string, picks: Picked[]) => void) | null = null;

/** A small stable hash (FNV-1a). */
export function hashKey(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { hash ^= key.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash >>> 0;
}

/** The index (0 to size-1) of the line for this occurrence. `slot` names the server, the kind and the language. */
export function pickIndex(slot: string, key: string, size: number): number {
  if (size <= 1) return 0;
  const hash = hashKey(`${slot.slice(slot.indexOf("|") + 1)}:${key}`), picks = memory.get(slot) ?? [];
  const known = picks.find(pick => pick[0] === hash);
  if (known && known[1] < size) return known[1];
  const recent = new Set(picks.slice(-Math.min(AVOID_LAST, Math.floor(size / 2))).map(pick => pick[1]));
  const open = Array.from({ length: size }, (_, index) => index).filter(index => !recent.has(index));
  const index = open[hash % open.length]!;
  const next: Picked[] = [...picks.filter(pick => pick[0] !== hash), [hash, index] as Picked].slice(-REMEMBERED);
  memory.set(slot, next);
  saver?.(slot, next);
  return index;
}

/** Restores what was saved (at startup). Picks already made since then stay the newest. */
export function restorePicks(rows: readonly { slot: string; picks: unknown }[]): void {
  for (const row of rows) {
    if (!Array.isArray(row.picks)) continue;
    const saved = row.picks.filter((pick): pick is Picked => Array.isArray(pick) && Number.isInteger(pick[0]) && Number.isInteger(pick[1]));
    const fresh = memory.get(row.slot) ?? [];
    memory.set(row.slot, [...saved.filter(pick => !fresh.some(other => other[0] === pick[0])), ...fresh].slice(-REMEMBERED));
  }
}

export function onPick(save: ((slot: string, picks: Picked[]) => void) | null): void { saver = save; }

/** Tests only. */
export function forgetPicks(): void { memory.clear(); saver = null; }
