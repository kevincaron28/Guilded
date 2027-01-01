// Trash Pull's weekly crypt race (docs/plans/TRASH_PULL_RACE.md): one crypt a week with one class for everyone. Practice is free, ten
// tries count, and the best three are added up (one run is too random to name a winner). Every player with the game's own online account
// takes part, over the hub's socket (trash-pull-hub.ts). The bot draws the week's crypt when the week starts, so nobody can play it early,
// and never trusts a score: it replays the log, refuses a copied run and one shorter than the time it was played in.
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { ENGINE_VERSION, HEROES, createWeeklyCrypt, dayKey, decodeLog, encodeLog, nextDayAt, replay, scoreOf, type HeroId } from "./daily-run-engine.js";
import { openingOf, tooFast } from "./run-checks.js";

/** The first race: the Monday after the 2 February update (Kevin, 26 December 2026: "Plan it for Feb 2"). */
export const FIRST_RACE = "2027-02-08";
export const RACE_TRIES = 10;
/** How many of a player's tries are added up. */
export const RACE_BEST = 3;
const ROWS = 50;
/** A try begun before the week ends may still come in for this long after it. */
const GRACE_MS = 2 * 3_600_000;
const WEEK_MS = 7 * 86_400_000;
/** Weeks of tries and results kept. */
const KEEP_WEEKS = 8;

export interface Race { week: string; seed: number; hero: HeroId }
export interface RaceTry { id: string; week: string; playerId: string; n: number; startedAt: Date; score: number | null }
/** A player's place in a week: their best scores, best first, and the sum. `at`: when they reached it (the first to a total stays ahead). */
export interface RaceEntry { week: string; playerId: string; best: number[]; total: number; at: Date }

export interface RaceStore {
  race(week: string): Promise<Race | null>;
  /** Keeps the week's race; when two are made at once, the first stays. */
  addRace(race: Race): Promise<void>;
  tries(week: string, playerId: string): Promise<RaceTry[]>;
  /** False when the player already has a try with this number. */
  addTry(t: Omit<RaceTry, "score">): Promise<boolean>;
  tryById(id: string): Promise<RaceTry | null>;
  /** Scores a try once. */
  endTry(id: string, score: number, opening: string | null): Promise<void>;
  /** Whether a scored try of the week opens like this. */
  played(week: string, opening: string): Promise<boolean>;
  entry(week: string, playerId: string): Promise<RaceEntry | null>;
  putEntry(e: RaceEntry): Promise<void>;
  top(week: string, count: number): Promise<RaceEntry[]>;
  /** How many players are ahead of this entry, and how many race. */
  ahead(e: RaceEntry): Promise<number>;
  players(week: string): Promise<number>;
  /** Drops every race before this week. */
  prune(before: string): Promise<void>;
  forget(playerId: string): Promise<void>;
}

