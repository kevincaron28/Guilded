import { describe, expect, it } from "vitest";
import { createLeaderboardPages, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { characterKey, type GlobalDuel } from "../src/services/duel-global.js";
import { createPlayerProfiles, profileSummary, standingQueries, type PlayerProfile, type ProfileStore } from "../src/services/player-profiles.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// Website picks WP5 and WP11 (23 December 2026): the character page's rank and Top N% in every level range, the duel details and the
// "Best run" mark; the duel ladder's compare with both players' dungeon ranks; the player profile's summary; the follow button.

const SITE = "https://guildedwow.com";
const NOW = new Date("2026-11-20T20:00:00Z");
const player = (character: string, className: string, role: string, level = 16) => ({ character, realm: "Doomhowl", className, role, level });
const leaderRun = (id: string, durationSec: number, players: LeaderRun["players"], over: Partial<LeaderRun> = {}): LeaderRun => ({
  runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt: new Date(NOW.getTime() - durationSec * 1000 - 3_600_000), deaths: 1, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date(NOW.getTime() - durationSec * 2000 - 3_600_000), completedBy: "final boss", encounters: [] },
  players: players.map((p) => ({ ...p, minLevel: p.level, presentSec: durationSec })), ...over
});
const runs = [
  leaderRun("slow", 2400, [player("Kev", "Warrior", "TANK"), player("Amy", "Priest", "HEALER")]),
  leaderRun("fast", 1300, [player("Kev", "Warrior", "TANK"), player("Bob", "Mage", "DPS")], { confirmations: 2 }),
  leaderRun("amy", 1250, [player("Amy", "Priest", "HEALER"), player("Zed", "Rogue", "DPS")])
];
const kev = { key: characterKey("Kev", "Doomhowl"), name: "Kev", realm: "Doomhowl" }, amy = { key: characterKey("Amy", "Doomhowl"), name: "Amy", realm: "Doomhowl" };
const duel = (w: typeof kev, l: typeof kev, iso: string): GlobalDuel => ({ winnerKey: w.key, loserKey: l.key, winner: w.name, loser: l.name, winnerRealm: w.realm, loserRealm: l.realm, winnerClass: "Warrior", loserClass: "Priest",
  winnerLevel: 16, loserLevel: 16, winnerGuild: null, loserGuild: null, endedAt: new Date(iso), reason: "knockout", zone: null, durationSec: 30, reporters: [w.key, l.key], confirmed: true });
const duels = [duel(kev, amy, "2026-11-18T10:00:00Z"), duel(amy, kev, "2026-11-18T12:00:00Z"), duel(kev, amy, "2026-11-19T10:00:00Z")];

function setup() {
  const store: LeaderboardStore = {
    async run(id) { return runs.find((run) => run.runId === id) ?? null; },
    async runs(query) { return runs.filter((run) => (!query.from || run.endedAt >= query.from) && (!query.to || run.endedAt < query.to)); },
    async characterRuns(character) { return runs.filter((run) => run.players.some((p) => p.character.toLowerCase() === character.toLowerCase())); },
    async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; }, async guildStats() { return []; },
    globalDuelRows: async () => duels
  };
  const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
  const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW, fetch });
  const get = (target: string) => { const url = new URL(target, SITE); return app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as Promise<WebResponse>; };
  return { pages, get };
}

