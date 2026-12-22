import { MessageType, type Client, type Message } from "discord.js";
import { hostedPilot } from "../hosted-pilot.js";
import type { PrismaClient, RaidStatus } from "../generated/prisma/client.js";
import { PAST_RAID_POST_MS, stalePlannedBefore } from "./raid-post-cleanup.js";

// Raid sign-up channel cleanup (owner request, 22 Dec 2026: Québec Gold's inscriptions-raid). Officer switch, off by default:
// /automation raid-cleanup action:on (action:preview lists what would go and removes nothing).
// - Once a raid's date has passed, the bot's own sign-up post of that raid and members' posts written before that raid leave.
// - With no raid planned, members' posts older than a week leave.
// - Always kept: pinned posts, posts with a thread, other bots and webhooks, anything about a raid still coming (its sign-up post,
//   replies to it, and every post written since it was announced), and test raids.
// "Passed" uses the same clock as the sign-up post cleanup (raid-post-cleanup.ts): a day after the raid ended, or for a raid nobody
// ended, a day after it was six hours old. Only the posts go: raids, sign-ups and attendance stay in the database.
export const MEMBER_POST_IDLE_MS = 7 * 24 * 60 * 60_000;
/** Posts removed and pages read per server per pass (one pass every 6 hours), so a backlog clears over a few passes. */
export const RAID_SIGNUP_SWEEP_PER_PASS = 50;
const PAGES_PER_PASS = 5;
const PREVIEW_PAGES = 10;

type RaidRow = {
  id: string; status: RaidStatus; isTest: boolean; scheduledAt: Date; startedAt: Date | null; endedAt: Date | null; createdAt: Date;
  signupChannelId: string | null; signupMessageId: string | null; mirrorSignupChannelId: string | null; mirrorSignupMessageId: string | null;
  alliancePosts: { channelId: string; messageId: string }[];
};
export type RaidState = "upcoming" | "passed" | "kept";

/** Where a raid stands for this cleanup. "kept" (a test raid, a cancelled raid still ahead, a raid that ended less than a day ago) keeps its posts. */
export function raidState(raid: Pick<RaidRow, "status" | "isTest" | "scheduledAt" | "startedAt" | "endedAt">, now: Date): RaidState {
  if (raid.isTest) return "kept";
  const stale = stalePlannedBefore(now).getTime();
  if (raid.status === "COMPLETED") return (raid.endedAt ?? raid.startedAt ?? raid.scheduledAt).getTime() <= now.getTime() - PAST_RAID_POST_MS ? "passed" : "kept";
  const begun = (raid.startedAt ?? raid.scheduledAt).getTime();
  if (raid.status === "CANCELLED") return begun <= stale ? "passed" : "kept";
  return begun <= stale ? "passed" : "upcoming";
}

export type SweepPlan = {
  /** Members' posts written before this (the latest passed raid's start) go. Null: no passed raid in this channel. */
  passedBefore: number | null;
  /** When the earliest raid still coming was announced; posts since then stay. Null: no raid planned. */
  upcomingSince: number | null;
  /** Sign-up posts of raids that are not over: never removed, nor replies to them. */
  keepIds: Set<string>;
  /** Sign-up posts of passed raids. */
  passedIds: Set<string>;
  states: Map<string, RaidState>;
};

const messageIdsOf = (raid: RaidRow, channelId: string) => [
  raid.signupChannelId === channelId ? raid.signupMessageId : null,
  raid.mirrorSignupChannelId === channelId ? raid.mirrorSignupMessageId : null,
  ...raid.alliancePosts.filter((post) => post.channelId === channelId).map((post) => post.messageId)
].filter((id): id is string => !!id);

/** Pure: what the raids posted in this channel say about its posts. */
export function sweepPlan(raids: RaidRow[], channelId: string, now: Date): SweepPlan {
  const plan: SweepPlan = { passedBefore: null, upcomingSince: null, keepIds: new Set(), passedIds: new Set(), states: new Map() };
  for (const raid of raids) {
    const state = raidState(raid, now);
    plan.states.set(raid.id, state);
    const ids = messageIdsOf(raid, channelId);
    for (const id of ids) (state === "passed" ? plan.passedIds : plan.keepIds).add(id);
    // Posted here: posting a sign-up sets its channel with the post, and the channel stays after the past post is removed.
    const here = raid.signupChannelId === channelId || raid.mirrorSignupChannelId === channelId || raid.alliancePosts.some((post) => post.channelId === channelId);
    if (!here) continue;
    if (state === "passed") {
      const start = Math.max(raid.scheduledAt.getTime(), raid.startedAt?.getTime() ?? 0);
      plan.passedBefore = Math.max(plan.passedBefore ?? 0, start);
    } else if (state === "upcoming") {
      plan.upcomingSince = Math.min(plan.upcomingSince ?? Infinity, raid.createdAt.getTime());
    }
  }
  return plan;
}

type Post = Pick<Message, "id" | "author" | "pinned" | "hasThread" | "type" | "webhookId" | "createdTimestamp" | "components" | "reference">;

