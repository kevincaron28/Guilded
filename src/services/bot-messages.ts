import { missingPermissionNote } from "./grantable.js";
import { channelAccessNote } from "./channel-access.js";
import { pinnedMessages } from "./pins.js";
import { ChannelType, EmbedBuilder, type Guild as DiscordGuild, type GuildTextBasedChannel, type ForumChannel, type Message } from "discord.js";
import type { GuildSettings, PrismaClient } from "../generated/prisma/client.js";
import { asLang, t, tx, type Lang } from "../i18n.js";
import { dungeonGuideState, ensureDungeonSignupGuide } from "./dungeon-guide.js";
import { ensureWelcomePanel, welcomePanelState } from "./onboarding.js";
import { guideLinkRow, removeInstallPost } from "./install-post.js";
import { CURRENT_VERSION } from "./version-announce.js";
import { panelArtUrl } from "./panel-art.js";

// The messages the bot keeps in its channels, for the /setup checklist: is each one there, and is
// it the current text? "Update bot messages" puts every one back or brings it up to date.
//   botGuide     pinned getting-started guide in the bot guide channel
//   groupFinder  pinned group finder menu (was the dungeon signup guide)
//   craftGuide   pinned "Start here" post of the craft board forum
//   welcomePanel pinned onboarding panel of the welcome channel (rules, games, pairing, first steps)
//   leaderboard  the dungeon leaderboard message (kept current by the bot)
//   roster       each raid core's roster message (kept current by the bot; outdated while the
//                core has no channels of its own)

export type BotMessageState = "current" | "outdated" | "missing";
export interface BotMessageFact { kind: "botGuide" | "installPost" | "groupFinder" | "craftGuide" | "welcomePanel" | "leaderboard" | "roster"; name?: string; state: BotMessageState }

export const ADDON_URL = "https://www.curseforge.com/wow/addons/guilded";

export function gettingStartedPost(lang: Lang): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(t(lang, "guide.title"))
    .setColor(0xd4af37)
    .setDescription(t(lang, "guide.body", { url: ADDON_URL }))
    .setImage(panelArtUrl("guide"))
    .setFooter({ text: `Guilded ${CURRENT_VERSION}` });
}

/** The whole pinned message: the guide and its link buttons (the old separate install post is folded in). */
export function guideMessage(lang: Lang) {
  return { embeds: [gettingStartedPost(lang)], components: [guideLinkRow(lang)], allowedMentions: { parse: [] as never[] } };
}
const buttonUrls = (components: readonly unknown[] | undefined): string => JSON.stringify((components ?? []).flatMap((row) => ((row as { components?: { url?: string | null }[] }).components ?? []).map((c) => c.url ?? "")));

const GUIDE_TITLES = new Set([t("en", "guide.title"), t("fr", "guide.title")]);
const isOwnedGuide = (message: Message, channel: GuildTextBasedChannel) => message.author.id === channel.client.user?.id && message.embeds.some(embed => GUIDE_TITLES.has(embed.title ?? ""));
const guideMatches = (message: Message, lang: Lang, guide: EmbedBuilder = gettingStartedPost(lang)) => message.embeds[0]?.title === guide.data.title
  && message.embeds[0]?.description === guide.data.description && message.embeds[0]?.footer?.text === guide.data.footer?.text
  // An older guide without the painted banner is outdated too (Québec Gold, 11 December 2026).
  && (message.embeds[0]?.image?.url ?? null) === (guide.data.image?.url ?? null)
  && buttonUrls(message.components) === buttonUrls([guideLinkRow(lang).toJSON()]);

/** Refresh existing pins only. Never post new guides or rewrite guild announcements at startup. */
export async function refreshPinnedBotGuides(channel: GuildTextBasedChannel, lang: Lang): Promise<number> {
  const pins = await pinnedMessages(channel);
  let updated = 0;
  for (const message of pins) {
    if (message.author.id !== channel.client.user?.id || !message.editable || message.embeds.length !== 1) continue;
    if (isOwnedGuide(message, channel)) {
      const guide = gettingStartedPost(lang);
      if (!guideMatches(message, lang, guide)) { await message.edit(guideMessage(lang)); updated++; }
    } else if (message.embeds.length === 1 && message.embeds[0]?.footer?.text === "Guilded · Informations actuelles") {
      // Legacy custom overview: preserve its guild-specific links, raid dates and
      // community instructions. Only the explicitly labelled version is managed.
      const embed = message.embeds[0];
      const description = embed.description?.replace(/(\*\*Version actuelle : )\d+\.\d+\.\d+( Release\*\*)/, `$1${CURRENT_VERSION}$2`);
      if (description && description !== embed.description) {
        await message.edit({ embeds: [new EmbedBuilder(embed.toJSON()).setDescription(description)], allowedMentions: { parse: [] } }); updated++;
      }
    }
  }
  // One pinned message (owner, 15 December 2026): the bot's own older install post goes once the guide is there.
  if (pins.some((message) => isOwnedGuide(message, channel)) && await removeInstallPost(channel)) updated++;
  return updated;
}

