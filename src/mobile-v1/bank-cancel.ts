import type { MobileRoute } from "./types.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { createBankService } from "../services/bank.js";

// Phone page review 11 (22 Dec 2026, Kevin: "All 6"): cancel one of my open bank requests from Guild > Bank > My requests, as
// /bank cancel does in Discord. Only the requester, only in their own guild; the officers' card is brought up to date.

type Db = Pick<PrismaClient, "member">;
type Bank = Pick<ReturnType<typeof createBankService>, "cancel">;
export type BankCancelOutcome = { status: "ok"; id: string } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };
const GUILD = /^\d{5,30}$/;

export async function bankCancelFor(database: Db, bank: Bank, discordUserId: string, input: { guildDiscordId?: unknown; id?: unknown }, allows: (id: string) => boolean = () => true): Promise<BankCancelOutcome> {
  if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(input.id) || typeof input.guildDiscordId !== "string" || !GUILD.test(input.guildDiscordId)) return { status: "invalid" };
  if (!allows(input.guildDiscordId)) return { status: "gone" };
  const member = await database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: input.guildDiscordId } }, select: { id: true, guildId: true } });
  if (!member) return { status: "gone" };
  try {
    const cancelled = await bank.cancel(member.guildId, member.id, input.id);
    return { status: "ok", id: cancelled.id };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message.slice(0, 200) : "That request was not cancelled." };
  }
}

export const routes: MobileRoute[] = [
  {
    method: "POST", path: "/api/v1/me/bank-request/cancel",
    async handle(context) {
      if (!context.allowWrite(`bank-cancel:${context.discordUserId}`)) { context.fail(429, "Too many changes. Wait a minute and try again."); return; }
      const body = await context.body();
      if (!body) { context.fail(400, "A JSON body is required."); return; }
      const outcome = await bankCancelFor(context.prisma, createBankService(context.prisma), context.discordUserId, body, context.allows);
      if (outcome.status === "invalid") { context.fail(400, "That request is not valid."); return; }
      if (outcome.status === "gone") { context.fail(404, "Sign in as a member of this guild first."); return; }
      if (outcome.status === "refused") { context.fail(409, outcome.message); return; }
      // The officers' card loses its buttons, as after /bank cancel. Never fails the answer.
      if (context.client) {
        const client = context.client;
        const full = await context.prisma.bankRequest.findUnique({ where: { id: outcome.id }, include: { member: true } });
        if (full) await import("../services/guild-bank-member.js").then(({ refreshRequestCard }) => refreshRequestCard(client, context.prisma, full)).catch((error: unknown) => console.warn("Bank card refresh failed", error));
      }
      context.ok({ ok: true, id: outcome.id });
    }
  }
];
