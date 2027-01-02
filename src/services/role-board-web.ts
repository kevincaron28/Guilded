import type { PrismaClient } from "../generated/prisma/client.js";
import { className } from "./dungeon-card.js";
import { displayCharacterName } from "./character-display.js";
import { BOARD_CSS, boardBar, boardHead, pickMenu, rankList, type RankRow } from "./leaderboard-board.js";
import { HUB_CSS, hubTabs } from "./leaderboard-hub.js";
import { type ComparedCount, type GradeCompared, gradableRuns, GRADE_ROLES, gradeProgress, gradeRole, gradeTier, loadRoleBoard, ROLE_GRADE_RULES, ROLE_GRADES_BEST, ROLE_GRADES_BETA, type GradeRole, type RoleBoard, type RunGrade } from "./role-grades.js";
import { currentEdition } from "./edition-context.js";
import { loadLostLetters, type LostLetterBook } from "./lost-letters.js";
import { hiddenLookup } from "./profile-privacy.js";
import { instanceEnglishName, routeEnglishName } from "./dungeon-name-table.js";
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

/** What the ~ beside a grade means, in one line. */
export const earlyText = (t: T) => t(`~ Early grade: fewer than ${ROLE_GRADE_RULES.minCohort} runs of that role compare in the dungeon so far, so it can still change by about 10 points.`,
  `~ Note provisoire : moins de ${ROLE_GRADE_RULES.minCohort} parcours de ce rôle se comparent dans le donjon pour l'instant, elle peut donc encore bouger d'environ 10 points.`);
/** One grade in its colour; an early one reads "~62" and says why on hover. */
export function gradeHtml(grade: RunGrade, t: T): string {
  const early = typeof grade !== "number", value = early ? grade.early : grade;
  return `<span style="color:#${gradeTier(value).hex}"${early ? ` title="${escapeHtml(earlyText(t))}"` : ""}>${early ? "~" : ""}${value}</span>`;
}

/** (Version 4) Who one grade compares a player with, in two or three words. */
export const comparedLabel = (how: GradeCompared, role: GradeRole, t: T): string => how === "class" ? t("Own class", "Sa classe") : how === "mixed" ? t("Class and role", "Classe et rôle")
  : role === "TANK" ? t("All tanks", "Tous les tanks") : role === "HEALER" ? t("All healers", "Tous les soigneurs") : t("All DPS", "Tous les DPS");
/** The same for an average over several dungeons: one label when they agree, else in how many of them the class counts. */
export function comparedText(count: ComparedCount | undefined, role: GradeRole, t: T): string {
  if (!count) return "";
  const total = count.class + count.mixed + count.role;
  const one = (["class", "mixed", "role"] as const).find((how) => count[how] === total);
  if (!total) return "";
  if (one) return comparedLabel(one, role, t);
  const how = count.class ? "class" : "mixed"; // what counts in the others is the role
  return `${comparedLabel(how, role, t)} ${t("in", "dans")} ${count[how]} ${t("of", "sur")} ${total}`;
}
/** The same inside a line of text, where a phone has no room for the column: "vs own class in 2 of 3". */
const phoneCompared = (count: ComparedCount, role: GradeRole, t: T): string => {
  const text = comparedText(count, role, t);
  return text && `${t("vs", "comparé à :")} ${escapeHtml(text[0]!.toLowerCase() + text.slice(1))}`;
};
/** Under a run's party: which players each comparison holds for, so the table stays as narrow as it was. "" when no grade knows it. */
export function comparedParty(rows: readonly { name: string; role: GradeRole; compared: GradeCompared }[], t: T): string {
  const groups = new Map<string, string[]>();
  for (const how of ["class", "mixed", "role"] as const) for (const row of rows) if (row.compared === how) { const label = comparedLabel(how, row.role, t); groups.set(label, [...(groups.get(label) ?? []), row.name]); }
  return groups.size ? comparedLine([...groups].map(([label, names]) => [label, names.join(", ")]), t) : "";
}
/** "Compared with" and its parts on one line, with the note that explains them. */
export const comparedLine = (parts: readonly (readonly [string, string])[], t: T): string =>
  `<p class="muted compared-with"><b>${t("Compared with", "Comparé à")}</b><br>${parts.map(([label, what]) => `${escapeHtml(label)}${t(":", " :")} ${escapeHtml(what)}`).join("<br>")}</p><p class="muted">${escapeHtml(comparedNote(t))}</p>`;
