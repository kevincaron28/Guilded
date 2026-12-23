// Trash Pull 1.1 "Second Wind": a "What's new" card on the hub, shown once after the game is updated. Each release adds its
// highlights to WHATS_NEW below, keyed by its version (major.minor: a patch like 1.1.1 shows nothing new). A fresh install
// never sees it: with no version stored and no progress on the phone, the current version is just remembered.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import type { Lang } from "../i18n";

type Line = { en: string; fr: string };
export interface WhatsNewEntry { version: string; title: Line; lines: Line[] }

/** Newest last. Three to five short lines each. */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    version: "1.1",
    title: { en: "What's new in 1.1", fr: "Quoi de neuf dans la 1.1" },
    lines: [
      { en: "Daily crypt reminders: one a day, only if you want them (Settings).", fr: "Rappels de la crypte : un par jour, seulement si tu le veux (Réglages)." },
      { en: "Streak gifts at 3, 7, 14 and 30 days, and a 7-day return calendar.", fr: "Cadeaux de série à 3, 7, 14 et 30 jours, et un calendrier de retour sur 7 jours." },
      { en: "AI allies fill the empty seats in co-op dungeons and raids.", fr: "Des alliés IA prennent les places libres en donjon coop et en raid." },
      { en: "A harder weekly crypt, and Endless Horde: survive as long as you can.", fr: "Une crypte de la semaine plus dure, et la Horde sans fin : survis le plus longtemps possible." },
      { en: "Anonymous play counts help improve the game; turn them off in Settings.", fr: "Des statistiques anonymes aident à améliorer le jeu ; désactive-les dans les Réglages." }
    ]
  }
];

export const WHATS_NEW_KEY = "trashpull.whatsnew.v1";

/** "1.1.0" -> [1, 1]; anything unreadable -> null. */
export function minorOf(version: string | null | undefined): [number, number] | null {
  const m = /^(\d+)\.(\d+)/.exec(version ?? "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}
const cmp = (a: [number, number], b: [number, number]): number => a[0] - b[0] || a[1] - b[1];

/**
 * The entry to show on this launch, or null. `lastSeen` is the version stored when the card was last closed (null: never);
 * `hasProgress` says the phone already played (a hero, renown or a crypt), so a null lastSeen is an update from 1.0, not a
 * fresh install. The entry is the newest one up to the current version that is newer than lastSeen.
 */
export function whatsNewFor(current: string | null | undefined, lastSeen: string | null, hasProgress: boolean, entries: readonly WhatsNewEntry[] = WHATS_NEW): WhatsNewEntry | null {
  const now = minorOf(current);
  if (!now) return null;
  const seen = minorOf(lastSeen);
  if (!seen && !hasProgress) return null;
  const due = entries.filter((e) => { const v = minorOf(e.version); return !!v && cmp(v, now) <= 0 && (!seen || cmp(v, seen) > 0); });
  return due.length ? due[due.length - 1]! : null;
}

export const whatsNewLines = (entry: WhatsNewEntry, lang: Lang): { title: string; lines: string[] } =>
  ({ title: entry.title[lang], lines: entry.lines.slice(0, 5).map((l) => l[lang]) });

export const appVersion = (): string | null => Constants.expoConfig?.version ?? null;

/** Reads what to show on the hub; when there is nothing to show, the current version is remembered so it never shows later. */
export async function readWhatsNew(hasProgress: boolean): Promise<WhatsNewEntry | null> {
  const current = appVersion();
  if (!current) return null;
  let last: string | null;
  try { last = await AsyncStorage.getItem(WHATS_NEW_KEY); } catch { return null; }
  const entry = whatsNewFor(current, last, hasProgress);
  if (!entry && last !== current) await seeWhatsNew();
  return entry;
}
/** The card was closed (or there was nothing new): remember this version. */
export async function seeWhatsNew(): Promise<void> {
  const current = appVersion();
  if (current) try { await AsyncStorage.setItem(WHATS_NEW_KEY, current); } catch { /* shown again next time, no harm */ }
}
