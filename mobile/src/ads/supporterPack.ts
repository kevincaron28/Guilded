import { oneTimeProduct } from "./oneTime";

/**
 * Trash Pull's supporter pack (Kevin, 26 December 2026: "Build both"; 31 December: the War Banner in place of the first plain set): a one-time Google Play purchase that says thank you with
 * looks and nothing else: a war banner that falls at the PULL and stands at home, a crown, a nameplate and a title (game/cosmetics.ts SUPPORTER). Apart from "Remove ads".
 *
 * Google Play's answer is what makes the looks wearable; they are never written into the save, so a refund takes them back
 * and a copied save gives nothing. Nothing shows until the product is active in Play Console.
 */
export const SUPPORTER_PRODUCT = "supporter_pack";

export const supporterPack = oneTimeProduct(SUPPORTER_PRODUCT);
export const ownsSupporterPack = (): boolean => supporterPack.state().owned;
