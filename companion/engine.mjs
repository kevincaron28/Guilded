import { access, stat } from "node:fs/promises";
import { POE_TRACKING_ENABLED, poeTrackingOn } from "./active-games.mjs";
import { createHash } from "node:crypto";
import { readSavedText } from "./saved-file.mjs";
import { watch } from "node:fs";
import { basename, dirname, join } from "node:path";
import { GROUP_RELAY_FEATURE, createFileLock, createHeartbeat } from "./group-relay.mjs";
import { CARRY_FEATURE } from "./carry-content.mjs";
import { carryReport, readCarryReceipts, writeCarryReceipts } from "./carry.mjs";
import { readSavedExport, watchedSavedFiles, damagedFilesMessage, NO_GUILD_KEY_MESSAGE } from "./addon-files.mjs";
import { dungeonRunReport, runReportMessage, relayedRunReport, deviceRunCounts, signedRunCounts } from "./run-report.mjs";
import { createGroupJoinWatch } from "./group-joins.mjs";
import { resolveStandingsPath, standingsFileHolds, writeStandings } from "./standings.mjs";
import { credentialHeaders, checkUrl, requestJson, jsonBody, setAddonVersion, MAX_UPLOAD_BYTES } from "./request.mjs";
import { acceptedWithKnown } from "./known-runs.mjs";
import { retryDelay, retryAfterOf, UPLOAD_TIMEOUT_MS } from "./retry.mjs";
import { LEFT_CHECK_MS, LEFT_SAVE_GAP_MS, LEFT_SERVER_HEADERS, LEFT_UNSURE_MS, LeftServerError, throwIfLeft } from "./left-server.mjs";
import { acknowledgements, pruneAcknowledged, runResendDue, isFullRun } from "./delta.mjs";
import { createPoeEngine, validatePoeConfig } from "./poe-engine.mjs";
import { personalSavedFiles, resolveAcceptedPath, uploadPersonalRuns } from "./personal-runs.mjs";
import { uploadMarketLedger } from "./market-ledger.mjs";
import { houseLabel, pricesDue, syncGoldCandlePrices } from "./goldcandle-prices.mjs";
import { GAME_EDITIONS } from "./game-edition.mjs";
import { splitExport, describeCounts, partOutcome, acceptedParts, refusedSummary } from "./upload-split.mjs";
import { normalizeSavedPath } from "./saved-folder.mjs";
import { errorDetail, isTimeout, rememberError } from "./error-detail.mjs";
import { DEVICE_MEMBER_LANES_FEATURE, deviceHeaders, deviceMessage, deviceSummary, deviceUploadBody, hasDeviceKey, uploadAsDevice } from "./device-sync.mjs";
import { readDeviceReceipts, writeDeviceReceipts, refreshParkedReceipts, duelsMarkerPath } from "./device-receipts.mjs";
import { readRecord, readRecordStrict, parkedRecordState, createRecordUpdater, recordAcknowledged, rememberServer, forgetServer, serverHoldsGuild, waitLine, chooseParked, noteOutcome, minimalParkedExport } from "./parked-runs.mjs";

// Zero-setup companion (device-sync.mjs): no Discord sign-in yet, only the per-install device key.
export const isDeviceMode = (config) => config?.device === true && hasDeviceKey(config) && !(typeof config.companionCredential === "string" && config.companionCredential.length >= 32);

// The companion's working parts, shared by the command-line watcher
// (watcher.mjs) and the desktop app (companion-app/). It watches the addon's
// saved file, uploads changes to the bot, and keeps the addon's Standings.lua
// fresh. Nothing here prints; everything is reported through `hooks`:
//   onLog({ time, level, message })   level: info | ok | warn | error
//   onState(state)                    a snapshot after every change
export function validateConfig(config) {
  const problems = [];
  if (config.wowEnabled !== false && !config.watchFile) problems.push(config.personal ? "The saved-data file (GuildedDungeons.lua or Guilded.lua) is not set." : "The saved-data file (Guilded.lua) is not set.");
  if (config.wowEnabled === false && !poeTrackingOn(config)) problems.push(POE_TRACKING_ENABLED ? "Enable WoW or PoE2 tracking before starting." : "Enable WoW sync before starting.");
  if (!config.uploadUrl) problems.push("The bot address is not set.");
  const linked = typeof config.companionCredential === "string" && config.companionCredential.length >= 32;
  if (isDeviceMode(config)) { /* zero-setup: the bot finds the server from the in-game guild */ }
  else if (!linked) problems.push("Connect your account first: choose Sign in with Discord.");
  // Personal mode (leaderboards only, from Sign in with Discord or a /me/ code) has no guild: only public dungeon runs.
  else if (!config.guildDiscordId && !config.personal) problems.push("The Discord server ID is not set.");
  if (config.uploadUrl) { try { checkUrl(config.uploadUrl); } catch (error) { problems.push(error.message); } }
  return POE_TRACKING_ENABLED ? [...problems, ...validatePoeConfig(config)] : problems;
}

