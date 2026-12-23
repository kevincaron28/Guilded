"use strict";
// Installs or updates the Guilded addon for the member (8.5, track F3). On a fresh PC the
// AddOns folder is empty and finding _forever_\Interface\AddOns was the stumbling point, but the
// companion already knows the WoW folder. The addon and the companion share one version, and
// every GitHub release carries Guilded-v<version>-<edition>.zip for each WoW version (forever, classic-era,
// classic-tbc, classic-mists, retail; docs/plans/OTHER_WOW_VERSIONS.md) plus its checksums: download the zip of
// the watched game folder's version, check it against the release's checksum, refuse while WoW runs, back up an
// existing Guilded folder and put the new one in place.
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const nodePath = require("node:path");

// Website first, GitHub second (8 November 2026: GitHub release downloads timed out for hours): the
// website serves the release's zips under /downloads/ and lists their SHA-256 in releases.json
// (guilded.addonZips). GitHub's SHA256SUMS and zip stay the fallback.
const { fetchSiteReleases, SITE_DOWNLOADS } = require("./update-check.cjs");
const RELEASE_DOWNLOADS = "https://github.com/kevincaron28/Guilded/releases/download/";
const MAX_ZIP_BYTES = 20 * 1024 * 1024; // the 8.4.7 zip is 0.6 MB
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const ADDON = "Guilded";
// (9.1.3) Installed next to Guilded, updated with it: an older GuildedDungeons left behind made the two disagree. Guilded Duels
// (docs/plans/GUILDED_DUELS_ADDON.md) the same way: only an installed one is updated, so a release without its zip changes nothing.
const EXTRA_ADDONS = ["GuildedDungeons", "GuildedDuels"];
const BACKUPS = "Guilded backups"; // next to AddOns, so WoW never sees a second copy
// Switch (off until after the 9 December raid night): after an install, only the newest KEPT_BACKUPS copies of each addon stay.
const PRUNE_ADDON_BACKUPS = false;
const KEPT_BACKUPS = 3;

const VERSION = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})/;
function versionParts(value) {
  const match = VERSION.exec(String(value ?? ""));
  return match ? match.slice(1, 4).map(Number) : null;
}
function newer(a, b) {
  const left = versionParts(a), right = versionParts(b);
  if (!left || !right) return false;
  for (let index = 0; index < 3; index++) if (left[index] !== right[index]) return left[index] > right[index];
  return false;
}

/** The release files for this companion version, or null when the version cannot name a release. */
// The WoW versions whose zip the companion installs (companion/game-edition.mjs SYNCED_EDITIONS). Each zip's TOC names
// that version's interface only, so the zip must match the game folder (_forever_, _classic_era_, _anniversary_, _retail_).
const EDITION_ZIPS = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];

function releaseAssets(version, addon = ADDON, edition = "forever") {
  const parts = versionParts(version);
  if (!parts || !EDITION_ZIPS.includes(edition)) return null;
  const tag = parts.join(".");
  const zipName = `${addon}-v${tag}-${edition}.zip`;
  return { version: tag, zipName, siteZip: `${SITE_DOWNLOADS}${zipName}`, zip: `${RELEASE_DOWNLOADS}v${tag}/${zipName}`, sums: `${RELEASE_DOWNLOADS}v${tag}/SHA256SUMS-v${tag}.txt` };
}

