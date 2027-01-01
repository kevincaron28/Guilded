// Read-only: who would become one row on the public leaderboards if the join of Season 3 (ROADMAP WS18, src/services/one-row.ts) were on,
// and how each score and rank moves. It uses the running season's runs and rules; nothing is written and no season changes.
//
//   npx tsx scripts/one-row-check.ts            the whole list
//   npx tsx scripts/one-row-check.ts --top 30   only players who are in the first 30 of their level range before or after
import { prisma } from "../src/database.js";
import { joinImpact, joinImpactLines } from "../src/services/one-row-impact.js";
import { loadOfficialWindows } from "../src/services/official-seasons.js";
import { prismaLeaderboardStore } from "../src/services/public-leaderboard.js";
import { periodRules, publicSeasons } from "../src/services/public-score.js";

const at = process.argv.indexOf("--top");
const top = at > 0 ? Math.max(1, Number(process.argv[at + 1]) || 25) : null;
try {
  const season = publicSeasons(new Date(), await loadOfficialWindows(prisma))[0]!;
  const runs = (await prismaLeaderboardStore(prisma, () => true, { hideProfiles: true }).runs({ from: season.from, to: season.to })).filter((run) => !run.challenge);
  console.log([`# ${season.label}: players with two rows, read-only`, ...joinImpactLines(joinImpact(runs, periodRules(season), season.from ?? new Date(0)), top)].join("\n"));
} finally {
  await prisma.$disconnect();
}
