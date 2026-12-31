import { grantable } from "./grantable.js";
import { ChannelType, PermissionFlagsBits, type Guild as DiscordGuild, type GuildMember, type OverwriteResolvable, type Role } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { isPermissionRole } from "../permissions.js";
import { looseChannelName } from "../setup-names.js";
import { MAX_ONBOARDING_ROLES } from "./onboarding.js";
import type { Lang } from "../i18n.js";

/**
 * "Add a game" (owner, 11 December 2026): a game role, picked from the welcome panel, and a category only that role
 * (plus Guild Master and officers) sees, laid out like Québec Gold's Path of Exile 2 and Diablo hubs. Server
 * owner or Administrator only. Safe to run twice: an existing role, category or channel of the same name is reused.
 */
export interface GameHubChannel { en: string; fr: string; voice?: boolean; readOnly?: boolean; officers?: boolean }

export const GAME_HUB_CHANNELS: readonly GameHubChannel[] = [
  { en: "announcements", fr: "annonces", readOnly: true },
  { en: "patch-notes", fr: "patch-notes", readOnly: true },
  { en: "chat", fr: "chat" },
  { en: "help", fr: "question-aide" },
  { en: "groups", fr: "groupes" },
  { en: "builds-and-drops", fr: "builds-et-drops" },
  { en: "trading", fr: "échange" },
  { en: "media", fr: "multimédia" },
  { en: "Group 1", fr: "Groupe 1", voice: true },
  { en: "Group 2", fr: "Groupe 2", voice: true },
  { en: "Officers", fr: "Officiers", voice: true, officers: true }
];

export const MAX_GAME_NAME = 40;

/** Only the server owner or an Administrator may add a game. */
export function canAddGame(member: Pick<GuildMember, "id" | "permissions">, ownerId: string): boolean {
  return member.id === ownerId || member.permissions.has(PermissionFlagsBits.Administrator);
}

/** Trims the typed name; null when nothing usable is left. */
export function cleanGameName(raw: string): string | null {
  const name = raw.replace(/[\r\n@#`]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_GAME_NAME);
  return looseChannelName(name) ? name : null;
}

export function categoryName(name: string, emoji?: string | null): string {
  const icon = emoji?.trim();
  return (icon ? `${icon} ${name}` : name).slice(0, 100);
}

export interface GameHubResult { role: Role; roleCreated: boolean; categoryId: string; created: string[]; skipped: string[]; offered: boolean }

type Db = Pick<PrismaClient, "guildSettings">;

export async function addGameHub(guild: DiscordGuild, db: Db, guildId: string, input: { name: string; emoji?: string | null }, lang: Lang, actor: string): Promise<GameHubResult> {
  const reason = `Guilded: game added by ${actor}`;
  const key = looseChannelName(input.name);
  await guild.roles.fetch().catch(() => undefined);
  let role = guild.roles.cache.find((candidate) => looseChannelName(candidate.name) === key) ?? null;
  const roleCreated = !role;
  role ??= await guild.roles.create({ name: input.name, mentionable: true, reason });

  // Leadership sees every game; officers moderate.
  const leaders = guild.roles.cache.filter((candidate) => isPermissionRole("guildMaster", candidate) || isPermissionRole("officer", candidate));
  const me = guild.members.me;
  const base: OverwriteResolvable[] = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] },
    ...leaders.map((leader) => ({ id: leader.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] })),
    ...(me ? [{ id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.Connect] }] : [])
  ];

  await guild.channels.fetch().catch(() => undefined);
  const wanted = categoryName(input.name, input.emoji);
  let category = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && looseChannelName(channel.name) === key) ?? null;
  if (!category) category = await guild.channels.create({ name: wanted, type: ChannelType.GuildCategory, permissionOverwrites: grantable(guild, base), reason });

  const created: string[] = [];
  const skipped: string[] = [];
  const inside = new Set(guild.channels.cache.filter((channel) => "parentId" in channel && channel.parentId === category.id).map((channel) => looseChannelName(channel.name)));
  for (const spec of GAME_HUB_CHANNELS) {
    const name = lang === "fr" ? spec.fr : spec.en;
    if (inside.has(looseChannelName(name))) { skipped.push(name); continue; }
    const overwrites = base.map((overwrite) => {
      if (overwrite.id === role.id && spec.officers) return { id: role.id, deny: [PermissionFlagsBits.ViewChannel] };
      if (overwrite.id === role.id && spec.readOnly) return { id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] };
      return overwrite;
    });
    await guild.channels.create({ name, type: spec.voice ? ChannelType.GuildVoice : ChannelType.GuildText, parent: category.id, permissionOverwrites: grantable(guild, overwrites), reason });
    created.push(name);
  }

  // Offered on the welcome panel's game menu, like WoW and Québec Gold's other games.
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { welcomeRoleIds: true } });
  const ids = settings?.welcomeRoleIds ?? [];
  let offered = ids.includes(role.id);
  if (!offered && ids.length < MAX_ONBOARDING_ROLES) {
    await db.guildSettings.update({ where: { guildId }, data: { welcomeRoleIds: [...ids, role.id] } });
    offered = true;
  }
  return { role, roleCreated, categoryId: category.id, created, skipped, offered };
}
