import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { grantRun, newAccount, parseAccount } from "../campaign/account";
import { ZONES } from "../campaign/content";
import { heroSave, newSave } from "../campaign/progress";
import { ACHIEVEMENTS, CRYPT_BOARD, LEADERBOARDS, factsOf, parseSent, planSync } from "./playGamesProgress";

describe("Play Games achievements", () => {
  it("has 30+ achievements with unique keys, bilingual names and Play Console limits", () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ACHIEVEMENTS.map((a) => a.key)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.key).toMatch(/^[a-z0-9_]{3,40}$/);
      expect(a.steps).toBeGreaterThanOrEqual(1);
      expect(a.steps).toBeLessThanOrEqual(10000);
      for (const name of [a.en, a.fr]) expect(name.length).toBeLessThanOrEqual(100);
      for (const text of [a.enText, a.frText]) expect(text.length).toBeLessThanOrEqual(500);
      for (const text of [a.en, a.fr, a.enText, a.frText]) expect(text).not.toContain(",");
      expect(a.points % 5).toBe(0);
      expect(a.points).toBeGreaterThanOrEqual(5);
      expect(a.points).toBeLessThanOrEqual(200);
    }
    expect(new Set(ACHIEVEMENTS.map((a) => a.en)).size).toBe(ACHIEVEMENTS.length);
    expect(new Set(ACHIEVEMENTS.map((a) => a.fr)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.reduce((n, a) => n + a.points, 0)).toBeLessThanOrEqual(1000);
    expect(ACHIEVEMENTS.filter((a) => a.key.startsWith("zone_"))).toHaveLength(ZONES.length);
  });

  it("sends nothing for a new player, then each change once", () => {
    const save = newSave(), account = newAccount(), sent = parseSent(null);
    expect(planSync(factsOf(save, account), sent)).toEqual({ unlock: [], steps: [], scores: [] });
    const h = heroSave(save, "warrior");
    h.level = 12; h.wins = 3; h.stars[ZONES[0]!.stages[8]!.id] = 2;
    grantRun(account, { kills: 1200, elites: 3 }, { id: "x", level: 5, kind: "hunt" }, true, 0, "2026-12-11");
    const plan = planSync(factsOf(save, account, 1), sent);
    expect(plan.unlock).toEqual(expect.arrayContaining(["first_win", "crypt_first", `zone_${ZONES[0]!.id}`]));
    expect(plan.steps).toEqual(expect.arrayContaining([["kills_1000", 1000], ["hero_10", 10], ["hero_30", 12], ["kills_10000", 1200]]));
    expect(plan.scores.map(([k]) => k)).toEqual(expect.arrayContaining(["renown", "stars"]));
    // the same facts again: nothing new (sent is remembered per Play Games player)
    expect(planSync(factsOf(save, account, 1), parseSent(JSON.stringify(sent)))).toEqual({ unlock: [], steps: [], scores: [] });
  });

  it("counts lifetime runs in the account, co-op and raids apart, and keeps them through a save", () => {
    const a = newAccount();
    grantRun(a, { kills: 10, elites: 1, shrines: [{ got: true }, { got: false }] }, { id: "s", level: 5, kind: "hunt" }, false, 0, "2026-12-11");
    grantRun(a, { kills: 20, elites: 0 }, { id: "d", level: 20, kind: "dungeon" }, true, 0, "2026-12-11", true);
    grantRun(a, { kills: 30, elites: 2 }, { id: "r", level: 60, kind: "raid" }, true, 0, "2026-12-11", true);
    expect(a.life).toEqual({ runs: 3, wins: 2, kills: 60, elites: 3, shrines: 1, coopWins: 2, raidWins: 1, bountyDays: a.life!.bountyDays });
    expect(parseAccount(JSON.stringify(a)).life).toEqual(a.life);
    expect(parseAccount(JSON.stringify({ ...a, life: { kills: "x" } })).life).toEqual({ runs: 0, wins: 0, kills: 0, elites: 0, shrines: 0, coopWins: 0, raidWins: 0, bountyDays: 0 });
    expect(LEADERBOARDS.map((l) => l.key)).toEqual(["renown", "stars"]);
  });
  it("has a Play Console id for every achievement and leaderboard the game reports", () => {
    const ids = createRequire(import.meta.url)("../../game-play-games.js") as { PLAY_GAMES_PROJECT_ID: string; PLAY_GAMES_ACHIEVEMENTS: Record<string, string>; PLAY_GAMES_LEADERBOARDS: Record<string, string> };
    expect(ids.PLAY_GAMES_PROJECT_ID).toMatch(/^\d{6,20}$/);
    const boards = [...LEADERBOARDS.map((l) => l.key), CRYPT_BOARD];
    for (const a of ACHIEVEMENTS) expect(ids.PLAY_GAMES_ACHIEVEMENTS[a.key], a.key).toMatch(/^CgkI[\w-]+$/);
    for (const key of boards) expect(ids.PLAY_GAMES_LEADERBOARDS[key], key).toMatch(/^CgkI[\w-]+$/);
    const all = [...Object.values(ids.PLAY_GAMES_ACHIEVEMENTS), ...Object.values(ids.PLAY_GAMES_LEADERBOARDS)];
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(ids.PLAY_GAMES_ACHIEVEMENTS).sort()).toEqual(ACHIEVEMENTS.map((a) => a.key).sort());
  });
});
