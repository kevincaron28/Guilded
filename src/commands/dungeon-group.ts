import { grantable } from "../services/grantable.js";
import { pilotGuildScope } from "../hosted-pilot.js";
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, escapeMarkdown, LabelBuilder, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type Client, type Guild as DiscordGuild, type GuildMember, type ModalSubmitInteraction,
  type GuildTextBasedChannel, type OverwriteResolvable, type StringSelectMenuInteraction,
  MessageFlags,
} from "discord.js";
import type { DungeonGroup, RaidRole } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { serializeDungeonGroup } from "../services/dungeon-group-queue.js";
import { hasPermission, isPermissionRole } from "../permissions.js";
import { asGroupKind, createDungeonGroupService, GROUP_CAPS, GROUP_KINDS, groupSize, shouldDeleteVoice, shouldDeleteClosedPost, shouldExpireOpenGroup, type GroupKind } from "../services/dungeon-group.js";
import { DUNGEON_GUIDE_CREATE_ID, DUNGEON_GUIDE_KIND_ID, LFG_ROLE_NAMES } from "../services/dungeon-guide.js";
import { PVP_OPEN_PER_LEADER } from "../services/pvp-group.js";
import { pvpPostPayload } from "../services/pvp-group-post.js";
import { activityFromId, activityLabel, FINDER_ACTIVITIES, finderChannelFor, finderIsMerged, isPvpKind, offeredActivities, type FinderActivity } from "../services/group-finder.js";
import { finderScores, type FinderScores } from "../services/finder-scores.js";
import { groupAverages, loadFinderMembers, memberLegend, memberLine } from "../services/finder-members.js";
import { characterName, loadClassEmojis, localClassName, type ClassEmojis } from "../services/character-display.js";
import { finderFit } from "../services/finder-fit.js";
import { FIT_REFUSAL, hardcoreNames } from "../services/mobile-groups.js";
import { FINDER_DUNGEONS, OTHER_DUNGEON, groupFormTitle } from "../services/group-form.js";
import { alertRecipients, dungeonLevelsFromTitle, dungeonNameFromTitle, parseLevelRange, rolesFromTitle, type AlertGroup } from "../services/group-alerts.js";
import { guildService, requireGuildContext } from "./context.js";
import { BRAND } from "../brand.js";
import { asLang, tx, type Lang } from "../i18n.js";
import { FINDER_RAID, finderRaidChoice, openFinderRaid } from "./finder-raid.js";

// /dungeon group: a 5-player signup with Tank/Healer/DPS buttons. When it is
// full (or the leader presses Start) the bot creates a private temporary
// voice channel for the group and deletes it once it has been empty a few
// minutes or the group is closed.

const service = createDungeonGroupService(prisma);
export const DUNGEON_GROUP_PREFIX = "dgrp:";

// The form for a new group. A dungeon (owner, 22 December 2026) gets separate boxes: the dungeon from a list, the time, the roles
// wanted and the levels, plus a note; the post's title is built from them (services/group-form.ts). The other kinds keep one
// what / when / who box and the group size. The kind travels in the form's id ("dguide:create:PVP").
function dungeonGroupModal(lang: Lang, activityId: FinderActivity = "DUNGEON") {
  const activity = FINDER_ACTIVITIES[activityId];
  const kind = activity.kind;
  const info = GROUP_KINDS[kind];
  const modal = new ModalBuilder()
    .setCustomId(`${DUNGEON_GUIDE_CREATE_ID}:${activityId}`)
    .setTitle((kind === "DUNGEON" ? `${info.emoji} ${tx(lang, info.label)}` : `${activity.emoji} ${activityLabel(activityId, lang)}`).slice(0, 45));
  const levels = new TextInputBuilder().setCustomId("levels")
    .setPlaceholder(tx(lang, "e.g. 55-60, or 60. Empty: guessed from the dungeon"))
    .setStyle(TextInputStyle.Short).setMaxLength(9).setRequired(false);
  if (kind === "DUNGEON") {
    const fr = lang === "fr";
    const dungeons = new StringSelectMenuBuilder().setCustomId("dungeon").setPlaceholder(tx(lang, "Pick the dungeon")).setRequired(true)
      .addOptions(...FINDER_DUNGEONS.map(row => ({ label: row.en, value: row.key, description: `${row.short} · ${fr ? "niv." : "lvl"} ${row.min}-${row.max}` })),
        { label: tx(lang, "Other (name it in the note)"), value: OTHER_DUNGEON, emoji: "✏️" });
    const roles = new StringSelectMenuBuilder().setCustomId("roles").setPlaceholder(tx(lang, "Any role")).setRequired(false).setMinValues(0).setMaxValues(3)
      .addOptions((["TANK", "HEALER", "DPS"] as const).map(role => ({ label: ROLE_LABELS[lang][role].split(" ")[1]!, value: role, emoji: ROLE_LABELS[lang][role].split(" ")[0]! })));
    return modal.addLabelComponents(
      new LabelBuilder().setLabel(tx(lang, "Dungeon")).setStringSelectMenuComponent(dungeons),
      new LabelBuilder().setLabel(tx(lang, "Time")).setTextInputComponent(new TextInputBuilder().setCustomId("when")
        .setPlaceholder(tx(lang, "e.g. now, 8:00 PM, tonight 9pm")).setStyle(TextInputStyle.Short).setMaxLength(20).setRequired(false)),
      new LabelBuilder().setLabel(tx(lang, "Roles needed")).setDescription(tx(lang, "Empty: every role")).setStringSelectMenuComponent(roles),
      new LabelBuilder().setLabel(tx(lang, "Levels (optional)")).setTextInputComponent(levels),
      new LabelBuilder().setLabel(tx(lang, "Note (optional)")).setTextInputComponent(new TextInputBuilder().setCustomId("note")
        .setPlaceholder(tx(lang, "e.g. quick run, quest, Arena wing")).setStyle(TextInputStyle.Short).setMaxLength(60).setRequired(false)));
  }
  const input = new TextInputBuilder()
    .setCustomId("title")
    .setLabel(tx(lang, "What, when, and who you need"))
    .setPlaceholder(tx(lang, "e.g. Warsong Gulch at 9pm, level 60"))
    .setStyle(TextInputStyle.Short)
    .setMinLength(3)
    .setMaxLength(80)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  if (!info.roles) {
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder()
      .setCustomId("size").setLabel(tx(lang, "Group size ({min} to {max})", { min: info.minSize, max: info.maxSize }))
      .setPlaceholder(String(activity.size)).setStyle(TextInputStyle.Short).setMaxLength(2).setRequired(false)));
  }
  // 5.0: the level range, for group alerts (empty: guessed from the dungeon in the title).
  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(levels.setLabel(tx(lang, "Levels (optional)"))));
  return modal;
}

