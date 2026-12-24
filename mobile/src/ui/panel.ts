// Trash Pull's panels are dark purple like the rest of the game; Guilded keeps its own green-black (ui/theme.ts).
import Constants from "expo-constants";
import { colors } from "./theme";

const GAME = Constants.expoConfig?.extra?.["variant"] === "game";
export const panel = GAME ? { fill: "#170f20", line: "#3a2c4c" } : { fill: colors.panel, line: colors.line };
