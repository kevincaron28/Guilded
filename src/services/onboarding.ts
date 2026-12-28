import { pinnedMessages } from "./pins.js";
import { hostedPilot } from "../hosted-pilot.js";
import { PILOT_DENIED } from "./pilot-policy.js";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder,
  type ButtonInteraction, type Client, type Guild as DiscordGuild, type GuildMember, type GuildTextBasedChannel,
  type Role, type StringSelectMenuInteraction,
  MessageFlags,
} from "discord.js";
import type { GuildSettings } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { createGuildService } from "./guild.js";
import { characterLinkPrompt } from "./character-link-prompt.js";
import { issueCharacterPairingCode } from "./character-pairing.js";
import { selfRoleProblem } from "./selfrole.js";
import { panelArtEmbed, panelArtUrl } from "./panel-art.js";
import { runAutoGameReminders, stopReminders } from "./game-reminder.js";
import { runAutoLinkReminders } from "./link-reminder.js";
import { asLang, t, type Lang } from "../i18n.js";

// Onboarding: the buttons a new member gets on the welcome message and on the pinned panel of
// the welcome channel. Every answer is private (ephemeral), so nothing depends on open DMs:
//   rules   where the rules are, and "I have read them" (recorded in MemberOnboarding)
//   games   a menu of the roles picked in /setup (one role per game opens that game's section)
//   pair    addon-first character instructions and current main/alts
//   companion    optional companion steps (Sign in with Discord), explicitly requested
//   paircode     a one-use code for companions older than 7.2, only when asked for
//   steps   a personal checklist of the three above
// With the rules gate on, pairing waits until the rules are accepted (games never do), and the applicant
// role is given at that moment instead of on join (someone who accepted, left and came back gets it on
// join). A server can also name a rules role, given for accepting them with the gate on or off.
// Button ids carry the server id so the same buttons work in a private message.

const guildService = createGuildService(prisma);
// Exported so tests can stub settings lookups.
export const onboardingGuildService = guildService;

import { findWowRoleId } from "./invite-channel.js";
import { requestInviteRow } from "./invite-request.js";
import { keepPrivateReply } from "./private-reply-cleanup.js";

export const ONBOARD_PREFIX = "onboard:";
export const MAX_ONBOARDING_ROLES = 25;
const NUDGE_AFTER_MS = 24 * 60 * 60 * 1000;
// Someone who joined long before the reminder was turned on is left alone.
const NUDGE_UNTIL_MS = 72 * 60 * 60 * 1000;
const NUDGES_PER_RUN = 25;

type Action = "rules" | "accept" | "games" | "pick" | "pair" | "chat" | "companion" | "paircode" | "steps" | "stop";
const customId = (action: Action, discordGuildId: string) => `${ONBOARD_PREFIX}${action}:${discordGuildId}`;

type StepSettings = Pick<GuildSettings, "welcomeRoleIds" | "rulesChannelId">;

// Each step: done, not done, or null when this server does not use it.
export interface OnboardingProgress { rules: boolean | null; games: boolean | null; character: boolean; professions?: boolean; firstRaid?: boolean }

export function rulesGateActive(settings: Pick<GuildSettings, "rulesGate" | "rulesChannelId">): boolean {
  return settings.rulesGate && !!settings.rulesChannelId;
}

// Addon-only members can finish Discord onboarding without linking a character or companion.
// Specific raid signup policies still enforce their own character requirements.
export function onboardingIncomplete(progress: OnboardingProgress): boolean {
  return progress.rules === false || progress.games === false;
}

export function onboardingButtons(settings: StepSettings, discordGuildId: string, lang: Lang): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>();
  const add = (action: Action, key: Parameters<typeof t>[1], style: ButtonStyle) =>
    row.addComponents(new ButtonBuilder().setCustomId(customId(action, discordGuildId)).setLabel(t(lang, key)).setStyle(style));
  if (settings.rulesChannelId) add("rules", "onboard.button.rules", ButtonStyle.Primary);
  if (settings.welcomeRoleIds.length > 0) add("games", "onboard.button.games", ButtonStyle.Primary);
  add("pair", "onboard.button.pair", ButtonStyle.Secondary);
  add("chat", "onboard.button.chat", ButtonStyle.Secondary);
  add("steps", "onboard.button.steps", ButtonStyle.Success);
  return row;
}

