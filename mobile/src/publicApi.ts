import { ApiError, getJsonBounded } from "./api";

// Public, read-only data: the same ratings and guild pages the website shows. No credential is sent.

export interface BoardCharacter { rank: number; name: string; realm: string | null; className: string | null; role: string | null; points: number; /** The character's guild (server 9.6.5+); null when unknown or older servers. */ guild: string | null; /** The season title earned (Season 3 on), in the app's language. */ title?: string }
export interface BoardGuild { rank: number; id: string; name: string; slug: string | null; points: number; rated: number }
export interface BoardBracket { key: string; name: string; characters: BoardCharacter[]; guilds: BoardGuild[] }
export interface SeasonChoice { id: string; label: string }
export interface Boards { season: string; seasonId: string; seasons: SeasonChoice[]; brackets: BoardBracket[] }
export interface DuelPlayer { rank: number | null; name: string; realm: string | null; className: string | null; level: number | null; guild: string | null; rating: number; ranked: boolean; wins: number; losses: number; winRate: number; streak: number }
export interface Duels { season: string; seasons: SeasonChoice[]; duels: number; players: DuelPlayer[]; /** The latest duels, newest first (page review 19). */ recent: RecentDuel[] }
export interface RecentDuel { at: string; winner: string; loser: string; winnerChange: number; loserChange: number; rated: boolean; fled: boolean }

export interface PublicRosterRow { name: string; className: string; role: "TANK" | "HEALER" | "DPS"; bench: boolean; trial: boolean }
export interface PublicRankingRow { name: string; ep: number; gp: number; pr: number; belowMin: boolean }
export interface PublicCore {
  name: string; description: string | null; schedule: string | null; lootMode: string;
  roster: PublicRosterRow[]; ranking: PublicRankingRow[];
}
export interface PublicGuild { slug: string; name: string; intro: string | null; edition: string | null; cores: PublicCore[]; dungeonPage: string | null }

const obj = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown): string | null => typeof v === "string" && v ? v : null;
const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;

export function parseSeasons(value: unknown): SeasonChoice[] {
  return arr(value).flatMap((raw) => { const s = obj(raw); return s && str(s.id) ? [{ id: str(s.id)!, label: str(s.label) ?? str(s.id)! }] : []; });
}

export function parseBoards(body: unknown): Boards {
  const data = obj(body);
  if (!data) throw new Error("The boards answer was not understood.");
  return {
    season: str(data.season) ?? "", seasonId: str(data.seasonId) ?? "", seasons: parseSeasons(data.seasons),
    brackets: arr(data.brackets).flatMap((raw) => {
      const b = obj(raw);
      if (!b || !str(b.key)) return [];
      return [{
        key: str(b.key)!, name: str(b.name) ?? str(b.key)!,
        characters: arr(b.characters).flatMap((r) => { const c = obj(r); return c && str(c.name) ? [{ rank: num(c.rank), name: str(c.name)!, realm: str(c.realm), className: str(c.className), role: str(c.role), points: num(c.points), guild: str(c.guild), ...(str(obj(c.title)?.name) ? { title: str(obj(c.title)!.name)! } : {}) }] : []; }),
        guilds: arr(b.guilds).flatMap((r) => { const g = obj(r); return g && str(g.id) && str(g.name) ? [{ rank: num(g.rank), id: str(g.id)!, name: str(g.name)!, slug: str(g.slug), points: num(g.points), rated: num(g.rated) }] : []; })
      }];
    })
  };
}

