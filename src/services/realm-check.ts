import { displayCharacterName } from "./character-display.js";
import { MemberAnswerError } from "./member-answer.js";
// A raid core, and a raid, is played on one realm. A character from another realm is refused
// at signup instead of every signup line showing its realm.

const normalized = (realm: string) => realm.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

// WoW Forever plays on mega-servers: every US PvP realm plays together (owner, 13 Dec 2026), and since the 1.60.1 hotfix
// the game gives addons no realm at all. So every Forever spelling ("CAMWOW US2 Realm 4 PvP", "CAMWOWUS2Realm2PvP",
// "WoW Forever", "forever", "Classic Beta PvP", an empty realm) is one realm. Other names (old rows of removed editions) stay apart.
const FOREVER_REALM = /camwow|forever|classicbeta/;
const realmGroup = (realm: string) => {
  const key = normalized(realm);
  return !key || FOREVER_REALM.test(key) ? "forever" : key;
};

export const sameRealm = (a: string, b: string) => realmGroup(a) === realmGroup(b);

// The realm a core or raid is on: the one an officer set, else the one every character already
// in it shares. Null when nothing says so yet (the first character decides).
export function requiredRealm(explicit: string | null | undefined, present: (string | null | undefined)[]): string | null {
  if (explicit?.trim()) return explicit.trim();
  const realms = present.filter((realm): realm is string => !!realm?.trim());
  const first = realms[0];
  return first && realms.every(realm => sameRealm(realm, first)) ? first : null;
}

// A member answer: the button reply shows it as is (a plain Error over 200 characters, as this bilingual line is,
// became "Could not update your signup.", 13 Dec 2026).
export function assertRealm(character: { name: string; realm: string }, required: string | null, where: string): void {
  if (!required || sameRealm(character.realm, required)) return;
  throw new MemberAnswerError(`${displayCharacterName(character)} est sur le royaume ${character.realm}, mais ${where} est sur ${required}. Choisis un personnage de ${required}. / ${displayCharacterName(character)} is on ${character.realm}, but ${where} is on ${required}. Pick a character on ${required}.`);
}
