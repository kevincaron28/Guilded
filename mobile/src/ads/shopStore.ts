import { BUNDLE, PAID } from "../game/shop";
import { oneTimeProduct, type OneTimeProduct } from "./oneTime";

/**
 * The shop's Google Play purchases (game/shop.ts): one one-time product a piece, and one for the whole collection, which counts as
 * every piece of it. As with "Remove ads", Google Play is the record and nothing shows until a product is active in Play Console.
 */
export const PRODUCTS: ReadonlyMap<string, OneTimeProduct> = new Map([...PAID.map((i) => i.product!), BUNDLE.product].map((id) => [id, oneTimeProduct(id)] as const));
export const shopProduct = (product: string): OneTimeProduct => PRODUCTS.get(product)!;

export const ownsBundle = (): boolean => shopProduct(BUNDLE.product).state().owned;
export const ownsPaid = (itemId: string): boolean => {
  const item = PAID.find((i) => i.id === itemId);
  return !!item && (ownsBundle() || shopProduct(item.product!).state().owned);
};
/** Something is for sale or already owned: before that, the game shows no shop at all. */
export const shopOpen = (): boolean => [...PRODUCTS.values()].some((p) => p.state().owned || p.state().price !== null);
