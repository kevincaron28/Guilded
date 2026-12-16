import type { MobileRoute } from "./types.js";
import { hasGuildRole } from "./officer.js";
import { raidStatusFor, setServerRaidStatus } from "../services/raid-status.js";

// Guilded 10.1: raid plans as members' Discord status. The companion asks for the member's next raid (GET) and officers turn it
// off or on for the whole server (POST). Business logic in services/raid-status.ts.

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/raid-status",
    async handle(context) {
      const guild = context.url.searchParams.get("guild");
      const answer = await raidStatusFor(context.prisma, context.discordUserId, guild, {
        allows: context.allows, applicationId: context.client?.application?.id ?? context.client?.user?.id ?? null
      });
      if (!answer) { context.fail(404, "You are not an active member of that guild."); return; }
      // Officers see the server switch in the companion; asking Discord for the role only when a server is named.
      const officer = guild ? await hasGuildRole(context, guild, ["officer"]) : false;
      context.ok({ ...answer, officer });
    }
  },
  {
    method: "POST", path: "/api/v1/me/raid-status",
    async handle(context) {
      if (!context.allowWrite("raid-status")) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body || typeof body["on"] !== "boolean" || typeof body["guild"] !== "string") { context.fail(400, "guild and on (true or false) are required."); return; }
      if (!await hasGuildRole(context, body["guild"], ["officer"], true)) { context.fail(403, "Only officers can change this for the whole server."); return; }
      const result = await setServerRaidStatus(context.prisma, context.discordUserId, body["guild"], body["on"], context.allows);
      if (!result) { context.fail(404, "You are not an active member of that guild."); return; }
      context.ok({ ok: true, ...result });
    }
  }
];