// The raid a bot post belongs to, read from its buttons: sign-up (raidsignup:), alliance copy (rally:s:) or the Officer button (offt:raid:).
const RAID_BUTTON = /^(?:raidsignup:|rally:s:|offt:raid:)([^:]+):/;
export function raidIdOfPost(message: Pick<Post, "components">): string | null {
  for (const row of message.components) {
    for (const part of "components" in row ? row.components : []) {
      const id = "customId" in part && typeof part.customId === "string" ? RAID_BUTTON.exec(part.customId)?.[1] : undefined;
      if (id) return id;
    }
  }
  return null;
}

/**
 * Pure: "bot" for the bot's sign-up post of a passed (or deleted) raid, "member" for a member's post this cleanup removes, null to keep.
 * `states` may also hold raids looked up by a post's button ("missing" when the raid no longer exists).
 */
export function sweepVerdict(message: Post, botId: string, plan: SweepPlan, now: Date, missing: ReadonlySet<string> = new Set()): "bot" | "member" | null {
  if (message.pinned || message.hasThread || message.webhookId) return null;
  if (message.type !== MessageType.Default && message.type !== MessageType.Reply) return null;
  if (plan.keepIds.has(message.id)) return null;
  const replyTo = message.reference?.messageId;
  if (replyTo && plan.keepIds.has(replyTo)) return null;
  if (message.author.id === botId) {
    if (plan.passedIds.has(message.id)) return "bot";
    const raidId = raidIdOfPost(message);
    if (!raidId) return null;
    if (plan.states.get(raidId) === "passed") return "bot";
    // A raid deleted since (its post was never cleaned): only once the post is past the usual day.
    return missing.has(raidId) && message.createdTimestamp <= now.getTime() - PAST_RAID_POST_MS ? "bot" : null;
  }
  if (message.author.bot) return null;
  if (plan.upcomingSince !== null && message.createdTimestamp >= plan.upcomingSince) return null;
  if (plan.passedBefore !== null && message.createdTimestamp < plan.passedBefore) return "member";
  return plan.upcomingSince === null && message.createdTimestamp <= now.getTime() - MEMBER_POST_IDLE_MS ? "member" : null;
}

type Db = Pick<PrismaClient, "guildSettings" | "raid" | "raidAlliancePost">;
const RAID_SELECT = {
  id: true, status: true, isTest: true, scheduledAt: true, startedAt: true, endedAt: true, createdAt: true,
  signupChannelId: true, signupMessageId: true, mirrorSignupChannelId: true, mirrorSignupMessageId: true,
  alliancePosts: { select: { channelId: true, messageId: true } }
} as const;

/** The raids that can have posts in this channel: this guild's recent and coming raids, and alliance raids copied here. */
export async function loadSweepPlan(database: Db, guildId: string, channelId: string, now: Date): Promise<SweepPlan> {
  const since = new Date(now.getTime() - 90 * 24 * 60 * 60_000);
  const own = await database.raid.findMany({ where: { guildId, OR: [{ scheduledAt: { gte: since } }, { status: { in: ["PLANNED", "ACTIVE"] } }] }, select: RAID_SELECT });
  const copies = await database.raidAlliancePost.findMany({ where: { guildId, channelId }, select: { raid: { select: RAID_SELECT } } });
  const raids = new Map(own.map((raid) => [raid.id, raid as RaidRow]));
  for (const copy of copies) if (!raids.has(copy.raid.id)) raids.set(copy.raid.id, copy.raid as RaidRow);
  return sweepPlan([...raids.values()], channelId, now);
}

export type SweptPost = { id: string; kind: "bot" | "member"; authorId: string; createdAt: Date };
type Channel = { messages: { fetch(options: { limit: number; before?: string; cache: boolean }): Promise<{ size: number; values(): IterableIterator<Message>; last(): Message | undefined }> } };

/** Reads the channel from the newest post back. Removes what sweepVerdict picks only when `apply` is set; a preview removes nothing. */
export async function sweepChannel(channel: Channel, database: Db, plan: SweepPlan, botId: string, now: Date,
  options: { apply: boolean; before?: string | undefined; pages?: number; limit?: number }): Promise<{ posts: SweptPost[]; last?: string; done: boolean }> {
  const posts: SweptPost[] = [];
  const missing = new Set<string>();
  const limit = options.limit ?? RAID_SIGNUP_SWEEP_PER_PASS;
  let before = options.before, done = false;
  for (let page = 0; page < (options.pages ?? PAGES_PER_PASS) && posts.length < limit; page++) {
    const messages = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}), cache: false });
    const list = [...messages.values()];
    // Raids named by a bot post's button and not loaded yet: looked up once per page, to tell a deleted raid from an older one.
    const unknown = [...new Set(list.filter((message) => message.author.id === botId).map(raidIdOfPost).filter((id): id is string => !!id && !plan.states.has(id)))];
    if (unknown.length) {
      const found = await database.raid.findMany({ where: { id: { in: unknown } }, select: { id: true, status: true, isTest: true, scheduledAt: true, startedAt: true, endedAt: true } });
      for (const raid of found) plan.states.set(raid.id, raidState(raid, now));
      for (const id of unknown) if (!plan.states.has(id)) missing.add(id);
    }
    for (const message of list) {
      if (posts.length >= limit) break;
      before = message.id;
      const kind = sweepVerdict(message, botId, plan, now, missing);
      if (!kind) continue;
      if (options.apply) {
        // 10008: already gone.
        try { await message.delete(); } catch (error) { if ((error as { code?: unknown }).code !== 10008) throw error; }
        console.info(`Raid signup cleanup: removed ${kind} post ${message.id} by ${message.author.id} from ${new Date(message.createdTimestamp).toISOString()}`);
      }
      posts.push({ id: message.id, kind, authorId: message.author.id, createdAt: new Date(message.createdTimestamp) });
    }
    // The end of the channel, read to its last post: the next pass starts again from the newest.
    if (messages.size < 100 && (!list.length || before === list[list.length - 1]!.id)) { done = true; break; }
  }
  return { posts, ...(before ? { last: before } : {}), done };
}

