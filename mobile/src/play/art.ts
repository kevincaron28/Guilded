// Daily Dungeon Run pictures (mobile/scripts/gen-play-art.mjs). Metro needs one literal require per file.
import type { ImageSourcePropType } from "react-native";

/* eslint-disable @typescript-eslint/no-require-imports */
const ART: Record<string, ImageSourcePropType> = {
  "ash_cultist": require("../../assets/play/ash_cultist.webp"),
  "bandit_cutthroat": require("../../assets/play/bandit_cutthroat.webp"),
  "barrow_knight": require("../../assets/play/barrow_knight.webp"),
  "bog_lurker": require("../../assets/play/bog_lurker.webp"),
  "bone_archer": require("../../assets/play/bone_archer.webp"),
  "cinder_imp": require("../../assets/play/cinder_imp.webp"),
  "countess_vael": require("../../assets/play/countess_vael.webp"),
  "crypt_rats": require("../../assets/play/crypt_rats.webp"),
  "drowned_warden": require("../../assets/play/drowned_warden.webp"),
  "ember_abbot": require("../../assets/play/ember_abbot.webp"),
  "grave_hound": require("../../assets/play/grave_hound.webp"),
  "hero-mage": require("../../assets/play/hero-mage.webp"),
  "hero-rogue": require("../../assets/play/hero-rogue.webp"),
  "hero-warrior": require("../../assets/play/hero-warrior.webp"),
  "mire_hag": require("../../assets/play/mire_hag.webp"),
  "mother_ysolde": require("../../assets/play/mother_ysolde.webp"),
  "ogre_brute": require("../../assets/play/ogre_brute.webp"),
  "old_grimjaw": require("../../assets/play/old_grimjaw.webp"),
  "rust_golem": require("../../assets/play/rust_golem.webp"),
  "storm_harpy": require("../../assets/play/storm_harpy.webp"),
  "thornback_boar": require("../../assets/play/thornback_boar.webp"),
  "venomweaver": require("../../assets/play/venomweaver.webp"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The picture of an enemy id or "hero-<id>"; undefined for an id this app does not know (a newer engine). */
export const playArt = (key: string): ImageSourcePropType | undefined => ART[key];
