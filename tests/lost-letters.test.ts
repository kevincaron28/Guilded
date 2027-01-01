import { describe, expect, it, vi } from "vitest";
import { loadLostLetters, lostLetterBook } from "../src/services/lost-letters.js";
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
  it("runs: the name shown changes, the key does not, and one party never shows a name twice", () => {
    const run = { runId: "r1", players: [player("Nø øubt"), player("Nø ubt"), player("Amy Jones")] } as unknown as LeaderRun;
    const [shown] = withLostLetters([run], book);
    expect(shown!.players.map((p) => p.displayName ?? p.character)).toEqual(["Nø Ðøubt", "Nø ubt", "Amy Jones"]);
    expect(shown!.players.map((p) => p.character)).toEqual(["Nø øubt", "Nø ubt", "Amy Jones"]);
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
