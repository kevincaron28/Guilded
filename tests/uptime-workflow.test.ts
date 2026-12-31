import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// The check step's own script, taken out of the workflow and run the way GitHub runs it (bash -e -o pipefail), with a
// stand-in for `node` that finishes at once. From 23 to 25 December 2026 every watch that found everything up ended
// red, because `-e` stopped the script on the first command that answered non-zero.
const workflow = readFileSync(new URL("../.github/workflows/uptime.yml", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const block = /\n {8}run: \|\n([\s\S]*?)\n {2}next:/.exec(workflow)?.[1] ?? "";
const script = block.replace(/^ {10}/gm, "");

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

/** `down` maps a target to what its watcher reports; a target that is not listed is up. `watching`: still busy long after the test. */
function run(down: Record<string, string>, crashed: string[] = [], watching: string[] = []) {
  const folder = mkdtempSync(join(tmpdir(), "uptime-"));
  folders.push(folder);
  const executable = (name: string, body: string) => {
    writeFileSync(join(folder, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(folder, name), 0o755);
  };
  executable("node", [
    ...Object.entries(down).map(([target, why]) => `[[ "$2" == ${target} ]] && { echo "failed=${why}" >> "$GITHUB_OUTPUT"; exit 1; }`),
    ...crashed.map((target) => `[[ "$2" == ${target} ]] && exit 7`),
    ...watching.map((target) => `[[ "$2" == ${target} ]] && exec sleep 60`),
    "exit 0"
  ].join("\n"));
  executable("curl", `printf '%s\\n' "$*" >> "${folder}/sent"`);
  writeFileSync(join(folder, "step.sh"), script);
  writeFileSync(join(folder, "output"), "");
  writeFileSync(join(folder, "sent"), "");
  const result = spawnSync("bash", ["--noprofile", "--norc", "-e", "-o", "pipefail", join(folder, "step.sh")], {
    encoding: "utf8",
    timeout: 20_000,
    env: {
      ...process.env, PATH: `${folder}${delimiter}${process.env["PATH"]}`, RUNNER_TEMP: folder, GITHUB_OUTPUT: join(folder, "output"),
      GITHUB_REPOSITORY: "owner/repo", GITHUB_RUN_ID: "1", GRACE_SECONDS: "2", MINUTES: "0", WEBHOOK: "https://example.invalid/hook"
    }
  });
  return { code: result.status, output: readFileSync(join(folder, "output"), "utf8"), sent: readFileSync(join(folder, "sent"), "utf8") };
}

// `wait -n -p` needs bash 5.1, which GitHub's Linux machines have.
describe.skipIf(process.platform !== "linux")("the uptime workflow's check step", () => {
  it("ends green when everything stayed up, so the next watch starts", () => {
    expect(script).toContain("external-uptime.mjs");
    expect(run({})).toEqual({ code: 0, output: "", sent: "" });
  });

  it("alerts and ends red when the site is down", () => {
    const { code, output, sent } = run({ guilded: "bot: no answer" });
    expect(code).toBe(1);
    expect(output).toBe("failed=bot: no answer\n");
    expect(sent).toContain("Uptime check failed: bot: no answer.");
  });

  it("reports both targets when both are down", () => {
    const { code, sent } = run({ guilded: "bot: no answer", goblin: "Goblin Ledger: prices are 13 hours old" });
    expect(code).toBe(1);
    expect(sent).toContain("bot: no answer");
    expect(sent).toContain("prices are 13 hours old");
  });

  // 28 December 2026: the website stopped answering at 01:47 UTC, and the failure email came at 06:45, when Goblin Ledger's watch ended.
  it("ends at once when Guilded is down, though Goblin Ledger's watch still runs", () => {
    const started = Date.now();
    expect(run({ guilded: "website: HTTP 502" }, [], ["goblin"])).toMatchObject({ code: 1, output: "failed=website: HTTP 502\n" });
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it("says so when a watcher itself crashes", () => {
    const { code, sent } = run({}, ["goblin"]);
    expect(code).toBe(1);
    expect(sent).toContain("goblin: the check itself");
  });

  it("keeps watching Guilded when only Goblin Ledger is down", () => {
    expect(script).toMatch(/if \[\[ \$target == guilded && -n "\$why"/);
  });
});
