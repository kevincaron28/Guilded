import { armoryAnchor } from "./armory-link.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { characterPath, runPath, leaderRun, hideRunPlayers, PUBLIC_RUN_SELECT, type LeaderRun } from "./public-leaderboard.js";
import { mergeCopies } from "./public-run-merge.js";
import { publicWithEarlyBosses } from "./early-bosses.js";
import { loadHiddenIdentity } from "./profile-privacy.js";
import { scoreRun, publicRules } from "./public-score.js";
import { gameEditionOf } from "./game-edition.js";
import { acceptedRunIdsForPlayers, canLookUpPlayersByIndex } from "./public-run-player-lookup.js";
import { englishDungeonName } from "./dungeon-names.js";
import { formatDuration } from "./dungeon-rules.js";
import { currentEdition } from "./edition-context.js";
import { classLabel, roleLabel, ROLES } from "./recruitment.js";
import { editionClass, editionClasses } from "./edition-facts.js";
import { escapeHtml, link, options } from "./web-layout.js";
import type { WebContext, WebRoute } from "./web-app.js";
import { followButton, followedBox, followScriptRoute, withFollowScript } from "./follow-players.js";
import { bestRunIndex, bestStanding, bracketLabel, STANDING_CSS, standingsTable, topPercent, topText, winRatePercent, type ProfileStanding, type StandingQuery } from "./player-standing.js";

export interface ProfileCharacter { name: string; gameEdition?: string; displayName?: string | null; realm: string; source: "guild" | "companion"; isMain?: boolean }
export interface PlayerProfile { id: string; name: string; public: boolean; /** The player hid their profile (profile-privacy.ts): only they can open it. */ hidden?: boolean; characters: ProfileCharacter[]; runs: LeaderRun[] }
/** One card on /players/: a public profile, shown by its character (never its Discord name). */
export interface PlayerRow { id: string; character: string; realm: string; className: string | null; role: string | null; level: number | null; guild: string | null; sortKey: string }
export interface PlayerFilters { q: string; edition: string; realm: string | null; className: string | null; role: string | null; guild: string | null }
export interface ProfileStore {
  /** Up to PAGE_SIZE + 1 rows after the cursor (the extra row says there is a next page). */
  list(filters: PlayerFilters, after: { sortKey: string; id: string } | null): Promise<PlayerRow[]>;
  get(id: string): Promise<PlayerProfile | null>;
}

// Server-side limits for /players/: one fixed page size and short filter texts.
export const PAGE_SIZE = 24;
const TEXT_MAX = 40;
/** The /players/ page's meta description (it was the bare word "Players"): under 160 characters for search results. */
export const PLAYERS_DESCRIPTION = {
  en: "Find WoW Forever players on Guilded: public character profiles with class, role, realm, guild, dungeon runs and season scores.",
  fr: "Trouvez des joueurs WoW Forever sur Guilded : profils publics avec classe, rôle, royaume, guilde, donjons et scores de saison."
} as const;

export function readPlayerFilters(query: URLSearchParams, edition: string): PlayerFilters {
  const text = (name: string) => (query.get(name) ?? "").trim().slice(0, TEXT_MAX);
  const className = query.get("class") ?? "";
  const role = query.get("role") ?? "";
  return {
    q: text("q"), edition, realm: text("realm") || null, guild: text("guild") || null,
    className: editionClass(className, edition),
    role: (ROLES as readonly string[]).includes(role) ? role : null
  };
}

// The cursor is the last card's sort key and account id; anything else starts from the beginning.
export const encodeCursor = (row: { sortKey: string; id: string }) => Buffer.from(JSON.stringify([row.sortKey, row.id])).toString("base64url");
export function decodeCursor(text: string | null): { sortKey: string; id: string } | null {
  if (!text || text.length > 200) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    return Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "string" ? { sortKey: value[0], id: value[1] } : null;
  } catch { return null; }
}

