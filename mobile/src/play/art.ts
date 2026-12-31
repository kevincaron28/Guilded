// Card icons and portraits made by mobile/scripts/gen-play-art.mjs (original art, drawn in code).
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const ICONS: Record<string, number> = {
  cleave: require("../../assets/play/icons/cleave.png"), ember_bolt: require("../../assets/play/icons/ember_bolt.png"),
  knives: require("../../assets/play/icons/knives.png"), frost_orbit: require("../../assets/play/icons/frost_orbit.png"),
  lantern: require("../../assets/play/icons/lantern.png"), chain_spark: require("../../assets/play/icons/chain_spark.png"),
  bone_spear: require("../../assets/play/icons/bone_spear.png"), caltrops: require("../../assets/play/icons/caltrops.png"),
  whetstone: require("../../assets/play/icons/whetstone.png"), hourglass: require("../../assets/play/icons/hourglass.png"),
  swift_boots: require("../../assets/play/icons/swift_boots.png"), heart_charm: require("../../assets/play/icons/heart_charm.png"),
  iron_skin: require("../../assets/play/icons/iron_skin.png"), lodestone: require("../../assets/play/icons/lodestone.png"),
  grave_dust: require("../../assets/play/icons/grave_dust.png"), lucky_coin: require("../../assets/play/icons/lucky_coin.png"),
  // Trash Pull 1.3's arsenal (mobile/scripts/gen-arsenal-icons.mjs)
  rime_glaive: require("../../assets/play/icons/rime_glaive.png"), frost_nova: require("../../assets/play/icons/frost_nova.png"),
  storm_totem: require("../../assets/play/icons/storm_totem.png"), hunting_spirits: require("../../assets/play/icons/hunting_spirits.png"),
  frost_sigil: require("../../assets/play/icons/frost_sigil.png"), spirit_bell: require("../../assets/play/icons/spirit_bell.png"),
  // the class powers (mobile/scripts/gen-power-icons.py)
  full_circle: require("../../assets/play/icons/full_circle.webp"), circle_of_light: require("../../assets/play/icons/circle_of_light.webp"),
  loyal_wolf: require("../../assets/play/icons/loyal_wolf.webp"), never_still: require("../../assets/play/icons/never_still.webp"),
  overflowing_light: require("../../assets/play/icons/overflowing_light.webp"), totem_ring: require("../../assets/play/icons/totem_ring.webp"),
  falling_star: require("../../assets/play/icons/falling_star.png"), creeping_curse: require("../../assets/play/icons/creeping_curse.webp"),
  great_bear: require("../../assets/play/icons/great_bear.webp")
};
/** Set by the campaign's art module when it loads, so the target frame shows campaign and raid foes too (the Guilded app never loads it). */
export const morePortraits: { of?: (id: string) => number | undefined } = {};
export const PORTRAITS: Record<string, number> = {
  warrior: require("../../assets/play/portraits/warrior.png"), mage: require("../../assets/play/portraits/mage.png"),
  rogue: require("../../assets/play/portraits/rogue.png"),
  paladin: require("../../assets/play/portraits/paladin.png"), hunter: require("../../assets/play/portraits/hunter.png"),
  priest: require("../../assets/play/portraits/priest.png"), shaman: require("../../assets/play/portraits/shaman.png"),
  warlock: require("../../assets/play/portraits/warlock.png"), druid: require("../../assets/play/portraits/druid.png"),
  ogre_brute: require("../../assets/play/portraits/ogre_brute.png"), mire_hag: require("../../assets/play/portraits/mire_hag.png"), ember_abbot: require("../../assets/play/portraits/ember_abbot.png"),
  mother_ysolde: require("../../assets/play/portraits/mother_ysolde.png"), drowned_warden: require("../../assets/play/portraits/drowned_warden.png"),
  old_grimjaw: require("../../assets/play/portraits/old_grimjaw.png"), countess_vael: require("../../assets/play/portraits/countess_vael.png")
};
/* eslint-enable @typescript-eslint/no-require-imports */