/** The SHA-256 the website's releases.json lists for `name` (guilded.addonZips), or null. */
function siteChecksumFor(guilded, name) {
  const value = guilded?.addonZips?.[name];
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

/**
 * What the companion offers for the addon in the watched game folder.
 * `addon` is companion/addon-install.mjs's checkInstalledAddon result.
 * @returns {{ action: "install" | "update" | "none", reason: string, blocked?: "wow-running" }}
 */
function decideAddonInstall({ addon, companionVersion, wowRunning = false, wowEnabled = true, force = false } = {}) {
  if (!wowEnabled) return { action: "none", reason: "wow-off" };
  if (!addon || !addon.folder) return { action: "none", reason: "unchecked" };
  // Each WoW version Guilded syncs has its own zip (docs/plans/OTHER_WOW_VERSIONS.md, S1b); a folder that names no version is left alone.
  if (!EDITION_ZIPS.includes(addon.expected)) return { action: "none", reason: "unknown-edition" };
  if (!releaseAssets(companionVersion, ADDON, addon.expected)) return { action: "none", reason: "no-release" };
  // (9.1.3) Installed Guilded addons (GuildedDungeons) older than this companion.
  const staleExtras = (Array.isArray(addon.extras) ? addon.extras : []).filter((extra) => EXTRA_ADDONS.includes(extra?.name) && (!extra.version || newer(companionVersion, extra.version))).map((extra) => extra.name);
  let decision;
  if (addon.status === "not-installed") decision = { action: "install", reason: "missing" };
  else if (addon.status === "wrong-edition") decision = { action: "update", reason: "wrong-edition" };
  else if (addon.status === "ok" && addon.version && newer(companionVersion, addon.version)) decision = { action: "update", reason: "older" };
  // (9.0) No version line: it cannot be shown to match this companion, so offer the update.
  else if (addon.status === "ok" && !addon.version) decision = { action: "update", reason: "unknown-version" };
  // Reinstall addon: the same version again (files damaged or changed by hand).
  else if (force && addon.status === "ok") decision = { action: "update", reason: "reinstall" };
  else if (addon.status === "ok" && staleExtras.length) decision = { action: "update", reason: "older", only: "extras", stale: staleExtras };
  else return { action: "none", reason: addon.status === "ok" ? "up-to-date" : String(addon.status) };
  // WoW reads addon files only when it starts, and Windows may hold them open: never while it runs.
  return wowRunning ? { ...decision, blocked: "wow-running" } : decision;
}

/**
 * The automatic addon update (9.3.2): what to do right now about a wanted update. `install` runs it; `wait` says why it cannot yet
 * (WoW holds the files, or a failed try is cooling down); `none` means there is nothing to do or it is switched off.
 * @returns {{ action: "install" | "wait" | "none", reason: string }}
 */
function decideAutoAddonUpdate({ addon, companionVersion, wowRunning = false, autoUpdate = true, wowEnabled = true, failedAt = 0, now = Date.now(), busy = false, retryAfterMs = 10 * 60 * 1000 } = {}) {
  if (busy) return { action: "none", reason: "busy" };
  if (!autoUpdate) return { action: "none", reason: "auto-update-off" };
  if (!wowEnabled) return { action: "none", reason: "wow-off" };
  if (!addon) return { action: "none", reason: "unchecked" };
  const decision = decideAddonInstall({ addon, companionVersion, wowRunning: false });
  const wanted = decision.action === "install" || (decision.action === "update" && (decision.reason === "older" || decision.reason === "unknown-version"));
  if (!wanted) return { action: "none", reason: decision.reason };
  if (wowRunning) return { action: "wait", reason: "wow-running" };
  if (failedAt && now - failedAt < retryAfterMs) return { action: "wait", reason: "retry-later" };
  return { action: "install", reason: decision.reason };
}

/** The hash SHA256SUMS lists for `name` ("<hex>  <name>" or "<hex> *<name>"), or null. */
function checksumFor(sums, name) {
  for (const line of String(sums ?? "").split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line.trim());
    if (match && match[2] === name) return match[1].toLowerCase();
  }
  return null;
}

/** Throws unless `buffer` hashes to `expected` (lowercase hex SHA-256). */
function verifyChecksum(buffer, expected) {
  if (!/^[0-9a-f]{64}$/.test(String(expected ?? ""))) throw new Error("The release has no checksum for the addon.");
  const actual = crypto.createHash("sha256").update(buffer).digest("hex");
  if (actual !== expected) throw new Error("The addon download did not match the release checksum.");
  return true;
}

// A safe path inside the Guilded folder: no drive, no root, no "..", nothing outside Guilded/.
function safeEntryName(name, root = ADDON) {
  const clean = String(name).replace(/\\/g, "/");
  if (clean.startsWith("/") || /^[a-zA-Z]:/.test(clean)) return null;
  const parts = clean.split("/");
  if (parts[0] !== root || parts.some((part) => part === ".." || part === ".")) return null;
  return parts.filter(Boolean).join("/");
}

/**
 * Reads a zip (stored or deflated entries, no encryption, no zip64) from its central directory.
 * Every entry must sit inside Guilded/. Returns files only: [{ name, data }].
 */
function readZip(buffer, addon = ADDON) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error("The addon download is not a zip file.");
  let end = -1;
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at--) {
    if (buffer.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw new Error("The addon download is not a zip file.");
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  if (count > MAX_ENTRIES) throw new Error("The addon zip has too many files.");
  const files = [];
  let unpacked = 0;
  for (let index = 0; index < count; index++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) throw new Error("The addon zip is damaged.");
    const flags = buffer.readUInt16LE(at + 8), method = buffer.readUInt16LE(at + 10);
    const packed = buffer.readUInt32LE(at + 20), size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28), extraLength = buffer.readUInt16LE(at + 30), commentLength = buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const rawName = buffer.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    at += 46 + nameLength + extraLength + commentLength;
    if (rawName.endsWith("/")) { if (!safeEntryName(rawName.slice(0, -1), addon)) throw new Error(`The addon zip holds an unexpected path: ${rawName}`); continue; }
    const name = safeEntryName(rawName, addon);
    if (!name || name === addon) throw new Error(`The addon zip holds an unexpected path: ${rawName}`);
    if (flags & 1) throw new Error("The addon zip is encrypted.");
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) throw new Error("The addon zip is damaged.");
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + packed);
    if (raw.length !== packed) throw new Error("The addon zip is damaged.");
    unpacked += size;
    if (unpacked > MAX_UNPACKED_BYTES) throw new Error("The addon zip is larger than expected.");
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) });
    else throw new Error("The addon zip uses an unsupported compression.");
    if (data.length !== size) throw new Error("The addon zip is damaged.");
    files.push({ name, data });
  }
  if (!files.some((file) => file.name === `${addon}/${addon}.toc`)) throw new Error(`The addon zip has no ${addon}.toc.`);
  return files;
}