export async function refreshExistingBotGuides(guild: DiscordGuild, database: Pick<PrismaClient, "guildSettings">): Promise<void> {
  const rows = await database.guildSettings.findMany({ where: { guild: { discordId: guild.id }, guideChannelId: { not: null } }, select: { guideChannelId: true, language: true }, orderBy: { id: "asc" } });
  const seen = new Set<string>();
  for (const settings of rows) {
    if (!settings.guideChannelId || seen.has(settings.guideChannelId)) continue;
    seen.add(settings.guideChannelId);
    const channel = await textChannel(guild, settings.guideChannelId);
    if (channel) await refreshPinnedBotGuides(channel, asLang(settings.language));
  }
}

// The pinned guide in the bot guide channel: missing, the current text, or an older text.
export async function botGuideState(channel: GuildTextBasedChannel, lang: Lang): Promise<BotMessageState> {
  const pins = await pinnedMessages(channel).catch(() => null);
  const guide = pins?.find((message) => isOwnedGuide(message, channel));
  if (!guide) return "missing";
  return guideMatches(guide, lang) ? "current" : "outdated";
}

// Pins the guide, or brings the pinned one up to date. Safe to call again.
export async function ensureBotGuide(channel: GuildTextBasedChannel, lang: Lang): Promise<void> {
  const pins = await pinnedMessages(channel);
  const existing = pins.find((message) => isOwnedGuide(message, channel));
  if (existing) {
    if (existing.editable && !guideMatches(existing, lang)) await existing.edit(guideMessage(lang));
  } else {
    // Without Pin Messages the guide is there but not pinned: edit that one instead of posting it again on every update.
    const recent = await (async () => channel.messages.fetch({ limit: 50 }))().catch(() => null);
    const unpinned = recent ? [...recent.values()].find((message) => isOwnedGuide(message, channel)) : undefined;
    if (unpinned?.editable && !guideMatches(unpinned, lang)) await unpinned.edit(guideMessage(lang));
    const message = unpinned ?? await channel.send(guideMessage(lang));
    await message.pin().catch(() => undefined);
  }
  await removeInstallPost(channel);
}

// The craft board forum's pinned "Start here" post, compared with `guideText`.
export async function craftGuideState(forum: ForumChannel, guideText: string): Promise<BotMessageState> {
  const threads = await forum.threads.fetchActive().catch(() => null);
  const pinned = threads?.threads.find((thread) => thread.flags.has("Pinned"));
  if (!pinned) return "missing";
  const starter = await pinned.fetchStarterMessage().catch(() => null);
  if (!starter) return "missing";
  return starter.content === guideText ? "current" : "outdated";
}

async function textChannel(guild: DiscordGuild, id: string | null | undefined): Promise<GuildTextBasedChannel | null> {
  if (!id) return null;
  const channel = await guild.channels.fetch(id).catch(() => null);
  return channel?.isTextBased() && "messages" in channel ? channel as GuildTextBasedChannel : null;
}

// What the checklist shows for the bot's messages. Channels that are not set are skipped
// (their own channel row already says so).
export async function botMessageFacts(
  guild: DiscordGuild, database: Pick<PrismaClient, "raidCore">, settings: GuildSettings, lang: Lang, craftGuideText: string
): Promise<BotMessageFact[]> {
  const facts: BotMessageFact[] = [];
  const guideChannel = await textChannel(guild, settings.guideChannelId);
  if (guideChannel) {
    facts.push({ kind: "botGuide", state: await botGuideState(guideChannel, lang) });
  }
  const finder = await textChannel(guild, settings.dungeonSignupChannelId);
  if (finder) facts.push({ kind: "groupFinder", state: await dungeonGuideState(finder).catch(() => "missing" as const) });
  if (settings.craftChannelId) {
    const forum = await guild.channels.fetch(settings.craftChannelId).catch(() => null);
    if (forum?.type === ChannelType.GuildForum) facts.push({ kind: "craftGuide", state: await craftGuideState(forum, craftGuideText) });
  }
  const welcome = await textChannel(guild, settings.welcomeChannelId);
  if (welcome) facts.push({ kind: "welcomePanel", state: await welcomePanelState(welcome, settings, lang) });
  const board = await textChannel(guild, settings.dungeonLeaderboardChannelId);
  if (board) {
    const message = settings.dungeonLeaderboardMessageId ? await board.messages.fetch(settings.dungeonLeaderboardMessageId).catch(() => null) : null;
    facts.push({ kind: "leaderboard", state: message ? "current" : "missing" });
  }
  const cores = await database.raidCore.findMany({ where: { guildId: settings.guildId }, orderBy: { name: "asc" } });
  for (const core of cores) {
    const channel = await textChannel(guild, core.rosterChannelId ?? settings.coreChannelId);
    if (!channel) continue;
    const message = core.rosterMessageId ? await channel.messages.fetch(core.rosterMessageId).catch(() => null) : null;
    // A core without its own channels (made before 5.0) is out of date: "Update bot messages"
    // creates them and moves the roster there.
    facts.push({ kind: "roster", name: core.name, state: !message ? "missing" : core.categoryId ? "current" : "outdated" });
  }
  return facts;
}

