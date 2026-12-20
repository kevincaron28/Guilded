import { readFileSync } from "node:fs";
import type { Client, Guild, GuildTextBasedChannel } from "discord.js";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../database.js";
import { pilotGuildScope } from "../hosted-pilot.js";
import { asLang, type Lang } from "../i18n.js";
import { HOSTED_APPLICATION_ID } from "./companion-links.js";
import { GOLDCANDLE_PLAY } from "./goldcandle-prices.js";
import { CURRENT_VERSION, NOTICE } from "./version-announce.js";

// Release posts in each server's Guilded announcements channel (owner request, 14 December 2026: "post automatically
// to the channel guilded annonce when a new version of the apps, companion or addons is released").
// - The shared Guilded version (addon, companion, bot) is told once per server after a deploy, as before, but now in
//   the announcements channel (guilded-announcements / guilded-annonces), the guide channel only when there is none.
// - Every other product (phone apps, GoldCandle) is a line in data/releases.json, added when the release is really
//   out. The hosted bot reads that file from main every 30 minutes, so a store release posts without a bot deploy.
// Officers turn both off with /officer reports posts release-posts:false. Test servers are marked, never told.
// Cleanup (owner, 20 December 2026; on by default, off with /officer reports posts release-cleanup:false): once a new post is up, the bot's
// own older posts for the same product are removed from that channel. Pins, people's messages and every other bot post stay.
// Each server's posted entries are claimed before the post, so a failed post never repeats.

export const FEED_URL = "https://raw.githubusercontent.com/kevincaron28/Guilded/main/data/releases.json";
/** Entries older than this are never posted (a server that turns posts back on does not get a backlog). */
export const FRESH_DAYS = 14;

type Audience = "all" | "home";
type Product = { name: string; audience: Audience; url: string };
// No Trash Pull posts; GoldCandle in every server (owner, 14 Dec 2026). "home" products (none now) post only in the feed's homeGuilds (the owner's own servers), "all" in every server.
export const PRODUCTS: Record<string, Product> = {
  guilded: { name: "Guilded", audience: "all", url: "https://github.com/kevincaron28/Guilded/releases/latest" },
  "guilded-app": { name: "Guilded app (Android)", audience: "all", url: "https://play.google.com/store/apps/details?id=top.kcaron.guilded" },
  goldcandle: { name: "GoldCandle", audience: "all", url: "https://kcaron.top/goldcandle/" },
  "goldcandle-app": { name: "GoldCandle app (Android)", audience: "all", url: GOLDCANDLE_PLAY }
};

