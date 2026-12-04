import { EmbedBuilder, escapeMarkdown, PermissionFlagsBits, type Client, type Guild } from "discord.js";
import { BRAND } from "../brand.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";

// The first thing a new server sees (owner, 4 December 2026): when the bot joins a server that has not run
// /setup, its owner gets one friendly private message with the three steps, and the same text is posted in the
// server's system channel. If /setup is still not done a day later, the owner gets one reminder, never more.
// One SetupWelcome row per server makes both "once". Closed DMs are skipped quietly. On by default.

export const ADDON_URL = "https://www.curseforge.com/wow/addons/guilded";
export const STORE_URL = "https://apps.microsoft.com/detail/9N680XX3QFL9";
export const START_URL = "https://guildedwow.com/start/";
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

export interface WelcomeText {
  serverName: string;
  lang: Lang;
  kind: "welcome" | "reminder";
  /** Guilded Lite (the server waits for the owner's approval): what works until then. */
  lite?: boolean;
  missingPermissions?: readonly string[];
  /** The private message to the owner (true) or the system channel post (false): only the footer differs. */
  toOwner: boolean;
}

/** The welcome (or the reminder): three steps, short, in one language. */
export function setupWelcomeEmbed(input: WelcomeText): EmbedBuilder {
  const name = escapeMarkdown(input.serverName).slice(0, 100);
  const fr = input.lang === "fr";
  const reminder = input.kind === "reminder";
  const start = fr ? `${START_URL}?lang=fr` : START_URL;
  const lines = fr ? [
    reminder
      ? `Petit rappel : **${name}** n'a pas encore terminé la configuration de ${BRAND.name}. Ça prend 2 minutes.`
      : `Merci d'avoir ajouté ${BRAND.name} à **${name}** ! Trois étapes pour commencer :`,
    "",
    "**1. Lance `/setup start`** dans ton serveur (administrateurs). Un guide de 2 minutes, rien qu'avec des boutons : rôles, salons, message d'accueil. Tu peux le relancer en tout temps.",
    `**2. Invite tes membres à installer l'addon et le compagnon.** L'addon enregistre leurs donjons et duels en jeu ([CurseForge](${ADDON_URL})); le compagnon Windows les envoie sur Discord ([Microsoft Store](${STORE_URL})). \`/character link\` leur explique comment.`,
    `**3. Besoin d'aide ?** \`/help\` liste toutes les commandes, \`/report bug\` joint le développeur, et le [guide en 3 étapes](${start}) explique tout.`
  ] : [
    reminder
      ? `A quick reminder: **${name}** hasn't finished setting up ${BRAND.name} yet. It takes 2 minutes.`
      : `Thanks for adding ${BRAND.name} to **${name}**! Three steps to get going:`,
    "",
    "**1. Run `/setup start`** in your server (admins). A 2-minute guide with buttons only: roles, channels, welcome message. Safe to run again any time.",
    `**2. Invite your members to install the addon and the companion.** The addon records their dungeons and duels in game ([CurseForge](${ADDON_URL})); the Windows companion sends them to Discord ([Microsoft Store](${STORE_URL})). \`/character link\` shows them how.`,
    `**3. Need help?** \`/help\` lists every command, \`/report bug\` reaches the developer, and the [3-step guide](${start}) explains everything.`
  ];
  if (input.missingPermissions?.length) {
    const list = input.missingPermissions.map((permission) => `**${permission}**`).join(", ");
    lines.push("", fr
      ? `⚠️ Il me manque ${list}, alors \`/setup\` ne pourra pas créer les rôles et salons. Paramètres du serveur > Rôles > ${BRAND.name} : active-les (ou réinvite-moi avec les permissions proposées).`
      : `⚠️ I'm missing ${list}, so \`/setup\` can't create roles and channels. Server Settings > Roles > ${BRAND.name}: turn them on (or invite me again with the suggested permissions).`);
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

/** One private message to the server's owner. Never throws: closed DMs or a missing owner return false. */
async function dmOwner(guild: Guild, embed: EmbedBuilder): Promise<boolean> {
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

async function postInSystemChannel(guild: Guild, embed: EmbedBuilder): Promise<boolean> {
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
  const text = { serverName: guild.name, lang, kind: "welcome" as const, lite: options.lite === true, missingPermissions: missingSetupPermissions(guild, lang) };
  await postInSystemChannel(guild, setupWelcomeEmbed({ ...text, toOwner: false }));
  if (options.dmOwner && await dmOwner(guild, setupWelcomeEmbed({ ...text, toOwner: true }))) {
    await db.setupWelcome.update({ where: { discordGuildId: guild.id }, data: { dmDelivered: true } }).catch(() => undefined);
  }
  return "sent";
}

/**
 * Hourly: servers welcomed a day ago or more that still have not run /setup get one reminder by private message
 * (the system channel when the owner's DMs are closed). Each row is claimed before sending, so never twice.
 * Returns how many reminders were delivered.
 */
export async function runSetupReminders(db: Db, client: Pick<Client, "guilds">, tier: (discordGuildId: string) => Tier, now = new Date()): Promise<number> {
  const due = await db.setupWelcome.findMany({
    where: { remindedAt: null, welcomedAt: { lte: new Date(now.getTime() - SETUP_REMINDER_AFTER_MS) } },
    select: { discordGuildId: true }, take: 50
  });
  let sent = 0;
  for (const { discordGuildId } of due) {
    const claimed = await db.setupWelcome.updateMany({ where: { discordGuildId, remindedAt: null }, data: { remindedAt: now } });
    if (claimed.count !== 1) continue;
    const guild = client.guilds.cache.get(discordGuildId);
    const level = tier(discordGuildId);
    // Gone, waiting for approval (no /setup there), or already set up: the claim stands, nothing is sent.
    if (!guild || level === "blocked" || await setupDone(db, discordGuildId)) continue;
    const lang = serverLang(guild);
    const text = { serverName: guild.name, lang, kind: "reminder" as const, lite: level === "lite", missingPermissions: missingSetupPermissions(guild, lang) };
    if (await dmOwner(guild, setupWelcomeEmbed({ ...text, toOwner: true })) || await postInSystemChannel(guild, setupWelcomeEmbed({ ...text, toOwner: false }))) sent += 1;
  }
  return sent;
}
