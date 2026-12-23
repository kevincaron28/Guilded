// Page review 16 (22 Dec 2026, Kevin: "All 6"): the guild header. The part last open on each server, so switching back
// opens it again, and when the guild data counts as old.

export const OLD_AFTER_MS = 60 * 60 * 1000;
const MAX_SERVERS = 8;

/** The saved guild copy is over an hour old (a refresh that failed keeps the old copy). */
export function isOldData(savedAt: number | null, now: number, after = OLD_AFTER_MS): boolean {
  return savedAt !== null && now - savedAt > after;
}

export type ServerParts = Record<string, string>;

/** Reads the stored map of server id to part; anything malformed is dropped. */
export function parseServerParts(raw: string): ServerParts {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out: ServerParts = {};
    for (const [id, part] of Object.entries(value as Record<string, unknown>)) {
      if (/^\d{5,25}$/.test(id) && typeof part === "string" && part.length <= 30) out[id] = part;
    }
    return out;
  } catch { return {}; }
}

/** Remembers the part open on a server; the newest stays, and only a few servers are kept. */
export function rememberPart(parts: ServerParts, guildId: string, part: string): ServerParts {
  const rest = Object.entries(parts).filter(([id]) => id !== guildId);
  return Object.fromEntries([...rest.slice(-(MAX_SERVERS - 1)), [guildId, part]]);
}

/** The part to open on a server: the remembered one when it is still a part this app knows. */
export function partFor<T extends string>(parts: ServerParts, guildId: string, known: readonly T[], fallback: T): T {
  const part = parts[guildId];
  return part && (known as readonly string[]).includes(part) ? part as T : fallback;
}
