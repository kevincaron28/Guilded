import { requestJson, versionHeaders } from "./request.mjs";
import { UPLOAD_TIMEOUT_MS } from "./retry.mjs";
import { foreverSameName, sameCharacter, characterId } from "./character-identity.mjs";
import { leaveOut } from "./group-relay.mjs";
import { carryId } from "./carry-content.mjs";
import { standaloneDungeonsInstalled } from "./device-receipts.mjs";

// Zero-setup companion (docs/ZERO_SETUP_COMPANION.md). Without a Discord sign-in, the companion
// syncs with a device key it gets on first start (kept in its encrypted settings). It sends only
// the characters on this PC and the in-game guild the addon saved; the bot finds the Discord server
// from that guild and keeps the characters as "reported". Signing in with Discord later claims the
// device; from then on the normal (signed-in) upload runs and confirms everything.

export const DEVICE_HEADER = "x-companion-device";
export const deviceHeaders = (config) => ({ [DEVICE_HEADER]: config.deviceSecret ?? "", ...versionHeaders() });
export const hasDeviceKey = (config) => typeof config?.deviceSecret === "string" && config.deviceSecret.length >= 32;

/** GuildedDB.guildKey is "<guild name>-<home realm>"; WoW guild names hold no hyphen. */
export function splitGuildKey(value) {
  if (typeof value !== "string") return null;
  const cut = value.indexOf("-");
  // (Forever 1.60.1) The game no longer gives a realm: a key "Guild-" (empty realm part) is the same guild, realm unknown.
  if (cut < 1) return null;
  const name = value.slice(0, cut).trim(), realm = value.slice(cut + 1).trim();
  return name ? { name: name.slice(0, 80), realm: realm.slice(0, 80) } : null;
}

const MAX_CHARACTERS = 12;
const MAX_RUNS = 50;
const MAX_EXTERNAL_DUELS = 200;
/** (9.5.12) The bot counts an unsigned companion's world PvP, guild duels and milestones (src/services/device-member.ts); sent only to a bot that says so. */
export const DEVICE_MEMBER_LANES_FEATURE = "pvp-milestones";
const MAX_GUILD_DUELS = 300;
const MAX_MILESTONES = 500;
const label = (value, max) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

