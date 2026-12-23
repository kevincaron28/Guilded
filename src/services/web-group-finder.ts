import type { Client } from "discord.js";
import type { PrismaClient, RaidRole } from "../generated/prisma/client.js";
import { createDungeonGroupService } from "./dungeon-group.js";
import type { FitReason } from "./finder-fit.js";
import { refreshGroupAfterChange } from "./finder-refresh.js";
import { activityLabel } from "./group-finder.js";
import { groupsFor, joinGroupFor, leaveGroupFor, type GroupBody, type GroupOutcome, type GroupRow, type GroupsAnswer, type JoinDone, type MyCharacter } from "./mobile-groups.js";
import { markGuildChanged } from "./standings-feed.js";
import type { WebContext, WebKit, WebResponse, WebRoute } from "./web-app.js";
import { escapeHtml as h, link, options, utcDateTime, type Lang } from "./web-layout.js";
import { PUG_PAGE } from "./pug-web.js";

// WP10 (23 December 2026): the group finder on My Guilded, for every member. The same open groups as the Discord finder posts, the
// phone app's Groups screen and the addon's Guild groups page (one list: mobile-groups.ts `groupsFor`), with levels, seats and the
// player lines of #1872, and Tank / Healer / DPS to join with one of my own characters. Joins and leaves go through the phone's own
// service (`joinGroupFor` / `leaveGroupFor`: the fit check, the seats and waitlist of the dungeon group service), then refresh the
// Discord post, voice access, auto start and waitlist DMs (finder-refresh.ts) and wake phones and companions.
// web-app.ts has already required a signed-in account, this site as origin and the session's CSRF token before a POST reaches here.
// No script: each group has one small form (a character picker and one submit button per role). Group creation is not here.
// (Before this page, /me/groups was one of the retired account tools; the old officer list in guild-tools-pages.ts is not routed.)

export const ME_GROUPS_PATH = "/me/groups";
const GUILD_ID = /^\d{5,30}$/;
const GROUP_ID = /^[A-Za-z0-9_-]{4,40}$/;
const ROLES: readonly RaidRole[] = ["TANK", "HEALER", "DPS"];
const LIMIT = 30;
const WINDOW_MS = 10 * 60 * 1000;

export interface WebGroupGuild { discordId: string; name: string }
export interface WebGroupFinderDeps {
  /** The Discord servers where this account is an active member (and Guilded serves). */
  guilds(discordUserId: string): Promise<WebGroupGuild[]>;
  /** The open groups and my characters (the phone's answer), or null when I am not a member there. */
  list(discordUserId: string, guildDiscordId: string): Promise<GroupsAnswer | null>;
  join(discordUserId: string, body: GroupBody): Promise<GroupOutcome<JoinDone>>;
  leave(discordUserId: string, body: GroupBody): Promise<GroupOutcome<JoinDone>>;
  /** After a change: wake phones and companions, refresh the Discord post (never fails the answer). */
  changed(done: JoinDone): void;
  now?: () => number;
}

/** The production wiring: the phone's own list and join logic, the shared Discord refresh. */
export function prismaWebGroupFinder(prisma: PrismaClient, client: Client | null | undefined, allows: (guildDiscordId: string) => boolean): WebGroupFinderDeps {
  const service = createDungeonGroupService(prisma);
  return {
    async guilds(discordUserId) {
      const rows = await prisma.member.findMany({ where: { discordUserId, status: "ACTIVE", isTest: false }, select: { guild: { select: { discordId: true, name: true } } }, take: 20 });
      const seen = new Map<string, WebGroupGuild>();
      for (const row of rows) if (allows(row.guild.discordId) && !seen.has(row.guild.discordId)) seen.set(row.guild.discordId, { discordId: row.guild.discordId, name: row.guild.name });
      return [...seen.values()];
    },
    list: (discordUserId, guildDiscordId) => groupsFor(prisma, discordUserId, guildDiscordId, allows),
    join: (discordUserId, body) => joinGroupFor(prisma, service, discordUserId, body, allows),
    leave: (discordUserId, body) => leaveGroupFor(prisma, service, discordUserId, body, allows),
    changed(done) {
      markGuildChanged(done.guildId);
      refreshGroupAfterChange({ client: client ?? null, prisma }, done, "Website group finder");
    }
  };
}

