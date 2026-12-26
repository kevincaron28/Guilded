import { useEffect } from "react";
import { supporterMemory } from "../storage";
import { playStore } from "./billing";
import { SUPPORTER_PRODUCT, supporterPack } from "./supporterPack";

let started = false;

/** The supporter pack's state for a screen, re-rendering on change. The first screen that asks starts it: the answer saved on the phone, then Google Play's. */
export function useSupporterPack() {
  useEffect(() => {
    if (started) return;
    started = true;
    void supporterPack.start(playStore(SUPPORTER_PRODUCT), supporterMemory);
  }, []);
  return supporterPack.useState();
}
