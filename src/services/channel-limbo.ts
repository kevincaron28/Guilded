import { EmbedBuilder, escapeMarkdown, type Guild } from "discord.js";
import { BRAND } from "../brand.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { SETTINGS_CHANNEL_COLUMNS } from "./dangling-channels.js";
import { dmOwner, postInSystemChannel, serverLang } from "./setup-welcome.js";

// No post waits in limbo for a channel that is gone (owner, 18 Dec 2026). When a server deletes a channel the bot
// posts in, or the bot can no longer reach one: the channel is cleared from the server's settings, the posts queued for
// it are dropped at once instead of retrying for a day, and the server's owner is told once which setting to pick again.

type Db = Pick<PrismaClient, "guildSettings" | "discordJob">;

/** Every channel column of the guild settings. A cleared column means "not configured", like a fresh server. */
export const CHANNEL_SETTING_COLUMNS = [
  "adminChannelId", "targetedAlertsChannelId", "pugChannelId", "achievementChannelId", "welcomeChannelId", "farewellChannelId",
  "raidSignupChannelId", "logChannelId", "starboardChannelId", "notifyChannelId", "weeklyReportChannelId", "inviteChannelId",
  "answerChannelId", "rulesChannelId", "bgGroupsChannelId", "bgResultsChannelId", "bgStatsChannelId", "duelBoardChannelId",
  "whosWhoChannelId", "raceBoardChannelId", "recapOldRaceChannelId", "goldCandleChannelId", "raidCheerChannelId", "hardcoreChannelId", "promotionChannelId", "promotionCongratsChannelId",
  "wowChatChannelId", "bankRequestChannelId", "dungeonChannelId", "raidLogChannelId", "dungeonLeaderboardChannelId",
  "dungeonSignupChannelId", "lootChannelId", "craftChannelId", "craftOrdersChannelId", "craftArchiveChannelId",
  "craftLadderChannelId", "readinessChannelId", "coreChannelId", "applicationChannelId", "attendanceChannelId", "guideChannelId"
] as const;

/** Message ids that lived in a channel column (a board's own message), cleared with it. */
const MESSAGE_COLUMNS: Record<string, readonly string[]> = { ...SETTINGS_CHANNEL_COLUMNS, whosWhoChannelId: ["whosWhoMessageId"] };

/** A Discord error code as text ("10003"), or null. */
export function discordCode(error: unknown): string | null {
  return error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : null;
}

