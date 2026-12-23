import { describe, expect, it } from "vitest";
import { BAND_FROM, bandText, friendNames, friendRuns, myWorldIndex, rankBand, worldStanding } from "./boards";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, score: 10_000 - i * 10 }));

describe("rank bands", () => {
  it("show only on a board larger than 50 rows", () => {
    expect(rankBand(1, BAND_FROM)).toBeNull();
    expect(rankBand(1, BAND_FROM + 1)).toBe(5);
  });
  it("pick the smallest band my rank fits in", () => {
    expect(rankBand(2, 200)).toBe(1);
    expect(rankBand(3, 200)).toBe(5);
    expect(rankBand(20, 200)).toBe(10);
    expect(rankBand(21, 200)).toBe(25);
    expect(rankBand(100, 200)).toBe(50);
    expect(rankBand(101, 200)).toBeNull();
    expect(rankBand(0, 200)).toBeNull();
    expect(rankBand(201, 200)).toBeNull();
    expect(bandText("en", 10)).toBe("Top 10%");
    expect(bandText("fr", 10)).toBe("Top 10 %");
  });
});

describe("friends first", () => {
  const friends = friendNames([
    { name: "Lebowski", state: "friend" }, { name: "  holyroller ", state: "friend" }, { name: "P3", state: "in" }, { name: "P4", state: "blocked" }
  ]);
  it("counts only accepted friends, names without case or spaces", () => {
    expect([...friends].sort()).toEqual(["holyroller", "lebowski"]);
  });
  it("lists friends' runs from both boards once, best first, with the world rank first", () => {
    const world = [{ name: "Top", score: 900 }, { name: "lebowski", score: 500 }];
    const guild = [{ name: "Lebowski", score: 500 }, { name: "Holyroller", score: 700 }, { name: "Other", score: 100 }];
    const got = friendRuns(friends, world, guild);
    expect(got.map((f) => [f.row.name, f.board, f.rank])).toEqual([["Holyroller", "guild", 2], ["lebowski", "world", 2]]);
    expect(friendRuns(new Set(), world, guild)).toEqual([]);
  });
});

describe("my place on the world board", () => {
  it("is found from my guild row's name and score", () => {
    const world = rows(20);
    expect(myWorldIndex(world, { name: "p7", score: world[6]!.score })).toBe(6);
    expect(myWorldIndex(world, { name: "P7", score: 1 })).toBe(-1);
    expect(worldStanding(world, { name: "P7", score: world[6]!.score })).toEqual({ rank: 7, band: null });
  });
  it("shows a band on a large board and says when I am below the rows sent", () => {
    const world = rows(200);
    expect(worldStanding(world, { name: "P15", score: world[14]!.score })).toEqual({ rank: 15, band: 10 });
    expect(worldStanding(rows(20), { name: "Me", score: 5 })).toEqual({ below: true });
    expect(worldStanding(rows(20), null)).toBeNull();
    expect(worldStanding(rows(20), { name: "Me", score: 0 })).toBeNull();
  });
});