/** What an unsigned upload sends: the guild and this PC's characters, nothing else from the saved data. */
export function deviceUploadBody(full, options = {}) {
  const seen = new Set();
  const characters = [];
  const departed = [];
  for (const entry of [full?.character, ...(Array.isArray(full?.alts) ? full.alts : [])]) {
    const name = label(entry?.name, 40);
    if (!name || name.includes("|") || seen.has(name.toLowerCase())) continue;
    // (9.5.16) A character the addon saw leave this guild is not reported as one of its members. What it did while still in the
    // guild (runs, duels) is matched below on the full list, so nothing it played before leaving is dropped.
    if (entry?.leftGuild === true) { seen.add(name.toLowerCase()); departed.push({ name, ...(characterId(entry.id) ? { id: characterId(entry.id) } : {}) }); continue; }
    seen.add(name.toLowerCase());
    const level = Number(entry.level);
    characters.push({
      name,
      realm: label(entry.realm, 100) ?? "",
      ...(label(entry.displayName, 80) ? { displayName: label(entry.displayName, 80) } : {}),
      ...(characterId(entry.id) ? { id: characterId(entry.id) } : {}),
      ...(label(entry.class, 30) ? { class: label(entry.class, 30) } : {}),
      ...(label(entry.race, 30) ? { race: label(entry.race, 30) } : {}),
      ...(Number.isInteger(level) && level >= 1 && level <= 100 ? { level } : {})
    });
    if (characters.length >= MAX_CHARACTERS) break;
  }
  // Finished dungeon runs, this PC's own characters' first, then the newest, and capped: the bot checks and scores them like any run.
  // Own first, so a run only this PC can report never waits behind 50 newer copies of guildmates' runs.
  // Runs one of this PC's characters played, and (9.1.4, run trust) runs a participant's addon sent this PC in game
  // (reporterNames). The bot counts them by corroboration: a party member in the officer-synced roster, or a second
  // companion that agrees (docs/plans/RUN_TRUST_2026-11-10.md). Until then they wait on the bot, not as "received".
  const acknowledged = options.acknowledged instanceof Set ? options.acknowledged : new Set();
  const played = (run) => Array.isArray(run.players) && run.players.some(player => typeof player?.character === "string"
    && [...characters, ...departed].some(own => sameCharacter(own.name, player.character, own.id, player.id)));
  const heard = (run) => Array.isArray(run.reporterNames) && Array.isArray(run.players) && run.players.some(player => typeof player?.character === "string"
    && run.reporterNames.some(name => typeof name === "string" && foreverSameName(name, player.character)));
  const dungeonRuns = (Array.isArray(full?.dungeonRuns) ? full.dungeonRuns : []).filter(run => run && run.state === "COMPLETED" && !leaveOut(run, { enabled: options.groupRelay === true, acknowledged }) && (played(run) || heard(run)))
    .map(run => ({ run, own: played(run) ? 1 : 0 })).sort((a, b) => b.own - a.own || (b.run.endedAt ?? 0) - (a.run.endedAt ?? 0)).slice(0, MAX_RUNS).map(entry => entry.run);
  if (options.runsOnly) {
    // (9.3.1) A parked guild's runs: only the characters that vouch for them (one of them played a sent run), flagged so the bot stores
    // nothing of the device (guild, server pick, characters) and never guesses the server from a roster.
    const vouching = characters.filter(own => dungeonRuns.some(run => Array.isArray(run.players) && run.players.some(player => typeof player?.character === "string" && sameCharacter(own.name, player.character, own.id, player.id))));
    return { runsOnly: true, guild: splitGuildKey(full?.wowGuild), characters: vouching, ...(dungeonRuns.length ? { dungeonRuns } : {}) };
  }
  // (9.3.2) Records the addon carried for players near this PC, only to a bot that announced the feature.
  const carriedRecords = options.carry === true && Array.isArray(full?.carriedRecords) ? full.carriedRecords.filter((record) => !(options.carryAcknowledged instanceof Set && options.carryAcknowledged.has(carryId(record)))).slice(0, 200) : [];
  // Client probes (sanitized by the export); an older bot ignores the unknown field.
  const probes = full?.probes && typeof full.probes === "object" && Object.keys(full.probes).length ? full.probes : null;
  // (Raid progress) Boss kills the addon recorded, already whitelisted by the export; an older bot ignores the field.
  const raidKills = Array.isArray(full?.raidKills) ? full.raidKills.slice(0, 60) : [];
  const raidPulls = Array.isArray(full?.raidPulls) ? full.raidPulls.slice(0, 60) : [];
  const raidLockouts = Array.isArray(full?.raidLockouts) ? full.raidLockouts.slice(0, 20) : [];
  // (E2E check 3 Dec 2026) Duels against players outside the guild that one of this PC's characters fought, for the global ladder. The bot has
  // accepted them from a device since 9.4.2 (deviceUploadSchema.externalDuels, checked like a signed upload's) and hands out the #1340 proof
  // challenge, but this body never carried them, and the addon does not hand its own duels to a carrier while a companion runs.
  const ownSide = (row) => { const name = row?.side === "winner" ? row.winner : row?.side === "loser" ? row.loser : null;
    return typeof name === "string" && characters.some(own => foreverSameName(own.name, name.split("-")[0])); };
  const externalDuels = Array.isArray(full?.externalDuels) ? full.externalDuels.filter(ownSide).slice(-MAX_EXTERNAL_DUELS) : [];
  // (9.5.12) This PC's own world PvP counters and PvP map events, its guild duels (one of its characters on a side) and its characters'
  // milestones, newest first and capped: the bot applies them for the reported characters as it does for a signed-in member.
  const lanes = options.memberLanes === true ? memberLanes(full, characters) : {};
  return { guild: splitGuildKey(full?.wowGuild), characters, ...(options.includeScore === true ? { includeScore: true } : {}), ...(dungeonRuns.length ? { dungeonRuns } : {}), ...(raidKills.length ? { raidKills } : {}), ...(raidPulls.length ? { raidPulls } : {}), ...(raidLockouts.length ? { raidLockouts } : {}), ...(externalDuels.length ? { externalDuels } : {}), ...lanes, ...(carriedRecords.length ? { carriedRecords } : {}), ...(probes ? { probes } : {}), ...(options.server ? { server: String(options.server) } : {}) };
}

