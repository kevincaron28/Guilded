// Arena looks and named-foe pictures, kept free of Skia so the campaign can fill them before the game screen loads
// (on the web, Skia may only be imported after CanvasKit has loaded).
/**
 * How each arena looks beyond its tiles: how dark it is outside the lights, its floor decals and the night colour. The daily
 * crypt's three are underground and dark; Trash Pull's campaign zones are mostly outdoors.
 */
export interface ArenaTheme { dark: number; decals: string[]; night: [number, number, number] }
export const ARENA_THEMES: Record<string, ArenaTheme> = {
  crypt: { dark: 0.62, decals: ["crack", "rubble", "skull", "moss", "candles"], night: [0.02, 0.02, 0.06] },
  ossuary: { dark: 0.58, decals: ["bones", "skull", "crack", "bones", "candles"], night: [0.02, 0.02, 0.06] },
  flooded: { dark: 0.64, decals: ["puddle", "moss", "rubble", "crack", "skull"], night: [0.02, 0.02, 0.06] }
};
/** Named campaign foes drawn with a monster's picture, bigger (filled by the campaign: src/campaign/content.ts LOOKS). */
export const BOSS_LOOKS: Record<string, { sprite: string; scale: number }> = {};
