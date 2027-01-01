import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { outsideGuildId, visibleOutsideGuilds } from "./armory-outside.js";
import { armoryClassName } from "./armory-sync.js";
import { characterTrust } from "./character-trust.js";
import { currentEdition } from "./edition-context.js";
import { BOARD_CSS, boardBar, boardHead, filterFold, pickMenu, rankList, type RankRow } from "./leaderboard-board.js";
import { HUB_CSS, hubTabs } from "./leaderboard-hub.js";
import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { isHiddenPlayer, loadHiddenIdentity, type HiddenIdentity } from "./profile-privacy.js";
import { escapeHtml, link } from "./web-layout.js";
import type { WebContext, WebKit, WebRoute } from "./web-app.js";
import { inGameGuildNames } from "./in-game-guild-name.js";
import { cleanCharacterName, localClassName } from "./character-display.js";
import { loadLostLetters, type LostLetterBook } from "./lost-letters.js";

// The public level board, /leaderboards/levels/ (board proof relax, 2 December 2026, docs/plans/BOARD_PROOF_RELAX_2026-12-02.md): every
// character of a guild that shares its pages, by level, so the boards are not empty while few players run the companion. Four sources, the
// strongest first for a name seen twice:
//   confirmed  a linked character whose ownership is proven (character-trust.ts);
//   reported   a linked character not proven yet, a row of the guild's in-game roster (an officer's or member's addon read it), or a character
//              an unsigned companion of that server reported;
//   armory     Blizzard's own WoW Forever guild roster (armory-sync.ts, profile-forever-us): first names only, Blizzard's level.
// Only guilds that share their pages (public sharing, not a test server, approved), plus (2 December 2026, owner decision) the guilds that are
// not on Guilded but that Guilded has met in runs and duels, from Blizzard's roster only (armory-outside.ts; the owner can hide one).
// Hidden profiles, names an officer or the owner hid (PublicBoardHide), test and race-hidden members never show.
// By default the page lists Guilded's own rows only. Blizzard's rows are behind ?source=armory (or an outside guild), not indexed and
// without ads until Blizzard's terms are read (owner, 3 December 2026).

export type LevelSource = "confirmed" | "reported" | "armory";
/** `outside`: a guild that is not on Guilded (its rows are Blizzard's roster only); its id is "armory:<slug>". */
export interface LevelGuild { id: string; name: string; slug: string | null; outside?: boolean }
export interface LevelRow { name: string; realm: string; level: number; className: string | null; guild: LevelGuild; source: LevelSource;
  /** When the character reached 60 (the guild's race board and Hall of Fame, race-board.ts); absent when not known. */
  reachedAt?: Date }
export interface LevelBoard { rows: LevelRow[]; builtAt: Date }

type Db = Pick<PrismaClient, "guildSettings" | "character" | "guildRosterEntry" | "deviceCharacter" | "armoryRosterEntry" | "publicProfileHidden" | "webCharacter" | "publicBoardHide"> & Partial<Pick<PrismaClient, "armoryOutsideGuild" | "armoryOutsideMember" | "raceHallEntry" | "levelRaceEntry">>;

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const firstWord = (name: string) => fold(name).split(/\s+/)[0] ?? "";
const titleClass = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  if (!text || text.toUpperCase() === "UNKNOWN") return null;
  return text.split(/[\s_]+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ");
};
const validLevel = (level: number | null | undefined): level is number => typeof level === "number" && Number.isInteger(level) && level >= 1 && level <= 60;

