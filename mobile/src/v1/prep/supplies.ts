// The next raid's flasks and food: parsing of GET /api/v1/me/raid-supplies and its texts. Pure, no React.
import type { Lang } from "../../i18n";

export interface SupplyRow { id: number; kind: "flask" | "food"; name: string; need: number; left: number; offered: number; bank: number | null; price: number; last: number; crafters: string[]; mine: number; others: { name: string; quantity: number }[] }
export interface Supplies { id: string; title: string; at: string; raiders: number; items: SupplyRow[]; cost: number | null }

const record = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;

/** null: no raid planned, or the officers turned the list off. Malformed items are dropped. */
export function parseSupplies(body: unknown): Supplies | null {
  const raid = record(record(body)?.raid);
  if (!raid || typeof raid.id !== "string" || !Array.isArray(raid.items)) return null;
  const items = raid.items.flatMap((value): SupplyRow[] => {
    const row = record(value);
    if (!row || !count(row.id) || typeof row.name !== "string" || (row.kind !== "flask" && row.kind !== "food")) return [];
    const others = (Array.isArray(row.others) ? row.others : []).flatMap((other) => { const o = record(other); return o && typeof o.name === "string" && count(o.quantity) ? [{ name: o.name.slice(0, 40), quantity: count(o.quantity) }] : []; });
    return [{ id: count(row.id), kind: row.kind, name: row.name.slice(0, 80), need: count(row.need), left: count(row.left), offered: count(row.offered), bank: typeof row.bank === "number" ? count(row.bank) : null,
      price: count(row.price), last: count(row.last), crafters: Array.isArray(row.crafters) ? row.crafters.filter((name): name is string => typeof name === "string").slice(0, 5) : [], mine: count(row.mine), others }];
  });
  if (!items.length) return null;
  const cost = record(body)?.cost;
  return { id: raid.id, title: typeof raid.title === "string" ? raid.title.slice(0, 120) : "", at: typeof raid.at === "string" ? raid.at : "", raiders: count(raid.raiders), items, cost: typeof cost === "number" ? count(cost) : null };
}

/** Copper as "12g 50s" (silver under 100 gold, copper only under a silver). */
export function goldText(copper: number): string {
  const gold = Math.floor(copper / 10_000), silver = Math.floor((copper % 10_000) / 100);
  if (gold >= 100) return `${gold}g`;
  if (gold > 0) return silver ? `${gold}g ${silver}s` : `${gold}g`;
  return silver ? `${silver}s` : `${copper}c`;
}

/** "3 of 10 brought · bank 4 · 2g 50s each · can craft: Borin" */
export function supplyFacts(row: SupplyRow, lang: Lang): string {
  const fr = lang === "fr";
  const facts = [fr ? `${row.offered} sur ${row.need} promis` : `${row.offered} of ${row.need} promised`];
  if (row.bank) facts.push(fr ? `banque ${row.bank}` : `bank ${row.bank}`);
  facts.push(row.price ? `${goldText(row.price)} ${fr ? "pièce" : "each"}` : row.last ? (fr ? `aucun en vente, vu à ${goldText(row.last)}` : `none listed, last ${goldText(row.last)}`) : fr ? "pas de prix" : "no price");
  if (row.crafters.length) facts.push(`${fr ? "peut le faire :" : "can craft:"} ${row.crafters.join(", ")}`);
  return facts.join(" · ");
}

/** "You ×5, Borin ×3", empty when nobody brings it. */
export function supplyPeople(row: SupplyRow, lang: Lang): string {
  return [...(row.mine ? [{ name: lang === "fr" ? "Toi" : "You", quantity: row.mine }] : []), ...row.others].map((one) => `${one.name} ×${one.quantity}`).join(", ");
}

/** The offer one tap makes: a raider's own share, or what is still to find when that is less; what was offered already is kept. */
export function nextOffer(row: SupplyRow): number {
  return Math.min(200, row.mine + Math.max(1, Math.min(row.kind === "flask" ? 1 : 5, row.left || 1)));
}

export const SAMPLE_SUPPLIES: unknown = { cost: 184_0000, raid: { id: "sample", title: "Barrow Deeps", at: "", raiders: 10, items: [
  { id: 13510, kind: "flask", name: "Flask of the Titans", need: 2, left: 1, offered: 1, bank: 0, price: 62_0000, last: 62_0000, crafters: ["Borin"], mine: 0, others: [{ name: "Aelira", quantity: 1 }] },
  { id: 13931, kind: "food", name: "Nightfin Soup", need: 20, left: 15, offered: 5, bank: 10, price: 4000, last: 4000, crafters: [], mine: 5, others: [] }
] } };
