import { SnowflakeUtil, type Client, type Message } from "discord.js";
import { hostedPilot } from "../hosted-pilot.js";
import type { PrismaClient } from "../generated/prisma/client.js";

// Hall-of-fame channel cleanup (owner request, 28 Dec 2026: Québec Gold's palmarès, "cleaned more often so [we] see the actual pinned
// leaderboards and weekly MVP should stay longer than basic achievements"). Officer switch, off by default:
// /automation honors-cleanup action:on (action:preview counts what would go and removes nothing).
// - Everyday cards (achievements, badges, promotions, bank donors) leave after `cleanupKeepDays` days (2 by default).
// - Bigger moments (raid boss kills, Hardcore deaths, the server's anniversary) leave after a week.
// - The weekly MVP stays until the next one is posted, so there is always one: older weeks leave.
// - Where officers gave the weekly MVP and the monthly top 3 their own channel (awardsChannelId), only replaced weekly MVPs leave it.
// - Always kept: pinned posts, posts with a thread, the monthly podium, anyone else's posts, and any post this file does not recognise.
// A post is recognised by the delivery it came from (the job id every queued post carries, or the badge's stored message id), never by
// its wording. Only the posts go: achievements, ranks, badges and MVP titles stay in the database.
export const DEFAULT_KEEP_DAYS = 2;
export const MAX_KEEP_DAYS = 14;
/** A boss kill, a Hardcore death or the anniversary; also the least a replaced weekly MVP stays. */
export const MOMENT_KEEP_DAYS = 7;
/** Posts removed and pages read per server per pass (one pass every 6 hours). */
export const HONORS_POSTS_PER_PASS = 50;
const PAGES = 5;
const DAY_MS = 86_400_000;

type Keep = "everyday" | "moment" | "weekly";
/** Delivery key prefix, how long the post stays, and its name in the preview. */
const KINDS = [
  { prefix: "achievement-unlock:", keep: "everyday", en: "achievement cards", fr: "cartes de succès" },
  { prefix: "raid-achievement:", keep: "everyday", en: "achievement cards", fr: "cartes de succès" },
  { prefix: "promotion-congrats:", keep: "everyday", en: "promotion cards", fr: "cartes de promotion" },
  { prefix: "bank-donation:", keep: "everyday", en: "bank donor cards", fr: "cartes de dons à la banque" },
  { prefix: "raid-kill:", keep: "moment", en: "raid boss kills", fr: "boss de raid vaincus" },
  { prefix: "hardcore-death:", keep: "moment", en: "Hardcore deaths", fr: "morts Hardcore" },
  { prefix: "server-anniversary:", keep: "moment", en: "server anniversary", fr: "anniversaire du serveur" },
  { prefix: "community-week:", keep: "weekly", en: "earlier weekly MVP posts", fr: "anciens MVP de la semaine" }
] as const satisfies readonly { prefix: string; keep: Keep; en: string; fr: string }[];
const BADGE = { keep: "everyday", en: "points badges", fr: "insignes de points" } as const;

export interface HonorsKind { keep: Keep; en: string; fr: string; /** Weekly MVP only: the week it announces ("YYYY-MM-DD"). */ week?: string }

/** What a delivery key posted, or null for anything this cleanup leaves alone (the monthly podium, notices, reports). */
export function honorsKind(key: string): HonorsKind | null {
  const kind = KINDS.find((row) => key.startsWith(row.prefix));
  if (!kind) return null;
  return { keep: kind.keep, en: kind.en, fr: kind.fr, ...(kind.keep === "weekly" ? { week: key.slice(kind.prefix.length) } : {}) };
}

type Post = Pick<Message, "id" | "author" | "pinned" | "hasThread" | "createdTimestamp" | "embeds" | "attachments">;
const CARD_FILE = /^guilded-card-([A-Za-z0-9]+)(?:-\d+)?\.png$/;
const DELIVERY_LINK = /\/\?delivery=([A-Za-z0-9]+)$/;

/** The delivery a bot post came from: its card file's name (discord-jobs.ts cardFileName) or the invisible link of its embed. */
export function deliveryIdOf(message: Pick<Post, "embeds" | "attachments">): string | null {
  for (const file of message.attachments.values()) {
    const id = CARD_FILE.exec(file.name ?? "")?.[1];
    if (id) return id;
  }
  for (const embed of message.embeds) {
    const id = DELIVERY_LINK.exec(embed.url ?? "")?.[1];
    if (id) return id;
  }
  return null;
}

