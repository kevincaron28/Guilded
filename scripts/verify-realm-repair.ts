// Disposable local PostgreSQL only: the realm fix on the real upload path, then the repair, its second look under the lock and its way back.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPrismaClient } from "../src/database.js";
import { disputedRuns, readRepairBackup, repairable, repairBackup, showRepairedRuns, undoRepair } from "../src/services/public-run-repair.js";
import { ingestPublicRuns, prismaPublicRunStore, runKeyOf } from "../src/services/public-runs.js";

const value = process.env["TEST_DATABASE_URL"];
if (!value) throw new Error("TEST_DATABASE_URL required");
const url = new URL(value);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/guilded_release_test") throw new Error("Disposable local database required");
const db = createPrismaClient(value);
const store = prismaPublicRunStore(db);
const end = Math.floor(Date.now() / 1000) - 60, tag = randomUUID();
// As the live case: both copies come from one addon (its own observation), and the guild sends the run again under the other spelling.
const copy = (id: string, realm: string, level = 60) => ({ id: `realm-${id}-${tag}`, protocolVersion: 1, state: "COMPLETED", instanceId: 389, name: "Ragefire Chasm", difficultyId: 0, startedAt: end - 1500, endedAt: end,
  integrity: { version: 2, startWitness: "unknown", observer: "Kev Test", detectedAt: end - 1500, combatAt: end - 1500, startTrigger: "first combat", continuous: true },
  completedBy: "final boss", recorder: "Kev Test", reporterNames: ["Kev Test"], encounters: [{ id: 1, success: true, at: end - 900 }, { id: 2, success: true, at: end - 10 }],
  players: ["Kev Test", "Amy Test", "Bob Test"].map((character) => ({ character, realm, level, minLevel: level, presentSec: 1500, inGuild: true, guild: realm === "Forever" ? undefined : "Fixture Guild" })) });
const key = (id: string) => runKeyOf({ instanceId: 389, id: `realm-${id}-${tag}` });
const send = (id: string, uploaderKey: string, realm: string, level?: number) => ingestPublicRuns(store, { uploaderKey: `${uploaderKey}:${tag}`, character: null, source: "guild", runs: [copy(id, realm, level)] });
const read = (id: string) => db.publicRun.findUniqueOrThrow({ where: { runKey: key(id) }, include: { players: true } });

try {
  // The fix: a carried copy, the guild's copy, then the guild's copy with the other spelling. The run stays on the boards, with three players.
  assert.equal((await send("live", "relay", "Forever")).accepted.length, 1);
  await send("live", "guild", "Forever");
  assert.equal((await send("live", "guild", "WoW Forever")).rejected.length, 0);
  const live = await read("live");
  assert.equal(live.status, "ACCEPTED");
  assert.equal(live.players.length, 3);
  assert(live.players.every((player) => player.guild === "Fixture Guild"), "the second copy fills the guild whatever it calls the realm");
  // A real disagreement (another level) still hides the run.
  await send("real", "account", "Forever");
  await send("real", "guild", "WoW Forever", 59);
  assert.equal((await read("real")).status, "DISPUTED");
  // Runs as the old rule left them, and one an officer voided.
  for (const id of ["voided", "changed"]) { await send(id, "relay", "Forever"); await send(id, "guild", "Forever"); await send(id, "guild", "WoW Forever"); }
  await db.publicRun.updateMany({ where: { runKey: { in: [key("live"), key("changed")] } }, data: { status: "DISPUTED" } });
  await db.publicRun.update({ where: { runKey: key("voided") }, data: { status: "VOIDED" } });

  const mine = (await disputedRuns(db)).filter((run) => run.runKey.endsWith(tag));
  assert.deepEqual(mine.map((run) => [run.runKey, run.verdict]).sort(), [[key("changed"), "realm-only"], [key("live"), "realm-only"], [key("real"), "real"]].sort());
  assert.equal((await read("live")).status, "DISPUTED", "the dry run writes nothing");
  const chosen = repairable(mine, true);
  assert.equal(chosen.length, 2);
  const backup = readRepairBackup(JSON.stringify(repairBackup(chosen, new Date())));
  // One run is voided between the list and the write: the second look leaves it alone.
  await db.publicRun.update({ where: { runKey: key("changed") }, data: { status: "VOIDED" } });
  const before = await read("live");
  const result = await showRepairedRuns(db, backup.runs.map((run) => run.id));
  assert.deepEqual(result, { shown: [before.id], skipped: [(await read("changed")).id] });
  const after = await read("live");
  assert.deepEqual({ ...after, updatedAt: null }, { ...before, updatedAt: null, status: "ACCEPTED" }, "only the status changes");
  assert.equal((await read("real")).status, "DISPUTED");
  assert.equal(await undoRepair(db, backup, false), 1);
  assert.equal((await read("live")).status, "ACCEPTED", "the undo's dry run writes nothing");
  assert.equal(await undoRepair(db, backup, true), 1);
  assert.equal((await read("live")).status, "DISPUTED");
  assert.equal((await read("changed")).status, "VOIDED", "the way back never touches a voided run");
  console.log("Realm spelling: matching copies stay public; the repair shows only realm-only disputes, looks twice, and can be undone.");
} finally {
  await db.publicRun.deleteMany({ where: { runKey: { endsWith: tag } } });
  await db.$disconnect();
}
