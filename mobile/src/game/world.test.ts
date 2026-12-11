import { describe, expect, it } from "vitest";
import { fetchWorld, parseWorld } from "./world";

describe("Trash Pull world board", () => {
  it("reads the bot's public board and drops malformed rows", () => {
    const view = parseWorld({ enabled: true, day: "2026-12-07", nextDayAt: "2026-12-08T10:00:00.000Z", engineVersion: 3, world: [
      { name: "Lebowski", guild: "Quebec Gold", score: 12345, won: true, hero: "warrior", seconds: 300, kills: 210 },
      { name: "", score: 1 }, null, "x", { name: "Holyroller", score: -4, seconds: 12.7 }
    ] });
    expect(view?.rows).toEqual([
      { name: "Lebowski", guild: "Quebec Gold", score: 12345, won: true, hero: "warrior", seconds: 300, kills: 210 },
      { name: "Holyroller", guild: "", score: 0, won: false, hero: "", seconds: 12, kills: 0 }
    ]);
    expect(view?.engineVersion).toBe(3);
  });

  it("is null when the board is off or the answer is not a board", () => {
    expect(parseWorld({ enabled: false, day: "2026-12-07", world: [] })).toBeNull();
    expect(parseWorld("nope")).toBeNull();
    expect(parseWorld({ day: 4, world: [] })).toBeNull();
  });

  it("asks the public route and survives a network failure", async () => {
    let asked = "";
    const ok = (async (url: string) => { asked = url; return { ok: true, json: async () => ({ day: "2026-12-07", world: [] }) }; }) as unknown as typeof fetch;
    expect((await fetchWorld("https://guildedwow.com/", ok))?.rows).toEqual([]);
    expect(asked).toBe("https://guildedwow.com/leaderboards/daily-run.json?v=4");
    const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await fetchWorld("https://guildedwow.com", down)).toBeNull();
  });
});
