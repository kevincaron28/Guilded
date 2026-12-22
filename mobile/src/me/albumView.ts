// The badge album's extras (page review 28, 22 December 2026): next up, tiers at a glance, recently unlocked, search,
// share and sort. Pure, so it is tested without the screen.
import type { Lang } from "../i18n";
import { CATEGORY_ORDER, categoryOf, latestEarned, type AlbumCard, type BadgeCategory, type CardTier } from "../album";

const TIER_ORDER: CardTier[] = ["legendary", "epic", "platinum", "gold", "silver", "bronze"];
const tierRank = (tier: CardTier) => { const i = TIER_ORDER.indexOf(tier); return i < 0 ? TIER_ORDER.length : i; };
const masked = (card: AlbumCard) => card.secret === true && !card.earnedAt;

/** The next locked card of each category already started (catalogue order), at most `max`. Masked secrets are skipped. */
export function nextUp(cards: AlbumCard[], max = 4): { category: BadgeCategory; card: AlbumCard }[] {
  const started = new Set<BadgeCategory>();
  for (const card of cards) if (card.earnedAt) started.add(categoryOf(card));
  const out: { category: BadgeCategory; card: AlbumCard }[] = [];
  for (const category of CATEGORY_ORDER) {
    if (!started.has(category)) continue;
    const next = cards.find((card) => !card.earnedAt && !masked(card) && categoryOf(card) === category);
    if (next) out.push({ category, card: next });
    if (out.length >= max) break;
  }
  return out;
}

/** Unlocked cards counted by tier, highest tier first, with the label and colour the server sent. */
export function tierCounts(cards: AlbumCard[]): { tier: CardTier; label: string; color: string; n: number }[] {
  const by = new Map<CardTier, { tier: CardTier; label: string; color: string; n: number }>();
  for (const card of cards) {
    if (!card.earnedAt) continue;
    const seen = by.get(card.tier);
    if (seen) seen.n += 1; else by.set(card.tier, { tier: card.tier, label: card.tierLabel, color: card.tierColor, n: 1 });
  }
  return [...by.values()].sort((a, b) => tierRank(a.tier) - tierRank(b.tier));
}

export const recentUnlocked = (cards: AlbumCard[], count = 10) => latestEarned(cards, count);

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Cards whose name or "how to earn" holds every word typed (accents and case ignored). Masked secrets never match. */
export function searchCards(cards: AlbumCard[], query: string): AlbumCard[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return cards.filter((card) => !masked(card) && words.every((word) => fold(`${card.name} ${card.description}`).includes(word)));
}

export type AlbumSort = "usual" | "newest" | "tier";
/** Usual keeps the album's order; newest puts unlocked cards newest first; tier puts higher tiers first. Locked cards stay last for newest. */
export function sortCards(cards: AlbumCard[], sort: AlbumSort): AlbumCard[] {
  if (sort === "usual") return cards;
  if (sort === "newest") {
    const earned = cards.filter((c) => c.earnedAt).sort((a, b) => Date.parse(b.earnedAt!) - Date.parse(a.earnedAt!));
    return [...earned, ...cards.filter((c) => !c.earnedAt)];
  }
  return [...cards].sort((a, b) => Number(Boolean(b.earnedAt)) - Number(Boolean(a.earnedAt)) || tierRank(a.tier) - tierRank(b.tier));
}

export function badgeShareText(card: AlbumCard, lang: Lang): string {
  return lang === "fr" ? `J'ai débloqué « ${card.name} » (${card.tierLabel}) dans Guilded.` : `I unlocked "${card.name}" (${card.tierLabel}) in Guilded.`;
}

export const ALBUM_WORDS = {
  nextUp: { en: "Next up", fr: "Prochains" },
  recent: { en: "RECENTLY UNLOCKED", fr: "DÉBLOQUÉS RÉCEMMENT" },
  search: { en: "Find a badge", fr: "Trouver un badge" },
  noMatch: { en: "No badge matches.", fr: "Aucun badge ne correspond." },
  share: { en: "Share", fr: "Partager" },
  usual: { en: "Album order", fr: "Ordre de l'album" },
  newest: { en: "Newest", fr: "Plus récents" },
  tier: { en: "By tier", fr: "Par rang" }
} as const;
export const aw = (lang: Lang, key: keyof typeof ALBUM_WORDS): string => ALBUM_WORDS[key][lang];