export const roleLabel = (role: RaidRole, t: (en: string, fr: string) => string) => role === "TANK" ? "Tank" : role === "HEALER" ? t("Healer", "Heal") : "DPS";

function fitReason(reason: FitReason, t: (en: string, fr: string) => string): string {
  switch (reason) {
    case "ruleset": return t("plays on another ruleset or region", "joue sur un autre type de royaume ou une autre région");
    case "faction": return t("is of the other faction", "est de l'autre faction");
    case "hardcore": return t("Hardcore characters group only with Hardcore characters", "les personnages Hardcore se groupent seulement entre eux");
    case "level": return t("is outside this group's levels", "n'est pas dans les niveaux de ce groupe");
    default: return t("has no free seat for its roles", "n'a plus de place pour ses rôles");
  }
}

/** A refusal from the shared service, in the page's language (the fit refusals are written "English. / Français."). */
export function refusalText(message: string, lang: Lang): string {
  const parts = message.split(" / ");
  return parts.length === 2 ? (lang === "fr" ? parts[1]! : parts[0]!) : message;
}

export interface GroupFilters { q: string; need: RaidRole | ""; kind: "" | "dungeon" | "pvp" }

/** Pure: the groups that match the page's filters (title or dungeon word, a role with a free seat, dungeons or PvP). */
export function filterFinderGroups(rows: readonly GroupRow[], filters: GroupFilters): GroupRow[] {
  const word = filters.q.toLocaleLowerCase();
  return rows.filter(row => (!word || row.title.toLocaleLowerCase().includes(word) || (row.dungeon ?? "").toLocaleLowerCase().includes(word))
    && (!filters.need || row.openRoles.includes(filters.need))
    && (!filters.kind || row.kind === filters.kind));
}

/** One player line, like the Discord post: name, role, class, level, item level, scores, leader and waitlist marks. */
export function playerLine(member: GroupRow["members"][number], t: (en: string, fr: string) => string): string {
  const facts = [
    roleLabel(member.role, t),
    member.className ? h(member.className) : null,
    member.level !== null ? `${t("lvl", "niv.")} ${member.level}` : null,
    member.itemLevel !== null ? `${t("ilvl", "niv. obj.")} ${member.itemLevel}` : null,
    member.dungeonRating !== null ? `⏱${member.dungeonRating}` : member.rating !== null ? `⏱${member.rating}` : null,
    member.grade !== null ? `★${member.grade}` : null
  ].filter(Boolean).join(" · ");
  const marks = [member.leader ? t("leader", "chef") : null, member.waitlisted ? t("waitlist", "liste d'attente") : null].filter(Boolean).join(", ");
  return `<li><strong>${h(member.name)}</strong> · ${facts}${marks ? ` <em>(${marks})</em>` : ""}</li>`;
}

function seatsLine(row: GroupRow, t: (en: string, fr: string) => string): string {
  const seats = row.slots
    ? ROLES.map(role => `${roleLabel(role, t)} ${row.slots![role].filled}/${row.slots![role].wanted}`).join(" · ")
    : `${t("Players", "Joueurs")} ${row.filled}/${row.size}`;
  return `${t("Seats", "Places")}: ${seats}${row.waiting ? ` · ${t("Waitlist", "Liste d'attente")} ${row.waiting}` : ""}`;
}

