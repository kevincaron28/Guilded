import type { Client } from "discord.js";
import type { MobileRoute, MobileRouteContext } from "./types.js";
import { applicationsFor, applyFormFor, decideApplication, submitApplication, type ReviewScope } from "../services/mobile-applications.js";
import { withGuildScope } from "../services/guild-scope.js";
import { hasCorePermission, hasPermission } from "../permissions.js";
import { DEFAULT_TRIAL_DAYS } from "../services/raid-core.js";
import { ApplicationStatus } from "../generated/prisma/client.js";

// Phone app 1.0: apply to a guild and officer review. The apply routes need only a signed-in Discord user (the applicant may not be in the
// guild yet); the review routes check the officer role fresh in Discord, never the phone's word.

const GUILD_ID = /^\d{5,30}$/;
const TOO_MANY = "Too many requests. Wait a minute and try again.";

/** What this Discord user may review in this server: all applications (officer) or those of the cores whose officer role they hold. Null: nothing. */
async function reviewScope(context: MobileRouteContext, guildId: string, guildDiscordId: string): Promise<ReviewScope | null> {
  if (!context.client) return null;
  try {
    const discordGuild = await (context.client as Client).guilds.fetch(guildDiscordId);
    const member = await discordGuild.members.fetch({ user: context.discordUserId, force: true }).catch(() => null);
    if (!member) return null;
    return await withGuildScope(context.prisma, guildId, async () => {
      if (hasPermission(member, "officer")) return { all: true } as const;
      const cores = await context.prisma.raidCore.findMany({ where: { guildId, officerRoleId: { not: null } }, select: { id: true, officerRoleId: true } });
      const coreIds = cores.filter((core) => hasCorePermission(member, core, "applications")).map((core) => core.id);
      return coreIds.length ? { all: false, coreIds } : null;
    });
  } catch { return null; }
}

async function guildIdOf(context: MobileRouteContext, guildDiscordId: unknown): Promise<string | null> {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !context.allows(guildDiscordId)) return null;
  return (await context.prisma.guild.findFirst({ where: { discordId: guildDiscordId }, select: { id: true } }))?.id ?? null;
}

const getForm: MobileRoute = {
  method: "GET", path: "/api/v1/me/apply-form",
  async handle(context) {
    const form = await applyFormFor(context.prisma, context.discordUserId, { guildDiscordId: context.url.searchParams.get("guild") ?? undefined, slug: context.url.searchParams.get("slug") ?? undefined }, context.allows);
    if (!form) { context.fail(404, "Guilded does not serve that guild."); return; }
    context.ok(form);
  }
};

const getApplications: MobileRoute = {
  method: "GET", path: "/api/v1/me/applications",
  async handle(context) {
    const guildDiscordId = context.url.searchParams.get("guild");
    const guildId = await guildIdOf(context, guildDiscordId);
    if (!guildId) { context.fail(404, "Guilded does not serve that guild."); return; }
    const scope = await reviewScope(context, guildId, guildDiscordId!);
    const answer = await applicationsFor(context.prisma, context.discordUserId, guildDiscordId, scope, context.allows);
    if (!answer) { context.fail(404, "Guilded does not serve that guild."); return; }
    context.ok(answer);
  }
};

const apply: MobileRoute = {
  method: "POST", path: "/api/v1/me/apply",
  async handle(context) {
    if (!context.allowWrite("apply")) { context.fail(429, TOO_MANY); return; }
    const body = await context.body();
    if (!body) { context.fail(400, "A JSON body is required."); return; }
    const outcome = await submitApplication(context.prisma, context.discordUserId, body, context.allows);
    if (outcome.status === "invalid") { context.fail(400, "That application is not valid. Fill in every question."); return; }
    if (outcome.status === "gone") { context.fail(404, "Guilded does not serve that guild."); return; }
    if (outcome.status === "closed") { context.fail(409, "This guild is not taking applications right now."); return; }
    if (outcome.status === "pending") { context.fail(409, "You already have an application waiting in this guild."); return; }
    if (outcome.status === "refused") { context.fail(409, outcome.message); return; }
    context.markGuildChanged(outcome.application.guildId);
    context.ok({ ok: true, id: outcome.application.id });
    // The same card in the applications channel as the Discord flow (with the Approve / Trial / Reject buttons). Never fails the answer.
    const client = context.client;
    if (client) void (async () => {
      try {
        const { announceApplication } = await import("../commands/application.js");
        const discordGuild = await client.guilds.fetch(outcome.guildDiscordId).catch(() => null);
        await withGuildScope(context.prisma, outcome.application.guildId, () => announceApplication(discordGuild, context.discordUserId, outcome.created as never));
      } catch (error) { console.warn("Phone app: application card failed:", error instanceof Error ? error.message : String(error)); }
    })();
  }
};

const decide: MobileRoute = {
  method: "POST", path: "/api/v1/me/applications/decide",
  async handle(context) {
    if (!context.allowWrite("application-decide")) { context.fail(429, TOO_MANY); return; }
    const body = await context.body();
    if (!body) { context.fail(400, "A JSON body is required."); return; }
    const guildId = await guildIdOf(context, body["guildDiscordId"]);
    if (!guildId) { context.fail(404, "Guilded does not serve that guild."); return; }
    const scope = await reviewScope(context, guildId, body["guildDiscordId"] as string);
    if (!scope) { context.fail(403, "Only officers can review applications."); return; }
    const outcome = await decideApplication(context.prisma, context.discordUserId, body, scope, context.allows);
    if (outcome.status === "invalid") { context.fail(400, "That decision is not valid."); return; }
    if (outcome.status === "gone") { context.fail(404, "That application no longer exists."); return; }
    if (outcome.status === "forbidden") { context.fail(403, "You can only review the applications of your own core."); return; }
    if (outcome.status === "refused") { context.fail(409, outcome.message); return; }
    context.markGuildChanged(outcome.guildId);
    context.ok({ ok: true, status: outcome.decision });
    // The same follow-ups as the card's buttons: the member role, the core's roster, the channel card. Never fails the answer.
    const client = context.client;
    if (client) void (async () => {
      try {
        const { applyDecision, syncApplicationCard } = await import("../commands/application.js");
        const discordGuild = await client.guilds.fetch(outcome.guildDiscordId).catch(() => null);
        const application = outcome.application as Parameters<typeof applyDecision>[2] & Parameters<typeof syncApplicationCard>[1];
        await withGuildScope(context.prisma, outcome.guildId, async () => {
          await applyDecision(discordGuild, outcome.guildId, application, outcome.decision, outcome.decision === ApplicationStatus.TRIAL ? { days: DEFAULT_TRIAL_DAYS, sponsorId: context.discordUserId } : null);
          await syncApplicationCard(discordGuild, application, outcome.decision, context.discordUserId);
        });
      } catch (error) { console.warn("Phone app: application follow-up failed:", error instanceof Error ? error.message : String(error)); }
    })();
  }
};

export const routes: MobileRoute[] = [getForm, getApplications, apply, decide];
