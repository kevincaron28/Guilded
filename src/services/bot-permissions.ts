import { PermissionFlagsBits, PermissionsBitField, type Guild } from "discord.js";
import type { Lang } from "../i18n.js";

// Every server-wide permission the bot uses, in one place (18 Dec 2026). The "Add to Discord" link on the website and in
// the docs, the hosted-pilot invite link, /system permissions and the welcome message all read this list, so a server
// added from any of them gets what the bot needs, and a server that is missing one is told which.
export const BOT_PERMISSIONS = [
  { name: "ViewChannel", en: "View Channels", fr: "Voir les salons" },
  { name: "SendMessages", en: "Send Messages", fr: "Envoyer des messages" },
  { name: "EmbedLinks", en: "Embed Links", fr: "Intégrer des liens" },
  { name: "AttachFiles", en: "Attach Files", fr: "Joindre des fichiers" },
  { name: "ReadMessageHistory", en: "Read Message History", fr: "Voir les anciens messages" },
  { name: "ManageChannels", en: "Manage Channels", fr: "Gérer les salons" },
  { name: "ManageRoles", en: "Manage Roles", fr: "Gérer les rôles" },
  { name: "ManageMessages", en: "Manage Messages", fr: "Gérer les messages" },
  { name: "PinMessages", en: "Pin Messages", fr: "Épingler des messages" },
  { name: "AddReactions", en: "Add Reactions", fr: "Ajouter des réactions" },
  { name: "CreatePublicThreads", en: "Create Public Threads", fr: "Créer des fils publics" },
  { name: "SendMessagesInThreads", en: "Send Messages in Threads", fr: "Envoyer des messages dans les fils" },
  { name: "ManageThreads", en: "Manage Threads", fr: "Gérer les fils" },
  { name: "Connect", en: "Connect", fr: "Se connecter" },
  { name: "Speak", en: "Speak", fr: "Parler" },
  { name: "MoveMembers", en: "Move Members", fr: "Déplacer des membres" },
  { name: "KickMembers", en: "Kick Members", fr: "Expulser des membres" },
  { name: "BanMembers", en: "Ban Members", fr: "Bannir des membres" },
  { name: "ModerateMembers", en: "Timeout Members", fr: "Exclure temporairement des membres" },
  { name: "CreateEvents", en: "Create Events", fr: "Créer des événements" },
  { name: "ManageEvents", en: "Manage Events", fr: "Gérer les événements" },
  { name: "ManageNicknames", en: "Manage Nicknames", fr: "Gérer les pseudos" }
] as const satisfies readonly { name: keyof typeof PermissionFlagsBits; en: string; fr: string }[];

export type BotPermissionName = typeof BOT_PERMISSIONS[number]["name"];
export const BOT_PERMISSION_NAMES: readonly BotPermissionName[] = BOT_PERMISSIONS.map((permission) => permission.name);

/** The `permissions=` value of every "Add to Discord" link. */
export const BOT_INVITE_PERMISSIONS: bigint = new PermissionsBitField(BOT_PERMISSION_NAMES.map((name) => PermissionFlagsBits[name])).bitfield;

/** Permissions the bot's roles lack in this server, named in `lang`. Empty with Administrator, or before the bot's member is known. */
export function missingBotPermissions(guild: Pick<Guild, "members">, lang: Lang): string[] {
  const me = guild.members.me;
  if (!me || me.permissions.has(PermissionFlagsBits.Administrator)) return [];
  return BOT_PERMISSIONS.filter((permission) => !me.permissions.has(PermissionFlagsBits[permission.name], false)).map((permission) => permission[lang]);
}
