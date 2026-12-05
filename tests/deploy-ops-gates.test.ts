import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { envValue, pickPgTool, recoveryDirsToPrune, recoveryStamp, RECOVERY_NAME } from "../scripts/predeploy-backup.mjs";

// Ops audit of 3 December 2026 (docs/plans/AUDIT_2026-12-03_OPS_SECURITY.md, W1/W2/W5/W6): deploy/update.sh refuses a
// commit without green CI and dumps the database before it stops the bot; a watchdog timer on the bot server alerts
// when the bot, the disk, memory, the nightly backup or a guilded unit goes wrong.
const read = (file: string) => readFileSync(resolve(file), "utf8").replace(/\r\n/g, "\n");
const update = read("deploy/update.sh");
const library = read("deploy/application-update.sh");
const watchdog = resolve("deploy/watchdog/guilded-watchdog.sh");

describe("deploy/update.sh gates (static)", () => {
  it("checks CI and dumps the database before the bot is stopped", () => {
    const ci = update.indexOf('wait_for_green_ci "$HEAD_SHA"');
    const prepare = update.indexOf("prepare_prebuilt_application");
    const dump = update.indexOf('node "$SRC/scripts/predeploy-backup.mjs"');
    const stop = update.indexOf("systemctl stop guilded");
    expect(ci).toBeGreaterThan(update.indexOf('source "$SRC/deploy/application-update.sh"'));
    expect(ci).toBeLessThan(prepare);
    expect(prepare).toBeLessThan(dump);
    expect(dump).toBeLessThan(stop);
  });

  it("has loud, explicit overrides and stops untouched when a gate fails", () => {
    expect(update).toContain("--skip-ci-check) SKIP_CI_CHECK=1");
    expect(update).toContain("--skip-backup) SKIP_BACKUP=1");
    expect(update).toContain('SKIP_CI_CHECK="${GUILDED_SKIP_CI_CHECK:-0}"');
    expect(update).toContain('SKIP_BACKUP="${GUILDED_SKIP_BACKUP:-0}"');
    expect(library).toContain('CI_WORKFLOW="${CI_WORKFLOW:-quality.yml}"');
    expect(library).toContain("/actions/workflows/$CI_WORKFLOW/runs?head_sha=$sha");
    expect(update).toContain("CI CHECK SKIPPED");
    expect(update).toContain("DATABASE BACKUP SKIPPED");
    const dumpFailed = update.slice(update.indexOf("The database dump failed") - 400, update.indexOf("The database dump failed"));
    expect(dumpFailed).toContain("discard_own_staging");
  });

  it("installs the watchdog without ever stopping the deploy, and enables it only once its settings exist", () => {
    expect(update).toContain('install -m 755 "$APP/deploy/watchdog/guilded-watchdog.sh" /usr/local/lib/guilded/guilded-watchdog.sh');
    expect(update).toMatch(/if \[ -f \/etc\/guilded-watchdog\.env \]; then\n\s+systemctl enable --now guilded-watchdog\.timer/);
    const block = update.slice(update.indexOf("WATCHDOG_CHANGED=0"), update.indexOf("# The Caddy config"));
    expect(block).not.toMatch(/exit \d/);
  });
});

describe("the watchdog units (static)", () => {
  it("runs unprivileged every 3 minutes with the webhook as a credential", () => {
    const unit = read("deploy/watchdog/guilded-watchdog.service");
    expect(unit).toMatch(/^DynamicUser=yes$/m);
    expect(unit).toMatch(/^LoadCredential=env:\/etc\/guilded-watchdog\.env$/m);
    expect(unit).toMatch(/^ExecStart=\/usr\/local\/lib\/guilded\/guilded-watchdog\.sh$/m);
    expect(read("deploy/watchdog/guilded-watchdog.timer")).toMatch(/^OnUnitActiveSec=3min$/m);
    expect(read("deploy/watchdog/guilded-watchdog.env.example")).toMatch(/^DISCORD_WEBHOOK_URL=$/m);
    expect(read(watchdog)).not.toContain("discord.com/api/webhooks");
  });
});

