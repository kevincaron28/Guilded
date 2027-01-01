import { describe, expect, it } from "vitest";
import { bgBoard, mapWinRate, pvpMapsHtml, pvpPageBody, pvpShowAllHtml, PVP_ALL_ROWS, PVP_FEW_GAMES, PVP_FIRST_ROWS, readPvpFilters, type PvpData, type PvpEnv, type PvpGame, type PvpWorldRow } from "../src/services/leaderboard-pvp.js";
import { markYourGuild } from "../src/services/board-extras.js";
import { generatedPageNoindex } from "../src/services/index-policy.js";
import { weekKeyOf } from "../src/services/world-pvp.js";

// Website pick WP12 (23 December 2026, from phone #1857): each battleground map's win rate with a bar, and "Show all" past the first rows.

const NOW = new Date("2026-12-23T20:00:00Z");
const week = weekKeyOf(NOW);
const person = (name: string, guildId = "g1") => ({ key: `${name.toLowerCase()}-doomhowl`, name, short: name, realm: "Doomhowl", className: "Rogue", level: 60, guildId });
const worldRow = (name: string, kills: number, guildId = "g1"): PvpWorldRow => ({ ...person(name, guildId), kills, deaths: 1, defends: 0, helped: 0 });
const game = (name: string, outcome: string, mapId: number, matchKey: string, over: Partial<PvpGame> = {}): PvpGame =>
  ({ ...person(name), mode: "casual", bracket: "60", mapId, outcome, endedAt: new Date(NOW.getTime() - 3_600_000), matchKey, ...over });
const base = { className: null, band: null, period: "week" as const, mode: null };
const empty = (): PvpData => ({ weekKey: week, week: [], total: [], games: [], calls: [] });

const table = (head: string[], rows: string[]) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
const env = (lang: "en" | "fr" = "en"): PvpEnv => ({
  t: (en, fr) => lang === "fr" ? fr : en, lang, edition: "forever", duelsOpen: false, table,
  person: (p) => `<a class="char">${p.name}</a>`,
  guild: (id) => `<a href="/leaderboards/guild/${id === "g1" ? "quebec-gold" : id}">${id === "g1" ? "Quebec Gold" : id}</a>`,
  guildName: (id) => id === "g1" ? "Quebec Gold" : id,
  classLabel: (n) => n, classSlug: (n) => (n ?? "").toLowerCase()
});

describe("WP12: battleground maps", () => {
  it("counts each match once per map, with wins, losses, draws and a win rate", () => {
    const d = { ...empty(), games: [
      game("Dara", "win", 489, "m1"), game("Corvin", "win", 489, "m1"), // one match reported by two members
      game("Dara", "loss", 489, "m2"), game("Dara", "draw", 489, "m3"), game("Dara", "win", 529, "m4")
    ] };
    const board = bgBoard(d, base);
    expect(board.games).toBe(4);
    expect(board.byMap).toEqual([{ mapId: 489, games: 3, wins: 1, losses: 1, draws: 1 }, { mapId: 529, games: 1, wins: 1, losses: 0, draws: 0 }]);
    expect(mapWinRate(board.byMap[0]!)).toBeCloseTo(1 / 3);
    expect(mapWinRate({ games: 0, wins: 0 })).toBe(0);
    expect(mapWinRate({ games: 2, wins: 5 })).toBe(1);
  });

  it("draws a bar per map with its win rate, in English and French", () => {
    const games = Array.from({ length: 12 }, (_, i) => game("Dara", i < 9 ? "win" : "loss", i < 8 ? 489 : 529, `m${i}`));
    const board = bgBoard({ ...empty(), games }, base);
    const html = pvpMapsHtml(env(), board, true);
    expect(html).toContain("By battleground");
    expect(html).toContain("Warsong Gulch");
    expect(html).toContain("Arathi Basin");
    expect(html).toContain('style="width:100%"'); // Warsong Gulch: 8 of 8
    expect(html).toContain('style="width:25%"'); // Arathi Basin: 1 of 4
    expect(html).toContain("Win rate");
    expect(html).not.toContain("still move a lot"); // 12 games: no "few games" note
    const fr = pvpMapsHtml(env("fr"), board, true);
    for (const text of ["Par champ de bataille", "Goulet des Chanteguerres", "Bassin d&#39;Arathi", "Taux", "Défaites"]) expect(fr).toContain(text);
  });

  it("reads well with zero or few battlegrounds", () => {
    expect(pvpMapsHtml(env(), bgBoard(empty(), base), false)).toBe("");
    // Games exist, but none for the filters chosen: a short line, not an empty table.
    const some = { ...empty(), games: [game("Dara", "win", 489, "m1")] };
    const none = pvpMapsHtml(env(), bgBoard(some, { ...base, mode: "rated" }), true);
    expect(none).toContain("No battleground recorded in the last 30 days");
    expect(none).not.toContain("<table");
    expect(pvpMapsHtml(env("fr"), bgBoard(some, { ...base, mode: "rated" }), true)).toContain("Aucun champ de bataille enregistré ces 30 derniers jours");
    // One game: the rate is shown, with a note that it still moves a lot.
    const one = pvpMapsHtml(env(), bgBoard(some, base), true);
    expect(PVP_FEW_GAMES).toBeGreaterThan(1);
    expect(one).toContain("Only 1 battleground recorded in the last 30 days");
    expect(one).toContain('style="width:100%"');
    expect(pvpMapsHtml(env("fr"), bgBoard(some, base), true)).toContain("Seulement 1 champ de bataille enregistré");
  });

  it("the whole PvP page without any battleground keeps the ladder's empty box and no map section", () => {
    const html = pvpPageBody(env(), { ...empty(), week: [worldRow("Dara", 3)] }, readPvpFilters(new URLSearchParams()), []);
    expect(html).toContain("No battleground yet");
    expect(html).not.toContain("By battleground");
    expect(html).not.toContain("Show all");
  });
});

