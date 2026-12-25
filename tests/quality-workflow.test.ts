import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { judge } from "../mobile/scripts/check-expo-versions.mjs";

// Checks that went red with nothing wrong in the code, 19 to 25 December 2026: a new Expo patch, and a registry refusing.
const mismatch = (packageName: string, actualVersion: string, expectedVersionOrRange: string) => ({ packageName, packageType: "dependencies", actualVersion, expectedVersionOrRange });
const expo = (...dependencies: object[]) => judge(dependencies.length ? 1 : 0, JSON.stringify({ dependencies, upToDate: !dependencies.length }));

describe("the Expo version check", () => {
  it("passes with a warning when only Expo's newest patch is missing", () => {
    const { ok, behind } = expo(mismatch("expo", "58.1.4", "~58.1.5"), mismatch("expo-updates", "58.0.24", "~58.0.25"));
    expect(ok).toBe(true);
    expect(behind).toHaveLength(2);
    expect(expo()).toEqual({ ok: true, behind: [], wrong: [] });
  });

  it("still fails on a real mismatch, also beside a missing patch", () => {
    expect(expo(mismatch("expo", "58.0.9", "~58.1.5")).ok).toBe(false);
    expect(expo(mismatch("expo", "57.1.5", "~58.1.5")).ok).toBe(false);
    expect(expo(mismatch("expo", "58.1.6", "~58.1.5")).ok).toBe(false);
    expect(expo(mismatch("react", "19.3.0", "19.3.1")).ok).toBe(false);
    expect(expo(mismatch("expo", "58.1.4", "~58.1.5"), mismatch("react", "19.3.0", "19.3.1")).ok).toBe(false);
  });

  it("fails when the answer can't be read", () => {
    expect(judge(1, "").ok).toBe(false);
    expect(judge(1, "Error: network").ok).toBe(false);
    expect(judge(1, '{"dependencies":[]}').ok).toBe(false);
  });
});

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

/** Runs the script with a stand-in docker whose pulls work only from the registries in `serving`. */
function start(serving: string[]) {
  const folder = mkdtempSync(join(tmpdir(), "ci-postgres-"));
  folders.push(folder);
  writeFileSync(join(folder, "docker"), `#!/usr/bin/env bash\necho "$*" >> "${folder}/calls"\n[[ "$1" != pull ]] && exit 0\ncase "$3" in ${[...serving, "nothing"].map((s) => `${s}*`).join("|")}) exit 0;; esac\nexit 1\n`);
  chmodSync(join(folder, "docker"), 0o755);
  const result = spawnSync("bash", [fileURLToPath(new URL("../scripts/start-ci-postgres.sh", import.meta.url))], {
    encoding: "utf8", timeout: 20_000, env: { ...process.env, PATH: `${folder}${delimiter}${process.env["PATH"]}`, PAUSE_S: "0" }
  });
  return { status: result.status, calls: readFileSync(join(folder, "calls"), "utf8") };
}

describe.skipIf(process.platform === "win32")("the checks' PostgreSQL", () => {
  it("uses another registry when the first one refuses", () => {
    const { status, calls } = start(["mirror.gcr.io"]);
    expect(status).toBe(0);
    expect(calls).toMatch(/run .*mirror\.gcr\.io\/library\/postgres:18-alpine/);
  });

  it("fails when none of them answers", () => {
    const { status, calls } = start([]);
    expect(status).toBe(1);
    expect(calls).not.toMatch(/^run/m);
  });
});