describe("scripts/predeploy-backup.mjs (pure parts)", () => {
  it("keeps the newest recovery directories and never touches other names", () => {
    const names = ["2026-12-01T10-00-00-000Z", "2026-12-03T21-29-34-748Z", "notes", "2026-12-02T09-00-00-000Z", "2026-11-06T14-20-36-756Z"];
    expect(recoveryDirsToPrune(names, 2)).toEqual(["2026-12-01T10-00-00-000Z", "2026-11-06T14-20-36-756Z"]);
    expect(recoveryDirsToPrune(names, 0)).toHaveLength(3);
    expect(RECOVERY_NAME.test(recoveryStamp(new Date("2026-12-04T05:06:07.089Z")))).toBe(true);
  });

  it("reads one value of a dotenv file without running it", () => {
    const text = 'DATABASE_URL="postgresql://a:b@10.0.0.5:5432/guilded"\r\nexport OTHER=1\nDATABASE_URL=postgresql://later\n# DATABASE_URL=commented';
    expect(envValue(text, "DATABASE_URL")).toBe("postgresql://later");
    expect(envValue("A='x y'", "A")).toBe("x y");
    expect(envValue("A=", "A")).toBeUndefined();
  });

  it("prefers the newest PostgreSQL client tools", () => {
    expect(pickPgTool("pg_dump", ["16", "18", "main"])).toBe("/usr/lib/postgresql/18/bin/pg_dump");
    expect(pickPgTool("pg_dump", [])).toBe("pg_dump");
  });
});