/** Pure: may this post leave now? `latestWeek` is the newest weekly MVP seen in the channel. */
export function honorsPostExpired(message: Post, botId: string, kind: HonorsKind | null, latestWeek: string | null, keepDays: number, now: Date): boolean {
  if (!kind || message.author.id !== botId || message.pinned || message.hasThread) return false;
  const age = now.getTime() - message.createdTimestamp;
  if (kind.keep === "everyday") return age >= keepDays * DAY_MS;
  // The current week's MVP stays however old it is; an earlier one leaves once a newer one is up and it had its own week.
  if (kind.keep === "weekly" && !(kind.week && latestWeek && kind.week < latestWeek)) return false;
  return age >= MOMENT_KEEP_DAYS * DAY_MS;
}

type Db = Pick<PrismaClient, "communityHonors" | "discordJob" | "communityBadge">;
type Channel = { messages: { fetch(options: { limit: number; before?: string; cache: boolean }): Promise<{ size: number; values(): IterableIterator<Message> }> } };
export interface HonorsSweep { /** Posts read. */ read: number; removed: { id: string; kind: HonorsKind }[]; /** The newest weekly MVP known, in this channel or passed in. */ latestWeek?: string | null }

/** What each of the bot's posts is, from the stored deliveries and badges. Only finished deliveries of this server count. */
async function kindsOf(database: Db, guildId: string, posts: readonly Message[]): Promise<Map<string, HonorsKind>> {
  const deliveries = new Map(posts.flatMap((post) => { const id = deliveryIdOf(post); return id ? [[post.id, id] as const] : []; }));
  const rest = posts.filter((post) => !deliveries.has(post.id)).map((post) => post.id);
  const [jobs, badges] = await Promise.all([
    deliveries.size ? database.discordJob.findMany({ where: { guildId, id: { in: [...new Set(deliveries.values())] }, status: "DONE" }, select: { id: true, key: true } }) : [],
    rest.length ? database.communityBadge.findMany({ where: { messageId: { in: rest }, delivery: "SENT", season: { guildId } }, select: { messageId: true } }) : []
  ]);
  const keys = new Map(jobs.map((job) => [job.id, job.key]));
  const kinds = new Map<string, HonorsKind>();
  for (const [postId, jobId] of deliveries) {
    const kind = honorsKind(keys.get(jobId) ?? "");
    if (kind) kinds.set(postId, kind);
  }
  for (const badge of badges) if (badge.messageId) kinds.set(badge.messageId, BADGE);
  return kinds;
}

/** Reads the channel's newest posts and removes the expired ones, oldest first. Without `apply` it only says which would go. */
export async function sweepHonorsChannel(channel: Channel, database: Db, guildId: string, botId: string, keepDays: number, now: Date,
  options: { apply: boolean; limit?: number; /** Tells another channel's short-lived posts apart (recap-channel.ts); this channel's kinds without it. */ kinds?: typeof kindsOf;
    /** The newest weekly MVP of the other channel. */ latestWeek?: string | null }): Promise<HonorsSweep> {
  const posts: Message[] = [];
  let before: string | undefined;
  for (let page = 0; page < PAGES; page++) {
    const messages = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}), cache: false });
    const list = [...messages.values()];
    posts.push(...list);
    before = list[list.length - 1]?.id;
    if (messages.size < 100 || !before) break;
  }
  const kinds = await (options.kinds ?? kindsOf)(database, guildId, posts.filter((post) => post.author.id === botId));
  const latestWeek = [...kinds.values()].reduce<string | null>((latest, kind) => kind.week && (!latest || kind.week > latest) ? kind.week : latest, options.latestWeek ?? null);
  const expired = posts.filter((post) => honorsPostExpired(post, botId, kinds.get(post.id) ?? null, latestWeek, keepDays, now))
    .sort((a, b) => a.createdTimestamp - b.createdTimestamp).slice(0, options.limit ?? HONORS_POSTS_PER_PASS);
  const removed: HonorsSweep["removed"] = [];
  for (const post of expired) {
    // 10008: already gone.
    if (options.apply) await post.delete().catch((error: unknown) => { if ((error as { code?: unknown }).code !== 10008) throw error; });
    removed.push({ id: post.id, kind: kinds.get(post.id)! });
  }
  return { read: posts.length, removed, latestWeek };
}

