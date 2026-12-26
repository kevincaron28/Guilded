// The tall backdrops of the dated events and of the game's pages, and the headliners cut out to stand on them (mobile/scripts/gen-event-art.py).
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const SCENES: Record<string, number> = {
  "great-pull-2027": require("../../assets/game/home/event-great-pull-2027.webp"),
  "horde-weeks-2027": require("../../assets/game/home/event-horde-weeks-2027.webp"),
  "ember-night-2027": require("../../assets/game/home/event-ember-night-2027.webp"),
  "frostfall-2027": require("../../assets/game/home/event-frostfall-2027.webp"),
  "frostcrypt-2027": require("../../assets/game/home/event-frostcrypt-2027.webp")
};
export const PAGE_SCENE = {
  hall: require("../../assets/game/home/page-hall.webp") as number, friends: require("../../assets/game/home/page-friends.webp") as number,
  coop: require("../../assets/game/home/page-coop.webp") as number, armory: require("../../assets/game/home/page-armory.webp") as number,
  endless: require("../../assets/game/home/page-endless.webp") as number, world: require("../../assets/game/home/page-world.webp") as number,
  settings: require("../../assets/game/home/page-settings.webp") as number
};
/** The seasons (game/season.ts), by the zone each one is set in. */
const SEASON_SCENES: Record<string, number> = {
  frosthollow: require("../../assets/game/home/season-frost.webp"), cinderdeep: require("../../assets/game/home/season-embers.webp")
};
export const seasonScene = (zone: string | undefined): number => SEASON_SCENES[zone ?? ""] ?? SEASON_SCENES["frosthollow"]!;
/** One hall per arena of the daily crypt. */
export const CRYPT_SCENE: Record<string, number> = {
  crypt: require("../../assets/game/home/crypt-crypt.webp"), ossuary: require("../../assets/game/home/crypt-ossuary.webp"), flooded: require("../../assets/game/home/crypt-flooded.webp")
};
export const HEADLINER_ART: Record<string, number> = {
  old_bristleback: require("../../assets/game/bosses/old_bristleback.webp"),
  foreman_grisk: require("../../assets/game/bosses/foreman_grisk.webp"),
  harvest_reaper: require("../../assets/game/bosses/harvest_reaper.webp"),
  captain_saltbeard: require("../../assets/game/bosses/captain_saltbeard.webp"),
  mother_ysolde: require("../../assets/game/bosses/mother_ysolde.webp"),
  countess_vael: require("../../assets/game/bosses/countess_vael.webp"),
  drowned_warden: require("../../assets/game/bosses/drowned_warden.webp"),
  old_grimjaw: require("../../assets/game/bosses/old_grimjaw.webp"),
  queen_sekhra: require("../../assets/game/bosses/queen_sekhra.webp"),
  the_sand_king: require("../../assets/game/bosses/the_sand_king.webp"),
  hrimgar: require("../../assets/game/bosses/hrimgar.webp"),
  ilsabet: require("../../assets/game/bosses/ilsabet.webp"),
  ember_abbot: require("../../assets/game/bosses/ember_abbot.webp"),
  forgemaster_kragg: require("../../assets/game/bosses/forgemaster_kragg.webp"),
  stitched_colossus: require("../../assets/game/bosses/stitched_colossus.webp"),
  archlich_morvane: require("../../assets/game/bosses/archlich_morvane.webp")
};
/* eslint-enable @typescript-eslint/no-require-imports */
export const eventScene = (id: string): number => SCENES[id] ?? SCENES["great-pull-2027"]!;