/** The new group's title: from the dungeon form's boxes, or the one box of the other kinds (and of a form opened before 22 Dec 2026). */
export function submittedTitle(fields: ModalSubmitInteraction["fields"], lang: Lang): string | null {
  if (!fields.fields.has("dungeon")) return fields.getTextInputValue("title").trim();
  const text = (id: string) => fields.fields.has(id) ? fields.getTextInputValue(id) : "";
  return groupFormTitle({ dungeon: fields.getStringSelectValues("dungeon")[0] ?? "", when: text("when"),
    roles: fields.fields.has("roles") ? fields.getStringSelectValues("roles") : [], note: text("note") }, lang);
}

// The pinned button. With the merged finder (the default) it asks the activity first: dungeon, battleground, arena or
// world PvP. With the merge off it opens the dungeon form at once, as before.
export async function handleDungeonGuideButton(interaction: ButtonInteraction): Promise<void> {
  if (interaction.customId !== DUNGEON_GUIDE_CREATE_ID || !interaction.guild) return;
  const record = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const settings = await guildService.getSettings(record.id);
  const lang = asLang(settings?.language);
  if (!finderIsMerged(settings)) { await interaction.showModal(dungeonGroupModal(lang, "DUNGEON")); return; }
  const fr = lang === "fr";
  const choices = offeredActivities(true).map(id => ({ label: activityLabel(id, lang), value: id as string, emoji: FINDER_ACTIVITIES[id].emoji, description: fr ? FINDER_ACTIVITIES[id].hintFr : FINDER_ACTIVITIES[id].hintEn }));
  // Raids sit after dungeons, for whoever may post one here (commands/finder-raid.ts).
  const raid = await finderRaidChoice(interaction, record.id, settings, lang);
  if (raid) choices.splice(1, 0, raid);
  await interaction.reply({ flags: MessageFlags.Ephemeral, content: fr ? "Quel type de groupe cherches-tu ?" : "What kind of group are you looking for?",
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(DUNGEON_GUIDE_KIND_ID)
      .setPlaceholder(raid ? (fr ? "Donjon, raid, champ de bataille, arène ou PvP" : "Dungeon, raid, battleground, arena or PvP")
        : fr ? "Donjon, champ de bataille, arène ou PvP en monde ouvert" : "Dungeon, battleground, arena or world PvP")
      .addOptions(choices))] });
}

