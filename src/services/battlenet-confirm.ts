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
// If Blizzard gives only a first name, it matches when exactly one of the person's characters has that first name
// (or that pre-8.5 legacy name); two or more is ambiguous and nothing is confirmed for it.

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
    const single = fold(character.name);
    const candidates = owned.filter((row) => firstName(row.name) === single || (row.legacyName && fold(row.legacyName) === single));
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

/** Confirms the person's own linked characters that Blizzard listed. Never throws for a person with no members. */
export async function confirmBattleNetCharacters(database: ConfirmDatabase, accountId: string, listed: readonly ListedCharacter[], now: Date): Promise<BattleNetConfirmResult> {
  const result: BattleNetConfirmResult = { listed: listed.length, matched: 0, confirmed: 0 };
  if (!listed.length) return result;
  const account = await database.webAccount.findUnique({ where: { id: accountId }, select: { discordUserId: true } });
  if (!account) return result;
  const members = await database.member.findMany({ where: { discordUserId: account.discordUserId }, select: { id: true, guildId: true } });
  if (!members.length) return result;
  const owned = await database.character.findMany({
    where: { memberId: { in: members.map((member) => member.id) }, gameEdition: "forever" },
    select: { id: true, memberId: true, guildId: true, name: true, realm: true, legacyName: true, linkEvidence: true, confirmedAt: true },
    take: 2_000
  });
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
