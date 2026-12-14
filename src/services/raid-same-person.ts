import type { PrismaClient } from "../generated/prisma/client.js";

// (14 Dec 2026, owner: "add to officer controls the same person option ... also keep it as automatic") An officer marks an
// in-game calendar answer of a character linked to nobody ("Frank Shifter 🎮") as a Discord member ("Frank"). Raid posts, the
// phone roster and the addon then show that player once when they also signed up on Discord. Remembered for later raids of the
// server; it is not a character link (no stats, profile or proof), so players who don't want to link keep their choice.
// The automatic rule (Discord name = character's first name, calendar-sync.ts withoutNamedDoubles) still applies on its own.

type Db = Pick<PrismaClient, "raidSamePerson">;

export const samePersonKey = (name: string) => name.normalize("NFC").trim().toLowerCase().slice(0, 40);

/** Every mark of a server: member id to the in-game names an officer said are theirs. Empty when the table can't be read. */
export async function samePeopleOf(database: Partial<Db>, guildId: string): Promise<Map<string, Set<string>>> {
  const rows = await Promise.resolve().then(() => database.raidSamePerson?.findMany({ where: { guildId }, select: { memberId: true, gameKey: true }, take: 2000 }) ?? [])
    .catch(() => []);
  const byMember = new Map<string, Set<string>>();
  for (const row of rows) byMember.set(row.memberId, (byMember.get(row.memberId) ?? new Set()).add(row.gameKey));
  return byMember;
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
