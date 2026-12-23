import type { GankLine, MapMate } from "./guildMap";

// Guild > Map (phone page review 10, 22 Dec 2026, Kevin: "All 6"): near me first, the "last hour" filter and the gank log grouped by
// attacker. Pure helpers; MapScreen.tsx draws them.

export const FRESH_MS = 60 * 60_000;

/** Where I was last seen: my newest character on the map (null when none of mine is there). */
export function myPlace(mates: readonly MapMate[]): { zone: string; continentId: number | null } | null {
  const mine = mates.filter((m) => m.mine).sort((a, b) => Date.parse(b.seenAt) - Date.parse(a.seenAt))[0];
  return mine ? { zone: mine.zone, continentId: mine.continentId } : null;
}

/** The guildmate list: others in my zone first, then my continent, then everyone else, newest first in each; my own characters last. */
export function nearFirst(mates: readonly MapMate[], place: { zone: string; continentId: number | null } | null): MapMate[] {
  const rank = (m: MapMate) => m.mine ? 3 : !place ? 2 : m.zone === place.zone ? 0 : m.continentId !== null && m.continentId === place.continentId ? 1 : 2;
  return [...mates].sort((a, b) => rank(a) - rank(b) || Date.parse(b.seenAt) - Date.parse(a.seenAt));
}
/** How many other guildmates share my zone. */
export const nearCount = (mates: readonly MapMate[], place: { zone: string } | null) => place ? mates.filter((m) => !m.mine && m.zone === place.zone).length : 0;

/** "Last hour only": guildmates seen within the hour. */
export const freshOnly = <T extends { seenAt: string }>(rows: readonly T[], now: number) => rows.filter((row) => now - Date.parse(row.seenAt) <= FRESH_MS);

/** The gank log grouped by attacker: how many guildmates each one ganked or killed in the log, worst first (names seen twice or more first). */
export function topAttackers(log: readonly GankLine[], max = 5): { name: string; victims: number; times: number; listed: boolean }[] {
  const byName = new Map<string, { name: string; victims: Set<string>; times: number; listed: boolean }>();
  for (const line of log) {
    const listed = new Set(line.listed.map((n) => n.toLowerCase()));
    for (const name of line.attackers) {
      const key = name.toLowerCase();
      const row = byName.get(key) ?? { name, victims: new Set<string>(), times: 0, listed: false };
      row.victims.add(line.character.toLowerCase());
      row.times++;
      row.listed ||= listed.has(key);
      byName.set(key, row);
    }
  }
  return [...byName.values()].map((row) => ({ name: row.name, victims: row.victims.size, times: row.times, listed: row.listed }))
    .sort((a, b) => b.victims - a.victims || b.times - a.times || a.name.localeCompare(b.name)).slice(0, max);
}
