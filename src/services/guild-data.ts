import { z } from "zod";
import { markMemberChanged } from "./member-sync-events.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { AddonSnapshot } from "../integrations/addon.js";
import { characterKey, foreverNameMatches } from "../../companion/character-identity.mjs";
import { gameEditionOf } from "./game-edition.js";
import { keepsDate } from "./alt-rank.js";
import { findCharacter } from "./character-match.js";
import { clearGuildMembershipCache } from "./guild-participants.js";
import { characterIdFromGuid } from "./guild-armory-id.js";
import { adoptWowId, parseWowId, indexCharacters, addToIndex, resolveCharacter, refNameKey } from "./character-ref.js";

// What the game shows every member about the whole guild (8.5, docs/GUILD_DATA_INVENTORY.md):
// the roster (level, class, rank, last online), the guild event log and the MOTD/info text.
// Any paired member's upload brings it, so members who never install Guilded still reach the
// race board, last seen, roster gaps, statistics and the promotion panel.
//
// Rules:
//   * Latest wins, never double counted: a roster row is replaced only by a newer reading
//     (observedAt); an event is stored once (same kind, names and rank within 3 hours).
//   * Levels only go up; last seen only moves forward; nothing is dated in the future.
//   * Rank is applied only from an OFFICER's upload: rank drives Discord rank roles, and a
//     member's saved file could be edited. The roster table keeps every reading for display.
//   * Never links a character to a member and never deletes anything; "left the guild" is
//     concluded only from the newest COMPLETE roster (offline members shown), and a member's
//     upload cannot report a large shrink (shrinkLimit).

export const SAME_EVENT_MS = 3 * 3600 * 1000;
// 3 December 2026 audit: any paired member's "complete" roster could mark everyone else as left (rank roles and
// do-not-invite follow). A member's upload may only report a small number of departures: at most 5, or a fifth of the
// guild, counting those already applied in the last day so it cannot be done a few at a time. A larger shrink is
// refused (nobody is marked as left) and officers are told; an officer's own upload applies it.
export const SHRINK_ALWAYS_ALLOWED = 5;
export const SHRINK_SHARE = 0.2;
const SHRINK_WINDOW_MS = 24 * 3600 * 1000;
/** At least this many stored members before a roster can be judged as another guild's, and this share of known names to pass. */
export const FOREIGN_MIN_STORED = 20;
export const FOREIGN_MIN_KNOWN_SHARE = 0.5;
/** True when most of an uploaded roster's names are not members of the stored roster (another in-game guild's roster). */
export function isForeignRoster(uploadedKeys: readonly string[], stored: ReadonlyArray<{ nameKey: string; inGuild: boolean }>): boolean {
  const members = new Set(stored.filter((row) => row.inGuild).map((row) => row.nameKey));
  if (members.size < FOREIGN_MIN_STORED || uploadedKeys.length < 10) return false;
  const known = uploadedKeys.filter((key) => members.has(key)).length;
  return known / uploadedKeys.length < FOREIGN_MIN_KNOWN_SHARE;
}
export const shrinkLimit = (rosterSize: number) => Math.max(SHRINK_ALWAYS_ALLOWED, Math.ceil(rosterSize * SHRINK_SHARE));
const FUTURE_SLACK_MS = 10 * 60 * 1000;
const MAX_AGE_MS = 30 * 86_400_000;

const nameSchema = z.string().trim().min(1).max(80).refine((value) => !/[|\p{Cc}]/u.test(value));
const memberSchema = z.object({
  name: nameSchema,
  level: z.number().int().min(1).max(100).optional(),
  class: z.string().regex(/^[A-Z]{1,20}$/).optional(),
  rankName: z.string().trim().min(1).max(60).optional(),
  rankIndex: z.number().int().min(0).max(19).optional(),
  guid: z.string().regex(/^Player-[^-]*-[0-9A-Fa-f]+$/).max(40).optional(),
  // Low GUID part as hex ("id", stage B addons); the `guid` above gives the same number. Unreadable values are ignored.
  id: z.unknown().optional(),
  online: z.boolean().default(false),
  lastOnline: z.number().int().positive().optional()
});
const eventSchema = z.object({
  type: z.enum(["invite", "join", "promote", "demote", "remove", "quit"]),
  actor: nameSchema,
  target: nameSchema.optional(),
  rank: z.string().trim().min(1).max(60).optional(),
  at: z.number().int().positive()
});

