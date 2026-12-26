import { oneTimeProduct } from "./oneTime";

/**
 * Trash Pull's supporter pack (Kevin, 26 December 2026: "Build both"): a one-time Google Play purchase that says thank you with
 * looks and nothing else: a title, a nameplate frame and a PULL blast (game/cosmetics.ts SUPPORTER). Apart from "Remove ads".
 *
 * Google Play's answer is what makes the looks wearable; they are never written into the save, so a refund takes them back
 * and a copied save gives nothing. Nothing shows until the product is active in Play Console.
 */
export const SUPPORTER_PRODUCT = "supporter_pack";

export const supporterPack = oneTimeProduct(SUPPORTER_PRODUCT);
export const ownsSupporterPack = (): boolean => supporterPack.state().owned;
