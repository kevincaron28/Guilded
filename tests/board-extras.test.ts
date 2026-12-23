import { describe, expect, it } from "vitest";
import { isBoardPath, markYourGuild, prismaYourGuildSlugs, withBoardSnapshot, withYourGuild, YOUR_GUILD_FIRST_ROWS } from "../src/services/board-extras.js";
import { boardSnapshotKey, createLandingSnapshots } from "../src/services/landing-snapshot.js";
import type { WebContext, WebKit, WebResponse, WebRoute } from "../src/services/web-app.js";

const html = (body: string, extra: Partial<WebResponse> = {}): WebResponse => ({ status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body, ...extra });
const doc = (body: string) => `<!doctype html><html><head><title>Board</title></head><body>${body}</body></html>`;
const request = (path: string, query = "", method = "GET") => ({ path, method, query: new URLSearchParams(query) });
const account = { id: "acc1", discordUserId: "u1", username: "kev", displayName: null };
const context = (path: string, options: { query?: string; signedIn?: boolean; lang?: "en" | "fr"; method?: string } = {}) => ({
  request: { ...request(path, options.query ?? "", options.method ?? "GET"), headers: {} },
  lang: options.lang ?? "en", t: (en: string, fr: string) => options.lang === "fr" ? fr : en, now: new Date("2026-12-23T12:00:00Z"),
  account: options.signedIn ? account : null, sessionToken: null, csrf: null, form: null, auth: null
}) as unknown as WebContext;
const kit = {} as WebKit;
function manualWait() {
  const pending: (() => void)[] = [];
  return { wait: () => new Promise<void>((done) => { pending.push(done); }), expire: () => { for (const done of pending.splice(0)) done(); } };
}
const never = () => new Promise<WebResponse | null>(() => {});
// A ranked guild table like the boards': rank cell (medals for 1-3), then the guild's link.
const guildTable = (count: number, mineAt: number, slug = "quebec-gold") => `<div class="table-wrap"><table><thead><tr><th>#</th><th>Guild</th></tr></thead><tbody>`
  + Array.from({ length: count }, (_, i) => `<tr><td>${i < 3 ? `<span class="medal m${i + 1}" aria-label="#${i + 1}">${i + 1}</span>` : i + 1}</td>`
    + `<td><a href="/forever/leaderboards/guild/${i + 1 === mineAt ? slug : `other-${i}`}?lang=fr">Guild ${i + 1}</a></td></tr>`).join("")
  + `</tbody></table></div>`;

describe("WP7: last good copies of the main boards", () => {
  it("names a copy for each bare board, and keeps the landing page's key from #1871", () => {
    expect(boardSnapshotKey(request("/leaderboards/", "edition=forever"), false, "forever", "en")).toBe("forever-en");
    for (const board of ["dungeons", "characters", "duels", "pvp", "raids"]) {
      expect(boardSnapshotKey(request(`/leaderboards/${board}/`, "edition=forever&lang=fr"), false, "forever", "fr")).toBe(`${board}-forever-fr`);
    }
  });

  it("keeps no copy for a filtered, searched or paged board, a signed-in visitor, a form post or another page", () => {
    expect(boardSnapshotKey(request("/leaderboards/characters/", "page=2"), false, "forever", "en")).toBeNull();
    expect(boardSnapshotKey(request("/leaderboards/dungeons/", "q=kev"), false, "forever", "en")).toBeNull();
    expect(boardSnapshotKey(request("/leaderboards/duels/"), true, "forever", "en")).toBeNull();
    expect(boardSnapshotKey(request("/leaderboards/pvp/", "", "POST"), false, "forever", "en")).toBeNull();
    expect(boardSnapshotKey(request("/leaderboards/guild/quebec-gold/"), false, "forever", "en")).toBeNull();
    expect(boardSnapshotKey(request("/leaderboards/dungeons"), false, "forever", "en")).toBeNull();
  });

  it("keeps at most maxEntries copies, the newest ones", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait, maxEntries: 2 });
    for (const key of ["a-forever-en", "b-forever-en", "c-forever-en"]) await snapshots.serve(key, async () => html(key));
    const oldest = snapshots.serve("a-forever-en", () => new Promise((done) => setTimeout(() => done(html("rebuilt")), 30)));
    const newest = snapshots.serve("c-forever-en", never);
    clock.expire();
    expect((await oldest)?.body).toBe("rebuilt");
    expect((await newest)?.body).toBe("c-forever-en");
  });

  it("never keeps a page larger than maxBodyBytes", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait, maxBodyBytes: 10 });
    await snapshots.serve("characters-forever-en", async () => html("x".repeat(11)));
    const served = snapshots.serve("characters-forever-en", () => new Promise((done) => setTimeout(() => done(html("built")), 30)));
    clock.expire();
    expect((await served)?.body).toBe("built");
  });

  it("serves the Raids board's last good copy to a signed-out visitor while a cold build runs", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait });
    let slow = false;
    let calls = 0;
    const raids: WebRoute = async (ctx) => {
      if (ctx.request.path !== "/leaderboards/raids/") return null;
      calls++;
      return slow ? never() : html(doc("raids before the restart"));
    };
    const route = withBoardSnapshot(raids, snapshots);
    await route(context("/leaderboards/raids/", { query: "edition=forever" }), kit);
    slow = true;
    const served = route(context("/leaderboards/raids/", { query: "edition=forever" }), kit);
    clock.expire();
    const answer = await served;
    expect(answer?.body).toContain("raids before the restart");
    expect(answer?.headers["cache-control"]).toBe("no-store");
    expect(calls).toBe(2);
    // Another page of the route, and a signed-in visitor, never get a copy.
    expect(await route(context("/leaderboards/", { query: "edition=forever" }), kit)).toBeNull();
    const signedIn = route(context("/leaderboards/raids/", { query: "edition=forever", signedIn: true }), kit);
    clock.expire();
    const raced = await Promise.race([signedIn.then(() => "answered"), new Promise((done) => setTimeout(() => done("still building"), 30))]);
    expect(raced).toBe("still building");
  });
});

