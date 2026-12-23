// Signs the release the website announces (site/releases.json) with the owner's Ed25519 key, and checks a signature.
// docs/COMPANION_AUTO_UPDATE.md, "Signed releases". The private key lives OUTSIDE this repository; nothing here writes one into it.
//
//   node scripts/release-sign.mjs keygen --out <folder outside the repo>   makes a key pair once; prints the public key line
//   node scripts/release-sign.mjs sign [--key <private.pem>] [--file site/releases.json]
//       (or GUILDED_RELEASE_SIGNING_KEY=<private.pem>): writes guilded.signature, then checks it against the built-in keys
//   node scripts/release-sign.mjs verify [--file site/releases.json] [--require]
//       exit 1 when the signature is wrong, or (with --require) missing or made with a key the companion does not list
import { generateKeyPairSync, createPrivateKey } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const signature = require("../companion-app/release-signature.cjs");
const { RELEASE_PUBLIC_KEYS, SIGNATURES_REQUIRED_SINCE } = require("../companion-app/release-keys.cjs");
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KEY_FILE = "guilded-release-ed25519.pem";

function option(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}
/** True when `path` is this repository or inside it. */
export function insideRepo(path, root = repo) {
  const rel = relative(root, resolve(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
function readFeed(file) {
  const text = readFileSync(file, "utf8");
  return { text, feed: JSON.parse(text) };
}
// The file is written back as the same 2-space JSON with the same line ending, so only the signature lines change.
function writeFeed(file, text, feed) {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  writeFileSync(file, JSON.stringify(feed, null, 2).replace(/\n/g, newline) + newline);
}

export function keygen(out) {
  if (!out) throw new Error("Give --out <folder>: a folder outside this repository (for example %USERPROFILE%\\.guilded-release).");
  if (insideRepo(out)) throw new Error("Refused: the private key must not be written inside the repository.");
  const file = join(resolve(out), KEY_FILE);
  if (existsSync(file)) throw new Error(`${file} already exists; it is never overwritten.`);
  mkdirSync(resolve(out), { recursive: true });
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  writeFileSync(file, privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("base64");
  return { file, publicKey: raw, keyId: signature.keyIdOf(raw) };
}

export function sign(file, keyPath) {
  if (!keyPath) throw new Error("Give --key <private.pem> or set GUILDED_RELEASE_SIGNING_KEY.");
  if (insideRepo(keyPath)) throw new Error("Refused: the private key must live outside the repository.");
  const { text, feed } = readFeed(file);
  if (!feed.guilded) throw new Error(`${file} has no "guilded" block.`);
  const block = { ...feed.guilded };
  delete block.signature;
  const made = signature.signRelease(block, createPrivateKey(readFileSync(keyPath)));
  feed.guilded = { ...block, signature: made };
  writeFeed(file, text, feed);
  return { ...made, check: signature.verifyRelease(feed.guilded, RELEASE_PUBLIC_KEYS).status };
}

/**
 * Versions members may still run (the Store version lags the direct download) whose addon zips the feed does not list.
 * With signatures required, those companions could not install their addon.
 */
export function unlistedAddonVersions(guilded) {
  const names = Object.keys(guilded?.addonZips ?? {});
  const wanted = [guilded?.companionDirect?.version, guilded?.microsoftStore?.version].filter((version) => typeof version === "string");
  return [...new Set(wanted)].filter((version) => !names.includes(`Guilded-v${version}-forever.zip`));
}

/**
 * The addon zips a signature-requiring companion (SIGNATURES_REQUIRED_SINCE or later) of the direct download or Store version
 * would look for and the feed does not list: Guilded, Guilded Dungeons and Guilded Duels, all three, since the companion updates
 * each one that is installed. Empty when nothing is missing.
 */
/** The last companion that installs the WoW Forever zip only. */
export const LAST_FOREVER_ONLY_INSTALLER = "10.2.0";
const INSTALLED_EDITIONS = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];
function newerThan(value, than) {
  const a = (/^(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? "")) ?? []).slice(1, 4).map(Number);
  const b = (/^(\d+)\.(\d+)\.(\d+)/.exec(String(than ?? "")) ?? []).slice(1, 4).map(Number);
  if (a.length < 3 || b.length < 3) return false;
  for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index] > b[index];
  return false;
}

export function missingAddonZips(guilded, since = SIGNATURES_REQUIRED_SINCE) {
  const parts = (value) => (/^(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? "")) ?? []).slice(1, 4).map(Number);
  const atLeast = (value) => {
    const a = parts(value), b = parts(since);
    if (a.length < 3 || b.length < 3) return false;
    for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index] > b[index];
    return true;
  };
  const names = Object.keys(guilded?.addonZips ?? {});
  const versions = [guilded?.companionDirect?.version, guilded?.microsoftStore?.version].filter(atLeast).map((value) => parts(value).join("."));
  // Companions after 10.2.0 install each WoW version's own zip in its game folder (docs/plans/OTHER_WOW_VERSIONS.md, S1b).
  const editions = (version) => (newerThan(version, LAST_FOREVER_ONLY_INSTALLER) ? INSTALLED_EDITIONS : ["forever"]);
  return [...new Set(versions)].flatMap((version) => ["Guilded", "GuildedDungeons", "GuildedDuels"].flatMap((addon) => editions(version).map((edition) => `${addon}-v${version}-${edition}.zip`)))
    .filter((name) => !names.includes(name));
}

export function verify(file, { requireValid = false, keys = RELEASE_PUBLIC_KEYS } = {}) {
  const { feed } = readFeed(file);
  const result = signature.verifyRelease(feed.guilded, keys);
  const ok = result.status === "valid" || (!requireValid && result.status !== "invalid");
  return { ...result, ok };
}

function main(args) {
  const [command] = args;
  const file = option(args, "--file") ?? join(repo, "site", "releases.json");
  if (command === "keygen") {
    const made = keygen(option(args, "--out"));
    console.log(`Private key written to ${made.file}. Keep it there (and in your password manager or an offline copy); never commit it.`);
    console.log("Add this entry to RELEASE_PUBLIC_KEYS in companion-app/release-keys.cjs:");
    console.log(`  { id: "${made.keyId}", publicKey: "${made.publicKey}" }`);
    return 0;
  }
  if (command === "sign") {
    const made = sign(file, option(args, "--key") ?? process.env.GUILDED_RELEASE_SIGNING_KEY);
    console.log(`Signed ${file} with key ${made.keyId}. Check against the companion's built-in keys: ${made.check}.`);
    if (made.check !== "valid") {
      console.error("This key is not in companion-app/release-keys.cjs: companions will not trust the signature. Add its public key there and ship a companion first.");
      return 1;
    }
    return 0;
  }
  if (command === "verify") {
    const result = verify(file, { requireValid: args.includes("--require") });
    console.log(`${file}: signature ${result.status}${result.keyId ? ` (key ${result.keyId})` : ""}.`);
    const unlisted = unlistedAddonVersions(readFeed(file).feed.guilded);
    if (unlisted.length) console.log(`Warning: addonZips has no zip for ${unlisted.join(", ")}. Add those entries and sign again before signatures are required.`);
    const missing = missingAddonZips(readFeed(file).feed.guilded);
    if (missing.length) {
      console.error(`addonZips lacks ${missing.join(", ")}: companions that require signatures could not install those addons. Add them and sign again.`);
      return 1;
    }
    return result.ok ? 0 : 1;
  }
  console.error("Usage: node scripts/release-sign.mjs keygen --out <folder> | sign [--key <pem>] [--file <json>] | verify [--file <json>] [--require]");
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
