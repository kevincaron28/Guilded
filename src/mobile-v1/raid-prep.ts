import type { MobileRoute } from "./types.js";
import { hasPermission } from "../permissions.js";
import { announceDropFor, raidPrepFor, setAttunementFor } from "../services/mobile-raid-prep.js";
import { worldBuffLine } from "../services/world-buffs.js";
import { asLang } from "../i18n.js";

// Phone app 1.0: raid prep (attunements and world buffs). Business logic in services/mobile-raid-prep.ts.

/** The caller's officer or raid leader role in Discord; false when it cannot be checked (the officer list is then simply left out). */
async function isOfficer(context: Parameters<MobileRoute["handle"]>[0], guildDiscordId: string): Promise<boolean> {
  if (!context.client) return false;
  try {
    const guild = await context.client.guilds.fetch(guildDiscordId);
    const member = await guild.members.fetch(context.discordUserId);
    return hasPermission(member, "officer") || hasPermission(member, "raidLeader");
  } catch { return false; }
}

const clip = (value: unknown, max: number): string | null => typeof value === "string" ? value.trim().slice(0, max) || null : null;

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/raid-prep",
    async handle(context) {
      const guild = context.url.searchParams.get("guild");
      const probe = await raidPrepFor(context.prisma, context.discordUserId, guild, false, context.allows);
      if (!probe) { context.fail(404, "You are not an active member of that guild."); return; }
      const officer = guild ? await isOfficer(context, guild) : false;
      context.ok(officer ? (await raidPrepFor(context.prisma, context.discordUserId, guild, true, context.allows)) ?? probe : probe);
    }
  },
  {
    method: "POST", path: "/api/v1/me/attunement",
    async handle(context) {
      if (!context.allowWrite("attunement")) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await setAttunementFor(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status === "ok") context.ok({ ok: true, character: outcome.character, attunement: outcome.attunement, done: outcome.done });
      else if (outcome.status === "gone") context.fail(404, "That character is not yours in that guild.");
      else context.fail(400, "That attunement is not valid.");
    }
  },
  {
    method: "POST", path: "/api/v1/me/world-buff",
    async handle(context) {
      if (!context.allowWrite("world-buff")) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await announceDropFor(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status === "gone") { context.fail(404, "You are not an active member of that guild."); return; }
      if (outcome.status === "invalid") { context.fail(400, outcome.message ?? "That world buff drop is not valid."); return; }
      context.markGuildChanged(outcome.guildId);
      context.ok({ ok: true, id: outcome.id });
      // The announcement in Discord, like /raid worldbuff add. Never fails the answer; no pings.
      const channelId = outcome.announceChannelId;
      if (channelId && context.client) {
        const lang = asLang(outcome.language);
        const line = worldBuffLine({ id: outcome.id, buff: outcome.buff, dropsAt: new Date(outcome.at), location: clip(body["location"], 60), note: clip(body["note"], 120), createdBy: context.discordUserId }, lang);
        void context.client.channels.fetch(channelId)
          .then(async (channel) => { if (channel && "send" in channel) await channel.send({ content: line.slice(0, 2000), allowedMentions: { parse: [] } }); })
          .catch((error: unknown) => console.warn("Phone app: world buff post failed:", error instanceof Error ? error.message : String(error)));
      }
    }
  }
];
