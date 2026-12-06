import { Platform } from "react-native";

/** The game's title face: a serif the phone already has (no font download). */
export const TITLE_FONT = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" });
