import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { HIDDEN_MARK, hiddenLabel } from "../src/services/profile-privacy.js";
import type { LeaderPlayer, LeaderRun } from "../src/services/public-leaderboard.js";
import { renderDungeonCard } from "../src/services/card-layouts-next.js";
import { pageCardSpec } from "../src/services/card-next.js";
import { runPageCard } from "../src/services/run-page-card.js";
import { scoreCardPng } from "../src/services/score-card.js";

const player = (character: string, className: string, role: string, extra: Partial<LeaderPlayer> = {}): LeaderPlayer => ({ character, realm: "Forever", className, role, level: 60, ...extra });
const PARTY = [player("Ana Stone", "Warrior", "TANK", { guild: "Quebec Gold" }), player("Bo Reed", "Priest", "HEALER"), player("Cy Marsh", "Hunter", "DPS", { level: 59 }), player("Di Frost", "Mage", "DPS"), player("Ed Grove", "Druid", "DPS")];
const RUN = { runId: "r1", instanceId: 329, dungeonName: "Stratholme", durationSec: 2251, endedAt: new Date("2027-01-01T03:00:00Z"), deaths: 0, bracket: "60", season: "2", players: PARTY } as unknown as LeaderRun;
const card = (over: Partial<Parameters<typeof runPageCard>[0]> = {}, lang: "en" | "fr" = "en") =>
  runPageCard({ run: RUN, people: PARTY, title: "Stratholme: Service Gate", season: "Season 2", time: "37:31", score: 197, pace: { targetSec: 2203, countedSec: 2251 }, ...over }, lang);

const BOSSES = ["Nerub'enkan", "Baroness Anastari", "Maleki the Pallid", "Magistrate Barthilas", "Ramstein the Gorger", "Baron Rivendare"];
const killed = (from = 0) => ({ encounters: BOSSES.slice(from).map((name) => ({ name, success: true, kind: "boss" })) });
/** Every string the picture really draws (shrunk or cut as drawn). */
const drawn = async (made: ReturnType<typeof runPageCard>) => (await renderDungeonCard(await pageCardSpec(made, made.dungeon!.page!))).report.map((entry) => entry.text);

const NAMES = ["Thunderhoofe Shadowtusker", "Alexandrine Montferrand", "Kogi Jinwoo"];
const many = (size: number) => Array.from({ length: size }, (_, i) => player(`${NAMES[i % 3]} ${String.fromCharCode(65 + i)}`, ["Warlock", "Hunter", "Warrior"][i % 3]!, "DPS", { level: 58 + (i % 3) }));

describe("the run page's picture", () => {
  it("has the Discord card's look and keeps every fact the plain card had", async () => {
    const made = card({ run: { ...RUN, evidence: killed(1) } as unknown as LeaderRun });
    expect(made.dungeon?.theme.painted).toBe("stratholme-service");
    const text = await drawn(made);
    for (const fact of ["Stratholme: Service Gate", "37:31", "Target 36:43 · 0:48 slower", "Ana Stone", "Bo Reed", "Cy Marsh", "Di Frost", "Ed Grove", "Warrior", "Priest", "Hunter", "Mage", "Druid", "59", "Quebec Gold"]) expect(text).toContain(fact);
    const all = text.join(" | ");
    for (const fact of ["SEASON 2", "Deaths 0", "Run score 197 (200 = target pace)", "5 players", "Level bracket 60", "Party levels 59–60", "Bosses 5/6", "Jan 1, 2027 UTC", "Community report", "Provisional targets", "Not Blizzard verified", "guildedwow.com"]) expect(all).toContain(fact);
    expect(made.dungeon?.party.map((p) => p.role)).toEqual(["TANK", "HEALER", "DPS", "DPS", "DPS"]);
    expect(all).not.toContain("…");
  });
  it("says the same in French, with the reason a run has no score", async () => {
    const all = (await drawn(card({ run: { ...RUN, bracket: "30-44", evidence: killed(2) } as unknown as LeaderRun, score: undefined, pace: null, unrated: "Non terminé", season: "Saison 2" }, "fr"))).join(" | ");
    for (const fact of ["SAISON 2", "Pas encore de cible pour ce parcours", "Morts 0", "Score de l'essai — Non terminé", "5 joueurs", "Tranche de niveaux 30–44", "Niveaux du groupe 59–60", "Boss 4/6", "Guerrier", "Prêtre", "Chasseur", "Druide", "1 janv. 2027 UTC", "Non vérifié par Blizzard", "Cibles provisoires"]) expect(all).toContain(fact);
    expect(all).not.toContain("…");
  });
  it("shows a keystone's level and timer, and says when deaths were not reported", async () => {
    const all = (await drawn(card({ run: { ...RUN, deaths: null, challenge: { level: 7, onTime: false, durationMs: 1_500_000, affixIds: [] } } as unknown as LeaderRun, time: "25:00.000", score: undefined, pace: null }))).join(" | ");
    for (const fact of ["25:00.000", "Finished over the timer", "Keystone level +7", "Overtime", "Deaths not reported", "5 players"]) expect(all).toContain(fact);
    expect(all).not.toContain("Run score");
  });
  it("keeps a hidden player hidden: no name and no guild", async () => {
    const people = [...PARTY.slice(0, 4), player("~hidden-r1-4", "Druid", "DPS", { displayName: HIDDEN_MARK, hidden: true, guild: "Secret Guild" })];
    const made = card({ people }), text = JSON.stringify(made);
    expect(await drawn(made)).toContain(hiddenLabel("en"));
    expect(text).not.toContain("~hidden");
    expect(text).not.toContain("Secret Guild");
  });
  it.each([[6, "fr"], [10, "en"], [12, "fr"]] as const)("names everybody in a party of %i, whole, with class and level (%s)", async (size, lang) => {
    const text = await drawn(card({ people: many(size) }, lang));
    for (const person of many(size)) expect(text).toContain(person.character);
    expect(text.filter((part) => /^(Warlock|Hunter|Warrior|Démoniste|Chasseur|Guerrier) · \d\d$/.test(part))).toHaveLength(size);
    expect(text.join("")).not.toContain("…");
  }, 20_000);
  it("counts the rest of a party longer than twelve", async () => {
    const text = await drawn(card({ people: many(15) }));
    expect(text).toContain("+4 more");
    expect(text.filter((part) => many(15).some((person) => person.character === part))).toHaveLength(11);
  }, 20_000);
  it("draws 1200 x 630, also for a dungeon without a painting", async () => {
    const unknown = card({ title: "Some New Dungeon" });
    expect(unknown.dungeon?.theme.painted).toBeUndefined();
    for (const made of [card(), unknown]) expect(await sharp((await scoreCardPng(made, { branded: true }))!).metadata()).toMatchObject({ width: 1200, height: 630 });
  });
});
