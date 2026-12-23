import type { MobileRoute } from "./types.js";
import { closePhonePoll, createPhonePoll, pollsFor, votePoll } from "../services/mobile-polls.js";
import { hasPermission } from "../permissions.js";
import { withGuildScope } from "../services/guild-scope.js";

// Phone app 1.0: guild polls (services/mobile-polls.ts). The Discord message is refreshed after a vote and posted for a new poll,
// fire-and-forget: a Discord failure never fails the answer.

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/polls",
    async handle({ prisma, discordUserId, url, allows, ok, fail }) {
      const result = await pollsFor(prisma, discordUserId, url.searchParams.get("guild"), allows);
      if (!result) return fail(403, "Open Guilded from a Discord server you belong to.");
      ok(result);
    }
  },
  {
    method: "POST", path: "/api/v1/me/polls/vote",
    async handle({ prisma, client, discordUserId, allows, body, allowWrite, markGuildChanged, ok, fail }) {
      if (!allowWrite(`polls-vote:${discordUserId}`)) return fail(429, "Too many votes. Try again in a minute.");
      const input = await body();
      if (!input) return fail(400, "Send the poll and your choices.");
      const result = await votePoll(prisma, discordUserId, input, allows);
      if (result.status === "invalid") return fail(400, "Check your choices.");
      if (result.status === "forbidden") return fail(403, "Open Guilded from a Discord server you belong to.");
      if (result.status === "gone") return fail(404, "That poll no longer exists.");
      if (result.status === "refused") return fail(409, result.message);
      markGuildChanged(result.guildId);
      if (client) void import("../commands/poll.js").then((poll) => poll.syncPollById(client, result.poll.id))
        .catch((error: unknown) => console.warn("Poll refresh after a phone vote failed", error));
      ok({ poll: result.poll });
    }
  },
  {
    method: "POST", path: "/api/v1/me/polls/create",
    async handle({ prisma, client, discordUserId, allows, body, allowWrite, markGuildChanged, ok, fail }) {
      if (!allowWrite(`polls-create:${discordUserId}`)) return fail(429, "Too many polls. Try again in a minute.");
      const input = await body();
      if (!input) return fail(400, "Send the question and the options.");
      // Same permission as /organize poll create: Officers and Guild Masters, checked live in Discord.
      const result = await createPhonePoll(prisma, discordUserId, input, officerCheck(prisma, client, discordUserId), allows);
      if (result.status === "invalid") return fail(400, result.message);
      if (result.status === "forbidden") return fail(403, "Only Officers and Guild Masters can create polls.");
      markGuildChanged(result.guildId);
      // Posted where the guild's announcements go (the phone has no channel of its own); without one the poll is saved but not in Discord.
      let posted = false;
      if (client && result.channelId) {
        const { channelId, guildId, poll } = { channelId: result.channelId, guildId: result.guildId, poll: result.poll };
        posted = await postToDiscord(prisma, client, guildId, channelId, poll.id).catch((error: unknown) => { console.warn("Phone poll post failed", error); return false; });
      }
      ok({ poll: result.poll, posted });
    }
  },
  {
    // Page review 13 (22 Dec 2026): an officer closes a poll early; the Discord message loses its buttons, as after /organize poll close.
    method: "POST", path: "/api/v1/me/polls/close",
    async handle({ prisma, client, discordUserId, allows, body, allowWrite, markGuildChanged, ok, fail }) {
      if (!allowWrite(`polls-close:${discordUserId}`)) return fail(429, "Too many changes. Try again in a minute.");
      const input = await body();
      if (!input) return fail(400, "Send the poll to close.");
      const result = await closePhonePoll(prisma, discordUserId, input, officerCheck(prisma, client, discordUserId), allows);
      if (result.status === "invalid") return fail(400, "Pick a poll to close.");
      if (result.status === "forbidden") return fail(403, "Only Officers and Guild Masters can close polls.");
      if (result.status === "gone") return fail(404, "That poll no longer exists.");
      if (result.status === "refused") return fail(409, result.message);
      markGuildChanged(result.guildId);
      if (client) void import("../commands/poll.js").then((poll) => poll.syncPollById(client, result.poll.id))
        .catch((error: unknown) => console.warn("Poll refresh after a phone close failed", error));
      ok({ poll: result.poll });
    }
  }
];

/** Officers and Guild Masters, checked live in Discord (false when Discord cannot be reached). */
function officerCheck(prisma: import("../generated/prisma/client.js").PrismaClient, client: import("discord.js").Client | null, discordUserId: string) {
  return async (guildId: string): Promise<boolean> => {
    if (!client) return false;
    const record = await prisma.guild.findUnique({ where: { id: guildId }, select: { discordId: true } });
    if (!record) return false;
    const guild = await client.guilds.fetch(record.discordId).catch(() => null);
    const member = guild ? await guild.members.fetch({ user: discordUserId, force: true }).catch(() => null) : null;
    return !!member && await withGuildScope(prisma, guildId, async () => hasPermission(member, "officer"));
  };
}

async function postToDiscord(prisma: import("../generated/prisma/client.js").PrismaClient, client: import("discord.js").Client, guildId: string, channelId: string, pollId: string): Promise<boolean> {
  const record = await prisma.guild.findUnique({ where: { id: guildId }, select: { discordId: true } });
  const guild = record ? client.guilds.cache.get(record.discordId) : undefined;
  const channel = guild ? await guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isTextBased() || !("send" in channel)) return false;
  const { pollEmbed, pollButtons } = await import("../commands/poll.js");
  const { createPollService } = await import("../services/poll.js");
  const row = await prisma.poll.findUnique({ where: { id: pollId }, select: { options: true } });
  if (!row) return false;
  const message = await channel.send({ embeds: [await pollEmbed(pollId)], components: pollButtons(pollId, row.options, false), allowedMentions: { parse: [] } });
  await createPollService(prisma).setMessage(pollId, channel.id, message.id);
  return true;
}
