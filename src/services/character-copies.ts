import { fullNameOf } from "./forever-names.js";

// One WoW Forever character can be stored twice for one member (Kevin's level 60 card, 28 December 2026: level 60 with the professions
// of an old level 11 copy). Two ways it happened:
//   * a row from before 8.5 keyed by the first name ("Lebowski", shown as "Lebowski Holyroller") beside the full-name row. The names
//     backfill (forever-names.ts) left it alone because several of the member's characters share that first name;
//   * the same full name under two realm spellings ("Forever", "WoW Forever", "" since the 1.60.1 hotfix).
// Everything that joins or lists characters asks here which rows are one character and which copy to believe, instead of taking
// whichever row the database returned first. Pure: nothing is written. scripts/repair-character-copies.ts puts the old rows away.

export interface CopyRow {
  name: string;
  displayName?: string | null;
  memberId?: string | null;
  gameEdition?: string | null;
  wowId?: bigint | null;
  level?: number | null;
  professionsUpdatedAt?: Date | null;
  lastSeenAt?: Date | null;
}

const tidy = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
/** The stored name is only a first name (every Forever character has a last name too). */
export const isFirstNameOnly = (name: string): boolean => !tidy(name).includes(" ");
/** The full name a row stands for: its own, or the shown name of a first-name row. */
export const copyKey = (row: Pick<CopyRow, "name" | "displayName">): string => tidy(fullNameOf({ name: row.name, displayName: row.displayName ?? null }) ?? row.name);

/** The full name a pre-8.5 first-name row is shown under ("Lebowski" -> "Lebowski Holyroller"); null for a full name or an unknown last name. */
export function shownFullName(row: Pick<CopyRow, "name" | "displayName" | "gameEdition">): string | null {
  if ((row.gameEdition ?? "forever") !== "forever" || !isFirstNameOnly(row.name)) return null;
  return fullNameOf({ name: row.name, displayName: row.displayName ?? null });
}

/**
 * Two rows are one character: same member, same full name, WoW Forever, and never two different game ids. An unknown member is never a copy.
 * A first-name row above the level of the full name it is shown under is another alt with a wrong last name: levels never go down
 * ("Crashing" 20 shown as "Crashing Bank", a level 1 bank, in the first dry run).
 */
export function sameStoredCharacter(a: CopyRow, b: CopyRow): boolean {
  if (!a.memberId || a.memberId !== b.memberId) return false;
  if ((a.gameEdition ?? "forever") !== "forever" || (b.gameEdition ?? "forever") !== "forever") return false;
  if (a.wowId != null && b.wowId != null && a.wowId !== b.wowId) return false;
  const [bare, full] = isFirstNameOnly(a.name) ? [a, b] : [b, a];
  if (isFirstNameOnly(bare.name) && !isFirstNameOnly(full.name) && bare.level != null && full.level != null && bare.level > full.level) return false;
  return copyKey(a) === copyKey(b);
}

const time = (date: Date | null | undefined) => date instanceof Date ? date.getTime() : 0;
/** Below 0 when `a` is the row to keep: the full name, then the game id, the newest profession list, the higher level, the last seen. */
export const compareCopies = (a: CopyRow, b: CopyRow): number =>
  Number(isFirstNameOnly(a.name)) - Number(isFirstNameOnly(b.name)) || Number(b.wowId != null) - Number(a.wowId != null)
  || time(b.professionsUpdatedAt) - time(a.professionsUpdatedAt) || (b.level ?? 0) - (a.level ?? 0) || time(b.lastSeenAt) - time(a.lastSeenAt);
/** Below 0 when `a`'s professions are the ones to believe: the full-name row's, then the newest list the character's own game wrote. */
export const compareProfessions = (a: CopyRow, b: CopyRow): number =>
  Number(isFirstNameOnly(a.name)) - Number(isFirstNameOnly(b.name)) || time(b.professionsUpdatedAt) - time(a.professionsUpdatedAt) || compareCopies(a, b);

/** Items without the old copies of a character, in their order. Several items of one kept row (its skills) all stay. */
export function withoutOldCopies<T, R extends CopyRow>(items: readonly T[], rowOf: (item: T) => R, compare: (a: CopyRow, b: CopyRow) => number = compareCopies): T[] {
  const groups = new Map<string, R[]>();
  for (const item of items) {
    const row = rowOf(item);
    if (!row.memberId) continue;
    const key = `${row.memberId}\n${copyKey(row)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  // Rows arrive as separate objects per item (one per skill): the same stored row is told by its own name, realm and game id.
  const id = (row: R) => `${row.name}\n${(row as { realm?: string }).realm ?? ""}\n${row.wowId ?? ""}`;
  return items.filter((item) => {
    const row = rowOf(item);
    const others = row.memberId ? groups.get(`${row.memberId}\n${copyKey(row)}`) ?? [] : [];
    return !others.some((other) => id(other) !== id(row) && sameStoredCharacter(other, row)
      && (compare(other, row) < 0 || (compare(other, row) === 0 && id(other) < id(row))));
  });
}

/** Lower-case first names listed beside at least one full name that starts with them: leftovers of a pre-8.5 saved file. */
export function firstNameGhosts(names: readonly string[]): Set<string> {
  const firsts = new Set(names.map(tidy).filter((name) => name.includes(" ")).map((name) => name.split(" ")[0]!));
  return new Set(names.map(tidy).filter((name) => name && !name.includes(" ") && firsts.has(name)));
}

/** The `character` fields the functions above read. */
export const COPY_SELECT = { name: true, displayName: true, realm: true, memberId: true, gameEdition: true, wowId: true, level: true, professionsUpdatedAt: true, lastSeenAt: true } as const;

/** Of the stored copies of `row`'s character, the one whose professions to show (`row` itself when it has no other copy). */
export const professionsOf = <R extends CopyRow>(rows: readonly R[], row: R): R =>
  rows.filter((other) => other === row || sameStoredCharacter(other, row)).sort(compareProfessions)[0] ?? row;
