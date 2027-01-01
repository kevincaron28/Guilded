import type { PrismaClient } from "../generated/prisma/client.js";
import type { GoldCandleData } from "./goldcandle-prices.js";
import { offerSupply, raidSupplies, suppliesCost, suppliesForAddon, type OfferResult } from "./raid-supplies.js";

// Phone app: the next raid's flasks and food (app audit, item 4). The same list as the Supplies button on Discord and the addon's
// (raid-supplies.ts): what is needed, in the bank, its price, who brings it. Active members of that guild only; an offer is the member's own.

type Db = Parameters<typeof raidSupplies>[0] & Parameters<typeof offerSupply>[0] & Pick<PrismaClient, "member">;
const GUILD_ID = /^\d{5,30}$/;

async function activeMember(db: Db, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return db.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

/** Null: not a member of that guild. `raid` is null when no raid is planned or the officers turned the list off. */
export async function raidSuppliesFor(db: Db, data: GoldCandleData, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean = () => true, now = new Date()) {
  const member = await activeMember(db, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const list = await raidSupplies(db, data, member.guildId, { now });
  return { raid: suppliesForAddon(list, member.id), cost: list ? suppliesCost(list.items) : null };
}

/** "I'll bring N of it" (0 takes it back). */
export async function offerSupplyFor(db: Db, discordUserId: string, body: Record<string, unknown>, allows: (id: string) => boolean = () => true): Promise<{ status: OfferResult | "gone" | "invalid"; guildId?: string }> {
  const { raidId, itemId, quantity } = body;
  if (typeof raidId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(raidId) || !Number.isInteger(itemId) || !Number.isInteger(quantity) || (quantity as number) < 0) return { status: "invalid" };
  const member = await activeMember(db, discordUserId, body["guildDiscordId"], allows);
  if (!member) return { status: "gone" };
  return { status: await offerSupply(db, { guildId: member.guildId, raidId, memberId: member.id, itemId: itemId as number, quantity: quantity as number }), guildId: member.guildId };
}