/** Builds the board (pure over what the database returned, so tests can drive it). */
export function mergeLevelRows(input: {
  guilds: LevelGuild[];
  linked: { guildId: string; name: string; realm: string; level: number | null; className: string | null; trust: "confirmed" | "reported" }[];
  roster: { guildId: string; name: string; level: number | null; className: string | null; wowId: bigint | null }[];
  device: { guildId: string; name: string; realm: string; level: number | null; className: string | null }[];
  armory: { guildId: string; name: string; level: number | null; classId: number | null; wowId: bigint }[];
  /** Blizzard's rosters of guilds that are not on Guilded (guildId "armory:<slug>", the guild listed in `guilds` with outside: true). */
  outside?: { guildId: string; name: string; level: number | null; classId: number | null; wowId: bigint }[];
  hidden: HiddenIdentity;
}): LevelRow[] {
  const guilds = new Map(input.guilds.map((guild) => [guild.id, guild]));
  const byName = new Map<string, LevelRow>();
  const firstsByGuild = new Map<string, Set<string>>();
  const rosterIds = new Set(input.roster.flatMap((row) => row.wowId != null ? [`${row.guildId}:${row.wowId}`] : []));
  // Every Blizzard id already on the board: a character is listed once, whichever guild's roster still has it.
  const shownIds = new Set(input.roster.flatMap((row) => row.wowId != null ? [String(row.wowId)] : []));
  const add = (row: Omit<LevelRow, "guild"> & { guildId: string }) => {
    const guild = guilds.get(row.guildId);
    if (!guild || !validLevel(row.level) || isHiddenPlayer(input.hidden, row.name, row.realm)) return;
    // Blizzard rows carry first names only: two players named "Kev" in two guilds are two rows (keyed by guild), never one.
    const key = row.source === "armory" ? `${row.guildId}|${fold(row.name)}` : fold(row.name);
    if (!key || byName.has(key)) return;
    byName.set(key, { name: row.name, realm: row.realm, level: row.level, className: row.className, guild, source: row.source });
    const firsts = firstsByGuild.get(row.guildId) ?? new Set<string>();
    firsts.add(firstWord(row.name));
    firstsByGuild.set(row.guildId, firsts);
  };
  for (const row of input.linked) add({ ...row, level: row.level ?? 0, className: titleClass(row.className), source: row.trust });
  for (const row of input.roster) add({ guildId: row.guildId, name: row.name, realm: "", level: row.level ?? 0, className: titleClass(row.className), source: "reported" });
  for (const row of input.device) add({ ...row, level: row.level ?? 0, className: titleClass(row.className), source: "reported" });
  for (const row of input.armory) {
    // Blizzard gives first names only: a member the addon already showed (same Blizzard id, or the same first name in that guild) is not repeated.
    if (rosterIds.has(`${row.guildId}:${row.wowId}`) || firstsByGuild.get(row.guildId)?.has(firstWord(row.name))) continue;
    shownIds.add(String(row.wowId));
    add({ guildId: row.guildId, name: row.name, realm: "", level: row.level ?? 0, className: armoryClassName(row.classId), source: "armory" });
  }
  for (const row of input.outside ?? []) {
    if (shownIds.has(String(row.wowId))) continue;
    shownIds.add(String(row.wowId));
    add({ guildId: row.guildId, name: row.name, realm: "", level: row.level ?? 0, className: armoryClassName(row.classId), source: "armory" });
  }
  // No cap here: the page filters first, then pages through what is left (levelView).
  return [...byName.values()].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
}

/** Most rows read from each source, in pages of LEVEL_READ_PAGE. Reads take the highest levels first, so a ceiling reached drops the
 * lowest rows only, and it is logged. Below the ceiling every page is read: nothing past the first page is dropped (audit 3 Dec 2026). */
export const LEVEL_READ_CAPS = { linked: 20_000, roster: 20_000, device: 20_000, armory: 40_000, outside: 80_000 } as const;
export const LEVEL_READ_PAGE = 5_000;
// The id breaks ties, so a row never moves between pages while they are read.
const HIGHEST_FIRST = [{ level: "desc" as const }, { name: "asc" as const }, { id: "asc" as const }];

/** The names as the pages print them (docs/NAME_STANDARD.md): the letters the addon cut off put back, no last name that only repeats the first
 * and no "Forever" as a last name. Last step, after every lookup by stored name; a name another row already shows is left as stored. */
export function withShownNames(rows: LevelRow[], book: LostLetterBook): LevelRow[] {
  const taken = new Set(rows.map((row) => row.name.toLowerCase()));
  return rows.map((row) => {
    const name = cleanCharacterName(book.restore(row.name));
    if (name === row.name || taken.has(name.toLowerCase())) return row;
    taken.add(name.toLowerCase());
    return { ...row, name };
  });
}

/** Logs a source that filled its cap: rows past it were left out of the board (audit 3 Dec 2026: no silent truncation). */
export function noteLevelCap(source: keyof typeof LEVEL_READ_CAPS, count: number, log: (line: string) => void = console.warn): boolean {
  if (count < LEVEL_READ_CAPS[source]) return false;
  log(`Race to 60: the ${source} read reached its cap of ${LEVEL_READ_CAPS[source]} rows; lower levels past it are not on the board.`);
  return true;
}

