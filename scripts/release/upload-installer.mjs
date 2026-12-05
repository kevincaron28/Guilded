#!/usr/bin/env node
// Puts the companion installer where members download it (scripts/release/README.md, step 4;
// docs/COMPANION_AUTO_UPDATE.md, "What each release must do", step 2):
//   the bot server  /var/lib/guilded/downloads/Guilded.Companion.Setup.<version>.exe and the fixed name, the old fixed
//                   name kept as Guilded.Companion.Setup.exe.prev-<old version> (guilded-prune-downloads keeps 3 of each)
//   the R2 mirror   guilded-downloads/<both names> (https://dl.kcaron.top, tried first by the website Worker)
// Then checks that https://dl.kcaron.top/Guilded.Companion.Setup.exe has the new size.
//   node scripts/release/upload-installer.mjs           print the plan
//   node scripts/release/upload-installer.mjs --apply   do it
//   --file <exe>      default: the release folder's Guilded.Companion.Setup.<version>.exe, else dist/companion
//   --server <ssh>    default: deploy/bot-server.txt (GUILDED_SERVER overrides it, as in redeploy-oracle.bat)
//   --skip-server / --skip-r2
// Uses the SSH key ~/.ssh/guilded_oracle and wrangler's own Cloudflare login; neither is read or printed here.
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execute, parseArgs, releaseDir, repo, runMain, sha256, step, version } from "./lib.mjs";

export const DOWNLOADS = "/var/lib/guilded/downloads";
export const BUCKET = "guilded-downloads";
export const MIRROR = "https://dl.kcaron.top";
const FIXED = "Guilded.Companion.Setup.exe";
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** The shell script run on the server through `ssh ... bash -s`: no secret in it, version checked first. */
export function serverScript(v, upload) {
  if (!VERSION_PATTERN.test(v)) throw new Error(`Not a release version: ${v}`);
  return `set -euo pipefail
cd ${DOWNLOADS}
test -s ${upload}
# The version the fixed name holds now: the newest other versioned file (sort -V), so it is kept as .prev-<it>.
old="$(ls -1 Guilded.Companion.Setup.[0-9]*.exe 2>/dev/null | sed 's/^Guilded\\.Companion\\.Setup\\.//; s/\\.exe$//' | grep -vFx '${v}' | sort -V | tail -1 || true)"
if [ -f ${FIXED} ] && [ -n "$old" ] && [ ! -e "${FIXED}.prev-$old" ]; then sudo cp -p ${FIXED} "${FIXED}.prev-$old"; fi
sudo install -m 644 -D ${upload} ${DOWNLOADS}/Guilded.Companion.Setup.${v}.exe
sudo install -m 644 -D ${upload} ${DOWNLOADS}/${FIXED}
rm -f ${upload}
sha256sum ${DOWNLOADS}/Guilded.Companion.Setup.${v}.exe ${DOWNLOADS}/${FIXED}
ls -l ${DOWNLOADS}`;
}

export function uploadSteps({ v, file, server, keyFile, skipServer = false, skipR2 = false }) {
  const steps = [];
  const upload = `/tmp/guilded-installer-${v}.exe`;
  if (!skipServer) {
    const ssh = ["-i", keyFile, "-o", "StrictHostKeyChecking=accept-new"];
    steps.push(step(`Copy to ${server}:${upload}`, ["scp", ...ssh, file, `${server}:${upload}`]));
    steps.push(step(`Install as both names in ${DOWNLOADS} (old fixed name kept as .prev-<old version>)`, ["ssh", ...ssh, server, "bash -s"], { input: serverScript(v, upload) }));
  }
  if (!skipR2) {
    for (const name of [`Guilded.Companion.Setup.${v}.exe`, FIXED]) {
      steps.push(step(`R2 mirror: ${BUCKET}/${name}`, ["npx", "wrangler", "r2", "object", "put", `${BUCKET}/${name}`, "--file", file,
        "--content-type", "application/vnd.microsoft.portable-executable", "--remote"]));
    }
  }
  return steps;
}

export function pickInstaller(v, override, root = repo) {
  if (override) return override;
  const inRelease = join(releaseDir(v), `Guilded.Companion.Setup.${v}.exe`);
  return existsSync(inRelease) ? inRelease : join(root, "dist", "companion", `Guilded Companion Setup ${v}.exe`);
}

export async function main(argv, env = process.env) {
  const options = parseArgs(argv, { values: ["--file", "--server"], flags: ["--skip-server", "--skip-r2"] });
  const v = version();
  const file = pickInstaller(v, options.file);
  const server = options.server ?? env.GUILDED_SERVER ?? readFileSync(join(repo, "deploy", "bot-server.txt"), "utf8").split(/\r?\n/)[0].trim();
  const keyFile = join(env.USERPROFILE || homedir(), ".ssh", "guilded_oracle");
  if (!existsSync(file)) { console.error(`No installer at ${file}. Build it (npm run dist --prefix companion-app) or pass --file.`); if (options.apply) return 1; }
  else console.log(`Installer ${file}: ${statSync(file).size} bytes, sha256 ${sha256(file)}. These go in site/releases.json companionDirect.`);
  const code = execute(uploadSteps({ v, file, server, keyFile, skipServer: options["skip-server"], skipR2: options["skip-r2"] }), options.apply);
  if (code !== 0 || !options.apply || options["skip-r2"]) return code;
  const head = await fetch(`${MIRROR}/${FIXED}`, { method: "HEAD" });
  const size = Number(head.headers.get("content-length"));
  if (size !== statSync(file).size) { console.error(`${MIRROR}/${FIXED} answers ${head.status} with ${size} bytes, not ${statSync(file).size}.`); return 1; }
  console.log(`${MIRROR}/${FIXED}: ${size} bytes, the new installer. Keep the last three versioned files in R2 (npx wrangler r2 object delete ${BUCKET}/<name> --remote).`);
  return 0;
}

runMain(import.meta.url, main);
