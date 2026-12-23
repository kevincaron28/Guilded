import { describe, expect, it } from "vitest";
import { START_LABEL, versionLine } from "./settingsView";
import { START_TABS, parseClock, parseStartTab } from "../prefsView";
import { WHATS_NEW } from "../whatsNew";

describe("Settings additions", () => {
  it("writes the version line", () => {
    expect(versionLine("en", "1.3.0", 41)).toBe("Guilded 1.3.0 (build 41)");
    expect(versionLine("en", "1.3.0", null)).toBe("Guilded 1.3.0");
    expect(versionLine("fr", undefined, 0)).toBe("Guilded ?");
  });
  it("reads stored preferences safely", () => {
    expect(parseStartTab("news")).toBe("news");
    expect(parseStartTab("bogus")).toBe("auto");
    expect(parseStartTab(null)).toBe("auto");
    expect(parseClock("24")).toBe("24");
    expect(parseClock("x")).toBe("auto");
    expect(START_TABS.every((tab) => START_LABEL[tab].en && START_LABEL[tab].fr)).toBe(true);
  });
  it("has every what's new line in both languages", () => {
    expect(WHATS_NEW.length).toBeGreaterThan(0);
    expect(WHATS_NEW.every((line) => line.en && line.fr)).toBe(true);
  });
});
