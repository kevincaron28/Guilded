import { specRole } from "./answerRole";
import type { GuildMember, GuildRoster, MemberSort } from "./guildData";
import type { RaidRoleName } from "./signups";

// Guild > Members (phone page review 6, 22 Dec 2026): one row per person (alts fold under their main), a summary line whose parts filter
// the list, the filters behind one button, and an "away 30+ days" view for officers. Pure helpers; MembersScreen.tsx draws them.

export const AWAY_DAYS = 30;
const DAY = 86_400_000;

/** Whole days since the game last saw them; 0 when they were online when the roster was read (or unknown). */
export function daysAway(m: GuildMember, now = Date.now()): number {
  if (!m.lastOnlineAt) return 0;
  const at = Date.parse(m.lastOnlineAt);
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / DAY)) : 0;
}

/** A person: their main (or the character itself when it is not linked, or its main is not in the roster) and the alts under it. */
export interface Person { lead: GuildMember; alts: GuildMember[] }

/** Groups the roster by person: an alt goes under the roster row of its main, matched by name, any case. */
export function groupPeople(members: GuildMember[]): Person[] {
  const people: Person[] = [];
  const byMain = new Map<string, Person>();
  for (const m of members) if (m.linked !== "alt" || !m.mainName) {
    const person = { lead: m, alts: [] as GuildMember[] };
    people.push(person);
    if (m.linked === "main") byMain.set(m.name.toLowerCase(), person);
  }
  for (const m of members) if (m.linked === "alt" && m.mainName) {
    const main = byMain.get(m.mainName.toLowerCase());
    if (main) main.alts.push(m);
    else people.push({ lead: m, alts: [] });
  }
  return people;
}

const everyone = (p: Person) => [p.lead, ...p.alts];
/** Seen today: any of their characters. */
export const seenToday = (p: Person, now = Date.now()) => everyone(p).some((m) => daysAway(m, now) === 0);
/** Away: every one of their characters unseen for 30 days or more. */
export const awayLong = (p: Person, now = Date.now()) => everyone(p).every((m) => daysAway(m, now) >= AWAY_DAYS);
const lastSeenDays = (p: Person, now: number) => Math.min(...everyone(p).map((m) => daysAway(m, now)));

export interface RosterSummary { people: number; today: number; notLinked: number; away: number }
export function rosterSummary(roster: GuildRoster, now = Date.now()): RosterSummary {
  const people = groupPeople(roster.members);
  return { people: people.length, today: people.filter((p) => seenToday(p, now)).length,
    notLinked: people.filter((p) => p.lead.linked === null).length, away: people.filter((p) => awayLong(p, now)).length };
}

export type SeenFilter = "today" | "away" | null;
export interface PeopleFilters { search: string; className: string | null; linked: "yes" | "no" | null; seen: SeenFilter }
export const noPeopleFilters: PeopleFilters = { search: "", className: null, linked: null, seen: null };
/** How many filters inside the Filters panel are on (search and the summary's taps aside, they show elsewhere). */
export const panelCount = (f: PeopleFilters) => (f.className ? 1 : 0) + (f.linked ? 1 : 0) + (f.seen === "away" ? 1 : 0);

/** The people that match, in the chosen order. Search and class match any of their characters. */
export function filterPeople(roster: GuildRoster, f: PeopleFilters, sort: MemberSort, now = Date.now()): Person[] {
  const q = f.search.trim().toLowerCase();
  const rows = groupPeople(roster.members).filter((p) => {
    const all = everyone(p);
    if (q && !all.some((m) => m.name.toLowerCase().includes(q) || (m.rank ?? "").toLowerCase().includes(q))) return false;
    if (f.className && !all.some((m) => m.className === f.className)) return false;
    if (f.linked === "yes" && p.lead.linked === null) return false;
    if (f.linked === "no" && p.lead.linked !== null) return false;
    if (f.seen === "today" && !seenToday(p, now)) return false;
    if (f.seen === "away" && !awayLong(p, now)) return false;
    return true;
  });
  const byName = (a: Person, b: Person) => a.lead.name.localeCompare(b.lead.name);
  const order: Record<MemberSort, (a: Person, b: Person) => number> = {
    rank: (a, b) => (a.lead.rankIndex ?? 99) - (b.lead.rankIndex ?? 99) || byName(a, b),
    name: byName,
    level: (a, b) => (b.lead.level ?? 0) - (a.lead.level ?? 0) || byName(a, b),
    // Away 30+ shows the longest gone first, so an officer starts with whoever has been away the longest.
    seen: (a, b) => (f.seen === "away" ? lastSeenDays(b, now) - lastSeenDays(a, now) : lastSeenDays(a, now) - lastSeenDays(b, now)) || byName(a, b)
  };
  return rows.sort(order[sort]);
}

/** Item 4: their raid role, the one last picked on a sign-up first, else read from their spec; null when the bot sent neither. */
export function memberRole(m: GuildMember): RaidRoleName | null {
  return m.raidRole ?? specRole(m.spec);
}
export const ROLE_ICON: Record<RaidRoleName, string> = { TANK: "🛡️", HEALER: "✚", DPS: "⚔️" };
