import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AddonSupplyAnswer } from "../integrations/addon.js";
import type { Lang } from "../i18n.js";
import { findCharacter } from "./character-match.js";
import { formatGold, type GoldCandleData } from "./goldcandle-prices.js";
import { bankItems } from "./guild-bank-member.js";
import { raidCheckForAddon } from "./raid-check-addon.js";
import { MAX_SUPPLY_OFFER, SUPPLIES_PER_RAIDER, SUPPLY_ITEM_IDS } from "./raid-supplies-data.js";

// Raid supplies (roadmap NV1, owner, 24 December 2026: "Build both"): one list for a planned raid of the flasks and food its signed-up
// raiders need, what the guild bank holds, today's price, who can craft it, and who said "I'll bring it".
//   * The same picks, prices and crafters as the raid night check and shopping list (raid-check-addon.ts, raid-shopping-list.ts).
//   * Every member of the guild sees it: it says how many are needed, never who lacks what.
//   * An offer is a promise between guildmates, from the Supplies button on Discord or the list in game. The latest change per member
//     and item wins. Nothing is bought, traded, taken from the bank or sent to anyone.
//   * On by default; officers turn it off in /setup (raid step).

export interface SupplyOffer { memberId: string; name: string; quantity: number }
export interface SupplyItem {
  id: number; kind: "flask" | "food"; name: string;
  /** How many the signed-up raiders need for the night. */
  need: number;
  /** The lowest buyout in copper (0: none listed or no fresh price); `last` is what it was last seen at. */
  price: number; last: number; crafters: string[];
  /** In the guild bank when it was last opened with Guilded; null when members may not search it or nothing is known. */
  bank: number | null;
  offers: SupplyOffer[];
  offered: number;
  /** Still to find: what is needed, less the offers. */
  left: number;
}
export interface RaidSupplies { id: string; title: string; at: string; raiders: number; pricesAt: number; house: string; items: SupplyItem[] }

type SuppliesDb = Parameters<typeof raidCheckForAddon>[0] & Pick<PrismaClient, "raidSupplyOffer" | "guildSettings" | "guildBankContents">;

/** Pure: the list from the raid's picks, the bank and the offers. The items with the most still to find come first, flasks before food. */
export function supplyItems(check: { players: readonly { flask: number; food: number }[]; items: readonly { id: number; kind: "flask" | "food"; name: string; price: number; last: number; crafters: string[] }[] },
  bank: ReadonlyMap<number, number> | null, offers: readonly (SupplyOffer & { itemId: number })[]): SupplyItem[] {
  return check.items.map((item): SupplyItem => {
    const need = check.players.filter(player => player[item.kind] === item.id).length * SUPPLIES_PER_RAIDER[item.kind];
    const mine = offers.filter(offer => offer.itemId === item.id && offer.quantity > 0).map(({ memberId, name, quantity }) => ({ memberId, name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    const offered = mine.reduce((sum, offer) => sum + offer.quantity, 0);
    return { id: item.id, kind: item.kind, name: item.name, need, price: item.price, last: item.last, crafters: item.crafters, bank: bank ? bank.get(item.id) ?? 0 : null, offers: mine, offered, left: Math.max(0, need - offered) };
  }).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "flask" ? -1 : 1) || b.need - a.need || a.name.localeCompare(b.name));
}

/** What buying everything still to find would cost at today's lowest price, less what the bank holds; null when a price is missing. */
export function suppliesCost(items: readonly SupplyItem[]): number | null {
  let total = 0;
  for (const item of items) {
    const buy = Math.max(0, item.left - (item.bank ?? 0));
    if (!buy) continue;
    if (!item.price) return null;
    total += buy * item.price;
  }
  return total;
}

/** The next raid's list (or one raid's), null when no raid is planned, the officers turned it off, or it could not be read. Never throws. */
export async function raidSupplies(db: SuppliesDb, data: GoldCandleData, guildId: string, options: { raidId?: string; now?: Date; edition?: string } = {}): Promise<RaidSupplies | null> {
  try {
    const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { raidSupplies: true, guildBankMemberSearch: true } });
    if (settings?.raidSupplies === false) return null;
    const check = await raidCheckForAddon(db, data, guildId, options.now ?? new Date(), options.edition, undefined, options.raidId);
    if (!check || !check.items.length) return null;
    const [contents, rows] = await Promise.all([
      settings?.guildBankMemberSearch === false ? null : db.guildBankContents.findUnique({ where: { guildId }, select: { tabs: true } }),
      db.raidSupplyOffer.findMany({ where: { raidId: check.id, quantity: { gt: 0 }, member: { guildId, status: "ACTIVE", isTest: false } }, take: 200, select: {
        memberId: true, itemId: true, quantity: true, member: { select: { displayName: true, characters: { where: { isMain: true }, take: 1, select: { name: true } } } } } })
    ]);
    const bank = contents ? new Map(bankItems(contents.tabs).map(item => [item.id, item.count])) : null;
    const offers = rows.map(row => ({ memberId: row.memberId, itemId: row.itemId, quantity: row.quantity, name: (row.member.characters[0]?.name ?? row.member.displayName).slice(0, 40) }));
    return { id: check.id, title: check.title, at: check.at, raiders: check.players.length, pricesAt: check.pricesAt, house: check.house, items: supplyItems(check, bank, offers) };
  } catch (error) {
    console.warn("Raid supplies unavailable:", error instanceof Error ? error.message : String(error));
    return null;
  }
}