const likePattern = (text: string) => `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function prismaProfileStore(database: PrismaClient, allows: (id: string) => boolean): ProfileStore {
  return {
    // One query: public accounts with the characters linked in their guilds' Discord (approved servers
    // only) and the ones their companion uploaded. Each account shows once, with its best match (main
    // first); cards sort by character name and page by cursor, so deep pages cost no more than the first.
    async list(filters, after) {
      const servers = (await database.guild.findMany({ where: { isTestServer: false }, select: { discordId: true }, distinct: ["discordId"], take: 5_000 })).map((row) => row.discordId).filter(allows);
      const conditions = [Prisma.sql`"gameEdition" = ${filters.edition}`];
      if (filters.q) conditions.push(Prisma.sql`lower(character) LIKE ${likePattern(filters.q)}`);
      if (filters.realm) conditions.push(Prisma.sql`lower(realm) = ${filters.realm.toLowerCase()}`);
      if (filters.className) conditions.push(Prisma.sql`"className" = ${filters.className}`);
      if (filters.role) conditions.push(Prisma.sql`role = ${filters.role}`);
      if (filters.guild) conditions.push(Prisma.sql`lower(guild) LIKE ${likePattern(filters.guild)}`);
      const page = after ? Prisma.sql`WHERE ("sortKey", id) > (${after.sortKey}, ${after.id})` : Prisma.empty;
      return database.$queryRaw<PlayerRow[]>`
        WITH chars AS (
          SELECT wa.id, COALESCE(c."displayName", c.name) AS character, c.realm, c."className", c."gameEdition", c.level, g.name AS guild, c."isMain" AS main,
            (SELECT rcm.role::text FROM "RaidCoreMember" rcm WHERE rcm."memberId" = m.id AND (rcm."characterId" IS NULL OR rcm."characterId" = c.id) LIMIT 1) AS role
          FROM "WebAccount" wa
          JOIN "Member" m ON m."discordUserId" = wa."discordUserId" AND m.status = 'ACTIVE' AND m."isTest" = false
          JOIN "Character" c ON c."memberId" = m.id
          JOIN "Guild" g ON g.id = m."guildId"
          WHERE g."discordId" = ANY(${servers}) AND NOT EXISTS (SELECT 1 FROM "PublicProfileHidden" h WHERE h."discordUserId" = wa."discordUserId")
          UNION ALL
          SELECT wa.id, COALESCE(wc."displayName", wc.name), wc.realm, NULL, wc."gameEdition", NULL, NULL, false, NULL
          FROM "WebAccount" wa JOIN "WebCharacter" wc ON wc."accountId" = wa.id
          WHERE NOT EXISTS (SELECT 1 FROM "PublicProfileHidden" h WHERE h."discordUserId" = wa."discordUserId")
        ), best AS (
          SELECT DISTINCT ON (id) id, character, realm, "className", role, level, guild, lower(character) AS "sortKey"
          FROM chars WHERE ${Prisma.join(conditions, " AND ")}
          ORDER BY id, main DESC, lower(character)
        )
        SELECT * FROM best ${page} ORDER BY "sortKey", id LIMIT ${PAGE_SIZE + 1}`;
    },
    async get(id) {
      const account = await database.webAccount.findUnique({ where: { id }, select: {
        id: true, discordUserId: true, username: true, displayName: true, characters: { select: { name: true, displayName: true, realm: true, gameEdition: true }, take: 100 }
      } });
      if (!account) return null;
      const linked = await database.character.findMany({
        where: { member: { discordUserId: account.discordUserId, status: "ACTIVE" } },
        select: { id: true, name: true, displayName: true, realm: true, gameEdition: true, isMain: true,
          member: { select: { guildId: true, guild: { select: { discordId: true } } } } },
        orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 100
      });
      const characters: ProfileCharacter[] = [];
      for (const char of [
        ...linked.filter(c => allows(c.member.guild.discordId)).map(c => {
          return { name: c.name, gameEdition: c.gameEdition, displayName: c.displayName, realm: c.realm, source: "guild" as const, isMain: c.isMain };
        }),
        ...account.characters.map(c => ({ ...c, source: "companion" as const }))
      ]) {
        if (char.realm && !characters.some(c => c.name.toLowerCase() === char.name.toLowerCase() && c.realm.toLowerCase() === char.realm.toLowerCase() && gameEditionOf(c) === gameEditionOf(char))) characters.push(char);
      }
      // Only public, accepted runs. A profile never promotes private guild run data.
      // One bounded query even for accounts with many alts.
      // The ids come from the lower(character) index (public-run-player-lookup.ts); a fake database without $queryRaw keeps the Prisma filter.
      const wanted = characters.slice(0, 25);
      const ids = wanted.length && canLookUpPlayersByIndex(database)
        ? await acceptedRunIdsForPlayers(database, wanted.map((char) => ({ name: char.name, realm: char.realm, gameEdition: gameEditionOf(char) })), 50)
        : null;
      const runs = !wanted.length || (ids && !ids.length) ? [] : await database.publicRun.findMany({
        where: ids ? { status: "ACCEPTED", id: { in: ids } } : { status: "ACCEPTED", OR: wanted.map(char => ({ gameEdition: gameEditionOf(char), players: { some: {
          character: { equals: char.name, mode: "insensitive" as const }, realm: { equals: char.realm, mode: "insensitive" as const }
        } } })) },
        orderBy: [{ endedAt: "desc" }, { id: "asc" }], take: 50, select: PUBLIC_RUN_SELECT
      });
      const hidden = (await database.publicProfileHidden.findUnique({ where: { discordUserId: account.discordUserId }, select: { discordUserId: true } })) !== null;
      // Other players who hid their profile are anonymous in this profile's runs too (the owner's own name stays for the owner).
      const others = await loadHiddenIdentity(database, account.discordUserId);
      return { id: account.id, name: account.displayName ?? account.username, public: true, ...(hidden ? { hidden: true } : {}), characters, runs: publicWithEarlyBosses(mergeCopies(runs.map(leaderRun))).map((run) => hideRunPlayers(run, others)) };
    },
  };
}

// The link preview: a pasted profile link shows the best public score, not just the name.
export function profileDescription(profile: PlayerProfile, t: (en: string, fr: string) => string): string {
  let best: { points: number; dungeon: string } | null = null;
  for (const run of profile.runs) {
    const score = scoreRun(run, publicRules());
    if (score && (!best || score.points > best.points)) best = { points: score.points, dungeon: englishDungeonName(run) };
  }
  const chars = profile.characters.length;
  return best
    ? t(`${profile.name}: best dungeon score ${best.points} (${best.dungeon}) · ${chars} character(s) · ${profile.runs.length} recent public run(s) on Guilded.`,
      `${profile.name} : meilleur score de donjon ${best.points} (${best.dungeon}) · ${chars} personnage(s) · ${profile.runs.length} donjon(s) public(s) récent(s) sur Guilded.`)
    : t(`${profile.name}: ${chars} character(s) and public dungeon runs on Guilded.`, `${profile.name} : ${chars} personnage(s) et donjons publics sur Guilded.`);
}

export interface ProfileAchievements { publicSection(ctx: WebContext, accountId: string): Promise<string>; imagePath(accountId: string): string }

/** What the profile asks the leaderboards for its summary: each character by its short and full names (website pick WP5). */
export const standingQueries = (profile: Pick<PlayerProfile, "characters">): StandingQuery[] =>
  profile.characters.slice(0, 25).map((char) => ({ names: [...new Set([char.displayName ?? "", char.name].filter(Boolean))], realm: char.realm || null }));

/**
 * The summary at the top of a player profile (website pick WP5, from phone #1863): the best place in a level range with its Top N%,
 * the best dungeon score, the duel rating and record, the public runs and the characters; then the place in every level range.
 */
export function profileSummary(ctx: Pick<WebContext, "t" | "lang">, profile: PlayerProfile, standing: ProfileStanding | null): string {
  const { t, lang } = ctx;
  const tile = (k: string, v: string, sub = "") => `<div class="ptile"><div class="k">${escapeHtml(k)}</div><div class="v">${escapeHtml(v)}</div>${sub ? `<div class="s muted">${escapeHtml(sub)}</div>` : ""}</div>`;
  const tiles: string[] = [];
  const best = bestStanding(standing?.brackets ?? []);
  if (best) {
    const top = topPercent(best.rank, best.of);
    tiles.push(tile(t("Best rank", "Meilleur rang"), `#${best.rank}`, [bracketLabel(best.bracket, t), top !== null ? topText(top, lang) : null, best.character ?? null].filter(Boolean).join(" · ")));
  }
  const points = profile.runs.map((run) => scoreRun(run, publicRules())?.points ?? null);
  const top = profile.runs[bestRunIndex(points)];
  if (top) tiles.push(tile(t("Best dungeon score", "Meilleur score de donjon"), String(points[profile.runs.indexOf(top)]), englishDungeonName(top)));
  const duel = standing?.duel;
  if (duel) {
    const rate = winRatePercent(duel.wins, duel.losses);
    tiles.push(tile(t("Duel rating", "Cote en duel"), String(duel.rating), [duel.rank ? `#${duel.rank}` : t("in placement", "en placement"), `${duel.wins}–${duel.losses}`, rate !== null ? (lang === "fr" ? `${rate} %` : `${rate}%`) : null].filter(Boolean).join(" · ")));
  }
  const last = profile.runs[0];
  tiles.push(tile(t("Public runs", "Donjons publics"), String(profile.runs.length), last ? `${t("last", "dernier")} ${last.endedAt.toISOString().slice(0, 10)}` : t("none yet", "aucun pour l'instant")));
  tiles.push(tile(t("Characters", "Personnages"), String(profile.characters.length)));
  const ranks = standing?.brackets.length ? `<h2>${t("Dungeon ranks this season", "Rangs en donjon cette saison")}</h2>` + standingsTable(standing.brackets, ctx, escapeHtml) : "";
  return STANDING_CSS + `<div class="psum" aria-label="${escapeHtml(t("Summary", "Résumé"))}">${tiles.join("")}</div>` + ranks;
}

