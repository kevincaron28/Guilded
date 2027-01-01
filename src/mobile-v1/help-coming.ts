import { createHash } from "node:crypto";
import type { MobileRoute } from "./types.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { CALL_ACTIVE_MINUTES } from "../services/guild-map.js";
import { gankLogFor } from "../services/mobile-reports.js";
import type { NoticeAlert } from "../services/mobile-alerts.js";

// Phone page review 10 (22 Dec 2026, Kevin: "All 6"): "I'm coming" on a guildmate's call for help (Guild > Map). One push to the
// caller's phones ("Kael is coming to help you in The Barrens"), at most one per helper and call; the call must still be active.

type Db = Pick<PrismaClient, "member" | "guildHelpCall" | "character" | "mobileDevice" | "mobileDelivery">;
export type ComingOutcome = { status: "ok"; queued: number; guildId: string } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };
const GUILD = /^\d{5,30}$/;

export async function helpComingFor(database: Db, discordUserId: string, input: { guildDiscordId?: unknown; id?: unknown }, allows: (id: string) => boolean = () => true, now = new Date()): Promise<ComingOutcome> {
  if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(input.id) || typeof input.guildDiscordId !== "string" || !GUILD.test(input.guildDiscordId)) return { status: "invalid" };
  if (!allows(input.guildDiscordId)) return { status: "gone" };
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: input.guildDiscordId } }, select: { id: true, guildId: true, displayName: true } });
  if (!member) return { status: "gone" };
  const call = await database.guildHelpCall.findFirst({ where: { id: input.id, guildId: member.guildId, member: { status: "ACTIVE" } }, select: { id: true, memberId: true, zone: true, calledAt: true, clearedAt: true } });
  if (!call) return { status: "gone" };
  if (call.memberId === member.id) return { status: "refused", message: "This is your own call for help." };
  if (call.clearedAt || now.getTime() - call.calledAt.getTime() > CALL_ACTIVE_MINUTES * 60_000) return { status: "refused", message: "This call for help is over." };
  const main = await database.character.findFirst({ where: { guildId: member.guildId, memberId: member.id, isMain: true }, select: { name: true, displayName: true } });
  const helper = (main?.displayName || main?.name || member.displayName || "A guildmate").slice(0, 60);
  const notice: NoticeAlert = { kind: "coming", helpCallId: call.id, helper, zone: call.zone.slice(0, 60) };
  const devices = await database.mobileDevice.findMany({
    where: { enabled: true, helpCalls: true, expoPushToken: { not: null }, credential: { revokedAt: null, member: { id: call.memberId, guildId: member.guildId, status: "ACTIVE" } } },
    select: { id: true, generation: true }, take: 10
  });
  let queued = 0;
  for (const device of devices) {
    // One per helper, call and phone: a second tap changes nothing.
    const eventKey = createHash("sha256").update(JSON.stringify([device.generation, { kind: "coming", id: call.id, helper: member.id }])).digest("hex");
    await database.mobileDelivery.upsert({
      where: { deviceId_eventKey: { deviceId: device.id, eventKey } },
      create: { deviceId: device.id, eventKey, generation: device.generation, expiresAt: new Date(now.getTime() + 15 * 60_000), payload: notice as unknown as Prisma.InputJsonValue },
      update: {}
    });
    queued++;
  }
  return { status: "ok", queued, guildId: member.guildId };
}

export const routes: MobileRoute[] = [
  {
    // The week's calls for help and world PvP deaths, and the guild's enemy list.
    method: "GET", path: "/api/v1/me/gank-log",
    async handle(context) {
      const answer = await gankLogFor(context.prisma, context.discordUserId, context.url.searchParams.get("guild"), context.allows);
      if (answer) context.ok(answer); else context.fail(404, "You are not an active member of that guild.");
    }
  },
  {
    method: "POST", path: "/api/v1/me/map/coming",
    async handle(context) {
      if (!context.allowWrite(`help-coming:${context.discordUserId}`)) { context.fail(429, "Too many requests. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await helpComingFor(context.prisma, context.discordUserId, body, context.allows);
      if (outcome.status === "invalid") { context.fail(400, "That call for help is not valid."); return; }
      if (outcome.status === "gone") { context.fail(404, "That call for help is not in your guild."); return; }
      if (outcome.status === "refused") { context.fail(409, outcome.message); return; }
      context.ok({ ok: true, queued: outcome.queued });
    }
  }
];
