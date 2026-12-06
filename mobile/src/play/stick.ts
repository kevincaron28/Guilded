// The floating stick: where the finger landed and where it is now give one of the engine's 16 directions (1-16, clockwise from
// east on screen, since the screen's y grows downwards like the engine's), or 0 inside the dead zone.
import { STICK_DIRECTIONS } from "./engine";

/** Finger travel (points) before the hero moves. */
export const DEAD_ZONE = 10;
/** How far the knob follows the finger (points); further drags drag the base along, so a long swipe never feels stuck. */
export const STICK_RADIUS = 54;

export function stickOf(dx: number, dy: number, dead = DEAD_ZONE): number {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx * dx + dy * dy < dead * dead) return 0;
  const sector = (Math.PI * 2) / STICK_DIRECTIONS;
  let index = Math.round(Math.atan2(dy, dx) / sector) % STICK_DIRECTIONS;
  if (index < 0) index += STICK_DIRECTIONS;
  return index + 1;
}

export interface StickState { active: boolean; baseX: number; baseY: number; x: number; y: number }

export const idleStick = (): StickState => ({ active: false, baseX: 0, baseY: 0, x: 0, y: 0 });

export function pressStick(x: number, y: number): StickState { return { active: true, baseX: x, baseY: y, x, y }; }

/** The finger moved: the base trails the finger once it is further than STICK_RADIUS away. */
export function moveStick(state: StickState, x: number, y: number): StickState {
  if (!state.active) return state;
  let { baseX, baseY } = state;
  const dx = x - baseX, dy = y - baseY, d = Math.hypot(dx, dy);
  if (d > STICK_RADIUS) { baseX = x - (dx / d) * STICK_RADIUS; baseY = y - (dy / d) * STICK_RADIUS; }
  return { active: true, baseX, baseY, x, y };
}

export const directionOf = (state: StickState): number => (state.active ? stickOf(state.x - state.baseX, state.y - state.baseY) : 0);
