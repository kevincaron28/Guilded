import type { Client } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import type { GuildDashboardAccess } from "./guild-dashboard-access.js";
import { cachedOfficerCheck, meSection, type MeSectionSpec } from "./me-layout.js";
import { announcementsFor, type AnnouncementRow } from "./mobile-announcements.js";
import { feedDays, guildFeedFor, FEED_DAYS, FEED_DAYS_LONG, type FeedItem, type FeedKind } from "./mobile-guild-feed.js";
import { pollsFor, votePoll, type PhonePoll, type VoteResult } from "./mobile-polls.js";
import { personalWeeklyRecap } from "./personal-weekly-recap.js";
import { guildLockouts, RAID_CATALOG } from "./raid-progress.js";
import { markGuildChanged } from "./standings-feed.js";
import type { WebContext, WebKit, WebResponse, WebRoute } from "./web-app.js";
import { escapeHtml as h, link, SECURITY_HEADERS, utcDateTime, type Lang } from "./web-layout.js";

// WP13 (23 December 2026): the guild pages that were on the phone only, on My Guilded for members. News (officer announcements, the
// pinned one first), Polls (vote from the website), Activity (the guild log, bank gifts and raid kills) and My week (the weekly reset,
// my characters' raid lockouts and my week in Guilded). Each page reads the phone's own service (announcementsFor, pollsFor,
// guildFeedFor) so the website, the phone and Discord show the same data; a website vote goes through the phone's votePoll, which is
// the Discord buttons' own vote() (one vote per member), then the Discord poll post is refreshed the same way (syncPollById).
// Access is the other private guild pages' check (guild-dashboard-access.ts, "member": an active member still in the Discord
// server, with its member role when one is set), then the phone service's own active-member check. Never indexed, never cached.
// Hidden donors stay out of Activity (the feed service drops them); polls show counts only, never who voted. Read-only except the vote:
// officers post announcements and polls in Discord or the phone app. No script (the site's strict CSP): plain links and one form per poll.

export const ME_NEWS_PATH = "/me/news";
export const ME_POLLS_PATH = "/me/polls";
export const ME_ACTIVITY_PATH = "/me/activity";
export const ME_WEEK_PATH = "/me/week";
const PAGES = [ME_NEWS_PATH, ME_POLLS_PATH, ME_ACTIVITY_PATH, ME_WEEK_PATH] as const;
type PagePath = typeof PAGES[number];
const GUILD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const POLL_ID = /^[A-Za-z0-9_-]{8,40}$/;
const VOTE_LIMIT = 30;
const VOTE_WINDOW_MS = 10 * 60 * 1000;
/** A post longer than this (or than LONG_LINES lines) shows its start and folds the rest behind "Read more", as on the phone. */
const LONG_CHARS = 420;
const LONG_LINES = 5;

type T = (en: string, fr: string) => string;

export interface MemberGuild { id: string; name: string; discordId: string }
export interface WeekLockout { instanceName: string; killed: number; total: number; resetAt: Date }
export interface WeekView {
  /** My characters in this guild; lockouts null when the character's addon reported none this raid week. */
  characters: { name: string; lockouts: WeekLockout[] | null }[];
  /** My last full week in Guilded (the Discord "My weekly recap") and my raid sign-ups of the next 7 days. */
  recap: { start: Date; end: Date; points: number; entries: number; badges: string[]; moreBadges: boolean; signups: { title: string; at: Date; status: string }[] } | null;
}

export interface WebMemberGuildDeps {
  /** The guilds where this account passes the private guild pages' member check. */
  guilds(discordUserId: string): Promise<{ id: string; name: string }[]>;
  /** One guild by its id, when this account passes the member check there (null otherwise). */
  authorize(discordUserId: string, guildId: string): Promise<MemberGuild | null>;
  news(discordUserId: string, guildDiscordId: string): Promise<{ announcements: AnnouncementRow[] } | null>;
  polls(discordUserId: string, guildDiscordId: string, now: Date): Promise<{ polls: PhonePoll[] } | null>;
  vote(discordUserId: string, input: Record<string, unknown>, now: Date): Promise<VoteResult>;
  /** After a vote: wake phones and companions, refresh the Discord poll post (never fails the answer). */
  voted(guildId: string, pollId: string): void;
  feed(discordUserId: string, guildDiscordId: string, now: Date, days: number): Promise<{ days: number; items: FeedItem[] }>;
  week(guild: MemberGuild, discordUserId: string, now: Date): Promise<WeekView>;
}

