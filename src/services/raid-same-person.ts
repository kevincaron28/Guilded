import type { PrismaClient } from "../generated/prisma/client.js";

// (14 Dec 2026, owner: "add to officer controls the same person option ... also keep it as automatic") An officer marks an
// in-game calendar answer of a character linked to nobody ("Frank Shifter 🎮") as a Discord member ("Frank"). Raid posts, the
// phone roster and the addon then show that player once when they also signed up on Discord. Remembered for later raids of the
// server; it is not a character link (no stats, profile or proof), so players who don't want to link keep their choice.
// The automatic rule (Discord name = character's first name, calendar-sync.ts withoutNamedDoubles) still applies on its own.

// (1 Jan 2027) A character linked to a member is proven theirs already, so its in-game answer counts as that member's here too: the
// stored answers still name it as "linked to nobody" until the next calendar read, and the player showed twice until then.

type Db = Pick<PrismaClient, "raidSamePerson" | "character">;

export const samePersonKey = (name: string) => name.normalize("NFC").trim().toLowerCase().slice(0, 40);

/**
 * Member id to the in-game names that are theirs: the ones an officer marked and, for `gameNames` (the in-game answers about to be
 * shown), the characters linked to them by now. A name two members hold is nobody's. Empty when the tables can't be read.
 */
export async function samePeopleOf(database: Partial<Db>, guildId: string, gameNames: readonly string[] = []): Promise<Map<string, Set<string>>> {
  const rows = await Promise.resolve().then(() => database.raidSamePerson?.findMany({ where: { guildId }, select: { memberId: true, gameKey: true }, take: 2000 }) ?? [])
    .catch(() => []);
  const byMember = new Map<string, Set<string>>();
  for (const row of rows) byMember.set(row.memberId, (byMember.get(row.memberId) ?? new Set()).add(row.gameKey));
  for (const [key, memberId] of await linkedOwners(database, guildId, gameNames)) byMember.set(memberId, (byMember.get(memberId) ?? new Set()).add(key));
  return byMember;
}

// The one member each of these full in-game names is linked to.
async function linkedOwners(database: Partial<Db>, guildId: string, gameNames: readonly string[]): Promise<Map<string, string>> {
  const wanted = new Set(gameNames.map(samePersonKey).filter(Boolean));
  const names = [...wanted].slice(0, 200);
  const rows = names.length ? await Promise.resolve().then(() => database.character?.findMany({
    where: { member: { guildId }, OR: names.flatMap(name => [{ name: { equals: name, mode: "insensitive" as const } }, { displayName: { equals: name, mode: "insensitive" as const } }]) },
    select: { name: true, displayName: true, memberId: true }, take: 500
  }) ?? []).catch(() => []) : [];
  const owners = new Map<string, Set<string>>();
  for (const row of rows) for (const name of [row.name, row.displayName]) {
    const key = samePersonKey(name ?? "");
    if (wanted.has(key)) owners.set(key, (owners.get(key) ?? new Set()).add(row.memberId));
  }
  return new Map([...owners].filter(([, members]) => members.size === 1).map(([key, members]) => [key, [...members][0]!]));
}

/** The in-game names to leave out of one raid: those marked as a member who has a sign-up (not "can't come") on it. */
export function sameNamesFor(marks: ReadonlyMap<string, ReadonlySet<string>>, signups: readonly { memberId: string; status?: string | null }[] | null | undefined): Set<string> {
  const names = new Set<string>();
  for (const signup of signups ?? []) {
    if (signup.status === "CANCELLED") continue;
    for (const key of marks.get(signup.memberId) ?? []) names.add(key);
  }
  return names;
}