// Puts back or updates every bot message whose channel is set. `extra` does the ones that live
// in command files (the craft board guide, the leaderboard, the rosters). Returns a short note.
export async function updateBotMessages(
  guild: DiscordGuild, settings: GuildSettings, lang: Lang,
  extra: { craftGuide?: () => Promise<void>; leaderboard?: () => Promise<unknown>; rosters?: () => Promise<unknown>; inviteGuide?: () => Promise<unknown> }
): Promise<string> {
  const done: string[] = [], failed: string[] = [];
  // One channel the bot can't use must not stop the other messages (31 December 2026): it is named, and the rest go on.
  const part = async (label: string, work: () => Promise<unknown>, channelId?: string | null) => {
    const blocked = channelId ? await channelAccessNote(guild, channelId, lang) : "";
    if (blocked) { failed.push(blocked); return; }
    try { await work(); done.push(label); }
    catch (error) {
      console.warn(`Bot message not updated (${label})`, error);
      const refused = (error as { code?: unknown } | null)?.code === 50013 ? missingPermissionNote(guild, lang, guild.members?.me?.displayName ?? "Guilded") : "";
      failed.push(tx(lang, "⚠️ Not updated: {label} ({error}).", { label, error: refused.replace(/\.$/, "") || (error instanceof Error ? error.message : String(error)).slice(0, 200) }));
    }
  };
  const guideChannel = await textChannel(guild, settings.guideChannelId);
  if (guideChannel) await part(tx(lang, "bot guide"), () => ensureBotGuide(guideChannel, lang), guideChannel.id);
  const finder = await textChannel(guild, settings.dungeonSignupChannelId);
  if (finder) await part(tx(lang, "group finder menu"), () => ensureDungeonSignupGuide(finder, lang), finder.id);
  if (extra.craftGuide && settings.craftChannelId) await part(tx(lang, "craft board guide"), extra.craftGuide, settings.craftChannelId);
  const welcome = await textChannel(guild, settings.welcomeChannelId);
  if (welcome) await part(tx(lang, "welcome panel"), () => ensureWelcomePanel(welcome, settings, lang), welcome.id);
  // The invite guide gets its painted banner here too, not only from the hourly invite sweep (Québec Gold, 11 December 2026).
  if (extra.inviteGuide && settings.inviteChannelId && await extra.inviteGuide().catch(() => null)) done.push(tx(lang, "invite guide"));
  if (extra.leaderboard && settings.dungeonLeaderboardChannelId) await part(tx(lang, "dungeon leaderboard"), extra.leaderboard, settings.dungeonLeaderboardChannelId);
  if (extra.rosters) await part(tx(lang, "core rosters"), extra.rosters);
  const problems = [...new Set(failed)];
  if (problems.length) return [...(done.length ? [tx(lang, "Updated: {list}.", { list: done.join(", ") })] : []), ...problems].join("\n");
  return done.length ? tx(lang, "Updated: {list}.", { list: done.join(", ") }) : tx(lang, "No bot message channel is set yet.");
}

// The label used for each kind in /setup's checklist (roster gets its own name-based label there).
const HEALTH_LABELS: Record<Exclude<BotMessageFact["kind"], "roster">, string> = {
  botGuide: "Pinned bot guide", installPost: "Pinned install post", groupFinder: "Pinned group finder menu", craftGuide: "Pinned craft board guide", welcomePanel: "Pinned welcome panel", leaderboard: "Dungeon leaderboard message"
};

// An answer-channel summary of botMessageFacts, for an officer asking if anything is outdated or
// missing: same facts and wording as /setup's checklist, but as a short chat reply. Never null.
export async function botHealthAnswer(
  guild: DiscordGuild, database: Pick<PrismaClient, "raidCore">, settings: GuildSettings, lang: Lang, craftGuideText: string
): Promise<string> {
  const facts = await botMessageFacts(guild, database, settings, lang, craftGuideText);
  const stale = facts.filter((fact) => fact.state !== "current");
  if (stale.length === 0) return tx(lang, "Everything looks current: no outdated or missing bot messages found.");
  const lines = [tx(lang, "These bot messages need attention:")];
  for (const fact of stale) {
    const label = fact.kind === "roster" ? tx(lang, "Roster message: {name}", { name: fact.name ?? "?" }) : tx(lang, HEALTH_LABELS[fact.kind]);
    lines.push(fact.state === "missing" ? tx(lang, "• {label} — missing", { label }) : tx(lang, "• {label} — out of date", { label }));
  }
  lines.push(tx(lang, "An officer can fix these: run /setup start, then press \"Update bot messages\"."));
  // 1500 matches MAX_ANSWER_LENGTH in services/answers.ts (kept as a literal to avoid this file
  // depending on answers.ts, which faq.ts already imports both of for the answer channel).
  return lines.join("\n").slice(0, 1500);
}
