import { EmbedBuilder, type Client } from "discord.js";
import type { MobileRoute, MobileRouteContext } from "./types.js";
import { announcementsFor, deleteAnnouncement, editAnnouncement, pinAnnouncement, postAnnouncement, type Result } from "../services/mobile-announcements.js";
import { hasPermission } from "../permissions.js";
import { withGuildScope } from "../services/guild-scope.js";
import { BRAND } from "../brand.js";

// Phone app 1.0: officer announcements (services/mobile-announcements.ts). Members read the last 30; officers post (title, text,
// optional push) and delete. The announcement is also posted to the guild's announcements channel (GuildSettings.notifyChannelId).

/** Live Discord check: the signed-in user holds the officer permission (or owns the server) in this guild. False when Discord cannot be reached. */
function officerCheck(context: MobileRouteContext) {
  return async (guildDiscordId: string): Promise<boolean> => {
    const client = context.client;
    if (!client?.isReady()) return false;
    try {
      const guild = await client.guilds.fetch(guildDiscordId);
      const member = await guild.members.fetch({ user: context.discordUserId, force: true });
      const row = await context.prisma.guild.findFirst({ where: { discordId: guildDiscordId }, select: { id: true } });
      if (!row) return false;
      return guild.ownerId === member.id || await withGuildScope(context.prisma, row.id, async () => hasPermission(member, "officer"));
    } catch { return false; }
  };
}

async function textChannel(client: Client, channelId: string) {
  const channel = await client.channels.fetch(channelId);
  return channel?.isTextBased() && "send" in channel ? channel : null;
}

function answer(context: MobileRouteContext, result: Result<unknown>) {
  if (result.ok) context.ok(result.value);
  else context.fail(result.failure.status, result.failure.error);
}

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/announcements",
    handle: async (context) => {
      const found = await announcementsFor(context.prisma, context.discordUserId, context.url.searchParams.get("guild"), context.allows);
      if (!found) return context.fail(404, "Guild not found.");
      context.ok({ ...found, officer: await officerCheck(context)(context.url.searchParams.get("guild")!) });
    }
  },
  {
    method: "POST", path: "/api/v1/me/announcements",
    handle: async (context) => {
      if (!context.allowWrite("announcement")) return context.fail(429, "Slow down a little.");
      const body = await context.body();
      const result = await postAnnouncement(context.prisma, context.discordUserId, body, {
        allows: context.allows, isOfficer: officerCheck(context),
        effects: {
          post: async (guildId, announcement) => {
            const client = context.client;
            if (!client) return null;
            const settings = await context.prisma.guildSettings.findFirst({ where: { guildId }, select: { notifyChannelId: true } });
            if (!settings?.notifyChannelId) return null;
            const channel = await textChannel(client, settings.notifyChannelId);
            if (!channel) return null;
            const message = await channel.send({ embeds: [new EmbedBuilder().setTitle(announcement.title).setDescription(announcement.body).setColor(BRAND.colors.gold)], allowedMentions: { parse: [] } });
            return { channelId: settings.notifyChannelId, messageId: message.id };
          }
        }
      });
      if (result.ok) context.markGuildChanged(String((body as Record<string, unknown>)["guildDiscordId"]));
      answer(context, result);
    }
  },
  {
    method: "POST", path: "/api/v1/me/announcements/delete",
    handle: async (context) => {
      if (!context.allowWrite("announcement")) return context.fail(429, "Slow down a little.");
      const result = await deleteAnnouncement(context.prisma, context.discordUserId, await context.body(), {
        allows: context.allows, isOfficer: officerCheck(context),
        removePost: async ({ channelId, messageId }) => {
          const channel = context.client ? await textChannel(context.client, channelId) : null;
          await channel?.messages.delete(messageId);
        }
      });
      answer(context, result);
    }
  },
  {
    // Page review 12 (22 Dec 2026): officers keep one announcement at the top.
    method: "POST", path: "/api/v1/me/announcements/pin",
    handle: async (context) => {
      if (!context.allowWrite("announcement")) return context.fail(429, "Slow down a little.");
      answer(context, await pinAnnouncement(context.prisma, context.discordUserId, await context.body(), { allows: context.allows, isOfficer: officerCheck(context) }));
    }
  },
  {
    // Page review 12: officers correct an announcement; its Discord post is edited too.
    method: "POST", path: "/api/v1/me/announcements/edit",
    handle: async (context) => {
      if (!context.allowWrite("announcement")) return context.fail(429, "Slow down a little.");
      const body = await context.body();
      const result = await editAnnouncement(context.prisma, context.discordUserId, body, {
        allows: context.allows, isOfficer: officerCheck(context),
        editPost: async ({ channelId, messageId }, announcement) => {
          const channel = context.client ? await textChannel(context.client, channelId) : null;
          const message = await channel?.messages.fetch(messageId);
          await message?.edit({ embeds: [new EmbedBuilder().setTitle(announcement.title).setDescription(announcement.body).setColor(BRAND.colors.gold)], allowedMentions: { parse: [] } });
        }
      });
      if (result.ok) context.markGuildChanged(String((body as Record<string, unknown>)["guildDiscordId"]));
      answer(context, result);
    }
  }
];
