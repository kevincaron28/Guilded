// The fight sheets of the painted hero sets, one small file a hero (mobile/scripts/gen-skin-art.py): only the worn one is read.
import type { HeroId } from "./engine";
import type { SkinId } from "./looks";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const SKIN_SHEETS: Readonly<Record<SkinId, Readonly<Record<HeroId, number>>>> = {
  dragonfire: {
    warrior: require("../../assets/play/skins/dragonfire-warrior.webp") as number,
    paladin: require("../../assets/play/skins/dragonfire-paladin.webp") as number,
    hunter: require("../../assets/play/skins/dragonfire-hunter.webp") as number,
    rogue: require("../../assets/play/skins/dragonfire-rogue.webp") as number,
    priest: require("../../assets/play/skins/dragonfire-priest.webp") as number,
    shaman: require("../../assets/play/skins/dragonfire-shaman.webp") as number,
    mage: require("../../assets/play/skins/dragonfire-mage.webp") as number,
    warlock: require("../../assets/play/skins/dragonfire-warlock.webp") as number,
    druid: require("../../assets/play/skins/dragonfire-druid.webp") as number
  }
};
