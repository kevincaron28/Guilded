// Crafting from the phone (phone app 0.6.0): GET /api/v1/me/crafting?guild=&q= (who in my guild can make an item, my open
// requests) and POST /api/v1/me/craft-request. Server: src/services/mobile-crafting.ts.

export interface CraftableItem { itemKey: number; itemName: string; profession: string; crafters: string[] }
export interface CraftRequestRow { id: string; item: string; quantity: number; status: "OPEN" | "CLAIMED"; crafter: string | null; mine: boolean; createdAt: string }
export interface Crafting { items: CraftableItem[]; requests: CraftRequestRow[] }

const rows = (v: unknown): Record<string, unknown>[] => Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : [];
const str = (v: unknown): string | null => typeof v === "string" && v.trim() ? v.trim() : null;

export function parseCrafting(body: unknown): Crafting {
  const data = body && typeof body === "object" ? body as Record<string, unknown> : {};
  return {
    items: rows(data.items).flatMap((r) => typeof r.itemKey === "number" && str(r.itemName)
      ? [{ itemKey: r.itemKey, itemName: str(r.itemName)!, profession: str(r.profession) ?? "", crafters: (Array.isArray(r.crafters) ? r.crafters : []).filter((c): c is string => typeof c === "string" && !!c) }] : []),
    requests: rows(data.requests).flatMap((r) => str(r.id) && str(r.item) && (r.status === "OPEN" || r.status === "CLAIMED")
      ? [{ id: str(r.id)!, item: str(r.item)!, quantity: typeof r.quantity === "number" ? r.quantity : 1, status: r.status, crafter: str(r.crafter), mine: r.mine === true, createdAt: str(r.createdAt) ?? "" }] : [])
  };
}

/** The professions in the member's language (the server sends the one English name per profession). */
const PROFESSIONS: Record<string, string> = {
  alchemy: "Alchimie", blacksmithing: "Forge", enchanting: "Enchantement", engineering: "Ingénierie", leatherworking: "Travail du cuir",
  tailoring: "Couture", cooking: "Cuisine", "first aid": "Premiers soins", jewelcrafting: "Joaillerie", inscription: "Calligraphie", poisons: "Poisons", mining: "Minage"
};
export function professionLabel(name: string, lang: "en" | "fr"): string {
  return lang === "fr" ? PROFESSIONS[name.toLowerCase()] ?? name : name;
}

/** Sample guild: a search that answers made-up crafters, without calling the bot. */
export function sampleCrafting(query: string): Crafting {
  const all: CraftableItem[] = [
    { itemKey: 1, itemName: "Heavy Linen Bandage", profession: "First Aid", crafters: ["Aelira", "Mira"] },
    { itemKey: 2, itemName: "Major Healing Potion", profession: "Alchemy", crafters: ["Mira"] },
    { itemKey: 3, itemName: "Runecloth Bag", profession: "Tailoring", crafters: ["Cindra"] },
    { itemKey: 4, itemName: "Thorium Shells", profession: "Engineering", crafters: ["Borin"] }
  ];
  const q = query.trim().toLowerCase();
  return {
    items: q.length >= 2 ? all.filter((item) => item.itemName.toLowerCase().includes(q)) : [],
    requests: [{ id: "sample-req", item: "Runecloth Bag", quantity: 2, status: "CLAIMED", crafter: "Cindra", mine: true, createdAt: "2026-11-24T12:00:00Z" }]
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
