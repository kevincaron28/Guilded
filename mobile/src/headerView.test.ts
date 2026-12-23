import { describe, expect, it } from "vitest";
import { offlineLine, unansweredCount } from "./headerView";

const now = Date.parse("2026-12-22T20:00:00Z");
const id = (n: number) => `raid${String(n).padStart(20, "0")}`;

describe("header and tab bar", () => {
  it("counts upcoming raids with no answer", () => {
    const raids = [{ id: id(1), at: "2026-12-23T00:00:00Z" }, { id: id(2), at: "2026-12-24T00:00:00Z" }, { id: id(3), at: "2026-12-20T00:00:00Z" }, { id: "wcl-1", at: "2026-12-25T00:00:00Z" }];
    expect(unansweredCount(raids, { [id(2)]: { status: "SIGNED_UP" } }, now)).toBe(1);
    expect(unansweredCount(null, {}, now)).toBe(0);
  });
  it("says when the app is offline", () => {
    expect(offlineLine({ stale: true, savedAt: now - 12 * 60_000 }, now, "en")).toBe("Offline · updated 12 min ago");
    expect(offlineLine({ stale: false, savedAt: now }, now, "en")).toBeNull();
    expect(offlineLine(null, now, "fr")).toBeNull();
  });
});
