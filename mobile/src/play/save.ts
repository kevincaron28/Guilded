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

// ---- how the fight plays on this phone (Trash Pull's settings and the pause menu) ----

/** `crowd`: how many monsters (auto: all of them, fewer on a phone that struggled). `calm`: less shaking and flashing.
 * `cardTime`: the fight stops for the level-up cards, with no countdown. */
export interface PlayPrefs { crowd: "auto" | "full" | "light"; calm: boolean; cardTime: boolean; /** A fight ran slowly on this phone: "auto" keeps the crowd light. */ slow: boolean }
export const DEFAULT_PREFS: PlayPrefs = { crowd: "auto", calm: false, cardTime: false, slow: false };
const PREFS = "guilded.play.prefs";
export function parsePrefs(text: string | null): PlayPrefs {
  try {
    const r = JSON.parse(text ?? "null") as Partial<Record<keyof PlayPrefs, unknown>> | null;
    if (!r || typeof r !== "object") return { ...DEFAULT_PREFS };
    return { crowd: r.crowd === "full" || r.crowd === "light" ? r.crowd : "auto", calm: r.calm === true, cardTime: r.cardTime === true, slow: r.slow === true };
  } catch { return { ...DEFAULT_PREFS }; }
}
let prefs: PlayPrefs = { ...DEFAULT_PREFS };
/** The settings as last read (the defaults until loadPrefs has run once). */
export const playPrefs = (): PlayPrefs => prefs;
export async function loadPrefs(): Promise<PlayPrefs> {
  try { prefs = parsePrefs(await AsyncStorage.getItem(PREFS)); } catch { /* the ones in memory */ }
  return prefs;
}
export async function savePrefs(change: Partial<PlayPrefs>): Promise<void> {
  prefs = { ...prefs, ...change };
  try { await AsyncStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* kept until the app closes */ }
}
/** How many monsters a fight on this phone gets, in percent (campaign/blitz.ts CROWD). */
export const crowdThin = (p: PlayPrefs = prefs): number => (p.crowd === "light" || (p.crowd === "auto" && p.slow) ? 55 : 100);
