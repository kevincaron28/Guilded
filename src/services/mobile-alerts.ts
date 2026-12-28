import { isPrivateRaid } from "./core-privacy.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { Routes, type APIGuildScheduledEvent, type Client, type GuildMember } from "discord.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { hostedPilot } from "../hosted-pilot.js";
import { hashCompanionSecret } from "./character-pairing.js";
import { credentialBySecret } from "./companion-renew.js";
import { loadGuildScope } from "./guild-scope.js";
import { config } from "../config.js";
import { cleanCharacterName } from "./character-display.js";
import { mergeCalendarEvents } from "./discord-calendar.js";

const enrollment = z.object({ enabled: z.boolean(), expoPushToken: z.string().regex(/^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/).optional(), locale: z.enum(["en", "fr"]).default("en"),
  // Phone app 0.6.0 (optional, additive): the two non-raid pushes. Left out, the stored choice stays (on by default).
  helpCalls: z.boolean().optional(), raidSpots: z.boolean().optional(),
  // Phone raid alerts (4 Dec 2026, optional, additive): a raid posted for my guild, and the day-before "not answered yet" push.
  newRaids: z.boolean().optional(), raidNudges: z.boolean().optional(),
  // Raid notification settings (22 Dec 2026, optional, additive): reminders, and changes or cancellations, for raids I signed up for.
  raidReminders: z.boolean().optional(), raidChanges: z.boolean().optional(),
  // Optional, additive: the app created its own Android channel for calls for help. Older apps leave it out.
  helpChannel: z.boolean().optional(),
  // Finder stage 1 (22 Dec 2026, optional, additive): the four group finder pushes and the saved filter for "a group that fits me".
  // groupFilter null clears the saved filter (no match pushes); left out, the stored one stays.
  groupJoins: z.boolean().optional(), groupAccepted: z.boolean().optional(), groupFull: z.boolean().optional(), groupMatches: z.boolean().optional(),
  groupFilter: z.object({ kinds: z.array(z.enum(["dungeon", "pvp"])).max(2).optional(), roles: z.array(z.enum(["TANK", "HEALER", "DPS"])).max(3).optional(),
    dungeon: z.string().trim().max(40).optional() }).nullable().optional(),
  // Phone page review 5 (22 Dec 2026, optional, additive): a push when my craft request is claimed or done.
  craftUpdates: z.boolean().optional(),
  // Phone page review 9 (22 Dec 2026, optional, additive): a push when an item on my wishlist drops in a raid.
  wishlistDrops: z.boolean().optional(),
  // Phone page review 11 (22 Dec 2026, optional, additive): a push when an officer handles my bank request.
  bankUpdates: z.boolean().optional(),
  // Phone page review 13 (22 Dec 2026, optional, additive): a push when a new guild poll is posted.
  newPolls: z.boolean().optional(),
  // Phone page review 15 (22 Dec 2026, optional, additive): officers' push when a new application arrives.
  newApplications: z.boolean().optional() })
  .refine(input => !input.enabled || !!input.expoPushToken, { message: "A push token is required to enable mobile alerts." });
/** The phone's "Running late" button (mobile/src/notify.ts LATE_CATEGORY): on a raid reminder sent two hours or less before the start. */
export const RUNNING_LATE_CATEGORY = "guilded-raid-soon";
const GROUP_SWITCH = { joined: "groupJoins", accepted: "groupAccepted", full: "groupFull", match: "groupMatches" } as const;
const RUNNING_LATE_WINDOW_S = 2 * 60 * 60;
/** Phone 1.0: "Coming" and "Can't come" buttons (mobile/src/v1/quick/actions.ts ANSWER_CATEGORY) on new raids and early reminders. An app that does not know the id shows no buttons. */
export const RAID_ANSWER_CATEGORY = "guilded-raid-answer";
/** The notification category of a raid push: Coming/Late/Can't come within two hours of the start, Coming/Can't come on other reminders and new raids, none on changes and cancellations. */
export function raidPushCategory(kind: Alert["kind"], toStartSeconds: number): string | null {
  if (kind === "reminder") return toStartSeconds <= RUNNING_LATE_WINDOW_S ? RUNNING_LATE_CATEGORY : RAID_ANSWER_CATEGORY;
  return kind === "new" ? RAID_ANSWER_CATEGORY : null;
}
// `mine` (22 Dec 2026): this member is signed up (a bot raid) or Interested (a Discord event). Kept in the snapshot, so the
// cancellation of a raid that was deleted still reaches the members who had signed up for it.
type RaidState = { title: string; at: string; revision: string; mine?: boolean };
/** Answers that count as "signed up" for raid reminders and changes: in, waiting list or maybe. "Can't come" and no answer do not. */
export const SIGNED_UP_STATUSES: readonly string[] = ["SIGNED_UP", "WAITLISTED", "MAYBE"];
export const isSignedUp = (status: string | null | undefined): boolean => !!status && SIGNED_UP_STATUSES.includes(status);
/**
 * Whether a raid push reaches this phone (22 Dec 2026, owner: "Only alert if I signed up for that raid and when one is posted").
 * Reminders, changes and cancellations go only to members signed up for that raid, each behind its own switch (on by default).
 * New raids and the one "not answered" push keep their own rules (newRaids, raidNudges) and are decided by the caller.
 */
export function wantsRaidPush(kind: Alert["kind"], signedUp: boolean, device: { raidReminders?: boolean | null; raidChanges?: boolean | null }): boolean {
  if (kind === "reminder") return signedUp && device.raidReminders !== false;
  if (kind === "changed" || kind === "cancelled") return signedUp && device.raidChanges !== false;
  return true;
}
type Snapshot = Record<string, RaidState>;
// `lead` is set only on the early reminders (24 h and 2 h before); the one-hour reminder keeps its original shape and delivery key.
// "new" (4 Dec 2026): a raid that appeared for this member since the last check and was created after it (the new-raid push).
type Alert = { raidId: string; kind: "reminder" | "changed" | "cancelled" | "new"; state: RaidState; lead?: number };
/** A guildmate's call for help (help) or a raid seat that opened up for this member (spot): queued by mobile-notices.ts. */
export type NoticeAlert =
  | { kind: "help"; helpCallId: string; character: string; zone: string; at: string }
  | { kind: "spot"; raidId: string; role: string; state: { title: string; at: string } }
  // An officer's "Send a reminder" from the app (mobile-raid-officer.ts): to a member who has not answered this raid yet.
  | { kind: "nudge"; raidId: string; state: { title: string; at: string } }
  // An officer's announcement from the app (mobile-announcements.ts): one push per member phone, dropped when the announcement is deleted.
  | { kind: "news"; announcementId: string; title: string; at: string }
  // Finder stage 1 (finder-events.ts): someone joined my group, I moved off a waitlist, my group is full, a new group fits my filter.
  // `at` is when the group expires; dropped at send time when the group closed or the phone switched that push off.
  | { kind: "group"; event: "joined" | "accepted" | "full" | "match"; groupId: string; title: string; role?: string; name?: string; at: string }
  // Phone page review 5 (mobile-notices.ts queueCraftUpdates): my craft request was claimed by a crafter, or is done.
  | { kind: "craft"; event: "claimed" | "done"; requestId: string; item: string; quantity: number; crafter: string | null }
  // Phone page review 9 (mobile-notices.ts queueWishlistDrops): an item on my wishlist was given to a guildmate in a raid.
  | { kind: "drop"; awardId: string; item: string; winner: string | null; boss: string | null }
  // Phone page review 10 (mobile-v1/help-coming.ts): a guildmate answered my call for help with "I'm coming".
  | { kind: "coming"; helpCallId: string; helper: string; zone: string }
  // Phone page review 11 (mobile-notices.ts queueBankUpdates): an officer approved, gave or refused my bank request.
  | { kind: "bank"; requestId: string; status: "APPROVED" | "FULFILLED" | "DENIED"; item: string; quantity: number; reply: string | null }
  // Phone page review 13 (mobile-notices.ts queueNewPolls): a new guild poll was posted.
  | { kind: "poll"; pollId: string; question: string }
  // Phone page review 15 (mobile-notices.ts queueNewApplications): a new application to the guild, for officers who turned the push on.
  | { kind: "application"; applicationId: string; character: string; className: string | null; role: string | null };
