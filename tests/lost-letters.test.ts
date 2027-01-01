import { describe, expect, it, vi } from "vitest";
import { loadLostLetters, lostLetterBook, shownParty, withWholeNames } from "../src/services/lost-letters.js";
import { withLostLetters, type LeaderPlayer, type LeaderRun } from "../src/services/public-leaderboard.js";
import { levelBoardJson, withShownNames, type LevelRow } from "../src/services/public-levels.js";
import { roleBoardJson, withShownNames as withShownGrades } from "../src/services/role-board-web.js";
import type { RoleBoard } from "../src/services/role-grades.js";

// The addon up to 10.4.0 cuts the first byte off a name, so a first letter outside ASCII is lost ("Nø Ðøubt" -> "Nø øubt" -> "Nø ubt").
const book = lostLetterBook(["Nø Ðøubt", "Amy Jones", "Élan Vital", "Séf Noir"]);

describe("names whose first letter was cut off", () => {
  it("puts the letters back when exactly one known character fits, whatever the case", () => {
    expect(book.restore("Nø øubt")).toBe("Nø Ðøubt");
    expect(book.restore("Nø ubt")).toBe("Nø Ðøubt");
    expect(book.restore("Nø Ubt")).toBe("Nø Ðøubt");
    expect(book.restore("Lan Vital")).toBe("Élan Vital");
  });
  it("leaves every other name as stored", () => {
    for (const name of ["Nø Ðøubt", "Amy Jones", "Séf Noir", "Nø øg", "ubt", ""]) expect(book.restore(name)).toBe(name);
  });
  it("never guesses between two names, nor over a real one, nor names a player who hid", () => {
    expect(lostLetterBook(["Élan Vital", "Ålan Vital"]).restore("Lan Vital")).toBe("Lan Vital");
    expect(lostLetterBook(["Élan Vital", "Lan Vital"]).restore("lan vital")).toBe("lan vital");
    const hidden = { users: new Set(["1"]), keys: new Set<string>(), firsts: new Set<string>(), names: new Set(["élan vital"]), blankRealm: new Set<string>() };
    expect(lostLetterBook(["Élan Vital"], hidden).restore("Lan Vital")).toBe("Lan Vital");
  });
  it("mends a cut spelling that is itself stored as a character", () => {
    const stored = lostLetterBook(["Nø øubt", "Nø Ðøubt", "Nø ubt"]);
    expect(stored.restore("Nø øubt")).toBe("Nø Ðøubt");
    expect(stored.restore("Nø ubt")).toBe("Nø Ðøubt");
    // Without the whole name nothing is guessed.
    expect(lostLetterBook(["Nø øubt", "Nø ubt"]).restore("Nø ubt")).toBe("Nø ubt");
  });
  it("a name only an addon reported mends a visibly cut spelling and nothing else", () => {
    const reported = lostLetterBook(["Amy Jones"], undefined, ["Nø Ðøubt", "Nø øubt", "ÐKevin Smith", "ÐAmy Jones"]);
    expect(reported.restore("Nø øubt")).toBe("Nø Ðøubt");
    expect(reported.restore("Nø ubt")).toBe("Nø Ðøubt");
    expect(reported.restore("Kevin Smith")).toBe("Kevin Smith");
    expect(reported.restore("Amy Jones")).toBe("Amy Jones");
  });
  it("mends the short spelling that got its capital back only when a linked character or a guild roster holds the visibly cut one", () => {
    const names = ["Nø Ðøubt", "ÐKevin Smith", "Éric Roi"];
    for (const proven of [lostLetterBook(["Nø øubt"], undefined, names), lostLetterBook([], undefined, names, ["Nø øubt", "Amy Jones"])]) {
      expect(proven.restore("Nø Ubt")).toBe("Nø Ðøubt");
      expect(proven.restore("Kevin Smith")).toBe("Kevin Smith");
      expect(proven.restore("Ric Roi")).toBe("Ric Roi");
    }
    expect(lostLetterBook([], undefined, [...names, "Nø øubt"]).restore("Nø Ubt")).toBe("Nø Ubt");
    // Somebody is really called that: nothing is changed.
    expect(lostLetterBook(["Nø Ubt"], undefined, names, ["Nø øubt"]).restore("Nø Ubt")).toBe("Nø Ubt");
  });
  it("a list shows names whole and never the same one twice", () => {
    expect(withWholeNames([{ name: "Nø øubt", level: 60 }, { name: "Nø ubt", level: 12 }, { name: "Amy Jones", level: 3 }], book)).toEqual([{ name: "Nø Ðøubt", level: 60 }, { name: "Nø ubt", level: 12 }, { name: "Amy Jones", level: 3 }]);
    expect(withWholeNames([{ name: "Nø øubt" }, { name: "Nø Ðøubt" }], book).map((row) => row.name)).toEqual(["Nø øubt", "Nø Ðøubt"]);
  });
  it("lists the spellings a whole name may be stored under", () => {
    expect(book.spellings!("nø ðøubt").sort()).toEqual(["nø ubt", "nø øubt"]);
    expect(book.spellings!("Amy Jones")).toEqual([]);
  });
  it("finds the whole name when only an addon reported it", async () => {
    const db = { character: { findMany: async () => [{ name: "Nø øubt", displayName: null }] }, deviceCharacter: { findMany: vi.fn(async () => [{ name: "Nø øubt", displayName: "Nø Ðøubt" }]) } };
    expect((await loadLostLetters(db as never, "forever")).restore("Nø ubt")).toBe("Nø Ðøubt");
    expect(db.deviceCharacter.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { gameEdition: "forever", device: { revokedAt: null } } }));
  });
  it("reads the linked characters once and leaves names alone when the read fails", async () => {
    const findMany = vi.fn(async () => [{ name: "Nø Ðøubt", displayName: null }]);
    const db = { character: { findMany } };
    expect((await loadLostLetters(db as never, "forever")).restore("Nø ubt")).toBe("Nø Ðøubt");
    await loadLostLetters(db as never, "forever");
    expect(findMany).toHaveBeenCalledTimes(1);
    const broken = { character: { findMany: async () => { throw new Error("down"); } } };
    expect((await loadLostLetters(broken as never, "forever")).restore("Nø ubt")).toBe("Nø ubt");
  });
});

