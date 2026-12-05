import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Ops audit of 3 December 2026 ("December" table, item 4): the watchdog posts one short report line a day per server,
// with Cloudflare's Worker requests and R2 storage when a read-only token is set, and warns at 80% of the free plan
// (docs/WORKER_QUOTA.md). The same script runs on the database server with HEALTH_URL=off and POSTGRES_CHECK=on.
const read = (file: string) => readFileSync(resolve(file), "utf8").replace(/\r\n/g, "\n");
const watchdog = resolve("deploy/watchdog/guilded-watchdog.sh");

describe("the daily report (static)", () => {
  it("keeps the Cloudflare token off the command line and out of the repository", () => {
    const text = read(watchdog);
    expect(text).toContain("printf 'header = \"Authorization: Bearer %s\"\\n' \"$CF_TOKEN\" | curl -K -");
    expect(text).not.toMatch(/Authorization: Bearer \$CF_TOKEN/);
    const example = read("deploy/watchdog/guilded-watchdog.env.example");
    expect(example).toMatch(/^CLOUDFLARE_API_TOKEN=$/m);
    expect(example).toMatch(/^CLOUDFLARE_ACCOUNT_ID=$/m);
    expect(read("deploy/db-vm/guilded-watchdog.env.example")).toMatch(/^HEALTH_URL=off$/m);
  });

  it("uses the free-plan limits the quota page documents", () => {
    expect(read("docs/WORKER_QUOTA.md")).toContain("100,000 requests a day");
    const text = read(watchdog);
    expect(text).toContain('WORKER_LIMIT="$(number "$(setting WORKER_DAILY_LIMIT)" 100000)"');
    expect(text).toContain('R2_LIMIT_GB="$(number "$(setting R2_FREE_GB)" 10)"');
    expect(text).toContain('WARN_PERCENT="$(number "$(setting WARN_PERCENT)" 80)"');
  });
});

describe("deploy/db-vm/setup-db-vm.sh (static)", () => {
  const setup = read("deploy/db-vm/setup-db-vm.sh");
  it("rebuilds the database server with the live settings, dry run by default", () => {
    expect(setup).toMatch(/^APPLY=0$/m);
    expect(setup).toMatch(/^PG_VERSION=18$/m);
    expect(setup).toMatch(/^VCN=10\.0\.0\.0\/24$/m);
    expect(setup).toContain('HBA_LINE="hostssl $DB_NAME $DB_USER $VCN scram-sha-256"');
    expect(setup).toContain("listen_addresses = 'localhost,$PRIVATE_IP'");
    expect(setup).toContain('RULE=(-p tcp -s "$VCN" --dport 5432 -m state --state NEW -j ACCEPT)');
    expect(setup).toContain("guilded-uptime.cron");
    expect(setup).toContain('"$REPO_DIR/deploy/db-vm/guilded-watchdog.env.example" /etc/guilded-watchdog.env');
    expect(setup).toContain("deploy/collector/install.sh");
    expect(setup).toContain("Restore only into an empty database");
  });

  it("never puts the database password in an argument", () => {
    expect(setup).not.toMatch(/psql[^\n]*-c[^\n]*password/i);
    expect(setup).toContain("| sudo -u postgres psql -v ON_ERROR_STOP=1 -q >/dev/null");
  });
});