const EARLY_REMINDERS_MS = [86_400_000, 7_200_000];
/** The early reminder that becomes the "you have not answered" push for a member with no answer on a bot raid. */
export const NUDGE_LEAD_MS = 86_400_000;
/** A raid created longer ago than this is never announced as new (a long bot outage, a raid that just came into the 21-day window). */
export const NEW_RAID_FRESH_MS = 48 * 3_600_000;
// A tick runs every minute: an early reminder is due in the quarter hour before its moment, so enrolling late never sends a stale 24 h notice.
const EARLY_WINDOW_MS = 900_000;
type RaidRow = { id: string; title: string; scheduledAt: Date; updatedAt: Date };
export const raidSnapshot = (raids: RaidRow[]): Snapshot => Object.fromEntries(raids.map(r => [r.id, { title: r.title, at: r.scheduledAt.toISOString(), revision: r.updatedAt.toISOString() }]));
/**
 * What changed for one phone since its last check. `created` (when given) holds each current raid's creation time: a raid that is
 * not in the previous snapshot, starts in the future and was created after `since` (the phone's last check, or its enrollment) and in
 * the last 48 hours is announced as "new". Without `created` nothing is "new" (older callers and the initial snapshot).
 */
export function mobileRaidChanges(previous: Snapshot, current: Snapshot, now: Date, created?: Record<string, number>, since?: Date): Alert[] {
  const result: Alert[] = [];
  if (created && since) for (const [id, state] of Object.entries(current)) {
    const at = created[id];
    if (previous[id] || at === undefined || Date.parse(state.at) <= now.getTime()) continue;
    // A minute of slack: a raid saved in the same second as the previous check is still news.
    if (at >= since.getTime() - 60_000 && now.getTime() - at <= NEW_RAID_FRESH_MS) result.push({ raidId: id, kind: "new", state });
  }
  for (const [id, old] of Object.entries(previous)) {
    const next = current[id];
    if (!next && Date.parse(old.at) > now.getTime()) result.push({ raidId: id, kind: "cancelled", state: old });
    else if (next && (next.at !== old.at || next.title !== old.title)) result.push({ raidId: id, kind: "changed", state: next });
  }
  for (const [id, state] of Object.entries(current)) {
    const left = Date.parse(state.at) - now.getTime();
    if (left > 0 && left <= 3_600_000) result.push({ raidId: id, kind: "reminder", state });
    for (const lead of EARLY_REMINDERS_MS) if (left > lead - EARLY_WINDOW_MS && left <= lead) result.push({ raidId: id, kind: "reminder", state, lead });
  }
  return result;
}
/** The phone's sign-in was not found (revoked, replaced more than a day ago, or never issued). Answered as 401. */
export class MobileCredentialUnknown extends Error {
  constructor() { super("This device connection is no longer valid. Sign in again."); }
}
/** Push state of the device that holds this secret: on or off, and the two optional kinds (on by default). */
export async function mobileDeviceStatus(database: PrismaClient, secret: string, now = new Date()): Promise<{ enabled: boolean; helpCalls: boolean; raidSpots: boolean; newRaids: boolean; raidNudges: boolean; raidReminders: boolean; raidChanges: boolean; helpChannel: boolean;
  groupJoins: boolean; groupAccepted: boolean; groupFull: boolean; groupMatches: boolean; groupFilter: unknown; craftUpdates: boolean; wishlistDrops: boolean; bankUpdates: boolean; newPolls: boolean; newApplications: boolean }> {
  const credential = await database.companionCredential.findFirst({ where: { ...credentialBySecret(secret, now), revokedAt: null }, select: { id: true } });
  if (!credential) throw new MobileCredentialUnknown();
  const device = await database.mobileDevice.findUnique({ where: { credentialId: credential.id }, select: { enabled: true, helpCalls: true, raidSpots: true, newRaids: true, raidNudges: true, raidReminders: true, raidChanges: true, helpChannel: true,
    groupJoins: true, groupAccepted: true, groupFull: true, groupMatches: true, groupFilter: true, craftUpdates: true, wishlistDrops: true, bankUpdates: true, newPolls: true, newApplications: true } });
  return { enabled: device?.enabled ?? false, helpCalls: device?.helpCalls ?? true, raidSpots: device?.raidSpots ?? true, newRaids: device?.newRaids ?? true, raidNudges: device?.raidNudges ?? true,
    raidReminders: device?.raidReminders ?? true, raidChanges: device?.raidChanges ?? true, helpChannel: device?.helpChannel ?? false,
    groupJoins: device?.groupJoins ?? true, groupAccepted: device?.groupAccepted ?? true, groupFull: device?.groupFull ?? true, groupMatches: device?.groupMatches ?? true, groupFilter: device?.groupFilter ?? null,
    craftUpdates: device?.craftUpdates ?? true, wishlistDrops: device?.wishlistDrops ?? true, bankUpdates: device?.bankUpdates ?? true, newPolls: device?.newPolls ?? true, newApplications: device?.newApplications ?? false };
}
/** Whether push alerts are on for the device that holds this secret. */
export async function mobileDeviceEnabled(database: PrismaClient, secret: string, now = new Date()): Promise<boolean> {
  const credential = await database.companionCredential.findFirst({ where: { ...credentialBySecret(secret, now), revokedAt: null }, select: { id: true } });
  if (!credential) throw new MobileCredentialUnknown();
  const device = await database.mobileDevice.findUnique({ where: { credentialId: credential.id }, select: { enabled: true } });
  return device?.enabled ?? false;
}
/**
 * Sign-out: the phone stops receiving at once. The token and the raid snapshot are cleared and the generation moves
 * on, so alerts already queued for this device are dropped at send time instead of reaching a signed-out phone.
 * Called after the credential is revoked, so it does not ask for a live credential.
 */
