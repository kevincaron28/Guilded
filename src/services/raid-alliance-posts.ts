import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client } from "discord.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { queueRaidSpotPush } from "./mobile-notices.js";
import { allianceSignupRows, ALLIANCE_PREFIX, partnerGuildsOf, promotePartnersLocked } from "./raid-alliance.js";
import { cleanCharacterName } from "./character-display.js";
import { buildSignupEmbed, type SignupRow } from "./signup-embed.js";

// The copies of a shared raid's sign-up post in the alliance's other guilds (10.1). Each copy shows the whole roster,
// every guild's sign-ups, and that guild's own buttons. Called after every change to the host's post (raid.ts).

export const ALLIANCE_SIGNUP_PREFIX = `${ALLIANCE_PREFIX}s:`;
export const allianceSignupId = (raidId: string, guildId: string, answer: string) => `${ALLIANCE_SIGNUP_PREFIX}${raidId}:${guildId}:${answer}`;

function allianceButtons(raidId: string, guildId: string, lang: Lang) {
  const b = (answer: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(allianceSignupId(raidId, guildId, answer)).setLabel(label).setStyle(style);
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(
    b("TANK", t(lang, "button.tank"), ButtonStyle.Primary),
    b("HEALER", t(lang, "button.healer"), ButtonStyle.Success),
    b("DPS", t(lang, "button.dps"), ButtonStyle.Danger),
    b("CANCEL", t(lang, "button.cancel"), ButtonStyle.Secondary))];
}

// Host rows on the copies: names only, tagged with the host guild, as partner rows are on the host's post.
async function hostRows(raidId: string, hostName: string): Promise<SignupRow[]> {
  const rows = await prisma.raidSignup.findMany({ where: { raidId, status: { in: ["SIGNED_UP", "WAITLISTED"] } }, orderBy: { signedUpAt: "asc" },
    select: { memberId: true, characterName: true, role: true, status: true, member: { select: { displayName: true } } } });
  return rows.map(row => ({ memberId: row.memberId, role: row.role, status: row.status,
    displayName: `${row.characterName && row.characterName !== row.member.displayName ? `${cleanCharacterName(row.characterName)} · ${row.member.displayName}` : row.member.displayName} [${hostName}]` }));
}

/**
 * (17 Dec 2026 live test) Moves partner players off a shared raid's waitlist into the seats the host's own changes freed, and tells
 * them. raid.ts runs it before it reads the sign-ups for the host's post: run only from syncAllianceMirrors (after that post), the
 * host's post still showed the partner's tank under Waitlist and Tanks 0/1 while the partner's copy showed them signed up.
 */
export async function promoteAllianceWaitlist(client: Pick<Client, "users">, raidId: string): Promise<string[]> {
  const raid = await prisma.raid.findUnique({ where: { id: raidId }, select: { status: true, allianceId: true } });
  if (!raid?.allianceId || raid.status !== "PLANNED") return [];
  const promoted = await promotePartnersLocked(prisma, raidId);
  await tellAlliancePromoted(client, prisma, raidId, promoted);
  return promoted;
}