/** Reads one source page by page, highest levels first, until a short page or the source's ceiling. */
export async function readLevelPages<T>(source: keyof typeof LEVEL_READ_CAPS, read: (page: { skip: number; take: number }) => Promise<T[]>, log?: (line: string) => void): Promise<T[]> {
  const cap = LEVEL_READ_CAPS[source];
  const rows: T[] = [];
  while (rows.length < cap) {
    const take = Math.min(LEVEL_READ_PAGE, cap - rows.length);
    const page = await read({ skip: rows.length, take });
    rows.push(...page);
    if (page.length < take) return rows;
  }
  noteLevelCap(source, rows.length, log);
  return rows;
}

export async function loadLevelBoard(db: Db, allows: (discordId: string) => boolean, now = new Date()): Promise<LevelBoard> {
  const settings = await db.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { gameEdition: currentEdition(), isTestServer: false } },
    select: { guildId: true, publicSlug: true, guild: { select: { name: true, discordId: true, page: { select: { slug: true, published: true } } } } }, take: 500 });
  const guilds: LevelGuild[] = settings.filter((row) => allows(row.guild.discordId)).map((row) => ({ id: row.guildId, name: row.guild.name, slug: row.publicSlug ?? (row.guild.page?.published ? row.guild.page.slug : null) }));
  // The in-game guild, never the Discord server's name (Kevin, 13 December 2026), which stays only as the last resort.
  const inGame = await inGameGuildNames(db as never, guilds.map((guild) => guild.id)).catch(() => new Map<string, string>());
  for (const guild of guilds) guild.name = inGame.get(guild.id) ?? guild.name;
  const ids = guilds.map((guild) => guild.id);
  const edition = currentEdition();
  // Guilds that are not on Guilded: Blizzard's roster only (WoW Forever is the only edition they exist for).
  const outsideGuilds = edition === "forever" && db.armoryOutsideGuild ? await visibleOutsideGuilds({ armoryOutsideGuild: db.armoryOutsideGuild }) : [];
  for (const guild of outsideGuilds) guilds.push({ id: outsideGuildId(guild.slug), name: guild.name, slug: null, outside: true });
  if (!guilds.length) return { rows: [], builtAt: now };
  const outsideMembers = db.armoryOutsideMember;
  const [linked, roster, device, armory, outside, hidden] = await Promise.all([
    readLevelPages("linked", (page) => db.character.findMany({ where: { gameEdition: edition, level: { not: null }, member: { guildId: { in: ids }, status: { in: ["ACTIVE", "TRIAL"] }, isTest: false, raceHidden: false } },
      select: { name: true, realm: true, level: true, className: true, confirmedAt: true, linkEvidence: true, member: { select: { guildId: true } } }, orderBy: HIGHEST_FIRST, ...page })),
    readLevelPages("roster", (page) => db.guildRosterEntry.findMany({ where: { guildId: { in: ids }, gameEdition: edition, inGuild: true, level: { not: null } }, select: { guildId: true, name: true, level: true, className: true, wowId: true }, orderBy: HIGHEST_FIRST, ...page })),
    readLevelPages("device", (page) => db.deviceCharacter.findMany({ where: { gameEdition: edition, level: { not: null }, device: { guildId: { in: ids }, revokedAt: null } }, select: { name: true, realm: true, level: true, className: true, device: { select: { guildId: true } } }, orderBy: HIGHEST_FIRST, ...page })),
    readLevelPages("armory", (page) => db.armoryRosterEntry.findMany({ where: { guildId: { in: ids }, level: { not: null } }, select: { guildId: true, name: true, level: true, classId: true, wowId: true }, orderBy: HIGHEST_FIRST, ...page })),
    outsideGuilds.length && outsideMembers
      ? readLevelPages("outside", (page) => outsideMembers.findMany({ where: { guildSlug: { in: outsideGuilds.map((guild) => guild.slug) }, level: { not: null } }, select: { guildSlug: true, name: true, level: true, classId: true, wowId: true }, orderBy: HIGHEST_FIRST, ...page }))
      : Promise.resolve([]),
    loadHiddenIdentity(db)
  ]);
  const rows = mergeLevelRows({
    guilds,
    linked: linked.map((row) => ({ guildId: row.member.guildId, name: row.name, realm: row.realm, level: row.level, className: row.className, trust: characterTrust(row) })),
    roster,
    device: device.flatMap((row) => row.device.guildId ? [{ guildId: row.device.guildId, name: row.name, realm: row.realm, level: row.level, className: row.className }] : []),
    armory,
    outside: outside.map((row) => ({ guildId: outsideGuildId(row.guildSlug), name: row.name, level: row.level, classId: row.classId, wowId: row.wowId })),
    hidden
  });
  const dated = withReachedDates(rows, await loadReachedAt(db, ids), edition);
  return { rows: withShownNames(dated, await loadLostLetters(db as never, edition, async () => hidden)), builtAt: now };
}