describe("where the names show", () => {
  const player = (character: string) => ({ character, realm: "", className: null, role: null, level: 60 }) as LeaderPlayer;
  it("runs: the name shown changes, every player and key stays, and a second spelling is marked", () => {
    const run = { runId: "r1", players: [player("Nø øubt"), player("Nø ubt"), player("Amy Jones")] } as unknown as LeaderRun;
    const [shown] = withLostLetters([run], book);
    expect(shown!.players.map((p) => p.character)).toEqual(["Nø øubt", "Nø ubt", "Amy Jones"]);
    expect(shownParty(shown!.players).map((p) => p.displayName ?? p.character)).toEqual(["Nø Ðøubt", "Amy Jones"]);
    expect(shownParty(run.players)).toBe(run.players);
  });
  it("runs: the fuller of two spellings is the one shown, whichever came first", () => {
    const full = { ...player("Nø ubt"), className: "Mage", role: "DPS" }, ghost = { ...player("Nø øubt"), level: null };
    for (const players of [[full, ghost], [ghost, full]]) {
      const shown = shownParty(withLostLetters([{ runId: "r1", players } as unknown as LeaderRun], book)[0]!.players);
      expect(shown).toMatchObject([{ character: "Nø ubt", displayName: "Nø Ðøubt", className: "Mage", role: "DPS", level: 60 }]);
      expect([...shown[0]!.spellings!].sort()).toEqual(["Nø ubt", "Nø øubt"]);
    }
  });
  it("runs: two classes are two people, so both stay", () => {
    const players = [{ ...player("Nø Ðøubt"), className: "Mage" }, { ...player("Nø øubt"), className: "Priest" }];
    expect(shownParty(withLostLetters([{ runId: "r1", players } as unknown as LeaderRun], book)[0]!.players).map((p) => p.displayName ?? p.character)).toEqual(["Nø Ðøubt", "Nø øubt"]);
  });
  it("Race to 60: letters back, no doubled first name, no Forever as a last name", () => {
    const row = (name: string): LevelRow => ({ name, realm: "", level: 60, className: null, guild: { id: "g", name: "G", slug: null }, source: "reported" });
    const rows = withShownNames(["Nø øubt", "Holymonka Holymonka", "Shawir Forever", "Xaldin Xaldin", "Xaldin"].map(row), book);
    expect(rows.map((r) => r.name)).toEqual(["Nø Ðøubt", "Holymonka", "Shawir", "Xaldin Xaldin", "Xaldin"]);
    expect((levelBoardJson({ rows, builtAt: new Date(0) })["characters"] as { name: string }[])[0]!.name).toBe("Nø Ðøubt");
  });
  it("role grades: the page and the phone app's data", () => {
    const board = { role: "DPS", since: null, rows: [{ character: "Nø ubt", className: null, guild: null, grade: 90, best: 95, dungeons: 3, runs: 5 }, { character: "Xaldin Xaldin", className: null, guild: null, grade: 80, best: 81, dungeons: 3, runs: 3 }] } as unknown as RoleBoard;
    expect((roleBoardJson(withShownGrades(board, book))["players"] as { name: string }[]).map((p) => p.name)).toEqual(["Nø Ðøubt", "Xaldin"]);
  });
});
