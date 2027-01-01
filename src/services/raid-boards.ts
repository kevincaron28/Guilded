// Per-raid boards (December 2026): one board per raid (Barrow Deeps, Hyjal Summit, Onyxia's Lair and every raid the owner has
// confirmed a boss of), guilds ranked by bosses killed in that raid, then by who cleared it first. Each guild's line keeps its first
// kill of every boss with the kill time, the fight length (the addon's pull time, when it had one) and the raid group's make-up
// (class and role counts, from addons of 9.5.12 on). Built from the same kills as the public raid board (raid-progress.ts), so the
// approve-per-boss gate, the member-only trust and the opt-in for public runs hold here too.
//
// A full clear means every boss Guilded knows in that raid (RAID_CATALOG plus the owner's approvals): until the owner has confirmed
// the last boss, a guild that killed every known one shows as cleared. The page says so. A bonus boss (RAID_BONUS_BOSSES) counts as a
// kill and ranks a guild higher, but no full clear needs it.

/** Bosses a raid can be cleared without, by raid (instance id): the secret ones the game's own achievement leaves out. Barrow Deeps: Umbrinoth. */
export const RAID_BONUS_BOSSES: Readonly<Record<number, readonly number[]>> = { 3052: [3488] };
export const isBonusBoss = (instanceId: number, encounterId: number): boolean => RAID_BONUS_BOSSES[instanceId]?.includes(encounterId) ?? false;

export const RAID_ROLES = ["TANK", "HEALER", "DPS"] as const;
export type RaidRole = (typeof RAID_ROLES)[number];
export const RAID_CLASSES = ["WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "SHAMAN", "MAGE", "WARLOCK", "DRUID", "DEATHKNIGHT", "MONK", "DEMONHUNTER", "EVOKER"] as const;
export type RaidClass = (typeof RAID_CLASSES)[number];

/** The raid group at a kill: how many players of each class and role (only what the game told the addon). */
export interface RaidComposition { classes: Partial<Record<RaidClass, number>>; roles: Partial<Record<RaidRole, number>> }

const CLASS_SET = new Set<string>(RAID_CLASSES);
const ROLE_SET = new Set<string>(RAID_ROLES);

/**
 * A composition an upload (or a stored row) carries, cleaned: known class files and roles only, counts 1 to 40, at most 40 players
 * in all of each. Anything else gives undefined, never an error (the same rules as the companion's export, raidComposition).
 */
export function cleanComposition(value: unknown): RaidComposition | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const counts = (table: unknown, allowed: Set<string>) => {
    const out: Record<string, number> = {};
    if (!table || typeof table !== "object" || Array.isArray(table)) return out;
    let total = 0;
    for (const [name, count] of Object.entries(table as Record<string, unknown>)) {
      if (!allowed.has(name) || !Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > 40) continue;
      if (total + (count as number) > 40) continue;
      out[name] = count as number;
      total += count as number;
    }
    return out;
  };
  const classes = counts((value as { classes?: unknown }).classes, CLASS_SET);
  const roles = counts((value as { roles?: unknown }).roles, ROLE_SET);
  return Object.keys(classes).length || Object.keys(roles).length ? { classes, roles } : undefined;
}

export interface PerRaidKillInput { guildId: string; instanceId: number; instanceName: string; encounterId: number; bossName: string; killedAt: Date; durationSec?: number | null; composition?: unknown; reporters: number }
/** A guild's first kill of one boss in a raid. */
export interface RaidBossLine {
  encounterId: number; bossName: string; killedAt: Date; durationSec: number | null; composition: RaidComposition | null; reporters: number;
  /** The guild's fastest kill of this boss (seconds), any week. */
  bestSec?: number | null;
  /** Speed points for bestSec (raidSpeedPoints): 100 = the board's reference time, more is faster. */
  speed?: number | null;
}
export interface PerRaidRow<G> { guild: G; bosses: number; kills: RaidBossLine[]; /** Mean speed points over its timed bosses (Warcraft Logs style), or null with too few. */ speed?: number | null; /** When the last known boss fell, or null before a full clear. */ fullClearAt: Date | null; /** When the guild reached its boss count. */ progressAt: Date }
/** One boss of a raid over every guild of the board: how often it fell, how many guilds killed it, the first kill and the fastest. */
export interface RaidBossCount<G> { encounterId: number; bossName: string; kills: number; guilds: number; first: { guild: G; killedAt: Date }; bestSec: number | null }
export interface PerRaidBoard<G> { instanceId: number; instanceName: string; /** Bosses Guilded knows in this raid (the full clear count). */ knownBosses: number; rows: PerRaidRow<G>[]; /** Bosses killed at least once: the ones most guilds killed first. */ bossCounts: RaidBossCount<G>[] }