export function checklistText(progress: OnboardingProgress, lang: Lang, guildName: string): string {
  const mark = (done: boolean) => (done ? "✅" : "⬜");
  const lines = [t(lang, "onboard.steps.title", { guild: guildName })];
  if (progress.rules !== null) lines.push(`${mark(progress.rules)} ${t(lang, "onboard.steps.rules")}`);
  if (progress.games !== null) lines.push(`${mark(progress.games)} ${t(lang, "onboard.steps.games")}`);
  lines.push(`${mark(progress.character)} ${t(lang, "onboard.steps.characterOptional")}`);
  if (progress.professions !== undefined) lines.push(`${mark(progress.professions)} ${t(lang, "onboard.steps.professionsOptional")}`);
  if (progress.firstRaid !== undefined) lines.push(`${mark(progress.firstRaid)} ${t(lang, "onboard.steps.firstRaidOptional")}`);
  lines.push("", t(lang, onboardingIncomplete(progress) ? "onboard.steps.next" : "onboard.steps.done"));
  return lines.join("\n");
}

// The pinned panel of the welcome channel.
export function welcomePanel(settings: StepSettings, discordGuild: Pick<DiscordGuild, "id" | "name">, lang: Lang) {
  const lines = [t(lang, "onboard.panel.intro", { guild: discordGuild.name }), ""];
  if (settings.rulesChannelId) lines.push(t(lang, "onboard.panel.rules", { channel: `<#${settings.rulesChannelId}>` }));
  if (settings.welcomeRoleIds.length > 0) lines.push(t(lang, "onboard.panel.games"));
  lines.push(t(lang, "onboard.panel.pair"), t(lang, "onboard.panel.chat"), t(lang, "onboard.panel.steps"));
  return {
    embeds: [new EmbedBuilder().setTitle(t(lang, "onboard.panel.title")).setColor(0xd4af37).setDescription(lines.join("\n")).setImage(panelArtUrl("invite"))],
    components: [onboardingButtons(settings, discordGuild.id, lang)]
  };
}

const PANEL_TITLES = new Set([t("en", "onboard.panel.title"), t("fr", "onboard.panel.title")]);
type PanelMessage = { embeds: { title: string | null; description: string | null; image?: { url: string } | null }[]; components: unknown[] };
const buttonCount = (row: unknown) => (row as { components?: unknown[] } | undefined)?.components?.length;
const isPanel = (message: PanelMessage) => message.embeds.some((embed) => !!embed.title && PANEL_TITLES.has(embed.title));
function panelIsCurrent(message: PanelMessage, panel: ReturnType<typeof welcomePanel>): boolean {
  return message.embeds[0]?.title === panel.embeds[0]?.data.title
    && message.embeds[0]?.description === panel.embeds[0]?.data.description
    && (message.embeds[0]?.image?.url ?? null) === (panel.embeds[0]?.data.image?.url ?? null)
    && buttonCount(message.components[0]) === panel.components[0]?.components.length;
}

export async function welcomePanelState(channel: GuildTextBasedChannel, settings: StepSettings, lang: Lang): Promise<"current" | "outdated" | "missing"> {
  const pins = await pinnedMessages(channel).catch(() => null);
  const existing = pins?.find((message) => isPanel(message));
  if (!existing) return "missing";
  return panelIsCurrent(existing, welcomePanel(settings, channel.guild, lang)) ? "current" : "outdated";
}

