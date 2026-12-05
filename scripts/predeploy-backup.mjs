#!/usr/bin/env node
// Database dump taken by deploy/update.sh right before it stops the bot (audit 3 December 2026, W5): a deploy that
// migrates the database always has a fresh copy beside it, without anyone remembering to run a preflight.
//
//   node scripts/predeploy-backup.mjs --env /opt/guilded/.env.local --dir /home/ubuntu/guilded-recovery \
//        --app /opt/guilded --commit <sha of the running code> [--keep 5]
//
// Writes <dir>/<UTC stamp>/database.dump (pg_dump custom format, written once by pg_dump itself: nothing is held in
// memory or copied), checks it with pg_restore --list, adds application.tar.gz (the running code and its settings, without node_modules; root-only like the dump)
// and commit.txt, then keeps only the newest --keep recovery directories. The layout is the one the owner's
// preflight used, so scripts/backup-oracle-offsite.mjs can still copy a directory to the PC.
// Only reads the database. Prints no secret: the password goes to pg_dump in its environment, never in arguments.

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pgEnvFromUrl } from "./offsite-backup.mjs";

/** A recovery directory name: an ISO time with ':' and '.' turned into '-' (2026-12-03T21-29-34-748Z). */
export const RECOVERY_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d{3})?Z$/;
export const recoveryStamp = (now = new Date()) => now.toISOString().replace(/[:.]/g, "-");

/** Pure: the recovery directories to delete so the newest `keep` remain. Names that are not recovery stamps are never touched. */
export function recoveryDirsToPrune(names, keep) {
  const keepCount = Math.max(1, Math.floor(Number(keep) || 0));
  return names.filter((name) => RECOVERY_NAME.test(name)).sort().reverse().slice(keepCount);
}

/** Pure: one value of a dotenv file (last assignment wins, quotes and a Windows line ending dropped). The file is read, never run. */
export function envValue(text, name) {
  let value;
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || match[1] !== name) continue;
    let raw = match[2].trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) raw = raw.slice(1, -1);
    value = raw;
  }
  return value || undefined;
}

/** Pure: the newest PostgreSQL client among /usr/lib/postgresql/<n>/bin (the server's version 18 tools), else the one on PATH. */
export function pickPgTool(tool, versions) {
  const newest = versions.filter((v) => /^\d+$/.test(v)).map(Number).sort((a, b) => b - a)[0];
  return newest === undefined ? tool : `/usr/lib/postgresql/${newest}/bin/${tool}`;
}

function pgTool(tool) {
  let versions = [];
  try { versions = readdirSync("/usr/lib/postgresql").filter((v) => existsSync(`/usr/lib/postgresql/${v}/bin/${tool}`)); } catch { /* not installed there */ }
  return pickPgTool(tool, versions);
}

function parseArgs(argv) {
  const options = { keep: "5" };
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.replace(/^--/, ""), value = argv[i + 1];
    if (!["env", "dir", "app", "commit", "keep"].includes(name ?? "") || value === undefined) throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    options[name] = value;
  }
  for (const need of ["env", "dir", "app"]) if (!options[need]) throw new Error(`--${need} is required.`);
  return options;
}

function run(command, args, env) {
  const result = spawnSync(command, args, { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  if (result.error) throw new Error(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} failed (exit ${result.status}): ${(result.stderr || "").trim().split("\n").slice(-3).join(" | ")}`);
}

export function predeployBackup(options, now = new Date()) {
  const databaseUrl = envValue(readFileSync(options.env, "utf8"), "DATABASE_URL");
  if (!databaseUrl) throw new Error(`DATABASE_URL is not set in ${options.env}.`);
  const env = pgEnvFromUrl(databaseUrl);
  mkdirSync(options.dir, { recursive: true, mode: 0o700 });
  chmodSync(options.dir, 0o700);
  const dir = join(options.dir, recoveryStamp(now));
  mkdirSync(dir, { mode: 0o700 });
  try {
    const dump = join(dir, "database.dump");
    run(pgTool("pg_dump"), ["--format=custom", "--no-owner", `--file=${dump}`], env);
    chmodSync(dump, 0o600);
    run(pgTool("pg_restore"), ["--list", dump], {});
    const archive = join(dir, "application.tar.gz");
    run("tar", ["--exclude=node_modules", "--exclude=backups", "--exclude=dist", "-czf", archive, "-C", options.app, "."], {});
    chmodSync(archive, 0o600);
    writeFileSync(join(dir, "commit.txt"), `${options.commit ?? "unknown"}\n`, { mode: 0o600 });
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  const pruned = recoveryDirsToPrune(readdirSync(options.dir), options.keep);
  for (const name of pruned) rmSync(join(options.dir, name), { recursive: true, force: true });
  return { recoveryDirectory: dir, databaseBytes: statSync(join(dir, "database.dump")).size, pruned: pruned.length };
}

if (process.argv[1]?.endsWith("predeploy-backup.mjs")) {
  try {
    console.log(JSON.stringify(predeployBackup(parseArgs(process.argv.slice(2)))));
  } catch (error) {
    console.error(`Pre-deploy backup failed: ${error.message}`);
    process.exitCode = 1;
  }
}
