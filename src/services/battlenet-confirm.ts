import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { evidenceOf, evidenceRank } from "./character-move.js";

// Battle.net auto-confirm (docs/LINKED_SIGN_INS.md, "Characters from Battle.net").
//
// After a Battle.net sign-in, linked-signins.ts reads the member's own WoW Forever characters from Blizzard
// (/profile/user/wow?namespace=profile-forever-us, the account's OAuth token). Blizzard only lists characters on
// that Battle.net account, so a listed character that the same person already has linked in a server is theirs:
// the link is raised to the "battlenet" proof and shows as confirmed.
//
// Safe by design:
//   * Only characters already linked to this person (any of their members, one per server) are touched. Nothing is
//     linked, moved or taken from another member here; a listed character held by someone else is only counted.
//   * Proof only goes up. An officer's link (or an officer's addon hearing the code) stays as it is.
//   * When Blizzard lists nothing (the profile answers 404, or the Forever list is empty), nothing changes and the
//     manual ways to confirm a character (the roster, an officer, the game link) work exactly as before.
//
// Name matching: Forever characters have no realm in Guilded (characterKey ignores it), so the full name decides.
// (17 Dec 2026 review) A first name alone never confirms a full-name character: on Forever only "First Last" is unique, so a
// listed "Walter" says nothing about which Walter. When Blizzard sends a first name with a realm, "name realm" is tried as the
// full name (the game writes Forever names in its name-realm form, the surname in the realm slot). Otherwise a first name only
// matches a row stored under that first name alone (pre-8.5), and only when exactly one does.

export interface ListedCharacter { name: string; realm: string }
export interface OwnedCharacter {
  id: string;
  memberId: string;
  name: string;
  realm: string;
  legacyName?: string | null;
  linkEvidence?: string | null;
  confirmedAt?: Date | null;
}

const fold = (value: string) => value.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
const firstName = (value: string) => fold(value).split(" ")[0] ?? "";

/** Pure: the ids of the person's own characters that a Battle.net list names (each owned row at most once). */
export function matchBattleNetCharacters(listed: readonly ListedCharacter[], owned: readonly OwnedCharacter[]): string[] {
  const byKey = new Map<string, OwnedCharacter[]>();
  for (const row of owned) {
    const key = characterKey(row.name, "", "forever");
    byKey.set(key, [...(byKey.get(key) ?? []), row]);
  }
  const matched = new Set<string>();
  for (const character of listed) {
    if (!character.name.trim()) continue;
    const exact = byKey.get(characterKey(character.name, "", "forever")) ?? [];
    if (exact.length) { for (const row of exact) matched.add(row.id); continue; }
    if (fold(character.name).includes(" ")) continue;
    // "Walter" on realm "Sobchak": the game's name-realm form of "Walter Sobchak". (18 Dec 2026) Blizzard's first real
    // Forever list (Kevin's account) sent one name on eleven realms, so the other order ("Sobchak" on realm "Walter") is
    // tried too. Only this person's own linked rows can match, so a wrong order can never confirm anyone else's character.
    const realm = character.realm.trim();
    const joined = realm ? [
      ...(byKey.get(characterKey(`${character.name.trim()} ${realm}`, "", "forever")) ?? []),
      ...(byKey.get(characterKey(`${realm} ${character.name.trim()}`, "", "forever")) ?? [])
    ] : [];
    if (joined.length) { for (const row of joined) matched.add(row.id); continue; }
    const single = fold(character.name);
    const candidates = owned.filter((row) => !fold(row.name).includes(" ") && firstName(row.name) === single);
    // The same name can be linked in several servers (one row per server): those all count as one character.
    const distinct = new Set(candidates.map((row) => characterKey(row.name, "", "forever")));
    if (distinct.size === 1) for (const row of candidates) matched.add(row.id);
  }
  return [...matched];
}

/** Whether a row's proof is weaker than Battle.net's (so it is raised). */
export function needsBattleNetProof(row: Pick<OwnedCharacter, "linkEvidence" | "confirmedAt">, claimStatus?: string | null): boolean {
  return evidenceRank(evidenceOf(row, claimStatus)) < evidenceRank("battlenet");
}

export interface BattleNetConfirmResult {
  /** Listed by Blizzard. */
  listed: number;
  /** Already linked to this person (matched by name). */
  matched: number;
  /** Raised to the Battle.net proof on this sign-in. */
  confirmed: number;
}

type ConfirmDatabase = Pick<PrismaClient, "webAccount" | "member" | "character" | "characterVerifyClaim">;
type OwnedDatabase = Pick<PrismaClient, "webAccount" | "member" | "character">;

/** The person's own linked WoW Forever characters, across every server they are a member of. */
export async function ownedForeverCharacters(database: OwnedDatabase, accountId: string): Promise<OwnedCharacter[]> {
  const account = await database.webAccount.findUnique({ where: { id: accountId }, select: { discordUserId: true } });
  if (!account) return [];
  const members = await database.member.findMany({ where: { discordUserId: account.discordUserId }, select: { id: true } });
  if (!members.length) return [];
  return database.character.findMany({
    where: { memberId: { in: members.map((member) => member.id) }, gameEdition: "forever" },
    select: { id: true, memberId: true, name: true, realm: true, legacyName: true, linkEvidence: true, confirmedAt: true },
    take: 2_000
  });
}

export type ListedStatus = "confirmed" | "linked" | "not-linked";

/** Pure: for each listed character, whether it is linked in a server, and confirmed there (shown on /me/accounts). */
export function listedStatuses(listed: readonly ListedCharacter[], owned: readonly OwnedCharacter[]): ListedStatus[] {
  return listed.map((character) => {
    const ids = new Set(matchBattleNetCharacters([character], owned));
    const rows = owned.filter((row) => ids.has(row.id));
    if (!rows.length) return "not-linked";
    return rows.some((row) => evidenceRank(evidenceOf(row)) >= evidenceRank("battlenet")) ? "confirmed" : "linked";
  });
}

/** Confirms the person's own linked characters that Blizzard listed. Never throws for a person with no members. */
export async function confirmBattleNetCharacters(database: ConfirmDatabase, accountId: string, listed: readonly ListedCharacter[], now: Date): Promise<BattleNetConfirmResult> {
  const result: BattleNetConfirmResult = { listed: listed.length, matched: 0, confirmed: 0 };
  if (!listed.length) return result;
  const owned = await ownedForeverCharacters(database, accountId);
  if (!owned.length) return result;
  const ids = new Set(matchBattleNetCharacters(listed, owned));
  const matched = owned.filter((row) => ids.has(row.id));
  result.matched = matched.length;
  if (!matched.length) return result;
  // A LINKED verify claim on an old row (from before linkEvidence existed) is an officer's proof: keep it.
  const claims = await database.characterVerifyClaim.findMany({
    where: { memberId: { in: [...new Set(matched.map((row) => row.memberId))] }, status: "LINKED" },
    select: { memberId: true, nameKey: true, status: true }
  });
  const claimOf = new Map(claims.map((claim) => [`${claim.memberId}\n${claim.nameKey}`, claim.status]));
  const raise = matched.filter((row) => needsBattleNetProof(row, claimOf.get(`${row.memberId}\n${characterKey(row.name, row.realm, "forever")}`) ?? null));
  for (const row of raise) {
    await database.character.update({ where: { id: row.id }, data: { linkEvidence: "battlenet", confirmedAt: row.confirmedAt ?? now } });
  }
  result.confirmed = raise.length;
  return result;
}
