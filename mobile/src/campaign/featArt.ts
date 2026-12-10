// Painted class feat icons (ChatGPT, original art). Campaign only: registered into ICONS when the campaign loads, so the Guilded app never bundles them.
import { ICONS } from "../play/art";
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const FEAT_ICONS: Record<string, number> = {
  battle_hunger: require("../../assets/play/icons/battle_hunger.png"),
  iron_wall: require("../../assets/play/icons/iron_wall.png"),
  red_fury: require("../../assets/play/icons/red_fury.png"),
  dawns_mercy: require("../../assets/play/icons/dawns_mercy.png"),
  burning_halo: require("../../assets/play/icons/burning_halo.png"),
  sun_lantern: require("../../assets/play/icons/sun_lantern.png"),
  twin_spears: require("../../assets/play/icons/twin_spears.png"),
  barbed_traps: require("../../assets/play/icons/barbed_traps.png"),
  hawk_eye: require("../../assets/play/icons/hawk_eye.png"),
  flurry_of_steel: require("../../assets/play/icons/flurry_of_steel.png"),
  final_cut: require("../../assets/play/icons/final_cut.png"),
  smoke_step: require("../../assets/play/icons/smoke_step.png"),
  radiant_burst: require("../../assets/play/icons/radiant_burst.png"),
  quiet_prayer: require("../../assets/play/icons/quiet_prayer.png"),
  veil_of_light: require("../../assets/play/icons/veil_of_light.png"),
  storm_chorus: require("../../assets/play/icons/storm_chorus.png"),
  spring_water: require("../../assets/play/icons/spring_water.png"),
  static_skin: require("../../assets/play/icons/static_skin.png"),
  winters_breath: require("../../assets/play/icons/winters_breath.png"),
  kindled_mind: require("../../assets/play/icons/kindled_mind.png"),
  ember_seed: require("../../assets/play/icons/ember_seed.png"),
  soul_siphon: require("../../assets/play/icons/soul_siphon.png"),
  hex_bloom: require("../../assets/play/icons/hex_bloom.png"),
  demon_hide: require("../../assets/play/icons/demon_hide.png"),
  oak_bark: require("../../assets/play/icons/oak_bark.png"),
  bramble_hide: require("../../assets/play/icons/bramble_hide.png"),
  moonlit_ring: require("../../assets/play/icons/moonlit_ring.png")
};
/* eslint-enable @typescript-eslint/no-require-imports */
Object.assign(ICONS, FEAT_ICONS);
