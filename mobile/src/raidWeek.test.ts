import { describe, expect, it } from "vitest";
import type { RaidEvent } from "./api";
import { notAnswered, weekLines } from "./raidWeek";

const raid = (id: string, at: string, signups?: RaidEvent["signups"]): RaidEvent => ({ id, title: `Raid ${id}`, at, core: null, note: "", ...(signups ? { signups } : {}) });

describe("the Upcoming list on Guild > Raids", () => {
  it("sorts by date, counts who signed and names my answer", () => {
    const rows: RaidEvent["signups"] = [{ name: "Ana", role: "T", status: "S" }, { name: "Bo", role: "H", status: "M" }, { name: "Cy", role: "D", status: "S" }];
    const lines = weekLines([raid("b", "2026-12-26T00:00:00Z"), raid("a", "2026-12-24T00:00:00Z", rows)],
      { a: { raidId: "a", status: "SIGNED_UP", role: "TANK", late: false, closesAt: null } }, () => true);
    expect(lines.map((line) => line.id)).toEqual(["a", "b"]);
    expect(lines[0]).toMatchObject({ signed: 2, answer: "in", answerable: true });
    expect(lines[1]).toMatchObject({ signed: null, answer: "none" });
  });
  it("counts only raids I can answer as not answered", () => {
    const lines = weekLines([raid("a", "2026-12-24T00:00:00Z"), raid("b", "2026-12-25T00:00:00Z"), raid("c", "2026-12-26T00:00:00Z")],
      { c: { raidId: "c", status: "CANCELLED", role: null, late: false, closesAt: null } }, (id) => id !== "b");
    expect(notAnswered(lines)).toBe(1);
  });
});