describe("WP12: Show all past the first rows", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => worldRow(`Player${String(i + 1).padStart(4, "0")}`, 10_000 - i, i === n - 1 ? "g1" : "g2"));
  const rowsIn = (html: string, id: string) => {
    const at = html.indexOf(`id="${id}"`);
    const tableHtml = html.slice(at, html.indexOf("</table>", at));
    return (tableHtml.match(/<tr(?: class="[^"]*")?><td>/g) ?? []).length;
  };

  it("reads ?all=1 and nothing else", () => {
    expect(readPvpFilters(new URLSearchParams("all=1")).all).toBe(true);
    expect(readPvpFilters(new URLSearchParams("all=yes")).all).toBeUndefined();
    expect(readPvpFilters(new URLSearchParams("")).all).toBeUndefined();
    // A Show all page is a filtered variant: it stays out of Google like the others (#1816).
    expect(generatedPageNoindex("/leaderboards/pvp/", new URLSearchParams("all=1"))).toBe(true);
  });

  it("shows the first rows with a Show all link that keeps the filters, then every row", () => {
    const d = { ...empty(), week: many(PVP_FIRST_ROWS + 20) };
    const first = pvpPageBody(env(), d, readPvpFilters(new URLSearchParams("class=Rogue")), ["Rogue"]);
    expect(rowsIn(first, "world-pvp")).toBe(PVP_FIRST_ROWS);
    expect(first).toContain(`Showing the first ${PVP_FIRST_ROWS} of ${PVP_FIRST_ROWS + 20}.`);
    const href = /<p class="muted pvp-more">[^<]*<a href="([^"]+)">Show all<\/a>/.exec(first)?.[1] ?? "";
    expect(href).toContain("all=1");
    expect(href).toContain("class=Rogue");
    expect(href).toContain("#world-pvp");
    const all = pvpPageBody(env(), d, readPvpFilters(new URLSearchParams("class=Rogue&all=1")), ["Rogue"]);
    expect(rowsIn(all, "world-pvp")).toBe(PVP_FIRST_ROWS + 20);
    expect(all).toContain(`Show the first ${PVP_FIRST_ROWS}`);
    expect(all).not.toContain(">Show all<");
    const fr = pvpPageBody(env("fr"), d, readPvpFilters(new URLSearchParams()), []);
    expect(fr).toContain("Tout afficher");
  });

  it("adds nothing under a short ladder, and caps a very long one", () => {
    expect(pvpShowAllHtml((en) => en, PVP_FIRST_ROWS, false, "/a", "/b")).toBe("");
    expect(pvpShowAllHtml((en) => en, 3, true, "/a", "/b")).toBe("");
    expect(pvpShowAllHtml((en) => en, PVP_ALL_ROWS + 5, true, "/a", "/b")).toContain(`Showing the first ${PVP_ALL_ROWS} of ${PVP_ALL_ROWS + 5}.`);
    expect(pvpShowAllHtml((en) => en, 200, false, "/a?x=<b>", "/b")).toContain('href="/a?x=&lt;b&gt;"');
  });

  it("a Show all page still marks the member's guild and pins its place (WP8)", () => {
    const d = { ...empty(), week: many(PVP_FIRST_ROWS + 20) };
    const all = pvpPageBody(env(), d, readPvpFilters(new URLSearchParams("all=1")), []);
    const marked = markYourGuild(`<html><head></head><body>${all}</body></html>`, ["quebec-gold"], "en");
    expect(marked).toContain("your guild");
    expect(marked).toContain(`#${PVP_FIRST_ROWS + 20}</a>`);
    // On the first page the guild's row (the last) is not listed, so nothing is marked there.
    const first = pvpPageBody(env(), d, readPvpFilters(new URLSearchParams()), []);
    expect(markYourGuild(first, ["quebec-gold"], "en")).toBe(first);
  });

  it("a search keeps its place numbers and its Show all link carries the search", () => {
    const d = { ...empty(), week: many(PVP_FIRST_ROWS + 20) };
    const html = pvpPageBody(env(), d, readPvpFilters(new URLSearchParams("q=g2")), []);
    expect(rowsIn(html, "world-pvp")).toBe(PVP_FIRST_ROWS);
    const href = /<a href="([^"]+)">Show all<\/a>/.exec(html)?.[1] ?? "";
    expect(href).toContain("q=g2");
  });
});
