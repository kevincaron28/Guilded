import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type GuildTextBasedChannel, type Message } from "discord.js";
import { tx, type Lang } from "../i18n.js";
import { COMPANION_DOWNLOAD_URL, COMPANION_STORE_URL } from "./companion-download.js";
import { pinnedMessages } from "./pins.js";

// "Install Guilded in 1 minute": a short pinned post with tappable link buttons, kept in the bot
// guide channel next to the longer getting-started guide. "Update bot messages" posts it once,
// pins it and edits the same message afterwards (never a duplicate). The three steps are the ones
// on https://guildedwow.com/start/. All links are the published ones (site/releases.json).
export const START_URL = "https://guildedwow.com/start/";
const ADDON_URL = "https://www.curseforge.com/wow/addons/guilded";
const STORE_URL = COMPANION_STORE_URL;
const DIRECT_URL = "https://guildedwow.com/companion/"; // Store or the auto-updating direct download

const TITLES = { en: "⚡ Install Guilded in 1 minute", fr: "⚡ Installer Guilded en 1 minute" } as const;
const OWNED_TITLES = new Set<string>(Object.values(TITLES));

const BODY = {
  en: "**1. Addon (optional).** For the in-game tools. Close WoW, then install it from CurseForge.\n**2. Companion (optional, Windows).** Sends your game data to Discord. Microsoft Store, or the direct download.\n**3. Link your character.** DM the bot its full name (First Last), or sign in with Discord in the companion.",
  fr: "**1. Addon (facultatif).** Pour les outils en jeu. Ferme WoW, puis installe-le depuis CurseForge.\n**2. Compagnon (facultatif, Windows).** Envoie tes données de jeu vers Discord. Microsoft Store, ou le téléchargement direct.\n**3. Lie ton perso.** Envoie son nom complet (Prénom Nom) au bot en MP, ou connecte-toi avec Discord dans le compagnon."
} as const;

const label = (lang: Lang, en: string, fr: string) => (lang === "fr" ? fr : en);

export function installPost(lang: Lang) {
  const embed = new EmbedBuilder().setTitle(TITLES[lang]).setColor(0xd4af37).setDescription(BODY[lang]).setFooter({ text: "Guilded" });
  const link = (text: string, url: string) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text).setURL(url);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    link(label(lang, "1 · Addon (CurseForge)", "1 · Addon (CurseForge)"), ADDON_URL),
    link(label(lang, "2 · Companion (Store)", "2 · Compagnon (Store)"), STORE_URL),
    link(label(lang, "Direct download (auto-updates)", "Téléchargement direct (mise à jour auto)"), DIRECT_URL),
    link(label(lang, "3 · Start here", "3 · Commencer ici"), lang === "fr" ? `${START_URL}?lang=fr` : START_URL)
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] as never[] } };
}

const urls = (components: readonly unknown[]): string => JSON.stringify(components.flatMap((row) => ((row as { components?: { url?: string | null }[] }).components ?? []).map((c) => c.url ?? "")));
const isOwned = (message: Message, channel: GuildTextBasedChannel) =>
  message.author.id === channel.client.user?.id && message.embeds.some((embed) => OWNED_TITLES.has(embed.title ?? ""));
const matches = (message: Message, lang: Lang) => {
  const post = installPost(lang);
  return message.embeds[0]?.title === post.embeds[0]!.data.title && message.embeds[0]?.description === post.embeds[0]!.data.description
    && urls(message.components) === urls(post.components.map((row) => row.toJSON()));
};

// The post, pinned or not: pins first, then the channel's recent messages, so an unpinned post
// (no Manage Messages) is still found and edited instead of posted again.
async function find(channel: GuildTextBasedChannel): Promise<{ message: Message; pinned: boolean } | null> {
  const pins = await pinnedMessages(channel).catch(() => [] as Message[]);
  const pinned = pins.find((message) => isOwned(message, channel));
  if (pinned) return { message: pinned, pinned: true };
  const recent = await channel.messages.fetch?.({ limit: 50 }).catch(() => null);
  const message = recent ? [...recent.values()].find((m) => isOwned(m, channel)) : undefined;
  return message ? { message, pinned: false } : null;
}

export type InstallPostState = "current" | "outdated" | "missing";

// Not pinned counts as out of date: "Update bot messages" tries to pin it again.
export async function installPostState(channel: GuildTextBasedChannel, lang: Lang): Promise<InstallPostState> {
  const found = await find(channel).catch(() => null);
  if (!found) return "missing";
  return found.pinned && matches(found.message, lang) ? "current" : "outdated";
}

/** Posts and pins the install post, or edits and pins the existing one. Returns false when it
 * could not be pinned (the bot lacks Manage Messages); the post itself is still in the channel. */
export async function ensureInstallPost(channel: GuildTextBasedChannel, lang: Lang): Promise<{ pinned: boolean }> {
  const found = await find(channel);
  let message = found?.message;
  if (message) {
    if (message.editable && !matches(message, lang)) await message.edit(installPost(lang));
    if (found!.pinned) return { pinned: true };
  } else {
    message = await channel.send(installPost(lang));
  }
  return { pinned: await message.pin().then(() => true, () => false) };
}

export const installPinHint = (lang: Lang) => tx(lang, "The install post is in the channel but not pinned: give Guilded the Manage Messages permission there, then press \"Update bot messages\" again.");

/** The old install post is folded into the pinned guide (owner, 15 December 2026, "combine them into one"): the bot removes
 * its own copy, pinned or recent. Returns true when one was removed. Only the bot's own post is touched. */
export async function removeInstallPost(channel: GuildTextBasedChannel): Promise<boolean> {
  const found = await find(channel).catch(() => null);
  if (!found) return false;
  if (found.pinned) await found.message.unpin().catch(() => undefined);
  return found.message.delete().then(() => true, () => false);
}

/** The link buttons the guide carries now: addon, companion (Store and direct download), the start page. */
export function guideLinkRow(lang: Lang) {
  const link = (text: string, url: string) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text).setURL(url);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    link(label(lang, "Addon (CurseForge)", "Addon (CurseForge)"), ADDON_URL),
    link(label(lang, "Companion (Microsoft Store)", "Compagnon (Microsoft Store)"), STORE_URL),
    link(label(lang, "Companion (direct download)", "Compagnon (téléchargement direct)"), COMPANION_DOWNLOAD_URL),
    link(label(lang, "Full guide", "Guide complet"), lang === "fr" ? `${START_URL}?lang=fr` : START_URL)
  );
}