/** The production wiring: the private pages' access check and the phone's own services. */
export function prismaWebMemberGuild(prisma: PrismaClient, client: Client | null | undefined, access: Pick<GuildDashboardAccess, "authorize" | "guilds">, allows: (guildDiscordId: string) => boolean): WebMemberGuildDeps {
  return {
    guilds: async (discordUserId) => (await access.guilds(discordUserId)).map((guild) => ({ id: guild.id, name: guild.name })),
    async authorize(discordUserId, guildId) {
      const guild = await access.authorize(discordUserId, guildId);
      if (!guild) return null;
      const row = await prisma.guild.findUnique({ where: { id: guild.id }, select: { discordId: true } });
      return row ? { id: guild.id, name: guild.name, discordId: row.discordId } : null;
    },
    news: (discordUserId, guildDiscordId) => announcementsFor(prisma, discordUserId, guildDiscordId, allows),
    polls: (discordUserId, guildDiscordId, now) => pollsFor(prisma, discordUserId, guildDiscordId, allows, now),
    vote: (discordUserId, input, now) => votePoll(prisma, discordUserId, input, allows, now),
    voted(guildId, pollId) {
      markGuildChanged(guildId);
      if (client) void import("../commands/poll.js").then((poll) => poll.syncPollById(client, pollId))
        .catch((error: unknown) => console.warn("Poll refresh after a website vote failed", error));
    },
    feed: (discordUserId, guildDiscordId, now, days) => guildFeedFor(prisma, discordUserId, guildDiscordId, allows, now, days),
    async week(guild, discordUserId, now) {
      const [characters, lockouts, recap] = await Promise.all([
        prisma.character.findMany({ where: { member: { guildId: guild.id, discordUserId, status: "ACTIVE", isTest: false } }, select: { name: true }, orderBy: [{ isMain: "desc" }, { name: "asc" }], take: 20 }),
        guildLockouts(prisma, guild.id, now),
        personalWeeklyRecap(prisma, guild.id, discordUserId, now).catch(() => null)
      ]);
      return {
        characters: characters.map((row) => ({ name: row.name, lockouts: lockouts.get(String(characterKey(row.name, "", "forever"))) ?? null })),
        recap: recap ? { start: recap.start, end: recap.end, points: recap.netParticipationPoints, entries: recap.pointEntries,
          badges: [...recap.dungeonBadges.map((row) => row.key), ...recap.communityBadges.map((row) => row.code)], moreBadges: recap.moreBadges,
          signups: recap.signups.map((row) => ({ title: row.raid.title, at: row.raid.scheduledAt, status: row.status })) } : null
      };
    }
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Pure helpers (the phone's own rules, written again here because the phone's code lives in mobile/)

const webUrl = (url: string): boolean => { try { return ["http:", "https:"].includes(new URL(url).protocol); } catch { return false; } };

/** Text with its web links made clickable; everything else escaped, line breaks kept. */
export function linkedText(text: string): string {
  let out = "";
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const url = match[0].replace(/[).,!?;:]+$/, "");
    if (!webUrl(url)) continue;
    const at = match.index ?? 0;
    out += h(text.slice(last, at)) + `<a href="${h(url)}" rel="nofollow noopener noreferrer ugc">${h(url)}</a>`;
    last = at + url.length;
  }
  return (out + h(text.slice(last))).replace(/\r?\n/g, "<br>");
}

/** Where a long post is cut for "Read more" (at a space, so a link is never split); null for a short post. */
export function readMoreCut(text: string): number | null {
  const lines = text.split("\n");
  if (text.length <= LONG_CHARS && lines.length <= LONG_LINES) return null;
  const byLines = lines.slice(0, LONG_LINES).join("\n").length;
  const limit = Math.min(LONG_CHARS, byLines);
  const space = text.lastIndexOf(" ", limit);
  const newline = text.lastIndexOf("\n", limit);
  const cut = Math.max(space, newline);
  return cut > 40 ? cut : limit;
}

/** Open polls I have not voted in first, then my other open ones, then the closed ones (each keeps its order). */
export function pollOrder(polls: readonly PhonePoll[]): PhonePoll[] {
  const open = polls.filter((poll) => !poll.closed);
  return [...open.filter((poll) => !poll.mine.length), ...open.filter((poll) => poll.mine.length), ...polls.filter((poll) => poll.closed)];
}

/** The options with the most votes (two or more on a tie); none when nobody voted. */
export function pollWinners(poll: Pick<PhonePoll, "counts" | "total">): number[] {
  const top = Math.max(0, ...poll.counts);
  if (poll.total <= 0 || top <= 0) return [];
  return poll.counts.flatMap((count, index) => count === top ? [index] : []);
}

/** "3 h", "45 min", "2 days" until a poll closes, and whether that is within a day; null when it has no end or is over. */
export function closesIn(closesAt: string | null, now: Date, t: T): { text: string; soon: boolean } | null {
  if (!closesAt) return null;
  const left = Date.parse(closesAt) - now.getTime();
  if (!Number.isFinite(left) || left <= 0) return null;
  const soon = left < 86_400_000;
  const minutes = Math.max(1, Math.round(left / 60_000));
  if (minutes < 60) return { text: `${minutes} min`, soon };
  const hours = Math.round(left / 3_600_000);
  if (hours < 48) return { text: `${hours} h`, soon };
  const days = Math.round(left / 86_400_000);
  return { text: t(`${days} days`, `${days} jours`), soon };
}

