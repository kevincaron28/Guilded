// The dated events' tall backdrops and the headliners cut out to stand on them (mobile/scripts/gen-event-art.py).
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const SCENES: Record<string, number> = {
  "great-pull-2027": require("../../assets/game/home/event-great-pull-2027.webp"),
  "horde-weeks-2027": require("../../assets/game/home/event-horde-weeks-2027.webp"),
  "ember-night-2027": require("../../assets/game/home/event-ember-night-2027.webp")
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
