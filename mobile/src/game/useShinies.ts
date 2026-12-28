// Ties the shop's coins to the server and to Google Play (ads/packs.ts, coop/relay.ts): asks for the packs once the server can check
// them, writes what it says was bought into the wallet, and opens the wallet the first time a version with the shop runs. Once, in GameApp.
import { useEffect } from "react";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import type { CoopLink } from "../coop/relay";
import { packStore } from "../ads/billing";
import { DEMO_STORE } from "../ads/demoStore";
import { startPacks } from "../ads/packs";
import { lockAccount } from "./seasonRun";
import { openWallet } from "./shinies";
import { SALE_OPEN, SHOP_OPEN } from "./shopOpen";

export function useShinies(link: CoopLink, onChange: (a: Account) => void): void {
  const ready = DEMO_STORE || link.shop?.ready === true, bought = link.shop?.bought;
  useEffect(() => {
    void startPacks(SALE_OPEN ? packStore() : null, { ready: () => DEMO_STORE || link.shop?.ready === true, claim: (p) => link.claimPack(p.productId, p.token) });
  }, [ready, link]);
  useEffect(() => {
    if (!SHOP_OPEN && bought === undefined) return;
    void lockAccount(async () => {
      const a = await readAccount();
      const opened = (SHOP_OPEN || !!bought) && openWallet(a), moved = !!a.shiny && bought !== undefined && a.shiny.bought !== bought;
      if (moved) a.shiny = { ...a.shiny!, bought: bought! };
      if (opened || moved) { await writeAccount(a); onChange(a); }
    });
  }, [bought]);
}