// Pins the panel, or brings the pinned one up to date. Safe to call again.
export async function ensureWelcomePanel(channel: GuildTextBasedChannel, settings: StepSettings, lang: Lang): Promise<void> {
  const panel = welcomePanel(settings, channel.guild, lang);
  const pins = await pinnedMessages(channel).catch(() => null);
  const existing = pins?.find((message) => isPanel(message));
  if (existing) {
    if (existing.editable && !panelIsCurrent(existing, panel)) await existing.edit(panel);
    return;
  }
  const message = await channel.send(panel);
  await message.pin().catch(() => undefined);
}

// Roles a member may give themselves: still listed in the settings, still existing, and harmless.
function offeredRoles(settings: Pick<GuildSettings, "welcomeRoleIds">, discordGuild: DiscordGuild): Role[] {
  return settings.welcomeRoleIds
    .map((id) => discordGuild.roles.cache.get(id))
    .filter((role): role is Role => !!role && !selfRoleProblem({ id: role.id, name: role.name, managed: role.managed, permissions: role.permissions.bitfield }, discordGuild.id))
    .slice(0, MAX_ONBOARDING_ROLES);
}

export async function rulesAccepted(guildId: string, discordUserId: string): Promise<boolean> {
  const state = await prisma.memberOnboarding.findUnique({ where: { guildId_discordUserId: { guildId, discordUserId } } });
  return !!state?.rulesAcceptedAt;
}

// True when this member must accept the rules before doing anything else.
export async function rulesPending(guildId: string, settings: Pick<GuildSettings, "rulesGate" | "rulesChannelId">, discordUserId: string): Promise<boolean> {
  return rulesGateActive(settings) && !(await rulesAccepted(guildId, discordUserId));
}

// With the gate on, the applicant role follows the accepted rules: on the "accept" button, on the rules button for someone
// who accepted before and lost it, and when they come back to the server (Discord drops every role on leaving). The caller
// checks the acceptance. Someone already in the guild (Member role, or the role of a mapped WoW rank, which can replace
// it) does not go back to applicant. False only when Discord refused the role.
export async function giveApplicantRole(
  guildId: string, settings: Pick<GuildSettings, "rulesGate" | "rulesChannelId" | "applicantRoleId" | "memberRoleId">, member: GuildMember, reason: string
): Promise<boolean> {
  const { applicantRoleId, memberRoleId } = settings;
  const held = member.roles.cache;
  if (!rulesGateActive(settings) || !applicantRoleId || held.has(applicantRoleId) || (memberRoleId && held.has(memberRoleId))) return true;
  const ranks = await prisma.guildRankRole.findMany({ where: { guildId }, select: { discordRoleId: true } });
  if (ranks.some((rank) => held.has(rank.discordRoleId))) return true;
  try {
    await member.roles.add(applicantRoleId, reason);
    return true;
  } catch (error) {
    console.error(`Failed to assign applicant role to ${member.id}`, error);
    return false;
  }
}

// The role for accepting the rules (GuildSettings.rulesRoleId), whether or not the gate is on. It is only ever added: pressing
// the button again never takes it back. The caller checks the acceptance. False when the role is gone, carries staff
// powers (never handed out by a button), or Discord refused it.
export async function giveRulesRole(settings: Pick<GuildSettings, "rulesRoleId">, member: GuildMember, reason: string): Promise<boolean> {
  const { rulesRoleId } = settings;
  if (!rulesRoleId || member.roles.cache.has(rulesRoleId)) return true;
  const role = member.guild.roles.cache.get(rulesRoleId);
  if (!role || selfRoleProblem({ id: role.id, name: role.name, managed: role.managed, permissions: role.permissions.bitfield }, member.guild.id)) {
    console.error(`Rules role ${rulesRoleId} is missing or cannot be handed out in ${member.guild.id}`);
    return false;
  }
  try {
    await member.roles.add(rulesRoleId, reason);
    return true;
  } catch (error) {
    console.error(`Failed to assign rules role to ${member.id}`, error);
    return false;
  }
}

// Everything an accepted member is owed: the applicant role the gate held back, and the rules role.
async function giveAcceptedRoles(guildId: string, settings: GuildSettings, member: GuildMember, reason: string): Promise<boolean> {
  const applicant = await giveApplicantRole(guildId, settings, member, reason);
  const rules = await giveRulesRole(settings, member, reason);
  return applicant && rules;
}