type ReachedDb = Partial<Pick<PrismaClient, "raceHallEntry" | "levelRaceEntry">>;
type RaceRead = { guildId: string; nameKey: string; reachedMaxAt: Date | null };
type HallRead = { guildId: string; nameKey: string; reachedAt: Date };
/** When each character of these guilds reached 60, by "guildId|name key": the Hall of Fame's arrival time, else the race board's first
 * sighting at 60 (race-board.ts stores both). A guild with the race board off has none. A failed read only leaves the dates out. */
export async function loadReachedAt(db: ReachedDb, guildIds: string[]): Promise<Map<string, Date>> {
  const out = new Map<string, Date>();
  if (!guildIds.length) return out;
  const [race, hall] = await Promise.all([
    db.levelRaceEntry
      ? db.levelRaceEntry.findMany({ where: { guildId: { in: guildIds }, reachedMaxAt: { not: null } }, select: { guildId: true, nameKey: true, reachedMaxAt: true }, take: 20_000 }).catch((): RaceRead[] => [])
      : Promise.resolve<RaceRead[]>([]),
    db.raceHallEntry
      ? db.raceHallEntry.findMany({ where: { guildId: { in: guildIds }, removed: false }, select: { guildId: true, nameKey: true, reachedAt: true }, take: 20_000 }).catch((): HallRead[] => [])
      : Promise.resolve<HallRead[]>([])
  ]);
  for (const row of race) if (row.reachedMaxAt) out.set(`${row.guildId}|${row.nameKey}`, row.reachedMaxAt);
  for (const row of hall) out.set(`${row.guildId}|${row.nameKey}`, row.reachedAt);
  return out;
}

/** Pure: puts the reached-60 dates on the level 60 rows Guilded saw (never on Blizzard's first-name rows), and orders level 60 by arrival:
 * the earliest first, then the ones with no known date, by name. Other levels keep their order. */
export function withReachedDates(rows: LevelRow[], reached: ReadonlyMap<string, Date>, edition: string): LevelRow[] {
  if (!reached.size) return rows;
  const dated = rows.map((row) => {
    if (row.level !== 60 || row.source === "armory") return row;
    const at = reached.get(`${row.guild.id}|${characterKey(row.name, row.realm, edition)}`);
    return at ? { ...row, reachedAt: at } : row;
  });
  const arrival = (row: LevelRow) => row.reachedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return dated.sort((a, b) => b.level - a.level || (a.level === 60 ? arrival(a) - arrival(b) : 0) || a.name.localeCompare(b.name));
}

export function levelSourceTag(source: LevelSource, lang: "en" | "fr"): string {
  if (source === "confirmed") return "";
  const [label, title] = source === "armory"
    ? lang === "fr" ? ["Armurerie", "Liste de guilde de Blizzard : prénom et niveau seulement"] : ["Armory", "Blizzard's guild roster: first name and level only"]
    : lang === "fr" ? ["signalé", "Vu dans le jeu par l'addon d'un membre, pas encore confirmé"] : ["reported", "Seen in game by a member's addon, not confirmed yet"];
  return ` <span class="tag" title="${escapeHtml(title)}">${escapeHtml(label)}</span>`;
}

/** The tag after the name of a guild that is not on Guilded. */
export function outsideTag(lang: "en" | "fr"): string {
  const [label, title] = lang === "fr" ? ["hors Guilded", "Cette guilde n'utilise pas Guilded : sa liste vient de l'Armurerie de Blizzard"] : ["not on Guilded", "This guild does not use Guilded: its roster comes from Blizzard's Armory"];
  return ` <span class="tag" title="${escapeHtml(title)}">${escapeHtml(label)}</span>`;
}

