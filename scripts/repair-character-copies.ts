// Owner-only, once: puts away the second stored copy of a character ("Lebowski" beside "Lebowski Holyroller", or one name under two realm
// spellings). See src/services/character-copy-repair.ts. Without --apply nothing is written.
//
//   npx tsx scripts/repair-character-copies.ts                              dry run: every copy, its professions and the row that stays
//   npx tsx scripts/repair-character-copies.ts --name Lebowski              only characters whose name starts with this (dry run or --apply)
//   npx tsx scripts/repair-character-copies.ts --apply --backup FILE        writes FILE first, then unlinks the old copies (nothing is deleted)
//   npx tsx scripts/repair-character-copies.ts --undo FILE                  dry run of the way back
//   npx tsx scripts/repair-character-copies.ts --undo FILE --apply          links them again
//
// Apply it only once the bot with character-copies.ts is live: an older bot makes the copy again from an old saved file.
import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "../src/database.js";
import { copyBackup, loadCopies, planCopies, putCopiesAway, readCopyBackup, undoCopies, type StoredCopy } from "../src/services/character-copy-repair.js";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => { const next = args[args.indexOf(`--${name}`) + 1]; return flag(name) && next && !next.startsWith("--") ? next : ""; };
for (const arg of args) if (arg.startsWith("--") && !["--apply", "--backup", "--undo", "--name"].includes(arg)) throw new Error(`Unknown option ${arg}`);
const apply = flag("apply"), wanted = value("name").toLowerCase();
if (flag("name") && !wanted) throw new Error("--name needs the start of a character name.");
const day = (date: Date | null | undefined) => date ? date.toISOString().slice(0, 16) : "no date";
const line = (row: StoredCopy) => `"${row.name}" realm "${row.realm}" level ${row.level ?? "?"}${row.isMain ? " MAIN" : ""} shown "${row.displayName ?? ""}" game id ${row.wowId != null ? "yes" : "no"}, `
  + `professions of ${day(row.professionsUpdatedAt)}: ${row.professions.map((skill) => `${skill.profession} ${skill.skillLevel}`).join(", ") || "none"}`;

try {
  if (flag("undo")) {
    if (!value("undo")) throw new Error("--undo needs the backup file.");
    const backup = readCopyBackup(readFileSync(value("undo"), "utf8"));
    const count = await undoCopies(prisma, backup, apply);
    console.log(`${apply ? "Linked again" : "DRY RUN: would link again"}: ${count} of the ${backup.copies.length} copies in the backup of ${backup.at}.${apply ? "" : " Add --apply to write."}`);
  } else {
    if (apply && !value("backup")) throw new Error("--apply needs --backup FILE: the list that --undo reads.");
    const plan = planCopies((await loadCopies(prisma)).filter((row) => row.name.toLowerCase().startsWith(wanted)));
    console.log(`${apply ? "APPLY" : "DRY RUN"}: ${plan.copies.length} old cop${plan.copies.length === 1 ? "y" : "ies"} to put away, ${plan.review.length} left for a person to look at.`);
    for (const { old, keep } of plan.copies) console.log(`  old  ${old.id} ${line(old)}\n  stay ${keep.id} ${line(keep)}`);
    for (const { row, reason } of plan.review) console.log(`  LEFT ALONE (${reason}${row.uses.length ? `: ${row.uses.join(", ")}` : ""}) ${row.id} ${line(row)}`);
    if (apply && plan.copies.length) {
      // "wx": an earlier backup is never overwritten. It is read back before the first write to the database.
      writeFileSync(value("backup"), JSON.stringify(await copyBackup(prisma, plan.copies), null, 2), { flag: "wx" });
      const saved = readCopyBackup(readFileSync(value("backup"), "utf8"));
      if (saved.copies.length !== plan.copies.length) throw new Error("The backup could not be read back; nothing was changed.");
      const { done, skipped } = await putCopiesAway(prisma, saved.copies);
      console.log(`Put away: ${done.length}. Skipped because they changed meanwhile: ${skipped.length}${skipped.length ? ` (${skipped.join(", ")})` : ""}.`);
      console.log(`Way back: npx tsx scripts/repair-character-copies.ts --undo ${value("backup")} --apply`);
    } else if (!apply) console.log("Nothing was written. Add --apply --backup FILE to put them away.");
  }
} finally {
  await prisma.$disconnect();
}
