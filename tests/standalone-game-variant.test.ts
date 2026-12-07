import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

// The standalone Daily Dungeon Run app is built from mobile/ with APP_VARIANT=game (docs/plans/DAILY_DUNGEON_RUN.md section 9).
type Config = {
  name: string; slug: string; android: Record<string, unknown>; ios: Record<string, unknown>;
  extra: Record<string, unknown> & { eas?: { projectId?: string } }; updates: { enabled: boolean; url?: string };
};
const require = createRequire(import.meta.url);
const appConfig = require("../mobile/app.config.js") as (arg: { config: Record<string, unknown> }) => Config;
const expo = (JSON.parse(readFileSync("mobile/app.json", "utf8")) as { expo: Record<string, unknown> }).expo;
const saved = { variant: process.env["APP_VARIANT"], game: process.env["EAS_GAME_PROJECT_ID"] };

afterEach(() => {
  for (const [key, value] of [["APP_VARIANT", saved.variant], ["EAS_GAME_PROJECT_ID", saved.game]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

describe("standalone game variant", () => {
  it("leaves the Guilded app unchanged without APP_VARIANT", () => {
    delete process.env["APP_VARIANT"];
    const config = appConfig({ config: expo });
    expect(config.name).toBe("Guilded");
    expect(config.android["package"]).toBe("top.kcaron.guilded");
    expect(config.android["intentFilters"]).toBeDefined();
    expect(config.extra["variant"]).toBeUndefined();
  });

  it("gets its own store id and none of Guilded's links", () => {
    process.env["APP_VARIANT"] = "game";
    const config = appConfig({ config: expo });
    expect(config.extra["variant"]).toBe("game");
    expect(config.android["package"]).not.toBe("top.kcaron.guilded");
    expect(config.ios["bundleIdentifier"]).toBe(config.android["package"]);
    expect(config.slug).not.toBe(expo["slug"]);
    expect(config.android["intentFilters"]).toBeUndefined();
    expect(config.ios["associatedDomains"]).toBeUndefined();
  });

  it("never borrows Guilded's Expo project, so its updates cannot reach Guilded's players", () => {
    process.env["APP_VARIANT"] = "game";
    delete process.env["EAS_GAME_PROJECT_ID"];
    const config = appConfig({ config: expo });
    expect(config.extra.eas).toBeUndefined();
    expect(config.updates.enabled).toBe(false);
    process.env["EAS_GAME_PROJECT_ID"] = "0b1c2d3e-4f50-4a61-8b72-9c83d94ea5f6";
    const own = appConfig({ config: expo });
    expect(own.extra.eas?.projectId).toBe("0b1c2d3e-4f50-4a61-8b72-9c83d94ea5f6");
    expect(own.updates.url).toBe("https://u.expo.dev/0b1c2d3e-4f50-4a61-8b72-9c83d94ea5f6");
  });

  it("shows the game shell instead of Guilded's tabs", () => {
    const app = readFileSync("mobile/App.tsx", "utf8");
    expect(app).toMatch(/IS_GAME \? <GameApp/);
  });

  it("keeps the phone's engine copy in step with the bot's", () => {
    expect(execFileSync("node", ["scripts/sync-daily-run-engine.mjs", "--check"], { encoding: "utf8" })).toMatch(/up to date/);
  });
});
