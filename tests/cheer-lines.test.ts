import { beforeEach, describe, expect, it } from "vitest";
import { ENGLISH_LINES } from "../src/services/cheer-en.js";
import { cheerLine } from "../src/services/cheer-lines.js";
import { allVariants, variantCount, type VoiceEvent } from "../src/services/fr-quebec-voice.js";
import { AVOID_LAST, forgetPicks, onPick, pickIndex, restorePicks, type Picked } from "../src/services/line-picker.js";

const EVENTS = Object.keys(ENGLISH_LINES) as VoiceEvent[];
const holes = (line: string) => [...new Set(line.match(/\{\w+\}/g) ?? [])].sort().join(" ");

beforeEach(() => forgetPicks());

describe("line pools", () => {
  it("gives every line of an event the same placeholders, in both languages", () => {
    for (const event of EVENTS) {
      const french = allVariants().filter(variant => variant.event === event).flatMap(variant => [variant.swear, variant.clean]);
      const expected = holes(french[0]!);
      for (const line of french) expect(holes(line), line).toBe(expected);
      // English anniversaries need no "an/ans" word.
      for (const line of ENGLISH_LINES[event]) expect(holes(line), line).toBe(event === "anniversary" ? "{name} {years}" : event === "welcome" ? "{guild} {mention}" : expected);
    }
  });
  it("always says a record is a record", () => {
    const french = allVariants().filter(line => line.event === "guildRecord" || line.event === "personalBest").map(line => line.clean);
    for (const line of [...french, ...ENGLISH_LINES.guildRecord, ...ENGLISH_LINES.personalBest]) expect(line).toMatch(/record|best|temps/i);
  });
  it("offers more than the old lines for the congratulations people see most", () => {
    for (const event of ["promotion", "achievement", "mvp", "weeklyMvp", "top3", "welcome", "guildRecord"] as const) {
      expect(ENGLISH_LINES[event].length, event).toBeGreaterThanOrEqual(10);
      expect(variantCount(event), event).toBeGreaterThanOrEqual(10);
    }
  });
  it("has no repeated line", () => {
    for (const event of EVENTS) expect(new Set(ENGLISH_LINES[event]).size, event).toBe(ENGLISH_LINES[event].length);
    expect(new Set(allVariants().map(variant => `${variant.event}:${variant.clean}`)).size).toBeGreaterThan(200);
  });
});

describe("the picker", () => {
  it("never reuses one of the last few lines of a server and kind", () => {
    const used: number[] = [];
    for (let i = 0; i < 200; i++) {
      const index = pickIndex("g1|en:promotion", `member-${i}`, 17);
      expect(used.slice(-AVOID_LAST)).not.toContain(index);
      used.push(index);
    }
    expect(new Set(used).size).toBe(17);
  });
  it("alternates even a pool of two, and keeps the line of a known occurrence", () => {
    const a = pickIndex("g1|en:x", "a", 2), b = pickIndex("g1|en:x", "b", 2);
    expect(b).not.toBe(a);
    expect(pickIndex("g1|en:x", "a", 2)).toBe(a);
  });
  it("remembers each server apart", () => {
    expect(pickIndex("g2|en:promotion", "same", 17)).toBe(pickIndex("g1|en:promotion", "same", 17));
  });
  it("saves what it picked and takes it back after a restart", () => {
    const saved = new Map<string, Picked[]>();
    onPick((slot, picks) => saved.set(slot, picks));
    const before = Array.from({ length: 6 }, (_, i) => pickIndex("g1|en:mvp", `week-${i}`, 12));
    forgetPicks();
    restorePicks([...saved].map(([slot, picks]) => ({ slot, picks })));
    expect(pickIndex("g1|en:mvp", "week-2", 12)).toBe(before[2]);
    expect(before.slice(-AVOID_LAST)).not.toContain(pickIndex("g1|en:mvp", "week-new", 12));
  });
  it("fills a line in the server's language", () => {
    const line = cheerLine("en", "promotion", "k", { who: "<@1>", rank: "Officer" }, "g1");
    expect(line).toContain("<@1>");
    expect(line).toContain("Officer");
    expect(line).not.toMatch(/\{\w+\}/);
    expect(cheerLine("fr", "donation", "k", { who: "Kev" }, "g1")).toContain("Kev");
  });
});
