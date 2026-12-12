import type { PrismaClient } from "../generated/prisma/client.js";
import { saveRunReceipts } from "./dungeon-import.js";
import { storeDeviceRuns } from "./companion-device.js";
import { INBOX_PREFIX } from "./cross-guild-runs.js";
import { tx, type Lang } from "../i18n.js";

// Releases runs held for review: the kept runs are stored now, as if their PC had sent them again.

export interface ReleaseResult {
  /** Held rows picked for release. */
  picked: number;
  /** Runs stored by this release. */
  counted: number;
  /** Kept copies tried, and where their rows stand now: stored, still waiting, or refused. */
  copies: number;
  stored: number;
  waiting: number;
  refused: number;
  /** Picked rows that had no kept copy: they count when their PC sends the run again. */
  noCopy: number;
  /** The run was already counted (another PC's copy stored it). */
  already: boolean;
  ambiguous: boolean;
}

const heldBecauseExcluded = (flags: unknown): boolean => Array.isArray(flags) && flags.some((flag) => (flag as { code?: unknown } | null)?.code === "pc-excluded");
const NONE: ReleaseResult = { picked: 0, counted: 0, copies: 0, stored: 0, waiting: 0, refused: 0, noCopy: 0, already: false, ambiguous: false };

/**
 * Releases one held run (its full code or a unique beginning; every PC's held row of that run), or, with `deviceId`, the runs of that
 * PC on this server that were held because the PC was excluded.
 */
export async function releaseHeldRuns(database: PrismaClient, guildId: string, target: { runRef?: string; deviceId?: string }, now = new Date()): Promise<ReleaseResult> {
  const wanted = (target.runRef ?? "").trim();
  if (!target.deviceId && wanted.length < 4) return NONE;
  const where = target.deviceId ? { guildId, deviceId: target.deviceId, status: "held" } : { guildId, status: "held", runRef: { startsWith: wanted } };
  const rows = await database.dungeonRunWitness.findMany({ where, select: { id: true, runRef: true, deviceId: true, payload: true, flags: true }, take: 500 });
  let picked: typeof rows;
  if (target.deviceId) picked = rows.filter((row) => heldBecauseExcluded(row.flags));
  else {
    const refs = [...new Set(rows.map((row) => row.runRef))];
    if (refs.length > 1 && !refs.includes(wanted)) return { ...NONE, ambiguous: true };
    picked = rows.filter((row) => row.runRef === (refs.includes(wanted) ? wanted : refs[0]));
  }
  let counted = 0, noCopy = 0, stored = 0, copies = 0, waiting = 0, refused = 0;
  for (const deviceId of [...new Set(picked.map((row) => row.deviceId))]) {
    const mine = picked.filter((row) => row.deviceId === deviceId);
    const withCopy = mine.filter((row) => row.payload);
    const without = mine.filter((row) => !row.payload);
    // A copy of another guild's run sits under that guild's shared inbox: its vouching player is named in the kept copy itself.
    const shared = !!(await database.companionDevice.findUnique({ where: { id: deviceId }, select: { tokenHash: true } }))?.tokenHash.startsWith(INBOX_PREFIX);
    const deviceRows = shared ? [] : await database.deviceCharacter.findMany({ where: { deviceId }, select: { nameKey: true, wowId: true } });
    const characterKeys = deviceRows.map((row) => row.nameKey);
    // Character ids: the game ids this device reported, so a released run is judged the way its upload was.
    const characterIds = new Map(deviceRows.flatMap((row) => typeof row.wowId === "bigint" ? [[row.nameKey, row.wowId.toString()] as const] : []));
    await database.$transaction(async (tx) => {
      await tx.dungeonRunWitness.updateMany({ where: { id: { in: mine.map((row) => row.id) } }, data: { status: "pending", reason: "released" } });
      // Without a kept copy the PC is asked to send the run again.
      if (without.length) await saveRunReceipts(tx, guildId, without.map((row) => ({ runRef: row.runRef, outcome: "retry" as const, reason: "Counts when sent again", runId: null, fresh: true })), now);
      if (withCopy.length) {
        counted += (await storeDeviceRuns(tx, guildId, withCopy.map((row) => row.payload), now, { deviceId, characterKeys, characterIds, ...(shared ? { shared: true } : {}) })).stored;
        const states = (await tx.dungeonRunWitness.findMany({ where: { id: { in: withCopy.map((row) => row.id) } }, select: { status: true } })).map((row) => row.status);
        stored += states.filter((state) => state === "stored").length;
        waiting += states.filter((state) => state === "pending" || state === "held").length;
        refused += states.filter((state) => state !== "stored" && state !== "pending" && state !== "held").length;
      }
    }, { timeout: 60_000, maxWait: 15_000 });
    noCopy += without.length;
    copies += withCopy.length;
  }
  return { picked: picked.length, counted, copies, stored, waiting, refused, noCopy, already: counted === 0 && stored > 0, ambiguous: false };
}

/** The officer's answer for a release that picked at least one held row: what counts, then each part that did not. */
export function releaseReply(done: ReleaseResult, lang: Lang): string {
  const parts = [done.counted ? tx(lang, "Released: it counts now.") : done.stored ? tx(lang, "That run already counts.") : tx(lang, "Released, but nothing counts yet.")];
  if (done.refused) parts.push(done.refused === 1 ? tx(lang, "1 kept copy was refused.") : tx(lang, "{n} kept copies were refused.", { n: done.refused }));
  if (done.waiting) parts.push(done.waiting === 1 ? tx(lang, "1 kept copy is still waiting.") : tx(lang, "{n} kept copies are still waiting.", { n: done.waiting }));
  if (done.noCopy) parts.push(done.noCopy === 1 ? tx(lang, "1 PC has no kept copy: it counts when that PC sends the run again.") : tx(lang, "{n} PCs have no kept copy: they count when those PCs send the run again.", { n: done.noCopy }));
  return parts.join(" ");
}

/**
 * Approves a stored run that the season's review hold (rules.fastReview) keeps unranked because it is much faster than its target
 * (12 Dec 2026 scoring review). `runRef`: the full code or a unique beginning. Scores are computed when read, so it counts at once.
 */
export async function approveFastRun(database: Pick<PrismaClient, "dungeonRun">, guildId: string, runRef: string, now = new Date()): Promise<{ found: boolean; ambiguous: boolean; approved: boolean; runRef?: string }> {
  const wanted = runRef.trim();
  if (wanted.length < 4) return { found: false, ambiguous: false, approved: false };
  const rows = await database.dungeonRun.findMany({ where: { guildId, runRef: { startsWith: wanted } }, select: { id: true, runRef: true, reviewedAt: true }, take: 5 });
  const exact = rows.find((row) => row.runRef === wanted);
  if (!exact && rows.length > 1) return { found: true, ambiguous: true, approved: false };
  const row = exact ?? rows[0];
  if (!row) return { found: false, ambiguous: false, approved: false };
  if (!row.reviewedAt) await database.dungeonRun.update({ where: { id: row.id }, data: { reviewedAt: now } });
  return { found: true, ambiguous: false, approved: !row.reviewedAt, runRef: row.runRef };
}
