// Ties the shop's coins to the server and to Google Play (ads/packs.ts, coop/relay.ts): asks for the packs once the server can check
// them, writes what it says was bought into the wallet, and opens the wallet the first time the shop is really open. Once, in GameApp.
import { useEffect } from "react";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import type { CoopLink } from "../coop/relay";
import { packStore } from "../ads/billing";
import { DEMO_STORE } from "../ads/demoStore";
import { packsOffered, startPacks, usePacks } from "../ads/packs";
import { lockAccount } from "./seasonRun";
import { openWallet } from "./shinies";

export function useShinies(link: CoopLink, onChange: (a: Account) => void): void {
  const { prices } = usePacks(), ready = DEMO_STORE || link.shop?.ready === true, bought = link.shop?.bought;
  useEffect(() => {
    void startPacks(packStore(), { ready: () => DEMO_STORE || link.shop?.ready === true, claim: (p) => link.claimPack(p.productId, p.token) });
  }, [ready, link]);
  const offered = ready && packsOffered() && Object.keys(prices).length > 0;
  useEffect(() => {
    if (!offered && bought === undefined) return;
    void lockAccount(async () => {
      const a = await readAccount();
      const opened = (offered || !!bought) && openWallet(a), moved = !!a.shiny && bought !== undefined && a.shiny.bought !== bought;
      if (moved) a.shiny = { ...a.shiny!, bought: bought! };
      if (opened || moved) { await writeAccount(a); onChange(a); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange is the page's setState
  }, [offered, bought]);
}