// The pinned menu: the kind picked, then its form.
export async function handleDungeonGuideSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  if (interaction.customId !== DUNGEON_GUIDE_KIND_ID || !interaction.guild) return;
  const record = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const settings = await guildService.getSettings(record.id);
  const lang = asLang(settings?.language);
  if (interaction.values[0] === FINDER_RAID) { await openFinderRaid(interaction, record.id, settings, lang); return; }
  const activity = activityFromId(interaction.values[0]);
  if (activity !== "DUNGEON" && !finderIsMerged(settings)) {
    await interaction.reply({ content: lang === "fr" ? "Les groupes PvP se publient dans leur salon dédié." : "Post PvP groups in the PvP groups channel.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.showModal(dungeonGroupModal(lang, activity));
}

// The group's level range: the Levels box, else (dungeons and leveling) the dungeon in the title.
function groupLevels(kind: GroupKind, title: string, typed: string): { minLevel: number | null; maxLevel: number | null } {
  const range = parseLevelRange(typed) ?? (kind === "DUNGEON" || kind === "LEVELING" ? dungeonLevelsFromTitle(title) : null);
  return { minLevel: range?.min ?? null, maxLevel: range?.max ?? null };
}

// Posts a new group: the kind's "LFG" role is pinged (as before 5.0), plus the members whose
// group alerts fit it (kind, level, roles still needed), mentioned by name.
export async function postGroup(
  guild: DiscordGuild, channel: GuildTextBasedChannel, group: { id: string; guildId: string; kind: string; title: string; status: DungeonGroup["status"]; minLevel: number | null; maxLevel: number | null },
  leaderDiscordId: string, lang: Lang
): Promise<void> {
  const kind = asGroupKind(group.kind);
  const ping = pingRoleId(guild, kind);
  const pingedByRole = new Set(ping ? guild.roles.cache.get(ping)?.members.map((m) => m.id) ?? [] : []);
  const users = await matchingAlertUsers(group.guildId, {
    kind, minLevel: group.minLevel, maxLevel: group.maxLevel, rolesNeeded: rolesFromTitle(group.title), leaderDiscordId
  }, pingedByRole);
  const mentions = [...(ping ? [`<@&${ping}>`] : []), ...users.map((id) => `<@${id}>`)];
  const message = await channel.send({
    ...(mentions.length ? { content: mentions.join(" ") } : {}),
    ...await groupBody(group.id, kind, lang, guild),
    components: buttons(group.id, group.status, lang),
    allowedMentions: { roles: ping ? [ping] : [], users }
  });
  await service.setMessage(group.id, channel.id, message.id);
}

// The Discord ids of members whose alerts fit the group.
async function matchingAlertUsers(guildId: string, group: AlertGroup, alreadyPinged: Set<string>): Promise<string[]> {
  const alerts = await prisma.groupAlert.findMany({
    where: { guildId, kinds: { has: group.kind } },
    include: { member: { select: { discordUserId: true, characters: { select: { level: true } } } } }
  });
  // Advanced subscribers use the bounded delivery path; never also mention them
  // through this older unbounded per-post matching path.
  return alertRecipients(group, alerts.filter(alert => !alert.subscription).map((alert) => ({
    discordUserId: alert.member.discordUserId, kinds: alert.kinds, roles: alert.roles, levels: alert.member.characters.map((c) => c.level)
  })), alreadyPinged);
}

// The role pinged for a kind (a role named e.g. "LFG PvP"), or null.
function pingRoleId(guild: DiscordGuild, kind: GroupKind): string | null {
  const name = LFG_ROLE_NAMES[kind].toLowerCase();
  return guild.roles.cache.find((role) => role.name.toLowerCase() === name)?.id ?? null;
}

export async function handleDungeonGuideModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (!interaction.customId.startsWith(DUNGEON_GUIDE_CREATE_ID) || !interaction.guild) return;
  const requestedKind = interaction.customId.slice(DUNGEON_GUIDE_CREATE_ID.length + 1);
  const activityId = activityFromId(requestedKind);
  const activity = FINDER_ACTIVITIES[activityId];
  const kind = activity.kind;
  if (requestedKind && !(requestedKind.toUpperCase() in FINDER_ACTIVITIES) && requestedKind !== "PVP") {
    await interaction.reply({ content: "The bot forms dungeon and PvP groups here. Use the dedicated channels for other groups.", flags: MessageFlags.Ephemeral });
    return;
  }
  const askedSize = GROUP_KINDS[kind].roles ? null : Number(interaction.fields.fields.has("size") ? interaction.fields.getTextInputValue("size") : "") || activity.size;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = interaction.guild;
  const record = await guildService.ensureGuild(guild.id, guild.name);
  const member = await guildService.ensureMember(record.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const settings = await guildService.getSettings(record.id);
  const targetId = finderChannelFor(settings, activityId);
  const channel = targetId ? await guild.channels.fetch(targetId).catch(() => null) : null;
  if (!channel?.isTextBased() || !("send" in channel)) {
    throw new Error("I can't post in the configured group finder channel. Check /setup start status:true and channel permissions.");
  }
  const lang = asLang(settings?.language);
  if (isPvpKind(kind)) {
    const open = await prisma.dungeonGroup.count({ where: { guildId: record.id, kind: { in: ["PVP", "WORLDPVP"] }, leaderId: member.id, status: { in: ["OPEN", "STARTED"] } } });
    if (open >= PVP_OPEN_PER_LEADER) {
      throw new Error(lang === "fr" ? `Tu as déjà ${open} groupes PvP ouverts : fermes-en un avant d'en créer un autre.` : `You already have ${open} open PvP groups: close one before starting another.`);
    }
  }
  const title = submittedTitle(interaction.fields, lang);
  if (!title) throw new Error(tx(lang, "Name the dungeon in the note when you pick Other."));
  const levels = groupLevels(kind, title, interaction.fields.fields.has("levels") ? interaction.fields.getTextInputValue("levels") : "");
  const group = await service.create({
    guildId: record.id,
    title,
    leaderId: member.id,
    channelId: channel.id,
    kind,
    activity: activity.activity,
    size: askedSize,
    ...levels
  });
  await postGroup(guild, channel, group, interaction.user.id, lang);
  await interaction.editReply({
    content: tx(lang, "Posted your group in <#{id}>. You're the leader: pick your role with the buttons, and press **Start now** when ready (or it starts by itself at {size} players).", { id: channel.id, size: group.maxSize })
  });
}

const ROLE_LABELS: Record<Lang, Record<RaidRole, string>> = {
  en: { TANK: "🛡️ Tank", HEALER: "💚 Healer", DPS: "⚔️ DPS" },
  fr: { TANK: "🛡️ Tank", HEALER: "💚 Heal", DPS: "⚔️ DPS" }
};

async function groupLang(guildId: string): Promise<Lang> {
  return asLang((await guildService.getSettings(guildId))?.language);
}

/** The post's picture and embed: the PvP finder has its own card layout (services/pvp-group-post.ts), the others a plain embed. */
async function groupBody(groupId: string, kind: GroupKind, lang: Lang, guild?: DiscordGuild): Promise<{ embeds: EmbedBuilder[]; files: AttachmentBuilder[] }> {
  const emojis = guild ? await loadClassEmojis(guild).catch(() => ({})) : {};
  if (isPvpKind(kind)) return pvpPostPayload(prisma, groupId, lang, emojis);
  return { embeds: [await groupEmbed(groupId, emojis)], files: [] };
}

async function groupEmbed(groupId: string, emojis: ClassEmojis = {}): Promise<EmbedBuilder> {
  const group = await prisma.dungeonGroup.findUniqueOrThrow({ where: { id: groupId } });
  const lang = await groupLang(group.guildId);
  const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
  const ROLE_LABEL = ROLE_LABELS[lang];
  const signups = await service.members(groupId);
  const kind = asGroupKind(group.kind);
  const info = GROUP_KINDS[kind];
  // Each player shows like on a raid sign-up (owner, 23 December 2026): icon, character, level, item level, then the dungeon's
  // timing rating, role grade and runs of this dungeon this season (Guilded's own uploads; a fact not known is left out).
  const scores: FinderScores | null = kind === "DUNGEON" ? await finderScores(prisma, group.guildId).catch(() => null) : null;
  const dungeon = group.dungeonName ?? dungeonNameFromTitle(group.title);
  const members = await loadFinderMembers(prisma, signups, {
    guildId: group.guildId, kind, dungeonName: dungeon, dungeonKey: group.dungeonKey ?? null, minLevel: group.minLevel, maxLevel: group.maxLevel, scores
  });
  const seated = members.filter(m => m.status === "SIGNED_UP");
  const lines = (rows: typeof members) => rows.map(m => memberLine(m, lang, emojis)).join("\n").slice(0, 1024);
  const inGroup = seated.length;
  const levels = group.minLevel !== null || group.maxLevel !== null
    ? (() => { const min = group.minLevel ?? 1, max = group.maxLevel ?? 80; return min === max ? String(min) : max >= 80 ? `${min}+` : `${min}-${max}`; })()
    : null;
  const embed = new EmbedBuilder()
    .setColor(group.status === "CLOSED" ? 0x808080 : 0xd4af37)
    .setTitle(`${info.emoji} ${group.title}`)
    .setDescription(`${tx(lang, info.label)}${levels ? ` · ${T("Levels")} ${levels}` : ""}`);
  if (info.roles) {
    for (const role of ["TANK", "HEALER", "DPS"] as const) {
      const rows = seated.filter(m => m.role === role);
      embed.addFields({ name: `${ROLE_LABEL[role]} ${rows.length}/${GROUP_CAPS[role]}`, value: rows.length ? lines(rows) : `— ${T("open seat")}` });
    }
  } else {
    embed.addFields({ name: `${T("Players")} ${inGroup}/${group.maxSize}`, value: seated.length ? lines(seated) : "—" });
  }
  const leader = (await prisma.member.findUnique({ where: { id: group.leaderId }, select: { discordUserId: true } }))?.discordUserId ?? "0";
  embed.addFields(
    { name: T("Status"), value: group.status === "OPEN" ? T("Open — {count}/{size}", { count: inGroup, size: group.maxSize }) : group.status === "STARTED" ? T("Started") : T("Closed"), inline: true },
    { name: T("Leader"), value: `<@${leader}>`, inline: true }
  );
  const average = groupAverages(members, lang);
  if (average) embed.addFields({ name: T("Average"), value: average, inline: true });
  const wants = [group.minRating ? T("Rating {rating}+", { rating: group.minRating }) : null, group.minGrade ? T("Role grade {grade}+", { grade: group.minGrade }) : null, group.voiceOptional ? T("Voice optional") : null].filter(Boolean);
  if (wants.length) embed.addFields({ name: T("Leader asks"), value: wants.join(" · "), inline: true });
  const waiting = members.filter(m => m.status === "WAITLISTED");
  if (waiting.length) embed.addFields({ name: T("Waitlist"), value: waiting.map(m => `${memberLine(m, lang, emojis)} (${ROLE_LABEL[m.role]})`).join("\n").slice(0, 1000) });
  const legend = memberLegend(members, lang);
  if (legend) embed.addFields({ name: "\u200b", value: legend });
  if (group.voiceChannelId) embed.addFields({ name: T("Voice"), value: T("<#{id}> (private to the group; deleted when empty)", { id: group.voiceChannelId }) });
  return embed.setFooter({ text: T("Group {id}", { id: group.id }) });
}

function buttons(groupId: string, status: string, lang: Lang) {
  if (status === "CLOSED") return [];
  const T = (english: string) => tx(lang, english);
  const b = (action: string, label: string, style: ButtonStyle) =>
    new ButtonBuilder().setCustomId(`${DUNGEON_GROUP_PREFIX}${groupId}:${action}`).setLabel(label).setStyle(style);
  const roleRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    b("TANK", "Tank", ButtonStyle.Primary), b("HEALER", T("Healer"), ButtonStyle.Success), b("DPS", "DPS", ButtonStyle.Danger),
    b("CHAR", T("Change character"), ButtonStyle.Secondary), b("LEAVE", T("Leave"), ButtonStyle.Secondary)
  );
  const leaderRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...(status === "OPEN" ? [b("START", T("Start now (voice)"), ButtonStyle.Success)] : []),
    b("CLOSE", T("Close group"), ButtonStyle.Secondary)
  );
  return [roleRow, leaderRow];
}