async function loadProgress(guildId: string, settings: GuildSettings, member: GuildMember): Promise<OnboardingProgress> {
  const roles = offeredRoles(settings, member.guild);
  const owner = { guildId, discordUserId: member.id };
  const [characters, professions, firstRaid] = await Promise.all([
    prisma.character.count({ where: { member: owner } }),
    prisma.professionSkill.count({ where: { character: { member: owner } } }),
    prisma.raidSignup.count({ where: { member: owner, status: "SIGNED_UP", raid: { guildId, isTest: false, status: { not: "CANCELLED" } } } })
  ]);
  return {
    rules: settings.rulesChannelId ? await rulesAccepted(guildId, member.id) : null,
    games: roles.length > 0 ? roles.some((role) => member.roles.cache.has(role.id)) : null,
    character: characters > 0, professions: professions > 0, firstRaid: firstRaid > 0
  };
}

export function rulesPrompt(settings: Pick<GuildSettings, "rulesChannelId">, discordGuildId: string, lang: Lang, first = false) {
  return {
    content: `${first ? `${t(lang, "onboard.rules.first")}\n` : ""}${t(lang, "onboard.rules.prompt", { channel: `<#${settings.rulesChannelId}>` })}`,
    embeds: [panelArtEmbed("rules")],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(customId("accept", discordGuildId)).setLabel(t(lang, "onboard.button.accept")).setStyle(ButtonStyle.Success))]
  };
}

