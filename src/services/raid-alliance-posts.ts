import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client } from "discord.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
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
  // Seats the host's own changes freed go to partner players who were waiting.
  if (raid.status === "PLANNED") await promotePartnersLocked(prisma, raidId);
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