export interface GuildDataResult { roster: number; skippedOlder: boolean; left: number; characters: number; unclaimed: number; events: number; duplicateEvents: number; text: boolean; ranksDated: number;
  /** Linked characters whose rank moved up in this officer roster (lower rank index): announced once in the officer log. */
  promotions: { name: string; rankName: string; memberId?: string | null }[]; leftEntries: { id: string; name: string }[];
  /** Departures a member's roster reported that were refused as too large a shrink (0: none). */
  shrinkRefused: number;
  /** Members of a roster read in another in-game guild (an alt's guild in the account-wide saved file): nothing of it was applied (0: none). */
  foreignRoster: number }

type Tx = Pick<Prisma.TransactionClient, "guildRosterEntry" | "guildEventEntry" | "guildText" | "character" | "unclaimedCharacter" | "characterRankSeen">;

const toDate = (epoch: number | undefined) => epoch === undefined ? undefined : new Date(epoch * 1000);
// Last seen / last online only move when the move means something: the addon sends "now minus age" for offline members,
// so almost every offline member would otherwise move by a different few seconds on every upload (one write each).
// Online members always move (readers treat "seen in the last 10 minutes" as online now); they all share one value, so they batch.
const ONLINE_MIN_MOVE_MS = 0;
const OFFLINE_MIN_MOVE_MS = 60 * 60_000;
const movedForward = (stored: Date | null | undefined, candidate: Date | undefined, minMs: number) =>
  candidate && (!stored || (candidate.getTime() > stored.getTime() && candidate.getTime() - stored.getTime() >= minMs)) ? candidate : undefined;
interface UnclaimedRow { id: string; name: string; wowId: bigint | null; nameKey: string; level: number | null; lastSeenAt: Date; guildRankName: string | null; guildRankAt: Date | null }
const sameTime = (a: Date | null | undefined, b: Date | null | undefined) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
const titleClass = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

