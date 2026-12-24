// The one-minute fight's settings: what is read back from the phone is always usable, and the crowd they give.
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, crowdThin, parsePrefs } from "./save";

describe("the fight's settings", () => {
  it("reads nothing, broken text and strange values as the defaults", () => {
    for (const text of [null, "", "{", "7", "[]", "null", '{"crowd":"huge","calm":"yes","cardTime":1}']) expect(parsePrefs(text)).toEqual(DEFAULT_PREFS);
  });
  it("keeps what was chosen", () => {
    expect(parsePrefs('{"crowd":"light","calm":true,"cardTime":true,"slow":true}')).toEqual({ crowd: "light", calm: true, cardTime: true, slow: true });
  });
  it("gives a lighter crowd when asked, and by itself only on a phone that ran a fight slowly", () => {
    expect(crowdThin(DEFAULT_PREFS)).toBe(100);
    expect(crowdThin({ ...DEFAULT_PREFS, slow: true })).toBe(55);
    expect(crowdThin({ ...DEFAULT_PREFS, crowd: "full", slow: true })).toBe(100);
    expect(crowdThin({ ...DEFAULT_PREFS, crowd: "light" })).toBe(55);
  });
});
