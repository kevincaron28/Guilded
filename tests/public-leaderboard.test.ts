import { describe, expect, it } from "vitest";
import { boardLimit, clearLeaderboardCaches, createLeaderboardPages, dungeonBoards, filterGuildOverview, GUILD_COUNT, guildDungeonSummary, guildOverview, pageNumbers, rankCharacters, rankGuilds, rankRuns, readGuildOverviewFilters, readLeaderFilters, type GuildStats, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { guildPageStats, guildSlugs, unrankedReason } from "../src/services/guild-public-stats.js";
import { characterKey } from "../companion/character-identity.mjs";
import { publicRules } from "../src/services/public-score.js";
import { exchangePersonalCode, isPersonalCode, issuePersonalCode, personalAccess, type PersonalStore } from "../src/services/personal-pairing.js";
import { createWebApp, type WebRequest, type WebResponse } from "../src/services/web-app.js";
import { guildBannerTheme } from "../src/services/guild-banner.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";
import type { OfficialWindow } from "../src/services/official-seasons.js";
import { snapshotRules } from "../src/services/public-score.js";
import { season2Proposal, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { BOSS_SCORING_V1 } from "../src/services/dungeon-boss-scoring.js";

const SITE = "https://guildedwow.com";
const NOW = new Date("2026-11-10T20:00:00Z");
const player = (character: string, className: string, role: string, level = 16) => ({ character, realm: "Doomhowl", className, role, level });
const leaderRun = (id: string, durationSec: number, players: LeaderRun["players"] = [player("Kev", "Warrior", "TANK"), player("Amy", "Priest", "HEALER")], over: Partial<LeaderRun> = {}): LeaderRun => ({
  runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt: new Date(NOW.getTime() - durationSec * 1000), deaths: 1, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date((over.endedAt?.getTime() ?? NOW.getTime() - durationSec * 1000) - durationSec * 1000), completedBy: "final boss", encounters: [] },
  players: players.map(p => ({ ...p, minLevel:p.level, presentSec:durationSec })), ...over
});

describe("leaderboard ranking", () => {
  const runs = [leaderRun("a", 1500), leaderRun("b", 1300, [player("Kev", "Warrior", "TANK"), player("Bob", "Mage", "DPS")], { confirmations: 2 }), leaderRun("c", 1400, [player("Amy", "Priest", "HEALER")])];

  it("keeps each character's best run, fastest first", () => {
    expect(rankCharacters(runs, { className: null, role: null, confirmed: false }).map((entry) => `${entry.player.character}:${entry.run.durationSec}`)).toEqual(["Kev:1300", "Bob:1300", "Amy:1400"]);
  });

  it("filters by class, role and party confirmation", () => {
    expect(rankCharacters(runs, { className: "Priest", role: null, confirmed: false }).map((entry) => entry.player.character)).toEqual(["Amy"]);
    expect(rankCharacters(runs, { className: null, role: "TANK", confirmed: false }).map((entry) => entry.player.character)).toEqual(["Kev"]);
    expect(rankCharacters(runs, { className: null, role: null, confirmed: true }).map((entry) => entry.player.character)).toEqual(["Kev", "Bob"]);
  });

  it("reads filters, defaulting to the current monthly season (beta before 4 November)", () => {
    expect(readLeaderFilters(new URLSearchParams("dungeon=389&bracket=60&class=prêtre&role=healer&realm=Doomhowl"), NOW)).toEqual({ instanceId: 389, season: "s1", week: false, bracket: "60", className: "Priest", role: "HEALER", realm: "Doomhowl", confirmed: false });
    expect(readLeaderFilters(new URLSearchParams("season=all&bracket=99&dungeon=x&period=week"), NOW)).toMatchObject({ instanceId: null, season: "all", week: true, bracket: null });
    expect(readLeaderFilters(new URLSearchParams("season=2026-Q4"), new Date("2026-10-20T00:00:00Z")).season).toBe("beta");
    expect(readLeaderFilters(new URLSearchParams("season=s2"), NOW).season).toBe("s1");
  });
});

function memoryPersonalStore() {
  const pairings = new Map<string, { accountId: string; expiresAt: Date; used: boolean }>();
  const credentials: { accountId: string; tokenHash: string; revoked: boolean }[] = [];
  const store: PersonalStore = {
    async savePairing(accountId, codeHash, expiresAt) { for (const [hash, row] of pairings) if (row.accountId === accountId) pairings.delete(hash); pairings.set(codeHash, { accountId, expiresAt, used: false }); },
    async consumePairing(codeHash, now) { const row = pairings.get(codeHash); if (!row || row.used || row.expiresAt <= now) return null; row.used = true; return row.accountId; },
    async replaceCredential(accountId, tokenHash) { credentials.push({ accountId, tokenHash, revoked: false }); },
    async credentialAccount(tokenHash) { const row = credentials.find((entry) => entry.tokenHash === tokenHash && !entry.revoked); return row ? { accountId: row.accountId, username: "kev" } : null; },
    async revokeCredentials(accountId) { for (const row of credentials) if (row.accountId === accountId) row.revoked = true; },
    async hasCredential(accountId) { return credentials.some((row) => row.accountId === accountId && !row.revoked); }
  };
  return { store, credentials };
}

describe("personal companion codes", () => {
  it("pairs once, retains other devices and can be revoked", async () => {
    const { store } = memoryPersonalStore();
    const { code } = await issuePersonalCode(store, "acc1", NOW);
    expect(isPersonalCode(code)).toBe(true);
    expect(isPersonalCode("A1B2C3D4E5F6")).toBe(false);
    const first = await exchangePersonalCode(store, code.toLowerCase(), NOW);
    expect(first?.companionCredential.length).toBeGreaterThanOrEqual(32);
    expect(await exchangePersonalCode(store, code, NOW)).toBeNull();
    expect(await personalAccess(store, first!.companionCredential)).toEqual({ accountId: "acc1", username: "kev" });
    const second = await exchangePersonalCode(store, (await issuePersonalCode(store, "acc1", NOW)).code, NOW);
    expect(await personalAccess(store, first!.companionCredential)).toEqual({ accountId: "acc1", username: "kev" });
    await store.revokeCredentials("acc1");
    expect(await personalAccess(store, second!.companionCredential)).toBeNull();
    const late = await issuePersonalCode(store, "acc1", NOW);
    expect(await exchangePersonalCode(store, late.code, new Date(NOW.getTime() + 16 * 60_000))).toBeNull();
  });
});

describe("guild rankings", () => {
  it("adds up each guild's best members per bracket and leaves pickup players out", () => {
    const qg = { id: "g1", name: "Quebec Gold" }, other = { id: "g2", name: "Vanguard" };
    const shared = leaderRun("s", 1200, [player("Kev", "Warrior", "TANK"), player("Zed", "Rogue", "DPS")]);
    const ranks = rankGuilds([
      { guild: qg, runs: [shared, leaderRun("q", 1500)], roster: ["Kev", "amy"] },
      { guild: other, runs: [shared], roster: ["zed"] },
      { guild: { id: "g3", name: "Empty" }, runs: [], roster: ["nobody"] }
    ]);
    expect(ranks.map((r) => `${r.guild.name}:${r.bracket}:${r.rated}`)).toEqual(["Quebec Gold:15-29:2", "Vanguard:15-29:1"]);
    expect(ranks[0]!.best.player.character).toBe("Kev");
    expect(ranks[0]!.points).toBeGreaterThan(ranks[0]!.best.points);
    expect(ranks[1]!.best.player.character).toBe("Zed");
  });

  it("counts only the best GUILD_COUNT members", () => {
    const names = ["A", "B", "C", "D", "E", "F", "G"];
    const runs = names.map((name, i) => leaderRun(name, 1200 + i * 60, [player(name, "Mage", "DPS")]));
    const [rank] = rankGuilds([{ guild: { id: "g", name: "Big" }, runs, roster: names }]);
    expect(rank!.rated).toBe(7);
    const single = names.map((name) => rankGuilds([{ guild: { id: name, name }, runs, roster: [name] }])[0]!.points).sort((a, b) => b - a);
    expect(rank!.points).toBe(single.slice(0, GUILD_COUNT).reduce((sum, p) => sum + p, 0));
  });
});

describe("guild leaderboard table", () => {
  const stats = (guildId: string, extra: Partial<GuildStats> = {}): GuildStats => ({ guildId, faction: null, realm: null, members: 0, linked: 0, levelled: 0, at60: 0, levelSum: 0, duels: 0, ...extra });
  it("lists every guild with its best bracket score, runs and the dungeon records its members hold", () => {
    const qg = { id: "g1", name: "Québec Gold" }, vg = { id: "g2", name: "Vanguard" }, empty = { id: "g3", name: "Empty" };
    const fast = leaderRun("fast", 1200, [player("Kev", "Warrior", "TANK")]);
    const slow = leaderRun("slow", 1500, [player("Zed", "Rogue", "DPS")]);
    const entries = [{ guild: qg, runs: [fast], roster: ["kev"] }, { guild: vg, runs: [slow], roster: ["zed"] }, { guild: empty, runs: [], roster: [] }];
    const rows = guildOverview(entries, rankGuilds(entries), [stats("g1", { faction: "ALLIANCE", realm: "Doomhowl", members: 10, at60: 2, levelled: 4, levelSum: 200 }), stats("g2", { faction: "HORDE", members: 30 })], [fast, slow]);
    expect(rows.map((r) => `${r.guild.id}:${r.points !== null}:${r.runs}:${r.records}`)).toEqual(["g1:true:1:1", "g2:true:1:0", "g3:false:0:0"]);
    const base = readGuildOverviewFilters(new URLSearchParams(""));
    expect(base).toEqual({ q: "", faction: null, realm: null, sort: "score", page: 1 });
    expect(filterGuildOverview(rows, base).map((r) => r.guild.id)).toEqual(["g1", "g2", "g3"]);
    expect(filterGuildOverview(rows, { ...base, sort: "members" }).map((r) => r.guild.id)).toEqual(["g2", "g1", "g3"]);
    expect(filterGuildOverview(rows, readGuildOverviewFilters(new URLSearchParams("q=quebec")))).toHaveLength(1);
    expect(filterGuildOverview(rows, readGuildOverviewFilters(new URLSearchParams("faction=horde"))).map((r) => r.guild.id)).toEqual(["g2"]);
    expect(filterGuildOverview(rows, readGuildOverviewFilters(new URLSearchParams("realm=doomhowl"))).map((r) => r.guild.id)).toEqual(["g1"]);
    expect(readGuildOverviewFilters(new URLSearchParams("sort=hack&page=-3&faction=elf"))).toMatchObject({ sort: "score", page: 1, faction: null });
  });
  it("numbers pages around the current one", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(5, 10)).toEqual([1, null, 3, 4, 5, 6, 7, null, 10]);
    expect(pageNumbers(1, 4)).toEqual([1, 2, 3, 4]);
  });
});

