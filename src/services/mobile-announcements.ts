import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { NoticeAlert } from "./mobile-alerts.js";

// Phone app 1.0: officer announcements. An officer writes a short announcement in the app; it is saved, posted to the guild's
// announcements channel (GuildSettings.notifyChannelId) and optionally pushed to members' phones. One-way: no replies. Members of
// the guild read the last 30; officers write and delete. The officer check is passed in (a live Discord role check), never trusted from the body.

type Db = Pick<PrismaClient, "member" | "guildAnnouncement" | "mobileDevice" | "mobileDelivery">;

export const TITLE_MAX = 80;
export const BODY_MAX = 1000;
export const LIST_MAX = 30;
/** Announcements per guild per day (a deleted one still counts, so delete and repost cannot get around it). */
export const DAILY_MAX = 5;
const GUILD_ID = /^\d{5,30}$/;
const ID = /^[A-Za-z0-9_-]{8,40}$/;

export interface AnnouncementRow { id: string; title: string; body: string; author: string | null; pushed: boolean; createdAt: string; mine: boolean; pinned?: boolean; editedAt?: string | null }
export type Failure = { status: number; error: string };
export type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure };
const fail = (status: number, error: string): { ok: false; failure: Failure } => ({ ok: false, failure: { status, error } });

async function memberOf(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

/** The last 30 announcements of the guild, newest first, for one of its members; null for anyone else. */
export async function announcementsFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true): Promise<{ announcements: AnnouncementRow[] } | null> {
  const member = await memberOf(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  // Page review 12: the pinned announcement first, then newest first.
  const rows = await database.guildAnnouncement.findMany({ where: { guildId: member.guildId, deletedAt: null }, orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], take: LIST_MAX });
  const authors = await database.member.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.authorMemberId))] } }, select: { id: true, displayName: true } });
  const names = new Map(authors.map((a) => [a.id, a.displayName ?? null]));
  return { announcements: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, author: names.get(r.authorMemberId) ?? null, pushed: r.pushed, createdAt: r.createdAt.toISOString(), mine: r.authorMemberId === member.id,
    pinned: r.pinnedAt != null, editedAt: r.editedAt?.toISOString() ?? null })) };
}

export interface PostEffects {
  /** Post to the guild's announcements channel. Returns the message to remember, or null (no channel, no permission). Never throws to the caller. */
  post: (guildId: string, announcement: { title: string; body: string }) => Promise<{ channelId: string; messageId: string } | null>;
}

/** Clean title and text from a request body, or the reason it is refused. */
export function parseAnnouncement(body: Record<string, unknown> | null): Result<{ title: string; text: string; push: boolean }> {
  if (!body) return fail(400, "Send the announcement as JSON.");
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  const clean = (value: unknown) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "";
  const title = clean(body["title"]).replace(/\s+/g, " ");
  const text = clean(body["body"]);
  if (!title) return fail(400, "Add a title.");
  if (!text) return fail(400, "Add the announcement text.");
  if (title.length > TITLE_MAX) return fail(400, `The title is limited to ${TITLE_MAX} characters.`);
  if (text.length > BODY_MAX) return fail(400, `The text is limited to ${BODY_MAX} characters.`);
  return { ok: true, value: { title, text, push: body["push"] === true } };
}

/**
 * Saves one announcement from an officer. `isOfficer` is the live Discord check (officer permission) for this guild.
 * Posts to Discord and queues the push as side effects: neither fails the answer.
 */
