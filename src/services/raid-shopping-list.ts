import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { Lang } from "../i18n.js";
import { canonicalClass } from "./character-display.js";
import { GOLDCANDLE_APP, REGIONS, STALE_AFTER_S, formatGold, houseLabel, type GoldCandleData, type Latest, type Quote, type Region } from "./goldcandle-prices.js";
import type { CheckRow, RaidNightCheck } from "./raid-night-check.js";

// 10.1 raid night shopping list (owner request, 16 December 2026): the raiders the raid night check finds without a flask
// or food buff, the flask and food that fit their role, today's lowest buyout on the server's GoldCandle auction house
// (the house picked in /setup's GoldCandle screen, US PvP Horde by default) and the guild crafters the addon's profession
// scan says can make it. It rides on the raid night check post (same channel, same officer switch) and on /readiness.
// Read only: nothing is bought, ordered or sent to anyone.

export type ShoppingKind = "flask" | "food";
export interface Consumable { id: number; kind: ShoppingKind; name: string }

/** WoW Forever runs Classic content: these are the Classic item ids (GoldCandle's recipe data has each one). */
export const RAID_CONSUMABLES = {
  titans: { id: 13510, kind: "flask", name: "Flask of the Titans" },
  wisdom: { id: 13511, kind: "flask", name: "Flask of Distilled Wisdom" },
  supreme: { id: 13512, kind: "flask", name: "Flask of Supreme Power" },
  chops: { id: 21023, kind: "food", name: "Dirge's Kickin' Chimaerok Chops" },
  nightfin: { id: 13931, kind: "food", name: "Nightfin Soup" },
  dumplings: { id: 20452, kind: "food", name: "Smoked Desert Dumplings" },
  squid: { id: 13928, kind: "food", name: "Grilled Squid" },
  tuber: { id: 18254, kind: "food", name: "Runn Tum Tuber Surprise" },
  wolf: { id: 18045, kind: "food", name: "Tender Wolf Steak" }
} as const satisfies Record<string, Consumable>;
const C = RAID_CONSUMABLES;

/** The flask and food that fit a raider: tanks stamina, healers mana, casters spell power, physical damage strength or agility. */
export function consumablesFor(row: Pick<CheckRow, "role" | "className" | "dpsKind">): { flask: Consumable; food: Consumable } {
  if (row.role === "TANK") return { flask: C.titans, food: C.chops };
  if (row.role === "HEALER") return { flask: C.wisdom, food: C.nightfin };
  const cls = canonicalClass(row.className);
  if (cls === "Hunter") return { flask: C.titans, food: C.squid };
  if (cls === "Mage" || cls === "Warlock" || cls === "Priest") return { flask: C.supreme, food: C.tuber };
  if (row.dpsKind === "RANGED") return { flask: C.supreme, food: C.tuber };
  if (row.dpsKind === "MELEE" || cls === "Rogue" || cls === "Warrior" || cls === "Paladin") {
    return { flask: C.titans, food: cls === "Rogue" || cls === "Druid" ? C.squid : C.dumplings };
  }
  // A Druid or Shaman with no known spec: the plain choice that suits anyone.
  return { flask: C.titans, food: C.wolf };
}

export interface ShoppingItem {
  item: Consumable;
  /** The item's name in the server's language (GoldCandle's item names), else the English name. */
  label: string;
  raiders: string[];
  /** The house's quote, null when the price could not be read or is older than three hours. */
  quote: Quote | null;
  crafters: string[];
}
export interface ShoppingList {
  raidTitle: string;
  region: Region; house: number;
  /** When GoldCandle last read the house (seconds), null when no fresh prices were read. */
  pricesAt: number | null;
  items: ShoppingItem[];
}

/** Pure: which items the check's raiders are missing, most needed first. Raiders the check never saw are left out. */
export function neededItems(check: Pick<RaidNightCheck, "rows">): { item: Consumable; raiders: string[] }[] {
  const needs = new Map<number, { item: Consumable; raiders: string[] }>();
  for (const row of check.rows) {
    if (row.status === "NO_CHECK" || row.status === "LEVELLING") continue;
    const picks = consumablesFor(row);
    const want = [row.issues.includes("NO_FLASK") ? picks.flask : null, row.issues.includes("NO_FOOD") ? picks.food : null];
    for (const item of want) {
      if (!item) continue;
      const entry = needs.get(item.id) ?? { item, raiders: [] };
      entry.raiders.push(row.name);
      needs.set(item.id, entry);
    }
  }
  return [...needs.values()].sort((a, b) => (a.item.kind === b.item.kind ? 0 : a.item.kind === "flask" ? -1 : 1) || b.raiders.length - a.raiders.length || a.item.name.localeCompare(b.item.name));
}

type ListDb = Pick<PrismaClient, "recipeKnown"> & Partial<Pick<PrismaClient, "guildSettings">>;
export const MAX_CRAFTERS = 3;

