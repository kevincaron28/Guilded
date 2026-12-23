import type { PrismaClient } from "../generated/prisma/client.js";
import { createCraftService } from "./craft.js";
import { normalizeProfessionName } from "./profession-names.js";
import { categoryCounts, inCategory, recipeCatalog, type RecipeCatalog } from "./recipe-catalog.js";
import { findCharacter } from "./character-match.js";
import { lastSeenOf } from "./last-seen.js";

// Phone app 0.6.0: crafting from the phone. Who in my guild can craft an item (the recipes their addons scanned,
// RecipeKnown), my open requests, and a new request through the same craft service as /craft request and the
// addon's Request button (craft.ts: limits, trimming), then posted to Discord like the others (craft-board.ts).
// Members of that guild only.

type Db = Pick<PrismaClient, "member" | "recipeKnown" | "craftRequest"> & Partial<Pick<PrismaClient, "character">>;

const GUILD_ID = /^\d{5,30}$/;
export const SEARCH_MIN = 2;
export const SEARCH_MAX_RESULTS = 25;
export const BROWSE_MAX_RESULTS = 200;

/** One crafter of an item with the last time the guild roster saw them (ISO, null when unknown). */
export interface CrafterSeen { name: string; seen: string | null }
/** (12 Dec 2026, Dragonflight-style orders) Optional fields for phones from 1.3: the Auction House style category, item quality,
 *  required level, and when each crafter was last seen. `known` false: nobody in the guild shared the recipe yet. */
export interface CraftableItem { itemKey: number; itemName: string; profession: string; crafters: string[]; category?: string; quality?: number; level?: number; crafterSeen?: CrafterSeen[]; known?: boolean }
export interface CraftingOptions { category?: string | null; all?: boolean; tree?: boolean; catalog?: RecipeCatalog }
const CATEGORY = /^[A-Za-z][A-Za-z /-]{0,60}$/;
export interface MyCraftRequest { id: string; item: string; quantity: number; status: string; crafter: string | null; mine: boolean; createdAt: string }

async function memberIn(database: Pick<PrismaClient, "member">, discordUserId: string, guildDiscordId: unknown, allows: (id: string) => boolean) {
  if (typeof guildDiscordId !== "string" || !GUILD_ID.test(guildDiscordId) || !allows(guildDiscordId)) return null;
  return database.member.findFirst({ where: { discordUserId, status: "ACTIVE", isTest: false, guild: { discordId: guildDiscordId } }, select: { id: true, guildId: true } });
}

/**
 * Items matching `query` that someone in the guild knows how to make, with who (characters, alphabetical), and my open requests.
 * 12 Dec 2026: `options.category` ("Armor/Plate") browses a category of the recipe catalogue instead of searching; `options.all`
 * adds recipes nobody in the guild shared yet; `options.tree` asks for the category counts alone. The answer then also carries
 * `categories` (counts per category node). Older phones send none of these and get the answer they always had (plus optional fields).
 */