const stamp = (now) => now.toISOString().replace(/[:.]/g, "-").replace(/-\d{3}Z$/, "Z");

/**
 * Removes the oldest copies of `addon` in Interface\Guilded backups, keeping the newest `keep`. Only real folders named exactly
 * as installAddonFiles names them: anything else there (a member's own folder, a link) stays, and WTF is never touched.
 * Best effort: a folder that cannot be removed is left. Returns the names removed.
 */
function pruneAddonBackups({ folder, addon, keep = KEPT_BACKUPS, fs = require("node:fs"), path = nodePath }) {
  const made = new RegExp(`^${addon}-\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}Z$`);
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  // The names carry the time, so name order is age order.
  const copies = entries.filter((entry) => entry.isDirectory() && made.test(entry.name)).map((entry) => entry.name).sort().reverse();
  return copies.slice(Math.max(keep, 1)).filter((name) => {
    try { fs.rmSync(path.join(folder, name), { recursive: true, force: true }); return true; } catch { return false; }
  });
}

/**
 * Puts the zip's Guilded folder into `addOnsFolder` (…\_forever_\Interface\AddOns). The files are
 * written to a temporary folder first; an existing Guilded folder moves to
 * Interface\Guilded backups\Guilded-<time> (outside AddOns) before the new one takes its place,
 * and comes back if the swap fails. With `prune`, older copies of this addon there are then removed.
 * @returns {{ folder: string, backup: string | null, files: number }}
 */
function installAddonFiles({ addOnsFolder, files, fs = require("node:fs"), path = nodePath, now = new Date(), addon = ADDON, prune = PRUNE_ADDON_BACKUPS }) {
  const target = path.join(addOnsFolder, addon);
  const interfaceFolder = path.dirname(addOnsFolder);
  const staging = path.join(interfaceFolder, `${addon}-installing`);
  fs.rmSync(staging, { recursive: true, force: true });
  for (const file of files) {
    const destination = path.join(staging, ...file.name.split("/").slice(1));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, file.data);
  }
  fs.mkdirSync(addOnsFolder, { recursive: true });
  let backup = null;
  if (fs.existsSync(target)) {
    backup = path.join(interfaceFolder, BACKUPS, `${addon}-${stamp(now)}`);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.renameSync(target, backup);
  }
  try {
    fs.renameSync(staging, target);
  } catch (error) {
    if (backup) try { fs.renameSync(backup, target); backup = null; } catch { /* the backup stays where it is */ }
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  if (prune) pruneAddonBackups({ folder: path.join(interfaceFolder, BACKUPS), addon, fs, path });
  return { folder: target, backup, files: files.length };
}

async function fetchBuffer(url, fetchImpl, limit) {
  const response = await fetchImpl(url, { headers: { "user-agent": "Guilded-Companion" }, signal: AbortSignal.timeout(2 * 60_000) });
  if (!response.ok) throw new Error(`The addon download failed (HTTP ${response.status}).`);
  const declared = Number(response.headers?.get?.("content-length") ?? 0);
  if (declared > limit) throw new Error("The addon download is larger than expected.");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > limit) throw new Error("The addon download is larger than expected.");
  return buffer;
}

/** The version line of an installed addon's .toc, or null. */
function installedVersion(addOnsFolder, name, fs = require("node:fs")) {
  try {
    const toc = fs.readFileSync(nodePath.join(addOnsFolder, name, `${name}.toc`), "utf8");
    return /^##\s*Version:\s*(\d{1,3}\.\d{1,3}\.\d{1,3})\s*$/m.exec(toc)?.[1] ?? null;
  } catch { return null; }
}

/**
 * The whole flow: release files for `companionVersion`, checksum, zip, install.
 * `addon` is the checkInstalledAddon result (its `folder` is …InterfaceAddOnsGuilded).
 * (9.1.3) Every installed Guilded addon follows: GuildedDungeons is updated too, with its own zip.
 * A failing extra never undoes Guilded's own update (it is reported in `failed`).
 */
