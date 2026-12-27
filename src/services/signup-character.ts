import type { PrismaClient } from "../generated/prisma/client.js";
import { characterReference, realmKey } from "../../companion/character-identity.mjs";
import { MemberAnswerError } from "./member-answer.js";
import { sameRealm } from "./realm-check.js";
import { displayCharacterName } from "./character-display.js";
import { effectiveMain } from "./character-main.js";

type Db = Pick<PrismaClient, "character">;
// Thrown from services that do not know the guild's language, so it carries both.
const REQUIRED_EN = "Pick one of your linked characters for this signup: add one with /character add or link one with /character link.";
const REQUIRED_FR = "Choisis ton personnage pour cette inscription. Ajoute-le avec /character add ou associe-le avec /character link.";
export const CHARACTER_REQUIRED = `${REQUIRED_EN} / ${REQUIRED_FR}`;
const CHARACTER_AMBIGUOUS = `${REQUIRED_EN} Name the character and its realm. / ${REQUIRED_FR} Précise le personnage et son royaume.`;

type Owned = { id: string; name: string; displayName?: string | null; realm: string; isMain?: boolean | null; level?: number | null; mainChosenAt?: Date | null };
/** Why a pick found no character: the member has none, what was asked for is not theirs, or several of theirs fit. */
export type CharacterNeededReason = "none" | "unmatched" | "ambiguous";
/**
 * The refusal of ownedSignupCharacter. Its message is worded for a member signing themselves up; a command where an officer
 * picks someone else catches it and names that player instead (commands/core-link-character.ts, officerCharacterText).
 */
export class CharacterNeededError extends MemberAnswerError {
  constructor(message: string, readonly reason: CharacterNeededReason) { super(message); }
}

/** The same refusal for an officer who changed someone else's spot, where no button can be offered (the companion, an application). */
export function officerCharacterText(player: string, reason: CharacterNeededReason): string {
  return reason === "none"
    ? `${player} has no linked character yet. Link one with /officer character link, then try again. / ${player} n'a pas encore de personnage lié. Lie-le avec /officer character link, puis réessaie.`
    : `Pick one of ${player}'s own linked characters, or link the right one with /officer character link. / Choisis un des personnages liés de ${player}, ou lie le bon avec /officer character link.`;
}

const listOf = (characters: Owned[]) => characters.slice(0, 10).map(character => `${displayCharacterName(character)} (${character.realm})`).join(", ");

// When an officer picks for someone else (/core add), several matches are narrowed instead of
// refused: the core's realm first, then the member's main: the one they picked, else their highest level
// (owner, 21 Dec 2026: a level 11 alt must not take a level 55 main's roster spot). Signups by the member still ask.
export type SignupCharacterPreference = { realm?: string | null };
function narrow<T extends Owned>(matches: T[], prefer: SignupCharacterPreference): T[] {
  let list = matches;
  const realm = prefer.realm?.trim();
  if (realm) {
    const onRealm = list.filter(character => sameRealm(character.realm, realm));
    if (onRealm.length) list = onRealm;
  }
  if (list.length > 1) {
    const main = effectiveMain(list);
    if (main) list = [main];
  }
  return list;
}

// Resolve an owned identity, not an account's global main or another core's roster choice.
export async function ownedSignupCharacter(database: Db, guildId: string, memberId: string, value?: string | null, prefer?: SignupCharacterPreference) {
  const characters = await database.character.findMany({ where: { memberId, member: { guildId } }, orderBy: [{ name: "asc" }, { realm: "asc" }] });
  const query = value?.trim().toLowerCase();
  const ref = characterReference(value ?? "", "", "retail");
  const matches = query ? characters.filter(character => character.id.toLowerCase() === query
    || character.name.toLowerCase() === query || character.displayName?.toLowerCase() === query
    || ref.realm && character.name.toLowerCase() === ref.character.toLowerCase() && realmKey(character.realm) === ref.realm) : characters;
  const picked = prefer && matches.length > 1 ? narrow(matches, prefer) : matches;
  if (picked.length > 1) throw new CharacterNeededError(`${CHARACTER_AMBIGUOUS} (${listOf(picked)})`, "ambiguous");
  if (picked.length !== 1) throw new CharacterNeededError(CHARACTER_REQUIRED, characters.length ? "unmatched" : "none");
  return picked[0]!;
}
