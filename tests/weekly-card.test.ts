import { describe, expect, it } from "vitest";
import { weekIsEmpty, weeklyReportCard } from "../src/services/weekly-card.js";
import { drawWeeklyRecap } from "../src/services/card-weekly-recap.js";
import { assertCardRules } from "../src/services/card-kit.js";
import { isGuildRun } from "../src/services/weekly-report.js";
import { weeklyRecapExtras, EMPTY_EXTRAS } from "../src/services/weekly-recap-data.js";
import sharp from "sharp";
import { wowWeeklyStillWanted } from "../src/services/discord-jobs.js";
import { weeklyCardExtra } from "../src/commands/stats.js";
import { weeklyReportEmbeds } from "../src/commands/stats.js";
import { duelSummaryCard } from "../src/services/duel-card.js";
import { emptyNameBook } from "../src/services/character-display.js";
import { cardAltText } from "../src/services/card-alt.js";
import { scoreCardPng } from "../src/services/score-card.js";
import type { WeeklyReport } from "../src/services/weekly-report.js";

const stats = (raids: number, bossKills: number) => ({ since: new Date(), raids, averageRaiders: 18, bossKills, lootCount: 3, gpSpent: 90, epAwarded: 40, newMembers: 2, applications: 1, topAttendance: [], topLoot: [] });
const report = { weekStart: new Date("2026-12-08T15:00:00Z"), weekEnd: new Date("2026-12-15T15:00:00Z"), guild: stats(3, 9), previous: stats(2, 9), cores: [{ name: "Core A", raids: 2, attendancePct: 88, bossKills: 6, loot: 2, gp: 60, perfect: [] }],
  dungeons: { runs: 12, completed: 10, fastest: [], firsts: ["A (Deadmines)"], records: ["B (RFC)", "C (WC)"], topPoints: [], marathon: { name: "Aldric", runs: 4 } },
  raiderOfWeek: { name: "Brenna", ep: 30, raids: 3 }, dungeonHero: { name: "Cedric", points: 120 } } as unknown as WeeklyReport;

