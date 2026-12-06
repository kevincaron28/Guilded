// Tells the desktop companion when a newer Guilded release is out. A backend version is not proof
// that matching stable clients are available. "Update now" (7.2) downloads the release's own
// installer, checks its SHA-256 and runs it; without a checked installer the companion only shows
// where to get the update.
//
// Website first, GitHub second (8 November 2026: GitHub release downloads timed out for hours).
// The website publishes releases.json (the installer's version, size and SHA-256, and the addon
// zips' SHA-256) and serves the files under /downloads/ (worker/index.mjs hostedDownload). The
// GitHub API and release assets stay the fallback when the website does not answer.
const SITE = "https://guilded.kcaron.top";
const SITE_RELEASES = `${SITE}/releases.json`;
const SITE_DOWNLOADS = `${SITE}/downloads/`;
const RELEASES_API = "https://api.github.com/repos/kevincaron28/Guilded/releases/latest";
const RELEASES_PAGE = "https://github.com/kevincaron28/Guilded/releases/latest";
const DOWNLOAD_PREFIX = "https://github.com/kevincaron28/Guilded/releases/download/";
const MAX_INSTALLER_BYTES = 400 * 1024 * 1024;
// The stable link members use: the website always serves the newest installer under this fixed name
// (site/releases.json companionDirect.siteUrl). companionDirect.url keeps the GitHub fixed-name copy.
const DIRECT_DOWNLOAD_URL = `${SITE_DOWNLOADS}Guilded.Companion.Setup.exe`;
const INSTALLER_NAME = /^Guilded\.Companion\.Setup\.(\d+\.\d+\.\d+)\.exe$/;
// Silent updates (8.5): a check every few hours (well under GitHub's anonymous limit of 60 requests an hour),
// and at most this many failed installer runs before a downloaded update is dropped and fetched again.
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const MAX_INSTALL_ATTEMPTS = 2;
const STAGED_NAME = /^Guilded\.Companion\.Setup\.\d+\.\d+\.\d+\.exe$/;

// "6.5.1" -> [6, 5, 1]; anything else (a "-beta" suffix, a typo) -> null.
function parseVersion(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? "").trim());
  return match ? match.slice(1).map(Number) : null;
}