/** Pure: the raid's bosses, the ones most guilds killed on top, then the one that fell first. `killsOf` counts every kill, repeats included. */
function countBosses<G extends { name: string }>(rows: readonly PerRaidRow<G>[], killsOf: ReadonlyMap<number, number>): RaidBossCount<G>[] {
  const bosses = new Map<number, RaidBossCount<G>>();
  for (const row of rows) for (const line of row.kills) {
    const seen = bosses.get(line.encounterId);
    if (!seen) { bosses.set(line.encounterId, { encounterId: line.encounterId, bossName: line.bossName, kills: killsOf.get(line.encounterId) ?? 1, guilds: 1, first: { guild: row.guild, killedAt: line.killedAt }, bestSec: line.bestSec ?? null }); continue; }
    seen.guilds += 1;
    if (line.killedAt < seen.first.killedAt || (line.killedAt.getTime() === seen.first.killedAt.getTime() && row.guild.name.localeCompare(seen.first.guild.name) < 0)) seen.first = { guild: row.guild, killedAt: line.killedAt };
    if (line.bestSec && (!seen.bestSec || line.bestSec < seen.bestSec)) seen.bestSec = line.bestSec;
  }
  return [...bosses.values()].sort((a, b) => b.guilds - a.guilds || a.first.killedAt.getTime() - b.first.killedAt.getTime() || a.encounterId - b.encounterId);
}

/**
 * One board per raid. A boss counts once per guild whatever the difficulty; its line is the guild's first kill of it (the fight length
 * and group of a later kill fill in when the first kill has none). Guilds are ranked by bosses killed, then by the earlier full clear,
 * then by who reached their count first, then by name. Raids are in the order their first boss fell.
 */
export function buildPerRaidBoards<G extends { name: string }>(kills: readonly PerRaidKillInput[], guilds: ReadonlyMap<string, G>, knownBosses: ReadonlyMap<number, number>): PerRaidBoard<G>[] {
  const raids = new Map<number, { name: string; first: number; perGuild: Map<string, Map<number, RaidBossLine>>; killsOf: Map<number, number> }>();
  for (const kill of kills) {
    if (!guilds.has(kill.guildId)) continue;
    const raid = raids.get(kill.instanceId) ?? { name: kill.instanceName, first: kill.killedAt.getTime(), perGuild: new Map(), killsOf: new Map() };
    raids.set(kill.instanceId, raid);
    raid.first = Math.min(raid.first, kill.killedAt.getTime());
    raid.killsOf.set(kill.encounterId, (raid.killsOf.get(kill.encounterId) ?? 0) + 1);
    const mine = raid.perGuild.get(kill.guildId) ?? new Map<number, RaidBossLine>();
    raid.perGuild.set(kill.guildId, mine);
    const own = mine.get(kill.encounterId);
    const timed = kill.durationSec && kill.durationSec > 0 ? kill.durationSec : null;
    const line: RaidBossLine = { encounterId: kill.encounterId, bossName: kill.bossName, killedAt: kill.killedAt, durationSec: kill.durationSec ?? null,
      composition: cleanComposition(kill.composition) ?? null, reporters: kill.reporters, bestSec: timed };
    if (!own) { mine.set(kill.encounterId, line); continue; }
    const [first, later] = line.killedAt < own.killedAt ? [line, own] : [own, line];
    const best = [own.bestSec, timed].filter((n): n is number => typeof n === "number");
    mine.set(kill.encounterId, { ...first, durationSec: first.durationSec ?? later.durationSec, composition: first.composition ?? later.composition,
      bestSec: best.length ? Math.min(...best) : null });
  }
  return [...raids.entries()].sort((a, b) => a[1].first - b[1].first || a[0] - b[0]).map(([instanceId, raid]): PerRaidBoard<G> => {
    const known = knownBosses.get(instanceId) ?? 0;
    const rows = [...raid.perGuild.entries()].map(([guildId, mine]): PerRaidRow<G> => {
      const lines = [...mine.values()].sort((a, b) => a.killedAt.getTime() - b.killedAt.getTime() || a.encounterId - b.encounterId);
      const progressAt = lines[lines.length - 1]!.killedAt;
      const needed = lines.filter((line) => !isBonusBoss(instanceId, line.encounterId));
      return { guild: guilds.get(guildId)!, bosses: lines.length, kills: lines, fullClearAt: known > 0 && needed.length >= known ? needed[needed.length - 1]!.killedAt : null, progressAt };
    });
    scoreRaidSpeed(rows, known);
    rows.sort((a, b) => b.bosses - a.bosses
      || (a.fullClearAt?.getTime() ?? Infinity) - (b.fullClearAt?.getTime() ?? Infinity)
      || a.progressAt.getTime() - b.progressAt.getTime()
      || a.guild.name.localeCompare(b.guild.name));
    return { instanceId, instanceName: raid.name, knownBosses: Math.max(known, ...rows.map((row) => row.kills.filter((kill) => !isBonusBoss(instanceId, kill.encounterId)).length)), rows, bossCounts: countBosses(rows, raid.killsOf) };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Raid speed (owner, 10 December 2026: raid scoring like Raider.IO and Warcraft Logs). Progression stays the ranking, as on
// Raider.IO (bosses killed, then the earlier clear); speed is Warcraft Logs' guild speed idea from the fight lengths Guilded
// already has: each boss's reference time is the 5th fastest guild once five guilds have a timed kill (so one forged
// 1-second kill cannot set it), else the fastest, and never below a quarter of the median kill. Points = 100 x reference /
// the guild's best time, kept between 20 and 150. A guild's raid speed is the mean over its timed bosses, shown once it has
// timed at least half the raid's known bosses. Design: /mnt/project-files/roadmap-2026-12-10/20b-raid-scoring.md.

export const SPEED_MIN = 20, SPEED_MAX = 150;

/** The reference time of one boss from every guild's best time (seconds), or null with none. */
export function raidSpeedReference(bestTimes: readonly number[]): number | null {
  const times = bestTimes.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!times.length) return null;
  const median = times.length % 2 ? times[(times.length - 1) / 2]! : (times[times.length / 2 - 1]! + times[times.length / 2]!) / 2;
  const pick = times.length >= 5 ? times[4]! : times[0]!;
  return Math.max(pick, median * 0.25);
}

/** Speed points of one time against the reference: 100 at the reference, more is faster, 20 to 150. */
export function raidSpeedPoints(seconds: number, reference: number): number {
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round((100 * reference) / seconds)));
}

