import type { MobileRoute } from "./types.js";
import { claimCraftFor, craftOrdersFor } from "../services/mobile-crafting.js";

// Phone page review 5 (22 Dec 2026): "Orders I can make" on Guild > Crafting (services/mobile-crafting.ts craftOrdersFor and
// claimCraftFor). A claim updates the craft board post and tells the requester, like a claim from the addon's Orders page.

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/craft-orders",
    async handle(context) {
      const result = await craftOrdersFor(context.prisma, context.discordUserId, context.url.searchParams.get("guild"), context.allows);
      if (!result) { context.fail(404, "Sign in as a member of this guild first."); return; }
      context.ok(result);
    }
  },
  {
    method: "POST", path: "/api/v1/me/craft-orders/claim",
    async handle(context) {
      if (!context.allowWrite(`craft-claim:${context.discordUserId}`)) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await claimCraftFor(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status !== "ok") {
        if (outcome.status === "refused") context.fail(409, outcome.message);
        else context.fail(outcome.status === "gone" ? 404 : 400, outcome.status === "gone" ? "That order is not in your guild." : "That order is not valid.");
        return;
      }
      const claimed = outcome;
      context.markGuildChanged(outcome.guildId);
      context.ok({ ok: true, id: outcome.id, character: outcome.character });
      const client = context.client;
      if (client) {
        void (async () => {
          const { announceOrderChanges } = await import("../commands/craft-board.js");
          const { withGuildScope } = await import("../services/guild-scope.js");
          await withGuildScope(context.prisma, claimed.guildId, () => announceOrderChanges(client, claimed.guildDiscordId, [{ requestId: claimed.id, action: "claim", memberId: claimed.memberId, character: claimed.character }]));
        })().catch((error: unknown) => console.warn("Phone app: craft claim update failed:", error instanceof Error ? error.message : String(error)));
      }
    }
  }
];