/** What the "Compared with" labels mean, under every table that shows them. */
export const comparedNote = (t: T) => t(`A grade uses your own class once more than ${ROLE_GRADE_RULES.classFrom} runs of it compare in the dungeon, and only your class from ${ROLE_GRADE_RULES.classFull}. In between it uses your class and your role, and before that everyone in your role.`,
  `Une note se base sur ta propre classe dès que plus de ${ROLE_GRADE_RULES.classFrom} de ses parcours se comparent dans le donjon, et seulement sur elle dès ${ROLE_GRADE_RULES.classFull}. Entre les deux, elle se base sur ta classe et ton rôle, et avant cela sur tout ton rôle.`);

/** A dungeon's English name from its route key ("329:service", "109"). */
export const dungeonOfKey = (key: string): string => routeEnglishName(key) ?? instanceEnglishName(Number(key.split(":")[0])) ?? `#${key}`;

/**
 * (26 December 2026) One plain line under a run's party for the roles that have no full grade yet, or "" when there is nothing certain to say.
 * `metered`: whether the game's meter was read in this run (undefined: not known).
 */
export function gradeNote({ t }: Pick<WebContext, "t">, metered: boolean | undefined, dungeonKey: string, roles: readonly (string | null | undefined)[]): string {
  if (metered === undefined) return "";
  const line = (text: string) => `<p class="muted grade-note">${escapeHtml(text)}</p>`;
  if (!metered) return line(t("No role grades for this run: nobody's addon read the game's damage meter in it. That takes Guilded 10.1 or later.",
    "Pas de notes par rôle pour ce donjon : aucun addon du groupe n'y a lu le compteur de dégâts du jeu. Il faut Guilded 10.1 ou plus récent."));
  const need = ROLE_GRADE_RULES.minCohort, first = ROLE_GRADE_RULES.earlyCohort;
  const wanted = new Set(roles.map((role) => gradeRole(role)));
  const short = GRADE_ROLES.flatMap((role) => { const runs = wanted.has(role) ? gradableRuns(role, dungeonKey) : undefined; return runs !== undefined && runs < need ? [`${roleLabel(role, t)} ${runs}/${need}`] : []; });
  return short.length ? line(t(`Role grades start at ${first} runs of the same role in this dungeon this season, marked ~ as early, and are full grades from ${need}. So far: ${short.join(", ")}.`,
    `Les notes par rôle commencent à ${first} parcours du même rôle dans ce donjon cette saison, marquées ~ car provisoires, et sont complètes dès ${need}. Pour l'instant : ${short.join(", ")}.`)) : "";
}

/** A character without any role grade this season: how far their own dungeons are from giving one (most compared first, at most five). */
export function ownGradeNote(ctx: Pick<WebContext, "t" | "lang">, played: readonly { role: string | null | undefined; dungeonKey: string }[]): string {
  const { t, lang } = ctx, need = ROLE_GRADE_RULES.earlyCohort;
  const seen = new Map<string, { role: GradeRole; dungeonKey: string; runs: number }>();
  for (const run of played) {
    const role = gradeRole(run.role), runs = role ? gradableRuns(role, run.dungeonKey) : undefined;
    if (role && runs !== undefined && runs < need) seen.set(`${role}|${run.dungeonKey}`, { role, dungeonKey: run.dungeonKey, runs });
  }
  const rows = [...seen.values()].sort((a, b) => b.runs - a.runs || a.dungeonKey.localeCompare(b.dungeonKey)).slice(0, 5);
  if (!rows.length) return "";
  return `<h2>${t("Role grades", "Notes par rôle")} ${betaTag(t)}</h2>${betaNote(t)}<p class="muted">${t(`None yet. A run gets its first grade once ${need} runs of the same role in the same dungeon compare this season, whatever the guild:`, `Aucune pour l'instant. Un parcours reçoit sa première note quand ${need} parcours du même rôle dans le même donjon se comparent cette saison, toutes guildes confondues :`)} `
    + rows.map((row) => `${escapeHtml(dungeonOfKey(row.dungeonKey))} (${escapeHtml(roleLabel(row.role, t))}) ${row.runs}/${need}`).join(" · ")
    + `. <a href="${link("/leaderboards/roles/", lang, { role: PARAM_OF[rows[0]!.role] })}">${t("Role boards", "Classements par rôle")}</a></p>`;
}