export async function craftingFor(database: Db, discordUserId: string, guildDiscordId: unknown, query: unknown, allows: (id: string) => boolean = () => true,
  options: CraftingOptions = {}): Promise<{ items: CraftableItem[]; requests: MyCraftRequest[]; categories?: { id: string; count: number }[] }> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return { items: [], requests: [] };
  const catalog = options.catalog ?? recipeCatalog();
  const text = typeof query === "string" ? query.trim().slice(0, 60) : "";
  const category = typeof options.category === "string" && CATEGORY.test(options.category) ? options.category : null;
  const browsing = catalog.items.length > 0 && (category !== null || options.all === true);
  const searching = text.length >= SEARCH_MIN;
  let known: { itemKey: number; itemName: string; profession: string; character: string; realm?: string; scannedAt?: Date }[] = [];
  if (searching) {
    known = await database.recipeKnown.findMany({
      where: { guildId: member.guildId, itemName: { contains: text, mode: "insensitive" } },
      select: { itemKey: true, itemName: true, profession: true, character: true, realm: true, scannedAt: true }, orderBy: { itemName: "asc" }, take: 400
    });
  } else if (category) {
    const keys = catalog.items.filter((item) => inCategory(item.category, category)).map((item) => item.key);
    known = keys.length ? await database.recipeKnown.findMany({
      where: { guildId: member.guildId, itemKey: { in: keys } },
      select: { itemKey: true, itemName: true, profession: true, character: true, realm: true, scannedAt: true }, orderBy: { itemName: "asc" }, take: 3000
    }) : [];
  }
  // When each crafter was last seen (the guild roster), for "seen today" on the phone.
  const characters = known.length && database.character
    ? await database.character.findMany({ where: { member: { guildId: member.guildId } }, select: { name: true, realm: true, lastSeenAt: true } })
    : [];
  const byItem = new Map<number, CraftableItem>();
  for (const row of known) {
    const meta = catalog.byKey.get(row.itemKey);
    const item = byItem.get(row.itemKey) ?? { itemKey: row.itemKey, itemName: row.itemName, profession: normalizeProfessionName(row.profession), crafters: [], crafterSeen: [], known: true,
      ...(meta ? { category: meta.category, quality: meta.quality, level: meta.level } : {}) };
    if (!item.crafters.some((name) => name.toLowerCase() === row.character.toLowerCase())) {
      item.crafters.push(row.character);
      const linked = characters.length ? findCharacter(characters, row.character, row.realm ?? "") : null;
      const seen = lastSeenOf(linked?.lastSeenAt, row.scannedAt);
      item.crafterSeen!.push({ name: row.character, seen: seen ? seen.toISOString() : null });
    }
    byItem.set(row.itemKey, item);
  }
  // Recipes nobody shared yet (All recipes): from the catalogue, requestable by name.
  if (options.all && catalog.items.length) {
    const needle = text.toLowerCase();
    for (const meta of catalog.items) {
      if (byItem.has(meta.key)) continue;
      if (category && !inCategory(meta.category, category)) continue;
      if (searching && !meta.name.toLowerCase().includes(needle)) continue;
      if (!searching && !category) continue;
      byItem.set(meta.key, { itemKey: meta.key, itemName: meta.name, profession: meta.profession, crafters: [], crafterSeen: [], known: false, category: meta.category, quality: meta.quality, level: meta.level });
    }
  }
  const limit = searching ? SEARCH_MAX_RESULTS : BROWSE_MAX_RESULTS;
  const items = [...byItem.values()]
    .sort((a, b) => Number(b.known !== false) - Number(a.known !== false) || a.itemName.localeCompare(b.itemName))
    .slice(0, limit)
    .map((item) => {
      const order = item.crafters.map((name, i) => ({ name, seen: item.crafterSeen?.[i]?.seen ?? null })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 12);
      return { ...item, crafters: order.map((c) => c.name), crafterSeen: order };
    });
  const requests = await database.craftRequest.findMany({
    where: { guildId: member.guildId, OR: [{ requesterId: member.id }, { crafterId: member.id }], status: { in: ["OPEN", "CLAIMED"] } },
    select: { id: true, item: true, quantity: true, status: true, requesterId: true, crafterCharacter: true, crafter: { select: { displayName: true } }, createdAt: true },
    orderBy: { createdAt: "desc" }, take: 20
  });
  // Category counts: the guild's known recipes (or every recipe with All), so the phone draws the tree with numbers.
  let categories: { id: string; count: number }[] | undefined;
  if (catalog.items.length > 0 && (browsing || options.tree === true)) {
    if (options.all) categories = categoryCounts(catalog.items.map((item) => item.key), catalog);
    else {
      const keys = await database.recipeKnown.findMany({ where: { guildId: member.guildId }, select: { itemKey: true }, distinct: ["itemKey"], take: 5000 });
      categories = categoryCounts(keys.map((row) => row.itemKey), catalog);
    }
  }
  return {
    items,
    requests: requests.map((row) => ({ id: row.id, item: row.item, quantity: row.quantity, status: row.status, crafter: row.crafterCharacter ?? row.crafter?.displayName ?? null, mine: row.requesterId === member.id, createdAt: row.createdAt.toISOString() })),
    ...(categories ? { categories } : {})
  };
}

