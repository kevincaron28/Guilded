import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  type ButtonInteraction, type ChatInputCommandInteraction, type Guild as DiscordGuild, type GuildMember
} from "discord.js";
import { prisma } from "../database.js";
import { asLang, t, type Lang } from "../i18n.js";
import { hasPermission } from "../permissions.js";
import { discordWhen, whenOf } from "../services/raid-time.js";
import { createRaidService } from "../services/raid.js";
import { cleanCharacterName } from "../services/character-display.js";
import { voiceAttendancePlan, nameList } from "../services/voice-attendance.js";
import {
  DEFAULT_OPEN_RAID_LOOT, OPEN_RAIDS_PER_MEMBER, RAID_POINTS_MIN_MINUTES, briefSignups, isOpenRaidLoot, leadResultText, leaderBriefText, lootLabel, missingRolesText,
  raidCommunityPoints, runsOpenRaid, stepDown, volunteerToLead
} from "../services/open-raid.js";
import { guildService } from "./context.js";
import { officerId } from "../services/officer-buttons.js";
import { syncSignupEmbed } from "./raid.js";
import { askWhen } from "./when.js";

// Open raids on Discord (services/open-raid.ts has the rules): /raid open posts one, the post's 👑 Lead button volunteers and
// opens the Leader panel, whose buttons run the raid without a Raid Leader role.

const raidService = createRaidService(prisma);
export const RAID_LEAD_PREFIX = "raidlead:";
type PanelAction = "START" | "VOICE" | "INVITES" | "FILL" | "END" | "CANCEL" | "STEPDOWN";
const ACTIONS: PanelAction[] = ["START", "VOICE", "INVITES", "FILL", "END", "CANCEL", "STEPDOWN"];

const isRaidLeaderRole = (interaction: { member: unknown }) => {
  const member = interaction.member as GuildMember | null;
  return !!member && typeof member.permissions?.has === "function" && hasPermission(member, "raidLeader");
};

/** Why this person can't post an open raid right now, or null. Raid Leaders and above always can. */
export async function openRaidRefusal(guildId: string, userId: string, leads: boolean, settings: { openRaidsLeadersOnly?: boolean | null } | null, lang: Lang): Promise<string | null> {
  if (leads) return null;
  if (settings?.openRaidsLeadersOnly) return t(lang, "openRaid.leadersOnly");
  const planned = await prisma.raid.count({ where: { guildId, open: true, createdBy: userId, status: { in: ["PLANNED", "ACTIVE"] }, isTest: false } });
  return planned >= OPEN_RAIDS_PER_MEMBER ? t(lang, "openRaid.tooMany", { count: planned }) : null;
}

/** /raid open: any member posts a guild raid with no core, a loot method and (by default) themselves as its leader. */
export async function executeOpenRaid(interaction: ChatInputCommandInteraction, context: { guildId: string; memberId: string }): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const settings = await guildService.getSettings(context.guildId);
  const lang = asLang(settings?.language);
  const refusal = await openRaidRefusal(context.guildId, interaction.user.id, isRaidLeaderRole(interaction), settings, lang);
  if (refusal) { await interaction.editReply({ content: refusal }); return; }
  const loot = interaction.options.getString("loot");
  const lootMethod = isOpenRaidLoot(loot) ? loot : DEFAULT_OPEN_RAID_LOOT;
  const lead = interaction.options.getBoolean("lead") ?? true;
  const description = interaction.options.getString("description");
  const preset = interaction.options.getString("preset");
  const tanks = interaction.options.getInteger("tanks");
  const healers = interaction.options.getInteger("healers");
  const dps = interaction.options.getInteger("dps");
  const melee = interaction.options.getInteger("melee");
  const ranged = interaction.options.getInteger("ranged");
  const when = await askWhen(interaction, { time: interaction.options.getString("time", true) }, { zone: settings?.timezone ?? "America/Toronto", lang, expired: t(lang, "when.expired") });
  if (!when) return;
  const raid = await raidService.create({
    guildId: context.guildId,
    title: interaction.options.getString("title", true),
    scheduledAt: when.start,
    plannedEndAt: when.end,
    createdBy: interaction.user.id,
    open: true,
    lootMethod,
    // No loot option picked: the default, shown with "check with the raid leader".
    ...(isOpenRaidLoot(loot) ? {} : { lootDefault: true }),
    ...(lead ? { leaderMemberId: context.memberId } : {}),
    ...(preset ? { preset } : {}),
    ...(description === null ? {} : { description }),
    ...(tanks === null ? {} : { tankLimit: tanks }),
    ...(healers === null ? {} : { healerLimit: healers }),
    ...(dps === null ? {} : { dpsLimit: dps }),
    ...(melee === null ? {} : { meleeLimit: melee }),
    ...(ranged === null ? {} : { rangedLimit: ranged })
  });
  if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raid.id);
  await interaction.editReply({ components: [], content: t(lang, "openRaid.created", {
    raid: raid.title, when: discordWhen(whenOf(raid), lang), loot: lootLabel(lang, lootMethod) ?? lootMethod,
    lead: t(lang, lead ? "openRaid.createdLead" : "openRaid.createdNoLead")
  }) });
}