/** The channel chosen for the weekly MVP and the monthly top 3 (/organize honors-settings posts-channel): only replaced weekly MVPs leave it. */
const weeklyOnly: typeof kindsOf = async (database, guildId, posts) => new Map([...await kindsOf(database, guildId, posts)].filter(([, kind]) => kind.keep === "weekly"));
export const sweepAwardsChannel = (channel: Channel, database: Db, guildId: string, botId: string, now: Date, options: { apply: boolean; limit?: number }): Promise<HonorsSweep> =>
  sweepHonorsChannel(channel, database, guildId, botId, DEFAULT_KEEP_DAYS, now, { ...options, kinds: weeklyOnly });

/** The officer's preview: how many posts of each kind would go, how many stay, and when the oldest was posted. */
export function honorsSweepSummary(sweep: HonorsSweep, channelId: string, lang: "en" | "fr"): string {
  const fr = lang === "fr", total = sweep.removed.length, kept = sweep.read - total;
  if (!total) return fr ? "Rien à retirer pour le moment." : "Nothing to remove right now.";
  const counts = new Map<string, number>();
  for (const { kind } of sweep.removed) counts.set(kind[lang], (counts.get(kind[lang]) ?? 0) + 1);
  const oldest = Math.floor(SnowflakeUtil.timestampFrom(sweep.removed[0]!.id) / 1000);
  return [
    fr ? `🧹 Aperçu : ${total} publication(s) du bot quitteraient <#${channelId}>, la plus ancienne du <t:${oldest}:d>.` : `🧹 Preview: ${total} of the bot's post(s) would leave <#${channelId}>, the oldest from <t:${oldest}:d>.`,
    ...[...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => `• ${count} × ${name}`),
    fr ? `Gardées : ${kept} (épinglées, podium du mois, MVP actuel, publications récentes et tout le reste).` : `Kept: ${kept} (pins, the monthly podium, the current MVP, recent posts and everything else).`
  ].join("\n");
}

/** What the next passes would remove (every expired post, not one pass's share). Removes nothing. */
export const previewHonorsCleanup = (channel: Channel, database: Db, guildId: string, botId: string, keepDays: number, now = new Date(), latestWeek: string | null = null): Promise<HonorsSweep> =>
  sweepHonorsChannel(channel, database, guildId, botId, keepDays, now, { apply: false, limit: PAGES * 100, latestWeek });
export const previewAwardsCleanup = (channel: Channel, database: Db, guildId: string, botId: string, now = new Date()): Promise<HonorsSweep> =>
  sweepAwardsChannel(channel, database, guildId, botId, now, { apply: false, limit: PAGES * 100 });

let running = false;

/** The scheduled pass (every 6 hours, beside the other channel cleanups). Only servers that switched it on. */
export async function cleanupHonorsChannels(client: Client, database: Db, now = new Date()): Promise<number> {
  if (running || !client.user) return 0;
  running = true;
  let total = 0;
  try {
    const rows = await database.communityHonors.findMany({
      where: { cleanupEnabled: true, channelId: { not: null } },
      select: { guildId: true, channelId: true, awardsChannelId: true, cleanupKeepDays: true, guild: { select: { discordId: true } } }
    });
    for (const row of rows) {
      const guild = client.guilds.cache.get(row.guild.discordId);
      if (!row.channelId || !guild || !hostedPilot.allows(row.guild.discordId)) continue;
      const botId = client.user.id;
      let latestWeek: string | null = null;
      // The awards channel first: a newer weekly MVP there lets the hall of fame's last one go.
      const awards = row.awardsChannelId && row.awardsChannelId !== row.channelId ? [row.awardsChannelId] : [];
      for (const channelId of [...awards, row.channelId]) {
        try {
          const found = await guild.channels.fetch(channelId);
          if (!found?.isTextBased()) continue;
          const channel = found as unknown as Channel;
          const sweep: HonorsSweep = channelId === row.channelId
            ? await sweepHonorsChannel(channel, database, row.guildId, botId, row.cleanupKeepDays, now, { apply: true, latestWeek })
            : await sweepAwardsChannel(channel, database, row.guildId, botId, now, { apply: true });
          const { removed } = sweep;
          latestWeek = sweep.latestWeek ?? null;
          total += removed.length;
          if (removed.length) console.info(`Hall of fame cleanup: removed ${removed.length} post(s) from channel ${channelId}`);
        } catch (error) {
          // A channel deleted in Discord (10003) is stale settings, not a fault. Anything else is tried again next pass.
          if ((error as { code?: unknown }).code !== 10003) console.warn(`Could not clean the hall of fame channel ${channelId}`, error);
        }
      }
    }
    return total;
  } finally { running = false; }
}