// Checks the bot address and token without changing anything.
export async function testConnection(config) {
  if (typeof config.companionCredential !== "string" || config.companionCredential.length < 32) return { ok: false, message: "Connect your account first: choose Sign in with Discord." };
  if (!config.uploadUrl) return { ok: false, message: "The bot address is not set." };
  if (!config.personal && !config.guildDiscordId) return { ok: false, message: "The Discord server ID is not set." };
  try {
    const url = new URL(config.personal ? "/api/v1/companion/personal-status" : config.wowEnabled === false ? "/api/v1/poe/status" : "/api/v1/standings", config.uploadUrl);
    url.searchParams.set("guild", config.guildDiscordId);
    const { response, body } = await requestJson(url, { headers: { ...credentialHeaders(config), ...LEFT_SERVER_HEADERS } });
    throwIfLeft(response, body);
    if (response.ok && config.personal) return body.ok === true && body.scope === "personal"
      ? { ok: true, message: "Leaderboards account connected. Your personal companion link is valid." }
      : { ok: false, message: "The server did not confirm this personal companion link." };
    if (response.ok) return { ok: true, message: config.wowEnabled === false ? `Connected. PoE2 tracking is ${body.enabled ? "enabled" : "paused; an officer can enable /poe setup"}.` : `Connected. The bot knows ${body.standings?.length ?? 0} character(s).` };
    if (response.status === 401 || response.status === 403) return { ok: false, message: "The bot refused this companion link. Choose Sign in with Discord again (or use a fresh /character link code)." };
    return { ok: false, message: `The bot answered ${response.status}: ${describeApiError(response.status, body.error)}` };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

export async function pairAccount(config) {
  if (!config.uploadUrl || typeof config.pairingCode !== "string" || !config.pairingCode.trim()) {
    return { ok: false, message: "Enter the bot address and the code from /character link first." };
  }
  try {
    const url = new URL("/api/v1/addon-pairings", config.uploadUrl);
    const { response, body } = await requestJson(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // The server ID is optional: the bot finds the server from the code (6.5.1).
      body: JSON.stringify({ ...(config.guildDiscordId?.trim() ? { guildDiscordId: config.guildDiscordId.trim() } : {}), code: config.pairingCode.trim() }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) return { ok: false, message: `Pairing failed (${response.status}): ${describeApiError(response.status, body.error)}` };
    return pairingResult(config, body);
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

// The bot's answer to a pairing code or a Discord sign-in: the same fields either way.
function pairingResult(config, body) {
  if (typeof body.companionCredential !== "string" || body.companionCredential.length < 32) {
    return { ok: false, message: "The bot response did not include a valid companion credential." };
  }
  if (body.personal === true) {
    return { ok: true, personal: true, ...(body.personalChosen === true ? { personalChosen: true } : {}), companionCredential: body.companionCredential, guildDiscordId: "", message: "Leaderboards account connected. Your finished dungeon runs go to the public leaderboards (guilded.kcaron.top/leaderboards/)." };
  }
  return { ok: true, personal: false, message: config.wowEnabled === false ? "Discord account paired. Your PoE2 observations will belong to this account." : "Discord account paired. The companion links your own character on its next upload; the guild import still follows its usual apply setting.", companionCredential: body.companionCredential, guildDiscordId: typeof body.guildDiscordId === "string" ? body.guildDiscordId : config.guildDiscordId,
    ...(typeof body.wowGuildId === "string" && body.wowGuildId ? { wowGuildId: body.wowGuildId } : {}),
    ...(typeof body.wowGuildName === "string" && body.wowGuildName ? { wowGuildName: body.wowGuildName } : {}),
    ...(GAME_EDITIONS.includes(body.gameEdition) ? { gameEdition: body.gameEdition } : {}) };
}

// The hosted bot, used when no address was entered: Discord sign-in needs no other setting.
export const HOSTED_UPLOAD_URL = "https://guilded.kcaron.top/api/v1/addon-imports";

/** The in-game guild of the newest saved file the companion watches (best effort, never throws). */
export async function savedGuildKey(config) {
  try {
    if (!config?.watchFile) return "";
    const full = config.watchFile.toLowerCase().endsWith(".lua")
      ? (await readSavedExport(config.watchFile, config.realm)).full
      : JSON.parse(await readSavedText(config.watchFile));
    return typeof full?.wowGuild === "string" ? full.wowGuild.trim().slice(0, 120) : "";
  } catch { return ""; }
}

/**
 * One-click claim (16 Nov 2026): the characters this PC's earlier zero-setup install reported that are not linked to this
 * member yet, one offer per install (bot: device-claim-offer.ts). Read-only; never throws. An older bot answers 404: no offers.
 */
export async function fetchClaimOffers(config) {
  if (!config?.companionCredential || !config.guildDiscordId) return { ok: true, offers: [] };
  try {
    const url = checkUrl(new URL("/api/v1/companion/claim-offers", config.uploadUrl?.trim() || HOSTED_UPLOAD_URL));
    url.searchParams.set("guild", config.guildDiscordId);
    const { response, body } = await requestJson(url, { headers: { ...credentialHeaders(config), ...LEFT_SERVER_HEADERS } }, undefined, 10_000);
    if (!response.ok) return { ok: false, offers: [], message: response.status === 404 ? undefined : describeApiError(response.status, body.error) };
    const offers = (Array.isArray(body.offers) ? body.offers : []).slice(0, 5).flatMap((offer) => typeof offer?.deviceId === 'string' && Array.isArray(offer.characters) && offer.characters.length
      ? [{ deviceId: offer.deviceId.slice(0, 64), characters: offer.characters.slice(0, 12).map((c) => ({ name: String(c?.name ?? '').slice(0, 40), className: typeof c?.className === 'string' ? c.className.slice(0, 30) : '', level: Number(c?.level) || 0 })).filter((c) => c.name),
        taken: (Array.isArray(offer.taken) ? offer.taken : []).slice(0, 12).map((name) => String(name).slice(0, 40)) }] : []);
    return { ok: true, offers };
  } catch (error) {
    return { ok: false, offers: [], message: describeError(error) };
  }
}

/** "Link" or "Not now" for one install's offer. */
export async function answerClaimOffer(config, deviceId, action) {
  if (!config?.companionCredential || !config.guildDiscordId || typeof deviceId !== 'string' || !['link', 'later'].includes(action)) return { ok: false, message: 'Sign in with Discord first.' };
  try {
    const { response, body } = await requestJson(checkUrl(new URL("/api/v1/companion/claim-offers", config.uploadUrl?.trim() || HOSTED_UPLOAD_URL)), {
      method: "POST", headers: { ...credentialHeaders(config), "content-type": "application/json" }, body: JSON.stringify({ guildDiscordId: config.guildDiscordId, deviceId, action })
    }, undefined, 10_000);
    if (!response.ok) return { ok: false, message: describeApiError(response.status, body.error) };
    return { ok: true, linked: Array.isArray(body.linked) ? body.linked.length : 0, snoozed: body.snoozed === true };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

/**
 * "Remove this server" (T1): the bot revokes this exact credential (POST /api/v1/companion/leave; older bots only know
 * /logout, same effect). Revoke only: the characters and data stay in that server. The caller then drops the saved profile.
 */
export async function leaveServer(config) {
  if (!config?.companionCredential) return { ok: false, message: "This server was not connected with a Discord sign-in." };
  const uploadUrl = config.uploadUrl?.trim() || HOSTED_UPLOAD_URL;
  try {
    for (const path of ["/api/v1/companion/leave", "/api/v1/companion/logout"]) {
      const { response, body } = await requestJson(checkUrl(new URL(path, uploadUrl)), {
        method: "POST", headers: { ...credentialHeaders(config), "content-type": "application/json" }, body: JSON.stringify({ guildDiscordId: config.guildDiscordId || "" })
      }, undefined, 10_000);
      if (response.ok) return { ok: true };
      // 404 = a bot or proxy that does not know /leave yet: try /logout. 400/401: already revoked or unknown credential.
      if (response.status === 404 && path.endsWith("/leave")) continue;
      return { ok: false, message: describeApiError(response.status, body.error), status: response.status };
    }
    return { ok: false, message: "The bot did not answer." };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

// "Sign in with Discord" (7.2): ask for a sign-in request, then open `url` in a browser.
// loopback: the Windows app's 127.0.0.1 port. The page then sends the browser back there with a
// proof instead of asking for the code (src/services/companion-signin.ts); pass it to waitForSignIn.
export async function startSignIn(config, { loopback, guild } = {}) {
  const uploadUrl = config.uploadUrl?.trim() || HOSTED_UPLOAD_URL;
  try {
    // T1: the saved file's in-game guild: the sign-in page lists the servers that know it first.
    const guildKey = typeof guild === "string" && guild.trim() ? guild.trim() : await savedGuildKey(config);
    // A zero-setup companion sends its device key: the page then puts the server it syncs to first.
    const { response, body } = await requestJson(new URL("/api/v1/companion/sign-in", uploadUrl), { method: "POST", headers: { "content-type": "application/json", ...(hasDeviceKey(config) ? deviceHeaders(config) : {}) }, body: JSON.stringify({ ...(loopback ? { loopback } : {}), ...(guildKey ? { guild: guildKey } : {}) }) }, undefined, 10_000);
    if (response.status === 404) return { ok: false, message: "This bot does not offer Discord sign-in yet. Use a pairing code instead." };
    if (!response.ok) return { ok: false, message: describeApiError(response.status, body.error) };
    if (typeof body.requestId !== "string" || typeof body.url !== "string" || typeof body.confirm !== "string") return { ok: false, message: "The bot's sign-in answer was incomplete." };
    const page = checkUrl(body.url);
    // When the bot forgets the request (20 minutes since 8.5; older bots 10): the window counts down to it.
    // The bot says how long the request lives (expiresInSeconds, 9.0); counting from this PC's clock
    // keeps the countdown right even when the PC clock is off. Older bots: their expiresAt.
    const seconds = Number.isFinite(body.expiresInSeconds) && body.expiresInSeconds > 0 && body.expiresInSeconds <= 3600 ? body.expiresInSeconds : null;
    const expiresAt = seconds !== null ? new Date(Date.now() + seconds * 1000).toISOString()
      : typeof body.expiresAt === "string" && Number.isFinite(Date.parse(body.expiresAt)) ? new Date(body.expiresAt).toISOString() : new Date(Date.now() + 10 * 60_000).toISOString();
    return { ok: true, uploadUrl, requestId: body.requestId, confirm: body.confirm, url: page.href, expiresAt, automatic: !!loopback && body.loopbackAccepted === true };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

// Asks every few seconds until the member approves in the browser, or the request expires: at
// `expiresAt` (startSignIn's answer), when the bot answers 410 (a bot restart forgets requests), or
// after `timeoutMs`. An expired answer carries `expired: true` so the app can start a new one.
// proof: returns what came back through the loopback port (startSignIn's loopback), once it has.
export async function waitForSignIn(config, requestId, { signal, proof = /** @type {(() => string | undefined) | undefined} */ (undefined), intervalMs = 2_000, timeoutMs = 20 * 60_000, expiresAt = /** @type {string | undefined} */ (undefined), sleep = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  const uploadUrl = config.uploadUrl?.trim() || HOSTED_UPLOAD_URL;
  const deadline = expiresAt ? Date.parse(expiresAt) : NaN;
  const until = Number.isFinite(deadline) ? Math.min(Date.now() + timeoutMs, deadline + 5_000) : Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (signal?.aborted) return { ok: false, message: "Sign-in cancelled." };
    try {
      const { response, body } = await requestJson(new URL("/api/v1/companion/sign-in/poll", uploadUrl), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId, ...(proof?.() ? { proof: proof() } : {}) }) }, signal, 10_000);
      if (response.status === 200) return { ...pairingResult(config, body), uploadUrl };
      if (response.status === 410) return { ok: false, expired: true, message: SIGN_IN_EXPIRED };
      if (response.status !== 202) return { ok: false, message: describeApiError(response.status, body.error) };
    } catch (error) {
      if (signal?.aborted) return { ok: false, message: "Sign-in cancelled." };
      // A dropped connection is retried until the time runs out.
      if (Date.now() + intervalMs >= until) return { ok: false, message: describeError(error) };
    }
    await sleep(intervalMs);
  }
  return { ok: false, expired: true, message: SIGN_IN_EXPIRED };
}
export const SIGN_IN_EXPIRED = "That sign-in expired. Choose Sign in with Discord again.";

// "fetch failed" tells nobody anything: say what to check.
// Shown in place of "GuildedDB was not found in the SavedVariables file." and a missing file: the
// addon has not saved yet (or the addon is off).
export const NOT_SAVED_YET = "Guilded hasn't saved yet: in WoW, make sure the Guilded addon is enabled, then type /reload or log out once.";

export const SERVER_TIMEOUT = "The Guilded server took too long to answer (over 20 s); retrying.";
export function describeError(error) {
  const text = error instanceof Error ? error.message : String(error);
  if (/GuildedDB was not found in the SavedVariables file|GuildedDungeonsDB was not found in the SavedVariables file/.test(text) || (/ENOENT|no such file/i.test(text) && /\.lua/i.test(text))) return NOT_SAVED_YET;
  // Slow, not down: the request ran out of time (a long deploy restart, a busy server).
  if (isTimeout(error)) return SERVER_TIMEOUT;
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timed out|aborted/i.test(text + (error?.cause?.code ?? ""))) {
    return "Could not reach the bot. Is it running, and is the bot address right?";
  }
  return text;
}

// For the log only (hotfix 2, 8.5): what actually failed under "Could not reach the bot" —
// the network code (ECONNRESET, UND_ERR_HEADERS_TIMEOUT...) or a timeout/abort — so a support
// report tells a 20 s timeout from a dropped connection. Nothing secret is in these codes.
export function errorCodeNote(error) {
  const code = error?.cause?.code ?? error?.code ?? (error?.name === "TimeoutError" || error?.name === "AbortError" ? error.name : null);
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? ` [${code}]` : "";
}

// The bot doesn't recognize this Discord server ID at all (wrong ID, or the
// bot isn't in that server). Distinct from a bad token (401/403) or a config
// problem on the bot's own side.
function describeApiError(status, apiError) {
  if (status === 404 && apiError === "Guild is not initialized") {
    return `${apiError}. Check the Discord server ID: Discord Settings, Advanced, Developer Mode, then right-click your server and Copy Server ID again — paste it in exactly, don't retype it.`;
  }
  return apiError ?? "unknown error";
}

// How long the bot may hold a standings request open waiting for a change (long poll). The
// website proxy in front of the bot gives up after 20 seconds; 12 leaves room for a slow
// connection or a busy bot, so a quiet poll ends as "nothing new", not as a proxy error.
const LONG_POLL_SECONDS = 12;
// Two standings requests are never closer than this, whatever the bot answers.
const MIN_POLL_GAP_MS = 2_000;
// (25 Nov 2026) Quiet backoff. Every long poll is one request on the website's Cloudflare Worker (free plan: 100,000 a day),
// and a poll every 12 seconds per connection, day and night, was ~60,000 of them. The addon reads the written files only at
// login or /reload, so after a "nothing new" answer the next poll waits 15 s, then 30 s, 60 s... up to 5 minutes. Any changed
// answer, a save of the WoW file and every upload end the wait, so receipts for a run just sent still arrive within seconds.
const QUIET_FIRST_GAP_MS = 15_000;
const QUIET_MAX_GAP_MS = 5 * 60_000;
/** The pause before the next live standings poll after `quiet` "nothing new" answers in a row (0: the bot just sent a change). */
export function quietPollGapMs(quiet) {
  if (!(quiet > 0)) return MIN_POLL_GAP_MS;
  return Math.min(QUIET_MAX_GAP_MS, QUIET_FIRST_GAP_MS * 2 ** Math.min(quiet - 1, 10));
}
// Safety net for the folder watch, which can miss a save on some Windows setups.
const FILE_CHECK_MS = 30_000;
// A folder watch that gave up (antivirus, backup software) is tried again this often, and one
// that ran this long before failing counts as a fresh problem, not a repeat.
const WATCH_RETRY_MS = 5 * 60_000;
const WATCH_STABLE_MS = 10 * 60_000;
// Where a failing part of a split upload starts on the retry schedule (retry.mjs): 5 s * 2^4.
const PART_RETRY_STEP = 4;

// One member can have several connections (servers) reading the same saved file. Their uploads go one at a time,
// never at the same instant: two roster applies for the same guild collided on the bot (9 Nov 2026, P2034).
const uploadGates = new Map();
export function withUploadGate(file, work) {
  const key = String(file || "").replaceAll("\\", "/").toLowerCase();
  const previous = uploadGates.get(key) || Promise.resolve();
  const run = previous.then(work, work);
  const tail = run.catch(() => {});
  uploadGates.set(key, tail);
  tail.then(() => { if (uploadGates.get(key) === tail) uploadGates.delete(key); });
  return run;
}

export function createEngine(initialConfig, hooks = {}) {
  // A file picked inside a character folder (WTF\Account\X\<realm>\<character>\SavedVariables) never holds GuildedDB:
  // watch the account-level one instead (companion/saved-folder.mjs).
  const accountLevel = (value) => (value?.watchFile ? { ...value, watchFile: normalizeSavedPath(value.watchFile) } : value);
  let config = accountLevel(initialConfig);
  let watcher;
  let poe;
  let uploadTimer;
  let standingsTimer;
  const groupJoins = createGroupJoinWatch();
  let fileCheckTimer;
  // The bot is no longer in this connection's server (left-server.mjs): the rare check, and when it last ran.
  let leftTimer;
  let leftCheckedAt = 0;
  let leftAskNow = false;
  let leftChecking = false;
  /** Counts the live standings loops, so one that was told to stop never runs beside its successor. */
  let liveRun = 0;
  // (9.3.3) The generated files are written one job at a time (a heartbeat read-modify-write must never overwrite a fresher standings write).
  const fileLock = createFileLock();
  // The parked-runs record is changed by the parked uploads and by the standings check at the same time. Each change is applied to the freshly
  // read record, one at a time, so a slower writer never puts back an older copy (which made a parked guild look untried and be sent twice).
  // `change` gets the record and returns the new one, or null to leave it as it is. A record that cannot be read is never written over.
  const updateRecord = createRecordUpdater({ onLog: (level, message) => log(level, message), onStatus: (status) => { state.parkedRecord = parkedRecordState(status); hooks.onState?.(snapshot()); } });
  const heartbeat = createHeartbeat();
  let controller = new AbortController();
  let uploading = false;
  let refreshing = false;
  let queued = false;
  let generation = 0;
  let failures = 0;
  /** Uploads in a row with a part the bot could not take for now (sendParts). */
  let partFailures = 0;
  // What the bot can do (features), what it already stored (ack) and which standings answer the
  // addon folder holds now (etag). All three come from the standings answer.
  let features = new Set();
  // False until the bot's first good standings answer; an upload sent before it (`sentBlind`) is followed by one more, made for this bot.
  let featuresKnown = false;
  let sentBlind = false;
  /** The side files last reported as unreadable (addon-files.mjs), so each is said once until it is fine again. */
  let damagedSaid = "";
  /** What the bot's device endpoint said it can do (the last answer): group-carried runs go only to a bot that handles them. */
  let deviceFeatureSet = new Set();
  let ack = null;
  // (9.3.8) When every dungeon run last went up in full; runs the bot holds are otherwise left out (delta.mjs). Unknown after a restart: the first upload is full.
  let runsFullAt = null;
  const fullRunsSent = new Set();
  let etag = null;
  let gzipOff = false;
  let lastFile = null;
  // The runs of the last guild upload still to be checked against the bot's standings answer (run-report.mjs).
  let pendingRunCheck = null;
  // 9.3.0: runs of parked guilds sent with this profile, waiting for the standings answer that says what the bot holds.
  let pendingParked = [];
  let lastParkedWait = "";
  let lastText = null;
  let writtenNames = undefined;
  let watchRestarts = 0;
  let watchStartedAt = 0;
  let watchGaveUpAt = 0;
  const active = new Set();
  const reported = new Set();
  const state = {
    running: false,
    watching: null,
    lastUpload: null,     // { at, message }
    lastStandings: null,  // { at, message }
    lastRuns: null,       // { at, message }: what happened to the last dungeon runs sent (run-report.mjs)
    parkedRecord: null,   // { moved, stuck }: the parked-runs record was damaged and moved aside or could not be (Problems panel), until a fresh one works
    lastError: null,      // { at, message }
    botVersion: null,
    minCompanionVersion: null, // the oldest companion the bot still supports (docs/COMPAT_POLICY.md); optional, old bots send none
    addonVersion: null,
    pendingUpload: false,
    retryAt: null,
    uploadError: null,
    standingsError: null,
    leftServer: null,     // { server, since }: the bot is no longer in this Discord server; uploads wait (left-server.mjs)
    // The last few failures, as small records for the support summary (error-detail.mjs).
    recentErrors: [],
    // The addon's guild sync counters from the last save (9.0; support summary only).
    gameSync: null,
    uploads: 0,
    guildWarning: null,
    syncPhase: "waiting-save",
    syncEvidence: {},
    // "live" (the bot tells this companion about changes as they happen) or "interval".
    standingsMode: null,
    // "watching" (saves upload at once) or "checking" (the folder watch failed; saves are
    // noticed within 30 seconds until it works again).
    fileWatch: null,
    lastUploadBytes: null,
    // Zero-setup companion: where unsigned uploads go ({ status, server, guild, servers }), or null.
    device: null,
    poe: null
  };

  const snapshot = () => JSON.parse(JSON.stringify(state));
  const log = (level, message) => {
    for (const secret of [config.companionCredential, config.uploadToken, config.pairingCode, config.deviceSecret]) {
      if (typeof secret === "string" && secret.length >= 6) message = message.replaceAll(secret, "[redacted]");
    }
    const at = new Date().toISOString();
    if (level === "error") state.lastError = { at, message };
    // A problem that is still the same is said once, not at every retry; a success or a new
    // start clears it so a later return of the problem is said again.
    if (level === "error" || level === "warn") {
      if (reported.has(message)) { hooks.onState?.(snapshot()); return; }
      reported.add(message);
    } else if (level === "ok" || /^Watching /.test(message)) reported.clear();
    hooks.onLog?.({ time: at, level, message });
    hooks.onState?.(snapshot());
  };

  // A pause that ends early when the companion stops.
  const sleep = (ms, epoch) => new Promise((resolve) => {
    if (epoch !== generation) { resolve(); return; }
    const signal = controller.signal;
    const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
  // The live standings loop's quiet wait (quietPollGapMs): it also ends early when wakeLiveStandings() is called.
  let liveWake = null;
  let liveQuiet = 0;
  const quietPause = (ms, epoch) => new Promise((resolve) => {
    if (epoch !== generation) { resolve(); return; }
    const signal = controller.signal;
    const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); if (liveWake === done) liveWake = null; resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    liveWake = done;
  });
  // Something the bot will answer about (an upload, runs sent): ask again now, and promptly for the next few answers.
  function wakeLiveStandings() { liveQuiet = 0; liveWake?.(); }

  async function fileStamp(path) {
    try { const info = await stat(path); return `${info.mtimeMs}:${info.size}`; } catch { return null; }
  }
  // Personal mode reads both addons' saved files from the folder (personal-runs.mjs).
  // Guild and device uploads read Guilded.lua and GuildedDungeons.lua together (addon-files.mjs), so both are watched.
  const watchedFiles = (current = config) => (current.personal ? personalSavedFiles(current.watchFile) : watchedSavedFiles(current.watchFile));
  async function savedStamp(current = config) {
    const [first, ...rest] = await Promise.all(watchedFiles(current).map(fileStamp));
    return first === null ? null : [first, ...rest].join("|");
  }

  // (9.3.5) What this companion tells the bot about itself, so officers can see a stuck sync: records waiting in the parked-uploads file and a damaged record.
  function healthHeader() {
    const parked = Math.min(99_999, pendingParked.length);
    return [`parked=${parked}`, state.parkedRecord ? "damaged=1" : ""].join(";").replace(/;$/, "");
  }

  async function send(current, exported, epoch, extraHeaders = {}) {
    const gzip = features.has("gzip-upload") && !gzipOff;
    setAddonVersion(exported?.addonVersion);
    const payload = jsonBody({ guildDiscordId: current.guildDiscordId, export: exported }, { gzip });
    if (payload.bytes > MAX_UPLOAD_BYTES) {
      const error = new Error(`This upload is ${Math.ceil(payload.bytes / 1000)} KB; the bot accepts at most ${MAX_UPLOAD_BYTES / 1000} KB. Update the bot so the companion can send only new entries, or ask an officer to check the saved data.`);
      // Compression and "send only new entries" are off until the bot has said it knows them: worth another try then.
      error.retryable = !featuresKnown;
      throw error;
    }
    state.lastUploadBytes = payload.bytes;
    const result = await requestJson(current.uploadUrl, {
      method: "POST",
      headers: { ...credentialHeaders(current), ...LEFT_SERVER_HEADERS, ...payload.headers, ...(healthHeader() ? { "x-companion-health": healthHeader() } : {}), ...extraHeaders },
      body: payload.body
    }, controller.signal, UPLOAD_TIMEOUT_MS);
    throwIfLeft(result.response, result.body);
    // A compressed upload the bot (or something on the way) could not read: send it plain from now on.
    if (gzip && epoch === generation && (result.response.status === 400 || result.response.status === 415)) {
      gzipOff = true;
      log("warn", "The bot could not read a compressed upload; sending uncompressed from now on.");
      return send(current, exported, epoch, extraHeaders);
    }
    return result;
  }

  // (Data-loss audit, 3) An export over the bot's row or size limits goes as several requests; the first (roster and ledger) answers as the upload,
  // and a part that fails (size included) is logged with its counts and never stops the others.
  // (Client audit 2 Dec 2026, finding 1) Every part's outcome comes back in `parts` (partOutcome): the caller marks only the rows of accepted
  // parts as sent, and a refused part shows on the status instead of "synced". Each request says which part it is (x-companion-part: 2/4).
  async function sendParts(current, exported, epoch) {
    const split = splitExport(exported);
    if (split.length === 1) {
      const result = await send(current, exported, epoch);
      partFailures = 0;
      return { ...result, parts: [{ label: "upload", export: exported, counts: null, sent: true, ...partOutcome(result) }] };
    }
    let first = null, firstError = null, retry = null, retryAfterMs = null;
    const parts = [];
    for (const [index, item] of split.entries()) {
      const entry = { label: item.label, export: item.export, counts: item.counts, sent: false, accepted: false, known: false, status: 0, reason: "not sent", retryable: true };
      parts.push(entry);
      if (epoch !== generation) continue;
      const counts = describeCounts(item.counts);
      try {
        const result = await send(current, item.export, epoch, { "x-companion-part": `${index + 1}/${split.length}` });
        Object.assign(entry, { sent: true }, partOutcome(result));
        if (index === 0) first = result;
        else if (!entry.accepted) {
          log("warn", `Part "${item.label}" (${counts}) was not accepted (${entry.status}${entry.reason ? `: ${entry.reason}` : ""}); it is sent again at the next upload.`);
          if (entry.retryable) {
            retry ??= new Error(`Upload failed (${entry.status})`);
            const asked = retryAfterOf(result.response);
            if (asked !== null) retryAfterMs = Math.max(retryAfterMs ?? 0, asked);
          }
        }
      } catch (error) {
        if (error instanceof LeftServerError) throw error; // no part would be taken
        Object.assign(entry, { reason: describeError(error), retryable: error.retryable !== false });
        if (index === 0) { firstError = error; continue; }
        log("warn", `Part "${item.label}" (${counts}) could not be sent: ${describeError(error)}`);
        if (error.retryable !== false) retry ??= error;
      }
    }
    if (firstError) throw firstError;
    // Everything is sent again with the part that failed, so the wait starts at the retry schedule's fifth step (about 80 seconds) and grows.
    let retryInMs = null;
    if (!retry) partFailures = 0;
    else if (state.running && epoch === generation) {
      retryInMs = retryDelay(PART_RETRY_STEP + partFailures++, { retryAfterMs });
      scheduleUpload(retryInMs);
    }
    return { ...first, parts, retryInMs };
  }

  // Support summary: what failed, where and how long it took (no message text, no IDs).
  const noteError = (operation, error, startedAt) => {
    state.recentErrors = rememberError(state.recentErrors, errorDetail(operation, error, { startedAt, uploadUrl: config.uploadUrl?.trim() || HOSTED_UPLOAD_URL }));
  };

  // GoldCandle "My trading" (market-ledger.mjs): beside every upload, the Guilded Market ledger summary when
  // GoldCandle.lua (or the older GuildedMarket.lua) changed and the companion is signed in with Discord. Never holds up or fails the guild upload.
  const marketMemory = {};
  let marketSending = false;
  function sendMarketLedger(current) {
    if (marketSending || current.wowEnabled === false) return;
    marketSending = true;
    void uploadMarketLedger(current, controller.signal, marketMemory)
      .then((result) => {
        if (result.status === "sent") log("info", `GoldCandle ledger sent (${result.items} items).`);
        else if (result.status === "failed") log("warn", `GoldCandle ledger not sent: ${result.error}`);
      })
      .catch((error) => log("warn", `GoldCandle ledger not sent: ${describeError(error)}`))
      .finally(() => { marketSending = false; });
  }

  // GoldCandle prices (goldcandle-prices.mjs): every 30 minutes, and soon after GoldCandle's saved file changes, the latest
  // prices of this PC's auction houses go into AddOns/GoldCandleData, so GoldCandle's posting prices are filled in at login.
  // Only when GoldCandle is installed; never holds up or fails the guild upload.
  const pricesMemory = {};
  let pricesSyncing = false;
  async function syncPrices() {
    if (pricesSyncing || !state.running || config.wowEnabled === false) return;
    const current = { ...config };
    if (!await pricesDue(current, pricesMemory).catch(() => false)) return;
    pricesSyncing = true;
    pricesMemory.lastRunAt = Date.now();
    try {
      const result = await syncGoldCandlePrices(current, controller.signal, pricesMemory);
      const where = houseLabel(result.region, result.ruleset);
      if (pricesMemory.accountsChanged && result.otherChars && pricesMemory.otherChars !== result.otherChars) log("ok", `GoldCandle: ${result.otherChars} characters of your other WoW accounts added. Use /reload in WoW to see them.`);
      if (result.otherChars !== undefined) pricesMemory.otherChars = result.otherChars;
      if (result.status === "written" && (result.firstForChoice || pricesMemory.failed)) log("ok", `GoldCandle prices filled in (${where}, ${result.items} items). Use /reload in WoW to load them.`);
      if (result.status === "failed" && !pricesMemory.failed) log("warn", `GoldCandle prices not downloaded (${where}): ${result.error}. Trying again in 30 minutes.`);
      // Prices shared between guildmates (goldcandle-guild-prices.mjs): said once per run, the first time some arrive.
      if (result.guild?.written && result.guild.items > 0 && !pricesMemory.guildSaid) {
        pricesMemory.guildSaid = true;
        log("ok", `GoldCandle: ${result.guild.items} prices from your guildmates' scans. Use /reload in WoW to load them.`);
      }
      if (result.status === "written" || result.status === "unchanged") pricesMemory.failed = false;
      else if (result.status === "failed") pricesMemory.failed = true;
    } catch (error) {
      if (!controller.signal.aborted && !pricesMemory.failed) log("warn", `GoldCandle prices not written: ${describeError(error)}`);
      pricesMemory.failed = true;
    } finally { pricesSyncing = false; }
  }

  // Personal mode: finished dungeon runs to the public leaderboards (personal-runs.mjs).
  async function personalUpload() {
    if (uploading) { queued = true; return; }
    uploading = true;
    queued = false;
    const epoch = generation;
    const current = { ...config };
    sendMarketLedger(current);
    state.pendingUpload = true;
    state.syncPhase = "uploading";
    state.retryAt = null;
    const startedAt = Date.now();
    try {
      lastFile = await savedStamp(current);
      const result = await uploadPersonalRuns(current, controller.signal, evidence => { if (epoch === generation) state.syncEvidence = evidence; });
      if (epoch !== generation) return;
      if (result.scoreSaved) {
        state.lastStandings = { at: new Date().toISOString(), message: "Public scores saved to Guilded Dungeons. Use /reload, then /gdungeons score." };
        log("ok", state.lastStandings.message);
      }
      state.lastUpload = { at: new Date().toISOString(), message: result.message };
      state.syncPhase = result.level === "warn" || !state.syncEvidence.acceptedAt ? "needs-attention" : "synced";
      if (result.sent) state.uploads += 1;
      state.uploadError = null;
      failures = 0;
      state.pendingUpload = false;
      log(result.level, result.message);
      const runLine = dungeonRunReport(result.runCounts);
      if (runLine) { state.lastRuns = { at: new Date().toISOString(), message: runLine.message }; log(runLine.level, runLine.message); }
    } catch (error) {
      if (epoch !== generation) return;
      state.uploadError = describeError(error);
      noteError("upload", error, startedAt);
      state.syncPhase = error.retryable === false ? "needs-attention" : "retry";
      log("error", `Upload failed: ${state.uploadError}${errorCodeNote(error)}`);
      if (error.retryable !== false && state.running) {
        const delay = retryDelay(failures++, { retryAfterMs: error.retryAfterMs });
        state.retryAt = new Date(Date.now() + delay).toISOString();
        scheduleUpload(delay);
      }
    } finally {
      uploading = false;
      if (epoch === generation && state.running && queued) scheduleUpload(0);
      hooks.onState?.(snapshot());
    }
  }


  // 9.3.0: the finished dungeon runs of guilds Guilded parked. Device (zero-setup) mode: the bot finds each guild's server from the guild key,
  // so every guild's runs go to its own server and never to the loaded guild's. Only the guild key, the characters that vouch for the runs
  // and the runs are sent, flagged runs-only (9.3.1): the bot then stores nothing of the device. Paced (parked-runs.mjs): after the loaded
  // guild's upload, at most MAX_PER_SYNC guilds a sync, a dead end is not asked again for an hour, and a 429 ends the loop.
  async function parkedDeviceUploads(current, parked, record, acknowledged, epoch) {
    const candidates = parked.map(({ key, full }) => ({ key, full, ids: (deviceUploadBody(full, { acknowledged }).dungeonRuns ?? []).map((run) => run.id) })).filter((entry) => entry.ids.length);
    const edits = [];
    const waiting = [];
    for (const { key, full, ids } of chooseParked(record, candidates)) {
      let kind = "error";
      try {
        const { response, body, sent } = await uploadAsDevice(current, full, controller.signal, { acknowledged, runsOnly: true, groupRelay: deviceFeatureSet.has(GROUP_RELAY_FEATURE) });
        if (epoch !== generation) return;
        if (response.status === 429) break; // out of uploads for this hour: the loaded guild's budget is separate, stop here
        if (response.ok && body.status === "claimed") break;
        if (!response.ok) { log("warn", `Dungeon runs of ${key}: the bot answered ${response.status}; they will be sent again later.`); }
        else {
          edits.push((fresh) => recordAcknowledged(fresh, key, sent.dungeonRuns, acceptedWithKnown(body.runReceipts), body.runReceipts?.runNotes).record);
          const line = runReportMessage(deviceRunCounts(sent.dungeonRuns, body));
          if (line) log(line.level, line.message.replace("Dungeon runs:", `Dungeon runs of ${key}:`));
          const unheld = sent.dungeonRuns.filter((run) => !acceptedWithKnown(body.runReceipts).includes(run.id));
          kind = body.status === "no-guild" ? "no-guild" : body.status === "choose" ? "choose" : unheld.length ? "unvouched" : "ok";
          if (kind !== "ok") waiting.push(waitLine(key, unheld.length || ids.length));
        }
      } catch (error) {
        if (epoch !== generation) return;
        log("warn", `Dungeon runs of ${key} could not be sent: ${describeError(error)}`);
      }
      edits.push((fresh) => noteOutcome(fresh, key, ids, kind));
    }
    const message = waiting.join(" ");
    if (message && message !== lastParkedWait) { state.lastRuns = { at: new Date().toISOString(), message }; log("warn", message); }
    if (waiting.length || !message) lastParkedWait = message;
    if (edits.length) await persistParkedRecord(current, (fresh) => edits.reduce((next, edit) => edit(next), fresh), epoch);
  }

  async function persistParkedRecord(current, change, epoch) {
    const record = await updateRecord(current, change);
    if (!record) return;
    try { await refreshParkedReceipts(current, record, controller.signal); }
    catch (error) { if (epoch === generation) log("warn", `Could not save the parked-guild run receipts for the addon: ${describeError(error)}`); }
  }


  // 9.3.0: signed-in profile: the finished runs of a parked guild go to this profile's server ONLY when it is that guild's server (the profile's
  // own guild, or one an earlier upload showed the server knows). Otherwise they wait and the sync line says why. Nothing but the guild key,
  // this account's characters in it and the runs is sent (parked-runs.mjs).
  async function parkedSignedUploads(current, parked, _record, epoch) {
    // fresh: the loaded upload may have just remembered a server. A record that cannot be read is not guessed at: no parked run is sent this sync.
    const record = await readRecordStrict(current);
    if (!record) { log("warn", "The parked-guild run record could not be read; the runs of other guilds wait for the next sync."); return; }
    const waiting = [];
    const eligible = [];
    for (const { key, full } of parked) {
      const runs = (full.dungeonRuns ?? []).map((run) => ({ id: run.id, endedAt: run.endedAt }));
      if (!runs.length) continue;
      if (!serverHoldsGuild(current, record, key)) waiting.push(waitLine(key, runs.length));
      else eligible.push({ key, full, runs, ids: runs.map((run) => run.id) });
    }
    const edits = [];
    // After the loaded guild's upload, paced like the device path: at most a few guilds a sync, dead ends rest for an hour, a 429 ends the loop.
    for (const { key, full, runs, ids } of chooseParked(record, eligible)) {
      let kind = "error";
      try {
        // A purpose-built body (guild, this account's characters in it, the runs): no empty ledger, raid, loot or readiness sections.
        const { response, body } = await withUploadGate(current.watchFile, () => send(current, minimalParkedExport(full, { groupRelay: features.has(GROUP_RELAY_FEATURE) }), epoch));
        if (epoch !== generation) return;
        if (response.status === 429) break;
        if (response.ok && body.skipped === "wrong-server") {
          edits.push((fresh) => forgetServer(fresh, current.guildDiscordId, key));
          kind = "no-guild";
          waiting.push(waitLine(key, runs.length));
        } else if (response.ok || (response.status === 409 && body.importId)) {
          pendingParked = [...pendingParked.filter((entry) => entry.key !== key), { key, runs, tries: 0, last: null }];
          // Sent: not asked again for the same runs within the hour; the standings answer that follows turns them into receipts (or not).
          kind = "unconfirmed";
          log("info", `Dungeon runs of ${key}: ${runs.length} sent.`);
          if (state.standingsMode !== "live") track(refreshStandings()); else wakeLiveStandings();
        } else log("warn", `Dungeon runs of ${key}: the bot answered ${response.status}; they will be sent again later.`);
      } catch (error) {
        if (epoch !== generation) return;
        if (error instanceof LeftServerError) throw error;
        log("warn", `Dungeon runs of ${key} could not be sent: ${describeError(error)}`);
      }
      edits.push((fresh) => noteOutcome(fresh, key, ids, kind));
    }
    if (edits.length) await updateRecord(current, (fresh) => edits.reduce((next, edit) => edit(next), fresh));
    const message = waiting.join(" ");
    if (message && message !== lastParkedWait) { state.lastRuns = { at: new Date().toISOString(), message }; log("warn", message); }
    lastParkedWait = message;
  }

  // The standings answer lists what the bot holds for this server's guild: the parked guild's runs it holds become receipts (record), so they are
  // not sent again and show as synced in game when that guild loads.
  async function checkParkedRuns(result) {
    if (!pendingParked.length) return;
    await persistParkedRecord(config, (stored) => {
    let record = stored;
    let changed = false;
    for (const check of pendingParked) {
      const counts = signedRunCounts(check.runs, result.body);
      const next = recordAcknowledged(record, check.key, check.runs, result.body?.acceptedRunRefs, result.body?.runNotes);
      record = next.record;
      changed = changed || next.added > 0;
      check.tries++;
      const line = runReportMessage(counts);
      if (line && line.message !== check.last) { check.last = line.message; log(line.level, line.message.replace("Dungeon runs:", `Dungeon runs of ${check.key}:`)); }
      check.done = counts.unconfirmed === 0 || check.tries >= 6;
      // Given up on: the bot has not confirmed them after six answers. They are not sent again for an hour (parked-runs.mjs pacing).
      if (check.done && counts.unconfirmed > 0) { record = noteOutcome(record, check.key, check.runs.map((run) => run.id), "unconfirmed"); changed = true; }
    }
    pendingParked = pendingParked.filter((check) => !check.done);
    return changed ? record : null;
    }, generation);
  }

  // Zero-setup: this PC's characters and in-game guild only, with the device key (device-sync.mjs).
  async function deviceUpload() {
    if (uploading) { queued = true; return; }
    uploading = true;
    queued = false;
    const epoch = generation;
    const current = { ...config };
    sendMarketLedger(current);
    state.pendingUpload = true;
    state.syncPhase = "uploading";
    state.retryAt = null;
    const startedAt = Date.now();
    try {
      lastFile = await savedStamp(current);
      // Runs the bot already acknowledged (kept in the addon's data file, and for a parked guild in the companion's record) are not sent again.
      const receiptRefs = (await readDeviceReceipts(current)).refs;
      const parkedRecord = await readRecord(current);
      const acknowledged = new Set([...receiptRefs, ...Object.keys(parkedRecord.runs)]);
      const { full, noGuildKey, parked, damaged } = await readSavedExport(current.watchFile, current.realm, { skip: acknowledged });
      noteDamaged(damaged);
      // (9.1.3) The same evidence as a signed-in upload (one revision for saved, sent and received), so the
      // Sync page shows "Sent" and "Received" instead of "Unknown" after an unsigned sync.
      const revision = createHash("sha256").update(JSON.stringify(full)).digest("hex");
      state.syncEvidence = { savedAt: new Date().toISOString(), savedRevision: revision, character: full.character?.name ? `${full.character.name} — ${full.character.realm || current.realm || "?"}` : null, edition: full.gameEdition || full.character?.gameEdition };
      // Only the newest 50 runs go in one upload.
      const carryAcknowledged = await readCarryReceipts(current).catch(() => new Set());
      const { response, body, sent } = await uploadAsDevice(current, full, controller.signal, { acknowledged, groupRelay: deviceFeatureSet.has(GROUP_RELAY_FEATURE), carry: deviceFeatureSet.has(CARRY_FEATURE), carryAcknowledged, memberLanes: deviceFeatureSet.has(DEVICE_MEMBER_LANES_FEATURE), health: healthHeader() });
      if (epoch !== generation) return;
      // The bot's receipts for carried records are written whatever else the answer says (a duplicate upload still dealt with them).
      if (response.ok || response.status === 409) await writeCarryReceipts(current, body, controller.signal).catch(() => undefined);
      // One plain line for the records this upload carried for players near this PC (and why, when the bot refused).
      const carryLine = carryReport(sent?.carriedRecords, body, { ok: response.ok || response.status === 409, error: describeApiError(response.status, body.error) });
      if (carryLine) log(carryLine.level, carryLine.message);
      state.botVersion = body.botVersion ?? state.botVersion;
      if (!response.ok) {
        const error = new Error(`Upload failed (${response.status}): ${describeApiError(response.status, body.error)}`);
        error.retryable = response.status === 429 || response.status >= 500;
        error.retryAfterMs = retryAfterOf(response);
        throw error;
      }
      deviceFeatureSet = new Set(Array.isArray(body.deviceFeatures) ? body.deviceFeatures : []);
      const summary = deviceSummary(body);
      state.device = summary;
      // (9.1.3) The bot's receipts for the runs this upload carried go to the addon, which marks them synced at the next load.
      // (2 December 2026) The duel challenge goes to the addon too, so the duels it records next carry the proof the bot asks for.
      // (9.6.0) The public score of an unsigned PC goes to Guilded Dungeons' Accepted.lua (asked for only when that addon is installed).
      const hasScore = body && Object.hasOwn(body, "publicScore");
      if ((summary?.status === "synced" || body.runReceipts || body.duelChallenge || hasScore) && (body.runReceipts || body.reported || body.duelChallenge || hasScore)) {
        try { await fileLock(() => writeDeviceReceipts(current, { ...(body.runReceipts ?? {}), reported: body.reported, duelChallenge: body.duelChallenge, ...(hasScore ? { publicScore: body.publicScore } : {}) }, controller.signal)); heartbeat.wrote(); }
        catch (error) { if (epoch !== generation) return; log("warn", `Could not save the run receipts for the addon: ${describeError(error)}`); }
      }
      // Guilded Dungeons alone with no guild saved yet: the bot cannot match a server, so say what to do instead of a vague wait.
      const message = noGuildKey && summary?.status !== "synced" ? NO_GUILD_KEY_MESSAGE : deviceMessage(summary);
      state.lastUpload = { at: new Date().toISOString(), message };
      state.syncPhase = summary?.status === "synced" ? "synced" : "needs-attention";
      if (summary?.status === "synced") Object.assign(state.syncEvidence, { uploadedAt: state.lastUpload.at, uploadedRevision: revision, acceptedAt: state.lastUpload.at, acceptedRevision: revision });
      state.uploads += 1;
      state.uploadError = null;
      failures = 0;
      state.pendingUpload = false;
      log(summary?.status === "synced" && !noGuildKey ? "ok" : "warn", message);
      // 9.3.0: what happened to the dungeon runs this upload carried, so "Uploaded" proves something.
      const runCounts = deviceRunCounts(sent?.dungeonRuns, body);
      const runLine = runReportMessage(runCounts);
      if (runLine) { state.lastRuns = { at: new Date().toISOString(), message: runLine.message }; log(runLine.level, runLine.message); }
      const relayedLine = relayedRunReport(runCounts);
      if (relayedLine) log(relayedLine.level, relayedLine.message);
      if (summary?.status === "claimed") hooks.onDeviceClaimed?.();
      // Runs of a guild Guilded parked (another guild's character logged in since) go to THAT guild's server, after the loaded guild's own upload.
      // Only a bot that says it knows runs-only uploads (an older one would store the parked guild as the device's guild).
      else if (parked?.length) {
        if (Array.isArray(body.deviceFeatures) && body.deviceFeatures.includes("runs-only")) {
          const record = await readRecordStrict(current);
          if (record) await parkedDeviceUploads(current, parked, record, acknowledged, epoch);
          else log("warn", "The parked-guild run record could not be read; the runs of other guilds wait for the next sync.");
        }
        else if (lastParkedWait !== "update") { lastParkedWait = "update"; log("info", "Dungeon runs of another guild of yours wait for a bot update."); }
      }
    } catch (error) {
      if (epoch !== generation) return;
      state.uploadError = describeError(error);
      noteError("upload", error, startedAt);
      state.syncPhase = error.retryable === false ? "needs-attention" : "retry";
      log("error", `Upload failed: ${state.uploadError}${errorCodeNote(error)}`);
      if (error.retryable !== false && state.running) {
        const delay = retryDelay(failures++, { retryAfterMs: error.retryAfterMs });
        state.retryAt = new Date(Date.now() + delay).toISOString();
        scheduleUpload(delay);
      }
    } finally {
      uploading = false;
      if (epoch === generation && state.running && queued) scheduleUpload(0);
      hooks.onState?.(snapshot());
    }
  }

  async function upload() {
    if (!state.running || config.wowEnabled === false) return;
    if (config.personal) return personalUpload();
    if (isDeviceMode(config)) return deviceUpload();
    if (state.leftServer) return askIfBack();
    if (uploading) { queued = true; return; }
    uploading = true;
    queued = false;
    const epoch = generation;
    const current = { ...config };
    sendMarketLedger(current);
    state.pendingUpload = true;
    state.syncPhase = "uploading";
    state.retryAt = null;
    const startedAt = Date.now();
    try {
    const readStamp = await fileStamp(current.watchFile);
    lastFile = await savedStamp(current);
    let source = "guilded", noGuildKey = false, parked = [], damaged = /** @type {string[] | undefined} */ (undefined);
    let full;
    const parkedRecord = await readRecord(current);
    if (current.watchFile.toLowerCase().endsWith(".lua")) ({ full, source, noGuildKey, parked, damaged } = await readSavedExport(current.watchFile, current.realm, { skip: new Set(Object.keys(parkedRecord.runs)) }));
    else full = JSON.parse(await readSavedText(current.watchFile));
    const stamp = await stat(current.watchFile).catch(() => null) ?? { mtimeMs: 0, size: 0, mtime: new Date() };
    if (readStamp !== null && `${stamp.mtimeMs}:${stamp.size}` !== readStamp) throw new Error("Saved data changed during reading. Retrying the latest save.");
    noteDamaged(damaged);
    if (noGuildKey) log("warn", NO_GUILD_KEY_MESSAGE);
    // (9.0) The addon's guild sync counters are for the support summary only, never uploaded,
    // and they change at every save, so they stay out of the revision too.
    if (full && typeof full === "object" && "syncStats" in full) {
      state.gameSync = full.syncStats;
      delete full.syncStats;
    }
    const revision = createHash("sha256").update(JSON.stringify(full)).digest("hex");
    state.syncEvidence = { savedAt: stamp.mtime.toISOString(), savedRevision: revision,
      character: full.character?.name ? `${full.character.name} — ${full.character.realm || current.realm || "?"}` : null,
      edition: full.gameEdition || full.character?.gameEdition };
    // Runs of a guild Guilded parked (9.3.0): only to this profile's server and only when it is that guild's server; AFTER the loaded guild's
    // own upload (or its skip), so they never use up its turn.
    const afterLoaded = async () => {
      if (!parked.length) return;
      try { await parkedSignedUploads(current, parked, parkedRecord, epoch); }
      catch (error) { if (error instanceof LeftServerError) throw error; if (epoch === generation) log("warn", `Dungeon runs of another guild of yours could not be sent: ${describeError(error)}`); }
    };
    // The saved data belongs to one WoW guild; do not send an alt's other guild.
    if (current.wowGuild && (full.wowGuild || current.requireWowGuild) && full.wowGuild !== current.wowGuild) {
      state.syncPhase = "waiting-save";
      log("warn", `Skipped: the saved data belongs to "${full.wowGuild}", this companion is for "${current.wowGuild}".`);
      await afterLoaded();
      state.pendingUpload = false;
      return;
    }
    // Leave out what the bot already stored (it said so in the last standings answer).
    const carry = await readCarryReceipts(current).catch(() => new Set());
    const resendRuns = runResendDue(runsFullAt);
    const { exported, omitted } = pruneAcknowledged(full, { ...(ack ?? {}), carry }, features, Date.now(), { resendRuns, fullSent: fullRunsSent });
    const uploadedAt = new Date().toISOString();
    if (!featuresKnown) sentBlind = true;
    const { response, body, parts, retryInMs = null } = await withUploadGate(current.watchFile, () => sendParts(current, exported, epoch));
    if (epoch !== generation) return;
    // Receipts for carried records first: a wrong-server answer or a duplicate upload has still dealt with them.
    if (response.ok || response.status === 409) await writeCarryReceipts(current, body, controller.signal).catch(() => undefined);
    const carryLine = carryReport(exported.carriedRecords, body, { ok: response.ok || response.status === 409, error: describeApiError(response.status, body.error) });
    if (carryLine) log(carryLine.level, carryLine.message);
    // The bot says whether this server knows the character's in-game guild; a wrong connection is warned about, never silent.
    if (body.serverWowGuild) {
      state.guildWarning = body.serverWowGuild.known === false
        ? `This character's guild${full.wowGuild ? ` (${full.wowGuild})` : ""} isn't set up in ${current.profileName || current.wowGuildName || body.serverWowGuild.name || "this server"}. If this is the wrong server, choose Switch account in Advanced and pick your guild's server.`
        : null;
      if (state.guildWarning) log("warn", state.guildWarning);
      // The server knows this guild: remember it, so its runs can still go here when Guilded parks the guild later.
      if (body.serverWowGuild.known === true && full.wowGuild) await updateRecord(current, (fresh) => rememberServer(fresh, current.guildDiscordId, full.wowGuild));
    }
    // T1: the bot linked and imported nothing because this server does not know the saved file's guild.
    if (response.ok && body.skipped === "wrong-server") {
      state.lastUpload = { at: new Date().toISOString(), message: noGuildKey ? NO_GUILD_KEY_MESSAGE : state.guildWarning ?? "Nothing was uploaded: this server does not know the saved file's guild." };
      state.syncPhase = "needs-attention";
      state.uploadError = null;
      failures = 0;
      await afterLoaded();
      state.pendingUpload = false;
      return;
    }
    // (Client audit 2 Dec 2026, finding 1) Only the rows of parts the bot accepted count as sent (acceptedParts: per part with a bot that
    // answers `part`, all-or-nothing with an older one). A later part it refused keeps its rows for the next upload and shows on the status.
    const sentParts = acceptedParts(parts);
    const refused = parts.slice(1).filter((item) => !item.accepted);
    const runsOf = (items) => items.flatMap((item) => item.export.dungeonRuns ?? []);
    if (response.ok || response.status === 409 && body.importId) {
      Object.assign(state.syncEvidence, { uploadedAt, uploadedRevision: revision });
      // A failed apply is not accepted, even when the same bytes were stored earlier; nor is an upload with a refused part.
      if (body.importId && !body.applyError && !refused.length) Object.assign(state.syncEvidence, { acceptedAt: new Date().toISOString(), acceptedRevision: revision });
    }
    state.botVersion = body.botVersion ?? state.botVersion;
    state.addonVersion = exported.addonVersion ?? state.addonVersion;
    const left = omitted.ledger + omitted.loot + (omitted.raids ?? 0) + (omitted.runs ?? 0);
    const leftNote = left > 0 ? ` ${left} entries the bot already has were not sent again.` : "";
    // The weekly full resend is done only when every part that carried runs was accepted.
    if (resendRuns && parts.every((item) => !item.export.dungeonRuns?.length || sentParts.includes(item))) runsFullAt = Date.now();
    // Runs sent in full and accepted: only now may the bot's receipt prune them (delta.mjs, isFullRun).
    for (const run of runsOf(sentParts)) if (run?.id && isFullRun(run)) fullRunsSent.add(run.id);
    if (response.ok) {
      // 9.2.1: a big guild upload is still being applied when the bot answers; it finishes on its own, nothing to resend.
      const message = body.applyError
        ? `Uploaded, but the bot could not apply it: ${body.applyError}`
        : body.applying
        ? "Uploaded. The bot is applying it now; it finishes on its own."
        : body.autoApplied
        ? `Uploaded and applied automatically (${body.autoApplied.epgp} ledger entries, ${body.autoApplied.discovered} new characters).${heldNote(body.autoApplied)}${pairingNote(body.pairedCharacterStatus)}`
        : body.professionRelay
          ? `Professions and recipes synced. Guild ledger imports still await officer review.${pairingNote(body.pairedCharacterStatus)}`
          : `Uploaded ${body.transactionCount} ledger entries. Apply on Discord with: /setup import apply id:${body.importId}.${pairingNote(body.pairedCharacterStatus)}`;
      pendingRunCheck = { ids: runsOf(parts.filter((item) => item.accepted)).map(run => ({ id: run.id, viaGroup: run.viaGroup === true })), source, tries: 0, last: null };
      const sentLine = runReportMessage({ ...signedRunCounts(pendingRunCheck.ids, {}), unconfirmed: 0 });
      state.lastUpload = { at: new Date().toISOString(), message };
      state.syncPhase = body.applyError ? "apply-error" : body.applying ? "synced" : body.autoApplied?.held || !body.autoApplied && !body.professionRelay ? "officer-review" : "synced";
      state.uploads += 1;
      log(body.applyError || body.autoApplied?.held ? "warn" : "ok", message + leftNote);
      // 9.3.0: the dungeon runs this upload carried; the standings answer that follows says how many the bot holds.
      if (sentLine && pendingRunCheck.ids.length) log("info", sentLine.message);
      // A live standings connection hears about the change by itself once its quiet wait is ended.
      if (state.standingsMode !== "live") track(refreshStandings()); else wakeLiveStandings();
    } else if (response.status === 409 && body.importId) {
      const failed = Boolean(body.applyError);
      const message = failed
        ? `Uploaded, but the bot could not apply it: ${body.applyError}`
        : body.status === "PREVIEWED"
          ? `Upload is waiting for officer review: /setup import apply id:${body.importId}.`
          : `Nothing new since the last upload.${pairingNote(body.pairedCharacterStatus)}`;
      state.lastUpload = { at: new Date().toISOString(), message };
      state.syncPhase = failed ? "apply-error" : body.status === "PREVIEWED" ? "officer-review" : "synced";
      log(failed ? "warn" : "info", message);
    } else {
      const error = new Error(`Upload failed (${response.status}): ${describeApiError(response.status, body.error)}`);
      error.retryable = response.status === 429 || response.status >= 500;
        error.retryAfterMs = retryAfterOf(response);
      throw error;
    }
    // A refused part is never "synced": the status says what the bot did not take and why.
    if (refused.length) {
      const note = `${refusedSummary(refused) || "Part of the upload"} not accepted by the bot (${refused[0].reason}); sent again at the next upload.`;
      state.lastUpload = { at: new Date().toISOString(), message: `${state.lastUpload?.message ?? ""} ${note}`.trim() };
      if (state.syncPhase !== "apply-error") state.syncPhase = refused.every((item) => item.retryable) && state.running ? "retry" : "needs-attention";
      if (state.syncPhase === "retry") state.retryAt = new Date(Date.now() + (retryInMs ?? 60_000)).toISOString();
      log("warn", note);
    }
      state.uploadError = null;
      failures = 0;
      await afterLoaded();
      state.pendingUpload = false;
    } catch (error) {
      if (epoch !== generation) return;
      if (error instanceof LeftServerError) { botLeft(error.server); return; }
      state.uploadError = describeError(error);
      noteError("upload", error, startedAt);
      state.syncPhase = error.retryable === false ? "needs-attention" : "retry";
      log("error", `Upload failed: ${state.uploadError}${errorCodeNote(error)}`);
      if (error.retryable !== false && state.running) {
        const delay = retryDelay(failures++, { retryAfterMs: error.retryAfterMs });
        state.retryAt = new Date(Date.now() + delay).toISOString();
        scheduleUpload(delay);
      }
    } finally {
      uploading = false;
      if (epoch === generation && state.running && queued) scheduleUpload(0);
      hooks.onState?.(snapshot());
    }
  }

  // Entries the bot kept back (unlinked character, no raid core...): the rest went through.
  function heldNote(applied) {
    const parts = [];
    if (applied?.held) parts.push(`${applied.held} on hold: an officer can see why with /setup import held`);
    if (applied?.voided) parts.push(`${applied.voided} voided in game and taken back`);
    if (applied?.rejected) parts.push(`${applied.rejected} unreadable row(s) left out`);
    return parts.length ? ` ${parts.join("; ")}.` : "";
  }

  function pairingNote(status) {
    if (status === "linked") return " Your character was linked to your Discord account.";
    if (status === "already-linked") return " Your character is linked to your Discord account.";
    if (status === "owned-by-another") return " This character is linked to another member; ask an officer to resolve it.";
    if (status === "missing-class" || status === "missing-character") return " The export did not include character details; use /guilded character and /character link.";
    return "";
  }

  // A saved file beside Guilded.lua that could not be read was left out of the upload: said once, and again only after it was fine.
  function noteDamaged(files = []) {
    const said = files.join("|");
    if (said && said !== damagedSaid) log("warn", damagedFilesMessage(files));
    damagedSaid = said;
  }

  // The bot is not in this connection's server any more: one plain line, no retries, and a small check now and then.
  // Nothing is removed: the sign-in, the settings and the saved file stay, and the next upload sends everything.
  function botLeft(server) {
    const first = !state.leftServer;
    state.leftServer = { server, since: state.leftServer?.since ?? new Date().toISOString() };
    state.uploadError = null; state.standingsError = null; state.retryAt = null; state.pendingUpload = false;
    state.syncPhase = "needs-attention";
    failures = 0; queued = false;
    clearTimeout(uploadTimer);
    clearInterval(standingsTimer);
    state.standingsMode = null;
    liveRun++; liveWake?.();
    leftCheckedAt = Date.now();
    planLeftCheck(LEFT_CHECK_MS);
    if (first) log("warn", `Guilded is no longer in the Discord server ${server}. Your data waits on this PC; syncing starts again by itself if the bot is invited back.`);
    else hooks.onState?.(snapshot());
  }
  function planLeftCheck(ms) {
    clearTimeout(leftTimer);
    // Spread, so the companions of one server do not all ask at the same moment.
    if (state.running) leftTimer = setTimeout(() => track(checkLeft()), Math.round(ms * (0.9 + Math.random() * 0.2)));
  }
  // A game save or Sync now while the bot is away: ask with a small request, never with the upload itself.
  async function askIfBack() {
    const asked = leftAskNow;
    leftAskNow = false;
    sendMarketLedger({ ...config }); // the member's own GoldCandle data has nothing to do with the server
    lastFile = await savedStamp();
    if (asked || Date.now() - leftCheckedAt >= LEFT_SAVE_GAP_MS) await checkLeft();
  }
  async function checkLeft() {
    if (!state.running || !state.leftServer || leftChecking) return;
    leftChecking = true;
    const epoch = generation;
    try {
      const url = new URL("/api/v1/companion/claim-offers", config.uploadUrl);
      url.searchParams.set("guild", config.guildDiscordId);
      const { response, body } = await requestJson(url, { headers: { ...credentialHeaders(config), ...LEFT_SERVER_HEADERS } }, controller.signal);
      if (epoch !== generation) return;
      throwIfLeft(response, body);
      // Neither yes nor no (the bot restarting, or not sure yet): the message stays and the next check comes sooner.
      if (response.status === 429 || response.status >= 500) throw new Error(`The bot answered ${response.status}.`);
      // Any other answer comes from a bot that is in the server; what it says about this sign-in shows with the upload.
      await botIsBack(epoch);
    } catch (error) {
      if (epoch !== generation) return;
      if (error instanceof LeftServerError) { botLeft(error.server); return; }
      leftCheckedAt = Date.now();
      planLeftCheck(LEFT_UNSURE_MS);
    } finally { leftChecking = false; }
  }
  async function botIsBack(epoch) {
    const { server } = state.leftServer;
    state.leftServer = null;
    clearTimeout(leftTimer);
    state.syncPhase = "waiting-save";
    log("ok", `Guilded is back in the Discord server ${server}. Syncing again.`);
    // As at the start: the standings first (they say what the bot already has), then everything that waited.
    await refreshStandings({ force: true });
    if (epoch !== generation || !state.running || state.leftServer) return;
    scheduleUpload(0);
    followStandings(epoch);
  }

  function scheduleUpload(delay = 1000) {
    clearTimeout(uploadTimer);
    uploadTimer = setTimeout(() => track(upload()), delay);
  }

  function track(promise) { active.add(promise); void promise.finally(() => active.delete(promise)); }

  // Every generated file that carries the alive marker: Standings.lua, the personal Accepted.lua and the one beside Standings.lua.
  function markerFiles() {
    const standings = (() => { try { return resolveStandingsPath(config); } catch { return null; } })();
    const personal = (() => { try { return resolveAcceptedPath(config); } catch { return null; } })();
    const beside = standings ? join(dirname(dirname(standings)), "GuildedDungeons", "Accepted.lua") : null;
    const duels = standings ? duelsMarkerPath(dirname(dirname(standings))) : null;
    return [...new Set([standings, personal, beside, duels].filter(Boolean))];
  }

  // One standings answer: written to the addon folder (unless unchanged), and what it says about
  // the bot (features, stored entries) remembered. `waitSeconds` long-polls.
  async function fetchStandings(epoch, options = {}) {
    const result = await writeStandings({ ...config }, controller.signal, { etag: options.force ? null : etag, namesKey: writtenNames, waitSeconds: options.waitSeconds, lock: fileLock, ...(hooks.beforeStandingsWrite ? { beforeWrite: () => hooks.beforeStandingsWrite({ ...config }) } : {}) });
    if (!result.notModified && !result.unchanged) heartbeat.wrote();
    if (epoch !== generation) return result;
    state.standingsError = null;
    if (result.notModified) {
      // Nothing new, but the file may have been replaced since (an addon update): write it again.
      if (lastText && !await standingsFileHolds(result.path, lastText)) return fetchStandings(epoch, { force: true });
      hooks.onState?.(snapshot());
      return result;
    }
    etag = result.etag;
    lastText = result.text ?? null;
    // 9.4.7: the PC character names the written dungeon board was shaped for; a change rewrites the file (standings.mjs).
    writtenNames = result.namesKey;
    features = new Set(Array.isArray(result.body?.features) ? result.body.features : []);
    ack = acknowledgements(result.body);
    featuresKnown = true;
    const joins = groupJoins.observe(result.body?.groups, result.namesKey);
    if (joins.length) { try { hooks.onGroupJoins?.(joins); } catch { /* a notification never stops the sync */ } }
    // The first upload went out before the bot could say what it supports (a failed request at start): send once more, now made for it.
    if (sentBlind) { sentBlind = false; if (state.running) scheduleUpload(); }
    if (pendingRunCheck && pendingRunCheck.ids.length) {
      const check = pendingRunCheck;
      const counts = signedRunCounts(check.ids, result.body);
      const line = runReportMessage(counts);
      check.tries++;
      if (line && line.message !== check.last) { check.last = line.message; state.lastRuns = { at: new Date().toISOString(), message: line.message }; log(line.level, line.message); }
      const relayedLine = relayedRunReport(counts, { acceptedKnown: false });
      if (relayedLine && relayedLine.message !== check.lastRelayed) { check.lastRelayed = relayedLine.message; log(relayedLine.level, relayedLine.message); }
      if (counts.unconfirmed === 0 || check.tries >= 6) pendingRunCheck = null;
    }
    await checkParkedRuns(result);
    state.botVersion = result.botVersion ?? state.botVersion;
    if (typeof result.body?.minCompanionVersion === "string") state.minCompanionVersion = result.body.minCompanionVersion;
    state.lastStandings = { at: new Date().toISOString(), message: result.acceptedOnly ? "Dungeon run receipts saved for Guilded Dungeons. Use /reload in WoW to load them." : result.downloadedOnly ? "Standings downloaded. Select this connection to write them to the shared addon folder." : result.unchanged || result.refreshOnly ? `Standings already up to date (${result.count} characters).` : `Wrote standings for ${result.count} character(s). Use /reload in WoW to load them.` };
    if (result.acceptedOnly) { if (!result.unchanged) log("ok", state.lastStandings.message); else hooks.onState?.(snapshot()); }
    else if (!result.unchanged && !result.refreshOnly) log("ok", `Updated addon data for ${result.count} character(s) in ${result.path}.`);
    else hooks.onState?.(snapshot());
    return result;
  }

  async function refreshStandings(options = {}) {
    if (!state.running || refreshing || state.leftServer || config.wowEnabled === false || config.personal || isDeviceMode(config)) return;
    refreshing = true;
    const epoch = generation;
    const startedAt = Date.now();
    try {
      await fetchStandings(epoch, options);
    } catch (error) {
      if (epoch !== generation) return;
      if (error instanceof LeftServerError) { botLeft(error.server); return; }
      state.standingsError = describeError(error);
      noteError("standings", error, startedAt);
      log("error", `Standings update failed: ${state.standingsError}${errorCodeNote(error)}`);
    } finally { refreshing = false; hooks.onState?.(snapshot()); }
  }

  function startInterval(epoch) {
    if (epoch !== generation) return;
    state.standingsMode = "interval";
    clearInterval(standingsTimer);
    const minutes = Math.max(1, Number(config.standingsIntervalMinutes) || 2);
    standingsTimer = setInterval(() => track(refreshStandings()), minutes * 60 * 1000);
    hooks.onState?.(snapshot());
  }

  // Live standings: the bot holds each request until something changes (or 15 seconds pass), so
  // a change made on Discord or by an import reaches the addon folder within seconds.
  async function liveStandings(epoch) {
    const run = ++liveRun;
    let errors = 0;
    let sameAnswers = 0;
    liveQuiet = 0;
    while (state.running && epoch === generation && run === liveRun) {
      const startedAt = Date.now();
      const sent = etag;
      try {
        const result = await fetchStandings(epoch, { waitSeconds: LONG_POLL_SECONDS });
        if (epoch !== generation || run !== liveRun) return;
        if (errors > 0) log("ok", "Standings connection restored.");
        errors = 0;
        // Answered at once with what we already had: something on the way ignores `since`.
        // Do not spin; ask every few minutes instead.
        sameAnswers = !result.notModified && sent && result.etag === sent ? sameAnswers + 1 : 0;
        if (sameAnswers >= 3 || (!result.notModified && !result.etag)) { startInterval(epoch); return; }
        liveQuiet = result.notModified ? liveQuiet + 1 : 0;
      } catch (error) {
        if (epoch !== generation || run !== liveRun) return;
        if (error instanceof LeftServerError) { botLeft(error.server); return; }
        state.standingsError = describeError(error);
        noteError("standings", error, startedAt);
        if (errors === 0) log("error", `Standings update failed: ${state.standingsError}${errorCodeNote(error)}`);
        errors++;
        await sleep(Math.min(300_000, 5_000 * 2 ** Math.min(errors - 1, 6)), epoch);
        continue;
      }
      if (liveQuiet > 0) { await quietPause(quietPollGapMs(liveQuiet), epoch); continue; }
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_POLL_GAP_MS) await sleep(MIN_POLL_GAP_MS - elapsed, epoch);
    }
  }

  function watchFolder() {
    const names = watchedFiles().map((path) => basename(path).toLowerCase());
    // Watch the folder, not the file: WoW replaces the file on save.
    const current = watch(dirname(config.watchFile), (_event, filename) => {
      if (filename && names.includes(filename.toString().toLowerCase())) scheduleUpload();
    });
    watcher = current;
    watchStartedAt = Date.now();
    state.fileWatch = "watching";
    current.on("error", (error) => {
      current.close();
      if (watcher === current) watcher = undefined;
      if (!state.running) return;
      state.fileWatch = "checking";
      // A watch that ran fine for a long time before failing is a new problem, not a repeat.
      if (Date.now() - watchStartedAt >= WATCH_STABLE_MS) watchRestarts = 0;
      // The periodic file check keeps uploads going meanwhile; try to watch again.
      if (watchRestarts++ < 5) {
        log("warn", `File watch stopped (${error.message}); starting it again.`);
        setTimeout(() => {
          if (!state.running || watcher) return;
          try { watchFolder(); } catch (again) { log("error", `File watch could not restart: ${again.message}. Saves are still checked every 30 seconds.`); }
        }, 5_000);
      } else {
        watchGaveUpAt = Date.now();
        log("error", `File watch keeps stopping (${error.message}). Saves are still checked every 30 seconds, and the watch is tried again every 5 minutes.`);
      }
      hooks.onState?.(snapshot());
    });
  }

  // Called by the 30-second check: a watch that gave up is tried again now and then, so a
  // passing problem does not leave the companion on the slower check for the whole session.
  function retryWatch() {
    if (!state.running || watcher || !watchGaveUpAt || Date.now() - watchGaveUpAt < WATCH_RETRY_MS) return;
    watchGaveUpAt = 0;
    watchRestarts = 0;
    try {
      watchFolder();
      log("ok", "File watch is working again; saves upload at once.");
    } catch (error) {
      watchGaveUpAt = Date.now();
      log("warn", `File watch still unavailable (${error.message}). Saves are still checked every 30 seconds.`);
    }
  }

  async function startWatching() {
    const epoch = generation;
    const problems = validateConfig(config);
    if (problems.length > 0) {
      // (9.1.3) Right after an install there is no saved-data file until the first /reload: a calm note, not a warning.
      if (/^The saved-data file/.test(problems[0])) log("info", "Waiting for your first /reload in WoW: the saved-data file does not exist yet.");
      else log("warn", `Not started: ${problems[0]}`);
      return false;
    }
    if (poeTrackingOn(config)) {
      poe = createPoeEngine(config, {
        onLog: ({ level, message }) => log(level, message),
        onState: next => { state.poe = next; state.botVersion = next.botVersion ?? state.botVersion; hooks.onState?.(snapshot()); }
      });
      if (!await poe.start()) { log("error", poe.state().error || "PoE2 tracking could not start."); return false; }
      if (epoch !== generation) return false;
    }
    if (config.wowEnabled === false) {
      state.running = true; state.watching = config.poeLogFile;
      log("info", "PoE2 tracking started. New map observations are shared with your guild; chat stays on this computer.");
      return true;
    }
    try {
      await access(dirname(config.watchFile));
    } catch {
      if (epoch !== generation) return false;
      await poe?.stop();
      log("error", `The folder ${dirname(config.watchFile)} does not exist. Check the saved-data file in Settings.`);
      return false;
    }
    if (epoch !== generation) return false;
    watchRestarts = 0;
    watchGaveUpAt = 0;
    try { watchFolder(); }
    catch (error) { state.fileWatch = "checking"; watchGaveUpAt = Date.now(); log("warn", `Folder watch unavailable (${error.message}). Saves are checked every 30 seconds.`); }
    state.running = true;
    state.watching = config.watchFile;
    log("info", `Watching ${config.watchFile}`);
    // Standings first: they say what the bot already has, which the first upload leaves out.
    await refreshStandings();
    if (epoch !== generation || !state.running) return false;
    // (9.1.3) An unsigned PC says so in the addon's data: an old signed-in companion's "Linked to Discord as ..." ends.
    if (isDeviceMode(config)) await fileLock(() => writeDeviceReceipts({ ...config }, null, controller.signal)).catch(() => undefined);
    scheduleUpload(0);
    track(syncPrices());
    // Safety net for the folder watch: a save it missed is noticed within 30 seconds.
    fileCheckTimer = setInterval(() => track((async () => {
      retryWatch();
      track(syncPrices());
      // (9.3.3) The alive marker is rewritten at least hourly, even when the guild's data did not change (a quiet guild answers 304 for days).
      if (state.running && heartbeat.due()) await fileLock(() => state.running ? heartbeat.run(markerFiles()) : []).catch(() => undefined);
      if (!state.running || uploading) return;
      const now = await savedStamp();
      if (now && now !== lastFile) scheduleUpload(0);
    })()), FILE_CHECK_MS);
    if (!state.leftServer) followStandings(epoch);
    return true;
  }

  function followStandings(epoch) {
    if (config.personal || isDeviceMode(config)) {
      // No guild standings in personal mode, nor before a Discord sign-in (zero-setup device).
    } else if (features.has("long-poll") && etag && config.liveStandings !== false) {
      state.standingsMode = "live";
      track(liveStandings(epoch));
    } else {
      startInterval(epoch);
    }
  }

  return {
    state: snapshot,
    async start() { await this.stop(); controller = new AbortController(); return startWatching(); },
    async stop() {
      const was = state.running;
      state.running = false;
      watcher?.close(); watcher = undefined;
      generation++;
      controller.abort();
      await poe?.stop(); poe = undefined; state.poe = null;
      clearTimeout(uploadTimer); clearTimeout(leftTimer); clearInterval(standingsTimer); clearInterval(fileCheckTimer);
      queued = false;
      await Promise.allSettled([...active]);
      state.pendingUpload = false; state.retryAt = null; state.standingsMode = null; state.leftServer = null;
      state.watching = null; state.fileWatch = null; watchGaveUpAt = 0;
      if (was) log("info", "Stopped."); else hooks.onState?.(snapshot());
    },
    // Apply new settings and restart.
    // Track L: the signed-in Discord name for the in-game "Linked to Discord as" line; the next
    // standings fetch writes it (no restart).
    setLinkedAccount(account) { config = { ...config, discordAccount: account }; etag = null; },
    async configure(next) { await this.stop(); state.device = null; state.syncEvidence = {}; state.syncPhase = "waiting-save"; state.lastUpload = null; state.lastStandings = null; state.lastUploadBytes = null; state.error = null; state.standingsError = null; config = accountLevel(next); etag = null; ack = null; runsFullAt = null; features = new Set(); featuresKnown = false; sentBlind = false; damagedSaid = ""; partFailures = 0; gzipOff = false; lastFile = null; lastText = null; writtenNames = undefined; return this.start(); },
    uploadNow() { leftAskNow = Boolean(state.leftServer); if (config.wowEnabled !== false) scheduleUpload(0); if (poe) track(poe.pollNow()); },
    // The tray's "Refresh in-game standings now" always fetches and writes the full answer.
    refreshStandings: () => { const pending = config.personal ? personalUpload() : refreshStandings({ force: true }); track(pending); return pending; }
  };
}