const line = z.string().trim().min(1).max(200);
const entrySchema = z.object({
  product: z.string().refine((key) => key in PRODUCTS, "unknown product"),
  version: z.string().regex(/^\d+(\.\d+){1,3}$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  url: z.string().url().startsWith("https://").optional(),
  audience: z.enum(["all", "home"]).optional(),
  en: z.array(line).max(5).optional(),
  fr: z.array(line).max(5).optional()
});
const feedSchema = z.object({ homeGuilds: z.array(z.string().regex(/^\d{15,22}$/)).default([]), releases: z.array(entrySchema).default([]) });
export type ReleaseEntry = z.infer<typeof entrySchema>;
export type ReleaseFeed = z.infer<typeof feedSchema>;

export const releaseId = (entry: Pick<ReleaseEntry, "product" | "version">) => `${entry.product}-${entry.version}`;

export function parseFeed(raw: unknown): ReleaseFeed | null {
  const result = feedSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function bundledFeed(): ReleaseFeed {
  return parseFeed(JSON.parse(readFileSync(new URL("../../data/releases.json", import.meta.url), "utf8"))) ?? { homeGuilds: [], releases: [] };
}

/** The feed on main; the copy shipped with this bot when GitHub cannot be reached or the file does not parse. */
export async function loadFeed(fetchImpl: typeof fetch = fetch): Promise<ReleaseFeed> {
  try {
    const response = await fetchImpl(FEED_URL, { headers: { "user-agent": "Guilded-Bot" }, signal: AbortSignal.timeout(10_000) });
    if (response.ok) {
      const feed = parseFeed(await response.json());
      if (feed) return feed;
    }
  } catch { /* fall through to the bundled copy */ }
  return bundledFeed();
}

/** Entries other than the shared Guilded version that are recent enough to post. */
export function freshEntries(feed: ReleaseFeed, now = new Date()): ReleaseEntry[] {
  const since = now.getTime() - FRESH_DAYS * 86_400_000, until = now.getTime() + 86_400_000;
  return feed.releases.filter((entry) => {
    if (entry.product === "guilded") return false;
    const at = Date.parse(`${entry.date}T00:00:00Z`);
    return at >= since && at <= until;
  });
}

const bullets = (lines: string[] | undefined) => (lines?.length ? `\n${lines.map((text) => `• ${text}`).join("\n")}` : "");

export function releaseMessage(entry: ReleaseEntry, lang: Lang): string {
  const product = PRODUCTS[entry.product]!;
  const head = lang === "fr" ? `🔔 **${product.name} ${entry.version}** est disponible.` : `🔔 **${product.name} ${entry.version}** is out.`;
  const highlights = bullets(lang === "fr" ? entry.fr ?? entry.en : entry.en ?? entry.fr);
  return `${head}${highlights}\n<${entry.url ?? product.url}>`;
}

/** The shared Guilded version's post: the one-line notice, plus highlights when the feed has an entry for it. */
export function guildedMessage(version: string, lang: Lang, feed: ReleaseFeed): string {
  const entry = feed.releases.find((row) => row.product === "guilded" && row.version === version);
  return `${NOTICE[lang](version)}${bullets(lang === "fr" ? entry?.fr ?? entry?.en : entry?.en ?? entry?.fr)}`;
}

type Settings = { id: string; language: string | null; notifyChannelId: string | null; guideChannelId: string | null; releasePostsEnabled: boolean; releaseCleanupEnabled?: boolean; guild: { discordId: string; isTestServer: boolean } };

/** Why a server got no post (15 Dec 2026): the log keeps these counts, since its privacy filter hides which server failed. */
export type PostOutcome = "posted" | "test-server" | "posts-off" | "no-channel" | "channel-gone" | "not-text" | "no-access" | "bot-not-in-server" | "error";

// Discord's error codes for the cases an owner can fix: the server or the channel is gone, or the bot may not see or post in it.
const UNKNOWN_GUILD = 10004, UNKNOWN_CHANNEL = 10003, MISSING_ACCESS = 50001, MISSING_PERMISSIONS = 50013;
const discordCode = (error: unknown) => Number((error as { code?: unknown } | null)?.code);

/** The product and version a release post announces, or null for any other text. Strict: the exact opening line of releaseMessage or NOTICE. */
export function releasePostOf(content: string): { product: string; version: string } | null {
  const first = content.split("\n")[0]!;
  const guilded = /^🔔 Guilded \*\*(\d+(?:\.\d+){1,3})\*\* (?:is live\.|est en ligne\.)/.exec(first);
  if (guilded) return { product: "guilded", version: guilded[1]! };
  const other = /^🔔 \*\*(.+) (\d+(?:\.\d+){1,3})\*\* (?:is out\.|est disponible\.)$/.exec(first);
  const product = other && Object.keys(PRODUCTS).find((key) => key !== "guilded" && PRODUCTS[key]!.name === other[1]);
  return product ? { product, version: other[2]! } : null;
}

/** Removes the bot's own older, unpinned posts for `product` among the channel's last 100 messages before the new post. Never throws. */
export async function removeOldReleasePosts(channel: Pick<GuildTextBasedChannel, "messages">, newPostId: string, product: string, botId: string): Promise<number> {
  let removed = 0;
  try {
    const earlier = await channel.messages.fetch({ limit: 100, before: newPostId });
    for (const message of earlier.values()) {
      if (message.author.id !== botId || message.pinned || message.embeds.length || message.attachments.size || message.components.length) continue;
      if (releasePostOf(message.content)?.product !== product) continue;
      await message.delete().then(() => { removed += 1; }, (error: unknown) => console.warn("An old release post could not be removed", error));
    }
  } catch (error) { console.warn("Old release posts could not be read", error); }
  return removed;
}

/** Posts to the server's notify channel, or to its guide channel when the notify channel is missing, deleted or not a text channel. */
export async function postRelease(client: Client, settings: Settings, content: string): Promise<PostOutcome> {
  let discordGuild: Guild;
  try { discordGuild = await client.guilds.fetch(settings.guild.discordId); } catch (error) {
    if (discordCode(error) === UNKNOWN_GUILD || discordCode(error) === MISSING_ACCESS) return "bot-not-in-server";
    console.error(`Release post failed for guild ${settings.guild.discordId}`, error);
    return "error";
  }
  const ids = [...new Set([settings.notifyChannelId, settings.guideChannelId].filter((id): id is string => Boolean(id)))];
  if (!ids.length) return "no-channel";
  let outcome: PostOutcome = "no-channel";
  for (const id of ids) {
    try {
      const channel = await discordGuild.channels.fetch(id);
      if (!channel) { outcome = "channel-gone"; continue; }
      if (!channel.isTextBased()) { outcome = "not-text"; continue; }
      const post = await channel.send({ content, allowedMentions: { parse: [] } });
      const product = settings.releaseCleanupEnabled ? releasePostOf(content)?.product : undefined;
      if (product && client.user) await removeOldReleasePosts(channel, post.id, product, client.user.id);
      return "posted";
    } catch (error) {
      const code = discordCode(error);
      if (code === UNKNOWN_CHANNEL) { outcome = "channel-gone"; continue; }
      if (code === MISSING_ACCESS || code === MISSING_PERMISSIONS) { outcome = "no-access"; continue; }
      console.error(`Release post failed for guild ${settings.guild.discordId}`, error);
      return "error";
    }
  }
  return outcome;
}

async function send(client: Client, settings: Settings, content: string, tally?: Map<PostOutcome, number>): Promise<boolean> {
  const outcome = await postRelease(client, settings, content);
  tally?.set(outcome, (tally.get(outcome) ?? 0) + 1);
  return outcome === "posted";
}

/** One log line per run: how many servers got the post, and why the others did not (counts only, no server names). */
function logTally(what: string, tally: Map<PostOutcome, number>): void {
  if (!tally.size) return;
  console.info(`Release posts (${what}): ${[...tally].map(([outcome, count]) => `${outcome} ${count}`).join(", ")}`);
}
const skip = (tally: Map<PostOutcome, number>, settings: Settings): boolean => {
  const outcome: PostOutcome | null = settings.guild.isTestServer ? "test-server" : !settings.releasePostsEnabled ? "posts-off" : null;
  if (outcome) tally.set(outcome, (tally.get(outcome) ?? 0) + 1);
  return outcome !== null;
};

const hasChannel = { OR: [{ notifyChannelId: { not: null } }, { guideChannelId: { not: null } }] };

/** Once per startup: tell each server the running Guilded version (replaces the guide-channel notice). */
export async function announceGuildedVersion(client: Client, feed: ReleaseFeed, currentVersion = CURRENT_VERSION): Promise<number> {
  const pending = await prisma.guildSettings.findMany({
    // SQL's "<> version" never matches NULL, and a server that was never told has NULL: ask for it by name.
    where: { ...pilotGuildScope, AND: [hasChannel, { OR: [{ lastAnnouncedVersion: null }, { lastAnnouncedVersion: { not: currentVersion } }] }] },
    include: { guild: true }
  });
  let posted = 0;
  const tally = new Map<PostOutcome, number>();
  for (const settings of pending) {
    if (settings.lastAnnouncedVersion === currentVersion) continue;
    // Marked first so a failed post cannot repeat every reconnect.
    await prisma.guildSettings.update({ where: { id: settings.id }, data: { lastAnnouncedVersion: currentVersion } });
    if (skip(tally, settings)) continue;
    if (await send(client, settings, guildedMessage(currentVersion, asLang(settings.language), feed), tally)) posted += 1;
  }
  logTally(`Guilded ${currentVersion}`, tally);
  return posted;
}

/** Posts each fresh feed entry once per server it is for. Hosted bot only: self-hosted servers get the Guilded notice alone. */
export async function announceFeedReleases(client: Client, feed: ReleaseFeed, options: { now?: Date; clientId?: string } = {}): Promise<number> {
  const { now = new Date(), clientId = config.DISCORD_CLIENT_ID } = options;
  if (clientId !== HOSTED_APPLICATION_ID) return 0;
  const entries = freshEntries(feed, now);
  if (!entries.length) return 0;
  const home = new Set(feed.homeGuilds);
  const ids = entries.map(releaseId);
  const candidates = await prisma.guildSettings.findMany({
    where: { ...pilotGuildScope, ...hasChannel, NOT: { announcedReleases: { hasEvery: ids } } },
    include: { guild: true }
  });
  let posted = 0;
  const tally = new Map<PostOutcome, number>();
  for (const settings of candidates) {
    const due = entries.filter((entry) => !settings.announcedReleases.includes(releaseId(entry))
      && ((entry.audience ?? PRODUCTS[entry.product]!.audience) === "all" || home.has(settings.guild.discordId)));
    if (!due.length) continue;
    // Claim: another run that already pushed these ids wins, and this one stops.
    const claim = await prisma.guildSettings.updateMany({
      where: { id: settings.id, NOT: { announcedReleases: { hasSome: due.map(releaseId) } } },
      data: { announcedReleases: { push: due.map(releaseId) } }
    });
    if (claim.count !== 1 || skip(tally, settings)) continue;
    const lang = asLang(settings.language);
    for (const entry of due) if (await send(client, settings, releaseMessage(entry, lang), tally)) posted += 1;
  }
  logTally(ids.join(", "), tally);
  return posted;
}

/** Startup: the Guilded version, then the feed; then the feed every 30 minutes. */
export function startReleasePosts(client: Client, onError: (error: unknown) => void, fetchImpl: typeof fetch = fetch): void {
  const run = async (withVersion: boolean) => {
    const feed = await loadFeed(fetchImpl);
    if (withVersion) await announceGuildedVersion(client, feed);
    await announceFeedReleases(client, feed);
  };
  run(true).catch(onError);
  setInterval(() => void run(false).catch(onError), 30 * 60_000).unref?.();
}