export async function retireMobileDevice(database: Pick<PrismaClient, "mobileDevice">, secret: string, now = new Date()) {
  return database.mobileDevice.updateMany({ where: { credential: credentialBySecret(secret, now) }, data: { enabled: false, expoPushToken: null, snapshot: {}, generation: { increment: 1 } } });
}
export async function configureMobileDevice(database: PrismaClient, secret: string, payload: unknown) {
  const input = enrollment.parse(payload);
  const credential = await database.companionCredential.findFirst({ where: { ...credentialBySecret(secret), revokedAt: null }, include: { member: true } });
  if (!credential) throw new MobileCredentialUnknown();
  return database.$transaction(async tx => {
    // An OS token can belong to only one active account on a phone. Switching
    // accounts retires its prior enrollment rather than sending both guilds.
    if (input.expoPushToken) await tx.mobileDevice.updateMany({ where: { expoPushToken: input.expoPushToken, credentialId: { not: credential.id } }, data: { enabled: false, expoPushToken: null, snapshot: {}, generation: { increment: 1 } } });
    const previous = await tx.mobileDevice.findUnique({ where: { credentialId: credential.id } });
    const initial = input.enabled && (!previous?.enabled || previous.expoPushToken !== input.expoPushToken);
    const snapshot = initial ? raidSnapshot(await tx.raid.findMany({ where: { guildId: credential.member.guildId, status: "PLANNED", isTest: false, scheduledAt: { gt: new Date() } } })) : undefined;
    const data = { enabled: input.enabled, expoPushToken: input.enabled ? input.expoPushToken! : null, locale: input.locale,
      ...(input.helpCalls !== undefined ? { helpCalls: input.helpCalls } : {}), ...(input.raidSpots !== undefined ? { raidSpots: input.raidSpots } : {}),
      ...(input.newRaids !== undefined ? { newRaids: input.newRaids } : {}), ...(input.raidNudges !== undefined ? { raidNudges: input.raidNudges } : {}),
      ...(input.raidReminders !== undefined ? { raidReminders: input.raidReminders } : {}), ...(input.raidChanges !== undefined ? { raidChanges: input.raidChanges } : {}),
      ...(input.helpChannel !== undefined ? { helpChannel: input.helpChannel } : {}),
      ...(input.groupJoins !== undefined ? { groupJoins: input.groupJoins } : {}), ...(input.groupAccepted !== undefined ? { groupAccepted: input.groupAccepted } : {}),
      ...(input.groupFull !== undefined ? { groupFull: input.groupFull } : {}), ...(input.groupMatches !== undefined ? { groupMatches: input.groupMatches } : {}),
      ...(input.groupFilter !== undefined ? { groupFilter: input.groupFilter === null ? Prisma.DbNull : input.groupFilter } : {}),
      ...(input.craftUpdates !== undefined ? { craftUpdates: input.craftUpdates } : {}),
      ...(input.wishlistDrops !== undefined ? { wishlistDrops: input.wishlistDrops } : {}),
      ...(input.bankUpdates !== undefined ? { bankUpdates: input.bankUpdates } : {}),
      ...(input.newPolls !== undefined ? { newPolls: input.newPolls } : {}),
      ...(input.newApplications !== undefined ? { newApplications: input.newApplications } : {}),
      // A fresh enrollment starts its "new raid" clock now: raids made before push was turned on are not announced as new.
      ...(!input.enabled ? { snapshot: {} } : snapshot ? { snapshot, checkedAt: new Date() } : {}) };
    const device = await tx.mobileDevice.upsert({ where: { credentialId: credential.id }, create: { credentialId: credential.id, ...data }, update: data });
    if (!input.enabled || initial) {
      await tx.mobileDelivery.updateMany({ where: { deviceId: device.id, status: { in: ["PENDING", "ACCEPTED"] } }, data: { status: "DROPPED", payload: {}, tokenHash: null, receiptId: null, receiptCheckAt: null } });
      return tx.mobileDevice.update({ where: { id: device.id }, data: { generation: { increment: 1 } } });
    }
    return device;
  });
}

async function liveMember(database: PrismaClient, client: Client, guildId: string, discordId: string, userId: string): Promise<GuildMember | null> {
  if (!hostedPilot.allows(discordId)) return null;
  const scope = await loadGuildScope(database, guildId, discordId);
  const guild = await client.guilds.fetch(discordId);
  let member;
  try { member = await guild.members.fetch({ user: userId, force: true }); }
  catch (error) { if (error && typeof error === "object" && "code" in error && error.code === 10007) return null; throw error; }
  if (scope.memberRoleId && !member.permissions.has("Administrator") && !member.roles.cache.has(scope.memberRoleId)) return null;
  return member;
}
/** A core raid nobody is recruiting for reaches the phones of its core and of those down for it (not a "can't come") only, wherever it is posted. */
const maySeeCoreRaid = (raid: { coreId?: string | null; recruitingAt?: Date | null; signups?: { memberId?: string; status?: string }[]; core?: { members: { memberId: string }[] } | null }, memberId: string): boolean =>
  !isPrivateRaid({ coreId: raid.coreId ?? null, recruitingAt: raid.recruitingAt ?? null }) || [...(raid.core?.members ?? []), ...(raid.signups ?? []).filter(row => row.status !== "CANCELLED")].some(row => row.memberId === memberId);
async function canSeeRaid(member: GuildMember, channelId: string | null): Promise<boolean> {
  if (!channelId) return true;
  const channel = await member.guild.channels.fetch(channelId);
  return !!channel?.permissionsFor(member)?.has("ViewChannel");
}

// Phones whose raid check fails now: the last check that worked. `checkedAt` moves on after a failed check too (so one failing phone
// never holds back the others), but a raid made during the failure is still new. In memory: a restart falls back to `checkedAt`.
const failingSince = new Map<string, { generation: number; since: Date }>();

