#!/usr/bin/env node
// Signs site/releases.json with the owner's Ed25519 key (scripts/release/README.md, step 3), through
// scripts/release-sign.mjs. The key is found only through GUILDED_RELEASE_SIGNING_KEY (a path outside this repository);
// no key or key path is ever written into the repository, and the key's content is never printed.
//   node scripts/release/sign-feed.mjs           check the key path and show the feed's current signature
//   node scripts/release/sign-feed.mjs --apply   sign, then verify with --require
//   --file <json>   another feed file (default site/releases.json)
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { insideRepo } from "../release-sign.mjs";
import { execute, parseArgs, repo, runMain, step } from "./lib.mjs";

/** Why the key path cannot be used, or undefined when it can. */
export function keyProblem(keyPath, root = repo) {
  if (!keyPath) return "Set GUILDED_RELEASE_SIGNING_KEY to the path of guilded-release-ed25519.pem in your own shell (docs/COMPANION_AUTO_UPDATE.md, \"The owner's key\").";
  if (insideRepo(keyPath, root)) return "Refused: GUILDED_RELEASE_SIGNING_KEY points inside the repository. The key must live outside it.";
  if (!existsSync(keyPath) || !statSync(keyPath).isFile()) return `No key file at ${keyPath}.`;
  return undefined;
}

export function signSteps(file) {
  return [
    step("Sign the release block (the key comes from GUILDED_RELEASE_SIGNING_KEY)", [process.execPath, "scripts/release-sign.mjs", "sign", "--file", file]),
    step("Check it against the companion's built-in keys", [process.execPath, "scripts/release-sign.mjs", "verify", "--file", file, "--require"])
  ];
}

export function main(argv, env = process.env) {
  const options = parseArgs(argv, { values: ["--file"] });
  const file = options.file ?? join("site", "releases.json");
  const problem = keyProblem(env.GUILDED_RELEASE_SIGNING_KEY);
  if (problem) { console.error(problem); return 1; }
  console.log(`Key file found (outside the repository). Feed: ${file}`);
  if (!options.apply) execute([step("Current signature", [process.execPath, "scripts/release-sign.mjs", "verify", "--file", file])], true);
  const code = execute(signSteps(file), options.apply);
  if (code === 0 && options.apply) console.log(`\nCommit ${file} with the pointer change. Any later edit of a checksum needs this again.`);
  return code;
}

runMain(import.meta.url, main);
