// The Me tab's main page (page review 26, 22 December 2026): characters grouped by Discord server with the main first,
// the wishlist's count and first rows. Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import type { MeCharacter } from "./meData";

/** One group per Discord server, in the order the servers first appear; the main first, then alts by level and name. */
export function charactersByServer(characters: MeCharacter[]): { server: string; characters: MeCharacter[] }[] {
  const order: string[] = [];
  const groups = new Map<string, MeCharacter[]>();
  for (const c of characters) {
    const key = c.serverName || "";
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key)!.push(c);
  }
  return order.map((server) => ({
    server,
    characters: [...groups.get(server)!].sort((a, b) => Number(b.isMain) - Number(a.isMain) || (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))
  }));
}

export const WISH_ROWS = 5;
export function firstWishes<T>(list: T[], all: boolean, rows = WISH_ROWS): { shown: T[]; more: number } {
  return all || list.length <= rows ? { shown: list, more: 0 } : { shown: list.slice(0, rows), more: list.length - rows };
}

/** "WISHLIST · 4 ITEMS" from every character's wishlist, or the plain label when it is empty. */
export function wishlistLabel(label: string, count: number, lang: Lang): string {
  if (count <= 0) return label.toUpperCase();
  const items = lang === "fr" ? (count === 1 ? "objet" : "objets") : count === 1 ? "item" : "items";
  return `${label} · ${count} ${items}`.toUpperCase();
}

export const ME_WORDS = {
  more: { en: "More", fr: "Plus" },
  less: { en: "Less", fr: "Moins" },
  open: { en: "Show details", fr: "Voir les détails" },
  showAll: { en: "Show all ({n})", fr: "Tout voir ({n})" },
  signOutTitle: { en: "Sign out of Guilded on this phone?", fr: "Te déconnecter de Guilded sur ce téléphone ?" },
  signOutBody: { en: "You can sign back in from the Windows companion or Discord at any time.", fr: "Tu peux te reconnecter à tout moment avec le compagnon Windows ou Discord." },
  stay: { en: "Stay signed in", fr: "Rester connecté" },
  yesSignOut: { en: "Sign out", fr: "Me déconnecter" },
  noServer: { en: "Other", fr: "Autre" }
} as const;
export const mw = (lang: Lang, key: keyof typeof ME_WORDS, vars?: Record<string, string | number>): string =>
  Object.entries(vars ?? {}).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, String(v)), ME_WORDS[key][lang]);