// Durable per-device outbox. Run from the bot scheduler, independently of Discord
// reminder settings. Enrollment is the only switch that enables phone delivery.
export async function runMobileAlerts(database: PrismaClient, client: Client, now = new Date(), send: typeof fetch = fetch) {
  // Idle tick: one indexed lookup. Nothing to do unless a phone has alerts on, a notice is still on its way, or an
  // old delivery row is due for removal.
  const work = await database.mobileDevice.findFirst({ where: { OR: [
    { enabled: true },
    { deliveries: { some: { OR: [{ status: { in: ["PENDING", "ACCEPTED"] } }, { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } }] } } }
  ] }, select: { id: true } });
  if (!work) return;
  // Craft requests claimed or done in the last minutes go into the outbox (page review 5); the event key keeps it to one push each.
  await import("./mobile-notices.js").then(({ queueCraftUpdates }) => queueCraftUpdates(database, now)).catch((error: unknown) => console.warn("Craft pushes failed:", error instanceof Error ? error.message : String(error)));
  await import("./mobile-notices.js").then(({ queueWishlistDrops }) => queueWishlistDrops(database, now)).catch((error: unknown) => console.warn("Wishlist drop pushes failed:", error instanceof Error ? error.message : String(error)));
  await import("./mobile-notices.js").then(({ queueBankUpdates }) => queueBankUpdates(database, now)).catch((error: unknown) => console.warn("Bank request pushes failed:", error instanceof Error ? error.message : String(error)));
  await import("./mobile-notices.js").then(({ queueNewPolls }) => queueNewPolls(database, now)).catch((error: unknown) => console.warn("New poll pushes failed:", error instanceof Error ? error.message : String(error)));
  await import("./mobile-notices.js").then(({ queueNewApplications }) => queueNewApplications(database, now)).catch((error: unknown) => console.warn("New application pushes failed:", error instanceof Error ? error.message : String(error)));
  await database.mobileDelivery.updateMany({ where: { status: { in: ["PENDING", "ACCEPTED"] }, expiresAt: { lte: now } }, data: { status: "EXPIRED", payload: {}, tokenHash: null, receiptId: null, receiptCheckAt: null } });
  await database.mobileDelivery.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
  await pollMobileReceipts(database, now, send);
  const started = Date.now();
  const devices = await database.mobileDevice.findMany({ where: { enabled: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { status: "ACTIVE" } } }, take: 100, orderBy: { checkedAt: "asc" }, include: { credential: { include: { member: { include: { guild: true } } } } } });
  const eventCache = new Map<string, Promise<APIGuildScheduledEvent[]>>();
  const raidCache = new Map<string, Promise<(Awaited<ReturnType<typeof database.raid.findMany>>[number] & { signups?: { memberId: string }[] })[]>>();
  // Who is Interested in a Discord event, read once per tick and only for events with a reminder or change due.
  const interestedCache = new Map<string, Promise<Set<string> | null>>();
  for (const device of devices) {
    if (Date.now() - started > 20_000) break;
    try {
      const { member: owner } = device.credential;
      const member = await liveMember(database, client, owner.guildId, owner.guild.discordId, owner.discordUserId);
      if (!member) { failingSince.delete(device.id); continue; }
      if (!raidCache.has(owner.guildId)) raidCache.set(owner.guildId, database.raid.findMany({ where: { guildId: owner.guildId, status: "PLANNED", isTest: false, scheduledAt: { gte: now, lte: new Date(now.getTime() + 21 * 86_400_000) } }, orderBy: { scheduledAt: "asc" }, take: 50,
        include: { signups: { where: { status: { in: ["SIGNED_UP", "WAITLISTED", "MAYBE"] } }, select: { memberId: true } }, core: { select: { members: { select: { memberId: true } } } } } }));
      const raids = await raidCache.get(owner.guildId)!;
      const visible = [];
      for (const raid of raids) if (maySeeCoreRaid(raid, owner.id) && await canSeeRaid(member, raid.signupChannelId)) visible.push(raid);
      if (!eventCache.has(owner.guild.discordId)) eventCache.set(owner.guild.discordId, client.rest.get(Routes.guildScheduledEvents(owner.guild.discordId)) as Promise<APIGuildScheduledEvent[]>);
      const events = [];
      for (const event of await eventCache.get(owner.guild.discordId)!) if (event.guild_id === owner.guild.discordId && await canSeeRaid(member, event.channel_id)) events.push(event);
      const merged = mergeCalendarEvents(visible.map(r => ({ id: r.id, title: r.title.slice(0, 30), at: r.scheduledAt.toISOString(), core: null, note: "" })), events, now);
      const mine = new Set(visible.filter(raid => raid.signups?.some(signup => signup.memberId === owner.id)).map(raid => raid.id));
      const snapshot: Snapshot = Object.fromEntries(merged.map(r => [r.id, { title: r.title, at: r.at, revision: createHash("sha256").update(`${r.title}:${r.at}`).digest("hex"), ...(mine.has(r.id) ? { mine: true } : {}) }]));
      // When each raid was made: the bot's row, or a Discord event's snowflake. Only these can be announced as new.
      const created: Record<string, number> = {};
      for (const raid of visible) if (raid.createdAt instanceof Date) created[raid.id] = raid.createdAt.getTime();
      for (const event of events) { const at = snowflakeTime(event.id); if (at !== null) created[`discord:${event.id}`] = at; }
      // Losing channel access is not a cancellation and must not expose its title.
      const previous = device.snapshot as Snapshot;
      const failing = failingSince.get(device.id);
      const lastGood = failing?.generation === device.generation ? failing.since : device.checkedAt; // a new enrollment starts over
      const changes = mobileRaidChanges(previous, snapshot, now, created, lastGood instanceof Date ? lastGood : undefined);
      // A Discord event has no Guilded sign-up: "Interested" in Discord counts. Looked up only for the alerts that need it.
      for (const alert of changes) {
        if (!alert.raidId.startsWith("discord:") || alert.kind === "new") continue;
        const eventId = alert.raidId.slice(8);
        if (!interestedCache.has(eventId)) interestedCache.set(eventId, interestedUsers(client, owner.guild.discordId, eventId));
        const users = await interestedCache.get(eventId)!;
        alert.state = { ...alert.state, mine: !!users?.has(owner.discordUserId) };
      }
      await database.$transaction(async tx => {
        for (const alert of changes) {
          // `mine` is left out of the key: it says who gets the push, not which push it is.
          const identity = alert.kind === "reminder" ? { raidId: alert.raidId, kind: alert.kind, at: alert.state.at, ...(alert.lead ? { lead: alert.lead } : {}) }
            : { ...alert, state: { title: alert.state.title, at: alert.state.at, revision: alert.state.revision } };
          const key = createHash("sha256").update(JSON.stringify([device.generation, identity])).digest("hex");
          await tx.mobileDelivery.upsert({ where: { deviceId_eventKey: { deviceId: device.id, eventKey: key } }, create: { deviceId: device.id, eventKey: key, generation: device.generation, expiresAt: alert.kind === "reminder" ? new Date(alert.state.at) : new Date(Math.min(now.getTime() + 86_400_000, Date.parse(alert.state.at))), payload: alert as unknown as Prisma.InputJsonValue }, update: {} });
        }
        await tx.mobileDevice.updateMany({ where: { id: device.id, generation: device.generation, enabled: true }, data: { snapshot } });
      });
      failingSince.delete(device.id);
    } catch (error) {
      // Keep the previous snapshot and retry membership/API failures next tick.
      if (device.checkedAt instanceof Date && failingSince.get(device.id)?.generation !== device.generation) failingSince.set(device.id, { generation: device.generation, since: device.checkedAt });
      noteDeviceFailure(error);
    }
    finally { await database.mobileDevice.updateMany({ where: { id: device.id }, data: { checkedAt: now } }); }
  }
  const pending = await database.mobileDelivery.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: now }, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] }, take: 100, orderBy: { nextAttemptAt: "asc" } });
  for (const delivery of pending) {
    if (Date.now() - started > 40_000) break;
    const claim = await database.mobileDelivery.updateMany({ where: { id: delivery.id, status: "PENDING", OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] }, data: { lockedUntil: new Date(now.getTime() + 120_000), attempts: { increment: 1 } } });
    if (!claim.count) continue;
    try {
      const device = await database.mobileDevice.findUnique({ where: { id: delivery.deviceId }, include: { credential: { include: { member: { include: { guild: true } } } } } });
      const notice = delivery.payload as unknown as NoticeAlert | Alert;
      if (notice.kind === "help" || notice.kind === "spot" || notice.kind === "nudge" || notice.kind === "news" || notice.kind === "group" || notice.kind === "craft" || notice.kind === "drop" || notice.kind === "coming" || notice.kind === "bank" || notice.kind === "poll" || notice.kind === "application") {
        if (!device) { await drop(database, delivery.id); continue; }
        const outcome = await deliverNotice(database, client, device, delivery, notice, now, send);
        if (outcome === "drop") await drop(database, delivery.id);
        continue;
      }
      const alert = notice;
      if (!device?.enabled || !device.expoPushToken || device.generation !== delivery.generation || device.credential.revokedAt || device.credential.member.status !== "ACTIVE") { await drop(database, delivery.id); continue; }
      const owner = device.credential.member;
      const member = await liveMember(database, client, owner.guildId, owner.guild.discordId, owner.discordUserId);
      if (!member) { await drop(database, delivery.id); continue; }
      const discordEventId = alert.raidId.startsWith("discord:") ? alert.raidId.slice(8) : null;
      const event = discordEventId ? (await client.rest.get(Routes.guildScheduledEvents(owner.guild.discordId)) as APIGuildScheduledEvent[]).find(e => e.id === discordEventId && e.guild_id === owner.guild.discordId) : null;
      const raid = discordEventId ? null : await database.raid.findFirst({ where: { id: alert.raidId, guildId: owner.guildId, isTest: false }, include: { signups: { where: { memberId: owner.id }, select: { status: true, memberId: true }, take: 1 }, core: { select: { members: { where: { memberId: owner.id }, select: { memberId: true } } } } } });
      if (event && !await canSeeRaid(member, event.channel_id)) { await drop(database, delivery.id); continue; }
      if (raid && (!maySeeCoreRaid(raid, owner.id) || !await canSeeRaid(member, raid.signupChannelId))) { await drop(database, delivery.id); continue; }
      const valid = discordEventId
        ? alert.kind === "cancelled" ? !event || event.status === 4 : event?.status === 1 && new Date(event.scheduled_start_time).toISOString() === alert.state.at && event.name.slice(0, 30) === alert.state.title && Date.parse(alert.state.at) > now.getTime()
        : alert.kind === "cancelled" ? !raid || raid.status === "CANCELLED" : raid?.status === "PLANNED" && raid.scheduledAt.toISOString() === alert.state.at && raid.title.slice(0, 30) === alert.state.title && raid.scheduledAt > now;
      if (!valid) { await drop(database, delivery.id); continue; }
      // "Can't come" gets no reminder, as the app promises. Read at delivery time, so a late answer counts; changes and cancellations still arrive.
      if (alert.kind === "reminder" && raid?.signups?.[0]?.status === "CANCELLED") { await drop(database, delivery.id); continue; }
      // A new raid: only with the member's switch on, and not when they already answered it (they made it, or answered in Discord first).
      if (alert.kind === "new" && (device.newRaids === false || raid?.signups?.[0] || raid?.createdBy === owner.discordUserId)) { await drop(database, delivery.id); continue; }
      // Reminders, changes and cancellations only for a raid I signed up for (its answer now, or the snapshot's when the raid or Discord event is gone).
      const signedUp = raid ? isSignedUp(raid.signups?.[0]?.status) : alert.state.mine === true;
      const wanted = wantsRaidPush(alert.kind, signedUp, device);
      // The day-before reminder of a bot raid the member has not answered becomes the one "you have not answered" push of that raid
      // (never a second one: the claim row is unique per phone and raid, shared with an officer's reminder from the app).
      const wantsNudge = alert.kind === "reminder" && alert.lead === NUDGE_LEAD_MS && !!raid && !raid.signups?.[0] && device.raidNudges !== false;
      if (!wanted && !wantsNudge) { await drop(database, delivery.id); continue; }
      const stillEnabled = await database.mobileDevice.count({ where: { id: device.id, generation: delivery.generation, enabled: true, expoPushToken: device.expoPushToken, credential: { revokedAt: null, member: { status: "ACTIVE" } } } });
      if (!stillEnabled) { await drop(database, delivery.id); continue; }
      const fr = device.locale === "fr";
      const toStart = Math.max(1, Math.floor((Date.parse(alert.state.at) - now.getTime()) / 1000));
      // Claimed just before the send and given back when the send fails, so a retry is still the nudge and nothing is sent twice.
      const nudge = wantsNudge && await claimNudge(database, device.id, alert.raidId, "auto");
      // The nudge was already used (an officer's reminder): a member who is not signed up gets nothing more.
      if (!nudge && !wanted) { await drop(database, delivery.id); continue; }
      const response = await (nudge ? releaseOnFailure(database, device.id, alert.raidId) : <T>(work: Promise<T>) => work)(send("https://exp.host/--/api/v2/push/send", { method: "POST", headers: expoHeaders(), signal: AbortSignal.timeout(10_000), body: JSON.stringify({ to: device.expoPushToken, title: alert.state.title, body: raidAlertText(alert, fr, nudge), data: { type: "raid", guildDiscordId: owner.guild.discordId, raidId: alert.raidId, kind: nudge ? "nudge" : alert.kind }, sound: "default", channelId: "raids", ...(raidPushCategory(alert.kind, toStart) ? { categoryId: raidPushCategory(alert.kind, toStart) } : {}), ttl: alert.kind === "reminder" ? toStart : alert.kind === "new" ? Math.min(toStart, 86_400) : 86_400 }) }).then(async answer => {
        if (!answer.ok) throw new Error("push unavailable");
        const body = await answer.json() as { data?: { status?: string; id?: string; details?: { error?: string } } };
        if (body.data?.details?.error !== "DeviceNotRegistered" && (body.data?.status !== "ok" || !body.data.id)) throw new Error("push rejected");
        return body;
      }));
      const result = response;
      if (result.data?.details?.error === "DeviceNotRegistered") { await retireToken(database, device.id, device.generation, hashCompanionSecret(device.expoPushToken)); await drop(database, delivery.id); continue; }
      if (result.data?.status !== "ok" || !result.data.id) throw new Error("push rejected");
      await database.mobileDelivery.updateMany({ where: { id: delivery.id, status: "PENDING", generation: delivery.generation }, data: { status: "ACCEPTED", expiresAt: new Date(now.getTime() + 86_400_000), receiptId: result.data.id, receiptCheckAt: new Date(now.getTime() + 15 * 60_000), tokenHash: hashCompanionSecret(device.expoPushToken) } });
    } catch {
      await database.mobileDelivery.update({ where: { id: delivery.id }, data: { nextAttemptAt: new Date(now.getTime() + Math.min(3_600_000, 30_000 * 2 ** Math.min(delivery.attempts, 7))) } });
    } finally { await database.mobileDelivery.update({ where: { id: delivery.id }, data: { lockedUntil: null } }); }
  }
}
type DeliveryRow = { id: string; generation: number };
type DeviceRow = { id: string; enabled: boolean; expoPushToken: string | null; generation: number; locale: string; helpCalls: boolean; raidSpots: boolean; raidNudges?: boolean; helpChannel?: boolean; craftUpdates?: boolean; wishlistDrops?: boolean; bankUpdates?: boolean; newPolls?: boolean; newApplications?: boolean;
  groupJoins?: boolean; groupAccepted?: boolean; groupFull?: boolean; groupMatches?: boolean;
  credential: { revokedAt: Date | null; member: { id: string; guildId: string; discordUserId: string; status: string; guild: { discordId: string } } } };
