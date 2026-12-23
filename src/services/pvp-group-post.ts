import { cardAttachment } from "./card-alt.js";
import { cardDateTime, DEFAULT_CARD_TIME_ZONE, loadCardTimeZone } from "./card-format.js";
import { EmbedBuilder, escapeMarkdown, type AttachmentBuilder } from "discord.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { canonicalClass, type ClassEmojis } from "./character-display.js";
import { groupAverages, loadFinderMembers, memberLegend, memberLine, memberName, type FinderMember } from "./finder-members.js";
import { OPEN_GROUP_HOURS } from "./dungeon-group.js";
import { activityLabel, activityOfGroup } from "./group-finder.js";
import { classColor, scoreCardPng, type ScoreCard } from "./score-card.js";

// The PvP group finder's post (9.1 redesign): one picture (the shared card layout: party with role icons, size, bracket, expiry)
// plus an embed with the roster by role, the queue in order and who leads. The buttons are the dungeon finder's (`dgrp:`).

export const PVP_CARD_FILE = "pvp-group.png";
const ROLE_ICON: Record<RaidRole, string> = { TANK: "🛡️", HEALER: "💚", DPS: "⚔️" };

export interface PvpPostPlayer { name: string; role: RaidRole; color?: string | undefined; level?: number | undefined;
  /** The player's line as on a raid sign-up (icon, character, level, item level, battlegrounds this season); the name when not built. */ line?: string | undefined }
export interface PvpPostData {
  /** "Battleground", "Arena" or "World PvP": the activity named on the card. */ activityEn?: string | undefined; activityFr?: string | undefined;
  id: string; title: string; size: number; status: "OPEN" | "STARTED" | "CLOSED"; createdAt: Date; minLevel: number | null; maxLevel: number | null;
  leaderDiscordId: string; voiceChannelId: string | null; members: PvpPostPlayer[]; waiting: PvpPostPlayer[]; /** The guild time zone, for the expiry time on the card. */ timeZone?: string | undefined;
  /** "niv. 56 · ilvl 54": the seated players' averages, when known. */ average?: string | undefined; /** The legend of the marks the lines show. */ legend?: string | undefined;
}

/** Pure: the level bracket. A range inside one WoW battleground bracket (10-19, 20-29 ...) reads "Bracket 20-29"; anything else lists the levels. */
export function pvpBracket(min: number | null, max: number | null, lang: Lang): string {
  const fr = lang === "fr";
  if (min === null && max === null) return fr ? "Tous niveaux" : "Any level";
  const low = min ?? 1, high = max ?? 80;
  const decade = Math.floor(low / 10) * 10;
  if (low === high) return fr ? `Niveau ${low}` : `Level ${low}`;
  if (low >= 10 && high < 80 && Math.floor(high / 10) * 10 === decade) return fr ? `Tranche ${decade}-${decade + 9}` : `Bracket ${decade}-${decade + 9}`;
  return high >= 80 ? (fr ? `Niveaux ${low}+` : `Levels ${low}+`) : (fr ? `Niveaux ${low}-${high}` : `Levels ${low}-${high}`);
}

/** Pure: when an open group stops accepting people (24 hours after it was posted). */
export const pvpExpiresAt = (createdAt: Date) => new Date(createdAt.getTime() + OPEN_GROUP_HOURS * 3_600_000);

const statusText = (status: PvpPostData["status"], fr: boolean) => status === "OPEN" ? (fr ? "Ouvert" : "Open") : status === "STARTED" ? (fr ? "Démarré" : "Started") : (fr ? "Fermé" : "Closed");
const roleName = (role: RaidRole, fr: boolean) => role === "TANK" ? "Tank" : role === "HEALER" ? (fr ? "Heal" : "Healer") : "DPS";

/** "Nov 17, 2026, 10:05 AM EST": the expiry in the guild's own time zone, with the zone named so nobody reads it as UTC. */
function expiryText(date: Date, lang: Lang, timeZone: string | undefined): string {
  const zone = cardDateTime(date, lang, timeZone);
  try {
    const name = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-US", { timeZone: timeZone || DEFAULT_CARD_TIME_ZONE, timeZoneName: "short" }).formatToParts(date).find(part => part.type === "timeZoneName")?.value;
    return name ? `${zone} ${name}` : zone;
  } catch { return zone; }
}

// A group titled with an English battleground name reads in French on a French card; any other title is the officer's own words.
const BG_FR: Record<string, string> = { "warsong gulch": "Goulet des Chanteguerres", "arathi basin": "Bassin d'Arathi", "alterac valley": "Vallée d'Alterac", "eye of the storm": "Œil du cyclone", "strand of the ancients": "Rivage des Anciens", "isle of conquest": "Île des Conquérants" };
export const pvpTitle = (title: string, fr: boolean) => fr ? BG_FR[title.trim().toLowerCase()] ?? title : title;

