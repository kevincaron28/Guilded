import type { PrismaClient } from "../generated/prisma/client.js";
import type { WebContext, WebRoute } from "./web-app.js";
import { escapeHtml as h, link, SECURITY_HEADERS } from "./web-layout.js";
import type { GuildDashboardAccess } from "./guild-dashboard-access.js";
import { cachedOfficerCheck, meSection, type MeSectionSpec } from "./me-layout.js";
import { enemyKey, enemyRows, enemySwitches, gankLog, loadRecentCalls, loadRecentDeaths, type DeathRow, type EnemyRow, type EnemySwitches, type GankLine } from "./enemy-list.js";
import type { WeekCall } from "./world-pvp-extras.js";

// Gank log and enemy list on the website (ROADMAP.md E1 and E2, website part; requested 15 December 2026, built 16 December).
// The members-only page /me/gank-log shows the same data as /bg world in Discord and the phone app's guild map card: the last
// seven days of calls for help and of guildmates' deaths whose killer is known, newest first, and the guild's enemy list.
// Rules kept from E6: the guild's own active members only (the same check as the other private guild pages: an active member,
// still in the Discord server, with its World of Warcraft role when one is set); names only (no class, level or guild); each
// officer switch (/bg world-pvp extra:ganklog|enemies) hides its half here too; never on a public page (noindex, no-store).
// Read-only: members suggest names and officers list them with /bg enemy in Discord. No script (the site's strict CSP).

export const GANK_LOG_WEB_LINES = 50;
const SHOWN_ENEMIES_WEB = 200;

type T = (en: string, fr: string) => string;
export interface GankLogView { switches: EnemySwitches; lines: GankLine[]; enemies: EnemyRow[] }

const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

/** Pure: the page body for one guild. Enemy names on the guild's list are marked. Everything from members is escaped. */
export function gankLogBody(view: GankLogView, t: T): string {
  const { switches } = view;
  if (!switches.gankLog && !switches.enemies) {
    return `<p>${t("Your officers turned the gank log and the enemy list off for this guild (/bg world-pvp in Discord).",
      "Tes officiers ont désactivé le journal des embuscades et la liste d'ennemis pour cette guilde (/bg world-pvp dans Discord).")}</p>`;
  }
  const listed = view.enemies.filter((row) => row.listed).sort((a, b) => a.name.localeCompare(b.name));
  const listedKeys = new Set(listed.map((row) => enemyKey(row.name)));
  const parts: string[] = [];
  if (switches.gankLog) {
    parts.push(`<h2>${t("Gank log (last 7 days)", "Journal des embuscades (7 derniers jours)")}</h2>`);
    if (!view.lines.length) {
      parts.push(`<p>${t("No call for help or death in the last 7 days.", "Aucun appel à l'aide ni mort ces 7 derniers jours.")}</p>`);
    } else {
      const rows = view.lines.map((line) => {
        const who = line.attackers.length
          ? line.attackers.map((name) => listedKeys.has(enemyKey(name))
            ? `<strong class="gank-listed" title="${h(t("On the guild's enemy list", "Sur la liste d'ennemis de la guilde"))}">🎯 ${h(name)}</strong>`
            : h(name)).join(", ")
          : `<span class="muted">${t("no name seen", "aucun nom vu")}</span>`;
        const what = line.kind === "death" ? t("Killed", "Tué") : t("Call for help", "Appel à l'aide");
        const status = line.kind === "death" ? "" : line.cleared ? t("All clear", "Tout va bien") : "";
        return `<tr><td>${h(when(line.calledAt))}</td><td>${h(line.character)}</td><td>${what}</td><td>${who}</td><td>${h(line.zone)}</td><td>${status}</td></tr>`;
      }).join("");
      parts.push(`<div class="table-wrap"><table><thead><tr><th scope="col">${t("When (UTC)", "Quand (UTC)")}</th><th scope="col">${t("Guildmate", "Membre")}</th><th scope="col">${t("What", "Quoi")}</th>`
        + `<th scope="col">${t("Attacked by", "Attaqué par")}</th><th scope="col">${t("Zone", "Zone")}</th><th scope="col">${t("Status", "Statut")}</th></tr></thead><tbody>${rows}</tbody></table></div>`);
      parts.push(`<p class="muted">${t("Names come from calls for help (the enemies seen while a guildmate asked for help) and from deaths whose killer the game told the addon. A gank without a call for help or a known killer is not listed.",
        "Les noms viennent des appels à l'aide (les ennemis vus pendant qu'un membre demandait de l'aide) et des morts dont le jeu a donné le tueur à l'addon. Une embuscade sans appel à l'aide ni tueur connu n'apparaît pas.")}</p>`);
    }
  }
  if (switches.enemies) {
    parts.push(`<h2>${t("Enemy list", "Liste d'ennemis")}</h2>`);
    if (!listed.length) parts.push(`<p>${t("Nobody yet.", "Personne pour l'instant.")}</p>`);
    else {
      const shown = listed.slice(0, SHOWN_ENEMIES_WEB);
      parts.push(`<ul class="gank-enemies">${shown.map((row) => `<li>🎯 <strong>${h(row.name)}</strong>${row.note ? ` · ${h(row.note)}` : ""}</li>`).join("")}</ul>`);
    }
    const waiting = view.enemies.filter((row) => !row.listed).length;
    if (waiting) parts.push(`<p>${t(`${waiting} suggestion(s) waiting for an officer.`, `${waiting} suggestion(s) en attente d'un officier.`)}</p>`);
    parts.push(`<p class="muted">${t("Suggest a name with /bg enemy in Discord; an officer adds it to the list. Listed names are marked in the game too.",
      "Suggère un nom avec /bg enemy dans Discord; un officier l'ajoute à la liste. Les noms listés sont aussi marqués en jeu.")}</p>`);
  }
  parts.push(`<p class="muted">${t("Guild members only. Names only.", "Membres de la guilde seulement. Noms seulement.")}</p>`);
  return parts.join("");
}

type GankDb = Pick<PrismaClient, "guildHelpCall" | "guildEnemy" | "guildSettings" | "worldPvpEvent">;

/** The view for one guild, following the officer switches. Throws on a database failure (the route answers 503). */
export async function loadGankLogView(db: GankDb, guildId: string, now = new Date(), top = GANK_LOG_WEB_LINES): Promise<GankLogView> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { pvpGankLogEnabled: true, pvpEnemyListEnabled: true } });
  const switches = enemySwitches(settings);
  const [calls, deaths, enemies] = await Promise.all([
    switches.gankLog ? loadRecentCalls(db, guildId, now) : Promise.resolve([] as WeekCall[]),
    switches.gankLog ? loadRecentDeaths(db, guildId, now).catch(() => [] as DeathRow[]) : Promise.resolve([] as DeathRow[]),
    switches.enemies ? enemyRows(db, guildId) : Promise.resolve([] as EnemyRow[])
  ]);
  return { switches, lines: switches.gankLog ? gankLog(calls, top, deaths) : [], enemies };
}

