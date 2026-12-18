import { describe, expect, it, vi } from "vitest";
import { confirmBattleNetCharacters, listedStatuses, matchBattleNetCharacters, needsBattleNetProof } from "../src/services/battlenet-confirm.js";
import { characterTrust } from "../src/services/character-trust.js";
import { evidenceRank } from "../src/services/character-move.js";

const NOW = new Date("2026-12-16T12:00:00Z");
const row = (id: string, name: string, extra: { memberId?: string; legacyName?: string | null; linkEvidence?: string | null; confirmedAt?: Date | null; guildId?: string } = {}) =>
  ({ id, memberId: extra.memberId ?? "m1", guildId: extra.guildId ?? "g1", name, realm: "", legacyName: extra.legacyName ?? null, linkEvidence: extra.linkEvidence ?? null, confirmedAt: extra.confirmedAt ?? null });

describe("Battle.net auto-confirm: matching", () => {
  it("matches full names case-insensitively, ignoring the realm Blizzard sends", () => {
    const owned = [row("a", "Walter Sobchak"), row("b", "Donny Kerabatsos")];
    expect(matchBattleNetCharacters([{ name: "walter sobchak", realm: "Forever" }], owned)).toEqual(["a"]);
  });

  it("confirms the same character in every server it is linked in", () => {
    const owned = [row("a", "Walter Sobchak", { memberId: "m1" }), row("b", "Walter Sobchak", { memberId: "m2", guildId: "g2" })];
    expect(matchBattleNetCharacters([{ name: "Walter Sobchak", realm: "" }], owned).sort()).toEqual(["a", "b"]);
  });

  it("never confirms a full-name character from a first name alone (17 Dec 2026 review)", () => {
    // Another player's "Walter Sobchak" linked by name must not become confirmed because Blizzard lists the person's own "Walter".
    const owned = [row("a", "Walter Sobchak"), row("b", "Maude Lebowski"), row("c", "Maude Gutierrez")];
    expect(matchBattleNetCharacters([{ name: "Walter", realm: "" }], owned)).toEqual([]);
    expect(matchBattleNetCharacters([{ name: "Walter", realm: "Smith" }], owned)).toEqual([]);
    expect(matchBattleNetCharacters([{ name: "Dude", realm: "" }], [row("d", "Jeffrey Lebowski", { legacyName: "Dude" })])).toEqual([]);
  });

  it("reads a first name and realm as the game's name-realm form of a full name", () => {
    const owned = [row("a", "Walter Sobchak"), row("b", "Maude Lebowski")];
    expect(matchBattleNetCharacters([{ name: "Walter", realm: "Sobchak" }], owned)).toEqual(["a"]);
  });

  it("also reads the realm as the first name (18 Dec 2026: Blizzard listed one name on eleven realms)", () => {
    const owned = [row("a", "Maude Lebowski"), row("b", "Jeffrey Lebowski")];
    expect(matchBattleNetCharacters([{ name: "Lebowski", realm: "Maude" }], owned)).toEqual(["a"]);
    expect(matchBattleNetCharacters([{ name: "Lebowski", realm: "Bunny" }], owned)).toEqual([]);
  });

  it("says for each listed character whether it is linked, and confirmed", () => {
    const owned = [row("a", "Maude Lebowski", { linkEvidence: "battlenet" }), row("b", "Jeffrey Lebowski", { linkEvidence: "named" })];
    expect(listedStatuses([{ name: "Lebowski", realm: "Maude" }, { name: "Jeffrey Lebowski", realm: "" }, { name: "Highpriest", realm: "Doomhowl" }], owned))
      .toEqual(["confirmed", "linked", "not-linked"]);
  });

  it("matches a first name to a row stored under that first name alone (pre-8.5), only when exactly one is", () => {
    expect(matchBattleNetCharacters([{ name: "Walter", realm: "" }], [row("a", "Walter")])).toEqual(["a"]);
    expect(matchBattleNetCharacters([{ name: "Walter", realm: "" }], [row("a", "Walter", { memberId: "m1" }), row("b", "Walter", { memberId: "m2", guildId: "g2" })]).sort()).toEqual(["a", "b"]);
  });

  it("never matches a different full name or an empty one", () => {
    const owned = [row("a", "Walter Sobchak")];
    expect(matchBattleNetCharacters([{ name: "Walter Smith", realm: "" }, { name: " ", realm: "" }], owned)).toEqual([]);
  });
});

