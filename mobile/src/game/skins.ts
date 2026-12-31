// The painted hero sets outside a fight: the hub's hero, the win screen's strike pose and the pieces of the set's nameplate
// (mobile/scripts/gen-skin-art.py makes the heroes from the paintings). Dragonfire is the gift for signing up before the launch.
import type { HeroId } from "../play/engine";
import type { SkinId } from "../play/looks";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ART: Readonly<Record<SkinId, Readonly<Record<HeroId, readonly [hub: number, win: number]>>>> = {
  dragonfire: {
    warrior: [require("../../assets/game/skins/dragonfire/warrior.webp") as number, require("../../assets/game/skins/dragonfire/warrior-win.webp") as number],
    paladin: [require("../../assets/game/skins/dragonfire/paladin.webp") as number, require("../../assets/game/skins/dragonfire/paladin-win.webp") as number],
    hunter: [require("../../assets/game/skins/dragonfire/hunter.webp") as number, require("../../assets/game/skins/dragonfire/hunter-win.webp") as number],
    rogue: [require("../../assets/game/skins/dragonfire/rogue.webp") as number, require("../../assets/game/skins/dragonfire/rogue-win.webp") as number],
    priest: [require("../../assets/game/skins/dragonfire/priest.webp") as number, require("../../assets/game/skins/dragonfire/priest-win.webp") as number],
    shaman: [require("../../assets/game/skins/dragonfire/shaman.webp") as number, require("../../assets/game/skins/dragonfire/shaman-win.webp") as number],
    mage: [require("../../assets/game/skins/dragonfire/mage.webp") as number, require("../../assets/game/skins/dragonfire/mage-win.webp") as number],
    warlock: [require("../../assets/game/skins/dragonfire/warlock.webp") as number, require("../../assets/game/skins/dragonfire/warlock-win.webp") as number],
    druid: [require("../../assets/game/skins/dragonfire/druid.webp") as number, require("../../assets/game/skins/dragonfire/druid-win.webp") as number]
  }
};
/** The painted nameplates: a hero set's, or the War Banner pack's. */
export type PlateId = SkinId | "banner";
/** The colour in a painted plate's opening. */
export const PLATE_BACK: Readonly<Record<PlateId, string>> = { dragonfire: "rgba(38,8,10,0.92)", banner: "rgba(30,12,56,0.94)" };
/** A painted nameplate's pieces: the left end (mirrored for the right), a sliver of its two bars, the crest and a corner gem. */
export const FRAME_ART: Readonly<Record<PlateId, Readonly<Record<"end" | "bar" | "crest" | "gem", number>>>> = {
  dragonfire: { end: require("../../assets/game/skins/dragonfire/frame-end.webp") as number, bar: require("../../assets/game/skins/dragonfire/frame-bar.png") as number,
    crest: require("../../assets/game/skins/dragonfire/frame-crest.webp") as number, gem: require("../../assets/game/skins/dragonfire/frame-gem.webp") as number },
  banner: { end: require("../../assets/game/banner/frame-end.webp") as number, bar: require("../../assets/game/banner/frame-bar.png") as number,
    crest: require("../../assets/game/banner/frame-crest.webp") as number, gem: require("../../assets/game/banner/frame-gem.webp") as number }
};
/* eslint-enable @typescript-eslint/no-require-imports */

export const skinHero = (skin: SkinId, hero: HeroId): number => ART[skin][hero][0];
export const skinWin = (skin: SkinId, hero: HeroId): number => ART[skin][hero][1];
