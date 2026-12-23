// Crafting from the phone (phone app 0.6.0): GET /api/v1/me/crafting?guild=&q= (who in my guild can make an item, my open
// requests) and POST /api/v1/me/craft-request. Server: src/services/mobile-crafting.ts.

export interface CrafterSeen { name: string; seen: string | null }
/** (12 Dec 2026, Dragonflight-style orders) category, quality, level, crafterSeen and known come from servers that have the
 *  recipe catalogue; older servers leave them out. */
export interface CraftableItem { itemKey: number; itemName: string; profession: string; crafters: string[]; category?: string; quality?: number; level?: number; crafterSeen?: CrafterSeen[]; known?: boolean }
export interface CategoryCount { id: string; count: number }
export interface CraftRequestRow { id: string; item: string; quantity: number; status: "OPEN" | "CLAIMED"; crafter: string | null; mine: boolean; createdAt: string }
export interface Crafting { items: CraftableItem[]; requests: CraftRequestRow[]; categories?: CategoryCount[] }

const rows = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : [];
const str = (v: unknown): string | null => typeof v === "string" && v.trim() ? v.trim() : null;

export function parseCrafting(body: unknown): Crafting {
  const data = body && typeof body === "object" ? body as Record<string, unknown> : {};
  return {
    items: rows(data.items).flatMap((r) => typeof r.itemKey === "number" && str(r.itemName)
      ? [{ itemKey: r.itemKey, itemName: str(r.itemName)!, profession: str(r.profession) ?? "", crafters: (Array.isArray(r.crafters) ? r.crafters : []).filter((c): c is string => typeof c === "string" && !!c),
        ...(str(r.category) ? { category: str(r.category)! } : {}),
        ...(typeof r.quality === "number" ? { quality: r.quality } : {}),
        ...(typeof r.level === "number" && r.level > 0 ? { level: r.level } : {}),
        ...(Array.isArray(r.crafterSeen) ? { crafterSeen: rows(r.crafterSeen).flatMap((c) => str(c.name) ? [{ name: str(c.name)!, seen: str(c.seen) }] : []) } : {}),
        ...(r.known === false ? { known: false } : {}) }] : []),
    requests: rows(data.requests).flatMap((r) => str(r.id) && str(r.item) && (r.status === "OPEN" || r.status === "CLAIMED")
      ? [{ id: str(r.id)!, item: str(r.item)!, quantity: typeof r.quantity === "number" ? r.quantity : 1, status: r.status, crafter: str(r.crafter), mine: r.mine === true, createdAt: str(r.createdAt) ?? "" }] : []),
    ...(Array.isArray(data.categories) ? { categories: rows(data.categories).flatMap((c) => str(c.id) && typeof c.count === "number" && c.count > 0 ? [{ id: str(c.id)!, count: c.count }] : []) } : {})
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// (12 Dec 2026) The Auction House style category tree, the same as the addon's Crafting page (data/recipes/catalog.json).

/** The direct children of a category ("" for the top), in the server's order (Weapons, Armor, ...). */
export function childCategories(categories: CategoryCount[], parent: string): CategoryCount[] {
  const depth = parent ? parent.split("/").length + 1 : 1;
  return categories.filter((c) => c.id.split("/").length === depth && (parent === "" || c.id.startsWith(`${parent}/`)));
}

const CATEGORY_ICONS: Record<string, string> = { Weapons: "⚔️", Projectiles: "🏹", Armor: "🛡️", Consumables: "🧪", Enchants: "✨", Bags: "🎒", "Trade goods": "🧵", Miscellaneous: "⚙️" };
/** The emoji of a top category (its first part), for the chips. */
export function categoryIcon(id: string): string { return CATEGORY_ICONS[id.split("/")[0] ?? ""] ?? "📦"; }

const CATEGORY_FR: Record<string, string> = {
  Weapons: "Armes", "One-handed": "À une main", "Two-handed": "À deux mains", Ranged: "À distance", Ammo: "Munitions", Other: "Autre",
  Projectiles: "Projectiles", Arrows: "Flèches", Bullets: "Balles",
  Armor: "Armure", Cloth: "Tissu", Head: "Tête", Shoulders: "Épaules", Chest: "Torse", Waist: "Taille", Legs: "Jambes", Feet: "Pieds", Wrists: "Poignets",
  Hands: "Mains", Leather: "Cuir", Mail: "Mailles", Plate: "Plaques", Cloaks: "Capes", Shields: "Boucliers", "Jewelry and trinkets": "Bijoux et babioles",
  "Off-hand": "Main gauche", Shirts: "Chemises", Relics: "Reliques", Consumables: "Consommables", Potions: "Potions", Elixirs: "Élixirs", Flasks: "Flacons",
  "Food and drink": "Nourriture et boissons", Bandages: "Bandages", Explosives: "Explosifs", Devices: "Appareils", "Item enhancements": "Améliorations d'objet",
  Scrolls: "Parchemins", Enchants: "Enchantements", Weapon: "Arme", "Two-hand weapon": "Arme à deux mains", Boots: "Bottes", Bracer: "Brassards", Gloves: "Gants",
  Cloak: "Cape", Shield: "Bouclier", Necklace: "Collier", Tinkers: "Bricolages", Bags: "Sacs", "Reagent bags": "Sacs de composants", "Special bags": "Sacs spéciaux",
  "Trade goods": "Artisanat", Parts: "Pièces", "Metal and stone": "Métal et pierre", Elemental: "Élémentaire", "Rods and oils": "Bâtonnets et huiles",
  Miscellaneous: "Divers", "Fireworks and toys": "Feux d'artifice et jouets", Gadgets: "Gadgets", "Stations and furniture": "Ateliers et mobilier"
};
/** The last part of a category, in the member's language. */
export function categoryLabel(id: string, lang: "en" | "fr"): string {
  const last = id.split("/").pop() ?? id;
  return lang === "fr" ? CATEGORY_FR[last] ?? last : last;
}
/** "Armor › Plate › Chest" in the member's language. */
export function categoryPath(id: string, lang: "en" | "fr"): string {
  return id.split("/").map((part) => lang === "fr" ? CATEGORY_FR[part] ?? part : part).join(" › ");
}
/** One level up ("" from a top category). */
export function parentCategory(id: string): string { return id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : ""; }

/** The game's item quality colours (poor .. legendary); common items keep the page's text colour. */
const QUALITY = ["#9d9d9d", "", "#1eff00", "#0070dd", "#a335ee", "#ff8000"];
export function qualityColor(quality: number | undefined): string | null { return quality !== undefined && QUALITY[quality] ? QUALITY[quality]! : null; }

/** Was this crafter seen by the guild roster in the last 24 hours? */
export function seenToday(seen: string | null | undefined, now: number): boolean {
  const t = seen ? Date.parse(seen) : NaN;
  return Number.isFinite(t) && now - t < 86_400_000;
}
/** How many of an item's crafters were seen today. */
export function seenTodayCount(item: CraftableItem, now: number): number {
  return (item.crafterSeen ?? []).filter((c) => seenToday(c.seen, now)).length;
}

/** A tip rides at the front of the note, like the addon's: "Tip 5g - for my alt" (gold never goes through Guilded). */
export function noteWithTip(note: string, gold: number, lang: "en" | "fr"): string {
  const text = note.trim();
  if (!Number.isFinite(gold) || gold <= 0) return text;
  const head = `${lang === "fr" ? "Pourboire" : "Tip"} ${Math.min(99999, Math.floor(gold))}g`;
  return text ? `${head} - ${text}` : head;
}

/** The professions in the member's language (the server sends the one English name per profession). */
const PROFESSIONS: Record<string, string> = {
  alchemy: "Alchimie", blacksmithing: "Forge", enchanting: "Enchantement", engineering: "Ingénierie", leatherworking: "Travail du cuir",
  tailoring: "Couture", cooking: "Cuisine", "first aid": "Premiers soins", jewelcrafting: "Joaillerie", inscription: "Calligraphie", poisons: "Poisons", mining: "Minage"
};
export function professionLabel(name: string, lang: "en" | "fr"): string {
  return lang === "fr" ? PROFESSIONS[name.toLowerCase()] ?? name : name;
}

/** Sample guild: a search (or a category) that answers made-up crafters, without calling the bot. */
export function sampleCrafting(query: string, category = "", all = false): Crafting {
  const today = new Date().toISOString();
  const known: CraftableItem[] = [
    { itemKey: 1, itemName: "Heavy Linen Bandage", profession: "First Aid", crafters: ["Aelira", "Mira"], category: "Consumables/Bandages", quality: 1, level: 0, crafterSeen: [{ name: "Aelira", seen: today }, { name: "Mira", seen: null }] },
    { itemKey: 2, itemName: "Major Healing Potion", profession: "Alchemy", crafters: ["Mira"], category: "Consumables/Potions", quality: 1, level: 45, crafterSeen: [{ name: "Mira", seen: null }] },
    { itemKey: 3, itemName: "Runecloth Bag", profession: "Tailoring", crafters: ["Cindra"], category: "Bags/Bags", quality: 2, level: 0, crafterSeen: [{ name: "Cindra", seen: today }] },
    { itemKey: 4, itemName: "Thorium Shells", profession: "Engineering", crafters: ["Borin"], category: "Projectiles/Bullets", quality: 1, level: 47, crafterSeen: [{ name: "Borin", seen: null }] },
    { itemKey: 5, itemName: "Flask of the Titans", profession: "Alchemy", crafters: ["Mira"], category: "Consumables/Flasks", quality: 1, level: 50, crafterSeen: [{ name: "Mira", seen: null }] },
    { itemKey: 6, itemName: "Imperial Plate Chest", profession: "Blacksmithing", crafters: ["Borin"], category: "Armor/Plate/Chest", quality: 2, level: 50, crafterSeen: [{ name: "Borin", seen: today }] }
  ];
  const unknown: CraftableItem[] = [{ itemKey: 7, itemName: "Mooncloth Robe", profession: "Tailoring", crafters: [], category: "Armor/Cloth/Chest", quality: 3, level: 55, crafterSeen: [], known: false }];
  const pool = all ? [...known, ...unknown] : known;
  const q = query.trim().toLowerCase();
  const items = q.length >= 2 ? pool.filter((item) => item.itemName.toLowerCase().includes(q))
    : category ? pool.filter((item) => item.category === category || item.category!.startsWith(`${category}/`)) : [];
  const counts = new Map<string, number>();
  for (const item of pool) {
    const parts = item.category!.split("/");
    for (let i = 1; i <= parts.length; i++) { const id = parts.slice(0, i).join("/"); counts.set(id, (counts.get(id) ?? 0) + 1); }
  }
  return {
    items,
    requests: [{ id: "sample-req", item: "Runecloth Bag", quantity: 2, status: "CLAIMED", crafter: "Cindra", mine: true, createdAt: "2026-11-24T12:00:00Z" }],
    categories: [...counts.entries()].map(([id, count]) => ({ id, count }))
  };
}

export const MAX_QUANTITY = 200;
export const MIN_SEARCH = 2;

/** A quantity the server accepts (whole number, 1 to 200); anything else falls back to 1. */
export function clampQuantity(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_QUANTITY, Math.max(1, Math.round(n))) : 1;
}

/** Quantity typed in the box: digits only, empty while typing gives 1. */
export function parseQuantity(text: string): number {
  const digits = text.replace(/\D/g, "");
  return digits ? clampQuantity(Number(digits)) : 1;
}

/** The professions present in a result list, most items first (then A to Z), for the filter chips. */
export function professionsOf(items: CraftableItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) if (item.profession) counts.set(item.profession, (counts.get(item.profession) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

/** Results for one profession (null: all), best matches first: names starting with the query, then more crafters, then A to Z. */
export function visibleItems(items: CraftableItem[], query: string, profession: string | null): CraftableItem[] {
  const q = query.trim().toLowerCase();
  const rank = (item: CraftableItem) => item.itemName.toLowerCase().startsWith(q) ? 0 : 1;
  return items.filter((item) => !profession || item.profession === profession)
    .sort((a, b) => rank(a) - rank(b) || b.crafters.length - a.crafters.length || a.itemName.localeCompare(b.itemName));
}

/** Requests I asked for, and requests I am crafting for somebody else; the oldest waiting first inside each. */
export function splitRequests(requests: CraftRequestRow[]): { asked: CraftRequestRow[]; crafting: CraftRequestRow[] } {
  const byAge = (a: CraftRequestRow, b: CraftRequestRow) => a.createdAt.localeCompare(b.createdAt);
  return { asked: requests.filter((r) => r.mine).sort(byAge), crafting: requests.filter((r) => !r.mine).sort(byAge) };
}

/** "3 h ago" style age for a request; empty when the date is unknown. */
export function requestAge(createdAt: string, now: number, lang: "en" | "fr"): string {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return "";
  const minutes = Math.max(0, Math.floor((now - t) / 60000));
  const [n, unit] = minutes < 60 ? [minutes, "min"] : minutes < 1440 ? [Math.floor(minutes / 60), "h"] : [Math.floor(minutes / 1440), lang === "fr" ? "j" : "d"];
  if (minutes < 1) return lang === "fr" ? "à l'instant" : "just now";
  return lang === "fr" ? `il y a ${n} ${unit}` : `${n} ${unit} ago`;
}

// Page review 5 (22 Dec 2026, Kevin: "All 6").
/** Crafters seen in game today first (🟢), the server's order kept inside each half. */
export function craftersByToday(item: CraftableItem, now: number): { name: string; today: boolean }[] {
  const rows = item.crafters.map((name) => ({ name, today: seenToday(item.crafterSeen?.find((c) => c.name === name)?.seen, now) }));
  return [...rows.filter((row) => row.today), ...rows.filter((row) => !row.today)];
}

export const RECENT_MAX = 5;
/** My recent searches, newest first, no repeats (case ignored), at most RECENT_MAX. Stored as one line per search. */
export function addRecent(list: readonly string[], query: string): string[] {
  const q = query.trim();
  if (q.length < MIN_SEARCH) return [...list];
  return [q, ...list.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, RECENT_MAX);
}
export const parseRecent = (raw: string): string[] => raw.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, RECENT_MAX);