/** The server's auction house (the house picked in /setup, US PvP Horde by default) and its prices, null when none newer than three hours were read. Never throws. */
export async function housePrices(db: Partial<Pick<PrismaClient, "guildSettings">>, data: GoldCandleData, guildId: string,
  house: { region?: string | null; house?: number | null } | null = null, now = new Date()): Promise<{ region: Region; house: number; fresh: Latest | null }> {
  const settings = house ?? await db.guildSettings?.findUnique({ where: { guildId }, select: { goldCandleRegion: true, goldCandleHouse: true } })
    .then(row => row ? { region: row.goldCandleRegion, house: row.goldCandleHouse } : null).catch(() => null) ?? null;
  const region: Region = (REGIONS as readonly string[]).includes(settings?.region ?? "") ? settings!.region as Region : "us";
  const houseId = settings?.house ?? 113;
  const prices = await data.latest(region, houseId, now.getTime()).catch(() => null);
  return { region, house: houseId, fresh: prices && prices.t >= now.getTime() / 1000 - STALE_AFTER_S ? prices : null };
}

/** Up to three guild crafters per item id, the most recently scanned first. Never throws. */
export async function guildCrafters(db: Pick<PrismaClient, "recipeKnown">, guildId: string, itemIds: readonly number[]): Promise<Map<number, string[]>> {
  const known = await db.recipeKnown.findMany({ where: { guildId, itemKey: { in: [...itemIds] } },
    select: { character: true, itemKey: true, scannedAt: true }, orderBy: { scannedAt: "desc" }, take: 500 }).catch(() => []);
  return new Map(itemIds.map(id => {
    const crafters: string[] = [];
    for (const row of known) if (row.itemKey === id && !crafters.some(name => name.toLowerCase() === row.character.toLowerCase())) crafters.push(row.character);
    return [id, crafters.slice(0, MAX_CRAFTERS)];
  }));
}

/** The list for one raid check, or null when nobody is missing a flask or food. Price and crafter lookups never throw. */
export async function buildShoppingList(db: ListDb, data: GoldCandleData, guildId: string, check: RaidNightCheck, lang: Lang,
  house: { region?: string | null; house?: number | null } | null = null, now = new Date()): Promise<ShoppingList | null> {
  const needs = neededItems(check);
  if (!needs.length) return null;
  const { region, house: houseId, fresh } = await housePrices(db, data, guildId, house, now);
  const names = lang === "fr" ? await data.names(now.getTime()).catch(() => null) : null;
  const crafters = await guildCrafters(db, guildId, needs.map(need => need.item.id));
  const items = needs.map(({ item, raiders }): ShoppingItem => ({ item, raiders, label: names?.get(item.id)?.[1] ?? item.name,
    quote: fresh?.items.get(item.id) ?? null, crafters: crafters.get(item.id) ?? [] }));
  return { raidTitle: check.title, region, house: houseId, pricesAt: fresh ? fresh.t : null, items };
}

/** The GoldCandle app opened on the item at this house. */
export const itemLink = (region: Region, house: number, itemId: number) => `${GOLDCANDLE_APP}?house=${REGIONS.indexOf(region) * 1000 + house}&item=${itemId}`;

function priceText(quote: Quote | null, fr: boolean): string {
  if (!quote) return fr ? "pas de prix récent" : "no fresh price";
  if (quote.listed > 0 && quote.min > 0) return fr ? `**${formatGold(quote.min)}** à l'HV` : `**${formatGold(quote.min)}** on the AH`;
  return quote.market > 0 ? (fr ? `aucune à l'HV (vu à ${formatGold(quote.market)})` : `none listed (last seen ${formatGold(quote.market)})`) : (fr ? "aucune à l'HV" : "none listed");
}

/** The text post: one line per item with the price, the crafters and who needs it. */
export function shoppingListEmbed(list: ShoppingList, lang: Lang): EmbedBuilder {
  const fr = lang === "fr";
  const lines = [list.pricesAt
    ? fr ? `Prix GoldCandle de l'hôtel des ventes ${houseLabel(list.region, list.house, lang)}, mis à jour <t:${list.pricesAt}:R>.` : `GoldCandle prices from the ${houseLabel(list.region, list.house, lang)} auction house, updated <t:${list.pricesAt}:R>.`
    : fr ? `Prix GoldCandle indisponibles pour l'instant (${houseLabel(list.region, list.house, lang)}).` : `GoldCandle prices are not available right now (${houseLabel(list.region, list.house, lang)}).`];
  const names = (people: string[], max: number) => people.slice(0, max).map(name => escapeMarkdown(name)).join(", ") + (people.length > max ? ` +${people.length - max}` : "");
  for (const entry of list.items) {
    const crafters = entry.crafters.length ? `🔨 ${names(entry.crafters, MAX_CRAFTERS)}` : fr ? "🔨 aucun artisan connu" : "🔨 no guild crafter recorded";
    lines.push(`• [${escapeMarkdown(entry.label)}](${itemLink(list.region, list.house, entry.item.id)}) ×${entry.raiders.length} · ${priceText(entry.quote, fr)} · ${crafters}`
      + `\n  ${fr ? "pour" : "for"} ${names(entry.raiders, 8)}`);
  }
  return new EmbedBuilder().setColor(0xd4af37).setTitle(`🛒 ${fr ? "Liste d'achats du raid" : "Raid night shopping list"} · ${list.raidTitle}`.slice(0, 256))
    .setDescription(lines.join("\n").slice(0, 3900))
    .setFooter({ text: fr ? "Prix : GoldCandle (prix le plus bas, mis à jour chaque heure) · demander à un artisan : /craft request" : "Prices: GoldCandle (lowest buyout, refreshed hourly) · ask a crafter: /craft request" });
}
