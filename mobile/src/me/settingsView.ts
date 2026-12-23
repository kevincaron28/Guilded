// Settings additions (page review 30, 22 December 2026): words and the version line. Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import type { StartTab } from "../prefsView";

export function versionLine(lang: Lang, version: string | null | undefined, build: number | null | undefined): string {
  const v = version || "?";
  const b = typeof build === "number" && build > 0 ? ` (${lang === "fr" ? "version" : "build"} ${build})` : "";
  return `Guilded ${v}${b}`;
}

export const START_LABEL: Record<StartTab, { en: string; fr: string }> = {
  auto: { en: "Automatic", fr: "Automatique" }, guild: { en: "Guild", fr: "Guilde" }, stats: { en: "Stats", fr: "Stats" },
  play: { en: "Play", fr: "Jouer" }, news: { en: "News", fr: "Nouvelles" }, me: { en: "Me", fr: "Moi" }
};

export const SETTINGS_WORDS = {
  startOn: { en: "Open the app on", fr: "Ouvrir l'appli sur" },
  clock: { en: "Times", fr: "Heures" },
  clockAuto: { en: "Like my language", fr: "Selon ma langue" },
  clock12: { en: "12-hour", fr: "12 heures" },
  clock24: { en: "24-hour", fr: "24 heures" },
  signedInTo: { en: "Signed in to", fr: "Connecté à" },
  personal: { en: "your own boards and badges", fr: "tes classements et badges" },
  whatsNew: { en: "What's new", fr: "Nouveautés" },
  clearData: { en: "Clear saved data on this phone", fr: "Effacer les données gardées sur ce téléphone" },
  clearTitle: { en: "Clear saved data?", fr: "Effacer les données gardées ?" },
  clearBody: { en: "This empties the boards, news, searches and saved headlines kept on this phone. You stay signed in and your settings stay.", fr: "Ça vide les classements, nouvelles, recherches et manchettes gardés sur ce téléphone. Tu restes connecté et tes réglages restent." },
  clearKeep: { en: "Keep them", fr: "Les garder" },
  clearYes: { en: "Clear", fr: "Effacer" },
  cleared: { en: "Cleared. Pull down on a page to load it again.", fr: "C'est effacé. Tire une page vers le bas pour la recharger." }
} as const;
export const sw = (lang: Lang, key: keyof typeof SETTINGS_WORDS): string => SETTINGS_WORDS[key][lang];
