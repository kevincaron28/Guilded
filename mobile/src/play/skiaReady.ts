// The game screen, loaded when the Play tab opens. Phones have Skia built in, so nothing else to load.
import type { GameScreen } from "./GameScreen";

export const loadGame = async (): Promise<typeof GameScreen> => (await import("./GameScreen")).GameScreen;