/** The list as one member's addon gets it: names and numbers, their own offer apart, no member ids. */
export function suppliesForAddon(list: RaidSupplies | null, memberId: string) {
  if (!list) return null;
  return { ...list, items: list.items.map(({ offers, ...item }) => ({ ...item, mine: offers.find(offer => offer.memberId === memberId)?.quantity ?? 0,
    others: offers.filter(offer => offer.memberId !== memberId).slice(0, 10).map(({ name, quantity }) => ({ name, quantity })) })) };
}

export type OfferResult = "saved" | "unchanged" | "closed" | "off" | "item";

/** Saves "I'll bring N of it" (0 withdraws it). An offer older than the member's last change of that item changes nothing. */
export async function offerSupply(db: Pick<PrismaClient, "raid" | "raidSupplyOffer" | "guildSettings">, input: { guildId: string; raidId: string; memberId: string; itemId: number; quantity: number; at?: Date }): Promise<OfferResult> {
  const { guildId, raidId, memberId, itemId } = input;
  const at = input.at ?? new Date();
  const quantity = Math.max(0, Math.min(MAX_SUPPLY_OFFER, Math.trunc(input.quantity)));
  if (!SUPPLY_ITEM_IDS.has(itemId) || !Number.isFinite(quantity)) return "item";
  const [raid, settings] = await Promise.all([
    db.raid.findFirst({ where: { id: raidId, guildId, isTest: false, status: { in: ["PLANNED", "ACTIVE"] } }, select: { id: true } }),
    db.guildSettings.findUnique({ where: { guildId }, select: { raidSupplies: true } })
  ]);
  if (settings?.raidSupplies === false) return "off";
  if (!raid) return "closed";
  const where = { raidId_memberId_itemId: { raidId, memberId, itemId } };
  const existing = await db.raidSupplyOffer.findUnique({ where });
  if (existing ? existing.changedAt >= at || existing.quantity === quantity : quantity === 0) return "unchanged";
  await db.raidSupplyOffer.upsert({ where, create: { raidId, memberId, itemId, quantity, changedAt: at }, update: { quantity, changedAt: at } });
  return "saved";
}

// ---------------------------------------------------------------------------------------------
// Offers made in game (addon Modules/RaidSupplies.lua), uploaded by the member's own companion
// ---------------------------------------------------------------------------------------------

export interface SupplyAnswerJob { raidId: string; memberId: string; itemId: number; quantity: number; at: string }

