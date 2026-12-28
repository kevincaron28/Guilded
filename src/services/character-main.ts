import type { PrismaClient } from "../generated/prisma/client.js";
import { markMemberChanged } from "./member-sync-events.js";

/**
 * Makes one of a member's characters their main: one transaction, so the member always has exactly one main (the others are
 * cleared first), then nickname and rank role follow (markMemberChanged). Shared by the Discord /character panel and the
 * website's My Guilded table. The caller has already checked the character belongs to the member.
 */
export async function setMainCharacter(
  database: Pick<PrismaClient, "$transaction" | "character">, guildId: string, memberId: string, characterId: string
): Promise<void> {
  await database.$transaction([
    database.character.updateMany({ where: { memberId, isMain: true }, data: { isMain: false, mainChosenAt: null } }),
    database.character.update({ where: { id: characterId }, data: { isMain: true, mainChosenAt: new Date() } })
  ]);
  markMemberChanged({ guildId, memberId });
}

/** Is this the main the bot guessed (highest level) and nobody picked yet? The member can still confirm it; the promotion helper only trusts a picked main. */
export const isGuessedMain = (character: { isMain?: boolean | null; mainChosenAt?: Date | null }): boolean => Boolean(character.isMain) && !character.mainChosenAt;

export type MainCandidate = { id: string; name: string; level?: number | null; isMain?: boolean | null; mainChosenAt?: Date | null };

/**
 * A member's main (owner, 21 Dec 2026): the one they or an officer picked (mainChosenAt), else their highest-level
 * linked character (the current main breaks a tie, then the name). Rosters and signups follow it.
 */
export function effectiveMain<T extends MainCandidate>(characters: readonly T[]): T | undefined {
  const chosen = characters.filter((character) => character.isMain && character.mainChosenAt);
  if (chosen.length === 1) return chosen[0];
  return [...characters].sort((a, b) => (b.level ?? 0) - (a.level ?? 0)
    || Number(Boolean(b.isMain)) - Number(Boolean(a.isMain)) || a.name.localeCompare(b.name))[0];
}

/**
 * Keeps the default main on the highest-level character while nobody picked one: a new link or a level-up can move it.
 * A picked main (mainChosenAt) is never changed here. True when the main moved.
 */
export async function refreshDefaultMain(
  database: Pick<PrismaClient, "$transaction" | "character">, guildId: string, memberId: string
): Promise<boolean> {
  const characters = await database.character.findMany({ where: { memberId, detachedAt: null }, select: { id: true, name: true, level: true, isMain: true, mainChosenAt: true } });
  if (characters.some((character) => character.mainChosenAt)) return false;
  const best = effectiveMain(characters);
  if (!best || (best.isMain && characters.filter((character) => character.isMain).length === 1)) return false;
  await database.$transaction([
    database.character.updateMany({ where: { memberId, isMain: true }, data: { isMain: false } }),
    database.character.update({ where: { id: best.id }, data: { isMain: true } })
  ]);
  markMemberChanged({ guildId, memberId });
  return true;
}

/** refreshDefaultMain for every member of a guild who has not picked a main (after a roster upload brought new levels). */
export async function refreshDefaultMains(database: Pick<PrismaClient, "$transaction" | "character">, guildId: string): Promise<number> {
  const rows = await database.character.findMany({ where: { guildId, detachedAt: null }, select: { memberId: true, name: true, id: true, level: true, isMain: true, mainChosenAt: true } });
  const byMember = new Map<string, typeof rows>();
  for (const row of rows) byMember.set(row.memberId, [...(byMember.get(row.memberId) ?? []), row]);
  let moved = 0;
  for (const [memberId, characters] of byMember) {
    if (characters.some((character) => character.mainChosenAt)) continue;
    const best = effectiveMain(characters);
    if (!best || (best.isMain && characters.filter((character) => character.isMain).length === 1)) continue;
    if (await refreshDefaultMain(database, guildId, memberId)) moved += 1;
  }
  return moved;
}
