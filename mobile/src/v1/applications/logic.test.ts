import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, applyBody, coresIn, draftProblem, filterApplications, isLongAnswer, parseApplications, parseApplyForm, rolesIn, waitingDays } from "./logic";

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

describe("page review 15 helpers", () => {
  const row = (id: string, role: "TANK" | "HEALER" | "DPS" | null, core: { id: string; name: string } | null, createdAt = "2026-12-19T12:00:00Z") => ({
    id, character: id, className: "", spec: "", role, core, experience: "", availability: "", notes: null, status: "PENDING", createdAt, reviewedAt: null, mine: false });
  const rows = [row("a", "DPS", null), row("b", "TANK", { id: "c1", name: "Core A" }), row("c", "DPS", { id: "c1", name: "Core A" })];
  it("counts the days waited", () => {
    expect(waitingDays("2026-12-19T12:00:00Z", Date.parse("2026-12-22T13:00:00Z"))).toBe(3);
    expect(waitingDays("", Date.now())).toBeNull();
  });
  it("lists the roles and cores present and filters by them", () => {
    expect(rolesIn(rows)).toEqual(["TANK", "DPS"]);
    expect(coresIn(rows)).toEqual([{ id: "general", name: null }, { id: "c1", name: "Core A" }]);
    expect(filterApplications(rows, "DPS", null).map((r) => r.id)).toEqual(["a", "c"]);
    expect(filterApplications(rows, "DPS", "c1").map((r) => r.id)).toEqual(["c"]);
    expect(filterApplications(rows, null, "general").map((r) => r.id)).toEqual(["a"]);
  });
  it("folds long answers", () => {
    expect(isLongAnswer("short")).toBe(false);
    expect(isLongAnswer("x".repeat(200))).toBe(true);
  });
});