/** A call for help older than this is not pushed any more (companion uploads can arrive a few minutes late). */
export const HELP_PUSH_FRESH_MS = 20 * 60_000;
/** The push text of a help call or an opened raid spot, in the phone's language. */
export function noticeText(notice: NoticeAlert, fr: boolean): { title: string; body: string } {
  if (notice.kind === "help") return {
    title: fr ? "Appel à l'aide" : "Call for help",
    body: fr ? `${cleanCharacterName(notice.character)} demande de l'aide à ${notice.zone}.` : `${cleanCharacterName(notice.character)} needs help in ${notice.zone}.`
  };
  if (notice.kind === "nudge") return { title: notice.state.title, body: nudgeText(fr) };
  if (notice.kind === "group") return { title: notice.title, body: groupPushText(notice, fr) };
  if (notice.kind === "news") return { title: notice.title, body: fr ? "Nouvelle annonce de la guilde. Touche pour la lire." : "New guild announcement. Tap to read it." };
  if (notice.kind === "craft") return craftPushText(notice, fr);
  if (notice.kind === "drop") return dropPushText(notice, fr);
  if (notice.kind === "bank") return bankPushText(notice, fr);
  if (notice.kind === "application") return { title: fr ? "Nouvelle candidature" : "New application",
    body: `${cleanCharacterName(notice.character)}${[notice.className, notice.role].filter(Boolean).length ? ` (${[notice.className, notice.role].filter(Boolean).join(", ")})` : ""}. ${fr ? "Touche pour l'examiner." : "Tap to review it."}`.slice(0, 180) };
  if (notice.kind === "poll") return { title: fr ? "Nouveau sondage de guilde" : "New guild poll", body: `${notice.question} ${fr ? "Touche pour voter." : "Tap to vote."}`.slice(0, 180) };
  if (notice.kind === "coming") return { title: fr ? "Du renfort arrive" : "Help is on the way",
    body: fr ? `${cleanCharacterName(notice.helper)} arrive pour t'aider à ${notice.zone}.` : `${cleanCharacterName(notice.helper)} is coming to help you in ${notice.zone}.` };
  return {
    title: notice.state.title,
    body: fr ? "Une place s'est libérée : tu es dans le raid." : "A spot opened up: you are in the raid."
  };
}
/** Phone page review 5: my craft request was claimed, or is done. */
export function craftPushText(notice: Extract<NoticeAlert, { kind: "craft" }>, fr: boolean): { title: string; body: string } {
  const item = `${notice.quantity > 1 ? `${notice.quantity} × ` : ""}${notice.item}`;
  const crafter = notice.crafter ? cleanCharacterName(notice.crafter) : null;
  if (notice.event === "claimed") return { title: fr ? "Demande d'artisanat prise" : "Craft request claimed",
    body: crafter ? (fr ? `${crafter} fabrique ton ${item}.` : `${crafter} is crafting your ${item}.`) : (fr ? `Un artisan fabrique ton ${item}.` : `A crafter is crafting your ${item}.`) };
  return { title: fr ? "Artisanat terminé" : "Craft done",
    body: fr ? `Ton ${item} est prêt. Regarde ton courrier ou organise un échange${crafter ? ` avec ${crafter}` : ""}.` : `Your ${item} is ready. Check your mail or arrange a trade${crafter ? ` with ${crafter}` : ""}.` };
}
/** Phone page review 11: an officer handled my bank request. */
export function bankPushText(notice: Extract<NoticeAlert, { kind: "bank" }>, fr: boolean): { title: string; body: string } {
  const what = `${notice.quantity} × ${notice.item}`;
  const title = notice.status === "APPROVED" ? (fr ? "Demande à la banque approuvée" : "Bank request approved")
    : notice.status === "FULFILLED" ? (fr ? "Demande à la banque remise" : "Bank request given") : (fr ? "Demande à la banque refusée" : "Bank request refused");
  const base = notice.status === "APPROVED" ? (fr ? `${what} : un officier va te le remettre.` : `${what}: an officer will hand it to you.`)
    : notice.status === "FULFILLED" ? (fr ? `${what} : un officier l'a marquée comme remise.` : `${what}: an officer marked it as given.`)
    : (fr ? `${what} : un officier a refusé.` : `${what}: an officer said no.`);
  return { title, body: notice.reply ? (fr ? `${base} « ${notice.reply} »` : `${base} "${notice.reply}"`).slice(0, 180) : base };
}

