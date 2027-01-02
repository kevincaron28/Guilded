// The game screen, loaded when the Play tab opens. Phones have Skia built in, so nothing else to load.
import type { GameScreen } from "./GameScreen";
import type { Wear } from "./looks";

/** Gets a fight's code, pictures and sounds ready while the home is idle, so the first fight opens without a freeze. */
export const warmGame = async (): Promise<void> => { (await import("./GameScreen")).warmUp(); };

/** The same for the shop's pieces, when the hero wears any. */
export const warmShop = async (wear: Wear): Promise<void> => { (await import("./GameScreen")).warmShopArt(wear); };

export const loadGame = async (): Promise<typeof GameScreen> => (await import("./GameScreen")).GameScreen;