export function createWebGroupFinder(deps: WebGroupFinderDeps) {
  const now = deps.now ?? Date.now;
  const attempts = new Map<string, number[]>();
  function allow(discordUserId: string): boolean {
    const recent = (attempts.get(discordUserId) ?? []).filter(at => now() - at < WINDOW_MS);
    if (recent.length >= LIMIT) { attempts.set(discordUserId, recent); return false; }
    attempts.set(discordUserId, [...recent, now()]);
    if (attempts.size > 5_000) attempts.clear();
    return true;
  }

  function groupForm(ctx: WebContext, guildDiscordId: string, filters: GroupFilters, row: GroupRow, characters: MyCharacter[]): string {
    const { t, lang } = ctx;
    const hidden = `<input type="hidden" name="csrf" value="${h(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="guild" value="${h(guildDiscordId)}">`
      + `<input type="hidden" name="group" value="${h(row.id)}"><input type="hidden" name="kind" value="${row.kind}">`
      + (filters.q ? `<input type="hidden" name="q" value="${h(filters.q)}">` : "") + (filters.need ? `<input type="hidden" name="need" value="${filters.need}">` : "") + (filters.kind ? `<input type="hidden" name="show" value="${filters.kind}">` : "");
    const action = h(link(ME_GROUPS_PATH, lang));
    // In the group (or my own post): any of my characters may change role. Otherwise only the characters that could join it in game.
    const pickable = row.joined || row.mine ? characters.map(character => character.name) : row.fits;
    if (!characters.length) return `<p>${t("Link a character first: your characters are on", "Liez d'abord un personnage : vos personnages sont sur")} <a href="${h(link("/me/", lang))}">${t("My Guilded", "Mon Guilded")}</a>.</p>`;
    if (!pickable.length) {
      const reasons = Object.entries(row.unfit).slice(0, 4).map(([name, reason]) => `${h(name)} ${fitReason(reason, t)}`).join("; ");
      return `<p class="muted">${t("None of your characters can join this group in game", "Aucun de vos personnages ne peut rejoindre ce groupe en jeu")}${reasons ? `: ${reasons}.` : "."}</p>`;
    }
    const joinedWith = row.joined ? row.members.find(member => pickable.includes(member.name) && member.role === row.joined!.role)?.name : undefined;
    const picker = pickable.length === 1
      ? `<input type="hidden" name="character" value="${h(pickable[0]!)}"><p>${t("Character", "Personnage")}: <strong>${h(pickable[0]!)}</strong></p>`
      : `<label for="char-${h(row.id)}">${t("Character", "Personnage")}</label><select id="char-${h(row.id)}" name="character">${options(pickable.map(name => ({ value: name, label: name })), joinedWith ?? pickable[0]!)}</select>`;
    const buttons = ROLES.filter(role => row.joined?.role !== role).map(role => {
      const full = !row.openRoles.includes(role);
      const open = row.slots ? row.slots[role].wanted - row.slots[role].filled : null;
      const hint = full ? t("waitlist", "liste d'attente") : open !== null ? t(`${open} open`, `${open} libre${open > 1 ? "s" : ""}`) : "";
      return `<button class="button" type="submit" name="role" value="${role}">${roleLabel(role, t)}${hint ? ` <small>(${hint})</small>` : ""}</button>`;
    }).join(" ");
    const status = row.joined ? `<p class="notice">${row.joined.waitlisted ? t(`You are on the waitlist as ${roleLabel(row.joined.role, t)}.`, `Vous êtes sur la liste d'attente comme ${roleLabel(row.joined.role, t)}.`) : t(`You are in as ${roleLabel(row.joined.role, t)}.`, `Vous êtes inscrit comme ${roleLabel(row.joined.role, t)}.`)}</p>` : "";
    const join = `<form method="post" action="${action}">${hidden}<input type="hidden" name="intent" value="join">${picker}<p class="group-roles">${row.joined ? `${t("Change role", "Changer de rôle")}: ` : `${t("Join as", "Rejoindre comme")}: `}${buttons}</p></form>`;
    const leave = row.joined ? `<form class="inline" method="post" action="${action}">${hidden}<input type="hidden" name="intent" value="leave"><button class="link" type="submit">${t("Leave this group", "Quitter ce groupe")}</button></form>` : "";
    return status + join + leave;
  }

  function groupCard(ctx: WebContext, guildDiscordId: string, filters: GroupFilters, row: GroupRow, characters: MyCharacter[]): string {
    const { t, lang } = ctx;
    const levels = row.minLevel !== null || row.maxLevel !== null ? `${t("Levels", "Niveaux")} ${row.minLevel ?? "?"}–${row.maxLevel ?? "?"}` : t("Any level", "Tout niveau");
    const tags = [h(activityLabel(row.activity, lang)), row.dungeon && row.dungeon !== row.title ? h(row.dungeon) : null, levels,
      row.started ? t("Started", "Commencé") : null, row.hardcore ? "Hardcore" : null,
      row.minRating ? t(`⏱${row.minRating}+ wished`, `⏱${row.minRating}+ souhaité`) : null, row.minGrade ? t(`★${row.minGrade}+ wished`, `★${row.minGrade}+ souhaité`) : null,
      row.voiceOptional ? t("Voice optional", "Vocal facultatif") : null, row.mine ? t("Your group", "Votre groupe") : null].filter(Boolean).join(" · ");
    const players = row.members.length ? `<ul class="group-players">${row.members.map(member => playerLine(member, t)).join("")}</ul>` : `<p class="muted">${t("Nobody has joined yet.", "Personne n'est encore inscrit.")}</p>`;
    return `<article class="card group-card" id="group-${h(row.id)}"><h2>${h(row.title)}</h2><p class="tag">${tags}</p><p>${seatsLine(row, t)}</p>${players}`
      + `<p class="muted">${t("Posted", "Publié")} ${h(utcDateTime(new Date(row.createdAt), lang))} · ${t("closes", "ferme")} ${h(utcDateTime(new Date(row.expiresAt), lang))}</p>`
      + groupForm(ctx, guildDiscordId, filters, row, characters) + `</article>`;
  }

  async function finderPage(ctx: WebContext, kit: WebKit, guilds: WebGroupGuild[], guildDiscordId: string, filters: GroupFilters, notice: { text: string; error: boolean } | null, status = 200): Promise<WebResponse> {
    const { t, lang } = ctx;
    const title = t("Group finder", "Recherche de groupe");
    const answer = await deps.list(ctx.account!.discordUserId, guildDiscordId);
    if (!answer) return kit.page(403, title, `<h1>${title}</h1><p>${t("This server's groups are only for its active members.", "Les groupes de ce serveur sont réservés à ses membres actifs.")}</p>`, { noindex: true });
    const guild = guilds.find(row => row.discordId === guildDiscordId);
    const rows = filterFinderGroups(answer.groups, filters);
    const others = guilds.length > 1 ? ` · ${guilds.filter(row => row.discordId !== guildDiscordId).map(row => `<a href="${h(link(ME_GROUPS_PATH, lang, { guild: row.discordId }))}">${h(row.name)}</a>`).join(" · ")}` : "";
    const filterForm = `<form method="get" action="${ME_GROUPS_PATH}"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="guild" value="${h(guildDiscordId)}"><div class="filters">`
      + `<div><label for="group-q">${t("Dungeon or title", "Donjon ou titre")}</label><input id="group-q" name="q" value="${h(filters.q)}" maxlength="60"></div>`
      + `<div><label for="group-need">${t("Needs role", "Rôle recherché")}</label><select id="group-need" name="need">${options([{ value: "", label: t("Any", "Tous") }, ...ROLES.map(role => ({ value: role, label: roleLabel(role, t) }))], filters.need)}</select></div>`
      + `<div><label for="group-show">${t("Show", "Afficher")}</label><select id="group-show" name="show">${options([{ value: "", label: t("Dungeons and PvP", "Donjons et JcJ") }, { value: "dungeon", label: t("Dungeons", "Donjons") }, { value: "pvp", label: "PvP" }], filters.kind)}</select></div>`
      + `<button class="button" type="submit">${t("Filter", "Filtrer")}</button></div></form>`;
    const body = `<style>.group-card h2{margin:0 0 6px}.group-players{margin:8px 0;padding-left:20px}.group-roles .button{margin:4px 6px 4px 0;padding:8px 14px}.group-roles small{opacity:.8}</style>`
      + `<h1>${title}</h1><p><strong>${h(guild?.name ?? answer.groups[0]?.guild.name ?? "")}</strong>${others}</p>`
      + `<p>${t("The open groups of your guild: the same list as the Discord group finder, the phone app and the addon. Pick a character and a role to join; the Discord post updates by itself. Groups close 24 hours after they are posted.", "Les groupes ouverts de votre guilde : la même liste que la recherche de groupe Discord, l'application mobile et l'addon. Choisissez un personnage et un rôle pour rejoindre; l'annonce Discord se met à jour toute seule. Les groupes ferment 24 heures après leur publication.")}</p>`
      + (notice ? `<p class="notice${notice.error ? " error" : ""}" role="status">${h(notice.text)}</p>` : "")
      + filterForm
      + (rows.length ? `<div class="cards">${rows.map(row => groupCard(ctx, guildDiscordId, filters, row, answer.characters)).join("")}</div>`
        : `<p class="muted">${answer.groups.length ? t("No open group matches these filters.", "Aucun groupe ouvert ne correspond à ces filtres.") : t("No open group right now. Post one with /group in Discord, from the phone app or from the addon.", "Aucun groupe ouvert pour l'instant. Publiez-en un avec /group dans Discord, depuis l'application mobile ou depuis l'addon.")}</p>`)
      + `<p><a href="${h(link(ME_GROUPS_PATH, lang, { guild: guildDiscordId, q: filters.q, need: filters.need, show: filters.kind }))}">${t("Refresh the list", "Actualiser la liste")}</a>`
      + (answer.pugBoard && answer.pugs.length ? ` · <a href="${h(link(PUG_PAGE, lang))}">${t("Other guilds' raids looking for players", "Raids d'autres guildes qui cherchent des joueurs")}</a>` : "") + `</p>`;
    return kit.page(status, title, body, { noindex: true, languageParams: { guild: guildDiscordId, q: filters.q, need: filters.need, show: filters.kind } });
  }

  function readFilters(params: URLSearchParams | null): GroupFilters | null {
    const q = (params?.get("q") ?? "").replace(/\p{Cc}+/gu, " ").trim();
    const need = params?.get("need") ?? "";
    const kind = params?.get("show") ?? "";
    if (q.length > 60 || !["", ...ROLES].includes(need) || !["", "dungeon", "pvp"].includes(kind)) return null;
    return { q, need: need as GroupFilters["need"], kind: kind as GroupFilters["kind"] };
  }

  function doneNotice(key: string | null, t: (en: string, fr: string) => string): { text: string; error: boolean } | null {
    switch (key) {
      case "joined": return { text: t("You joined the group. The Discord post shows you now.", "Vous avez rejoint le groupe. L'annonce Discord vous affiche maintenant."), error: false };
      case "waitlisted": return { text: t("That role is full: you are on the waitlist and move up when a seat opens.", "Ce rôle est complet : vous êtes sur la liste d'attente et montez quand une place se libère."), error: false };
      case "left": return { text: t("You left the group.", "Vous avez quitté le groupe."), error: false };
      default: return null;
    }
  }

  const route: WebRoute = async (ctx, kit) => {
    if (ctx.request.path !== ME_GROUPS_PATH && ctx.request.path !== `${ME_GROUPS_PATH}/`) return null;
    const { t, lang } = ctx;
    const title = t("Group finder", "Recherche de groupe");
    if (!["GET", "HEAD", "POST"].includes(ctx.request.method)) return { status: 405, headers: { allow: "GET, HEAD, POST" }, body: "" };
    if (!ctx.account) return kit.signInPrompt();
    const post = ctx.request.method === "POST";
    const params = post ? ctx.form : ctx.request.query;
    const filters = readFilters(params);
    const asked = params?.get("guild") ?? "";
    if (!filters || (asked && !GUILD_ID.test(asked))) return kit.page(400, title, `<h1>${title}</h1><p>${t("Invalid filter.", "Filtre invalide.")}</p>`, { noindex: true });
    try {
      const guilds = await deps.guilds(ctx.account.discordUserId);
      if (!guilds.length) return kit.page(200, title, `<h1>${title}</h1><p>${t("You are not an active member of a server that uses Guilded yet. Join your guild's Discord and link a character to see its groups.", "Vous n'êtes pas encore membre actif d'un serveur qui utilise Guilded. Rejoignez le Discord de votre guilde et liez un personnage pour voir ses groupes.")}</p>`, { noindex: true });
      const guildDiscordId = asked || (guilds.length === 1 ? guilds[0]!.discordId : "");
      if (!guildDiscordId) {
        return kit.page(200, title, `<h1>${title}</h1><p>${t("Choose a server:", "Choisissez un serveur :")}</p><ul>${guilds.map(row => `<li><a href="${h(link(ME_GROUPS_PATH, lang, { guild: row.discordId }))}">${h(row.name)}</a></li>`).join("")}</ul>`, { noindex: true });
      }
      if (!post) return await finderPage(ctx, kit, guilds, guildDiscordId, filters, doneNotice(ctx.request.query.get("done"), t));

      // --- Join or leave (POST) ---
      const intent = ctx.form?.get("intent") ?? "";
      const groupId = ctx.form?.get("group") ?? "";
      const kind = ctx.form?.get("kind") ?? "";
      if (!["join", "leave"].includes(intent) || !GROUP_ID.test(groupId) || !["dungeon", "pvp"].includes(kind)) return await finderPage(ctx, kit, guilds, guildDiscordId, filters, { text: t("That request is not valid. Reload the page and try again.", "Cette demande n'est pas valide. Rechargez la page et réessayez."), error: true }, 400);
      if (!allow(ctx.account.discordUserId)) return await finderPage(ctx, kit, guilds, guildDiscordId, filters, { text: t("Too many changes. Wait a few minutes and try again.", "Trop de changements. Attendez quelques minutes et réessayez."), error: true }, 429);
      const body: GroupBody = { guildDiscordId, kind, groupId, ...(intent === "join" ? { role: ctx.form?.get("role") ?? "", character: ctx.form?.get("character") ?? "" } : {}) };
      const outcome = intent === "join" ? await deps.join(ctx.account.discordUserId, body) : await deps.leave(ctx.account.discordUserId, body);
      if (outcome.status === "ok") {
        try { deps.changed(outcome); } catch (error) { console.warn("Website group finder: refresh failed:", error instanceof Error ? error.message : String(error)); }
        const done = intent === "leave" ? "left" : outcome.waitlisted ? "waitlisted" : "joined";
        return kit.redirect(`${link(ME_GROUPS_PATH, lang, { guild: guildDiscordId, q: filters.q, need: filters.need, show: filters.kind, done })}#group-${groupId}`);
      }
      const notice = outcome.status === "refused" ? refusalText(outcome.message, lang)
        : outcome.status === "gone" ? t("That group is closed or no longer there.", "Ce groupe est fermé ou n'existe plus.")
        : t("Pick a character and a role, then try again.", "Choisissez un personnage et un rôle, puis réessayez.");
      return await finderPage(ctx, kit, guilds, guildDiscordId, filters, { text: notice, error: true }, outcome.status === "refused" ? 409 : outcome.status === "gone" ? 404 : 400);
    } catch {
      return kit.page(503, title, `<h1>${title}</h1><p>${t("The groups could not be loaded. Try again shortly; nothing was changed.", "Impossible de charger les groupes. Réessayez sous peu; rien n'a été modifié.")}</p>`, { noindex: true });
    }
  };

  /** A line for My Guilded (/me/) that leads here. */
  const meLink = (ctx: WebContext) => `<p><a href="${h(link(ME_GROUPS_PATH, ctx.lang))}">${ctx.t("Group finder: join your guild's open groups", "Recherche de groupe : rejoignez les groupes ouverts de votre guilde")}</a></p>`;
  return { route, meLink };
}

/** My Guilded's characters section with the group finder line under it (the section list on /me/ stays the same). */
export const withGroupFinderLink = (render: (ctx: WebContext) => Promise<string>, line: (ctx: WebContext) => string) =>
  async (ctx: WebContext): Promise<string> => { const html = await render(ctx); return html ? `${html}${line(ctx)}` : html; };
