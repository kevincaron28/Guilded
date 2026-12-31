import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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

  it("ships its own art and versions, its own AdMob app (rewarded ads, 8 December 2026) and no push permission", () => {
    process.env["APP_VARIANT"] = "game";
    const config = appConfig({ config: expo }) as Config & { icon: string; version: string; plugins: unknown[] };
    const plugins = config.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
    // the game's own AdMob app, never Guilded's
    const ads = config.plugins.find((p) => Array.isArray(p) && p[0] === "react-native-google-mobile-ads") as [string, { androidAppId: string }];
    expect(ads[1].androidAppId).toBe("ca-app-pub-6948243189424271~7090557809");
    expect(plugins).not.toContain("react-native-android-widget");
    expect(config.icon).toBe("./assets/game/icon.png");
    expect(config.android["versionCode"]).toBe(1);
    // 1.1: the opt-in daily crypt reminder is a local notification; still no push.
    expect(config.android["permissions"]).toEqual(["POST_NOTIFICATIONS"]);
    expect(config.android["blockedPermissions"]).not.toContain("android.permission.POST_NOTIFICATIONS");
    expect(config.extra["ads"]).toEqual({ android: true });
    for (const file of ["icon.png", "adaptive-icon.png", "adaptive-background.png", "adaptive-monochrome.png", "splash.png", "logo-en.png", "logo-fr.png"]) {
      expect(existsSync(`mobile/assets/game/${file}`)).toBe(true);
    }
  });

  it("unlinks the ads library in the game build only while it has no AdMob app", () => {
    const rn = require("../mobile/react-native.config.js") as unknown;
    expect(rn).toEqual({ dependencies: {} });
    expect(readFileSync("mobile/react-native.config.js", "utf8")).toMatch(/APP_VARIANT === 'game'[\s\S]*GAME_ADMOB_APP_ID \? \{\} : \{ 'react-native-google-mobile-ads': \{ platforms: \{ android: null/);
  });

  it("builds from its own EAS profile and workflow, never on Guilded's project", () => {
    const eas = JSON.parse(readFileSync("mobile/eas.json", "utf8")) as { build: Record<string, { env?: Record<string, string> }> };
    expect(eas.build["game"]?.env?.["APP_VARIANT"]).toBe("game");
    const workflow = readFileSync(".github/workflows/game-store-build.yml", "utf8");
    expect(workflow).toContain("--profile game");
    expect(workflow).toContain("The game project id is Guilded's own");
    expect(workflow).toContain('"$package" != "top.kcaron.trashpull"');
    expect(workflow).not.toMatch(/r0adkll|fastlane|upload-google-play|eas submit/i);
  });

  it("sends a small update only by hand, to the game's own project and channel, for the version named", () => {
    const update = readFileSync(".github/workflows/trash-pull-update.yml", "utf8");
    const build = readFileSync(".github/workflows/game-store-build.yml", "utf8");
    const project = /id="([0-9a-f-]{36})"/.exec(build)?.[1];
    expect(project).toBeDefined();
    expect(update).toContain(`EAS_GAME_PROJECT_ID: ${project}`);
    expect(update).toContain("APP_VARIANT: game");
    expect(update).toContain("--channel game ");
    expect(update).toContain("c.version !== process.env.VERSION");
    expect(update).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:/m);
    expect(update).not.toMatch(/^ {2}(push|schedule|pull_request):/m);
  });
});