// Windows' "bash" may be WSL, so the shell behaviour runs where the scripts do: Linux (CI).
describe.skipIf(process.platform === "win32")("the CI gate (with a stand-in curl)", () => {
  const state = (dir: string, json: string, extra = "") => {
    writeFileSync(join(dir, "answer.json"), json);
    return execFileSync("bash", ["-c", `set -euo pipefail; source deploy/application-update.sh; CI_WAIT_SECONDS=0; ${extra || 'ci_state "abc123"'}`], {
      encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env["PATH"]}` }
    }).trim();
  };

  it("reads success, failure, pending and missing for the exact commit", () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-gate-"));
    try {
      writeFileSync(join(dir, "curl"), `#!/usr/bin/env bash\ncat "${dir}/answer.json"\n`);
      chmodSync(join(dir, "curl"), 0o755);
      const run = (head_sha: string, status: string, conclusion: string | null) => ({ head_sha, status, conclusion });
      const wrap = (...runs: unknown[]) => JSON.stringify({ workflow_runs: runs });
      expect(state(dir, wrap(run("abc123", "completed", "success")))).toBe("success");
      expect(state(dir, wrap(run("abc123", "completed", "failure"), run("other", "completed", "success")))).toBe("failure");
      expect(state(dir, wrap(run("abc123", "completed", "failure"), run("abc123", "completed", "success")))).toBe("success");
      expect(state(dir, wrap(run("abc123", "in_progress", null)))).toBe("pending");
      expect(state(dir, wrap(run("other", "completed", "success")))).toBe("missing");
      expect(state(dir, "not json")).toBe("unknown");
      expect(state(dir, wrap(run("abc123", "completed", "success")), 'wait_for_green_ci "abc123" && echo GO')).toContain("GO");
      expect(state(dir, wrap(run("abc123", "completed", "failure")), 'wait_for_green_ci "abc123" || echo STOP')).toContain("STOP");
      expect(state(dir, wrap(run("abc123", "queued", null)), 'wait_for_green_ci "abc123" || echo STOP')).toContain("STOP");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(process.platform === "win32")("the watchdog (with stand-in curl, df and systemctl)", () => {
  it("alerts once per failing check, stays quiet while it lasts, says when it recovers, and waits out a deploy", () => {
    const dir = mkdtempSync(join(tmpdir(), "watchdog-"));
    try {
      const bin = join(dir, "bin");
      mkdirSync(bin);
      const script = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
      script("curl", `if [ "$1" = "-K" ]; then
  cat >/dev/null
  while [ $# -gt 1 ]; do [ "$1" = "--data" ] && echo "$2" >> "${dir}/posts"; shift; done
else
  cat "${dir}/health"
fi`);
      script("df", `echo "Filesystem 1024-blocks Used Available Capacity Mounted on"; echo "/dev/sda1 100 0 0 $(cat "${dir}/used")% /"`);
      script("systemctl", `if [ "$1" = list-units ]; then cat "${dir}/failed" 2>/dev/null; else echo enabled; fi`);
      writeFileSync(join(dir, "env"), "DISCORD_WEBHOOK_URL=https://example.invalid/hook\r\nSERVER_NAME=A1\nDAILY_REPORT_HOUR=off\n");
      writeFileSync(join(dir, "meminfo"), "MemTotal: 1000 kB\nMemAvailable: 500 kB\n");
      const posts = () => existsSync(join(dir, "posts")) ? readFileSync(join(dir, "posts"), "utf8").trim().split("\n") : [];
      const round = (o: { health?: string; used?: number; backupHoursAgo?: number; failed?: string } = {}) => {
        writeFileSync(join(dir, "health"), o.health ?? '{"ok":true,"database":"ok"}\n200');
        writeFileSync(join(dir, "used"), String(o.used ?? 40));
        writeFileSync(join(dir, "last-success"), `${new Date(Date.now() - (o.backupHoursAgo ?? 2) * 3600_000).toISOString()}\n`);
        writeFileSync(join(dir, "failed"), o.failed ?? "");
        return spawnSync("bash", [watchdog], { encoding: "utf8", env: {
          ...process.env, PATH: `${bin}:${process.env["PATH"]}`, GUILDED_WATCHDOG_ENV: join(dir, "env"), GUILDED_WATCHDOG_STATE: join(dir, "state"),
          GUILDED_WATCHDOG_LOCK: join(dir, "lock"), GUILDED_WATCHDOG_MEMINFO: join(dir, "meminfo"), GUILDED_WATCHDOG_BACKUP_FILE: join(dir, "last-success"), GUILDED_WATCHDOG_WAIT: "0"
        } }).status;
      };

      expect(round()).toBe(0);
      expect(posts()).toEqual([]);
      expect(round({ health: '{"ok":false,"database":"unavailable"}\n503', used: 95, backupHoursAgo: 40, failed: "guilded-offsite-backup.service loaded failed failed X\nguilded-watchdog.service loaded failed failed Y\n" })).toBe(0);
      expect(posts()).toHaveLength(4);
      expect(posts().join("\n")).toContain("HTTP 503, database unavailable");
      expect(posts().join("\n")).toContain("only 5% of the disk is free");
      expect(posts().join("\n")).toContain("40 hours ago");
      expect(posts().join("\n")).toContain("failed units: guilded-offsite-backup.service.");
      expect(posts().join("\n")).not.toContain("guilded-watchdog.service");
      round({ health: '{"ok":false}\n503', used: 95, backupHoursAgo: 40, failed: "guilded-offsite-backup.service loaded failed failed X\n" });
      expect(posts()).toHaveLength(4);
      round();
      expect(posts()).toHaveLength(8);
      expect(posts().slice(4).every((line) => line.includes("is fine again"))).toBe(true);

      // A deploy holding the update lock stops the bot on purpose: the bot check waits for the next round.
      writeFileSync(join(dir, "lock"), "");
      writeFileSync(join(dir, "health"), '{"ok":false}\n503');
      const holder = spawnSync("bash", ["-c", `exec 9>"${join(dir, "lock")}"; flock -n 9 && GUILDED_WATCHDOG_ENV="${join(dir, "env")}" GUILDED_WATCHDOG_STATE="${join(dir, "state")}" GUILDED_WATCHDOG_LOCK="${join(dir, "lock")}" GUILDED_WATCHDOG_MEMINFO="${join(dir, "meminfo")}" GUILDED_WATCHDOG_BACKUP_FILE="${join(dir, "last-success")}" GUILDED_WATCHDOG_WAIT=0 PATH="${bin}:$PATH" bash "${watchdog}" 9>&-`], { encoding: "utf8" });
      expect(holder.stdout).toContain("A deploy is running");
      expect(posts()).toHaveLength(8);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
