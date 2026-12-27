// The shop's words, English and French (ShopPage.tsx). The pieces' own names are in shop.ts.
import type { Lang } from "../i18n";

const S = {
  title: { en: "Shop", fr: "Boutique" },
  owned: { en: "Yours", fr: "À toi" },
  worn: { en: "Worn", fr: "Porté" },
  tabPaid: { en: "Collection", fr: "Collection" },
  tabEmbers: { en: "For embers", fr: "En braises" },
  tabMine: { en: "Mine", fr: "À moi" },
  mineNone: { en: "Nothing here yet. What you buy waits for you here.", fr: "Rien ici pour l'instant. Ce que tu achètes t'attend ici." },
  kindSet: { en: "{hero} outfit", fr: "Tenue de {hero}" },
  kindBack: { en: "Wings · every hero", fr: "Ailes · tous les héros" },
  kindPet: { en: "Companion · every hero", fr: "Compagnon · tous les héros" },
  kindFinish: { en: "Boss finisher · every hero", fr: "Fin de boss · tous les héros" },
  kindTitle: { en: "Title", fr: "Titre" },
  kindFrame: { en: "Name frame", fr: "Cadre de nom" },
  buy: { en: "Buy · {price}", fr: "Acheter · {price}" },
  buyEmbers: { en: "Get it · {n} embers", fr: "Obtenir · {n} braises" },
  short: { en: "{n} embers to go", fr: "Il manque {n} braises" },
  tryIt: { en: "Try it in a fight", fr: "L'essayer en combat" },
  tried: { en: "Tried today. Try it again tomorrow.", fr: "Essayé aujourd'hui. Réessaie demain." },
  wear: { en: "Wear it", fr: "Porter" },
  takeOff: { en: "Take it off", fr: "Retirer" },
  bundle: { en: "All {n} pieces · {price}", fr: "Les {n} articles · {price}" },
  bundleNote: { en: "The whole collection in one purchase.", fr: "Toute la collection en un seul achat." },
  fair: { en: "Looks only: nothing here makes you stronger. You pay once and keep it.", fr: "Du style seulement : rien ici ne te rend plus fort. Tu paies une fois et tu le gardes." },
  fairEmbers: { en: "Embers are earned in fights. They are never sold.", fr: "Les braises se gagnent en combat. Elles ne se vendent jamais." },
  restore: { en: "Restore my purchases", fr: "Restaurer mes achats" },
  thanks: { en: "It's yours. Thank you!", fr: "C'est à toi. Merci !" },
  pending: { en: "Google Play is waiting for the payment.", fr: "Google Play attend le paiement." },
  failed: { en: "The purchase didn't go through. Nothing was charged.", fr: "L'achat n'a pas abouti. Rien n'a été facturé." }
} as const;

export const sh = (lang: Lang, key: keyof typeof S, vars: Record<string, string | number> = {}): string =>
  S[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
