// Words of the sign-in gifts (game/dailyGifts.ts), English and French in tu.
import type { Lang } from "../i18n";

const D = {
  title: { en: "Daily gifts", fr: "Cadeaux du jour" },
  sub: { en: "One tap a day. A missed day never takes a gift away.", fr: "Une touche par jour. Un jour manqué ne t'enlève aucun cadeau." },
  launch: { en: "{event} gifts", fr: "Cadeaux : {event}" },
  launchCount: { en: "{n} of {total}", fr: "{n} sur {total}" },
  launchEnds: { en: "One gift each day you play, until {date}.", fr: "Un cadeau par jour où tu joues, jusqu'au {date}." },
  launchDone: { en: "All yours. Thanks for being here at the start!", fr: "Tout est à toi. Merci d'être là depuis le début !" },
  week: { en: "7-day calendar", fr: "Calendrier de 7 jours" },
  streak: { en: "Sign-in streak", fr: "Série de connexions" },
  streakDays: { en: "{n} days", fr: "{n} jours" },
  streakDay: { en: "1 day", fr: "1 jour" },
  streakNone: { en: "Starts today", fr: "Commence aujourd'hui" },
  streakNext: { en: "Day {n}: {gift}", fr: "Jour {n} : {gift}" },
  streakAll: { en: "Every streak gift is yours.", fr: "Tous les cadeaux de série sont à toi." },
  streakRest: { en: "Busy? One missed day a week keeps your streak.", fr: "Un imprévu ? Un jour manqué par semaine ne casse pas ta série." },
  rested: { en: "You missed a day, but your streak is safe.", fr: "Tu as manqué un jour, mais ta série tient bon." },
  claimShort: { en: "Claim", fr: "Prendre" },
  claim: { en: "Claim today's gifts", fr: "Prendre les cadeaux du jour" },
  got: { en: "Yours today", fr: "À toi aujourd'hui" },
  more: { en: "Back tomorrow for the next one.", fr: "Reviens demain pour la suite." },
  wear: { en: "Wear it from Settings, under Your style.", fr: "Porte-le depuis les Réglages, sous Ton style." },
  go: { en: "Let's play", fr: "Au combat" },
  waiting: { en: "Your gifts are waiting", fr: "Tes cadeaux t'attendent" },
  done: { en: "Claimed today", fr: "Pris aujourd'hui" }
} satisfies Record<string, { en: string; fr: string }>;

export type GiftWord = keyof typeof D;
export function dg(lang: Lang, key: GiftWord, vars?: Record<string, string | number>): string {
  let out: string = D[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
  return out.replace(/([^.])\.\.(?!\.)/g, "$1."); // a short month ends on a full stop of its own ("23 févr.")
}
