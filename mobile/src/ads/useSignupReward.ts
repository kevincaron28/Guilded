import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { dragonfireMemory, dragonfireTold } from "../storage";
import { playStore } from "./billing";
import { SIGNUP_PRODUCT, signupReward, tellDragonfire } from "./signupReward";

let started = false;

/** Asks Google Play about the sign-up gift: at the first screen that wants it, then each time the game comes back to the front
 * (a promo code is redeemed in the Play Store while the game waits behind it). */
export function useSignupReward() {
  useEffect(() => {
    if (started) return;
    started = true;
    void signupReward.start(playStore(SIGNUP_PRODUCT), dragonfireMemory);
    AppState.addEventListener("change", (now) => { if (now === "active") void signupReward.refresh(); });
  }, []);
  return signupReward.useState();
}

/** The hub's one-time news that the gift arrived: whether to show it, and closing it for good. */
export function useSignupNews(): [boolean, () => void] {
  const { owned } = useSignupReward();
  const [told, setTold] = useState<boolean | null>(null);
  useEffect(() => { let live = true; void dragonfireTold.read().then((yes) => { if (live) setTold(yes); }); return () => { live = false; }; }, []);
  const close = useCallback(() => { setTold(true); void dragonfireTold.save(true); }, []);
  return [tellDragonfire(owned, told), close];
}
