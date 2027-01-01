import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown, PermissionFlagsBits, type Client, type Guild } from "discord.js";
import { BRAND } from "../brand.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { missingBotPermissions } from "./bot-permissions.js";
import { tx } from "../i18n.js";

// The first thing a new server sees (owner, 4 December 2026): when the bot joins a server that has not run
// /setup, its owner gets one friendly private message with the three steps, and the same text is posted in the
// server's system channel. If /setup is still not done a day later, the owner gets one reminder, never more.
// A setup that was started but stopped halfway gets its own single reminder instead: it names what is missing and
// has one button that creates it. That one also reaches servers the bot was already in (Kevin, 31 December 2026).
// One SetupWelcome row per server makes both "once". Closed DMs are skipped quietly. On by default.

export const ADDON_URL = "https://www.curseforge.com/wow/addons/guilded";
import { COMPANION_DOWNLOAD_URL, COMPANION_STORE_URL } from "./companion-download.js";
export { COMPANION_STORE_URL as STORE_URL };
export const START_URL = "https://guildedwow.com/start/";
export const OFFICERS_URL = "https://guildedwow.com/officers/";
/** Only a server the bot joined this recently is welcomed: the servers it was already in before this feature never are. */
export const WELCOME_JOIN_WINDOW_MS = 60 * 60_000;
/** The reminder waits this long after the welcome. */
export const SETUP_REMINDER_AFTER_MS = 24 * 3_600_000;

type Db = Pick<PrismaClient, "setupWelcome" | "guildSettings">;
type Tier = "approved" | "lite" | "blocked";

/** The server's own language, as Discord reports it: no Guilded language is chosen before /setup. */
export const serverLang = (guild: Pick<Guild, "preferredLocale">): Lang => guild.preferredLocale?.startsWith("fr") ? "fr" : "en";

/** Setup has been run: /setup's channel step saved an announcements or bot-guide channel (the pilot's "ready" rule). */
export async function setupDone(db: Pick<Db, "guildSettings">, discordGuildId: string): Promise<boolean> {
  const row = await db.guildSettings.findFirst({
    where: { guild: { discordId: discordGuildId }, OR: [{ guideChannelId: { not: null } }, { notifyChannelId: { not: null } }] },
    select: { id: true }
  });
  return Boolean(row);
}

const PERMISSIONS = [
  { flag: PermissionFlagsBits.ManageRoles, en: "Manage Roles", fr: "Gérer les rôles" },
  { flag: PermissionFlagsBits.ManageChannels, en: "Manage Channels", fr: "Gérer les salons" },
  { flag: PermissionFlagsBits.SendMessages, en: "Send Messages", fr: "Envoyer des messages" },
  { flag: PermissionFlagsBits.EmbedLinks, en: "Embed Links", fr: "Intégrer des liens" }
] as const;

/** Server-wide permissions /setup needs that the bot's role lacks, named in the server's language. Empty when it has them (or Administrator). */
export function missingSetupPermissions(guild: Pick<Guild, "members">, lang: Lang): string[] {
  const me = guild.members.me;
  if (!me) return [];
  if (me.permissions.has(PermissionFlagsBits.Administrator)) return [];
  return PERMISSIONS.filter((permission) => !me.permissions.has(permission.flag)).map((permission) => permission[lang]);
}

/** The bot's other missing permissions (bot-permissions.ts), without the ones the /setup warning already names. */
export function otherMissing(guild: Pick<Guild, "members">, lang: Lang): string[] {
  const setupNames = new Set<string>(PERMISSIONS.map((permission) => permission[lang]));
  return missingBotPermissions(guild, lang).filter((name) => !setupNames.has(name));
}

export interface WelcomeText {
  serverName: string;
  lang: Lang;
  kind: "welcome" | "reminder";
  /** Guilded Lite (the server waits for the owner's approval): what works until then. */
  lite?: boolean;
  missingPermissions?: readonly string[];
  /** Other permissions the bot uses (events, voice, moderation...) that its role lacks: features that will not work until turned on. */
  otherMissingPermissions?: readonly string[];
  /** The private message to the owner (true) or the system channel post (false): only the footer differs. */
  toOwner: boolean;
}