/** The Monday (YYYY-MM-DD) of a moment's Dungeon day: a race turns with the daily crypt. The phone's own weekKey (game/weeklyCrypt.ts) says the same. */
export function raceWeek(now: Date): string {
  const d = new Date(`${dayKey(now)}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}
const shift = (week: string, weeks: number): string => new Date(Date.parse(`${week}T00:00:00Z`) + weeks * WEEK_MS).toISOString().slice(0, 10);
/** When a race's week is over. */
export const raceEnds = (week: string): number => nextDayAt(shift(week, 1)) - 86_400_000;

/** Off until TRASH_PULL_RACE=on, and never before the first race. */
export const raceOpen = (now: Date, env: NodeJS.ProcessEnv = process.env): boolean =>
  (env["TRASH_PULL_RACE"] ?? "off").trim().toLowerCase() === "on" && raceWeek(now) >= FIRST_RACE;

export type RaceRefusal = "closed" | "version" | "tries" | "late" | "invalid" | "copy" | "clock";
export interface RaceView {
  week: string; seed: number; hero: HeroId; v: number; ends: number;
  tries: number; max: number; best: number[]; total: number; place: number | null; players: number;
  rows: { id: string; name: string; tag: string; total: number; me: boolean; friend: boolean }[];
  /** How I did in the week before, for its title. */
  last: { week: string; place: number; players: number; runs: number } | null;
}
type Names = (ids: string[]) => Promise<{ id: string; name: string; tag: string }[]>;

export class RaceService {
  constructor(private readonly store: RaceStore, private readonly names: Names, private readonly options: { now?: () => number; open?: (now: Date) => boolean } = {}) {}

  private now(): Date { return new Date((this.options.now ?? Date.now)()); }
  open(): boolean { return (this.options.open ?? raceOpen)(this.now()); }
  forget(playerId: string): Promise<void> { return this.store.forget(playerId); }

  /** The week's race, drawn by the first phone that asks: a crypt nobody could know before, and another class than last week's. */
  private async race(week: string): Promise<Race> {
    const made = await this.store.race(week);
    if (made) return made;
    const before = (await this.store.race(shift(week, -1)))?.hero, heroes = HEROES.filter((h) => h.id !== before);
    await this.store.addRace({ week, seed: randomBytes(4).readUInt32BE(0) >>> 1 || 1, hero: heroes[randomBytes(4).readUInt32BE(0) % heroes.length]!.id });
    await this.store.prune(shift(week, -KEEP_WEEKS));
    return (await this.store.race(week))!;
  }

  async view(playerId: string, friends: ReadonlySet<string>): Promise<RaceView | null> {
    if (!this.open()) return null;
    const week = raceWeek(this.now()), race = await this.race(week), before = shift(week, -1);
    const [tries, mine, top, players, old] = await Promise.all([this.store.tries(week, playerId), this.store.entry(week, playerId), this.store.top(week, ROWS), this.store.players(week), this.store.entry(before, playerId)]);
    const names = new Map((await this.names(top.map((e) => e.playerId))).map((p) => [p.id, p]));
    return {
      ...race, v: ENGINE_VERSION, ends: raceEnds(week), tries: tries.length, max: RACE_TRIES, best: mine?.best ?? [], total: mine?.total ?? 0,
      place: mine ? await this.store.ahead(mine) + 1 : null, players,
      rows: top.flatMap((e) => { const p = names.get(e.playerId); return p ? [{ id: p.id, name: p.name, tag: p.tag, total: e.total, me: e.playerId === playerId, friend: friends.has(e.playerId) }] : []; }),
      last: old ? { week: before, place: await this.store.ahead(old) + 1, players: await this.store.players(before), runs: old.best.length } : null
    };
  }

  /** Begins a try that counts. It is used from here on, finished or not, so a bad start can't be thrown away. */
  async start(playerId: string, version: unknown): Promise<{ id: string; race: Race } | RaceRefusal> {
    if (!this.open()) return "closed";
    if (version !== ENGINE_VERSION) return "version";
    const now = this.now(), race = await this.race(raceWeek(now)), used = (await this.store.tries(race.week, playerId)).length;
    if (used >= RACE_TRIES) return "tries";
    const id = randomBytes(12).toString("hex");
    return await this.store.addTry({ id, week: race.week, playerId, n: used + 1, startedAt: now }) ? { id, race } : "tries";
  }

  /** Scores a try from its log. The same try sent again answers the same score. */
  async finish(playerId: string, id: unknown, text: unknown): Promise<{ score: number } | RaceRefusal> {
    const t = typeof id === "string" && /^[a-f0-9]{24}$/.test(id) ? await this.store.tryById(id) : null;
    if (!t || t.playerId !== playerId) return "invalid";
    if (t.score !== null) return { score: t.score };
    const now = this.now(), race = await this.store.race(t.week), log = decodeLog(text);
    if (!race || now.getTime() > raceEnds(t.week) + GRACE_MS) return "late";
    if (log && tooFast(log, t.startedAt, now)) return "clock";
    // from here on the try is over, whatever the answer: a log is replayed once
    const run = log?.v === ENGINE_VERSION && log.hero === race.hero ? replay(race.seed, log, createWeeklyCrypt) : null;
    if (!run) { await this.store.endTry(t.id, 0, null); return "invalid"; }
    const opening = openingOf(encodeLog(run.log));
    if (opening && await this.store.played(t.week, opening)) { await this.store.endTry(t.id, 0, null); return "copy"; }
    const score = scoreOf(run);
    await this.store.endTry(t.id, score, opening);
    const best = (await this.store.tries(t.week, playerId)).map((x) => x.score ?? 0).filter((n) => n > 0).sort((a, b) => b - a).slice(0, RACE_BEST);
    const total = best.reduce((n, x) => n + x, 0), old = await this.store.entry(t.week, playerId);
    if (total > (old?.total ?? 0)) await this.store.putEntry({ week: t.week, playerId, best, total, at: now });
    return { score };
  }
}

const before = (a: RaceEntry, b: RaceEntry): number => b.total - a.total || a.at.getTime() - b.at.getTime();

export class MemoryRaceStore implements RaceStore {
  readonly races = new Map<string, Race>();
  readonly tryRows = new Map<string, RaceTry & { opening: string | null }>();
  readonly entries = new Map<string, RaceEntry>();
  private of(week: string): RaceEntry[] { return [...this.entries.values()].filter((e) => e.week === week).sort(before); }
  async race(week: string) { return this.races.get(week) ?? null; }
  async addRace(race: Race) { if (!this.races.has(race.week)) this.races.set(race.week, race); }
  async tries(week: string, playerId: string) { return [...this.tryRows.values()].filter((t) => t.week === week && t.playerId === playerId); }
  async addTry(t: Omit<RaceTry, "score">) {
    if ((await this.tries(t.week, t.playerId)).some((x) => x.n === t.n)) return false;
    this.tryRows.set(t.id, { ...t, score: null, opening: null });
    return true;
  }
  async tryById(id: string) { return this.tryRows.get(id) ?? null; }
  async endTry(id: string, score: number, opening: string | null) { const t = this.tryRows.get(id); if (t && t.score === null) Object.assign(t, { score, opening }); }
  async played(week: string, opening: string) { return [...this.tryRows.values()].some((t) => t.week === week && t.opening === opening); }
  async entry(week: string, playerId: string) { return this.entries.get(`${week}>${playerId}`) ?? null; }
  async putEntry(e: RaceEntry) { this.entries.set(`${e.week}>${e.playerId}`, e); }
  async top(week: string, count: number) { return this.of(week).slice(0, count); }
  async ahead(e: RaceEntry) { return this.of(e.week).filter((x) => x.playerId !== e.playerId && before(x, e) < 0).length; }
  async players(week: string) { return this.of(week).length; }
  async prune(week: string) {
    for (const k of this.races.keys()) if (k < week) this.races.delete(k);
    for (const [k, t] of this.tryRows) if (t.week < week) this.tryRows.delete(k);
    for (const [k, e] of this.entries) if (e.week < week) this.entries.delete(k);
  }
  async forget(playerId: string) {
    for (const [k, t] of this.tryRows) if (t.playerId === playerId) this.tryRows.delete(k);
    for (const [k, e] of this.entries) if (e.playerId === playerId) this.entries.delete(k);
  }
}

const TRY = { id: true, week: true, playerId: true, n: true, startedAt: true, score: true } as const;

export class PrismaRaceStore implements RaceStore {
  constructor(private readonly db: PrismaClient) {}
  async race(week: string) {
    const r = await this.db.trashPullRace.findUnique({ where: { week } });
    return r ? { week: r.week, seed: r.seed, hero: r.hero as HeroId } : null;
  }
  async addRace(race: Race) { await this.db.trashPullRace.createMany({ data: [race], skipDuplicates: true }); }
  async tries(week: string, playerId: string) { return this.db.trashPullRaceTry.findMany({ where: { week, playerId }, select: TRY }); }
  async addTry(t: Omit<RaceTry, "score">) { return (await this.db.trashPullRaceTry.createMany({ data: [t], skipDuplicates: true })).count === 1; }
  async tryById(id: string) { return this.db.trashPullRaceTry.findUnique({ where: { id }, select: TRY }); }
  async endTry(id: string, score: number, opening: string | null) { await this.db.trashPullRaceTry.updateMany({ where: { id, score: null }, data: { score, opening } }); }
  async played(week: string, opening: string) { return !!await this.db.trashPullRaceTry.findFirst({ where: { week, opening }, select: { id: true } }); }
  async entry(week: string, playerId: string) { return this.db.trashPullRaceEntry.findUnique({ where: { week_playerId: { week, playerId } } }); }
  async putEntry(e: RaceEntry) {
    const { week, playerId, ...data } = e;
    await this.db.trashPullRaceEntry.upsert({ where: { week_playerId: { week, playerId } }, create: e, update: data });
  }
  async top(week: string, count: number) { return this.db.trashPullRaceEntry.findMany({ where: { week }, orderBy: [{ total: "desc" }, { at: "asc" }], take: count }); }
  async ahead(e: RaceEntry) { return this.db.trashPullRaceEntry.count({ where: { week: e.week, OR: [{ total: { gt: e.total } }, { total: e.total, at: { lt: e.at } }] } }); }
  async players(week: string) { return this.db.trashPullRaceEntry.count({ where: { week } }); }
  async prune(week: string) {
    const old = { where: { week: { lt: week } } };
    await this.db.$transaction([this.db.trashPullRaceTry.deleteMany(old), this.db.trashPullRaceEntry.deleteMany(old), this.db.trashPullRace.deleteMany(old)]);
  }
  async forget(playerId: string) {
    await this.db.$transaction([this.db.trashPullRaceTry.deleteMany({ where: { playerId } }), this.db.trashPullRaceEntry.deleteMany({ where: { playerId } })]);
  }
}
