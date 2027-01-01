#!/usr/bin/env node
// Sends a finished store bundle to Google Play's test tracks: Trash Pull's closed test, and the Guilded app's internal test
// (docs/plans/TRASH_PULL_PLAY_UPLOAD.md). Run by the workflow trash-pull-play-upload.yml, which only a person or a session
// starts by hand; nothing runs it on its own. Every command takes --app trash-pull (the default) or --app guilded.
//
//   node scripts/play-upload.mjs find --code 30                        (which store build made version code 30)
//   node scripts/play-upload.mjs send --code 30 --version 1.3.3 --file trash-pull.aab --mode check|draft|testers
//   node scripts/play-upload.mjs status --code 30                      (what Google says about that version now; only reads)
//
//   check    uploads the bundle to a throwaway edit, asks Google to validate it, then deletes the edit. Nothing changes on Play.
//   draft    leaves a draft release in the closed test. Testers get nothing until someone sends it from Play Console.
//   testers  sends the release to the closed testers, after Google's review. Trash Pull only.
//
// For Guilded, `draft` is a way to get the big file to Google: the bundle is then in Play Console's library, and a person or a
// session adds it to the public release there ("Add from library"), on Kevin's yes to that version.
//
// There is no production mode, and the Google account it signs in as has no right to release to production.
// Sign-in: GitHub's own token for this workflow run is exchanged for a one-hour Google token (workload identity federation), so
// there is no key to store. Tokens are masked and never printed.
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, appendFileSync } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MODES = ["check", "draft", "testers"];
/** The apps this can send. `track` is the only track each one ever touches, and none is production. */
export const APPS = {
  "trash-pull": {
    name: "Trash Pull", folder: "mobile/store/trash-pull", place: "the closed test", modes: MODES, language: "en-US",
    buildWorkflow: "game-store-build.yml", artifact: /^trash-pull-(\d+\.\d+\.\d+)-(\d+)$/,
  },
  guilded: {
    name: "Guilded", folder: "mobile/store/guilded", place: "the internal test", modes: ["check", "draft"], language: "en-CA",
    buildWorkflow: "mobile-store-build.yml", artifact: /^guilded-(\d+\.\d+\.\d+)-(\d+)-production$/,
  },
};
export const NOTES_LIMIT = 500;
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const CHUNK = 8 * 1024 * 1024; // Google wants a multiple of 256 KB
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

