// Which generated pages stay out of Google's index (AdSense "low value content", refused again 22 December 2026).
// Search Console showed about 4,560 indexed pages, nearly all of them made from data: one page per guild's dungeon
// board, per character and per run, plus every filter combination of the leaderboards (?dungeon=…&bracket=…).
// AdSense judges the site by them, and they drown the guides and articles. They stay public, linked and shareable;
// they only carry <meta name="robots" content="noindex">. The main boards (/leaderboards/guilds/, /dungeons/, …),
// guild pages a guild writes itself (guild-page.ts) and every guide and article stay indexable. Since 31 December 2026 a guild has one page:
// what it wrote shows on /leaderboards/guild/<slug>, where /g/<slug>/ leads, so that one board page is indexable (`written`) without filters.

/** Query keys that never make a different page: the language switch, source tags (?ref=curseforge, utm_*) and the
 * edition the Cloudflare Worker adds to every /forever/ page it forwards (worker/index.mjs sets ?edition=forever). */
const isNeutralKey = (key: string) => key === "lang" || key === "ref" || key === "edition" || key.startsWith("utm_");

/** One page per guild, character or run on the leaderboards, and one per public player profile. */
const GENERATED_LEAF = /^\/(?:leaderboards\/(?:guild|character|run)\/[^/]+(?:\/.*)?|players\/[^/]+\/?)$/;

/** Sections whose filtered or paginated variants are the same board again with fewer rows. */
const FILTERED_SECTIONS = /^\/(?:leaderboards|players|recruitment)(?:\/|$)/;

/** `written`: a guild's page that its officers published. True when a bot-served page should carry noindex: a generated leaf page, or a board seen through filters or a page number. */
export function generatedPageNoindex(path: string, query: URLSearchParams, written = false): boolean {
  const bare = path.split("?")[0] || "/";
  if (!written && GENERATED_LEAF.test(bare)) return true;
  if (!FILTERED_SECTIONS.test(bare)) return false;
  for (const key of query.keys()) if (!isNeutralKey(key)) return true;
  return false;
}
