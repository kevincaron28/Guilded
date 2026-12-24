// Which openings of the calendar (game/unlocks.ts) this player has already been told about on the hub.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "trashpull.opened.v1";
export async function readOpenedSeen(): Promise<string[]> {
  try { const raw: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]"); return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
export async function seeOpened(id: string): Promise<void> {
  const seen = await readOpenedSeen();
  if (!seen.includes(id)) try { await AsyncStorage.setItem(KEY, JSON.stringify([...seen, id])); } catch { /* told again next time, no harm */ }
}
