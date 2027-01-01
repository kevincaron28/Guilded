import { siteUrl } from "../site-url.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { GAME_EDITIONS } from "../../companion/game-edition.mjs";
import { editionHref } from "../../site/nav.mjs";
import { outsideGuildId, visibleOutsideGuilds, type OutsideGuildView } from "./armory-outside.js";
import { currentEdition } from "./edition-context.js";
import { factionLabel, FACTIONS, languageLabel } from "./recruitment.js";
import { factionTag, guildFactions } from "./guild-faction.js";
import { inGameGuildNames } from "./in-game-guild-name.js";
import { escapeHtml, link, options } from "./web-layout.js";
import type { WebContext, WebKit, WebRoute } from "./web-app.js";

// /recruitment/guilds/: every guild a player can find on Guilded, in one list (the "Guilds" menu
// entry). A guild is listed when it published its guild page, has an open recruitment listing or
// publishes its dungeon runs. It lives under /recruitment/ because the Cloudflare Worker already
// forwards that path to the bot. Names and settings only; nothing about members.
// (2 December 2026) Below them, the WoW Forever guilds that are not on Guilded but that Guilded met in runs and duels, from Blizzard's
// Armory (armory-outside.ts): name, faction and member count, linking to their rows on the Race to 60 board.

export interface DirectoryGuild {
  id: string; name: string; gameEdition: string; language: string | null;
  /** The published guild page's address (/g/<slug>/), or null. */
  slug: string | null;
  /** The stored address of its leaderboard page (/leaderboards/guild/<boardSlug>), which is the guild's one page when `dungeons` is on. */
  boardSlug?: string | null;
  /** Officers let search engines index the published page (/guildpage); false keeps it out of the sitemap. */
  indexable?: boolean;
  /** Publishes dungeon runs: /leaderboards/guild/<id>/. */
  dungeons: boolean;
  cores: string[];
  /** ALLIANCE or HORDE when known: a listing's, else the races of the guild's known players (guild-faction.ts). */
  faction?: string | null;
  listings: { id: string; faction: string | null; realm: string | null; language: string | null }[];
}
export interface GuildDirectoryStore {
  guilds(edition: string): Promise<DirectoryGuild[]>;
  /** WoW Forever guilds that are not on Guilded, read from Blizzard (none for another edition). */
  outside?(edition: string): Promise<OutsideGuildView[]>;
}

// Upper bounds: guilds read per edition, and shown per page (a search narrows the rest).
const MAX_GUILDS = 500;
const SHOWN = 60;
const QUERY_MAX = 40;

export function prismaGuildDirectoryStore(database: PrismaClient, allows: (discordId: string) => boolean): GuildDirectoryStore {
  return {
    async guilds(edition) {
      const rows = await database.guild.findMany({
        where: { gameEdition: edition, isTestServer: false, OR: [{ page: { published: true } }, { recruitmentListings: { some: { open: true } } }, { settings: { publicDungeonRuns: true } }] },
        select: {
          id: true, name: true, discordId: true, gameEdition: true,
          settings: { select: { language: true, publicDungeonRuns: true, publicSlug: true } },
          page: { select: { slug: true, published: true, indexable: true } },
          raidCores: { select: { name: true }, orderBy: { name: "asc" }, take: 8 },
          recruitmentListings: { where: { open: true }, select: { id: true, faction: true, realm: true, language: true }, take: 5 }
        },
        orderBy: { name: "asc" }, take: MAX_GUILDS
      });
      const allowed = rows.filter((row) => allows(row.discordId));
      const [factions, inGame] = await Promise.all([guildFactions(database, allowed.map((row) => row.id)), inGameGuildNames(database, allowed.map((row) => row.id)).catch(() => new Map<string, string>())]);
      // The in-game guild, never the Discord server's name (Kevin, 13 December 2026), which stays only as the last resort.
      return allowed.map((row) => ({
        id: row.id, name: inGame.get(row.id) ?? row.name, gameEdition: row.gameEdition, language: row.settings?.language ?? null,
        slug: row.page?.published ? row.page.slug : null, boardSlug: row.settings?.publicSlug ?? null, indexable: row.page?.published === true && row.page.indexable !== false, dungeons: row.settings?.publicDungeonRuns === true,
        cores: row.raidCores.map((core) => core.name), faction: factions.get(row.id) ?? row.recruitmentListings.find((listing) => listing.faction)?.faction ?? null, listings: row.recruitmentListings
      }));
    },
    async outside(edition) {
      return edition === "forever" ? visibleOutsideGuilds(database) : [];
    }
  };
}

