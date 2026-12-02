/**
 * Owner rule (16 Nov 2026): the Alt rank is never promoted. Rank names that mean "alt character", English and French,
 * compared without case or accents: Alt, Alts, Alt (...), Reroll, Rerolls, Re-roll, Twink. The addon keeps a copy
 * of this list (RosterTools.lua, isAltRank); tests/promotion.test.ts and tests/lua/promotion-rework.test.ts pin both.
 */
export const ALT_RANK_NAMES = ["alt", "alts", "reroll", "rerolls", "re-roll", "re-rolls", "twink", "twinks"] as const;
export function isAltRank(rankName: string | null | undefined): boolean {
  if (!rankName) return false;
  const plain = rankName.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  return ALT_RANK_NAMES.some((name) => plain === name || (plain.startsWith(name) && !/^[a-z]/.test(plain.slice(name.length))));
}

/** True when a rank change from `before` to `after` keeps the "since" date: out of an alt rank into a real rank. */
export function keepsDate(before: string | null | undefined, after: string | null | undefined): boolean {
  return isAltRank(before) && !!after && !isAltRank(after);
}