/** Applies one upload's guild data inside the caller's transaction. */
export async function applyGuildData(tx: Tx, guildId: string, uploader: { memberId: string | null; officer: boolean },
  snapshot: Pick<AddonSnapshot, "guildRoster" | "guildEvents" | "guildInfo" | "gameEdition" | "interface">, now = new Date()): Promise<GuildDataResult> {
  const result: GuildDataResult = { roster: 0, skippedOlder: false, left: 0, characters: 0, unclaimed: 0, events: 0, duplicateEvents: 0, text: false, ranksDated: 0, promotions: [], leftEntries: [], shrinkRefused: 0, foreignRoster: 0 };
  const edition = gameEditionOf(snapshot);
  const fresh = (at: Date) => at.getTime() <= now.getTime() + FUTURE_SLACK_MS && now.getTime() - at.getTime() <= MAX_AGE_MS;
  const reportedById = uploader.memberId;

  // Roster: every member, with or without the addon.
  const roster = snapshot.guildRoster;
  const observedAt = roster ? new Date(roster.at * 1000) : null;
  rosterBlock: if (roster && observedAt && fresh(observedAt)) {
    const started = Date.now();
    // An unchanged roster must cost a handful of statements, not one per member (a 500-member guild held one
    // transaction for ~19 s on 12 Nov 2026): a row is written on its own only when something real changes; rows
    // that only move forward in time are batched by identical value.
    const stats = { rowUpdates: 0, batches: 0 };
    const rosterTouch = new Map<string, { ids: string[]; lastOnlineAt?: Date; reportedById: string | null }>();
    const characterSeen = new Map<number, string[]>();
    const unclaimedSeen = new Map<number, string[]>();
    let membershipChanged = false; // a name entered or re-entered the guild roster (or one left): the cached participant list is out of date
    let ranksRenamed = false; // an index now carries another name: the guild reordered or renamed ranks
    const characterRankTouch: string[] = [];
    const unclaimedRankTouch: string[] = [];
    const members = roster.members.flatMap((raw) => { const parsed = memberSchema.safeParse(raw); return parsed.success ? [parsed.data] : []; });
    const stored = await tx.guildRosterEntry.findMany({ where: { guildId, gameEdition: edition } });
    const newest = stored.reduce<Date | null>((max, row) => !max || row.observedAt > max ? row.observedAt : max, null);
    if (newest && observedAt <= newest) result.skippedOlder = true;
    const byKey = new Map(stored.map((row) => [row.nameKey, row]));
    // (5 Dec 2026) The addon keeps one roster per WoW account: a member who logs an alt in another guild uploads that guild's roster
    // here. It added 154 strangers to Quebec Gold's roster and set off the shrink guard twice. A roster in which most names are not
    // in this guild's stored roster is another guild's: nothing of it (roster, events, MOTD) is applied, whoever uploads it.
    if (isForeignRoster(members.map((member) => String(characterKey(member.name, "", edition))), stored)) {
      result.foreignRoster = members.length;
      console.info(`Guild roster skipped: ${members.length} members, mostly not in this guild's roster (another in-game guild).`);
      break rosterBlock;
    }
    const characters = await tx.character.findMany({ where: { member: { guildId }, gameEdition: edition },
      select: { id: true, wowId: true, memberId: true, name: true, realm: true, gameEdition: true, displayName: true, level: true, className: true, lastSeenAt: true, guildRankName: true, guildRankIndex: true, guildRankAt: true } });
    const unclaimed = await tx.unclaimedCharacter.findMany({ where: { guildId, gameEdition: edition }, select: { id: true, name: true, wowId: true, nameKey: true, level: true, lastSeenAt: true, guildRankName: true, guildRankAt: true } });
    const unclaimedByKey = new Map(unclaimed.map((row) => [row.nameKey, row]));
    const characterIndex = indexCharacters(characters);
    const unclaimedIndex = indexCharacters(unclaimed);
    const seenIds = new Set<bigint>();
    const seenKeys = new Set<string>();
    // Rank comes only from an officer's upload, decided per row: applied when the stored rank date is empty or older than
    // this roster's reading (whatever other uploads stored in between), never moving a rank date backwards.
    const officerRanks = uploader.officer;
    const rankFresh = (at: Date | null | undefined) => !at || at < observedAt;
    for (const member of members) {
      const key = String(characterKey(member.name, "", edition));
      seenKeys.add(key);
      const lastOnline = toDate(member.online ? Math.trunc(observedAt.getTime() / 1000) : member.lastOnline);
      const lastOnlineOk = lastOnline && lastOnline.getTime() <= now.getTime() + FUTURE_SLACK_MS ? lastOnline : undefined;
      const previous = byKey.get(key);
      // Exact id (character-ref.ts) for the bot's own characters and the unlinked list; an id repeated inside one roster is ignored after its first row.
      let wowId = parseWowId(member.id) ?? characterIdFromGuid(member.guid);
      if (wowId !== null && seenIds.has(wowId)) wowId = null;
      if (wowId !== null) seenIds.add(wowId);
      const minMove = member.online ? ONLINE_MIN_MOVE_MS : OFFLINE_MIN_MOVE_MS;
      if (!previous || !previous.inGuild) membershipChanged = true;
      if (!previous || previous.observedAt < observedAt) {
        const data = { name: member.name, level: member.level ?? previous?.level ?? null, className: member.class ?? previous?.className ?? null,
          rankName: member.rankName ?? previous?.rankName ?? null, rankIndex: member.rankIndex ?? previous?.rankIndex ?? null,
          // The Blizzard character id inside the uploaded player GUID: the only key the Armory sync matches on (guild-armory-id.ts).
          wowId: characterIdFromGuid(member.guid) ?? previous?.wowId ?? null,
          lastOnlineAt: movedForward(previous?.lastOnlineAt, lastOnlineOk, minMove) ?? previous?.lastOnlineAt ?? null, inGuild: true, observedAt, reportedById };
        if (previous && previous.inGuild && previous.name === data.name && previous.level === data.level && previous.className === data.className
          && previous.rankName === data.rankName && previous.rankIndex === data.rankIndex && previous.wowId === data.wowId) {
          // Only the reading time (and maybe last online) moved: batched, grouped by the identical new value.
          const moved = !sameTime(previous.lastOnlineAt, data.lastOnlineAt);
          const group = `${moved ? data.lastOnlineAt?.getTime() : "same"}|${reportedById}`;
          const batch = rosterTouch.get(group) ?? { ids: [], ...(moved && data.lastOnlineAt ? { lastOnlineAt: data.lastOnlineAt } : {}), reportedById };
          batch.ids.push(previous.id);
          rosterTouch.set(group, batch);
        } else {
          await tx.guildRosterEntry.upsert({ where: { guildId_gameEdition_nameKey: { guildId, gameEdition: edition, nameKey: key } },
            create: { guildId, gameEdition: edition, nameKey: key, ...data }, update: data });
          stats.rowUpdates++;
        }
        result.roster++;
      }
      // The same facts on the bot's own characters: level up only, last seen forward only.
      let character = findCharacter(characters, member.name, "", edition);
      let adoptCharacter = false;
      if (wowId !== null) {
        const found = resolveCharacter(characterIndex, { id: wowId, name: member.name });
        if (found.kind === "match") { character = found.row; adoptCharacter = found.adopt; }
        else if (character && (character.wowId ?? null) !== null) character = undefined;   // the loose name match belongs to another id
      } else if (character && (character.wowId ?? null) !== null && refNameKey(character.name) !== refNameKey(member.name)) character = undefined;
      if (character) {
        const update: Prisma.CharacterUpdateInput = {};
        if (adoptCharacter && wowId !== null && await adoptWowId(tx, "character", character.id, wowId)) { character.wowId = wowId; addToIndex(characterIndex, character); }
        if (member.level && member.level > (character.level ?? 0)) update.level = member.level;
        if (member.class && (!character.className || character.className === "UNKNOWN")) update.className = titleClass(member.class);
        const seen = movedForward(character.lastSeenAt, lastOnlineOk, minMove);
        let touchRank = false;
        if (officerRanks && member.rankName !== undefined && member.rankIndex !== undefined && rankFresh(character.guildRankAt)) {
          if (character.guildRankName && character.guildRankIndex === member.rankIndex && character.guildRankName !== member.rankName) ranksRenamed = true;
          if (character.guildRankName !== member.rankName || character.guildRankIndex !== member.rankIndex) {
            // Moved up (a lower index is a higher rank) from a known earlier rank: one officer-log line, sent by the caller.
            if (character.guildRankName && character.guildRankIndex != null && member.rankIndex < character.guildRankIndex && member.rankName !== character.guildRankName && !result.skippedOlder) {
              result.promotions.push({ name: character.displayName?.trim() || character.name, rankName: member.rankName, memberId: character.memberId });
            }
            update.guildRankName = member.rankName; update.guildRankIndex = member.rankIndex; update.guildRankAt = observedAt;
            markMemberChanged({ guildId, memberId: character.memberId, what: "rank" });
          } else touchRank = true;   // same rank confirmed again (rank roles read its age)
        }
        if (Object.keys(update).length) {
          if (seen) update.lastSeenAt = seen;
          if (touchRank) update.guildRankAt = observedAt;
          await tx.character.update({ where: { id: character.id }, data: update });
          stats.rowUpdates++;
          Object.assign(character, update);
          result.characters++;
        } else {
          if (seen) { characterSeen.set(seen.getTime(), [...(characterSeen.get(seen.getTime()) ?? []), character.id]); character.lastSeenAt = seen; result.characters++; }
          if (touchRank) { characterRankTouch.push(character.id); character.guildRankAt = observedAt; }
        }
        continue;
      }
      // Exact name first; else the single row still stored under the pre-8.5 first name (it takes
      // the roster's full name, so the race board and the unlinked list never show both).
      const loose = unclaimedByKey.has(key) ? undefined
        : foreverNameMatches([...unclaimedByKey.values()], member.name, (row: UnclaimedRow) => row.nameKey)[0] as UnclaimedRow | undefined;
      // Only when no other listed member shares that first name (else the old row could be theirs).
      const first = key.split(" ")[0]!;
      const sharesFirst = [...unclaimedByKey.keys()].some((other) => other !== key && other.startsWith(`${first} `));
      let existing = unclaimedByKey.get(key) ?? (loose && !loose.nameKey.includes(" ") && !sharesFirst ? loose : undefined);
      let adoptUnclaimed = false;
      let nameTaken = false;
      if (wowId !== null) {
        const found = resolveCharacter(unclaimedIndex, { id: wowId, name: member.name });
        if (found.kind === "match") { existing = found.row as typeof existing; adoptUnclaimed = found.adopt; }
        else { nameTaken = found.kind === "new" && !!found.nameTaken; if (existing && (existing.wowId ?? null) !== null) existing = undefined; }   // a legacy name match that carries another id is not this character
      } else if (existing && (existing.wowId ?? null) !== null && refNameKey(existing.name) !== refNameKey(member.name)) existing = undefined;
      const seen = movedForward(existing?.lastSeenAt, lastOnlineOk, minMove);
      if (existing) {
        const update: Prisma.UnclaimedCharacterUpdateInput = {};
        if (adoptUnclaimed && wowId !== null && existing.id && await adoptWowId(tx, "unclaimedCharacter", existing.id, wowId)) { existing.wowId = wowId; addToIndex(unclaimedIndex, existing); }
        if (existing.nameKey !== key && member.name.includes(" ")) {
          update.name = member.name; update.nameKey = key; update.legacyName = existing.nameKey;
          unclaimedByKey.delete(existing.nameKey); unclaimedByKey.set(key, existing); existing.nameKey = key;
        }
        if (member.level && member.level > (existing.level ?? 0)) update.level = member.level;
        let touchRank = false;
        if (officerRanks && member.rankName !== undefined && rankFresh(existing.guildRankAt)) {
          if (existing.guildRankName !== member.rankName) { update.guildRankName = member.rankName; update.guildRankAt = observedAt; }
          else touchRank = true;
        }
        if (Object.keys(update).length) {
          if (seen) update.lastSeenAt = seen;
          if (touchRank) update.guildRankAt = observedAt;
        }
        // A row this very upload just created has no id yet (a duplicate name in one roster): nothing to write on it.
        if (Object.keys(update).length && existing.id) { await tx.unclaimedCharacter.update({ where: { id: existing.id }, data: update }); stats.rowUpdates++; result.unclaimed++; }
        else {
          if (seen && existing.id) { unclaimedSeen.set(seen.getTime(), [...(unclaimedSeen.get(seen.getTime()) ?? []), existing.id]); existing.lastSeenAt = seen; result.unclaimed++; }
          if (touchRank && existing.id) { unclaimedRankTouch.push(existing.id); existing.guildRankAt = observedAt; }
        }
      } else if (member.class && !result.skippedOlder && !nameTaken) {
        // A guild member nobody linked yet: listed as unlinked (never linked to anyone here).
        // createMany + skipDuplicates is INSERT .. ON CONFLICT DO NOTHING: a parallel upload that created the row first
        // (P2002) neither errors nor aborts this transaction, and the row it made is kept.
        await tx.unclaimedCharacter.createMany({ skipDuplicates: true, data: [{ guildId, gameEdition: edition, nameKey: key, name: member.name, realm: "", ...(wowId !== null ? { wowId } : {}),
          className: titleClass(member.class), ...(member.level ? { level: member.level } : {}), lastSeenAt: lastOnlineOk ?? observedAt,
          ...(officerRanks && !result.skippedOlder && member.rankName !== undefined ? { guildRankName: member.rankName, guildRankAt: observedAt } : {}) }] });
        unclaimedByKey.set(key, { id: "", name: member.name, wowId, nameKey: key, level: member.level ?? null, lastSeenAt: lastOnlineOk ?? observedAt, guildRankName: null, guildRankAt: null });
        result.unclaimed++;
      }
    }
    // A reorder or rename of ranks looks like many promotions: announce nothing then, nor when more than 5 members move up at once.
    if (ranksRenamed || result.promotions.length > 5) result.promotions = [];
    // The batched statements: one per group, not one per member.
    for (const batch of rosterTouch.values()) {
      await tx.guildRosterEntry.updateMany({ where: { id: { in: batch.ids } }, data: { observedAt, reportedById: batch.reportedById, ...(batch.lastOnlineAt ? { lastOnlineAt: batch.lastOnlineAt } : {}) } });
      stats.batches++;
    }
    for (const [ms, ids] of characterSeen) { await tx.character.updateMany({ where: { id: { in: ids } }, data: { lastSeenAt: new Date(ms) } }); stats.batches++; }
    for (const [ms, ids] of unclaimedSeen) { await tx.unclaimedCharacter.updateMany({ where: { id: { in: ids } }, data: { lastSeenAt: new Date(ms) } }); stats.batches++; }
    if (characterRankTouch.length) {
      await tx.character.updateMany({ where: { id: { in: characterRankTouch }, OR: [{ guildRankAt: null }, { guildRankAt: { lt: observedAt } }] }, data: { guildRankAt: observedAt } });
      stats.batches++;
    }
    if (unclaimedRankTouch.length) {
      await tx.unclaimedCharacter.updateMany({ where: { id: { in: unclaimedRankTouch }, OR: [{ guildRankAt: null }, { guildRankAt: { lt: observedAt } }] }, data: { guildRankAt: observedAt } });
      stats.batches++;
    }
    // Only the newest complete roster may say someone left.
    if (roster.complete && !result.skippedOlder && seenKeys.size) {
      let goneRows = stored.filter((row) => row.inGuild && !seenKeys.has(row.nameKey));
      if (goneRows.length && !uploader.officer) {
        const recent = stored.filter((row) => !row.inGuild && observedAt.getTime() - row.observedAt.getTime() < SHRINK_WINDOW_MS).length;
        const size = stored.filter((row) => row.inGuild).length + recent;
        if (goneRows.length + recent > shrinkLimit(size)) { result.shrinkRefused = goneRows.length; goneRows = []; }
      }
      const gone = goneRows.map((row) => row.id);
      // The officer log asks "Add to do-not-invite?" about these (services/do-not-invite-flow.ts).
      result.leftEntries = goneRows.map((row) => ({ id: row.id, name: row.name }));
      if (gone.length) result.left = (await tx.guildRosterEntry.updateMany({ where: { id: { in: gone } }, data: { inGuild: false, observedAt } })).count;
    }
    // (17 Nov 2026) The participant list (guild-participants.ts) depends on WHO is on the roster, not on levels or last seen, so only a
    // real membership change forgets it. It was forgotten by every roster upload, and the next upload then re-read ~25,000 rows (2-3 s).
    if (membershipChanged || result.left > 0) clearGuildMembershipCache(guildId);
    // One journal line per roster (counts only, no names) so the next slowdown is visible.
    console.info(`Guild roster applied: ${members.length} members, ${result.roster} roster rows changed, ${result.characters} characters, ${result.unclaimed} unlinked, `
      + `${stats.rowUpdates} single-row writes, ${stats.batches} batched writes, ${result.skippedOlder ? "older than stored, " : ""}${Date.now() - started} ms.`);
  }

  // Event log: stored once whoever reads it.
  const events = snapshot.guildEvents.flatMap((raw) => { const parsed = eventSchema.safeParse(raw); return parsed.success ? [parsed.data] : []; })
    .map((event) => ({ ...event, when: new Date(event.at * 1000) })).filter((event) => event.when.getTime() <= now.getTime() + FUTURE_SLACK_MS);
  if (events.length && !result.foreignRoster) {
    const earliest = new Date(Math.min(...events.map((e) => e.when.getTime())) - SAME_EVENT_MS);
    const known = await tx.guildEventEntry.findMany({ where: { guildId, gameEdition: edition, at: { gte: earliest } } });
    const same = (a: { kind: string; actor: string; target: string | null; rank: string | null; at: Date }, b: typeof a) =>
      a.kind === b.kind && a.actor.toLowerCase() === b.actor.toLowerCase() && (a.target ?? "").toLowerCase() === (b.target ?? "").toLowerCase()
      && (a.rank ?? "") === (b.rank ?? "") && Math.abs(a.at.getTime() - b.at.getTime()) <= SAME_EVENT_MS;
    for (const event of events) {
      const row = { kind: event.type, actor: event.actor, target: event.target ?? null, rank: event.rank ?? null, at: event.when };
      if (known.some((stored) => same(stored, row))) { result.duplicateEvents++; continue; }
      await tx.guildEventEntry.create({ data: { guildId, gameEdition: edition, ...row, reportedById } });
      known.push({ ...row, id: "", guildId, gameEdition: edition, reportedById, createdAt: now });
      result.events++;
    }
  }
  result.ranksDated = await dateRanksFromLog(tx, guildId, edition);

  // MOTD and info text: the newest reading wins.
  const text = snapshot.guildInfo;
  if (text && !result.foreignRoster && (text.motd !== undefined || text.info !== undefined)) {
    const at = new Date(text.at * 1000);
    const current = await tx.guildText.findUnique({ where: { guildId } });
    if (fresh(at) && (!current || current.observedAt < at)) {
      // A reading that lacks one field (blocked or not loaded yet) keeps the stored value; only an explicit empty string clears it.
      const data = { motd: text.motd !== undefined ? text.motd || null : current?.motd ?? null, info: text.info !== undefined ? text.info || null : current?.info ?? null, observedAt: at, reportedById };
      await tx.guildText.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
      result.text = true;
    }
  }
  return result;
}