export async function postAnnouncement(database: Db, discordUserId: string, body: Record<string, unknown> | null, options: { allows?: (id: string) => boolean; isOfficer: (guildDiscordId: string) => Promise<boolean>; effects?: PostEffects; now?: Date }): Promise<Result<{ announcement: AnnouncementRow; pushedTo: number }>> {
  const now = options.now ?? new Date();
  const member = await memberOf(database, discordUserId, body?.["guildDiscordId"], options.allows ?? (() => true));
  if (!member) return fail(404, "Guild not found.");
  if (!await options.isOfficer(body!["guildDiscordId"] as string)) return fail(403, "Only officers can post announcements.");
  const parsed = parseAnnouncement(body);
  if (!parsed.ok) return parsed;
  const { title, text, push } = parsed.value;
  const today = await database.guildAnnouncement.count({ where: { guildId: member.guildId, createdAt: { gt: new Date(now.getTime() - 86_400_000) } } });
  if (today >= DAILY_MAX) return fail(429, `A guild can post ${DAILY_MAX} announcements a day. Try again tomorrow.`);
  const row = await database.guildAnnouncement.create({ data: { guildId: member.guildId, authorMemberId: member.id, title, body: text, pushed: push } });
  let posted: { channelId: string; messageId: string } | null = null;
  try { posted = await options.effects?.post(member.guildId, { title, body: text }) ?? null; } catch { /* the app copy is saved; Discord is best effort */ }
  if (posted) await database.guildAnnouncement.update({ where: { id: row.id }, data: { discordChannelId: posted.channelId, discordMessageId: posted.messageId } }).catch(() => undefined);
  let pushedTo = 0;
  if (push) { try { pushedTo = await queueAnnouncementPush(database, { id: row.id, guildId: member.guildId, authorMemberId: member.id, title, createdAt: row.createdAt ?? now }, now); } catch { pushedTo = 0; } }
  return { ok: true, value: { pushedTo, announcement: { id: row.id, title, body: text, author: null, pushed: push, createdAt: (row.createdAt ?? now).toISOString(), mine: true } } };
}

/** One push per member phone with alerts on (the author's own phone is skipped). The send itself is runMobileAlerts, which re-checks the announcement still exists. */
export async function queueAnnouncementPush(database: Pick<Db, "mobileDevice" | "mobileDelivery">, announcement: { id: string; guildId: string; authorMemberId: string; title: string; createdAt: Date }, now = new Date()): Promise<number> {
  const devices = await database.mobileDevice.findMany({
    where: { enabled: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { guildId: announcement.guildId, status: "ACTIVE", isTest: false, id: { not: announcement.authorMemberId } } } },
    select: { id: true, generation: true }, take: 1000
  });
  const notice: NoticeAlert = { kind: "news", announcementId: announcement.id, title: announcement.title.slice(0, 80), at: announcement.createdAt.toISOString() };
  for (const device of devices) {
    const eventKey = createHash("sha256").update(JSON.stringify([device.generation, { kind: "news", id: announcement.id }])).digest("hex");
    await database.mobileDelivery.upsert({
      where: { deviceId_eventKey: { deviceId: device.id, eventKey } },
      create: { deviceId: device.id, eventKey, generation: device.generation, expiresAt: new Date(now.getTime() + 86_400_000), payload: notice as unknown as Prisma.InputJsonValue },
      update: {}
    });
  }
  return devices.length;
}

/** An officer removes an announcement: gone from the app at once; the Discord message is deleted best effort. */
export async function deleteAnnouncement(database: Db, discordUserId: string, body: Record<string, unknown> | null, options: { allows?: (id: string) => boolean; isOfficer: (guildDiscordId: string) => Promise<boolean>; removePost?: (post: { channelId: string; messageId: string }) => Promise<void> }): Promise<Result<{ deleted: true }>> {
  const member = await memberOf(database, discordUserId, body?.["guildDiscordId"], options.allows ?? (() => true));
  if (!member) return fail(404, "Guild not found.");
  if (!await options.isOfficer(body!["guildDiscordId"] as string)) return fail(403, "Only officers can delete announcements.");
  const id = body?.["id"];
  if (typeof id !== "string" || !ID.test(id)) return fail(400, "Pick an announcement to delete.");
  const row = await database.guildAnnouncement.findFirst({ where: { id, guildId: member.guildId, deletedAt: null } });
  if (!row) return fail(404, "That announcement is already gone.");
  await database.guildAnnouncement.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
  if (row.discordChannelId && row.discordMessageId) await options.removePost?.({ channelId: row.discordChannelId, messageId: row.discordMessageId }).catch(() => undefined);
  return { ok: true, value: { deleted: true } };
}