/** Pure: the picture. */
export function pvpGroupCard(data: PvpPostData, lang: Lang): ScoreCard {
  const fr = lang === "fr", t = (en: string, french: string) => fr ? french : en;
  const seed = [...data.id].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) | 0, 7);
  return {
    eyebrow: `${fr ? (data.activityFr ?? "Groupe PvP") : (data.activityEn ?? "PvP group")}`,
    title: pvpTitle(data.title, fr),
    subtitle: `${pvpBracket(data.minLevel, data.maxLevel, lang)} · ${statusText(data.status, fr)}`,
    stats: [
      { label: t("Players", "Joueurs"), value: `${data.members.length}/${data.size}`, accent: data.members.length >= data.size ? "green" : "gold",
        note: [data.average, data.waiting.length ? t(`${data.waiting.length} in the queue`, `${data.waiting.length} en attente`) : null].filter(Boolean).join(" · ") || undefined },
      { label: t("Roles", "Rôles"), value: (["TANK", "HEALER", "DPS"] as const).map(role => `${role === "TANK" ? "T" : role === "HEALER" ? "H" : "D"}${data.members.filter(m => m.role === role).length}`).join("  "),
        note: t("Tank / Healer / DPS", "Tank / Heal / DPS") },
      { label: t("Open until", "Ouvert jusqu'à"), value: expiryText(pvpExpiresAt(data.createdAt), lang, data.timeZone), note: t("24 h after posting", "24 h après la publication") }
    ],
    rowsLabel: t(`In the group · ${data.members.length}/${data.size}`, `Dans le groupe · ${data.members.length}/${data.size}`),
    footer: t("Press a role button on the post to join", "Appuie sur un rôle sur le message pour rejoindre"),
    dungeon: {
      theme: { a: "#7f1d1d", b: "#d4a017", motif: "fire", seed },
      party: data.members.slice(0, 40).map(player => ({ name: player.name, color: player.color ?? "#cbd5e1", role: player.role, roleLabel: roleName(player.role, fr), guild: true, ...(player.level !== undefined ? { level: player.level } : {}) })),
      guildLabel: t("Guild", "Guilde"), outsiderLabel: t("Outside guild", "Hors guilde"), moreLabel: t("more", "autres"),
      // The PvP layout: the PvP icon, two columns so a group of ten shows every name, and the queue as one line under them.
      pvp: { levelLabel: t("Lv", "Niv"), ...(data.waiting.length ? { waiting: `${t("Waiting", "En attente")} (${data.waiting.length}) : ${data.waiting.map(p => p.name).join(", ")}` } : {}) }
    }
  };
}

/** Pure: one player a line within Discord's 1024-character field; the rest is counted ("… +12"). */
export function fitLines(lines: readonly string[], limit = 1024): string {
  const out: string[] = [];
  let used = 0;
  for (const [index, line] of lines.entries()) {
    const more = `… +${lines.length - index}`;
    if (used + line.length + 1 + (index < lines.length - 1 ? more.length + 1 : 0) > limit) { out.push(more); break; }
    out.push(line); used += line.length + 1;
  }
  return out.join("\n");
}

