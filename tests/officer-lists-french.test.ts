import { describe, expect, it } from "vitest";
import { describeConfig } from "../src/services/dungeon-admin.js";
import { describeEvidence, provisionalSeasonEmbed } from "../src/services/dungeon-bracket-season.js";
import { unrankedLabel } from "../src/services/dungeon-card.js";
import { explainDungeonRuns } from "../src/services/dungeon-explain.js";
import { describeRunCredit } from "../src/services/dungeon-held-credit.js";
import { REVIEW_HOLD_REASON } from "../src/services/dungeon-rating.js";
import { sharedDungeonConfig } from "../src/services/dungeon-rules.js";
import { parseSeasonStart, startSeason } from "../src/services/raid-season.js";

// The officer lists answer in the server's language (ROADMAP OM4, 31 December 2026). English words that only these answers used to hold.
const ENGLISH = /\b(?:the|run|runs|not|linked|guild|points? of|level|levels|target|season|none|unknown|present|outside|waiting|different|same|counts?|week)\b/i;
const english = (text: string) => text.replace(/`[^`]*`/g, "").replace(/\*\*[^*]*\*\*/g, "").match(ENGLISH)?.[0] ?? null;

const run = (over: Record<string, unknown> = {}) => ({ id: "r", guildId: "g1", runRef: "R-1", dungeonName: "Blackmaw Hold", instanceId: 99999, difficultyId: 1, state: "COMPLETED", valid: true, invalidReason: null,
  completedBy: "manual", durationSec: 1500, startedAt: new Date("2026-12-01T00:00:00Z"), endedAt: new Date("2026-12-01T00:25:00Z"), createdAt: new Date("2026-12-01T00:26:00Z"), seasonId: null, competitionData: null,
  players: [{ character: "Kev", memberId: "m1", presentSec: 1500, inGuild: true }, { character: "Pug", memberId: null, presentSec: 300, inGuild: false }], ...over });
const db = (rows: unknown[]) => ({ dungeonRun: { findMany: async () => rows }, dungeonSeason: { findUnique: async () => null }, character: {} }) as never;

describe("officer lists in French", () => {
  it("/officer dungeon audit why:true", async () => {
    const text = (await explainDungeonRuns(db([run()]), "g1", { lang: "fr" })).join("\n");
    expect(text).toContain("fini par « manual », pas par un boss final détecté");
    expect(text).toContain("**Kev** — dans la guilde · lié · présent 100 %");
    expect(text).toContain("PAS lié à un membre");
    expect(text).toContain("il faut 80 % pour le classement des temps");
    expect(english(text)).toBeNull();
    expect((await explainDungeonRuns(db([]), "g1", { lang: "fr" }))[0]).toContain("Aucun donjon enregistré");
  });

  it("/officer dungeon audit for one run, the rules and the timed-run evidence", () => {
    const credit = describeRunCredit({ dungeonName: "Uldaman", state: "COMPLETED", valid: true, invalidReason: null, players: [
      { character: "Amy", memberId: "a", inGuild: true, presentSec: 900, member: { displayName: "Amy" } }, { character: "Bob", memberId: null, inGuild: true, presentSec: 900 }, { character: "Cy", memberId: null, inGuild: false, presentSec: 900 }] }, [{ memberId: "a", amount: 12 }], "fr");
    expect(credit).toContain("**Uldaman** : terminé");
    expect(credit).toContain("• Amy (Amy) : +12 point(s)");
    expect(english(credit)).toBeNull();
    const rules = describeConfig(sharedDungeonConfig(), new Map(), "fr");
    expect(rules).toContain("**Même donjon dans la semaine :**");
    expect(rules).toContain("donjons différents");
    const evidence = describeEvidence({ route: { name: "Uldaman" }, currentSec: 1800, provisional: true, times: [], comparableRuns: 0, crews: 0, days: 0, build: null, excludedRuns: 0, median: null, p25: null, p75: null, suggestedMinutes: null, ready: false } as never, "fr");
    expect(english(evidence)).toBeNull();
  });

  it("the season preview, and a run held for review", () => {
    const embed = provisionalSeasonEmbed("fr").toJSON();
    expect(embed.title).toContain("aperçu PROVISOIRE");
    expect(embed.fields!.every((field) => /Niveaux|En attente/.test(field.name))).toBe(true);
    expect(JSON.stringify(embed)).not.toMatch(/Waiting|No map ID|is not in this season/);
    expect(JSON.stringify(embed).length).toBeLessThan(6000);
    expect(unrankedLabel(REVIEW_HOLD_REASON, "fr")).toContain("En attente de vérification");
  });

  it("/lead season refusals", async () => {
    expect(() => parseSeasonStart("1 sept", "America/Toronto", "fr")).toThrow("Je ne lis pas « 1 sept » comme une date.");
    await expect(startSeason({} as never, { guildId: "g1", name: " ", startsAt: new Date(), createdBy: "x", lang: "fr" })).rejects.toThrow("Une saison doit avoir un nom.");
  });
});
