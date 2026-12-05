import { afterEach, describe, expect, it } from "vitest";
import { DEVICE_PROOF_NOTE, handleDeviceUpload, ingestOwnDeviceRuns, mergeRunReceipts, type DeviceRow, type DeviceStore, type ServerCandidate } from "../src/services/companion-device.js";
import { agrees, PublicUploadError, type PublicRunStore, type RunSummary, type StoredRun } from "../src/services/public-runs.js";
import { NO_PREV, issueChallenge } from "../src/services/run-challenge.js";

// (9.5.15) A PC with Guilded Dungeons alone and the zero-setup companion (no Discord sign-in): its own runs reach the public boards
// as a signed personal companion's do, after the device's proof, and the bot answers its public score.

const NOW = new Date("2026-12-05T20:00:00Z");
const END = Math.floor(NOW.getTime() / 1000) - 3600;
const run = (id: string, over: Record<string, unknown> = {}) => ({
  id, protocolVersion: 1, state: "COMPLETED", instanceId: 389, name: "Ragefire Chasm", difficultyId: 1, startedAt: END - 1500, endedAt: END,
  recorder: "Kev", reporters: 1, completedBy: "final boss", encounters: [{ id: 1, success: true, at: END - 900 }, { id: 2, success: true, at: END - 10 }],
  players: ["Kev", "Amy", "Bob"].map((character) => ({ character, realm: "Doomhowl", class: "MAGE", level: 16, deaths: 0, presentSec: 1500, inGuild: false })), ...over
});

function publicRuns() {
  const runs = new Map<string, StoredRun & { summary: RunSummary }>();
  const uploads: { uploaderKey: string; runRef: string }[] = [];
  let next = 0;
  const store: PublicRunStore = {
    async findRun(runKey) { return runs.get(runKey) ?? null; },
    async createRun(summary, uploader) {
      runs.set(summary.runKey, { ...summary, id: `r${++next}`, status: "ACCEPTED", uploaders: [uploader.key], reporters: [...uploader.reporters], summary });
      uploads.push({ uploaderKey: uploader.key, runRef: summary.runRef });
    },
    async addUpload(runId, uploader, summary) {
      const row = [...runs.values()].find((entry) => entry.id === runId)!;
      row.uploaders.push(uploader.key);
      uploads.push({ uploaderKey: uploader.key, runRef: summary.runRef });
      return { agree: agrees(row, summary), duplicate: false };
    },
    async uploadsSince(uploaderKey) { return uploads.filter((entry) => entry.uploaderKey === uploaderKey).length; },
    async storedRefs(uploaderKey) { return uploads.filter((entry) => entry.uploaderKey === uploaderKey).map((entry) => entry.runRef); }
  };
  return { store, runs, uploads };
}

function deviceStore(candidates: ServerCandidate[] = [], over: Partial<DeviceStore> = {}) {
  const board = publicRuns();
  const reported = new Set<string>();
  const sent: unknown[][] = [];
  const store: DeviceStore = {
    async create() { return { id: "d1" }; },
    async find() { return null; },
    async candidates() { return candidates; },
    async characterKeys() { return [...reported]; },
    async saveUpload(_id, _data, rows) { for (const row of rows) reported.add(row.nameKey); },
    async claim() { return false; },
    async ownPublicRuns(deviceId, runs, now, own) { sent.push(runs); return ingestOwnDeviceRuns(board.store, deviceId, runs, now, own); },
    ...over
  };
  return { store, board, sent };
}

const device: DeviceRow = { id: "d1", guildId: null, chosenGuildId: null, claimedMemberId: null, revokedAt: null, uploads: 0 };
const body = (extra: Record<string, unknown> = {}) => ({ guild: { name: "Nobody Set Me Up", realm: "Doomhowl" }, characters: [{ name: "Kev", realm: "Doomhowl" }], ...extra });

afterEach(() => { delete process.env["RUN_CHALLENGE_SECRET"]; delete process.env["RUN_INTEGRITY_CONFIG"]; });