/** A reached-60 day in the reader's language (UTC, like the race board). */
const reachedDay = (at: Date, lang: "en" | "fr") => at.toLocaleDateString(lang === "fr" ? "fr-CA" : "en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export interface LevelFilters {
  className: string | null; guild: string | null;
  /** Part of a character or guild name (the guild since website pick WP3). */
  q?: string | null;
  /** Show Blizzard's Armory rows too (always on for a guild that is not on Guilded: it has no other rows). */
  armory?: boolean;
  page?: number;
}
export const LEVEL_PAGE_SIZE = 100;
const JSON_ROWS = 2_000;

/** The board narrowed by the filters (before any cap): players seen through Guilded first, Blizzard's Armory rows after them. */
export function levelView(board: LevelBoard, filters: LevelFilters) {
  const armory = !!filters.armory || !!filters.guild?.startsWith("armory:");
  const q = fold(filters.q ?? "");
  const inGuild = board.rows.filter((row) => !filters.guild || row.guild.slug === filters.guild || row.guild.id === filters.guild);
  const matching = inGuild.filter((row) => (!filters.className || row.className?.toLowerCase() === filters.className.toLowerCase()) && (!q || fold(row.name).includes(q) || fold(row.guild.name).includes(q)));
  const own = matching.filter((row) => row.source !== "armory");
  const blizzard = matching.filter((row) => row.source === "armory");
  const rows = armory ? [...own, ...blizzard] : own;
  return {
    armory, rows,
    /** Rows these filters would add with the Armory shown. */
    hidden: armory ? 0 : blizzard.length,
    at60: rows.filter((row) => row.level === 60).length,
    guilds: new Set(rows.map((row) => row.guild.id)).size,
    classes: [...new Set(inGuild.filter((row) => armory || row.source !== "armory").flatMap((row) => row.className ? [row.className] : []))].sort()
  };
}

/** The query parameters that keep this view (the Armory one is also what tells the website to show no ads on it). */
const levelParams = (filters: LevelFilters, page = 1): Record<string, string | null> => ({
  class: filters.className, guild: filters.guild, q: filters.q?.trim() || null, source: filters.armory ? "armory" : null, page: page > 1 ? String(page) : null });

const LEVELS_CSS = `<style>.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.tabs a{border:1px solid var(--line);border-radius:6px;padding:4px 12px;text-decoration:none}.tabs a.on{background:var(--gold);color:#111;border-color:var(--gold)}.levels-legend{font-size:14px}.levels-legend .tag{margin:0 2px}.levels-search{display:flex;gap:8px;margin:12px 0;max-width:420px}.levels-search input{flex:1;min-width:0}.levels-pages{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:14px 0}</style>`;

