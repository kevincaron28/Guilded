import type { Client } from "discord.js";
import type { MobileRoute, MobileRouteContext } from "./types.js";
import { absencesFor, addAbsence, deleteAbsence } from "../services/mobile-absences.js";
import { hasPermission } from "../permissions.js";

// Phone app 1.0: the absence planner (services/mobile-absences.ts). Members plan "I'm away from A to B"; officers and raid leaders also
// see who is away. The officer check is a fresh Discord role read, never the phone's word.

async function isOfficer(client: Client | null, guildDiscordId: string, discordUserId: string): Promise<boolean> {
  if (!client) return false;
  try {
    const member = await (await client.guilds.fetch(guildDiscordId)).members.fetch({ user: discordUserId, force: true });
    return hasPermission(member, "officer") || hasPermission(member, "raidLeader");
  } catch { return false; }
}

/** Refresh the Discord sign-up post of each raid whose answers changed. Fire-and-forget: never fails the answer. */
function refreshPosts(context: MobileRouteContext, guildDiscordId: string, guildId: string, raidIds: string[]): void {
  const client = context.client;
  if (!client || raidIds.length === 0) return;
  void (async () => {
    try {
      const { syncSignupEmbed } = await import("../commands/raid.js");
      const guild = await client.guilds.fetch(guildDiscordId);
      for (const raidId of raidIds) await syncSignupEmbed(guild, guildId, raidId);
    } catch (error) { console.warn("Phone app: absence post refresh failed:", error instanceof Error ? error.message : String(error)); }
  })();
}

async function guildIdOf(context: MobileRouteContext, guildDiscordId: unknown): Promise<string | null> {
  if (typeof guildDiscordId !== "string") return null;
  return (await context.prisma.guild.findFirst({ where: { discordId: guildDiscordId }, select: { id: true } }))?.id ?? null;
}

export const routes: MobileRoute[] = [
  {
    method: "GET", path: "/api/v1/me/absences",
    async handle(context) {
      const guildDiscordId = context.url.searchParams.get("guild");
      const officer = typeof guildDiscordId === "string" && /^\d{5,30}$/.test(guildDiscordId) && context.allows(guildDiscordId) ? await isOfficer(context.client, guildDiscordId, context.discordUserId) : false;
      const result = await absencesFor(context.prisma, context.discordUserId, guildDiscordId, context.allows, officer);
      if (!result) { context.fail(404, "Sign in as a member of this guild first."); return; }
      context.ok({ ...result, officer });
    }
  },
  {
    method: "POST", path: "/api/v1/me/absences",
    async handle(context) {
      if (!context.allowWrite(`absence:${context.discordUserId}`)) { context.fail(429, "Too many changes. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await addAbsence(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status === "invalid") { context.fail(400, outcome.message); return; }
      if (outcome.status === "gone") { context.fail(404, "Sign in as a member of this guild first."); return; }
      if (outcome.status === "refused") { context.fail(409, outcome.message); return; }
      const guildDiscordId = String(body["guildDiscordId"]);
      const guildId = await guildIdOf(context, guildDiscordId);
      if (guildId) refreshPosts(context, guildDiscordId, guildId, outcome.raidIds);
      context.ok({ ok: true, absence: outcome.absence, raids: outcome.raidIds.length });
    }
  },
  {
    method: "POST", path: "/api/v1/me/absences/delete",
    async handle(context) {
      if (!context.allowWrite(`absence:${context.discordUserId}`)) { context.fail(429, "Too many changes. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await deleteAbsence(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status === "invalid") { context.fail(400, "That absence is not valid."); return; }
      if (outcome.status === "gone") { context.fail(404, "That absence was not found."); return; }
      const guildDiscordId = String(body["guildDiscordId"]);
      const guildId = await guildIdOf(context, guildDiscordId);
      if (guildId) refreshPosts(context, guildDiscordId, guildId, outcome.raidIds);
      context.ok({ ok: true, raids: outcome.raidIds.length });
    }
  }
];