/** Phone page review 9: an item on my wishlist dropped and went to a guildmate. */
export function dropPushText(notice: Extract<NoticeAlert, { kind: "drop" }>, fr: boolean): { title: string; body: string } {
  const winner = notice.winner ? cleanCharacterName(notice.winner) : null;
  const where = notice.boss ? (fr ? ` sur ${notice.boss}` : ` from ${notice.boss}`) : "";
  return { title: fr ? "Un objet de ta liste est tombé" : "A wishlist item dropped",
    body: winner ? (fr ? `${notice.item}${where} est allé à ${winner}.` : `${notice.item}${where} went to ${winner}.`) : (fr ? `${notice.item}${where} a été donné.` : `${notice.item}${where} was given out.`) };
}
/** Finder stage 1: the body of a group finder push. */
export function groupPushText(notice: Extract<NoticeAlert, { kind: "group" }>, fr: boolean): string {
  const role = notice.role === "TANK" ? "Tank" : notice.role === "HEALER" ? (fr ? "Soigneur" : "Healer") : notice.role === "DPS" ? "DPS" : null;
  const name = notice.name ? cleanCharacterName(notice.name) : "?";
  switch (notice.event) {
    case "joined": return role ? (fr ? `${name} a rejoint ton groupe comme ${role}.` : `${name} joined your group as ${role}.`) : (fr ? `${name} a rejoint ton groupe.` : `${name} joined your group.`);
    case "accepted": return fr ? "Une place s'est libérée : tu es dans le groupe." : "A spot opened up: you are in the group.";
    case "full": return fr ? "Ton groupe est complet. Touche pour le voir." : "Your group is full. Tap to see it.";
    default: return fr ? "Un nouveau groupe correspond à ton filtre. Touche pour le voir." : "A new group fits your filter. Tap to see it.";
  }
}
const nudgeText = (fr: boolean) => fr ? "Tu n'as pas encore répondu pour ce raid. Touche pour répondre." : "You have not answered this raid yet. Tap to answer.";
/** The push text of a raid alert in the phone's language. `nudge`: the day-before reminder sent as the "not answered yet" push. */
export function raidAlertText(alert: Pick<Alert, "kind" | "lead">, fr: boolean, nudge = false): string {
  if (nudge) return nudgeText(fr);
  switch (alert.kind) {
    case "reminder": return alert.lead === 86_400_000 ? (fr ? "Le raid commence demain, dans 24 heures." : "Your raid starts in 24 hours.")
      : alert.lead === 7_200_000 ? (fr ? "Le raid commence dans 2 heures." : "Your raid starts in 2 hours.")
      : fr ? "Le raid commence dans moins d’une heure." : "Your raid starts within an hour.";
    case "cancelled": return fr ? "Ce raid est annulé." : "This raid was cancelled.";
    case "new": return fr ? "Nouveau raid publié. Touche pour le voir et répondre." : "A new raid was posted. Tap to see it and answer.";
    default: return fr ? "Les détails du raid ont changé." : "Raid details changed.";
  }
}
/**
 * Claims the one "not answered" push of this raid on this phone. False when it was already used (by the automatic push or an
 * officer's reminder): the caller then sends the plain reminder, or nothing.
 */
