import type { CharacterTransfer, PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { WITH_DETACHED, detachCharacter, holdingMember, moveCharacter } from "./character-move.js";
import { findCharacter } from "./character-match.js";
import { clearGuildMembershipCache } from "./guild-participants.js";
import { markMemberChanged } from "./member-sync-events.js";

// Moving a character to another Guilded Discord server (audit T8C, 6 December 2026). A member asks for it; the officers of
// BOTH servers must approve, and only then does the character move, with the same row and the same personal history.
//   - Only the member's own characters, only between two servers where the same Discord account is a member.
//   - Only when the character is on the destination's in-game guild roster (the in-game guild matches).
//   - Nothing is merged: if the destination already has that name (linked or unlinked) the request is refused and its
//     officers use /officer character move, which is the existing way to settle who owns a name.
//   - An officer cannot approve their own request, so one person alone never moves a character.
// What moves: the row, its professions, attunements, wishlist, gear snapshots, picture. What stays behind in the old server:
// its raid sign-ups, core spots, applications and activity answers (they lose the link to the character, nothing is deleted),
// its rank history and link disputes. The guild rank fields are cleared; the destination's next roster upload fills them.

export const TRANSFER_TTL_MS = 7 * 24 * 3_600_000;
export const MAX_OPEN_TRANSFERS = 3;
export type TransferSide = "from" | "to";

type Db = PrismaClient;

export interface TransferChoice { characterId: string; name: string; toGuildId: string; toGuildName: string }

/** The characters this member could move, with the servers they could move to. */
export async function transferChoices(database: Db, input: { discordUserId: string; fromGuildId: string; fromMemberId: string }): Promise<TransferChoice[]> {
  const from = await database.guild.findUnique({ where: { id: input.fromGuildId }, select: { discordId: true } });
  if (!from) return [];
  const [characters, others] = await Promise.all([
    database.character.findMany({ where: { memberId: input.fromMemberId, guildId: input.fromGuildId, detachedAt: null } }),
    database.member.findMany({
      where: { discordUserId: input.discordUserId, status: { not: "LEFT" }, isTest: false, guildId: { not: input.fromGuildId }, guild: { discordId: { not: from.discordId } } },
      select: { id: true, guildId: true, guild: { select: { name: true } } }
    })
  ]);
  const choices: TransferChoice[] = [];
  for (const other of others) {
    const keys = characters.map((character) => characterKey(character.name, character.realm, character.gameEdition));
    const [roster, taken] = await Promise.all([
      database.guildRosterEntry.findMany({ where: { guildId: other.guildId, inGuild: true, nameKey: { in: keys } }, select: { nameKey: true } }),
      database.character.findMany({ where: { guildId: other.guildId, ...WITH_DETACHED } })
    ]);
    const onRoster = new Set(roster.map((entry) => entry.nameKey));
    for (const character of characters) {
      if (!onRoster.has(characterKey(character.name, character.realm, character.gameEdition))) continue;
      if (findCharacter(taken, character.name, character.realm, character.gameEdition)) continue;
      choices.push({ characterId: character.id, name: character.displayName ?? character.name, toGuildId: other.guildId, toGuildName: other.guild.name });
    }
  }
  return choices;
}

export type CreateOutcome = { status: "created"; transfer: CharacterTransfer } | { status: "refused"; reason: "not-possible" | "already-open" | "too-many" };

/** Records the member's request, after checking again that the choice still stands. */
export async function createTransfer(database: Db, input: { discordUserId: string; fromGuildId: string; fromMemberId: string; characterId: string; toGuildId: string; now?: Date }): Promise<CreateOutcome> {
  const now = input.now ?? new Date();
  const choice = (await transferChoices(database, input)).find((entry) => entry.characterId === input.characterId && entry.toGuildId === input.toGuildId);
  if (!choice) return { status: "refused", reason: "not-possible" };
  const toMember = await database.member.findFirst({ where: { guildId: input.toGuildId, discordUserId: input.discordUserId, status: { not: "LEFT" } }, select: { id: true } });
  if (!toMember) return { status: "refused", reason: "not-possible" };
  const open = await database.characterTransfer.findMany({ where: { status: "PENDING", expiresAt: { gt: now }, OR: [{ characterId: input.characterId }, { requesterDiscordId: input.discordUserId }] }, select: { characterId: true } });
  if (open.some((row) => row.characterId === input.characterId)) return { status: "refused", reason: "already-open" };
  if (open.length >= MAX_OPEN_TRANSFERS) return { status: "refused", reason: "too-many" };
  const transfer = await database.characterTransfer.create({
    data: { characterId: input.characterId, characterName: choice.name, fromGuildId: input.fromGuildId, toGuildId: input.toGuildId, fromMemberId: input.fromMemberId, toMemberId: toMember.id, requesterDiscordId: input.discordUserId, expiresAt: new Date(now.getTime() + TRANSFER_TTL_MS) }
  });
  return { status: "created", transfer };
}

export type DecideOutcome =
  | { status: "waiting"; transfer: CharacterTransfer }
  | { status: "done"; transfer: CharacterTransfer }
  | { status: "refused"; transfer: CharacterTransfer }
  | { status: "failed"; transfer: CharacterTransfer; reason: string }
  | { status: "gone" | "expired" | "own-request" };

/** One officer's answer for one side. The second approval runs the move. */
export async function decideTransfer(database: Db, input: { id: string; side: TransferSide; officerDiscordId: string; approve: boolean; now?: Date }): Promise<DecideOutcome> {
  const now = input.now ?? new Date();
  const transfer = await database.characterTransfer.findUnique({ where: { id: input.id } });
  if (!transfer || transfer.status !== "PENDING") return { status: "gone" };
  if (transfer.expiresAt.getTime() <= now.getTime()) {
    await database.characterTransfer.updateMany({ where: { id: transfer.id, status: "PENDING" }, data: { status: "EXPIRED", doneAt: now } });
    return { status: "expired" };
  }
  if (transfer.requesterDiscordId === input.officerDiscordId) return { status: "own-request" };
  if (!input.approve) {
    const refused = await database.characterTransfer.updateMany({ where: { id: transfer.id, status: "PENDING" }, data: { status: "REFUSED", decidedBy: input.officerDiscordId, doneAt: now } });
    return refused.count ? { status: "refused", transfer: { ...transfer, status: "REFUSED", decidedBy: input.officerDiscordId } } : { status: "gone" };
  }
  const data = input.side === "from" ? { fromApprovedBy: input.officerDiscordId, fromApprovedAt: now } : { toApprovedBy: input.officerDiscordId, toApprovedAt: now };
  const marked = await database.characterTransfer.updateMany({ where: { id: transfer.id, status: "PENDING" }, data });
  if (!marked.count) return { status: "gone" };
  const current = await database.characterTransfer.findUnique({ where: { id: transfer.id } });
  if (!current) return { status: "gone" };
  if (!current.fromApprovedAt || !current.toApprovedAt) return { status: "waiting", transfer: current };
  // The two approvals must come from two different people: one officer of both servers cannot move it alone.
  if (current.fromApprovedBy === current.toApprovedBy) {
    await database.characterTransfer.update({ where: { id: current.id }, data: input.side === "from" ? { fromApprovedBy: null, fromApprovedAt: null } : { toApprovedBy: null, toApprovedAt: null } });
    return { status: "own-request" };
  }
  return executeTransfer(database, current.id, now);
}

/** Moves the character, all or nothing. A change since the request (a taken name, a left roster) fails it with a reason. */
export async function executeTransfer(database: Db, id: string, now = new Date()): Promise<DecideOutcome> {
  const claimed = await database.characterTransfer.updateMany({ where: { id, status: "PENDING" }, data: { status: "MOVING" } });
  if (!claimed.count) return { status: "gone" };
  const transfer = await database.characterTransfer.findUniqueOrThrow({ where: { id } });
  const fail = async (reason: string): Promise<DecideOutcome> => {
    const failed = await database.characterTransfer.update({ where: { id }, data: { status: "FAILED", reason, doneAt: now } });
    return { status: "failed", transfer: failed, reason };
  };
  try {
    const result = await database.$transaction(async (tx) => {
      const character = await tx.character.findUnique({ where: { id: transfer.characterId } });
      if (!character || character.detachedAt || character.memberId !== transfer.fromMemberId || character.guildId !== transfer.fromGuildId) return "The character is no longer linked to the member in the first server.";
      const toMember = await tx.member.findUnique({ where: { id: transfer.toMemberId }, select: { id: true, guildId: true, discordUserId: true, status: true } });
      if (!toMember || toMember.guildId !== transfer.toGuildId || toMember.discordUserId !== transfer.requesterDiscordId || toMember.status === "LEFT") return "The member is no longer in the second server.";
      const roster = await tx.guildRosterEntry.findFirst({ where: { guildId: transfer.toGuildId, inGuild: true, nameKey: characterKey(character.name, character.realm, character.gameEdition) }, select: { id: true } });
      if (!roster) return "The character is not on the second server's guild roster.";
      const taken = await tx.character.findMany({ where: { guildId: transfer.toGuildId, ...WITH_DETACHED } });
      if (findCharacter(taken, character.name, character.realm, character.gameEdition, character.wowId)) return "The second server already has a character with that name.";
      // 1. Out of the first server: detached from the member, then the first server's own records stop pointing at it.
      await detachCharacter(tx, character.id, now);
      await tx.characterVerifyClaim.upsert({
        where: { guildId_memberId_nameKey: { guildId: transfer.fromGuildId, memberId: transfer.fromMemberId, nameKey: characterKey(character.name, character.realm, character.gameEdition) } },
        create: { guildId: transfer.fromGuildId, memberId: transfer.fromMemberId, nameKey: characterKey(character.name, character.realm, character.gameEdition), status: "REMOVED" },
        update: { status: "REMOVED" }
      });
      await tx.characterLinkConflict.deleteMany({ where: { characterId: character.id } });
      await tx.characterRankSeen.deleteMany({ where: { characterId: character.id } });
      const unlink = { where: { characterId: character.id }, data: { characterId: null } };
      await tx.raidSignup.updateMany(unlink);
      await tx.raidCoreMember.updateMany(unlink);
      await tx.activityCoreMember.updateMany(unlink);
      await tx.activityResponse.updateMany(unlink);
      await tx.application.updateMany(unlink);
      // 2. Into the second server: the database trigger gives the row the second server's guild id when its member changes.
      const holding = await holdingMember(tx, transfer.toGuildId);
      await tx.character.update({ where: { id: character.id }, data: { memberId: holding.id, guildRankName: null, guildRankIndex: null, guildRankAt: null } });
      await tx.characterPicture.updateMany({ where: { characterId: character.id }, data: { guildId: transfer.toGuildId } });
      // 3. Handed to the member there: the usual move (main flag, claims, caches), decided by officers.
      const moved = await moveCharacter(tx, character.id, transfer.toMemberId, { evidence: "officer", by: "officer" });
      if (!moved) throw new Error("move failed");
      const check = await tx.character.findUnique({ where: { id: character.id }, select: { guildId: true, memberId: true, detachedAt: true } });
      if (check?.guildId !== transfer.toGuildId || check.memberId !== transfer.toMemberId || check.detachedAt) throw new Error("move did not land in the second server");
      await tx.characterTransfer.update({ where: { id }, data: { status: "DONE", doneAt: now } });
      return null;
    });
    if (result) return await fail(result);
  } catch (error) {
    console.warn("Character transfer failed", error instanceof Error ? error.message : error);
    return await fail("The move could not be completed; nothing was changed.");
  }
  clearGuildMembershipCache(transfer.fromGuildId);
  clearGuildMembershipCache(transfer.toGuildId);
  markMemberChanged({ guildId: transfer.fromGuildId, memberId: transfer.fromMemberId });
  markMemberChanged({ guildId: transfer.toGuildId, memberId: transfer.toMemberId });
  return { status: "done", transfer: await database.characterTransfer.findUniqueOrThrow({ where: { id } }) };
}

/** Requests nobody answered in a week: marked expired so their buttons stop working. */
export async function expireTransfers(database: Db, now = new Date()): Promise<number> {
  const result = await database.characterTransfer.updateMany({ where: { status: "PENDING", expiresAt: { lte: now } }, data: { status: "EXPIRED", doneAt: now } });
  // A move that died half way left nothing changed (it is one transaction): its request is closed, not stuck.
  await database.characterTransfer.updateMany({ where: { status: "MOVING", expiresAt: { lte: now } }, data: { status: "FAILED", reason: "The move did not finish; nothing was changed.", doneAt: now } });
  return result.count;
}