/** "notifyChannelId" -> "notify", "raidSignupChannelId" -> "raid signup". */
export const settingLabel = (column: string) => column.replace(/ChannelId$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/**
 * The channel `channelId` was deleted: clear it from `guildId`'s settings (with the board messages that lived in it) and
 * drop the posts queued for it that cannot go anywhere else. Posts that follow a setting ("route") are left: on their
 * next try they find the setting's fallback, or stop at once when none is left. Returns the cleared columns.
 */
export async function forgetDeletedChannel(db: Db, guildId: string, channelId: string): Promise<{ cleared: string[]; dropped: number }> {
  const settings = (await db.guildSettings.findUnique({ where: { guildId } })) as Record<string, unknown> | null;
  const data: Record<string, null> = {};
  for (const column of CHANNEL_SETTING_COLUMNS) {
    if (settings?.[column] !== channelId) continue;
    data[column] = null;
    for (const message of MESSAGE_COLUMNS[column] ?? []) data[message] = null;
  }
  const cleared = Object.keys(data).filter((column) => column.endsWith("ChannelId"));
  if (cleared.length) await db.guildSettings.update({ where: { guildId }, data: data as Prisma.GuildSettingsUpdateInput });
  const waiting = await db.discordJob.findMany({ where: { guildId, kind: "MESSAGE", status: "PENDING", payload: { path: ["channelId"], equals: channelId } }, select: { id: true, payload: true } });
  const routed = (payload: unknown) => !!payload && typeof payload === "object" && !Array.isArray(payload) && (payload as Record<string, unknown>)["route"] !== undefined;
  const ids = waiting.filter((job) => !routed(job.payload)).map((job) => job.id);
  const dropped = ids.length ? (await db.discordJob.updateMany({ where: { id: { in: ids }, status: "PENDING" }, data: { status: "FAILED", lastError: "10003" } })).count : 0;
  return { cleared, dropped };
}

export type AdminNotice = { kind: "deleted"; settings: readonly string[] } | { kind: "no-access"; channelId: string };

/** The one message to the server's owner, in the server's language. */
export function adminNoticeEmbed(serverName: string, lang: Lang, notice: AdminNotice): EmbedBuilder {
  const name = escapeMarkdown(serverName).slice(0, 100);
  const fr = lang === "fr";
  let text: string;
  if (notice.kind === "deleted") {
    const list = notice.settings.map((column) => `**${settingLabel(column)}**`).join(", ");
    text = fr
      ? `Un salon que j'utilisais sur **${name}** a été supprimé (${list}). J'ai arrêté d'y publier et retiré les messages en attente pour lui. Lance \`/setup start\` pour choisir un nouveau salon.`
      : `A channel I posted in on **${name}** was deleted (${list}). I stopped posting there and dropped the posts waiting for it. Run \`/setup start\` to pick a new channel.`;
  } else {
    text = fr
      ? `Je ne peux plus voir ou écrire dans <#${notice.channelId}> sur **${name}**. Donne au rôle ${BRAND.name} **Voir le salon** et **Envoyer des messages** dans ce salon, ou choisis-en un autre avec \`/setup start\`.`
      : `I can no longer see or post in <#${notice.channelId}> on **${name}**. Give the ${BRAND.name} role **View Channel** and **Send Messages** there, or pick another channel with \`/setup start\`.`;
  }
  return new EmbedBuilder().setColor(BRAND.color).setTitle(`${BRAND.emoji} ${fr ? "Un salon à choisir de nouveau" : "A channel to pick again"}`).setDescription(text)
    .setFooter({ text: fr ? "Un seul message pour ce salon." : "You get this once for this channel." });
}

/**
 * Tells the server's owner once (by private message, else in the system channel). "Once" is a DONE delivery row keyed
 * `admin-notice:<key>`, so restarts and both bot processes agree. Returns false when it was already sent.
 */
export async function tellAdminOnce(db: Db, guild: Guild, guildId: string, key: string, notice: AdminNotice): Promise<boolean> {
  try {
    await db.discordJob.create({ data: { guildId, key: `admin-notice:${key}`.slice(0, 190), kind: "MESSAGE", payload: { notice: notice.kind }, status: "DONE", deliveredAt: new Date() } });
  } catch (error) {
    if (discordCode(error) === "P2002") return false;
    throw error;
  }
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { language: true } }).catch(() => null);
  const lang: Lang = settings?.language === "fr" ? "fr" : settings?.language === "en" ? "en" : serverLang(guild);
  const embed = adminNoticeEmbed(guild.name, lang, notice);
  if (await dmOwner(guild, embed)) return true;
  await postInSystemChannel(guild, embed);
  return true;
}

/** A channel the bot posted in was deleted (Discord's channel delete event, or a 10003 while posting). */
export async function handleDeletedChannel(db: Db, guild: Guild, guildId: string, channelId: string): Promise<string[]> {
  const { cleared } = await forgetDeletedChannel(db, guildId, channelId);
  if (cleared.length) await tellAdminOnce(db, guild, guildId, `channel-deleted:${channelId}`, { kind: "deleted", settings: cleared });
  if (cleared.includes("answerChannelId")) {
    const { forgetAnswerSettings } = await import("../commands/faq.js");
    forgetAnswerSettings(guild.id);
  }
  return cleared;
}

/** The bot left (or was removed from) a server: the posts still queued there can never go out. */
export async function dropGuildJobs(db: Pick<PrismaClient, "discordJob">, guildId: string): Promise<number> {
  return (await db.discordJob.updateMany({ where: { guildId, status: "PENDING" }, data: { status: "FAILED", lastError: "10004" } })).count;
}