export async function claimNudge(database: Pick<PrismaClient, "mobileRaidNudge">, deviceId: string, raidId: string, source: "auto" | "officer"): Promise<boolean> {
  try { await database.mobileRaidNudge.create({ data: { deviceId, raidId, source } }); return true; }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return false;
    throw error;
  }
}
/** Wraps a send: a failed one gives the nudge claim back, so the retry can still be the nudge. */
function releaseOnFailure(database: Pick<PrismaClient, "mobileRaidNudge">, deviceId: string, raidId: string) {
  return async <T>(work: Promise<T>): Promise<T> => {
    try { return await work; }
    catch (error) { await database.mobileRaidNudge.deleteMany({ where: { deviceId, raidId, source: "auto" } }).catch(() => undefined); throw error; }
  };
}
/** The members Interested in a Discord event (up to 500), or null when Discord cannot say (the event was deleted, an outage). */
async function interestedUsers(client: Client, guildDiscordId: string, eventId: string): Promise<Set<string> | null> {
  try {
    const users = new Set<string>();
    let after: string | undefined;
    for (let page = 0; page < 5; page++) {
      const query = new URLSearchParams({ limit: "100", ...(after ? { after } : {}) });
      const rows = await client.rest.get(Routes.guildScheduledEventUsers(guildDiscordId, eventId), { query }) as { user?: { id?: string } }[];
      for (const row of rows) if (row.user?.id) users.add(row.user.id);
      if (rows.length < 100) break;
      after = rows.at(-1)?.user?.id;
      if (!after) break;
    }
    return users;
  } catch { return null; }
}
/** When a Discord object was made, from its snowflake id (null for anything that is not one). */
export function snowflakeTime(id: string): number | null {
  if (!/^\d{15,22}$/.test(id)) return null;
  return Number((BigInt(id) >> 22n) + 1_420_070_400_000n);
}
/** Sends one help or spot notice. "drop" when it no longer applies (switched off, call cleared or stale, raid gone); a failed send throws for a retry. */
async function deliverNotice(database: PrismaClient, client: Client, device: DeviceRow, delivery: DeliveryRow, notice: NoticeAlert, now: Date, send: typeof fetch): Promise<"sent" | "drop"> {
  if (!device.enabled || !device.expoPushToken || device.generation !== delivery.generation || device.credential.revokedAt || device.credential.member.status !== "ACTIVE") return "drop";
  if (notice.kind === "help" ? !device.helpCalls : notice.kind === "spot" ? !device.raidSpots : notice.kind === "nudge" ? device.raidNudges === false
    : notice.kind === "group" ? device[GROUP_SWITCH[notice.event]] === false : notice.kind === "craft" ? device.craftUpdates === false : notice.kind === "drop" ? device.wishlistDrops === false : notice.kind === "bank" ? device.bankUpdates === false : notice.kind === "poll" ? device.newPolls === false : notice.kind === "application" ? device.newApplications !== true : notice.kind === "coming" ? !device.helpCalls : false) return "drop";
  const owner = device.credential.member;
  const member = await liveMember(database, client, owner.guildId, owner.guild.discordId, owner.discordUserId);
  if (!member) return "drop";
  if (notice.kind === "help") {
    const call = await database.guildHelpCall.findFirst({ where: { id: notice.helpCallId, guildId: owner.guildId }, select: { clearedAt: true, calledAt: true } });
    if (!call || call.clearedAt || now.getTime() - call.calledAt.getTime() > HELP_PUSH_FRESH_MS) return "drop";
  } else if (notice.kind === "group") {
    const group = await database.dungeonGroup.findFirst({ where: { id: notice.groupId, guildId: owner.guildId }, select: { status: true, createdAt: true, signups: { where: { memberId: owner.id }, select: { status: true }, take: 1 } } });
    if (!group || group.status === "CLOSED" || now.getTime() > Date.parse(notice.at)) return "drop";
    if (notice.event === "accepted" && group.signups?.[0]?.status !== "SIGNED_UP") return "drop";
    if (notice.event === "match" && (group.status !== "OPEN" || group.signups?.[0])) return "drop";
  } else if (notice.kind === "craft") {
    // Still mine and still in that state (a claim given back or a cancel drops it).
    const row = await database.craftRequest.findFirst({ where: { id: notice.requestId, guildId: owner.guildId, requesterId: owner.id }, select: { status: true } });
    if (!row || (notice.event === "claimed" ? row.status !== "CLAIMED" && row.status !== "DONE" : row.status !== "DONE")) return "drop";
  } else if (notice.kind === "coming") {
    // Still my call and not cleared (an "all clear" before the push goes drops it).
    const call = await database.guildHelpCall.findFirst({ where: { id: notice.helpCallId, guildId: owner.guildId, memberId: owner.id }, select: { clearedAt: true, calledAt: true } });
    if (!call || call.clearedAt || now.getTime() - call.calledAt.getTime() > HELP_PUSH_FRESH_MS) return "drop";
  } else if (notice.kind === "drop") {
    // The award still stands (an undone award drops it).
    const row = await database.lootAward.findFirst({ where: { id: notice.awardId, guildId: owner.guildId }, select: { id: true } });
    if (!row) return "drop";
  } else if (notice.kind === "bank") {
    // Still in the state that was pushed (it can only move forward, so APPROVED then FULFILLED pushes twice, which is right).
    const row = await database.bankRequest.findFirst({ where: { id: notice.requestId, guildId: owner.guildId, memberId: owner.id }, select: { status: true } });
    if (!row || (notice.status === "APPROVED" ? row.status !== "APPROVED" : row.status !== notice.status)) return "drop";
  } else if (notice.kind === "application") {
    // Still waiting, and this phone's owner may review it now (officer, or officer of its core), checked live in Discord.
    const row = await database.application.findFirst({ where: { id: notice.applicationId, guildId: owner.guildId }, select: { status: true, coreId: true } });
    if (!row || row.status !== "PENDING") return "drop";
    const { reviewScopeFor } = await import("../mobile-v1/applications.js");
    const scope = await reviewScopeFor(client, database, owner.guildId, owner.guild.discordId, owner.discordUserId);
    if (!scope || !(scope.all || (row.coreId !== null && scope.coreIds.includes(row.coreId)))) return "drop";
  } else if (notice.kind === "poll") {
    // Still open (closed early, or past its end, drops it).
    const row = await database.poll.findFirst({ where: { id: notice.pollId, guildId: owner.guildId }, select: { closed: true, closesAt: true } });
    if (!row || row.closed || (row.closesAt && row.closesAt <= now)) return "drop";
  } else if (notice.kind === "news") {
    const row = await database.guildAnnouncement.findFirst({ where: { id: notice.announcementId, guildId: owner.guildId, deletedAt: null }, select: { id: true } });
    if (!row) return "drop";
  } else {
    const raid = await database.raid.findFirst({ where: { id: notice.raidId, guildId: owner.guildId, isTest: false }, select: { status: true, scheduledAt: true, signupChannelId: true, signups: { where: { memberId: owner.id }, select: { status: true }, take: 1 } } });
    if (!raid || raid.status !== "PLANNED" || raid.scheduledAt <= now || !await canSeeRaid(member, raid.signupChannelId)) return "drop";
    // An officer's reminder reaches only a member who still has not answered when it goes out.
    if (notice.kind === "nudge" && raid.signups?.[0]) return "drop";
  }
  const fr = device.locale === "fr";
  const text = noticeText(notice, fr);
  const data = notice.kind === "help"
    ? { type: "help", guildDiscordId: owner.guild.discordId }
    : notice.kind === "news" ? { type: "news", guildDiscordId: owner.guild.discordId, id: notice.announcementId }
    : notice.kind === "group" ? { type: "group", guildDiscordId: owner.guild.discordId, groupId: notice.groupId, event: notice.event }
    : notice.kind === "craft" ? { type: "craft", guildDiscordId: owner.guild.discordId, requestId: notice.requestId, event: notice.event }
    : notice.kind === "drop" ? { type: "drop", guildDiscordId: owner.guild.discordId }
    : notice.kind === "coming" ? { type: "help", guildDiscordId: owner.guild.discordId }
    : notice.kind === "bank" ? { type: "bank", guildDiscordId: owner.guild.discordId, requestId: notice.requestId }
    : notice.kind === "poll" ? { type: "poll", guildDiscordId: owner.guild.discordId, pollId: notice.pollId }
    : notice.kind === "application" ? { type: "application", guildDiscordId: owner.guild.discordId, applicationId: notice.applicationId }
    : { type: "raid", guildDiscordId: owner.guild.discordId, raidId: notice.raidId, kind: notice.kind };
  const ttl = notice.kind === "help" || notice.kind === "coming" ? 900 : notice.kind === "news" || notice.kind === "craft" || notice.kind === "bank" || notice.kind === "poll" || notice.kind === "application" ? 86_400 : notice.kind === "drop" ? 21_600 : notice.kind === "group" ? Math.max(1, Math.min(3_600, Math.floor((Date.parse(notice.at) - now.getTime()) / 1000))) : Math.max(1, Math.floor((Date.parse(notice.state.at) - now.getTime()) / 1000));
  const response = await send("https://exp.host/--/api/v2/push/send", { method: "POST", headers: expoHeaders(), signal: AbortSignal.timeout(10_000), body: JSON.stringify({ to: device.expoPushToken, ...text, data, sound: "default", channelId: (notice.kind === "help" || notice.kind === "coming") && device.helpChannel ? "help" : notice.kind === "news" ? "news" : "raids", ttl }) });
  if (!response.ok) throw new Error("push unavailable");
  const result = await response.json() as { data?: { status?: string; id?: string; details?: { error?: string } } };
  if (result.data?.details?.error === "DeviceNotRegistered") { await retireToken(database, device.id, device.generation, hashCompanionSecret(device.expoPushToken)); return "drop"; }
  if (result.data?.status !== "ok" || !result.data.id) throw new Error("push rejected");
  await database.mobileDelivery.updateMany({ where: { id: delivery.id, status: "PENDING", generation: delivery.generation }, data: { status: "ACCEPTED", expiresAt: new Date(now.getTime() + 86_400_000), receiptId: result.data.id, receiptCheckAt: new Date(now.getTime() + 15 * 60_000), tokenHash: hashCompanionSecret(device.expoPushToken) } });
  return "sent";
}