export type FeedFilter = "all" | "members" | "ranks" | "gifts" | "kills";
export const FEED_FILTERS: readonly FeedFilter[] = ["all", "members", "ranks", "gifts", "kills"];
const FILTER_KINDS: Record<Exclude<FeedFilter, "all">, FeedKind[]> = { members: ["join", "leave", "removed"], ranks: ["promote", "demote"], gifts: ["donation"], kills: ["raidKill"] };
export const filterFeed = (items: readonly FeedItem[], filter: FeedFilter): FeedItem[] => filter === "all" ? [...items] : items.filter((item) => FILTER_KINDS[filter].includes(item.kind));

/** The last seven days counted: who joined, who left (or was removed), gifts to the bank and raid kills. */
export function weekSummary(items: readonly FeedItem[], now: Date): { joined: number; left: number; gifts: number; kills: number } {
  const since = now.getTime() - 7 * 86_400_000;
  const recent = items.filter((item) => Date.parse(item.at) >= since);
  const count = (kinds: FeedKind[]) => recent.filter((item) => kinds.includes(item.kind)).length;
  return { joined: count(["join"]), left: count(["leave", "removed"]), gifts: count(["donation"]), kills: count(["raidKill"]) };
}

export type FeedRow = { kind: "one"; item: FeedItem } | { kind: "gifts"; actor: string; at: string; gifts: FeedItem[] };
/** One day's events, with three or more gifts from the same person folded into one row where the first of them was. */
export function foldGifts(items: readonly FeedItem[], min = 3): FeedRow[] {
  const byActor = new Map<string, FeedItem[]>();
  for (const item of items) if (item.kind === "donation") byActor.set(item.actor, [...(byActor.get(item.actor) ?? []), item]);
  const rows: FeedRow[] = [];
  const placed = new Set<string>();
  for (const item of items) {
    const gifts = item.kind === "donation" ? byActor.get(item.actor) ?? [] : [];
    if (gifts.length >= min) {
      if (!placed.has(item.actor)) { rows.push({ kind: "gifts", actor: item.actor, at: item.at, gifts }); placed.add(item.actor); }
      continue;
    }
    rows.push({ kind: "one", item });
  }
  return rows;
}

/** Copper as "12g 30s 5c". */
export function money(copper: number): string {
  const g = Math.floor(copper / 10_000), s = Math.floor((copper % 10_000) / 100), c = Math.floor(copper % 100);
  return [g ? `${g}g` : "", s ? `${s}s` : "", c || (!g && !s) ? `${c}c` : ""].filter(Boolean).join(" ");
}

/** One escaped line per event, worded as on the phone. */
export function feedLine(item: FeedItem, lang: Lang): string {
  const fr = lang === "fr";
  const b = (name: string | undefined) => `<strong>${h(name ?? "?")}</strong>`;
  switch (item.kind) {
    case "join": return fr ? `${b(item.actor)} a rejoint la guilde` : `${b(item.actor)} joined the guild`;
    case "leave": return fr ? `${b(item.actor)} a quitté la guilde` : `${b(item.actor)} left the guild`;
    case "removed": return fr ? `${b(item.target)} a été retiré de la guilde par ${h(item.actor)}` : `${h(item.actor)} removed ${b(item.target)} from the guild`;
    case "promote": return fr ? `${b(item.target)} est promu${item.rank ? ` ${h(item.rank)}` : ""} (${h(item.actor)})` : `${h(item.actor)} promoted ${b(item.target)}${item.rank ? ` to ${h(item.rank)}` : ""}`;
    case "demote": return fr ? `${b(item.target)} passe${item.rank ? ` ${h(item.rank)}` : ""} (${h(item.actor)})` : `${h(item.actor)} demoted ${b(item.target)}${item.rank ? ` to ${h(item.rank)}` : ""}`;
    case "donation": {
      const gift = item.copper !== undefined ? money(item.copper) : `${item.count && item.count > 1 ? `${item.count} × ` : ""}${item.item ?? "?"}`;
      return fr ? `${b(item.actor)} a donné ${h(gift)} à la banque de guilde` : `${b(item.actor)} gave ${h(gift)} to the guild bank`;
    }
    case "raidKill": return fr ? `Victoire sur ${b(item.boss ?? item.actor)}${item.instance ? ` (${h(item.instance)})` : ""}` : `${b(item.boss ?? item.actor)} defeated${item.instance ? ` (${h(item.instance)})` : ""}`;
  }
}

export type ResetRegion = "na" | "eu";
const RESET: Record<ResetRegion, { day: number; hour: number }> = { na: { day: 2, hour: 15 }, eu: { day: 3, hour: 4 } };
/** The next weekly raid reset strictly after `now`: Americas Tuesday 15:00 UTC (the bot's own week), Europe Wednesday 04:00 UTC (as on the phone). */
export function nextWeeklyReset(now: Date, region: ResetRegion): Date {
  const { day, hour } = RESET[region];
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, 0, 0));
  at.setUTCDate(at.getUTCDate() + ((day - at.getUTCDay() + 7) % 7));
  if (at.getTime() <= now.getTime()) at.setUTCDate(at.getUTCDate() + 7);
  return at;
}

