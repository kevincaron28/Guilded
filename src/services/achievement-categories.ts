// Website pick WP9 (23 December 2026, from phone PR #1864): the badge categories the phone album uses (mobile/src/album.ts), so the
// website's "Next up" names the same groups. A category comes from the achievement id; anything unknown is "other". Pure.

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

export const badgeCategoryOf = (id: string): BadgeCategory => CATEGORY_PREFIXES.find(([prefix]) => id.startsWith(prefix))?.[1] ?? "other";

export const CATEGORY_LABEL: Record<BadgeCategory, { en: string; fr: string }> = {
  dungeons: { en: "Dungeons", fr: "Donjons" }, raids: { en: "Raids", fr: "Raids" }, pvp: { en: "PvP", fr: "JcJ" }, levels: { en: "Levels", fr: "Niveaux" },
  professions: { en: "Professions", fr: "Métiers" }, gold: { en: "Gold", fr: "Or" }, community: { en: "Community", fr: "Communauté" },
  secrets: { en: "Secrets", fr: "Secrets" }, other: { en: "Other", fr: "Autres" }
};

export interface BadgeState { id: string; tier: string; earnedAt: Date | null; value: number; threshold: number;
  /** A secret not earned yet: never a "next up" (its name and goal stay hidden). */
  masked?: boolean;
  /** False for a lower rung of the same ladder still locked (the next up is the lowest locked rung). */
  ready?: boolean }

/**
 * The next badge to earn in each category already started (a badge earned there, or progress on one), in CATEGORY_ORDER, at most
 * `max`: the closest to done (progress over its goal), then catalogue order. Masked secrets and rungs above a locked one never show.
 */
export function nextUpByCategory<T extends BadgeState>(badges: readonly T[], max = 6): { category: BadgeCategory; badge: T }[] {
  const started = new Set<BadgeCategory>();
  for (const badge of badges) if (badge.earnedAt || badge.value > 0) started.add(badgeCategoryOf(badge.id));
  const out: { category: BadgeCategory; badge: T }[] = [];
  for (const category of CATEGORY_ORDER) {
    if (!started.has(category) || out.length >= max) continue;
    let best: T | null = null, bestShare = -1;
    for (const badge of badges) {
      if (badge.earnedAt || badge.masked || badge.ready === false || badgeCategoryOf(badge.id) !== category) continue;
      const share = badge.threshold > 0 ? Math.min(badge.value / badge.threshold, 1) : 0;
      if (share > bestShare) { best = badge; bestShare = share; }
    }
    if (best) out.push({ category, badge: best });
  }
  return out;
}

const TIER_ORDER = ["legendary", "epic", "platinum", "gold", "silver", "bronze"];
/** Unlocked badges counted by tier, highest tier first; tiers with none are left out. */
export function tierCounts(badges: readonly Pick<BadgeState, "tier" | "earnedAt">[]): { tier: string; n: number }[] {
  const by = new Map<string, number>();
  for (const badge of badges) if (badge.earnedAt) by.set(badge.tier, (by.get(badge.tier) ?? 0) + 1);
  const rank = (tier: string) => { const i = TIER_ORDER.indexOf(tier); return i < 0 ? TIER_ORDER.length : i; };
  return [...by].map(([tier, n]) => ({ tier, n })).sort((a, b) => rank(a.tier) - rank(b.tier));
}

/** The last `count` unlocked badges, newest first (the same day keeps catalogue order). */
export function recentlyUnlocked<T extends Pick<BadgeState, "earnedAt">>(badges: readonly T[], count = 10): T[] {
  return badges.map((badge, i) => ({ badge, i })).filter(({ badge }) => badge.earnedAt)
    .sort((a, b) => b.badge.earnedAt!.getTime() - a.badge.earnedAt!.getTime() || a.i - b.i).slice(0, count).map(({ badge }) => badge);
}
