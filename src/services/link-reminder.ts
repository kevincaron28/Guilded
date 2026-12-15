import type { Client, Guild as DiscordGuild, GuildMember } from "discord.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { DiscordJob, GuildSettings, MemberOnboarding, PrismaClient } from "../generated/prisma/client.js";
import { asLang, t, type Lang } from "../i18n.js";
import { COMPANION_DOWNLOAD_URL, companionDownloadLine } from "./companion-download.js";
import { GAME_REMINDER_STOP_ID } from "./game-reminder.js";
import { findWowRoleId } from "./wow-role.js";

// The character link reminder (owner decision, 15 December 2026): ONE private message to a member who has the
// server's World of Warcraft role but no character linked in this server, asking them to send their full
// character name to the bot by DM (or type it in the invite channel).
//
//   Off by default (GuildSettings.linkReminderAuto, /config welcome link_reminder).
//   Only while the server's welcome goes by DM (welcomeDelivery DM or BOTH): "post in channel" servers never get it.
//   Three days after joining, and never to someone who joined more than 14 days before the check, so turning the
//   switch on does not message the whole server. Once per member, ever.
//   Never: bots, members with a linked character, members who pressed "Stop reminders" (the same button as the
//   game reminder), members whose DMs are closed.
//
// The reminder is counted (linkReminderAt) before it is queued as a LINK_REMINDER job, so a restart or a retry
// never sends a second one, and everything is checked again at delivery.

type Db = Pick<PrismaClient, "memberOnboarding" | "discordJob" | "member">;
type State = Pick<MemberOnboarding, "remindersStopped" | "dmClosedAt" | "linkReminderAt" | "linkReminderSentAt">;
type Settings = Pick<GuildSettings, "linkReminderAuto" | "welcomeDelivery" | "inviteWowRoleId" | "inviteChannelId" | "language">;

const HOUR = 3_600_000;
export const LINK_FIRST_AFTER_MS = 72 * HOUR;
export const LINK_UNTIL_MS = 14 * 24 * HOUR;
export const LINK_PER_RUN = 25;
export const LINK_SPACING_MS = 6_000;
const MAX_ATTEMPTS = 4;
const DM_CLOSED_CODE = 50007;

/** The server lets the bot DM new members: its welcome goes by DM or both. */
export const serverAllowsDms = (settings: Pick<GuildSettings, "welcomeDelivery">) => settings.welcomeDelivery === "DM" || settings.welcomeDelivery === "BOTH";

export function linkReminderOn(settings: Settings | null | undefined): settings is Settings {
  return !!settings?.linkReminderAuto && serverAllowsDms(settings);
}

/** Is the one reminder due for a member who joined `ageMs` ago? (The role and the link are checked apart.) */
export function linkReminderDue(state: State | null, ageMs: number): boolean {
  if (state?.remindersStopped || state?.dmClosedAt || state?.linkReminderAt) return false;
  return ageMs >= LINK_FIRST_AFTER_MS && ageMs < LINK_UNTIL_MS;
}

const hasLinkedCharacter = async (db: Pick<PrismaClient, "member">, guildId: string, discordUserId: string) =>
  !!await db.member.findFirst({ where: { guildId, discordUserId, characters: { some: {} } }, select: { id: true } });

async function loadMembers(discordGuild: DiscordGuild): Promise<GuildMember[] | null> {
  const members = discordGuild.members.cache.size >= discordGuild.memberCount
    ? discordGuild.members.cache
    : await discordGuild.members.fetch().catch(() => null);
  return members ? [...members.values()] : null;
}

/** Counts the reminder and queues it, once. Returns false when it was already counted (another run won). */
async function claim(db: Db, guildId: string, discordUserId: string, state: State | null, now: Date, slot: number): Promise<boolean> {
  if (!state) {
    try { await db.memberOnboarding.create({ data: { guildId, discordUserId, linkReminderAt: now } }); } catch { return false; }
  } else {
    const won = await db.memberOnboarding.updateMany({ where: { guildId, discordUserId, linkReminderAt: null, remindersStopped: false, dmClosedAt: null }, data: { linkReminderAt: now } });
    if (won.count !== 1) return false;
  }
  const key = `link-reminder:${discordUserId}`;
  await db.discordJob.upsert({
    where: { guildId_key: { guildId, key } },
    create: { guildId, key, kind: "LINK_REMINDER", payload: { discordUserId }, nextAttemptAt: new Date(now.getTime() + slot * LINK_SPACING_MS) },
    update: {}
  });
  return true;
}

