// Renders the recap channel's race post and a level 60 card to a folder, no network or database: `npx tsx scripts/recap-channel-preview.ts <dir>`.
// Sample characters and figures. Each race card is checked against the card rules (24 px floor, 4.5:1 contrast).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertCardRules } from "../src/services/card-kit.js";
import { drawWeeklyRecap } from "../src/services/card-weekly-recap.js";
import { hallCard, LAUNCH_AT, type RaceBoardData, type RaceRow } from "../src/services/race-board.js";
import { recapRaceCard } from "../src/services/recap-channel.js";
import { scoreCardPng } from "../src/services/score-card.js";

const dir = process.argv[2] ?? "recap-channel-preview";
mkdirSync(dir, { recursive: true });
const now = new Date("2026-12-28T17:30:00Z"), DAY = 86_400_000, ago = (days: number) => new Date(now.getTime() - days * DAY);
const sixty: [string, string, string, number][] = [["Lebowski Holyroller", "Paladin", "Undead", 0.2], ["Kael Mourn", "Paladin", "Undead", 1.1], ["Farf Onsenfou", "Druid", "Tauren", 1.4], ["Spiritmonger Beast", "Rogue", "Troll", 2.1], ["Daisuke Freecss", "Hunter", "Orc", 2.3], ["Le Kebeq", "Warlock", "Orc", 2.6], ["Gueule Damour", "Mage", "Troll", 2.8]];
const hall = [...sixty.map(([name, className, race, days], i) => ({ order: 97 - i, name, className, race, reachedAt: ago(days) })), ...Array.from({ length: 90 }, (_, i) => ({ order: 90 - i, name: `Membre ${90 - i}`, className: "Mage", race: "Troll", reachedAt: ago(3 + i / 3) }))];
const row = (name: string, className: string, race: string, level: number, weekGain = 0): RaceRow => ({ key: name.toLowerCase(), name, className, race, level, reachedMaxAt: level >= 60 ? ago(10) : null, firstSeenAt: ago(50), weekGain, memberId: null, discordId: null, professions: [], lastSeenAt: ago(1) });
const near = [row("Kracky Pala", "Paladin", "Undead", 59, 4), row("Dumpling Wonton", "Rogue", "Undead", 59, 2), row("Evenom Lashamwish", "Shaman", "Orc", 59, 2), row("Alex Qc", "Hunter", "Troll", 59, 1), row("Nyx Desire", "Warlock", "Undead", 59, 1), row("Magic Dirt", "Hunter", "Tauren", 58, 6), row("Tylenöl Danstayeul", "Priest", "Undead", 58, 1)];
const rows = [...Array.from({ length: 81 }, (_, i) => row(`Soixante ${i}`, "Mage", "Troll", 60)), ...near, ...Array.from({ length: 14 }, (_, i) => row(`Proche ${i}`, "Mage", "Troll", 55, 2)), ...Array.from({ length: 200 }, (_, i) => row(`Autre ${i}`, "Mage", "Troll", 20 + i % 30, i % 3))];
const data = (list: RaceRow[]): RaceBoardData => ({ rows: list, total: list.length, finished: list.filter(r => r.level >= 60).length, edition: "forever" });

for (const [name, card] of [["race-fr", recapRaceCard(data(rows), hall, "fr", now, "America/Toronto")], ["race-en", recapRaceCard(data(rows), hall, "en", now, "America/Toronto")], ["race-start-fr", recapRaceCard(data(near), [], "fr", now, "America/Toronto")]] as const) {
  const { png, report } = await drawWeeklyRecap(card);
  assertCardRules(report);
  writeFileSync(join(dir, `${name}.png`), png);
}
const sample = hallCard({ order: 98, name: "Alex Qc", className: "Hunter", race: "Troll", reachedAt: now, firstSeenAt: LAUNCH_AT, professions: "Skinning 300, Leatherworking 285", memberDiscordId: null, sinceLaunchKnown: true }, "fr", null, "America/Toronto");
const png = await scoreCardPng(sample);
if (png) writeFileSync(join(dir, "level-60-fr.png"), png);
