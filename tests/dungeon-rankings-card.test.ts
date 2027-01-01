import { describe, expect, it } from "vitest";
import { cardAltText } from "../src/services/card-alt.js";
import { drawDungeonBoard, nameLines } from "../src/services/card-dungeon-board.js";
import { assertCardRules } from "../src/services/card-kit.js";
import { newestRecordsEmbed } from "../src/services/dungeon-best-runs.js";
import { boardEntries, boardGroups, boardGuideEmbed, dungeonBoardCard, type BoardEntry } from "../src/services/dungeon-leaderboard.js";
import { mainRole, type RatingRow } from "../src/services/dungeon-rating.js";

// 28 December 2026 (Kevin): the dungeon rankings channel gets a card like the server's other cards. The scores and the rules do not change.
const BRACKETS = [{ key: "30-44", min: 30, max: 44, bestCount: 5 }, { key: "45-59", min: 45, max: 59, bestCount: 4 }, { key: "60", min: 60, max: 60, bestCount: 8 }];
const entry = (name: string, points: number, bracket?: string, more: Partial<BoardEntry> = {}): BoardEntry => ({ key: `${bracket}:${name}`, name, points, bracket, ...more });
const at = new Date("2026-12-28T12:00:00Z");
const top60 = ["Aldric Stonehelm", "Mira Fenwick", "Tobias Rook", "Lyra Dawnwhistle", "Garrick Ashvale", "Sela Brightwater", "Dunmar Ironvale", "Nessa Quillfeather", "Orrin Mossgrove"]
  .map((name, i) => entry(name, 900 - i * 50, "60", { counted: 8 - i % 8, best: 8 }));