/** The duel ladder (GET /leaderboards/duels.json). The server answers 404 until the ladder opens (1 December 2026). */
export function parseDuels(body: unknown): Duels {
  const data = obj(body);
  if (!data) throw new Error("The duels answer was not understood.");
  return {
    season: str(data.season) ?? "", seasons: parseSeasons(data.seasons), duels: num(data.duels),
    players: arr(data.players).flatMap((raw) => {
      const p = obj(raw);
      if (!p || !str(p.name)) return [];
      return [{ rank: typeof p.rank === "number" ? p.rank : null, name: str(p.name)!, realm: str(p.realm), className: str(p.className), level: typeof p.level === "number" ? p.level : null, guild: str(p.guild),
        rating: num(p.rating), ranked: p.ranked === true, wins: num(p.wins), losses: num(p.losses), winRate: num(p.winRate), streak: num(p.streak) }];
    }),
    recent: arr(data.recent).slice(0, 10).flatMap((raw) => {
      const d = obj(raw);
      if (!d || !str(d.winner) || !str(d.loser)) return [];
      return [{ at: str(d.at) ?? "", winner: str(d.winner)!.slice(0, 40), loser: str(d.loser)!.slice(0, 40), winnerChange: num(d.winnerChange), loserChange: num(d.loserChange), rated: d.rated === true, fled: d.fled === true }];
    })
  };
}

export interface RaidGuildRow { rank: number; name: string; slug: string | null; bosses: number; worldFirsts: number; lastKillAt: string | null }
export interface RaidFirst { instance: string; boss: string; difficulty: string | null; guild: string; slug: string | null; killedAt: string | null }
export interface RaidKill { boss: string; killedAt: string | null; durationSec: number | null }
export interface RaidGuildKills { name: string; slug: string | null; bosses: number; kills: RaidKill[] }
/** One raid's own board: how many bosses Guilded knows in it, and each guild's first kill of each. */
export interface RaidProgress { instanceId: number; instance: string; knownBosses: number; guilds: RaidGuildKills[] }
/** `raids` is missing from an older server's answer, and from a copy saved by an earlier version of the app. */
export interface RaidBoard { opensAt: string | null; open: boolean; totalKills: number; guilds: RaidGuildRow[]; firsts: RaidFirst[]; raids?: RaidProgress[] }

/** Raid progress (GET /leaderboards/raids.json): guilds by bosses killed, and the first kill of each boss among them (`worldFirsts` in the JSON: Guilded guilds only). Boss names are English. */
export function parseRaids(body: unknown): RaidBoard {
  const data = obj(body);
  if (!data) throw new Error("The raid progress answer was not understood.");
  return {
    opensAt: str(data.opensAt), open: data.open === true, totalKills: num(data.totalKills),
    guilds: arr(data.guilds).flatMap((raw) => { const g = obj(raw); return g && str(g.name) ? [{ rank: num(g.rank), name: str(g.name)!, slug: str(g.slug), bosses: num(g.bosses), worldFirsts: num(g.worldFirsts), lastKillAt: str(g.lastKillAt) }] : []; }),
    firsts: arr(data.firsts).flatMap((raw) => { const f = obj(raw); return f && str(f.boss) && str(f.guild) ? [{ instance: str(f.instance) ?? "", boss: str(f.boss)!, difficulty: str(f.difficulty), guild: str(f.guild)!, slug: str(f.slug), killedAt: str(f.killedAt) }] : []; }),
    raids: arr(data.raids).flatMap((raw) => {
      const r = obj(raw);
      if (!r || !str(r.instance)) return [];
      return [{
        instanceId: num(r.instanceId), instance: str(r.instance)!, knownBosses: num(r.knownBosses),
        guilds: arr(r.guilds).flatMap((entry) => { const g = obj(entry); return g && str(g.name) ? [{ name: str(g.name)!, slug: str(g.slug), bosses: num(g.bosses),
          kills: arr(g.kills).flatMap((line) => { const k = obj(line); return k && str(k.boss) ? [{ boss: str(k.boss)!, killedAt: str(k.killedAt), durationSec: num(k.durationSec) || null }] : []; }) }] : []; })
      }];
    })
  };
}
export const fetchRaids = async (origin: string): Promise<RaidBoard> => parseRaids(await getJson(`${origin}/leaderboards/raids.json`));

