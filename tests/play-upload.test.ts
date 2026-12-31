import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { APPS, appNamed, findBuild, googleToken, nextReleases, playClient, reviewStatus, sendToPlay, testerNotes } from "../scripts/play-upload.mjs";

const CONFIG_FILE = `${APPS["trash-pull"].folder}/play-upload.json`;
// Nothing here reaches Google: a small server on this machine plays its part, uploads that break off included.
const notes = [{ language: "en-US", text: "New look" }, { language: "fr-CA", text: "Nouveau look" }];
const live = { name: "26 (1.3.0)", versionCodes: ["26"], status: "completed" };
const folder = mkdtempSync(path.join(tmpdir(), "play-upload-"));
const file = path.join(folder, "trash-pull.aab");
const bytes = randomBytes(17 * 1024 * 1024 + 5); // three pieces of 8 MB
const sha256 = createHash("sha256").update(bytes).digest("hex");
beforeAll(() => writeFileSync(file, bytes));

interface Play {
  releases?: object[]; bundles?: { versionCode: number; sha256: string }[]; code?: number; commit?: { status: number; body: object };
  summaries?: object[]; breaks?: number[]; validate?: { status: number; body: object };
}
let server: Server | null = null;
afterEach(() => { server?.closeAllConnections(); server?.close(); server = null; });

async function fakePlay(play: Play = {}) {
  const seen: string[] = [];
  let received = Buffer.alloc(0);
  let written: { track?: string; releases?: Record<string, unknown>[] } = {};
  let pieces = 0;
  const read = async (request: IncomingMessage) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    return Buffer.concat(parts);
  };
  const app = "/androidpublisher/v3/applications/top.kcaron.trashpull";
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const body = await read(request);
    const url = request.url ?? "";
    const send = (status: number, value?: object, headers: Record<string, string> = {}) => {
      response.writeHead(status, { "content-type": "application/json", ...headers });
      response.end(value === undefined ? "" : JSON.stringify(value));
    };
    if (request.headers.authorization !== "Bearer test-token") return send(401, { error: { message: "no token" } });
    if (url === "/session") {
      const range = String(request.headers["content-range"]);
      const held = () => send(308, undefined, received.length ? { range: `bytes=0-${received.length - 1}` } : {});
      if (range.startsWith("bytes */")) { seen.push("ask"); return received.length === bytes.length ? send(200, { versionCode: play.code ?? 30, sha256 }) : held(); }
      pieces += 1;
      const from = Number(/^bytes (\d+)-/.exec(range)?.[1]);
      expect(from).toBe(received.length);
      if (play.breaks?.includes(pieces)) { received = Buffer.concat([received, body.subarray(0, 1024 * 1024)]); return send(503, { error: { message: "busy" } }); }
      received = Buffer.concat([received, body]);
      return received.length === bytes.length ? send(200, { versionCode: play.code ?? 30, sha256: createHash("sha256").update(received).digest("hex") }) : held();
    }
    seen.push(`${request.method} ${url.replace(app, "")}`);
    if (url.startsWith("/upload/")) return send(200, undefined, { location: `http://127.0.0.1:${(server!.address() as AddressInfo).port}/session` });
    if (url === `${app}/tracks/alpha/releases`) return send(200, play.summaries ? { releases: play.summaries } : {});
    if (url.endsWith("/edits")) return send(200, { id: "e1" });
    if (url.endsWith("/bundles")) return send(200, play.bundles ? { bundles: play.bundles } : {});
    if (url.endsWith("/tracks/alpha") && request.method === "GET") return send(200, { track: "alpha", releases: play.releases ?? [live] });
    if (url.endsWith("/tracks/alpha")) { written = JSON.parse(body.toString()) as typeof written; return send(200, written); }
    if (url.endsWith(":validate")) return send(play.validate?.status ?? 200, play.validate?.body ?? { id: "e1" });
    if (url.includes(":commit")) return send(play.commit?.status ?? 200, play.commit?.body ?? { id: "e1" });
    if (request.method === "DELETE") return send(204);
    return send(404, { error: { message: url } });
  };
  server = createServer((request, response) => { handle(request, response).catch((error: Error) => { response.writeHead(400); response.end(error.message); }); });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const client = playClient({ token: "test-token", packageName: "top.kcaron.trashpull", api: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, pause: async () => {} });
  const go = (mode: string) => sendToPlay({ client, track: "alpha", code: 30, version: "1.3.3", file, size: bytes.length, sha256, notes, mode, log: () => {} });
  const status = () => reviewStatus({ client, track: "alpha", code: 30 });
  return { go, status, seen, written: () => written, received: () => received };
}
const commits = (seen: string[]) => seen.filter((row) => row.includes(":commit"));