/** The dungeons of a role with their gradable runs, the closest to grades first (at most 12); "" while not counted yet. */
function progressTable(board: RoleBoard, { t }: Pick<WebContext, "t" | "lang">): string {
  const need = ROLE_GRADE_RULES.minCohort, first = ROLE_GRADE_RULES.earlyCohort;
  const rows = gradeProgress(board.role).slice(0, 12);
  if (!rows.length) return "";
  return `<h2>${t("Runs compared so far", "Parcours comparés jusqu'ici")}</h2><p>${t(`A dungeon gives this role early grades (marked ~) from ${first} runs with the game's damage meter this season, and full grades from ${need}. Only full grades count on this board.`, `Un donjon donne à ce rôle des notes provisoires (marquées ~) dès ${first} parcours avec le compteur de dégâts du jeu cette saison, et des notes complètes dès ${need}. Seules les notes complètes comptent dans ce classement.`)}</p>`
    + `<table class="rank-cards"><thead><tr><th>${t("Dungeon", "Donjon")}</th><th>${t("Runs", "Parcours")}</th><th>${t("Grades", "Notes")}</th></tr></thead><tbody>`
    + rows.map((row) => `<tr><td>${escapeHtml(dungeonOfKey(row.dungeonKey))}</td><td data-l="${t("Runs", "Parcours")}">${row.runs}/${need}</td><td data-l="${t("Grades", "Notes")}">${row.runs >= need ? t("Yes", "Oui") : row.runs >= first ? t("Early (~)", "Provisoires (~)") : t(`${first - row.runs} more to go`, `encore ${first - row.runs}`)}</td></tr>`).join("") + `</tbody></table>`;
}

/** (27 December 2026) The beta mark beside every role grade heading, and the line under it (ROLE_GRADES_BETA). Inline styles, so any page can show them. */
export const betaTag = (t: WebContext["t"]) => `<span class="beta-tag" style="display:inline-block;font-size:.55em;vertical-align:middle;padding:.1em .5em;border:1px solid #e5cc80;border-radius:.6em;color:#e5cc80;text-transform:uppercase;letter-spacing:.05em">${t("beta", "bêta")}</span>`;
export const betaNote = (t: WebContext["t"]) => `<p class="beta-note" style="border-left:3px solid #e5cc80;padding:.3em .7em;color:#e5cc80">${escapeHtml(t(ROLE_GRADES_BETA.en, ROLE_GRADES_BETA.fr))}</p>`;

/** The letters the addon cut off a name, put back (lost-letters.ts); a name another row already shows is left as stored. */
export function withShownNames(board: RoleBoard, book: LostLetterBook): RoleBoard {
  const taken = new Set(board.rows.map((row) => row.character.toLowerCase()));
  return { ...board, rows: board.rows.map((row) => {
    const character = book.restore(row.character);
    if (character === row.character || taken.has(character.toLowerCase())) return row;
    taken.add(character.toLowerCase());
    return { ...row, character };
  }) };
}

/** The gold note the phone app shows under its boards: the app prints these words as they come (1.3.1 and later), so the rule's sentence sits on
 * its own line above the beta line and needs no app update. When role grades leave beta, the sentence needs a place of its own in the app. */
const appNote = (lang: "en" | "fr") => `${ROLE_GRADES_BEST[lang]}\n${ROLE_GRADES_BETA[lang]}`;

export function roleBoardJson(board: RoleBoard): Record<string, unknown> {
  return { role: PARAM_OF[board.role], beta: true, betaNote: { en: appNote("en"), fr: appNote("fr") }, since: board.since?.toISOString() ?? null, rules: { version: ROLE_GRADE_RULES.version, minCohort: ROLE_GRADE_RULES.minCohort, earlyCohort: ROLE_GRADE_RULES.earlyCohort, classFrom: ROLE_GRADE_RULES.classFrom, classFull: ROLE_GRADE_RULES.classFull, minDungeons: ROLE_GRADE_RULES.boardMinDungeons },
    progress: gradeProgress(board.role).map((row) => ({ dungeon: row.dungeonKey, name: dungeonOfKey(row.dungeonKey), runs: row.runs })),
    players: board.rows.map((row, index) => ({ rank: index + 1, name: displayCharacterName(row.character), class: row.className, guild: row.guild, grade: row.grade, best: row.best, dungeons: row.dungeons, runs: row.runs, ...(row.compared ? { compared: row.compared } : {}) })) };
}

