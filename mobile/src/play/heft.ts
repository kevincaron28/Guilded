// How heavy each hero's main spell feels: its own swing, sound and push, so a warrior feels heavier than a mage. Drawing and sound
// only: nothing here touches a rule, a number or the clock the engine runs on.
import type { HeroId } from "./engine";
import type { Rgba } from "./fx";

export interface Heft {
  /** How far a struck monster is thrown back, and how far the camera is nudged along the blow (world units; a boss barely moves). */
  push: number; kick: number;
  /** The hero's strike: how long the pose holds (ms), the step toward the blow (minus: thrown back by the shot), the lean, the rise. */
  pose: number; lunge: number; lean: number; rise: number;
  /** The mark the spell leaves: a wide cut, crossing cuts, claws, a flash at the hand, a ring of light, a ring that closes in. */
  mark: "cut" | "cross" | "claws" | "flash" | "ring" | "curse"; color: Rgba; edge: Rgba; size: number;
  /** Blows on this many monsters at once hold time for a blink (one-minute fights only; 0: never). */
  stop: number;
}
/** The slow, wide blows turn their hero toward them; a quick one would only make it flicker left and right. */
export const facesBlow = (h: Heft): boolean => h.push >= 9;

export const HEFT: Record<HeroId, Heft> = {
  // the heavy ones: slow, wide, everything in front thrown back
  warrior: { push: 11, kick: 7, pose: 260, lunge: 13, lean: 0.34, rise: 0, mark: "cut", color: [1, 0.72, 0.42, 1], edge: [1, 0.95, 0.85, 1], size: 190, stop: 4 },
  paladin: { push: 8, kick: 4, pose: 230, lunge: 4, lean: 0.18, rise: 6, mark: "ring", color: [1, 0.82, 0.35, 1], edge: [1, 0.97, 0.8, 1], size: 150, stop: 0 },
  druid: { push: 7, kick: 4, pose: 200, lunge: 9, lean: 0.24, rise: 0, mark: "claws", color: [0.55, 1, 0.35, 1], edge: [1, 0.8, 0.4, 1], size: 96, stop: 0 },
  // a shot with a kick to it: the bow throws the hunter back
  hunter: { push: 9, kick: 5, pose: 220, lunge: -7, lean: -0.12, rise: 0, mark: "flash", color: [0.75, 1, 0.45, 1], edge: [1, 1, 0.85, 1], size: 60, stop: 0 },
  shaman: { push: 6, kick: 3, pose: 210, lunge: 3, lean: 0.12, rise: 4, mark: "flash", color: [0.4, 0.7, 1, 1], edge: [0.9, 0.97, 1, 1], size: 74, stop: 0 },
  // the light ones: quick, close to the hand, hardly a push
  rogue: { push: 3, kick: 0, pose: 120, lunge: 7, lean: 0.2, rise: 0, mark: "cross", color: [0.8, 0.55, 1, 1], edge: [1, 0.95, 1, 1], size: 64, stop: 0 },
  mage: { push: 4, kick: 1.5, pose: 190, lunge: -3, lean: -0.06, rise: 3, mark: "flash", color: [1, 0.55, 0.2, 1], edge: [1, 0.92, 0.6, 1], size: 54, stop: 0 },
  warlock: { push: 2, kick: 0, pose: 230, lunge: 0, lean: -0.08, rise: 4, mark: "curse", color: [0.5, 1, 0.3, 1], edge: [0.6, 0.35, 1, 1], size: 120, stop: 0 },
  priest: { push: 2, kick: 0, pose: 220, lunge: 0, lean: 0, rise: 6, mark: "ring", color: [0.75, 0.9, 1, 1], edge: [1, 1, 0.92, 1], size: 120, stop: 0 }
};
/** How long a spell's mark stays (ms). */
export const MARK_MS = 220;
/** The cue of a hero's main spell (sound.ts). */
export const castCue = (hero: HeroId): string => `cast_${hero}`;
