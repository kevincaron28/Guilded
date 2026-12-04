"use strict";
// Backups of the member's Guilded saved data (owner decision, 4 December 2026, after the data-loss audit of 19 November).
//
// The companion keeps gzip copies of the Guilded SavedVariables files of each WoW account it syncs
// (WTF\Account\<account>\SavedVariables\Guilded*.lua) under its own data folder:
//   <userData>\backups\<account>-<hash>\<time>-<reason>\{manifest.json, Guilded.lua.gz, ...}
// A copy is taken before every addon update, before Standings.lua is written (at most once an hour) and once a day while WoW
// is closed; identical content is never copied twice. Kept: every copy of the last 24 hours (at most 30), the newest of each
// of the last 7 days and the newest of each week for a month. Restore puts a copy back only while WoW is closed, and first
// copies the current files ("before-restore"), so a Restore can itself be undone.
//
// Nothing here deletes or replaces a SavedVariables file except restoreBackup(), and only after that safety copy exists.
const crypto = require("node:crypto");
const nodePath = require("node:path");
const zlib = require("node:zlib");
const { promisify } = require("node:util");

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const FOLDER = "backups";
const MANIFEST = "manifest.json";
// Guilded.lua, GuildedDungeons.lua, GuildedDuels.lua ...: the Guilded addons' account-wide saved files.
const SAVED_FILE = /^Guilded[A-Za-z0-9_]*\.lua$/i;
const MAX_FILE_BYTES = 256 * 1024 * 1024;
const REASONS = ["daily", "addon-update", "standings", "before-restore", "manual"];
const ID = /^\d{8}T\d{6}(?:\d{3})?Z-(?:daily|addon-update|standings|before-restore|manual)$/;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const RECENT_MS = DAY, RECENT_MAX = 30, DAILY_DAYS = 7, WEEKLY_DAYS = 31;
// Before Standings.lua is written: at most one copy an hour (the live standings loop can write many times an hour).
const STANDINGS_INTERVAL_MS = HOUR;
// Once a day while WoW is closed: a copy when the newest one is older than this.
const DAILY_INTERVAL_MS = 20 * HOUR;

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");

/** The SavedVariables folder of a watched saved file (…\SavedVariables\Guilded.lua). */
function savedFolderOf(watchFile, path = nodePath) {
  return watchFile ? path.dirname(path.resolve(String(watchFile))) : null;
}
/** The WoW account folder's name for a SavedVariables folder ("988134169#1"). */
function accountLabel(folder, path = nodePath) {
  return path.basename(path.dirname(folder)) || "account";
}
/** A stable, safe folder name for one account's backups: its name plus a short hash of the full path (two installs never mix). */
function folderKey(folder, path = nodePath) {
  const safe = accountLabel(folder, path).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 40) || "account";
  return `${safe}-${sha256(path.resolve(folder).toLowerCase()).slice(0, 10)}`;
}
function backupRoot(userData, path = nodePath) { return path.join(userData, FOLDER); }
function accountDir(root, folder, path = nodePath) { return path.join(root, folderKey(folder, path)); }

/** The Guilded saved files in `folder`, by name: [{ name, file }]. A missing folder is no files. */
async function sourceFiles(folder, fs) {
  let names = [];
  try { names = await fs.promises.readdir(folder); } catch { return []; }
  const files = [];
  for (const name of names.filter((entry) => SAVED_FILE.test(entry)).sort()) {
    const file = nodePath.join(folder, name);
    try { const info = await fs.promises.stat(file); if (info.isFile() && info.size <= MAX_FILE_BYTES) files.push({ name, file }); } catch { /* gone meanwhile */ }
  }
  return files;
}

function validManifest(value, id) {
  return value && value.version === 1 && value.id === id && Number.isFinite(Date.parse(value.at)) && Array.isArray(value.files)
    && value.files.every((entry) => entry && SAVED_FILE.test(String(entry.name)) && /^[0-9a-f]{64}$/.test(String(entry.sha256)) && Number.isInteger(entry.size) && entry.size >= 0);
}