describe("Trash Pull to Google Play", () => {
  it("check uploads the whole bundle, validates it, then deletes the edit without a commit", async () => {
    const play = await fakePlay();
    expect(await play.go("check")).toContain("nothing changed on Google Play");
    expect(play.received().equals(bytes)).toBe(true);
    expect(commits(play.seen)).toEqual([]);
    expect(play.seen.at(-1)).toBe("DELETE /edits/e1");
  });

  it("check with a version testers already have only proves the sign-in works", async () => {
    const play = await fakePlay({ releases: [{ ...live, versionCodes: ["30"] }] });
    expect(await play.go("check")).toContain("sign-in to Google Play works");
    expect(play.seen).toEqual(["POST /edits", "GET /edits/e1/tracks/alpha", "DELETE /edits/e1"]);
  });

  it("status only reads where Google's review stands: one GET, no edit", async () => {
    const summary = (code: number, name: string, state: string) => ({ releaseName: name, track: "alpha", releaseLifecycleState: `RELEASE_LIFECYCLE_STATE_${state}`, activeArtifacts: [{ versionCode: code }] });
    const older = summary(29, "29 (1.3.2)", "PUBLISHED");
    const read = async (summaries?: object[]) => {
      server?.closeAllConnections(); server?.close();
      const play = await fakePlay(summaries ? { summaries } : {});
      const answer = await play.status();
      expect(play.seen).toEqual(["GET /tracks/alpha/releases"]);
      return answer;
    };
    expect(await read([older, summary(30, "30 (1.3.3)", "IN_REVIEW")])).toEqual({ state: "IN_REVIEW", text: "Trash Pull 30 (1.3.3) is in Google's review (IN_REVIEW)." });
    expect((await read([summary(30, "30 (1.3.3)", "PUBLISHED")])).text).toContain("out to the testers");
    expect((await read([summary(30, "30 (1.3.3)", "NOT_APPROVED"), older])).text).toContain("rejected");
    expect((await read([summary(30, "", "SOMETHING_NEW")])).text).toBe("Trash Pull 30 is in a state this script doesn't know (SOMETHING_NEW).");
    expect(await read([older])).toEqual({ state: "NOT_FOUND", text: "Google lists no version code 30 in the closed test. It lists: 29 (1.3.2)." });
    expect((await read()).state).toBe("NOT_FOUND");
    // "status" is no way to send: the sending code refuses it.
    server?.closeAllConnections(); server?.close();
    const play = await fakePlay();
    await expect(play.go("status")).rejects.toThrow("Unknown mode");
    expect(play.seen).toEqual([]);
  });

  it("testers sends one completed release to the closed test and never cancels a review", async () => {
    const play = await fakePlay();
    expect(await play.go("testers")).toContain("went to Google for the closed test");
    expect(play.written()).toEqual({ track: "alpha", releases: [{ name: "30 (1.3.3)", versionCodes: ["30"], releaseNotes: notes, status: "completed" }] });
    expect(commits(play.seen)).toEqual(["POST /edits/e1:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW"]);
    expect(play.seen.some((row) => row.includes("production"))).toBe(false);
  });

  it("draft keeps what testers have now", async () => {
    const play = await fakePlay();
    await play.go("draft");
    expect(play.written().releases?.map((release) => release["status"])).toEqual(["draft", "completed"]);
    expect(play.written().releases?.[1]).toEqual(live);
  });

  it("carries on after a broken upload, from the byte Google holds", async () => {
    const play = await fakePlay({ breaks: [1, 3] });
    await play.go("check");
    expect(play.seen.filter((row) => row === "ask")).toHaveLength(2);
    expect(play.received().equals(bytes)).toBe(true);
  });

  it("sends a waiting draft on without uploading it twice, but refuses a different bundle with that code", async () => {
    const draft = { name: "30 (1.3.3)", versionCodes: ["30"], status: "draft" };
    const same = await fakePlay({ releases: [draft, live], bundles: [{ versionCode: 30, sha256 }] });
    await same.go("testers");
    expect(same.seen.some((row) => row.includes("/upload/"))).toBe(false);
    expect(same.written().releases).toHaveLength(1);
    server?.closeAllConnections(); server?.close();
    const other = await fakePlay({ bundles: [{ versionCode: 30, sha256: "f".repeat(64) }] });
    await expect(other.go("testers")).rejects.toThrow("another bundle");
    expect(commits(other.seen)).toEqual([]);
  });

  it("stops and cleans up when the bundle, the notes or the review say no", async () => {
    const wrong = await fakePlay({ code: 29 });
    await expect(wrong.go("testers")).rejects.toThrow("version code 29, not 30");
    expect(commits(wrong.seen)).toEqual([]);
    expect(wrong.seen.at(-1)).toBe("DELETE /edits/e1");
    server?.closeAllConnections(); server?.close();
    const invalid = await fakePlay({ validate: { status: 403, body: { error: { message: "The caller does not have permission" } } } });
    await expect(invalid.go("testers")).rejects.toThrow(/validate the release \(403\).*one-time setup/);
    expect(commits(invalid.seen)).toEqual([]);
    server?.closeAllConnections(); server?.close();
    const review = await fakePlay({ commit: { status: 400, body: { error: { message: "Precondition check failed.", details: [{ reason: "CHANGES_ALREADY_IN_REVIEW" }] } } } });
    await expect(review.go("testers")).rejects.toThrow("still reviewing");
    expect(review.seen.at(-1)).toBe("DELETE /edits/e1");
  });

  it("never repeats a commit that got no clear answer", async () => {
    const play = await fakePlay({ commit: { status: 503, body: { error: { message: "busy" } } } });
    await expect(play.go("testers")).rejects.toThrow("may have gone through");
    expect(commits(play.seen)).toHaveLength(1);
  });

  it("never drops a release somebody else is working on", () => {
    const next = (current: object[], mode = "testers") => nextReleases(current as never, { code: 30, name: "30 (1.3.3)", notes, mode });
    expect(() => next([{ name: "29 (1.3.2)", versionCodes: ["29"], status: "draft" }, live])).toThrow("another draft");
    expect(() => next([{ status: "draft" }, live])).toThrow("(an empty one)");
    expect(() => next([{ name: "29 (1.3.2)", versionCodes: ["29"], status: "inProgress" }])).toThrow("staged release");
    expect(() => next([{ name: "31", versionCodes: ["31"], status: "completed" }])).toThrow("not below 30");
    expect(() => next([{ name: "30", versionCodes: ["30"], status: "completed" }], "draft")).toThrow("already released");
    expect(next([])).toHaveLength(1);
  });

  it("reads the testers' words from the release file, in each language, within Play's 500 characters", () => {
    const real = testerNotes(readFileSync("mobile/store/trash-pull/release-1.3.3.md", "utf8"));
    expect(real.map((note) => note.language)).toEqual(["en-US", "fr-FR", "fr-CA"]);
    expect(real[0]?.text).toMatch(/^Trash Pull 1\.3\.3: hits you can feel/);
    expect(real[1]?.text).toBe(real[2]?.text);
    const release = (text: string, language = "en-US") => `# X\n\n## What's new for closed testing\n\n### ${language}\n\n\`\`\`\n${text}\n\`\`\`\n\n## Later\n\n### de-DE\n\n\`\`\`\nno\n\`\`\`\n`;
    expect(testerNotes(release("Hello"))).toEqual([{ language: "en-US", text: "Hello" }]);
    expect(testerNotes(release("Hello").replaceAll("\n", "\r\n"))).toEqual([{ language: "en-US", text: "Hello" }]);
    expect(() => testerNotes(release("x".repeat(501)))).toThrow("501 characters");
    expect(() => testerNotes(release("Bonjour", "fr-CA"))).toThrow("no en-US");
    expect(() => testerNotes("# X")).toThrow("no \"What's new");
  });

  it("only takes a finished store build from main", async () => {
    const asked: string[] = [];
    const github = (artifact: object) => (async (url: string) => {
      asked.push(url);
      return Response.json(url.includes("/workflows/") ? { workflow_runs: [{ id: 7 }] } : { artifacts: [artifact] });
    }) as unknown as typeof fetch;
    const find = (artifact: object) => findBuild({ repository: "kevincaron28/Guilded", code: 30, token: "t", fetcher: github(artifact) });
    expect(await find({ name: "trash-pull-1.3.3-30", expired: false })).toEqual({ runId: 7, artifact: "trash-pull-1.3.3-30", version: "1.3.3" });
    expect(asked[0]).toContain("actions/workflows/game-store-build.yml/runs?branch=main&event=workflow_dispatch&status=success");
    await expect(find({ name: "trash-pull-1.3.3-30", expired: true })).rejects.toThrow("expired");
    await expect(find({ name: "trash-pull-1.3.3-300", expired: false })).rejects.toThrow("No finished");
  });

  it("signs in with GitHub's identity, for Play only, and masks every token", async () => {
    const config = JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as { projectNumber: string; serviceAccount: string; track: string; package: string };
    expect(config).toMatchObject({ track: "alpha", package: "top.kcaron.trashpull" });
    const masked: string[] = [];
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const google = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {} });
      return Response.json(url.includes("github.test") ? { value: "id-token" } : url.includes("sts") ? { access_token: "federated" } : { accessToken: "play" });
    }) as unknown as typeof fetch;
    expect(await googleToken({ config, requestUrl: "https://github.test/token?v=1", requestToken: "r", fetcher: google, mask: (value: string) => masked.push(value) })).toBe("play");
    const provider = `//iam.googleapis.com/projects/${config.projectNumber}/locations/global/workloadIdentityPools/github/providers/guilded-play-upload`;
    expect(new URL(calls[0]!.url).searchParams.get("audience")).toBe(`https:${provider}`);
    expect(calls[1]!.body).toMatchObject({ audience: provider, subjectToken: "id-token" });
    expect(calls[2]!.url).toContain(`/serviceAccounts/${config.serviceAccount}:generateAccessToken`);
    expect(calls[2]!.body["scope"]).toEqual(["https://www.googleapis.com/auth/androidpublisher"]);
    expect(masked).toEqual(["id-token", "federated", "play"]);
    await expect(googleToken({ config, requestUrl: undefined, requestToken: undefined })).rejects.toThrow("identity token");
  });

  it("starts by hand only, holds no secret, and Google trusts exactly this workflow", () => {
    const workflow = readFileSync(".github/workflows/trash-pull-play-upload.yml", "utf8");
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:/m);
    expect(workflow).not.toMatch(/^\s+(push|pull_request|pull_request_target|schedule|workflow_run|workflow_call):/m);
    expect(workflow).not.toMatch(/secrets\./);
    expect(workflow).toContain("default: check");
    // A status run gets one step of its own, and none of the steps that find, download or send a bundle.
    const steps = workflow.split(/\n {6}- /).slice(1);
    expect(steps.filter((step) => step.includes("if: inputs.mode == 'status'")).map((step) => /run: (.*)/.exec(step)?.[1])).toEqual(['node scripts/play-upload.mjs status --app "$APP" --code "$VERSION_CODE"']);
    for (const step of steps.filter((row) => /play-upload\.mjs (find|send)|gh run download/.test(row))) expect(step).toContain("if: inputs.mode != 'status'");
    // Inputs reach the shell as variables, never pasted into a command.
    for (const command of workflow.matchAll(/run: (?:\|\n((?: {10}.*\n)+)|(.*))/g)) expect(command[0]).not.toContain("${{");
    for (const line of workflow.split("\n").filter((row) => /uses: /.test(row))) expect(line, line).toMatch(/@[0-9a-f]{40} # v/);
    const setup = readFileSync("scripts/play-upload-setup.sh", "utf8");
    const config = JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as Record<string, string>;
    expect(setup).toContain("WORKFLOW=kevincaron28/Guilded/.github/workflows/trash-pull-play-upload.yml@refs/heads/main");
    expect(setup).toContain("assertion.workflow_ref=='$WORKFLOW'");
    expect(setup).toContain(`NUMBER=${config["projectNumber"]}`);
    expect(setup).toContain(`POOL=${config["pool"]}`);
    expect(setup).toContain(`PROVIDER=${config["provider"]}`);
    expect(config["serviceAccount"]).toMatch(/^trash-pull-upload@/);
    expect(setup).not.toMatch(/keys create/);
    // The store builds themselves still send nothing.
    for (const { buildWorkflow } of Object.values(APPS)) expect(readFileSync(`.github/workflows/${buildWorkflow}`, "utf8")).not.toMatch(/play-upload\.mjs|id-token/);
  });
});