export type CraftRequestOutcome = { status: "ok"; id: string; guildId: string; guildDiscordId: string; asked?: string } | { status: "invalid" | "gone" } | { status: "refused"; message: string };

export type CraftCancelOutcome = { status: "ok"; id: string; guildId: string; guildDiscordId: string; memberId: string } | { status: "invalid" | "gone" } | { status: "refused"; message: string };

/** The requester cancels their own open or claimed request from the phone (the Discord button's rule; officer overrides stay in Discord). */
export async function cancelCraftRequestFor(database: Pick<PrismaClient, "member" | "craftRequest">, discordUserId: string, input: { guildDiscordId?: unknown; id?: unknown },
  allows: (id: string) => boolean = () => true): Promise<CraftCancelOutcome> {
  if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(input.id)) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  try {
    await createCraftService(database).cancel(member.guildId, input.id, member.id, false);
    return { status: "ok", id: input.id, guildId: member.guildId, guildDiscordId: input.guildDiscordId as string, memberId: member.id };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "That request was not cancelled." };
  }
}

/** A new request from the phone. The item must be one somebody in the guild can make (a known recipe), so a typo never posts. */
export async function requestCraftFor(database: Db, discordUserId: string, input: { guildDiscordId?: unknown; itemKey?: unknown; quantity?: unknown; note?: unknown; character?: unknown; materials?: unknown },
  allows: (id: string) => boolean = () => true, catalog: RecipeCatalog = recipeCatalog()): Promise<CraftRequestOutcome> {
  const quantity = input.quantity === undefined ? 1 : input.quantity;
  if (typeof input.itemKey !== "number" || !Number.isInteger(input.itemKey) || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 200) return { status: "invalid" };
  if (input.note !== undefined && typeof input.note !== "string") return { status: "invalid" };
  if (input.character !== undefined && typeof input.character !== "string") return { status: "invalid" };
  if (input.materials !== undefined && typeof input.materials !== "boolean") return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const recipes = await database.recipeKnown.findMany({ where: { guildId: member.guildId, itemKey: input.itemKey }, select: { itemName: true, profession: true, character: true }, take: 50 });
  // 12 Dec 2026: a recipe of the game's own list that nobody in the guild shared yet can be asked for by name too (like the addon).
  const shipped = catalog.byKey.get(input.itemKey);
  const recipe = recipes[0] ?? (shipped ? { itemName: shipped.name, profession: shipped.profession, character: "" } : undefined);
  if (!recipe) return { status: "gone" };
  // Asking one crafter by name is optional; it must be one of the characters that knows the recipe.
  const asked = typeof input.character === "string" && input.character.trim()
    ? recipes.find((row) => row.character.toLowerCase() === (input.character as string).trim().toLowerCase())?.character
    : undefined;
  if (typeof input.character === "string" && input.character.trim() && !asked) return { status: "invalid" };
  try {
    const created = await createCraftService(database).request({
      guildId: member.guildId, requesterId: member.id, item: recipe.itemName, profession: recipe.profession, quantity,
      note: typeof input.note === "string" ? input.note : undefined, materialsProvided: input.materials === true, itemKey: input.itemKey, askedCharacter: asked
    });
    return { status: "ok", id: created.id, guildId: member.guildId, guildDiscordId: input.guildDiscordId as string, ...(asked ? { asked } : {}) };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "That request was not saved." };
  }
}

// Phone page review 5 (22 Dec 2026, Kevin: "All 6"): "Orders I can make". The guild's open requests that one of my characters knows
// the recipe for (the recipes their addons scanned), not my own, and not asked of someone else by name; Claim takes it like the
// Discord button, as that character.
export interface CraftOrder { id: string; item: string; quantity: number; requester: string; profession: string | null; character: string; note: string | null; materials: boolean; createdAt: string }
export const ORDERS_MAX = 30;