// Clicks on the onboarding buttons and the game menu.
export async function handleOnboardingInteraction(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
  const [action, discordGuildId] = interaction.customId.slice(ONBOARD_PREFIX.length).split(":") as [Action, string | undefined];
  if (!discordGuildId) return;
  if (!hostedPilot.allows(discordGuildId)) { await interaction.reply({ content: PILOT_DENIED, flags: MessageFlags.Ephemeral }); return; }
  // Every button answers privately; the selection updates its already-private menu.
  // Acknowledge before Discord/DB calls so a slow connection cannot expire the click.
  if (action === "pick" && interaction.isStringSelectMenu()) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const discordGuild = interaction.guild?.id === discordGuildId
    ? interaction.guild
    : await interaction.client.guilds.fetch(discordGuildId).catch(() => null);
  if (!discordGuild) {
    await interaction.editReply({ content: "I'm no longer in that server." });
    return;
  }
  const member = await discordGuild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) {
    await interaction.editReply({ content: `You're not in ${discordGuild.name} anymore.` });
    return;
  }
  const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
  const settings = await guildService.getSettings(guild.id);
  if (!settings) return;
  const lang = asLang(settings.language);
  const buttons = () => onboardingButtons(settings, discordGuild.id, lang);
  const checklist = async (progress?: OnboardingProgress) =>
    checklistText(progress ?? await loadProgress(guild.id, settings, member), lang, discordGuild.name);

  // The "Stop reminders" button of a game reminder: remembered, and it works whatever else is pending.
  if (action === "stop") {
    await stopReminders(prisma, guild.id, member.id);
    await interaction.editReply({ content: t(lang, "gamerem.stopped") });
    return;
  }

  if (action === "steps") {
    await interaction.editReply({ content: await checklist(), components: [buttons()] });
    return;
  }

  if (action === "rules") {
    if (!settings.rulesChannelId) {
      await interaction.editReply({ content: t(lang, "onboard.gone") });
    } else if (await rulesAccepted(guild.id, member.id)) {
      const roleNote = await giveAcceptedRoles(guild.id, settings, member, "Rules already accepted") ? "" : `\n${t(lang, "onboard.roleFailed")}`;
      await interaction.editReply({ content: `${t(lang, "onboard.rules.already", { channel: `<#${settings.rulesChannelId}>` })}${roleNote}\n\n${await checklist()}`, components: [buttons()] });
    } else {
      await interaction.editReply(rulesPrompt(settings, discordGuild.id, lang));
    }
    return;
  }

  if (action === "accept") {
    const key = { guildId_discordUserId: { guildId: guild.id, discordUserId: member.id } };
    const state = await prisma.memberOnboarding.findUnique({ where: key });
    if (!state?.rulesAcceptedAt) {
      await prisma.memberOnboarding.upsert({
        where: key,
        create: { guildId: guild.id, discordUserId: member.id, rulesAcceptedAt: new Date() },
        update: { rulesAcceptedAt: new Date() }
      });
    }
    // With the gate on, the applicant role was held back on join: it comes now, with the rules role.
    const roleNote = await giveAcceptedRoles(guild.id, settings, member, "Rules accepted") ? "" : `\n${t(lang, "onboard.roleFailed")}`;
    const progress = { ...await loadProgress(guild.id, settings, member), rules: true };
    await interaction.editReply({ content: `${t(lang, "onboard.rules.thanks")}${roleNote}\n\n${await checklist(progress)}`, components: [buttons()] });
    return;
  }

  // Picking games never waits for the rules (owner, 10 December 2026); linking a character still does.
  if (action !== "games" && action !== "pick" && await rulesPending(guild.id, settings, member.id)) {
    await interaction.editReply(rulesPrompt(settings, discordGuild.id, lang, true));
    return;
  }

  if (action === "games") {
    const roles = offeredRoles(settings, discordGuild);
    if (roles.length === 0) {
      await interaction.editReply({ content: t(lang, "onboard.gone") });
      return;
    }
    const menu = new StringSelectMenuBuilder().setCustomId(customId("pick", discordGuild.id))
      .setPlaceholder(t(lang, "onboard.games.placeholder")).setMinValues(0).setMaxValues(roles.length)
      .addOptions(roles.map((role) => ({ label: role.name.slice(0, 100), value: role.id, default: member.roles.cache.has(role.id) })));
    await interaction.editReply({
      content: settings.welcomeRolePrompt ?? t(lang, "onboard.games.prompt"),
      embeds: [panelArtEmbed("games")],
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)]
    });
    return;
  }

  if (action === "pick" && interaction.isStringSelectMenu()) {
    const roles = offeredRoles(settings, discordGuild);
    const wanted = new Set(interaction.values);
    const held = new Set(roles.filter((role) => member.roles.cache.has(role.id)).map((role) => role.id));
    const failed: string[] = [];
    for (const role of roles) {
      const had = member.roles.cache.has(role.id);
      if (had === wanted.has(role.id)) continue;
      try {
        if (had) await member.roles.remove(role, "Onboarding game menu");
        else await member.roles.add(role, "Onboarding game menu");
        if (had) held.delete(role.id);
        else held.add(role.id);
      } catch {
        failed.push(role.name);
      }
    }
    // Discord's role methods return a clone; the original cache can lag behind the REST result.
    const picked = roles.filter((role) => held.has(role.id));
    const progress = { ...await loadProgress(guild.id, settings, member), games: picked.length > 0 };
    const lines = [picked.length ? t(lang, "onboard.games.saved", { roles: picked.map((role) => `**${role.name}**`).join(", ") }) : t(lang, "onboard.games.none")];
    if (failed.length) lines.push(t(lang, "onboard.games.failed", { roles: failed.join(", ") }));
    // Picked World of Warcraft and the server has an invite channel: offer the one-click guild invite request.
    const wowRoleId = findWowRoleId(discordGuild.roles.cache.values(), settings.inviteWowRoleId);
    const inviteRow = wowRoleId && held.has(wowRoleId) && settings.inviteChannelId && settings.inviteQueueEnabled
      ? [requestInviteRow(lang, discordGuild.id)] : [];
    await interaction.editReply({ content: `${lines.join("\n")}\n\n${await checklist(progress)}`, components: [buttons(), ...inviteRow] });
    return;
  }

  if (action === "pair" || action === "companion") {
    const record = await guildService.ensureMember(guild.id, member.id, member.user.username);
    await interaction.editReply(await characterLinkPrompt(prisma, guild.id, record.id, discordGuild.id, lang, action === "companion" ? "companion" : "addon"));
  }
  if (action === "chat") {
    const text = settings.inviteChannelId && settings.inviteQueueEnabled
      ? t(lang, "onboard.chat.guide", { channel: settings.inviteChannelId })
      : t(lang, "onboard.chat.guideNoChannel");
    await interaction.editReply({ content: text, components: [buttons()], allowedMentions: { parse: [] } });
  }
  if (action === "paircode") {
    // Companions older than 7.2 only: one code, made on request so no other prompt replaces it.
    const record = await guildService.ensureMember(guild.id, member.id, member.user.username);
    const pairing = await issueCharacterPairingCode(prisma, guild.id, record.id);
    keepPrivateReply(interaction); // the code is shown once
    await interaction.editReply({ content: `**${t(lang, "pair.codeTitle")}**\n${t(lang, "pair.code", {
      code: pairing.code, expires: `<t:${Math.floor(pairing.expiresAt.getTime() / 1000)}:R>`
    })}`, allowedMentions: { parse: [] } });
  }
}

