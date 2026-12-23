import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.1.0", extra: { variant: "game" } } } }));
import { WHATS_NEW, minorOf, whatsNewFor, whatsNewLines, type WhatsNewEntry } from "./whatsNew";

const entries: WhatsNewEntry[] = [
  { version: "1.1", title: { en: "1.1", fr: "1.1" }, lines: [{ en: "a", fr: "a" }] },
  { version: "1.3", title: { en: "1.3", fr: "1.3" }, lines: [{ en: "b", fr: "b" }] }
];

describe("Trash Pull What's new card", () => {
  it("reads versions by major and minor", () => {
    expect(minorOf("1.1.0")).toEqual([1, 1]);
    expect(minorOf("1.10")).toEqual([1, 10]);
    expect(minorOf(undefined)).toBeNull();
    expect(minorOf("beta")).toBeNull();
  });

  it("never shows on a fresh install", () => {
    expect(whatsNewFor("1.1.0", null, false, entries)).toBeNull();
  });

  it("shows once after an update from 1.0 (no version stored yet, but progress on the phone)", () => {
    expect(whatsNewFor("1.1.0", null, true, entries)?.version).toBe("1.1");
    expect(whatsNewFor("1.1.0", "1.0.0", false, entries)?.version).toBe("1.1");
  });

  it("does not show again once seen, nor for a patch of the same version", () => {
    expect(whatsNewFor("1.1.0", "1.1.0", true, entries)).toBeNull();
    expect(whatsNewFor("1.1.2", "1.1.0", true, entries)).toBeNull();
  });

  it("shows the newest entry up to this version, skipping ones not out yet", () => {
    expect(whatsNewFor("1.2.0", "1.0.0", true, entries)?.version).toBe("1.1");
    expect(whatsNewFor("1.3.0", "1.0.0", true, entries)?.version).toBe("1.3");
    expect(whatsNewFor("1.3.0", "1.1.0", true, entries)?.version).toBe("1.3");
    expect(whatsNewFor("1.2.0", "1.1.0", true, entries)).toBeNull();
    expect(whatsNewFor("1.0.0", null, true, entries)).toBeNull();
    expect(whatsNewFor(null, null, true, entries)).toBeNull();
  });

  it("has a 1.1 entry of three to five bilingual lines", () => {
    const e = WHATS_NEW.find((x) => x.version === "1.1")!;
    expect(e.lines.length).toBeGreaterThanOrEqual(3);
    expect(e.lines.length).toBeLessThanOrEqual(5);
    for (const l of e.lines) { expect(l.en.length).toBeGreaterThan(0); expect(l.fr.length).toBeGreaterThan(0); expect(l.fr).not.toBe(l.en); }
    expect(whatsNewLines(e, "fr").lines[0]).toBe(e.lines[0]!.fr);
    expect(whatsNewLines(e, "en").title).toBe(e.title.en);
  });
});
