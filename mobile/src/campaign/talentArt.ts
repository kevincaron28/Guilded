// The picture of a talent, from the pictures the game already has: a painted card of the same idea when there is one (Hawk Eye,
// Red Fury), the hero's own weapon for the talents that start it stronger, else the painted picture of what a rank gives.
import { ICONS } from "../play/art";
import { HEROES, type HeroId } from "../play/engine";
import "./featArt"; // adds the class cards to ICONS
import { UPGRADE_ICON } from "./uiArt";
import type { Effect, TalentDef } from "./talents";

const BY_EFFECT: Record<Exclude<Effect, "opening">, number> = {
  dmg: UPGRADE_ICON["might"]!, crit: UPGRADE_ICON["keen_eye"]!, haste: UPGRADE_ICON["celerity"]!, hp: UPGRADE_ICON["vigor"]!, armor: ICONS["iron_skin"]!,
  regen: UPGRADE_ICON["mending"]!, speed: UPGRADE_ICON["fleet"]!, area: UPGRADE_ICON["breadth"]!, pickup: UPGRADE_ICON["reach"]!, xp: UPGRADE_ICON["insight"]!,
  gold: UPGRADE_ICON["greed"]!, luck: ICONS["lucky_coin"]!, second_wind: ICONS["dawns_mercy"]!, reroll: UPGRADE_ICON["second_look"]!, chest_heal: ICONS["heart_charm"]!
};

/** A talent's id and the painted card that shows it. */
const CARD: Record<string, string> = {
  "warrior.blade.edge": "whetstone", "warrior.blade.sweep": "cleave", "warrior.blade.deep": "final_cut", "warrior.rage.fury": "red_fury", "warrior.rage.frenzy": "flurry_of_steel",
  "warrior.rage.blood": "battle_hunger", "warrior.bulwark.stance": "iron_wall",
  "paladin.dawn.glow": "sun_lantern", "paladin.dawn.halo": "burning_halo", "paladin.dawn.grace": "quiet_prayer", "paladin.dawn.sear": "radiant_burst", "paladin.aegis.shield": "iron_wall", "paladin.aegis.oath": "veil_of_light",
  "hunter.marks.aim": "hawk_eye", "hunter.marks.draw": "twin_spears", "hunter.trap.spikes": "caltrops", "hunter.trap.snare": "barbed_traps", "hunter.wild.hide": "oak_bark",
  "rogue.shadow.ambush": "final_cut", "rogue.shadow.vanish": "smoke_step", "rogue.venom.coat": "knives", "rogue.venom.quick": "flurry_of_steel", "rogue.duel.footwork": "swift_boots",
  "priest.grace.ward": "veil_of_light", "priest.grace.calm": "quiet_prayer", "priest.grace.renew": "dawns_mercy", "priest.radiance.shine": "sun_lantern", "priest.radiance.burst": "radiant_burst",
  "priest.umbra.whisper": "hex_bloom", "priest.umbra.siphon": "soul_siphon",
  "shaman.storm.spark": "chain_spark", "shaman.storm.surge": "static_skin", "shaman.storm.arc": "storm_chorus", "shaman.storm.thunder": "storm_totem", "shaman.tide.flow": "spring_water",
  "mage.ember.kindle": "ember_seed", "mage.ember.ignite": "kindled_mind", "mage.ember.inferno": "ember_bolt", "mage.rime.chill": "frost_sigil", "mage.rime.ice": "frost_nova", "mage.rime.shatter": "frost_orbit",
  "mage.rime.frostbite": "winters_breath", "mage.runes.quick": "hourglass",
  "warlock.hex.curse": "hex_bloom", "warlock.hex.drain": "soul_siphon", "warlock.pact.ward": "demon_hide", "warlock.pact.rise": "grave_dust", "warlock.ruin.ash": "ember_seed",
  "druid.thorn.thorns": "bramble_hide", "druid.thorn.bramble": "barbed_traps", "druid.grove.bark": "oak_bark", "druid.grove.rise": "spring_water", "druid.moon.moon": "moonlit_ring"
};

export function talentIcon(hero: HeroId, x: TalentDef): number {
  const card = ICONS[x.effect === "opening" ? HEROES.find((h) => h.id === hero)!.weapon : CARD[x.id] ?? ""];
  return card ?? BY_EFFECT[x.effect === "opening" ? "dmg" : x.effect];
}
