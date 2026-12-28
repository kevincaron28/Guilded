// Owner-only, once: shows the public runs that were hidden because two copies spelled the realm differently ("Forever", "WoW Forever").
// See src/services/public-run-repair.ts. Without --apply nothing is written.
//
//   npx tsx scripts/repair-realm-disputes.ts                                   dry run: lists the runs of the running season it would show
//   npx tsx scripts/repair-realm-disputes.ts --all-seasons                     dry run: finished seasons too (their public boards would change)
//   npx tsx scripts/repair-realm-disputes.ts --apply --backup FILE             writes FILE first, then shows the runs (add --all-seasons for every season)
//   npx tsx scripts/repair-realm-disputes.ts --undo FILE                       dry run of the way back: how many runs would be hidden again
//   npx tsx scripts/repair-realm-disputes.ts --undo FILE --apply               hides the runs of FILE again
//
// Run it only once the bot with the realm fix is live: an older bot would hide a run again at the next copy it receives. The only change is
// PublicRun.status; times, players, reports and confirmations stay as stored. The website follows within its cache time.
import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "../src/database.js";
import { disputedRuns, readRepairBackup, repairable, repairBackup, showRepairedRuns, undoRepair, type DisputedRun } from "../src/services/public-run-repair.js";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => { const next = args[args.indexOf(`--${name}`) + 1]; return flag(name) && next && !next.startsWith("--") ? next : ""; };
for (const arg of args) if (arg.startsWith("--") && !["--apply", "--all-seasons", "--backup", "--undo"].includes(arg)) throw new Error(`Unknown option ${arg}`);
const apply = flag("apply"), allSeasons = flag("all-seasons");
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const line = (run: DisputedRun) => `  ${run.id}  ${run.endedAt.toISOString().slice(0, 16)}  ${run.season.padEnd(10)}  ${clock(run.durationSec).padStart(6)}  ${run.dungeon.padEnd(34)}  ${run.shownAs}  [${run.party.join(", ")}]`;

try {
  if (flag("undo")) {
    if (!value("undo")) throw new Error("--undo needs the backup file.");
    const backup = readRepairBackup(readFileSync(value("undo"), "utf8"));
    const count = await undoRepair(prisma, backup, apply);
    console.log(`${apply ? "Hid" : "DRY RUN: would hide"} ${count} of the ${backup.runs.length} run(s) in the backup of ${backup.at}.${apply ? "" : " Add --apply to write."}`);
  } else {
    if (apply && !value("backup")) throw new Error("--apply needs --backup FILE: the list that --undo reads.");
    const runs = await disputedRuns(prisma);
    const chosen = repairable(runs, allSeasons);
    const count = (verdict: DisputedRun["verdict"]) => runs.filter((run) => run.verdict === verdict).length;
    console.log(`${apply ? "APPLY" : "DRY RUN"}: ${runs.length} disputed run(s): ${count("realm-only")} only by the realm's spelling, ${count("real")} real disagreement(s), ${count("unreadable")} unreadable, ${count("other")} for another reason.`);
    const later = repairable(runs, true).length - chosen.length;
    if (later) console.log(`${later} of them ended in a finished season and are left out (--all-seasons includes them).`);
    console.log(`${apply ? "Showing" : "Would show"} ${chosen.length} run(s):`);
    for (const run of chosen) console.log(line(run));
    if (apply && chosen.length) {
      // "wx": an earlier backup is never overwritten. It is read back before the first write to the database.
      writeFileSync(value("backup"), JSON.stringify(repairBackup(chosen, new Date()), null, 2), { flag: "wx" });
      const saved = readRepairBackup(readFileSync(value("backup"), "utf8"));
      if (saved.runs.length !== chosen.length) throw new Error("The backup could not be read back; nothing was changed.");
      const { shown, skipped } = await showRepairedRuns(prisma, saved.runs.map((run) => run.id));
      console.log(`Shown: ${shown.length}. Skipped because they changed meanwhile: ${skipped.length}${skipped.length ? ` (${skipped.join(", ")})` : ""}.`);
      console.log(`Way back: npx tsx scripts/repair-realm-disputes.ts --undo ${value("backup")} --apply`);
    } else if (!apply) console.log("Nothing was written. Add --apply --backup FILE to show them.");
  }
} finally {
  await prisma.$disconnect();
}
