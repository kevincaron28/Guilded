import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { escapeHtml, link, utcDateTime } from "./web-layout.js";
import { factionTag, guildFactions } from "./guild-faction.js";
import { inGameGuildNames } from "./in-game-guild-name.js";
import { joinStrip } from "./join-cta.js";
import { breadcrumbs } from "./site-header.js";
import { localizedHref } from "../../site/nav.mjs";
import { RAID_PRESETS } from "./raid-presets.js";
import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { HUB_CSS, boardMatch, boardQueryField, boardQueryNote, hubTabs, readBoardQuery } from "./leaderboard-hub.js";
import { BOARD_CSS, boardBar, boardHead, filterFold, pickMenu, rankList, type RankRow } from "./leaderboard-board.js";
import type { WebContext, WebKit, WebRoute } from "./web-app.js";
import { characterKey, foreverNameMatches } from "../../companion/character-identity.mjs";
import { buildPerRaidBoards, classesText, cleanComposition, fightLength, isBonusBoss, perRaidJson, RAID_BONUS_BOSSES, raidBoardPath, rolesText, type PerRaidBoard, type RaidComposition } from "./raid-boards.js";
import { guildEdition } from "./game-edition.js";

// Raid progress (9 December 2026, WoW Forever's first raids). Members' addons record boss kills inside raid instances
// (addon Modules/RaidProgress.lua); companions upload them; this file stores them and ranks guilds on a public board:
// most bosses killed first, then the earlier last kill. "First kills" (worldFirsts in the JSON, kept for the phone app) are the earliest kill of each boss among the guilds on this board: never the game's real world firsts.
//
// Trust follows the dungeon runs (docs/plans/RUN_TRUST_2026-11-10.md and docs/PUBLIC_SCORE_INTEGRITY*.md): a signed-in member's upload
// counts; an unsigned companion's counts only when its own reported character is one of the kill's guild members; a kill needs a real
// guild raid group (at least 40 % of the raid, three or more, are guild members), a believable time, and is capped per guild and day.
// One report is enough (no two-witness rule); more reporters only raise the "confirmed by N" count. Only guilds that publish their
// dungeon runs (/mod leaderboard) appear on the public board.
//
// Forgery rules (audit 2 December 2026, finding #1: a device key alone could invent kills for any guild, with its own text):
// - a kill must name the guild's own characters (in-game roster or linked): one for a paired member's upload, three for a device,
//   whose own character must be one of them; a device claimed (Discord sign-in) by a member of the guild counts as that member;
// - kills before RAIDS_OPEN_AT, and bosses missing from a raid RAID_CATALOG knows, are refused;
// - only valid member kills of a known boss (RAID_CATALOG, or one the owner approved: RaidBossKnown) reach the public board, under
//   the known names and never the text an upload sent; device kills stay inside the guild (weekly records, guild feed);
// - every name an upload sends is cleaned (plainText); officers (/lead raid-kills) and the bot owner (/guilded-raidkills) void a kill.

/** The first raids open at this instant: 9 December 2026 15:00 Pacific = 23:00 UTC, the Season 2 start. Before it the board shows its "raids open" empty state. */
export const RAIDS_OPEN_AT = new Date(Date.UTC(2026, 11, 9, 23, 0, 0));

const same = (name: string) => ({ en: name, fr: name });

/**
 * Raid and boss names the bot knows by id (the Forever client's achievement data, build 1.60.1.71139:
 * docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md). A raid listed here refuses every encounter id it does not list, so a raid is listed
 * only once every one of its encounter ids is known. Kills in a raid not listed yet are stored but kept off the public board until the owner approves the boss (/guilded-raidkills approve), which needs no deploy.
 * 31 Dec 2026: Barrow Deeps' secret ninth boss is 3488 (Umbrinoth: raise Sonya Darkhallow after her fight); until then the bot refused its kills. He is a
 * bonus (RAID_BONUS_BOSSES in raid-boards.ts): his kill counts, a full clear does not need him. Hyjal Summit's last three ids are known too (3337, 3343,
 * 3344), so it is listed. Names are the achievement's; the client calls four encounters otherwise (3485 Torment of the Sayaad, 3340 Sylvestris and
 * Stormwraith, 3341 Priestess of the Eclipse, 3342 The Restoration of Ala'ro), and guides and logs keep the names below.
 * If a hotfix renumbers a listed raid, its kills show as "unknown-boss" refusals: remove the raid here and approve by hand.
 */
export const RAID_CATALOG: Record<number, { name: { en: string; fr: string }; bosses: Record<number, { en: string; fr: string }> }> = {
  3052: { name: same("Barrow Deeps"), bosses: {
    3491: same("Chillhowl"), 3486: same("Elder Tangleclaw"), 3489: same("Khalith the Dreadspinner"), 3483: same("Well of Sorrow"),
    3484: same("Amethrax"), 3487: same("Del'lynar Songwood"), 3485: same("Ravus and Darlissa"), 3490: same("Sonya Darkhallow"),
    3488: same("Umbrinoth")
  } },
  2981: { name: same("Hyjal Summit"), bosses: {
    3337: same("Bandalar"), 3338: same("Old Gloomlurker"), 3339: same("Time-Lost Battalion"), 3340: same("Sylvestris Dusksong"), 3341: same("Anara Chillwind"),
    3342: same("Elder Minderel"), 3343: same("Tracker Stillwind"), 3344: same("Ancient of Decay"), 3345: same("Gharalis the Abyssal"), 3346: same("Kathris the Haunted"),
    3347: same("Council of Thorns"), 3348: same("Nythus the Dreambound"), 3349: same("The Wild King")
  } },
  249: { name: same("Onyxia's Lair"), bosses: { 1084: same("Onyxia") } }
};

/**
 * Names known for raids that cannot be listed in RAID_CATALOG yet (some encounter ids are still unknown). They never let a kill
 * through by themselves: /guilded-raidkills shows them beside an unknown boss, and approve uses them when no name is typed. None since 31 Dec 2026
 * (Hyjal Summit moved to the catalog); the next raids start here.
 */
export const RAID_NAME_HINTS: Record<number, { name: string; bossCount: number; bosses: Record<number, string> }> = {
  // 13 bosses (the client's achievement 64019). The 3 without a known id (Bandalar, Ancient of Decay, Tracker Stillwind) keep the game's own name.
  2981: { name: "Hyjal Summit", bossCount: 13, bosses: {
    3339: "Time-Lost Battalion", 3340: "Sylvestris Dusksong", 3342: "Elder Minderel", 3345: "Gharalis the Abyssal",
    3347: "Council of Thorns", 3348: "Nythus the Dreambound", 3349: "The Wild King",
    // 10 Dec 2026 audit: third-party progress links (wowforeverprogress.com) and Warcraft Logs' Forever site; confirm on a first kill
    3338: "Old Gloomlurker", 3341: "Anara Chillwind", 3346: "Kathris the Haunted"
  } }
};

/** The player count of each raid (Blizzard, 20 October 2026): the difficulty shown when the game sends an id the bot has no name for. */
export const RAID_SIZES: Record<number, number> = { 3052: 10, 2981: 20, 249: 40 };

/** Difficulty names shown publicly, by the game's difficulty id (the name an upload sends is never shown on the public board). */
const DIFFICULTY_NAMES: Record<number, { en: string; fr: string }> = {
  3: { en: "10 players", fr: "10 joueurs" }, 4: { en: "25 players", fr: "25 joueurs" }, 9: { en: "40 players", fr: "40 joueurs" },
  148: { en: "20 players", fr: "20 joueurs" }, 175: { en: "10 players", fr: "10 joueurs" }, 176: { en: "25 players", fr: "25 joueurs" }
};

/** The difficulty shown publicly: the name of a known difficulty id, else the raid's own size (a new raid may send a new id), else none. */
export function difficultyName(difficultyId: number, instanceId: number, lang: "en" | "fr"): string | null {
  const known = DIFFICULTY_NAMES[difficultyId]?.[lang];
  if (known) return known;
  const size = RAID_SIZES[instanceId];
  return size ? (lang === "fr" ? `${size} joueurs` : `${size} players`) : null;
}

