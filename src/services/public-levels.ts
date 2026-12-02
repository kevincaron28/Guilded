import type { PrismaClient } from "../generated/prisma/client.js";
import { outsideGuildId, visibleOutsideGuilds } from "./armory-outside.js";
import { armoryClassName } from "./armory-sync.js";
import { characterTrust } from "./character-trust.js";
import { currentEdition } from "./edition-context.js";
import { HUB_CSS, hubTabs } from "./leaderboard-hub.js";
import { registerLeaderboardCache } from "./leaderboard-cache-hooks.js";
import { isHiddenPlayer, loadHiddenIdentity, type HiddenIdentity } from "./profile-privacy.js";
import { escapeHtml, link } from "./web-layout.js";
import type { WebContext, WebKit, WebRoute } from "./web-app.js";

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

export type LevelSource = "confirmed" | "reported" | "armory";
/** `outside`: a guild that is not on Guilded (its rows are Blizzard's roster only); its id is "armory:<slug>". */
export interface LevelGuild { id: string; name: string; slug: string | null; outside?: boolean }
export interface LevelRow { name: string; realm: string; level: number; className: string | null; guild: LevelGuild; source: LevelSource }
export interface LevelBoard { rows: LevelRow[]; at60: number; guilds: number; builtAt: Date }

type Db = Pick<PrismaClient, "guildSettings" | "character" | "guildRosterEntry" | "deviceCharacter" | "armoryRosterEntry" | "publicProfileHidden" | "webCharacter" | "publicBoardHide"> & Partial<Pick<PrismaClient, "armoryOutsideGuild" | "armoryOutsideMember">>;

const MAX_ROWS = 5_000;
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
  return [...byName.values()].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).slice(0, MAX_ROWS);
}