/** (9.5.12) The member lanes of an unsigned upload: only what this PC's own characters did. Empty fields are left out. */
export function memberLanes(full, characters) {
  const mine = (name) => typeof name === "string" && characters.some(own => foreverSameName(own.name, name.split("-")[0]));
  const worldPvp = Array.isArray(full?.worldPvp) ? full.worldPvp.slice(0, 2) : [];
  const pvpEvents = Array.isArray(full?.pvpEvents) ? full.pvpEvents.slice(0, 300) : [];
  const duelResults = Array.isArray(full?.duelResults) ? full.duelResults.filter(row => mine(row?.winner) || mine(row?.loser)).slice(0, MAX_GUILD_DUELS) : [];
  const milestones = Array.isArray(full?.milestones) ? full.milestones.filter(row => mine(row?.character)).slice(0, MAX_MILESTONES) : [];
  return { ...(worldPvp.length ? { worldPvp } : {}), ...(pvpEvents.length ? { pvpEvents } : {}), ...(duelResults.length ? { duelResults } : {}), ...(milestones.length ? { milestones } : {}) };
}

const base = (config) => config.uploadUrl;

// First-run setup (fix for "Setting this PC up…" that never ended, 5 December 2026): one automatic setup try
// never waits longer than this, and a failed try comes back sooner than the old fixed 5 minutes. The bot lets one
// network register 5 new companions an hour (src/services/companion-device.ts), so five quick tries stay under it.
export const ZERO_SETUP_TIMEOUT_MS = 45_000;
const ZERO_SETUP_RETRY_MS = [30_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000];
/** When the next automatic setup try runs after `failures` failed tries in a row (1 = the first failure). */
export function zeroSetupRetryDelayMs(failures) {
  const index = Math.min(Math.max(1, Math.floor(Number(failures) || 1)), ZERO_SETUP_RETRY_MS.length) - 1;
  return ZERO_SETUP_RETRY_MS[index];
}
/** The reason a try ran out of time, as a window key plus values. */
export const ZERO_SETUP_TIMEOUT_REASON = Object.freeze(["Guilded did not answer within {0} seconds.", ZERO_SETUP_TIMEOUT_MS / 1000]);
export class ZeroSetupTimeout extends Error {
  constructor() { super(`Guilded did not answer within ${ZERO_SETUP_TIMEOUT_MS / 1000} seconds.`); this.name = "ZeroSetupTimeout"; }
}
/** `work` or a ZeroSetupTimeout after `ms`, whichever comes first. */
export function withZeroSetupDeadline(work, ms = ZERO_SETUP_TIMEOUT_MS) {
  let timer;
  const deadline = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new ZeroSetupTimeout()), ms); timer.unref?.(); });
  return Promise.race([Promise.resolve(work), deadline]).finally(() => clearTimeout(timer));
}

/** Why a setup try failed, in plain words for the window (an English key plus values). */
export function zeroSetupReason(error) {
  if (error instanceof ZeroSetupTimeout || error?.name === "ZeroSetupTimeout") return [...ZERO_SETUP_TIMEOUT_REASON];
  // requestJson's own 15-second limit (AbortSignal.timeout).
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return ["Guilded did not answer within {0} seconds.", 15];
  // fetch could not connect at all: no internet, DNS, firewall.
  // (Checked by name, not instanceof: an error can come from another realm.)
  if (error?.name === "TypeError" && /fetch failed|network/i.test(String(error.message))) return ["Could not reach Guilded. Check this PC's internet connection."];
  const text = typeof error?.message === "string" ? error.message : String(error ?? "");
  return text ? ["{0}", text.slice(0, 200)] : ["Guilded did not answer."];
}

/**
 * After one automatic setup try: what the window shows (`info`, or null to keep it), the failures in a row, and when
 * the next try runs. `outcome` is "ready" (the device key is saved), "unsupported" (an older bot without zero-setup),
 * "skipped" (signed in, a sign-in running, or setup off), "busy" (the previous try is still running) or { error }.
 * @returns {{ failures: number, info: { phase: string, reason?: any[], retryAt?: string } | null, delayMs: number }}
 */
export function zeroSetupAfter(outcome, { failures = 0, watchFile = false, now = Date.now() } = {}) {
  if (outcome && typeof outcome === "object") {
    const count = failures + 1;
    const delayMs = zeroSetupRetryDelayMs(count);
    return { failures: count, info: { phase: "retry", reason: zeroSetupReason(outcome.error), retryAt: new Date(now + delayMs).toISOString() }, delayMs };
  }
  if (outcome === "unsupported") return { failures: 0, info: { phase: "unsupported" }, delayMs: 15 * 60_000 };
  if (outcome === "busy") return { failures, info: null, delayMs: 30_000 };
  if (outcome === "skipped") return { failures, info: null, delayMs: 60_000 };
  // Ready: look again every minute until the WoW folder is found (the first /reload makes the saved file), then every 5 minutes.
  return { failures: 0, info: { phase: "ready" }, delayMs: watchFile ? 5 * 60_000 : 60_000 };
}

