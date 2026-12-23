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

const HERO = "guilded.play.hero";
/** The class last taken into the crypt, so the next crypt is one tap away. */
export async function readLastHero(): Promise<string | null> {
  try { return await AsyncStorage.getItem(HERO); } catch { return null; }
}
export async function writeLastHero(hero: string): Promise<void> {
  try { await AsyncStorage.setItem(HERO, hero); } catch { /* not kept */ }
}

const DAYS = "guilded.play.days";
/**
 * The phone's own crypt streak (signed out too): the Dungeon days a crypt run (daily or practice) was finished on, newest
 * first, at most 60. Returns the streak counting today.
 */
export async function markCryptDay(day: string, previousDay: (d: string) => string): Promise<{ current: number; best: number }> {
  let days: string[] = [];
  try { const raw = JSON.parse((await AsyncStorage.getItem(DAYS)) ?? "[]") as unknown; if (Array.isArray(raw)) days = raw.filter((d): d is string => typeof d === "string"); } catch { days = []; }
  if (!days.includes(day)) days = [day, ...days].sort().reverse().slice(0, 60);
  try { await AsyncStorage.setItem(DAYS, JSON.stringify(days)); } catch { /* not kept */ }
  return streakOfDays(days, day, previousDay);
}
export function streakOfDays(days: string[], today: string, previousDay: (d: string) => string): { current: number; best: number } {
  const set = new Set(days);
  let current = 0;
  for (let at = set.has(today) ? today : previousDay(today); set.has(at); at = previousDay(at)) current++;
  let best = current;
  for (const d of set) { if (set.has(previousDay(d))) continue; let n = 0; let at = d; const next = (x: string) => new Date(Date.parse(`${x}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10); while (set.has(at)) { n++; at = next(at); } best = Math.max(best, n); }
  return { current, best };
}
/** The Dungeon days this phone finished a crypt on (daily or practice), newest first: Trash Pull's reminders skip them. */
export async function readCryptDays(): Promise<string[]> {
  try { const raw = JSON.parse((await AsyncStorage.getItem(DAYS)) ?? "[]") as unknown; return Array.isArray(raw) ? raw.filter((d): d is string => typeof d === "string") : []; } catch { return []; }
}
/** The phone's own crypt streak without marking a day (the door shows it). */
export async function readCryptStreak(today: string, previousDay: (d: string) => string): Promise<{ current: number; best: number }> {
  try { const raw = JSON.parse((await AsyncStorage.getItem(DAYS)) ?? "[]") as unknown; return streakOfDays(Array.isArray(raw) ? raw.filter((d): d is string => typeof d === "string") : [], today, previousDay); } catch { return { current: 0, best: 0 }; }
}
