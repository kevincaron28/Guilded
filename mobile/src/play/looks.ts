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
/** What a hero wears from the shop (game/shop.ts): an outfit, wings, a companion, a boss finisher, a trail and a PULL, by the piece's id. */
export interface Wear { set?: string; back?: string; pet?: string; finish?: string; trail?: string; pull?: string; /** The War Banner pack's crown (game/cosmetics.ts CROWNS), not a shop piece. */ crown?: string }
type Rgb = readonly [number, number, number];
/** The shop's trails: the small things a walking hero leaves (atlas-shop.ts shop:bit:<name>) and their light. `steps`: left and right,
 * pointing the way walked; `turns`: each lies its own way. The shop's pictures of them: mobile/scripts/shop_bits.py. */
export interface TrailLook { bits: readonly string[]; light: Rgb; steps?: boolean; turns?: boolean }
const LEAVES = ["leaf0", "leaf1", "leaf2", "leaf3"];
export const TRAIL_LOOKS: Readonly<Record<string, TrailLook>> = {
  trail_leaves: { bits: LEAVES, light: [1, 0.59, 0.16], turns: true },
  trail_snow: { bits: ["flake"], light: [0.55, 0.78, 1], turns: true },
  trail_candles: { bits: ["flame"], light: [0.51, 0.75, 1] },
  trail_moths: { bits: ["moth"], light: [0.8, 0.7, 1] },
  trail_paws: { bits: ["paw"], light: [0.43, 0.94, 0.86], steps: true },
  trail_feathers: { bits: ["feather"], light: [0.47, 0.55, 0.9], turns: true },
  trail_bubbles: { bits: ["bubble"], light: [0.51, 0.9, 0.47] },
  trail_song: { bits: ["note"], light: [1, 0.84, 0.43] }
};
/** How a companion gets about (the raccoon trots). `high`: how far off the ground it flies, `perches`: only on the move; `flaps`: its
 * two pictures are its wings up and down; `leaps`: it goes in jumps this high. */
export const PET_MOVES: Readonly<Record<string, { high?: number; perches?: boolean; flaps?: boolean; leaps?: number }>> = {
  little_toad: { leaps: 9 }, errand_crow: { high: 15, perches: true }, owl_chick: { high: 12, perches: true }, lantern_moth: { high: 17, flaps: true }
};
/** How a finisher takes the fallen boss: up out of the ground like the hand of bone, down from above, or away into the sky. */
export const FINISH_MOVES: Readonly<Record<string, "falls" | "gulps" | "lifts">> = { bell_toll: "falls", toad_gulp: "gulps", crow_murder: "lifts" };
/** The shop's PULL effects, in place of the gold one: the blast's big sign (atlas-shop.ts shop:sign:<name>, scripts/shop_sigils.py), how far
 * it turns on its way out (radians), what it throws and its colour. Same reach, same time. */
export interface PullLook { sign: string; turn?: number; bits: readonly string[]; color: Rgb }
export const PULL_LOOKS: Readonly<Record<string, PullLook>> = {
  pull_leaf_storm: { sign: "leaf_storm", turn: 2.4, bits: LEAVES, color: [1, 0.55, 0.16] },
  pull_blizzard: { sign: "blizzard", turn: 0.5, bits: ["flake"], color: [0.62, 0.88, 1] },
  pull_moth_moon: { sign: "moth_moon", bits: ["moth"], color: [0.66, 0.42, 1] },
  pull_plague_toll: { sign: "plague_toll", bits: ["orb", "bubble"], color: [0.63, 1, 0.24] },
  pull_vigil: { sign: "vigil", turn: 0.8, bits: ["flame"], color: [0.26, 0.48, 1] },
  pull_cherry_gust: { sign: "cherry_gust", turn: 1.3, bits: ["petal"], color: [1, 0.42, 0.68] }
};
export const HERO_LOOK: { tier: number; weapon: number; tint?: [number, number, number, number] | null; pull?: "banner" | null; skin?: SkinId | null; wear?: ((hero: string) => Wear) | null } = { tier: 0, weapon: -1, tint: null, pull: null, skin: null, wear: null };
// `wear` answers what a hero wears from the shop (game/shop.ts), for the hero in the fight (a partner's comes with their seat: play/session.ts Partner).
// 1.3 (game/cosmetics.ts LOOKS): `tint` is the season's hero look, a colour wash (red, green, blue, strength) over the hero.
// `skin` is a painted set, drawn instead of the gear tier's picture and never together with a tint.
// `pull` is the PULL blast worn (cosmetics.ts PULLS): null is the usual gold one, "banner" the War Banner pack's (play/banner.ts).
/** The PULL my hero's shop piece gives it (null: the usual gold, or the War Banner's). */
export const pullLookOf = (hero: string): PullLook | null => PULL_LOOKS[HERO_LOOK.wear?.(hero).pull ?? ""] ?? null;
