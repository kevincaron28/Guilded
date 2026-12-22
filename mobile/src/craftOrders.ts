// Guild > Crafting, "Orders I can make" (phone page review 5, 22 Dec 2026): open requests from guildmates for recipes one of my
// characters knows (GET /api/v1/me/craft-orders). Claiming one is the same as the addon's Orders page: the craft board post and
// the requester both hear about it.

export interface CraftOrder { id: string; item: string; quantity: number; requester: string; profession: string | null; character: string; note: string | null; materials: boolean; createdAt: string }

/** Rows the server sent, keeping only well-formed ones (an older or odd answer reads as no orders). At most 30. */
export function parseCraftOrders(body: unknown): CraftOrder[] {
  const rows = body && typeof body === "object" && Array.isArray((body as { orders?: unknown }).orders) ? (body as { orders: unknown[] }).orders : [];
  const out: CraftOrder[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.item !== "string" || typeof row.character !== "string" || !row.id || !row.item) continue;
    const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity) ? Math.max(1, Math.min(1000, Math.round(row.quantity))) : 1;
    out.push({ id: row.id, item: row.item, quantity, requester: typeof row.requester === "string" ? row.requester : "?",
      profession: typeof row.profession === "string" ? row.profession : null, character: row.character,
      note: typeof row.note === "string" && row.note.trim() ? row.note.trim() : null, materials: row.materials === true,
      createdAt: typeof row.createdAt === "string" ? row.createdAt : "" });
    if (out.length >= 30) break;
  }
  return out;
}

/** Drops a claimed order from the list at once, so the button can't be pressed twice while the list reloads. */
export function withoutOrder(orders: CraftOrder[], id: string): CraftOrder[] {
  return orders.filter((order) => order.id !== id);
}

export const sampleOrders: CraftOrder[] = [
  { id: "sample-order", item: "Major Healing Potion", quantity: 5, requester: "Thalrik", profession: "Alchemy", character: "Cindra", note: null, materials: true, createdAt: "2026-11-24T12:00:00Z" }
];