export async function syncGroupPost(guild: DiscordGuild, groupId: string): Promise<void> {
  try {
    const group = await prisma.dungeonGroup.findUnique({ where: { id: groupId } });
    if (!group?.signupChannelId || !group.signupMessageId) return;
    const channel = await guild.channels.fetch(group.signupChannelId).catch(() => null);
    if (!channel?.isTextBased()) return;
    const message = await channel.messages.fetch(group.signupMessageId).catch(() => null);
    const lang = await groupLang(group.guildId);
    const body = await groupBody(groupId, asGroupKind(group.kind), lang, guild);
    await message?.edit({ ...body, ...(body.files.length ? { attachments: [] } : {}), components: buttons(groupId, group.status, lang), allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("Failed to sync dungeon group post", error);
  }
}

async function dungeonVoiceOverwrites(guild: DiscordGuild, group: DungeonGroup): Promise<OverwriteResolvable[]> {
  const groupId = group.id;
  const signups = await prisma.dungeonGroupSignup.findMany({ where: { groupId, status: "SIGNED_UP" }, include: { member: true } });
  const leader = await prisma.member.findUnique({ where: { id: group.leaderId } });
  await guild.roles.fetch();
  const me = guild.members.me;
  const allow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak];
  const userIds = new Set([...signups.map((s) => s.member.discordUserId), ...(leader ? [leader.discordUserId] : [])]);
  const leadership = guild.roles.cache.filter((role) => isPermissionRole("guildMaster", role) || isPermissionRole("officer", role));
  return grantable(guild, [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.Connect] },
    ...[...userIds].map((id) => ({ id, allow })),
    ...leadership.map((role) => ({ id: role.id, allow })),
    ...(me ? [{ id: me.id, allow: [...allow, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] }] : [])
  ]);
}

