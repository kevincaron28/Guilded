import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveStandingsPath } from "./standings.mjs";
import { writeDataAddon } from "./data-addon.mjs";
import { linkedMapLua, publicScoreToLua } from "./standings-format.mjs";
import { featuresLua, withoutFeatureStamp } from "./group-relay.mjs";
import { mergeRunCards, parseRunCards, runCardsToAddLua, runCardsToLua } from "./run-cards.mjs";
import { patchReceiptBlocks, readRecord, recordReceipts } from "./parked-runs.mjs";
import { acceptedWithKnown } from "./known-runs.mjs";

// Zero-setup companion (9.1.3): an unsigned device never fetches the guild standings, so nothing told the
// addon which of its dungeon runs the bot had received, and they stayed "waiting" for ever. The bot's answer
// to each unsigned upload now lists the run refs it holds (and why a run earned nothing); this file turns
// them into the same globals a signed-in companion writes to Standings.lua (GuildedDungeonAccepted and
// GuildedDungeonNotes), kept between uploads so a run is acknowledged for good, and says that this PC is
// not signed in, which ends an old "Linked to Discord as <name>" line left by an earlier signed-in companion.

const MAX_REFS = 1200;
const MAX_NOTES = 300;
const MAX_PENDING = 100;
const luaString = (value) => `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/[\r\n]/g, " ")}"`;
const unquote = (text) => text.replace(/\\(["\\])/g, "$1");
const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"`;

/** The refs and notes a file written by deviceReceiptsToLua holds (anything else in it is ignored). */
export function parseDeviceReceipts(text) {
  const refs = [];
  const notes = {};
  const block = (name) => new RegExp(String.raw`${name} = \{([\s\S]*?)\n\}`).exec(text)?.[1] ?? "";
  for (const match of block("GuildedDungeonAccepted").matchAll(new RegExp(String.raw`^\s*${QUOTED},\s*$`, "gm"))) refs.push(unquote(match[1]));
  for (const match of block("GuildedDungeonNotes").matchAll(new RegExp(String.raw`^\s*\[${QUOTED}\] = ${QUOTED},\s*$`, "gm"))) notes[unquote(match[1])] = unquote(match[2]);
  const pending = {};
  for (const match of block("GuildedDungeonPending").matchAll(new RegExp(String.raw`^\s*\[${QUOTED}\] = ${QUOTED},\s*$`, "gm"))) pending[unquote(match[1])] = unquote(match[2]);
  const challenge = parseDuelChallenge(text);
  return { refs, notes, pending, cards: parseRunCards(text), ...(challenge ? { duelChallenge: challenge } : {}) };
}

/**
 * The duel challenge a generated file holds ({ nonce, at }) or null: Standings.lua's `GuildedCompanion = { ... }` and the standalone addons'
 * `GuildedCompanion = GuildedCompanion or { ... }` (Guilded Dungeons' Accepted.lua, Guilded Duels' Companion.lua).
 */
export function parseDuelChallenge(text) {
  const match = /GuildedCompanion = (?:GuildedCompanion or )?\{[^\n]*duelChallenge = "([0-9a-f]{8,64})", duelChallengeAt = (\d+)/.exec(String(text ?? ""));
  return match ? { nonce: match[1], at: Number(match[2]) } : null;
}

/** The Lua fields of an unsigned PC's challenge (`, duelChallenge = "...", duelChallengeAt = N`), or "" without one. */
const challengeFields = (duelChallenge) => (duelChallenge && /^[0-9a-f]{8,64}$/.test(String(duelChallenge.nonce)) && Number.isFinite(Number(duelChallenge.at))
  ? `, duelChallenge = ${luaString(duelChallenge.nonce)}, duelChallengeAt = ${Math.floor(Number(duelChallenge.at))}` : "");

/**
 * (2 December 2026) The challenge the bot hands an unsigned PC with each upload: the addon puts it on the duel records it makes next, and
 * hands it to players near it who have no companion, so their duels can count (src/services/duel-global.ts). A bot answer without one keeps the
 * last one. `at` is when this PC received it (seconds), so the addon can tell an old one.
 */
export function mergeDuelChallenge(previous, answer, now = new Date()) {
  const nonce = typeof answer?.duelChallenge === "string" && /^[0-9a-f]{8,64}$/.test(answer.duelChallenge) ? answer.duelChallenge : null;
  if (nonce) return { nonce, at: Math.floor(now.getTime() / 1000) };
  return previous && typeof previous.nonce === "string" && Number.isFinite(previous.at) ? previous : null;
}

/** The note a 9.1.3 bot gave a guildmate's run it refused from this PC: no bot holds that run, so it is no receipt. */
export const NOT_THIS_PC = "Not one of this PC's characters";

/** Newest answer first; a ref stays acknowledged until the list is full. */
export function mergeDeviceReceipts(previous, answer) {
  const answerNotes = answer?.runNotes && typeof answer.runNotes === "object" ? answer.runNotes : {};
  const refused = (ref, held) => (held ?? {})[ref] === NOT_THIS_PC;
  const fresh = (Array.isArray(answer?.acceptedRunRefs) || Array.isArray(answer?.knownRunRefs) ? acceptedWithKnown(answer).filter((ref) => typeof ref === "string" && ref) : []).filter((ref) => !refused(ref, answerNotes));
  const refs = [...new Set([...fresh, ...(previous?.refs ?? []).filter((ref) => !refused(ref, previous?.notes))])].slice(0, MAX_REFS);
  const notes = { ...(previous?.notes ?? {}) };
  for (const ref of fresh) delete notes[ref]; // The bot's latest word on a run replaces an older note.
  for (const [ref, note] of Object.entries(answer?.runNotes && typeof answer.runNotes === "object" ? answer.runNotes : {})) if (typeof note === "string" && note) notes[ref] = note.slice(0, 80);
  // Runs the bot received but does not count yet (waiting for a second player's addon): shown by the addon, never "synced".
  const pending = { ...(previous?.pending ?? {}) };
  for (const ref of refs) delete pending[ref];
  for (const [ref, note] of Object.entries(answer?.pendingRunNotes && typeof answer.pendingRunNotes === "object" ? answer.pendingRunNotes : {})) if (typeof note === "string" && note && !refs.includes(ref)) pending[ref] = note.slice(0, 80);
  const cards = mergeRunCards(previous?.cards, answer?.runCards);
  return { refs, notes: Object.fromEntries(Object.entries(notes).filter(([ref]) => refs.includes(ref)).slice(0, MAX_NOTES)), pending: Object.fromEntries(Object.entries(pending).slice(-MAX_PENDING)), ...(Object.keys(cards).length ? { cards } : {}) };
}

/** @param {{ refs: string[], notes: Record<string, string>, pending?: Record<string, string>, reported?: string[], cards?: Record<string, any[]>, duelChallenge?: { nonce: string, at: number } | null }} receipts */
export function deviceReceiptsToLua({ refs, notes, pending, reported, cards, duelChallenge }, updatedAt) {
  return [
    "-- Written by the Guilded companion for an unsigned (zero-setup) PC. Overwritten automatically; edits here are lost.",
    "-- This PC is not signed in with Discord, so any earlier \"Linked to Discord as ...\" line no longer applies.",
    "GuildedLinkedAs = nil",
    // Per character (9.1.4): the characters the bot holds for this device, reported and never confirmed (no Discord name).
    linkedMapLua((reported ?? []).map((name) => ({ name, confirmed: false })), updatedAt).trimEnd(),
    `GuildedCompanion = { mode = "device", updatedAt = ${luaString(updatedAt)}${challengeFields(duelChallenge)} }`,
    "GuildedDungeonAccepted = {",
    ...refs.map((ref) => `  ${luaString(ref)},`),
    "}",
    "GuildedDungeonNotes = {",
    ...Object.entries(notes).map(([ref, note]) => `  [${luaString(ref)}] = ${luaString(note)},`),
    "}",
    "GuildedDungeonPending = {",
    ...Object.entries(pending ?? {}).map(([ref, note]) => `  [${luaString(ref)}] = ${luaString(note)},`),
    "}",
    ...runCardsToLua(cards),
    ""
  ].join("\n");
}

/**
 * What Guilded Dungeons' own Accepted.lua holds (9.3.0): the same globals Standings.lua carries for full Guilded, written so they
 * ADD to whatever Guilded's file defined first (both addons installed). `mode` "device" tells the addon this PC has no Discord
 * sign-in, so it does not count a guildmate's run as waiting on this PC.
 */
/**
 * (5 December 2026) An unsigned PC's duel challenge rides along (`duelChallenge`), so Guilded Duels beside Guilded Dungeons (no Guilded) puts it
 * on its duel records: Standings.lua, the only other file that carried it, is never loaded without Guilded.
 * @param {{ refs?: string[], notes?: Record<string, string>, pending?: Record<string, string>, cards?: Record<string, any[]> }} receipts
 * @param {{ mode?: string | null, updatedAt?: string, duelChallenge?: { nonce: string, at: number } | null }} [options]
 */
export function standaloneReceiptsToLua({ refs = [], notes = {}, pending = {}, cards = {} }, { mode = null, updatedAt = "", duelChallenge = null } = {}) {
  const entry = (name, [ref, note]) => `${name}[${luaString(ref)}] = ${luaString(note)}`;
  return [
    "-- Written by the Guilded companion. Overwritten automatically; edits here are lost.",
    ...(mode ? [`GuildedCompanion = GuildedCompanion or { mode = ${luaString(mode)}, updatedAt = ${luaString(updatedAt)}${mode === "device" ? challengeFields(duelChallenge) : ""} }`] : []),
    "GuildedDungeonAccepted = GuildedDungeonAccepted or {}",
    `for _, id in ipairs({ ${refs.slice(0, MAX_REFS).map(luaString).join(", ")} }) do table.insert(GuildedDungeonAccepted, id) end`,
    "GuildedDungeonNotes = type(GuildedDungeonNotes) == \"table\" and GuildedDungeonNotes or {}",
    ...Object.entries(notes).slice(0, MAX_NOTES).map((pair) => entry("GuildedDungeonNotes", pair)),
    featuresLua(updatedAt),
    "GuildedDungeonPending = type(GuildedDungeonPending) == \"table\" and GuildedDungeonPending or {}",
    ...Object.entries(pending).slice(-MAX_PENDING).map((pair) => entry("GuildedDungeonPending", pair)),
    ...runCardsToAddLua(cards),
    ""
  ].join("\n");
}

/**
 * Guilded Duels' Companion.lua (docs/plans/GUILDED_DUELS_ADDON.md): the companion's alive marker, so the addon knows this PC's
 * companion sends its duels (and carries records for players near it) when no Guilded folder carries Standings.lua. The heartbeat
 * rewrites the marker like the other generated files (engine.mjs markerFiles).
 * (5 December 2026) An unsigned (zero-setup) companion also says so here, with the bot's latest duel challenge (`device`), the same
 * GuildedCompanion fields Standings.lua carries: without them a PC with Guilded Duels alone never had the challenge, and the bot held
 * every duel it sent. `GuildedCompanion or`: Guilded's or Guilded Dungeons' file, loaded first, wins when there is one.
 */
export const duelsMarkerPath = (addonsFolder) => join(addonsFolder, "GuildedDuels", "Companion.lua");
/** @param {string} [updatedAt] @param {{ device?: boolean, duelChallenge?: { nonce: string, at: number } | null }} [options] */
export function duelsMarkerLua(updatedAt = "", { device = false, duelChallenge = null } = {}) {
  return ["-- Written by the Guilded companion: it runs on this PC. Overwritten automatically; edits here are lost.", featuresLua(updatedAt),
    ...(device ? [`GuildedCompanion = GuildedCompanion or { mode = "device"${challengeFields(duelChallenge)} }`] : []), ""].join("\n");
}
/**
 * Writes Companion.lua when the GuildedDuels folder exists (unless only the marker's time would change). Returns { path, text, unchanged } or null.
 * @param {string} addonsFolder @param {AbortSignal} [signal] @param {Date} [now] @param {{ device?: boolean, duelChallenge?: { nonce: string, at: number } | null }} [options]
 */
export async function writeDuelsMarker(addonsFolder, signal, now = new Date(), options = {}) {
  const path = duelsMarkerPath(addonsFolder);
  if (!existsSync(dirname(path))) return null;
  const text = duelsMarkerLua(now.toISOString(), options);
  let current = null;
  try { current = await readFile(path, "utf8"); } catch { /* first write */ }
  if (current !== null && withoutFeatureStamp(current) === withoutFeatureStamp(text)) return { path, text: current, unchanged: true };
  signal?.throwIfAborted();
  await writeAtomic(path, text);
  return { path, text, unchanged: false };
}

async function writeAtomic(path, text) {
  const temporary = `${path}.${process.pid}.tmp`;
  try { await writeFile(temporary, text, "utf8"); await rename(temporary, path); }
  finally { await rm(temporary, { force: true }); }
}

/**
 * (9.5.15) Guilded Dungeons' public score board for an unsigned PC, in Accepted.lua between two marker lines, as the signed personal upload
 * writes it (personal-runs-content.mjs). The bot answers it to an upload that set includeScore; a write without a fresh answer (the
 * heartbeat, the first write after a start) keeps the block already on disk. The addon keeps it only for the character and realm it names.
 */
export const SCORE_START = "-- Public score (unsigned companion)";
export const SCORE_END = "-- End of public score";
export function publicScoreBlock(answer, current) {
  if (answer && Object.hasOwn(answer, "publicScore")) {
    const board = answer.publicScore && typeof answer.publicScore === "object" && Array.isArray(answer.publicScore.rows) ? answer.publicScore : null;
    return `${SCORE_START}\n${publicScoreToLua(board)}${SCORE_END}\n`;
  }
  const start = typeof current === "string" ? current.indexOf(SCORE_START) : -1;
  const end = start >= 0 ? current.indexOf(SCORE_END, start) : -1;
  return start >= 0 && end > start ? `${current.slice(start, end + SCORE_END.length)}\n` : "";
}

/** (9.5.15) Whether this PC has Guilded Dungeons installed beside the WoW folder the companion watches (it reads the public score). */
export function standaloneDungeonsInstalled(config) {
  const path = resolveStandingsPath(config);
  return !!path && existsSync(join(dirname(dirname(path)), "GuildedDungeons"));
}

/**
 * The refs already acknowledged on this PC (read from the file the last answer wrote), so a run is never sent twice.
 * @returns {Promise<{ refs: string[], notes: Record<string, string>, pending?: Record<string, string>, cards?: Record<string, any[]>, duelChallenge?: { nonce: string, at: number } }>}
 */
export async function readDeviceReceipts(config) {
  const path = resolveStandingsPath(config);
  if (!path) return { refs: [], notes: {} };
  try { return parseDeviceReceipts(await readFile(path, "utf8")); } catch { /* No Guilded folder: the standalone addons' files below. */ }
  // (5 December 2026) The duel challenge is kept between starts from the standalone addons' files too (a PC with Guilded Duels alone has no other).
  const addons = dirname(dirname(path));
  let duelChallenge = null;
  try { duelChallenge = parseDuelChallenge(await readFile(duelsMarkerPath(addons), "utf8")); } catch { /* no Guilded Duels */ }
  const withChallenge = (receipts) => (duelChallenge && !receipts.duelChallenge ? { ...receipts, duelChallenge } : receipts);
  try {
    const text = await readFile(join(addons, "GuildedDungeons", "Accepted.lua"), "utf8");
    const list = /ipairs\(\{([^}]*)\}\)/.exec(text)?.[1] ?? "";
    const lines = (name) => Object.fromEntries([...text.matchAll(new RegExp(String.raw`^${name}\[${QUOTED}\] = ${QUOTED}\s*$`, "gm"))].map((match) => [unquote(match[1]), unquote(match[2])]));
    const challenge = parseDuelChallenge(text);
    return withChallenge({ refs: [...list.matchAll(new RegExp(QUOTED, "g"))].map((match) => unquote(match[1])), notes: lines("GuildedDungeonNotes"), pending: lines("GuildedDungeonPending"), cards: {}, ...(challenge ? { duelChallenge: challenge } : {}) });
  } catch { return withChallenge({ refs: [], notes: {} }); }
}

/**
 * Writes the acknowledgements for the addon: Guilded's Standings.lua, the GuildedData copy that survives addon
 * updates, and GuildedDungeons' Accepted.lua when that addon is installed. Returns the paths written.
 * `answer` may be null: that only clears a stale link line (the first start of an unsigned companion).
 */
export async function writeDeviceReceipts(config, answer, signal, now = new Date()) {
  const standings = resolveStandingsPath(config);
  if (!standings) return [];
  const previous = await readDeviceReceipts(config);
  const merged = mergeDeviceReceipts(previous, answer);
  const duelChallenge = mergeDuelChallenge(previous.duelChallenge, answer, now);
  // Runs of a parked guild the bot acknowledged (parked-runs.mjs) stay acknowledged: the addon marks them synced when that guild loads again.
  const parked = recordReceipts(await readRecord(config));
  merged.refs = [...new Set([...merged.refs, ...parked.refs])].slice(0, MAX_REFS);
  merged.notes = { ...parked.notes, ...merged.notes };
  const stamp = now.toISOString();
  // `reported`: the characters of this PC the bot holds as reported (9.1.4); only the newest answer counts, never merged.
  const reported = Array.isArray(answer?.reported) ? answer.reported.filter((name) => typeof name === "string" && name).slice(0, 24) : [];
  const text = deviceReceiptsToLua({ ...merged, reported, duelChallenge }, stamp);
  // The per-character map is ignored by the addon after 14 days: rewrite the file when its stamp is a day old even if nothing else changed.
  const stampAge = (value) => { const at = Date.parse(/GuildedLinkedMeta = \{ updatedAt = "([^"]*)"/.exec(value)?.[1] ?? ""); return Number.isNaN(at) ? Infinity : now.getTime() - at; };
  const written = [];
  const guilded = dirname(standings);
  if (existsSync(guilded)) {
    signal?.throwIfAborted();
    try {
      let current = null;
      try { current = await readFile(standings, "utf8"); } catch { /* first write */ }
      // Unchanged except for the stamp: leave the file alone (the game only reads it on reload anyway).
      const withoutStamp = (value) => value.replace(/updatedAt = "[^"]*"/, "").replace(/\bat = \d+/, "");
      if (current === null || withoutStamp(current) !== withoutStamp(text) || stampAge(current) > 86_400_000) await writeAtomic(standings, text);
      written.push(standings);
      if (config.dataAddon !== false) { try { const data = await writeDataAddon(standings, text, stamp, signal); if (data) written.push(data); } catch { signal?.throwIfAborted(); } }
    } catch { signal?.throwIfAborted(); }
  }
  // Guilded Duels: the alive marker beside the receipts (written only when its folder exists), with this unsigned PC's duel challenge.
  try { const marker = await writeDuelsMarker(dirname(guilded), signal, now, { device: true, duelChallenge }); if (marker && !marker.unchanged) written.push(marker.path); } catch { signal?.throwIfAborted(); }
  const accepted = join(dirname(guilded), "GuildedDungeons", "Accepted.lua");
  if (existsSync(dirname(accepted))) {
    try {
      // Same shape the personal upload writes: it adds to the list GuildedDungeonAccepted already holds.
      let current = null;
      try { current = await readFile(accepted, "utf8"); } catch { /* first write */ }
      await writeAtomic(accepted, standaloneReceiptsToLua(merged, { mode: "device", updatedAt: stamp, duelChallenge }) + publicScoreBlock(answer, current));
      written.push(accepted);
    } catch { signal?.throwIfAborted(); }
  }
  return written;
}

/**
 * Adds the record of acknowledged parked-guild runs to the Standings.lua already on disk (and the GuildedData copy) without touching
 * anything else in it, so a run is shown as synced when its guild loads again even when no new standings or receipts arrived.
 * Returns the paths written.
 */
export async function refreshParkedReceipts(config, record, signal) {
  const standings = resolveStandingsPath(config);
  if (!standings || !existsSync(dirname(standings))) return [];
  let current;
  try { current = await readFile(standings, "utf8"); } catch { return []; }
  const text = patchReceiptBlocks(current, record);
  if (text === current) return [];
  signal?.throwIfAborted();
  await writeAtomic(standings, text);
  const written = [standings];
  if (config.dataAddon !== false) { try { const data = await writeDataAddon(standings, text, new Date().toISOString(), signal); if (data) written.push(data); } catch { signal?.throwIfAborted(); } }
  return written;
}
