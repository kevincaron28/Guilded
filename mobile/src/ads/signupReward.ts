import { oneTimeProduct } from "./oneTime";

/**
 * The gift for signing up on Google Play before the launch (Kevin, 26 December 2026): the Vanguard set, looks and nothing else:
 * a title, a nameplate frame and a hero look (game/cosmetics.ts VANGUARD). Google Play delivers it by itself, as a free
 * one-time product owned by the Google account that signed up; the game never offers it for sale and never shows its price.
 *
 * As with the supporter pack, Google Play's answer is what makes it wearable and nothing of it is written into the save. A gift
 * may carry no order number (Google's rule for sign-up rewards and promo codes): only the product and its state are read.
 */
export const SIGNUP_PRODUCT = "vanguard_set";

export const signupReward = oneTimeProduct(SIGNUP_PRODUCT);
export const ownsVanguard = (): boolean => signupReward.state().owned;

/** Whether the hub still has to say that the gift arrived (Google asks for it within a day of the delivery). */
export const tellVanguard = (owned: boolean, told: boolean | null): boolean => owned && told === false;
