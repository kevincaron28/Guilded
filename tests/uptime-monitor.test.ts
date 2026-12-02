import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const script = resolve("deploy/uptime-monitor/guilded-uptime.sh");

describe("uptime monitor script (static)", () => {
  it("is run by cron every 10 minutes and holds no secret", () => {
    expect(readFileSync("deploy/uptime-monitor/guilded-uptime.cron", "utf8")).toMatch(/^\*\/10 \* \* \* \* guilded-uptime \/usr\/local\/bin\/guilded-uptime\.sh/m);
    expect(readFileSync("deploy/uptime-monitor/guilded-uptime.env.example", "utf8")).toMatch(/^DISCORD_WEBHOOK_URL=\r?$/m);
    expect(readFileSync(script, "utf8")).toContain("https://guildedwow.com/health");
    expect(readFileSync(script, "utf8")).not.toContain("discord.com/api/webhooks");
  });
});

// Windows' "bash" may be WSL, so the behaviour runs where the script does: Linux (CI).
describe.skipIf(process.platform === "win32")("uptime monitor script (with a stand-in curl)", () => {
  it("alerts once when down, again to recover, and retries a message Discord refused", () => {
    const dir = mkdtempSync(join(tmpdir(), "uptime-"));
    try {
      // The stand-in answers the health check from the "health" file and records webhook posts.
      writeFileSync(join(dir, "curl"), `#!/usr/bin/env bash
if [ "$1" = "-K" ]; then
  cat >/dev/null
  [ -f "${dir}/refuse" ] && exit 22
  while [ $# -gt 1 ]; do [ "$1" = "--data" ] && echo "$2" >> "${dir}/posts"; shift; done
else
  cat "${dir}/health"
fi
`);
      chmodSync(join(dir, "curl"), 0o755);
      writeFileSync(join(dir, "env"), "DISCORD_WEBHOOK_URL=https://example.invalid/hook\r\n");
      const check = (health: string) => {
        writeFileSync(join(dir, "health"), health);
        return spawnSync("bash", [script], { env: { ...process.env, PATH: `${dir}:${process.env["PATH"]}`, GUILDED_UPTIME_ENV: join(dir, "env"), GUILDED_UPTIME_STATE: join(dir, "state"), GUILDED_UPTIME_WAIT: "0" } }).status;
      };
      const posts = () => { try { return readFileSync(join(dir, "posts"), "utf8").trim().split("\n"); } catch { return []; } };
      const good = '{"ok":true,"database":"ok"}\n200', bad = '{"ok":false,"database":"unavailable"}\n503';

      expect(check(good)).toBe(0);
      expect(posts()).toEqual([]);
      writeFileSync(join(dir, "refuse"), "");
      expect(check(bad)).toBe(1);
      rmSync(join(dir, "refuse"));
      expect(check(bad)).toBe(1);
      expect(check(bad)).toBe(1);
      expect(posts()).toHaveLength(1);
      expect(posts()[0]).toContain("HTTP 503, database unavailable");
      expect(check(good)).toBe(0);
      expect(check(good)).toBe(0);
      expect(posts()).toHaveLength(2);
      expect(posts()[1]).toContain("is back");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