/** The welcome (or the reminder): three steps, short, in one language. */
export function setupWelcomeEmbed(input: WelcomeText): EmbedBuilder {
  const name = escapeMarkdown(input.serverName).slice(0, 100);
  const fr = input.lang === "fr";
  const reminder = input.kind === "reminder";
  // Officers read the officer guide; /start is the players' page (fresh-install test, 11 December 2026).
  const guide = fr ? `${OFFICERS_URL}?lang=fr` : OFFICERS_URL;
  const lines = fr ? [
    reminder
      ? `Petit rappel : **${name}** n'a pas encore terminé la configuration de ${BRAND.name}. Ça prend une minute.`
      : `Merci d'avoir ajouté ${BRAND.name} à **${name}** ! Trois étapes :`,
    "",
    "**1. Lance `/setup start`** (administrateurs) et appuie sur **⚡ Tout configurer pour moi** : rôles, salons et guides en une minute.",
    `**2. Tes membres installent l'addon** ([CurseForge](${ADDON_URL})) pour leurs donjons et duels. Le compagnon Windows ([téléchargement direct](<${COMPANION_DOWNLOAD_URL}>) · [Microsoft Store](${COMPANION_STORE_URL})) les envoie sur Discord. \`/character link\` leur montre comment.`,
    `**3. De l'aide ?** \`/help\`, \`/report bug\` ou le [guide des officiers](${guide}).`
  ] : [
    reminder
      ? `A quick reminder: **${name}** hasn't finished setting up ${BRAND.name} yet. It takes a minute.`
      : `Thanks for adding ${BRAND.name} to **${name}**! Three steps:`,
    "",
    "**1. Run `/setup start`** (admins) and press **⚡ Set it all up for me**: roles, channels and guides in a minute.",
    `**2. Your members install the addon** ([CurseForge](${ADDON_URL})) for their dungeons and duels. The Windows companion ([direct download](<${COMPANION_DOWNLOAD_URL}>) · [Microsoft Store](${COMPANION_STORE_URL})) sends them to Discord. \`/character link\` shows them how.`,
    `**3. Need help?** \`/help\`, \`/report bug\` or the [officer guide](${guide}).`
  ];
  if (input.missingPermissions?.length) {
    const list = input.missingPermissions.map((permission) => `**${permission}**`).join(", ");
    lines.push("", fr
      ? `⚠️ Il me manque ${list}, alors \`/setup\` ne pourra pas créer les rôles et salons. Paramètres du serveur > Rôles > ${BRAND.name} : active-les (ou réinvite-moi avec les permissions proposées).`
      : `⚠️ I'm missing ${list}, so \`/setup\` can't create roles and channels. Server Settings > Roles > ${BRAND.name}: turn them on (or invite me again with the suggested permissions).`);
  }
  if (input.otherMissingPermissions?.length) {
    const list = input.otherMissingPermissions.map((permission) => `**${permission}**`).join(", ");
    lines.push("", fr
      ? `⚠️ Certaines fonctions ont aussi besoin de ${list} (événements, vocal, modération). Paramètres du serveur > Rôles > ${BRAND.name} : active-les pour qu'elles marchent.`
      : `⚠️ Some features also need ${list} (events, voice, moderation). Server Settings > Roles > ${BRAND.name}: turn them on so those features work.`);
  }
  if (input.lite) lines.push("", fr
    ? `**${BRAND.name} Lite** : en attendant l'approbation, \`/setup start\` crée les rôles et salons, et \`/help\` montre ce qui fonctionne déjà.`
    : `**${BRAND.name} Lite**: until approval, \`/setup start\` creates the roles and channels, and \`/help\` shows what already works.`);
  const footer = input.toOwner
    ? fr ? `Tu reçois ceci parce que tu es propriétaire de ${input.serverName.slice(0, 60)}.${reminder ? " C'est le seul rappel." : ""}`
      : `You get this because you own ${input.serverName.slice(0, 60)}.${reminder ? " This is the only reminder." : ""}`
    : fr ? "Un administrateur du serveur devrait lancer /setup start." : "A server admin should run /setup start.";
  return new EmbedBuilder()
    .setColor(BRAND.color)
    .setTitle(`${BRAND.emoji} ${reminder ? (fr ? "Configuration à terminer" : "Finish setting up") : (fr ? `Bienvenue dans ${BRAND.name}` : `Welcome to ${BRAND.name}`)}`)
    .setDescription(lines.join("\n"))
    .setFooter({ text: footer });
}

