import type { Prisma, PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { AddonCalendarEvent } from "../integrations/addon.js";
import { findCharacter } from "./character-match.js";
import { createRaidService } from "./raid.js";
import { addonSignupRows } from "./signup-answers.js";

// The in-game guild calendar -> Discord. The addon reads the guild's calendar events and who
// answered each one; here they fill in signups of the Discord raid at the same time.
// Discord stays the official signup list: someone who already signed up (or cancelled) on Discord is
// never changed, and a declined answer changes nothing. Events with no Discord raid are only reported.

// A Discord raid within this long of the calendar event counts as the same raid.
const MATCH_WINDOW_MS = 90 * 60 * 1000;

interface LinkedCharacter { id: string; name: string; realm: string; memberId: string }

export interface CalendarMatch {
  ref: string;
  title: string;
  raidId: string;
  raidTitle: string;
  entries: { memberId: string; name: string; characterId?: string; availability: "AVAILABLE" | "MAYBE" }[];
  declined: number;
  unlinked: string[];
  // Coming ("Name") and tentative ("Name?") answers of characters not linked to a member, for the sign-up post.
  // Optional: plans queued before 9 Dec 2026 have none and leave the post's list as it was.
  unlinkedAnswers?: string[];
}

export interface CalendarPlan {
  matches: CalendarMatch[];
  unmatched: { title: string; startsAt: Date; reason?: string }[];
}

export const emptyCalendarPlan = (): CalendarPlan => ({ matches: [], unmatched: [] });

type Tx = Pick<Prisma.TransactionClient, "raid">;

// An in-game event the addon renamed after its raid was cancelled on Discord ("CANCELLED - title" in the client's
// language; WoW Forever refuses to delete events, 10 Dec 2026). Nothing to sync and nothing to warn about.
const CANCELLED_TITLE = /^\s*(cancelled|canceled|annul[eé]e?|abgesagt|cancelad[ao])\s*[-–:]/i;
export const isCancelledCalendarTitle = (title: string) => CANCELLED_TITLE.test(title);

// Reads only: which Discord raid each upcoming calendar event is, and who answered what.
export async function planCalendarSync(tx: Tx, guildId: string, events: AddonCalendarEvent[], characters: LinkedCharacter[], now = new Date()): Promise<CalendarPlan> {
  const plan = emptyCalendarPlan();
  for (const event of events) {
    // Only events that have not ended long ago: old answers change nothing worth changing.
    if (event.startsAt.getTime() < now.getTime() - 2 * 3_600_000) continue;
    if (isCancelledCalendarTitle(event.title)) continue;
    const start = event.startsAt.getTime();
    const candidates = await tx.raid.findMany({
      where: { guildId, isTest: false, status: "PLANNED", ...(event.botRaidId ? { id: event.botRaidId } : { scheduledAt: { gte: new Date(start - MATCH_WINDOW_MS), lte: new Date(start + MATCH_WINDOW_MS) } }) },
      select: { id: true, title: true, scheduledAt: true }
    });
    const same = (title: string) => title.trim().toLowerCase() === event.title.trim().toLowerCase();
    // Explicit IDs are guild-scoped and never fall back to a different raid.
    // Legacy events require a unique title, not just proximity to another core's raid.
    const eligible = event.botRaidId ? candidates.filter(row => row.id === event.botRaidId) : candidates.filter(row => same(row.title) || same(row.title.slice(0, 30)));
    const raid = eligible.length === 1 ? eligible[0] : undefined;
    if (!raid && event.botRaidId && eligible.length === 0) {
      // The linked raid still exists but is no longer open (cancelled, finished, a test): the event is left over in
      // the game's calendar, which the addon cannot delete. Skipped quietly instead of warning the officers each sync.
      const leftover = await tx.raid.findMany({ where: { guildId, id: event.botRaidId }, select: { id: true } });
      if (leftover.length > 0) continue;
    }
    if (!raid) { plan.unmatched.push({ title: event.title, startsAt: event.startsAt,
      ...(eligible.length > 1 ? { reason: "Multiple matching raids; recreate the calendar event from Discord to link its identity." } : event.botRaidId ? { reason: "Linked raid unavailable in this guild; no other raid was selected." } : {}) }); continue; }

    // One entry per player: the best answer of any of their characters.
    const best = new Map<string, CalendarMatch["entries"][number]>();
    const unlinked = new Set<string>();
    const unlinkedAnswers = new Map<string, string>();
    let declined = 0;
    for (const invite of event.invites) {
      const character = findCharacter(characters, invite.character, invite.realm);
      if (!character) {
        unlinked.add(invite.character);
        const name = invite.character.trim().slice(0, 40);
        if (name && invite.status !== "DECLINED" && unlinkedAnswers.get(name) !== name) unlinkedAnswers.set(name, invite.status === "ACCEPTED" ? name : `${name}?`);
        continue;
      }
      if (invite.status === "DECLINED") { declined++; continue; }
      const availability = invite.status === "ACCEPTED" ? "AVAILABLE" : "MAYBE";
      const existing = best.get(character.memberId);
      if (!existing || (existing.availability === "MAYBE" && availability === "AVAILABLE")) {
        best.set(character.memberId, { memberId: character.memberId, name: invite.character, characterId: character.id, availability });
      }
    }
    plan.matches.push({ ref: event.ref, title: event.title, raidId: raid.id, raidTitle: raid.title, entries: [...best.values()], declined, unlinked: [...unlinked],
      unlinkedAnswers: [...unlinkedAnswers.values()].slice(0, 40) });
  }
  return plan;
}

export interface CalendarSummary {
  matched: number;
  signedUp: number;
  maybe: number;
  waitlisted: number;
  alreadyOnDiscord: number;
  failed: number;
  declined: number;
  unlinked: string[];
  unmatched: { title: string; startsAt: Date; reason?: string }[];
  changedRaidIds: string[];
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);

// Applies the plan through the normal signup rules (role caps, waitlist, core priority).
export async function runCalendarPlan(database: PrismaClient, guildId: string, plan: CalendarPlan): Promise<CalendarSummary> {
  const summary: CalendarSummary = {
    matched: plan.matches.length, signedUp: 0, maybe: 0, waitlisted: 0, alreadyOnDiscord: 0, failed: 0, declined: 0,
    unlinked: [], unmatched: plan.unmatched, changedRaidIds: []
  };
  const raids = createRaidService(database);
  for (const match of plan.matches) {
    summary.declined += match.declined;
    summary.unlinked.push(...match.unlinked);
    const raid = await database.raid.findUnique({ where: { id: match.raidId }, select: { coreId: true, calendarUnlinked: true } });
    let changed = false;
    // Answers from characters with no Discord member go on the post as names (owner, 9 Dec 2026: in-game sign-ups
    // missing from Discord). Each scan replaces the list, so a character linked since then moves into the sign-ups.
    if (match.unlinkedAnswers && raid && !sameList(raid.calendarUnlinked ?? [], match.unlinkedAnswers)) {
      await database.raid.update({ where: { id: match.raidId }, data: { calendarUnlinked: match.unlinkedAnswers } });
      changed = true;
    }
    for (const entry of match.entries) {
      const existing = await database.raidSignup.findUnique({ where: { raidId_memberId: { raidId: match.raidId, memberId: entry.memberId } } });
      // Discord wins: an existing signup, or a cancelled one, stays as it is.
      if (existing) { summary.alreadyOnDiscord++; continue; }
      const coreRole = raid?.coreId
        ? (await database.raidCoreMember.findFirst({ where: { coreId: raid.coreId, memberId: entry.memberId }, select: { role: true } }))?.role
        : undefined;
      try {
        const settings = await database.guildSettings?.findUnique({ where: { guildId }, select: { characterSignups: true } });
        const saved = await raids.signup(match.raidId, guildId, entry.memberId, (coreRole ?? "DPS") as RaidRole, entry.availability, settings?.characterSignups ? entry.characterId ?? entry.name : undefined);
        if (saved.status === "WAITLISTED") summary.waitlisted++;
        else if (saved.status === "MAYBE") summary.maybe++;
        else summary.signedUp++;
        changed = true;
      } catch {
        summary.failed++;
      }
    }
    if (changed) summary.changedRaidIds.push(match.raidId);
  }
  summary.unlinked = [...new Set(summary.unlinked)];
  return summary;
}

export function describeCalendar(summary: CalendarSummary | null): string {
  if (!summary || (summary.matched === 0 && summary.unmatched.length === 0)) return "";
  const parts: string[] = [];
  if (summary.matched > 0) {
    parts.push(`${summary.matched} in-game event(s) matched a Discord raid: ${summary.signedUp} signed up, ${summary.maybe} maybe, ${summary.waitlisted} on the waitlist`
      + `${summary.alreadyOnDiscord ? `, ${summary.alreadyOnDiscord} already answered on Discord (unchanged)` : ""}${summary.declined ? `, ${summary.declined} declined` : ""}.`);
  }
  if (summary.unlinked.length > 0) parts.push(`Not linked to a Discord member (skipped): ${summary.unlinked.slice(0, 10).join(", ")}${summary.unlinked.length > 10 ? ", ..." : ""}.`);
  for (const event of summary.unmatched.slice(0, 5)) {
    parts.push(`In-game event "${event.title}" (<t:${Math.floor(event.startsAt.getTime() / 1000)}:f>): ${event.reason ?? "no matching Discord raid; create one with /lead create."}`);
  }
  return parts.join("\n");
}

// The leader's in-game name: the character they signed up with, else their main, else their Discord name.
function leaderName(raid: { leaderMemberId: string | null; leader?: { displayName: string; characters: { name: string }[] } | null; signups?: { memberId: string; characterName: string | null; character?: { name: string } | null }[] }): string {
  const own = raid.signups?.find(signup => signup.memberId === raid.leaderMemberId);
  return (own?.character?.name ?? own?.characterName ?? raid.leader?.characters[0]?.name ?? raid.leader?.displayName ?? "").trim().slice(0, 40);
}

// How many of the nearest raids carry their signup list into the addon (keeps the standings file small).
const SIGNUP_RAIDS = 8;

// The upcoming Discord raids the addon can turn into in-game events.
export async function upcomingRaidsForAddon(database: Pick<PrismaClient, "raid">, guildId: string, now = new Date()) {
  const raids = await database.raid.findMany({
    where: { guildId, isTest: false, status: "PLANNED", scheduledAt: { gte: now, lte: new Date(now.getTime() + 21 * 86_400_000) } },
    orderBy: { scheduledAt: "asc" }, take: 50,
    select: {
      id: true, title: true, scheduledAt: true, description: true, core: { select: { name: true } },
      // Open raids (services/open-raid.ts): the loot method and the leader's character, for the addon's Signups page.
      open: true, lootMethod: true, leaderMemberId: true,
      leader: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true } } } },
      // Who is down for it, for the addon's Signups page (the nearest raids only; see SIGNUP_RAIDS).
      signups: {
        orderBy: { signedUpAt: "asc" }, take: 80,
        select: {
          role: true, status: true, signedUpAt: true, characterName: true, memberId: true, spec: true,
          character: { select: { name: true, className: true } },
          member: { select: { characters: { where: { isMain: true }, take: 1, select: { name: true, className: true } } } }
        }
      }
    }
  });
  return raids.map((raid, index) => {
    const near = index < SIGNUP_RAIDS;
    const signups = near ? addonSignupRows((raid.signups ?? []).filter(signup => signup.status !== "CANCELLED")) : [];
    // Who said "can't come" (names only), so the addon can set that player's own in-game calendar answer to Declined
    // (owner, 8 Dec 2026: the in-game event showed him Confirmed while Discord said Absent).
    const out = near ? cancelledNames(raid.signups ?? []) : [];
    return {
      id: raid.id, title: raid.title.slice(0, 30), at: raid.scheduledAt.toISOString(),
      core: raid.core?.name ?? null, note: (raid.description ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      ...(signups.length ? { signups } : {}),
      ...(out.length ? { out } : {}),
      ...(raid.open ? { open: true, ...(raid.lootMethod ? { loot: raid.lootMethod } : {}), ...(raid.leaderMemberId ? { lead: leaderName(raid) } : {}) } : {})
    };
  });
}

