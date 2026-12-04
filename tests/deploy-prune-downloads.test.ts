import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Old companion installers on the bot server are pruned by deploy/prune-downloads.sh, run by a systemd path
// unit whenever /var/lib/guilded/downloads changes; deploy/update.sh installs that unit. The behaviour test
// needs bash and GNU find, so it is skipped on Windows.
const script = readFileSync(resolve("deploy/prune-downloads.sh"), "utf8").replace(/\r\n/g, "\n");
const update = readFileSync(resolve("deploy/update.sh"), "utf8").replace(/\r\n/g, "\n");
const service = readFileSync(resolve("deploy/guilded-prune-downloads.service"), "utf8");
const pathUnit = readFileSync(resolve("deploy/guilded-prune-downloads.path"), "utf8");

describe("installer pruning (static)", () => {
  it("watches the downloads folder and keeps three", () => {
    expect(pathUnit).toContain("PathChanged=/var/lib/guilded/downloads");
    expect(pathUnit).toContain("Unit=guilded-prune-downloads.service");
    expect(service).toContain("/opt/guilded/deploy/prune-downloads.sh /var/lib/guilded/downloads 3");
    expect(service).toContain("ReadWritePaths=/var/lib/guilded/downloads");
  });

  it("only matches versioned installers and rollback copies, never the fixed-name download", () => {
    const patterns = script.match(/^prune '[^']+'$/gm) ?? [];
    expect(patterns).toHaveLength(2);
    for (const line of patterns) {
      const regex = new RegExp(`^${line.slice("prune '".length, -1)}$`);
      expect(regex.test("Guilded.Companion.Setup.exe")).toBe(false);
      expect(regex.test("Guilded-v9.5.11.zip")).toBe(false);
    }
    expect(script).toContain('rm -f -- "$DIR/$name"');
  });

  it("is installed by deploy/update.sh without ever stopping the deploy", () => {
    const start = update.indexOf("PRUNE_UNITS_CHANGED=0");
    const end = update.indexOf("# The Caddy config");
    expect(start).toBeGreaterThan(update.indexOf("if ! activate_application"));
    expect(start).toBeLessThan(update.indexOf('say "Restarting the bot"'));
    const block = update.slice(start, end);
    expect(block).toContain("systemctl enable --now guilded-prune-downloads.path");
    expect(block).not.toMatch(/exit \d/);
  });

  it("parses under bash -n", () => {
    if (process.platform === "win32") return;
    execFileSync("bash", ["-n", resolve("deploy/prune-downloads.sh")]);
  });
});

describe.skipIf(process.platform === "win32")("deploy/prune-downloads.sh (behaviour)", () => {
  it("keeps the three newest by version number and leaves other files alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "guilded-downloads-"));
    const versions = ["9.4.8", "9.5.0", "9.5.8", "9.5.9", "9.5.10", "9.5.11"];
    for (const v of versions) {
      writeFileSync(join(dir, `Guilded.Companion.Setup.${v}.exe`), v);
      writeFileSync(join(dir, `Guilded.Companion.Setup.exe.prev-${v}`), v);
    }
    writeFileSync(join(dir, "Guilded.Companion.Setup.exe"), "current");
    writeFileSync(join(dir, "notes.txt"), "keep");
    mkdirSync(join(dir, "Guilded.Companion.Setup.1.0.0.exe")); // a folder, never removed

    execFileSync("bash", [resolve("deploy/prune-downloads.sh"), dir, "3"]);

    expect(readdirSync(dir).sort()).toEqual(
      [
        "Guilded.Companion.Setup.1.0.0.exe",
        "Guilded.Companion.Setup.9.5.10.exe",
        "Guilded.Companion.Setup.9.5.11.exe",
        "Guilded.Companion.Setup.9.5.9.exe",
        "Guilded.Companion.Setup.exe",
        "Guilded.Companion.Setup.exe.prev-9.5.10",
        "Guilded.Companion.Setup.exe.prev-9.5.11",
        "Guilded.Companion.Setup.exe.prev-9.5.9",
        "notes.txt",
      ].sort(),
    );

    // A second run removes nothing.
    const again = execFileSync("bash", [resolve("deploy/prune-downloads.sh"), dir, "3"], { encoding: "utf8" });
    expect(again).not.toContain("Removed");
  });

  it("does nothing when the folder is missing and refuses a bad count", () => {
    const missing = join(tmpdir(), "guilded-downloads-missing-xyz");
    expect(execFileSync("bash", [resolve("deploy/prune-downloads.sh"), missing], { encoding: "utf8" })).toContain(
      "nothing to prune",
    );
    expect(() => execFileSync("bash", [resolve("deploy/prune-downloads.sh"), missing, "0"], { stdio: "pipe" })).toThrow();
  });
});
