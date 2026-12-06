import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// deploy/auto-rollback.sh: off unless asked for; puts the previous build back when the new one fails its health check.
// The behaviour tests are the dry run: the real script and restore_application, with stand-ins for systemctl and curl.
const read = (file: string) => readFileSync(resolve(file), "utf8").replace(/\r\n/g, "\n");
const update = read("deploy/update.sh");

describe("deploy/update.sh automatic rollback (static)", () => {
  it("is off unless asked for, and runs only after a failed health check", () => {
    expect(update).toContain('AUTO_ROLLBACK="${GUILDED_AUTO_ROLLBACK:-0}"');
    expect(update).toContain("--auto-rollback) AUTO_ROLLBACK=1");
    expect(update.match(/auto_rollback "\$APP"/g)).toHaveLength(1);
    const failed = update.indexOf("did not answer healthy within $HEALTH_WAIT");
    expect(failed).toBeGreaterThan(0);
    expect(update.indexOf('auto_rollback "$APP"')).toBeGreaterThan(failed);
    expect(update.slice(failed)).toMatch(/if \[ "\$AUTO_ROLLBACK" = 1 \]; then/);
    expect(update.trimEnd().endsWith("exit 1")).toBe(true);
  });

  it("keeps the CI gate and the dump before the stop, and never touches the database", () => {
    expect(update.indexOf('wait_for_green_ci "$HEAD_SHA"')).toBeLessThan(update.indexOf("systemctl stop guilded"));
    expect(update.indexOf("predeploy-backup.mjs")).toBeLessThan(update.indexOf("systemctl stop guilded"));
    expect(read("deploy/auto-rollback.sh")).not.toMatch(/pg_restore|prisma|psql|migrate deploy/);
  });
});

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

// A fake /opt: the running (new, broken) application and the one saved before the switch.
function fixture({ migrationsDiffer = false, healthy = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "guilded-rollback-"));
  roots.push(root);
  const app = join(root, "guilded"), previous = `${app}.previous.abcd1234`, unit = join(root, "guilded.service"), bin = join(root, "bin");
  for (const [dir, build] of [[app, "new"], [previous, "old"]] as const) {
    mkdirSync(join(dir, "prisma", "migrations", "1_init"), { recursive: true });
    writeFileSync(join(dir, "prisma", "migrations", "1_init", "migration.sql"), "select 1;\n");
    writeFileSync(join(dir, "build"), build);
  }
  if (migrationsDiffer) { mkdirSync(join(app, "prisma", "migrations", "2_more")); writeFileSync(join(app, "prisma", "migrations", "2_more", "migration.sql"), "select 2;\n"); }
  writeFileSync(join(app, ".env.local"), "CURRENT=1\n");
  writeFileSync(join(previous, ".recovery-service"), "old unit\n");
  writeFileSync(unit, "new unit\n");
  mkdirSync(bin);
  const stub = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  stub("systemctl", `echo "$*" >> "${root}/systemctl.log"`);
  stub("curl", healthy ? "exit 0" : "exit 7");
  const run = () => spawnSync("bash", ["-c", 'set -euo pipefail; export PATH="$1:$PATH"; source deploy/application-update.sh; source deploy/auto-rollback.sh; ROLLBACK_WAIT_SECONDS=2; auto_rollback "$2" "$3" "$4" http://127.0.0.1:1/health', "_", bin, app, previous, unit], { encoding: "utf8" });
  const calls = () => (existsSync(join(root, "systemctl.log")) ? readFileSync(join(root, "systemctl.log"), "utf8").trim().split("\n") : []);
  return { root, app, previous, unit, run, calls };
}

describe.skipIf(process.platform === "win32")("deploy/auto-rollback.sh (dry run)", () => {
  it("puts the previous build and service file back, keeps the settings and the failed build, and starts it", () => {
    const f = fixture();
    const result = f.run();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(readFileSync(join(f.app, "build"), "utf8")).toBe("old");
    expect(readFileSync(join(f.app, ".env.local"), "utf8")).toBe("CURRENT=1\n");
    expect(readFileSync(f.unit, "utf8")).toBe("old unit\n");
    expect(readdirSync(f.root).filter((name) => name.startsWith("guilded.failed."))).toHaveLength(1);
    expect(f.calls()).toEqual(["stop guilded", "daemon-reload", "reset-failed guilded", "start guilded"]);
  });

  it("does nothing at all when the database migrations changed", () => {
    const f = fixture({ migrationsDiffer: true });
    const result = f.run();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("migrations changed");
    expect(readFileSync(join(f.app, "build"), "utf8")).toBe("new");
    expect(f.calls()).toEqual([]);
  });

  it("reports a failure when the previous build is not healthy either", () => {
    const f = fixture({ healthy: false });
    const result = f.run();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("did not answer healthy either");
    expect(readFileSync(join(f.app, "build"), "utf8")).toBe("old");
  });
});