/**
 * The promotion panel's "in this rank since" (CharacterRankSeen) from the game's own log: the
 * latest promotion or demotion to a character's current rank, else their join for a character
 * never promoted. Only moves the date earlier than what was observed, never changes a rank.
 */
export async function dateRanksFromLog(tx: Pick<Tx, "guildEventEntry" | "character" | "characterRankSeen">, guildId: string, edition: string): Promise<number> {
  const characters = await tx.character.findMany({ where: { member: { guildId }, gameEdition: edition, guildRankName: { not: null } },
    select: { id: true, name: true, guildRankName: true, rankSeen: { select: { rankName: true, since: true } } } });
  if (!characters.length) return 0;
  const events = await tx.guildEventEntry.findMany({ where: { guildId, gameEdition: edition, kind: { in: ["promote", "demote", "join"] } }, orderBy: { at: "desc" } });
  let dated = 0;
  for (const character of characters) {
    const name = character.name.toLowerCase();
    const moves = events.filter((e) => (e.kind === "promote" || e.kind === "demote") && (e.target ?? "").toLowerCase() === name);
    const match = moves.find((e) => e.rank === character.guildRankName)
      ?? (moves.length ? undefined : events.find((e) => e.kind === "join" && e.actor.toLowerCase() === name));
    if (!match) continue;
    const seen = character.rankSeen;
    if (seen && seen.rankName === character.guildRankName && seen.since <= match.at) continue;
    // A new member moved up out of the Alt rank keeps the Alt rank's date: their days count from joining (keepsDate, 2 Dec 2026).
    const since = seen && keepsDate(seen.rankName, character.guildRankName) && seen.since < match.at ? seen.since : match.at;
    await tx.characterRankSeen.upsert({ where: { characterId: character.id },
      create: { characterId: character.id, rankName: character.guildRankName!, since },
      update: { rankName: character.guildRankName!, since } });
    dated++;
  }
  return dated;
}