describe("leaderboard and personal pages", () => {
  function setup(extra: LeaderRun[] = [], withPrivate = false, calendar?: OfficialWindow[], at = NOW, more: Partial<LeaderboardStore> = {}) {
    const runs = [leaderRun("a", 1500), leaderRun("b", 1300, [player("Kev", "Warrior", "TANK"), player("<b>Bad</b>", "Mage", "DPS")], { confirmations: 2 })];
    const beta = leaderRun("old", 1000, [player("Kev", "Warrior", "TANK")], { endedAt: new Date("2026-10-30T00:00:00Z") });
    const all = [...runs, beta, ...extra];
    const store: LeaderboardStore = {
      async run(id) { return all.find(run => run.runId === id) ?? null; },
      async runs(query) { return all.filter((run) => (!query.from || run.endedAt >= query.from) && (!query.to || run.endedAt < query.to)); },
      async characterRuns(character) { return all.filter((run) => run.players.some((p) => p.character.toLowerCase() === character.toLowerCase())); },
      async guilds() { return [{ id: "g1", name: "Quebec Gold", slug: "quebec-gold", indexable: true }, ...(withPrivate ? [{ id: "g2", name: "Private Guild", slug: "private-guild", indexable: false }] : [])]; },
      async guildRuns(guildId) { return guildId === "g1" ? runs : []; },
      async guildRoster(guildId) { return guildId === "g1" ? ["kev", "amy"] : []; },
      async guildStats(ids) { return ids.map((guildId) => ({ guildId, faction: "ALLIANCE", realm: "Doomhowl", members: 12, linked: 9, levelled: 8, at60: 3, levelSum: 400, duels: 7 })); },
      async characterGrades(character) { return character.toLowerCase() === "kev" ? [{ role: "TANK", grade: 87.5, best: 96, dungeons: 3, runs: 4, compared: { class: 2, mixed: 0, role: 1 } }] : []; },
      async runGrades(run) { return new Map(run.runId === "b" ? [["kev", { grade: 91, compared: "class" as const }]] : []); },
      ...more
    };
    const personal = memoryPersonalStore();
    const pages = createLeaderboardPages({ store, personal: personal.store, now: () => at, ...(calendar ? { calendar: async () => calendar } : {}) });
    const memory = memoryWebStore();
    const app = createWebApp({
      store: memory.store, auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null,
      routes: [pages.route], meSections: [pages.meSection], now: () => NOW,
      fetch: (async (url: string) => String(url).endsWith("/token") ? Response.json({ access_token: "t" }) : Response.json({ id: "222222222222222222", username: "kev" })) as unknown as typeof fetch
    });
    const request = (method: string, target: string, headers: WebRequest["headers"] = {}, body?: string) => {
      const url = new URL(target, SITE);
      return app.respond({ method, path: url.pathname, query: url.searchParams, headers, ...(body !== undefined ? { body } : {}) }) as Promise<WebResponse>;
    };
    return { request, personal };
  }

  describe("realm and faction pages", () => {
    it("lists realms with their guild counts and links each realm and faction page", async () => {
      const { request } = setup();
      const index = await request("GET", "/leaderboards/guilds/realms/");
      expect(index.status).toBe(200);
      expect(index.body).toContain("/leaderboards/guilds/realm/doomhowl/");
      expect(index.body).toContain("/leaderboards/guilds/faction/alliance/");
      expect(index.body).toContain("/leaderboards/guilds/faction/unknown/");
    });
    it("ranks only the guilds of one realm, or one faction, under their own address", async () => {
      const { request } = setup();
      const realm = await request("GET", "/leaderboards/guilds/realm/doomhowl/");
      expect(realm.status).toBe(200);
      expect(realm.body).toContain("Guilds on Doomhowl");
      expect(realm.body).toContain("leaderboards/guild/quebec-gold");
      expect(realm.body).not.toContain("About these rankings");
      expect((await request("GET", "/leaderboards/guilds/realm/nowhere/")).status).toBe(404);
      const alliance = await request("GET", "/leaderboards/guilds/faction/alliance/");
      expect(alliance.status).toBe(200);
      expect(alliance.body).toContain("leaderboards/guild/quebec-gold");
      const horde = await request("GET", "/leaderboards/guilds/faction/horde/");
      expect(horde.status).toBe(200);
      expect(horde.body).toContain("No guild matches");
    });
    it("links a guild page's realm and faction tiles to those pages", async () => {
      const { request } = setup();
      const page = await request("GET", "/leaderboards/guild/quebec-gold/");
      expect(page.body).toContain("/leaderboards/guilds/realm/doomhowl/");
      expect(page.body).toContain("/leaderboards/guilds/faction/alliance/");
    });
  });

  describe("(10.0) role grades on character and run pages", () => {
    it("shows the character's grade per role and the party's grades on a graded run, nothing on an ungraded one", async () => {
      const { request } = setup();
      const character = (await request("GET", "/leaderboards/character/Kev-Doomhowl")).body;
      expect(character).toContain("Role grades");
      expect(character).toContain("color:#a335ee\">87.5<");
      expect(character).toContain("Tank: Own class in 2 of 3");
      expect(character).toContain("/leaderboards/roles/");
      expect((await request("GET", "/leaderboards/character/Kev-Doomhowl?lang=fr")).body).toContain("Notes par rôle");
      const graded = (await request("GET", "/leaderboards/run/b")).body;
      expect(graded).toContain("color:#a335ee\">91<");
      expect(graded).toContain("Own class: Kev");
      expect((await request("GET", "/leaderboards/run/b?lang=fr")).body).toContain("Sa classe : Kev");
      expect((await request("GET", "/leaderboards/run/a")).body).not.toContain(">Grade<");
    });
  });

  describe("sitemaps", () => {
    it("lists no generated page: player, run and guild board files answer 404 (AdSense low value content, 22 Dec 2026)", async () => {
      const { request } = setup([], true);
      const index = await request("GET", "/leaderboards/sitemap.xml");
      expect(index.status).toBe(200);
      expect(index.headers["content-type"]).toContain("xml");
      expect(index.body).toContain("<sitemapindex");
      for (const kind of ["players", "guilds", "runs"]) {
        expect(index.body).not.toContain(`sitemap-${kind}-`);
        expect((await request("GET", `/leaderboards/sitemap-${kind}-1.xml`)).status).toBe(404);
      }
    });
    it("marks single player and run pages noindex (AdSense low value content, 5 Dec 2026)", async () => {
      const { request } = setup([], true);
      const character = await request("GET", "/leaderboards/character/Kev-Doomhowl");
      expect(character.body).toContain('<meta name="robots" content="noindex">');
      const run = await request("GET", "/leaderboards/run/a");
      expect(run.body).toContain('<meta name="robots" content="noindex">');
    });
    it("marks guild boards without a published page and filtered boards noindex, and keeps the plain boards indexable (22 Dec 2026)", async () => {
      const { request } = setup([], true);
      const noindex = '<meta name="robots" content="noindex">';
      // One page per guild since 31 December 2026: what the officers of this guild published shows here, so search engines may list it.
      expect((await request("GET", "/leaderboards/guild/quebec-gold/")).body).not.toContain(noindex);
      expect((await request("GET", "/leaderboards/guild/quebec-gold/?period=week")).body).toContain(noindex);
      expect((await request("GET", "/leaderboards/guild/private-guild/")).body).toContain(noindex);
      expect((await request("GET", "/leaderboards/?season=all&bracket=15-29")).body).toContain(noindex);
      const plain = (await request("GET", "/leaderboards/")).body;
      expect(plain).not.toContain(noindex);
      expect(plain).toContain('rel="canonical"');
      expect((await request("GET", "/leaderboards/?lang=fr")).body).not.toContain(noindex);
    });
  });

  describe("Get your guild on this board (marketing plan step 10)", () => {
    it("shows the call to action under the title of a guild page, and after the score on a player's, in English and French", async () => {
      const { request } = setup();
      for (const path of ["/leaderboards/guild/quebec-gold/"]) {
        const en = (await request("GET", path)).body;
        const strip = en.indexOf('class="join-strip"');
        expect(strip).toBeGreaterThan(en.indexOf("<h1"));
        expect(strip).toBeLessThan(en.indexOf("<h2"));
        expect(en).toContain("Get your guild on this board");
        expect((await request("GET", `${path}?lang=fr`)).body).toContain("Mets ta guilde sur ce classement");
      }
      const kev = (await request("GET", "/leaderboards/character/Kev-Doomhowl")).body;
      expect(kev).not.toContain('class="join-strip"');
      expect(kev.indexOf("Want your own page like this one?")).toBeGreaterThan(kev.indexOf("Score history"));
    });
    it("explains the guild rankings in writing, in English and French", async () => {
      const { request } = setup();
      const en = (await request("GET", "/leaderboards/guilds/")).body;
      expect(en).toContain("The strongest guilds on WoW Forever");
      expect(en).toContain("About these rankings");
      const fr = (await request("GET", "/leaderboards/guilds/?lang=fr")).body;
      expect(fr).toContain("Les guildes les plus fortes de WoW Forever");
      expect(fr).toContain("propos de ce classement");
    });
    it("keeps a ?ref= source tag out of the canonical address", async () => {
      const { request } = setup();
      // Guild boards are noindex since 22 Dec 2026 (index-policy.ts), so the tag is checked on the guild list.
      const page = (await request("GET", "/leaderboards/guilds/?ref=curseforge")).body;
      const canonical = /<link rel="canonical" href="([^"]+)"/.exec(page)?.[1];
      expect(canonical).toBeTruthy();
      expect(canonical).not.toContain("ref=");
    });
  });

  describe("search metadata and armory links", () => {
    it("gives a player page its own title and description, armory links and guild link, but noindex and no canonical or JSON-LD", async () => {
      const { request } = setup();
      const page = await request("GET", "/leaderboards/character/Kev-Doomhowl");
      expect(page.status).toBe(200);
      expect(page.body).toMatch(/<title>Kev: Warrior tank, WoW Forever dungeon score \| Guilded<\/title>/);
      expect(page.body).toContain('<meta name="robots" content="noindex">');
      expect(page.body).not.toContain('rel="canonical"');
      expect(page.body).not.toContain("application/ld+json");
      expect(page.body).toContain('href="https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/guild/quebec-gold"');
      expect(page.body).toContain("/leaderboards/guild/quebec-gold");
      const fr = await request("GET", "/leaderboards/character/Kev-Doomhowl?lang=fr");
      expect(fr.body).toContain("score de donjon WoW Forever | Guilded</title>");
      expect(fr.body).toContain("https://worldofwarcraft.blizzard.com/fr-fr/forever/us/armory/guild/quebec-gold");
    });
    it("titles a run page and a guild page, and keeps a run and a guild that asked for it out of search", async () => {
      const { request } = setup([], true);
      const run = await request("GET", "/leaderboards/run/a");
      expect(run.body).toMatch(/<title>Ragefire Chasm: 25:00 clear, score \d+, WoW Forever dungeon run \| Guilded<\/title>/);
      expect(run.body).not.toContain("application/ld+json");
      expect(run.body).toContain('content="noindex"');
      const guild = await request("GET", "/leaderboards/guild/quebec-gold/");
      expect(guild.body).toContain("WoW Forever guild dungeon score and ranking | Guilded</title>");
      expect(guild.body).toContain("/armory/guild/quebec-gold");
      expect(guild.body).not.toContain('content="noindex"');
      expect((await request("GET", "/leaderboards/guild/private-guild/")).body).toContain('content="noindex"');
    });
  });

  describe("complete dungeon boards and the scoring page", () => {
    it("shows the fastest and first clear and role and class filters on a dungeon board", async () => {
      const { request } = setup();
      const page = await request("GET", "/leaderboards/dungeons/?dungeon=389&season=all");
      expect(page.body).toContain("Fastest clear");
      expect(page.body).toContain("First clear");
      expect(page.body).toContain('<option value="Warrior">');
      expect(page.body).toContain("role=TANK");
      expect((await request("GET", "/leaderboards/dungeons/?dungeon=389&season=all&class=Warrior")).body).toContain("Kev");
      expect((await request("GET", "/leaderboards/dungeons/?dungeon=389&season=all&lang=fr")).body).toContain("Première réussite");
    });
    it("explains the scoring from the season's own rules, in English and French", async () => {
      const { request } = setup();
      const en = await request("GET", "/leaderboards/scoring/");
      expect(en.status).toBe(200);
      for (const text of ["How dungeon scores work", "200 × target time", "never goes below 50 or above 400", "per level", "best 5 routes"]) expect(en.body).toContain(text);
      expect(en.body).toContain("How WoW Forever dungeon scores work: target time, best routes and guild score | Guilded</title>");
      const fr = await request("GET", "/leaderboards/scoring/?lang=fr");
      expect(fr.body).toContain("Comment les scores de donjon sont calculés");
      expect(fr.body).toContain("200 × temps cible");
    });
    const season2Start = new Date("2026-12-09T23:00:00Z");
    const stored = () => season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], season2Start, "current-v1", SCORING_V2, BOSS_SCORING_V1).rules;
    const scheduled = (): OfficialWindow[] => [
      { number: 1, name: "Season 1", start: new Date("2026-11-04T23:00:00Z"), end: season2Start },
      { number: 2, name: "Season 2", start: season2Start, end: null, rules: snapshotRules(stored(), NOW) }
    ];
    it("shows each dungeon's times for 200, 300 and 400 points in a season that has them, the uncertain ones marked", async () => {
      const start = new Date("2027-01-27T23:00:00Z"), third = season2Proposal(stored(), [], start, "current-v1", SCORING_V2).rules;
      const windows: OfficialWindow[] = [...scheduled().slice(0, 1), { ...scheduled()[1]!, end: start }, { number: 3, name: "Season 3", start, end: null, rules: snapshotRules(third, NOW) }];
      const { request } = setup([], false, windows, new Date("2027-01-28T12:00:00Z"));
      const page = (await request("GET", "/leaderboards/scoring/")).body;
      for (const text of ["<th class=\"num\">400</th>", "times for 200, 300 and 400 points", "* Provisional: fewer than 20 full clears", "1 group in 100"]) expect(page).toContain(text);
      expect(page).toMatch(/Scholomance<\/td><td>60<\/td><td class="num">[\d:]+<\/td><td class="num">[\d:]+<\/td><td class="num">[\d:]+\*<\/td>/);
      expect((await request("GET", "/leaderboards/scoring/?lang=fr")).body).toContain("* Provisoire : moins de 20 parcours complets");
      const second = (await setup([], false, scheduled(), new Date("2026-12-10T12:00:00Z")).request("GET", "/leaderboards/scoring/")).body;
      expect(second).not.toContain("Provisional: fewer");
      expect(second).not.toContain(">400</th>");
    });
    it("announces Season 2 before it is scheduled without stating its rules", async () => {
      const { request } = setup();
      for (const path of ["/leaderboards/", "/leaderboards/dungeons/", "/leaderboards/scoring/"]) expect((await request("GET", path)).body).toContain("Season 2 starts 9 December");
      expect((await request("GET", "/leaderboards/?lang=fr")).body).toContain("La saison 2 commence le 9 décembre");
      const page = (await request("GET", "/leaderboards/scoring/")).body;
      expect(page).toContain("appear here once the season is scheduled");
      expect(page).not.toContain("at least 3 players");
    });
    it("shows the scheduled Season 2's scoring model 2 rules and targets, then uses them once it starts", async () => {
      const before = (await setup([], false, scheduled()).request("GET", "/leaderboards/scoring/")).body;
      for (const text of ["Season 2, from 9 December", "at least 3 players", "2% shorter", "3 levels above a route and 2 levels below", "Season 2 target times", "Blackrock Depths", "per level, up to"]) expect(before).toContain(text);
      const fr = (await setup([], false, scheduled()).request("GET", "/leaderboards/scoring/?lang=fr")).body;
      expect(fr).toContain("au moins 3 joueurs");
      const after = (await setup([], false, scheduled(), new Date("2026-12-10T12:00:00Z")).request("GET", "/leaderboards/scoring/")).body;
      expect(after).toContain("at least 3 players");
      expect(after).toContain("2% shorter");
      expect(after).not.toContain("Season 2 starts");
      expect(after).not.toContain('id="season2"');
      expect(after).not.toContain("of the score per level");
    });
  });

  describe("the landing page", () => {
    const early = () => leaderRun("early", 1400, [player("Amy", "Priest", "HEALER")], { endedAt: new Date("2026-11-05T12:00:00Z") });
    it("shows podiums, latest runs, weekly climbers, records broken, tabs and search in English and French", async () => {
      const { request } = setup([early()]);
      const home = await request("GET", "/leaderboards/");
      expect(home.status).toBe(200);
      for (const text of ["WoW Forever leaderboards", "Top players", "Top guilds", "Latest runs", "Biggest climbers this week", "Records broken this week", 'class="podium"', 'role="search"', "/leaderboards/dungeons/", "/leaderboards/guilds/"]) expect(home.body).toContain(text);
      expect(home.body).not.toMatch(/Season 0|per pair|threshold/i);
      const fr = await request("GET", "/leaderboards/?lang=fr");
      for (const text of ["Classements WoW Forever", "Meilleurs joueurs", "Meilleures guildes", "Derniers essais", "Plus fortes hausses cette semaine", "Records battus cette semaine"]) expect(fr.body).toContain(text);
    });
    it("finds characters and guilds by name, ignores accents and escapes the query", async () => {
      const { request } = setup([early()]);
      expect((await request("GET", "/leaderboards/?q=kev")).body).toContain("/leaderboards/character/Kev-Doomhowl");
      expect((await request("GET", "/leaderboards/?q=quebec")).body).toContain("Quebec Gold");
      expect((await request("GET", "/leaderboards/?q=zzz&lang=fr")).body).toContain("Aucun résultat");
      const hostile = (await request("GET", "/leaderboards/?q=%3Cscript%3Ealert(1)%3C/script%3E")).body;
      expect(hostile).not.toContain("<script>alert(1)");
      expect(hostile).toContain("&lt;script&gt;alert(1)");
    });
    it("searches from two letters, finds characters of earlier seasons, best score first, and offers a level picker", async () => {
      const old = leaderRun("past", 1400, [player("Zorn", "Mage", "DPS")], { endedAt: new Date("2026-11-05T12:00:00Z") });
      const { request } = setup([old]);
      expect((await request("GET", "/leaderboards/?q=z")).body).toContain("Type at least 2 characters.");
      expect((await request("GET", "/leaderboards/?q=zo")).body).toContain("/leaderboards/character/Zorn-Doomhowl");
      const both = (await request("GET", "/leaderboards/?q=er&lang=fr")).body;
      expect(both).toContain("Résultats pour");
      const page = await request("GET", "/leaderboards/?bracket=30-44");
      expect(page.status).toBe(200);
      expect(page.body).toContain('id="hub-bracket"');
      expect(page.body).toMatch(/<form class="hub-picker"[^>]*>[\s\S]*<button class="button" type="submit">Show<\/button>/);
      expect(page.body).toContain('name="edition"');
      expect(page.body).not.toMatch(/onchange=|<noscript/);
      expect(page.body).toContain('<option value="30-44" selected>');
    });
    it("shows a guild without a link when it has no public slug", async () => {
      const store: LeaderboardStore = {
        async runs() { return [leaderRun("a", 1500)]; }, async characterRuns() { return []; },
        async guilds() { return [{ id: "internal-id-1", name: "Quebec Gold" }]; },
        async guildRuns() { return [leaderRun("a", 1500)]; }, async guildRoster() { return ["kev", "amy"]; }
      };
      const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      for (const path of ["/leaderboards/", "/leaderboards/?q=quebec", "/leaderboards/guilds/"]) {
        const body = (await get(path)).body;
        expect(body).toContain("Quebec Gold");
        expect(body).not.toContain("internal-id-1");
      }
    });
    it("serves an expired entry at once while it reloads, and warms the hub before anyone asks", async () => {
      let loads = 0, clock = NOW.getTime();
      const run = leaderRun("a", 1500, [player("Kev", "PALADIN", "TANK")]);
      const store: LeaderboardStore = {
        async runs() { loads += 1; return [run]; }, async characterRuns() { return []; },
        async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; }
      };
      const pages = createLeaderboardPages({ store, personal: null, now: () => new Date(clock) });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => new Date(clock) });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      await pages.warm();
      const afterWarm = loads;
      expect(afterWarm).toBeGreaterThan(0);
      const first = (await get("/leaderboards/")).body;
      expect(loads).toBe(afterWarm);
      expect(first).toContain("Paladin");
      expect(first).not.toContain("PALADIN");
      clock += 61_000;
      expect((await get("/leaderboards/")).status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(loads).toBeGreaterThan(afterWarm);
    });
    it("keeps hundreds of guilds ready: visits load nothing again, and a visitor during a warm-up does not wait for it", async () => {
      let clock = NOW.getTime(), guildLoads = 0, blocked: Promise<void> | null = null;
      const many = Array.from({ length: 700 }, (_, i) => ({ id: `g${i}`, name: `Guild ${i}`, publicSlug: `guild-${i}` }));
      const store: LeaderboardStore = {
        async runs() { await blocked; return [leaderRun("a", 1500)]; }, async characterRuns() { return []; }, async guilds() { await blocked; return many; },
        async guildRuns() { guildLoads += 1; await blocked; return [leaderRun("a", 1500)]; }, async guildRoster() { guildLoads += 1; await blocked; return ["kev"]; }
      };
      const pages = createLeaderboardPages({ store, personal: null, now: () => new Date(clock) });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => new Date(clock) });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      await pages.warm();
      expect(guildLoads).toBe(700 * 3);
      expect((await get("/leaderboards/")).body).toContain("Guild 1");
      clock += 61_000;
      await pages.warm();
      expect((await get("/leaderboards/guilds/")).status).toBe(200);
      expect(guildLoads).toBe(700 * 3);
      // Guild entries expired and the database stuck: both pages still answer from memory.
      clock += 6 * 60_000;
      let release = () => {};
      blocked = new Promise<void>((resolve) => { release = resolve; });
      const running = pages.warm();
      expect(pages.warm()).toBe(running);
      expect((await get("/leaderboards/")).status).toBe(200);
      expect((await get("/leaderboards/guilds/")).status).toBe(200);
      release();
      await running;
      expect(guildLoads).toBe(700 * 6);
    });
    it("keeps the old entry when a reload fails, and clear() makes a hidden guild disappear at once", async () => {
      let clock = NOW.getTime(), listed = true, failing = false;
      const store: LeaderboardStore = {
        async runs() { if (failing) throw new Error("database down"); return [leaderRun("a", 1500)]; }, async characterRuns() { return []; },
        async guilds() { return listed ? [{ id: "g1", name: "Quebec Gold", publicSlug: "quebec-gold" }] : []; },
        async guildRuns() { return [leaderRun("a", 1500)]; }, async guildRoster() { return ["kev"]; }
      };
      const pages = createLeaderboardPages({ store, personal: null, now: () => new Date(clock) });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => new Date(clock) });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      expect((await get("/leaderboards/guilds/")).body).toContain("leaderboards/guild/quebec-gold");
      const board = (await get("/leaderboards/guilds/")).body;
      expect(board).toContain("About these rankings");
      expect(board).toContain("The strongest guilds on WoW Forever");
      clock += 61_000; failing = true;
      const stale = await get("/leaderboards/");
      expect(stale.status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await get("/leaderboards/")).status).toBe(200);
      failing = false; listed = false;
      expect((await get("/leaderboards/guilds/")).body).toContain("leaderboards/guild/quebec-gold");
      clearLeaderboardCaches();
      expect((await get("/leaderboards/guilds/")).body).not.toContain("leaderboards/guild/quebec-gold");
    });
    it("keys the weekly panels by the week and keeps character-name entries out of the core cache", async () => {
      let clock = Date.parse("2026-11-10T14:00:00Z"), loads = 0;
      const store: LeaderboardStore = { async runs() { loads += 1; return [leaderRun("a", 1500)]; }, async characterRuns() { return []; }, async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; } };
      const pages = createLeaderboardPages({ store, personal: null, now: () => new Date(clock) });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => new Date(clock) });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      await get("/leaderboards/");
      const before = loads;
      for (let i = 0; i < 400; i++) await get(`/leaderboards/character/Name${i}-Doomhowl`);
      await get("/leaderboards/");
      expect(loads).toBeLessThanOrEqual(before + 1);
      clock = Date.parse("2026-11-10T16:00:00Z");
      expect((await get("/leaderboards/")).status).toBe(200);
    });
    it("never shows a guild that does not publish, or its members, on the hub or in search", async () => {
      const hidden = leaderRun("hid", 1100, [player("Ghosty", "Mage", "DPS")]);
      const store: LeaderboardStore = {
        async runs() { return [leaderRun("a", 1500)]; }, async characterRuns() { return []; },
        async guilds() { return [{ id: "g1", name: "Quebec Gold", slug: "quebec-gold" }]; },
        async guildRuns(id) { return id === "g1" ? [leaderRun("a", 1500)] : [hidden]; }, async guildRoster(id) { return id === "g1" ? ["kev"] : ["ghosty"]; }
      };
      const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
      const get = (path: string) => app.respond({ method: "GET", path, query: new URL(path, SITE).searchParams, headers: {} }) as Promise<WebResponse>;
      for (const path of ["/leaderboards/", "/leaderboards/?q=ghosty", "/leaderboards/?q=secret", "/leaderboards/guilds/"]) {
        const body = (await get(path)).body;
        expect(body).not.toContain("Ghosty");
        expect(body).not.toContain("Secret Guild");
      }
    });
    it("keeps every old address working: filters still show the dungeon board, which also has its own address", async () => {
      const { request } = setup();
      expect((await request("GET", "/leaderboards/?season=s1")).body).toContain("Dungeon leaderboards");
      expect((await request("GET", "/leaderboards/?dungeon=389")).body).toContain("Ragefire Chasm");
      const board = await request("GET", "/leaderboards/dungeons/");
      expect(board.status).toBe(200);
      expect(board.body).toContain("Dungeon leaderboards");
      expect(board.body).toContain('class="hub-tabs"');
      expect((await request("GET", "/leaderboards/characters/")).body).toContain('class="hub-tabs"');
      expect((await request("GET", "/leaderboards/guilds/")).body).toContain('class="hub-tabs"');
    });
    it("explains how to get on the board when there is nothing yet", async () => {
      const store: LeaderboardStore = { async runs() { return []; }, async characterRuns() { return []; }, async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; } };
      const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
      const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
      const page = await app.respond({ method: "GET", path: "/leaderboards/", query: new URLSearchParams(), headers: {} }) as WebResponse;
      expect(page.body).toContain("No ranked player yet");
      expect(page.body).toContain("/companion/");
    });
  });

  it("keeps a stored Retail keystone run readable, with no keystone board or rating (WoW Forever only)", async () => {
    const challenge = { mapId: 249, level: 10, affixIds: [3, 9], durationMs: 645123, timeLimitSec: 1980,
      onTime: true, practiceRun: false, eligibleForScore: true };
    const native = leaderRun("native-run", 600, [{ ...player("Native", "Warrior", "TANK"), presentSec: 600 }], {
      gameEdition: "retail", instanceId:1762, difficultyId: 8, challenge,
      evidence: { startedAt: new Date(NOW.getTime() - 1200000), completedBy: "challenge objectives", encounters: [] } });
    const { request } = setup([native]);
    const page = await request("GET", "/leaderboards/?edition=retail");
    expect(page.status).toBe(200);
    expect(page.body).not.toContain("Highest key finished in time");
    expect(page.body).not.toContain("Guilded Mythic+ rating");
    const character=await request("GET","/leaderboards/character/Native-Doomhowl?edition=retail");
    expect(character.body).not.toContain("Provisional Guilded Mythic+ rating");
    expect(rankCharacters([native], { className: null, role: null, confirmed: false })).toEqual([]);
    const detail = await request("GET", "/leaderboards/run/native-run?edition=retail");
    expect(detail.status).toBe(200);
    expect(detail.body).toContain("Official timer");
    expect(detail.body).toContain("+10");
  });

  // The website homepage's "This week on Guilded" strip reads this; it never carries player names.
  it("serves the weekly summary for the website homepage without player names", async () => {
    const { request } = setup();
    const summary = await request("GET", "/leaderboards/summary.json?lang=en");
    expect(summary.status).toBe(200);
    expect(summary.headers["content-type"]).toContain("application/json");
    const data = JSON.parse(summary.body) as { guilds: number; ratedRunsThisWeek: number; topRuns: { dungeon: string; score: number }[] };
    expect(data.guilds).toBe(1);
    expect(data.ratedRunsThisWeek).toBeGreaterThan(0);
    expect(data.topRuns.length).toBeLessThanOrEqual(3);
    expect(data.topRuns.map((run) => run.score)).toContain(185);
    expect(summary.body).not.toMatch(/Kev|Amy|Bad/);
    const board = await request("GET", "/leaderboards/dungeons/?lang=fr");
    expect(board.body).toContain('<a href="/forever/leaderboards/scoring/?lang=fr">Comment les scores sont calculés →</a>');
  });

  // The homepage "Recent activity" carousel (beta): newest public runs and raid kills, each with its own card picture.
  it("serves the recent activity feed and a card picture only for what is in the feed", async () => {
    const kill = { guildId: "g1", guildName: "Quebec Gold", instanceId: 409, instanceName: "Molten Core", encounterId: 663, bossName: "Lucifron", killedAt: new Date(NOW.getTime() - 3_600_000), durationSec: 95, reporters: 3 };
    const old = { ...kill, encounterId: 664, bossName: "Magmadar", killedAt: new Date(NOW.getTime() - 90 * 86_400_000) };
    const { request } = setup([], false, undefined, NOW, { async recentRaidKills() { return [kill, old]; } });
    const feed = await request("GET", "/leaderboards/recent.json?lang=en");
    expect(feed.status).toBe(200);
    expect(feed.headers["content-type"]).toContain("application/json");
    const data = JSON.parse(feed.body) as { beta: boolean; refreshSeconds: number; items: { kind: string; ref: string; title: string; url: string; card: string }[] };
    expect(data.beta).toBe(true);
    expect(data.refreshSeconds).toBeGreaterThan(0);
    expect(data.items.map((item) => item.kind)).toEqual(expect.arrayContaining(["dungeon", "raid"]));
    expect(data.items.some((item) => item.title.includes("Magmadar"))).toBe(false);
    const raid = data.items.find((item) => item.kind === "raid")!;
    expect(raid.title).toBe("Quebec Gold killed Lucifron");
    expect(raid.card).toMatch(/\/leaderboards\/recent\/raid\/[a-f0-9]{16}\.png/);
    for (const item of data.items) { expect(item.card.startsWith("/")).toBe(true); expect(item.url.startsWith("/")).toBe(true); }
    // The site's address /forever/leaderboards/... reaches the bot as /leaderboards/...?edition=forever (worker/index.mjs).
    expect(raid.card.startsWith("/forever/leaderboards/recent/raid/")).toBe(true);
    const picture = await request("GET", `${new URL(raid.card, SITE).pathname.replace(/^\/forever/, "")}?edition=forever`);
    expect(picture.status).toBe(200);
    expect(picture.headers["content-type"]).toBe("image/png");
    expect((await request("GET", "/leaderboards/recent/raid/0123456789abcdef.png")).status).toBe(404);
    expect((await request("GET", "/leaderboards/recent/duel/not-a-ref.png"))?.status).not.toBe(200);
    const french = JSON.parse((await request("GET", "/leaderboards/recent.json?lang=fr")).body) as { items: { title: string }[] };
    expect(french.items.map((item) => item.title)).toContain("Quebec Gold a vaincu Lucifron");
  }, 20_000); // draws a real card: under 2 s as a rule, past 5 s once on a busy GitHub machine

  // The phone app's boards: public display names and scores only, same ratings as the site.
  it("serves the phone boards as JSON with the public ratings", async () => {
    const { request } = setup();
    const boards = await request("GET", "/leaderboards/boards.json?lang=en");
    expect(boards.status).toBe(200);
    expect(boards.headers["content-type"]).toContain("application/json");
    const data = JSON.parse(boards.body) as { season: string; brackets: { key: string; characters: { rank: number; points: number }[]; guilds: { rank: number; id: string }[] }[] };
    expect(typeof data.season).toBe("string");
    expect(data.brackets.length).toBeGreaterThan(0);
    for (const bracket of data.brackets) {
      for (const character of bracket.characters as unknown as { roles: Record<string, number | null> }[]) expect(Object.keys(character.roles).sort()).toEqual(["DPS", "HEALER", "TANK"]);
      expect(bracket.characters.length).toBeLessThanOrEqual(10);
      expect(bracket.characters.map((c) => c.rank)).toEqual(bracket.characters.map((_, i) => i + 1));
    }
    expect((await request("POST", "/leaderboards/boards.json")).status).not.toBe(200);
  });

  // Phone app 0.6.0 "my character": ?player= adds one character's ranks and newest runs; nothing changes without it.
  it("adds one character's ranks and recent runs to the phone boards with ?player=", async () => {
    const { request } = setup();
    const plain = JSON.parse((await request("GET", "/leaderboards/boards.json?lang=en")).body) as { player?: unknown; brackets: { key: string; characters: { name: string; points: number }[] }[] };
    expect(plain.player).toBeUndefined();
    const bracket = plain.brackets.find((b) => b.characters.length > 0)!;
    const top = bracket.characters[0]!;
    const mine = JSON.parse((await request("GET", `/leaderboards/boards.json?lang=en&player=${encodeURIComponent(top.name.toUpperCase())}`)).body) as {
      player: { brackets: { key: string; rank: number; points: number; of: number }[]; runs: { dungeon: string; endedAt: string; durationSec: number }[] } };
    expect(mine.player.brackets).toContainEqual(expect.objectContaining({ key: bracket.key, rank: 1, points: top.points }));
    for (const row of mine.player.brackets) expect(row.of).toBeGreaterThanOrEqual(row.rank);
    expect(mine.player.runs.length).toBeGreaterThan(0);
    expect(mine.player.runs.length).toBeLessThanOrEqual(10);
    const dates = mine.player.runs.map((run) => run.endedAt);
    expect(dates).toEqual([...dates].sort().reverse());
    const nobody = JSON.parse((await request("GET", "/leaderboards/boards.json?player=Nobody%20Here")).body) as { player: { brackets: unknown[]; runs: unknown[] } };
    expect(nobody.player).toEqual({ brackets: [], runs: [] });
  });

  // The five leaderboard upgrades on the phone (Kevin, 31 December 2026): new answers, asked for by name, in the website's own words.
  it("gives the phone the runs a score adds up and the easiest next points only with ?detail=1", async () => {
    const { request } = setup();
    type Detail = { player: { brackets: { key: string; points: number; counted?: { runId: string; dungeon: string; points: number; durationSec: number }[] }[]; next?: string | null; bests?: { dungeon: string; points: number | null; durationSec: number }[] } };
    const ask = async (extra: string) => JSON.parse((await request("GET", `/leaderboards/boards.json?lang=en&player=Kev${extra}`)).body) as Detail;
    const plain = await ask("");
    expect("next" in plain.player).toBe(false);
    for (const row of plain.player.brackets) expect(row.counted).toBeUndefined();
    const detailed = await ask("&detail=1");
    expect(detailed.player.brackets.length).toBeGreaterThan(0);
    for (const row of detailed.player.brackets) {
      expect(row.counted!.reduce((sum, run) => sum + run.points, 0)).toBe(row.points);
      expect(row.counted!.map((run) => run.points)).toEqual(row.counted!.map((run) => run.points).sort((a, b) => b - a));
    }
    const page = (await request("GET", "/leaderboards/character/Kev?lang=en")).body;
    expect(detailed.player.next).toBeTruthy();
    expect(page).toContain(detailed.player.next!);
    expect(JSON.parse((await request("GET", "/leaderboards/boards.json?player=Nobody%20Here&detail=1")).body).player).toEqual({ brackets: [], runs: [], next: null, bests: [] });
    // The best run of every dungeon of the season, one row each, not only of the ten newest runs.
    expect("bests" in plain.player).toBe(false);
    const bests = detailed.player.bests!;
    expect(new Set(bests.map((row) => row.dungeon)).size).toBe(bests.length);
    const counted = detailed.player.brackets.flatMap((row) => row.counted!);
    for (const row of bests) expect(row).toHaveProperty("runId");
    for (const run of counted) expect(bests.find((row) => row.dungeon === run.dungeon)?.points ?? 0).toBeGreaterThanOrEqual(run.points);
  });

  it("gives the phone one dungeon's runs, each one once, with its score in words", async () => {
    const { request } = setup();
    const runs = JSON.parse((await request("GET", "/leaderboards/dungeon-runs.json?lang=en&dungeon=389")).body) as { instanceId: number; total: number; wings: unknown[];
      runs: { runId: string; rank: number | null; points: number | null; pace: string | null; targetSec: number | null; durationSec: number; players: { name: string }[] }[] };
    expect(runs.instanceId).toBe(389);
    expect(runs.runs.length).toBeGreaterThan(0);
    expect(new Set(runs.runs.map((run) => run.runId)).size).toBe(runs.runs.length);
    const scored = runs.runs.filter((run) => run.points !== null);
    expect(scored.map((run) => run.rank)).toEqual(scored.map((_, i) => i + 1));
    for (const run of scored) { expect(run.pace).toMatch(/target/i); expect(run.targetSec).toBeGreaterThan(0); expect(run.players.length).toBeGreaterThan(0); }
    const first = (await request("GET", `/leaderboards/run/${scored[0]!.runId}?lang=en`)).body;
    expect(first).toContain(scored[0]!.pace!);
    const list = JSON.parse((await request("GET", "/leaderboards/dungeon-runs.json?lang=en")).body) as { brackets: { key: string }[]; dungeons: { instanceId: number; name: string; bracket: string | null; runs: number; record: { durationSec: number; players: string[] } | null }[] };
    const chasm = list.dungeons.find((row) => row.instanceId === 389)!;
    expect(chasm).toMatchObject({ name: "Ragefire Chasm", runs: runs.total });
    expect(list.brackets.map((b) => b.key)).toContain(chasm.bracket);
    expect(chasm.record!.durationSec).toBe(Math.min(...runs.runs.map((run) => run.durationSec)));
    expect((await request("POST", "/leaderboards/dungeon-runs.json?dungeon=389")).status).not.toBe(200);
  });

  it("gives the phone the scoring page's formula, example and targets in both languages", async () => {
    const { request } = setup();
    for (const lang of ["en", "fr"] as const) {
      const page = (await request("GET", `/leaderboards/scoring/?lang=${lang}`)).body;
      const answer = JSON.parse((await request("GET", `/leaderboards/scoring.json?lang=${lang}`)).body) as { formula: string; scale: unknown; steps: { label: string; points: number }[]; example: { points: number; pace: string } | null; best: string[]; targets: { bracket: string; dungeons: { name: string; targetSec: number }[] }[] };
      expect(answer.scale).toEqual({ min: 50, target: 200, max: 400 });
      expect(page).toContain(answer.formula);
      for (const step of answer.steps) expect(page).toContain(`<span>${step.label}</span><b>${step.points}</b>`);
      expect(answer.best.length).toBeGreaterThan(0);
      expect(answer.targets.length).toBeGreaterThan(0);
      for (const group of answer.targets) { expect(page).toContain(group.bracket); expect(group.dungeons.every((d) => d.targetSec > 0)).toBe(true); }
    }
  });

  it("reads the phone board length between 10 and 50", () => {
    expect(boardLimit(null)).toBe(10);
    expect(boardLimit("abc")).toBe(10);
    expect(boardLimit("5")).toBe(10);
    expect(boardLimit("30")).toBe(30);
    expect(boardLimit("500")).toBe(50);
  });

  // Page review 18 (phone): longer boards with ?limit=, each dungeon's fastest runs with ?dungeons=1; nothing changes without them.
  it("adds longer lists and each dungeon's fastest runs to the phone boards only when asked", async () => {
    const { request } = setup();
    const plain = JSON.parse((await request("GET", "/leaderboards/boards.json?lang=en")).body) as { dungeons?: unknown; brackets: { characters: unknown[] }[] };
    expect(plain.dungeons).toBeUndefined();
    const longer = JSON.parse((await request("GET", "/leaderboards/boards.json?lang=en&limit=50&dungeons=1")).body) as {
      brackets: { characters: { rank: number }[] }[]; dungeons: { instanceId: number; name: string; runs: number; bestSec: number | null; fastest: { runId: string; durationSec: number; players: { name: string }[] }[] }[] };
    for (const [i, bracket] of longer.brackets.entries()) {
      expect(bracket.characters.length).toBeGreaterThanOrEqual(plain.brackets[i]!.characters.length);
      expect(bracket.characters.length).toBeLessThanOrEqual(50);
    }
    expect(longer.dungeons.length).toBeGreaterThan(0);
    for (const dungeon of longer.dungeons) {
      expect(dungeon.fastest.length).toBeLessThanOrEqual(5);
      const times = dungeon.fastest.map((run) => run.durationSec);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      if (dungeon.fastest.length) expect(dungeon.bestSec).toBe(times[0]);
      for (const run of dungeon.fastest) expect(run.players.length).toBeGreaterThan(0);
    }
  });

  // 0.4.0 season selector: the JSON lists the seasons it can serve and ?season= picks one (an unknown id means the current one).
  it("lists the seasons the phone boards can show and accepts ?season=", async () => {
    const { request } = setup();
    const first = JSON.parse((await request("GET", "/leaderboards/boards.json?lang=en")).body) as { season: string; seasonId: string; seasons: { id: string; label: string }[] };
    expect(first.seasons.length).toBeGreaterThan(0);
    expect(first.seasons.map((s) => s.id)).toContain(first.seasonId);
    expect(first.seasons.find((s) => s.id === first.seasonId)?.label).toBe(first.season);
    for (const id of first.seasons.map((s) => s.id)) {
      const picked = JSON.parse((await request("GET", `/leaderboards/boards.json?season=${encodeURIComponent(id)}`)).body) as { seasonId: string };
      expect(picked.seasonId).toBe(id);
    }
    const unknown = JSON.parse((await request("GET", "/leaderboards/boards.json?season=nope")).body) as { seasonId: string };
    expect(unknown.seasonId).toBe(first.seasonId);
  });

  // Kevin, 1 January 2027: the French leaderboards say "tu" (ROADMAP WS8). My Guilded and the guides keep "vous".
  it("speaks to a French reader with tu on every leaderboard page", async () => {
    const { request } = setup();
    for (const path of ["/leaderboards/", "/leaderboards/dungeons/", "/leaderboards/dungeons/?period=week", "/leaderboards/dungeons/?dungeon=389", "/leaderboards/dungeons/?class=Druid", "/leaderboards/characters/", "/leaderboards/characters/?class=Druid",
      "/leaderboards/guilds/", "/leaderboards/guild/quebec-gold", "/leaderboards/character/Kev-Doomhowl", "/leaderboards/character/Nobody", "/leaderboards/run/a", "/leaderboards/scoring/", "/leaderboards/?q=zz", "/leaderboards/?q=z"]) {
      const { body } = await request("GET", `${path}${path.includes("?") ? "&" : "?"}lang=fr`);
      const text = String(body).replace(/<(style|script)[\s\S]*?<\/\1>/g, " ").replace(/<header[\s\S]*?<\/header>/, " ").replace(/<footer[\s\S]*$/, " ").replace(/<[^>]+>/g, " ");
      expect(text.match(/.{0,40}\b(?:vous|votre|vos|installez|terminez|ouvrez|cherchez)\b.{0,40}/gi) ?? [], path).toEqual([]);
    }
  });

  it("lists dungeons, ranks a dungeon and shows a character page", async () => {
    const { request } = setup();
    const home = await request("GET", "/leaderboards/dungeons/");
    expect(home.status).toBe(200);
    expect(home.body).toContain("Ragefire Chasm");
    expect(home.body).toContain("21:40");
    const dungeon = await request("GET", "/leaderboards/?dungeon=389&lang=fr");
    expect(dungeon.body).toContain("Classements des donjons");
    // Each run once, best score first, with its party; a row opens the run.
    expect(dungeon.body.match(/class="run-link"/g)).toHaveLength(2);
    expect(dungeon.body.indexOf("/leaderboards/run/b?")).toBeLessThan(dungeon.body.indexOf("/leaderboards/run/a?"));
    expect(dungeon.body).toContain(">Kev</a>");
    expect(dungeon.body).not.toContain("<b>Bad</b>");
    expect(dungeon.body).not.toContain("Confirmé par le groupe");
    const priests = await request("GET", "/leaderboards/?dungeon=389&class=Priest");
    expect(priests.body).toMatch(/class="char c-priest"[^>]*>(?:<[^>]+>)*Amy</);
    expect(priests.body.match(/<tr class="rk[^"]*"><td>/g)).toHaveLength(1);
    const kev = await request("GET", "/leaderboards/character/Kev-Doomhowl");
    expect(kev.status).toBe(200);
    expect(kev.body).toContain("Best run per dungeon");
    // The page opens on the score: before the gear, the role scores and everything else, and the total is written once on the page itself.
    expect(kev.body.indexOf('class="pscore"')).toBeGreaterThan(kev.body.indexOf("<h1"));
    expect(kev.body.indexOf('class="pscore"')).toBeLessThan(kev.body.indexOf("<h2"));
    expect(kev.body).not.toContain(">Overall</div>");
    expect(kev.body).toContain(">Healer");
    const board = await request("GET", "/leaderboards/characters/?lang=fr");
    expect(board.body).toContain(">Tous les rôles</a>");
    expect(board.body).toContain("role=TANK");
    expect((await request("GET", "/leaderboards/character/Nobody")).status).toBe(404);
  });

  it("names dungeons in English on every page, not the first uploader's client language", async () => {
    const deadmines = (id: string, name: string, sec: number, over: Partial<LeaderRun> = {}) => leaderRun(id, sec, [player("Kev", "Warrior", "TANK", 20), player("Amy", "Priest", "HEALER", 20)], { instanceId: 36, dungeonName: name, ...over });
    const scarlet = leaderRun("s", 1500, [player("Kev", "Warrior", "TANK", 28)], { instanceId: 189, dungeonName: "Monastère écarlate",
      evidence: { startedAt: new Date(NOW.getTime() - 3_000_000), completedBy: "final boss", encounters: [{ name: "Herod", success: true, at: 1 }] } as never });
    const { request } = setup([deadmines("d1", "Mortemines", 2000), deadmines("d2", "The Deadmines", 2100), scarlet]);
    const en = await request("GET", "/leaderboards/dungeons/?lang=en&bracket=all");
    const records = en.body.slice(en.body.indexOf("Dungeon records"));
    expect(records).toContain(">The Deadmines</a>");
    expect(records).not.toContain("Mortemines");
    // An unscored run holds no record, but its dungeon can still be picked in the filters, under its English name.
    expect(en.body).toContain(">Scarlet Monastery");
    expect(records).not.toContain("Monastère");
    const fr = await request("GET", "/leaderboards/dungeons/?lang=fr&bracket=all");
    const frRecords = fr.body.slice(fr.body.indexOf("Records des donjons"));
    expect(frRecords).toContain(">The Deadmines</a>");
    expect(frRecords).not.toContain("Mortemines");
    expect(fr.body).toContain(">Scarlet Monastery");
    const run = await request("GET", "/leaderboards/run/d1");
    if (run.status === 200) expect(run.body).toContain("The Deadmines");
  });

  it("gives every page with a ranking list the styles the list needs", async () => {
    const { request } = setup();
    for (const path of ["/leaderboards/", "/leaderboards/dungeons/", "/leaderboards/dungeons/?dungeon=389", "/leaderboards/characters/", "/leaderboards/guilds/", "/leaderboards/guild/quebec-gold", "/leaderboards/character/Kev-Doomhowl", "/leaderboards/run/b", "/leaderboards/scoring/"]) {
      const { body } = await request("GET", path);
      if (body.includes('<table class="rank-list">')) expect(body, path).toContain("table.rank-list{");
    }
    expect((await request("GET", "/leaderboards/character/Kev-Doomhowl")).body).toContain('<table class="rank-list">');
  });

  it("lists each run of a dungeon once, best score first, the unscored last without a place (upgrade 4, 31 December 2026)", async () => {
    const deadmines = (id: string, sec: number) => leaderRun(id, sec, [player("Kev", "Warrior", "TANK", 20), player("Amy", "Priest", "HEALER", 20)], { instanceId: 36, dungeonName: "The Deadmines" });
    const runs = [deadmines("d1", 2000), deadmines("d2", 1900), deadmines("d3", 2300), leaderRun("d4", 1000, [player("Kev", "Warrior", "TANK", 60)], { instanceId: 36, dungeonName: "The Deadmines" })];
    expect(rankRuns(runs, { ...publicRules(), evidencePolicy: "current-v1" }).map((row) => [row.run.runId, row.rank])).toEqual([["d2", 1], ["d1", 2], ["d3", 3]]);
    expect(rankRuns(runs, publicRules()).map((row) => [row.run.runId, row.rank])).toEqual([["d2", 1], ["d1", 2], ["d3", 3], ["d4", null]]);
    const { request } = setup(runs);
    const { body } = await request("GET", "/leaderboards/dungeons/?dungeon=36&lang=en");
    expect(body.match(/class="run-link"/g)).toHaveLength(3);
    expect(body).toContain("The Deadmines</h1>");
    expect(body).toMatch(/target \d+:\d\d/);
    // The records list names who holds each record and opens the dungeon.
    const records = (await request("GET", "/leaderboards/dungeons/?lang=en")).body;
    expect(records).toContain('<td class="num v">31:40</td>');
    expect(records).toContain("dungeon=36");
  });

  it("shows scores, top runs this week, class colours, confirmation badges and history", async () => {
    const { request } = setup();
    const home = await request("GET", "/leaderboards/dungeons/");
    expect(home.body).toContain("Top runs this week");
    expect(home.body).toContain("Selected period");
    expect(home.body).toContain('name="edition" value="forever"');
    expect(home.body).not.toContain('<select id="edition"');
    expect(home.body).toContain("Guilded · Season 1</p>");
    // The first thing under the pickers is the list of records; what explains the page comes after the rankings.
    expect(home.body.indexOf("Dungeon records")).toBeLessThan(home.body.indexOf("Top runs this week"));
    expect(home.body.indexOf("Top guilds")).toBeLessThan(home.body.indexOf("Selected period"));
    // Ragefire Chasm: target 20:00 (provisional plan); 21:40 scores round(200 x 1200 / 1300) = 185.
    expect(home.body).toContain('<td class="num v score">185</td>');
    expect(home.body).toContain('class="char c-warrior"');
    expect(home.body).not.toMatch(/Confirmed by party|1 upload|older check|evidence/i);
    expect(home.body).not.toContain("<script");
    const beta = await request("GET", "/leaderboards/?season=beta&lang=fr");
    expect(beta.body).toContain("Bêta (avant la saison 1)");
    expect(beta.body).toContain('<td class="num v score">240</td>');
    const realm = await request("GET", "/leaderboards/?realm=Elsewhere");
    expect(realm.body).not.toContain('class="char c-warrior"');
    expect(realm.body).toContain("No rated standard dungeon run this week yet.");
    expect(realm.body).not.toContain("Top runs this week");
    const kev = await request("GET", "/leaderboards/character/Kev-Doomhowl");
    expect(kev.body).toContain("Score history");
    expect(kev.body).toContain("Beta (before Season 1)");
    expect(kev.body).toContain('class="meter"');
    // A pasted link previews the season score and the logo (Discord reads Open Graph tags).
    expect(kev.body).toMatch(/<meta property="og:description" content="Kev, Warrior tank: dungeon score \d+ \([^"]+\), best clear [^"]+\. WoW Forever leaderboards on Guilded\.">/);
    expect(kev.body).toContain('<meta property="og:image" content="https://guildedwow.com/forever/leaderboards/character/Kev-Doomhowl/card.png">');
    expect(home.body).toContain('<meta property="og:title" content="');
    expect(home.body).toContain("Top guilds");
    expect(home.body).toContain('aria-label="Levels: Levels 15–29"');
    expect(home.body.match(/<h2>Top characters · Levels 15–29/g)).toHaveLength(1);
    expect(home.body).not.toMatch(/<h2>Top characters · Levels 30–44/);
    expect(home.body).toContain('class="class-name c-warrior">Warrior</span>');
    expect(home.body).not.toContain("<th>Class</th>");
    expect(home.body).not.toContain(">WARRIOR<");
    for (const row of home.body.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) expect(row).not.toContain("WoW Forever");
    expect(home.body).toContain('<table class="rank-list">');
    expect(home.body).toContain('rel="canonical" href="https://guildedwow.com/forever/leaderboards/dungeons/"');
    expect(home.body).toContain('hreflang="fr" href="https://guildedwow.com/fr/forever/leaderboards/dungeons/"');
    expect(home.body).toContain(">This week</a>");
    expect(home.body).toContain("position:sticky");
    expect(home.body).toContain("overflow-x:visible");
    expect(home.body).toContain('href="/forever/leaderboards/guilds/?');
    const guilds = await request("GET", "/leaderboards/guilds/?lang=fr");
    expect(guilds.status).toBe(200);
    expect(guilds.body).toContain("Classement des guildes");
    expect(guilds.body).toMatch(/<td><span class="medal m1" aria-label="#1">1<\/span><\/td><td(?: class="wrap")?><a href="\/forever\/leaderboards\/guild\/quebec-gold\?lang=fr">Quebec Gold<\/a>/);
    // One page per guild (31 Dec 2026): the guild's name is the only link to it.
    expect(guilds.body).not.toContain('href="/g/');
    const season = await request("GET", "/leaderboards/guild/quebec-gold/");
    expect(season.body).toContain("#1 / 1");
    expect(season.body).not.toContain('href="/g/');
    expect(season.body).not.toContain("<b>Bad</b>");
    const guild = await request("GET", "/leaderboards/guild/quebec-gold?period=week");
    expect(guild.status).toBe(200);
    expect(guild.body).toContain("Quebec Gold");
    expect(guild.body).toContain(">Kev<");
    expect(guild.body).toContain(`/images/web/banner-${guildBannerTheme("g1")}-1600.webp`);
    expect((await request("GET", "/leaderboards/guild/nope")).status).toBe(404);
  });

  it("gives a guild a readable address, redirects the old id and tags its members on player rows", async () => {
    const { request } = setup();
    const old = await request("GET", "/leaderboards/guild/g1?lang=fr");
    expect(old.status).toBe(302);
    expect(old.headers["location"]).toContain("/leaderboards/guild/quebec-gold");
    const page = await request("GET", "/leaderboards/guild/quebec-gold?lang=fr");
    expect(page.body).toContain("Joueurs classés");
    expect(page.body).toContain("Meilleur joueur par rôle");
    expect(page.body).toContain("Ragefire Chasm");
    expect(page.body).toContain(">Record<");
    const rows = await request("GET", "/leaderboards/characters/?bracket=15-29");
    expect(rows.body).toContain('<span class="guild-tag"><a href="/forever/leaderboards/guild/quebec-gold');
    expect(rows.body).not.toContain("guild/g1");
  });

  it("searches the character ranking by name, keeping each place (website pick WP3)", async () => {
    const { request } = setup();
    const found = await request("GET", "/leaderboards/characters/?lang=en&q=AMY");
    expect(found.status).toBe(200);
    expect(found.body).toContain('name="q"');
    expect(found.body).toContain("for “AMY”");
    expect(found.body).toContain('class="char c-priest"');
    expect(found.body).not.toContain('class="char c-warrior"');
    expect(found.body).toContain("Clear search");
    const none = await request("GET", "/leaderboards/characters/?lang=en&q=zzzz");
    expect(none.body).toContain("Nothing matches");
    const fr = await request("GET", "/leaderboards/characters/?lang=fr&q=amy");
    expect(fr.body).toContain("Effacer la recherche");
  });

  it("serves guild JSON with the rank, dungeons and no ids", async () => {
    const { request } = setup();
    const one = JSON.parse((await request("GET", "/leaderboards/guild/quebec-gold.json")).body) as { name: string; rankedPlayers: number; ranks: { rank: number; of: number }[]; dungeons: { instanceId: number; clears: number }[]; unranked: string | null };
    expect(one.name).toBe("Quebec Gold");
    expect(one.rankedPlayers).toBe(2);
    expect(one.ranks[0]).toMatchObject({ rank: 1, of: 1 });
    expect(one.dungeons).toEqual([expect.objectContaining({ instanceId: 389, clears: 2 })]);
    expect(one.unranked).toBeNull();
    const all = JSON.parse((await request("GET", "/leaderboards/guilds.json")).body) as { guilds: { slug: string; path: string }[] };
    expect(all.guilds[0]).toMatchObject({ slug: "quebec-gold", path: "/leaderboards/guild/quebec-gold" });
    expect((await request("GET", "/leaderboards/guild/nope.json")).status).toBe(404);
  });

  it("shows the guild table, character rankings with medals and a run page with its party", async () => {
    const { request } = setup();
    const guilds = await request("GET", "/leaderboards/guilds/?lang=en");
    expect(guilds.body.indexOf('<table class="rank-list">')).toBeLessThan(guilds.body.indexOf("About these rankings"));
    expect(guilds.body).toContain('class="fac-alliance"');
    expect((await request("GET", "/leaderboards/guilds/?lang=en&sort=members")).body).toContain('<td class="num v score">12</td>');
    expect(guilds.body).toContain("Gear score is not shown");
    expect(guilds.body).toContain('name="faction"');
    expect((await request("GET", "/leaderboards/guilds/?q=nothing")).body).toContain("No guild matches these filters.");
    const ranking = await request("GET", "/leaderboards/characters/?lang=en");
    expect(ranking.status).toBe(200);
    expect(ranking.body).toContain("Character rankings");
    expect(ranking.body).toContain('class="medal m1"');
    expect(ranking.body).toContain('href="/forever/leaderboards/run/');
    expect(ranking.body).not.toContain("<b>Bad</b>");
    expect((await request("GET", "/leaderboards/characters/?class=Priest")).body).not.toContain('class="char c-warrior"');
    const run = await request("GET", "/leaderboards/run/b?lang=en");
    expect(run.status).toBe(200);
    expect(run.body).toContain("Party");
    expect(run.body).toContain('class="run-card"');
    expect(run.body).toContain('class="tiles"');
    expect(run.body).not.toContain("<b>Bad</b>");
  });

  it("summarises a guild's top characters, recent runs and records for its page", async () => {
    const runs = [leaderRun("a", 1500), leaderRun("b", 1300, [player("Kev", "Warrior", "TANK"), player("Pug", "Mage", "DPS")])];
    const store: LeaderboardStore = { async runs() { return runs; }, async characterRuns() { return []; }, async guilds() { return []; },
      async guildRuns() { return runs; }, async guildRoster() { return ["kev"]; } };
    const summary = await guildDungeonSummary(store, "g1", undefined, NOW);
    expect(summary.top.map((row) => row.name)).toEqual(["Kev"]);
    expect(summary.recent).toHaveLength(2);
    expect(summary.records).toHaveLength(1);
    expect(summary.records[0]!.time).toBe("21:40");
  });

  // Stratholme (329) and Scarlet Monastery (189) are one map each with several wings. Season 2 rates them.
  const WINTER = new Date("2026-12-20T20:00:00Z"), SEASON_2 = new Date("2026-12-09T23:00:00Z");
  const winterSeasons = (): OfficialWindow[] => [
    { number: 1, name: "Season 1", start: new Date("2026-11-04T23:00:00Z"), end: SEASON_2 },
    { number: 2, name: "Season 2", start: SEASON_2, end: null, rules: snapshotRules(season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], SEASON_2, "current-v1", SCORING_V2, BOSS_SCORING_V1).rules, WINTER) }
  ];
  const kills = (key: string, at: number) => ROUTE_BOSSES.find((d) => d.key === key)!.bosses.filter((b) => !b.optional).map((b) => ({ id: b.ids[0], name: b.name, success: true, at }));
  const wing = (id: string, sec: number, routeKey: string, level: number): LeaderRun => {
    const endedAt = new Date(WINTER.getTime() - 3_600_000);
    return leaderRun(id, sec, [player("Kev", "Warrior", "TANK", level), player("Amy", "Priest", "HEALER", level), player("Bob", "Mage", "DPS", level)], { instanceId: Number(routeKey.split(":")[0]), routeKey, dungeonName: "Whatever the client says", bracket: "60", endedAt,
      evidence: { startedAt: new Date(endedAt.getTime() - sec * 1000), completedBy: "final boss", encounters: kills(routeKey, Math.floor(endedAt.getTime() / 1000) - 5) } });
  };
  const wingRuns = () => [wing("s1", 2400, "329:service", 60), wing("s2", 2700, "329:main", 60), wing("s3", 2500, "329:service", 60), wing("m1", 1300, "189:library", 33)];
  const WING_NAMES = ["Scarlet Monastery: Library", "Stratholme: Main Gate", "Stratholme: Service Gate"];

  it("keeps a record for every wing of a dungeon on the guild's page, not one for the map", async () => {
    const runs = wingRuns();
    const store: LeaderboardStore = { async runs() { return runs; }, async characterRuns() { return []; }, async guilds() { return []; }, async guildRuns() { return runs; }, async guildRoster() { return ["kev"]; } };
    const { records } = await guildDungeonSummary(store, "g1", winterSeasons(), WINTER);
    expect(records.map((row) => `${row.dungeon} ${row.path.split("/").pop()}`)).toEqual(["Scarlet Monastery: Library m1", "Stratholme: Main Gate s2", "Stratholme: Service Gate s1"]);
  });

  it("lists every wing in the website's dungeon records, and keeps the phone's list one per dungeon", async () => {
    const { request } = setup(wingRuns(), false, winterSeasons(), WINTER);
    const { body } = await request("GET", "/leaderboards/dungeons/?lang=en&bracket=all");
    const records = body.slice(body.indexOf("Dungeon records</h2>"));
    for (const name of WING_NAMES) expect(records.split(`>${name}</a>`)).toHaveLength(2);
    const select = /<select id="dungeon"[\s\S]*?<\/select>/.exec(body)![0];
    expect(select.match(/value="329"/g)).toHaveLength(1);
    expect(dungeonBoards(wingRuns(), publicRules(), "en").map((d) => d.instanceId)).toEqual([189, 329]);
  });

  it("gives a signed-in player a one-time companion code", async () => {
    const { request, personal } = setup();
    const login = await request("GET", "/auth/login");
    const state = new URL(String(login.headers["location"])).searchParams.get("state");
    const callback = await request("GET", `/auth/callback?code=c&state=${state}`, { cookie: String((login.headers["set-cookie"] as string[])[0]).split(";")[0] });
    const cookie = (callback.headers["set-cookie"] as string[]).find((c) => c.startsWith("__Host-guilded_session="))!.split(";")[0]!;
    const me = await request("GET", "/me/", { cookie });
    expect(me.body).toContain("Get a companion code");
    const csrf = /action="\/me\/pair"><input type="hidden" name="csrf" value="([^"]+)"/.exec(me.body)![1]!;
    const form = { cookie, origin: SITE, "content-type": "application/x-www-form-urlencoded" };
    expect((await request("POST", "/me/pair", { ...form, origin: "https://evil.example" }, `csrf=${csrf}`)).status).toBe(403);
    const page = await request("POST", "/me/pair", form, `csrf=${encodeURIComponent(csrf)}`);
    const code = /<p class="code">(P[0-9A-F]{11})<\/p>/.exec(page.body)![1]!;
    expect(await exchangePersonalCode(personal.store, code, NOW)).not.toBeNull();
    expect((await request("GET", "/me/", { cookie })).body).toContain("A companion is connected");
    expect((await request("POST", "/me/pair/revoke", form, `csrf=${encodeURIComponent(csrf)}`)).status).toBe(303);
    expect(personal.credentials.every((row) => row.revoked)).toBe(true);
  });
});

