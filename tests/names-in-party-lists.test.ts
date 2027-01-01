import { beforeEach, describe, expect, it } from "vitest";
import { clearLeaderboardCaches } from "../src/services/leaderboard-cache-hooks.js";
import { createLeaderboardPages, dungeonBoards, prismaLeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { normalizeLeaderRuns } from "../src/services/public-run-merge.js";
import { characterScores, publicRules, rateRun } from "../src/services/public-score.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// The three December runs that still cut "Nø Ðøubt" after the names were mended elsewhere (31 December 2026): one player under two spellings in one
// party ("Party (6)"), and the spelling that got its capital back ("Nø Ubt"). Through the real public store, as the site reads it.
const NOW = new Date("2026-11-10T20:00:00Z");
const P = (character: string, over: Record<string, unknown> = {}) => ({ character, realm: "", className: "Mage", role: "DPS", level: 16, minLevel: 16, presentSec: 1400, ...over });
const four = [P("Jordskii Gambino", { className: "Priest", role: "HEALER" }), P("Rojo Cl", { className: "Warrior", role: "TANK" }), P("Dabs Gg"), P("Pied Poule")];
const run = (id: string, sec: number, players: ReturnType<typeof P>[], at = NOW): LeaderRun => ({
  runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec: sec, endedAt: new Date(at.getTime() - 3_600_000), deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 2, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date(at.getTime() - 3_600_000 - sec * 1000), completedBy: "final boss", encounters: [] }, players } as unknown as LeaderRun);
const twice = run("twice", 1400, [P("Nø Ðøubt"), P("Nø øubt", { className: null, role: null, level: null, minLevel: null }), ...four]);
const capital = run("capital", 1500, [P("Nø Ubt"), ...four], new Date(NOW.getTime() - 86_400_000));
const runs = [twice, capital];
// As the live site stores it: no run holds the whole name, only its two cut spellings.
const both = run("both", 1450, [P("Nø ubt"), P("Nø øubt", { className: null, role: null, level: null, minLevel: null }), ...four], new Date(NOW.getTime() - 2 * 86_400_000));
let stored = runs;

const database = {
  publicProfileHidden: { findMany: async () => [] },
  character: { findMany: async () => [] },
  webCharacter: { findMany: async () => [] },
  deviceCharacter: { findMany: async () => [{ name: "Nø Ðøubt", displayName: null }, { name: "ÐPied Poule", displayName: null }] },
  guildRosterEntry: { findMany: async () => [{ name: "Nø øubt" }] },
  publicRun: {
    findMany: async (args: { where?: { players?: { some: { OR: { character: { equals?: string; startsWith?: string } }[] } } } }) => {
      const names = args.where?.players?.some.OR.map((n) => n.character);
      return stored.filter((r) => !names || r.players.some((p) => names.some((n) => n.equals?.toLowerCase() === p.character.toLowerCase() || (n.startsWith && p.character.toLowerCase().startsWith(n.startsWith.toLowerCase()))))).map(row);
    }, findFirst: async (args: { where: { id: string } }) => stored.filter((r) => r.runId === args.where.id).map(row)[0] ?? null
  },
  guildSettings: { findMany: async () => [] },
  publicRunPlayer: { findMany: async () => [] }
};
function row(r: LeaderRun) { return { ...r, id: r.runId, startedAt: r.evidence!.startedAt, evidenceVersion: 1, completedBy: "final boss", encounters: [], challenge: null, integrity: null, evidenceReceivedAt: null }; }
const store = () => prismaLeaderboardStore(database as never, () => true, { hideProfiles: true });
async function page(path: string): Promise<WebResponse> {
  const pages = createLeaderboardPages({ store: store(), personal: null, now: () => NOW });
  const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null,
    routes: [pages.route], now: () => NOW, fetch: fetch });
  const url = new URL(path, "https://guildedwow.com");
  return await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as WebResponse;
}

describe("names in a run's party", () => {
  beforeEach(() => { stored = runs; clearLeaderboardCaches(); });

  it("the run page lists and counts one player once, in both languages", async () => {
    for (const lang of ["en", "fr"]) {
      const body = String((await page(`/leaderboards/run/twice?lang=${lang}`)).body);
      expect(body).toContain("Nø Ðøubt");
      expect(body).not.toMatch(/>Nø (?:øubt|Ubt|ubt)</);
      expect(body).toContain('<span class="tag">(5)</span>');
      expect(body.match(/>Nø Ðøubt</g)).toHaveLength(1);
    }
  });

  it("the spelling that got its capital back shows whole on its run page and in the rankings", async () => {
    const body = String((await page("/leaderboards/run/capital")).body);
    expect(body).toContain("Nø Ðøubt");
    expect(body).not.toContain(">Nø Ubt<");
    expect(String((await page("/leaderboards/characters/?season=all")).body)).not.toContain(">Nø Ubt<");
  });

  it("the phone app's boards list the party once", async () => {
    const boards = dungeonBoards(await store().runs({ from: null, to: null }), publicRules(), "en");
    for (const fastest of boards.flatMap((board) => board.fastest)) expect(fastest.players.map((p) => p.name).filter((name) => name.startsWith("Nø"))).toEqual(["Nø Ðøubt"]);
    expect(boards[0]!.fastest[0]!.players).toHaveLength(5);
  });

  it("the whole name's own address shows the player's runs, and so does Follow", async () => {
    stored = [both, capital];
    for (const lang of ["en", "fr"]) {
      const whole = await page(`/leaderboards/character/${encodeURIComponent("Nø Ðøubt")}?lang=${lang}`), cut = await page(`/leaderboards/character/${encodeURIComponent("Nø Ubt")}?lang=${lang}`);
      for (const res of [whole, cut]) {
        expect(res.status).toBe(200);
        expect(String(res.body)).toContain("Nø Ðøubt</h1>");
        expect(String(res.body)).toContain("/leaderboards/run/capital");
        expect(String(res.body)).toContain("/leaderboards/run/both");
        expect(String(res.body)).not.toMatch(/No public run yet|Aucun essai public</);
      }
    }
    // A name nobody vouches for never opens somebody else's runs.
    expect(String((await page(`/leaderboards/character/${encodeURIComponent("ÐPied Poule")}`)).body)).not.toContain("/leaderboards/run/");
  });

  it("no score, rank or key moves", async () => {
    const before = normalizeLeaderRuns(runs), after = (await store().runs({ from: null, to: null })), rules = publicRules();
    const rows = (list: LeaderRun[]) => characterScores(list, rules).map((r) => [r.player.character, r.points]).sort();
    expect(rows(after)).toEqual(rows(before));
    for (const b of before) {
      const a = after.find((r) => r.runId === b.runId)!;
      expect(a.players.map((p) => p.character)).toEqual(b.players.map((p) => p.character));
      expect(rateRun(a, rules)).toEqual(rateRun(b, rules));
    }
  });
});
