// Whether this version of the game has the shop, and whether it sells coins (Kevin, 27 December 2026: "launch the store with purchases
// on hold"). Both are part of the build, never switched on from a server: Google Play wants no hidden feature that wakes up later, so
// what its reviewers see is what players get. Turning either on is Kevin's word, one line here, and an update.
import { DEMO_HOLD, DEMO_STORE } from "../ads/demoStore";

/** The shop is on the home, its pieces can be tried and got with Shinies earned by playing. On for 1.4.0, the first update after the
 * January 7 launch (Kevin, 28 December 2026: "Plan it for then"). */
const OPEN = true;
/** Shinies can be bought in packs too (Google Play has to sell them, and the server has to check them: ads/packs.ts). Before that the packs say "Soon". */
const SALE = false;

/** The pictures of the game show both, or the shop on hold (ads/demoStore.ts). */
export const SHOP_OPEN = OPEN || DEMO_STORE, SALE_OPEN = DEMO_STORE ? !DEMO_HOLD() : SALE;