/** The page holds guild members' data: never cached by a browser or a proxy. */
function noStore(page: { headers: Record<string, string | string[]> }): { headers: Record<string, string | string[]> } {
  return { headers: { ...page.headers, "cache-control": "private, no-store" } };
}

const PATH = "/me/gank-log";
const STYLE = `<style>table{border-collapse:collapse;width:100%;margin:.5rem 0}td,th{text-align:left;padding:.3rem .5rem;border-bottom:1px solid rgba(127,127,127,.25);vertical-align:top}.table-wrap{overflow-x:auto}.gank-listed{color:var(--gold,#c9a227)}.gank-enemies{columns:2 16rem;padding-left:1.2rem}</style>`;

/** /me/gank-log: members of the guild only. `load` is injectable for tests. */
export function createGankLogWeb(access: Pick<GuildDashboardAccess, "authorize" | "guilds">, load: (guildId: string, now: Date) => Promise<GankLogView>): { route: WebRoute; meSection: MeSectionSpec } {
  const route: WebRoute = async (ctx, kit) => {
    if (ctx.request.path !== PATH && ctx.request.path !== `${PATH}/`) return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return { status: 405, headers: { ...SECURITY_HEADERS, allow: "GET, HEAD" }, body: "" };
    if (!ctx.account) return kit.signInPrompt();
    const { t, lang } = ctx;
    const title = t("Gank log and enemy list", "Journal des embuscades et liste d'ennemis");
    const guildId = ctx.request.query.get("guild") ?? "";
    if (guildId.length > 64) return kit.page(400, title, t("Invalid filter.", "Filtre invalide."), { noindex: true });
    try {
      if (!guildId) {
        const guilds = await access.guilds(ctx.account.discordUserId);
        if (guilds.length === 1 && ctx.request.query.get("pick") !== "1") return kit.redirect(link(PATH, lang, { guild: guilds[0]!.id }));
        const list = guilds.length
          ? `<p>${t("Choose a guild.", "Choisis une guilde.")}</p><ul>${guilds.map((g) => `<li><a href="${h(link(PATH, lang, { guild: g.id }))}">${h(g.name)}</a></li>`).join("")}</ul>`
          : `<p>${t("No guild found where you are an active member with Guilded. Link a character in your guild's Discord first.",
            "Aucune guilde trouvée où tu es membre actif avec Guilded. Lie d'abord un personnage dans le Discord de ta guilde.")}</p>`;
        const page = kit.page(200, title, `<h1>${title}</h1>${list}`, { noindex: true });
        return { ...page, ...noStore(page) };
      }
      const guild = await access.authorize(ctx.account.discordUserId, guildId);
      if (!guild) {
        return kit.page(403, title, t("These records are unavailable with your current membership and permissions.", "Ces données ne sont pas accessibles avec ton adhésion et tes permissions actuelles."), { noindex: true });
      }
      const view = await load(guild.id, ctx.now);
      const header = `<h1>${title}</h1><p><strong>${h(guild.name)}</strong> · <a href="${h(link(PATH, lang, { pick: "1" }))}">${t("Choose another guild", "Choisir une autre guilde")}</a></p>`;
      const page = kit.page(200, title, STYLE + header + gankLogBody(view, t), { noindex: true, languageParams: { guild: guild.id } });
      return { ...page, ...noStore(page) };
    } catch {
      return kit.page(503, title, t("These records could not be loaded. Try again shortly; no data was changed.", "Impossible de charger ces données. Réessaie sous peu; aucune donnée n'a été modifiée."), { noindex: true });
    }
  };
  const isMember = cachedOfficerCheck((discordUserId) => access.guilds(discordUserId));
  const section = meSection({
    id: "gank-log", group: "guild", visible: isMember,
    render: async (ctx: WebContext) => `<h2>${ctx.t("Gank log and enemy list", "Journal des embuscades et liste d'ennemis")}</h2>`
      + `<p>${ctx.t("Who ganked which guildmate this week, where and when, and your guild's enemy list. Guild members only.",
        "Qui a attaqué quel membre cette semaine, où et quand, et la liste d'ennemis de ta guilde. Membres de la guilde seulement.")}</p>`
      + `<p><a class="button" href="${h(link(PATH, ctx.lang))}">${ctx.t("Open the gank log", "Ouvrir le journal des embuscades")}</a></p>`
  });
  return { route, meSection: section };
}