export async function syncDungeonVoiceAccess(guild: DiscordGuild, groupId: string): Promise<void> {
  const group = await prisma.dungeonGroup.findUnique({ where: { id: groupId } });
  if (!group || group.status !== "STARTED" || !group.voiceChannelId) return;
  const voice = await guild.channels.fetch(group.voiceChannelId);
  if (voice?.type === ChannelType.GuildVoice) {
    await voice.permissionOverwrites.set(await dungeonVoiceOverwrites(guild, group), `${BRAND.name} dungeon roster updated`);
  }
}

// Creates the group's private voice channel: only signed-up players, the
// leader, and leadership roles can join. Needs Manage Channels.
async function createVoice(guild: DiscordGuild, groupId: string): Promise<string | null> {
  const group = await prisma.dungeonGroup.findUniqueOrThrow({ where: { id: groupId } });
  const overwrites = await dungeonVoiceOverwrites(guild, group);
  const settings = await guildService.getSettings(group.guildId);
  // Same category as the group's own post (the dungeon or the PvP groups channel), else the dungeon signups channel.
  const signupId = group.signupChannelId ?? settings?.dungeonSignupChannelId;
  const signupChannel = signupId ? await guild.channels.fetch(signupId).catch(() => null) : null;
  const parent = signupChannel && "parentId" in signupChannel ? signupChannel.parentId : null;
  const channel = await guild.channels.create({
    name: `🎧 ${group.title}`.slice(0, 100), type: ChannelType.GuildVoice, userLimit: Math.min(99, group.maxSize),
    ...(parent ? { parent } : {}), permissionOverwrites: overwrites, reason: `${BRAND.name} dungeon group ${group.id}`
  });
  return channel.id;
}

// Starts the group: creates the voice channel and updates the post. Shared
// by the Start button and by the group filling up.
export async function startGroup(guild: DiscordGuild, groupId: string): Promise<string | null> {
  const current = await prisma.dungeonGroup.findUnique({ where: { id: groupId } });
  if (!current || current.status === "CLOSED") return null;
  if (current.status === "STARTED") return current.voiceChannelId;
  let voiceId: string | null = null;
  try {
    voiceId = await createVoice(guild, groupId);
  } catch (error) {
    console.warn(`Could not create the dungeon voice channel: ${error instanceof Error ? error.message : String(error)}`);
  }
  await service.markStarted(groupId, voiceId);
  await syncGroupPost(guild, groupId);
  return voiceId;
}

const discordCode = (error: unknown): number => error && typeof error === "object" && "code" in error ? Number(error.code) : 0;
// The channel is gone (10003), or the bot may not see or delete it (50001, 50013): asking again changes nothing.
const voiceOutOfReach = (error: unknown): boolean => [10003, 50001, 50013].includes(discordCode(error));

/** Deletes a group's voice channel. False when Discord failed for now, so the cleanup pass must ask again. */
async function deleteVoice(guild: DiscordGuild, voiceChannelId: string): Promise<boolean> {
  try {
    const channel = await guild.channels.fetch(voiceChannelId);
    await channel?.delete(`${BRAND.name} dungeon group closed`);
    return true;
  } catch (error) {
    return voiceOutOfReach(error);
  }
}

async function closeGroup(guild: DiscordGuild, groupId: string): Promise<void> {
  const group = await prisma.dungeonGroup.findUnique({ where: { id: groupId } });
  const deleted = !group?.voiceChannelId || await deleteVoice(guild, group.voiceChannelId);
  await service.close(groupId);
  await syncGroupPost(guild, groupId);
  // The group closes for its members either way; the closed row keeps the channel's id so cleanupDungeonGroups can delete it later.
  if (!deleted) await prisma.dungeonGroup.update({ where: { id: groupId }, data: { voiceChannelId: group!.voiceChannelId } });
}