/** A setup that isn't finished (commands/setup.ts unfinishedSetup). */
export interface HalfSetup {
  /** The language chosen in /setup. */
  lang: Lang;
  /** What is still missing, as the checklist names it. */
  missing: readonly string[];
  /** Channels that are there, but where the bot's role can't post: only the owner can change that. */
  cantPost: readonly string[];
  /** Nothing was set up at all. */
  untouched: boolean;
  /** Where officers read, for an owner whose private messages are closed. */
  logChannelId: string | null;
  /** The server's time zone from /setup: no reminder at night. */
  timeZone: string;
}

/** The button that creates what is missing (commands/setup.ts handleFinishSetup): `finish-setup:<Discord server id>`. */
export const FINISH_SETUP_PREFIX = "finish-setup:";
export const finishSetupLabel = (lang: Lang): string => tx(lang, "⚡ Finish setup");

/** What the owner has to do for a channel closed to the bot's role. */
export const cantPostLine = (lang: Lang, channel: string): string =>
  tx(lang, "{channel}: my role can't post there. In that channel, give it \"View Channel\", \"Read Message History\", \"Send Messages\" and \"Embed Links\", or pick another one with `/setup start`.", { channel });

/** The reminder for a setup that isn't finished: what is missing, and one button when the bot can create it. */
export function halfSetupMessage(guild: Pick<Guild, "id" | "name" | "members">, half: HalfSetup, toOwner: boolean) {
  const { lang } = half;
  const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
  const create = half.missing.length > 0;
  const permissions = create ? missingSetupPermissions(guild, lang) : [];
  const server = escapeMarkdown(guild.name).slice(0, 100);
  const embed = new EmbedBuilder()
    .setColor(BRAND.color)
    .setTitle(`${BRAND.emoji} ${T("Finish setting up")}`)
    .setDescription([
      half.untouched ? T("**{server}** isn't set up yet. Still missing:", { server })
        : create ? T("**{server}** is almost ready. Still missing:", { server }) : T("**{server}** is almost ready. One thing only you can change:", { server }),
      ...half.missing.map((label) => `• ${label}`),
      ...(create ? [
        "",
        T("Press **⚡ Finish setup**: I create only what is missing, and nothing you have changes."),
        T("Rather pick your own channels? Run `/setup start` on the server.")
      ] : []),
      ...(half.cantPost.length ? [...(create ? [""] : []), ...half.cantPost.map((channel) => `${create ? "⚠️" : "•"} ${cantPostLine(lang, channel)}`)] : []),
      ...(permissions.length ? ["", T("⚠️ First turn on {permissions} for my role: Server Settings > Roles > {name}.", { permissions: permissions.map((name) => `**${name}**`).join(", "), name: BRAND.name })] : [])
    ].join("\n"))
    .setFooter({ text: toOwner ? T("You get this because you own {server}. I won't remind you again.", { server: guild.name.slice(0, 60) }) : T("I won't remind you again.") });
  const button = new ButtonBuilder().setCustomId(`${FINISH_SETUP_PREFIX}${guild.id}`).setLabel(finishSetupLabel(lang)).setStyle(ButtonStyle.Success);
  return { embeds: [embed], components: create ? [new ActionRowBuilder<ButtonBuilder>().addComponents(button)] : [], allowedMentions: { parse: [] as never[] } };
}

