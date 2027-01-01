import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { gather, releaseFiles } from "../scripts/release/build-zips.mjs";
import { uploadCommand } from "../scripts/release/curseforge.mjs";
import { parseArgs } from "../scripts/release/lib.mjs";
import { keyProblem } from "../scripts/release/sign-feed.mjs";
import { movedTests, nextFeed, zipNames } from "../scripts/release/site-feed.mjs";
import { serverScript, uploadSteps } from "../scripts/release/upload-installer.mjs";

// Ops audit of 3 December 2026 ("December" table, item 2): the release steps live in scripts/release/, dry run by default.
const node = (script: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });

describe("scripts/release", () => {
  it("is a dry run unless --apply is given, and refuses unknown options", () => {
    expect(parseArgs([])["apply"]).toBe(false);
    expect(parseArgs(["--apply"])["apply"]).toBe(true);
    expect(parseArgs(["--apply", "--dry-run"])["apply"]).toBe(false);
    expect(() => parseArgs(["--aply"])).toThrow("Unknown option --aply");
    expect(() => parseArgs(["--out"], { values: ["--out"] })).toThrow("--out needs a value");
    const dry = node("scripts/release/build-zips.mjs");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("DRY RUN: nothing is changed");
    expect(dry.stdout).toContain("npm run addon:editions");
    expect(dry.stdout).toContain("npm run dungeons:zip");
    expect(dry.stdout).toContain("npm run duels:zip");
    expect(node("scripts/release/curseforge.mjs", ["--bogus"]).status).toBe(1);
  });

  it("gathers the release files under the names CurseForge and the website use, with SHA256SUMS", () => {
    const root = mkdtempSync(join(tmpdir(), "release-root-"));
    const out = mkdtempSync(join(tmpdir(), "release-out-"));
    try {
      const files = releaseFiles("1.2.3", root);
      const editions = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];
      expect(files.map((file) => file.name)).toEqual(["Guilded-v1.2.3.zip", "GuildedDungeons-v1.2.3.zip", "GuildedDuels-v1.2.3.zip",
        ...editions.flatMap((edition) => [`Guilded-v1.2.3-${edition}.zip`, `GuildedDungeons-v1.2.3-${edition}.zip`, `GuildedDuels-v1.2.3-${edition}.zip`]),
        "Guilded.Companion.Setup.1.2.3.exe", "Guilded.Companion.Setup.exe"]);
      const required = files.filter((file) => !file.optional);
      expect(required).toHaveLength(13);
      expect(gather(files, out)).toHaveLength(13);
      const fake = required.map((file) => ({ ...file, from: join(root, file.name) }));
      for (const file of fake) writeFileSync(file.from, file.name);
      expect(gather(fake, out)).toEqual([]);
      const sums = readFileSync(join(out, "SHA256SUMS"), "utf8").trim().split("\n");
      expect(sums).toHaveLength(13);
      expect(sums.some((line) => /^[0-9a-f]{64} {2}Guilded-v1\.2\.3-retail\.zip$/.test(line))).toBe(true);
      expect(sums.some((line) => /^[0-9a-f]{64} {2}Guilded-v1\.2\.3-forever\.zip$/.test(line))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("signs only with a key from GUILDED_RELEASE_SIGNING_KEY that lives outside the repository", () => {
    expect(keyProblem(undefined)).toContain("Set GUILDED_RELEASE_SIGNING_KEY");
    expect(keyProblem(resolve("package.json"))).toContain("Refused");
    expect(keyProblem(join(tmpdir(), "no-such-key.pem"))).toContain("No key file");
    const outside = mkdtempSync(join(tmpdir(), "release-key-"));
    try {
      writeFileSync(join(outside, "k.pem"), "not a real key");
      expect(keyProblem(join(outside, "k.pem"))).toBeUndefined();
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
    const refused = node("scripts/release/sign-feed.mjs", [], { GUILDED_RELEASE_SIGNING_KEY: resolve("package.json") });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("Refused");
  });

  it("uploads the installer as both names to the server and R2, keeping the old fixed name as .prev", () => {
    const script = serverScript("9.5.14", "/tmp/guilded-installer-9.5.14.exe");
    expect(script).toContain("sudo install -m 644 -D /tmp/guilded-installer-9.5.14.exe /var/lib/guilded/downloads/Guilded.Companion.Setup.9.5.14.exe");
    expect(script).toContain("sudo install -m 644 -D /tmp/guilded-installer-9.5.14.exe /var/lib/guilded/downloads/Guilded.Companion.Setup.exe");
    expect(script).toContain('sudo cp -p Guilded.Companion.Setup.exe "Guilded.Companion.Setup.exe.prev-$old"');
    expect(() => serverScript("9.5.14; rm -rf /", "/tmp/x")).toThrow("Not a release version");
    const steps = uploadSteps({ v: "9.5.14", file: "setup.exe", server: "ubuntu@host", keyFile: "key" });
    expect(steps.map((s) => s.command[0])).toEqual(["scp", "ssh", "npx", "npx"]);
    expect(steps[2]!.command).toContain("guilded-downloads/Guilded.Companion.Setup.9.5.14.exe");
    expect(steps[3]!.command).toContain("guilded-downloads/Guilded.Companion.Setup.exe");
    expect(steps[3]!.command).toContain("--remote");
    expect(uploadSteps({ v: "9.5.14", file: "s", server: "h", keyFile: "k", skipR2: true })).toHaveLength(2);
  });

  it("runs CurseForge's own dry run unless --apply is given", () => {
    expect(uploadCommand({ dir: "x" })).toContain("--dry-run");
    expect(uploadCommand({ dir: "x", apply: true })).not.toContain("--dry-run");
    expect(uploadCommand({ dir: "x", type: "beta", gameVersion: "1.60.1" })).toEqual(expect.arrayContaining(["--type", "beta", "--game-version", "1.60.1"]));
    expect(uploadCommand({ dir: "x", editions: "forever,retail" })).toEqual(expect.arrayContaining(["--editions", "forever,retail"]));
    expect(() => uploadCommand({ type: "final" })).toThrow("--type");
  });

  it("never holds a secret or a key in the repository", () => {
    for (const file of ["lib.mjs", "build-zips.mjs", "sign-feed.mjs", "upload-installer.mjs", "curseforge.mjs", "README.md"]) {
      const text = readFileSync(join("scripts/release", file), "utf8");
      expect(text).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
      expect(text).not.toMatch(/CURSEFORGE_API_TOKEN\s*=\s*\S/);
    }
  });

  it("points the website's feed at the new release and keeps the two versions before it for older companions", () => {
    const zips = (v: string) => Object.fromEntries(zipNames(v).map((name: string) => [name, `sum of ${name}`]));
    expect(zipNames("2.0.0")).toHaveLength(15);
    const feed = { verifiedAt: "x", guilded: { github: { version: "2.0.0", publishedAt: "2026-01-01", stage: "release", url: "old" }, curseforge: { version: "1.9.0" },
      companionDirect: { version: "2.0.0", url: "same", size: 1, sha256: "a" }, addonZips: { ...zips("2.0.0"), ...zips("1.9.0"), ...zips("1.8.0") }, signature: "s" } };
    const next = nextFeed(feed, { v: "2.1.0", day: "2026-02-03", installer: { size: 2, sha256: "b" }, zips: zips("2.1.0") });
    expect(next.guilded.github).toEqual({ version: "2.1.0", publishedAt: "2026-02-03", stage: "release", url: "https://github.com/kevincaron28/Guilded/releases/tag/v2.1.0" });
    expect(next.guilded.companionDirect).toEqual({ version: "2.1.0", url: "same", size: 2, sha256: "b" });
    expect(next.guilded.curseforge).toEqual({ version: "1.9.0" });
    expect(Object.keys(next.guilded.addonZips)).toEqual([...zipNames("2.1.0"), ...zipNames("2.0.0"), ...zipNames("1.9.0")]);
    // The tests that hold the shown version move with it, and a text that changed shape stops the script.
    const files = { "tests/site-release-line.test.mjs": readFileSync("tests/site-release-line.test.mjs", "utf8"), "tests/curseforge-pointer.test.mjs": readFileSync("tests/curseforge-pointer.test.mjs", "utf8") };
    const { version, publishedAt } = JSON.parse(readFileSync("site/releases.json", "utf8")).guilded.github;
    const moved = movedTests(files, { v: version, day: publishedAt }, { v: "99.1.0", day: "2030-12-31" });
    expect(moved["tests/site-release-line.test.mjs"]).toContain('data-fr="31 décembre 2030">December 31, 2030</time>');
    expect(moved["tests/curseforge-pointer.test.mjs"]).toContain('github.version).toBe("99.1.0")');
    expect(() => movedTests(files, { v: "0.0.1", day: publishedAt }, { v: "99.1.0", day: "2030-12-31" })).toThrow("Not found in the tests");
  });
});
