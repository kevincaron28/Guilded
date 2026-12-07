// The badge album: one card per achievement, from the member's own stored badges (GET /api/v1/companion/achievements).
// Nothing here is random or purchasable. A card is simply unlocked when the real achievement is earned.

export type CardTier = "bronze" | "silver" | "gold" | "platinum" | "epic" | "legendary";
export interface AlbumCard {
  id: string; name: string; description: string; tier: CardTier; tierLabel: string; tierColor: string;
  set: string; rank: number | null; threshold: number; earnedAt: string | null;
  /** The painted emblem's file name on the site (/badge-art/emblems/<emblem>-128.webp), or null for the plain medal. */
  emblem: string | null;
  /** A secret achievement: while unearned it arrives masked ("???"), and the album counts it as "+N secret". */
  secret?: boolean;
  /** Optional: the category a newer server names (see categoryOf); older servers leave it out. */
  category?: string;
}
export interface Album { cards: AlbumCard[]; earned: number; total: number; hiddenSecrets: number }
export interface AlbumSet { name: string; cards: AlbumCard[]; earned: number }

const TIERS: CardTier[] = ["bronze", "silver", "gold", "platinum", "epic", "legendary"];
const obj = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const text = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const count = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;

/** Defensive: a malformed card is dropped, an unknown tier counts as bronze, and an unreadable colour falls back to grey. */
export function parseAlbum(body: unknown): Album {
  const data = obj(body);
  if (!data || !Array.isArray(data.cards)) throw new Error("The album answer was not understood.");
  const cards = data.cards.flatMap((raw): AlbumCard[] => {
    const c = obj(raw);
    const id = text(c?.id), name = text(c?.name);
    if (!c || !id || !name) return [];
    const tier = TIERS.includes(c.tier as CardTier) ? c.tier as CardTier : "bronze";
    const color = text(c.tierColor);
    return [{
      id, name, description: text(c.description) ?? "", tier, tierLabel: text(c.tierLabel) ?? tier,
      tierColor: color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#8a8a80",
      set: text(c.set) ?? "Guilded", rank: typeof c.rank === "number" ? c.rank : null, threshold: count(c.threshold), earnedAt: text(c.earnedAt),
      emblem: /^[a-z0-9-]{1,40}$/.test(text(c.emblem) ?? "") ? text(c.emblem) : null,
      ...(c.secret === true ? { secret: true } : {}),
      ...(text(c.category) ? { category: text(c.category)! } : {})
    }];
  });
  const hiddenSecrets = cards.filter((card) => card.secret && !card.earnedAt).length;
  return { cards, earned: cards.filter((card) => card.earnedAt).length, total: cards.length - hiddenSecrets, hiddenSecrets };
}

/** Cards grouped by set in catalogue order, earned first inside each set. */
export function groupSets(cards: AlbumCard[], onlyEarned = false): AlbumSet[] {
  const order: string[] = [];
  const by = new Map<string, AlbumCard[]>();
  for (const card of cards) {
    if (onlyEarned && !card.earnedAt) continue;
    if (!by.has(card.set)) { by.set(card.set, []); order.push(card.set); }
    by.get(card.set)!.push(card);
  }
  return order.map((name) => {
    const list = by.get(name)!;
    const sorted = [...list.filter((card) => card.earnedAt), ...list.filter((card) => !card.earnedAt)];
    return { name, cards: sorted, earned: list.filter((card) => card.earnedAt).length };
  });
}

/** A card earned in the last seven days wears a NEW tag. Derived from the date, so nothing is stored on the phone. */
export function isNew(card: AlbumCard, now: number): boolean {
  if (!card.earnedAt) return false;
  const at = Date.parse(card.earnedAt);
  return Number.isFinite(at) && now - at >= 0 && now - at < 7 * 24 * 3600 * 1000;
}

/**
 * Badge categories (owner, 7 December 2026: "categorized and grouped so less scrolling"). The album groups cards by what
 * they measure, not only by set: 116 cards in two sets was one long scroll. Derived from the card id, which is stable
 * forever (src/services/achievements-catalogue.ts), so it works with every bot version; a newer server may send the
 * category itself. An id this list does not know lands in "other" (tests/album-categories.test.ts keeps it empty).
 */
