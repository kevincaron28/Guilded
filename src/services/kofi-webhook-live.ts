import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { config } from "../config.js";
import { diagnosticTarget } from "./diagnostic-target.js";
import { forwardTo, handleKofi, type KofiAnswer } from "./kofi-webhook.js";
import { prismaSupporterStore } from "./supporters.js";

// How many servers a username is looked for in; the support community comes first.
const SEARCHED_GUILDS = 25;

/** Discord usernames are unique, so an exact match in any server the bot is in is that person. */
async function findUser(client: Client | undefined, username: string): Promise<string | null> {
  if (!client) return null;
  const first = [config.OWNER_CONSOLE_GUILD_ID, config.DISCORD_GUILD_ID];
  const guilds = [...client.guilds.cache.values()].sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id))).slice(0, SEARCHED_GUILDS);
  for (const guild of guilds) {
    const members = await guild.members.search({ query: username, limit: 20 }).catch(() => null);
    const match = members?.find(member => member.user.username === username);
    if (match) return match.id;
  }
  return null;
}

export function createKofiWebhook(client: Client | undefined, prisma: PrismaClient): (body: string) => Promise<KofiAnswer> {
  const supporters = prismaSupporterStore(prisma);
  return (body) => handleKofi(body, {
    token: config.KOFI_VERIFICATION_TOKEN, supporters,
    findUser: (username) => findUser(client, username),
    // The error channel, and only while nobody but administrators can read it (it names who paid).
    tellOwner: async (message) => {
      const target = await diagnosticTarget(client ?? null, config.ERROR_LOG_CHANNEL_ID);
      if (!target) throw new Error("No private channel for the notice");
      await target.channel.send({ content: message.slice(0, 1900), allowedMentions: { parse: [] } });
    },
    forward: config.KOFI_FORWARD_URL ? forwardTo(config.KOFI_FORWARD_URL) : undefined
  });
}
