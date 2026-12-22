import { displayCharacterName } from "./character-display.js";
import { MemberAnswerError } from "./member-answer.js";
// A raid core, and a raid, is played on one realm. A character from another realm is refused
// at signup instead of every signup line showing its realm.

const normalized = (realm: string) => realm.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

// WoW Forever has no realms to pick: a character is made on a ruleset (Normal, PvP, RP, RP-PvP) of a region (Americas and
// Oceania, Europe, Korea, Taiwan), and the "CAMWOW US2 Realm 4 PvP" names are shards of one mega-server per ruleset: every
// US PvP shard plays together (owner, 13 Dec 2026). Players group, raid and join guilds only within their ruleset.
// Since the 1.60.1 hotfix (20 Nov 2026) the game gives addons an empty realm, so most saved realms say nothing about the
// ruleset ("WoW Forever", "forever", "Classic Beta PvP", ""): those fit any realm. Two Forever realms differ only when
// both name a known region and ruleset and those differ. Other names (old rows of removed editions) compare as written.
const FOREVER_REALM = /camwow|forever|classicbeta/;
const FOREVER_REGION: [RegExp, string][] = [[/camwow(us|au|sa|br|la)/, "americas"], [/camwoweu/, "eu"], [/camwowkr/, "kr"], [/camwowtw/, "tw"]];
type RealmGroup = { key: string } | null; // null: a Forever realm that says nothing about its ruleset

function realmGroup(realm: string): RealmGroup {
  const key = normalized(realm);
  if (!key) return null;
  if (!FOREVER_REALM.test(key)) return { key };
  const region = FOREVER_REGION.find(([pattern]) => pattern.test(key))?.[1];
  const ruleset = /rppvp$/.test(key) ? "rppvp" : /rp$/.test(key) ? "rp" : /pvp$/.test(key) ? "pvp" : /(pve|normal)$/.test(key) ? "normal" : null;
  return region && ruleset ? { key: `forever:${region}:${ruleset}` } : null;
}

/**
 * (Finder stage 1) The region and ruleset a Forever realm name says, each null when it does not say ("WoW Forever", ""). A realm
 * of a removed edition says nothing either. The finder adds the ruleset a member gave for a character (Character.ruleset).
 */
export function foreverRealmParts(realm: string | null | undefined): { region: string | null; ruleset: string | null } {
  const key = normalized(realm ?? "");
  if (!key || !FOREVER_REALM.test(key)) return { region: null, ruleset: null };
  const region = FOREVER_REGION.find(([pattern]) => pattern.test(key))?.[1] ?? null;
  const ruleset = /rppvp$/.test(key) ? "rppvp" : /rp$/.test(key) ? "rp" : /pvp$/.test(key) ? "pvp" : /(pve|normal)$/.test(key) ? "normal" : null;
  return { region, ruleset };
}

export const sameRealm = (a: string, b: string) => {
  const left = realmGroup(a);
  const right = realmGroup(b);
  return !left || !right || left.key === right.key;
};

// The realm a core or raid is on: the one an officer set, else the one every character already
// in it shares (a realm that names its ruleset first). Null when nothing says so yet (the first character decides).
export function requiredRealm(explicit: string | null | undefined, present: (string | null | undefined)[]): string | null {
  if (explicit?.trim()) return explicit.trim();
  const realms = present.filter((realm): realm is string => !!realm?.trim());
  const first = realms.find(realm => realmGroup(realm)) ?? realms[0];
  return first && realms.every(realm => sameRealm(realm, first)) ? first : null;
}

// A member answer: the button reply shows it as is (a plain Error over 200 characters, as this bilingual line is,
// became "Could not update your signup.", 13 Dec 2026).
export function assertRealm(character: { name: string; realm: string }, required: string | null, where: string): void {
  if (!required || sameRealm(character.realm, required)) return;
  throw new MemberAnswerError(`${displayCharacterName(character)} est sur le royaume ${character.realm}, mais ${where} est sur ${required}. Choisis un personnage de ${required}. / ${displayCharacterName(character)} is on ${character.realm}, but ${where} is on ${required}. Pick a character on ${required}.`);
}