const MIN_GUILD_SHARE = 0.4;
const MIN_GUILD_MEMBERS = 3;
const MAX_FUTURE_MS = 10 * 60_000;
const MAX_AGE_MS = 45 * 86_400_000;
const SAME_KILL_MS = 15 * 60_000;
export const KILLS_PER_GUILD_PER_DAY = 200;
/** Device kills have their own, smaller daily room, so forged device kills cannot use up the room of real ones. */
export const DEVICE_KILLS_PER_GUILD_PER_DAY = 30;
/** The guild's own names (roster or linked) a kill must carry: a paired member's upload, an unsigned device's. */
export const KNOWN_NAMES_NEEDED = { member: 1, device: MIN_GUILD_MEMBERS } as const;
const clean = (max: number) => z.string().trim().min(1).max(max).refine((value) => !value.includes("|") && Array.from(value).every((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127));

/**
 * Text an upload sends, made safe to store and show anywhere (website, Discord, phone): no control or format characters, no links,
 * no markup or Discord syntax (`<>@#*_~|[]{}\` and backticks), spaces collapsed, at most `max` characters.
 */
export function plainText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, " ")
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/giu, " ")
    .replace(/(?:www\.|discord\.gg\/)\S*/giu, " ")
    .replace(/[<>@#*_~|`[\]\\{}]/gu, " ")
    .replace(/\s+/gu, " ").trim().slice(0, max).trim();
}

const killSchema = z.object({
  ref: clean(80),
  instanceId: z.number().int().min(1).max(1_000_000),
  instance: clean(60).transform((value) => plainText(value, 60)).refine((value) => value.length > 0),
  encounterId: z.number().int().min(1).max(10_000_000),
  boss: z.string().trim().max(60).optional().default("").transform((value) => plainText(value, 60)),
  difficultyId: z.number().int().min(0).max(1000).optional().default(0),
  difficulty: z.string().trim().max(30).transform((value) => plainText(value, 30) || undefined).optional(),
  groupSize: z.number().int().min(1).max(40),
  guildCount: z.number().int().min(0).max(40),
  guildNames: z.array(z.string().trim().min(1).max(40)).max(40).optional().default([])
    .transform((names) => names.map((name) => plainText(name, 40)).filter(Boolean)),
  at: z.number().int().min(1_600_000_000).max(4_000_000_000),
  durationSec: z.number().int().min(1).max(21_600).optional(),
  reporter: z.string().trim().max(40).optional(),
  // (9.5.12 addon) The raid group's class and role counts at the kill. Optional; a malformed one is dropped, never the kill.
  comp: z.unknown().transform((value): RaidComposition | undefined => cleanComposition(value)).optional()
});
export type RaidKillUpload = z.infer<typeof killSchema>;

/** A cleaned composition as Prisma's JSON input (it is plain counts by name). */
const compositionJson = (comp: RaidComposition) => comp as unknown as Record<string, Record<string, number>>;

/** Rows that pass the shape check; the rest are dropped one by one (a bad row never rejects an upload). */
export function parseRaidKills(raw: unknown[]): RaidKillUpload[] {
  const out: RaidKillUpload[] = [];
  for (const row of raw.slice(0, 60)) {
    const parsed = killSchema.safeParse(row);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/** A character name as the roster stores it (forever: the character part, lowercase, NFC). */
const key = (value: string) => String(characterKey(plainText(value, 40), "", "forever"));
/** The same name key, for the raid chat cards (raid-cheers.ts) to match a kill's names to linked characters. */
export const raidNameKey = key;

export type RaidKillTrust = "member" | "device";
export type RaidKillRefusal = "future" | "old" | "before-open" | "unknown-boss" | "not-guild-raid" | "reporter-not-in-kill" | "no-known-member";
export type RaidKillVerdict = { ok: true } | { ok: false; reason: RaidKillRefusal };

/** A raid RAID_CATALOG knows refuses every encounter id it does not list; a raid it does not know yet is stored and kept off the public board. */
export function bossAllowed(instanceId: number, encounterId: number, catalog = RAID_CATALOG): boolean {
  const raid = catalog[instanceId];
  return !raid || Object.hasOwn(raid.bosses, encounterId);
}

/** The kill's names that are the guild's own characters (in-game roster or linked), by the roster's name rule (a first name alone matches one full name). */
export function knownNamesIn(kill: Pick<RaidKillUpload, "guildNames">, known: ReadonlySet<string>): string[] {
  const index = nameIndex(known);
  return [...new Set(kill.guildNames.map(key))].filter((name) => {
    if (!name) return false;
    if (known.has(name)) return true;
    // foreverSameName's loose rule, from an index instead of a scan per name: a first name alone matches exactly one full name,
    // and a full name matches a stored first name.
    const first = name.split(" ")[0]!;
    return name.includes(" ") ? index.short.has(first) && foreverNameMatches([first], name, (item: string) => item).length > 0 : index.firstCount.get(name) === 1;
  });
}
const indexes = new WeakMap<ReadonlySet<string>, { short: Set<string>; firstCount: Map<string, number> }>();
function nameIndex(known: ReadonlySet<string>) {
  let index = indexes.get(known);
  if (!index) {
    index = { short: new Set(), firstCount: new Map() };
    for (const name of known) {
      if (!name.includes(" ")) index.short.add(name);
      else { const first = name.split(" ")[0]!; index.firstCount.set(first, (index.firstCount.get(first) ?? 0) + 1); }
    }
    indexes.set(known, index);
  }
  return index;
}

/**
 * The plausibility and trust rules for one kill. `reporterKeys` are the names the uploader may speak for (an unsigned device's own
 * characters); `known` the guild's own characters (in-game roster and linked). Without `known` the membership rule is not checked
 * (applyRaidKills always passes it).
 */
export function checkRaidKill(kill: RaidKillUpload, now: Date, trust: RaidKillTrust, reporterKeys: ReadonlySet<string> = new Set(), known?: ReadonlySet<string>, opensAt = RAIDS_OPEN_AT): RaidKillVerdict {
  const killedAt = kill.at * 1000;
  if (killedAt > now.getTime() + MAX_FUTURE_MS) return { ok: false, reason: "future" };
  if (killedAt < opensAt.getTime()) return { ok: false, reason: "before-open" };
  if (killedAt < now.getTime() - MAX_AGE_MS) return { ok: false, reason: "old" };
  if (!bossAllowed(kill.instanceId, kill.encounterId)) return { ok: false, reason: "unknown-boss" };
  if (kill.guildCount < Math.max(MIN_GUILD_MEMBERS, Math.ceil(kill.groupSize * MIN_GUILD_SHARE)) || kill.guildCount > kill.groupSize) return { ok: false, reason: "not-guild-raid" };
  const names = new Set(kill.guildNames.map(key));
  const own = [...reporterKeys].map(key).filter((name) => names.has(name));
  if (trust === "device" && !own.length) return { ok: false, reason: "reporter-not-in-kill" };
  if (known) {
    if (knownNamesIn(kill, known).length < KNOWN_NAMES_NEEDED[trust]) return { ok: false, reason: "no-known-member" };
    // A device speaks only for its own character, and only when that character is one of the guild's.
    if (trust === "device" && !own.some((name) => knownNamesIn({ guildNames: [name] }, known).length)) return { ok: false, reason: "no-known-member" };
  }
  return { ok: true };
}

type KnownNamesDb = { guildRosterEntry: { findMany: (args: never) => Promise<{ nameKey: string }[]> }; character: { findMany: (args: never) => Promise<{ name: string }[]> } };

/** The guild's own characters: its in-game roster (members still in the guild) and the characters its members linked. */
export async function guildKnownNames(db: KnownNamesDb, guildId: string): Promise<Set<string>> {
  const edition = await guildEdition(db, guildId);
  const [roster, linked] = await Promise.all([
    db.guildRosterEntry.findMany({ where: { guildId, gameEdition: edition, inGuild: true }, select: { nameKey: true }, take: 5000 } as never),
    db.character.findMany({ where: { member: { guildId } }, select: { name: true }, take: 5000 } as never)
  ]);
  // Another WoW version's roster keys carry the realm ("name-realm"); a kill names the character alone.
  const rosterNames = roster.flatMap((row) => edition === "forever" ? [row.nameKey] : [row.nameKey, row.nameKey.split("-")[0] ?? ""]);
  return new Set([...rosterNames, ...linked.map((row) => key(row.name))].filter(Boolean));
}

export interface ApplyRaidKills { stored: number; confirmed: number; refused: number; reasons: Partial<Record<RaidKillRefusal | "room", number>> }

/** Stores the kills of one upload for a guild. Idempotent: a resent upload changes nothing. */
export async function applyRaidKills(db: PrismaClient, input: { guildId: string; trust: RaidKillTrust; reporterKeys?: ReadonlySet<string>; kills: RaidKillUpload[]; now?: Date; opensAt?: Date }): Promise<ApplyRaidKills> {
  const now = input.now ?? new Date();
  const result: ApplyRaidKills = { stored: 0, confirmed: 0, refused: 0, reasons: {} };
  if (!input.kills.length) return result;
  const refusals = new Map<string, { kill: RaidKillUpload; reason: RaidKillRefusal | "room"; count: number }>();
  const refuse = (reason: RaidKillRefusal | "room", kill: RaidKillUpload) => {
    result.refused += 1; result.reasons[reason] = (result.reasons[reason] ?? 0) + 1;
    const id = `${kill.instanceId}:${kill.encounterId}:${reason}`;
    const entry = refusals.get(id);
    if (entry) entry.count += 1; else refusals.set(id, { kill, reason, count: 1 });
  };
  const known = await guildKnownNames(db as unknown as KnownNamesDb, input.guildId);
  const dayStart = new Date(now.getTime() - 86_400_000);
  const cap = input.trust === "member" ? KILLS_PER_GUILD_PER_DAY : DEVICE_KILLS_PER_GUILD_PER_DAY;
  const stored: RaidKillUpload[] = [];
  const storedIds: string[] = [];
  let room = Math.max(0, cap - await db.raidKill.count({ where: { guildId: input.guildId, trust: input.trust, createdAt: { gte: dayStart } } }));
  for (const kill of input.kills) {
    const verdict = checkRaidKill(kill, now, input.trust, input.reporterKeys, known, input.opensAt);
    if (!verdict.ok) { refuse(verdict.reason, kill); continue; }
    const killedAt = new Date(kill.at * 1000);
    const near = await db.raidKill.findFirst({ where: { guildId: input.guildId, instanceId: kill.instanceId, encounterId: kill.encounterId, difficultyId: kill.difficultyId,
      killedAt: { gte: new Date(killedAt.getTime() - SAME_KILL_MS), lte: new Date(killedAt.getTime() + SAME_KILL_MS) } }, select: { id: true, killedAt: true, trust: true, durationSec: true, composition: true } });
    if (near) {
      // A later report fills in the fight length and the group's make-up the first one did not have (an older addon); it never replaces them.
      const fill = { ...(near.durationSec == null && kill.durationSec ? { durationSec: kill.durationSec } : {}), ...(near.composition == null && kill.comp ? { composition: compositionJson(kill.comp) } : {}) };
      if (Object.keys(fill).length && (input.trust === "member" || near.trust === "device")) await db.raidKill.update({ where: { id: near.id }, data: fill });
      if (near.trust === "device" && input.trust === "member") {
        // A paired member tells a kill only a device told: it becomes a member kill (it may now reach the public board).
        await db.raidKill.update({ where: { id: near.id }, data: { trust: "member", reporters: { increment: 1 } } });
        result.confirmed += 1;
      } else if (near.killedAt.getTime() !== killedAt.getTime() && input.trust === "member") {
        // The same kill told by another member: only the exact same timestamp is the same report, anything else is a new witness.
        // A device never raises the public "confirmed by" count.
        await db.raidKill.update({ where: { id: near.id }, data: { reporters: { increment: 1 } } });
        result.confirmed += 1;
      }
      continue;
    }
    if (room <= 0) { refuse("room", kill); continue; }
    room -= 1;
    const created = await db.raidKill.create({ data: {
      guildId: input.guildId, instanceId: kill.instanceId, instanceName: kill.instance, encounterId: kill.encounterId, bossName: kill.boss || String(kill.encounterId),
      difficultyId: kill.difficultyId, difficultyName: kill.difficulty ?? null, killedAt, durationSec: kill.durationSec ?? null, groupSize: kill.groupSize,
      guildCount: kill.guildCount, members: [...new Set(kill.guildNames.map(key))].filter(Boolean).slice(0, 40), trust: input.trust,
      ...(kill.comp ? { composition: compositionJson(kill.comp) } : {})
    } }).then((row: { id?: string } | undefined) => { result.stored += 1; stored.push(kill); return row?.id ?? null; }, (error: { code?: string }) => { if (error?.code !== "P2002") throw error; return null; });
    if (created) storedIds.push(created);
  }
  if (result.stored || result.confirmed) clearRaidBoardCache();
  // Why kills were refused, counted per boss and reason, so /guilded-raidkills can say why a guild's kills are missing (no names kept).
  for (const { kill, reason, count } of refusals.values()) {
    await db.raidKillRefusal.upsert({
      where: { guildId_instanceId_encounterId_reason: { guildId: input.guildId, instanceId: kill.instanceId, encounterId: kill.encounterId, reason } },
      create: { guildId: input.guildId, instanceId: kill.instanceId, encounterId: kill.encounterId, instanceName: kill.instance, bossName: kill.boss || String(kill.encounterId), reason, count, lastAt: now },
      update: { count: { increment: count }, lastAt: now }
    }).catch((error: unknown) => console.warn("Raid kill refusal not saved", error));
  }
  if (result.refused) console.info(`Raid kills refused for guild ${input.guildId} (${input.trust}): ${Object.entries(result.reasons).map(([reason, count]) => `${reason} ${count}`).join(", ")}`);
  if (input.trust === "member") for (const kill of stored) await tellNewBoss(db, kill).catch((error: unknown) => console.warn("New raid boss alert failed", error));
  // 15 Dec 2026: a congratulation card in the raid chat for each newly stored kill (raid-cheers.ts; on by default, /core cards). Never
  // blocks the upload: a failure is logged and the kill stays stored.
  if (storedIds.length) {
    const { queueRaidKillCheer } = await import("./raid-cheers.js");
    for (const id of storedIds) await queueRaidKillCheer(db, input.guildId, id, now).catch((error: unknown) => console.warn("Raid kill card not queued", error));
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The board

export interface BoardKill { guildId: string; instanceId: number; instanceName: string; encounterId: number; bossName: string; difficultyId: number; difficultyName: string | null; killedAt: Date; reporters: number;
  /** The pull time in seconds, when the addon had it. */ durationSec?: number | null; /** The group's class and role counts (raid-boards.ts), when the addon sent them. */ composition?: unknown }
export interface BoardGuild { id: string; name: string; slug: string | null; /** ALLIANCE or HORDE when known (guild-faction.ts). */ faction?: string | null }
export interface RaidBoardRow { guild: BoardGuild; bosses: number; lastKillAt: Date; firstKillAt: Date; worldFirsts: number }
export interface RaidFirst { instanceId: number; instanceName: string; encounterId: number; bossName: string; difficultyId: number; difficultyName: string | null; guild: BoardGuild; killedAt: Date; reporters: number }
export interface RaidBoard { rows: RaidBoardRow[]; firsts: RaidFirst[]; totalKills: number; /** One board per raid (raid-boards.ts). */ raids: PerRaidBoard<BoardGuild>[] }

/** Guilds ranked by distinct bosses killed (a boss on another difficulty counts once per difficulty), then the earlier last kill. */
export function buildRaidBoard(kills: BoardKill[], guilds: ReadonlyMap<string, BoardGuild>, knownBosses: ReadonlyMap<number, number> = new Map()): RaidBoard {
  const bossKey = (kill: BoardKill) => `${kill.instanceId}:${kill.encounterId}:${kill.difficultyId}`;
  const earliest = new Map<string, BoardKill>();
  const perGuild = new Map<string, Map<string, BoardKill>>();
  let totalKills = 0;
  for (const kill of kills) {
    if (!guilds.has(kill.guildId)) continue;
    totalKills += 1;
    const mine = perGuild.get(kill.guildId) ?? new Map<string, BoardKill>();
    perGuild.set(kill.guildId, mine);
    const own = mine.get(bossKey(kill));
    if (!own || kill.killedAt < own.killedAt) mine.set(bossKey(kill), kill);
  }
  for (const mine of perGuild.values()) for (const [id, kill] of mine) {
    const best = earliest.get(id);
    // Ties (the same second) go to the guild with more reporters, then to the older id: stable, never random.
    if (!best || kill.killedAt < best.killedAt || (kill.killedAt.getTime() === best.killedAt.getTime() && kill.guildId < best.guildId)) earliest.set(id, kill);
  }
  const firsts = [...earliest.values()].map((kill): RaidFirst => ({ instanceId: kill.instanceId, instanceName: kill.instanceName, encounterId: kill.encounterId, bossName: kill.bossName,
    difficultyId: kill.difficultyId, difficultyName: kill.difficultyName, guild: guilds.get(kill.guildId)!, killedAt: kill.killedAt, reporters: kill.reporters }))
    .sort((a, b) => a.killedAt.getTime() - b.killedAt.getTime());
  const firstsByGuild = new Map<string, number>();
  for (const kill of earliest.values()) firstsByGuild.set(kill.guildId, (firstsByGuild.get(kill.guildId) ?? 0) + 1);
  const rows = [...perGuild.entries()].map(([guildId, mine]): RaidBoardRow => {
    const times = [...mine.values()].map((kill) => kill.killedAt.getTime());
    return { guild: guilds.get(guildId)!, bosses: mine.size, lastKillAt: new Date(Math.max(...times)), firstKillAt: new Date(Math.min(...times)), worldFirsts: firstsByGuild.get(guildId) ?? 0 };
  }).sort((a, b) => b.bosses - a.bosses || a.lastKillAt.getTime() - b.lastKillAt.getTime() || a.guild.name.localeCompare(b.guild.name));
  return { rows, firsts, totalKills, raids: buildPerRaidBoards(kills, guilds, knownBosses) };
}

/** How many bosses a full clear of each raid takes (RAID_CATALOG and the owner's approvals, without the bonus bosses). */
export function knownBossCounts(approved: readonly Pick<ApprovedBoss, "instanceId" | "encounterId">[], catalog = RAID_CATALOG): Map<number, number> {
  const ids = new Map<number, Set<number>>();
  const add = (instanceId: number, encounterId: number) => { const set = ids.get(instanceId) ?? new Set<number>(); if (!isBonusBoss(instanceId, encounterId)) set.add(encounterId); ids.set(instanceId, set); };
  for (const [instanceId, raid] of Object.entries(catalog)) for (const encounterId of Object.keys(raid.bosses)) add(Number(instanceId), Number(encounterId));
  for (const boss of approved) add(boss.instanceId, boss.encounterId);
  return new Map([...ids].map(([instanceId, set]) => [instanceId, set.size]));
}

const MAX_BOARD_KILLS = 20_000;
let boardCache: { at: number; board: RaidBoard } | null = null;
const CACHE_MS = 60_000;
export function clearRaidBoardCache(): void { boardCache = null; }
registerLeaderboardCache(clearRaidBoardCache);

/** A boss the owner approved (RaidBossKnown), with the names the public board shows. */
export interface ApprovedBoss { instanceId: number; encounterId: number; instanceName: string; bossName: string }

/**
 * The kills the public board may show: of a known boss (RAID_CATALOG or approved), renamed with the known names; the names and the
 * difficulty text an upload sent are never shown publicly. The query already kept valid member kills from the opening on.
 */
export function publicBoardKills<T extends BoardKill>(kills: T[], approved: readonly ApprovedBoss[], catalog = RAID_CATALOG): T[] {
  const byId = new Map(approved.map((boss) => [`${boss.instanceId}:${boss.encounterId}`, boss]));
  return kills.flatMap((kill) => {
    const listed = catalog[kill.instanceId]?.bosses[kill.encounterId];
    const owner = byId.get(`${kill.instanceId}:${kill.encounterId}`);
    if (!listed && !owner) return [];
    return [{ ...kill, instanceName: catalog[kill.instanceId]?.name.en ?? owner!.instanceName, bossName: listed?.en ?? owner!.bossName,
      difficultyName: difficultyName(kill.difficultyId, kill.instanceId, "en") }];
  });
}

/** The public board: only guilds on the Forever edition that publish their dungeon runs and are not test servers; only valid member kills of a known boss. */
export async function loadRaidBoard(db: PrismaClient, now = new Date()): Promise<RaidBoard> {
  if (boardCache && now.getTime() - boardCache.at < CACHE_MS) return boardCache.board;
  const [rows, approved] = await Promise.all([
    db.raidKill.findMany({ where: { valid: true, trust: "member", killedAt: { gte: RAIDS_OPEN_AT }, guild: { gameEdition: "forever", isTestServer: false, settings: { publicDungeonRuns: true } } },
      orderBy: { killedAt: "asc" }, take: MAX_BOARD_KILLS,
      select: { guildId: true, instanceId: true, instanceName: true, encounterId: true, bossName: true, difficultyId: true, difficultyName: true, killedAt: true, reporters: true,
        durationSec: true, composition: true, guild: { select: { id: true, name: true, settings: { select: { publicSlug: true } } } } } }),
    db.raidBossKnown.findMany({ select: { instanceId: true, encounterId: true, instanceName: true, bossName: true } })
  ]);
  const kills = publicBoardKills(rows, approved);
  const guilds = new Map<string, BoardGuild>();
  for (const kill of kills) guilds.set(kill.guildId, { id: kill.guild.id, name: kill.guild.name, slug: kill.guild.settings?.publicSlug ?? null });
  const [factions, inGame] = await Promise.all([guildFactions(db, [...guilds.keys()]), inGameGuildNames(db, [...guilds.keys()]).catch(() => new Map<string, string>())]);
  // The in-game guild, never the Discord server's name (Kevin, 13 December 2026), which stays only as the last resort.
  for (const [id, guild] of guilds) { guild.faction = factions.get(id) ?? null; guild.name = inGame.get(id) ?? guild.name; }
  const board = buildRaidBoard(kills, guilds, knownBossCounts(approved));
  boardCache = { at: now.getTime(), board };
  return board;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Officer and owner corrections

/** The short code officers and the owner type for a kill: the end of its id. */
export const killCode = (id: string) => id.slice(-8);

type VoidDb = Pick<PrismaClient, "raidKill">;
export type VoidResult = { ok: true; kill: { id: string; guildId: string; bossName: string; instanceName: string; killedAt: Date } } | { ok: false; reason: "none" | "ambiguous" | "unchanged" };

/**
 * Voids (or restores) one kill by its code. `guildId` limits it to one guild (an officer); null is the bot owner, for any guild.
 * A voided kill stays stored for the audit, leaves every board, and a resent upload of it changes nothing.
 */
export async function setRaidKillVoid(db: VoidDb, input: { code: string; guildId: string | null; actorId: string; reason?: string | null; restore?: boolean; now?: Date }): Promise<VoidResult> {
  const code = input.code.trim();
  if (code.length < 6 || !/^[a-z0-9]+$/iu.test(code)) return { ok: false, reason: "none" };
  const found = await db.raidKill.findMany({ where: { id: { endsWith: code }, ...(input.guildId ? { guildId: input.guildId } : {}) }, take: 2,
    select: { id: true, guildId: true, bossName: true, instanceName: true, killedAt: true, valid: true } });
  if (!found.length) return { ok: false, reason: "none" };
  if (found.length > 1) return { ok: false, reason: "ambiguous" };
  const kill = found[0]!;
  if (kill.valid === !!input.restore) return { ok: false, reason: "unchanged" };
  await db.raidKill.update({ where: { id: kill.id }, data: input.restore
    ? { valid: true, voidedAt: null, voidedBy: null, voidReason: null }
    : { valid: false, voidedAt: input.now ?? new Date(), voidedBy: input.actorId, voidReason: plainText(input.reason ?? "", 200) || null } });
  clearRaidBoardCache();
  return { ok: true, kill: { id: kill.id, guildId: kill.guildId, bossName: kill.bossName, instanceName: kill.instanceName, killedAt: kill.killedAt } };
}

export interface RaidKillLine { id: string; guildId: string; instanceId: number; encounterId: number; instanceName: string; bossName: string; killedAt: Date; trust: string; valid: boolean; reporters: number; voidReason: string | null }

/** The latest kills of one guild (an officer) or of every guild (the owner, null), newest first. */
export async function recentRaidKills(db: VoidDb, guildId: string | null, take = 15): Promise<RaidKillLine[]> {
  return db.raidKill.findMany({ where: guildId ? { guildId } : {}, orderBy: { killedAt: "desc" }, take,
    select: { id: true, guildId: true, instanceId: true, encounterId: true, instanceName: true, bossName: true, killedAt: true, trust: true, valid: true, reporters: true, voidReason: true } });
}

/** One line per kill for a Discord reply (the names were cleaned on upload; Discord markup is not possible in them). */
export function raidKillLine(kill: RaidKillLine, lang: "en" | "fr", approved: readonly ApprovedBoss[] = []): string {
  const fr = lang === "fr";
  const known = !!RAID_CATALOG[kill.instanceId]?.bosses[kill.encounterId] || approved.some((boss) => boss.instanceId === kill.instanceId && boss.encounterId === kill.encounterId);
  const flags = [
    !kill.valid ? (fr ? "annulée" : "voided") + (kill.voidReason ? ` (${kill.voidReason})` : "") : null,
    kill.trust !== "member" ? (fr ? "PC seul, pas public" : "device only, not public") : null,
    kill.valid && kill.trust === "member" && !known ? (fr ? "boss pas encore confirmé, pas public" : "boss not confirmed yet, not public") : null
  ].filter(Boolean);
  return `\`${killCode(kill.id)}\` <t:${Math.floor(kill.killedAt.getTime() / 1000)}:f> ${kill.bossName} · ${kill.instanceName} [${kill.instanceId}:${kill.encounterId}]${flags.length ? ` · ${flags.join(", ")}` : ""}`;
}

/** Bosses with valid member kills that no catalog or approval knows yet, with how many guilds killed them (the owner approves them). */
export async function unknownRaidBosses(db: Pick<PrismaClient, "raidKill" | "raidBossKnown">): Promise<{ instanceId: number; encounterId: number; instanceName: string; bossName: string; guilds: number }[]> {
  const [rows, approved] = await Promise.all([
    db.raidKill.findMany({ where: { valid: true, trust: "member", killedAt: { gte: RAIDS_OPEN_AT } }, select: { instanceId: true, encounterId: true, instanceName: true, bossName: true, guildId: true }, take: MAX_BOARD_KILLS }),
    db.raidBossKnown.findMany({ select: { instanceId: true, encounterId: true } })
  ]);
  const done = new Set(approved.map((boss) => `${boss.instanceId}:${boss.encounterId}`));
  const seen = new Map<string, { instanceId: number; encounterId: number; instanceName: string; bossName: string; guildIds: Set<string> }>();
  for (const row of rows) {
    const id = `${row.instanceId}:${row.encounterId}`;
    if (done.has(id) || RAID_CATALOG[row.instanceId]?.bosses[row.encounterId]) continue;
    const entry = seen.get(id) ?? { instanceId: row.instanceId, encounterId: row.encounterId, instanceName: row.instanceName, bossName: row.bossName, guildIds: new Set<string>() };
    entry.guildIds.add(row.guildId);
    seen.set(id, entry);
  }
  return [...seen.values()].map(({ guildIds, ...entry }) => ({ ...entry, guilds: guildIds.size })).sort((a, b) => b.guilds - a.guilds || a.instanceId - b.instanceId || a.encounterId - b.encounterId);
}

/** The owner confirms a boss (or forgets one): kills of it reach the public board under these names. */
export async function approveRaidBoss(db: Pick<PrismaClient, "raidBossKnown">, input: { instanceId: number; encounterId: number; instanceName: string; bossName: string; actorId: string; remove?: boolean }): Promise<boolean> {
  if (input.remove) {
    const gone = await db.raidBossKnown.deleteMany({ where: { instanceId: input.instanceId, encounterId: input.encounterId } });
    clearRaidBoardCache();
    return gone.count > 0;
  }
  const instanceName = plainText(input.instanceName, 60);
  const bossName = plainText(input.bossName, 60);
  if (!instanceName || !bossName) return false;
  await db.raidBossKnown.upsert({ where: { instanceId_encounterId: { instanceId: input.instanceId, encounterId: input.encounterId } },
    create: { instanceId: input.instanceId, encounterId: input.encounterId, instanceName, bossName, approvedBy: input.actorId },
    update: { instanceName, bossName, approvedBy: input.actorId } });
  clearRaidBoardCache();
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------------
// New raid bosses, refusals, pulls (wipes) and lockouts (10 December 2026)

/** How the owner hears that a boss no catalog knows has kills from two guilds (set by the bot: a message in the owner's log channel). */
let newBossAlert: ((text: string) => Promise<void> | void) | null = null;
export function setRaidBossAlert(alert: ((text: string) => Promise<void> | void) | null): void { newBossAlert = alert; }
/** Guilds needed before a new boss is told to the owner (the boss stays off the public board until approved). */
export const NEW_BOSS_GUILDS = 2;
const toldBosses = new Set<string>();

/** After a stored member kill: a boss no catalog or approval knows, now killed by NEW_BOSS_GUILDS guilds, is told to the owner once. */
async function tellNewBoss(db: PrismaClient, kill: RaidKillUpload): Promise<void> {
  if (!newBossAlert) return;
  const id = `${kill.instanceId}:${kill.encounterId}`;
  if (toldBosses.has(id) || RAID_CATALOG[kill.instanceId]?.bosses[kill.encounterId]) return;
  if (await db.raidBossKnown.findUnique({ where: { instanceId_encounterId: { instanceId: kill.instanceId, encounterId: kill.encounterId } } })) return;
  const guilds = await db.raidKill.findMany({ where: { instanceId: kill.instanceId, encounterId: kill.encounterId, valid: true, trust: "member" }, distinct: ["guildId"], select: { guildId: true }, take: NEW_BOSS_GUILDS + 1 });
  if (guilds.length < NEW_BOSS_GUILDS) return;
  toldBosses.add(id);
  const hint = RAID_NAME_HINTS[kill.instanceId];
  const boss = hint?.bosses[kill.encounterId] ?? (kill.boss || String(kill.encounterId));
  const raid = hint?.name ?? kill.instance;
  await newBossAlert(`🐉 New raid boss seen: **${plainText(boss, 60)}** in ${plainText(raid, 60)} [${kill.instanceId}:${kill.encounterId}], killed by ${guilds.length} guilds. It stays off the public board until you approve it: \`guilded-raidkills approve instance:${kill.instanceId} boss:${kill.encounterId}\``);
}

export const REFUSAL_TEXT: Record<RaidKillRefusal | "room", { en: string; fr: string }> = {
  future: { en: "time in the future (PC clock)", fr: "heure dans le futur (horloge du PC)" },
  old: { en: "older than 45 days", fr: "plus de 45 jours" },
  "before-open": { en: "before raids opened", fr: "avant l'ouverture des raids" },
  "unknown-boss": { en: "boss id not in the raid's list", fr: "id de boss absent de la liste du raid" },
  "not-guild-raid": { en: "too few guild members in the group (3 and 40 % needed)", fr: "trop peu de membres de la guilde (3 et 40 % requis)" },
  "reporter-not-in-kill": { en: "the PC's own character was not in the kill", fr: "le personnage du PC n'était pas dans le kill" },
  "no-known-member": { en: "no character the guild knows (roster or linked)", fr: "aucun personnage connu de la guilde (roster ou lié)" },
  room: { en: "daily limit reached", fr: "limite du jour atteinte" }
};

/** Refused kills (counts per boss and reason) of one guild, or of every guild, newest first. */
export async function raidKillRefusals(db: Pick<PrismaClient, "raidKillRefusal">, guildId: string | null, take = 15) {
  return db.raidKillRefusal.findMany({ where: guildId ? { guildId } : {}, orderBy: { lastAt: "desc" }, take,
    select: { guildId: true, instanceId: true, encounterId: true, instanceName: true, bossName: true, reason: true, count: true, lastAt: true } });
}

const pullSchema = z.object({
  instanceId: z.number().int().min(1).max(1_000_000),
  instance: clean(60).transform((value) => plainText(value, 60)).refine((value) => value.length > 0),
  encounterId: z.number().int().min(1).max(10_000_000),
  boss: z.string().trim().max(60).optional().default("").transform((value) => plainText(value, 60)),
  difficultyId: z.number().int().min(0).max(1000).optional().default(0),
  wipes: z.number().int().min(0).max(1000),
  longestSec: z.number().int().min(1).max(21_600).optional(),
  bestPct: z.number().min(0).max(1).optional(),
  firstAt: z.number().int().min(1_600_000_000).max(4_000_000_000),
  lastAt: z.number().int().min(1_600_000_000).max(4_000_000_000),
  groupSize: z.number().int().min(1).max(40),
  guildCount: z.number().int().min(0).max(40),
  guildNames: z.array(z.string().trim().min(1).max(40)).max(40).optional().default([])
    .transform((names) => names.map((name) => plainText(name, 40)).filter(Boolean))
}).refine((pull) => pull.firstAt <= pull.lastAt);
export type RaidPullUpload = z.infer<typeof pullSchema>;

export function parseRaidPulls(raw: unknown[]): RaidPullUpload[] {
  return raw.slice(0, 60).flatMap((row) => { const parsed = pullSchema.safeParse(row); return parsed.success ? [parsed.data] : []; });
}

/**
 * Stores a guild's pulls of raid bosses: the same checks as a kill (a guild raid group, a believable time, a listed boss, the guild's
 * own names), then the most wipes and the longest pull any report saw, and the lowest boss health a wipe reached.
 */
export async function applyRaidPulls(db: PrismaClient, input: { guildId: string; trust: RaidKillTrust; reporterKeys?: ReadonlySet<string>; pulls: RaidPullUpload[]; now?: Date; opensAt?: Date }): Promise<number> {
  if (!input.pulls.length) return 0;
  const now = input.now ?? new Date();
  const known = await guildKnownNames(db as unknown as KnownNamesDb, input.guildId);
  let saved = 0;
  for (const pull of input.pulls) {
    if (pull.wipes < 1) continue;
    const asKill: RaidKillUpload = { ref: "pull", instanceId: pull.instanceId, instance: pull.instance, encounterId: pull.encounterId, boss: pull.boss, difficultyId: pull.difficultyId,
      groupSize: pull.groupSize, guildCount: pull.guildCount, guildNames: pull.guildNames, at: pull.lastAt };
    if (!checkRaidKill(asKill, now, input.trust, input.reporterKeys, known, input.opensAt).ok) continue;
    const where = { guildId_instanceId_encounterId_difficultyId: { guildId: input.guildId, instanceId: pull.instanceId, encounterId: pull.encounterId, difficultyId: pull.difficultyId } };
    const old = await db.raidPull.findUnique({ where });
    const firstAt = new Date(Math.max(pull.firstAt * 1000, (input.opensAt ?? RAIDS_OPEN_AT).getTime()));
    const lastAt = new Date(pull.lastAt * 1000);
    const data = {
      instanceName: pull.instance, bossName: RAID_CATALOG[pull.instanceId]?.bosses[pull.encounterId]?.en ?? RAID_NAME_HINTS[pull.instanceId]?.bosses[pull.encounterId] ?? (pull.boss || String(pull.encounterId)),
      wipes: Math.max(old?.wipes ?? 0, pull.wipes),
      longestSec: Math.max(old?.longestSec ?? 0, pull.longestSec ?? 0) || null,
      bestPct: old?.bestPct != null && pull.bestPct != null ? Math.min(old.bestPct, pull.bestPct) : (old?.bestPct ?? pull.bestPct ?? null),
      firstPullAt: old && old.firstPullAt < firstAt ? old.firstPullAt : firstAt,
      lastPullAt: old && old.lastPullAt > lastAt ? old.lastPullAt : lastAt
    };
    await db.raidPull.upsert({ where, create: { guildId: input.guildId, instanceId: pull.instanceId, encounterId: pull.encounterId, difficultyId: pull.difficultyId, ...data }, update: data });
    saved += 1;
  }
  return saved;
}

/** A guild's pulls, for the progression lines and the sheet's Best Pull % column. */
export async function guildRaidPulls(db: Pick<PrismaClient, "raidPull">, guildId: string) {
  return db.raidPull.findMany({ where: { guildId }, orderBy: [{ instanceId: "asc" }, { encounterId: "asc" }], take: 200 });
}

const lockoutRowSchema = z.object({
  instanceId: z.number().int().min(1).max(1_000_000),
  instance: clean(60).transform((value) => plainText(value, 60)).refine((value) => value.length > 0),
  difficultyId: z.number().int().min(0).max(1000).optional().default(0),
  killed: z.number().int().min(0).max(40),
  total: z.number().int().min(1).max(40),
  resetAt: z.number().int().min(1_600_000_000).max(4_000_000_000)
}).refine((row) => row.killed <= row.total);
const lockoutSchema = z.object({
  character: z.string().trim().min(1).max(40).transform((value) => plainText(value, 40)).refine((value) => value.length > 0),
  at: z.number().int().min(1_600_000_000).max(4_000_000_000),
  rows: z.array(z.unknown()).max(20).transform((rows) => rows.flatMap((row) => { const parsed = lockoutRowSchema.safeParse(row); return parsed.success ? [parsed.data] : []; }))
});
export type RaidLockoutUpload = z.infer<typeof lockoutSchema>;

export function parseRaidLockouts(raw: unknown[]): RaidLockoutUpload[] {
  return raw.slice(0, 20).flatMap((row) => { const parsed = lockoutSchema.safeParse(row); return parsed.success ? [parsed.data] : []; });
}

/** A raid of WoW Forever the bot knows (catalog, name hints or a known size): a Forever lockout of anything else (old-world raids, junk) is
 * not kept. The other versions' raids are not listed here, so theirs are kept under the name the game gives. */
const knownRaid = (instanceId: number) => !!(RAID_CATALOG[instanceId] || RAID_NAME_HINTS[instanceId] || RAID_SIZES[instanceId]);

/**
 * Replaces the lockouts of each character an upload reports: only the guild's own characters (in-game roster or linked), and for an
 * unsigned device only its own characters. A newer report of the same character wins; expired lockouts are dropped.
 */
export async function applyRaidLockouts(db: PrismaClient, input: { guildId: string; trust: RaidKillTrust; reporterKeys?: ReadonlySet<string>; lockouts: RaidLockoutUpload[]; now?: Date }): Promise<number> {
  if (!input.lockouts.length) return 0;
  const now = input.now ?? new Date();
  const known = await guildKnownNames(db as unknown as KnownNamesDb, input.guildId);
  const everyRaid = await guildEdition(db, input.guildId) !== "forever";
  const own = new Set([...(input.reporterKeys ?? [])].map(key));
  let saved = 0;
  for (const lockout of input.lockouts) {
    const seenAt = new Date(lockout.at * 1000);
    if (seenAt.getTime() > now.getTime() + MAX_FUTURE_MS || seenAt.getTime() < now.getTime() - 8 * 86_400_000) continue;
    const [characterKey] = knownNamesIn({ guildNames: [lockout.character] }, known);
    if (!characterKey) continue;
    if (input.trust === "device" && !own.has(key(lockout.character))) continue;
    const newer = await db.raidLockout.findFirst({ where: { guildId: input.guildId, characterKey, seenAt: { gt: seenAt } }, select: { id: true } });
    if (newer) continue;
    const rows = lockout.rows.filter((row) => (everyRaid || knownRaid(row.instanceId)) && row.resetAt * 1000 > now.getTime());
    await db.$transaction([
      db.raidLockout.deleteMany({ where: { guildId: input.guildId, characterKey } }),
      // Instance 0 marks "this character reported its lockouts" (so the sheet can say Not saved); it lasts one raid week.
      db.raidLockout.create({ data: { guildId: input.guildId, characterKey, instanceId: 0, difficultyId: 0, instanceName: "", killed: 0, total: 1,
        resetAt: new Date(seenAt.getTime() + 7 * 86_400_000), seenAt } }),
      ...rows.map((row) => db.raidLockout.create({ data: { guildId: input.guildId, characterKey, instanceId: row.instanceId, difficultyId: row.difficultyId,
        instanceName: RAID_CATALOG[row.instanceId]?.name.en ?? RAID_NAME_HINTS[row.instanceId]?.name ?? row.instance, killed: row.killed, total: row.total,
        resetAt: new Date(row.resetAt * 1000), seenAt } }))
    ]);
    saved += 1;
  }
  await db.raidLockout.deleteMany({ where: { guildId: input.guildId, resetAt: { lt: now } } });
  return saved;
}

/** The guild's current lockouts by character key (lowercase name); a character that reported none this week has an empty list. */
export async function guildLockouts(db: Pick<PrismaClient, "raidLockout">, guildId: string, now = new Date()): Promise<Map<string, { instanceId: number; instanceName: string; killed: number; total: number; resetAt: Date }[]>> {
  const rows = await db.raidLockout.findMany({ where: { guildId, resetAt: { gt: now } }, orderBy: { instanceId: "asc" }, take: 2000,
    select: { characterKey: true, instanceId: true, instanceName: true, killed: true, total: true, resetAt: true } });
  const out = new Map<string, { instanceId: number; instanceName: string; killed: number; total: number; resetAt: Date }[]>();
  for (const { characterKey, ...row } of rows) out.set(characterKey, [...(out.get(characterKey) ?? []), ...(row.instanceId ? [row] : [])]);
  return out;
}

/** "Onyxia's Lair 1/1, Barrow Deeps 3/8" */
export const lockoutText = (rows: readonly { instanceName: string; killed: number; total: number }[]): string =>
  rows.map((row) => `${row.instanceName} ${row.killed}/${row.total}`).join(", ");

/**
 * One character's lockouts out of guildLockouts. They are stored under the name the addon reports, which carries no realm; another WoW
 * version's character may be written "Name-Realm", so that form is tried without its realm too.
 */
export function lockoutsOf<T>(lockouts: ReadonlyMap<string, T>, name: string): T | undefined {
  return lockouts.get(key(name)) ?? (name.includes("-") ? lockouts.get(key(name.split("-")[0]!)) : undefined);
}

/**
 * The raid (instance id) a sign-up is for: a raid name in its title, else the size of its core. Null when neither says. The sizes are WoW
 * Forever's raids: in another version (`edition`) only a lockout or a name tells, never the size.
 */
export function raidInstanceOf(title: string, coreSize?: number | null, edition = "forever"): number | null {
  if (edition !== "forever") return null;
  const text = title.toLowerCase();
  const names: [number, string][] = [
    ...Object.entries(RAID_CATALOG).flatMap(([id, raid]) => [[Number(id), raid.name.en], [Number(id), raid.name.fr]] as [number, string][]),
    ...Object.entries(RAID_NAME_HINTS).map(([id, raid]) => [Number(id), raid.name] as [number, string]),
    [249, "onyxia"], [249, "ony"], [3052, "barrow"], [2981, "hyjal"]
  ];
  for (const [id, name] of names) if (new RegExp(`(^|[^a-z])${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`, "u").test(text)) return id;
  if (coreSize) for (const [id, size] of Object.entries(RAID_SIZES)) if (size === coreSize) return Number(id);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// JSON and page

const names = (instanceId: number, encounterId: number, lang: "en" | "fr", fallback: { instance: string; boss: string }) => {
  const known = RAID_CATALOG[instanceId];
  return { instance: known?.name[lang] ?? fallback.instance, boss: known?.bosses[encounterId]?.[lang] ?? fallback.boss };
};
const difficultyLabel = (difficultyId: number, instanceId: number, lang: "en" | "fr", fallback: string | null) => difficultyName(difficultyId, instanceId, lang) ?? fallback;

export function raidBoardJson(board: RaidBoard, now: Date): Record<string, unknown> {
  const open = now >= RAIDS_OPEN_AT;
  return {
    opensAt: RAIDS_OPEN_AT.toISOString(), open, totalKills: board.totalKills,
    guilds: board.rows.map((row, index) => ({ rank: index + 1, name: row.guild.name, slug: row.guild.slug, faction: row.guild.faction ?? null, bosses: row.bosses, worldFirsts: row.worldFirsts, lastKillAt: row.lastKillAt.toISOString() })),
    firsts: board.firsts.map((first) => ({ instanceId: first.instanceId, instance: names(first.instanceId, first.encounterId, "en", { instance: first.instanceName, boss: first.bossName }).instance,
      encounterId: first.encounterId, boss: names(first.instanceId, first.encounterId, "en", { instance: first.instanceName, boss: first.bossName }).boss, difficultyId: first.difficultyId,
      difficulty: first.difficultyName, guild: first.guild.name, slug: first.guild.slug, faction: first.guild.faction ?? null, killedAt: first.killedAt.toISOString(), confirmedBy: first.reporters })),
    raids: perRaidJson(board.raids)
  };
}

const guildHref = (guild: BoardGuild, lang: "en" | "fr") => link(`/leaderboards/guild/${encodeURIComponent(guild.slug ?? guild.id)}`, lang);

/** Whole days left before the raids open (the last part of a day counts as one). */
const daysToOpening = (now: Date) => Math.ceil((RAIDS_OPEN_AT.getTime() - now.getTime()) / 86_400_000);

/** The raids WoW Forever opens with, as Blizzard announced them (raid-presets.ts). No boss list: none is confirmed. */
const LAUNCH_RAIDS = RAID_PRESETS.filter((raid) => ["barrow", "hyjal", "onyxia"].includes(raid.id));

/**
 * The launch page shown while no kill is on the board. It must not promise more than the board does: a kill shows only when a
 * signed-in member uploads it, enough of the raid is the guild's, the guild shares its runs and the owner has confirmed the boss.
 */
function raidLaunchBody({ t, lang, now }: Pick<WebContext, "t" | "lang" | "now">): string {
  const open = now >= RAIDS_OPEN_AT;
  const days = daysToOpening(now);
  const left = days <= 1 ? t("Less than a day to go.", "Moins d'une journée à attendre.") : t(`${days} days to go.`, `Plus que ${days} jours.`);
  const when = utcDateTime(RAIDS_OPEN_AT, lang);
  return (open
    ? `<div class="notice"><strong>${t("No raid kill is on the board yet", "Aucune victoire en raid au classement pour l'instant")}</strong><br>${t("The raids are open. A new boss shows here once Guilded has confirmed it, which is done by hand: the first kills can take a while to appear.", "Les raids sont ouverts. Un nouveau boss apparaît ici une fois confirmé par Guilded, à la main : les premières victoires peuvent prendre un moment avant d'apparaître.")}</div>`
    : `<div class="notice"><strong>${t("Raids open 9 December", "Les raids ouvrent le 9 décembre")}</strong><br>${t(`WoW Forever's first raids open on ${when} (3 p.m. Pacific), together with Guilded Season 2.`, `Les premiers raids de WoW Forever ouvrent le ${when} (15 h, heure du Pacifique), en même temps que la saison 2 de Guilded.`)} <strong>${left}</strong></div>`)
    + `<h2>${t("The first raids", "Les premiers raids")}</h2><div class="table-wrap"><table><thead><tr><th>${t("Raid", "Raid")}</th><th>${t("Players", "Joueurs")}</th></tr></thead><tbody>`
    + LAUNCH_RAIDS.map((raid) => `<tr><td>${escapeHtml(raid.name)}</td><td>${raid.raidSize}</td></tr>`).join("")
    + `</tbody></table></div>`
    + `<h2>${t("Get your guild on this board", "Mets ta guilde sur ce classement")}</h2><ol>`
    + `<li>${t("Raiders install the Guilded addon and the Windows companion. The addon records each boss kill by itself.", "Les raideurs installent l'addon Guilded et le compagnon Windows. L'addon enregistre chaque boss tué tout seul.")}</li>`
    + `<li>${t("At least one of them signs in with Discord in the companion. A kill sent by a companion with no sign-in stays inside the guild.", "Au moins un d'entre eux se connecte avec Discord dans le compagnon. Une victoire envoyée par un compagnon sans connexion reste dans la guilde.")}</li>`
    + `<li>${t("An officer shares the guild's runs in Discord with /mod leaderboard.", "Un officier partage les parcours de la guilde dans Discord avec /mod leaderboard.")}</li>`
    + `<li>${t("Bring your guild: at least 40% of the raid, and at least 3 players, must be members.", "Amène ta guilde : au moins 40 % du raid, et au moins 3 joueurs, doivent en être membres.")}</li></ol>`
    + `<p class="muted">${t("Guilded confirms each boss by hand the first time it is killed, so a kill can take a while to show.", "Guilded confirme chaque boss à la main la première fois qu'il est tué : une victoire peut donc prendre un moment avant d'apparaître.")}</p>`
    + `<p class="actions"><a class="button" href="${localizedHref("/download/", lang)}">${t("Download Guilded", "Télécharger Guilded")}</a></p>`;
}

export function raidBoardBody(board: RaidBoard, ctx: Pick<WebContext, "t" | "lang" | "now">, q = ""): string {
  const { t, lang } = ctx;
  // A guild search (website pick WP3, phone #1856): the Guilds and By raid tables keep only matching guilds, each at its own place.
  const wanted = (guild: BoardGuild) => boardMatch(q, guild.name);
  const guildRows = board.rows.map((row, index) => ({ row, rank: index + 1 })).filter(({ row }) => wanted(row.guild));
  const date = (d: Date) => utcDateTime(d, lang);
  const search = `<form class="filters" method="get" action="${escapeHtml(link("/leaderboards/raids/", lang).split("?")[0]!)}">${lang === "en" ? "" : `<input type="hidden" name="lang" value="${lang}">`}${boardQueryField(t, q, "raid-q", t("Guild", "Guilde"))}<div><button class="button" type="submit">${t("Search", "Chercher")}</button></div></form>`;
  let body = HUB_CSS + BOARD_CSS + hubTabs(t, lang, "raids") + boardHead("raids", "Guilded", t("Raid progress", "Progression en raid"));
  const about = `<p class="muted">${t("Guilds ranked by raid bosses killed, then by who finished first. Kills are recorded by the guild's own members through the Guilded addon; a kill counts when at least 40% of the raid is from the guild.", "Les guildes classées par boss de raid tués, puis par qui a fini en premier. Les victoires sont enregistrées par les membres de la guilde avec l'addon Guilded ; une victoire compte quand au moins 40 % du raid vient de la guilde.")}</p>`;
  if (!board.rows.length) return body + about + joinStrip(ctx) + raidLaunchBody(ctx) + `<p><a href="${link("/leaderboards/", lang)}">${t("All leaderboards →", "Tous les classements →")}</a></p>`;
  // The ranking first: every guild by bosses killed. Its guild cell links to the guild's page, the raids' own boards are linked below.
  body += RAID_CSS + boardBar(pickMenu(t("Raid", "Raid"), [{ label: t("All raids", "Tous les raids"), href: link("/leaderboards/raids/", lang), on: true }, ...board.raids.map((raid) => ({ label: raidTitle(raid, lang), href: link(raidBoardPath(raid.instanceId), lang), on: false }))]), filterFold(t, search, q ? 1 : 0))
    + boardQueryNote(t, q, guildRows.length, link("/leaderboards/raids/", lang))
    + `<div id="guilds">${rankList({ name: t("Guild", "Guilde"), value: t("Bosses", "Boss"), extra: [{ label: t("First kills", "Premières victoires") }, { label: t("Last kill", "Dernière victoire"), num: false }] },
      guildRows.slice(0, 100).map(({ row, rank }): RankRow => ({ rank: String(rank), main: `<a href="${escapeHtml(guildHref(row.guild, lang))}">${escapeHtml(row.guild.name)}</a>${row.guild.faction ? ` ${factionTag(row.guild.faction, lang)}` : ""}`,
        ...(row.worldFirsts ? { phone: `${row.worldFirsts} ${row.worldFirsts === 1 ? t("first kill", "première victoire") : t("first kills", "premières victoires")}` } : {}), value: String(row.bosses), valueClass: "score", extra: [String(row.worldFirsts), date(row.lastKillAt)] })))}</div>` + about;
  if (!q) {
    body += statStrip([[t("Guilds", "Guildes"), board.rows.length], [t("Boss kills", "Boss tués"), board.totalKills], [t("Bosses down", "Boss tombés"), board.raids.reduce((sum, raid) => sum + raid.bossCounts.length, 0)], [t("Full clears", "Raids nettoyés"), board.raids.reduce((sum, raid) => sum + fullClears(raid), 0)]])
      + pageParts(t, [["newest", t("Newest kills", "Dernières victoires")], ...board.raids.map((raid) => [`raid-${raid.instanceId}`, escapeHtml(raidTitle(raid, lang))] as const), ["first-kills", t("First kills", "Premières victoires")]]);
    body += newestKillsPart(board, ctx);
  }
  body += perRaidSummaries(board, ctx, wanted);
  body += `<h2 id="first-kills">${t("First kills on Guilded", "Premières victoires sur Guilded")}</h2><p class="muted">${t("The first guild on this board to kill each boss. Guilds that do not use Guilded may have killed it earlier.", "La première guilde de ce classement à tuer chaque boss. Des guildes sans Guilded ont pu le tuer avant.")}</p>` + firstsByRaid(board.firsts.slice(0, 200)).map((group) => {
    const raidName = names(group.instanceId, 0, lang, { instance: group.instanceName, boss: "" }).instance;
    return `<h3>${escapeHtml(raidName)} <span class="muted">· ${t(`${group.firsts.length} first${group.firsts.length === 1 ? "" : "s"}`, `${group.firsts.length} première${group.firsts.length === 1 ? "" : "s"}`)}</span></h3>`
      + `<div class="table-wrap"><table><thead><tr><th>${t("Boss", "Boss")}</th><th>${t("First guild", "Première guilde")}</th><th>${t("When", "Quand")}</th></tr></thead><tbody>`
      + group.firsts.map((first) => {
        const label = names(first.instanceId, first.encounterId, lang, { instance: first.instanceName, boss: first.bossName });
        const difficulty = difficultyLabel(first.difficultyId, first.instanceId, lang, first.difficultyName);
        return `<tr><td>${escapeHtml(label.boss)}${difficulty ? ` <span class="muted">${escapeHtml(difficulty)}</span>` : ""}</td><td><a href="${escapeHtml(guildHref(first.guild, lang))}">${escapeHtml(first.guild.name)}</a>${first.guild.faction ? ` ${factionTag(first.guild.faction, lang)}` : ""}</td><td>${date(first.killedAt)}</td></tr>`;
      }).join("")
      + `</tbody></table></div>`;
  }).join("");
  return body + `<p class="muted">${t("Only guilds that share their runs publicly are listed (officers: /mod leaderboard in Discord). A new boss shows once Guilded has confirmed it. First kills compare the guilds on this board, not every guild in the game.", "Seules les guildes qui partagent publiquement leurs parcours sont listées (officiers : /mod leaderboard dans Discord). Un nouveau boss apparaît une fois confirmé par Guilded. Les premières victoires comparent les guildes de ce classement, pas toutes celles du jeu.")} <a href="${link("/leaderboards/raids.json", lang)}">JSON</a></p>`
    + joinStrip(ctx) + `<p><a href="${link("/leaderboards/", lang)}">${t("All leaderboards →", "Tous les classements →")}</a></p>`;
}

const clearCell = (row: { fullClearAt: Date | null }, lang: "en" | "fr") => row.fullClearAt ? utcDateTime(row.fullClearAt, lang) : "—";
const guildCell = (guild: BoardGuild, lang: "en" | "fr") => `<a href="${escapeHtml(guildHref(guild, lang))}">${escapeHtml(guild.name)}</a>${guild.faction ? ` ${factionTag(guild.faction, lang)}` : ""}`;
const raidTitle = (raid: PerRaidBoard<BoardGuild>, lang: "en" | "fr") => RAID_CATALOG[raid.instanceId]?.name[lang] ?? raid.instanceName;
const bossTitle = (instanceId: number, encounterId: number, fallback: string, lang: "en" | "fr") => RAID_CATALOG[instanceId]?.bosses[encounterId]?.[lang] ?? fallback;

/** Four figures and the links to the page's own parts, so a visitor sees where the raids stand and reaches a table without scrolling past the rest. */
const RAID_CSS = `<style>.raid-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:18px 0 14px;padding:0}@media(min-width:700px){.raid-stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
.raid-stats div{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px;min-width:0}.raid-stats dt{font-size:13px;color:var(--muted)}.raid-stats dd{margin:2px 0 0;font-size:24px;font-weight:700;color:var(--gold);font-variant-numeric:tabular-nums}
.page-parts{margin:0 0 20px}.page-parts p{margin:0 0 6px;font-size:13px;color:var(--muted)}.page-parts ul{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}.page-parts a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:8px;text-decoration:none}
main h2[id],main h3[id]{scroll-margin-top:90px}</style>`;
const statStrip = (figures: readonly (readonly [string, string | number])[]) => `<dl class="raid-stats">${figures.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
const pageParts = (t: WebContext["t"], parts: readonly (readonly [string, string])[]) => `<nav class="page-parts" aria-label="${t("On this page", "Sur cette page")}"><p>${t("On this page", "Sur cette page")}</p><ul>${parts.map(([id, label]) => `<li><a href="#${id}">${label}</a></li>`).join("")}</ul></nav>`;
const fullClears = (raid: PerRaidBoard<BoardGuild>) => raid.rows.filter((row) => row.fullClearAt).length;

/** Every boss of a raid: how many guilds killed it and how often, the first guild and the fastest kill. A boss nobody killed yet closes the list. */
function bossList(raid: PerRaidBoard<BoardGuild>, { t, lang }: Pick<WebContext, "t" | "lang">): string {
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { dateStyle: "medium", timeZone: "UTC" });
  const secret = (encounterId: number) => isBonusBoss(raid.instanceId, encounterId) ? ` <span class="muted">(${t("secret boss", "boss secret")})</span>` : "";
  const waiting = Object.entries(RAID_CATALOG[raid.instanceId]?.bosses ?? {}).filter(([id]) => !raid.bossCounts.some((boss) => boss.encounterId === Number(id)));
  return `<h2 id="bosses">${t("Bosses", "Boss")}</h2><div class="table-wrap"><table><thead><tr><th>${t("Boss", "Boss")}</th><th>${t("Guilds", "Guildes")}</th><th>${t("Kills", "Victoires")}</th><th>${t("Fastest", "Plus rapide")}</th><th>${t("First kill", "Première victoire")}</th></tr></thead><tbody>`
    + raid.bossCounts.map((boss) => `<tr><td>${escapeHtml(bossTitle(raid.instanceId, boss.encounterId, boss.bossName, lang))}${secret(boss.encounterId)}</td><td>${boss.guilds}</td><td>${boss.kills}</td><td>${fightLength(boss.bestSec) ?? "—"}</td><td>${guildCell(boss.first.guild, lang)}<br><span class="muted">${day.format(boss.first.killedAt)}</span></td></tr>`).join("")
    + waiting.map(([id, boss]) => `<tr><td>${escapeHtml(boss[lang])}${secret(Number(id))}</td><td>0</td><td>0</td><td>—</td><td class="muted">${t("Not killed yet", "Pas encore tué")}</td></tr>`).join("")
    + `</tbody></table></div>`;
}

/** "5/8" with a short gold bar under it (phone app page review 20, #1856). No bar while Guilded knows no boss of the raid. */
export function bossProgress(bosses: number, known: number, t: WebContext["t"]): string {
  if (known <= 0) return String(bosses);
  const done = Math.min(bosses, known);
  const width = Math.round((done / known) * 100);
  // A guild that also killed a bonus boss shows 9/9, not 9/8.
  return `${bosses}/${Math.max(bosses, known)}<div role="progressbar" aria-label="${escapeHtml(t(`${done} of ${known} bosses`, `${done} boss sur ${known}`))}" aria-valuemin="0" aria-valuemax="${known}" aria-valuenow="${done}" style="height:6px;max-width:120px;margin-top:4px;border-radius:3px;background:var(--line)"><div style="height:100%;width:${width}%;border-radius:3px;background:#d4af37"></div></div>`;
}

/** One kill line for "Newest kills": which guild killed which boss of which raid, and when. */
export interface NewestKill { instanceId: number; instanceName: string; encounterId: number; bossName: string; guild: BoardGuild; killedAt: Date }

/** The latest boss kills across every guild and raid, newest first, from the per-raid boards (each guild's first kill of each boss). */
export function newestKills(board: Pick<RaidBoard, "raids">, limit = 5): NewestKill[] {
  return board.raids.flatMap((raid) => raid.rows.flatMap((row) => row.kills.map((kill): NewestKill => ({ instanceId: raid.instanceId, instanceName: raid.instanceName,
    encounterId: kill.encounterId, bossName: kill.bossName, guild: row.guild, killedAt: kill.killedAt }))))
    .sort((a, b) => b.killedAt.getTime() - a.killedAt.getTime() || a.guild.name.localeCompare(b.guild.name))
    .slice(0, limit);
}

/** First kills on Guilded grouped by raid, in the board's order (the raid with the most recent first on top), each raid's firsts oldest first. */
export function firstsByRaid(firsts: readonly RaidFirst[]): { instanceId: number; instanceName: string; firsts: RaidFirst[] }[] {
  const groups = new Map<number, { instanceId: number; instanceName: string; firsts: RaidFirst[] }>();
  for (const first of firsts) {
    const group = groups.get(first.instanceId) ?? { instanceId: first.instanceId, instanceName: first.instanceName, firsts: [] };
    group.firsts.push(first);
    groups.set(first.instanceId, group);
  }
  for (const group of groups.values()) group.firsts.sort((a, b) => a.killedAt.getTime() - b.killedAt.getTime());
  return [...groups.values()].sort((a, b) => Math.max(...b.firsts.map((f) => f.killedAt.getTime())) - Math.max(...a.firsts.map((f) => f.killedAt.getTime())));
}

/** The main raid page's "Newest kills": the five latest boss kills, so a visitor sees what moved without reading every table. */
function newestKillsPart(board: RaidBoard, { t, lang }: Pick<WebContext, "t" | "lang">): string {
  const kills = newestKills(board);
  if (!kills.length) return "";
  return `<h2 id="newest">${t("Newest kills", "Dernières victoires")}</h2><div class="table-wrap"><table><thead><tr><th>${t("Boss", "Boss")}</th><th>${t("Raid", "Raid")}</th><th>${t("Guild", "Guilde")}</th><th>${t("When", "Quand")}</th></tr></thead><tbody>`
    + kills.map((kill) => `<tr><td>${escapeHtml(bossTitle(kill.instanceId, kill.encounterId, kill.bossName, lang))}</td><td><a href="${escapeHtml(link(raidBoardPath(kill.instanceId), lang))}">${escapeHtml(RAID_CATALOG[kill.instanceId]?.name[lang] ?? kill.instanceName)}</a></td><td>${guildCell(kill.guild, lang)}</td><td>${utcDateTime(kill.killedAt, lang)}</td></tr>`).join("")
    + `</tbody></table></div>`;
}

/** The main raid page's "By raid" part: the top guilds of each raid, with a link to the raid's own board. */
function perRaidSummaries(board: RaidBoard, { t, lang }: Pick<WebContext, "t" | "lang">, wanted: (guild: BoardGuild) => boolean = () => true): string {
  if (!board.raids.length) return "";
  return `<h2>${t("By raid", "Par raid")}</h2>` + board.raids.map((raid) => `<h3 id="raid-${raid.instanceId}">${escapeHtml(raidTitle(raid, lang))}</h3><div class="table-wrap"><table><thead><tr><th>#</th><th>${t("Guild", "Guilde")}</th><th>${t("Bosses", "Boss")}</th><th>${t("Full clear", "Raid nettoyé")}</th></tr></thead><tbody>`
    + raid.rows.map((row, index) => ({ row, rank: index + 1 })).filter(({ row }) => wanted(row.guild)).slice(0, 10).map(({ row, rank }) => `<tr><td>${rank}</td><td>${guildCell(row.guild, lang)}</td><td>${bossProgress(row.bosses, raid.knownBosses, t)}</td><td>${clearCell(row, lang)}</td></tr>`).join("")
    + `</tbody></table></div><p><a href="${escapeHtml(link(raidBoardPath(raid.instanceId), lang))}">${t("Every boss and guild, kill times, fight lengths and groups →", "Tous les boss et les guildes, les heures, les durées des combats et les groupes →")}</a></p>`).join("");
}

/** One raid's board: every guild ranked, then each guild's bosses with the kill time, the fight length and the raid group. */
export function singleRaidBody(raid: PerRaidBoard<BoardGuild>, { t, lang }: Pick<WebContext, "t" | "lang" | "now">): string {
  const name = escapeHtml(raidTitle(raid, lang));
  let body = HUB_CSS + BOARD_CSS + hubTabs(t, lang, "raids") + breadcrumbs(lang, [[t("Leaderboards", "Classements"), link("/leaderboards/", lang)], [t("Raids", "Raids"), link("/leaderboards/raids/", lang)], [raidTitle(raid, lang), null]], escapeHtml)
    + boardHead("raids", t("Raid progress", "Progression en raid"), name) + RAID_CSS
    + `<div id="ranking">${rankList({ name: t("Guild", "Guilde"), value: t("Bosses", "Boss"), extra: [{ label: t("Full clear", "Raid nettoyé"), num: false }, { label: t("Latest boss", "Dernier boss"), num: false }, { label: t("Speed", "Vitesse") }] },
      raid.rows.slice(0, 100).map((row, index): RankRow => ({ rank: String(index + 1), main: guildCell(row.guild, lang), phone: row.fullClearAt ? `${t("Full clear", "Raid nettoyé")} · ${clearCell(row, lang)}` : `${t("Latest boss", "Dernier boss")} · ${utcDateTime(row.progressAt, lang)}`,
        value: String(bossProgress(row.bosses, raid.knownBosses, t)), valueClass: "score", extra: [clearCell(row, lang), utcDateTime(row.progressAt, lang), String(row.speed ?? "—")] })))}</div>`
    + `<p class="muted">${t(`Guilds ranked by bosses killed in ${name}, then by who cleared it first. ${raid.knownBosses} boss${raid.knownBosses === 1 ? "" : "es"} confirmed so far; a guild that killed them all has cleared the raid.`, `Les guildes classées par boss tués dans ${name}, puis par qui l'a nettoyé en premier. ${raid.knownBosses} boss confirmé${raid.knownBosses === 1 ? "" : "s"} pour l'instant ; une guilde qui les a tous tués a nettoyé le raid.`)}${RAID_BONUS_BOSSES[raid.instanceId] ? ` ${t("The secret boss is a bonus: its kill counts, a full clear does not need it.", "Le boss secret est un bonus : sa victoire compte, mais il n'est pas nécessaire pour nettoyer le raid.")}` : ""}</p>`
    + statStrip([[t("Guilds", "Guildes"), raid.rows.length], [t("Bosses down", "Boss tombés"), `${raid.bossCounts.length}/${Math.max(raid.bossCounts.length, raid.knownBosses)}`], [t("Boss kills", "Boss tués"), raid.bossCounts.reduce((sum, boss) => sum + boss.kills, 0)], [t("Full clears", "Raids nettoyés"), fullClears(raid)]])
    + pageParts(t, [["ranking", t("Guild ranking", "Classement des guildes")], ["bosses", t("Bosses", "Boss")], ["guild-kills", t("Each guild's kills", "Les victoires de chaque guilde")]])
    + bossList(raid, { t, lang }) + joinStrip({ t, lang });
  body += `<h2 id="guild-kills">${t("Each guild's kills", "Les victoires de chaque guilde")}</h2>`;
  for (const row of raid.rows.slice(0, 25)) {
    body += `<h3>${guildCell(row.guild, lang)}</h3><div class="table-wrap"><table><thead><tr><th>${t("Boss", "Boss")}</th><th>${t("First kill", "Première victoire")}</th><th>${t("Fight", "Combat")}</th><th>${t("Raid group", "Groupe de raid")}</th></tr></thead><tbody>`
      + row.kills.map((kill) => {
        const group = [rolesText(kill.composition, lang), classesText(kill.composition, lang)].filter(Boolean).map((part) => escapeHtml(part!));
        return `<tr><td>${escapeHtml(bossTitle(raid.instanceId, kill.encounterId, kill.bossName, lang))}</td><td>${utcDateTime(kill.killedAt, lang)}</td><td>${fightLength(kill.durationSec) ?? "—"}${kill.bestSec && kill.bestSec !== kill.durationSec ? `<br><span class="muted">${t("best", "meilleur")} ${fightLength(kill.bestSec)}</span>` : ""}</td><td>${group.length ? group.join("<br><span class=\"muted\">") + (group.length > 1 ? "</span>" : "") : "—"}</td></tr>`;
      }).join("")
      + `</tbody></table></div>`;
  }
  return body + `<p class="muted">${t("The fight length is the pull time the addon measured, and the group is the raid's classes and roles at the kill; older addons send neither. Speed is 100 for the reference time of each boss (the 5th fastest guild, or the fastest while fewer than five have a time), more is faster, from each guild's best fight; it shows once half the bosses have a time. Only guilds that share their runs publicly are listed.", "La durée du combat est celle mesurée par l'addon, et le groupe donne les classes et les rôles du raid à la victoire ; les anciens addons n'envoient ni l'un ni l'autre. La vitesse vaut 100 au temps de référence de chaque boss (la 5e guilde la plus rapide, ou la plus rapide tant que moins de cinq ont un temps), plus c'est rapide, plus elle monte, d'après le meilleur combat de chaque guilde ; elle s'affiche quand la moitié des boss ont un temps. Seules les guildes qui partagent publiquement leurs parcours sont listées.")} <a href="${link("/leaderboards/raids.json", lang)}">JSON</a></p>`
    + `<p><a href="${link("/leaderboards/raids/", lang)}">${t("All raids →", "Tous les raids →")}</a></p>`;
}

/** /leaderboards/raids/ and /leaderboards/raids.json (also served inside the Forever section: the website strips the prefix). */
export function createRaidProgressWeb(db: PrismaClient): { route: WebRoute } {
  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    const single = /^\/leaderboards\/raids\/(\d{1,7})(\/?)$/u.exec(path);
    if (single) {
      if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
      if (!single[2]) return kit.redirect(`${raidBoardPath(Number(single[1]))}${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
      const raid = (await loadRaidBoard(db, ctx.now)).raids.find((entry) => entry.instanceId === Number(single[1]));
      if (!raid) return null;
      const name = raidTitle(raid, ctx.lang);
      return kit.page(200, name, singleRaidBody(raid, ctx), {
        shareImage: "/images/social/og-raids.jpg",
        documentTitle: ctx.t(`${name} raid progress: guilds, kill times and groups | Guilded`, `${name} : progression en raid, victoires et groupes | Guilded`),
        description: ctx.t(`WoW Forever ${name}: guilds ranked by bosses killed and first full clear, with each kill's time, fight length and raid group.`, `${name} sur WoW Forever : les guildes classées par boss tués et premier raid nettoyé, avec l'heure, la durée et le groupe de chaque victoire.`) });
    }
    const isJson = path === "/leaderboards/raids.json";
    if (!isJson && path !== "/leaderboards/raids/" && path !== "/leaderboards/raids") return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
    if (path === "/leaderboards/raids") return kit.redirect(`/leaderboards/raids/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    const board = await loadRaidBoard(db, ctx.now);
    if (isJson) {
      const text = JSON.stringify(raidBoardJson(board, ctx.now));
      return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : text };
    }
    return kit.page(200, ctx.t("Raid progress", "Progression en raid"), raidBoardBody(board, ctx, readBoardQuery(ctx.request.query)), {
      shareImage: "/images/social/og-raids.jpg",
      documentTitle: ctx.t("WoW Forever raid progress: guilds by bosses killed | Guilded", "Progression en raid de WoW Forever : les guildes par boss tués | Guilded"),
      description: ctx.t("WoW Forever raid progress: guilds ranked by bosses killed in Barrow Deeps, Hyjal Summit and Onyxia's Lair, with kill times and full clears.", "Progression en raid de WoW Forever : les guildes classées par boss tués dans Barrow Deeps, Hyjal Summit et Onyxia's Lair, avec les heures et les raids terminés.") });
  };
  return { route };
}
