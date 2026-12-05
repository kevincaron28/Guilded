// Shared parts of the release helpers (scripts/release/README.md). Every helper prints its plan and changes nothing
// unless it is given --apply. No helper reads, prints or stores a secret: tokens and keys stay where they already live
// (the signing key path in GUILDED_RELEASE_SIGNING_KEY, the CurseForge token in .env.local, wrangler's own login, the SSH key).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const version = () => JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;

/**
 * Reads --name value and --flag options; anything else is refused so a typo never runs the real thing.
 * @param {string[]} argv
 * @param {{ values?: string[], flags?: string[] }} [spec]
 * @returns {Record<string, any>}
 */
export function parseArgs(argv, { values = [], flags = [] } = {}) {
  /** @type {Record<string, any>} */
  const out = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--apply") out.apply = true;
    else if (arg === "--dry-run") out.apply = false;
    else if (flags.includes(arg)) out[arg.slice(2)] = true;
    else if (values.includes(arg)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
      out[arg.slice(2)] = value;
    } else throw new Error(`Unknown option ${arg}`);
  }
  return out;
}

/** The folder a release is gathered in, the one scripts/curseforge-upload.mjs reads by default. */
export function releaseDir(v = version(), override) {
  return resolve(override ?? join(process.env.USERPROFILE || homedir(), "Desktop", `guilded-release-${v}`));
}

export const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** A step: a command (array) with an optional label and standard input. */
export const step = (label, command, extra = {}) => ({ label, command, ...extra });

const quote = (part) => /^[\w@%+=:,./\\-]+$/.test(part) ? part : `"${String(part).replace(/"/g, '\\"')}"`;
export const show = (command) => command.map(quote).join(" ");

/** Prints every step; with apply, runs them in order and stops at the first failure. Returns the exit code. */
export function execute(steps, apply, { cwd = repo } = {}) {
  console.log(apply ? "APPLY: running these steps." : "DRY RUN: nothing is changed. Add --apply to run these steps.");
  for (const [index, s] of steps.entries()) {
    console.log(`\n${index + 1}. ${s.label}\n   ${show(s.command)}${s.input ? "   (with a script on standard input)" : ""}`);
    if (!apply) {
      if (s.input) console.log(s.input.split("\n").map((line) => `      | ${line}`).join("\n"));
      continue;
    }
    const result = spawnSync(s.command[0], s.command.slice(1), {
      cwd, stdio: [s.input ? "pipe" : "inherit", "inherit", "inherit"], input: s.input, shell: process.platform === "win32" && /^(npm|npx)$/.test(s.command[0])
    });
    if (result.status !== 0) {
      console.error(`Step ${index + 1} failed (exit ${result.status ?? result.error?.message}). Nothing after it ran.`);
      return 1;
    }
  }
  return 0;
}

/** Runs main(argv) when the file is the entry point, turning thrown errors into one line and exit 1. */
export function runMain(url, main) {
  if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(url)) {
    const fail = (error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; };
    try { Promise.resolve(main(process.argv.slice(2))).then((code) => { process.exitCode = code; }, fail); }
    catch (error) { fail(error); }
  }
}
