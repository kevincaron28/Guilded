import { describe, expect, it } from "vitest";
import { aheadIn, bestRunIndex, bestStanding, bracketLabel, bracketStandings, compareStandings, compareTable, duelDetails, mergeStandings, placeText, standingsTable, streakWords, topPercent, topText, winRatePercent } from "../src/services/player-standing.js";
import { escapeHtml } from "../src/services/web-layout.js";

// Website picks WP5 and WP11 (23 December 2026): the numbers behind the character page, the profile summary and the compare.
const en = { t: (e: string) => e, lang: "en" as const };
const fr = { t: (_e: string, f: string) => f, lang: "fr" as const };
const rows = [
  { who: "Zed", bracket: "15-29", points: 900 }, { who: "Kev", bracket: "15-29", points: 800 }, { who: "Amy", bracket: "15-29", points: 700 },
  { who: "Amy", bracket: "60", points: 500 }, { who: "Kev", bracket: "60", points: 400 }
];

describe("player standings", () => {
  it("works out Top N% like the phone: whole numbers from 1 to 100, nothing without a field", () => {
    expect(topPercent(1, 200)).toBe(1);
    expect(topPercent(12, 100)).toBe(12);
    expect(topPercent(3, 3)).toBe(100);
    expect(topPercent(1, 0)).toBeNull();
    expect(topPercent(0, 10)).toBeNull();
    expect(topText(12, "en")).toBe("Top 12%");
    expect(topText(12, "fr")).toBe("Top 12 %");
  });

  it("places a character in every level range where it is rated, in the ranges' order", () => {
    const kev = bracketStandings(rows, ["15-29", "30-44", "60"], (row) => row.who === "Kev");
    expect(kev).toEqual([{ bracket: "15-29", rank: 2, of: 3, points: 800 }, { bracket: "60", rank: 2, of: 2, points: 400 }]);
    expect(bracketStandings(rows, ["15-29"], (row) => row.who === "Nobody")).toEqual([]);
  });

  it("merges a profile's characters: the best place in each range, with whose it is", () => {
    const merged = mergeStandings([
      { character: "Kev", standings: bracketStandings(rows, ["15-29", "60"], (row) => row.who === "Kev") },
      { character: "Amy", standings: bracketStandings(rows, ["15-29", "60"], (row) => row.who === "Amy") }
    ], ["15-29", "60"]);
    expect(merged).toEqual([{ bracket: "15-29", rank: 2, of: 3, points: 800, character: "Kev" }, { bracket: "60", rank: 1, of: 2, points: 500, character: "Amy" }]);
    expect(bestStanding(merged)?.bracket).toBe("60");
    expect(bestStanding([])).toBeNull();
    // A tie on rank goes to the smaller Top N% (the bigger field).
    expect(bestStanding([{ bracket: "a", rank: 1, of: 2, points: 1 }, { bracket: "b", rank: 1, of: 50, points: 1 }])?.bracket).toBe("b");
  });

  it("marks the run with the most points as the best run, the first one on a tie, none without a rated run", () => {
    expect(bestRunIndex([null, 120, 300, undefined, 300])).toBe(2);
    expect(bestRunIndex([null, undefined])).toBe(-1);
    expect(bestRunIndex([])).toBe(-1);
  });

  it("writes the duel numbers: win rate, streaks in words and the last duel", () => {
    expect(winRatePercent(7, 3)).toBe(70);
    expect(winRatePercent(0, 0)).toBeNull();
    expect(streakWords(3, "en")).toBe("3 wins in a row");
    expect(streakWords(-2, "fr")).toBe("2 défaites de suite");
    expect(streakWords(1, "en")).toBeNull();
    const at = new Date("2026-12-21T10:00:00Z");
    expect(duelDetails({ wins: 7, losses: 3, streak: 2, bestStreak: 5, lastAt: at }, en)).toBe("Win rate 70% · 2 wins in a row · best streak 5 · last duel 2026-12-21");
    expect(duelDetails({ wins: 7, losses: 3, streak: 0, bestStreak: 0, lastAt: at }, fr)).toBe("Taux de victoire 70 % · dernier duel 2026-12-21");
  });

  it("renders the rank table bilingual, escaped, with the bar beside the percent", () => {
    const html = standingsTable([{ bracket: "15-29", rank: 2, of: 3, points: 800, character: "<b>Kev</b>" }], en, escapeHtml);
    expect(html).toContain("Levels 15–29");
    expect(html).toContain("#2 <span class=\"muted\">/ 3</span>");
    expect(html).toContain("Top 67%");
    expect(html).toContain("class=\"topbar\"");
    expect(html).toContain("&lt;b&gt;Kev&lt;/b&gt;");
    expect(standingsTable([], en, escapeHtml)).toBe("");
    expect(standingsTable([{ bracket: "60", rank: 1, of: 10, points: 5 }], fr, escapeHtml)).toContain("Niveau 60");
    expect(bracketLabel("60", en.t)).toBe("Level 60");
    expect(placeText({ bracket: "60", rank: 4, of: 120, points: 1 }, en)).toBe("#4 of 120 · Top 4%");
  });

  it("compares two players range by range and says who is ahead", () => {
    const a = [{ bracket: "15-29", rank: 2, of: 3, points: 800 }];
    const b = [{ bracket: "15-29", rank: 3, of: 3, points: 700 }, { bracket: "60", rank: 1, of: 2, points: 500 }];
    const cmp = compareStandings(a, b, ["15-29", "30-44", "60"]);
    expect(cmp.map((row) => row.bracket)).toEqual(["15-29", "60"]);
    expect(aheadIn(cmp[0]!)).toBe("a");
    expect(aheadIn(cmp[1]!)).toBeNull();
    const html = compareTable({ a: "Kev", b: "<i>Amy</i>", rows: cmp, duelA: { rating: 1520, rank: 4, ranked: true, wins: 7, losses: 3, streak: 2, bestStreak: 5, lastAt: new Date() }, duelB: null }, en, escapeHtml);
    expect(html).toContain("Dungeon ranks and duels");
    expect(html).toContain("cmp-ahead");
    expect(html).toContain("not rated");
    expect(html).toContain("#4 · 1520 · 7–3");
    expect(html).toContain("no duel this season");
    expect(html).toContain("&lt;i&gt;Amy&lt;/i&gt;");
    expect(compareTable({ a: "A", b: "B", rows: [], duelA: null, duelB: null }, fr, escapeHtml)).toContain("Aucun des deux joueurs n'est classé");
  });
});
