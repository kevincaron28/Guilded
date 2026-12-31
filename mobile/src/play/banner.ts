// The War Banner pack in a fight (game/cosmetics.ts SUPPORTER): the PULL's banner falls behind the hero while the crowd is dragged in,
// lands as the blast goes off, cracks the ground, stands in the wind and burns away. The crown turns slowly on the hero's head and
// flares at the PULL. Looks only: same reach, same time as the usual PULL, and nothing here shakes or zooms the screen.
import { BANNER_ATLAS, CLOTH_MS, CROWN_FOOT, CROWN_SIZE, CROWN_SPOTS, FALL_MS } from "./atlas-banner";

/** How long the banner stands after it hit, and how long it takes to burn away (ms). */
export const STAND_MS = 1700, GONE_MS = 550;
const GONE = Object.keys(BANNER_ATLAS).filter((k) => k.startsWith("wb:gone")).length;
const TURNS = Object.keys(BANNER_ATLAS).filter((k) => k.startsWith("wb:crown")).length;
const HIGH = 350;
const ease = (x: number): number => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };

/** Where the banner is `ms` after it hit (before: negative). Null: no banner. */
export interface BannerAt { cloth: string | null; gone: string | null; /** Units above the ground while it falls, and the small give of the pole as it lands. */ up: number; /** 0 to 1: the white of the blow. */ white: number }
export function bannerAt(ms: number): BannerAt | null {
  if (ms < -FALL_MS || ms >= STAND_MS + GONE_MS) return null;
  if (ms >= STAND_MS) return { cloth: null, gone: `wb:gone${Math.min(GONE - 1, Math.floor(((ms - STAND_MS) / GONE_MS) * GONE))}`, up: 0, white: 0 };
  const at = ms + FALL_MS, fell = Math.min(1, at / FALL_MS);
  let i = 0;
  while (i + 1 < CLOTH_MS.length && CLOTH_MS[i + 1]! <= at) i++;
  return { cloth: `wb:cloth${i}`, gone: null, up: ms < 0 ? HIGH * (1 - fell * fell) : -2.2 * Math.exp(-ms * 0.013) * Math.sin(ms * 0.042), white: ms >= 0 && ms < 100 ? 1 - ms / 100 : 0 };
}

/** The crown's flare: 0 usually, up to 1 from the press of PULL (`since`, ms) until a while after the blow (`hit`, ms; before it: negative). */
export const crownFlare = (since: number, hit: number): number => ease(since / 250) * (1 - ease((hit - 450) / 800));
/** The picture of the turn: a quarter turn every 2.4 seconds, and two quick ones at the PULL. */
export const crownTurn = (now: number, since: number, hit: number): number =>
  (Math.floor((now / 2400) * TURNS + (since > 0 ? ease(since / 250) * TURNS : 0) + (hit > 0 ? ease(hit / 700) * TURNS : 0)) % TURNS + TURNS) % TURNS;

const spot = { x: 0, y: 0 };
/**
 * Where the crown's picture goes for a hero drawn at (x, y), `units` wide and leaning `a`: `look` is the picture's name (the hero, its
 * gear tier, "skin-<hero>" or an outfit), `frame` the step 0-3 or 4 for the strike. `body` is how wide the hero itself is in that box.
 * Null: no known head, no crown. One object, used again: read it before asking again.
 */
export function crownSpot(look: string, frame: number, left: boolean, x: number, y: number, units: number, a: number, size: number): { x: number; y: number } | null {
  const at = CROWN_SPOTS[look];
  if (!at) return null;
  const f = Math.min(4, Math.max(0, frame)) * 2, high = (size / CROWN_SIZE[0]) * CROWN_SIZE[1];
  const dx = (at[f]! / 1000 - 0.5) * units * (left ? -1 : 1) + (0.5 - CROWN_FOOT[0]) * size, dy = (at[f + 1]! / 1000 - 0.5) * units + (0.5 - CROWN_FOOT[1]) * high;
  spot.x = x + dx * Math.cos(a) - dy * Math.sin(a); spot.y = y + dx * Math.sin(a) + dy * Math.cos(a);
  return spot;
}