describe("WP8: your guild on every board", () => {
  it("marks the member's guild row in gold with a 'your guild' tag", () => {
    const page = markYourGuild(doc(guildTable(5, 2)), ["quebec-gold"], "en");
    expect(page).toContain('<tr class="your-guild" id="your-guild-1"><td><span class="medal m2" aria-label="#2">2</span></td><td><a href="/forever/leaderboards/guild/quebec-gold?lang=fr">Guild 2</a> <span class="tag your-guild-tag">your guild</span></td></tr>');
    expect(page.match(/class="your-guild"/g)).toHaveLength(1);
    expect(page).toContain("<style>tr.your-guild>td{");
    expect(page.indexOf("<style>tr.your-guild")).toBeLessThan(page.indexOf("</head>"));
    // In the first rows: no pinned line.
    expect(page).not.toContain('class="your-guild-pin"');
  });

  it("pins 'Your guild: #12' above the table when the guild sits below the first rows", () => {
    expect(YOUR_GUILD_FIRST_ROWS).toBe(10);
    const page = markYourGuild(doc(guildTable(20, 12)), ["quebec-gold"], "en");
    expect(page).toContain('<p class="your-guild-pin">Your guild: <a href="#your-guild-1">#12</a></p><table>');
    expect(page).toContain('<tr class="your-guild" id="your-guild-1"><td>12</td>');
    const fr = markYourGuild(doc(guildTable(20, 12)), ["quebec-gold"], "fr");
    expect(fr).toContain('<p class="your-guild-pin">Votre guilde : <a href="#your-guild-1">#12</a></p>');
    expect(fr).toContain('<span class="tag your-guild-tag">votre guilde</span>');
  });

  it("tags a character's <guild> after its closing bracket, keeps a row's own id and class, and pins a table only once", () => {
    const rows = Array.from({ length: 12 }, (_, i) => `<tr class="row" id="p-${i}"><td class="num">${i + 1}</td><td>Kev${i}`
      + (i >= 10 ? ` <span class="tag guild-tag">&lt;<a href="/leaderboards/guild/quebec-gold">Quebec Gold</a>&gt;</span>` : "") + `</td></tr>`).join("");
    const page = markYourGuild(doc(`<table><tbody>${rows}</tbody></table>`), ["quebec-gold"], "en");
    expect(page).toContain('<tr class="your-guild row" id="p-10"><td class="num">11</td><td>Kev10 <span class="tag guild-tag">&lt;<a href="/leaderboards/guild/quebec-gold">Quebec Gold</a>&gt;</span> <span class="tag your-guild-tag">your guild</span></td></tr>');
    expect(page.match(/class="your-guild-pin"/g)).toHaveLength(1);
    expect(page).toContain('<a href="#p-10">#11</a>');
  });

  it("leaves pages, links and rows of other guilds alone", () => {
    const other = doc(guildTable(15, 12, "moonwell-vanguard") + `<p><a href="/leaderboards/guild/quebec-gold/duels">duels</a></p>`);
    expect(markYourGuild(other, ["quebec-gold"], "en")).toBe(other);
    const page = doc(guildTable(15, 12));
    expect(markYourGuild(page, [], "en")).toBe(page);
    expect(markYourGuild(page, ['quebec-gold"><script>'], "en")).toBe(page);
    // No rank in the first cell (a list of first kills): the row is marked, nothing is pinned.
    const firsts = doc(`<table><tbody>${Array.from({ length: 12 }, (_, i) => `<tr><td>Boss ${i}</td><td><a href="/leaderboards/guild/${i === 11 ? "quebec-gold" : "x"}">G</a></td></tr>`).join("")}</tbody></table>`);
    const marked = markYourGuild(firsts, ["quebec-gold"], "en");
    expect(marked).toContain('<tr class="your-guild"');
    expect(marked).not.toContain('class="your-guild-pin"');
  });

  it("knows every board page, and not a guild's own page or the JSON files", () => {
    for (const path of ["/leaderboards/", "/leaderboards/dungeons/", "/leaderboards/characters/", "/leaderboards/duels/", "/leaderboards/pvp/",
      "/leaderboards/raids/", "/leaderboards/raids/2717/", "/leaderboards/levels/", "/leaderboards/roles/", "/leaderboards/guilds/",
      "/leaderboards/guilds/realm/doomhowl/", "/leaderboards/guilds/faction/horde/"]) expect(isBoardPath(path)).toBe(true);
    for (const path of ["/leaderboards/guild/quebec-gold/", "/leaderboards/raids.json", "/leaderboards/character/Kev-Doomhowl", "/me/", "/g/quebec-gold/"]) expect(isBoardPath(path)).toBe(false);
  });

  it("marks only a signed-in member's board pages; a signed-out visitor gets the very same page", async () => {
    const asked: string[] = [];
    const lookup = async (id: string) => { asked.push(id); return ["quebec-gold"]; };
    const answer = html(doc(guildTable(15, 12)));
    const route = withYourGuild(async () => answer, lookup);
    expect(await route(context("/leaderboards/dungeons/"), kit)).toBe(answer);
    expect(asked).toEqual([]);
    const mine = await route(context("/leaderboards/dungeons/", { signedIn: true }), kit);
    expect(asked).toEqual(["u1"]);
    expect(mine?.body).toContain('class="your-guild"');
    expect(mine?.body).toContain("Your guild: <a");
    expect(mine?.headers["cache-control"]).toBe("no-store");
    expect(answer.body).not.toContain("your-guild");
  });

  it("passes through other pages, other answers and a failed lookup", async () => {
    const page = html(doc(guildTable(15, 12)));
    const lookup = async () => ["quebec-gold"];
    expect(await withYourGuild(async () => page, lookup)(context("/leaderboards/guild/quebec-gold/", { signedIn: true }), kit)).toBe(page);
    const json = html(guildTable(15, 12), { headers: { "content-type": "application/json" } });
    expect(await withYourGuild(async () => json, lookup)(context("/leaderboards/", { signedIn: true }), kit)).toBe(json);
    const missing = html(doc(guildTable(15, 12)), { status: 404 });
    expect(await withYourGuild(async () => missing, lookup)(context("/leaderboards/", { signedIn: true }), kit)).toBe(missing);
    expect(await withYourGuild(async () => null, lookup)(context("/leaderboards/", { signedIn: true }), kit)).toBeNull();
    const failing = withYourGuild(async () => page, async () => { throw new Error("database down"); });
    expect(await failing(context("/leaderboards/", { signedIn: true }), kit)).toBe(page);
  });

  it("reads the member's own guilds (address and id), once a minute at most, and never keeps a failed read", async () => {
    let time = 0;
    const queries: unknown[] = [];
    let fail = false;
    const database = { member: { findMany: async (query: unknown) => {
      queries.push(query);
      if (fail) throw new Error("down");
      return [{ guildId: "g1", guild: { settings: { publicSlug: "quebec-gold" } } }, { guildId: "g2", guild: { settings: null } }];
    } } };
    const slugs = prismaYourGuildSlugs(database as never, { now: () => time });
    expect(await slugs("u1")).toEqual(["g1", "quebec-gold", "g2"]);
    expect(queries[0]).toMatchObject({ where: { discordUserId: "u1", isTest: false, status: { in: ["ACTIVE", "INACTIVE", "TRIAL"] } } });
    time = 30_000;
    await slugs("u1");
    expect(queries).toHaveLength(1);
    time = 61_000;
    fail = true;
    await expect(slugs("u1")).rejects.toThrow("down");
    fail = false;
    expect(await slugs("u1")).toEqual(["g1", "quebec-gold", "g2"]);
    expect(queries).toHaveLength(3);
  });
});