export function levelBoardBody(board: LevelBoard, ctx: Pick<WebContext, "t" | "lang">, filters: LevelFilters): string {
  const { t, lang } = ctx;
  const view = levelView(board, filters);
  const to = (change: Partial<LevelFilters>, page = 1) => link("/leaderboards/levels/", lang, levelParams({ ...filters, ...change }, page));
  const number = (value: number) => value.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");
  let body = HUB_CSS + BOARD_CSS + LEVELS_CSS + hubTabs(t, lang, "levels") + boardHead(null, "Guilded", t("Race to 60", "Course au niveau 60"));
  const about = `<p class="muted">${view.armory
      ? t("Players seen through Guilded come first, then Blizzard's guild rosters: members nobody has linked yet, and guilds that do not use Guilded.", "Les joueurs vus par Guilded sont en premier, puis les listes de guilde de Blizzard : les membres que personne n'a encore liés et les guildes qui n'utilisent pas Guilded.")
      : t("Characters of the guilds that share their pages, by level, as linked by their owners or seen in game by the guild's own addons.", "Les personnages des guildes qui partagent leurs pages, par niveau, liés par leur propriétaire ou vus dans le jeu par les addons de la guilde.")}</p>`
    + `<div class="kpis"><span><b>${number(view.rows.length)}</b> ${t("characters", "personnages")}</span><span><b>${number(view.at60)}</b> ${t("at level 60", "au niveau 60")}</span><span><b>${number(view.guilds)}</b> ${view.guilds === 1 ? t("guild", "guilde") : t("guilds", "guildes")}</span></div>`;
  if (!board.rows.length) {
    return body + about + `<div class="notice">${t("No level is known yet. A guild appears here once one of its members runs the Guilded addon, or once Blizzard's roster of the guild is read.", "Aucun niveau n'est encore connu. Une guilde apparaît ici dès qu'un de ses membres utilise l'addon Guilded, ou dès que la liste de guilde de Blizzard est lue.")}</div>`;
  }
  const bar = [pickMenu(t("Source", "Source"), [{ label: t("Guilded players", "Joueurs Guilded"), href: to({ armory: false, guild: filters.guild?.startsWith("armory:") ? null : filters.guild }), on: !view.armory }, { label: t("With Blizzard's Armory", "Avec l'Armurerie de Blizzard"), href: to({ armory: true }), on: view.armory, nofollow: true }]),
    pickMenu(t("Class", "Classe"), [{ label: t("All classes", "Toutes les classes"), short: t("Class", "Classe"), href: to({ className: null }), on: !filters.className }, ...(view.classes.length > 1 ? view.classes.map((cls) => ({ label: localClassName(cls, lang), href: to({ className: cls }), on: filters.className?.toLowerCase() === cls.toLowerCase() })) : [])])];
  // A plain GET form (no script): the other filters travel as hidden fields.
  const kept = { ...levelParams({ ...filters, q: null }), lang: lang === "fr" ? "fr" : null };
  const label = t("Find a character or guild", "Trouver un personnage ou une guilde");
  const search = `<form class="levels-search" method="get" action="${escapeHtml(link("/leaderboards/levels/", lang).split("?")[0]!)}" role="search">`
    + Object.entries(kept).flatMap(([name, value]) => (value ? [`<input type="hidden" name="${name}" value="${escapeHtml(value)}">`] : [])).join("")
    + `<input name="q" type="search" maxlength="40" value="${escapeHtml(filters.q ?? "")}" aria-label="${label}" placeholder="${label}" autocomplete="off"><button class="button" type="submit">${t("Search", "Chercher")}</button></form>`;
  body += boardBar(...bar, filterFold(t, search, filters.q ? 1 : 0));
  const more = view.hidden ? `<p class="muted">${t(`${number(view.hidden)} more from Blizzard's Armory.`, `${number(view.hidden)} de plus dans l'Armurerie de Blizzard.`)} <a href="${to({ armory: true })}" rel="nofollow">${t("Show them", "Les afficher")}</a></p>` : "";
  if (!view.rows.length) return body + `<div class="notice">${t("No character matches.", "Aucun personnage ne correspond.")}</div>` + more;
  const pages = Math.ceil(view.rows.length / LEVEL_PAGE_SIZE);
  const page = Math.min(Math.max(1, Math.trunc(filters.page ?? 1) || 1), pages);
  const first = (page - 1) * LEVEL_PAGE_SIZE;
  // A guild that is not on Guilded has no page of its own: its name narrows this board to it.
  const guildHref = (guild: LevelRow["guild"]) => guild.outside ? link("/leaderboards/levels/", lang, { guild: guild.id }) : link(`/leaderboards/guild/${encodeURIComponent(guild.slug ?? guild.id)}`, lang);
  // The reached-60 column shows only when a row of this page has a date.
  const dates = view.rows.slice(first, first + LEVEL_PAGE_SIZE).some((row) => row.reachedAt);
  body += rankList({ name: t("Character", "Personnage"), value: t("Level", "Niveau"), extra: dates ? [{ label: t("Reached 60", "60 atteint le"), num: false }] : [] },
    view.rows.slice(first, first + LEVEL_PAGE_SIZE).map((row, index): RankRow => {
      const reached = row.reachedAt ? `<time datetime="${row.reachedAt.toISOString()}">${reachedDay(row.reachedAt, lang)}</time>` : "";
      return { rank: String(first + index + 1), main: `${escapeHtml(row.name)}${levelSourceTag(row.source, lang)}`, sub: [escapeHtml(localClassName(row.className, lang)), `<a href="${guildHref(row.guild)}">${escapeHtml(row.guild.name)}</a>${row.guild.outside ? outsideTag(lang) : ""}`].filter(Boolean).join(" · "),
        ...(reached ? { phone: `${t("Reached 60", "60 atteint le")} ${reached}` } : {}), value: String(row.level), valueClass: "score", extra: dates ? [reached] : [] };
    }));
  if (pages > 1) {
    body += `<nav class="levels-pages" aria-label="${t("Pages", "Pages")}">${page > 1 ? `<a rel="prev" href="${to({}, page - 1)}">${t("← Previous", "← Précédent")}</a>` : ""}`
      + `<span>${t(`Page ${page} of ${pages}`, `Page ${page} sur ${pages}`)}</span>${page < pages ? `<a rel="next" href="${to({}, page + 1)}">${t("Next →", "Suivant →")}</a>` : ""}</nav>`;
  }
  return body + more + about + `<p class="muted levels-legend">${t("No tag: a linked character whose owner is confirmed.", "Sans étiquette : un personnage lié dont le propriétaire est confirmé.")} ${levelSourceTag("reported", lang)} ${t("seen by a member's addon, not confirmed yet.", "vu par l'addon d'un membre, pas encore confirmé.")}${view.armory ? ` ${levelSourceTag("armory", lang)} ${t("from Blizzard's guild roster (first name only).", "de la liste de guilde de Blizzard (prénom seulement).")}` : ""} <a href="${link("/leaderboards/levels.json", lang, { source: view.armory ? "armory" : null })}">JSON</a></p>`;
}

