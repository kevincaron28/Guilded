// Preview branch only: made-up runs on an empty database, graded by today's version, by the update, and by today's version again.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createPrismaClient } from "../src/database.js";
import { regradeRoleGrades } from "../src/services/role-grades.js";

const step = process.argv[2], db = createPrismaClient() as any, now = new Date("2026-12-31T12:00:00Z");
const classes = ["PALADIN", "WARLOCK", "ROGUE", "MAGE", "DRUID"];
const grades = async () => (await db.dungeonRunPlayer.findMany({ select: { character: true, roleGrade: true, roleGradeOf: true }, orderBy: { character: "asc" } })).map((p: any) => `${p.character}:${p.roleGrade}:${p.roleGradeOf}`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const must = (ok: boolean, text: string) => { if (!ok) throw new Error(`NOT OK: ${text}`); console.log(`ok: ${text}`); };
const columns = async () => Number((await db.$queryRawUnsafe(`select count(*)::int as n from information_schema.columns where table_name='DungeonRunPlayer' and column_name='roleGradeClassOf'`))[0].n);
/** Everything of a row but its grades. */
const rest = async () => createHash("sha256").update(JSON.stringify(await db.$queryRawUnsafe(`select to_jsonb(p) - 'roleGrade' - 'roleGradeOf' - 'roleGradeClassOf' as row from "DungeonRunPlayer" p order by id`))).digest("hex");
try {
  if (step === "seed") {
    await db.guild.create({ data: { id: "1", discordId: "1", name: "Made up" } });
    await db.officialSeason.create({ data: { number: 2, name: "Made up", gameEdition: "forever", startsAt: new Date("2026-12-09T23:00:00Z") } });
    for (let i = 0; i < 40; i += 1) await db.dungeonRun.create({ data: { guildId: "1", runRef: `r${i}`, instanceId: 329, dungeonName: "Made up", state: "COMPLETED", protocolVersion: 2, valid: true, durationSec: 1800 + i * 10, meterSec: 1200,
      endedAt: new Date(Date.UTC(2026, 11, 12, i)), players: { create: [
        { character: `T${i}`, class: i % 2 ? "WARRIOR" : "PALADIN", role: "TANK", presentSec: 1800, deaths: 0, meterTaken: 300_000 + i * 900, meterInterrupts: i % 2 ? i % 7 : 0, meterDamage: 1 },
        { character: `H${i}`, class: i % 2 ? "PRIEST" : "DRUID", role: "HEALER", presentSec: 1800, deaths: 0, meterHealing: 200_000 + i * 2000, meterTaken: 50_000, meterDispels: i % 5 },
        ...[0, 1, 2].map((n) => ({ character: `D${i}-${n}`, class: classes[(i + n) % 5], role: "DPS", presentSec: 1800, deaths: 0, meterDamage: 300_000 + ((i * 7 + n * 13) % 40) * 4000, meterTaken: 40_000, meterInterrupts: [2, 3].includes((i + n) % 5) ? 1 + (i % 9) : 0 }))] } } });
    console.log(await regradeRoleGrades(db, now));
    must(await columns() === 0, "the column is not there yet");
    writeFileSync("/tmp/before.json", JSON.stringify({ grades: await grades(), rest: await rest() }));
  } else {
    const before = JSON.parse(readFileSync("/tmp/before.json", "utf8"));
    must(await columns() === 1, "the column is there");
    must(await rest() === before.rest, "nothing else in the player rows changed");
    if (step === "next") {
      must(same(await grades(), before.grades), "the start alone changes no grade");
      console.log(await regradeRoleGrades(db, now));
      must(!same(await grades(), before.grades), "the first regrade writes the new grades");
      must(await db.dungeonRunPlayer.count({ where: { roleGrade: { not: null }, roleGradeClassOf: null } }) === 0, "every graded row says how many runs of its class compared");
    } else {
      console.log(await regradeRoleGrades(db, now));
      must(same(await grades(), before.grades), "today's version writes its own grades again, all the same as before");
    }
    must(await rest() === before.rest, "still nothing else changed");
  }
} finally { await db.$disconnect(); }
