import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Google Play Games Services ships only in Trash Pull (docs/plans/TRASH_PULL_PLAY_GAMES.md).
const require = createRequire(import.meta.url);
const plugin = require("../mobile/plugins/with-play-games.js") as {
  addProjectId: (strings: { resources: Record<string, unknown> }, id: string) => { resources: { string?: { $: { name: string }; _: string }[] } };
  addMeta: (manifest: unknown) => { manifest: { application: { "meta-data"?: { $: Record<string, string> }[] }[] } };
};

describe("Play Games config plugin", () => {
  it("adds the project id as a string resource and the APP_ID meta-data pointing at it", () => {
    const strings = plugin.addProjectId({ resources: {} }, "123456789012");
    expect(strings.resources.string).toEqual([expect.objectContaining({ $: expect.objectContaining({ name: "game_services_project_id" }), _: "123456789012" })]);
    const manifest = plugin.addMeta({ manifest: { $: {}, application: [{ $: { "android:name": ".MainApplication" } }] } });
    expect(manifest.manifest.application[0]!["meta-data"]).toEqual([{ $: { "android:name": "com.google.android.gms.games.APP_ID", "android:value": "@string/game_services_project_id" } }]);
  });

  it("refuses anything but a numeric project id", () => {
    const withPlayGames = require("../mobile/plugins/with-play-games.js") as (c: unknown, p: unknown) => unknown;
    expect(() => withPlayGames({}, { projectId: "CgkI123" })).toThrow(/numeric/);
  });

  it("links the real Play Games library only into the Trash Pull build", () => {
    const gradle = readFileSync("mobile/modules/play-games/android/build.gradle", "utf8");
    expect(gradle).toMatch(/System\.getenv\('APP_VARIANT'\) == 'game'/);
    expect(gradle).toMatch(/if \(trashPull\) \{\s*implementation 'com\.google\.android\.gms:play-services-games-v2:/);
    const stub = readFileSync("mobile/modules/play-games/android/src/stub/java/top/kcaron/playgames/PlayGamesModule.kt", "utf8");
    expect(stub).not.toMatch(/com\.google\.android\.gms/);
    expect(stub).toMatch(/Function\("available"\) \{ false \}/);
  });
});
