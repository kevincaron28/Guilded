import { describe, expect, it, vi } from "vitest";
import { specializationInText } from "../src/wow-specializations.js";
import { fillSpecsFromApplications } from "../src/services/application-spec.js";

describe("specializationInText", () => {
  it("reads the spec from free application text", () => {
    expect(specializationInText("Paladin", "Protection")?.name).toBe("Protection");
    expect(specializationInText("Paladin", "Protection (tank)")?.name).toBe("Protection");
    expect(specializationInText("Paladin", "prot pala")?.name).toBe("Protection");
    expect(specializationInText("Paladin", "Je joue en spé Vindicte")?.name).toBe("Retribution");
    expect(specializationInText("Hunter", "beast mastery mostly")?.name).toBe("Beast Mastery");
  });
  it("refuses a text that names two specs, none, or another class's spec", () => {
    expect(specializationInText("Paladin", "Holy or Protection")).toBeUndefined();
    expect(specializationInText("Paladin", "tank")).toBeUndefined();
    expect(specializationInText("Paladin", "Fury")).toBeUndefined();
    expect(specializationInText(undefined, "Protection")).toBeUndefined();
  });
});

function fakeDb(applications: { memberId: string; characterId: string | null; character: string; spec: string }[]) {
  const updateMany = vi.fn(async () => ({ count: 1 }));
  return { db: { application: { findMany: vi.fn(async () => applications) }, character: { updateMany } } as never, updateMany };
}
const kev = { id: "c1", memberId: "m1", name: "Lebowski", displayName: "Lebowski Holyroller", className: "Paladin", spec: null };

describe("fillSpecsFromApplications", () => {
  it("gives a specless character the spec from its player's application", async () => {
    const { db, updateMany } = fakeDb([{ memberId: "m1", characterId: null, character: "Lebowski Holyroller-Forever", spec: "Protection" }]);
    const filled = await fillSpecsFromApplications(db, "g1", [kev]);
    expect(filled.get("c1")).toBe("Protection");
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "c1", OR: [{ spec: null }, { spec: "" }] }, data: { spec: "Protection" } });
  });
  it("matches by link and skips other characters' applications and characters that already have a spec", async () => {
    const { db, updateMany } = fakeDb([
      { memberId: "m1", characterId: "c9", character: "Lebowski", spec: "Holy" },
      { memberId: "m1", characterId: "c1", character: "Whatever", spec: "Retribution" }
    ]);
    const filled = await fillSpecsFromApplications(db, "g1", [kev, { ...kev, id: "c2", spec: "Holy" }]);
    expect([...filled]).toEqual([["c1", "Retribution"]]);
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
  it("never throws", async () => {
    const db = { application: { findMany: async () => { throw new Error("down"); } }, character: {} } as never;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await fillSpecsFromApplications(db, "g1", [kev])).size).toBe(0);
  });
});