/** "2d 4h", "3h 12m", "12m" (j for jours in French). */
export function countdown(ms: number, lang: Lang): string {
  if (ms <= 60_000) return lang === "fr" ? "maintenant" : "now";
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
  const d = lang === "fr" ? "j" : "d";
  if (days > 0) return hours > 0 ? `${days}${d} ${hours}h` : `${days}${d}`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

/** A vote refusal from the shared poll service, in the page's language. */
export function voteRefusal(message: string, t: T): string {
  if (/closed/i.test(message)) return t("This poll is closed.", "Ce sondage est fermé.");
  const max = /up to (\d+) options/.exec(message);
  if (max) return t(`You can pick up to ${max[1]} options.`, `Vous pouvez choisir jusqu'à ${max[1]} options.`);
  if (/no longer exists/i.test(message)) return t("That poll no longer exists.", "Ce sondage n'existe plus.");
  return t("Your vote was not recorded. Reload the page and try again.", "Votre vote n'a pas été enregistré. Rechargez la page et réessayez.");
}

// ---------------------------------------------------------------------------------------------------------------------------
// Pages

const STYLE = `<style>.mg-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 16px}.mg-tabs a{padding:6px 12px;border:1px solid var(--gold,#d4af37);border-radius:16px;text-decoration:none}`
  + `.mg-tabs a[aria-current]{background:var(--gold,#d4af37);color:#16130b;font-weight:700}.mg-post h2,.mg-poll h2{margin:0 0 6px}.mg-pin{color:var(--gold,#d4af37);font-weight:700}`
  + `.mg-bar{height:6px;background:rgba(127,127,127,.25);border-radius:3px;margin:2px 0 8px}.mg-bar span{display:block;height:6px;background:var(--gold,#d4af37);border-radius:3px}`
  + `.mg-options{list-style:none;padding:0;margin:8px 0}.mg-options .mg-choice{margin:6px 0 2px;color:inherit;font-size:inherit}.mg-soon{color:var(--gold,#d4af37);font-weight:700}.mg-feed{list-style:none;padding:0}.mg-feed li{padding:4px 0;border-bottom:1px solid rgba(127,127,127,.2)}`
  + `.mg-feed details ul{margin:4px 0 0;padding-left:20px}.mg-feed summary{cursor:pointer}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.3rem .5rem;border-bottom:1px solid rgba(127,127,127,.25);vertical-align:top}</style>`;

function titleOf(path: PagePath, t: T): string {
  switch (path) {
    case ME_NEWS_PATH: return t("Guild news", "Nouvelles de la guilde");
    case ME_POLLS_PATH: return t("Guild polls", "Sondages de la guilde");
    case ME_ACTIVITY_PATH: return t("Guild activity", "Activité de la guilde");
    default: return t("My week", "Ma semaine");
  }
}

function noStore(page: WebResponse): WebResponse {
  return { ...page, headers: { ...page.headers, "cache-control": "private, no-store", vary: "Cookie" } };
}

function newsBody(found: { announcements: AnnouncementRow[] }, ctx: WebContext): string {
  const { t, lang } = ctx;
  if (!found.announcements.length) return `<p class="muted">${t("No announcement yet. Officers post them from the phone app; they also go to the guild's announcements channel in Discord.", "Aucune annonce pour l'instant. Les officiers les publient depuis l'application mobile; elles vont aussi dans le salon des annonces de la guilde sur Discord.")}</p>`;
  return found.announcements.map((row) => {
    const cut = readMoreCut(row.body);
    const text = cut === null ? `<p>${linkedText(row.body)}</p>`
      : `<p>${linkedText(row.body.slice(0, cut))}…</p><details><summary>${t("Read more", "Lire la suite")}</summary><p>${linkedText(row.body.slice(cut).trimStart())}</p></details>`;
    const facts = [row.author ? h(row.author) : null, h(utcDateTime(new Date(row.createdAt), lang)), row.editedAt ? t("edited", "modifiée") : null].filter(Boolean).join(" · ");
    return `<article class="card mg-post" id="news-${h(row.id)}">${row.pinned ? `<p class="mg-pin">📌 ${t("Pinned", "Épinglée")}</p>` : ""}<h2>${h(row.title)}</h2><p class="tag">${facts}</p>${text}</article>`;
  }).join("");
}

function pollCard(poll: PhonePoll, ctx: WebContext, guildId: string, now: Date): string {
  const { t, lang } = ctx;
  const winners = poll.closed ? pollWinners(poll) : [];
  const multi = poll.maxChoices > 1;
  const left = poll.closed ? null : closesIn(poll.closesAt, now, t);
  const status = poll.closed
    ? `${t("Closed", "Fermé")}${winners.length > 1 ? ` · ${t("Tie", "Égalité")}` : ""}`
    : left ? `<span${left.soon ? ' class="mg-soon"' : ""}>${t(`Closes in ${left.text}`, `Ferme dans ${left.text}`)}</span>` : t("Open, no end date", "Ouvert, sans date de fin");
  const tags = [status, `${poll.total} ${t(poll.total === 1 ? "voter" : "voters", poll.total === 1 ? "votant" : "votants")}`,
    multi ? t(`pick up to ${poll.maxChoices}`, `jusqu'à ${poll.maxChoices} choix`) : null,
    !poll.closed && !poll.mine.length ? `<strong>${t("NOT VOTED", "PAS VOTÉ")}</strong>` : null].filter(Boolean).join(" · ");
  const rows = poll.options.map((option, index) => {
    const count = poll.counts[index] ?? 0;
    const share = poll.total > 0 ? Math.round((Math.min(count, poll.total) / poll.total) * 100) : 0;
    const mine = poll.mine.includes(index);
    const crown = winners.length === 1 && winners[0] === index ? "👑 " : "";
    const label = `${crown}${h(option)} <span class="muted">${count} (${share}%)${mine ? ` · ${t("your pick", "votre choix")}` : ""}</span>`;
    const choice = poll.closed ? `<p class="mg-choice">${label}</p>`
      : `<label class="check-label mg-choice"><input type="${multi ? "checkbox" : "radio"}" name="choice" value="${index}"${mine ? " checked" : ""}><span>${label}</span></label>`;
    return `<li>${choice}<div class="mg-bar" aria-hidden="true"><span style="width:${share}%"></span></div></li>`;
  }).join("");
  const body = `<ul class="mg-options">${rows}</ul>`;
  const form = poll.closed ? body
    : `<form method="post" action="${h(link(ME_POLLS_PATH, lang))}"><input type="hidden" name="csrf" value="${h(ctx.csrf ?? "")}"><input type="hidden" name="lang" value="${lang}">`
      + `<input type="hidden" name="guild" value="${h(guildId)}"><input type="hidden" name="poll" value="${h(poll.id)}">${body}`
      + `<button class="button" type="submit">${poll.mine.length ? t("Change my vote", "Changer mon vote") : t("Vote", "Voter")}</button>`
      + (multi ? ` <span class="muted">${t("Untick everything and send to take your vote back.", "Décochez tout et envoyez pour retirer votre vote.")}</span>` : "") + `</form>`;
  return `<article class="card mg-poll" id="poll-${h(poll.id)}"><h2>${h(poll.question)}</h2><p class="tag">${tags}</p>${form}</article>`;
}

function pollsBody(found: { polls: PhonePoll[] }, ctx: WebContext, guildId: string, now: Date, notice: { text: string; error: boolean } | null): string {
  const { t } = ctx;
  const intro = `<p>${t("The same polls as in Discord and the phone app: one vote per member, and the Discord post updates by itself. Only counts are shown, never who voted.", "Les mêmes sondages que sur Discord et dans l'application mobile : un vote par membre, et l'annonce Discord se met à jour toute seule. Seuls les totaux sont affichés, jamais qui a voté.")}</p>`;
  const message = notice ? `<p class="notice${notice.error ? " error" : ""}" role="status">${h(notice.text)}</p>` : "";
  if (!found.polls.length) return intro + message + `<p class="muted">${t("No open poll, and none closed in the last two weeks. Officers create them with /organize poll in Discord or from the phone app.", "Aucun sondage ouvert, et aucun fermé ces deux dernières semaines. Les officiers en créent avec /organize poll sur Discord ou depuis l'application mobile.")}</p>`;
  return intro + message + pollOrder(found.polls).map((poll) => pollCard(poll, ctx, guildId, now)).join("");
}

function feedBody(found: { days: number; items: FeedItem[] }, ctx: WebContext, guildId: string, filter: FeedFilter, now: Date): string {
  const { t, lang } = ctx;
  const labels: Record<FeedFilter, string> = { all: t("All", "Tout"), members: t("Members", "Membres"), ranks: t("Ranks", "Rangs"), gifts: t("Bank gifts", "Dons à la banque"), kills: t("Raid kills", "Victoires en raid") };
  const days = found.days > FEED_DAYS ? String(found.days) : null;
  const chips = `<nav class="mg-tabs" aria-label="${t("Show", "Afficher")}">${FEED_FILTERS.map((key) => `<a href="${h(link(ME_ACTIVITY_PATH, lang, { guild: guildId, show: key === "all" ? null : key, days }))}"${key === filter ? ' aria-current="true"' : ""}>${labels[key]}</a>`).join("")}</nav>`;
  const summary = weekSummary(found.items, now);
  const parts = [`<p>${t("Who joined or left, rank changes, gifts to the guild bank and raid kills. Officers' addons report the guild log; only members of this guild see it.", "Qui a rejoint ou quitté, les changements de rang, les dons à la banque de guilde et les victoires en raid. Les addons des officiers envoient le journal de la guilde ; seuls les membres de cette guilde le voient.")}</p>`,
    `<p><strong>${t(`This week: ${summary.joined} joined, ${summary.left} left, ${summary.gifts} gifts, ${summary.kills} kills`, `Cette semaine : ${summary.joined} arrivées, ${summary.left} départs, ${summary.gifts} dons, ${summary.kills} victoires`)}</strong></p>`, chips];
  const items = filterFeed(found.items, filter);
  if (!items.length) parts.push(`<p class="muted">${found.items.length ? t("Nothing of this kind in these days.", "Rien de ce genre ces jours-ci.") : t(`Nothing in the last ${found.days} days. The feed fills when an officer's addon uploads the guild log.`, `Rien ces ${found.days} derniers jours. Le fil se remplit quand l'addon d'un officier envoie le journal de la guilde.`)}</p>`);
  const format = new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const groups: { day: string; items: FeedItem[] }[] = [];
  for (const item of items) {
    const day = format.format(new Date(item.at));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item); else groups.push({ day, items: [item] });
  }
  const time = (at: string) => `<span class="muted">${h(at.slice(11, 16))}</span>`;
  for (const group of groups) {
    const rows = foldGifts(group.items).map((row) => row.kind === "one"
      ? `<li>${time(row.item.at)} ${feedLine(row.item, lang)}</li>`
      : `<li><details><summary>${time(row.at)} ${t(`<strong>${h(row.actor)}</strong> gave ${row.gifts.length} gifts to the guild bank`, `<strong>${h(row.actor)}</strong> a fait ${row.gifts.length} dons à la banque de guilde`)}</summary><ul>${row.gifts.map((gift) => `<li>${feedLine(gift, lang)}</li>`).join("")}</ul></details></li>`).join("");
    parts.push(`<h2>${h(group.day)}</h2><ul class="mg-feed">${rows}</ul>`);
  }
  parts.push(`<p class="muted">${t("Times are UTC.", "Heures en UTC.")}${found.days > FEED_DAYS ? "" : ` <a href="${h(link(ME_ACTIVITY_PATH, lang, { guild: guildId, show: filter === "all" ? null : filter, days: String(FEED_DAYS_LONG) }))}">${t(`Show older (${FEED_DAYS_LONG} days)`, `Afficher plus ancien (${FEED_DAYS_LONG} jours)`)}</a>`}</p>`);
  return parts.join("");
}

const SIGNUP_STATUS: Record<string, { en: string; fr: string }> = { SIGNED_UP: { en: "Signed up", fr: "Inscrit" }, MAYBE: { en: "Maybe", fr: "Peut-être" }, WAITLISTED: { en: "Waitlisted", fr: "Liste d'attente" } };

function weekBody(view: WeekView, ctx: WebContext, now: Date): string {
  const { t, lang } = ctx;
  const reset = (region: ResetRegion, label: string) => { const at = nextWeeklyReset(now, region); return `<li>${label}: ${h(utcDateTime(at, lang))} (${t("in", "dans")} ${countdown(at.getTime() - now.getTime(), lang)})</li>`; };
  const parts = [`<h2>${t("Raid lockouts reset", "Remise à zéro des raids")}</h2><ul>${reset("na", t("Americas", "Amériques"))}${reset("eu", t("Europe", "Europe"))}</ul>`];
  parts.push(`<h2>${t("My characters' raid lockouts", "Verrous de raid de mes personnages")}</h2>`);
  if (!view.characters.length) parts.push(`<p class="muted">${t("No character linked in this guild yet.", "Aucun personnage lié dans cette guilde pour l'instant.")}</p>`);
  else {
    const raids = Object.values(RAID_CATALOG).map((raid) => raid.name.en);
    const rows = view.characters.map((character) => {
      const saved = character.lockouts === null ? `<span class="muted">${t("No report this week (the addon sends it when you log in)", "Aucun relevé cette semaine (l'addon l'envoie à la connexion)")}</span>`
        : character.lockouts.length ? character.lockouts.map((row) => `${h(row.instanceName)} ${row.killed}/${row.total}`).join(", ") : t("Not saved", "Libre");
      const free = character.lockouts === null ? "" : raids.filter((name) => !character.lockouts!.some((row) => row.instanceName === name && row.killed > 0)).map(h).join(", ");
      return `<tr><td><strong>${h(character.name)}</strong></td><td>${saved}</td><td>${free || (character.lockouts === null ? "" : "—")}</td></tr>`;
    }).join("");
    parts.push(`<div class="table-wrap"><table><thead><tr><th scope="col">${t("Character", "Personnage")}</th><th scope="col">${t("Saved to", "Verrouillé")}</th><th scope="col">${t("Still to do", "Reste à faire")}</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  if (view.recap) {
    const recap = view.recap;
    parts.push(`<h2>${t("My last week in Guilded", "Ma semaine passée dans Guilded")}</h2><p class="tag">${h(utcDateTime(recap.start, lang))} – ${h(utcDateTime(recap.end, lang))}</p>`
      + `<ul><li>${t("Participation points", "Points de participation")}: <strong>${recap.points}</strong> (${recap.entries} ${t(recap.entries === 1 ? "entry" : "entries", recap.entries === 1 ? "entrée" : "entrées")})</li>`
      + `<li>${t("Badges earned", "Badges obtenus")}: ${recap.badges.length ? recap.badges.slice(0, 20).map((code) => h(code.slice(0, 80))).join(", ") + (recap.moreBadges ? "…" : "") : t("none", "aucun")}</li></ul>`);
    parts.push(`<h2>${t("My raid sign-ups (next 7 days)", "Mes inscriptions aux raids (7 prochains jours)")}</h2>`
      + (recap.signups.length ? `<ul>${recap.signups.map((row) => `<li><strong>${h(row.title)}</strong> · ${h(utcDateTime(row.at, lang))} · ${lang === "fr" ? SIGNUP_STATUS[row.status]?.fr ?? h(row.status) : SIGNUP_STATUS[row.status]?.en ?? h(row.status)}</li>`).join("")}</ul>`
        : `<p class="muted">${t("No raid sign-up in the next 7 days.", "Aucune inscription aux raids dans les 7 prochains jours.")}</p>`));
  }
  parts.push(`<p class="muted">${t("Your own weekly checklist (the lines you tick and add) stays on your phone in the Guilded app, under Stats > My week; it never leaves the phone, so it is not shown here. The same recap is in Discord with /stats.", "Votre liste hebdomadaire (les lignes que vous cochez et ajoutez) reste sur votre téléphone dans l'application Guilded, sous Stats > Ma semaine; elle ne quitte jamais le téléphone et n'apparaît donc pas ici. Le même bilan est sur Discord avec /stats.")}</p>`);
  return parts.join("");
}

export function createWebMemberGuild(deps: WebMemberGuildDeps, options: { now?: () => number } = {}): { route: WebRoute; meSection: MeSectionSpec } {
  const clock = options.now ?? Date.now;
  const attempts = new Map<string, number[]>();
  function allowVote(discordUserId: string): boolean {
    const recent = (attempts.get(discordUserId) ?? []).filter((at) => clock() - at < VOTE_WINDOW_MS);
    if (recent.length >= VOTE_LIMIT) { attempts.set(discordUserId, recent); return false; }
    attempts.set(discordUserId, [...recent, clock()]);
    if (attempts.size > 5_000) attempts.clear();
    return true;
  }

  function shell(ctx: WebContext, kit: WebKit, path: PagePath, guild: MemberGuild, body: string, status = 200, params: Record<string, string | null> = {}): WebResponse {
    const { t, lang } = ctx;
    const title = titleOf(path, t);
    const tabs = `<nav class="mg-tabs" aria-label="${t("Guild pages", "Pages de la guilde")}">${PAGES.map((page) => `<a href="${h(link(page, lang, { guild: guild.id }))}"${page === path ? ' aria-current="page"' : ""}>${titleOf(page, t)}</a>`).join("")}</nav>`;
    const header = `<h1>${title}</h1><p><strong>${h(guild.name)}</strong> · <a href="${h(link(path, lang, { pick: "1" }))}">${t("Choose another guild", "Choisir une autre guilde")}</a> · <a href="${h(link("/me/", lang))}">${t("My Guilded", "Mon Guilded")}</a></p>${tabs}`;
    return noStore(kit.page(status, title, STYLE + header + body + `<p class="muted">${t("Guild members only.", "Membres de la guilde seulement.")}</p>`, { noindex: true, languageParams: { guild: guild.id, ...params } }));
  }

  const route: WebRoute = async (ctx, kit) => {
    const path = PAGES.find((page) => ctx.request.path === page || ctx.request.path === `${page}/`);
    if (!path) return null;
    const post = ctx.request.method === "POST";
    if (!["GET", "HEAD"].includes(ctx.request.method) && !(post && path === ME_POLLS_PATH)) {
      return { status: 405, headers: { ...SECURITY_HEADERS, allow: path === ME_POLLS_PATH ? "GET, HEAD, POST" : "GET, HEAD" }, body: "" };
    }
    if (!ctx.account) return kit.signInPrompt();
    const { t, lang } = ctx;
    const title = titleOf(path, t);
    const params = post ? ctx.form : ctx.request.query;
    const guildId = params?.get("guild") ?? "";
    if (guildId && !GUILD_ID.test(guildId)) return noStore(kit.page(400, title, `<h1>${title}</h1><p>${t("Invalid filter.", "Filtre invalide.")}</p>`, { noindex: true }));
    const user = ctx.account.discordUserId;
    try {
      if (!guildId) {
        const guilds = await deps.guilds(user);
        if (guilds.length === 1 && ctx.request.query.get("pick") !== "1") return kit.redirect(link(path, lang, { guild: guilds[0]!.id }));
        const list = guilds.length
          ? `<p>${t("Choose a guild.", "Choisissez une guilde.")}</p><ul>${guilds.map((g) => `<li><a href="${h(link(path, lang, { guild: g.id }))}">${h(g.name)}</a></li>`).join("")}</ul>`
          : `<p>${t("No guild found where you are an active member with Guilded. Link a character in your guild's Discord first.", "Aucune guilde trouvée où vous êtes membre actif avec Guilded. Liez d'abord un personnage dans le Discord de votre guilde.")}</p>`;
        return noStore(kit.page(200, title, `<h1>${title}</h1>${list}`, { noindex: true }));
      }
      const guild = await deps.authorize(user, guildId);
      const refused = () => noStore(kit.page(403, title, `<h1>${title}</h1><p>${t("This page is unavailable with your current membership and permissions.", "Cette page n'est pas accessible avec votre adhésion et vos permissions actuelles.")}</p>`, { noindex: true }));
      if (!guild) return refused();
      const now = ctx.now;

      if (path === ME_NEWS_PATH) {
        const found = await deps.news(user, guild.discordId);
        return found ? shell(ctx, kit, path, guild, newsBody(found, ctx)) : refused();
      }
      if (path === ME_ACTIVITY_PATH) {
        const show = ctx.request.query.get("show") ?? "all";
        const filter = (FEED_FILTERS as readonly string[]).includes(show) ? show as FeedFilter : "all";
        const found = await deps.feed(user, guild.discordId, now, feedDays(ctx.request.query.get("days")));
        return shell(ctx, kit, path, guild, feedBody(found, ctx, guild.id, filter, now), 200, { show: filter === "all" ? null : filter, days: found.days > FEED_DAYS ? String(found.days) : null });
      }
      if (path === ME_WEEK_PATH) return shell(ctx, kit, path, guild, weekBody(await deps.week(guild, user, now), ctx, now));

      // --- Polls (GET lists, POST votes) ---
      const pollsPage = async (notice: { text: string; error: boolean } | null, status = 200) => {
        const found = await deps.polls(user, guild.discordId, now);
        return found ? shell(ctx, kit, ME_POLLS_PATH, guild, pollsBody(found, ctx, guild.id, now, notice), status) : refused();
      };
      if (!post) return await pollsPage(ctx.request.query.get("done") === "voted" ? { text: t("Your vote is in. The Discord post shows it now.", "Votre vote est enregistré. L'annonce Discord l'affiche maintenant."), error: false } : null);
      const pollId = ctx.form?.get("poll") ?? "";
      const choices = (ctx.form?.getAll("choice") ?? []).map((value) => /^\d{1,2}$/.test(value) ? Number(value) : -1);
      if (!POLL_ID.test(pollId) || choices.length > 10 || choices.some((value) => value < 0)) return await pollsPage({ text: t("That vote is not valid. Reload the page and try again.", "Ce vote n'est pas valide. Rechargez la page et réessayez."), error: true }, 400);
      if (!allowVote(user)) return await pollsPage({ text: t("Too many votes. Wait a few minutes and try again.", "Trop de votes. Attendez quelques minutes et réessayez."), error: true }, 429);
      const result = await deps.vote(user, { guildDiscordId: guild.discordId, pollId, choices }, now);
      if (result.status === "ok") {
        try { deps.voted(result.guildId, result.poll.id); } catch (error) { console.warn("Website poll vote: refresh failed:", error instanceof Error ? error.message : String(error)); }
        return kit.redirect(`${link(ME_POLLS_PATH, lang, { guild: guild.id, done: "voted" })}#poll-${pollId}`);
      }
      if (result.status === "forbidden") return refused();
      const notice = result.status === "refused" ? voteRefusal(result.message, t)
        : result.status === "gone" ? t("That poll no longer exists.", "Ce sondage n'existe plus.")
        : t("Pick an option, then vote.", "Choisissez une option, puis votez.");
      return await pollsPage({ text: notice, error: true }, result.status === "refused" ? 409 : result.status === "gone" ? 404 : 400);
    } catch {
      return noStore(kit.page(503, title, `<h1>${title}</h1><p>${t("This page could not be loaded. Try again shortly; nothing was changed.", "Impossible de charger cette page. Réessayez sous peu; rien n'a été modifié.")}</p>`, { noindex: true }));
    }
  };

  const isMember = cachedOfficerCheck((discordUserId) => deps.guilds(discordUserId));
  const section = meSection({
    id: "guild-news", group: "guild", visible: isMember,
    render: async (ctx: WebContext) => `<h2>${ctx.t("Guild news, polls and activity", "Nouvelles, sondages et activité de la guilde")}</h2>`
      + `<p>${ctx.t("Your guild's announcements, its polls (vote here too), who joined or left and gave to the bank, and your week: the same as in the phone app. Guild members only.",
        "Les annonces de votre guilde, ses sondages (votez ici aussi), qui a rejoint, quitté ou donné à la banque, et votre semaine : comme dans l'application mobile. Membres de la guilde seulement.")}</p>`
      + `<p class="actions">${PAGES.map((page, index) => `<a class="button${index ? " ghost" : ""}" href="${h(link(page, ctx.lang))}">${titleOf(page, ctx.t)}</a>`).join("")}</p>`
  });
  return { route, meSection: section };
}
