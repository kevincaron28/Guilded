// The shop's words, English and French (ShopPage.tsx). The pieces' own names are in shop.ts.
import type { Lang } from "../i18n";

const S = {
  title: { en: "Shop", fr: "Boutique" },
  coins: { en: "Shinies", fr: "Brillants" },
  owned: { en: "Yours", fr: "À toi" },
  worn: { en: "Worn", fr: "Porté" },
  tabSet: { en: "Outfits", fr: "Tenues" },
  tabExtra: { en: "Extras", fr: "Extras" },
  tabEffect: { en: "Effects", fr: "Effets" },
  tabName: { en: "Names", fr: "Noms" },
  kindSet: { en: "{hero} outfit", fr: "Tenue de {hero}" },
  kindColor: { en: "New color · {of}", fr: "Nouvelle couleur · {of}" },
  kindBack: { en: "Wings · every hero", fr: "Ailes · tous les héros" },
  kindPet: { en: "Companion · every hero", fr: "Compagnon · tous les héros" },
  kindFinish: { en: "Boss finisher · every hero", fr: "Fin de boss · tous les héros" },
  kindTrail: { en: "Trail · every hero", fr: "Sillage · tous les héros" },
  kindPull: { en: "PULL effect · every hero", fr: "Effet de PULL · tous les héros" },
  kindTitle: { en: "Title", fr: "Titre" },
  kindFrame: { en: "Name frame", fr: "Cadre de nom" },
  buy: { en: "Buy · {n}", fr: "Acheter · {n}" },
  sure: { en: "Spend {n}?", fr: "Dépenser {n} ?" },
  sureNote: { en: "Tap again to buy it.", fr: "Touche encore pour l'acheter." },
  worth: { en: "{n} Shinies, about {price}. Or earn them by playing.", fr: "{n} brillants, environ {price}. Ou gagne-les en jouant." },
  needs: { en: "Get {of} first", fr: "Prends d'abord {of}" },
  toGo: { en: "{n} to go", fr: "Il en manque {n}" },
  buyEmbers: { en: "Get it · {n} embers", fr: "Obtenir · {n} braises" },
  short: { en: "{n} embers to go", fr: "Il manque {n} braises" },
  tryIt: { en: "Try it in a fight", fr: "L'essayer en combat" },
  tried: { en: "Tried today. Try it again tomorrow.", fr: "Essayé aujourd'hui. Réessaie demain." },
  wear: { en: "Wear it", fr: "Porter" },
  takeOff: { en: "Take it off", fr: "Retirer" },
  fair: { en: "Looks only: nothing here makes you stronger.", fr: "Du style seulement : rien ici ne te rend plus fort." },
  fairEmbers: { en: "Embers are earned in fights. They are never sold.", fr: "Les braises se gagnent en combat. Elles ne se vendent jamais." },
  // the coins' own side: how to earn them comes first
  back: { en: "Back to the shelves", fr: "Retour aux étagères" },
  earnTitle: { en: "Earn Shinies", fr: "Gagner des brillants" },
  earnBounty: { en: "Each daily bounty", fr: "Chaque prime du jour" },
  earnAll: { en: "All three in a day", fr: "Les trois dans la journée" },
  earnWeekly: { en: "First weekly crypt of the week", fr: "Première crypte de la semaine" },
  earnCalendar: { en: "Every seventh sign-in gift", fr: "Chaque septième cadeau de connexion" },
  earnZone: { en: "Each zone boss, the first time", fr: "Chaque boss de zone, la première fois" },
  packsTitle: { en: "Or buy some", fr: "Ou en acheter" },
  packExtra: { en: "+{n} extra", fr: "+{n} en prime" },
  packsNote: { en: "They never expire, and they only buy looks. Google Play asks before you pay.", fr: "Ils n'expirent jamais et n'achètent que du style. Google Play demande avant de payer." },
  packsLater: { en: "Buying is off right now. Playing always works.", fr: "L'achat est fermé pour l'instant. Jouer marche toujours." },
  below: { en: "A refund took back coins you had spent. You keep the pieces; playing fills it up again.", fr: "Un remboursement a repris des pièces déjà dépensées. Tu gardes tes articles; jouer remplit ta bourse." },
  restore: { en: "Restore my purchases", fr: "Restaurer mes achats" },
  thanks: { en: "They're in your purse. Thank you!", fr: "Ils sont dans ta bourse. Merci !" },
  pending: { en: "Google Play is waiting for the payment.", fr: "Google Play attend le paiement." },
  failed: { en: "The purchase didn't go through. Nothing was charged.", fr: "L'achat n'a pas abouti. Rien n'a été facturé." },
  later: { en: "Paid. Your Shinies arrive as soon as the game reaches its server.", fr: "Payé. Tes brillants arrivent dès que le jeu rejoint son serveur." },
  // after a fight, in the sign-in gifts and on the weekly crypt's door
  gain: { en: "+{n} Shinies", fr: "+{n} brillants" }
} as const;

export const sh = (lang: Lang, key: keyof typeof S, vars: Record<string, string | number> = {}): string =>
  S[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
