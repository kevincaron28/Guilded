import { asLang } from "../i18n.js";
import { createRaidService } from "../services/raid.js";
import { withGuildScope } from "../services/guild-scope.js";
import { openRaidFormFor, postOpenRaidFor } from "../services/open-raid-post.js";
import { hasGuildRole } from "./officer.js";
import type { MobileRoute } from "./types.js";

// Phone app: any member posts an open raid (roadmap FR1, January 2027), the same as Post a group > Raid in Discord. The rules are in
// services/open-raid-post.ts; here the Discord role check, the rate limit and the sign-up post. A core's raid is never made from here.

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/open-raid",
    async handle(context) {
      const guild = context.url.searchParams.get("guild");
      const form = await openRaidFormFor(context.prisma, context.discordUserId, guild, guild ? await hasGuildRole(context, guild, ["raidLeader"]) : false,
        asLang(context.url.searchParams.get("lang")), context.allows);
      if (!form) { context.fail(404, "You are not an active member of that guild."); return; }
      context.ok(form);
    }
  },
  {
    method: "POST", path: "/api/v1/me/open-raid",
    async handle(context) {
      if (!context.allowWrite(`open-raid:${context.discordUserId}`)) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      const guildDiscordId = typeof body?.["guildDiscordId"] === "string" ? body["guildDiscordId"] : null;
      if (!body || !guildDiscordId) { context.fail(400, "A JSON body with guildDiscordId is required."); return; }
      const outcome = await postOpenRaidFor(context.prisma, createRaidService(context.prisma), context.discordUserId, body, await hasGuildRole(context, guildDiscordId, ["raidLeader"], true),
        asLang(typeof body["lang"] === "string" ? body["lang"] : null), context.allows);
      if (outcome.status === "gone") { context.fail(404, "You are not an active member of that guild."); return; }
      if (outcome.status === "refused") { context.fail(409, outcome.message, { code: outcome.code }); return; }
      if (outcome.status === "ask") { context.ok({ ask: outcome.choices }); return; }
      context.markGuildChanged(outcome.guildId);
      const client = context.client;
      if (client) {
        try {
          const { syncSignupEmbed } = await import("../commands/raid.js");
          const guild = await client.guilds.fetch(guildDiscordId);
          await withGuildScope(context.prisma, outcome.guildId, () => syncSignupEmbed(guild, outcome.guildId, outcome.raid.id));
          // The raid is saved: a post Discord refused is tried again by its own job.
        } catch (error) { console.warn("Phone app: open raid post failed:", error instanceof Error ? error.message : String(error)); }
      }
      context.ok({ ok: true, raid: outcome.raid });
    }
  }
];
