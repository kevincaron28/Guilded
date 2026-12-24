// Portraits for the campaign (original art drawn in code by mobile/scripts/gen-play-art.mjs): the named foes with their own
// picture and every zone monster (the painted named foes' portraits are in play/foe-sheets.ts). A named foe still drawn
// with a monster's picture (content.ts LOOKS) shows that monster's portrait.
// ZONE_ART holds painted zone banners when there are some; without one the road shows the zone's own ground.
import type { ImageSourcePropType } from "react-native";
import { PORTRAITS, morePortraits } from "../play/art";
import { FOE_PORTRAITS } from "../play/foe-sheets";
import { LOOKS } from "./content";
import "./featArt";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const CAMPAIGN_PORTRAITS: Record<string, number> = {
  old_bristleback: require("../../assets/play/portraits/old_bristleback.png"),
  foreman_grisk: require("../../assets/play/portraits/foreman_grisk.png"),
  harvest_reaper: require("../../assets/play/portraits/harvest_reaper.png"),
  captain_saltbeard: require("../../assets/play/portraits/captain_saltbeard.png"),
  queen_sekhra: require("../../assets/play/portraits/queen_sekhra.png"),
  the_sand_king: require("../../assets/play/portraits/the_sand_king.png"),
  hrimgar: require("../../assets/play/portraits/hrimgar.png"),
  ilsabet: require("../../assets/play/portraits/ilsabet.png"),
  forgemaster_kragg: require("../../assets/play/portraits/forgemaster_kragg.png"),
  stitched_colossus: require("../../assets/play/portraits/stitched_colossus.png"),
  archlich_morvane: require("../../assets/play/portraits/archlich_morvane.png"),
  // the crypts' own monsters (the codex shows every one)
  crypt_rat: require("../../assets/play/portraits/crypt_rat.png"),
  cinder_imp: require("../../assets/play/portraits/cinder_imp.png"),
  bog_lurker: require("../../assets/play/portraits/bog_lurker.png"),
  bone_archer: require("../../assets/play/portraits/bone_archer.png"),
  grave_hound: require("../../assets/play/portraits/grave_hound.png"),
  ash_cultist: require("../../assets/play/portraits/ash_cultist.png"),
  rust_golem: require("../../assets/play/portraits/rust_golem.png"),
  storm_harpy: require("../../assets/play/portraits/storm_harpy.png"),
  barrow_knight: require("../../assets/play/portraits/barrow_knight.png"),
  spiderling: require("../../assets/play/portraits/spiderling.png"),
  bat: require("../../assets/play/portraits/bat.png"),
  ward_crystal: require("../../assets/play/portraits/ward_crystal.png"),
  meadow_wolf: require("../../assets/play/portraits/meadow_wolf.png"),
  candle_digger: require("../../assets/play/portraits/candle_digger.png"),
  candle_tosser: require("../../assets/play/portraits/candle_tosser.png"),
  bristle_boar: require("../../assets/play/portraits/bristle_boar.png"),
  thicket_bear: require("../../assets/play/portraits/thicket_bear.png"),
  digger_overseer: require("../../assets/play/portraits/digger_overseer.png"),
  harvest_crow: require("../../assets/play/portraits/harvest_crow.png"),
  kerchief_thug: require("../../assets/play/portraits/kerchief_thug.png"),
  kerchief_slinger: require("../../assets/play/portraits/kerchief_slinger.png"),
  straw_sentry: require("../../assets/play/portraits/straw_sentry.png"),
  harvest_golem: require("../../assets/play/portraits/harvest_golem.png"),
  reaper_construct: require("../../assets/play/portraits/reaper_construct.png"),
  gloam_ghoul: require("../../assets/play/portraits/gloam_ghoul.png"),
  night_howler: require("../../assets/play/portraits/night_howler.png"),
  gloam_widow: require("../../assets/play/portraits/gloam_widow.png"),
  hollow_wraith: require("../../assets/play/portraits/hollow_wraith.png"),
  bloodgnat: require("../../assets/play/portraits/bloodgnat.png"),
  mirejaw: require("../../assets/play/portraits/mirejaw.png"),
  fen_hexer: require("../../assets/play/portraits/fen_hexer.png"),
  moss_hulk: require("../../assets/play/portraits/moss_hulk.png"),
  dune_stinger: require("../../assets/play/portraits/dune_stinger.png"),
  sand_reaver: require("../../assets/play/portraits/sand_reaver.png"),
  dust_devil: require("../../assets/play/portraits/dust_devil.png"),
  sun_zealot: require("../../assets/play/portraits/sun_zealot.png"),
  sandstone_colossus: require("../../assets/play/portraits/sandstone_colossus.png"),
  rime_wolf: require("../../assets/play/portraits/rime_wolf.png"),
  frost_wisp: require("../../assets/play/portraits/frost_wisp.png"),
  rime_trapper: require("../../assets/play/portraits/rime_trapper.png"),
  rime_brute: require("../../assets/play/portraits/rime_brute.png"),
  frost_giant: require("../../assets/play/portraits/frost_giant.png"),
  magma_hound: require("../../assets/play/portraits/magma_hound.png"),
  ember_wraith: require("../../assets/play/portraits/ember_wraith.png"),
  molten_giant: require("../../assets/play/portraits/molten_giant.png"),
  blight_gargoyle: require("../../assets/play/portraits/blight_gargoyle.png"),
  plaguebearer: require("../../assets/play/portraits/plaguebearer.png"),
  stitched_brute: require("../../assets/play/portraits/stitched_brute.png"),
  gatewarden_vorn: require("../../assets/play/portraits/gatewarden_vorn.png"),
  matron_vexis: require("../../assets/play/portraits/matron_vexis.png"),
  sireth: require("../../assets/play/portraits/sireth.png"),
  king_malcor: require("../../assets/play/portraits/king_malcor.png"),
  roost_whelp: require("../../assets/play/portraits/roost_whelp.png"),
  cindermaw: require("../../assets/play/portraits/cindermaw.png"),
  baron_smolder: require("../../assets/play/portraits/baron_smolder.png"),
  steward_ashveil: require("../../assets/play/portraits/steward_ashveil.png"),
  pyrrhos: require("../../assets/play/portraits/pyrrhos.png"),
  whelpmaster_grubb: require("../../assets/play/portraits/whelpmaster_grubb.png"),
  overseer_vrakk: require("../../assets/play/portraits/overseer_vrakk.png"),
  chromara: require("../../assets/play/portraits/chromara.png"),
  obsidra: require("../../assets/play/portraits/obsidra.png"),
  sir_coralmere: require("../../assets/play/portraits/sir_coralmere.png"),
  the_twice_drowned: require("../../assets/play/portraits/the_twice_drowned.png"),
  gorrlo_tidecaller: require("../../assets/play/portraits/gorrlo_tidecaller.png"),
  queen_velassa: require("../../assets/play/portraits/queen_velassa.png")
};
/** Painted zone banners (generated art, all original), shown cover-fit on the road and the zone's header. */
export const ZONE_BANNER: Record<string, ImageSourcePropType | undefined> = {
  brightvale: require("../../assets/play/banners/brightvale.jpg"), harrowfields: require("../../assets/play/banners/harrowfields.jpg"),
  gloamwood: require("../../assets/play/banners/gloamwood.jpg"), mirefen: require("../../assets/play/banners/mirefen.jpg"),
  sunscar: require("../../assets/play/banners/sunscar.jpg"), frosthollow: require("../../assets/play/banners/frosthollow.jpg"),
  cinderdeep: require("../../assets/play/banners/cinderdeep.jpg"), blightmarch: require("../../assets/play/banners/blightmarch.jpg"),
  hollowcrown: require("../../assets/play/banners/hollowcrown.jpg"), searingdepths: require("../../assets/play/banners/searingdepths.jpg"),
  obsidraroost: require("../../assets/play/banners/obsidraroost.jpg"),
  sunkencourt: require("../../assets/play/banners/sunkencourt.jpg")
};
export const ZONE_ART: Record<string, ImageSourcePropType | undefined> = {
  brightvale: require("../../assets/play/floor-vale.jpg"), harrowfields: require("../../assets/play/floor-fields.jpg"),
  gloamwood: require("../../assets/play/floor-gloam.jpg"), mirefen: require("../../assets/play/floor-fen.jpg"),
  sunscar: require("../../assets/play/floor-dunes.jpg"), frosthollow: require("../../assets/play/floor-frost.jpg"),
  cinderdeep: require("../../assets/play/floor-cinder.jpg"), blightmarch: require("../../assets/play/floor-blight.jpg")
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** A foe's portrait: its own, or the portrait of the monster it is drawn with. */
export function portraitOf(id: string): number | undefined {
  return CAMPAIGN_PORTRAITS[id] ?? FOE_PORTRAITS[id] ?? PORTRAITS[id] ?? (LOOKS[id] ? CAMPAIGN_PORTRAITS[LOOKS[id]!.sprite] ?? PORTRAITS[LOOKS[id]!.sprite] : undefined);
}
morePortraits.of = portraitOf;