describe("weekly report card (one card, 23 Dec 2026)", () => {
  it("puts the week's figures, with the change against last week, and the panels on one card", async () => {
    const card = weeklyReportCard(report, "en");
    expect(card.weeklyRecap?.tiles.map(tile => `${tile.value} ${tile.label} ${tile.note ?? ""}`.trim())).toEqual(["3 raids +1 vs last week", "10 dungeon clears", "+2 new members"]);
    expect(card.weeklyRecap?.tiles[0]!.trend).toBe("up");
    expect(card.weeklyRecap?.panels.map(panel => panel.key)).toEqual(["players", "cores", "guild"]);
    // The marathon runner who is not in the top points gets a row of his own; the raider of the week comes first.
    expect(card.weeklyRecap?.panels[0]!.rows.map(row => row.sub)).toEqual(["Raider of the week", "Dungeon marathon"]);
    expect(card.weeklyRecap?.raid).toBeUndefined();
    expect(card.badges).toBeUndefined();
    expect(card.footer).toBe("Reported by members' addons · no points");
    expect(card.backdrop).toEqual({ kind: "board", key: "weekly", fallbackKey: "activity" });
    expect(cardAltText(card)).toContain("The guild's week");
    const png = await scoreCardPng(card);
    expect(png?.subarray(1, 4).toString()).toBe("PNG");
    expect((await sharp(png!).metadata()).width).toBe(1200);
  });

  it("speaks French, never shows a zero and leaves empty parts out", () => {
    const quiet = { ...report, raiderOfWeek: null, dungeonHero: null, cores: [], guild: { ...report.guild, raids: 0, newMembers: 0, applications: 0 }, dungeons: { ...report.dungeons, marathon: null, records: [], firsts: [] } } as unknown as WeeklyReport;
    const card = weeklyReportCard(quiet, "fr");
    expect(card.title).toBe("La semaine de la guilde");
    expect(card.weeklyRecap?.tiles.map(tile => tile.label)).toEqual(["donjons terminés"]);
    expect(card.weeklyRecap?.panels).toEqual([]);
    expect(JSON.stringify(card.weeklyRecap)).not.toMatch(/"value":"0"|"right":"0/);
    expect(card.footer).toBe("Rapporté par les addons des membres · aucun point");
  });

  it("shows one row per player: points, runs, and hero and marathon together", () => {
    const week = { ...report, raiderOfWeek: null, dungeons: { ...report.dungeons, marathon: { name: "Détergents", runs: 21 }, topPoints: [{ name: "Détergents", points: 500, runs: 21 }, { name: "Deifo (Vaneesia)", points: 500, runs: 14 }] } } as unknown as WeeklyReport;
    const rows = weeklyReportCard(week, "fr").weeklyRecap!.panels[0]!.rows;
    expect(rows.map(row => row.name)).toEqual(["Détergents", "Deifo"]);
    expect(rows[0]!.sub).toBe("21 donjons · héros et marathon");
    expect(rows[1]!.sub).toBe("Vaneesia · 14 donjons");
  });

  it("draws the raid progress from the members' addons, the next raid, PvP, level 60s, records and the guild log", async () => {
    const full = { ...report, guild: { ...report.guild, raids: 0 }, cores: [], worldPvp: { kills: 49, defends: 3, helped: 5, deaths: 46 },
      dungeons: { ...report.dungeons, previousCompleted: 12, fastest: [{ dungeon: "City of Dalaran", durationSec: 1415, players: ["Adozen", "Largeboulas", "George", "Frothy", "Drezlak"] }] },
      extras: { ...EMPTY_EXTRAS, raids: [{ instanceId: 3052, name: "Barrow Deeps", size: 10, total: 8, killed: 1, kills: [{ boss: "Chillhowl", first: true, durationSec: 252 }], tries: [{ boss: "Elder Tangleclaw", wipes: 7, bestPct: 0.18 }], artBoss: "Chillhowl" }],
        nextRaid: { title: "Barrow Deeps", at: new Date("2026-12-27T01:00:00Z"), signed: 8, seats: 10 }, newSixties: [{ name: "Frothy", className: "Rogue" }],
        joined: ["Mira", "Torvak", "Elyss", "Bram"], promoted: [{ name: "Kop", rank: "Membre" }], pvp: { duels: 31, topDueler: { name: "Kop", wins: 9 }, bgPlayed: 8, bgWon: 5 },
        records: [{ kind: "clear" as const, dungeonName: "Blackmaw Hold", valueSec: 282, previousSec: 313 }] } } as unknown as WeeklyReport;
    const card = weeklyReportCard(full, "fr", "America/Toronto");
    const v = card.weeklyRecap!;
    expect(v.tiles.map(tile => tile.value)).toEqual(["1/8", "10", "1", "49"]);
    expect(v.tiles[0]!.note).toBe("+1 boss vs semaine passée");
    expect(v.tiles[1]).toMatchObject({ trend: "down", note: "−2 vs semaine passée" });
    expect(v.raid).toMatchObject({ name: "Barrow Deeps", size: "10 joueurs", killed: 1, total: 8, bossArt: "boss-chillhowl" });
    expect(v.raid!.lines.map(line => `${line.name}: ${line.text}`)).toEqual([
      "Chillhowl: vaincu · 4:12 · 1re fois pour la guilde !", "Elder Tangleclaw: 7 essais · meilleur essai à 18 % de vie", "Prochain raid: 26 déc. 2026, 20 h 00 · 8/10 inscrits"]);
    expect(v.panels.map(panel => panel.key)).toEqual(["players", "dungeons", "records", "pvp", "levels", "guild"]);
    expect(v.panels[1]!.rows[0]).toMatchObject({ name: "City of Dalaran", sub: "Adozen, Largeboulas, George +2", right: "23:35" });
    expect(v.panels.find(panel => panel.key === "guild")!.rows[0]).toEqual({ name: "+4 nouveaux membres", sub: "Bienvenue Mira, Torvak, Elyss +1" });
    const { png, report: rules } = await drawWeeklyRecap(card);
    assertCardRules(rules);
    expect((await sharp(png).metadata()).height).toBeGreaterThan(1000);
  }, 60_000);

  it("keeps long names inside their panels and the text above the size and contrast floor", async () => {
    const long = { ...report, dungeons: { ...report.dungeons, topPoints: [{ name: "Aldric-de-la-Vallée-des-Tempêtes-Sombres (Lebowski le Magnifique Gardien des Flammes)", points: 9999, runs: 99 }],
      fastest: [{ dungeon: "Scarlet Monastery: Cathedral of the Eternal Night", durationSec: 3599, players: ["Aaaaaaaaaaaaaaaaaaaaaaaaaaaa", "B", "C", "D"] }] } } as unknown as WeeklyReport;
    const { report: rules } = await drawWeeklyRecap(weeklyReportCard(long, "fr"));
    assertCardRules(rules);
  }, 60_000);
});

describe("the guild's own week (23 Dec 2026)", () => {
  it("leaves simulations and runs with no guild player out", () => {
    expect(isGuildRun({ runRef: "abc", players: [{ memberId: "m1" }] })).toBe(true);
    expect(isGuildRun({ runRef: "abc", players: [{ inGuild: true }] })).toBe(true);
    expect(isGuildRun({ runRef: "SIM-1", players: [{ memberId: "m1" }] })).toBe(false);
    expect(isGuildRun({ runRef: "abc", players: [{ memberId: null, inGuild: false }] })).toBe(false);
  });

  it("reads raid kills and wipes in English, the first kill of a boss, and skips tables it lacks", async () => {
    const start = new Date("2026-12-15T15:00:00Z"), end = new Date("2026-12-22T15:00:00Z");
    const db = {
      raidKill: { findMany: async ({ where }: { where: { killedAt: { gte?: Date; lt: Date } } }) => where.killedAt.gte?.getTime() === start.getTime()
        ? [{ instanceId: 3052, instanceName: "Les Profondeurs", encounterId: 3491, difficultyId: 175, bossName: "Hurlegel", durationSec: 252 }, { instanceId: 3052, instanceName: "Les Profondeurs", encounterId: 3491, difficultyId: 175, bossName: "Hurlegel", durationSec: 300 }]
        : [] },
      raidPull: { findMany: async () => [{ instanceId: 3052, instanceName: "x", encounterId: 3486, difficultyId: 175, bossName: "y", wipes: 7, bestPct: 0.18, lastPullAt: new Date("2026-12-20T03:00:00Z") },
        { instanceId: 3052, instanceName: "x", encounterId: 3491, difficultyId: 175, bossName: "y", wipes: 3, bestPct: 0.4, lastPullAt: new Date("2026-12-18T03:00:00Z") }] },
      guildSettings: { findUnique: async () => ({ weeklyRecordsEnabled: true }) }
    };
    const extras = await weeklyRecapExtras(db as never, "g1", start, end, end);
    expect(extras.raids).toEqual([{ instanceId: 3052, name: "Barrow Deeps", size: 10, total: 8, killed: 1, kills: [{ boss: "Chillhowl", first: true, durationSec: 252 }], tries: [{ boss: "Elder Tangleclaw", wipes: 7, bestPct: 0.18 }], artBoss: "Chillhowl" }]);
    // The server's own records post is on: records live there only, never twice.
    expect(extras.records).toBeNull();
    expect(extras.nextRaid).toBeNull();
    expect(extras.pvp).toBeNull();
  });

  it("counts every new level 60, newcomer and promotion of a big week, not only the first ones", async () => {
    const start = new Date("2026-12-22T15:00:00Z"), end = new Date("2026-12-29T15:00:00Z");
    // Like the database: a query's own limit cuts what it returns.
    const limited = <T,>(rows: T[]) => ({ findMany: async ({ take }: { take?: number }) => rows.slice(0, take) });
    const db = {
      raceHallEntry: limited(Array.from({ length: 17 }, (_, i) => ({ name: `Hero ${i}`, className: "Mage" }))),
      guildEventEntry: limited([...Array.from({ length: 230 }, (_, i) => ({ kind: "join", actor: `New ${i}`, target: null, rank: null })), { kind: "promote", actor: "Boss", target: "Last One", rank: "Membre" }]),
      battlegroundReport: limited(Array.from({ length: 4000 }, () => ({ outcome: "win" })))
    };
    const extras = await weeklyRecapExtras(db as never, "g1", start, end, end);
    expect(extras.newSixties).toHaveLength(17);
    expect(extras.joined).toHaveLength(230);
    expect(extras.promoted).toEqual([{ name: "Last One", rank: "Membre" }]);
    expect(extras.pvp?.bgPlayed).toBe(4000);
    const card = weeklyReportCard({ ...report, extras } as unknown as WeeklyReport, "en");
    expect(card.weeklyRecap?.tiles.find((tile) => tile.label === "new level 60s")?.value).toBe("17");
    expect(card.weeklyRecap?.panels.find((panel) => panel.key === "levels")?.more).toBe("+12 more");
  });

  it("posts no card for a week with nothing in it, but does for a week with only raid pulls", () => {
    const empty = { ...report, guild: { ...report.guild, raids: 0, lootCount: 0 }, dungeons: { ...report.dungeons, runs: 0 } } as unknown as WeeklyReport;
    expect(weekIsEmpty(empty)).toBe(true);
    expect(weekIsEmpty({ ...empty, extras: { ...EMPTY_EXTRAS, raids: [{ instanceId: 3052, name: "Barrow Deeps", size: 10, total: 8, killed: 0, kills: [], tries: [{ boss: "Chillhowl", wipes: 2, bestPct: 0.5 }] }] } })).toBe(false);
  });
});

describe("duel summary truncation", () => {
  it("counts the duels it no longer lists and says 'and N more'", () => {
    const duels = Array.from({ length: 3 }, (_, i) => ({ reportKey: `k${i}`, winnerId: "w", loserId: "l", winnerCharacter: "A", loserCharacter: "B", winnerLevel: 58, loserLevel: 60, reason: "knockout", endedAt: new Date(), points: 14, winnerScore: 0, winnerStreak: 0, winnerBest: 0 }));
    const card = duelSummaryCard(duels, "en", new Map(), emptyNameBook, 40);
    expect(card.subtitle).toBe("43 more duels counted");
    expect(card.stats.map(x => x.value)).toEqual(["43", String(3 * 14)].map((v, i) => i ? String(3 * 14) : v));
    expect(card.badges?.[0]?.text).toBe("and 40 more");
  });
});

describe("weekly report text that stays", () => {
  it("only the weekly report follows the weekly switch, never the daily recap on the same route", () => {
    expect(wowWeeklyStillWanted("weekly-wow:2026-12-15T15:00:00.000Z", { weeklyReportEnabled: false })).toBe(false);
    expect(wowWeeklyStillWanted("weekly-wow:2026-12-15T15:00:00.000Z", { weeklyReportEnabled: true })).toBe(true);
    expect(wowWeeklyStillWanted("daily-recap:2026-12-15", { weeklyReportEnabled: false })).toBe(true);
  });

  it("adds one world PvP line to the card and the text only when the week has data", () => {
    const none = weeklyReportCard(report, "en");
    expect(JSON.stringify(none)).not.toContain("World PvP");
    const withPvp = { ...report, worldPvp: { kills: 40, defends: 6, helped: 9 } } as unknown as WeeklyReport;
    expect(JSON.stringify(weeklyReportCard(withPvp, "fr"))).toContain("40 victoires · 6 défenses · 9 appels répondus");
    expect(JSON.stringify(weeklyReportEmbeds(withPvp, "en"))).toContain("40 kills · 6 defends · 9 calls answered");
    // E2E check 3 Dec 2026: the guild's deaths are part of the line once there are some.
    const withDeaths = { ...report, worldPvp: { kills: 40, defends: 6, helped: 9, deaths: 12 } } as unknown as WeeklyReport;
    expect(JSON.stringify(weeklyReportEmbeds(withDeaths, "en"))).toContain("40 kills · 12 deaths · 6 defends · 9 calls answered");
    expect(JSON.stringify(weeklyReportCard(withDeaths, "fr"))).toContain("40 victoires · 12 morts · 6 défenses");
    expect(JSON.stringify(weeklyReportEmbeds(report, "en"))).not.toContain("World PvP");
  });

  it("names the week's Daily Dungeon Run winner on the card and in the text, only when somebody played", () => {
    expect(JSON.stringify(weeklyReportCard(report, "en"))).not.toContain("Daily Dungeon Run");
    const played = { ...report, dailyRun: { name: "Ysa", total: 31250, runs: 6 } } as unknown as WeeklyReport;
    const row = weeklyReportCard(played, "en").rows?.find((r) => r.name === "Ysa");
    expect(row).toEqual({ name: "Ysa", sub: "Daily Dungeon Run · 6 days", right: "31,250 pts", rightTone: "gold" });
    expect(weeklyReportCard(played, "fr").rows?.find((r) => r.name === "Ysa")?.sub).toBe("Donjon du jour · 6 jours");
    expect(JSON.stringify(weeklyReportEmbeds(played, "en"))).toContain("Ysa: 31250 points over 6 days");
    expect(JSON.stringify(weeklyReportEmbeds({ ...played, dailyRun: { name: "Ysa", total: 4000, runs: 1 } } as unknown as WeeklyReport, "fr"))).toContain("Ysa : 4000 points en 1 jour");
    expect(JSON.stringify(weeklyReportEmbeds(report, "en"))).not.toContain("Daily Dungeon Run");
  });

  it("keeps only the leaderboard link as text under the card (no box of EP, loot and zeros), and posts no card for an empty week", () => {
    const full = { ...report, guild: { ...report.guild, coreId: undefined, topAttendance: [{ name: "Brenna", raids: 3 }], topLoot: [] } } as unknown as WeeklyReport;
    const extra = weeklyCardExtra(full, "en", weeklyReportEmbeds(full, "en", "https://example.test/lb")) as { card?: unknown; extraCard?: unknown; cardOnly?: { embeds: unknown[] } };
    expect(extra.card).toBeTruthy();
    expect(extra.extraCard).toBeUndefined();
    const text = JSON.stringify(extra.cardOnly!.embeds);
    expect(text).not.toContain("EP");
    expect(text).toContain("https://example.test/lb");
    const empty = { ...report, guild: { ...report.guild, coreId: undefined, raids: 0, lootCount: 0 }, dungeons: { ...report.dungeons, runs: 0 } } as unknown as WeeklyReport;
    expect(weeklyCardExtra(empty, "en", weeklyReportEmbeds(empty, "en"))).toEqual({});
  });
});

describe("weekly report 9.4: cores in the card, a dungeon card, records once", () => {
  const withRuns = { ...report, dungeons: { ...report.dungeons, fastest: [{ dungeon: "Deadmines", durationSec: 1500, players: ["Aldric", "Brenna"] }], topPoints: [{ name: "Cedric", points: 120 }, { name: "Dina", points: 60 }] } } as unknown as WeeklyReport;

  it("writes the cores line and the week line in the short form", () => {
    const text = JSON.stringify(weeklyReportEmbeds(report, "en").map(embed => embed.toJSON()));
    expect(text).toContain("2 raids · 6 boss kills · 88 % present · 2 items (60 GP)");
    expect(text).toContain("Week <t:");
    expect(text).toContain("→");
  });

  it("no longer lists records or first completions in the text report", () => {
    const text = JSON.stringify(weeklyReportEmbeds(report, "en").map(embed => embed.toJSON()));
    expect(text).not.toContain("B (RFC)");
    expect(text).not.toContain("A (Deadmines)");
  });

  it("draws one card: fastest clears are a panel of it, and the text report keeps the cores and the dungeon week as the fallback", () => {
    const card = weeklyReportCard(withRuns, "en");
    expect(card.weeklyRecap?.panels.find(panel => panel.key === "dungeons")?.rows[0]).toMatchObject({ name: "Deadmines", right: "25:00" });
    expect(JSON.stringify(card)).not.toContain("B (RFC)");
    const titles = weeklyReportEmbeds(withRuns, "en").map(embed => embed.data.title);
    expect(titles).toContain("🗝️ Dungeon week");
  });
});