/** One account's backups, newest first: [{ id, at, reason, size, files: [{ name, size, sha256 }] }]. Damaged ones are left out. */
async function listBackups({ root, folder, fs = require("node:fs") }) {
  const dir = accountDir(root, folder);
  let names = [];
  try { names = await fs.promises.readdir(dir); } catch { return []; }
  const result = [];
  for (const id of names.filter((name) => ID.test(name))) {
    try {
      const manifest = JSON.parse(await fs.promises.readFile(nodePath.join(dir, id, MANIFEST), "utf8"));
      if (!validManifest(manifest, id)) continue;
      result.push({ id, at: manifest.at, reason: manifest.reason, account: manifest.account, size: manifest.files.reduce((sum, entry) => sum + entry.size, 0), files: manifest.files.map(({ name, size, sha256: hash }) => ({ name, size, sha256: hash })) });
    } catch { /* unfinished or damaged copy: not offered */ }
  }
  return result.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.id < b.id ? 1 : -1));
}

const localDay = (time) => { const d = new Date(time); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
// Weeks counted from a Monday, in local time.
const localWeek = (time) => { const d = new Date(time); const day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)); return Math.floor((day + 3) / 7); };

/**
 * Which backups to keep (a Set of ids). `backups` newest first, as listBackups returns them. Pure.
 * The newest copy is always kept, whatever its age, so a member who stopped playing still has their last data.
 */
function retainedIds(backups, now = Date.now()) {
  const keep = new Set();
  if (backups.length) keep.add(backups[0].id);
  let recent = 0;
  const days = new Set(), weeks = new Set();
  for (const backup of backups) {
    const time = Date.parse(backup.at), age = now - time;
    if (age < RECENT_MS && recent < RECENT_MAX) { keep.add(backup.id); recent++; }
    if (age < DAILY_DAYS * DAY && !days.has(localDay(time))) { days.add(localDay(time)); keep.add(backup.id); }
    if (age < WEEKLY_DAYS * DAY && !weeks.has(localWeek(time))) { weeks.add(localWeek(time)); keep.add(backup.id); }
  }
  return keep;
}

/** Removes the backups retainedIds() does not keep, and leftovers of an interrupted copy. Returns the removed ids. */
async function pruneBackups({ root, folder, now = Date.now(), fs = require("node:fs") }) {
  const dir = accountDir(root, folder);
  const backups = await listBackups({ root, folder, fs });
  const keep = retainedIds(backups, now);
  const removed = [];
  for (const backup of backups) {
    if (keep.has(backup.id)) continue;
    await fs.promises.rm(nodePath.join(dir, backup.id), { recursive: true, force: true });
    removed.push(backup.id);
  }
  let names = [];
  try { names = await fs.promises.readdir(dir); } catch { /* nothing there */ }
  for (const name of names.filter((entry) => entry.endsWith(".part"))) await fs.promises.rm(nodePath.join(dir, name), { recursive: true, force: true });
  return removed;
}

/**
 * Copies the Guilded saved files of `folder` (a SavedVariables folder).
 * Skipped when there is nothing to copy, when the newest copy holds the same bytes (unless `force`), or when a copy for the
 * same reason is younger than `minIntervalMs`.
 * @returns {Promise<{ created: true, id: string, files: number, size: number } | { created: false, skipped: "no-files" | "unchanged" | "recent", id?: string }>}
 */