export async function loadLevelBoard(db: Db, allows: (discordId: string) => boolean, now = new Date()): Promise<LevelBoard> {
  const settings = await db.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { gameEdition: currentEdition(), isTestServer: false } },
    select: { guildId: true, publicSlug: true, guild: { select: { name: true, discordId: true, page: { select: { slug: true, published: true } } } } }, take: 500 });
  const guilds: LevelGuild[] = settings.filter((row) => allows(row.guild.discordId)).map((row) => ({ id: row.guildId, name: row.guild.name, slug: row.publicSlug ?? (row.guild.page?.published ? row.guild.page.slug : null) }));
  const ids = guilds.map((guild) => guild.id);
  const edition = currentEdition();
  // Guilds that are not on Guilded: Blizzard's roster only (WoW Forever is the only edition they exist for).
  const outsideGuilds = edition === "forever" && db.armoryOutsideGuild ? await visibleOutsideGuilds({ armoryOutsideGuild: db.armoryOutsideGuild }) : [];
  for (const guild of outsideGuilds) guilds.push({ id: outsideGuildId(guild.slug), name: guild.name, slug: null, outside: true });
  if (!guilds.length) return { rows: [], at60: 0, guilds: 0, builtAt: now };
  const [linked, roster, device, armory, outside, hidden] = await Promise.all([
    db.character.findMany({ where: { gameEdition: edition, level: { not: null }, member: { guildId: { in: ids }, status: { in: ["ACTIVE", "TRIAL"] }, isTest: false, raceHidden: false } },
      select: { name: true, realm: true, level: true, className: true, confirmedAt: true, linkEvidence: true, member: { select: { guildId: true } } }, take: 20_000 }),
    db.guildRosterEntry.findMany({ where: { guildId: { in: ids }, gameEdition: edition, inGuild: true, level: { not: null } }, select: { guildId: true, name: true, level: true, className: true, wowId: true }, take: 20_000 }),
    db.deviceCharacter.findMany({ where: { gameEdition: edition, level: { not: null }, device: { guildId: { in: ids }, revokedAt: null } }, select: { name: true, realm: true, level: true, className: true, device: { select: { guildId: true } } }, take: 20_000 }),
    db.armoryRosterEntry.findMany({ where: { guildId: { in: ids }, level: { not: null } }, select: { guildId: true, name: true, level: true, classId: true, wowId: true }, take: 20_000 }),
    outsideGuilds.length && db.armoryOutsideMember
      ? db.armoryOutsideMember.findMany({ where: { guildSlug: { in: outsideGuilds.map((guild) => guild.slug) }, level: { not: null } }, select: { guildSlug: true, name: true, level: true, classId: true, wowId: true }, take: 40_000 })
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
  return { rows, at60: rows.filter((row) => row.level === 60).length, guilds: new Set(rows.map((row) => row.guild.id)).size, builtAt: now };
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

const LEVELS_CSS = `<style>.levels-legend{font-size:14px}.levels-legend .tag{margin:0 2px}</style>`;

export function levelBoardBody(board: LevelBoard, ctx: Pick<WebContext, "t" | "lang">, filters: { className: string | null; guild: string | null }): string {
  const { t, lang } = ctx;
  const rows = board.rows.filter((row) => (!filters.className || row.className?.toLowerCase() === filters.className.toLowerCase()) && (!filters.guild || row.guild.slug === filters.guild || row.guild.id === filters.guild));
  const classes = [...new Set(board.rows.flatMap((row) => row.className ? [row.className] : []))].sort();
  let body = HUB_CSS + LEVELS_CSS + hubTabs(t, lang, "levels") + `<p class="eyebrow">Guilded</p><h1>${t("Race to 60", "Course au niveau 60")}</h1>`
    + `<p class="muted">${t("Every character of the guilds that share their pages, by level. Seen in game by the guild's own addons and, for members nobody linked yet, by Blizzard's guild roster. Guilds that do not use Guilded yet are shown from Blizzard's roster only.", "Tous les personnages des guildes qui partagent leurs pages, par niveau. Vus dans le jeu par les addons de la guilde et, pour les membres que personne n'a encore liés, par la liste de guilde de Blizzard. Les guildes qui n'utilisent pas encore Guilded sont montrées d'après la liste de Blizzard seulement.")}</p>`
    + `<div class="kpis"><span><b>${board.rows.length}</b> ${t("characters", "personnages")}</span><span><b>${board.at60}</b> ${t("at level 60", "au niveau 60")}</span><span><b>${board.guilds}</b> ${t("guilds", "guildes")}</span></div>`;
  if (!board.rows.length) {
    return body + `<div class="notice">${t("No level is known yet. A guild appears here once one of its members runs the Guilded addon, or once Blizzard's roster of the guild is read.", "Aucun niveau n'est encore connu. Une guilde apparaît ici dès qu'un de ses membres utilise l'addon Guilded, ou dès que la liste de guilde de Blizzard est lue.")}</div>`;
  }
  if (classes.length > 1) {
    body += `<nav class="tabs views" aria-label="${t("Class", "Classe")}"><a class="${filters.className ? "" : "on"}" href="${link("/leaderboards/levels/", lang, { guild: filters.guild })}">${t("All classes", "Toutes les classes")}</a>`
      + classes.map((cls) => `<a class="${filters.className?.toLowerCase() === cls.toLowerCase() ? "on" : ""}" href="${link("/leaderboards/levels/", lang, { class: cls, guild: filters.guild })}">${escapeHtml(cls)}</a>`).join("") + `</nav>`;
  }
  // A guild that is not on Guilded has no page of its own: its name narrows this board to it.
  const guildHref = (guild: LevelRow["guild"]) => guild.outside ? link("/leaderboards/levels/", lang, { guild: guild.id }) : link(`/leaderboards/guild/${encodeURIComponent(guild.slug ?? guild.id)}`, lang);
  body += `<div class="table-wrap"><table><thead><tr><th>#</th><th>${t("Character", "Personnage")}</th><th>${t("Level", "Niveau")}</th><th>${t("Class", "Classe")}</th><th>${t("Guild", "Guilde")}</th></tr></thead><tbody>`
    + rows.slice(0, 500).map((row, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(row.name)}${levelSourceTag(row.source, lang)}</td><td class="num">${row.level}</td><td>${escapeHtml(row.className ?? "")}</td><td><a href="${guildHref(row.guild)}">${escapeHtml(row.guild.name)}</a>${row.guild.outside ? outsideTag(lang) : ""}</td></tr>`).join("")
    + `</tbody></table></div>`;
  return body + `<p class="muted levels-legend">${t("No tag: a linked character whose owner is confirmed.", "Sans étiquette : un personnage lié dont le propriétaire est confirmé.")} ${levelSourceTag("reported", lang)} ${t("seen by a member's addon, not confirmed yet.", "vu par l'addon d'un membre, pas encore confirmé.")} ${levelSourceTag("armory", lang)} ${t("from Blizzard's guild roster (first name only).", "de la liste de guilde de Blizzard (prénom seulement).")} <a href="${link("/leaderboards/levels.json", lang)}">JSON</a></p>`;
}

export function levelBoardJson(board: LevelBoard): Record<string, unknown> {
  return { builtAt: board.builtAt.toISOString(), at60: board.at60, guilds: board.guilds,
    characters: board.rows.slice(0, 2_000).map((row) => ({ name: row.name, realm: row.realm || null, level: row.level, class: row.className, guild: row.guild.name, guildSlug: row.guild.slug, source: row.source, ...(row.guild.outside ? { guildOnGuilded: false } : {}) })) };
}

/** /leaderboards/levels/ and /leaderboards/levels.json (also inside the Forever section: the website strips the prefix). */
export function createLevelBoardWeb(db: Db, allows: (discordId: string) => boolean, ttlMs = 60_000): { route: WebRoute } {
  let memo: { at: number; edition: string; value: Promise<LevelBoard> } | null = null;
  registerLeaderboardCache(() => { memo = null; });
  const board = (now: Date) => {
    const edition = currentEdition();
    if (!memo || memo.edition !== edition || now.getTime() - memo.at > ttlMs) {
      const value = loadLevelBoard(db, allows, now);
      memo = { at: now.getTime(), edition, value };
      value.catch(() => { if (memo?.value === value) memo = null; });
    }
    return memo.value;
  };
  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    const isJson = path === "/leaderboards/levels.json";
    if (!isJson && path !== "/leaderboards/levels/" && path !== "/leaderboards/levels") return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
    if (path === "/leaderboards/levels") return kit.redirect(`/leaderboards/levels/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    const data = await board(ctx.now);
    if (isJson) {
      const text = JSON.stringify(levelBoardJson(data));
      return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : text };
    }
    const filters = { className: ctx.request.query.get("class")?.slice(0, 30) || null, guild: ctx.request.query.get("guild")?.slice(0, 60) || null };
    return kit.page(200, ctx.t("Race to 60", "Course au niveau 60"), levelBoardBody(data, ctx, filters), {
      description: ctx.t("WoW Forever race to 60: every character of the guilds on Guilded, by level.", "Course au niveau 60 de WoW Forever : tous les personnages des guildes de Guilded, par niveau.") });
  };
  return { route };
}
