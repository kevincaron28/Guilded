import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { BOSS_SCORING_V1, BOSS_SCORING_V3 } from "./dungeon-boss-scoring.js";
import { startSeason } from "./dungeon-admin.js";
import { createBracketedDungeonRules, ONE_ROW_APPROVED, validBracketedRules, type BracketedRules } from "./dungeon-november-rules.js";
import { addedRules, publicRules, readRuleSnapshot, snapshotRules, type PublicRuleSnapshot } from "./public-score.js";
import { currentEdition } from "./edition-context.js";
import { currentIntegrityPolicy } from "./dungeon-integrity.js";
import { lockDungeonCalendar } from "./dungeon-calendar-lock.js";
import { refreshSeasonCalendar } from "./season-calendar.js";

// The bot-wide dungeon season calendar (7.3, owner 20 October 2026: "only I control when a season
// starts and ends ... the first real season starting November 4th, then we change season when a
// big patch hits or after 2-3 months"). Only the bot's owner edits it (/guilded-season); officers
// cannot start or end dungeon seasons any more.
// - Season n runs from its start to season n+1's start. The latest season has no end until the
//   owner schedules the next one, so a season can last as long as a patch does.
// - Every guild follows it: when a season starts, each guild's active dungeon season is archived
//   (standings, rating and champions frozen; runs and points kept) and the new one starts, after
//   one backup. Idempotent: a guild already in the current season is left alone.
// - The public leaderboards (public-score.ts) use the same windows; before Season 1 is "Beta".
//   Each season freezes its public rules when it starts (freezeSeasonRules).

export interface OfficialWindow { number: number; name: string; start: Date; end: Date | null; rules?: PublicRuleSnapshot | null }
export interface OfficialRow { number: number; name: string; startsAt: Date; rules?: unknown }

/** Calendar rows (any order) as windows, oldest first: each ends where the next one starts. */
export function officialWindows(rows: OfficialRow[]): OfficialWindow[] {
  const sorted = [...rows].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return sorted.map((row, i) => ({ number: row.number, name: row.name, start: row.startsAt, end: sorted[i + 1]?.startsAt ?? null, rules: readRuleSnapshot(row.rules) }));
}

/** The season running at `now`, or null before the first one starts. */
export function officialWindowAt(windows: OfficialWindow[], now: Date): OfficialWindow | null {
  for (let i = windows.length - 1; i >= 0; i--) if (windows[i]!.start <= now) return windows[i]!;
  return null;
}

/** The next season that has not started yet (the owner scheduled it), or null. */
export function scheduledNext(windows: OfficialWindow[], now: Date): OfficialWindow | null {
  return windows.find((w) => w.start > now) ?? null;
}

type Db = Pick<PrismaClient, "officialSeason"> & Partial<Pick<PrismaClient,"$transaction" | "dungeonSeason">>;

/** Serialize calendar changes with ingestion/finality and publish guild cutoffs
 * in the same commit. Never rewrite a closed/finalized season. */
async function mutateCalendar<T>(database: Db, now: Date, action: (tx: Db, lockedNow: Date) => Promise<T>, syncCutoffs = true): Promise<T> {
  if (!database.$transaction) return action(database,now);
  return database.$transaction(async tx=>{
    await lockDungeonCalendar(tx,true);
    const result = await action(tx,new Date(Math.max(now.getTime(),Date.now())));
    // Freezing/adding rules does not move a calendar boundary.
    if (!syncCutoffs) return result;
    const windows = await loadOfficialWindows(tx);
    const active = await tx.dungeonSeason.findMany({where:{status:"ACTIVE",guild:{gameEdition:currentEdition()}}});
    for (const season of active) {
      if (!currentIntegrityPolicy(season.ratingRules)) continue;
      const window = officialWindowAt(windows,season.startsAt);
      if (!window || window.start > now) continue;
      if (season.endsAt?.getTime() !== window.end?.getTime()) await tx.dungeonSeason.update({where:{id:season.id},data:{endsAt:window.end}});
    }
    return result;
  }, { maxWait: 30_000, timeout: 30_000 });
}