/** The half-setup reminder: the owner's private messages, or the officer log channel when they are closed. Never a channel members read. */
async function remindHalfSetup(guild: Guild, half: HalfSetup): Promise<boolean> {
  try {
    const owner = await guild.client.users.fetch(guild.ownerId);
    if (!owner.bot) { await owner.send(halfSetupMessage(guild, half, true)); return true; }
  } catch { /* closed private messages: the officers' channel below */ }
  const channel = half.logChannelId ? await guild.channels.fetch(half.logChannelId).catch(() => null) : null;
  if (!channel?.isTextBased()) return false;
  return channel.send(halfSetupMessage(guild, half, false)).then(() => true, () => false);
}

/** One private message to the server's owner. Never throws: closed DMs or a missing owner return false. */
export async function dmOwner(guild: Guild, embed: EmbedBuilder): Promise<boolean> {
  try {
    if (!guild.ownerId) return false;
    const owner = await guild.client.users.fetch(guild.ownerId);
    if (owner.bot) return false;
    await owner.send({ embeds: [embed], allowedMentions: { parse: [] } });
    return true;
  } catch {
    return false;
  }
}

export async function postInSystemChannel(guild: Guild, embed: EmbedBuilder): Promise<boolean> {
  const channel = guild.systemChannel;
  if (!channel) return false;
  return channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).then(() => true, () => false);
}

export type WelcomeOutcome = "joined-before" | "setup-done" | "already-welcomed" | "sent";

/** The bot joined this server in the last hour (Discord's join time for the bot). An unknown join time counts as old. */
export function joinedRecently(guild: Pick<Guild, "joinedTimestamp">, now: Date): boolean {
  const joined = guild.joinedTimestamp;
  return typeof joined === "number" && joined > 0 && now.getTime() - joined <= WELCOME_JOIN_WINDOW_MS;
}

/**
 * The bot joined `guild` (or it was approved): the welcome, once per server. `dmOwner: false` when the owner
 * already got a private message for the same event (the pilot approval DM); the system channel post and the
 * reminder still follow.
 */
export async function welcomeNewServer(db: Db, guild: Guild, options: { dmOwner: boolean; lite?: boolean; now?: Date }): Promise<WelcomeOutcome> {
  const now = options.now ?? new Date();
  // Servers the bot was already in (they have no SetupWelcome row on the first deploy) never get a welcome or a
  // reminder: no row is written for them, and the reminder sweep only reads rows.
  if (!joinedRecently(guild, now)) return "joined-before";
  if (await setupDone(db, guild.id)) return "setup-done";
  try {
    await db.setupWelcome.create({ data: { discordGuildId: guild.id, welcomedAt: now } });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "P2002") return "already-welcomed";
    throw error;
  }
  const lang = serverLang(guild);
  const text = { serverName: guild.name, lang, kind: "welcome" as const, lite: options.lite === true, missingPermissions: missingSetupPermissions(guild, lang), otherMissingPermissions: otherMissing(guild, lang) };
  await postInSystemChannel(guild, setupWelcomeEmbed({ ...text, toOwner: false }));
  if (options.dmOwner && await dmOwner(guild, setupWelcomeEmbed({ ...text, toOwner: true }))) {
    await db.setupWelcome.update({ where: { discordGuildId: guild.id }, data: { dmDelivered: true } }).catch(() => undefined);
  }
  return "sent";
}

/** Reminders go out from 9 AM to 9 PM in the server's time zone; the hourly check waits for the morning. */
export function reminderHour(now: Date, timeZone = "America/Toronto"): boolean {
  const hourIn = (zone: string) => Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: zone }).format(now));
  let hour: number;
  try { hour = hourIn(timeZone); } catch { hour = hourIn("America/Toronto"); }
  return hour >= 9 && hour < 21;
}