function isNewer(candidate, current) {
  const a = parseVersion(candidate), b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// The update to suggest, or null. `latest` is { version, url } from GitHub (or null).
function pickUpdate(current, latest) {
  let best = null;
  if (latest && isNewer(latest.version, current)) best = { version: parseVersion(latest.version).join("."), url: latest.url, ...(latest.installer ? { installer: latest.installer } : {}), ...(latest.signature === "valid" ? { signature: "valid" } : {}), ...(latest.rolloutPercent !== undefined ? { rolloutPercent: latest.rolloutPercent } : {}) };
  return best;
}

// The website's releases.json "guilded" block, or null when the site is unreachable, slow or answers oddly.
// `report(text)` (optional) is told why, so the start-up log can say what a check saw (9.3.2).
async function fetchSiteReleases(fetchImpl = globalThis.fetch, report = () => {}) {
  try {
    const response = await fetchImpl(SITE_RELEASES, { headers: { accept: "application/json", "user-agent": "Guilded-Companion" }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) { report(`the website feed answered ${response.status}`); return null; }
    const body = await response.json();
    if (body && typeof body.guilded === "object" && body.guilded) return body.guilded;
    report("the website feed has no release block");
    return null;
  } catch (error) {
    report(`the website feed could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

// The release the website announces, with its installer served by the website, or null.
function siteRelease(guilded) {
  const direct = guilded?.companionDirect;
  const parts = parseVersion(direct?.version);
  const sha256 = String(direct?.sha256 ?? "");
  if (!parts || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  const version = parts.join(".");
  const size = Number.isInteger(direct.size) && direct.size > 0 && direct.size <= MAX_INSTALLER_BYTES ? direct.size : null;
  const github = guilded.github;
  const url = parseVersion(github?.version)?.join(".") === version && typeof github.url === "string" && github.url.startsWith("https://github.com/kevincaron28/Guilded/") ? github.url : RELEASES_PAGE;
  // The versioned name is stable bytes; the fixed name may move to a newer release mid-download.
  const name = `Guilded.Companion.Setup.${version}.exe`;
  return { version, url, installer: { name, url: `${SITE_DOWNLOADS}${name}`, size, sha256 }, ...(direct.rolloutPercent !== undefined ? { rolloutPercent: rolloutPercent(direct.rolloutPercent) } : {}) };
}

// The latest stable release: the website's releases.json first, the GitHub API when the site fails.
// `report(text)` (optional) hears every reason a source was not used; the result gets `source` ("website" or "github").
// Signed releases (9.5.12, release-signature.cjs): the website feed's signature is checked before its checksum is trusted. A wrong
// signature, or a missing one once signatures are required, leaves the website's installer out; GitHub's own checksum (unsigned)
// is then used only while signatures are not required, otherwise the release is shown without an installer (download page only).
// `signature` (tests) replaces the build's keys and switch: { keys, require }.
// The result says `signatureRequired: true` when the build or the feed requires signatures, so a download made earlier without
// one is not installed (inspectPending requireSigned).
async function fetchLatestRelease(fetchImpl = globalThis.fetch, report = () => {}, signature = undefined) {
  const { checkRelease, unsignedSourceAllowed } = require("./release-signature.cjs");
  const feed = await fetchSiteReleases(fetchImpl, report);
  const check = feed ? checkRelease(feed, signature) : null;
  // A refusal is a reason the website was not used; an unsigned feed that is still accepted is said beside the result
  // (signatureNote, written to startup.log by main.cjs), so the result and its reasons stay as they were for an unsigned feed.
  if (check?.note && !check.accept) report(`website feed: ${check.note}`);
  const fromSite = check?.accept ? siteRelease(feed) : null;
  const required = !unsignedSourceAllowed(feed, signature);
  const flag = required ? { signatureRequired: true } : {};
  if (fromSite) return { ...fromSite, source: "website", ...(check.status === "valid" ? { signature: "valid" } : check.note ? { signatureNote: check.note } : {}), ...flag };
  if (feed && check?.accept) report("the website feed has no usable installer (version or checksum missing)");
  const fromGithub = await fetchGithubRelease(fetchImpl, report);
  if (!fromGithub) return null;
  if (fromGithub.installer && required) {
    report("GitHub's installer is not signed: refused (signatures are required)");
    const rest = { ...fromGithub };
    delete rest.installer;
    return { ...rest, source: "github", ...flag };
  }
  return { ...fromGithub, source: "github", ...flag };
}

/** True when only a signed download may be installed: the last feed read said so, or this build's switch does. */
function signatureRequired(latest = null, options = undefined) {
  return latest?.signatureRequired === true || require("./release-signature.cjs").buildRequiresSignature(options);
}

// The latest stable GitHub release, or null when GitHub is unreachable or answers oddly.
async function fetchGithubRelease(fetchImpl = globalThis.fetch, report = () => {}) {
  try {
    const response = await fetchImpl(RELEASES_API, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Guilded-Companion" },
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) { report(`GitHub answered ${response.status}`); return null; }
    const body = await response.json();
    if (body?.draft || body?.prerelease || !parseVersion(body?.tag_name)) { report("GitHub's latest release is not a stable version"); return null; }
    const url = typeof body.html_url === "string" && body.html_url.startsWith("https://github.com/") ? body.html_url : RELEASES_PAGE;
    const version = parseVersion(body.tag_name).join(".");
    const installer = installerFrom(body.assets, version);
    return { version, url, ...(installer ? { installer } : {}) };
  } catch (error) {
    report(`GitHub could not be read: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

// The release's Windows installer, only with GitHub's SHA-256 digest and from this repository.
function installerFrom(assets, version) {
  if (!Array.isArray(assets)) return null;
  const name = `Guilded.Companion.Setup.${version}.exe`;
  const asset = assets.find((item) => item?.name === name);
  if (!asset || typeof asset.browser_download_url !== "string" || !asset.browser_download_url.startsWith(DOWNLOAD_PREFIX)) return null;
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(asset.digest ?? ""))?.[1];
  if (!sha256 || !Number.isInteger(asset.size) || asset.size <= 0 || asset.size > MAX_INSTALLER_BYTES) return null;
  return { name, url: asset.browser_download_url, size: asset.size, sha256 };
}

// Where the same installer bytes can be fetched: the website copy first, then the GitHub release asset.
// Both are checked against the one size and SHA-256 the update came with.
function installerSources(installer) {
  const version = INSTALLER_NAME.exec(String(installer?.name ?? ""))?.[1];
  const known = [installer?.url].filter((url) => typeof url === "string" && (url.startsWith(SITE_DOWNLOADS) || url.startsWith(DOWNLOAD_PREFIX)));
  if (!version) return known;
  return [...new Set([`${SITE_DOWNLOADS}${installer.name}`, ...known, `${DOWNLOAD_PREFIX}v${version}/${installer.name}`])];
}

// Downloads the installer to `target`, refusing a wrong size or checksum (the file is then removed).
// A source that fails (unreachable, wrong bytes) hands over to the next one; the last error is reported.
// Delta download (delta-update.cjs, off until DELTA_DOWNLOADS is true): with `previous` (the kept installer of the running
// version) only the parts that changed are fetched from the website and checked against the same size and SHA-256; any
// problem falls back to the full download below. `delta` overrides the switch (tests); `report` hears why a delta was not used.
async function downloadInstaller(installer, target, { fetchImpl = globalThis.fetch, fs = require("node:fs"), onProgress = () => {}, previous = null, delta = undefined, report = () => {} } = {}) {
  const sources = installerSources(installer);
  if (!sources.length || !/^[0-9a-f]{64}$/.test(String(installer?.sha256 ?? ""))) throw new Error("This update has no checked installer.");
  const deltaUpdate = require("./delta-update.cjs");
  if (previous && (delta ?? deltaUpdate.DELTA_DOWNLOADS) && sources[0].startsWith(SITE_DOWNLOADS)) {
    try {
      const result = await deltaUpdate.deltaDownload({ installer, previous, url: sources[0], listUrl: `${SITE_DOWNLOADS}${deltaUpdate.listName(installer.name)}`, target, fetchImpl, fs, onProgress });
      report(`delta download: ${Math.round(result.downloaded / 1e6)} of ${Math.round(result.size / 1e6)} MB fetched`);
      return target;
    } catch (error) { report(`delta download not used (${error instanceof Error ? error.message : error}); downloading the whole installer`); }
  }
  let failure = null;
  for (const url of sources) {
    try {
      return await downloadFrom(url, installer, target, { fetchImpl, fs, onProgress });
    } catch (error) { failure = error; }
  }
  throw failure;
}

async function downloadFrom(url, installer, target, { fetchImpl, fs, onProgress }) {
  const { createHash } = require("node:crypto");
  const response = await fetchImpl(url, { headers: { "user-agent": "Guilded-Companion" }, signal: AbortSignal.timeout(15 * 60_000) });
  if (!response.ok || !response.body) throw new Error(`The download failed (${response.status}).`);
  // The website names the bytes it serves (x-sha256): a different file is not worth downloading.
  const served = response.headers?.get?.("x-sha256");
  if (served && served !== installer.sha256) throw new Error("The download did not match the release checksum.");
  // releases.json may leave the size out; the server's length is then the bound, still capped.
  const declared = Number(response.headers?.get?.("content-length") ?? 0);
  const size = installer.size ?? (Number.isInteger(declared) && declared > 0 && declared <= MAX_INSTALLER_BYTES ? declared : null);
  if (!size) throw new Error("The download has no known size.");
  const hash = createHash("sha256");
  const partial = `${target}.part`;
  const file = await fs.promises.open(partial, "w");
  let received = 0;
  try {
    for await (const chunk of response.body) {
      received += chunk.length;
      if (received > size) throw new Error("The download is larger than the release says.");
      hash.update(chunk);
      await file.write(chunk);
      onProgress(received / size);
    }
    await file.close();
    if (received !== size) throw new Error("The download was incomplete.");
    if (hash.digest("hex") !== installer.sha256) throw new Error("The download did not match the release checksum.");
    fs.renameSync(partial, target);
    return target;
  } catch (error) {
    await file.close().catch(() => {});
    fs.rmSync(partial, { force: true });
    throw error;
  }
}

// spawn errors are asynchronous (ENOENT/EACCES); a surrounding try/catch alone
// cannot catch them. Only quit the app after Windows accepts the installer.
function launchInstaller(target, spawn = require("node:child_process").spawn, args = ["/S", "--updated", "--force-run"]) {
  return new Promise((resolve, reject) => {
    const child = spawn(target, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("spawn", () => { child.unref(); resolve(); });
  });
}

// The Microsoft Store (MSIX) package updates itself through the Store and must never replace itself.
function isStoreInstall({ windowsStore, execPath } = {}) {
  return windowsStore === true || /[\\/]WindowsApps[\\/]/i.test(String(execPath ?? ""));
}

// Whether the companion may fetch and install updates without being asked. Only the packaged
// direct-download (NSIS) build on Windows, and only while the member has not turned it off.
function decideAutoUpdate({ store, packaged, platform = "win32", enabled, current, latest, pending, deviceKey = null }) {
  if (store) return { action: "skip", reason: "store" };
  if (!packaged || platform !== "win32") return { action: "skip", reason: "unpackaged" };
  if (enabled === false) return { action: "skip", reason: "disabled" };
  const update = pickUpdate(current, latest);
  if (!update) return { action: "none" };
  if (!update.installer) return { action: "skip", reason: "no-checked-installer" };
  // Staged rollout: an install outside the released percent waits (a download already staged is not touched).
  if (!(pending?.version === update.version && pending?.sha256 === update.installer.sha256) && !inRollout(deviceKey, update.rolloutPercent)) return { action: "skip", reason: "rollout", update };
  if (pending?.version === update.version && pending?.sha256 === update.installer.sha256) return { action: "staged", update };
  return { action: "download", update };
}

// One line for startup.log: what the update decision was (never a path or a secret).
function describeDecision(decision) {
  if (!decision) return "unknown";
  if (decision.action === "skip") return decision.reason === "rollout" ? `skipped (staged rollout: not this install's turn yet, ${rolloutPercent(decision.update?.rolloutPercent)}% released)` : `skipped (${decision.reason})`;
  if (decision.action === "none") return "up to date";
  if (decision.action === "staged") return `${decision.update.version} is already downloaded`;
  if (decision.action === "download") return `download ${decision.update.version}`;
  return String(decision.action);
}

// SHA-256 of a file, read in chunks so a 120 MB installer is never held in memory (also works at quit).
function hashFileSync(file, fs = require("node:fs")) {
  const { createHash } = require("node:crypto");
  const hash = createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(1024 * 1024);
    for (let read; (read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0;) hash.update(buffer.subarray(0, read));
  } finally { fs.closeSync(fd); }
  return hash.digest("hex");
}

// What to do with an installer downloaded earlier: "none" (nothing staged), "clear" (stale, damaged, tampered
// with or tried too often: forget it) or "install" (still newer than this build and matching its checksum).
// `hash` (optional) replaces the synchronous checksum so a caller can check the file without blocking.
// `requireSigned`: signatures are required, so an installer whose release was not signed when it was downloaded is dropped
// (pending.signed is written by stageUpdate); it is fetched again from the signed feed.
function inspectPending({ pending, current, directory, fs = require("node:fs"), path = require("node:path"), hash = (file) => hashFileSync(file, fs), requireSigned = false }) {
  if (!pending) return { action: "none" };
  const shape = typeof pending.version === "string" && typeof pending.file === "string" && /^[0-9a-f]{64}$/.test(String(pending.sha256));
  if (!shape) return { action: "clear", reason: "invalid" };
  if (!isNewer(pending.version, current)) return { action: "clear", reason: "installed" };
  const file = path.resolve(pending.file);
  if (path.dirname(file) !== path.resolve(directory) || !STAGED_NAME.test(path.basename(file))) return { action: "clear", reason: "location" };
  if ((pending.attempts ?? 0) >= MAX_INSTALL_ATTEMPTS) return { action: "clear", reason: "attempts" };
  if (requireSigned && pending.signed !== true) return { action: "clear", reason: "unsigned" };
  try {
    if (hash(file) !== pending.sha256) return { action: "clear", reason: "checksum" };
  } catch { return { action: "clear", reason: "missing" }; }
  return { action: "install", file, version: parseVersion(pending.version).join(".") };
}

// Used while the app is exiting: start the silent installer and return at once. It does not restart
// the companion (the member just quit it); the new version runs the next time it is opened.
function launchInstallerOnExit(target, spawn = require("node:child_process").spawn) {
  try {
    spawn(target, ["/S", "--updated"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    return true;
  } catch { return false; }
}

// The Microsoft Store listing itself (not the Store's general Downloads page): one click from the
// companion lands on Guilded Companion, where the Store shows Update when one is waiting.
const STORE_LISTING = "ms-windows-store://pdp/?ProductId=9N680XX3QFL9";

/**
 * The version panel (9.0.x, owner request 7 November): what is installed, what is out, and the one
 * thing to do. Pure, so every state is tested without Electron.
 * @param {{ current: string, latest?: { version: string } | null, pending?: { version: string } | null,
 *   pendingReady?: boolean, store?: boolean, storeUpdate?: { version?: string } | null,
 *   checkedAt?: string | null, checkFailed?: boolean, autoUpdate?: boolean, installing?: boolean }} input
 * @returns {{ installed: string, latest: string | null, status: string, action: string | null }}
 *   status: installing | update-ready | update-available | up-to-date | unknown |
 *           store-update | store-up-to-date | store-unknown
 *   action: install-now | update-now | check | open-store | null
 */
function versionStatus({ current, latest = null, pending = null, pendingReady = false, store = false, storeUpdate = null, checkedAt = null, checkFailed = false, autoUpdate = true, installing = false }) {
  const latestVersion = latest && parseVersion(latest.version) ? parseVersion(latest.version).join(".") : null;
  const base = { installed: String(current), latest: latestVersion, checkedAt: checkedAt || null, autoUpdate: autoUpdate !== false };
  if (store) {
    if (storeUpdate || (latestVersion && isNewer(latestVersion, current))) return { ...base, status: "store-update", action: "open-store" };
    if (latestVersion) return { ...base, status: "store-up-to-date", action: "open-store" };
    return { ...base, status: "store-unknown", action: "open-store" };
  }
  if (installing) return { ...base, status: "installing", action: null };
  // Downloaded and checked already: it installs at the next quit or start, or now with one click.
  if (pendingReady && pending && isNewer(pending.version, current)) return { ...base, latest: latestVersion || parseVersion(pending.version).join("."), status: "update-ready", action: "install-now" };
  if (latestVersion && isNewer(latestVersion, current)) return { ...base, status: "update-available", action: "update-now" };
  if (latestVersion) return { ...base, status: "up-to-date", action: null };
  return { ...base, status: "unknown", action: "check", ...(checkFailed ? { checkFailed: true } : {}) };
}

// Staged rollout (9.4 T2). releases.json's companion entry may carry `rolloutPercent` (0 to 100); a missing, non-numeric or
// out-of-range value means 100 (everyone), so an old feed behaves as before. A companion updates only when a stable hash of its
// device key (the zero-setup device secret; the install's own random id when it has none) modulo 100 is below the percent.
// The same install always lands in the same bucket, so raising the percent only ever adds installs. Nothing about the
// decision is sent anywhere. An update the member asks for with "Update now" is never held back.
function rolloutPercent(value) {
  if (value === undefined || value === null || value === "") return 100;
  const number = typeof value === "number" ? value : /^\s*\d{1,3}(\.\d+)?\s*$/.test(String(value)) ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : 100;
}
/** 0 to 99: the same for the same device key, spread evenly across keys. The key itself is never kept or sent. */
function rolloutBucket(deviceKey) {
  const { createHash } = require("node:crypto");
  return createHash("sha256").update(`guilded-rollout:${String(deviceKey ?? "")}`).digest().readUInt32BE(0) % 100;
}
/** True when this install may take the update now. `percent` from rolloutPercent(); no key means no bucket, so it waits unless the rollout is 100. */
function inRollout(deviceKey, percent) {
  const limit = rolloutPercent(percent);
  if (limit >= 100) return true;
  if (limit <= 0 || !deviceKey) return false;
  return rolloutBucket(deviceKey) < limit;
}

// What the window says about an update that is not going smoothly (9.4 T2), or null. Pure.
//   trouble: { retryAt } a download, checksum or install step failed and the next try is at retryAt (an ISO time);
//   rolledBack: { failed, back } after the rollback of a version that failed to run (update-rollback.cjs);
//   failure: the install backoff record ({ version, nextAt }) of idle-update.cjs;
//   pendingReady + wowRunning: a checked installer waits for WoW to close.
function updateNotice({ rolledBack = null, trouble = null, failure = null, pendingReady = false, wowRunning = false, version = null, now = Date.now() } = {}) {
  const at = (iso) => { const time = Date.parse(iso ?? ""); return Number.isFinite(time) ? new Date(time).toISOString() : null; };
  if (rolledBack?.failed && rolledBack?.back) return { kind: "rolled-back", failed: rolledBack.failed, back: rolledBack.back };
  const troubleAt = at(trouble?.retryAt);
  if (trouble && troubleAt) return { kind: "failed", retryAt: troubleAt };
  const next = Date.parse(failure?.nextAt ?? "");
  if (failure && (!version || failure.version === version) && Number.isFinite(next) && now < next) return { kind: "failed", retryAt: new Date(next).toISOString() };
  if (pendingReady && wowRunning) return { kind: "ready" };
  return null;
}

module.exports = { signatureRequired, rolloutPercent, rolloutBucket, inRollout, updateNotice, versionStatus, STORE_LISTING, parseVersion, isNewer, pickUpdate, fetchLatestRelease, fetchGithubRelease, fetchSiteReleases, siteRelease, installerSources, SITE, SITE_RELEASES, SITE_DOWNLOADS, installerFrom, downloadInstaller, launchInstaller, isStoreInstall, decideAutoUpdate, hashFileSync, inspectPending, launchInstallerOnExit, describeDecision, RELEASES_PAGE, DIRECT_DOWNLOAD_URL, CHECK_INTERVAL_MS };