// /dungeon group title:<text>
export async function executeDungeonGroup(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context || !interaction.guild) return;
  const settings = await guildService.getSettings(context.guildId);
  const channel = (settings?.dungeonSignupChannelId ? await interaction.guild.channels.fetch(settings.dungeonSignupChannelId).catch(() => null) : null) ?? interaction.channel;
  if (!channel?.isTextBased() || !("send" in channel)) throw new Error("I can't post in that channel. Set a dungeon signups channel in /setup.");
  const lang = asLang(settings?.language);
  const title = interaction.options.getString("title", true);
  const group = await service.create({
    guildId: context.guildId, title, leaderId: context.memberId, channelId: channel.id, kind: "DUNGEON", size: groupSize("DUNGEON"),
    ...groupLevels("DUNGEON", title, "")
  });
  await postGroup(interaction.guild, channel as GuildTextBasedChannel, group, interaction.user.id, lang);
  await interaction.reply({ content: tx(lang, "Posted your group in <#{id}>. You're the leader: pick your role with the buttons, and press **Start now** when ready (or it starts by itself at {size} players).", { id: channel.id, size: group.maxSize }), flags: MessageFlags.Ephemeral });
}

const isLeadership = (member: GuildMember | null) => !!member && hasPermission(member, "raidLeader");

// Creating a voice channel can take longer than Discord's 3 second window,
// so acknowledge first and answer with editReply; errors are shown to the clicker.
export async function handleDungeonGroupButton(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
  const [groupId = "", action] = interaction.customId.slice(DUNGEON_GROUP_PREFIX.length).split(":");
  // The character picker and its confirm button replace their own private message; the post's buttons open a new private reply.
  if (interaction.isStringSelectMenu() || action === CONFIRM) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await serializeDungeonGroup(groupId, () => handleDungeonGroupAction(interaction));
  } catch (error) {
    const text = error instanceof Error && error.message.length < 200 ? error.message : tx(await groupLang((await guildService.ensureGuild(interaction.guildId ?? "", interaction.guild?.name ?? "")).id).catch(() => "en" as Lang), "Could not update the group.");
    await interaction.editReply({ content: text, components: [] }).catch(() => undefined);
  }
}

/** A member's characters for the picker: main first, then by level (Discord lists 25 at most). */
async function ownCharacters(memberId: string) {
  return prisma.character.findMany({ where: { memberId }, orderBy: [{ isMain: "desc" }, { level: "desc" }, { name: "asc" }], take: 25,
    select: { id: true, name: true, displayName: true, className: true, level: true, realm: true, race: true, ruleset: true } }).catch(() => []);
}
type OwnCharacter = Awaited<ReturnType<typeof ownCharacters>>[number];

/** The confirm button's action: `dgrp:<group>:ok:<role>:<character>`. */
const CONFIRM = "ok";

/**
 * The private "which character?" question for a role (owner, 23 December 2026: join with the character you play, not always the main).
 * Nobody joins until the green button is pressed (owner, 28 December 2026: "maybe a confirm button so its clear that the character is
 * picked"): Discord sends nothing when a member picks the option a menu already shows, so a preselected character could never be
 * joined with. The button names the character and the role; `refusal` says why the shown character cannot join, and holds the button.
 */