describe("The Guilded app to Google Play", () => {
  const app = APPS.guilded;
  const config = JSON.parse(readFileSync(`${app.folder}/play-upload.json`, "utf8")) as Record<string, string>;

  it("goes to the internal test only, with the same account, and never further than a draft", async () => {
    expect(config).toEqual({ ...JSON.parse(readFileSync(CONFIG_FILE, "utf8")), package: "top.kcaron.guilded", track: "internal" });
    expect(app.modes).toEqual(["check", "draft"]);
    for (const { folder: place } of Object.values(APPS)) expect(readFileSync(`${place}/play-upload.json`, "utf8")).not.toContain("production");
    await expect(sendToPlay({ client: null as never, track: "internal", code: 43, version: "1.3.1", file, size: 1, sha256, notes, mode: "testers", app })).rejects.toThrow('Unknown mode "testers" for Guilded');
  });

  it("leaves the bundle as a draft beside what internal testers have, and says which app it was", async () => {
    const written: object[] = [];
    const client = {
      openEdit: async () => "e1", track: async () => [{ name: "22 (0.12.0)", versionCodes: ["22"], status: "completed" }], bundles: async () => [],
      upload: async () => ({ versionCode: 43, sha256 }), setTrack: async (_edit: string, track: string, releases: object[]) => { written.push({ track, releases }); },
      validate: async () => ({}), commit: async () => ({}), discard: async () => ({}),
    };
    const answer = await sendToPlay({ client: client as never, track: config["track"]!, code: 43, version: "1.3.1", file, size: 1, sha256, notes, mode: "draft", app, log: () => {} });
    expect(answer).toBe("Guilded 1.3.1 (43) is a draft in the internal test. Nobody gets it until it is sent from Play Console.");
    expect(written).toMatchObject([{ track: "internal", releases: [{ name: "43 (1.3.1)", versionCodes: ["43"], status: "draft" }, { versionCodes: ["22"], status: "completed" }] }]);
  });

  it("takes only its own production builds from main", async () => {
    const asked: string[] = [];
    const find = (name: string) => findBuild({
      repository: "kevincaron28/Guilded", code: 43, token: "t", app,
      fetcher: (async (url: string) => { asked.push(url); return Response.json(url.includes("/workflows/") ? { workflow_runs: [{ id: 9 }] } : { artifacts: [{ name, expired: false }] }); }) as unknown as typeof fetch,
    });
    expect(await find("guilded-1.3.1-43-production")).toEqual({ runId: 9, artifact: "guilded-1.3.1-43-production", version: "1.3.1" });
    expect(asked[0]).toContain("actions/workflows/mobile-store-build.yml/runs?branch=main&");
    for (const other of ["guilded-1.3.1-43-production-no-push", "trash-pull-1.3.1-43"]) await expect(find(other)).rejects.toThrow("No finished Guilded store build");
  });

  it("has its What's new in the store page's two languages", () => {
    const words = testerNotes(readFileSync(`${app.folder}/release-1.3.1.md`, "utf8"), app.language);
    expect(words.map((note) => note.language)).toEqual(["en-CA", "fr-CA"]);
    expect(() => testerNotes(readFileSync(`${app.folder}/release-1.3.1.md`, "utf8"))).toThrow("no en-US");
  });

  it("is chosen by name, and an unknown name stops", () => {
    expect(appNamed("guilded").name).toBe("Guilded");
    for (const wrong of ["", "goldcandle", "constructor"]) expect(() => appNamed(wrong)).toThrow("--app must be trash-pull or guilded");
    const workflow = readFileSync(".github/workflows/trash-pull-play-upload.yml", "utf8");
    expect(/ {6}app:\n[\s\S]*?options:\n((?: {10}- .*\n)+)/.exec(workflow)?.[1]?.match(/[a-z-]*[a-z]/g)).toEqual(Object.keys(APPS));
    expect(workflow).toContain('--file "$RUNNER_TEMP/bundle/$APP.aab"');
  });
});
