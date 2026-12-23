import type { PrismaClient } from "../generated/prisma/client.js";
import { boardSnapshotKey, type LandingSnapshots } from "./landing-snapshot.js";
import type { WebRoute } from "./web-app.js";

// Website picks WP7 and WP8 (23 December 2026), for the board routes that live outside public-leaderboard.ts (the Raids board,
// raid-progress.ts; the Race to 60, public-levels.ts) and for every board at once.
//  - WP7: the Raids board gets the same last good copy as the landing page (#1871) while a restart's cold build runs.
//  - WP8: a signed-in member sees their own guild's rows in gold with a "your guild" tag, and a "Your guild: #12" line above a table
//    when their guild's first row sits below its first rows. The board itself stays one page for everyone: the marks are added to the
//    finished page of a signed-in visitor only, by the guild page addresses in its rows (/leaderboards/guild/<slug>), which every board
//    already links. A signed-out visitor's page (and the Worker's and snapshot's stored copies, which are signed-out pages only) is
//    exactly what it was. Signed-in pages are already never stored (kit.page answers no-store; the Worker keeps none with a session).

/** Rows a visitor sees without scrolling far: below these, the table gets its "Your guild: #N" line. */
export const YOUR_GUILD_FIRST_ROWS = 10;

// Every board page (not a guild's own page, where every row is that guild, and not the .json files).
const BOARD_PATH = /^\/leaderboards\/(?:(?:dungeons|characters|duels|pvp|raids(?:\/\d{1,7})?|levels|roles|guilds(?:\/realm\/[a-z0-9-]{1,60}|\/faction\/[a-z]{1,10})?)\/)?$/;
const SLUG = /^[A-Za-z0-9_-]{1,60}$/;
// A link to a guild's leaderboard page (in the Forever section or not, with ?lang= or not), with the "&gt;</span>" that closes a
// character's guild tag, so the "your guild" tag goes after the whole <Guild>.
const GUILD_LINK = /<a\b[^>]*?\bhref="(?:\/[a-z-]{1,20})?\/leaderboards\/guild\/([A-Za-z0-9_-]{1,60})\/?(?:\?[^"]*)?"[^>]*>[\s\S]*?<\/a>(?:&gt;<\/span>)?/g;
const STYLE = "<style>tr.your-guild>td{background:rgba(212,175,55,.13)}tr.your-guild>td:first-child{box-shadow:inset 3px 0 0 var(--gold)}"
  + "tr.your-guild{scroll-margin-top:90px}.tag.your-guild-tag{color:var(--gold);border-color:var(--gold);font-weight:600}"
  + ".your-guild-pin{margin:6px 0 8px;padding:6px 12px;border-left:3px solid var(--gold);background:var(--panel)}.your-guild-pin a{color:var(--gold);font-weight:600}</style>";

export const isBoardPath = (path: string): boolean => BOARD_PATH.test(path);

/** Marks the rows of the member's guilds (by their page slugs) in a board page's tables. Any other page or no slug: unchanged. */
export function markYourGuild(html: string, slugs: readonly string[], lang: "en" | "fr"): string {
  const wanted = new Set(slugs.filter((slug) => SLUG.test(slug)));
  if (!wanted.size) return html;
  const t = (en: string, fr: string) => lang === "fr" ? fr : en;
  const tag = ` <span class="tag your-guild-tag">${t("your guild", "votre guilde")}</span>`;
  let marked = 0;
  const out = html.replace(/<table\b[\s\S]*?<\/table>/g, (table) => {
    let position = 0;
    let first: { position: number; rank: number; id: string } | null = null;
    const rows = table.replace(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g, (row, attrs: string, inner: string) => {
      if (!/<td\b/.test(inner)) return row; // the header row
      const here = position++;
      let hit = false;
      const tagged = inner.replace(GUILD_LINK, (link: string, slug: string) => {
        if (hit || !wanted.has(slug)) return link;
        hit = true;
        return link + tag;
      });
      if (!hit) return row;
      marked++;
      const existingId = /\bid="([^"]*)"/.exec(attrs)?.[1];
      const id = existingId ?? `your-guild-${marked}`;
      const firstCell = /<td\b[^>]*>([\s\S]*?)<\/td>/.exec(inner)?.[1] ?? "";
      const rank = Number(firstCell.replace(/<[^>]*>/g, "").trim());
      first ??= { position: here, rank, id };
      const classed = /\bclass="/.test(attrs) ? attrs.replace(/\bclass="/, 'class="your-guild ') : `${attrs} class="your-guild"`;
      return `<tr${classed}${existingId ? "" : ` id="${id}"`}>${tagged}</tr>`;
    });
    const top = first as { position: number; rank: number; id: string } | null;
    const pin = top && top.position >= YOUR_GUILD_FIRST_ROWS && Number.isInteger(top.rank) && top.rank > 0
      ? `<p class="your-guild-pin">${t("Your guild", "Votre guilde")}${t(":", " :")} <a href="#${top.id}">#${top.rank}</a></p>` : "";
    return pin + rows;
  });
  if (!marked) return html;
  return out.includes("</head>") ? out.replace("</head>", `${STYLE}</head>`) : STYLE + out;
}