export function roleBoardBody(board: RoleBoard, ctx: Pick<WebContext, "t" | "lang">): string {
  const { t, lang } = ctx;
  let body = HUB_CSS + BOARD_CSS + hubTabs(t, lang, "roles") + boardHead(null, "Guilded", `${t("Role grades", "Notes par rôle")} · ${escapeHtml(roleLabel(board.role, t))} ${betaTag(t)}`)
    + boardBar(pickMenu(t("Role", "Rôle"), (["TANK", "HEALER", "DPS"] as GradeRole[]).map((role) => ({ label: roleLabel(role, t), href: link("/leaderboards/roles/", lang, { role: PARAM_OF[role] }), on: role === board.role }))))
    + betaNote(t);
  const about = `<p>${t("A role grade from 0 to 100 says how well a player did their job compared with the same role, and with their own class once enough runs allow it, in the same dungeon this season, from the game's own damage meter. It never changes the dungeon rating, which stays based on time like Raider.IO.", "Une note de 0 à 100 dit si un joueur a bien tenu son rôle par rapport au même rôle, et à sa propre classe dès qu'assez de parcours le permettent, dans le même donjon cette saison, d'après le compteur de dégâts du jeu. Elle ne change jamais la cote des donjons, qui reste basée sur le temps comme Raider.IO.")}</p>`;
  if (!board.rows.length) {
    return body + about + `<div class="hub-empty"><p>${t(`No one is ranked yet. A run counts here once ${ROLE_GRADE_RULES.minCohort} runs of the same role and dungeon compare, and a player shows here with such runs in ${ROLE_GRADE_RULES.boardMinDungeons} dungeons. Grades need Guilded 10.0 or later in game.`, `Personne n'est encore classé. Un parcours compte ici quand ${ROLE_GRADE_RULES.minCohort} parcours du même rôle et du même donjon se comparent, et un joueur apparaît ici avec de tels parcours dans ${ROLE_GRADE_RULES.boardMinDungeons} donjons. Les notes demandent Guilded 10.0 ou plus en jeu.`)}</p></div>`
      + progressTable(board, ctx) + explain(ctx);
  }
  body += rankList({ name: t("Player", "Joueur"), value: t("Grade", "Note"), extra: [{ label: t("Best", "Meilleure") }, { label: t("Dungeons", "Donjons") }, { label: t("Compared with", "Comparé à"), num: false }] },
    board.rows.map((row, index): RankRow => ({ rank: String(index + 1), main: `<b>${escapeHtml(displayCharacterName(row.character))}</b>`,
      sub: [row.className ? escapeHtml(className(row.className, lang) ?? "") : "", escapeHtml(row.guild ?? "")].filter(Boolean).join(" · "), phone: [`${row.dungeons} ${t("dungeons", "donjons")}`, row.compared ? phoneCompared(row.compared, board.role, t) : ""].filter(Boolean).join(" · "),
      value: gradeSpan(row.grade), extra: [gradeSpan(row.best), String(row.dungeons), comparedText(row.compared, board.role, t)], rowClass: `rk rk-c-${classSlug(row.className)}` })));
  return body + (board.rows.some((row) => row.compared) ? `<p class="muted">${escapeHtml(comparedNote(t))}</p>` : "") + about + progressTable(board, ctx) + explain(ctx);
}