export async function syncAllianceMirrors(client: Client, raidId: string): Promise<void> {
  const raid = await prisma.raid.findUnique({ where: { id: raidId }, include: { guild: { select: { name: true } } } });
  if (!raid) return;
  const partners = raid.allianceId ? await partnerGuildsOf(prisma, raidId) : [];
  const keep = new Set(partners.map(partner => partner.id));
  // Posts in guilds that are no longer partners (left, or the raid was unshared) are taken down.
  for (const stale of await prisma.raidAlliancePost.findMany({ where: { raidId, guildId: { notIn: [...keep] } } })) {
    await deleteMirror(client, stale).catch(() => undefined);
    await prisma.raidAlliancePost.delete({ where: { raidId_guildId: { raidId, guildId: stale.guildId } } }).catch(() => undefined);
  }
  if (!partners.length) return;
  // Seats the host's own changes freed go to partner players who were waiting (raid.ts already did this before the host's post;
  // this catches the paths without one, such as refreshHostPost with no Discord guild, and then finds nobody to move).
  if (raid.status === "PLANNED") await tellAlliancePromoted(client, prisma, raidId, await promotePartnersLocked(prisma, raidId));
  const signups = [...await hostRows(raidId, raid.guild.name), ...await allianceSignupRows(prisma, raidId)];
  for (const partner of partners) {
    const settings = await prisma.guildSettings.findUnique({ where: { guildId: partner.id }, select: { language: true, raidSignupChannelId: true } });
    const lang = asLang(settings?.language);
    const embed = buildSignupEmbed({ lang, raid, signups })
      .setFooter({ text: lang === "fr" ? `Raid d'alliance, organisé par ${raid.guild.name}` : `Alliance raid, hosted by ${raid.guild.name}` });
    const payload = { embeds: [embed], components: raid.status === "PLANNED" ? allianceButtons(raid.id, partner.id, lang) : [], allowedMentions: { parse: [] } };
    const existing = await prisma.raidAlliancePost.findUnique({ where: { raidId_guildId: { raidId, guildId: partner.id } } });
    const discordGuild = client.guilds.cache.get(partner.discordId);
    if (!discordGuild) continue;
    if (existing) {
      const channel = await discordGuild.channels.fetch(existing.channelId).catch(() => null);
      const message = channel?.isTextBased() ? await channel.messages.fetch(existing.messageId).catch(() => null) : null;
      if (message) { await message.edit(payload).catch((error: unknown) => console.warn("Alliance raid post not updated", error)); continue; }
    }
    // No sign-up channel set in that guild: nothing is posted there (its officers see the raid in /raid alliance info).
    if (!settings?.raidSignupChannelId || raid.status !== "PLANNED") continue;
    const channel = await discordGuild.channels.fetch(settings.raidSignupChannelId).catch(() => null);
    if (!channel?.isSendable()) continue;
    const sent = await channel.send(payload).catch((error: unknown) => { console.warn("Alliance raid post not sent", error); return null; });
    if (sent) await prisma.raidAlliancePost.upsert({ where: { raidId_guildId: { raidId, guildId: partner.id } },
      create: { raidId, guildId: partner.id, channelId: channel.id, messageId: sent.id }, update: { channelId: channel.id, messageId: sent.id } });
  }
}

export async function deleteMirror(client: Client, post: { guildId: string; channelId: string; messageId: string }): Promise<void> {
  const guild = await prisma.guild.findUnique({ where: { id: post.guildId }, select: { discordId: true } });
  const discordGuild = guild ? client.guilds.cache.get(guild.discordId) : undefined;
  const channel = discordGuild ? await discordGuild.channels.fetch(post.channelId).catch(() => null) : null;
  if (channel?.isTextBased()) await channel.messages.delete(post.messageId).catch(() => undefined);
}

type PromotedDb = Pick<PrismaClient, "raid" | "member" | "raidSignup" | "raidAllianceSignup">;

/**
 * (17 Dec 2026 review) Players an alliance raid moved off its waitlist (promotePartners: partner players, and host players on a
 * raid whose order it decides) get the same private message as a host raid's waitlist (dm.promoted), in their own server's
 * language, and the phone push. Best effort: closed DMs are skipped, the posts show the change anyway.
 */
export async function tellAlliancePromoted(client: Pick<Client, "users">, db: PromotedDb, raidId: string, memberIds: readonly string[]): Promise<number> {
  if (!memberIds.length) return 0;
  const raid = await db.raid.findUnique({ where: { id: raidId }, select: { guildId: true, title: true, scheduledAt: true, isTest: true } });
  if (!raid) return 0;
  const members = await db.member.findMany({ where: { id: { in: [...memberIds] } },
    select: { id: true, discordUserId: true, guildId: true, guild: { select: { settings: { select: { language: true } } } } } });
  let sent = 0;
  for (const member of members) {
    const seat = member.guildId === raid.guildId
      ? await db.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId: member.id } }, select: { role: true } })
      : await db.raidAllianceSignup.findUnique({ where: { raidId_memberId: { raidId, memberId: member.id } }, select: { role: true } });
    const role: RaidRole = seat?.role ?? "DPS";
    const lang = asLang(member.guild.settings?.language);
    const ok = await client.users.send(member.discordUserId, t(lang, "dm.promoted", {
      role: t(lang, `role.${role}` as const), raid: raid.title, when: `<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:F>`
    })).then(() => true, () => false);
    if (ok) sent++;
    if (!raid.isTest) await queueRaidSpotPush(prisma, { guildId: member.guildId, discordUserId: member.discordUserId, raidId, role, title: raid.title, scheduledAt: raid.scheduledAt })
      .catch(() => undefined);
  }
  return sent;
}
