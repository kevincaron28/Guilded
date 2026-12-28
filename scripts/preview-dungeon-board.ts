// Draws the dungeon rankings post (card and text) with made-up names, today's look beside the new one, for design review.
// Usage: npx tsx scripts/preview-dungeon-board.ts [outDir]   (writes PNG cards and post-*.json; scripts/preview-dungeon-board.mjs frames them)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { drawDungeonBoard } from "../src/services/card-dungeon-board.js";
import { assertCardRules } from "../src/services/card-kit.js";
import { bestRunsEmbed, newestRecordsEmbed } from "../src/services/dungeon-best-runs.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { boardGuideEmbed, dungeonBoardCard, dungeonSeasonCard, type BoardEntry } from "../src/services/dungeon-leaderboard.js";
import { ratingEmbed } from "../src/services/dungeon-rating.js";
import { altTextOf } from "../src/services/score-card.js";
import { buildClassBook } from "../src/services/ladder-classes.js";
import { scoreCardPng } from "../src/services/score-card.js";

const out = process.argv[2] ?? "dungeon-board-preview";
mkdirSync(out, { recursive: true });
const at = new Date("2026-12-28T12:20:00Z"), zone = "America/Toronto";
const BRACKETS = [{ key: "15-29", min: 15, max: 29, bestCount: 5 }, { key: "30-44", min: 30, max: 44, bestCount: 5 }, { key: "45-59", min: 45, max: 59, bestCount: 4 }, { key: "60", min: 60, max: 60, bestCount: 8 }];
type Sample = [name: string, cls: string, role: BoardEntry["role"], points: number, counted: number];
const SAMPLE: Record<string, Sample[]> = {
  "60": [["Aldric Stonehelm", "Paladin", "TANK", 2031, 8], ["Mélodie Dawnwhistle", "Priest", "HEALER", 1874, 8], ["Tobias Rook", "Mage", "DPS", 1692, 7], ["Garrick Ashvale", "Warrior", "DPS", 1540, 7],
    ["Éloïse Brightwater-Lavoie", "Druid", "HEALER", 1388, 6], ["Dunmar Ironvale", "Hunter", "DPS", 1120, 5], ["Nessa Quillfeather", "Warlock", "DPS", 903, 4], ["Orrin Mossgrove", "Shaman", "HEALER", 688, 3], ["Petra Hollowell", "Rogue", "DPS", 455, 2], ["Bram Coldbrook", "Warrior", "TANK", 231, 1]],
  "45-59": [["Ysolde Marrow", "Mage", "DPS", 861, 4], ["Corvin Thistle", "Rogue", "DPS", 742, 4], ["Hilda Rainsong", "Shaman", "HEALER", 598, 3], ["Fenwick Oakes", "Hunter", "DPS", 402, 2], ["Talia Emberfall", "Priest", "HEALER", 201, 1]],
  "30-44": [["Sela Brightwater", "Druid", "TANK", 954, 5], ["Joran Frostmantle", "Warlock", "DPS", 611, 3], ["Kaëlle Morneplume", "Paladin", "HEALER", 377, 2], ["Lysander Vex", "Mage", "DPS", 190, 1]],
  "15-29": [["Rurik Deepdelve", "Warrior", "TANK", 1012, 5], ["Wren Halloway", "Hunter", "DPS", 583, 3], ["Isolde Fairwind", "Priest", "HEALER", 214, 1]]
};
const entries: BoardEntry[] = Object.entries(SAMPLE).flatMap(([bracket, rows]) => rows.map(([name, , role, points, counted]) => ({ key: `${bracket}:${name}`, name, points, bracket, role, counted, best: BRACKETS.find(b => b.key === bracket)!.bestCount })));
const book = buildClassBook(Object.values(SAMPLE).flat().map(([name, className]) => ({ name, className })));
const moves = new Map<string, number | "new">([["60:Tobias Rook", 1], ["60:Garrick Ashvale", -1], ["60:Dunmar Ironvale", 2], ["60:Nessa Quillfeather", -1], ["45-59:Corvin Thistle", 1], ["30-44:Joran Frostmantle", "new"]]);
const p = Object.values(SAMPLE).flat().map(row => row[0]);
const party = (...i: number[]) => i.map(n => p[n % p.length]!);
// Times close to the public Season 2 boards; the parties are the made-up names above.
const runs = ([[389, "Ragefire Chasm", 1105], [2999, "Ruins of Lordaeron", 1290], [36, "The Deadmines", 1935], [33, "Shadowfang Keep", 1988], [48, "Blackfathom Deeps", 2210], [90, "Gnomeregan", 3405], [47, "Razorfen Kraul", 2042], [129, "Souilles de Tranchebauge", 2514], [70, "Uldaman", 3120],
  [209, "Zul'Farrak", 2196], [349, "Maraudon", 4099], [2994, "Alcaz Prison", 1530], [109, "Sunken Temple", 2835], [289, "Scholomance", 2169], [229, "Blackrock Spire", 2440], [429, "Dire Maul", 1512], [329, "Stratholme", 1845]] as [number, string, number][])
  .map(([instanceId, dungeonName, durationSec], i) => ({ instanceId, dungeonName, difficultyId: 1, durationSec, endedAt: new Date(at.getTime() + i * 60_000), players: party(i, i + 3, i + 7, i + 12, i + 16) }));
