import type { BankItemRow } from "./guildData";

// Bank page helpers (review 11, December 2026): tab chips, sorting, quick amounts and the stale warning.

export type BankSort = "name" | "stock" | "quality";

/** Every bank tab the items sit in, in the order they first appear. */
export function bankTabs(items: BankItemRow[]): string[] {
  const seen = new Set<string>();
  for (const item of items) for (const tab of item.tabs) seen.add(tab);
  return [...seen];
}

/** Items in one tab, or all of them when no tab is chosen. */
export const inTab = (items: BankItemRow[], tab: string | null): BankItemRow[] => tab ? items.filter((item) => item.tabs.includes(tab)) : items;

/** Name A to Z, most in stock first, or best quality first (then by name). */
export function sortBank(items: BankItemRow[], by: BankSort): BankItemRow[] {
  const byName = (a: BankItemRow, b: BankItemRow) => a.name.localeCompare(b.name);
  const copy = [...items];
  if (by === "stock") return copy.sort((a, b) => b.count - a.count || byName(a, b));
  if (by === "quality") return copy.sort((a, b) => (b.quality ?? 1) - (a.quality ?? 1) || byName(a, b));
  return copy.sort(byName);
}

/** The amounts offered as chips: 1, 5, 10 and 20 when the bank holds that many, then "all" as the bank's count. */
export function quickAmounts(count: number): number[] {
  const fixed = [1, 5, 10, 20].filter((n) => n < count);
  return count > 0 ? [...fixed, Math.min(count, 1000)] : [1];
}

/** Whole days since the bank was last read, or null when it is under 2 days or unknown. */
export function staleDays(observedAt: string | null, now = Date.now()): number | null {
  if (!observedAt) return null;
  const at = Date.parse(observedAt);
  if (!Number.isFinite(at)) return null;
  const days = Math.floor((now - at) / 86_400_000);
  return days >= 2 ? days : null;
}