export function createPlayerProfiles(store: ProfileStore, achievements?: ProfileAchievements, standings?: (characters: StandingQuery[]) => Promise<ProfileStanding>): { route: WebRoute; meSection(ctx: WebContext): Promise<string> } {
  const path = (id: string) => `/players/${encodeURIComponent(id)}`;
  function details(ctx: WebContext, profile: PlayerProfile): string {
    const { t, lang } = ctx;
    const characters = profile.characters.map(char => `<li><a href="${link(characterPath({ character: char.name, realm: char.realm }), lang, { edition: char.gameEdition ?? "forever" })}">${escapeHtml(char.displayName || char.name)}</a>${armoryAnchor(char, t)} · ${escapeHtml(char.realm)} <span class="tag">${char.source === "guild" ? t("Linked in Discord", "Lié dans Discord") : t("Companion character", "Personnage du compagnon")}</span></li>`).join("");
    // WP5: the run with the most points is marked "Best run".
    const scores = profile.runs.map(run => scoreRun(run, publicRules()));
    const bestAt = bestRunIndex(scores.map(score => score?.points ?? null));
    const runs = profile.runs.map((run, i) => {
      const score = scores[i];
      return `<tr><td><a href="${link(runPath(run.runId), lang, { edition: run.gameEdition ?? "forever" })}">${escapeHtml(englishDungeonName(run))}</a>${i === bestAt ? ` <span class="best-run">${t("Best run", "Meilleur essai")}</span>` : ""}</td><td>${run.endedAt.toISOString().slice(0, 10)}</td><td>${formatDuration(run.durationSec)}</td><td>${score ? `${score.points}` : "—"}</td><td>${run.confirmations >= 2 ? t("Party confirmed", "Confirmé par le groupe") : t("One upload", "Un envoi")}</td></tr>`;
    }).join("");
    return `<h2>${t("Characters", "Personnages")}</h2>${characters ? `<ul>${characters}</ul>` : `<p>${t("No linked characters yet. Link a character in your guild's Discord, or upload a completed run with your personal companion.", "Aucun personnage lié. Lie un personnage dans le Discord de ta guilde ou envoie un donjon terminé avec ton compagnon personnel.")}</p>`}`
      + `<h2>${t("Recent public runs", "Donjons publics récents")}</h2><p>${t("Latest 50 accepted runs. Open a character for seasonal scores and best runs. Uploads are community reports, not Blizzard verification.", "Les 50 derniers donjons acceptés. Ouvre un personnage pour ses scores saisonniers et meilleurs donjons. Les envois sont des rapports communautaires, sans vérification de Blizzard.")}</p>`
      + (runs ? `<div class="table-wrap"><table><thead><tr><th>${t("Dungeon", "Donjon")}</th><th>Date (UTC)</th><th>${t("Duration", "Durée")}</th><th>Score</th><th>${t("Evidence", "Confirmation")}</th></tr></thead><tbody>${runs}</tbody></table></div>` : `<p>${t("No public runs yet.", "Aucun donjon public pour le moment.")}</p>`);
  }
  const route: WebRoute = async (ctx, kit) => {
    const { t, lang } = ctx;
    const target = ctx.request.path;
    if (target === "/players/follow.js") return followScriptRoute(ctx, kit);
    // /players/search.json (phone app, December 2026: character search in the app): the same public rows as the directory, as JSON.
    if (target === "/players/search.json") {
      if (!["GET", "HEAD"].includes(ctx.request.method)) return { status: 405, headers: { "content-type": "application/json; charset=utf-8", allow: "GET, HEAD" }, body: "" };
      const filters = readPlayerFilters(ctx.request.query, currentEdition());
      const rows = await store.list(filters, decodeCursor(ctx.request.query.get("after")));
      const shown = rows.slice(0, PAGE_SIZE);
      const body = JSON.stringify({
        players: shown.map((row) => ({ id: row.id, name: row.character, realm: row.realm, className: row.className, role: row.role, level: row.level, guild: row.guild })),
        next: rows.length > PAGE_SIZE ? encodeCursor(shown[shown.length - 1]!) : null
      });
      return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
    }
    if (target === "/players" || target === "/players/") {
      if (ctx.request.method === "POST") return kit.page(405, "Method not allowed", "");
      const query = ctx.request.query;
      const filters = readPlayerFilters(query, currentEdition());
      const after = decodeCursor(query.get("after"));
      const rows = await store.list(filters, after);
      const shown = rows.slice(0, PAGE_SIZE);
      // Links keep the filters; "after" moves to the next page.
      const keep = { q: filters.q || null, realm: filters.realm, class: filters.className, role: filters.role, guild: filters.guild, edition: filters.edition === "forever" ? null : filters.edition };
      const any = { value: "", label: t("Any", "Tous") };
      const form = `<form class="filters" method="get" action="/players/"><input type="hidden" name="lang" value="${lang}">`
        + `<div><label for="q">${t("Character", "Personnage")}</label><input id="q" name="q" type="search" maxlength="${TEXT_MAX}" value="${escapeHtml(filters.q)}"></div>`
        + `<div><label for="class">${t("Class", "Classe")}</label><select id="class" name="class">${options([any, ...editionClasses(filters.edition).map((name) => ({ value: name, label: classLabel(name, lang) }))], filters.className)}</select></div>`
        + `<div><label for="role">${t("Role", "Rôle")}</label><select id="role" name="role">${options([any, ...ROLES.map((role) => ({ value: role, label: roleLabel(role, lang) }))], filters.role)}</select></div>`
        + `<div><label for="realm">${t("Realm", "Royaume")}</label><input id="realm" name="realm" maxlength="${TEXT_MAX}" value="${escapeHtml(filters.realm ?? "")}"></div>`
        + `<div><label for="guild">${t("Guild", "Guilde")}</label><input id="guild" name="guild" maxlength="${TEXT_MAX}" value="${escapeHtml(filters.guild ?? "")}"></div>`
        + `<div><button class="button" type="submit">${t("Search", "Rechercher")}</button></div></form>`;
      const card = (row: PlayerRow) => `<article class="card"><h2><a href="${link(path(row.id), lang)}">${escapeHtml(row.character)}</a></h2>`
        + `<p class="tag">${escapeHtml([row.className && classLabel(row.className, lang), row.role && roleLabel(row.role, lang), row.level ? `${t("level", "niveau")} ${row.level}` : null, row.realm, row.guild].filter(Boolean).join(" · "))}</p></article>`;
      return withFollowScript(kit.page(200, t("Players", "Joueurs"), `<h1>${t("Guilded players", "Joueurs Guilded")}</h1><p>${t("Public player profiles: characters, dungeon runs and scores. Each player shows once, by their character.", "Profils publics : personnages, donjons et scores. Chaque joueur apparaît une fois, par son personnage.")}</p>`
        + followedBox(ctx) + form
        + (shown.length ? `<div class="cards">${shown.map(card).join("")}</div>` : `<p class="muted">${t("No player matches these filters.", "Aucun joueur ne correspond à ces filtres.")}</p>`)
        + `<p>${after ? `<a href="${link("/players/", lang, keep)}">${t("First page", "Première page")}</a> ` : ""}`
        + (rows.length > PAGE_SIZE ? `<a href="${link("/players/", lang, { ...keep, after: encodeCursor(shown[shown.length - 1]!) })}">${t("Next", "Suivant")}</a>` : "") + "</p>",
        { description: PLAYERS_DESCRIPTION[lang] }));
    }
    const match = /^\/players\/([a-z0-9]{20,40})\/?$/.exec(target);
    if (!match) return null;
    if (ctx.request.method === "POST") return kit.page(405, "Method not allowed", "");
    const stored = await store.get(match[1]!);
    // A hidden profile (profile-privacy.ts) answers like a missing one to everybody but its owner.
    if (!stored?.public || (stored.hidden && ctx.account?.id !== stored.id)) return kit.page(404, t("Not found", "Introuvable"), `<h1>${t("Profile unavailable", "Profil indisponible")}</h1>`, { noindex: true });
    const profile = stored;
    const badges = achievements ? await achievements.publicSection(ctx, profile.id) : "";
    // WP5: the summary first (a failed read of the leaderboards only leaves the ranks and duels out); WP11: follow the main character.
    const standing = standings && profile.characters.length ? await standings(standingQueries(profile)).catch(() => null) : null;
    const main = profile.characters[0];
    const follow = main ? followButton(ctx, { name: main.displayName || main.name, realm: main.realm || null, path: characterPath({ character: main.name, realm: main.realm }) }) : "";
    return withFollowScript(kit.page(200, profile.name, `<h1>${escapeHtml(profile.name)}</h1>${follow}${profileSummary(ctx, profile, standing)}${badges}${details(ctx, profile)}`, { description: profileDescription(profile, ctx.t), ...(badges && achievements ? { shareImage: achievements.imagePath(profile.id) } : {}) }));
  };
  return {
    route,
    async meSection(ctx) {
      if (!ctx.account) return "";
      const stored = await store.get(ctx.account.id);
      if (!stored) return "";
      const profile = stored;
      const { t, lang } = ctx;
      return `<h2>${t("Your player profile", "Ton profil joueur")}</h2><p>${t("Everything is shared: your display name, linked characters, badges and public runs appear on your public profile and the leaderboards. Pairing codes and application messages stay private.", "Tout est partagé : ton nom affiché, tes personnages liés, tes badges et tes donjons publics apparaissent sur ton profil public et les classements. Les codes et messages de candidature restent privés.")}</p>`
        + `<p><a href="${link(path(profile.id), lang)}">${t("View your public profile", "Voir ton profil public")}</a></p>`
        + STANDING_CSS + details(ctx, profile);
    }
  };
}