export interface RosterFreshness {
  /** When the newest stored roster reading was taken in game. */
  at: Date;
  /** Display name of the member whose upload brought it (null: unknown or since left). */
  by: string | null;
  /** Characters that reading lists in the guild. */
  members: number;
}

/**
 * How fresh the stored guild roster is and whose upload last refreshed it (/setup status, 9.1,
 * docs/JEEVES_COMPARISON.md idea 3). Null when no upload ever brought a roster.
 */
export async function rosterFreshness(database: { guildRosterEntry: Pick<Prisma.TransactionClient["guildRosterEntry"], "findFirst" | "count">; member: Pick<Prisma.TransactionClient["member"], "findUnique"> },
  guildId: string, edition = "forever"): Promise<RosterFreshness | null> {
  const newest = await database.guildRosterEntry.findFirst({ where: { guildId, gameEdition: edition }, orderBy: [{ observedAt: "desc" }, { inGuild: "desc" }], select: { observedAt: true, reportedById: true } });
  if (!newest) return null;
  const [members, reporter] = await Promise.all([
    database.guildRosterEntry.count({ where: { guildId, gameEdition: edition, inGuild: true } }),
    newest.reportedById ? database.member.findUnique({ where: { id: newest.reportedById }, select: { displayName: true } }) : null
  ]);
  return { at: newest.observedAt, by: reporter?.displayName ?? null, members };
}
