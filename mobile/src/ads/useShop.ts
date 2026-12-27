import { useEffect, useSyncExternalStore } from "react";
import { shopMemory } from "../storage";
import { playStore } from "./billing";
import { PRODUCTS } from "./shopStore";

let version = 0, started = false;
const listeners = new Set<() => void>();
for (const p of PRODUCTS.values()) p.subscribe(() => { version++; listeners.forEach((fn) => fn()); });
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const read = () => version;

/** Re-renders when a price or an answer of the shop comes in (shopStore.ts). The first screen that asks starts it: what the phone remembers, then Google Play. */
export function useShop(): void {
  useEffect(() => {
    if (started) return;
    started = true;
    // one at a time: each asks Google Play over the same connection
    void (async () => { for (const [id, p] of PRODUCTS) await p.start(playStore(id), shopMemory(id)); })();
  }, []);
  useSyncExternalStore(subscribe, read, read);
}
