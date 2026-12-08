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
/* eslint-enable @typescript-eslint/no-require-imports */