export type BadgeCategory = "dungeons" | "raids" | "pvp" | "levels" | "professions" | "gold" | "community" | "secrets" | "other";
export const CATEGORY_ORDER: readonly BadgeCategory[] = ["dungeons", "raids", "pvp", "levels", "professions", "gold", "community", "secrets", "other"];
const CATEGORY_PREFIXES: readonly [string, BadgeCategory][] = [
  ["dungeon-", "dungeons"],
  ["raids-", "raids"], ["raid-clears-", "raids"], ["ep-", "raids"],
  ["duel-", "pvp"], ["honorable-kills-", "pvp"],
  ["wow-forever-level-", "levels"], ["wow-forever-alts-", "levels"],
  ["wow-forever-profession-", "professions"], ["wow-forever-masters-", "professions"], ["wow-forever-first-300-", "professions"],
  ["wow-forever-rare-recipes-", "professions"], ["crafts-done-", "professions"],
  ["gold-held-", "gold"], ["auction-", "gold"],
  ["messages-", "community"], ["voice-hours-", "community"], ["reactions-", "community"], ["points-", "community"],
  ["active-days-", "community"], ["mvp-weeks-", "community"], ["anniversary-", "community"],
  ["secret-", "secrets"]
];

/** The category of a card: the server's own when it sends a known one, otherwise from the id. */
export function categoryOf(card: Pick<AlbumCard, "id"> & { category?: string }): BadgeCategory {
  if (card.category && (CATEGORY_ORDER as readonly string[]).includes(card.category)) return card.category as BadgeCategory;
  return CATEGORY_PREFIXES.find(([prefix]) => card.id.startsWith(prefix))?.[1] ?? "other";
}

export interface AlbumCategory { category: BadgeCategory; cards: AlbumCard[]; earned: number; total: number }

/**
 * Cards grouped by category in CATEGORY_ORDER, earned first then catalogue order (so a ladder reads as "done, next").
 * `total` counts every card of the category, a hidden secret too (the Secrets group reads 0/1, not 0/0). Empty categories are left out.
 */
export function groupCategories(cards: AlbumCard[], onlyEarned = false): AlbumCategory[] {
  const by = new Map<BadgeCategory, AlbumCard[]>();
  for (const card of cards) {
    const category = categoryOf(card);
    if (!by.has(category)) by.set(category, []);
    by.get(category)!.push(card);
  }
  return CATEGORY_ORDER.flatMap((category): AlbumCategory[] => {
    const all = by.get(category) ?? [];
    const earned = all.filter((card) => card.earnedAt);
    const shown = onlyEarned ? earned : [...earned, ...all.filter((card) => !card.earnedAt)];
    if (shown.length === 0) return [];
    return [{ category, cards: shown, earned: earned.length, total: all.length }];
  });
}

/** The most recently unlocked cards, newest first (the Me tab's badge summary). */
export function latestEarned(cards: AlbumCard[], count = 3): AlbumCard[] {
  return cards.filter((card) => card.earnedAt).sort((a, b) => Date.parse(b.earnedAt!) - Date.parse(a.earnedAt!)).slice(0, count);
}

/** A progression's key: the id without its step number ("messages-500" -> "messages"); a one-off card is its own ladder. */
export const ladderOf = (id: string) => id.replace(/-\d+$/, "");

/**
 * Splits a category's cards into what shows at once (every unlocked card and the next locked step of each ladder) and
 * the later locked steps, which wait behind "Show N more". Order inside each part is kept.
 */
export function nextSteps(cards: AlbumCard[]): { now: AlbumCard[]; later: AlbumCard[] } {
  const seen = new Set<string>();
  const now: AlbumCard[] = [], later: AlbumCard[] = [];
  for (const card of cards) {
    if (card.earnedAt) { now.push(card); continue; }
    const ladder = ladderOf(card.id);
    if (seen.has(ladder)) later.push(card); else { seen.add(ladder); now.push(card); }
  }
  return { now, later };
}