async function createBackup({ root, folder, reason, now = new Date(), force = false, minIntervalMs = 0, fs = require("node:fs") }) {
  if (!REASONS.includes(reason)) throw new Error(`Unknown backup reason: ${reason}`);
  const sources = await sourceFiles(folder, fs);
  if (!sources.length) return { created: false, skipped: "no-files" };
  const existing = await listBackups({ root, folder, fs });
  if (!force && minIntervalMs > 0) {
    const last = existing.find((backup) => backup.reason === reason);
    if (last && now.getTime() - Date.parse(last.at) < minIntervalMs) return { created: false, skipped: "recent", id: last.id };
  }
  const read = [];
  for (const source of sources) {
    try { read.push({ name: source.name, data: await fs.promises.readFile(source.file) }); } catch { /* removed meanwhile */ }
  }
  if (!read.length) return { created: false, skipped: "no-files" };
  const files = read.map(({ name, data }) => ({ name, size: data.length, sha256: sha256(data) }));
  const same = (a, b) => a.length === b.length && a.every((entry, index) => entry.name === b[index].name && entry.sha256 === b[index].sha256);
  if (!force && existing[0] && same(files, existing[0].files)) return { created: false, skipped: "unchanged", id: existing[0].id };
  const dir = accountDir(root, folder);
  let id = `${stamp(now)}-${reason}`;
  for (let extra = 1; existing.some((backup) => backup.id === id); extra++) id = `${stamp(new Date(now.getTime() + extra))}-${reason}`;
  const partial = nodePath.join(dir, `${id}.part`);
  await fs.promises.rm(partial, { recursive: true, force: true });
  await fs.promises.mkdir(partial, { recursive: true });
  try {
    for (const { name, data } of read) await fs.promises.writeFile(nodePath.join(partial, `${name}.gz`), await gzip(data));
    await fs.promises.writeFile(nodePath.join(partial, MANIFEST), JSON.stringify({ version: 1, id, at: now.toISOString(), reason, account: accountLabel(folder), folder, files }, null, 2));
    await fs.promises.rename(partial, nodePath.join(dir, id));
  } catch (error) {
    await fs.promises.rm(partial, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  try { await pruneBackups({ root, folder, now: now.getTime(), fs }); } catch { /* the new copy is kept either way */ }
  return { created: true, id, files: files.length, size: files.reduce((sum, entry) => sum + entry.size, 0) };
}

/** True when the newest copy of `folder` is old enough for the daily copy (or there is none). */
async function dailyBackupDue({ root, folder, now = Date.now(), fs = require("node:fs") }) {
  const [newest] = await listBackups({ root, folder, fs });
  return !newest || now - Date.parse(newest.at) >= DAILY_INTERVAL_MS;
}

/**
 * Puts backup `id` of `folder` back. Refused while WoW runs (`wowRunning` true, or unknown: pass true when the process list
 * could not be read). Every file of the copy is checked first; the current files are copied ("before-restore") before any is
 * replaced, and a failed safety copy stops the Restore. Files the copy does not hold are left as they are.
 * @returns {Promise<{ restored: number, undoId: string | null }>}
 */
async function restoreBackup({ root, folder, id, wowRunning, now = new Date(), fs = require("node:fs") }) {
  if (wowRunning !== false) { const error = new Error("Exit World of Warcraft first: WoW is running."); error.code = "wow-running"; throw error; }
  if (!ID.test(String(id))) { const error = new Error("This backup was not found."); error.code = "not-found"; throw error; }
  const backup = (await listBackups({ root, folder, fs })).find((entry) => entry.id === id);
  if (!backup) { const error = new Error("This backup was not found."); error.code = "not-found"; throw error; }
  const dir = nodePath.join(accountDir(root, folder), id);
  const contents = [];
  for (const entry of backup.files) {
    let data;
    try { data = await gunzip(await fs.promises.readFile(nodePath.join(dir, `${entry.name}.gz`))); } catch { data = null; }
    if (!data || data.length !== entry.size || sha256(data) !== entry.sha256) { const error = new Error("This backup is damaged and was not restored."); error.code = "damaged"; throw error; }
    contents.push({ name: entry.name, data });
  }
  // The undo copy: always made (even when the same bytes were copied before), so this exact state can be brought back.
  const undo = await createBackup({ root, folder, reason: "before-restore", now, force: true, fs });
  await fs.promises.mkdir(folder, { recursive: true });
  for (const { name, data } of contents) {
    const target = nodePath.join(folder, name);
    const temporary = `${target}.guilded-restore.tmp`;
    try {
      await fs.promises.writeFile(temporary, data);
      await fs.promises.rename(temporary, target);
    } finally { await fs.promises.rm(temporary, { force: true }).catch(() => {}); }
  }
  return { restored: contents.length, undoId: undo.created ? undo.id : null };
}

module.exports = {
  FOLDER, SAVED_FILE, REASONS, STANDINGS_INTERVAL_MS, DAILY_INTERVAL_MS, RECENT_MAX,
  savedFolderOf, accountLabel, folderKey, backupRoot, listBackups, retainedIds, pruneBackups, createBackup, dailyBackupDue, restoreBackup
};
