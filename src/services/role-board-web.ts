import type { PrismaClient } from "../generated/prisma/client.js";
import { className } from "./dungeon-card.js";
import { displayCharacterName } from "./character-display.js";
import { HUB_CSS, hubTabs, podium, type PodiumEntry } from "./leaderboard-hub.js";
import { gradeTier, loadRoleBoard, ROLE_GRADE_RULES, type GradeRole, type RoleBoard } from "./role-grades.js";
import type { WebContext, WebKit, WebRoute } from "./web-app.js";
import { escapeHtml, link } from "./web-layout.js";

// (10.0) /leaderboards/roles/ (?role=tank|healer|dps) and /leaderboards/roles.json: the public role boards. Each player's best role grade
// in each dungeon this season, averaged (role-grades.ts). Only guilds that share their runs; hidden players never listed.

const ROLE_PARAM: Record<string, GradeRole> = { tank: "TANK", healer: "HEALER", dps: "DPS" };
const PARAM_OF: Record<GradeRole, string> = { TANK: "tank", HEALER: "healer", DPS: "dps" };
type T = (en: string, fr: string) => string;
export const roleLabel = (role: GradeRole, t: T) => role === "TANK" ? t("Tanks", "Tanks") : role === "HEALER" ? t("Healers", "Soigneurs") : t("DPS", "DPS");
const classSlug = (name: string | null) => name ? name.trim().toLowerCase().replace(/[^a-z]/g, "") : "";
const gradeSpan = (grade: number) => `<b style="color:#${gradeTier(Math.floor(grade)).hex}">${grade % 1 ? grade.toFixed(1) : grade}</b>`;

export function roleBoardJson(board: RoleBoard): Record<string, unknown> {
  return { role: PARAM_OF[board.role], since: board.since?.toISOString() ?? null, rules: { version: ROLE_GRADE_RULES.version, minCohort: ROLE_GRADE_RULES.minCohort, minDungeons: ROLE_GRADE_RULES.boardMinDungeons },
    players: board.rows.map((row, index) => ({ rank: index + 1, name: row.character, class: row.className, guild: row.guild, grade: row.grade, best: row.best, dungeons: row.dungeons, runs: row.runs })) };
}

export function roleBoardBody(board: RoleBoard, ctx: Pick<WebContext, "t" | "lang">): string {
  const { t, lang } = ctx;
  const tabs = (["TANK", "HEALER", "DPS"] as GradeRole[]).map((role) => `<a href="${link("/leaderboards/roles/", lang, { role: PARAM_OF[role] })}"${role === board.role ? ' class="on" aria-current="page"' : ""}>${escapeHtml(roleLabel(role, t))}</a>`).join("");
  let body = HUB_CSS + hubTabs(t, lang, "roles") + `<p class="eyebrow">Guilded</p><h1>${t("Role grades", "Notes par rôle")}: ${escapeHtml(roleLabel(board.role, t))}</h1>`
    + `<p>${t("A role grade from 0 to 100 says how well a player did their job compared with players of the same role in the same dungeon this season, from the game's own damage meter. It never changes the dungeon rating, which stays based on time like Raider.IO.", "Une note de 0 à 100 dit si un joueur a bien tenu son rôle par rapport aux joueurs du même rôle dans le même donjon cette saison, d'après le compteur de dégâts du jeu. Elle ne change jamais la cote des donjons, qui reste basée sur le temps comme Raider.IO.")}</p>`
    + `<nav class="hub-tabs" aria-label="${t("Role", "Rôle")}">${tabs}</nav>`;
  if (!board.rows.length) {
    return body + `<div class="hub-empty"><p>${t(`No one is ranked yet. A run gets its grades once ${ROLE_GRADE_RULES.minCohort} runs of the same role and dungeon compare, and a player shows here with graded runs in ${ROLE_GRADE_RULES.boardMinDungeons} dungeons. Grades need Guilded 10.0 or later in game.`, `Personne n'est encore classé. Un parcours reçoit ses notes quand ${ROLE_GRADE_RULES.minCohort} parcours du même rôle et du même donjon se comparent, et un joueur apparaît ici avec des parcours notés dans ${ROLE_GRADE_RULES.boardMinDungeons} donjons. Les notes demandent Guilded 10.0 ou plus en jeu.`)}</p></div>`
      + explain(ctx);
  }
  const top: PodiumEntry[] = board.rows.slice(0, 3).map((row) => ({ name: displayCharacterName(row.character), sub: [row.className ? className(row.className, lang) : null, row.guild].filter(Boolean).join(" · "), value: `${row.grade}`, className: classSlug(row.className) }));
  body += podium(top);
  body += `<table class="rank-cards"><thead><tr><th>#</th><th>${t("Player", "Joueur")}</th><th>${t("Guild", "Guilde")}</th><th>${t("Grade", "Note")}</th><th>${t("Best", "Meilleure")}</th><th>${t("Dungeons", "Donjons")}</th></tr></thead><tbody>`
    + board.rows.map((row, index) => `<tr class="rk rk-c-${classSlug(row.className)}"><td>${index + 1}</td><td><b>${escapeHtml(displayCharacterName(row.character))}</b>${row.className ? ` <span class="muted">${escapeHtml(className(row.className, lang) ?? "")}</span>` : ""}</td>`
      + `<td data-l="${t("Guild", "Guilde")}">${escapeHtml(row.guild ?? "")}</td><td data-l="${t("Grade", "Note")}">${gradeSpan(row.grade)}</td><td data-l="${t("Best", "Meilleure")}">${gradeSpan(row.best)}</td><td data-l="${t("Dungeons", "Donjons")}">${row.dungeons}</td></tr>`).join("")
    + `</tbody></table>`;
  return body + explain(ctx);
}