function characterPicker(groupId: string, role: RaidRole, characters: OwnCharacter[], lang: Lang, shown: OwnCharacter, refusal: string | null, seated: boolean) {
  const fr = lang === "fr";
  const name = characterName(shown);
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${DUNGEON_GROUP_PREFIX}${groupId}:pick:${role}`)
    .setPlaceholder(tx(lang, "Pick your character"))
    .addOptions(characters.map(c => {
      const description = [c.className ? localClassName(c.className, lang) : null, c.level ? `${fr ? "niv." : "lvl"} ${c.level}` : null].filter(Boolean).join(" · ").slice(0, 100);
      return { label: characterName(c).slice(0, 100), value: c.id, default: c.id === shown.id, ...(description ? { description } : {}) };
    }));
  const [emoji, roleName] = ROLE_LABELS[lang][role].split(" ") as [string, string];
  const confirm = new ButtonBuilder().setCustomId(`${DUNGEON_GROUP_PREFIX}${groupId}:${CONFIRM}:${role}:${shown.id}`)
    .setLabel(tx(lang, "Confirm: {name}, {role}", { name: name.slice(0, 50), role: roleName })).setEmoji(emoji).setStyle(ButtonStyle.Success).setDisabled(refusal !== null);
  return {
    content: `${tx(lang, seated ? "Which character do you play in this group?" : "Which character do you join with?")}\n${refusal ? `⚠️ **${escapeMarkdown(name)}** · ${refusal}`
      : tx(lang, seated ? "Nothing changes until you press the green button." : "You're not in yet: press the green button to confirm.")}`,
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(menu),
      new ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>().addComponents(confirm)
    ]
  };
}

/** Says whether a character can join this group in game (levels, ruleset, faction, Hardcore): the phone's check, now on the Discord buttons too. */
async function fitCheck(group: DungeonGroup, memberId: string, lang: Lang): Promise<(character: OwnCharacter) => string | null> {
  if (group.leaderId === memberId) return () => null;
  const hardcore = await hardcoreNames(prisma as never, group.guildId, [memberId]);
  return character => {
    const verdict = finderFit({ name: character.name, className: character.className ?? null, level: character.level ?? null, realm: character.realm ?? null, ruleset: character.ruleset ?? null, race: character.race ?? null,
      hardcore: hardcore.has(`${memberId}:${character.name.toLowerCase()}`) },
    { roles: false, minLevel: group.minLevel ?? null, maxLevel: group.maxLevel ?? null, ruleset: group.ruleset ?? null, faction: group.faction ?? null, hardcore: group.hardcore ?? false, openRoles: ["TANK", "HEALER", "DPS"] });
    if (verdict.fits) return null;
    const [en, fr] = FIT_REFUSAL[verdict.reason].split(" / ");
    return (lang === "fr" ? fr : en) ?? FIT_REFUSAL[verdict.reason];
  };
}

async function handleDungeonGroupAction(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
  const [groupId, action, pickedRole, confirmedId] = interaction.customId.slice(DUNGEON_GROUP_PREFIX.length).split(":");
  if (!interaction.guild || !groupId || !action) return;
  const guild = interaction.guild;
  const record = await guildService.ensureGuild(guild.id, guild.name);
  const member = await guildService.ensureMember(record.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = await groupLang(record.id);
  const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
  const ROLE_LABEL = ROLE_LABELS[lang];
  const group = await prisma.dungeonGroup.findFirst({ where: { id: groupId, guildId: record.id } });
  if (!group || group.status === "CLOSED") {
    await interaction.editReply({ content: T("That group is closed."), components: [] });
    return;
  }
  const canManage = group.leaderId === member.id || isLeadership(interaction.member as GuildMember | null);
  let content = "";
  // The role the member joins as (a role button, or the role a character pick was opened for).
  let joinedAs: RaidRole | null = null;

  const isRole = (value: string | undefined): value is RaidRole => value === "TANK" || value === "HEALER" || value === "DPS";
  type Seat = { role: RaidRole; status: string; characterId: string | null } | null;
  const seatOf = (): Promise<Seat> => prisma.dungeonGroupSignup.findUnique({ where: { groupId_memberId: { groupId, memberId: member.id } }, select: { role: true, status: true, characterId: true } }).catch(() => null);
  // Always says whether the member is in, with which character and as what; a role change also says which role was left.
  const join = async (role: RaidRole, character: OwnCharacter | null, characterId: string | null, before: Seat) => {
    const { signup } = await service.join(groupId, record.id, member.id, role, characterId);
    joinedAs = role;
    const who = character ? `**${escapeMarkdown(characterName(character))}** · ` : "";
    const left = before?.status === "SIGNED_UP" && before.role !== role ? before.role : null;
    if (signup.status === "SIGNED_UP") content = `✅ ${who}${T("You're in as {role}.", { role: ROLE_LABEL[role] })}${left ? ` ${T("You no longer hold a {role} spot: one role per player.", { role: ROLE_LABEL[left] })}` : ""}`;
    else content = `⏳ ${who}${T("{role} is full: you're on the waitlist and will move up if a slot opens.", { role: ROLE_LABEL[role] })}${left ? ` ${T("You gave up your {role} spot: press {role} to take it back.", { role: ROLE_LABEL[left] })}` : ""}`;
    // Someone joining a started group gets into its voice channel.
    if (group.status === "STARTED" && group.voiceChannelId && signup.status === "SIGNED_UP") {
      const voice = await guild.channels.fetch(group.voiceChannelId).catch(() => null);
      if (voice?.type === ChannelType.GuildVoice) {
        await voice.permissionOverwrites.edit(interaction.user.id, { ViewChannel: true, Connect: true, Speak: true }).catch(() => undefined);
        content += ` ${T("Voice: <#{id}>", { id: voice.id })}`;
      }
    }
  };

  // The question with a character already shown: the one asked for, else the first that can join (main first).
  const ask = async (role: RaidRole, characters: OwnCharacter[], seated: boolean, wanted?: string | null) => {
    const refusal = await fitCheck(group, member.id, lang);
    const shown = characters.find(c => c.id === wanted) ?? characters.find(c => !refusal(c)) ?? characters[0]!;
    await interaction.editReply(characterPicker(groupId, role, characters, lang, shown, refusal(shown), seated));
  };

  if (isRole(action)) {
    const existing = await seatOf();
    const characters = await ownCharacters(member.id);
    if (!existing?.characterId && characters.length > 1) {
      await ask(action, characters, !!existing);
      return;
    }
    // One character (or none linked): join with it right away; a member already in keeps their character when changing role.
    const only = characters.length === 1 ? characters[0]! : null;
    if (only && !existing) {
      const refusal = (await fitCheck(group, member.id, lang))(only);
      if (refusal) throw new Error(refusal);
    }
    const playing = existing?.characterId ? characters.find(c => c.id === existing.characterId) ?? null : only;
    await join(action, playing, existing?.characterId ?? only?.id ?? null, existing);
  } else if (action === "pick" && isRole(pickedRole) && interaction.isStringSelectMenu()) {
    // Another character picked in the menu: shown with its own confirm button, nobody joins yet.
    const characters = await ownCharacters(member.id);
    if (!characters.some(c => c.id === interaction.values[0])) throw new Error(T("Pick one of your own characters."));
    await ask(pickedRole, characters, !!(await seatOf()), interaction.values[0]);
    return;
  } else if (action === CONFIRM && isRole(pickedRole)) {
    const characters = await ownCharacters(member.id);
    const character = characters.find(c => c.id === confirmedId);
    if (!character) throw new Error(T("Pick one of your own characters."));
    const existing = await seatOf();
    // Checked again: the character or the group may have changed since the question.
    if ((await fitCheck(group, member.id, lang))(character)) {
      await ask(pickedRole, characters, !!existing, character.id);
      return;
    }
    await join(pickedRole, character, character.id, existing);
  } else if (action === "CHAR") {
    const existing = await seatOf();
    if (!existing) throw new Error(T("Join with a role first, then change your character."));
    const characters = await ownCharacters(member.id);
    if (characters.length < 2) throw new Error(T("You have only one linked character."));
    await ask(existing.role, characters, true, existing.characterId);
    return;
  } else if (action === "LEAVE") {
    const { promoted } = await service.leave(groupId, record.id, member.id);
    content = T("You left the group.");
    for (const signup of promoted) {
      await interaction.client.users.send(signup.member.discordUserId, T("A {role} slot opened in **{title}**: you're in.", { role: ROLE_LABEL[signup.role], title: group.title })).catch(() => undefined);
    }
  } else if (action === "START") {
    if (!canManage) throw new Error(T("Only the group leader or a raid leader can start the group."));
    if (group.status !== "OPEN") throw new Error(T("This group has already started."));
    const voiceId = await startGroup(guild, groupId);
    content = voiceId ? T("Started. Voice channel: <#{id}> (private, deleted when empty).", { id: voiceId }) : T("Started, but I couldn't create a voice channel (I need the Manage Channels permission).");
  } else if (action === "CLOSE") {
    if (!canManage) throw new Error(T("Only the group leader or a raid leader can close the group."));
    await closeGroup(guild, groupId);
    content = T("Group closed.");
  }

  if (joinedAs || action === "LEAVE") {
    await syncDungeonVoiceAccess(guild, groupId).catch((error: unknown) => {
      console.warn("Dungeon voice access update failed", error);
      content += ` ${T("Your signup was saved, but voice access could not be updated. Ask an officer.")}`;
    });
  }
  await interaction.editReply({ content: content || T("Done."), components: [] });
  if (action !== "START" && action !== "CLOSE") await syncGroupPost(guild, groupId);
  // A full open group starts by itself.
  if (joinedAs && group.status === "OPEN" && (await service.isFull(groupId))) {
    await startGroup(guild, groupId);
    await interaction.followUp({ content: T("The group is full: I created its voice channel. Check the post."), flags: MessageFlags.Ephemeral }).catch(() => undefined);
  }
}

// Runs every couple of minutes: deletes group voice channels that have been
// empty a while, and closes groups that were never finished.
export async function cleanupDungeonGroups(client: Client): Promise<void> {
  const now = new Date();
  const groups = await prisma.dungeonGroup.findMany({ where: { ...pilotGuildScope, OR: [{ status: { in: ["OPEN", "STARTED"] } }, { status: "CLOSED", signupMessageId: { not: null } }, { status: "CLOSED", voiceChannelId: { not: null } }] } });
  for (const candidate of groups) {
    await serializeDungeonGroup(candidate.id, async () => {
      try {
        const group = await prisma.dungeonGroup.findUnique({ where: { id: candidate.id } });
        if (!group) return;
        const guildRow = await prisma.guild.findUnique({ where: { id: group.guildId }, select: { discordId: true } });
        const guild = guildRow ? client.guilds.cache.get(guildRow.discordId) : undefined;
        if (!guild) return;
        if (group.status === "CLOSED") {
          // A voice channel Discord did not delete when the group closed: tried again on each pass, for a day at most.
          if (group.voiceChannelId && (await deleteVoice(guild, group.voiceChannelId) || shouldExpireOpenGroup(group.closedAt ?? group.createdAt, now))) {
            await prisma.dungeonGroup.update({ where: { id: group.id }, data: { voiceChannelId: null } });
          }
          if (!shouldDeleteClosedPost(group.closedAt, now) || !group.signupChannelId || !group.signupMessageId) return;
          try {
            const channel = await guild.channels.fetch(group.signupChannelId);
            if (!channel?.isTextBased() || !("messages" in channel)) return;
            await channel.messages.delete(group.signupMessageId);
          } catch (error) { if (![10003, 10008].includes(discordCode(error))) throw error; } // the channel or the post is already gone
          await prisma.dungeonGroup.update({ where: { id: group.id }, data: { signupMessageId: null } });
          return;
        }
        if (group.status === "OPEN" && shouldExpireOpenGroup(group.createdAt, now)) {
          await closeGroup(guild, group.id);
          return;
        }
        if (group.status !== "STARTED") return;
        if (!group.voiceChannelId) {
          // Started without a voice channel (Discord refused to make it): nothing ever empties, so the group ends after a day.
          if (shouldExpireOpenGroup(group.startedAt ?? group.createdAt, now)) await closeGroup(guild, group.id);
          return;
        }
        const voice = await guild.channels.fetch(group.voiceChannelId).catch((error: unknown) => { if (voiceOutOfReach(error)) return null; throw error; });
        if (!voice || voice.type !== ChannelType.GuildVoice) {
          await service.close(group.id);
          await syncGroupPost(guild, group.id);
          return;
        }
        if (voice.members.size > 0) {
          if (group.voiceEmptySince) await prisma.dungeonGroup.update({ where: { id: group.id }, data: { voiceEmptySince: null } });
          return;
        }
        if (!group.voiceEmptySince) {
          await prisma.dungeonGroup.update({ where: { id: group.id }, data: { voiceEmptySince: now } });
        } else if (shouldDeleteVoice(group.voiceEmptySince, now)) {
          await closeGroup(guild, group.id);
        }
      } catch (error) {
        console.warn(`Dungeon group cleanup failed for ${candidate.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }
}
