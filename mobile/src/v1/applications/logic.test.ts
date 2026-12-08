import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, applyBody, draftProblem, parseApplications, parseApplyForm } from "./logic";

describe("apply and review parsing", () => {
  it("reads the form and drops what is malformed", () => {
    const form = parseApplyForm({ guildDiscordId: "1", guildName: "Quebec Gold", open: true, note: null, general: true, pending: false, classes: ["Mage", 3], roles: ["DPS", "WIZARD"], cores: [{ id: "c1", name: "A" }, { id: 4 }] });
    expect(form).toEqual({ guildDiscordId: "1", guildName: "Quebec Gold", open: true, note: null, general: true, pending: false, classes: ["Mage"], roles: ["DPS"], cores: [{ id: "c1", name: "A" }] });
    expect(parseApplyForm({ open: true })).toBeNull();
  });
  it("reads the lists and skips rows without an id", () => {
    const answer = parseApplications({ officer: true, mine: [], pending: [{ id: "a", character: "Mira", role: "TANK", core: { id: "c", name: "Core" }, mine: false }, { character: "x" }], recent: "no" });
    expect(answer.officer).toBe(true);
    expect(answer.pending).toHaveLength(1);
    expect(answer.pending[0]).toMatchObject({ id: "a", role: "TANK", core: { name: "Core" }, status: "PENDING" });
    expect(answer.recent).toEqual([]);
  });
  it("checks the draft and builds the body", () => {
    expect(draftProblem(EMPTY_DRAFT)).toBe("character");
    const draft = { ...EMPTY_DRAFT, character: " Mira ", className: "Mage", spec: "Frost", experience: "MC", availability: "Wed", role: "DPS" as const };
    expect(draftProblem(draft)).toBeNull();
    expect(applyBody({ slug: "qg" }, draft)).toEqual({ slug: "qg", character: "Mira", answers: { className: "Mage", spec: "Frost", experience: "MC", availability: "Wed", role: "DPS" } });
    expect(applyBody({ guildDiscordId: "1" }, { ...draft, notes: "hi", coreId: "c1" })).toMatchObject({ guildDiscordId: "1", answers: { notes: "hi", coreId: "c1" } });
  });
});