/** Google's words for where a release stands, in ours. */
const REVIEW_STATES = {
  DRAFT: "is a draft in Play Console; nobody has sent it",
  NOT_SENT_FOR_REVIEW: "waits in Play Console for someone to send it for review",
  QUEUED: "waits its turn: Google finishes the review before it first",
  IN_REVIEW: "is in Google's review",
  APPROVED_NOT_PUBLISHED: "is approved, and waits for someone to publish it in Play Console",
  NOT_APPROVED: "was rejected by Google's review: Play Console says why",
  PUBLISHED: "is approved and out to the testers",
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The app somebody asked for, or a refusal that names the ones there are. */
export function appNamed(key) {
  if (!Object.hasOwn(APPS, key)) throw new Error(`--app must be ${Object.keys(APPS).join(" or ")}.`);
  return APPS[key];
}

/** The "What's new" texts of a release file, one per language: [{ language, text }]. `required` is the store page's own language. */
export function testerNotes(markdown, required = "en-US") {
  const section = /^## What's new(?: for closed testing)?(?=[ (\n])[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown.replace(/\r\n/g, "\n"))?.[1];
  if (!section) throw new Error("The release file has no \"What's new\" section.");
  const notes = [];
  for (const match of section.matchAll(/^### ([^\n]+)\n+```[^\n]*\n([\s\S]*?)\n```/gm)) {
    for (const language of match[1].split(",").map((part) => part.trim())) {
      if (!/^[a-z]{2,3}(-[A-Z0-9]{2,3})?$/.test(language)) throw new Error(`"${language}" is not a Play language code.`);
      if (notes.some((note) => note.language === language)) throw new Error(`${language} has two texts.`);
      const text = match[2].trim();
      if (!text) throw new Error(`The ${language} text is empty.`);
      if (text.length > NOTES_LIMIT) throw new Error(`The ${language} text has ${text.length} characters; Play allows ${NOTES_LIMIT}.`);
      notes.push({ language, text });
    }
  }
  if (!notes.some((note) => note.language === required)) throw new Error(`The release text has no ${required} version.`);
  return notes;
}

/** The track's releases once this one is added. Throws instead of dropping a release somebody else is working on. */
export function nextReleases(current, { code, name, notes, mode }) {
  const codes = (release) => (release.versionCodes ?? []).map(Number);
  const mine = (release) => codes(release).length === 1 && codes(release)[0] === code;
  for (const release of current) {
    if (mine(release) && release.status !== "draft") throw new Error(`Version code ${code} is already released on this track (${release.status}).`);
    if (mine(release)) continue;
    if (release.status === "draft") throw new Error(`Play Console holds another draft on this track (${release.name || codes(release).join(", ") || "an empty one"}). Finish or discard it there first.`);
    if (release.status === "inProgress" || release.status === "halted") throw new Error(`A staged release (${release.name ?? codes(release).join(", ")}) is ${release.status} on this track. Finish it in Play Console first.`);
    const newer = codes(release).find((other) => other >= code);
    if (newer) throw new Error(`The track already has version code ${newer}, which is not below ${code}.`);
  }
  const release = { name, versionCodes: [String(code)], releaseNotes: notes, status: mode === "testers" ? "completed" : "draft" };
  return mode === "testers" ? [release] : [release, ...current.filter((other) => !mine(other))];
}

async function answer(response) {
  const text = await response.text().catch(() => "");
  try { return { text, json: JSON.parse(text) }; } catch { return { text, json: null }; }
}

function refusal(action, status, { text, json }) {
  const error = json?.error;
  const message = (typeof error === "object" ? error?.message : json?.error_description ?? error) ?? text.slice(0, 300);
  const reasons = JSON.stringify(error?.details ?? "");
  if (/CHANGES_ALREADY_IN_REVIEW/.test(`${reasons} ${message}`)) {
    return new Error("Google is still reviewing an earlier change of this app. Nothing was sent; try again when that review ends.");
  }
  const hint = status === 401 || status === 403 ? " Check the one-time setup in docs/plans/TRASH_PULL_PLAY_UPLOAD.md; a new permission can take a day or two to work." : "";
  return new Error(`Google refused to ${action} (${status}): ${message}${hint}`);
}

/** A client for one app. Reads and repeatable writes are tried again after a server error; the commit never is. */
export function playClient({ token, packageName, fetcher = fetch, pause = wait, api = "https://androidpublisher.googleapis.com" }) {
  const app = `${api}/androidpublisher/v3/applications/${packageName}`;
  const headers = { authorization: `Bearer ${token}` };

  async function call(action, url, { method = "GET", body, retry = true } = {}) {
    for (let attempt = 1; ; attempt += 1) {
      let response = null;
      try {
        response = await fetcher(url, {
          method,
          headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(120_000),
        });
      } catch (error) {
        if (!retry || attempt >= 5) throw new Error(`Google did not answer (${action}): ${error.message}`, { cause: error });
      }
      if (response?.ok) return (await answer(response)).json ?? {};
      if (response && !(retry && RETRY_STATUS.has(response.status) && attempt < 5)) throw refusal(action, response.status, await answer(response));
      await pause(1000 * 2 ** (attempt - 1));
    }
  }

  /** Google's resumable upload: after a cut or a server error, asks how much arrived and carries on from there. */
  async function upload(editId, file, size) {
    const start = await fetcher(`${api}/upload/androidpublisher/v3/applications/${packageName}/edits/${editId}/bundles?uploadType=resumable`, {
      method: "POST",
      headers: { ...headers, "x-upload-content-type": "application/octet-stream", "x-upload-content-length": String(size), "content-length": "0" },
      signal: AbortSignal.timeout(120_000),
    });
    if (!start.ok) throw refusal("start the upload", start.status, await answer(start));
    const session = start.headers.get("location");
    if (!session) throw new Error("Google started the upload without an address to send it to.");
    const handle = await open(file, "r");
    try {
      let offset = 0;
      let failures = 0;
      let asking = false;
      for (;;) {
        let response = null;
        try {
          if (asking) {
            response = await fetcher(session, { method: "PUT", headers: { ...headers, "content-length": "0", "content-range": `bytes */${size}` }, signal: AbortSignal.timeout(120_000) });
          } else {
            const chunk = Buffer.alloc(Math.min(CHUNK, size - offset));
            await handle.read(chunk, 0, chunk.length, offset);
            response = await fetcher(session, {
              method: "PUT",
              headers: { ...headers, "content-type": "application/octet-stream", "content-length": String(chunk.length), "content-range": `bytes ${offset}-${offset + chunk.length - 1}/${size}` },
              body: chunk,
              signal: AbortSignal.timeout(300_000),
            });
          }
        } catch (error) {
          if (failures >= 5) throw new Error(`The upload to Google kept breaking off: ${error.message}`, { cause: error });
        }
        if (response?.ok) return (await answer(response)).json ?? {};
        if (response?.status === 308) {
          await response.body?.cancel();
          const next = Number(/-(\d+)$/.exec(response.headers.get("range") ?? "")?.[1] ?? -1) + 1;
          if (next > offset) failures = 0;
          else if ((failures += 1) > 5) throw new Error("The upload to Google stopped moving forward.");
          offset = next;
          asking = false;
          continue;
        }
        if (response && !RETRY_STATUS.has(response.status)) throw refusal("take the bundle", response.status, await answer(response));
        failures += 1;
        if (failures > 5) throw new Error(`The upload to Google kept failing (${response?.status}).`);
        asking = true;
        await pause(1000 * 2 ** (failures - 1));
      }
    } finally {
      await handle.close();
    }
  }

  return {
    openEdit: async () => (await call("open an edit", `${app}/edits`, { method: "POST", body: {} })).id,
    bundles: async (editId) => (await call("list the bundles", `${app}/edits/${editId}/bundles`)).bundles ?? [],
    track: async (editId, track) => (await call("read the test track", `${app}/edits/${editId}/tracks/${track}`)).releases ?? [],
    setTrack: (editId, track, releases) => call("write the release", `${app}/edits/${editId}/tracks/${track}`, { method: "PUT", body: { track, releases } }),
    validate: (editId) => call("validate the release", `${app}/edits/${editId}:validate`, { method: "POST" }),
    // ERROR_IF_IN_REVIEW: Google's default would cancel a review that is under way.
    commit: (editId) => call("send the release", `${app}/edits/${editId}:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW`, { method: "POST", retry: false }),
    discard: (editId) => call("discard the edit", `${app}/edits/${editId}`, { method: "DELETE" }),
    // Read only, and no edit is opened: where each release of the track stands in Google's review.
    releases: async (track) => (await call("read the review", `${app}/tracks/${track}/releases`)).releases ?? [],
    upload,
  };
}

/** What Google says about one version on the track: { state, text }. One read; it changes nothing on Google Play. */
export async function reviewStatus({ client, track, code, app = APPS["trash-pull"] }) {
  const releases = await client.releases(track);
  const codes = (release) => (release.activeArtifacts ?? []).map((artifact) => Number(artifact.versionCode));
  const mine = releases.find((release) => codes(release).includes(code));
  if (!mine) {
    const others = releases.map((release) => release.releaseName || codes(release).join(", ")).filter(Boolean).join("; ");
    return { state: "NOT_FOUND", text: `Google lists no version code ${code} in ${app.place}. It lists: ${others || "nothing"}.` };
  }
  const state = String(mine.releaseLifecycleState ?? "").replace(/^RELEASE_LIFECYCLE_STATE_/, "") || "UNSPECIFIED";
  return { state, text: `${app.name} ${mine.releaseName || code} ${REVIEW_STATES[state] ?? "is in a state this script doesn't know"} (${state}).` };
}

/** Everything between a signed bundle and the app's test track. Only `draft` and `testers` ever reach the commit. */
export async function sendToPlay({ client, track, code, version, file, size, sha256, notes, mode, app = APPS["trash-pull"], log = console.log }) {
  if (!app.modes.includes(mode)) throw new Error(`Unknown mode "${mode}" for ${app.name}. Use ${app.modes.join(", ")}.`);
  const editId = await client.openEdit();
  let committing = false;
  try {
    const current = await client.track(editId, track);
    if (mode === "check" && current.some((release) => release.status !== "draft" && (release.versionCodes ?? []).map(Number).includes(code))) {
      await client.discard(editId);
      return `The sign-in to Google Play works. Version code ${code} is already in ${app.place}, so there was nothing to upload.`;
    }
    // Refuse before the long upload when the track cannot take this version.
    const releases = nextReleases(current, { code, name: `${code} (${version})`, notes, mode });
    const known = (await client.bundles(editId)).find((bundle) => Number(bundle.versionCode) === code);
    if (known && known.sha256 !== sha256) throw new Error(`Play already has another bundle with version code ${code}. Build again: every build gets a new code.`);
    if (known) log(`Play already has this exact bundle (version code ${code}), so it is not uploaded again.`);
    else {
      log(`Uploading ${Math.round(size / 1e6)} MB to Google Play...`);
      const uploaded = await client.upload(editId, file, size);
      if (Number(uploaded.versionCode) !== code) throw new Error(`The bundle is version code ${uploaded.versionCode}, not ${code}.`);
      if (uploaded.sha256 && uploaded.sha256 !== sha256) throw new Error("Google received a different file than the one that was built.");
    }
    await client.setTrack(editId, track, releases);
    await client.validate(editId);
    if (mode === "check") {
      await client.discard(editId);
      return "Google accepted the bundle and the notes. The edit was deleted: nothing changed on Google Play.";
    }
    committing = true;
    await client.commit(editId);
    return mode === "testers"
      ? `${app.name} ${version} (${code}) went to Google for ${app.place}. Testers get it once Google's review is done.`
      : `${app.name} ${version} (${code}) is a draft in ${app.place}. Nobody gets it until it is sent from Play Console.`;
  } catch (error) {
    if (committing && /did not answer|\(5\d\d\)/.test(error.message)) {
      throw new Error(`${error.message} The release may have gone through: look at ${app.place} in Play Console before trying again.`, { cause: error });
    }
    await client.discard(editId).catch(() => {});
    throw error;
  }
}

/** The finished store build on main that made this version code: { runId, artifact, version }. */
export async function findBuild({ repository, code, token, app = APPS["trash-pull"], fetcher = fetch, api = "https://api.github.com" }) {
  const get = async (route) => {
    const response = await fetcher(`${api}/repos/${repository}/${route}`, { headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${route}.`);
    return response.json();
  };
  const { workflow_runs: runs } = await get(`actions/workflows/${app.buildWorkflow}/runs?branch=main&event=workflow_dispatch&status=success&per_page=50`);
  for (const run of runs) {
    const { artifacts } = await get(`actions/runs/${run.id}/artifacts?per_page=100`);
    for (const artifact of artifacts) {
      const match = app.artifact.exec(artifact.name);
      if (!match || Number(match[2]) !== code) continue;
      if (artifact.expired) throw new Error(`The build of version code ${code} has expired (GitHub keeps it 30 days). Run the store build again.`);
      return { runId: run.id, artifact: artifact.name, version: match[1] };
    }
  }
  throw new Error(`No finished ${app.name} store build on main has version code ${code}.`);
}

/**
 * A one-hour Google token for the upload account, from this workflow run's GitHub identity.
 * @param {{ config: Record<string, string>, requestUrl: string | undefined, requestToken: string | undefined, fetcher?: typeof fetch, mask?: (value: string) => unknown }} options
 */
export async function googleToken({ config, requestUrl, requestToken, fetcher = fetch, mask = () => {} }) {
  if (!requestUrl || !requestToken) throw new Error("GitHub gave this job no identity token: it needs `id-token: write` and only works inside the workflow.");
  const provider = `//iam.googleapis.com/projects/${config.projectNumber}/locations/global/workloadIdentityPools/${config.pool}/providers/${config.provider}`;
  const step = async (action, url, init) => {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(60_000) });
    const body = await answer(response);
    if (!response.ok) throw refusal(action, response.status, body);
    return body.json ?? {};
  };
  const url = new URL(requestUrl);
  url.searchParams.set("audience", `https:${provider}`);
  const { value: identity } = await step("read GitHub's identity token", url.href, { headers: { authorization: `Bearer ${requestToken}` } });
  mask(identity);
  const { access_token: federated } = await step("accept this workflow", "https://sts.googleapis.com/v1/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grantType: "urn:ietf:params:oauth:grant-type:token-exchange", audience: provider, scope: "https://www.googleapis.com/auth/cloud-platform",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token", subjectTokenType: "urn:ietf:params:oauth:token-type:jwt", subjectToken: identity,
    }),
  });
  mask(federated);
  const { accessToken } = await step("sign in the upload account", `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${config.serviceAccount}:generateAccessToken`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${federated}` },
    body: JSON.stringify({ scope: [SCOPE], lifetime: "3600s" }),
  });
  if (!accessToken) throw new Error("Google signed the upload account in without a token.");
  mask(accessToken);
  return accessToken;
}

async function fileSha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function main(args) {
  const flag = (name) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] ?? "" : "";
  };
  if (!/^[1-9]\d{0,8}$/.test(flag("code"))) throw new Error("--code must be the build's version code, a whole number.");
  const code = Number(flag("code"));
  const app = appNamed(flag("app") || "trash-pull");
  const releaseNotes = (version) => testerNotes(readFileSync(`${app.folder}/release-${version}.md`, "utf8"), app.language);
  if (args[0] === "find") {
    const build = await findBuild({ repository: process.env.GITHUB_REPOSITORY, code, token: process.env.GH_TOKEN, app });
    // The release's words are checked now, before anything is downloaded.
    releaseNotes(build.version);
    console.log(`Version code ${code} is ${app.name} ${build.version}, from store build run ${build.runId}.`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${build.runId}\nartifact=${build.artifact}\nversion=${build.version}\n`);
    return;
  }
  const signIn = async () => {
    const config = JSON.parse(readFileSync(`${app.folder}/play-upload.json`, "utf8"));
    const token = await googleToken({
      config, requestUrl: process.env.ACTIONS_ID_TOKEN_REQUEST_URL, requestToken: process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      mask: (value) => { if (value) console.log(`::add-mask::${value}`); },
    });
    return { config, client: playClient({ token, packageName: config.package }) };
  };
  if (args[0] === "status") {
    const { config, client } = await signIn();
    const { text } = await reviewStatus({ client, track: config.track, code, app });
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${text}\n`);
    return;
  }
  if (args[0] !== "send") throw new Error("Use find, send or status.");
  const [version, file, mode] = [flag("version"), flag("file"), flag("mode")];
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("--version must look like 1.3.3.");
  if (!app.modes.includes(mode)) throw new Error(`--mode must be ${app.modes.join(", ")} for ${app.name}.`);
  const notes = releaseNotes(version);
  const handle = await open(file, "r");
  const { size } = await handle.stat();
  await handle.close();
  const sha256 = await fileSha256(file);
  const { config, client } = await signIn();
  const result = await sendToPlay({ client, track: config.track, code, version, file, size, sha256, notes, mode, app });
  console.log(result);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const words = notes.map((note) => `**${note.language}**\n\n${note.text}\n`).join("\n");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${result}\n\n- Bundle SHA-256: \`${sha256}\`\n\n### What's new\n\n${words}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`::error::${error.message.replace(/\s*\n\s*/g, " ")}`);
    process.exitCode = 1;
  });
}