describe("guild page stats", () => {
  const french = (id: string, sec: number, name: string) => leaderRun(id, sec, [player("Kev", "Warrior", "TANK"), player("Amy", "Priest", "HEALER")], { instanceId: 48, dungeonName: name });
  it("groups dungeons by instance id, never by name, and flags records", () => {
    const runs = [french("a", 1500, "Profondeurs de Brassenoire"), french("b", 1400, "Blackfathom Deeps"), french("c", 1600, "Profondeurs de Brassenoire")];
    const stats = guildPageStats(runs, ["kev-doomhowl", "amy-doomhowl"].map((n) => characterKey(n.split("-")[0]!, "Doomhowl", "forever")), publicRules(), runs);
    expect(stats.dungeons).toHaveLength(1);
    expect(stats.dungeons[0]).toMatchObject({ instanceId: 48, runs: 3, bestSec: 1400, bestRunId: "b", name: "Blackfathom Deeps", record: true });
    expect(stats.runs).toBe(3);
  });
  it("names the reason a guild has no rank", () => {
    const empty = guildPageStats([], [], publicRules(), []);
    expect(unrankedReason([], empty)).toBe("no-runs");
    const runs = [french("a", 1500, "X")];
    const strangers = guildPageStats(runs, [], publicRules(), runs);
    expect(unrankedReason(runs, strangers)).toBe("no-member-in-runs");
  });
  it("gives guilds with the same name distinct stable slugs", () => {
    const slugs = guildSlugs([{ id: "b", name: "⚜Quebec Gold⚜" }, { id: "a", name: "Quebec Gold" }, { id: "c", name: "Équipe d'été" }]);
    expect([...slugs.entries()]).toEqual(expect.arrayContaining([["a", "quebec-gold"], ["b", "quebec-gold-2"], ["c", "equipe-d-ete"]]));
  });
});
