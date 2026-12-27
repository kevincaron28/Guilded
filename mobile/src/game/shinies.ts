// Shinies (Brillants), the shop's money (Kevin, 27 December 2026: "a second currency that is also obtainable from dailies or other
// ways"): bottle caps the raccoon trades in. They buy looks and nothing else, and they never turn into embers or back. A player earns
// them by playing, or buys them in packs (ads/packs.ts). They never expire. The wallet is in the account, so it follows the cloud save;
// it is made the day the shop first opens on this account, and nothing is earned before that (openWallet).
import type { Account } from "../campaign/account";

export interface Wallet {
  /** Everything earned by playing. */
  earned: number;
  /** Everything bought, as the game's server last said (a refund lowers it, below what was spent if need be). */
  bought: number;
  /** The pieces got with them, and what each cost that day. */
  got: Record<string, number>;
  /** The zone bosses already paid for. */
  zones: string[];
}
type Holder = { shiny?: Wallet };

/** What play pays. One table: measured with scripts/trash-pull-day-sim.ts (about three weeks of short evenings to a free outfit). */
export const SHINY_PAY = { bounty: 4, allBounties: 3, weekly: 25, calendarWeek: 20, zone: 25 } as const;

export const newWallet = (): Wallet => ({ earned: 0, bought: 0, got: {}, zones: [] });
export function openWallet(a: Holder): boolean { if (a.shiny) return false; a.shiny = newWallet(); return true; }
/** What is left to spend. Below zero after a refund of coins already spent: playing fills it up again, and the pieces stay. */
export const shinies = (a: Holder | null | undefined): number => {
  const w = a?.shiny;
  return w ? w.earned + w.bought - Object.values(w.got).reduce((n, x) => n + x, 0) : 0;
};
/** Pays what play earned; nothing while the shop has never opened. Returns what was paid. */
export function earnShinies(a: Holder, n: number): number {
  if (!a.shiny || n <= 0) return 0;
  a.shiny = { ...a.shiny, earned: a.shiny.earned + n };
  return n;
}
/** What a finished run pays: the day's bounties, and a zone's boss the first time it falls. */
export function runShinies(a: Account, run: { bounties: number; all: boolean; zoneBoss: string | null }): number {
  if (!a.shiny) return 0;
  const first = !!run.zoneBoss && !a.shiny.zones.includes(run.zoneBoss);
  if (first) a.shiny = { ...a.shiny, zones: [...a.shiny.zones, run.zoneBoss!] };
  return earnShinies(a, run.bounties * SHINY_PAY.bounty + (run.all ? SHINY_PAY.allBounties : 0) + (first ? SHINY_PAY.zone : 0));
}
export const gotPiece = (a: Holder | null | undefined, id: string): boolean => a?.shiny?.got[id] !== undefined;
/** Takes the price and keeps the piece. False when it is there already or the coins are short. */
export function spendShinies(a: Holder, id: string, price: number): boolean {
  if (!a.shiny || gotPiece(a, id) || price <= 0 || shinies(a) < price) return false;
  a.shiny = { ...a.shiny, got: { ...a.shiny.got, [id]: price } };
  return true;
}

export function parseWallet(raw: unknown): Wallet | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  const id = (k: unknown): k is string => typeof k === "string" && /^[a-z_0-9-]{1,24}$/.test(k);
  return {
    earned: num(r["earned"]), bought: num(r["bought"]),
    got: Object.fromEntries(Object.entries(r["got"] && typeof r["got"] === "object" ? r["got"] as Record<string, unknown> : {}).filter(([k, v]) => id(k) && typeof v === "number").map(([k, v]) => [k, num(v)])),
    zones: Array.isArray(r["zones"]) ? [...new Set(r["zones"].filter(id))] : []
  };
}

/**
 * What a price in Shinies is worth in the player's own money, written the way Google Play writes the pack it is reckoned from:
 * "CA$3.99" for 400 gives "CA$1.00" for 100. Null when the price has no number in it.
 */
export function worth(packPrice: string, packSize: number, n: number): string | null {
  const found = /\d(?:[\d.,\u00a0\u202f\u2009' ]*\d)?/.exec(packPrice);
  if (!found) return null;
  const text = found[0], cents = /[.,](\d{2})$/.exec(text), value = Number((cents ? text.slice(0, -3) : text).replace(/\D/g, "")) + (cents ? Number(cents[1]) / 100 : 0);
  const now = (value * n) / packSize, [whole, part] = (cents ? now.toFixed(2) : String(Math.round(now))).split(".") as [string, string?];
  const gap = /\d([.,\u00a0\u202f\u2009' ])\d{3}/.exec(cents ? text.slice(0, -3) : text)?.[1] ?? "";
  return packPrice.replace(text, whole.replace(/\B(?=(\d{3})+$)/g, gap) + (part ? text.at(-3)! + part : ""));
}