export async function loadOfficialWindows(database: Db): Promise<OfficialWindow[]> {
  return officialWindows(await database.officialSeason.findMany({ where: { gameEdition: currentEdition() }, select: { number: true, name: true, startsAt: true, rules: true }, orderBy: { startsAt: "asc" } }));
}

/**
 * Freezes the public leaderboard rules of the season running at `now`, once (later code changes
 * cannot rewrite its scores). Afterwards it only adds routes and brackets that did not exist when
 * it froze, e.g. level-60 routes once launch map IDs are known; existing targets, levels, best-N
 * and the penalty keep their frozen values until the next season. Seasons that ended are never touched.
 */
export async function freezeSeasonRules(database: Db, now: Date, current: BracketedRules = publicRules(), oneRow = ONE_ROW_APPROVED): Promise<{ season: string; frozen: boolean; routes: string[]; brackets: string[] } | null> {
  // Most ticks have nothing to write. Avoid competing with imports/finality
  // for the exclusive calendar lock; every actual write is rechecked below.
  const pending = await database.officialSeason.findFirst({ where: { gameEdition: currentEdition(), startsAt: { lte: now } }, orderBy: { startsAt: "desc" }, select: { rules: true } });
  if (!pending) return null;
  if (pending.rules !== null) {
    const snapshot = readRuleSnapshot(pending.rules);
    if (!snapshot || !addedRules(snapshot.rules, current)) return null;
  }
  return mutateCalendar(database,now,async (database,now)=>{
  const row = await database.officialSeason.findFirst({ where: { gameEdition: currentEdition(), startsAt: { lte: now } }, orderBy: { startsAt: "desc" }, select: { id: true, name: true, number: true, rules: true } });
  if (!row) return null;
  const save = (snapshot: PublicRuleSnapshot) => database.officialSeason.update({ where: { id: row.id }, data: { rules: snapshot as unknown as Prisma.InputJsonValue } });
  if (row.rules === null) {
    // From Season 2 on, the default rules carry the boss-skip rule (owner, 14 November 2026); from Season 3 on, the matching target (26 December 2026).
    // Once approved, from Season 3 on a player is also one row whatever realm spelling their runs carry (ROADMAP WS18).
    const rules = row.number >= 2 && !current.bossScoring ? { ...current, bossScoring: row.number >= 3 ? BOSS_SCORING_V3 : BOSS_SCORING_V1 } : current;
    await save(snapshotRules(oneRow && row.number >= 3 ? { ...rules, onePlayer: 1 } : rules, now));
    return { season: row.name, frozen: true, routes: [], brackets: [] };
  }
  // A stored value this code cannot read is left alone, never replaced.
  const snapshot = readRuleSnapshot(row.rules);
  const added = snapshot && addedRules(snapshot.rules, current);
  if (!snapshot || !added) return null;
  await save({ ...snapshot, rules: added.rules, additions: [...snapshot.additions, { at: now.toISOString(), routes: added.routes, brackets: added.brackets }] });
  return { season: row.name, frozen: false, routes: added.routes, brackets: added.brackets };
  }, false);
}

export class SeasonCalendarError extends Error {}

