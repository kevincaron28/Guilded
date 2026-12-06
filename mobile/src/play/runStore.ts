import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseSavedRun, type SavedRun } from "./dailyRun";

// The Daily Dungeon Run in progress, saved after every pick (nothing sensitive: a day, a seed and a few small numbers).
const KEY = "guilded.mobile.dailyrun.v1";

export async function readSavedRun(): Promise<SavedRun | null> {
  try { return parseSavedRun(await AsyncStorage.getItem(KEY)); } catch { return null; }
}

export async function saveRun(run: SavedRun): Promise<void> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(run)); } catch { /* the bot keeps the daily picks too */ }
}

export async function clearSavedRun(): Promise<void> {
  try { await AsyncStorage.removeItem(KEY); } catch { /* replaced by the next run */ }
}