/**
 * Phone page review 12 (22 Dec 2026, Kevin: "All 6"): an officer keeps one announcement at the top of News, or takes it down.
 * One pin per guild: pinning another moves the pin.
 */
export async function pinAnnouncement(database: Db, discordUserId: string, body: Record<string, unknown> | null, options: { allows?: (id: string) => boolean; isOfficer: (guildDiscordId: string) => Promise<boolean>; now?: Date }): Promise<Result<{ pinned: boolean }>> {
  const member = await memberOf(database, discordUserId, body?.["guildDiscordId"], options.allows ?? (() => true));
  if (!member) return fail(404, "Guild not found.");
  if (!await options.isOfficer(body!["guildDiscordId"] as string)) return fail(403, "Only officers can pin announcements.");
  const id = body?.["id"];
  if (typeof id !== "string" || !ID.test(id) || typeof body?.["pinned"] !== "boolean") return fail(400, "Pick an announcement to pin.");
  const row = await database.guildAnnouncement.findFirst({ where: { id, guildId: member.guildId, deletedAt: null }, select: { id: true } });
  if (!row) return fail(404, "That announcement is gone.");
  const pinned = body["pinned"] === true;
  if (pinned) await database.guildAnnouncement.updateMany({ where: { guildId: member.guildId, pinnedAt: { not: null }, id: { not: row.id } }, data: { pinnedAt: null } });
  await database.guildAnnouncement.update({ where: { id: row.id }, data: { pinnedAt: pinned ? options.now ?? new Date() : null } });
  return { ok: true, value: { pinned } };
}

/**
 * Phone page review 12: an officer corrects an announcement's title or text. The Discord post is edited best effort; no second push
 * goes out (members who got the first one open the corrected text).
 */
export async function editAnnouncement(database: Db, discordUserId: string, body: Record<string, unknown> | null, options: { allows?: (id: string) => boolean; isOfficer: (guildDiscordId: string) => Promise<boolean>; editPost?: (post: { channelId: string; messageId: string }, announcement: { title: string; body: string }) => Promise<void>; now?: Date }): Promise<Result<{ announcement: AnnouncementRow }>> {
  const member = await memberOf(database, discordUserId, body?.["guildDiscordId"], options.allows ?? (() => true));
  if (!member) return fail(404, "Guild not found.");
  if (!await options.isOfficer(body!["guildDiscordId"] as string)) return fail(403, "Only officers can edit announcements.");
  const id = body?.["id"];
  if (typeof id !== "string" || !ID.test(id)) return fail(400, "Pick an announcement to edit.");
  const parsed = parseAnnouncement(body);
  if (!parsed.ok) return parsed;
  const row = await database.guildAnnouncement.findFirst({ where: { id, guildId: member.guildId, deletedAt: null } });
  if (!row) return fail(404, "That announcement is gone.");
  const now = options.now ?? new Date();
  const { title, text } = parsed.value;
  await database.guildAnnouncement.update({ where: { id: row.id }, data: { title, body: text, editedAt: now } });
  if (row.discordChannelId && row.discordMessageId) await options.editPost?.({ channelId: row.discordChannelId, messageId: row.discordMessageId }, { title, body: text }).catch(() => undefined);
  return { ok: true, value: { announcement: { id: row.id, title, body: text, author: null, pushed: row.pushed, createdAt: row.createdAt.toISOString(), mine: row.authorMemberId === member.id, pinned: row.pinnedAt != null, editedAt: now.toISOString() } } };
}
