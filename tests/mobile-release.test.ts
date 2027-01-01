import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
const require = createRequire(import.meta.url);
afterEach(() => vi.unstubAllEnvs());

describe("mobile release links", () => {
  it("pins one eas-cli version everywhere it is set (mobile audit, 3 December 2026: 27.10 and 27.11 were both pinned)", () => {
    const eas = JSON.parse(readFileSync("mobile/eas.json", "utf8"));
    const pinned = eas.cli.version as string;
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    const files = ["mobile/package.json", ".github/workflows/mobile-update.yml", ".github/workflows/mobile-store-build.yml", ".github/workflows/app-update.yml", "mobile/README.md",
      "docs/ANDROID_PLAY_LAUNCH.md", "mobile/store/play-console-checklist.md", "mobile/store/play-console-checklist.fr.md"];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const versions = [...text.matchAll(/eas-cli@(\d+\.\d+\.\d+)/g)].map((match) => match[1]);
      expect(new Set(versions), file).toEqual(new Set(versions.length ? [pinned] : []));
      // No unpinned `npx eas-cli` command and no bare `eas build`/`eas update` script that would run whatever is installed.
      expect(text, file).not.toMatch(/npx(\.cmd)? eas-cli(?!@)/);
      expect(text, file).not.toMatch(/"eas (build|update)\b/);
    }
    expect(readFileSync("mobile/package.json", "utf8")).toContain(`npx eas-cli@${pinned} build`);
  });
  it("keeps release versions, runtime and packaging consistent", () => {
    const config = JSON.parse(readFileSync("mobile/app.json", "utf8")).expo;
    const pkg = JSON.parse(readFileSync("mobile/package.json", "utf8"));
    const eas = JSON.parse(readFileSync("mobile/eas.json", "utf8"));
    expect(config.version).toBe("1.3.1");
    expect(pkg.version).toBe(config.version);
    expect(config.android.versionCode).toBe(9);
    expect(config.ios.buildNumber).toBe("9");
    expect(config.runtimeVersion).toEqual({ policy: "appVersion" });
    expect(config.updates.checkAutomatically).toBe("NEVER");
    expect(eas.build.production.android.buildType).toBe("app-bundle");
    expect(eas.build.preview.android.buildType).toBe("apk");
    // EAS keeps the Android versionCode (remote source) and raises it on every store build; app.json only seeds it.
    expect(eas.cli.appVersionSource).toBe("remote");
    expect(eas.build.production.autoIncrement).toBe(true);
    // Play asks new apps for API level 36 (Android 16) since 31 August 2026; pinned so an SDK change cannot move it.
    const buildProperties = config.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === "expo-build-properties");
    expect(buildProperties?.[1].android.targetSdkVersion).toBe(36);
    // Play Console flags release bundles under 25% DEX optimization/obfuscation (11 December 2026, "fix by Feb 2027"):
    // R8 stays on for store builds.
    expect(buildProperties?.[1].android.enableMinifyInReleaseBuilds).toBe(true);
    const workflow = readFileSync(".github/workflows/mobile-update.yml", "utf8");
    expect(workflow).toMatch(/npx eas-cli@\d+\.\d+\.\d+ update/);
    expect(workflow).not.toMatch(/^\s+push:/m);
    expect(eas.build["production-no-push"]).toEqual({ extends: "production", env: { GUILDED_MOBILE_NO_PUSH: "1" } });
  });
  it("builds store bundles on GitHub only by hand, with EAS signing, and never uploads them", () => {
    const workflow = readFileSync(".github/workflows/mobile-store-build.yml", "utf8");
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:/m);
    expect(workflow).not.toMatch(/^\s+(push|pull_request|schedule):/m);
    expect(workflow).toMatch(/eas-cli@\d+\.\d+\.\d+/);
    expect(workflow).toContain('build --platform android --profile "$PROFILE" --local --non-interactive');
    // Expo-managed credentials: no keystore, no Play key and no submit step in the job.
    expect(workflow).not.toMatch(/eas[- ]submit|\bsubmit\b --|keystore|credentialsSource|PLAY_SERVICE_ACCOUNT/i);
    expect(workflow).toContain("Signing key differs");
    // A pasted token can end in CR/LF (Node then refuses the Authorization header): both workflows export a clean copy.
    for (const text of [workflow, readFileSync(".github/workflows/mobile-update.yml", "utf8")]) {
      expect(text).toContain("RAW_EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}");
      expect(text).not.toMatch(/^\s+EXPO_TOKEN: \$\{\{/m);
      expect(text).toContain("tr -d '\\r\\n\\t '");
      expect(text).toContain('echo "::add-mask::$token"');
      expect(text).toContain('echo "EXPO_TOKEN=$token" >> "$GITHUB_ENV"');
    }
    expect(workflow).toContain("actions/upload-artifact@");
    for (const line of workflow.split("\n").filter(row => /uses: /.test(row))) expect(line, line).toMatch(/@[0-9a-f]{40} # v/);
  });
  it("sends an app update only by hand, from main, as the store build plus one counted change", () => {
    const workflow = readFileSync(".github/workflows/app-update.yml", "utf8").replace(/\r\n/g, "\n");
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:/m);
    expect(workflow).not.toMatch(/^\s+(push|pull_request|schedule):/m);
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("default: check");
    // Guilded's Expo project, and never the game's.
    const { extra } = JSON.parse(readFileSync("mobile/app.json", "utf8")).expo;
    expect(workflow).toContain(`PROJECT_ID: ${extra.eas.projectId}`);
    expect(workflow).not.toContain("APP_VARIANT");
    // The key reaches one step, and that step does not run for a check.
    expect(workflow.match(/secrets\./g)).toHaveLength(1);
    const send = workflow.slice(workflow.indexOf("- name: Send it"));
    expect(send).toContain("if: inputs.mode != 'check'");
    expect(send).toContain("RAW_EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}");
    expect(send).toContain('echo "::add-mask::$EXPO_TOKEN"');
    // Order inside it: look for an earlier update, send, then ask Expo as a phone would.
    const order = ["update:list --branch production", "already has an update", 'update --channel "$channel"', "expo-runtime-version: $STORE_VERSION"].map((text) => send.indexOf(text));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const line of workflow.split("\n").filter((row) => /uses: /.test(row))) expect(line, line).toMatch(/@[0-9a-f]{40} # v/);
  });
  it("keeps Guilded Clash out of the app unless the build flag asks for it", () => {
    // The game is on hold (owner, 14 November 2026): hidden, not deleted. Only me/MeTab.tsx may reach it, through
    // clash/entry, which Metro swaps for an empty module unless the flag is set.
    const sources = readdirSync("mobile/src", { recursive: true, encoding: "utf8" }).map(file => file.replace(/\\/g, "/"))
      .filter(file => /\.tsx?$/.test(file) && !file.startsWith("clash/") && !file.endsWith(".test.ts"));
    for (const file of [...sources.map(file => `mobile/src/${file}`), "mobile/App.tsx"]) {
      const text = readFileSync(file, "utf8");
      expect(text.replace('import * as clashEntry from "../clash/entry";', ""), file).not.toMatch(/["'][^"']*\/clash\//);
    }
    const tab = readFileSync("mobile/src/me/MeTab.tsx", "utf8");
    expect(tab).toContain('process.env.EXPO_PUBLIC_GUILDED_CLASH === "1" && typeof clashEntry.ClashHome === "function" ? clashEntry : null');
    const metro = readFileSync("mobile/metro.config.js", "utf8");
    expect(metro).toContain("process.env.EXPO_PUBLIC_GUILDED_CLASH === '1'");
    expect(metro).toContain("return { type: 'empty' }");
    expect(readFileSync(".github/workflows/quality.yml", "utf8") + readFileSync(".github/workflows/mobile-update.yml", "utf8")).not.toContain("EXPO_PUBLIC_GUILDED_CLASH");
    expect(JSON.stringify(JSON.parse(readFileSync("mobile/eas.json", "utf8")))).not.toContain("EXPO_PUBLIC_GUILDED_CLASH");
    expect(existsSync("mobile/src/clash/ClashHome.tsx")).toBe(true);
  });
  it("opens no account page of the website except the sign-in approval page", () => {
    // The website retired its account pages (/me/...). The app keeps only /me/companion, the page a member approves
    // a sign-in on, and deletes data through the API. Guilded Clash is out of the build, so its files are not read.
    // privacyText.ts is the published policy as text (0.7.0, generated from docs/PRIVACY.md): it names website paths in
    // its sentences, and its only tappable links are https links to Google and the support Discord.
    const sources = readdirSync("mobile/src", { recursive: true, encoding: "utf8" }).map(file => file.replace(/\\/g, "/"))
      .filter(file => /\.tsx?$/.test(file) && !file.startsWith("clash/") && !file.endsWith(".test.ts") && file !== "privacyText.ts");
    for (const file of [...sources.map(file => `mobile/src/${file}`), "mobile/App.tsx"]) {
      const text = readFileSync(file, "utf8").replaceAll("/me/companion", "");
      // A web path, not a folder of the app: "/me" that does not follow a letter or a dot (as in "./src/me/MeTab").
      expect(text, file).not.toMatch(/(?<![\w.])\/me(?:\/|["'`?])|%2Fme|\/auth\/login/);
    }
    expect(readFileSync("mobile/src/api.ts", "utf8")).toContain('"/api/v1/companion/delete-my-data"');
    expect(readFileSync("mobile/src/links.ts", "utf8")).toContain("DELETE_INFO_URL");
    // A sign-in the server no longer knows (401) clears the phone too, and a double tap sends one request.
    expect(readFileSync("mobile/src/useGuild.ts", "utf8")).toContain('if (outcome === "unavailable") return outcome;');
    const tab = readFileSync("mobile/src/me/MeTab.tsx", "utf8");
    expect(tab).toContain("if (sending.current) return;");
    expect(tab).toContain("sending.current = false;");
  });
  it("opens app links from the current site and the older address", () => {
    const config = JSON.parse(readFileSync("mobile/app.json", "utf8")).expo;
    expect(config.android.intentFilters[0].data.map((row: { host: string }) => row.host)).toEqual(["guildedwow.com", "guilded.kcaron.top"]);
    expect(config.ios.associatedDomains).toEqual(["applinks:guildedwow.com", "applinks:guilded.kcaron.top"]);
  });
  it("fails closed for native builds without verified project or Android Firebase file", () => {
    const configure = require("../mobile/app.config.js");
    const config = { ...JSON.parse(readFileSync("mobile/app.json", "utf8")).expo, extra: undefined };
    vi.stubEnv("EAS_PROJECT_ID", "");
    vi.stubEnv("GOOGLE_SERVICES_JSON", "");
    vi.stubEnv("EAS_BUILD", "");
    expect(configure({ config }).updates.enabled).toBe(false);
    vi.stubEnv("EAS_BUILD", "true");
    expect(() => configure({ config })).toThrow("EAS_PROJECT_ID");
    vi.stubEnv("EAS_PROJECT_ID", "11111111-1111-4111-8111-111111111111");
    vi.stubEnv("EAS_BUILD_PLATFORM", "android");
    vi.stubEnv("EAS_BUILD_PROFILE", "production");
    expect(() => configure({ config })).toThrow("GOOGLE_SERVICES_JSON");
    vi.stubEnv("GUILDED_MOBILE_NO_PUSH", "1");
    expect(configure({ config }).android.googleServicesFile).toBeUndefined();
    vi.stubEnv("GUILDED_MOBILE_NO_PUSH", "");
    vi.stubEnv("EAS_BUILD_PLATFORM", "ios");
    expect(configure({ config }).updates.url).toBe("https://u.expo.dev/11111111-1111-4111-8111-111111111111");
  });
});
