import type { Guild } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { CHANNEL_SETTING_COLUMNS } from "./channel-limbo.js";

type Db = Pick<PrismaClient, "guildSettings" | "discordJob">;

/**
 * Refreshes a board for the delivery worker (28 December 2026). The boards used to swallow Discord's answer, so one that could not be posted
 * was tried again for ever as "delivery-unavailable" and nobody was told. Now the job keeps the answer, and the server's owner hears it once,
 * as for any other post (channel-limbo.ts): a deleted channel is cleared from the settings, one the bot can't use is named to them.
 */
export async function postBoard(db: Db, guild: Guild, guildId: string, column: (typeof CHANNEL_SETTING_COLUMNS)[number], refresh: () => Promise<boolean>): Promise<void> {
  const settings = await db.guildSettings.findUnique({ where: { guildId } });
  const channelId = settings?.[column];
  if (!channelId) return; // switched off, or its channel was cleared, since the refresh was queued: nothing to post
  try {
    await refresh(); // false: the board itself is switched off, nothing to post either
  } catch (error) {
    const { discordCode, handleDeletedChannel, tellAdminOnce } = await import("./channel-limbo.js");
    const code = discordCode(error);
    if (code === "10003") await handleDeletedChannel(db, guild, guildId, channelId);
    else if (code === "50001" || code === "50013") await tellAdminOnce(db, guild, guildId, `channel-access:${channelId}`, { kind: "no-access", channelId });
    throw error;
  }
}

/** The channel is of a kind that can't hold this board: trying again changes nothing until an officer picks another. */
export const wrongChannelKind = () => Object.assign(new Error("The board's channel is of the wrong kind"), { code: "no-channel" });