describe("a guildless unsigned device's own runs", () => {
  it("reach the public boards under the device and come back as receipts, where they were dropped before", async () => {
    const { store, board } = deviceStore();
    const answer = await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-1")] }), { now: NOW });
    expect(answer).toMatchObject({ status: "no-guild", runReceipts: { acceptedRunRefs: ["QG-1"] } });
    expect(board.uploads).toEqual([{ uploaderKey: "device:d1", runRef: "QG-1" }]);
    // The same run again: known, still receipted, never stored twice.
    const again = await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-1")] }), { now: NOW });
    expect(again).toMatchObject({ status: "no-guild", runReceipts: { acceptedRunRefs: ["QG-1"] } });
    expect(board.runs.size).toBe(1);
  });

  it("works with no guild saved at all (a Guilded Dungeons PC before its first guild read)", async () => {
    const { store, board } = deviceStore();
    expect(await handleDeviceUpload(store, device, body({ guild: null, dungeonRuns: [run("QG-1")] }), { now: NOW })).toMatchObject({ status: "no-guild", guild: null, runReceipts: { acceptedRunRefs: ["QG-1"] } });
    expect(board.runs.size).toBe(1);
  });

  it("sends only runs one of the device's characters played: a guildmate's relayed run gets no receipt", async () => {
    const { store, sent } = deviceStore();
    const stranger = run("QG-2", { recorder: "Zed", reporterNames: ["Zed"], players: [{ character: "Zed", realm: "Doomhowl", presentSec: 1500, inGuild: false }] });
    const answer = await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-1"), stranger] }), { now: NOW });
    expect(sent).toEqual([[expect.objectContaining({ id: "QG-1" })]]);
    expect((answer as { runReceipts?: { acceptedRunRefs: string[] } }).runReceipts?.acceptedRunRefs).toEqual(["QG-1"]);
  });

  it("keeps the public checks: a refused run is receipted with the reason, so the addon stops waiting and says why", async () => {
    const { store, board } = deviceStore();
    const answer = await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-short", { startedAt: END - 60, encounters: [] })] }), { now: NOW });
    expect(answer).toMatchObject({ runReceipts: { acceptedRunRefs: ["QG-short"], runNotes: { "QG-short": expect.stringMatching(/^Not on the public boards: .*too short/) } } });
    expect(board.runs.size).toBe(0);
  });

  it("needs the device's proof: a sealed run with a challenge this server never gave is not published", async () => {
    const secret = "server-secret-0123456789";
    process.env["RUN_CHALLENGE_SECRET"] = secret;
    const sealed = (id: string, nonce: string) => { const record = run(id); return { ...record, integrity: { seal: { n: 1, nonce, prev: NO_PREV } } }; };
    const { store, board } = deviceStore();
    const good = sealed("QG-good", issueChallenge(secret, "d1", END - 600));
    const forged = sealed("QG-forged", issueChallenge("another-secret-0123456789", "d1", END - 600));
    const other = sealed("QG-other-pc", issueChallenge(secret, "d2", END - 600));
    const answer = await handleDeviceUpload(store, device, body({ dungeonRuns: [good, forged, other] }), { now: NOW });
    expect([...board.runs.values()].map((row) => row.summary.runRef)).toEqual(["QG-good"]);
    expect(answer).toMatchObject({ runReceipts: { runNotes: { "QG-forged": DEVICE_PROOF_NOTE, "QG-other-pc": DEVICE_PROOF_NOTE } } });
  });

  it("a seal is required when the server says so", async () => {
    process.env["RUN_CHALLENGE_SECRET"] = "server-secret-0123456789";
    process.env["RUN_INTEGRITY_CONFIG"] = JSON.stringify({ requireSeal: true });
    const { store, board } = deviceStore();
    expect(await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-1")] }), { now: NOW })).toMatchObject({ runReceipts: { runNotes: { "QG-1": DEVICE_PROOF_NOTE } } });
    expect(board.runs.size).toBe(0);
  });

  it("leaves the runs unreceipted when the hourly cap or the store refuses, so the companion sends them again", async () => {
    const { store } = deviceStore([], { ownPublicRuns: async () => { throw new PublicUploadError("Too many runs sent in the last hour. Try again later.", 429); } });
    const answer = await handleDeviceUpload(store, device, body({ dungeonRuns: [run("QG-1")] }), { now: NOW });
    expect(answer).toEqual({ status: "no-guild", guild: { name: "Nobody Set Me Up", realm: "Doomhowl" } });
  });

  it("does not use the lane for a synced device (its guild's lane and public setting decide) nor for a parked guild's runs-only upload", async () => {
    const quebec: ServerCandidate = { guildId: "g-qg", discordId: "111111111", serverName: "Quebec Gold", officerLinked: true };
    const synced = deviceStore([quebec]);
    await handleDeviceUpload(synced.store, device, body({ dungeonRuns: [run("QG-1")] }), { now: NOW });
    expect(synced.sent).toEqual([]);
    const runsOnly = deviceStore();
    await handleDeviceUpload(runsOnly.store, device, body({ runsOnly: true, dungeonRuns: [run("QG-1")] }), { now: NOW });
    expect(runsOnly.sent).toEqual([]);
  });

  it("merges with the carried runs' receipts", () => {
    expect(mergeRunReceipts({ acceptedRunRefs: ["a"], runNotes: { a: "x" } }, { acceptedRunRefs: ["b", "a"], runNotes: { b: "y" }, knownRunRefs: ["b"] }))
      .toEqual({ acceptedRunRefs: ["a", "b"], runNotes: { a: "x", b: "y" }, knownRunRefs: ["b"] });
    expect(mergeRunReceipts(undefined, undefined)).toBeUndefined();
  });
});

describe("the public score an unsigned device asks for", () => {
  const board = { season: "Season 1", updatedAt: "2026-12-05T20:00:00Z", rows: [] };

  it("answers the score of the character that logged in last when includeScore is set, and nothing new otherwise", async () => {
    const asked: { name: string; realm: string }[] = [];
    const publicScore = async (character: { name: string; realm: string }) => { asked.push(character); return board; };
    const { store } = deviceStore();
    expect(await handleDeviceUpload(store, device, body({ includeScore: true, characters: [{ name: "Kev", realm: "Doomhowl" }, { name: "Alt", realm: "Doomhowl" }] }), { now: NOW, publicScore }))
      .toMatchObject({ status: "no-guild", publicScore: board });
    expect(asked).toEqual([{ name: "Kev", realm: "Doomhowl" }]);
    const older = await handleDeviceUpload(store, device, body(), { now: NOW, publicScore });
    expect(older).not.toHaveProperty("publicScore");
    expect(asked).toHaveLength(1);
  });

  it("answers it to a synced device too", async () => {
    const quebec: ServerCandidate = { guildId: "g-qg", discordId: "111111111", serverName: "Quebec Gold", officerLinked: true };
    const { store } = deviceStore([quebec]);
    expect(await handleDeviceUpload(store, device, body({ includeScore: true }), { now: NOW, publicScore: async () => board })).toMatchObject({ status: "synced", publicScore: board });
  });

  it("answers null without a realm the boards can key, when the lookup fails, and never to a claimed device", async () => {
    const { store } = deviceStore();
    expect(await handleDeviceUpload(store, device, body({ includeScore: true, characters: [{ name: "Kev", realm: "-" }] }), { now: NOW, publicScore: async () => board })).toMatchObject({ publicScore: null });
    expect(await handleDeviceUpload(store, device, body({ includeScore: true }), { now: NOW, publicScore: async () => { throw new Error("database down"); } })).toMatchObject({ publicScore: null });
    expect(await handleDeviceUpload(store, { ...device, claimedMemberId: "m1" }, body({ includeScore: true }), { now: NOW, publicScore: async () => board })).toEqual({ status: "claimed" });
  });
});