async function myRecipes(database: Pick<PrismaClient, "recipeKnown" | "character">, guildId: string, memberId: string): Promise<Map<number, string>> {
  const characters = await database.character.findMany({ where: { guildId, memberId }, select: { name: true }, take: 30 });
  if (!characters.length) return new Map();
  const names = characters.map((row) => row.name);
  const rows = await database.recipeKnown.findMany({ where: { guildId, character: { in: names, mode: "insensitive" } }, select: { itemKey: true, character: true }, take: 5000 });
  const byKey = new Map<number, string>();
  for (const row of rows) if (!byKey.has(row.itemKey)) byKey.set(row.itemKey, row.character);
  return byKey;
}

export async function craftOrdersFor(database: Pick<PrismaClient, "member" | "recipeKnown" | "character" | "craftRequest">, discordUserId: string, guildDiscordId: unknown,
  allows: (id: string) => boolean = () => true): Promise<{ orders: CraftOrder[] } | null> {
  const member = await memberIn(database, discordUserId, guildDiscordId, allows);
  if (!member) return null;
  const recipes = await myRecipes(database, member.guildId, member.id);
  if (!recipes.size) return { orders: [] };
  const rows = await database.craftRequest.findMany({
    where: { guildId: member.guildId, status: "OPEN", requesterId: { not: member.id }, itemKey: { in: [...recipes.keys()] } },
    select: { id: true, item: true, quantity: true, profession: true, note: true, materialsProvided: true, createdAt: true, itemKey: true, askedCharacter: true, requester: { select: { displayName: true } } },
    orderBy: { createdAt: "asc" }, take: 100
  });
  const mine = new Set([...recipes.values()].map((name) => name.toLowerCase()));
  const orders = rows.filter((row) => !row.askedCharacter || mine.has(row.askedCharacter.toLowerCase())).slice(0, ORDERS_MAX).map((row) => ({
    id: row.id, item: row.item, quantity: row.quantity, requester: row.requester.displayName, profession: row.profession,
    character: row.askedCharacter ?? recipes.get(row.itemKey ?? 0) ?? "", note: row.note, materials: row.materialsProvided, createdAt: row.createdAt.toISOString()
  }));
  return { orders };
}

export type CraftClaimOutcome = { status: "ok"; id: string; guildId: string; guildDiscordId: string; memberId: string; character: string } | { status: "invalid" | "gone" } | { status: "refused"; message: string };

/** Claim an open order from the phone, only one a character of mine can make; recorded as that character, from "phone". */
export async function claimCraftFor(database: Pick<PrismaClient, "member" | "recipeKnown" | "character" | "craftRequest">, discordUserId: string, input: { guildDiscordId?: unknown; id?: unknown },
  allows: (id: string) => boolean = () => true): Promise<CraftClaimOutcome> {
  if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(input.id)) return { status: "invalid" };
  const member = await memberIn(database, discordUserId, input.guildDiscordId, allows);
  if (!member) return { status: "gone" };
  const request = await database.craftRequest.findFirst({ where: { id: input.id, guildId: member.guildId }, select: { id: true, itemKey: true, askedCharacter: true } });
  if (!request || request.itemKey === null) return { status: "gone" };
  const recipes = await myRecipes(database, member.guildId, member.id);
  const character = request.askedCharacter && [...recipes.values()].some((name) => name.toLowerCase() === request.askedCharacter!.toLowerCase()) ? request.askedCharacter : recipes.get(request.itemKey);
  if (!character || (request.askedCharacter && request.askedCharacter.toLowerCase() !== character.toLowerCase())) return { status: "refused", message: "None of your characters can make this one." };
  try {
    await createCraftService(database).claim(member.guildId, request.id, member.id);
    await database.craftRequest.updateMany({ where: { id: request.id, status: "CLAIMED", crafterId: member.id }, data: { crafterCharacter: character, claimSource: "phone" } });
    return { status: "ok", id: request.id, guildId: member.guildId, guildDiscordId: input.guildDiscordId as string, memberId: member.id, character };
  } catch (error) {
    return { status: "refused", message: error instanceof Error ? error.message : "That order was not claimed." };
  }
}
