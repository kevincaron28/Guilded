// Painted icons for the gear slots, Hall upgrades, Heat curses and stage kinds (mobile/assets/play/ui).

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const SLOT_ICON: Record<string, number> = {
  weapon: require("../../assets/play/ui/slot-weapon.webp"),
  head: require("../../assets/play/ui/slot-head.webp"),
  shoulders: require("../../assets/play/ui/slot-shoulders.webp"),
  chest: require("../../assets/play/ui/slot-chest.webp"),
  hands: require("../../assets/play/ui/slot-hands.webp"),
  legs: require("../../assets/play/ui/slot-legs.webp"),
  feet: require("../../assets/play/ui/slot-feet.webp"),
  trinket: require("../../assets/play/ui/slot-trinket.webp"),
  bag: require("../../assets/play/ui/slot-bag.webp"),
};

export const UPGRADE_ICON: Record<string, number> = {
  vigor: require("../../assets/play/ui/up-vigor.webp"),
  might: require("../../assets/play/ui/up-might.webp"),
  insight: require("../../assets/play/ui/up-insight.webp"),
  greed: require("../../assets/play/ui/up-greed.webp"),
  celerity: require("../../assets/play/ui/up-celerity.webp"),
  keen_eye: require("../../assets/play/ui/up-keen_eye.webp"),
  fleet: require("../../assets/play/ui/up-fleet.webp"),
  reach: require("../../assets/play/ui/up-reach.webp"),
  mending: require("../../assets/play/ui/up-mending.webp"),
  breadth: require("../../assets/play/ui/up-breadth.webp"),
  second_look: require("../../assets/play/ui/up-second_look.webp"),
  heat: require("../../assets/play/ui/up-heat.webp"),
};

export const HEAT_ICON: Record<string, number> = {
  hordes: require("../../assets/play/ui/heat-hordes.webp"),
  hardened: require("../../assets/play/ui/heat-hardened.webp"),
  fury: require("../../assets/play/ui/heat-fury.webp"),
  hasted: require("../../assets/play/ui/heat-hasted.webp"),
  tyrant: require("../../assets/play/ui/heat-tyrant.webp"),
  frail: require("../../assets/play/ui/heat-frail.webp"),
};

export const KIND_ICON: Record<string, number> = {
  hunt: require("../../assets/play/ui/kind-hunt.webp"),
  hold: require("../../assets/play/ui/kind-hold.webp"),
  elite: require("../../assets/play/ui/kind-elite.webp"),
  boss: require("../../assets/play/ui/kind-boss.webp"),
  gate: require("../../assets/play/ui/kind-gate.webp"),
  relics: require("../../assets/play/ui/kind-relics.webp"),
};
/** One painted icon per item base, in BASES order (gear.ts); itemIcon falls back to the slot icon. */
export const ITEM_ICON: Record<string, number[]> = {
  weapon: [
    require("../../assets/play/ui/item-weapon-blade.webp"),
    require("../../assets/play/ui/item-weapon-warhammer.webp"),
    require("../../assets/play/ui/item-weapon-longbow.webp"),
    require("../../assets/play/ui/item-weapon-staff.webp"),
    require("../../assets/play/ui/item-weapon-axe.webp"),
    require("../../assets/play/ui/item-weapon-dagger.webp"),
    require("../../assets/play/ui/item-weapon-scepter.webp"),
    require("../../assets/play/ui/item-weapon-spear.webp"),
  ],
  head: [
    require("../../assets/play/ui/item-head-helm.webp"),
    require("../../assets/play/ui/item-head-hood.webp"),
    require("../../assets/play/ui/item-head-circlet.webp"),
    require("../../assets/play/ui/item-head-cap.webp"),
  ],
  shoulders: [
    require("../../assets/play/ui/item-shoulders-pauldrons.webp"),
    require("../../assets/play/ui/item-shoulders-mantle.webp"),
    require("../../assets/play/ui/item-shoulders-shoulderguards.webp"),
    require("../../assets/play/ui/item-shoulders-epaulets.webp"),
  ],
  chest: [
    require("../../assets/play/ui/item-chest-breastplate.webp"),
    require("../../assets/play/ui/item-chest-robe.webp"),
    require("../../assets/play/ui/item-chest-jerkin.webp"),
    require("../../assets/play/ui/item-chest-hauberk.webp"),
  ],
  hands: [
    require("../../assets/play/ui/item-hands-gauntlets.webp"),
    require("../../assets/play/ui/item-hands-gloves.webp"),
    require("../../assets/play/ui/item-hands-grips.webp"),
    require("../../assets/play/ui/item-hands-handwraps.webp"),
  ],
  legs: [
    require("../../assets/play/ui/item-legs-legplates.webp"),
    require("../../assets/play/ui/item-legs-leggings.webp"),
    require("../../assets/play/ui/item-legs-trousers.webp"),
    require("../../assets/play/ui/item-legs-kilt.webp"),
  ],
  feet: [
    require("../../assets/play/ui/item-feet-sabatons.webp"),
    require("../../assets/play/ui/item-feet-boots.webp"),
    require("../../assets/play/ui/item-feet-treads.webp"),
    require("../../assets/play/ui/item-feet-sandals.webp"),
  ],
  trinket: [
    require("../../assets/play/ui/item-trinket-charm.webp"),
    require("../../assets/play/ui/item-trinket-idol.webp"),
    require("../../assets/play/ui/item-trinket-talisman.webp"),
    require("../../assets/play/ui/item-trinket-totem.webp"),
  ],
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The icon of an item's own base (a longbow, a robe), or its slot's icon. */
export const itemIcon = (item: { slot: string; base: number }): number => {
  const list = ITEM_ICON[item.slot];
  return list?.length ? list[item.base % list.length]! : SLOT_ICON[item.slot]!;
};
