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
    // the launch version carries 1.1 and 1.2 together: 1.1 never reached Google Play
    version: "1.2",
    title: { en: "The launch update", fr: "La mise à jour de lancement" },
    lines: [
      { en: "The Great Pull: 16 headliner bosses, one a day, each with a giant horde at your level.", fr: "Le Grand Ménage : 16 têtes d'affiche, une par jour, chacune avec une horde géante à ton niveau." },
      { en: "Endless Horde, and a harder weekly crypt with a chest.", fr: "La Horde sans fin, et une crypte de la semaine plus dure avec un coffre." },
      { en: "AI allies fill the empty seats in co-op dungeons and raids.", fr: "Des alliés IA prennent les places libres en donjon coop et en raid." },
      { en: "Streak gifts, a 7-day return calendar and daily crypt reminders if you want them.", fr: "Des cadeaux de série, un calendrier de retour sur 7 jours et des rappels de la crypte si tu le veux." },
      { en: "Anonymous play counts help improve the game; turn them off in Settings.", fr: "Des statistiques anonymes aident à améliorer le jeu ; désactive-les dans les Réglages." }
    ]
  },
  {
    // the redesign (24 December 2026)
    version: "1.3",
    title: { en: "One-minute fights", fr: "Des combats d'une minute" },
    lines: [
      { en: "A giant horde from the first second, and a boss that lands in the middle of it.", fr: "Une horde géante dès la première seconde, et un boss qui débarque en plein milieu." },
      { en: "PULL! Tap to drag them all in and blow them up. Let them come close: it heals you more.", fr: "PULL ! Touche l'écran pour tous les attirer et les faire exploser. Laisse-les s'approcher : ça te soigne plus." },
      { en: "Level-up cards come in slow motion, without stopping the fight. Want more time? It's in Settings.", fr: "Les cartes de niveau arrivent au ralenti, sans arrêter le combat. Tu veux plus de temps ? C'est dans les Réglages." },
      { en: "A new home: one big button, and the next fight is one tap away.", fr: "Un nouvel accueil : un gros bouton, et le prochain combat à une touche." },
      { en: "Anonymous play counts help improve the game; turn them off in Settings.", fr: "Des statistiques anonymes aident à améliorer le jeu ; désactive-les dans les Réglages." }
    ]
  },
  {
    // the shop, with no coins for sale yet (shopOpen.ts)
    version: "1.4",
    title: { en: "The shop is open", fr: "La boutique est ouverte" },
    lines: [
      { en: "Outfits, wings, companions, trails and PULL effects: 64 new pieces to collect.", fr: "Tenues, ailes, compagnons, sillages et effets de PULL : 64 nouvelles pièces à collectionner." },
      { en: "Earn Shinies with daily bounties, the weekly crypt and sign-in gifts, then pick what you like.", fr: "Gagne des brillants avec les primes du jour, la crypte de la semaine et les cadeaux de connexion, puis choisis ce qui te plaît." },
      { en: "Not sure? Try one piece in one fight, every day.", fr: "Tu hésites ? Essaie une pièce dans un combat, chaque jour." },
      { en: "It's all looks: nothing in the shop makes you stronger.", fr: "C'est du style : rien dans la boutique ne te rend plus fort." }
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
