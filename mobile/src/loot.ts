import type { ReserveView } from "./api";

// Guild > Loot (phone page review 9, 22 Dec 2026, Kevin: "All 6"): my reserves first, picking the item instead of typing it, the
// reserve list sorted by how contested each item is, and the short reserves line. Pure helpers; GuildParts.tsx and ReserveForm.tsx draw them.

/** The reserve list, most reserved first (ties: mine first, then by name). */
export function contested(items: ReserveView["items"]): ReserveView["items"] {
  return [...items].sort((a, b) => b.characters.length - a.characters.length || Number(b.mine) - Number(a.mine) || a.itemName.localeCompare(b.itemName));
}

/** "2 of 2 used": my reserves on the open list against the list's limit (or my raid team's, when the list gives none). */
export function myReserveCount(view: ReserveView): { used: number; limit: number | null } {
  const limits = view.cores.filter((core) => core.lootMode === "RESERVE").map((core) => core.reservesPerPlayer).filter((n): n is number => typeof n === "number" && n > 0);
  return { used: view.mineCount, limit: view.list?.perPlayer ?? (limits.length ? Math.max(...limits) : null) };
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Items to offer while typing: my wishlist first, then what others reserved; matching the typed words; none already mine. */
export function itemSuggestions(typed: string, wishlist: readonly string[], reserved: ReserveView["items"], mine: readonly string[], max = 6): { name: string; from: "wishlist" | "reserved" }[] {
  const word = fold(typed.trim());
  const taken = new Set(mine.map(fold));
  const seen = new Set<string>();
  const out: { name: string; from: "wishlist" | "reserved" }[] = [];
  const add = (name: string, from: "wishlist" | "reserved") => {
    const key = fold(name);
    if (seen.has(key) || taken.has(key) || (word && !key.includes(word))) return;
    seen.add(key);
    out.push({ name, from });
  };
  for (const name of wishlist) add(name, "wishlist");
  for (const row of contested(reserved)) add(row.itemName, "reserved");
  return out.slice(0, max);
}

/** The one-line reserves summary: which raid teams use soft reserves and how many each player gets. */
export function reserveSummary(cores: ReserveView["cores"]): { name: string; perPlayer: number | null }[] {
  return cores.filter((core) => core.lootMode === "RESERVE").map((core) => ({ name: core.name, perPlayer: core.reservesPerPlayer }));
}