/** Pure: the embed under the picture. */
export function pvpGroupEmbed(data: PvpPostData, lang: Lang, image?: string): EmbedBuilder {
  const fr = lang === "fr", t = (en: string, french: string) => fr ? french : en;
  const name = (value: string) => escapeMarkdown(value).slice(0, 40);
  const expires = Math.floor(pvpExpiresAt(data.createdAt).getTime() / 1000);
  const byRole = (role: RaidRole) => data.members.filter(m => m.role === role).map(m => m.line ?? name(m.name));
  const embed = new EmbedBuilder().setColor(data.status === "CLOSED" ? 0x808080 : 0xb91c1c)
    .setTitle(`⚔️ ${data.title}`.slice(0, 256))
    .setDescription([image ? "" : `${data.activityEn ? `**${fr ? data.activityFr : data.activityEn}** · ` : ""}**${pvpBracket(data.minLevel, data.maxLevel, lang)}** · ${data.members.length}/${data.size} · ${statusText(data.status, fr)}`,
      data.status === "OPEN" ? t(`Closes <t:${expires}:R> if it is not started.`, `Se ferme <t:${expires}:R> s'il n'est pas démarré.`) : ""].filter(Boolean).join("\n") || null);
  // With the picture, the party, size, bracket and status are drawn on it: the text keeps the live countdown, the leader, the queue and the voice room.
  for (const role of image ? [] : ["TANK", "HEALER", "DPS"] as const) {
    const names = byRole(role);
    embed.addFields({ name: `${ROLE_ICON[role]} ${roleName(role, fr)} (${names.length})`, value: names.length ? fitLines(names) : "—" });
  }
  // With the picture, the names are drawn on it; the details (item level, battlegrounds this season) are listed under it, one player a line.
  if (image && data.members.some(m => m.line && m.line !== m.name)) {
    embed.addFields({ name: t(`Players (${data.members.length}/${data.size})`, `Joueurs (${data.members.length}/${data.size})`), value: fitLines(data.members.map(m => `${ROLE_ICON[m.role]} ${m.line ?? name(m.name)}`)) });
  }
  embed.addFields({ name: t("Leader", "Responsable"), value: `<@${data.leaderDiscordId}>`, inline: true });
  if (data.average) embed.addFields({ name: t("Average", "Moyenne"), value: data.average, inline: true });
  if (data.waiting.length) embed.addFields({ name: t(`Queue (${data.waiting.length})`, `File d'attente (${data.waiting.length})`),
    value: data.waiting.slice(0, 15).map((p, i) => `${i + 1}. ${name(p.name)} ${ROLE_ICON[p.role]}`).join("\n").slice(0, 1000) + (data.waiting.length > 15 ? "\n…" : "") });
  if (data.legend) embed.addFields({ name: "\u200b", value: data.legend });
  if (data.voiceChannelId) embed.addFields({ name: t("Voice", "Vocal"), value: t(`<#${data.voiceChannelId}> (private to the group; deleted when empty)`, `<#${data.voiceChannelId}> (privé pour le groupe ; supprimé quand il est vide)`) });
  return embed.setFooter({ text: t(`Group ${data.id} · the first in line is promoted when a place opens`, `Groupe ${data.id} · le premier en file passe quand une place se libère`) });
}

/** Loads a PvP group from the database for the post. Each player shows the character they joined with (else their main): its class colour,
 *  level and line (item level, battlegrounds this season), as on the dungeon finder's post (owner, 23 December 2026). */
export async function loadPvpPostData(db: Pick<PrismaClient, "dungeonGroup" | "dungeonGroupSignup" | "member" | "character" | "guildSettings"> & Partial<Pick<PrismaClient, "dungeonRunPlayer" | "dungeonSeason" | "battlegroundReport" | "officialSeason" | "battlegroundConsent">>, groupId: string, lang: Lang = "en", emojis: ClassEmojis = {}): Promise<PvpPostData> {
  const group = await db.dungeonGroup.findUniqueOrThrow({ where: { id: groupId } });
  const signups = await db.dungeonGroupSignup.findMany({ where: { groupId }, include: { member: true }, orderBy: { joinedAt: "asc" } });
  const timeZone = await loadCardTimeZone(db, group.guildId);
  const leader = await db.member.findUnique({ where: { id: group.leaderId }, select: { discordUserId: true } });
  const members = await loadFinderMembers(db as never, signups, { guildId: group.guildId, kind: group.kind, minLevel: group.minLevel, maxLevel: group.maxLevel });
  const player = (m: FinderMember): PvpPostPlayer => {
    const className = canonicalClass(m.character?.className) ?? m.character?.className;
    return { name: memberName(m), role: m.role, color: className ? classColor(className) : undefined, level: m.level ?? undefined, line: memberLine(m, lang, emojis) };
  };
  const id = activityOfGroup(group.kind, group.activity);
  return { activityEn: id ? activityLabel(id, "en") : undefined, activityFr: id ? activityLabel(id, "fr") : undefined, id: group.id, title: group.title, size: group.maxSize, status: group.status as PvpPostData["status"], timeZone, createdAt: group.createdAt, minLevel: group.minLevel, maxLevel: group.maxLevel,
    leaderDiscordId: leader?.discordUserId ?? "0", voiceChannelId: group.voiceChannelId, members: members.filter(m => m.status === "SIGNED_UP").map(player), waiting: members.filter(m => m.status === "WAITLISTED").map(player),
    average: groupAverages(members, lang) ?? undefined, legend: memberLegend(members, lang) ?? undefined };
}

/** The message body for a PvP group: picture + embed (the picture is skipped when it cannot be drawn). */
export async function pvpPostPayload(db: Parameters<typeof loadPvpPostData>[0], groupId: string, lang: Lang, emojis: ClassEmojis = {}): Promise<{ embeds: EmbedBuilder[]; files: AttachmentBuilder[] }> {
  const data = await loadPvpPostData(db, groupId, lang, emojis);
  const png = await scoreCardPng(pvpGroupCard(data, lang)).catch(() => null);
  return { embeds: [pvpGroupEmbed(data, lang, png ? PVP_CARD_FILE : undefined)], files: png ? [cardAttachment(png, PVP_CARD_FILE)] : [] };
}
