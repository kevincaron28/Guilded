import { Platform, type TextStyle } from "react-native";
import Constants from "expo-constants";

const SERIF = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" });
/** Trash Pull has its own title face (a renamed cut of Skranji Bold by Neapolitan, SIL Open
 * Font License: assets/play/fonts/SKRANJI-OFL.txt), loaded by
 * game/GameApp.tsx before the first screen; the Guilded app keeps a serif the phone already has (no font download). */
export const GAME_FONT = "TrashPullTitle";
export const HAS_GAME_FONT = Constants.expoConfig?.extra?.["variant"] === "game";
/** A title's style, put last: the game's face has one weight, and Android swaps in the system font when asked for a bolder one. */
export const TITLE: TextStyle = HAS_GAME_FONT ? { fontFamily: GAME_FONT, fontWeight: "normal" } : { fontFamily: SERIF };
