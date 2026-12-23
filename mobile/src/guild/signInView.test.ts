import { describe, expect, it } from "vitest";
import { SIGN_IN_WORDS, siw, timeLeft } from "./signInView";

describe("sign-in additions", () => {
  it("shows the time left on the code", () => {
    const now = Date.parse("2026-12-22T20:00:00Z");
    expect(timeLeft("2026-12-22T20:04:12Z", now)).toBe("4:12");
    expect(timeLeft("2026-12-22T20:00:00Z", now)).toBeNull();
    expect(timeLeft("not a date", now)).toBeNull();
  });
  it("has every line in both languages", () => {
    expect(Object.values(SIGN_IN_WORDS).every((v) => v.en && v.fr)).toBe(true);
    expect(siw("en", "expiresIn", { time: "1:00" })).toBe("Expires in 1:00");
  });
});