const ROLES = new Set(["TANK", "HEALER", "DPS"]);
export function parsePublicGuild(body: unknown): PublicGuild {
  const data = obj(body);
  if (!data || !str(data.slug) || !str(data.name)) throw new Error("The guild answer was not understood.");
  return {
    slug: str(data.slug)!, name: str(data.name)!, intro: str(data.intro), edition: str(data.edition), dungeonPage: str(data.dungeonPage),
    cores: arr(data.cores).flatMap((raw) => {
      const c = obj(raw);
      if (!c || !str(c.name)) return [];
      return [{
        name: str(c.name)!, description: str(c.description), schedule: str(c.schedule), lootMode: str(c.lootMode) ?? "",
        roster: arr(c.roster).flatMap((r) => { const m = obj(r); return m && str(m.name) ? [{ name: str(m.name)!, className: str(m.className) ?? "", role: (ROLES.has(String(m.role)) ? m.role : "DPS") as PublicRosterRow["role"], bench: m.bench === true, trial: m.trial === true }] : []; }),
        ranking: arr(c.ranking).flatMap((r) => { const m = obj(r); return m && str(m.name) ? [{ name: str(m.name)!, ep: num(m.ep), gp: num(m.gp), pr: num(m.pr), belowMin: m.belowMin === true }] : []; })
      }];
    })
  };
}

const getJson = getJsonBounded;

export const fetchBoards = async (origin: string, lang: "en" | "fr", season?: string): Promise<Boards> =>
  // Page review 18: up to 50 rows of each board. Each dungeon's runs have their own answer (leaderboards.ts).
  parseBoards(await getJson(`${origin}/leaderboards/boards.json?lang=${lang}&limit=50${season ? `&season=${encodeURIComponent(season)}` : ""}`));
/** Null while the duel ladder is not open yet (the server answers 404). */
export const fetchDuels = async (origin: string, lang: "en" | "fr", season?: string): Promise<Duels | null> => {
  try { return parseDuels(await getJson(`${origin}/leaderboards/duels.json?lang=${lang}${season ? `&when=${encodeURIComponent(season)}` : ""}`)); }
  catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
};
/** (10.0) One role's grade board (GET /leaderboards/roles.json?role=tank|healer|dps): grades 0-100 from the game's damage meter. */
export type GradeRoleKey = "tank" | "healer" | "dps";
/** In how many of the counted dungeons a grade compares the player with their own class, partly with it, or with everyone of the role. */
export interface ComparedCount { class: number; mixed: number; role: number }
export interface RoleGradeRow { rank: number; name: string; className: string | null; guild: string | null; grade: number; best: number; dungeons: number; /** Left out by a site older than role grades version 4. */ compared?: ComparedCount }
export interface RoleGradeBoard { role: GradeRoleKey; minCohort: number; minDungeons: number; /** Runs of the own class from which it starts to count, and counts fully. */ classFrom?: number; classFull?: number; players: RoleGradeRow[]; /** (27 December 2026) The beta line in both languages, when the site sends one. */ betaNote?: { en: string; fr: string } }
const comparedOf = (raw: unknown): { compared?: ComparedCount } => {
  const count = obj(raw), compared = { class: num(count?.class), mixed: num(count?.mixed), role: num(count?.role) };
  return compared.class + compared.mixed + compared.role > 0 ? { compared } : {};
};
/** Who a row's grades compare the player with, in the website's words (role-board-web.ts comparedText). */
export function comparedText(count: ComparedCount, role: GradeRoleKey, lang: "en" | "fr"): string {
  const fr = lang === "fr", total = count.class + count.mixed + count.role;
  const label = { class: fr ? "sa classe" : "own class", mixed: fr ? "classe et rôle" : "class and role",
    role: role === "tank" ? (fr ? "tous les tanks" : "all tanks") : role === "healer" ? (fr ? "tous les soigneurs" : "all healers") : fr ? "tous les DPS" : "all DPS" };
  const one = (["class", "mixed", "role"] as const).find((how) => count[how] === total);
  const how = count.class ? "class" : "mixed";
  return `${fr ? "comparé à :" : "vs"} ${one ? label[one] : `${label[how]} ${fr ? "dans" : "in"} ${count[how]} ${fr ? "sur" : "of"} ${total}`}`;
}
export function parseRoleBoard(body: unknown): RoleGradeBoard {
  const data = obj(body);
  if (!data) throw new Error("The role board answer was not understood.");
  const rules = obj(data.rules);
  const role = data.role === "tank" || data.role === "healer" ? data.role : "dps";
  const classFrom = num(rules?.classFrom), classFull = num(rules?.classFull);
  const note = obj(data.betaNote), noteEn = str(note?.en), noteFr = str(note?.fr);
  return { role, minCohort: num(rules?.minCohort) || 20, minDungeons: num(rules?.minDungeons) || 3, ...(classFull ? { classFrom, classFull } : {}), ...(noteEn && noteFr ? { betaNote: { en: noteEn, fr: noteFr } } : {}),
    players: arr(data.players).flatMap((raw) => { const p = obj(raw); return p && str(p.name) ? [{ rank: num(p.rank), name: str(p.name)!, className: str(p.class), guild: str(p.guild), grade: num(p.grade), best: num(p.best), dungeons: num(p.dungeons), ...comparedOf(p.compared) }] : []; }) };
}
export const fetchRoleBoard = async (origin: string, role: GradeRoleKey): Promise<RoleGradeBoard> => parseRoleBoard(await getJson(`${origin}/leaderboards/roles.json?role=${role}`));
/** Grade colours, the same steps as the website and the addon (Warcraft Logs style). */
export function gradeColor(grade: number): string {
  const steps: [number, string][] = [[100, "#e5cc80"], [99, "#e268a8"], [95, "#ff8000"], [75, "#a335ee"], [50, "#0070ff"], [25, "#1eff00"]];
  return steps.find(([floor]) => Math.floor(grade) >= floor)?.[1] ?? "#9d9d9d";
}
export const fetchPublicGuild = async (origin: string, slug: string): Promise<PublicGuild> => parsePublicGuild(await getJson(`${origin}/g/${encodeURIComponent(slug)}/guild.json`));