/** Claims a server's one half-setup reminder. False when it already had one. */
async function claimHalfReminder(db: Pick<Db, "setupWelcome">, discordGuildId: string, now: Date): Promise<boolean> {
  const claimed = await db.setupWelcome.updateMany({ where: { discordGuildId, halfRemindedAt: null }, data: { halfRemindedAt: now, remindedAt: now } });
  if (claimed.count === 1) return true;
  // No row (the server joined before the welcome, or was set up at once): one is written now, as already welcomed.
  try { await db.setupWelcome.create({ data: { discordGuildId, welcomedAt: now, remindedAt: now, halfRemindedAt: now } }); return true; }
  catch (error) { if ((error as { code?: string } | null)?.code === "P2002") return false; throw error; }
}

/**
 * Hourly, by day. A server gets at most one of two reminders, ever:
 * - welcomed a day ago or more and /setup never run: the plain one, by private message (the system channel when the
 *   owner's private messages are closed);
 * - not finished (`half`), the bot there for a day or more: what is missing, with one button. That covers a setup that
 *   stopped halfway, a channel the bot can't post in, and a server with nothing set up that was never told (from before
 *   the welcome, or joined while the bot was away).
 * Blocked servers get nothing. Each is claimed before sending, so never twice. Returns how many were delivered.
 */
export async function runSetupReminders(db: Db, client: Pick<Client, "guilds">, tier: (discordGuildId: string) => Tier, half: (guild: Guild) => Promise<HalfSetup | null>, now = new Date()): Promise<number> {
  let sent = 0;
  // Half-finished setups that wait for the morning, or couldn't be checked this hour: the plain reminder leaves them alone.
  const waiting = new Set<string>();
  const rows = new Map((await db.setupWelcome.findMany({ select: { discordGuildId: true, welcomedAt: true, remindedAt: true, halfRemindedAt: true } })).map((row) => [row.discordGuildId, row]));
  for (const guild of client.guilds.cache.values()) {
    const row = rows.get(guild.id);
    if (row?.halfRemindedAt || tier(guild.id) === "blocked") continue;
    if (guild.joinedTimestamp && now.getTime() - guild.joinedTimestamp < SETUP_REMINDER_AFTER_MS) continue;
    let state: HalfSetup | null;
    try { state = await half(guild); }
    catch (error) { console.warn(`Could not check setup for "${guild.name}"`, error); waiting.add(guild.id); continue; }
    if (!state) continue;
    // Nothing set up: the plain reminder below is theirs, unless they were only counted as reminded. The migration that
    // added the welcome wrote both times at once for the servers it already knew, and sent them nothing.
    if (state.untouched && row && row.remindedAt?.getTime() !== row.welcomedAt.getTime()) continue;
    if (!reminderHour(now, state.timeZone)) { waiting.add(guild.id); continue; }
    if (await claimHalfReminder(db, guild.id, now) && await remindHalfSetup(guild, state)) sent += 1;
  }
  // Nothing set up at all.
  if (!reminderHour(now)) return sent;
  const due = await db.setupWelcome.findMany({
    where: { remindedAt: null, welcomedAt: { lte: new Date(now.getTime() - SETUP_REMINDER_AFTER_MS) } },
    select: { discordGuildId: true }, take: 50
  });
  for (const { discordGuildId } of due) {
    if (waiting.has(discordGuildId)) continue;
    const guild = client.guilds.cache.get(discordGuildId);
    const level = tier(discordGuildId);
    // Gone, waiting for approval (no /setup there), or already set up: the claim stands, nothing is sent.
    const quiet = !guild || level === "blocked" || await setupDone(db, discordGuildId);
    const claimed = await db.setupWelcome.updateMany({ where: { discordGuildId, remindedAt: null }, data: quiet ? { remindedAt: now } : { remindedAt: now, halfRemindedAt: now } });
    if (claimed.count !== 1 || quiet) continue;
    const lang = serverLang(guild);
    const text = { serverName: guild.name, lang, kind: "reminder" as const, lite: level === "lite", missingPermissions: missingSetupPermissions(guild, lang), otherMissingPermissions: otherMissing(guild, lang) };
    if (await dmOwner(guild, setupWelcomeEmbed({ ...text, toOwner: true })) || await postInSystemChannel(guild, setupWelcomeEmbed({ ...text, toOwner: false }))) sent += 1;
  }
  return sent;
}
