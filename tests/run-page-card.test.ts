import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { HIDDEN_MARK, hiddenLabel } from "../src/services/profile-privacy.js";
import type { LeaderPlayer, LeaderRun } from "../src/services/public-leaderboard.js";
import { runPageCard } from "../src/services/run-page-card.js";
import { scoreCardPng } from "../src/services/score-card.js";

const player = (character: string, className: string, role: string, extra: Partial<LeaderPlayer> = {}): LeaderPlayer => ({ character, realm: "Forever", className, role, level: 60, ...extra });
const PARTY = [player("Ana Stone", "Warrior", "TANK", { guild: "Quebec Gold" }), player("Bo Reed", "Priest", "HEALER"), player("Cy Marsh", "Hunter", "DPS", { level: 59 }), player("Di Frost", "Mage", "DPS"), player("Ed Grove", "Druid", "DPS")];
const RUN = { runId: "r1", instanceId: 329, dungeonName: "Stratholme", durationSec: 2251, endedAt: new Date("2027-01-01T03:00:00Z"), deaths: 0, bracket: "60", season: "2", players: PARTY } as unknown as LeaderRun;
const card = (over: Partial<Parameters<typeof runPageCard>[0]> = {}, lang: "en" | "fr" = "en") =>
  runPageCard({ run: RUN, people: PARTY, title: "Stratholme: Service Gate", season: "Season 2", time: "37:31", score: 197, target: 2160, ...over }, lang);

describe("the run page's picture", () => {
  it("is the dungeon card Discord posts: the dungeon's painting and the whole party with role, level and guild", () => {
    const made = card();
    expect(made.dungeon?.theme.painted).toBe("stratholme-service");
    expect(made.dungeon?.party.map((p) => [p.name, p.role, p.level, p.guildName])).toEqual([
      ["Ana Stone", "TANK", 60, "Quebec Gold"], ["Bo Reed", "HEALER", 60, undefined], ["Cy Marsh", "DPS", 59, undefined], ["Di Frost", "DPS", 60, undefined], ["Ed Grove", "DPS", 60, undefined]]);
    expect(made.stats[0]).toMatchObject({ value: "37:31", note: "Target 36:00 · 1:31 slower" });
    expect(made.stats[3]).toEqual({ label: "Run score", value: "197" });
    expect(made.subtitle).toBe("Season 2 · Jan 1, 2027"); // the day the page shows (UTC)
    expect(made.rowsLabel).toContain("Not Blizzard verified");
  });
  it("speaks French, says why a run has no score, and never makes one up", () => {
    const made = card({ score: undefined, target: undefined, unrated: "Non terminé" }, "fr");
    expect(made.stats[0]?.note).toBe("Pas encore de cible pour ce parcours");
    expect(made.stats[3]).toEqual({ label: "Score de l'essai", value: "—", note: "Non terminé" });
    expect(made.rowsLabel).toContain("Non vérifié par Blizzard");
    expect(card({ run: { ...RUN, deaths: null } as LeaderRun }).stats[2]?.value).toBe("—");
  });
  it("shows a keystone's level and timer, and no run score", () => {
    const made = card({ run: { ...RUN, challenge: { level: 7, onTime: true, durationMs: 1_500_000, affixIds: [] } } as unknown as LeaderRun, time: "25:00.000", score: undefined, target: undefined });
    expect(made.stats.map((s) => `${s.label} ${s.value}`)).toEqual(["Time 25:00.000", "Keystone +7", "Deaths 0"]);
    expect(made.stats[0]?.note).toBe("Finished in time");
  });
  it("keeps a hidden player hidden: no name and no guild", () => {
    const people = [...PARTY.slice(0, 4), player("~hidden-r1-4", "Druid", "DPS", { displayName: HIDDEN_MARK, hidden: true, guild: "Secret Guild" })];
    const made = card({ people }), text = JSON.stringify(made);
    expect(made.dungeon?.party[4]?.name).toBe(hiddenLabel("en"));
    expect(text).not.toContain("~hidden");
    expect(text).not.toContain("Secret Guild");
  });
  it("draws 1200 x 630 for five players, a bigger party and a dungeon without a painting", async () => {
    const many = [...PARTY, ...PARTY.map((p) => ({ ...p, character: `${p.character} II` }))];
    const unknown = card({ title: "Some New Dungeon" });
    expect(unknown.dungeon?.theme.painted).toBeUndefined();
    const pictures = [];
    for (const made of [card(), card({ people: many }), unknown]) {
      const png = (await scoreCardPng(made, { branded: true }))!;
      expect(await sharp(png).metadata()).toMatchObject({ width: 1200, height: 630 });
      pictures.push(png.toString("base64"));
    }
    expect(new Set(pictures).size).toBe(3);
  });
});
