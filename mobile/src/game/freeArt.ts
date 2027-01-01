// The pictures of the free cosmetics (cosmetics.ts): a crest and a corner stud for every nameplate frame, what burns, freezes or
// shines behind the hero for every look, and the mark on a title's scroll. Drawn from the game's own painted icons.
import type { GlyphName } from "../play/Glyph";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const FRAME_CREST: Readonly<Record<string, { crest: number; gem: number }>> = {
  rime: { crest: require("../../assets/game/frames/rime-crest.webp") as number, gem: require("../../assets/game/frames/rime-gem.webp") as number },
  aurora: { crest: require("../../assets/game/frames/aurora-crest.webp") as number, gem: require("../../assets/game/frames/aurora-gem.webp") as number },
  glacier: { crest: require("../../assets/game/frames/glacier-crest.webp") as number, gem: require("../../assets/game/frames/glacier-gem.webp") as number },
  frostfire: { crest: require("../../assets/game/frames/frostfire-crest.webp") as number, gem: require("../../assets/game/frames/frostfire-gem.webp") as number },
  confetti: { crest: require("../../assets/game/frames/confetti-crest.webp") as number, gem: require("../../assets/game/frames/confetti-gem.webp") as number },
  grand_opening: { crest: require("../../assets/game/frames/grand_opening-crest.webp") as number, gem: require("../../assets/game/frames/grand_opening-gem.webp") as number },
  horde_iron: { crest: require("../../assets/game/frames/horde_iron-crest.webp") as number, gem: require("../../assets/game/frames/horde_iron-gem.webp") as number },
  keycup: { crest: require("../../assets/game/frames/keycup-crest.webp") as number, gem: require("../../assets/game/frames/keycup-gem.webp") as number },
  ticket: { crest: require("../../assets/game/frames/ticket-crest.webp") as number, gem: require("../../assets/game/frames/ticket-gem.webp") as number },
  hearth: { crest: require("../../assets/game/frames/hearth-crest.webp") as number, gem: require("../../assets/game/frames/hearth-gem.webp") as number },
  centennial: { crest: require("../../assets/game/frames/centennial-crest.webp") as number, gem: require("../../assets/game/frames/centennial-gem.webp") as number },
  ash: { crest: require("../../assets/game/frames/ash-crest.webp") as number, gem: require("../../assets/game/frames/ash-gem.webp") as number },
  ember: { crest: require("../../assets/game/frames/ember-crest.webp") as number, gem: require("../../assets/game/frames/ember-gem.webp") as number },
  magma: { crest: require("../../assets/game/frames/magma-crest.webp") as number, gem: require("../../assets/game/frames/magma-gem.webp") as number },
  phoenix: { crest: require("../../assets/game/frames/phoenix-crest.webp") as number, gem: require("../../assets/game/frames/phoenix-gem.webp") as number },
  cinderstorm: { crest: require("../../assets/game/frames/cinderstorm-crest.webp") as number, gem: require("../../assets/game/frames/cinderstorm-gem.webp") as number }
};
export const LOOK_AURA: Readonly<Record<string, number>> = {
  frostbite: require("../../assets/game/looks/frostbite.webp") as number,
  aurora: require("../../assets/game/looks/aurora.webp") as number,
  snowblind: require("../../assets/game/looks/snowblind.webp") as number,
  golden: require("../../assets/game/looks/golden.webp") as number,
  embercoat: require("../../assets/game/looks/embercoat.webp") as number,
  spotlight: require("../../assets/game/looks/spotlight.webp") as number,
  moonlit: require("../../assets/game/looks/moonlit.webp") as number,
  cinder: require("../../assets/game/looks/cinder.webp") as number,
  magma: require("../../assets/game/looks/magma.webp") as number,
  phoenix: require("../../assets/game/looks/phoenix.webp") as number
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The mark on a title's scroll (a title without one shows the plain scroll). */
export const TITLE_MARK: Readonly<Record<string, GlyphName>> = {
  frostbitten: "season_frost", snow_puller: "season_frost", icebreaker: "forge", blizzard_tank: "tank", frost_monarch: "crown", frostfall_legend: "season_frost",
  day_one: "star", headliner: "star", great_puller: "crown", sweeper: "damage", opening_act: "gift", front_row: "gift", early_bird: "coin_g", old_faithful: "heart",
  last_standing: "skull", crypt_regular: "skull", horde_breaker: "damage", warden_breaker: "unlock", tidebreaker: "damage",
  crypt_racer: "skull", crypt_champion: "crown", one_life: "heart", deathless: "skull",
  emberborn: "season_embers", ash_walker: "season_embers", flamecaller: "streak", cinder_tank: "tank", ember_monarch: "crown", kindled: "streak", night_burner: "streak",
  supporter: "heart", dragonfire: "streak",
  window_shopper: "coin_g",
  trash_panda: "coin_c", puller: "damage", tank_and_spank: "tank", wipe_survivor: "healer", raid_ready: "star", pack_leader: "skull", legend: "crown", trash_king: "crown"
};