/** Install reviewed routes for the next season without rewriting historical scores. */
export async function configureNextSeasonRules(database: Db, input: unknown, now = new Date()): Promise<number> {
  const data = input as { gameEdition?: unknown } | null;
  if (!data || (data.gameEdition ?? "forever") !== currentEdition()) throw new SeasonCalendarError("Rules must name the selected WoW edition.");
  let rules: BracketedRules;
  try { rules = createBracketedDungeonRules(input); }
  catch (error) { throw new SeasonCalendarError(`Invalid dungeon rules: ${error instanceof Error ? error.message : String(error)}`); }
  if (!rules.routes.length || !rules.brackets.length) throw new SeasonCalendarError("Supply reviewed routes and at least one rated bracket.");
  return mutateCalendar(database,now,async (database,now)=>{
  const next = await database.officialSeason.findFirst({ where: { gameEdition: currentEdition(), startsAt: { gt: now } }, orderBy: { startsAt: "asc" }, select: { id: true } });
  if (!next) throw new SeasonCalendarError("Schedule this edition's next season first.");
  const changed = await database.officialSeason.updateMany({ where: { id: next.id, gameEdition: currentEdition(), startsAt: { gt: new Date(Math.max(now.getTime(), Date.now())) } }, data: { rules: snapshotRules(rules, now, true) as unknown as Prisma.InputJsonValue } });
  if (changed.count !== 1) throw new SeasonCalendarError("The season has started. Schedule the next season to change its rules.");
  return rules.routes.length;
  });
}

/**
 * Schedules the next season (it ends the current one at `startsAt`). Replaces a next season that
 * has not started yet; never edits a season that already started.
 */
export async function scheduleNextSeason(database: Db, input: { name?: string | null; startsAt: Date; actorId: string }, now = new Date()): Promise<OfficialWindow> {
  const scheduled = await scheduleNextSeasonLocked(database, input, now);
  await refreshSeasonCalendar(database); // the duel and Clash clocks follow the new calendar at once, not at the next tick
  return scheduled;
}

async function scheduleNextSeasonLocked(database: Db, input: { name?: string | null; startsAt: Date; actorId: string }, now: Date): Promise<OfficialWindow> {
  if (!Number.isFinite(input.startsAt.getTime())) throw new SeasonCalendarError("Give the start as YYYY-MM-DD HH:MM.");
  if (input.startsAt <= now) throw new SeasonCalendarError("The new season must start in the future.");
  return mutateCalendar(database,now,async (database,now)=>{
  if (input.startsAt <= now) throw new SeasonCalendarError("The new season must start in the future.");
  const windows = await loadOfficialWindows(database);
  const current = officialWindowAt(windows, now);
  const pending = scheduledNext(windows, now);
  const number = pending?.number ?? (current?.number ?? 0) + 1;
  const name = (input.name?.trim() || `Season ${number}`).slice(0, 60);
  // Only one season can wait to start: re-scheduling replaces it.
  await database.officialSeason.deleteMany({ where: { gameEdition: currentEdition(), startsAt: { gt: now } } });
  await database.officialSeason.create({ data: { gameEdition: currentEdition(), number, name, startsAt: input.startsAt, createdBy: input.actorId,
    ...(pending?.rules ? { rules: pending.rules as unknown as Prisma.InputJsonValue } : {}) } });
  return { number, name, start: input.startsAt, end: null };
  });
}

/** Removes the season waiting to start; the current season then keeps running with no end. */
export async function cancelNextSeason(database: Db, now = new Date()): Promise<OfficialWindow | null> {
  const cancelled = await cancelNextSeasonLocked(database, now);
  if (cancelled) await refreshSeasonCalendar(database);
  return cancelled;
}

async function cancelNextSeasonLocked(database: Db, now: Date): Promise<OfficialWindow | null> {
  return mutateCalendar(database,now,async (database,now)=>{
  const pending = scheduledNext(await loadOfficialWindows(database), now);
  if (!pending) return null;
  await database.officialSeason.deleteMany({ where: { gameEdition: currentEdition(), startsAt: { gt: now } } });
  return pending;
  });
}

type RotationDb = Pick<PrismaClient, "guildSettings" | "dungeonSeason"> & Partial<Pick<PrismaClient,"$transaction">>;
type StartFn = (guildId: string, name: string, expectedId: string | null, endsAt: Date | undefined, rules: unknown, startsAt: Date) => Promise<unknown>;
export interface OfficialRotation { guildId: string; season: string; ended: string | null }