describe("Battle.net auto-confirm: proof", () => {
  it("ranks just below an officer and makes the link confirmed", () => {
    expect(evidenceRank("battlenet")).toBeGreaterThan(evidenceRank("game"));
    expect(evidenceRank("battlenet")).toBeLessThan(evidenceRank("officer"));
    expect(characterTrust({ confirmedAt: null, linkEvidence: "battlenet" })).toBe("confirmed");
  });

  it("only raises weaker proof", () => {
    expect(needsBattleNetProof({ linkEvidence: "named" })).toBe(true);
    expect(needsBattleNetProof({ linkEvidence: "game" })).toBe(true);
    expect(needsBattleNetProof({ linkEvidence: null, confirmedAt: NOW })).toBe(true);
    expect(needsBattleNetProof({ linkEvidence: "battlenet" })).toBe(false);
    expect(needsBattleNetProof({ linkEvidence: "officer" })).toBe(false);
    // An old row an officer's addon confirmed (LINKED claim, no linkEvidence yet) keeps the officer's proof.
    expect(needsBattleNetProof({ linkEvidence: null }, "LINKED")).toBe(false);
  });
});

describe("Battle.net auto-confirm: database", () => {
  function fakeDatabase(characters: ReturnType<typeof row>[], claims: { memberId: string; nameKey: string; status: string }[] = []) {
    const update = vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => args);
    const database = {
      webAccount: { findUnique: vi.fn(async () => ({ discordUserId: "123" })) },
      member: { findMany: vi.fn(async () => [{ id: "m1", guildId: "g1" }, { id: "m2", guildId: "g2" }]) },
      character: { findMany: vi.fn(async () => characters), update },
      characterVerifyClaim: { findMany: vi.fn(async () => claims) }
    };
    return { database, update };
  }

  it("raises the person's own matched characters and leaves the rest alone", async () => {
    const earlier = new Date("2026-12-01T00:00:00Z");
    const { database, update } = fakeDatabase([
      row("a", "Walter Sobchak", { linkEvidence: "companion", confirmedAt: earlier }),
      row("b", "Donny Kerabatsos", { linkEvidence: "officer" }),
      row("c", "Maude Lebowski", { linkEvidence: "named" })
    ]);
    const result = await confirmBattleNetCharacters(database as never, "acc", [
      { name: "Walter Sobchak", realm: "" }, { name: "Donny Kerabatsos", realm: "" }, { name: "Bunny Lebowski", realm: "" }
    ], NOW);
    expect(result).toEqual({ listed: 3, matched: 2, confirmed: 1 });
    expect(update).toHaveBeenCalledTimes(1);
    // confirmedAt keeps the first upload time.
    expect(update).toHaveBeenCalledWith({ where: { id: "a" }, data: { linkEvidence: "battlenet", confirmedAt: earlier } });
    expect(database.character.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId: { in: ["m1", "m2"] }, gameEdition: "forever" } }));
  });

  it("does nothing when Blizzard lists nothing or the person has no members", async () => {
    const { database, update } = fakeDatabase([row("a", "Walter Sobchak")]);
    expect(await confirmBattleNetCharacters(database as never, "acc", [], NOW)).toEqual({ listed: 0, matched: 0, confirmed: 0 });
    expect(database.webAccount.findUnique).not.toHaveBeenCalled();
    database.member.findMany.mockResolvedValueOnce([]);
    expect(await confirmBattleNetCharacters(database as never, "acc", [{ name: "Walter Sobchak", realm: "" }], NOW)).toEqual({ listed: 1, matched: 0, confirmed: 0 });
    expect(update).not.toHaveBeenCalled();
  });

  it("keeps an officer's old LINKED claim", async () => {
    const { database, update } = fakeDatabase([row("a", "Walter Sobchak")], [{ memberId: "m1", nameKey: "walter sobchak", status: "LINKED" }]);
    expect((await confirmBattleNetCharacters(database as never, "acc", [{ name: "Walter Sobchak", realm: "" }], NOW)).confirmed).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });
});