/** Offers from the upload -> jobs for the members they belong to; two characters of one member: the later click counts. */
export function planSupplyAnswers(answers: readonly AddonSupplyAnswer[], characters: readonly { name: string; realm: string; memberId: string }[], now = new Date()): SupplyAnswerJob[] {
  const jobs = new Map<string, SupplyAnswerJob>();
  for (const answer of answers) {
    const character = findCharacter(characters, answer.character, answer.realm);
    if (!character || !SUPPLY_ITEM_IDS.has(answer.itemId)) continue;
    const key = `${answer.raidId}:${character.memberId}:${answer.itemId}`;
    // A PC whose clock runs ahead must not lock the member out of later changes.
    const at = Math.min(answer.at.getTime(), now.getTime());
    const earlier = jobs.get(key);
    if (earlier && Date.parse(earlier.at) >= at) continue;
    jobs.set(key, { raidId: answer.raidId, memberId: character.memberId, itemId: answer.itemId, quantity: answer.quantity, at: new Date(at).toISOString() });
  }
  return [...jobs.values()];
}

/** Applies them; returns how many changed something. */
export async function applySupplyAnswers(db: Parameters<typeof offerSupply>[0], guildId: string, jobs: readonly SupplyAnswerJob[]): Promise<number> {
  let saved = 0;
  for (const job of jobs) if (await offerSupply(db, { guildId, raidId: job.raidId, memberId: job.memberId, itemId: job.itemId, quantity: job.quantity, at: new Date(job.at) }) === "saved") saved++;
  return saved;
}

// ---------------------------------------------------------------------------------------------
// The private panel on Discord
// ---------------------------------------------------------------------------------------------

const say = (lang: Lang) => (en: string, fr: string) => lang === "fr" ? fr : en;

export function suppliesEmbed(list: RaidSupplies, memberId: string, lang: Lang): EmbedBuilder {
  const t = say(lang);
  const lines = list.items.map(item => {
    const state = item.left === 0 ? "✅" : item.offered ? "🟡" : "⬜";
    const facts = [t(`${item.offered} of ${item.need}`, `${item.offered} sur ${item.need}`)];
    if (item.bank) facts.push(t(`bank ${item.bank}`, `banque ${item.bank}`));
    facts.push(item.price ? t(`${formatGold(item.price)} each`, `${formatGold(item.price)} pièce`) : item.last ? t(`none listed, last ${formatGold(item.last)}`, `aucun en vente, vu à ${formatGold(item.last)}`) : t("no price", "pas de prix"));
    if (item.crafters.length) facts.push(`🔨 ${item.crafters.map(name => escapeMarkdown(name)).join(", ")}`);
    const people = item.offers.slice(0, 6).map(offer => `${offer.memberId === memberId ? t("you", "toi") : escapeMarkdown(offer.name)} ×${offer.quantity}`).join(", ");
    const more = item.offers.length > 6 ? ` +${item.offers.length - 6}` : "";
    return `${state} **${item.name}** · ${facts.join(" · ")}${people ? `\n\u3000${t("Bringing it:", "Apporté par :")} ${people}${more}` : ""}`;
  });
  const cost = suppliesCost(list.items);
  const left = list.items.some(item => item.left > 0);
  if (!left) lines.push("", t("Everything is covered.", "Tout est couvert."));
  else if (cost) lines.push("", t(`Buying the rest: about **${formatGold(cost)}**.`, `Acheter le reste : environ **${formatGold(cost)}**.`));
  return new EmbedBuilder().setColor(0xd4af37).setTitle(`🧺 ${t("Raid supplies", "Provisions du raid")} · ${list.title}`.slice(0, 256))
    .setDescription(lines.join("\n").slice(0, 3900))
    .setFooter({ text: t(`For ${list.raiders} signed-up raiders: ${SUPPLIES_PER_RAIDER.flask} flask and ${SUPPLIES_PER_RAIDER.food} food each.${list.pricesAt ? ` Prices: GoldCandle (${list.house}).` : ""}`,
      `Pour ${list.raiders} inscrits : ${SUPPLIES_PER_RAIDER.flask} flacon et ${SUPPLIES_PER_RAIDER.food} nourritures chacun.${list.pricesAt ? ` Prix : GoldCandle (${list.house}).` : ""}`) });
}
