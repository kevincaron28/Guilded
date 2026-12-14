import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const copy = createRequire(import.meta.url)("../companion-app/store-copy.cjs");
const now = Date.parse("2026-12-14T03:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const MIN = 60 * 1000;

describe("One companion per PC: the website build removes a leftover Store copy", () => {
  it("looks once a day, only in the packaged website build on Windows", () => {
    expect(copy.decideStoreCleanup({ platform: "win32", packaged: true, store: false, now })).toEqual({ action: "check", reason: "due" });
    expect(copy.decideStoreCleanup({ platform: "win32", packaged: true, store: false, lastAttemptAt: ago(2 * 60 * MIN), now }).action).toBe("skip");
    expect(copy.decideStoreCleanup({ platform: "win32", packaged: true, store: false, lastAttemptAt: ago(25 * 60 * MIN), now }).action).toBe("check");
    expect(copy.decideStoreCleanup({ platform: "win32", packaged: true, store: true, now }).reason).toBe("store-build");
    expect(copy.decideStoreCleanup({ platform: "win32", packaged: false, store: false, now }).reason).toBe("unpackaged");
    expect(copy.decideStoreCleanup({ platform: "darwin", packaged: true, store: false, now }).reason).toBe("not-windows");
  });

  it("reads replace-store.ps1's exit codes", () => {
    expect(copy.cleanupResult(0)).toEqual({ kind: "none", removed: false });
    expect(copy.cleanupResult(10).removed).toBe(true);
    expect(copy.cleanupResult(11)).toEqual({ kind: "removed-kept-beside", removed: true });
    expect(copy.cleanupResult(20)).toEqual({ kind: "failed", removed: false });
    expect(copy.cleanupResult(-1).kind).toBe("unknown");
  });

  it("the script and the module name the same Store package, and the script ships with the app", () => {
    const script = readFileSync(new URL("../companion-app/replace-store.ps1", import.meta.url), "utf8");
    expect(script).toContain(`'${copy.STORE_PACKAGE_NAME}'`);
    const pkg = JSON.parse(readFileSync(new URL("../companion-app/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("store-copy.cjs");
    expect(pkg.build.extraResources).toContainEqual({ from: "replace-store.ps1", to: "replace-store.ps1" });
  });
});

describe("One companion per PC: the Store copy hands over to the website install", () => {
  it("starts the website install when there is one", () => {
    expect(copy.decideHandoff({ store: true, platform: "win32", directExists: true, now })).toEqual({ action: "handoff", reason: "website-install-found" });
    expect(copy.decideHandoff({ store: true, platform: "win32", directExists: false, now }).reason).toBe("no-website-install");
    expect(copy.decideHandoff({ store: false, platform: "win32", directExists: true, now }).reason).toBe("not-store");
  });

  it("runs itself when the website install it started a moment ago did not stay up (no loop)", () => {
    expect(copy.decideHandoff({ store: true, platform: "win32", directExists: true, lastHandoffAt: ago(MIN), now }).reason).toBe("handed-off-recently");
    expect(copy.decideHandoff({ store: true, platform: "win32", directExists: true, lastHandoffAt: ago(10 * MIN), now }).action).toBe("handoff");
  });

  it("keeps a start-with-Windows start hidden, and finds the per-user install folder", () => {
    expect(copy.handoffArgs(["--hidden"])).toEqual(["--hidden"]);
    expect(copy.handoffArgs([])).toEqual([]);
    expect(copy.directInstallExe("C:\\Users\\Kev\\AppData\\Local")).toMatch(/Programs[\\/]guilded-companion[\\/]Guilded Companion\.exe$/);
    expect(copy.directInstallExe("")).toBeNull();
  });

  it("opens the website page in the member's language when the Store is behind", () => {
    expect(copy.downloadPage("fr")).toBe("https://guilded.kcaron.top/fr/companion/");
    expect(copy.downloadPage("en")).toBe("https://guilded.kcaron.top/companion/");
  });
});