// One line at most every ten minutes, with a count. Only the error's class and code are logged: Prisma and Discord
// messages can echo arguments, and push tokens and member ids must never reach the logs.
const DEVICE_FAILURE_LOG_MS = 600_000;
let deviceFailures = 0, deviceFailureLoggedAt = 0;
export function noteDeviceFailure(error: unknown, at = Date.now(), log: (line: string) => void = console.warn): boolean {
  deviceFailures++;
  if (deviceFailureLoggedAt && at - deviceFailureLoggedAt < DEVICE_FAILURE_LOG_MS) return false;
  const name = error instanceof Error ? error.name : typeof error;
  const code = error && typeof error === "object" && "code" in error && /^[A-Za-z0-9_]{1,20}$/.test(String(error.code)) ? ` ${String(error.code)}` : "";
  log(`Mobile alerts: ${deviceFailures} device check${deviceFailures === 1 ? "" : "s"} failed and will be retried (latest: ${name}${code}).`);
  deviceFailures = 0;
  deviceFailureLoggedAt = at;
  return true;
}
async function drop(database: PrismaClient, id: string) { await database.mobileDelivery.update({ where: { id }, data: { status: "DROPPED", payload: {}, tokenHash: null, receiptId: null, receiptCheckAt: null } }); }

export function expoHeaders(accessToken = config.EXPO_ACCESS_TOKEN): Record<string, string> {
  return { "content-type": "application/json", ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) };
}
async function retireToken(database: PrismaClient, deviceId: string, generation: number, tokenHash: string) {
  const current = await database.mobileDevice.findUnique({ where: { id: deviceId }, select: { expoPushToken: true } });
  if (!current?.expoPushToken || hashCompanionSecret(current.expoPushToken) !== tokenHash) return;
  // Both predicates matter: a delayed receipt for the same OS token from a prior
  // enrollment must not turn off a newly approved enrollment.
  await database.mobileDevice.updateMany({ where: { id: deviceId, generation, expoPushToken: current.expoPushToken }, data: { enabled: false, expoPushToken: null, generation: { increment: 1 }, snapshot: {} } });
}

export async function pollMobileReceipts(database: PrismaClient, now = new Date(), send: typeof fetch = fetch) {
  const deliveries = await database.mobileDelivery.findMany({ where: { status: "ACCEPTED", receiptCheckAt: { lte: now }, expiresAt: { gt: now } }, take: 100 });
  if (!deliveries.length) return;
  try {
    const response = await send("https://exp.host/--/api/v2/push/getReceipts", { method: "POST", headers: expoHeaders(), signal: AbortSignal.timeout(10_000), body: JSON.stringify({ ids: deliveries.map(d => d.receiptId).filter(Boolean) }) });
    if (!response.ok) throw new Error("receipts unavailable");
    const answer = await response.json() as { data?: Record<string, { status: string; details?: { error?: string } }> };
    for (const delivery of deliveries) {
      const receipt = delivery.receiptId ? answer.data?.[delivery.receiptId] : null;
      if (!receipt) {
        await database.mobileDelivery.update({ where: { id: delivery.id }, data: { receiptCheckAt: new Date(now.getTime() + 5 * 60_000) } });
        continue;
      }
      if (receipt.status === "error" && receipt.details?.error === "DeviceNotRegistered" && delivery.tokenHash) await retireToken(database, delivery.deviceId, delivery.generation, delivery.tokenHash);
      await database.mobileDelivery.update({ where: { id: delivery.id }, data: { status: receipt.status === "ok" ? "SENT" : "REJECTED", deliveredAt: receipt.status === "ok" ? now : null, payload: {}, tokenHash: null, receiptId: null, receiptCheckAt: null } });
    }
  } catch {
    // No arbitrary provider messages or response bodies enter logs/diagnostics.
    await database.mobileDelivery.updateMany({ where: { id: { in: deliveries.map(d => d.id) }, status: "ACCEPTED" }, data: { receiptCheckAt: new Date(now.getTime() + 5 * 60_000) } });
  }
}
