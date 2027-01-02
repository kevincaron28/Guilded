// Read only: who on the upcoming raids is known to be under the raid's level (src/services/raid-level.ts), and whose level is not
// known well enough to say. Run before the rule goes live, so the owner sees who it would mark: npm run raids:level-check
import { prisma as db } from "../src/database.js";
import { guildEdition } from "../src/services/game-edition.js";
import { gameNamesOf } from "../src/services/calendar-sync.js";
import { raidLevelMarks, raidLevelOf } from "../src/services/raid-level.js";

const now = new Date();
const raids = await db.raid.findMany({ where: { status: "PLANNED", isTest: false, scheduledAt: { gte: now } }, orderBy: { scheduledAt: "asc" }, select: { id: true, guildId: true, title: true, scheduledAt: true, calendarUnlinked: true,
  guild: { select: { name: true } }, signups: { where: { status: { not: "CANCELLED" } }, select: { memberId: true, characterId: true, status: true, characterName: true, member: { select: { displayName: true } } } } } });
let marked = 0;
for (const raid of raids) {
  const edition = await guildEdition(db, raid.guildId), wanted = raidLevelOf(raid.title, edition);
  const head = `${raid.guild.name} · ${raid.title} · ${raid.scheduledAt.toISOString().slice(0, 16)}Z`;
  if (!wanted) { console.log(`${head}: no minimum (the title names no raid with one)`); continue; }
  const low = await raidLevelMarks(db, raid.guildId, raid.title, edition, raid.signups, gameNamesOf(raid.calendarUnlinked), now);
  console.log(`${head}: level ${wanted.min}, ${raid.signups.length} on Discord, ${gameNamesOf(raid.calendarUnlinked).length} in game only, ${low?.levels.size ?? 0} under`);
  for (const [id, level] of low?.levels ?? []) {
    const signup = raid.signups.find(row => row.memberId === id);
    console.log(`  ${signup ? `${signup.characterName ?? signup.member.displayName} (${signup.status})` : `${id.slice(5)} (in game)`}: level ${level}`);
    marked++;
  }
}
console.log(`${raids.length} upcoming raids, ${marked} marks. Nothing was changed.`);
await db.$disconnect();