export interface DirectoryFilters { q: string; faction: string | null; language: string | null; recruiting: boolean }

/** A guild's one public page (31 Dec 2026): its leaderboard page when it publishes its runs, else the page its officers published, else none. */
export const guildPagePath = (guild: Pick<DirectoryGuild, "id" | "slug" | "boardSlug" | "dungeons">): string | null =>
  guild.dungeons ? `/leaderboards/guild/${encodeURIComponent(guild.boardSlug ?? guild.id)}` : guild.slug ? `/g/${encodeURIComponent(guild.slug)}/` : null;

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function readDirectoryFilters(query: URLSearchParams): DirectoryFilters {
  const faction = query.get("faction")?.toUpperCase() ?? "";
  const language = query.get("language") ?? "";
  return {
    q: (query.get("q") ?? "").trim().slice(0, QUERY_MAX),
    faction: (FACTIONS as readonly string[]).includes(faction) ? faction : null,
    language: language === "en" || language === "fr" ? language : null,
    recruiting: query.get("recruiting") === "1"
  };
}

// A faction or a language matches the guild's open listings (a guild has no faction otherwise);
// the language also matches the guild's own language.
export function directoryMatches(guild: DirectoryGuild, filters: DirectoryFilters): boolean {
  if (filters.q && !fold(guild.name).includes(fold(filters.q))) return false;
  if (filters.recruiting && !guild.listings.length) return false;
  if (filters.faction && guild.faction !== filters.faction && !guild.listings.some((listing) => listing.faction === filters.faction)) return false;
  if (filters.language && guild.language !== filters.language && !guild.listings.some((listing) => listing.language === filters.language)) return false;
  return true;
}

// The officers' setup guide (site/pages/guide-officers*.md): add the bot, then publish the guild page. Static pages live at /fr/ in French.
const SETUP_GUIDE = "/guide/officers/";
const SETUP_GUIDE_FR = "/fr/guide/officers/";

