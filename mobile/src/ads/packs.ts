import { useSyncExternalStore } from "react";
import type { BuyResult } from "./oneTime";

/**
 * Shinies in packs, the only thing the shop sells for money (game/shinies.ts). A pack is a consumable Google Play product: Google
 * forgets it once it is used up, so the game's own server is the record. The phone hands each purchase to the server, which asks
 * Google whether it is real, adds the coins once, and only then uses it up (src/services/trash-pull-packs.ts). A purchase the
 * server never heard of (no signal, a crash) stays with Google and is handed over at the next start.
 *
 * Nothing is offered until all three are ready: this version sells packs (game/shopOpen.ts), Google Play has them, and the server says
 * it can check them. Before that the shop's packs say "Soon", and everything in it can be earned. This file is pure, so the tests can drive it; the store side is billing.android.ts.
 */
export const PACKS: readonly { id: string; n: number; /** How much of it is extra, beside the plain rate. */ extra: number }[] = [
  { id: "shinies_200", n: 200, extra: 0 }, { id: "shinies_400", n: 400, extra: 0 }, { id: "shinies_1100", n: 1100, extra: 100 }, { id: "shinies_2400", n: 2400, extra: 400 }
];
/** The pack every other price is reckoned from: the plain rate, with nothing extra in it. */
export const PLAIN_PACK = PACKS[1]!;

export interface PackPurchase { productId: string; token: string }
export interface PackStore {
  /** Each pack Google Play sells here, and its price as Google writes it. */
  prices(): Promise<Record<string, string>>;
  buy(id: string): Promise<{ result: BuyResult; token?: string }>;
  /** Paid for and not used up yet. */
  waiting(): Promise<PackPurchase[]>;
  /** The server has it: the phone's own Google Play may forget it too, so the same pack can be bought again at once. */
  used(p: PackPurchase): Promise<void>;
}
/** The game's server: whether it can check purchases, and handing one over (true: counted, now or before). */
export interface PackServer { ready(): boolean; claim(p: PackPurchase): Promise<boolean> }

export interface PacksState { prices: Record<string, string>; busy: boolean; note: "none" | "thanks" | "pending" | "failed" | "later" }
const INITIAL: PacksState = { prices: {}, busy: false, note: "none" };
let state = INITIAL, store: PackStore | null = null, server: PackServer | null = null;
const listeners = new Set<() => void>();
const update = (patch: Partial<PacksState>): void => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const read = () => state;

export const packs = read;
export const usePacks = (): PacksState => useSyncExternalStore(subscribe, read, read);
/** Packs can be bought right now. */
export const packsOffered = (): boolean => !!server?.ready() && Object.keys(state.prices).length > 0;

/** Once a launch, and again when the server's answer changes: the prices, then anything paid for that the server never heard of. */
export async function startPacks(from: PackStore | null, to: PackServer): Promise<void> {
  store = from; server = to;
  if (!store || !to.ready()) return update({});
  try { update({ prices: await store.prices() }); } catch { /* no offer to show */ }
  await settle();
}
/** Hands over what is waiting. True when nothing is left waiting. */
async function settle(): Promise<boolean> {
  if (!store || !server?.ready()) return false;
  let all = true;
  try { for (const p of await store.waiting()) if (!await handOver(p)) all = false; } catch { all = false; }
  return all;
}
async function handOver(p: PackPurchase): Promise<boolean> {
  if (!await server!.claim(p).catch(() => false)) return false;
  await store!.used(p).catch(() => undefined);
  return true;
}
export async function buyPack(id: string): Promise<void> {
  if (!store || !packsOffered() || state.busy || !state.prices[id]) return;
  update({ busy: true, note: "none" });
  // one that is still waiting would make Google refuse the next: hand it over first
  await settle();
  const got = await store.buy(id).catch((): { result: BuyResult; token?: string } => ({ result: "failed" }));
  if (got.result !== "done") return update({ busy: false, note: got.result === "pending" ? "pending" : got.result === "cancelled" ? "none" : "failed" });
  const done = got.token ? await handOver({ productId: id, token: got.token }) : await settle();
  update({ busy: false, note: done ? "thanks" : "later" });
}
export function resetPacksForTest(): void { state = INITIAL; store = null; server = null; listeners.clear(); }