export function leaderPanel(raidId: string, status: string, lang: Lang): ActionRowBuilder<ButtonBuilder>[] {
  const b = (action: PanelAction, key: Parameters<typeof t>[1], style: ButtonStyle, disabled = false) =>
    new ButtonBuilder().setCustomId(`${RAID_LEAD_PREFIX}${raidId}:${action}`).setLabel(t(lang, key)).setStyle(style).setDisabled(disabled);
  const planned = status === "PLANNED", active = status === "ACTIVE";
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      b("START", "openRaid.panel.start", ButtonStyle.Success, !planned),
      b("VOICE", "openRaid.panel.voice", ButtonStyle.Primary, !active),
      b("INVITES", "openRaid.panel.invites", ButtonStyle.Secondary),
      b("FILL", "openRaid.panel.fill", ButtonStyle.Secondary, !planned && !active),
      b("END", "openRaid.panel.end", ButtonStyle.Danger, !active)),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      b("STEPDOWN", "openRaid.panel.stepDown", ButtonStyle.Secondary, !planned && !active),
      b("CANCEL", "openRaid.panel.cancel", ButtonStyle.Danger, !planned),
      // The officer tools' edit form and signup controls (remove, bench, move up), which also answer the raid's leader and poster.
      new ButtonBuilder().setCustomId(officerId("raid", raidId, "edit")).setLabel(t(lang, "openRaid.panel.edit")).setStyle(ButtonStyle.Secondary).setDisabled(!planned),
      new ButtonBuilder().setCustomId(officerId("raid", raidId, "sig")).setLabel(lang === "fr" ? "👥 Inscrits" : "👥 Signups").setStyle(ButtonStyle.Secondary).setDisabled(!planned))
  ];
}

