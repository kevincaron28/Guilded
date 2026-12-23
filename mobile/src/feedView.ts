import type { FeedItem, FeedKind } from "./feed";

// Guild > Activity (page review 14, 22 Dec 2026, Kevin: "All 6"): filter chips, a week summary and folded bank gifts.

export type FeedFilter = "all" | "members" | "ranks" | "gifts" | "kills";
export const FEED_FILTERS: FeedFilter[] = ["all", "members", "ranks", "gifts", "kills"];
const KINDS: Record<Exclude<FeedFilter, "all">, FeedKind[]> = {
  members: ["join", "leave", "removed"], ranks: ["promote", "demote"], gifts: ["donation"], kills: ["raidKill"]
};
export const filterFeed = (items: FeedItem[], filter: FeedFilter): FeedItem[] => filter === "all" ? items : items.filter((item) => KINDS[filter].includes(item.kind));

/** The last seven days counted: who joined, who left (or was removed), gifts to the bank and raid kills. */
export function weekSummary(items: FeedItem[], now = Date.now()): { joined: number; left: number; gifts: number; kills: number } {
  const since = now - 7 * 86_400_000;
  const recent = items.filter((item) => Date.parse(item.at) >= since);
  const count = (kinds: FeedKind[]) => recent.filter((item) => kinds.includes(item.kind)).length;
  return { joined: count(["join"]), left: count(["leave", "removed"]), gifts: count(["donation"]), kills: count(["raidKill"]) };
}

export type FeedRow = { kind: "one"; item: FeedItem } | { kind: "gifts"; actor: string; at: string; gifts: FeedItem[] };
/** One day's events, with three or more gifts from the same person folded into one row where the first of them was. */
export function foldGifts(items: FeedItem[], min = 3): FeedRow[] {
  const byActor = new Map<string, FeedItem[]>();
  for (const item of items) if (item.kind === "donation") byActor.set(item.actor, [...(byActor.get(item.actor) ?? []), item]);
  const rows: FeedRow[] = [];
  const placed = new Set<string>();
  for (const item of items) {
    const gifts = item.kind === "donation" ? byActor.get(item.actor) ?? [] : [];
    if (gifts.length >= min) {
      if (!placed.has(item.actor)) { rows.push({ kind: "gifts", actor: item.actor, at: item.at, gifts }); placed.add(item.actor); }
      continue;
    }
    rows.push({ kind: "one", item });
  }
  return rows;
}

/** The character a row is about, for opening their sheet: the one who joined, left, gave, or was promoted, demoted or removed. */
export function rowCharacter(item: FeedItem): string | null {
  if (item.kind === "raidKill") return null;
  return item.kind === "promote" || item.kind === "demote" || item.kind === "removed" ? item.target ?? null : item.actor;
}