/** Fills each kill's `speed` and each row's `speed` (see above). */
export function scoreRaidSpeed<G>(rows: PerRaidRow<G>[], knownBosses: number): void {
  const perBoss = new Map<number, number[]>();
  for (const row of rows) for (const kill of row.kills) if (kill.bestSec) perBoss.set(kill.encounterId, [...(perBoss.get(kill.encounterId) ?? []), kill.bestSec]);
  const reference = new Map([...perBoss].map(([id, times]) => [id, raidSpeedReference(times)]));
  const needed = Math.max(1, Math.ceil(Math.max(knownBosses, 1) / 2));
  for (const row of rows) {
    const points: number[] = [];
    for (const kill of row.kills) {
      const ref = reference.get(kill.encounterId);
      kill.speed = kill.bestSec && ref ? raidSpeedPoints(kill.bestSec, ref) : null;
      if (kill.speed !== null) points.push(kill.speed);
    }
    row.speed = points.length >= needed ? Math.round(points.reduce((a, b) => a + b, 0) / points.length) : null;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Text shared by the website and Discord

type Lang = "en" | "fr";

/** A fight length: 4:05, or 1:02:09 past an hour. */
export function fightLength(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds < 1) return null;
  const s = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

const CLASS_NAMES: Record<RaidClass, { en: string; fr: string }> = {
  WARRIOR: { en: "Warrior", fr: "Guerrier" }, PALADIN: { en: "Paladin", fr: "Paladin" }, HUNTER: { en: "Hunter", fr: "Chasseur" },
  ROGUE: { en: "Rogue", fr: "Voleur" }, PRIEST: { en: "Priest", fr: "Prêtre" }, SHAMAN: { en: "Shaman", fr: "Chaman" },
  MAGE: { en: "Mage", fr: "Mage" }, WARLOCK: { en: "Warlock", fr: "Démoniste" }, DRUID: { en: "Druid", fr: "Druide" },
  DEATHKNIGHT: { en: "Death Knight", fr: "Chevalier de la mort" }, MONK: { en: "Monk", fr: "Moine" },
  DEMONHUNTER: { en: "Demon Hunter", fr: "Chasseur de démons" }, EVOKER: { en: "Evoker", fr: "Évocateur" }
};
const ROLE_NAMES: Record<RaidRole, { en: [string, string]; fr: [string, string] }> = {
  TANK: { en: ["tank", "tanks"], fr: ["tank", "tanks"] },
  HEALER: { en: ["healer", "healers"], fr: ["heal", "heals"] },
  DPS: { en: ["damage", "damage"], fr: ["DPS", "DPS"] }
};

/** "2 tanks, 5 healers, 13 damage" (roles the game reported), or null. */
export function rolesText(comp: RaidComposition | null | undefined, lang: Lang): string | null {
  if (!comp) return null;
  const parts = RAID_ROLES.filter((role) => comp.roles[role]).map((role) => `${comp.roles[role]} ${ROLE_NAMES[role][lang][comp.roles[role] === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(", ") : null;
}

/** "Priest 5, Warrior 3, Mage 2" (most first), or null. */
export function classesText(comp: RaidComposition | null | undefined, lang: Lang): string | null {
  if (!comp) return null;
  const parts = RAID_CLASSES.filter((name) => comp.classes[name]).sort((a, b) => comp.classes[b]! - comp.classes[a]! || RAID_CLASSES.indexOf(a) - RAID_CLASSES.indexOf(b))
    .map((name) => `${CLASS_NAMES[name][lang]} ${comp.classes[name]}`);
  return parts.length ? parts.join(", ") : null;
}

/** The address of one raid's board. */
export const raidBoardPath = (instanceId: number) => `/leaderboards/raids/${instanceId}/`;

/** The per-raid boards as raids.json shows them (additive: the older fields of raids.json stay as they were). */
export function perRaidJson<G extends { name: string; slug: string | null; faction?: string | null }>(boards: readonly PerRaidBoard<G>[]): Record<string, unknown>[] {
  return boards.map((board) => ({
    instanceId: board.instanceId, instance: board.instanceName, knownBosses: board.knownBosses, path: raidBoardPath(board.instanceId),
    guilds: board.rows.slice(0, 100).map((row, index) => ({
      rank: index + 1, name: row.guild.name, slug: row.guild.slug, faction: row.guild.faction ?? null, bosses: row.bosses,
      fullClearAt: row.fullClearAt?.toISOString() ?? null, progressAt: row.progressAt.toISOString(), speed: row.speed ?? null,
      kills: row.kills.map((kill) => ({ encounterId: kill.encounterId, boss: kill.bossName, killedAt: kill.killedAt.toISOString(), durationSec: kill.durationSec,
        bestSec: kill.bestSec ?? null, speed: kill.speed ?? null, composition: kill.composition, confirmedBy: kill.reporters }))
    }))
  }));
}

/**
 * The Discord embed fields of the per-raid boards: one field per raid (at most `maxRaids`), its top guilds, and the caller's guild
 * with its bosses (kill date, fight length) when it is on that board. Values stay under Discord's 1024 characters.
 */
export function perRaidEmbedFields<G extends { id: string; name: string }>(boards: readonly PerRaidBoard<G>[], lang: Lang, options: { ownGuildId?: string | null; top?: number; maxRaids?: number } = {}): { name: string; value: string }[] {
  const fr = lang === "fr";
  const top = options.top ?? 5;
  const date = (d: Date) => `<t:${Math.floor(d.getTime() / 1000)}:d>`;
  const clean = (text: string) => text.replace(/[*_~`|>\\[\]<@#]/gu, " ").replace(/\s+/gu, " ").trim();
  const guildLine = (row: PerRaidRow<G>, rank: number, knownBosses: number) => `${rank}. **${clean(row.guild.name)}** ${row.bosses}/${Math.max(row.bosses, knownBosses)}`
    + (row.fullClearAt ? ` · ${fr ? "nettoyé le" : "cleared"} ${date(row.fullClearAt)}` : ` · ${date(row.progressAt)}`)
    + (row.speed ? ` · ${fr ? "vitesse" : "speed"} ${row.speed}` : "");
  return boards.slice(0, options.maxRaids ?? 8).map((board) => {
    const lines = board.rows.slice(0, top).map((row, index) => guildLine(row, index + 1, board.knownBosses));
    const ownIndex = options.ownGuildId ? board.rows.findIndex((row) => row.guild.id === options.ownGuildId) : -1;
    if (ownIndex >= top) lines.push(`…\n${guildLine(board.rows[ownIndex]!, ownIndex + 1, board.knownBosses)}`);
    if (ownIndex >= 0) {
      lines.push(fr ? "__Ta guilde__" : "__Your guild__");
      for (const kill of board.rows[ownIndex]!.kills) {
        const length = fightLength(kill.bestSec ?? kill.durationSec);
        lines.push(`• ${clean(kill.bossName)} · ${date(kill.killedAt)}${length ? ` · ${length}` : ""}`);
      }
    }
    let value = "";
    for (const line of lines) {
      if (value.length + line.length + 1 > 1000) { value += "\n…"; break; }
      value += (value ? "\n" : "") + line;
    }
    const total = board.rows.length;
    return { name: `${clean(board.instanceName)} · ${total} ${fr ? (total === 1 ? "guilde" : "guildes") : (total === 1 ? "guild" : "guilds")}`.slice(0, 256), value: value || "—" };
  });
}