/** The hourly run. Queues, never sends directly. */
export async function runAutoLinkReminders(client: Client, db: Db, guildFor: (discordGuild: DiscordGuild) => Promise<{ id: string; settings: GuildSettings | null }>, allowed: (discordGuildId: string) => boolean, now = new Date()): Promise<number> {
  let queued = 0;
  for (const discordGuild of client.guilds.cache.values()) {
    if (!allowed(discordGuild.id)) continue;
    const { id: guildId, settings } = await guildFor(discordGuild);
    if (!linkReminderOn(settings)) continue;
    const wowRoleId = findWowRoleId(discordGuild.roles.cache.values(), settings.inviteWowRoleId);
    if (!wowRoleId) continue;
    const members = await loadMembers(discordGuild);
    if (!members) continue;
    let inGuild = 0;
    for (const member of members) {
      if (inGuild >= LINK_PER_RUN) break;
      if (member.user.bot || !member.joinedTimestamp || !member.roles.cache.has(wowRoleId)) continue;
      const age = now.getTime() - member.joinedTimestamp;
      if (age < LINK_FIRST_AFTER_MS || age >= LINK_UNTIL_MS) continue;
      const state = await db.memberOnboarding.findUnique({ where: { guildId_discordUserId: { guildId, discordUserId: member.id } } });
      if (!linkReminderDue(state, age)) continue;
      if (await hasLinkedCharacter(db, guildId, member.id)) continue;
      if (await claim(db, guildId, member.id, state, now, inGuild)) { inGuild += 1; queued += 1; }
    }
  }
  return queued;
}

export function linkReminderMessage(settings: Pick<GuildSettings, "inviteChannelId" | "language">, discordGuild: Pick<DiscordGuild, "id" | "name">) {
  const lang: Lang = asLang(settings.language);
  const channel = settings.inviteChannelId ? `<#${settings.inviteChannelId}>` : null;
  const content = t(lang, "linkrem.dm", { guild: discordGuild.name }) + (channel ? ` ${t(lang, "linkrem.dm.channel", { channel })}` : "")
    + `\n\n${companionDownloadLine(lang)}`;
  const row = new ActionRowBuilder<ButtonBuilder>();
  if (settings.inviteChannelId) {
    row.addComponents(new ButtonBuilder().setLabel(t(lang, "linkrem.button.channel")).setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${discordGuild.id}/${settings.inviteChannelId}`));
  }
  row.addComponents(new ButtonBuilder().setLabel(t(lang, "companion.directButton")).setStyle(ButtonStyle.Link).setURL(COMPANION_DOWNLOAD_URL));
  row.addComponents(new ButtonBuilder().setCustomId(GAME_REMINDER_STOP_ID(discordGuild.id)).setLabel(t(lang, "gamerem.button.stop")).setStyle(ButtonStyle.Secondary));
  return { content, components: [row], allowedMentions: { parse: [] as never[] } };
}

/** Delivers the queued reminder. Re-checks everything now: a member who has since linked a character gets nothing. */
export async function deliverLinkReminder(discordGuild: DiscordGuild, db: Db, settings: GuildSettings | null, job: Pick<DiscordJob, "guildId" | "payload" | "attempts">): Promise<"sent" | "skipped" | "dmClosed" | "failed"> {
  const userId = String((job.payload as { discordUserId?: string }).discordUserId ?? "");
  if (!userId || !linkReminderOn(settings)) return "skipped";
  const wowRoleId = findWowRoleId(discordGuild.roles.cache.values(), settings.inviteWowRoleId);
  const member = await discordGuild.members.fetch(userId).catch(() => null);
  if (!wowRoleId || !member || member.user.bot || !member.roles.cache.has(wowRoleId)) return "skipped";
  const where = { guildId: job.guildId, discordUserId: userId };
  const state = await db.memberOnboarding.findUnique({ where: { guildId_discordUserId: where } });
  if (state?.remindersStopped || state?.dmClosedAt || state?.linkReminderSentAt) return "skipped";
  if (await hasLinkedCharacter(db, job.guildId, userId)) return "skipped";
  try {
    await member.send(linkReminderMessage(settings, discordGuild));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === DM_CLOSED_CODE) {
      await db.memberOnboarding.updateMany({ where, data: { dmClosedAt: new Date() } });
      return "dmClosed";
    }
    if (job.attempts >= MAX_ATTEMPTS) {
      console.error(`Link reminder to ${userId} given up after ${job.attempts} attempts`);
      return "failed";
    }
    throw error;
  }
  await db.memberOnboarding.updateMany({ where, data: { linkReminderSentAt: new Date() } });
  return "sent";
}