describe("richer character pages (WP5)", () => {
  it("shows the place and Top N% in every rated level range, the duel details and one Best run mark", async () => {
    const { get } = setup();
    const page = await get("/leaderboards/character/Kev-Doomhowl");
    expect(page.status).toBe(200);
    expect(page.body).toContain("Rank this season");
    expect(page.body).toMatch(/#\d+ <span class="muted">\/ \d+<\/span>/);
    expect(page.body).toMatch(/Top \d+%/);
    expect(page.body).toContain("Win rate 67%");
    expect(page.body).toContain("last duel 2026-11-19");
    expect(page.body.match(/class="best-run"/g)).toHaveLength(1);
    const fr = await get("/leaderboards/character/Kev-Doomhowl?lang=fr");
    expect(fr.body).toContain("Rang cette saison");
    expect(fr.body).toContain("Taux de victoire 67 %");
    expect(fr.body).toContain("Meilleur essai");
  });

  it("offers the ★ follow button, hidden until the site's own script runs, and allows only that script", async () => {
    const { get } = setup();
    const page = await get("/leaderboards/character/Kev-Doomhowl");
    expect(page.body).toContain('data-follow="1"');
    expect(page.body).toContain('<script src="/players/follow.js" defer></script>');
    expect(page.headers["content-security-policy"]).toContain("script-src 'self'");
    expect(page.headers["content-security-policy"]).toContain("default-src 'none'");
  });
});

describe("comparing two players (WP11)", () => {
  it("puts both players' dungeon ranks and duel numbers beside the head to head", async () => {
    const { get } = setup();
    const page = await get("/leaderboards/duels/?a=Kev&b=Amy");
    expect(page.status).toBe(200);
    expect(page.body).toContain('id="compare"');
    expect(page.body).toContain("Dungeon ranks and duels");
    expect(page.body).toContain("Levels 15–29");
    expect(page.body).toMatch(/[0-9]+ · 2–1/);
    expect((await get("/leaderboards/duels/")).body).not.toContain("Dungeon ranks and duels");
    expect((await get("/leaderboards/duels/?a=Kev&b=kev")).body).not.toContain("Dungeon ranks and duels");
  });

  it("answers the profile's standings: the best place in each range across names, and the best duel row", async () => {
    const { pages } = setup();
    const standing = await pages.standings([{ names: ["Kev"], realm: "Doomhowl" }, { names: ["Nobody"], realm: null }]);
    expect(standing.brackets.length).toBeGreaterThan(0);
    expect(standing.brackets[0]!.character).toBe("Kev");
    expect(standing.duel?.wins).toBe(2);
    expect(standing.duel?.losses).toBe(1);
    expect(await pages.standings([])).toEqual({ brackets: [], duel: null });
    // Another realm is another character.
    expect((await pages.standings([{ names: ["Kev"], realm: "Mirage" }])).brackets).toEqual([]);
  });
});

describe("the player profile summary (WP5)", () => {
  const profile: PlayerProfile = { id: "c111111111111111111111111", name: "Kev", public: true,
    characters: [{ name: "Kev", displayName: "Kev Galemorne", realm: "Doomhowl", source: "guild", isMain: true }], runs: [] };

  it("asks the leaderboards for each character by its short and full names", () => {
    expect(standingQueries(profile)).toEqual([{ names: ["Kev Galemorne", "Kev"], realm: "Doomhowl" }]);
  });

  it("leads with the best rank and Top N%, the duel rating and record, the runs and the characters", () => {
    const html = profileSummary({ t: (en) => en, lang: "en" }, profile, { brackets: [{ bracket: "15-29", rank: 3, of: 40, points: 812, character: "Kev Galemorne" }],
      duel: { rating: 1520, rank: 4, ranked: true, wins: 7, losses: 3, streak: 2, bestStreak: 5, lastAt: new Date("2026-12-21T00:00:00Z") } });
    expect(html).toContain(">Best rank</div><div class=\"v\">#3</div>");
    expect(html).toContain("Levels 15–29 · Top 8% · Kev Galemorne");
    expect(html).toContain(">1520<");
    expect(html).toContain("#4 · 7–3 · 70%");
    expect(html).toContain("Dungeon ranks this season");
    expect(html).toContain(">Characters</div><div class=\"v\">1</div>");
    const bare = profileSummary({ t: (_en, fr) => fr, lang: "fr" }, profile, null);
    expect(bare).not.toContain("Meilleur rang");
    expect(bare).toContain("aucun pour l&#39;instant");
  });

  it("shows the summary and the follow button on the public profile page, and still works when the leaderboards fail", async () => {
    const store: ProfileStore = { list: async () => [], get: async (id) => id === profile.id ? profile : null };
    const page = async (standings: Parameters<typeof createPlayerProfiles>[2]) => {
      const profiles = createPlayerProfiles(store, undefined, standings);
      const app = createWebApp({ auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, store: memoryWebStore().store, allows: () => true, postApplication: async () => null, routes: [profiles.route] });
      return app.respond({ method: "GET", path: `/players/${profile.id}`, query: new URLSearchParams(), headers: {} }) as Promise<WebResponse>;
    };
    const ok = await page(async () => ({ brackets: [{ bracket: "60", rank: 1, of: 9, points: 900 }], duel: null }));
    expect(ok.status).toBe(200);
    expect(ok.body).toContain('class="psum"');
    expect(ok.body).toContain("Level 60 · Top 12%");
    expect(ok.body).toContain('data-name="Kev Galemorne"');
    expect(ok.headers["content-security-policy"]).toContain("script-src 'self'");
    const failed = await page(async () => { throw new Error("leaderboards down"); });
    expect(failed.status).toBe(200);
    expect(failed.body).toContain('class="psum"');
    expect(failed.body).not.toContain("Best rank");
  });

  it("serves the follow script and puts the followed list on the Players page", async () => {
    const store: ProfileStore = { list: async () => [], get: async () => null };
    const profiles = createPlayerProfiles(store);
    const app = createWebApp({ auth: { clientId: "1", clientSecret: "x", siteUrl: SITE, sessionSecret: "s".repeat(40) }, store: memoryWebStore().store, allows: () => true, postApplication: async () => null, routes: [profiles.route] });
    const get = (path: string) => app.respond({ method: "GET", path, query: new URLSearchParams(), headers: {} }) as Promise<WebResponse>;
    const script = await get("/players/follow.js");
    expect(script.status).toBe(200);
    expect(script.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    const directory = await get("/players/");
    expect(directory.body).toContain('id="followed"');
    expect(directory.body).toContain("/players/follow.js");
  });
});
