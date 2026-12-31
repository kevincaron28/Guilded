// The hero on the win screen, one picture for each gear tier (0: starting gear): the painted strike pose, made from
// mobile/assets/play/painted/hero-<class>[-t<tier>]-atk.png. A painted victory pose replaces its file under assets/game/win.
import type { HeroId } from "../play/engine";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const WIN: Record<HeroId, [number, number, number, number]> = {
  warrior: [require("../../assets/game/win/warrior.webp"), require("../../assets/game/win/warrior-t1.webp"), require("../../assets/game/win/warrior-t2.webp"), require("../../assets/game/win/warrior-t3.webp")],
  paladin: [require("../../assets/game/win/paladin.webp"), require("../../assets/game/win/paladin-t1.webp"), require("../../assets/game/win/paladin-t2.webp"), require("../../assets/game/win/paladin-t3.webp")],
  hunter: [require("../../assets/game/win/hunter.webp"), require("../../assets/game/win/hunter-t1.webp"), require("../../assets/game/win/hunter-t2.webp"), require("../../assets/game/win/hunter-t3.webp")],
  rogue: [require("../../assets/game/win/rogue.webp"), require("../../assets/game/win/rogue-t1.webp"), require("../../assets/game/win/rogue-t2.webp"), require("../../assets/game/win/rogue-t3.webp")],
  priest: [require("../../assets/game/win/priest.webp"), require("../../assets/game/win/priest-t1.webp"), require("../../assets/game/win/priest-t2.webp"), require("../../assets/game/win/priest-t3.webp")],
  shaman: [require("../../assets/game/win/shaman.webp"), require("../../assets/game/win/shaman-t1.webp"), require("../../assets/game/win/shaman-t2.webp"), require("../../assets/game/win/shaman-t3.webp")],
  mage: [require("../../assets/game/win/mage.webp"), require("../../assets/game/win/mage-t1.webp"), require("../../assets/game/win/mage-t2.webp"), require("../../assets/game/win/mage-t3.webp")],
  warlock: [require("../../assets/game/win/warlock.webp"), require("../../assets/game/win/warlock-t1.webp"), require("../../assets/game/win/warlock-t2.webp"), require("../../assets/game/win/warlock-t3.webp")],
  druid: [require("../../assets/game/win/druid.webp"), require("../../assets/game/win/druid-t1.webp"), require("../../assets/game/win/druid-t2.webp"), require("../../assets/game/win/druid-t3.webp")]
};
/** The night that rises over the scene behind the win screen's words: clear at the top, dark at the foot. */
export const WIN_NIGHT = require("../../assets/game/win/night.png") as number;
/** Behind a lost fight's words: the painted ruin of banners/page-defeat.jpg, sharper and running down into the night. */
export const DEFEAT_SCENE = require("../../assets/game/win/defeat.webp") as number;
/* eslint-enable @typescript-eslint/no-require-imports */

export const winArt = (hero: HeroId, tier: number): number => WIN[hero][Math.max(0, Math.min(3, Math.floor(tier)))]!;