describe("dungeon rankings card", () => {
  it("ranks each level group on its own, highest levels on the podium", () => {
    const card = dungeonBoardCard([...top60, entry("Ysolde Marrow", 2000, "45-59"), entry("Corvin Thistle", 40, "30-44")], "Season 2", "fr", BRACKETS, new Map(), null, at)!;
    const board = card.dungeonBoard!;
    expect(board.main.title).toBe("Niveau 60");
    expect(board.main.note).toBe("tes 8 meilleurs donjons comptent");
    expect(board.main.rows).toHaveLength(8);
    expect(board.main.total).toBe(9);
    expect(board.others.map(group => [group.title, group.rows.map(row => [row.rank, row.name, row.score])])).toEqual([["Niveaux 45–59", [[1, "Ysolde Marrow", "2000"]]], ["Niveaux 30–44", [[1, "Corvin Thistle", "40"]]]]);
    expect(card.eyebrow).toContain("Saison 2");
  });
  it("equal scores share a rank, and a level group with fewer than three characters leaves the podium to a fuller one", () => {
    const rows = [entry("Ann Roy", 300, "45-59"), entry("Ben Roy", 300, "45-59"), entry("Cat Roy", 100, "45-59"), entry("Dan Roy", 900, "60")];
    const board = dungeonBoardCard(rows, "Season 2", "en", BRACKETS, new Map(), null, at)!.dungeonBoard!;
    expect(board.main.title).toBe("Levels 45–59");
    expect(board.main.rows.map(row => row.rank)).toEqual([1, 1, 3]);
    expect(board.others[0]!.title).toBe("Level 60");
  });
  it("shows names exactly as the ranking has them, first and last name, and never joins two characters", () => {
    const rows = [entry("Lebowski", 100, "60"), entry("Lebowski Holyroller", 900, "60"), entry("Third One", 50, "60")];
    const card = dungeonBoardCard(rows, "Season 2", "fr", BRACKETS, new Map([["lebowski holyroller", "Paladin"]]), null, at)!;
    expect(card.dungeonBoard!.main.rows.map(row => [row.name, row.score])).toEqual([["Lebowski Holyroller", "900"], ["Lebowski", "100"], ["Third One", "50"]]);
    expect(nameLines("Lebowski Holyroller")).toEqual(["Lebowski", "Holyroller"]);
    expect(nameLines("Éloïse de la Tour")).toEqual(["Éloïse", "de la Tour"]);
    expect(nameLines("Solo")).toEqual(["Solo", ""]);
  });
  it("a class comes from the full name, never from another character with the same first name", () => {
    const classes = new Map([["éloïse brightwater", "Druid"], ["éloïse", "Druid"], ["mira", "Mage"]]);
    const board = dungeonBoardCard([entry("Éloïse Morin", 3, "60"), entry("Éloïse Brightwater", 2, "60"), entry("Mira Fenwick", 1, "60")], "Season 2", "fr", BRACKETS, classes, null, at)!.dungeonBoard!;
    expect(board.main.rows.map(row => row.className)).toEqual([undefined, "Druid", "Mage"]);
  });
  it("a season without level groups fills the lower panel with the next places, and nobody scoring means no card", () => {
    const board = dungeonBoardCard(top60.map(({ name, points, key }) => ({ name, points, key })), "Season 1", "fr", [], new Map(), null, at)!.dungeonBoard!;
    expect(board.others).toHaveLength(1);
    expect(board.others[0]!.rows.map(row => row.rank)).toEqual([9]);
    expect(dungeonBoardCard([], "Season 2", "fr", BRACKETS)).toBeNull();
    expect(boardEntries([{ memberId: "m", name: "Zero Points", points: 0, dungeons: 1 }] as RatingRow[])).toEqual([]);
  });
  it("arrows stay inside a level group and unknown groups still show", () => {
    expect(boardGroups([entry("A A", 1, "60"), entry("B B", 2, "old")], BRACKETS).map(group => [group.bracket?.key, group.rows.length])).toEqual([["60", 1], [undefined, 1]]);
  });
  it("describes every rank it shows for screen readers", () => {
    const text = cardAltText(dungeonBoardCard([...top60, entry("Ysolde Marrow", 200, "45-59")], "Season 2", "fr", BRACKETS, new Map(), null, at)!);
    for (const name of ["Aldric Stonehelm", "Nessa Quillfeather", "Ysolde Marrow"]) expect(text).toContain(name);
    expect(text).toContain("Niveau 60: 1. Aldric Stonehelm 900");
  });
  it("the text beside it is short, keeps the boss final and the commands, and names dungeons in English", () => {
    const guide = boardGuideEmbed("Season 2", "fr").toJSON();
    expect(guide.title).toBe("🏅 Comment marquer · Saison 2");
    expect(guide.description).toContain("/dungeon leaderboard");
    expect(guide.description!.length).toBeLessThan(500);
    const run = (i: number) => ({ instanceId: 129, dungeonName: "Souilles de Tranchebauge", difficultyId: 1, durationSec: 600 + i, endedAt: new Date(at.getTime() + i * 60_000), players: ["Ann Roy"] });
    const best = newestRecordsEmbed(Array.from({ length: 9 }, (_, i) => run(i)), "fr").toJSON().description!;
    expect(best.split("\n")[0]).toBe("**10:08** · **Razorfen Downs**"); // the newest first
    expect(best.split("\n")[1]).toBe("-# Ann Roy");
    expect(best).toContain("Les 3 autres meilleurs temps : `/dungeon records`");
    expect(newestRecordsEmbed([], "en").toJSON().description).toContain("first completed dungeon");
  });
  it("main role: most scored runs first", () => {
    const d = (points: number) => ({ points }) as never;
    expect(mainRole({ roles: [{ role: "TANK", points: 900, details: [d(900)] }, { role: "DAMAGER", points: 300, details: [d(100), d(200)] }] })).toBe("DPS");
    expect(mainRole({})).toBeUndefined();
  });
  it("draws readable text at every size of board", async () => {
    for (const rows of [top60.slice(0, 1), top60.slice(0, 2), top60, [...top60, ...top60.map((row, i) => ({ ...row, key: `x${i}`, bracket: "45-59" }))], [entry("Johnnysinz Johnnysinzington-Bélanger", 5, "60")]]) {
      const { png, report } = await drawDungeonBoard(dungeonBoardCard(rows, "Season 2", "fr", BRACKETS, new Map([["aldric stonehelm", "Warrior"]]), null, at)!);
      assertCardRules(report);
      expect(png.length).toBeLessThan(4 * 1024 * 1024);
    }
  }, 120_000);
});
