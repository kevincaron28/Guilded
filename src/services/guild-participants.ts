import { anchored } from "./run-trust.js";
import { guildEdition } from "./game-edition.js";

// Guild-only Discord (14 November 2026): a guild's own lane (run row, card, rank, points) takes a run only when at least one of its players is
// a participant of that guild. A run without one is not dropped: it goes to the public lane like any single-report run (see splitStrangerRuns).
//
// "Participant of the guild", read generously because a wrong refusal loses a real member's run:
//  - a linked character of a member who has not left, or a character on the guild's in-game roster now;
//  - a character the roster held within the last 14 days (a rename, a late roster sync, someone who left yesterday);
//  - the uploader's own exported or reported characters.
// When the guild's roster is empty or has not been read for about 7 days, nothing can be said about membership and the gate is not applied.

export const ROSTER_STALE_MS = 7 * 86_400_000;
export const RECENT_MEMBER_MS = 14 * 86_400_000;

export interface GuildMembership {
  /** False: membership is unknown (no roster, or an old one), so no run is judged a stranger's. */
  gate: boolean;
  /** Lower-case full names counted as participants. */
  names: string[];
  /** Why the gate is off, for the journal. */
  skipped?: string;
}

type Table = { findMany?: (args: unknown) => Promise<unknown[]> };

/**
 * The lookup reads up to 5,000 roster rows and 20,000 characters and runs on every upload, so a guild's answer is kept for five minutes
 * (it was one: uploads of a busy server kept paying for the full read, 4 s of the 11 s median on 16 November). The roster sync, a character
 * move and a new link forget it at once (clearGuildMembershipCache), so only an unobserved change waits for the timeout.
 */
export const MEMBERSHIP_CACHE_MS = 300_000;
const cache = new Map<string, { at: number; value: GuildMembership }>();
// Uploads that arrive while one read is running share it instead of each reading the same 25,000 rows.
const reading = new Map<string, Promise<GuildMembership>>();
/** Forgets one guild's cached answer (the roster or the character links changed), or all of them. */
export function clearGuildMembershipCache(guildId?: string): void { if (guildId) { cache.delete(guildId); reading.delete(guildId); } else { cache.clear(); reading.clear(); } }

/** The cached answer with the uploader's own characters added on top (they differ per upload). */
export function withOwnNames(base: GuildMembership, own: Iterable<string>): GuildMembership {
  return base.gate ? { ...base, names: [...new Set([...base.names, ...[...own].filter(Boolean).map((name) => name.toLowerCase())])] } : base;
}

/** Reads who counts as a participant of the guild. Never throws: any doubt leaves the gate off. */
export async function guildMembership(database: unknown, guildId: string, now: Date, own: Iterable<string> = []): Promise<GuildMembership> {
  const kept = cache.get(guildId);
  let base: GuildMembership;
  if (kept && Math.abs(now.getTime() - kept.at) < MEMBERSHIP_CACHE_MS) base = kept.value;
  else {
    let pending = reading.get(guildId);
    if (!pending) {
      const started = readMembership(database, guildId, now);
      pending = started;
      reading.set(guildId, started);
      void started.then((value) => { if (reading.get(guildId) === started) { cache.set(guildId, { at: now.getTime(), value }); reading.delete(guildId); } }, () => { if (reading.get(guildId) === started) reading.delete(guildId); });
    }
    base = await pending;
  }
  // The uploader's own characters differ per upload, so they are added on top of the cached answer.
  return withOwnNames(base, own);
}

async function readMembership(database: unknown, guildId: string, now: Date): Promise<GuildMembership> {
  try {
    const db = database as { guildRosterEntry?: Table; character?: Table };
    if (typeof db.guildRosterEntry?.findMany !== "function") return { gate: false, names: [], skipped: "no roster table" };
    // The two reads are independent: started together (they ran one after the other).
    const linkedRead = typeof db.character?.findMany === "function"
      ? db.character.findMany({ where: { member: { guildId, status: { not: "LEFT" } } }, select: { name: true }, take: 20_000 }) as Promise<{ name: string }[]>
      : null;
    linkedRead?.catch(() => undefined);
    const roster = await db.guildRosterEntry.findMany({ where: { guildId, gameEdition: await guildEdition(database, guildId) }, select: { nameKey: true, inGuild: true, observedAt: true, updatedAt: true }, take: 5000 }) as
      { nameKey: string; inGuild?: boolean; observedAt?: Date | null; updatedAt?: Date | null }[];
    const current = roster.filter((row) => row.inGuild !== false);
    if (!current.length) { console.info(`guild-participants guild=${guildId.slice(-6)} gate off: roster empty`); return { gate: false, names: [], skipped: "roster empty" }; }
    const seen = current.map((row) => row.observedAt?.getTime() ?? now.getTime());
    if (now.getTime() - Math.max(...seen) > ROSTER_STALE_MS) { console.info(`guild-participants guild=${guildId.slice(-6)} gate off: roster older than 7 days`); return { gate: false, names: [], skipped: "roster stale" }; }
    const names = new Set<string>();
    for (const row of roster) {
      const touched = (row.updatedAt ?? row.observedAt)?.getTime() ?? now.getTime();
      if (row.inGuild !== false || now.getTime() - touched <= RECENT_MEMBER_MS) names.add(row.nameKey.toLowerCase());
    }
    if (linkedRead) for (const row of await linkedRead) names.add(row.name.toLowerCase());
    return { gate: true, names: [...names] };
  } catch (error) {
    console.error(`guild-participants: membership not read, gate off: ${error instanceof Error ? error.message : String(error)}`);
    return { gate: false, names: [], skipped: "read failed" };
  }
}

/**
 * Splits runs into the guild's own and the strangers'. The strangers come back marked `viaGroup`, which is how every lane hands a run to
 * the public relay (ranked there like any single-report run); the guild keeps nothing of them. Simulations stay with the guild.
 */
export function splitStrangerRuns(runs: readonly unknown[], membership: GuildMembership): { guild: unknown[]; strangers: unknown[] } {
  if (!membership.gate) return { guild: [...runs], strangers: [] };
  const guild: unknown[] = [];
  const strangers: unknown[] = [];
  for (const raw of runs) {
    const run = raw && typeof raw === "object" ? raw as Record<string, unknown> : null;
    const id = typeof run?.["id"] === "string" ? run["id"] : "";
    if (!run || id.startsWith("SIM-") || !Array.isArray(run["players"]) || anchored(run, membership.names)) { guild.push(raw); continue; }
    strangers.push({ ...run, viaGroup: true });
  }
  return { guild, strangers };
}