async function memberOf(interaction: ButtonInteraction) {
  const guild = await guildService.ensureGuild(interaction.guild!.id, interaction.guild!.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id, (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  return { guild, member, lang };
}

/** The signup post's 👑 Lead button: volunteer when nobody leads; the leader, the poster and Raid Leaders get the Leader panel. */
export async function handleLeadButton(interaction: ButtonInteraction, raidId: string): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { guild, member, lang } = await memberOf(interaction);
  const result = await volunteerToLead(prisma, raidId, guild.id, member.id);
  const raid = await prisma.raid.findFirst({ where: { id: raidId, guildId: guild.id }, select: { title: true, status: true, open: true, createdBy: true, leaderMemberId: true } });
  if (!raid) { await interaction.editReply({ content: leadResultText(lang, { status: "closed" }) }); return; }
  const runs = runsOpenRaid(raid, { id: member.id, discordUserId: interaction.user.id }) || isRaidLeaderRole(interaction);
  const text = result.status === "already" ? t(lang, "openRaid.panel.title", { raid: raid.title }) : leadResultText(lang, result);
  await interaction.editReply({ content: text, components: runs && raid.open ? leaderPanel(raidId, raid.status, lang) : [] });
  if (result.status === "leading") await syncSignupEmbed(interaction.guild, guild.id, raidId);
}

/** A Leader panel button. Re-checks on every click that the clicker still runs this raid. */
export async function handleLeaderPanelButton(interaction: ButtonInteraction): Promise<void> {
  const [raidId, raw] = interaction.customId.slice(RAID_LEAD_PREFIX.length).split(":");
  const action = ACTIONS.find(value => value === raw);
  if (!interaction.guild || !raidId || !action) return;
  await interaction.deferUpdate();
  const { guild, member, lang } = await memberOf(interaction);
  const raid = await prisma.raid.findFirst({ where: { id: raidId, guildId: guild.id }, select: {
    id: true, title: true, status: true, open: true, createdBy: true, leaderMemberId: true, scheduledAt: true, lootMethod: true,
    tankLimit: true, healerLimit: true, dpsLimit: true, signupChannelId: true, signupMessageId: true, leader: { select: { displayName: true } }
  } });
  const say = async (content: string, status = raid?.status ?? "CANCELLED") =>
    interaction.editReply({ content, components: raid?.open ? leaderPanel(raidId, status, lang) : [], allowedMentions: { parse: [] } });
  if (!raid || !raid.open) { await interaction.editReply({ content: leadResultText(lang, { status: raid ? "not-open" : "closed" }), components: [] }); return; }
  if (!runsOpenRaid(raid, { id: member.id, discordUserId: interaction.user.id }) && !isRaidLeaderRole(interaction)) {
    await interaction.editReply({ content: t(lang, "openRaid.panel.notLeader"), components: [] });
    return;
  }
  const signups = () => prisma.raidSignup.findMany({ where: { raidId, status: { not: "CANCELLED" } }, orderBy: { signedUpAt: "asc" },
    select: { role: true, status: true, late: true, characterName: true, memberId: true, member: { select: { displayName: true, discordUserId: true } } } });
  const caps = { TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit };

  if (action === "STEPDOWN") {
    const done = await stepDown(prisma, raidId, guild.id, member.id);
    await interaction.editReply({ content: done ? t(lang, "openRaid.lead.stepped") : t(lang, "openRaid.panel.notLeader"), components: [] });
    if (done) await syncSignupEmbed(interaction.guild, guild.id, raidId);
    return;
  }
  if (action === "INVITES") {
    const rows = await signups();
    const leaderChar = rows.find(row => row.memberId === raid.leaderMemberId)?.characterName;
    await say(leaderBriefText(lang, { title: raid.title, scheduledAt: raid.scheduledAt, lootMethod: raid.lootMethod, caps, signups: briefSignups(rows) },
      leaderChar ? cleanCharacterName(leaderChar) : undefined));
    return;
  }
  if (action === "FILL") {
    const rows = await signups();
    const missing = missingRolesText(lang, { caps, signups: rows.map(row => ({ role: row.role, status: row.status })) });
    if (!missing) { await say(t(lang, "openRaid.panel.fillNone")); return; }
    // The leader's character name (players whisper it in game), else their Discord name.
    const leaderRow = rows.find(row => row.memberId === raid.leaderMemberId);
    const leaderName = leaderRow?.characterName ? cleanCharacterName(leaderRow.characterName) : raid.leader?.displayName ?? null;
    await postOpenRaidFill(interaction.guild, guild.id, raid, leaderName, missing, lang, interaction);
    await say(t(lang, "openRaid.panel.fillDone"));
    return;
  }
  if (action === "CANCEL") {
    if (raid.status !== "PLANNED") { await say(t(lang, "openRaid.panel.notPlanned")); return; }
    await raidService.cancel(raidId, guild.id);
    await syncSignupEmbed(interaction.guild, guild.id, raidId);
    await interaction.editReply({ content: t(lang, "openRaid.panel.cancelled"), components: [] });
    return;
  }
  if (action === "START") {
    if (raid.status !== "PLANNED") { await say(t(lang, "openRaid.panel.notPlanned")); return; }
    await raidService.start(raidId, guild.id);
    await syncSignupEmbed(interaction.guild, guild.id, raidId);
    await say(t(lang, "openRaid.panel.started"), "ACTIVE");
    return;
  }
  if (action === "VOICE") {
    if (raid.status !== "ACTIVE" && raid.status !== "COMPLETED") { await say(t(lang, "openRaid.panel.notActive")); return; }
    const channel = (interaction.member as GuildMember | null)?.voice?.channel ?? null;
    if (!channel?.isVoiceBased()) { await say(t(lang, "openRaid.panel.noVoice")); return; }
    const inVoice = [...channel.members.values()].filter(person => !person.user.bot).map(person => ({ discordUserId: person.id, displayName: person.displayName }));
    const known = await prisma.member.findMany({ where: { guildId: guild.id, discordUserId: { in: inVoice.map(person => person.discordUserId) }, status: "ACTIVE", isTest: false }, select: { id: true, discordUserId: true } });
    const recorded = new Set((await prisma.raidAttendance.findMany({ where: { raidId, memberId: { in: known.map(row => row.id) } }, select: { memberId: true } })).map(row => row.memberId));
    const plan = voiceAttendancePlan({ inVoice, known, recorded, signups: (await signups()).map(row => ({ discordUserId: row.member.discordUserId, name: row.characterName ? cleanCharacterName(row.characterName) : row.member.displayName, status: row.status })) });
    const marked = await raidService.recordPresentIfMissing(raidId, guild.id, plan.mark, interaction.user.id, `voice: ${channel.name}`.slice(0, 200));
    if (raid.status === "COMPLETED") await raidCommunityPoints(prisma, raidId, interaction.user.id);
    await say(t(lang, "openRaid.panel.voiceDone", { count: marked, channel: channel.name.slice(0, 100),
      missing: plan.missing.length ? t(lang, "openRaid.panel.voiceMissing", { names: nameList(plan.missing, 700) }) : "" }));
    return;
  }
  // END
  if (raid.status !== "ACTIVE") { await say(t(lang, "openRaid.panel.notActive")); return; }
  await raidService.end(raidId, guild.id);
  await syncSignupEmbed(interaction.guild, guild.id, raidId);
  const points = await raidCommunityPoints(prisma, raidId, interaction.user.id);
  await say(points?.tooShort ? t(lang, "openRaid.panel.endedShort", { minutes: RAID_POINTS_MIN_MINUTES }) : points
    ? t(lang, "openRaid.panel.ended", { count: points.members, leader: points.leader && raid.leaderMemberId === member.id ? t(lang, "openRaid.panel.endedLeader") : "" })
    : t(lang, "openRaid.panel.endedNoSeason"), "COMPLETED");
}

/** "Call for players": the open seats in the guild's raid signup channel (where everyone reads), with a link to the post. */
async function postOpenRaidFill(discordGuild: DiscordGuild, guildId: string, raid: { title: string; scheduledAt: Date; signupChannelId: string | null; signupMessageId: string | null },
  leaderName: string | null, roles: string, lang: Lang, interaction: ButtonInteraction): Promise<void> {
  const settings = await guildService.getSettings(guildId);
  const target = settings?.raidSignupChannelId ? await discordGuild.channels.fetch(settings.raidSignupChannelId).catch(() => null) : null;
  const channel = target?.isTextBased() ? target : interaction.channel;
  if (!channel?.isSendable()) throw new Error("I can't post in the raid signup channel. Check my permissions there.");
  const when = Math.floor(raid.scheduledAt.getTime() / 1000);
  const link = raid.signupChannelId && raid.signupMessageId ? `\nhttps://discord.com/channels/${discordGuild.id}/${raid.signupChannelId}/${raid.signupMessageId}` : "";
  await channel.send({ content: t(lang, "openRaid.fill", { raid: raid.title, when: `<t:${when}:F>`, roles,
    leader: leaderName ? t(lang, "openRaid.fillLeader", { leader: leaderName }) : "" }) + link, allowedMentions: { parse: [] } });
}
