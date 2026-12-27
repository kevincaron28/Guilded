import type { Character, PrismaClient, UnclaimedCharacter } from "../generated/prisma/client.js";
import { characterReference, realmKey } from "../../companion/character-identity.mjs";
import { linkUnclaimed } from "./character-autolink.js";
import { DETACHED } from "./character-move.js";
import { foldKey } from "./invite-queue.js";

// An officer links a character for a player from where they needed it (commands/core-link-character.ts, "Link a character"
// under /core add). The same link as /officer character link (linkUnclaimed, confirmed by an officer), found by a typed
// name. A character another member holds is only reported, never moved: that stays with /officer character move.

type Named = { name: string; displayName?: string | null; realm: string; gameEdition?: string | null };
type Holder = Character & { member: { displayName: string } };

export type TypedCharacter =
  /** Already this player's. */
  | { kind: "own"; character: Character }
  /** Another member holds it. */
  | { kind: "other"; character: Holder }
  /** Exactly this reported, unlinked character. */
  | { kind: "exact"; row: UnclaimedCharacter }
  /** Reported, unlinked characters whose name contains what was typed: the officer picks. */
  | { kind: "choose"; rows: UnclaimedCharacter[] }
  /** Unlinked from someone before, history kept: only /officer character move brings it back. */
  | { kind: "unlinked"; character: Character }
  /** Nobody's addon or companion reported it. */
  | { kind: "unknown" };

const edition = (row: Named) => row.gameEdition ?? "forever";

/** The typed text is this character's full name (accents and case ignored), or its Name-Realm. */
export function isNamed(row: Named, typed: string): boolean {
  const wanted = foldKey(typed);
  if (!wanted) return false;
  if (foldKey(row.name) === wanted || (row.displayName ? foldKey(row.displayName) === wanted : false)) return true;
  const ref = characterReference(typed.trim(), "", "retail");
  return Boolean(ref.realm) && foldKey(row.name) === foldKey(ref.character) && realmKey(row.realm) === ref.realm;
}

/** WoW Forever has one character per name; elsewhere the realm is part of the name (claimCharacter's rule). */
const sameCharacter = (held: Named, row: Named) => edition(held) === edition(row)
  && (isNamed(held, row.name) || (row.displayName ? isNamed(held, row.displayName) : false))
  && (edition(row) === "forever" || realmKey(held.realm) === realmKey(row.realm));

async function heldLike(database: PrismaClient, guildId: string, typed: string): Promise<Holder[]> {
  const first = characterReference(typed.trim(), "", "retail").character.split(/\s+/)[0] ?? "";
  if (!first) return [];
  return database.character.findMany({
    where: { member: { guildId }, OR: [{ name: { startsWith: first, mode: "insensitive" } }, { displayName: { startsWith: first, mode: "insensitive" } }] },
    include: { member: { select: { displayName: true } } }, take: 200
  }) as Promise<Holder[]>;
}

export async function findTypedCharacter(database: PrismaClient, guildId: string, memberId: string, typed: string): Promise<TypedCharacter> {
  const wanted = foldKey(typed);
  if (!wanted) return { kind: "unknown" };
  const held = (await heldLike(database, guildId, typed)).filter((row) => isNamed(row, typed));
  const own = held.find((row) => row.memberId === memberId);
  if (own) return { kind: "own", character: own };
  const reported = await database.unclaimedCharacter.findMany({ where: { guildId }, orderBy: { name: "asc" }, take: 5_000 });
  const free = reported.filter((row) => !held.some((other) => sameCharacter(other, row)));
  const exact = free.filter((row) => isNamed(row, typed));
  // An old first-name row beside the full name ("Chad" shown as "Chad Ho", and "Chad Ho") is one character: its own name wins.
  const byName = exact.filter((row) => foldKey(row.name) === wanted);
  const sure = byName.length ? byName : exact;
  const like = free.filter((row) => foldKey(row.name).includes(wanted) || foldKey(row.displayName ?? "").includes(wanted));
  // A bare first name that also starts longer names is a question, not an answer: players reuse first names.
  if (sure.length === 1 && (wanted.includes(" ") || like.length <= 1)) return { kind: "exact", row: sure[0]! };
  if (sure.length) return { kind: "choose", rows: [...new Map([...sure, ...like].map((row) => [row.id, row])).values()] };
  if (held[0]) return { kind: "other", character: held[0] };
  if (like.length) return { kind: "choose", rows: like };
  const unlinked = (await database.character.findMany({ where: { guildId, ...DETACHED } })).find((row) => row.detachedAt && isNamed(row, typed));
  return unlinked ? { kind: "unlinked", character: unlinked } : { kind: "unknown" };
}

export type OfficerLink = { kind: "linked"; character: Character } | { kind: "other"; character: Holder } | { kind: "gone" };

const isUniqueViolation = (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

/** Links one reported character to the player on an officer's word. Read again first: someone may have linked it meanwhile. */
export async function linkForPlayer(database: PrismaClient, guildId: string, memberId: string, unclaimedId: string): Promise<OfficerLink> {
  const row = await database.unclaimedCharacter.findFirst({ where: { id: unclaimedId, guildId } });
  if (!row) return { kind: "gone" };
  const holder = async () => (await heldLike(database, guildId, row.name)).find((held) => sameCharacter(held, row));
  const taken = await holder();
  if (taken) return taken.memberId === memberId ? { kind: "linked", character: taken } : { kind: "other", character: taken };
  try {
    await linkUnclaimed(database, memberId, row, { confirmed: true });
  } catch (error) {
    // Two presses at the same moment: the database keeps one owner per character.
    if (!isUniqueViolation(error)) throw error;
  }
  const now = await holder();
  if (!now) return { kind: "gone" };
  return now.memberId === memberId ? { kind: "linked", character: now } : { kind: "other", character: now };
}