// Raids cancelled on Discord that start between a day ago and three weeks ahead: the addon removes their in-game calendar
// events (owner, 10 Dec 2026: "make auto delete in next update if cancelled"). Ids only, at most 20.
export async function cancelledRaidsForAddon(database: Pick<PrismaClient, "raid">, guildId: string, now = new Date()): Promise<string[]> {
  const rows = await database.raid.findMany({
    where: { guildId, isTest: false, status: "CANCELLED", scheduledAt: { gte: new Date(now.getTime() - 86_400_000), lte: new Date(now.getTime() + 21 * 86_400_000) } },
    orderBy: { scheduledAt: "asc" }, take: 20, select: { id: true }
  });
  return rows.map(row => row.id);
}

// The character names of the "can't come" answers, at most 40 (the same name rule as addonSignupRows).
export function cancelledNames(signups: readonly { status: string; characterName?: string | null; character?: { name: string } | null;
  member?: { characters?: readonly { name: string }[] } | null }[]): string[] {
  const names: string[] = [];
  for (const signup of signups) {
    if (signup.status !== "CANCELLED") continue;
    const name = (signup.character?.name ?? signup.characterName ?? signup.member?.characters?.[0]?.name ?? "").trim().slice(0, 40);
    if (name && !names.includes(name)) names.push(name);
    if (names.length >= 40) break;
  }
  return names;
}
