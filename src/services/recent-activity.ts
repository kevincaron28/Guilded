import { createHash } from "node:crypto";

// The website homepage's "Recent activity" carousel (16 December 2026, beta): the newest public dungeon runs, duels and raid boss kills,
// one card at a time, refreshed by the page itself (site/site.js). Everything here comes from data that is already public on the
// leaderboards, so the same rules hold: a server's "share runs publicly" switch (/mod leaderboard, publicDungeonRuns), a member's
// "Hide my profile", officer and owner removals, and test servers kept out. Nothing new is published and no new setting is needed.

export type RecentKind = "dungeon" | "duel" | "raid";

/** A guild's first kill of a boss, as the public raid board lists it (raid-progress.ts loadRaidBoard). */
export interface RecentRaidKill {
  guildId: string; guildName: string;
  instanceId: number; instanceName: string; encounterId: number; bossName: string;
  killedAt: Date; durationSec: number | null; reporters: number;
}

/** One carousel entry. `card` is the picture the page shows; `url` the public page it links to. Both are site paths. */
export interface RecentItem { kind: RecentKind; ref: string; at: string; title: string; detail: string; url: string; card: string }

/** How many entries of each kind, and how far back each looks. */
export const RECENT_LIMITS = { dungeon: 10, duel: 8, raid: 8, total: 24 } as const;
export const RECENT_DAYS = { dungeon: 7, duel: 14, raid: 30 } as const;

/** A short stable reference for a duel or a kill (never a name or an internal id in the address). */
export const recentRef = (...parts: (string | number)[]): string => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
export const RECENT_REF = /^[a-f0-9]{16}$/;

/** Each kind newest first, then taken in turn (a run, a duel, a kill, a run...) so the carousel mixes them; at most `total`. */
export function mixRecent(lists: RecentItem[][], total: number = RECENT_LIMITS.total): RecentItem[] {
  const sorted = lists.map((list) => [...list].sort((a, b) => b.at.localeCompare(a.at)));
  const out: RecentItem[] = [];
  for (let i = 0; out.length < total && sorted.some((list) => i < list.length); i++) {
    for (const list of sorted) if (i < list.length && out.length < total) out.push(list[i]!);
  }
  return out;
}

/** The newest items of one kind inside its window. */
export function newestWithin<T>(rows: readonly T[], at: (row: T) => Date, now: Date, days: number, limit: number): T[] {
  const from = now.getTime() - days * 86_400_000;
  return rows.filter((row) => { const time = at(row).getTime(); return time >= from && time <= now.getTime() + 300_000; })
    .sort((a, b) => at(b).getTime() - at(a).getTime()).slice(0, limit);
}
