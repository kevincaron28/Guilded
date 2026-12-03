// One-off repair (E2E sync check, 3 December 2026): guild duels reach the global duel ladder only when an upload counts them
// for the first time (addon-import.ts, mirrorGuildDuels on duels.fresh). Duels counted before that mirror existed, or in an upload
// whose mirror step failed, never reached it: the owner's Cheech vs Blunt Cruising duel (13 Nov) is on the guild board but not on
// /leaderboards/duels/. This sends every counted, non-archived guild duel since --since through the same mirrorGuildDuels, as its
// own reporter (DuelResult.reporterId). Replays are recognised by recordGlobalDuels, so running it twice changes nothing.
//
//   npx tsx scripts/backfill-guild-duel-mirror.ts                       dry run: does the work in a transaction, prints, rolls it back
//   npx tsx scripts/backfill-guild-duel-mirror.ts --apply               writes
//   npx tsx scripts/backfill-guild-duel-mirror.ts --since 2026-11-13    from this date (default: 13 November 2026, the ladders' start)
//   npx tsx scripts/backfill-guild-duel-mirror.ts --guild <guildId>     one guild only
// Never starts the bot and posts nothing.
import { createPrismaClient } from "../src/database.js";
import { mirrorGuildDuels } from "../src/services/duel-global.js";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const apply = process.argv.includes("--apply");
const since = new Date(arg("--since") ?? "2026-11-13T00:00:00Z");
if (Number.isNaN(since.getTime())) throw new Error("--since is not a date");
const onlyGuild = arg("--guild");

class DryRun extends Error {}
const prisma = createPrismaClient();
const duels = await prisma.duelResult.findMany({
  where: { counted: true, archived: false, endedAt: { gte: since }, reporterId: { not: null }, ...(onlyGuild ? { guildId: onlyGuild } : {}) },
  orderBy: { endedAt: "asc" },
  select: { guildId: true, winnerId: true, loserId: true, winnerCharacter: true, loserCharacter: true, winnerLevel: true, loserLevel: true, reason: true, endedAt: true, reporterId: true }
});
const byGuild = new Map<string, typeof duels>();
for (const duel of duels) byGuild.set(duel.guildId, [...(byGuild.get(duel.guildId) ?? []), duel]);
console.log(`${apply ? "" : "[dry run] "}${duels.length} counted guild duel(s) since ${since.toISOString().slice(0, 10)} in ${byGuild.size} guild(s).`);

const totals = { recorded: 0, replays: 0, rejected: 0, held: 0 };
try {
  await prisma.$transaction(async (tx) => {
    for (const [guildId, rows] of byGuild) {
      const guild = await tx.guild.findUnique({ where: { id: guildId }, select: { wowSpace: { select: { name: true, realm: true } } } });
      const memberIds = [...new Set(rows.flatMap((row) => [row.winnerId, row.loserId]))];
      const characters = await tx.character.findMany({ where: { memberId: { in: memberIds } }, select: { memberId: true, name: true, className: true, member: { select: { raceHidden: true, isTest: true } } } });
      const hidden = new Set(characters.filter((c) => c.member.raceHidden || c.member.isTest).map((c) => c.memberId));
      const classOf = (memberId: string, name: string) => characters.find((c) => c.memberId === memberId && c.name.toLowerCase() === name.toLowerCase())?.className ?? null;
      const reporters = new Map<string, typeof rows>();
      for (const row of rows) reporters.set(row.reporterId!, [...(reporters.get(row.reporterId!) ?? []), row]);
      for (const [reporterMemberId, own] of reporters) {
        const result = await mirrorGuildDuels(tx, { guildId, guildName: guild?.wowSpace?.name ?? null, realm: guild?.wowSpace?.realm ?? "", reporterMemberId, hidden, classOf }, own);
        for (const key of ["recorded", "replays", "rejected", "held"] as const) totals[key] += result[key];
        console.log(`  guild ${guildId} reporter ${reporterMemberId}: ${own.length} duel(s), ${result.recorded} new, ${result.replays} already there, ${result.rejected} refused, ${result.held} held`);
      }
    }
    if (!apply) throw new DryRun();
  }, { timeout: 120_000 });
} catch (error) {
  if (!(error instanceof DryRun)) throw error;
}
console.log(`${apply ? "Done" : "[dry run, rolled back]"}: ${totals.recorded} new on the global ladder, ${totals.replays} already there, ${totals.rejected} refused (hidden, test or not a side), ${totals.held} held for review.`);
await prisma.$disconnect();
