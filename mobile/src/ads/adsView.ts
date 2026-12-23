// Ads page review 34 (23 December 2026, Kevin: items 1 to 5): words and the time-left line, kept pure for tests.
import { adFreeHoursLeft } from "./adFreeDay";

type Lang = "en" | "fr";
export const ADS_WORDS = {
  why: { en: "One small banner keeps Guilded free. Remove it once for good, or watch one video for a day without it.", fr: "Une petite bannière garde Guilded gratuit. Retirez-la une fois pour de bon, ou regardez une vidéo pour une journée sans elle." },
  watch: { en: "No ads for 24 h · watch a video", fr: "Aucune pub pendant 24 h · regarder une vidéo" }
} as const;
export const adw = (lang: Lang, key: keyof typeof ADS_WORDS): string => ADS_WORDS[key][lang];

/** "No ads for 18 more hours" while a watched video's day lasts; null once it is over. */
export function adFreeLine(until: number, now: number, lang: Lang): string | null {
  const hours = adFreeHoursLeft(until, now);
  if (hours <= 0) return null;
  if (lang === "fr") return hours === 1 ? "Aucune pub pendant encore 1 heure" : `Aucune pub pendant encore ${hours} heures`;
  return hours === 1 ? "No ads for 1 more hour" : `No ads for ${hours} more hours`;
}
