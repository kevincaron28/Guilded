import { describe, expect, it, vi } from "vitest";
import { createLevelBoardWeb } from "../src/services/public-levels.js";

// 17 Dec 2026: Google saw 184 Race to 60 pages answer 5xx. A cold board build can take close to 20 seconds, past the website
// Worker's limit, and every minute the first visitor waited for it. An expired board is now served while the next one builds.
describe("Race to 60 board cache", () => {
  const request = (at: number) => ({
    request: { path: "/leaderboards/levels.json", method: "GET", query: new URLSearchParams(), headers: {} },
    now: new Date(at)
  });

  it("serves the last built board while a slow rebuild runs", async () => {
    let calls = 0;
    const db = { guildSettings: { findMany: vi.fn(() => (++calls === 1 ? Promise.resolve([]) : new Promise<never>(() => {}))) } };
    const { route } = createLevelBoardWeb(db as never, () => true, 60_000);
    const first = await route(request(0) as never, {} as never);
    expect(first?.status).toBe(200);
    const late = await Promise.race([
      route(request(61_000) as never, {} as never),
      new Promise((resolve) => setTimeout(() => resolve("waited"), 200))
    ]);
    expect(late).not.toBe("waited");
    expect((late as { status: number }).status).toBe(200);
    expect(db.guildSettings.findMany).toHaveBeenCalledTimes(2);
  });

  it("makes the very first visitor wait for the first build", async () => {
    const db = { guildSettings: { findMany: vi.fn(() => new Promise<never>(() => {})) } };
    const { route } = createLevelBoardWeb(db as never, () => true, 60_000);
    const first = await Promise.race([route(request(0) as never, {} as never), new Promise((resolve) => setTimeout(() => resolve("waited"), 100))]);
    expect(first).toBe("waited");
  });
});