// One private reminder, a day after joining, to someone who has not finished. Marked before it
// is sent, so a closed DM or a crash never makes it repeat.
export async function runOnboardingNudges(client: Client, now = new Date()): Promise<number> {
  let sent = 0;
  for (const discordGuild of client.guilds.cache.values()) {
    if (!hostedPilot.allows(discordGuild.id)) continue;
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    const settings = await guildService.getSettings(guild.id);
    if (!settings?.onboardingNudge) continue;
    const lang = asLang(settings.language);
    // The member cache is kept current by the GuildMembers intent; fetch only when incomplete.
    const members = discordGuild.members.cache.size >= discordGuild.memberCount ? discordGuild.members.cache : await discordGuild.members.fetch().catch(() => null);
    if (!members) continue;
    const due = [...members.values()].filter((member) => {
      const age = member.joinedTimestamp ? now.getTime() - member.joinedTimestamp : 0;
      return !member.user.bot && age >= NUDGE_AFTER_MS && age < NUDGE_UNTIL_MS;
    });
    let inGuild = 0;
    for (const member of due) {
      if (inGuild >= NUDGES_PER_RUN) break;
      const key = { guildId_discordUserId: { guildId: guild.id, discordUserId: member.id } };
      const state = await prisma.memberOnboarding.findUnique({ where: key });
      if (state?.nudgedAt) continue;
      const progress = await loadProgress(guild.id, settings, member);
      if (!onboardingIncomplete(progress)) continue;
      await prisma.memberOnboarding.upsert({ where: key, create: { guildId: guild.id, discordUserId: member.id, nudgedAt: now }, update: { nudgedAt: now } });
      inGuild += 1;
      const delivered = await member.send({
        content: `${t(lang, "onboard.nudge", { guild: discordGuild.name })}\n\n${checklistText(progress, lang, discordGuild.name)}`,
        components: [onboardingButtons(settings, discordGuild.id, lang)]
      }).then(() => true).catch(() => false);
      if (delivered) sent += 1;
    }
  }
  return sent;
}

// The automatic game reminder (its own switch, /officer reports auto-remind, off by default). Only queues; see game-reminder.ts.
export async function runGameReminders(client: Client, now = new Date()): Promise<number> {
  return runAutoGameReminders(client, prisma, async (discordGuild) => {
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    return { id: guild.id, settings: await guildService.getSettings(guild.id) };
  }, (id) => hostedPilot.allows(id), now);
}

// The character link reminder (its own switch, /config welcome link_reminder, off by default). Only queues; see link-reminder.ts.
export async function runLinkReminders(client: Client, now = new Date()): Promise<number> {
  return runAutoLinkReminders(client, prisma, async (discordGuild) => {
    const guild = await guildService.ensureGuild(discordGuild.id, discordGuild.name);
    return { id: guild.id, settings: await guildService.getSettings(guild.id) };
  }, (id) => hostedPilot.allows(id), now);
}