const bosses = ([["Darkmaster Gandling", "Scholomance", 71], ["Baron Rivendare", "Stratholme", 64], ["Princess Theradras", "Maraudon", 92], ["Chief Ukorz Sandscalp", "Zul'Farrak", 58], ["Shade of Eranikus", "Sunken Temple", 83], ["Archmage Arugal", "Shadowfang Keep", 47], ["Mekgineer Thermaplugg", "Gnomeregan", 96]] as [string, string, number][])
  .map(([boss, dungeonName, sec], i) => ({ encounterId: i, boss, dungeonName, difficultyId: 1, sec, endedAt: at, players: party(i + 2, i + 5, i + 9, i + 11, i + 14) }));
const { rules } = provisionalSeasonRules();

for (const lang of ["fr", "en"] as const) {
  const flat = [...entries].sort((a, b) => b.points - a.points).map(e => ({ name: e.name, points: e.points, dungeons: e.counted, bracket: e.bracket, key: e.key }));
  writeFileSync(join(out, `card-before-${lang}.png`), (await scoreCardPng(dungeonSeasonCard(flat, "Season 2", lang, true, book, at, moves, zone)))!);
  writeFileSync(join(out, `post-before-${lang}.json`), JSON.stringify({ embeds: [ratingEmbed([], "Season 2", lang, rules, undefined, true).toJSON(), bestRunsEmbed(runs, lang, bosses).toJSON()] }));
  const card = dungeonBoardCard(entries, "Season 2", lang, BRACKETS, book, moves, at, zone)!;
  const drawn = await drawDungeonBoard(card);
  assertCardRules(drawn.report);
  const png = (await scoreCardPng(card))!;
  writeFileSync(join(out, `card-after-${lang}.png`), png);
  writeFileSync(join(out, `alt-${lang}.txt`), altTextOf(png) ?? "");
  writeFileSync(join(out, `post-after-${lang}.json`), JSON.stringify({ embeds: [boardGuideEmbed("Season 2", lang).toJSON(), newestRecordsEmbed(runs, lang, bosses).toJSON()], button: lang === "fr" ? "Classement complet" : "Full rankings" }));
}
// The shapes other servers have: few players, one level group, no level groups, names of one word or very long, no class known.
const plain = Array.from({ length: 19 }, (_, i): BoardEntry => ({ key: `p${i}`, name: p[i % p.length]!, points: 900 - i * 41 }));
const edge: [string, BoardEntry[], typeof BRACKETS][] = [
  ["one-player", entries.slice(0, 1), BRACKETS], ["two-players", entries.filter(e => e.bracket === "15-29").slice(0, 2), BRACKETS], ["one-group", entries.filter(e => e.bracket === "60"), BRACKETS], ["two-groups", entries.filter(e => e.bracket !== "30-44" && e.bracket !== "15-29"), BRACKETS],
  ["no-groups", plain, []], ["names", ["Solo", "Johnnysinz Johnnysinzington", "Éloïse Bélanger-Lévesque-Tremblay", "𝓕𝓻𝓾𝓶𝓹𝔂™🎲 Frump", "Banished Zakarumsonofthunder"].map((name, i) => ({ key: name, name, points: 500 - i * 100, bracket: "60", counted: 3, best: 8 })), BRACKETS]
];
for (const [name, rows, brackets] of edge) {
  const drawn = await drawDungeonBoard(dungeonBoardCard(rows, "Season 2", "fr", brackets, book, null, at, zone)!);
  assertCardRules(drawn.report);
  writeFileSync(join(out, `edge-${name}.png`), drawn.png);
}