describe.skipIf(process.platform === "win32")("deploy/db-vm/setup-db-vm.sh (dry run)", () => {
  it("prints its plan and changes nothing", () => {
    const result = spawnSync("bash", ["deploy/db-vm/setup-db-vm.sh", "--private-ip", "10.0.0.145", "--skip-collector"], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("DRY RUN: nothing is changed");
    expect(result.stdout).toContain("hostssl guilded guilded 10.0.0.0/24 scram-sha-256");
    expect(result.stdout).toContain("listen_addresses = 'localhost,10.0.0.145'");
    expect(result.stdout).not.toContain("Goblin Ledger collector");
  });
});

// Windows' "bash" may be WSL, so the shell behaviour runs where the script does: Linux (CI).
describe.skipIf(process.platform === "win32")("the daily report (with stand-in curl, df, systemctl and pg_isready)", () => {
  let dir = "";
  const at = (iso: string) => String(Math.floor(Date.parse(iso) / 1000));
  const posts = () => existsSync(join(dir, "posts")) ? read(join(dir, "posts")).trim().split("\n") : [];
  const lines = (name: string) => existsSync(join(dir, name)) ? read(join(dir, name)).trim().split("\n") : [];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "watchdog-daily-"));
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const script = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
    // curl: with -K it is either a webhook post (recorded) or a Cloudflare query (answered from a fixture); its
    // arguments are recorded so the test can prove the token never appears there.
    script("curl", `echo "$*" >> "${dir}/curl-args"
if [ "$1" = "-K" ]; then
  cat >> "${dir}/curl-stdin"
  url=""; data=""
  while [ $# -gt 0 ]; do [ "$1" = "--data" ] && data="$2"; url="$1"; shift; done
  case "$url" in
    *graphql*) echo graphql >> "${dir}/cf-calls"; case "$data" in *workersInvocations*) cat "${dir}/workers" ;; *) cat "${dir}/r2" ;; esac ;;
    *) echo "$data" >> "${dir}/posts" ;;
  esac
else
  echo health >> "${dir}/health-calls"
  printf '{"ok":true,"database":"ok"}\\n200'
fi`);
    script("df", `echo "Filesystem 1024-blocks Used Available Capacity Mounted on"; echo "/dev/sda1 100 0 0 47% /"`);
    script("systemctl", `if [ "$1" = list-units ]; then echo "$*" >> "${dir}/units-args"; else echo enabled; fi`);
    script("pg_isready", `exit "$(cat "${dir}/pg" 2>/dev/null || echo 0)"`);
    writeFileSync(join(dir, "meminfo"), "MemTotal: 12000000 kB\nMemAvailable: 9000000 kB\n");
    writeFileSync(join(dir, "uptime"), "300000.52 1000.1\n");
    writeFileSync(join(dir, "workers"), JSON.stringify({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [
      { sum: { requests: 60000 }, dimensions: { scriptName: "guilded-wow" } }, { sum: { requests: 25000 }, dimensions: { scriptName: "other" } }] }] } }, errors: null }, null, 2));
    writeFileSync(join(dir, "r2"), JSON.stringify({ data: { viewer: { accounts: [{ r2StorageAdaptiveGroups: [
      { max: { payloadSize: 1_200_000_000, metadataSize: 0 }, dimensions: { bucketName: "guilded-backups" } },
      { max: { payloadSize: 300_000_000, metadataSize: 0 }, dimensions: { bucketName: "guilded-downloads" } }] }] } } }));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const round = (now: string, env: string, args: string[] = []) => {
    writeFileSync(join(dir, "env"), `DISCORD_WEBHOOK_URL=https://example.invalid/hook\nSERVER_NAME=A1\n${env}`);
    const nowSeconds = Number(at(now));
    writeFileSync(join(dir, "last-success"), `${new Date((nowSeconds - 5 * 3600) * 1000).toISOString()}\n`);
    writeFileSync(join(dir, "last-restore-test"), `${new Date((nowSeconds - 3 * 86400) * 1000).toISOString()}\n`);
    return spawnSync("bash", [watchdog, ...args], { encoding: "utf8", env: {
      ...process.env, PATH: `${join(dir, "bin")}:${process.env["PATH"]}`, GUILDED_WATCHDOG_ENV: join(dir, "env"), GUILDED_WATCHDOG_STATE: join(dir, "state"),
      GUILDED_WATCHDOG_LOCK: join(dir, "lock"), GUILDED_WATCHDOG_MEMINFO: join(dir, "meminfo"), GUILDED_WATCHDOG_BACKUP_FILE: join(dir, "last-success"),
      GUILDED_WATCHDOG_RESTORE_FILE: join(dir, "last-restore-test"), GUILDED_WATCHDOG_UPTIME: join(dir, "uptime"), GUILDED_WATCHDOG_WAIT: "0",
      GUILDED_WATCHDOG_NOW: String(nowSeconds)
    } });
  };

  it("posts one line a day after the report hour, and nothing about Cloudflare without a token", () => {
    expect(round("2026-12-05T06:30:00Z", "").status).toBe(0);
    expect(posts()).toEqual([]);
    expect(round("2026-12-05T07:01:00Z", "").status).toBe(0);
    expect(posts()).toHaveLength(1);
    const line = posts()[0]!;
    expect(line).toContain("📋 Guilded daily (A1): up 3 d 11 h · disk 47% used · memory 75% free of 11718 MB");
    expect(line).toContain("last backup 5 h ago · last restore test 3 days ago.");
    expect(line).not.toMatch(/Workers|R2|Cloudflare|Warning/);
    expect(line).toContain('"allowed_mentions":{"parse":[]}');
    expect(lines("cf-calls")).toEqual([]);
    round("2026-12-05T13:00:00Z", "");
    expect(posts()).toHaveLength(1);
    round("2026-12-06T06:59:00Z", "");
    expect(posts()).toHaveLength(1);
    round("2026-12-06T07:03:00Z", "");
    expect(posts()).toHaveLength(2);
    // "off" stops it; --daily posts now whatever the hour or the state.
    round("2026-12-07T09:00:00Z", "DAILY_REPORT_HOUR=off\n");
    expect(posts()).toHaveLength(2);
    expect(round("2026-12-07T09:00:00Z", "DAILY_REPORT_HOUR=off\n", ["--daily"]).status).toBe(0);
    expect(posts()).toHaveLength(3);
  });

  it("adds yesterday's Worker requests and the R2 storage, warns at 80% of the free plan, and never passes the token as an argument", () => {
    round("2026-12-05T08:00:00Z", "CLOUDFLARE_API_TOKEN=secret-token-value\nCLOUDFLARE_ACCOUNT_ID=abc123\n");
    expect(posts()).toHaveLength(1);
    const line = posts()[0]!;
    expect(line).toMatch(/^\{"content":"⚠️ Guilded daily \(A1\)/);
    expect(line).toContain("Workers 85,000 requests yesterday (85% of 100,000)");
    expect(line).toContain("R2 1.5 GB stored (15% of 10 GB)");
    expect(line).toContain("Warning: Workers used 85% of the free daily limit yesterday");
    expect(line).not.toContain("R2 storage is at");
    expect(lines("cf-calls")).toHaveLength(2);
    expect(read(join(dir, "curl-args"))).not.toContain("secret-token-value");
    expect(read(join(dir, "curl-args"))).toContain('"s":"2026-12-04T00:00:00Z","e":"2026-12-05T00:00:00Z"');
    expect(read(join(dir, "curl-stdin"))).toContain('header = "Authorization: Bearer secret-token-value"');

    // Under 80%: no warning. A Cloudflare failure is one short word in the line, not a lost report.
    writeFileSync(join(dir, "workers"), JSON.stringify({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [] }] } } }));
    writeFileSync(join(dir, "r2"), JSON.stringify({ data: null, errors: [{ message: "not authorized" }] }));
    round("2026-12-06T08:00:00Z", "CLOUDFLARE_API_TOKEN=secret-token-value\nCLOUDFLARE_ACCOUNT_ID=abc123\n");
    const next = posts()[1]!;
    expect(next).toMatch(/^\{"content":"📋 /);
    expect(next).toContain("Workers 0 requests yesterday (0% of 100,000)");
    expect(next).toContain("R2: Cloudflare did not answer");
    expect(next).not.toContain("Warning");
  });

  it("runs on the database server: no bot check, PostgreSQL and the collector units watched", () => {
    const env = "HEALTH_URL=off\nPOSTGRES_CHECK=on\nUNIT_PATTERNS=guilded* goblin* postgresql*\nDAILY_REPORT_HOUR=off\n";
    expect(round("2026-12-05T08:00:00Z", env).status).toBe(0);
    expect(posts()).toEqual([]);
    expect(lines("health-calls")).toEqual([]);
    expect(lines("units-args")[0]).toContain("guilded* goblin* postgresql*");
    writeFileSync(join(dir, "pg"), "2");
    round("2026-12-05T08:03:00Z", env);
    expect(posts()).toHaveLength(1);
    expect(posts()[0]).toContain("PostgreSQL does not accept connections");
    writeFileSync(join(dir, "pg"), "0");
    round("2026-12-05T08:06:00Z", env);
    expect(posts()[1]).toContain("postgres is fine again");
  });
});