/** The member's guilds as their board page slugs: the stored address, and the guild id (raid-progress.ts links a guild without one by its id). */
export type YourGuildSlugs = (discordUserId: string) => Promise<string[]>;

export function prismaYourGuildSlugs(database: Pick<PrismaClient, "member">, options: { ttlMs?: number; maxEntries?: number; now?: () => number } = {}): YourGuildSlugs {
  const ttlMs = options.ttlMs ?? 60_000;
  const maxEntries = options.maxEntries ?? 2_000;
  const now = options.now ?? Date.now;
  const memo = new Map<string, { at: number; slugs: Promise<string[]> }>();
  return (discordUserId) => {
    const kept = memo.get(discordUserId);
    if (kept && now() - kept.at < ttlMs) return kept.slugs;
    if (memo.size >= maxEntries) memo.clear();
    const slugs = database.member.findMany({
      where: { discordUserId, isTest: false, status: { in: ["ACTIVE", "INACTIVE", "TRIAL"] } },
      select: { guildId: true, guild: { select: { settings: { select: { publicSlug: true } } } } }, take: 50
    }).then((rows) => [...new Set(rows.flatMap((row) => [row.guildId, row.guild.settings?.publicSlug ?? ""]).filter((slug) => SLUG.test(slug)))]);
    // A failed read is not kept: the next page view asks again.
    slugs.catch(() => { if (memo.get(discordUserId)?.slugs === slugs) memo.delete(discordUserId); });
    memo.set(discordUserId, { at: now(), slugs });
    return slugs;
  };
}

/** Adds WP8's marks to a signed-in member's board pages. A signed-out visitor, another page or a failed lookup: the page as it was. */
export function withYourGuild(route: WebRoute, slugsFor: YourGuildSlugs | undefined): WebRoute {
  if (!slugsFor) return route;
  return async (ctx, kit) => {
    const response = await route(ctx, kit);
    if (!response || !ctx.account || response.status !== 200 || typeof response.body !== "string" || response.binaryBody
      || !["GET", "HEAD"].includes(ctx.request.method) || !isBoardPath(ctx.request.path)
      || !String(response.headers["content-type"] ?? "").startsWith("text/html")) return response;
    const slugs = await slugsFor(ctx.account.discordUserId).catch(() => [] as string[]);
    if (!slugs.length) return response;
    const body = markYourGuild(response.body, slugs, ctx.lang);
    return body === response.body ? response : { ...response, body };
  };
}

/** WP7 for a board route outside the leaderboard pages (the Raids board): its bare page's last good copy, Forever only (the Worker
 * sends ?edition=forever from the /forever/ section; the board reads no other edition). */
export function withBoardSnapshot(route: WebRoute, snapshots: LandingSnapshots | undefined, path = "/leaderboards/raids/"): WebRoute {
  if (!snapshots) return route;
  return (ctx, kit) => {
    const edition = ctx.request.query.get("edition");
    const key = ctx.request.path === path && (edition === null || edition === "forever") ? boardSnapshotKey(ctx.request, !!ctx.account, "forever", ctx.lang) : null;
    return key ? snapshots.serve(key, () => route(ctx, kit)) : route(ctx, kit);
  };
}
