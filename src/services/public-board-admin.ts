import type { PrismaClient } from "../generated/prisma/client.js";
import { clearLeaderboardCaches } from "./leaderboard-cache-hooks.js";

// Officer and owner corrections for every public board (docs/plans/BOARD_PROOF_RELAX_2026-12-02.md). The boards take single-reporter and
// addon-only data, so each one needs a way out for a wrong or forged row:
//   * hide a character name (PublicBoardHide): it then reads like a hidden profile on every public page (runs, duels, PvP, rosters, levels);
//   * void a public dungeon run (PublicRun.status = "VOIDED"): it leaves every board, and no later upload brings it back;
//   * exclude a duel reporter (PublicDuelExclusion): a PC, or a signed-in member, including the duels their companion carried (owner only).
// Officers act on their own server's roster and runs only (/setup boards); the bot owner on anything (/guilded-boards).

type Db = Pick<PrismaClient, "publicBoardHide" | "publicRun" | "character" | "guildRosterEntry" | "publicDuelExclusion" | "companionDevice" | "publicDuelReport">;

const clean = (text: string, max = 60) => text.normalize("NFC").replace(/\p{Cc}/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
/** The stored name key: the lower-case name (WoW Forever names are "First Last"). */
export const boardNameKey = (name: string) => clean(name).toLowerCase();
/** The realm's letters and digits, lower case ('' = any realm). */
export const boardRealmKey = (realm: string | null | undefined) => (realm ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Whether this server's roster knows the name: a linked character of one of its members, or a row of its in-game roster. */
export async function rosterKnows(db: Pick<Db, "character" | "guildRosterEntry">, guildId: string, name: string): Promise<boolean> {
  const key = boardNameKey(name);
  if (!key) return false;
  const [linked, roster] = await Promise.all([
    db.character.findFirst({ where: { member: { guildId }, name: { equals: clean(name), mode: "insensitive" } }, select: { id: true } }),
    db.guildRosterEntry.findFirst({ where: { guildId, nameKey: key }, select: { id: true } })
  ]);
  return !!linked || !!roster;
}

export type HideResult = { ok: true; name: string; changed: boolean } | { ok: false; reason: "empty" | "not-on-roster" | "not-yours" };

/** Hides (or shows again) a character name on every public page. `guildId` null = the bot owner (any name). */
export async function setBoardHide(db: Pick<Db, "publicBoardHide" | "character" | "guildRosterEntry">, input: { name: string; realm?: string | null; guildId: string | null; actorId: string; reason?: string | null; show?: boolean }): Promise<HideResult> {
  const name = clean(input.name), nameKey = boardNameKey(input.name), realmKey = boardRealmKey(input.realm);
  if (!nameKey) return { ok: false, reason: "empty" };
  const existing = await db.publicBoardHide.findUnique({ where: { nameKey_realmKey: { nameKey, realmKey } } });
  if (input.show) {
    if (!existing) return { ok: true, name, changed: false };
    // An officer lifts only their own server's hides; the owner's stay the owner's.
    if (input.guildId && existing.guildId !== input.guildId) return { ok: false, reason: "not-yours" };
    await db.publicBoardHide.delete({ where: { id: existing.id } });
    clearLeaderboardCaches();
    return { ok: true, name: existing.name, changed: true };
  }
  if (input.guildId && !await rosterKnows(db, input.guildId, name)) return { ok: false, reason: "not-on-roster" };
  if (existing) return { ok: true, name: existing.name, changed: false };
  await db.publicBoardHide.create({ data: { nameKey, realmKey, name, guildId: input.guildId, hiddenBy: input.actorId, reason: clean(input.reason ?? "", 200) } });
  clearLeaderboardCaches();
  return { ok: true, name, changed: true };
}

export async function listBoardHides(db: Pick<Db, "publicBoardHide">, guildId: string | null): Promise<{ name: string; realmKey: string; reason: string; hiddenAt: Date; guildId: string | null }[]> {
  return db.publicBoardHide.findMany({ where: guildId ? { guildId } : {}, orderBy: { hiddenAt: "desc" }, take: 50, select: { name: true, realmKey: true, reason: true, hiddenAt: true, guildId: true } });
}

/** The run id from a run page address (…/leaderboards/run/<id>) or the bare id. */
export function publicRunId(text: string): string | null {
  const match = /(?:\/run\/)?([A-Za-z0-9_-]{6,40})\/?(?:card\.png)?(?:[?#].*)?$/.exec(text.trim());
  return match ? match[1]! : null;
}

export type RunVoidResult = { ok: true; id: string; dungeon: string; endedAt: Date; changed: boolean } | { ok: false; reason: "not-found" | "not-yours" };

/**
 * Voids (or restores) a public dungeon run. An officer may void a run their server uploaded or that has a player of their roster.
 * A restored run shows as accepted again. The caller records the reason in the audit log.
 */
export async function setPublicRunVoid(db: Pick<Db, "publicRun" | "character" | "guildRosterEntry">, input: { run: string; guildId: string | null; restore?: boolean }): Promise<RunVoidResult> {
  const id = publicRunId(input.run);
  if (!id) return { ok: false, reason: "not-found" };
  const run = await db.publicRun.findUnique({ where: { id }, select: { id: true, status: true, reviewedAt: true, dungeonName: true, endedAt: true, players: { select: { character: true } }, uploads: { select: { uploaderKey: true } } } });
  if (!run) return { ok: false, reason: "not-found" };
  if (input.guildId) {
    const ours = run.uploads.some((upload) => upload.uploaderKey === `guild:${input.guildId}`)
      || (await Promise.all(run.players.slice(0, 40).map((player) => rosterKnows(db, input.guildId!, player.character)))).some(Boolean);
    if (!ours) return { ok: false, reason: "not-yours" };
  }
  const target = input.restore ? "ACCEPTED" : "VOIDED";
  // Restoring touches only a voided run (never turns a disputed one into an accepted one). It also approves a run the season's review
  // hold keeps off the boards (rules.fastReview, 12 Dec 2026): restore-run is the "this fast run is real" answer.
  const unvoid = input.restore ? run.status === "VOIDED" : run.status !== "VOIDED";
  const approve = !!input.restore && !run.reviewedAt && run.status !== "DISPUTED";
  const changed = unvoid || approve;
  if (changed) { await db.publicRun.update({ where: { id: run.id }, data: { ...(unvoid ? { status: target } : {}), ...(approve ? { reviewedAt: new Date() } : {}) } }); clearLeaderboardCaches(); }
  return { ok: true, id: run.id, dungeon: run.dungeonName, endedAt: run.endedAt, changed };
}

/**
 * The owner's duel exclusion. `who`: "member:<id>" (a signed-in member: their reports and the duels their companion carried), or the end of a
 * PC code (its reports and carries). Returns the stored key, or null when nothing single matches.
 */
export async function setDuelReporterExcluded(db: Pick<Db, "publicDuelExclusion" | "companionDevice">, who: string, excluded: boolean, note = ""): Promise<string | null> {
  const text = who.trim();
  let key: string | null = null;
  if (/^member:[A-Za-z0-9_-]{6,40}$/.test(text)) key = text;
  else if (/^[a-z0-9]{4,40}$/i.test(text)) {
    const suffix = text.toLowerCase();
    const devices = await db.companionDevice.findMany({ where: { id: { endsWith: suffix, mode: "insensitive" } }, select: { id: true }, take: 2 });
    if (devices.length === 1) key = devices[0]!.id;
  }
  if (!key) return null;
  if (excluded) await db.publicDuelExclusion.upsert({ where: { deviceId: key }, create: { deviceId: key, note: clean(note, 200) }, update: { note: clean(note, 200) } });
  else await db.publicDuelExclusion.deleteMany({ where: { deviceId: key } });
  // A device's carries are filed under "device:<id>"; that key is matched through the device id too (duelReporterExcluded).
  clearLeaderboardCaches();
  return key;
}

/** Who reported duels for a character (newest first): PC codes and members, for the owner's exclude. */
export async function duelReportersOf(db: Pick<Db, "publicDuelReport">, name: string): Promise<{ who: string; reports: number }[]> {
  const key = boardNameKey(name);
  if (!key) return [];
  const rows = await db.publicDuelReport.findMany({ where: { duel: { OR: [{ winnerKey: { startsWith: `${key}-` } }, { loserKey: { startsWith: `${key}-` } }] } }, select: { reporterKey: true, deviceId: true }, orderBy: { reportedAt: "desc" }, take: 500 });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const carrier = row.reporterKey.startsWith("install:carried|") ? row.reporterKey.split("|")[1] ?? "" : null;
    const who = row.deviceId ? `PC ${row.deviceId.slice(-6)}` : carrier ? (carrier.startsWith("device:") ? `PC ${carrier.slice(-6)} (carried)` : `${carrier} (carried)`) : row.reporterKey;
    counts.set(who, (counts.get(who) ?? 0) + 1);
  }
  return [...counts.entries()].map(([who, reports]) => ({ who, reports })).sort((a, b) => b.reports - a.reports).slice(0, 15);
}
