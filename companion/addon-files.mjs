import { stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { readSavedText } from "./saved-file.mjs";
import { parseAddonExportDatabase, parseAddonExportText, readDatabase } from "./lua-export-content.mjs";
import { parkedGuildDatabases } from "./parked-runs.mjs";
import { parseOffThread } from "./off-thread.mjs";

// One PC can have Guilded, Guilded Dungeons (the standalone dungeon addon) or both (9.3.0). The guild upload and the
// zero-setup device upload read whichever saved files exist beside the chosen one:
//  - Guilded.lua only: exactly as before.
//  - GuildedDungeons.lua only: the runs, character, guild key and characters of this account from that file; there is no
//    roster, officer or guild data, so those parts of the export are empty (the same shape as a fresh full-Guilded save).
//  - both: Guilded's export, plus every run only the standalone addon recorded (for example while Guilded's dungeon module
//    was off), by run id; Guilded's copy of a run wins.
// Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md) is a third saved file, GuildedDuels.lua (GuildedDuelsDB): its duels (guild duels
// and duels with other players) and the same who-am-I fields as Guilded Dungeons. With Guilded Dungeons it is merged into one
// standalone table first (the newer file decides who logged in last); with Guilded it adds the duels Guilded does not have.

export const GUILDED_FILE = "Guilded.lua";
export const STANDALONE_FILE = "GuildedDungeons.lua";
export const DUELS_FILE = "GuildedDuels.lua";

/** The saved files that sit beside `watchFile` (any of them may be the one chosen). */
export function savedFilePair(watchFile) {
  const folder = dirname(String(watchFile ?? ""));
  return { guilded: join(folder, GUILDED_FILE), standalone: join(folder, STANDALONE_FILE), duels: join(folder, DUELS_FILE) };
}

/** True when `watchFile` is one of the addon saved files (a .json file or any other name is read as it always was). */
export function isAddonSavedFile(watchFile) {
  const name = basename(String(watchFile ?? "")).toLowerCase();
  return [GUILDED_FILE, STANDALONE_FILE, DUELS_FILE].some((file) => name === file.toLowerCase());
}

async function readIfPresent(path) {
  try { return { text: await readSavedText(path), at: (await stat(path)).mtimeMs }; }
  catch (error) { if (error?.code === "ENOENT") return null; throw error; }
}

const hasStandaloneDatabase = (text) => typeof text === "string" && /(^|\n)\s*GuildedDungeonsDB\s*=/.test(text);
const hasDuelsDatabase = (text) => typeof text === "string" && /(^|\n)\s*GuildedDuelsDB\s*=/.test(text);
const hasGuildedDatabase = (text) => typeof text === "string" && /(^|\n)\s*GuildedDB\s*=/.test(text);

const compactKey = (key) => String(key ?? "").replace(/\s+/g, "").toLowerCase();

const baseName = (name) => String(name ?? "").split("-")[0].toLowerCase();
const entriesOf = (sdb) => Object.values(sdb.myCharacters ?? {}).filter((entry) => entry && typeof entry.name === "string" && entry.name);

/** name (lower case) -> guild key of each character of this account ("" = no guild). Old entries without the field take the file's key. */
function guildLookup(sdb) {
  const map = new Map();
  for (const entry of entriesOf(sdb)) map.set(baseName(entry.name), entry.guildKey ?? sdb.guildKey ?? "");
  if (sdb.character?.name && !map.has(baseName(sdb.character.name))) map.set(baseName(sdb.character.name), sdb.guildKey ?? "");
  return map;
}

/**
 * The guild one upload of this file belongs to: the key of the last character that logged in with a guild (the file's root key),
 * else the guild of the most recently seen character that has one (the last login was an unguilded alt). null when none is known.
 */
export function uploadGuild(sdb) {
  if (typeof sdb.guildKey === "string" && sdb.guildKey) return sdb.guildKey;
  let best = null;
  for (const entry of entriesOf(sdb)) {
    if (typeof entry.guildKey !== "string" || !entry.guildKey) continue;
    if (!best || Number(entry.capturedAt ?? 0) >= Number(best.capturedAt ?? 0)) best = entry;
  }
  return best ? best.guildKey : null;
}

/**
 * Does this run belong to `guild`? A run counts for the guild of a character of this account that was in it (the recorder first).
 * A run none of our characters played (copied from a guildmate over the guild channel) belongs to the guild the file's root key names.
 */
function runInGuild(run, sdb, lookup, guild) {
  const wanted = compactKey(guild);
  const names = [run?.recorder, ...Object.keys(run?.players ?? {})].map(baseName).filter((name) => lookup.has(name));
  if (names.length) return names.some((name) => compactKey(lookup.get(name)) === wanted);
  return compactKey(sdb.guildKey) === wanted;
}

function dungeonForGuild(sdb, guild) {
  const dungeon = sdb.dungeon ?? { runs: [] };
  if (!guild || !dungeon.runs || typeof dungeon.runs !== "object") return dungeon;
  const lookup = guildLookup(sdb);
  const list = Array.isArray(dungeon.runs) ? dungeon.runs : Object.values(dungeon.runs);
  const kept = {};
  for (const run of list) if (run && run.id !== undefined && runInGuild(run, sdb, lookup, guild)) kept[run.id] = run;
  return { ...dungeon, runs: kept };
}

/**
 * A GuildedDB-shaped table from a GuildedDungeonsDB, for parseAddonExportDatabase. `withGuild`: export the guild key and the
 * logged-in character (omitted when Guilded's own data decides them). `onlyGuild`: keep only the characters and the runs of that
 * guild (a PC whose account has characters in two guilds uploads one guild per file, never mixes them).
 */
export function standaloneAsGuildedDatabase(sdb, { withGuild = true, onlyGuild = null, savedAt = new Date(0) } = {}) {
  const lookup = guildLookup(sdb);
  const guild = onlyGuild || null;
  const seen = new Set();
  const characters = [];
  for (const entry of [sdb.character, ...entriesOf(sdb)]) {
    if (!entry || typeof entry.name !== "string" || !entry.name) continue;
    const id = entry.name.toLowerCase();
    if (seen.has(id)) continue;
    if (guild && compactKey(lookup.get(baseName(entry.name))) !== compactKey(guild)) continue;
    seen.add(id);
    characters.push({ ...entry, class: entry.class || sdb.character?.class });
  }
  let character = sdb.character;
  if (guild && character && compactKey(lookup.get(baseName(character.name))) !== compactKey(guild)) {
    character = characters.length ? { name: characters[0].name, realm: characters[0].realm, class: characters[0].class } : undefined;
  }
  return {
    ...(withGuild && guild ? { guildKey: guild } : {}),
    ...(withGuild && character ? { character } : {}),
    myCharacters: characters,
    dungeon: dungeonForGuild(sdb, guild),
    ...(sdb.displayNames ? { displayNames: sdb.displayNames } : {}),
    ...(sdb.carry ? { carry: sdb.carry } : {}),
    // Guilded Duels: its guild duels and its duels with other players (the bot checks membership and who reported them).
    ...(sdb.duels ? { duels: sdb.duels } : {}),
    addonVersion: sdb.addonVersion ?? null,
    exports: { [savedAt.toISOString()]: true }
  };
}

/**
 * Guilded Dungeons' and Guilded Duels' tables as one standalone table (either may be null). Both addons save at the same logout, so
 * who logged in last (guild key, character) comes from the newer file that has a character; the characters of the account are
 * merged (the newest capture of each wins), the runs come from Guilded Dungeons and the duels from Guilded Duels.
 */
export function mergeStandaloneDatabases(dungeons, duels, { dungeonsAt = 0, duelsAt = 0 } = {}) {
  if (!duels) return dungeons;
  if (!dungeons) return duels;
  const [older, newer] = duelsAt > dungeonsAt ? [dungeons, duels] : [duels, dungeons];
  const lead = newer.character?.name ? newer : older;
  const myCharacters = {};
  for (const database of [older, newer]) {
    for (const [key, entry] of Object.entries(database.myCharacters ?? {})) {
      const kept = myCharacters[key];
      if (!kept || Number(entry?.capturedAt ?? 0) >= Number(kept?.capturedAt ?? 0)) myCharacters[key] = entry;
    }
  }
  const records = { ...(duels.carry?.records ?? {}), ...(dungeons.carry?.records ?? {}) };
  const carry = dungeons.carry ?? duels.carry;
  return {
    ...(lead.guildKey ? { guildKey: lead.guildKey } : {}),
    ...(lead.guildEdition ? { guildEdition: lead.guildEdition } : {}),
    ...(lead.character ? { character: lead.character } : {}),
    myCharacters,
    ...(dungeons.dungeon ? { dungeon: dungeons.dungeon } : {}),
    ...(duels.duels ? { duels: duels.duels } : {}),
    ...(dungeons.displayNames || duels.displayNames ? { displayNames: { ...duels.displayNames, ...dungeons.displayNames } } : {}),
    ...(carry ? { carry: { ...carry, records } } : {}),
    addonVersion: lead.addonVersion ?? older.addonVersion ?? null
  };
}

/** Duel rows of `extra` that `full` does not have yet (the same pair at the same second), added to it. */
function withExtraDuels(full, extra) {
  const key = (row) => `${String(row.winner).toLowerCase()}|${String(row.loser).toLowerCase()}|${row.at}`;
  const out = { ...full };
  for (const field of ["duelResults", "externalDuels"]) {
    const rows = Array.isArray(extra?.[field]) ? extra[field] : [];
    if (!rows.length) continue;
    const have = new Set((full[field] ?? []).map(key));
    const added = rows.filter((row) => !have.has(key(row)));
    if (added.length) out[field] = [...(full[field] ?? []), ...added];
  }
  return out;
}

/**
 * A side file's table. A damaged one (a leftover cut off by a crash) is left out and named in `damaged` when Guilded.lua is there, so it
 * never stops Guilded's own data; without Guilded.lua its error stands, as before.
 */
function readSideDatabase(text, name, file, guilded, damaged) {
  try { return readDatabase(text, name); }
  catch (error) {
    if (!hasGuildedDatabase(guilded)) throw error;
    damaged.push(file);
    return null;
  }
}

/** What to tell the member about side files that were left out (parseSavedFiles, `damaged`). */
export const damagedFilesMessage = (files) => `Left out a saved file that could not be read: ${files.join(", ")}. What Guilded.lua holds is still sent. The file is read again when WoW next saves it.`;

/**
 * The export of one or both saved files' texts. Returns { full, source: "guilded" | "standalone" | "both", noGuildKey }.
 * `noGuildKey`: the data comes from Guilded Dungeons alone and that addon has not saved the guild yet (an addon older than
 * 9.3.0, or no login in a guild yet): the bot cannot find the Discord server from it.
 */
/**
 * `parked` (Guilded.lua only): the finished runs of guilds Guilded parked when another guild's character logged in, one export per guild
 * ({ key, full }); `full` holds that guild's runs and this account's characters in it, nothing else. `options.skip`: run ids already acknowledged.
 * `damaged` (only when there is one): the names of the side files that could not be read as Lua (cut off, or being written right now) and were
 * left out because Guilded.lua is there. Nothing is remembered as sent for them: their next save changes the watched stamp and uploads them.
 * @param {{ guilded?: string | null, standalone?: string | null, standaloneAt?: number, duels?: string | null, duelsAt?: number }} files
 * @param {string} realm
 * @param {{ skip?: Set<string> }} [options]
 */
export function parseSavedFiles({ guilded = null, standalone = null, standaloneAt = 0, duels = null, duelsAt = 0 }, realm, options = {}) {
  const damaged = [];
  const dungeonsDb = hasStandaloneDatabase(standalone) ? readSideDatabase(standalone, "GuildedDungeonsDB", STANDALONE_FILE, guilded, damaged) : null;
  const duelsDb = hasDuelsDatabase(duels) ? readSideDatabase(duels, "GuildedDuelsDB", DUELS_FILE, guilded, damaged) : null;
  if (damaged.length) {
    const rest = { guilded, standalone: dungeonsDb ? standalone : null, standaloneAt, duels: duelsDb ? duels : null, duelsAt };
    return { ...parseSavedFiles(rest, realm, options), damaged };
  }
  if (hasGuildedDatabase(guilded) && duelsDb) {
    // Guilded records the duels while it is loaded (Guilded Duels stays quiet); Guilded Duels' file adds those it kept before.
    const result = parseSavedFiles({ guilded, standalone, standaloneAt }, realm, options);
    if (!result.full.wowGuild) return result;
    const extra = parseAddonExportDatabase(standaloneAsGuildedDatabase(duelsDb, { withGuild: false, savedAt: new Date(duelsAt || 0) }), realm);
    const full = withExtraDuels(result.full, extra);
    return full === result.full ? result : { ...result, full, source: "both" };
  }
  const standaloneDb = mergeStandaloneDatabases(dungeonsDb, duelsDb, { dungeonsAt: standaloneAt, duelsAt });
  const savedAt = new Date(Math.max(standaloneAt || 0, duelsAt || 0));
  if (hasGuildedDatabase(guilded) || !standaloneDb) {
    // No standalone data: the plain Guilded export (a missing GuildedDB throws the usual "was not found" error).
    const full = parseAddonExportText(guilded ?? "", realm);
    const parked = /otherGuilds/.test(guilded ?? "")
      ? parkedGuildDatabases(readDatabase(guilded, "GuildedDB"), { loadedKey: full.wowGuild, skip: options.skip }).map(({ key, database }) => ({ key, full: parseAddonExportDatabase(database, realm) }))
      : [];
    if (!standaloneDb) return { full, source: "guilded", noGuildKey: false, parked };
    // Only runs of the guild Guilded exports (and only characters saved for it); with no guild there, nothing is added.
    const extra = full.wowGuild
      ? parseAddonExportDatabase(standaloneAsGuildedDatabase(standaloneDb, { withGuild: false, onlyGuild: full.wowGuild, savedAt }), realm)
      : { dungeonRuns: [], alts: [] };
    const runs = new Map((full.dungeonRuns ?? []).map((run) => [run.id, run]));
    for (const run of extra.dungeonRuns ?? []) if (!runs.has(run.id)) runs.set(run.id, run);
    const known = new Set([full.character?.name, ...(full.alts ?? []).map((entry) => entry.name)].map((name) => String(name ?? "").toLowerCase()));
    const alts = [...(full.alts ?? []), ...(extra.alts ?? []).filter((entry) => !known.has(String(entry.name).toLowerCase()))];
    return { full: { ...full, dungeonRuns: [...runs.values()], ...(alts.length ? { alts } : {}) }, source: "both", noGuildKey: false, parked };
  }
  const full = parseAddonExportDatabase(standaloneAsGuildedDatabase(standaloneDb, { onlyGuild: uploadGuild(standaloneDb), savedAt }), realm);
  return { full, source: "standalone", noGuildKey: !full.wowGuild, parked: [] };
}

/** Reads and parses the saved file(s) beside `watchFile`; a plain Guilded.lua behaves as it always did. */
export async function readSavedExport(watchFile, realm, options = {}) {
  if (!isAddonSavedFile(watchFile)) {
    const text = await readSavedText(watchFile);
    return { full: await parseOffThread("addonExport", [text, realm], () => parseAddonExportText(text, realm)), source: "guilded", noGuildKey: false, parked: [] };
  }
  const pair = savedFilePair(watchFile);
  const [guilded, standalone, duels] = await Promise.all([readIfPresent(pair.guilded), readIfPresent(pair.standalone), readIfPresent(pair.duels)]);
  if (!guilded && !standalone && !duels) {
    const error = new Error(`ENOENT: no such file or directory, open '${watchFile}'`);
    error.code = "ENOENT";
    throw error;
  }
  const files = { guilded: guilded?.text ?? null, standalone: standalone?.text ?? null, standaloneAt: standalone?.at ?? 0,
    duels: duels?.text ?? null, duelsAt: duels?.at ?? 0 };
  return parseOffThread("savedFiles", [files, realm, options], () => parseSavedFiles(files, realm, options));
}

/** The saved-file paths worth watching and stamping: the chosen one first, then its neighbour from the other addon. */
export function watchedSavedFiles(watchFile) {
  if (!isAddonSavedFile(watchFile)) return [watchFile];
  const pair = savedFilePair(watchFile);
  const chosen = basename(watchFile).toLowerCase();
  return [watchFile, ...[pair.guilded, pair.standalone, pair.duels].filter((path) => basename(path).toLowerCase() !== chosen)];
}

/** What to tell the member when Guilded Dungeons or Guilded Duels alone has no guild saved yet (English; the app translates it). */
export const NO_GUILD_KEY_MESSAGE = "Guilded Dungeons or Guilded Duels has not saved your guild yet, so the bot cannot tell which Discord server your runs and duels belong to. Update the addon, log in to WoW once with it enabled, then type /reload.";

/**
 * Who this PC is, without building the whole export (the standings step runs often): { character, entries } where `entries`
 * are the logged-in character and every saved character of this account, from whichever saved files exist.
 */
export async function readSavedIdentity(watchFile) {
  const pair = isAddonSavedFile(watchFile) ? savedFilePair(watchFile) : { guilded: watchFile, standalone: null, duels: null };
  const [guilded, standalone, duels] = await Promise.all([readIfPresent(pair.guilded), pair.standalone ? readIfPresent(pair.standalone) : null, pair.duels ? readIfPresent(pair.duels) : null]);
  if (!guilded && !standalone && !duels) { const error = new Error(`ENOENT: no such file or directory, open '${watchFile}'`); error.code = "ENOENT"; throw error; }
  const texts = { guilded: guilded?.text ?? null, standalone: standalone?.text ?? null, duels: duels?.text ?? null };
  return parseOffThread("identity", [texts], () => savedIdentityFrom(texts));
}

/**
 * The identity of the saved files' texts (null for a file that is not there).
 * @param {{ guilded?: string | null, standalone?: string | null, duels?: string | null }} files
 */
export function savedIdentityFrom({ guilded = null, standalone = null, duels = null }) {
  const sources = [];
  if (guilded && hasGuildedDatabase(guilded)) sources.push(readDatabase(guilded, "GuildedDB"));
  if (standalone && hasStandaloneDatabase(standalone)) sources.push(readSideDatabase(standalone, "GuildedDungeonsDB", STANDALONE_FILE, guilded, []));
  if (duels && hasDuelsDatabase(duels)) sources.push(readSideDatabase(duels, "GuildedDuelsDB", DUELS_FILE, guilded, []));
  if (!sources.length) readDatabase(guilded ?? "", "GuildedDB"); // throws the usual "GuildedDB was not found" error
  const readable = sources.filter(Boolean); // a damaged side file is left out
  const character = readable.find((database) => database.character?.name)?.character ?? null;
  const entries = readable.flatMap((database) => [database.character, ...(Array.isArray(database.alts) ? database.alts : []), ...Object.values(database.myCharacters ?? {})]);
  return { character, entries };
}
