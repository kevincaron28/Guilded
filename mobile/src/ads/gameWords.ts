// Words for Trash Pull's rewarded offers and the "Remove ads" purchase, English and French in tu like the rest of the game.
import type { Lang } from "../i18n";

const W = {
  doubleGold: { en: "Double the gold", fr: "Doubler l'or" },
  watchAd: { en: "▶ Watch a short ad", fr: "▶ Regarde une courte pub" },
  supporterFree: { en: "Your bonus, no ad", fr: "Ton bonus, sans pub" },
  adFreeLine: { en: "Get every bonus without ads · {price}, once", fr: "Tous les bonus sans pub · {price}, une seule fois" },
  leftToday: { en: "{n} left today", fr: "{n} restant(s) aujourd'hui" },
  goldDoubled: { en: "Gold doubled!", fr: "Or doublé !" },
  emberCache: { en: "Ember cache", fr: "Réserve de braises" },
  emberCacheSub: { en: "Once a day: +{n} embers for the Hall.", fr: "Une fois par jour : +{n} braises pour le Hall." },
  emberCacheOpen: { en: "Open", fr: "Ouvrir" },
  emberCacheDone: { en: "+{n} embers! Back tomorrow.", fr: "+{n} braises ! Reviens demain." },
  adFailed: { en: "The ad didn't finish, so no bonus this time.", fr: "La pub n'a pas fini, pas de bonus cette fois." },
  removeAdsTitle: { en: "Remove ads", fr: "Retirer les pubs" },
  removeAdsIntro: {
    en: "Trash Pull never shows ads on its own: they're only the optional bonus buttons. One purchase gives you those bonuses without the ad, forever, and supports the game.",
    fr: "Trash Pull ne montre jamais de pub tout seul : seulement les boutons de bonus optionnels. Un seul achat te donne ces bonus sans la pub, pour toujours, et soutient le jeu."
  },
  removeAdsBuy: { en: "Remove ads · {price}", fr: "Retirer les pubs · {price}" },
  removeAdsRestore: { en: "Restore my purchase", fr: "Restaurer mon achat" },
  removeAdsOwned: { en: "Thank you! Every bonus is yours without an ad.", fr: "Merci ! Chaque bonus est à toi sans pub." },
  removeAdsPending: { en: "Google Play is waiting for the payment. The bonuses go ad-free as soon as it clears.", fr: "Google Play attend le paiement. Les bonus passent sans pub dès qu'il est confirmé." },
  removeAdsFailed: { en: "The purchase didn't go through. Nothing was charged.", fr: "L'achat n'a pas abouti. Rien n'a été facturé." },
  removeAdsNothing: { en: "This Google account hasn't bought it yet.", fr: "Ce compte Google ne l'a pas encore acheté." },
  adPrivacy: { en: "Ad privacy choices", fr: "Choix de confidentialité des pubs" }
} as const;

export type AdWord = keyof typeof W;
export function aw(lang: Lang, key: AdWord, vars: Record<string, string | number> = {}): string {
  return W[key][lang === "fr" ? "fr" : "en"].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}