export const SHEET_SLOTS = ["HEAD", "NECK", "SHOULDER", "BACK", "CHEST", "SHIRT", "TABARD", "WRIST", "HANDS", "WAIST", "LEGS", "FEET", "FINGER_1", "FINGER_2", "TRINKET_1", "TRINKET_2", "MAIN_HAND", "OFF_HAND", "RANGED"] as const;
export type SheetSlot = typeof SHEET_SLOTS[number];
export const SHEET_QUALITIES = ["POOR", "COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"] as const;
export type SheetQuality = typeof SHEET_QUALITIES[number];
export const SHEET_STATS = ["health", "power", "strength", "agility", "stamina", "intellect", "spirit", "armor", "attack_power", "melee_crit", "ranged_crit", "spell_crit", "dodge", "parry", "block", "spell_power", "mana_regen"] as const;
export type SheetStatKey = typeof SHEET_STATS[number];
export interface SheetItem { slot: SheetSlot; itemId: number; name: string; quality: SheetQuality; enchants: string[]; level: number | null; icon: string | null; iconUrl: string | null }
export interface SheetTalent { name: string; rank: number; spellId: number | null }
export interface SheetSpec { name: string; points: number; talents: SheetTalent[] }
export interface SheetStat { key: SheetStatKey; value: number }
export interface SheetProfession { name: string; skill: number; max: number }
/** The WoW Forever armory "character sheet" (GET /leaderboards/character/<name>/sheet.json). `figure` and item `iconUrl` are site-relative paths. */
export interface CharacterSheet {
  id: string | null; name: string; level: number | null; className: string | null; race: string | null; gender: string | null; faction: string | null; guild: string | null; fetchedAt: string | null;
  figure: string | null; gear: SheetItem[]; specs: SheetSpec[]; stats: SheetStat[]; professions: SheetProfession[]; pvp: { honorableKills: number; rank: number | null } | null;
}
const optNum = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const sitePath = (v: unknown): string | null => { const s = str(v); return s && s.startsWith("/") && !s.startsWith("//") ? s : null; };