function explain({ t, lang }: Pick<WebContext, "t" | "lang">): string {
  return `<h2>${t("How grades work", "Comment les notes sont calculées")}</h2><ul>`
    + `<li>${t("DPS: 80% damage per second, 20% interrupts. Compared with the same class when enough runs allow it.", "DPS : 80 % dégâts par seconde, 20 % interruptions. Comparé à la même classe quand assez de parcours le permettent.")}</li>`
    + `<li>${t("Healers: 50% how few deaths the party had, 30% healing per second, 20% dispels.", "Soigneurs : 50 % le peu de morts du groupe, 30 % soins par seconde, 20 % dissipations.")}</li>`
    + `<li>${t("Tanks: 40% clear time, 30% how few deaths the party had, 20% share of the damage the party took, 10% interrupts.", "Tanks : 40 % temps du parcours, 30 % le peu de morts du groupe, 20 % part des dégâts subis par le groupe, 10 % interruptions.")}</li>`
    + `<li>${t("Every role: the avoidable damage you took (less is better) is 20% of the grade, and the parts above share the other 80%. It counts from Guilded 10.1.0, once 20 runs of the group carry it.", "Tous les rôles : les dégâts évitables subis (moins c'est mieux) font 20 % de la note, et les parties ci-dessus se partagent les 80 % restants. Ils comptent dès Guilded 10.1.0, quand 20 parcours du groupe les portent.")}</li>`
    + `<li>${t("Each of your own deaths costs 5. Each part is your place among players of the same role, dungeon and level band (100 = the best).", "Chacune de vos morts coûte 5. Chaque partie est votre place parmi les joueurs du même rôle, donjon et tranche de niveau (100 = le meilleur).")}</li>`
    + `<li>${t("The board ranks the average of each player's best grade in each dungeon (best eight dungeons).", "Le classement prend la moyenne de la meilleure note de chaque joueur dans chaque donjon (ses huit meilleurs donjons).")}</li></ul>`
    + `<p class="muted">${t("Only guilds that share their runs publicly are listed (officers: /mod leaderboard in Discord).", "Seules les guildes qui partagent publiquement leurs parcours sont listées (officiers : /mod leaderboard dans Discord).")} <a href="${link("/leaderboards/roles.json", lang)}">JSON</a></p>`;
}

export function createRoleBoardWeb(db: PrismaClient): { route: WebRoute } {
  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    const isJson = path === "/leaderboards/roles.json";
    if (!isJson && path !== "/leaderboards/roles/" && path !== "/leaderboards/roles") return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
    if (path === "/leaderboards/roles") return kit.redirect(`/leaderboards/roles/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    const role = ROLE_PARAM[(ctx.request.query.get("role") ?? "").toLowerCase()] ?? "DPS";
    const board = await loadRoleBoard(db, role, { now: ctx.now });
    if (isJson) {
      const text = JSON.stringify(roleBoardJson(board));
      return { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" }, body: ctx.request.method === "HEAD" ? "" : text };
    }
    const label = roleLabel(role, ctx.t);
    return kit.page(200, ctx.t(`Role grades: ${label}`, `Notes par rôle : ${label}`), roleBoardBody(board, ctx), {
      languageParams: { role: PARAM_OF[role] },
      documentTitle: ctx.t(`WoW Forever ${label} dungeon grades | Guilded`, `Notes de donjon des ${label} sur WoW Forever | Guilded`),
      description: ctx.t(`The best WoW Forever ${label.toLowerCase()} this dungeon season, graded 0 to 100 against the same role in the same dungeon from the game's damage meter.`, `Les meilleurs ${label.toLowerCase()} de WoW Forever cette saison de donjons, notés de 0 à 100 face au même rôle dans le même donjon d'après le compteur de dégâts du jeu.`) });
  };
  return { route };
}