// (9.5.12) `beforeInstall` copies the member's saved files first (saved-backups.cjs; a failing copy is reported, not fatal: the
// addon update never touches SavedVariables). `report(text)` hears how the release signature was judged. `signature` (tests)
// replaces the build's keys and switch: { keys, require }.
async function installAddon({ addon, companionVersion, wowRunning = false, force = false, fetchImpl = globalThis.fetch, fs = require("node:fs"), now = new Date(), beforeInstall = null, report = () => {}, signature = undefined }) {
  const decision = decideAddonInstall({ addon, companionVersion, wowRunning, force });
  if (decision.action === "none") throw new Error("The Guilded addon is already installed and up to date.");
  if (decision.blocked === "wow-running") throw new Error("Exit World of Warcraft first: WoW is running.");
  const addOnsFolder = nodePath.dirname(addon.folder);
  const wanted = [];
  if (decision.only !== "extras") wanted.push(ADDON);
  for (const extra of Array.isArray(addon.extras) ? addon.extras : []) {
    if (!EXTRA_ADDONS.includes(extra?.name)) continue;
    if (decision.only === "extras" ? (decision.stale ?? []).includes(extra.name) : (force || !extra.version || newer(companionVersion, extra.version))) wanted.push(extra.name);
  }
  const { checkRelease, unsignedSourceAllowed } = require("./release-signature.cjs");
  const siteReleases = await fetchSiteReleases(fetchImpl);
  // Signed releases (9.5.12): the website's checksums count only with a signature that matches (or none, until required).
  const check = siteReleases ? checkRelease(siteReleases, signature) : null;
  if (check?.note) report(`addon release: ${check.note}`);
  if (check && !check.accept && check.status === "invalid") throw new Error("The addon release signature did not match. Nothing was installed.");
  const trusted = check?.accept ? siteReleases : null;
  if (beforeInstall) await beforeInstall();
  const installOne = async (name) => {
    const assets = releaseAssets(companionVersion, name, addon.expected);
    // The checksum: the website's releases.json when it lists this zip, otherwise the release's SHA256SUMS.
    let expected = siteChecksumFor(trusted, assets.zipName);
    if (!expected) {
      // GitHub's SHA256SUMS is not signed: used only while signatures are not required.
      if (!unsignedSourceAllowed(siteReleases, signature)) {
        // The signed list names the releases the website still offers; an older companion may no longer be in it.
        throw new Error(!siteReleases
          ? "The release list on the Guilded website could not be read. Try again later. Nothing was installed."
          : check?.status === "valid"
            ? `The signed release list has no addon for version ${companionVersion}. Update the companion, then try again. Nothing was installed.`
            : "The addon release is not signed. Nothing was installed.");
      }
      if (trusted && check?.status === "valid") report(`addon release: ${assets.zipName} is not in the signed list; GitHub's unsigned checksum is used`);
      const sums = (await fetchBuffer(assets.sums, fetchImpl, 1024 * 1024)).toString("utf8");
      expected = checksumFor(sums, assets.zipName);
    }
    if (!/^[0-9a-f]{64}$/.test(String(expected ?? ""))) throw new Error("The release has no checksum for the addon.");
    // The zip: the website's copy, then GitHub's; either must match the one checksum.
    let zip = null, failure = null;
    for (const url of [assets.siteZip, assets.zip]) {
      try {
        const candidate = await fetchBuffer(url, fetchImpl, MAX_ZIP_BYTES);
        verifyChecksum(candidate, expected);
        zip = candidate;
        break;
      } catch (error) { failure = error; }
    }
    if (!zip) throw failure;
    const files = readZip(zip, name);
    return { name, version: assets.version, ...installAddonFiles({ addOnsFolder, files, fs, now, addon: name }) };
  };
  const done = [], failed = [];
  for (const name of wanted) {
    try { done.push(await installOne(name)); }
    catch (error) {
      if (name === ADDON) throw error;
      if (done.length === 0 && wanted.length === 1) throw error;
      failed.push({ name, message: error instanceof Error ? error.message : String(error) });
    }
  }
  const main = done.find((entry) => entry.name === ADDON) ?? done[0];
  return { folder: main.folder, backup: main.backup, files: main.files, action: decision.action, version: main.version, updated: done.map((entry) => ({ name: entry.name, folder: entry.folder, backup: entry.backup })), failed };
}

module.exports = { decideAutoAddonUpdate, EDITION_ZIPS, EXTRA_ADDONS, installedVersion, releaseAssets, siteChecksumFor, decideAddonInstall, checksumFor, verifyChecksum, readZip, installAddonFiles, pruneAddonBackups, PRUNE_ADDON_BACKUPS, installAddon, MAX_ZIP_BYTES };