export function levelBoardJson(board: LevelBoard, filters: LevelFilters = { className: null, guild: null }): Record<string, unknown> {
  const view = levelView(board, filters);
  return { builtAt: board.builtAt.toISOString(), total: view.rows.length, at60: view.at60, guilds: view.guilds, armory: view.armory,
    characters: view.rows.slice(0, JSON_ROWS).map((row) => ({ name: row.name, realm: row.realm || null, level: row.level, class: row.className, guild: row.guild.name, guildSlug: row.guild.slug, source: row.source, ...(row.reachedAt ? { reached60At: row.reachedAt.toISOString() } : {}), ...(row.guild.outside ? { guildOnGuilded: false } : {}) })) };
}

/** /leaderboards/levels/ and /leaderboards/levels.json (also inside the Forever section: the website strips the prefix). */
export function createLevelBoardWeb(db: Db, allows: (discordId: string) => boolean, ttlMs = 60_000): { route: WebRoute } {
  let memo: { at: number; edition: string; value: Promise<LevelBoard> } | null = null;
  // The last board that finished building. A cold build reads every source and can take close to 20 seconds, past the website
  // Worker's limit, so an expired board is served while the next one builds (Google saw 184 of these pages time out, 17 Dec 2026).
  let ready: { at: number; edition: string; board: LevelBoard } | null = null;
  registerLeaderboardCache(() => { memo = null; });
  const board = (now: Date): Promise<LevelBoard> => {
    const edition = currentEdition();
    if (!memo || memo.edition !== edition || now.getTime() - memo.at > ttlMs) {
      const at = now.getTime();
      const value = loadLevelBoard(db, allows, now);
      memo = { at, edition, value };
      value.then((built) => { if (!ready || ready.at <= at || ready.edition !== edition) ready = { at, edition, board: built }; }, () => { if (memo?.value === value) memo = null; });
    }
    return ready?.edition === edition ? Promise.resolve(ready.board) : memo.value;
  };
  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    const isJson = path === "/leaderboards/levels.json";
    if (!isJson && path !== "/leaderboards/levels/" && path !== "/leaderboards/levels") return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
    if (path === "/leaderboards/levels") return kit.redirect(`/leaderboards/levels/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    const data = await board(ctx.now);
    const param = (name: string, max: number) => ctx.request.query.get(name)?.slice(0, max).trim() || null;
    const filters: LevelFilters = { className: param("class", 30), guild: param("guild", 60), q: param("q", 40), armory: param("source", 10) === "armory", page: Number(param("page", 6)) || 1 };
    if (isJson) {
      const text = JSON.stringify(levelBoardJson(data, filters));
      return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : text };
    }
    return kit.page(200, ctx.t("Race to 60", "Course au niveau 60"), levelBoardBody(data, ctx, filters), {
      description: ctx.t("WoW Forever race to 60: characters of the guilds on Guilded, by level.", "Course au niveau 60 de WoW Forever : les personnages des guildes de Guilded, par niveau."),
      languageParams: levelParams(filters, filters.page),
      // Armory views and search results stay out of search engines (the website shows no ads on the Armory ones: worker/ads.mjs).
      noindex: levelView(data, filters).armory || !!filters.q });
  };
  return { route };
}
