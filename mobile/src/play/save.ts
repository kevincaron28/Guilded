// The phone's own copy of the run in progress (a log is up to 64 KB, too big for the secure store) and the practice best.
// AsyncStorage on phones, localStorage in the web preview.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Mode } from "./session";

const RUN = "guilded.play.run";
const BEST = "guilded.play.best";
const SOUND = "guilded.play.sound";
const METER = "guilded.play.meter";

export interface SavedRun { mode: Mode; guild: string | null; day: string | null; seed: number; hero: string; log: string; savedAt: number }

export function parseSavedRun(text: string | null): SavedRun | null {
  if (!text) return null;
  try {
    const row = JSON.parse(text) as Partial<SavedRun>;
    if ((row.mode !== "daily" && row.mode !== "practice") || typeof row.seed !== "number" || typeof row.hero !== "string" || typeof row.log !== "string") return null;
    return { mode: row.mode, guild: typeof row.guild === "string" ? row.guild : null, day: typeof row.day === "string" ? row.day : null, seed: row.seed >>> 0, hero: row.hero, log: row.log, savedAt: typeof row.savedAt === "number" ? row.savedAt : 0 };
  } catch { return null; }
}

/** One saved run per mode, so a practice never overwrites the daily run's local copy. */
export async function readSavedRun(mode: Mode): Promise<SavedRun | null> {
  try { const run = parseSavedRun(await AsyncStorage.getItem(`${RUN}.${mode}`)); return run && run.mode === mode ? run : null; } catch { return null; }
}
export async function writeSavedRun(run: SavedRun): Promise<void> {
  try { await AsyncStorage.setItem(`${RUN}.${run.mode}`, JSON.stringify(run)); } catch { /* a full disk only loses the local copy */ }
}
export async function clearSavedRun(mode: Mode): Promise<void> {
  try { await AsyncStorage.removeItem(`${RUN}.${mode}`); } catch { /* nothing to clear */ }
}

export async function readPracticeBest(): Promise<number> {
  try { const v = Number(await AsyncStorage.getItem(BEST)); return Number.isFinite(v) && v > 0 ? v : 0; } catch { return 0; }
}
export async function writePracticeBest(score: number): Promise<void> {
  try { await AsyncStorage.setItem(BEST, String(Math.round(score))); } catch { /* not kept */ }
}

export async function readSoundOn(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(SOUND)) !== "off"; } catch { return true; }
}
export async function writeSoundOn(on: boolean): Promise<void> {
  try { await AsyncStorage.setItem(SOUND, on ? "on" : "off"); } catch { /* not kept */ }
}

/** The frame meter (pause menu), off unless turned on. */
export async function readMeterOn(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(METER)) === "on"; } catch { return false; }
}
export async function writeMeterOn(on: boolean): Promise<void> {
  try { await AsyncStorage.setItem(METER, on ? "on" : "off"); } catch { /* not kept */ }
}