/** Officer log lines for what was removed (or would be). Names without pinging. */
export function sweepSummary(posts: SweptPost[], channelId: string, lang: "en" | "fr", preview = false): string {
  const members = posts.filter((post) => post.kind === "member").length, bots = posts.length - members;
  const head = lang === "fr"
    ? `🧹 ${preview ? "Aperçu du nettoyage" : "Nettoyage"} des inscriptions de raid (<#${channelId}>) : ${posts.length} message(s) ${preview ? "seraient retirés" : "retiré(s)"} (${members} de membres, ${bots} du bot). Épinglés et raids à venir gardés.`
    : `🧹 Raid sign-up ${preview ? "cleanup preview" : "cleanup"} (<#${channelId}>): ${posts.length} post(s) ${preview ? "would be removed" : "removed"} (${members} from members, ${bots} from the bot). Pins and coming raids kept.`;
  const lines = posts.slice(0, 15).map((post) => `• <@${post.authorId}> · <t:${Math.floor(post.createdAt.getTime() / 1000)}:d>${post.kind === "bot" ? (lang === "fr" ? " · inscription de raid passé" : " · past raid sign-up") : ""}`);
  if (posts.length > 15) lines.push(lang === "fr" ? `… et ${posts.length - 15} autre(s)` : `… and ${posts.length - 15} more`);
  return [head, ...lines].join("\n").slice(0, 1950);
}

// Where the next pass continues in each channel. Lost on restart, which only means starting again from the newest post.
const cursors = new Map<string, string>();
let running = false;

/** The scheduled pass (every 6 hours, beside the sign-up post cleanup). Only servers that switched it on. */
export async function sweepRaidSignups(client: Client, database: Db, now = new Date()): Promise<number> {
  if (running || !client.user) return 0;
  running = true;
  let total = 0;
  try {
    const rows = await database.guildSettings.findMany({
      where: { raidSignupCleanupEnabled: true, raidSignupChannelId: { not: null } },
      select: { guildId: true, raidSignupChannelId: true, logChannelId: true, language: true, guild: { select: { discordId: true } } }
    });
    for (const row of rows) {
      const id = row.raidSignupChannelId, guild = client.guilds.cache.get(row.guild.discordId);
      if (!id || !guild || !hostedPilot.allows(row.guild.discordId)) continue;
      try {
        const channel = await guild.channels.fetch(id);
        if (!channel?.isTextBased()) continue;
        const plan = await loadSweepPlan(database, row.guildId, id, now);
        const result = await sweepChannel(channel as unknown as Channel, database, plan, client.user.id, now, { apply: true, before: cursors.get(id) });
        if (result.done || !result.last) cursors.delete(id); else cursors.set(id, result.last);
        total += result.posts.length;
        if (result.posts.length && row.logChannelId) {
          const log = await guild.channels.fetch(row.logChannelId).catch(() => null);
          if (log?.isTextBased() && "send" in log) await log.send({ content: sweepSummary(result.posts, id, row.language === "fr" ? "fr" : "en"), allowedMentions: { parse: [] } }).catch((error: unknown) => console.warn("Could not log the raid signup cleanup", error));
        }
      } catch (error) {
        if ((error as { code?: unknown }).code === 10003) { cursors.delete(id); continue; }
        // The cursor stays where it was, so a permission or network fault is retried from there.
        console.warn(`Could not clean the raid signup channel ${id}`, error);
      }
    }
    return total;
  } finally { running = false; }
}

/** /automation raid-cleanup action:preview: what the next passes would remove, read from the newest post back. Removes nothing. */
export async function previewRaidSignupSweep(channel: Channel, database: Db, guildId: string, channelId: string, botId: string, now = new Date()): Promise<SweptPost[]> {
  const plan = await loadSweepPlan(database, guildId, channelId, now);
  return (await sweepChannel(channel, database, plan, botId, now, { apply: false, pages: PREVIEW_PAGES, limit: PREVIEW_PAGES * 100 })).posts;
}

