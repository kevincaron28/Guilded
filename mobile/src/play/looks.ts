// Arena looks and named-foe pictures, kept free of Skia so the campaign can fill them before the game screen loads
// (on the web, Skia may only be imported after CanvasKit has loaded).
/**
 * How each arena looks beyond its tiles: how dark it is outside the lights, its floor decals and the night colour. The daily
 * crypt's three are underground and dark; Trash Pull's campaign zones are mostly outdoors.
 */
export interface ArenaTheme { dark: number; decals: string[]; night: [number, number, number];
  /** Whose pillars and graves stand here when the arena has none of its own (1.3's Frost Crypt borrows Frosthollow's). */
  props?: string }
export const ARENA_THEMES: Record<string, ArenaTheme> = {
  crypt: { dark: 0.62, decals: ["crack", "rubble", "skull", "moss", "candles"], night: [0.02, 0.02, 0.06] },
  ossuary: { dark: 0.58, decals: ["bones", "skull", "crack", "bones", "candles"], night: [0.02, 0.02, 0.06] },
  flooded: { dark: 0.64, decals: ["puddle", "moss", "rubble", "crack", "skull"], night: [0.02, 0.02, 0.06] }
};
/** Named campaign foes drawn with a monster's picture, bigger (filled by the campaign: src/campaign/content.ts LOOKS). */
export const BOSS_LOOKS: Record<string, { sprite: string; scale: number }> = {};

/** The painted hero sets: a look with its own picture of all nine heroes (game/skins.ts, play/skin-sheets.ts), not a colour over the usual one. */
export type SkinId = "dragonfire";
/** Their fight sheets (mobile/scripts/gen-skin-art.py): five cells a row, four steps and the strike; facing right, then left. */
export const SKIN_CELL = 140, SKIN_PITCH = 142, SKIN_PX = 2.5;

/**
 * The player's own hero look in a campaign run (Kevin, 10 Dec 2026: gear that shows on the character): a gear tier picks a
 * painted variant (hero:<id>_t<tier>:<side><frame>) when the sheet has it, and the weapon's quality colours a soft glow.
 * Set by the campaign before a stage starts; 0 and -1 mean the plain look (daily crypt, co-op partners).
 */
/** What a hero wears from the shop (game/shop.ts): an outfit, wings, a companion and a boss finisher, by their sprites' names. */
export interface Wear { set?: string; back?: string; pet?: string; finish?: string }
export const HERO_LOOK: { tier: number; weapon: number; tint?: [number, number, number, number] | null; pull?: "star" | null; skin?: SkinId | null; wear?: ((hero: string) => Wear) | null } = { tier: 0, weapon: -1, tint: null, pull: null, skin: null, wear: null };
// `wear` answers what a hero wears from the shop (game/shop.ts), for the hero in the fight (a partner's comes with their seat: play/session.ts Partner).
// 1.3 (game/cosmetics.ts LOOKS): `tint` is the season's hero look, a colour wash (red, green, blue, strength) over the hero.
// `skin` is a painted set, drawn instead of the gear tier's picture and never together with a tint.
// `pull` is the PULL blast worn (cosmetics.ts PULLS): null is the usual gold one, "star" the supporter pack's violet starburst.