export function createGuildDirectory(store: GuildDirectoryStore): { route: WebRoute } {
  function filterForm(ctx: WebContext, filters: DirectoryFilters): string {
    const { t, lang } = ctx;
    const any = { value: "", label: t("Any", "Tous") };
    return `<form class="filters" method="get" action="/recruitment/guilds/"><input type="hidden" name="lang" value="${lang}">`
      + `<div><label for="q">${t("Guild name", "Nom de la guilde")}</label><input id="q" name="q" type="search" maxlength="${QUERY_MAX}" value="${escapeHtml(filters.q)}"></div>`
      + `<div><label for="faction">${t("Faction", "Faction")}</label><select id="faction" name="faction">${options([any, ...FACTIONS.map((value) => ({ value, label: factionLabel(value, lang) }))], filters.faction)}</select></div>`
      + `<div><label for="language">${t("Language", "Langue")}</label><select id="language" name="language">${options([any, { value: "en", label: languageLabel("en", lang) }, { value: "fr", label: languageLabel("fr", lang) }], filters.language)}</select></div>`
      + `<div><label class="check-label"><input type="checkbox" id="recruiting" name="recruiting" value="1"${filters.recruiting ? " checked" : ""}><span>${t("Recruiting now", "Recrute en ce moment")}</span></label></div>`
      + `<div><button class="button" type="submit">${t("Search", "Rechercher")}</button></div></form>`;
  }

  function guildCard(ctx: WebContext, guild: DirectoryGuild): string {
    const { t, lang } = ctx;
    const path = guildPagePath(guild);
    const page = !path ? null : guild.dungeons ? link(path, lang) : `${path}${lang === "fr" ? "?lang=fr" : ""}`;
    const name = page ? `<a href="${escapeHtml(page)}">${escapeHtml(guild.name)}</a>` : escapeHtml(guild.name);
    const tags = [
      guild.language && languageLabel(guild.language, lang),
      ...(guild.faction ? [] : [...new Set(guild.listings.map((listing) => listing.faction && factionLabel(listing.faction, lang)))]),
      ...new Set(guild.listings.map((listing) => listing.realm))
    ].filter((part): part is string => Boolean(part));
    const count = guild.cores.length;
    const cores = count
      ? `<p>${escapeHtml(t(`${count} raid core${count === 1 ? "" : "s"}: `, `${count} core${count === 1 ? "" : "s"} de raid : `) + guild.cores.join(", "))}</p>` : "";
    const links = [
      page ? `<a class="button" href="${escapeHtml(page)}">${t("Guild page", "Page de guilde")}</a>` : "",
      guild.listings[0] ? `<a href="${link(`/recruitment/apply/${guild.listings[0].id}`, lang)}">${t("Apply", "Postuler")}</a>` : ""
    ].filter(Boolean);
    return `<article class="card"><h3>${name}${guild.faction ? ` ${factionTag(guild.faction, lang)}` : ""}${guild.listings.length ? ` <span class="tag">· ${t("recruiting", "recrute")}</span>` : ""}</h3>`
      + (tags.length ? `<p class="tag">${escapeHtml(tags.join(" · "))}</p>` : "") + cores
      + (links.length ? `<p>${links.join(" &nbsp;")}</p>` : "") + "</article>";
  }

  function outsideSection(ctx: WebContext, guilds: OutsideGuildView[], filters: DirectoryFilters): string {
    const { t, lang } = ctx;
    // Blizzard's roster has no language or recruitment: those filters leave this list empty.
    if (filters.recruiting || filters.language) return "";
    const found = guilds.filter((guild) => (!filters.q || fold(guild.name).includes(fold(filters.q))) && (!filters.faction || guild.faction === filters.faction));
    if (!found.length) return "";
    const tag = `<span class="tag" title="${escapeHtml(t("From Blizzard's Armory: this guild does not use Guilded", "D'après l'Armurerie de Blizzard : cette guilde n'utilise pas Guilded"))}">${t("Armory", "Armurerie")}</span>`;
    return `<h2>${t("Other WoW Forever guilds", "Autres guildes de WoW Forever")} <span class="tag">(${found.length})</span></h2>`
      + `<p class="muted">${t("Guilds Guilded players met in dungeons and duels that do not use Guilded. Their roster comes from Blizzard's Armory: first names and levels only.", "Des guildes que les joueurs de Guilded ont croisées en donjon et en duel, et qui n'utilisent pas Guilded. Leur liste vient de l'Armurerie de Blizzard : prénoms et niveaux seulement.")}</p>`
      + `<div class="table-wrap"><table><thead><tr><th>${t("Guild", "Guilde")}</th><th>${t("Faction", "Faction")}</th><th>${t("Characters in the guild", "Personnages dans la guilde")}</th></tr></thead><tbody>`
      + found.slice(0, SHOWN * 2).map((guild) => `<tr><td><a href="${link("/leaderboards/levels/", lang, { guild: outsideGuildId(guild.slug) })}">${escapeHtml(guild.name)}</a> ${tag}</td>`
        + `<td>${guild.faction ? factionTag(guild.faction, lang) : ""}</td><td class="num">${guild.memberCount ?? ""}</td></tr>`).join("")
      + `</tbody></table></div>`
      + (found.length > SHOWN * 2 ? `<p class="muted">${t(`Showing ${SHOWN * 2} of ${found.length}. Search by name to find the others.`, `${SHOWN * 2} sur ${found.length} affichées. Cherche par nom pour trouver les autres.`)}</p>` : "");
  }

  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    if (path === "/recruitment/guilds") return kit.redirect(`${path}/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    // Search engines find the published guild pages whose officers allow indexing here; the website's
    // robots.txt names this file (scripts/build-site.mjs).
    if (path === "/recruitment/guilds/sitemap.xml" && ["GET", "HEAD"].includes(ctx.request.method)) {
      const pages = new Set((await Promise.all(GAME_EDITIONS.map((edition) => store.guilds(edition)))).flat()
        .filter((guild) => guild.slug && guild.indexable !== false).map((guild) => editionHref(guildPagePath(guild)!, guild.gameEdition)));
      const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...pages].sort().map((path) => `<url><loc>${siteUrl(path)}</loc></url>`).join("")}</urlset>
`;
      return { status: 200, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : body };
    }
    if (path !== "/recruitment/guilds/" || ctx.request.method === "POST") return null;
    const { t, lang } = ctx;
    const filters = readDirectoryFilters(ctx.request.query);
    const [all, outside] = await Promise.all([store.guilds(currentEdition()), store.outside ? store.outside(currentEdition()).catch(() => []) : Promise.resolve([])]);
    const found = all.filter((guild) => directoryMatches(guild, filters));
    const body = `<p class="eyebrow">Guilded</p><h1>${t("Find a guild", "Trouver une guilde")}</h1>`
      + `<p class="muted">${t("Guilds using Guilded: one page each, with raid cores, times, loot rules and dungeon scores, and their recruitment.", "Les guildes qui utilisent Guilded : une page chacune, avec les cores de raid, les horaires, les règles de butin et les scores de donjon, et leur recrutement.")}</p>`
      + `<p><a class="button" href="${lang === "fr" ? SETUP_GUIDE_FR : SETUP_GUIDE}">${t("How to appear here", "Comment apparaître ici")}</a> `
      + `<span class="muted">${t("Officers: add the bot, then publish your guild page. It is free.", "Officiers : ajoute le bot, puis publie la page de ta guilde. C'est gratuit.")}</span></p>`
      + filterForm(ctx, filters)
      + `<h2>${t("Guilds", "Guildes")}${found.length ? ` <span class="tag">(${found.length})</span>` : ""}</h2>`
      + (found.length
        ? `<div class="cards">${found.slice(0, SHOWN).map((guild) => guildCard(ctx, guild)).join("")}</div>`
          + (found.length > SHOWN ? `<p class="muted">${t(`Showing ${SHOWN} of ${found.length}. Search by name to find the others.`, `${SHOWN} sur ${found.length} affichées. Cherche par nom pour trouver les autres.`)}</p>` : "")
        : `<p class="muted">${t("No guild matches these filters yet. Officers: create your guild page with /mod page create, then /mod page publish in Discord, or list it with /mod recruit set.", "Aucune guilde ne correspond encore à ces filtres. Officiers : crée la page de ta guilde avec /mod page create, puis /mod page publish dans Discord, ou annonce-la avec /mod recruit set.")}</p>`)
      + outsideSection(ctx, outside, filters)
      + `<p><a href="${link("/recruitment/", lang)}">${t("Recruitment: open listings and players looking for a guild →", "Recrutement : annonces et joueurs qui cherchent une guilde →")}</a><br>`
      + `<a href="${link("/leaderboards/guilds/", lang)}">${t("Guild rankings by dungeon score →", "Classement des guildes par score de donjon →")}</a></p>`;
    return kit.page(200, t("Find a guild", "Trouver une guilde"), body, { description: t("Find a WoW guild using Guilded: raid cores, times, loot rules, recruitment and dungeon scores.", "Trouve une guilde WoW qui utilise Guilded : cores de raid, horaires, règles de butin, recrutement et scores de donjon.") });
  };
  return { route };
}
