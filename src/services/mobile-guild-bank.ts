import type { PrismaClient } from "../generated/prisma/client.js";
import { bankItems, resolveBankItem, type BankItem } from "./guild-bank-member.js";

// Phone app (December 2026): the guild bank, read-only, and a request for an item, as on the website's /me/guild-bank for members
// and Discord's /bank request. Contents only: who deposited or withdrew what stays officer-only (the website). Members of that
// guild only (credential -> Discord user -> active member); nothing when officers turned member bank search off.

type Db = Pick<PrismaClient, "member" | "guildSettings" | "guildBankContents" | "bankRequest">;

export interface MyBankRequest { id: string; item: string; itemId: number | null; quantity: number; status: string; reply: string | null; createdAt: string }
export type GuildBankView =
  | { status: "ok"; observedAt: string | null; money: string | null; items: BankItem[]; requests: MyBankRequest[] }
  | { status: "off" }
  | { status: "gone" };

const GUILD_ID = /^\d{5,30}$/;
export const BANK_ITEMS_MAX = 600;

async function memberIn(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

const memberSearchOn = async (database: Db, guildId: string) =>
  (await database.guildSettings.findUnique({ where: { guildId }, select: { guildBankMemberSearch: true } }))?.guildBankMemberSearch !== false;

export async function guildBankFor(database: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true): Promise<GuildBankView> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return { status: "gone" };
  if (!await memberSearchOn(database, member.guildId)) return { status: "off" };
  const [contents, requests] = await Promise.all([
    database.guildBankContents.findUnique({ where: { guildId: member.guildId } }),
    database.bankRequest.findMany({ where: { guildId: member.guildId, memberId: member.id }, orderBy: { createdAt: "desc" }, take: 15 })
  ]);
  const items = contents ? bankItems(contents.tabs).sort((a, b) => a.name.localeCompare(b.name)).slice(0, BANK_ITEMS_MAX) : [];
  return {
    status: "ok", observedAt: contents?.observedAt.toISOString() ?? null, money: contents?.money != null ? contents.money.toString() : null, items,
    requests: requests.map((r) => ({ id: r.id, item: r.item, itemId: r.itemId ?? null, quantity: r.quantity, status: r.status, reply: r.reply ?? null, createdAt: r.createdAt.toISOString() }))
  };
}

type Bank = { request(guildId: string, memberId: string, item: string, quantity: number, note?: string, origin?: { itemId?: number | null; source?: "discord" | "addon" | "phone" }): Promise<{ id: string; item: string }> };
export type BankRequestResult = { status: "ok"; id: string; item: string } | { status: "invalid" } | { status: "gone" } | { status: "refused"; message: string };

/** A member's request for an item, with the same rules as /bank request; the caller posts the officer card. */
export async function bankRequestFor(database: Db, bank: Bank, discordUserId: string, input: { guildDiscordId?: unknown; item?: unknown; quantity?: unknown; note?: unknown },
  allows: (id: string) => boolean = () => true): Promise<BankRequestResult> {
  const item = typeof input.item === "string" ? input.item.trim() : "";
  const quantity = input.quantity === undefined ? 1 : input.quantity;
  if (!item || item.length > 100 || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000) return { status: "invalid" };
  if (input.note !== undefined && (typeof input.note !== "string" || input.note.length > 200)) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const search = await memberSearchOn(database, member.guildId);
  const contents = search ? await database.guildBankContents.findUnique({ where: { guildId: member.guildId } }) : null;
  const match = contents ? resolveBankItem(bankItems(contents.tabs), item) : null;
  try {
    const note = typeof input.note === "string" && input.note.trim() ? input.note.trim() : undefined;
    const request = await bank.request(member.guildId, member.id, match?.name ?? item, quantity, note, { itemId: match?.id ?? null, source: "phone" });
    return { status: "ok", id: request.id, item: request.item };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message.slice(0, 200) : "That request was not sent." };
  }
}