/** A new device key from the bot (once per install). */
export async function registerDevice(config, signal) {
  const { response, body } = await requestJson(new URL("/api/v1/device/register", base(config)), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, signal, 15_000);
  if (response.status === 404) return { ok: false, unsupported: true, message: "This Guilded server does not support syncing without sign-in yet. Sign in with Discord instead." };
  if (!response.ok || typeof body.deviceSecret !== "string" || body.deviceSecret.length < 32) return { ok: false, message: body.error || `The bot answered ${response.status}.` };
  return { ok: true, deviceSecret: body.deviceSecret };
}

/** One unsigned upload. The answer says where the data went (or why it waits). */
export async function uploadAsDevice(config, full, signal, options = {}) {
  const sent = deviceUploadBody(full, { server: options.runsOnly ? undefined : config.deviceServer, acknowledged: options.acknowledged, runsOnly: options.runsOnly, groupRelay: options.groupRelay, carry: options.carry, carryAcknowledged: options.carryAcknowledged, memberLanes: options.memberLanes,
    // (9.6.0) Guilded Dungeons shows the public score: ask for it (an older bot ignores the field and answers none).
    includeScore: !options.runsOnly && standaloneDungeonsInstalled(config) });
  const { response, body } = await requestJson(new URL("/api/v1/device/uploads", base(config)), {
    method: "POST",
    headers: { ...deviceHeaders(config), "content-type": "application/json", ...(options.runsOnly ? { "x-guilded-runs-only": "1" } : {}), ...(options.health ? { "x-companion-health": options.health } : {}) },
    body: JSON.stringify(sent)
  }, signal, UPLOAD_TIMEOUT_MS);
  return { response, body, sent };
}

/** After a Discord sign-in in this companion: the device becomes the member's. Never fails the sign-in. */
export async function claimDevice(config, credential, signal) {
  if (!hasDeviceKey(config) || typeof credential !== "string") return { ok: false };
  try {
    const { response } = await requestJson(new URL("/api/v1/device/claim", base(config)), {
      method: "POST",
      headers: { ...deviceHeaders(config), "x-companion-credential": credential, "content-type": "application/json" },
      body: "{}"
    }, signal, 15_000);
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false };
  }
}

/** The status line for the window: "Syncing to <server> (from your guild <guild>)" and friends. */
export function deviceSummary(answer) {
  if (!answer || typeof answer !== "object") return null;
  const guild = answer.guild && typeof answer.guild.name === "string" ? { name: answer.guild.name.slice(0, 80), realm: String(answer.guild.realm ?? "").slice(0, 80) } : null;
  if (answer.status === "synced" && answer.server) return { status: "synced", server: String(answer.server.name ?? answer.server.discordId ?? "").slice(0, 100), serverId: String(answer.server.discordId ?? ""), guild, characters: Number(answer.characters) || 0 };
  if (answer.status === "choose" && Array.isArray(answer.servers)) return { status: "choose", guild, servers: answer.servers.slice(0, 10).map((server) => ({ discordId: String(server.discordId ?? ""), name: String(server.name ?? server.discordId ?? "").slice(0, 100) })) };
  if (answer.status === "no-guild") return { status: "no-guild", guild };
  if (answer.status === "claimed") return { status: "claimed", guild };
  return null;
}

/** The log/status message for an unsigned upload's answer (English; the app translates it). */
export function deviceMessage(summary) {
  if (!summary) return "The bot's answer was not understood.";
  if (summary.status === "synced") return summary.guild
    ? `Syncing to ${summary.server} (from your guild ${summary.guild.name}). Your characters show as reported until you sign in with Discord.`
    : `Syncing to ${summary.server}.`;
  if (summary.status === "choose") return `Several Discord servers set up your guild ${summary.guild?.name ?? ""}. Choose yours in Advanced, under Guild server.`;
  if (summary.status === "claimed") return "This companion was confirmed with Discord: choose Sign in with Discord once more to finish.";
  return summary.guild
    ? `Your guild ${summary.guild.name}${summary.guild.realm ? ` (realm ${summary.guild.realm})` : ""} isn't set up on Discord yet. Your data waits here; ask an officer to run /setup on your guild's Discord.`
    : "Waiting for your character's guild: log in to WoW with the Guilded addon enabled.";
}
