/**
 * Two (or more) guild servers on one phone (roadmap, AUDIT_2026-12-03_MOBILE.md): each server has its own sign-in, because a
 * companion credential belongs to one guild membership. The current one is the usual stored session; the others wait here,
 * newest first, and a switch swaps them. Pure list logic, tested in guilds.test.ts; storage.ts keeps the list.
 */
export interface GuildKey { guildDiscordId: string; apiOrigin: string; guildName?: string | null }

/** At most this many servers wait besides the current one. */
export const MAX_PARKED = 4;

export const sameGuild = (a: GuildKey, b: GuildKey) => a.guildDiscordId === b.guildDiscordId && a.apiOrigin === b.apiOrigin;

/** `session` goes to the front of the waiting list (replacing an older copy of the same server); the oldest drop off past the cap. */
export function parkSession<T extends GuildKey>(others: T[], session: T | null): T[] {
  const rest = session ? others.filter((other) => !sameGuild(other, session)) : others;
  return (session ? [session, ...rest] : rest).slice(0, MAX_PARKED);
}

/** Takes one server out of the waiting list. */
export function takeSession<T extends GuildKey>(others: T[], guildDiscordId: string): { chosen: T | null; rest: T[] } {
  const chosen = others.find((other) => other.guildDiscordId === guildDiscordId) ?? null;
  return { chosen, rest: chosen ? others.filter((other) => other !== chosen) : others };
}

/** The name to show for a waiting server. */
export const guildLabel = (session: GuildKey) => session.guildName?.trim() || `#${session.guildDiscordId.slice(-4)}`;
