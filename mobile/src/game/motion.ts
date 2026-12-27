// How a menu of the game moves: calmly (Kevin, 27 December 2026: "the zoom in and out type shake is very intense"). Every page,
// card, button and result takes its motion from here, so a new page (the shop) moves like the others.
//
//   coming in   a short fade (`appear`), or a fade with a small rise (`rise`); one after the other with a small delay
//   standing    whoever stands on a scene floats a few points, slowly (`useBreath` in gameKit.tsx); buttons stand still
//   pressed     the button gives a little (`PRESS`)
//   in a fight  its words (the count, GO!, a chest, a new power) come in with one small quick pop (`pop`), with no swing
//   never       a zoom, a spring, a bounce, or a loop that changes a size
//
// Why no springs: `ZoomIn.springify().damping(14)` was written for reanimated 3, whose springs weighed 1 with a stiffness of 100.
// Since version 4 they weigh 4 with a stiffness of 900: the same line overshot to 1.7 times the size and swung for two seconds.
// The test phones never showed it, because their animations are turned off. And what came in with a zoom now and then stayed invisible
// (2 of 106 page changes on an emulator with animations on, none of 106 with the fades). calmMenus.test.ts keeps the menus this way.
//
// A phone with animations turned off gets none of it: reanimated follows the phone's setting, and CalmMotion leaves out what comes in.
import { Platform } from "react-native";
import { Easing, FadeIn, FadeInDown, Keyframe } from "react-native-reanimated";

/** Milliseconds a thing takes to come in, points it rises, points a hero floats and milliseconds one way, size of a pressed button. */
export const COME_IN = 200, RISE = 8, FLOAT = 3, FLOAT_MS = 2200, PRESS = 0.98;

/** In a browser (the iPhone web app at guildedwow.com/webapp, and the pictures of the game) reanimated takes whatever comes in with
 * values of our own out of the page's flow, so what follows slides over it: the home's button covered the hero. There, a plain fade. */
const WEB = Platform.OS === "web";

/** Comes in with a fade, after `delay` ms. */
export const appear = (delay = 0) => FadeIn.duration(COME_IN).delay(delay);
/** Comes in with a fade and a small rise, after `delay` ms: rows and cards. */
export const rise = (delay = 0) => WEB ? appear(delay) : FadeInDown.duration(COME_IN).delay(delay).easing(Easing.out(Easing.quad)).withInitialValues({ opacity: 0, transform: [{ translateY: RISE }] });
/** The words over a fight: one quick pop from a little smaller, with a fade, and never past their size. It writes the opacity itself:
 * a `ZoomIn`, which leaves that to reanimated, now and then stayed invisible. */
export const POP_FROM = 0.75, POP_MS = 170;
export const pop = () => WEB ? FadeIn.duration(POP_MS) : new Keyframe({
  0: { opacity: 0, transform: [{ scale: POP_FROM }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.out(Easing.quad) }
}).duration(POP_MS);
