// The events' pictures (game/events.ts FestivalDef.art): the game's own painted banners.
import type { FestivalDef } from "./events";
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const EVENT_ART: Record<FestivalDef["art"], number> = {
  victory: require("../../assets/play/banners/page-victory.jpg"),
  defeat: require("../../assets/play/banners/page-defeat.jpg"),
  frost: require("../../assets/play/banners/frosthollow.jpg"),
  fen: require("../../assets/play/banners/mirefen.jpg"),
  armory: require("../../assets/play/banners/page-armory.jpg")
};
/* eslint-enable @typescript-eslint/no-require-imports */