/**
 * One tick: moves every allowed guild into the official season that is running now. A guild that fails is reported (`failed`) and
 * tried again at the next tick; the others still move. Nothing moves without the backup, so a failed backup stops the whole tick.
 */
export async function rotateOfficialSeasons(database: RotationDb, windows: OfficialWindow[], now: Date, allows: (discordId: string) => boolean,
  backup: () => Promise<unknown>, start: StartFn,
  failed: (error: unknown, guildId: string) => void = (error, guildId) => console.error(`Dungeon season change failed (guild ${guildId})`, error)): Promise<OfficialRotation[]> {
  const window = officialWindowAt(windows, now);
  if (!window) return [];
  // Never seed guild seasons from local overrides or a changing code default.
  // A failed/malformed official snapshot must stop rotation until it is repaired.
  if (!window.rules) throw new Error("Official dungeon rules must be frozen before guild seasons can start.");
  const rows = await database.guildSettings.findMany({ where: { guild: { gameEdition: currentEdition() } }, select: { guildId: true, guild: { select: { discordId: true } } } });
  const rotated: OfficialRotation[] = [];
  let backedUp = false, backupFailed = false;
  const backupOnce = async () => {
    if (backedUp) return;
    try { await backup(); } catch (error) { backupFailed = true; throw error; }
    backedUp = true;
  };
  for (const row of rows) try {
    if (!allows(row.guild.discordId)) continue;
    const active = await database.dungeonSeason.findFirst({ where: { guildId: row.guildId, status: "ACTIVE" }, orderBy: { startsAt: "desc" } });
    // Already in this season: retain its history and only add missing shared routes.
    if (active && active.startsAt.getTime() >= window.start.getTime()) {
      // A scheduled next season can be moved or cancelled. Keep v2 ingestion's
      // event-time cutoff aligned with the authoritative calendar on every tick.
      if (currentIntegrityPolicy(active.ratingRules) && active.endsAt?.getTime() !== window.end?.getTime()) {
        await backupOnce();
        if (database.$transaction) await database.$transaction(async tx=>{
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${row.guildId},0))`;
          await lockDungeonCalendar(tx);
          const fresh = await tx.dungeonSeason.findFirst({where:{id:active.id,status:"ACTIVE"}});
          if (!fresh || !currentIntegrityPolicy(fresh.ratingRules)) return;
          const latest = officialWindowAt(await loadOfficialWindows(tx),fresh.startsAt);
          if (latest) await tx.dungeonSeason.update({where:{id:fresh.id},data:{endsAt:latest.end}});
        });
        else await database.dungeonSeason.update({ where: { id: active.id }, data: { endsAt: window.end } });
      }
      // Keep newly verified routes available to existing and late-joining guilds
      // alike, without changing any already-frozen target or historical score.
      const added = validBracketedRules(active.ratingRules) && addedRules(active.ratingRules, window.rules.rules);
      if (added) {
        await backupOnce();
        await database.dungeonSeason.update({ where: { id: active.id }, data: { ratingRules: added.rules as unknown as Prisma.InputJsonValue } });
      }
      continue;
    }
    await backupOnce();
    await start(row.guildId, window.name, active?.id ?? null, window.end && window.end > now ? window.end : undefined, window.rules.rules, window.start);
    rotated.push({ guildId: row.guildId, season: window.name, ended: active?.name ?? null });
  } catch (error) {
    if (backupFailed) throw error;
    failed(error, row.guildId);
  }
  return rotated;
}

/** The production rotation step: the normal locked, archived startSeason. */
export const startOfficialSeason = (database: Parameters<typeof startSeason>[0]): StartFn =>
  (guildId, name, expectedId, endsAt, rules, startsAt) => startSeason(database, guildId, name, expectedId, endsAt, rules, startsAt, true);