function explain({ t, lang }: Pick<WebContext, "t" | "lang">): string {
  return `<h2>${t("How grades work", "Comment les notes sont calculées")}</h2><ul>`
    + `<li>${t("DPS: 80% damage per second, 20% interrupts.", "DPS : 80 % dégâts par seconde, 20 % interruptions.")}</li>`
    + `<li>${t("Healers: 50% how few deaths the party had, 30% healing per second, 20% dispels.", "Soigneurs : 50 % le peu de morts du groupe, 30 % soins par seconde, 20 % dissipations.")}</li>`
    + `<li>${t("Tanks: 40% clear time, 30% how few deaths the party had, 20% share of the damage the party took, 10% interrupts.", "Tanks : 40 % temps du parcours, 30 % le peu de morts du groupe, 20 % part des dégâts subis par le groupe, 10 % interruptions.")}</li>`
    + `<li>${t(`Your class: damage, healing, dispels, interrupts and a tank's share of the damage taken are compared with players of your own class. The class starts to count after ${ROLE_GRADE_RULES.classFrom} runs of it in the dungeon and counts fully from ${ROLE_GRADE_RULES.classFull}. Clear time and the party's deaths are always compared with the whole role.`, `Ta classe : les dégâts, les soins, les dissipations, les interruptions et la part des dégâts subis d'un tank sont comparés aux joueurs de ta classe. La classe commence à compter après ${ROLE_GRADE_RULES.classFrom} de ses parcours dans le donjon et compte entièrement dès ${ROLE_GRADE_RULES.classFull}. Le temps du parcours et les morts du groupe sont toujours comparés à tout le rôle.`)}</li>`
    + `<li>${t("Paladins and hunters have no interrupt in WoW Forever, so that part is left out for them and the other parts share its weight. Only some druids, priests and warlocks have one (a talent or a pet), so for them it counts only when it raises the grade.", "Les paladins et les chasseurs n'ont pas d'interruption dans WoW Forever : cette partie est donc retirée pour eux et les autres parties se partagent son poids. Seuls certains druides, prêtres et démonistes en ont une (un talent ou un familier) : pour eux, elle ne compte que si elle monte la note.")}</li>`
    + `<li>${t("Every role: the avoidable damage you took (less is better) is 20% of the grade, and the parts above share the other 80%. It counts from Guilded 10.1.0, once 20 runs of the group carry it.", "Tous les rôles : les dégâts évitables subis (moins c'est mieux) font 20 % de la note, et les parties ci-dessus se partagent les 80 % restants. Ils comptent dès Guilded 10.1.0, quand 20 parcours du groupe les portent.")}</li>`
    + `<li>${t(`Early grades: from ${ROLE_GRADE_RULES.earlyCohort} runs of a role in a dungeon a run shows an early grade, marked ~. It can still change by about 10 points, and it counts on this board only once ${ROLE_GRADE_RULES.minCohort} runs compare.`, `Notes provisoires : dès ${ROLE_GRADE_RULES.earlyCohort} parcours d'un rôle dans un donjon, un parcours montre une note provisoire, marquée ~. Elle peut encore bouger d'environ 10 points et ne compte dans ce classement que quand ${ROLE_GRADE_RULES.minCohort} parcours se comparent.`)}</li>`
    + `<li>${t("Each of your own deaths costs 5. Each part is your place among players of the same role, dungeon and level band (100 = the best).", "Chacune de tes morts coûte 5. Chaque partie est ta place parmi les joueurs du même rôle, donjon et tranche de niveau (100 = le meilleur).")}</li>`
    + `<li>${t("The board ranks the average of each player's best grade in each dungeon (best eight dungeons).", "Le classement prend la moyenne de la meilleure note de chaque joueur dans chaque donjon (ses huit meilleurs donjons).")}</li></ul>`
    + `<p class="muted">${t("Only guilds that share their runs publicly are listed (officers: /mod leaderboard in Discord).", "Seules les guildes qui partagent publiquement leurs parcours sont listées (officiers : /mod leaderboard dans Discord).")} <a href="${link("/leaderboards/roles.json", lang)}">JSON</a></p>`;
}

export function createRoleBoardWeb(db: PrismaClient): { route: WebRoute } {
  const hiding = hiddenLookup(db);
  const route: WebRoute = async (ctx: WebContext, kit: WebKit) => {
    const path = ctx.request.path;
    const isJson = path === "/leaderboards/roles.json";
    if (!isJson && path !== "/leaderboards/roles/" && path !== "/leaderboards/roles") return null;
    if (!["GET", "HEAD"].includes(ctx.request.method)) return null;
    if (path === "/leaderboards/roles") return kit.redirect(`/leaderboards/roles/${ctx.request.query.size ? `?${ctx.request.query.toString()}` : ""}`);
    const role = ROLE_PARAM[(ctx.request.query.get("role") ?? "").toLowerCase()] ?? "DPS";
    const board = withShownNames(await loadRoleBoard(db, role, { now: ctx.now }), await loadLostLetters(db as never, currentEdition(), () => hiding.get()));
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