/** Defensive read of the armory sheet: malformed rows are dropped and every list is capped. Null when the body is not a sheet. */
export function parseCharacterSheet(body: unknown): CharacterSheet | null {
  const data = obj(body);
  const sheet = data && "sheet" in data ? obj(data.sheet) : data;
  if (!sheet || !str(sheet.name)) return null;
  const pvp = obj(sheet.pvp);
  return {
    id: str(sheet.id), name: str(sheet.name)!, level: optNum(sheet.level), className: str(sheet.className), race: str(sheet.race), gender: str(sheet.gender), faction: str(sheet.faction), guild: str(sheet.guild), fetchedAt: str(sheet.fetchedAt),
    figure: sitePath(sheet.figure),
    gear: arr(sheet.gear).slice(0, 40).flatMap((raw) => {
      const g = obj(raw);
      if (!g || !str(g.name) || !(SHEET_SLOTS as readonly string[]).includes(String(g.slot))) return [];
      const quality = (SHEET_QUALITIES as readonly string[]).includes(String(g.quality)) ? g.quality as SheetQuality : "COMMON";
      return [{ slot: g.slot as SheetSlot, itemId: num(g.itemId), name: str(g.name)!, quality, enchants: arr(g.enchants).flatMap((e) => str(e) ? [str(e)!] : []).slice(0, 6), level: optNum(g.level), icon: str(g.icon), iconUrl: sitePath(g.iconUrl) }];
    }),
    specs: arr(sheet.specs).slice(0, 5).flatMap((raw) => {
      const s = obj(raw);
      if (!s || !str(s.name)) return [];
      return [{ name: str(s.name)!, points: num(s.points), talents: arr(s.talents).slice(0, 60).flatMap((t) => { const k = obj(t); return k && str(k.name) ? [{ name: str(k.name)!, rank: num(k.rank), spellId: optNum(k.spellId) }] : []; }) }];
    }),
    stats: arr(sheet.stats).slice(0, 40).flatMap((raw) => { const s = obj(raw); return s && (SHEET_STATS as readonly string[]).includes(String(s.key)) && optNum(s.value) !== null ? [{ key: s.key as SheetStatKey, value: s.value as number }] : []; }),
    professions: arr(sheet.professions).slice(0, 10).flatMap((raw) => { const p = obj(raw); return p && str(p.name) ? [{ name: str(p.name)!, skill: num(p.skill), max: num(p.max) }] : []; }),
    pvp: pvp ? { honorableKills: num(pvp.honorableKills), rank: optNum(pvp.rank) } : null
  };
}
/** Null when the character has no armory sheet (the server answers 404). */
export async function fetchCharacterSheet(origin: string, name: string): Promise<CharacterSheet | null> {
  try { return parseCharacterSheet(await getJson(`${origin}/leaderboards/character/${encodeURIComponent(name)}/sheet.json`)); }
  catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
}
/** A site-relative path (figure, item icon) as a full address. */
export const siteUrl = (origin: string, path: string | null): string | null => path ? `${origin}${path}` : null;

/** WoW class colours, so names read like the game. */
export function classColor(className: string | null): string {
  const key = (className ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return ({ warrior: "#c79c6e", paladin: "#f58cba", hunter: "#abd473", rogue: "#fff569", priest: "#ffffff", shaman: "#0070de", mage: "#69ccf0", warlock: "#9482c9", druid: "#ff7d0a",
    deathknight: "#c41f3b", monk: "#00ff96", demonhunter: "#a330c9", evoker: "#33937f" } as Record<string, string>)[key] ?? "#f3f0e7";
}

/** Characters per class across a guild's cores (each character once), biggest first: a class mix from the public page. */
export function classMix(guild: PublicGuild): { className: string; count: number }[] {
  const seen = new Map<string, string>();
  for (const core of guild.cores) for (const m of core.roster) if (!seen.has(m.name.toLowerCase())) seen.set(m.name.toLowerCase(), m.className || "Unknown");
  const counts = new Map<string, number>();
  for (const className of seen.values()) counts.set(className, (counts.get(className) ?? 0) + 1);
  return [...counts].map(([className, count]) => ({ className, count })).sort((a, b) => b.count - a.count || a.className.localeCompare(b.className));
}
