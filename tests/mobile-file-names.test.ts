import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Windows reads "./DailyGifts" and "./dailyGifts" as one file. On 31 December 2026 DailyGifts.tsx beside dailyGifts.ts stopped
// the app's type check on the owner's PC, and with it an update for 1.3.1.
describe("app file names", () => {
  it("never differ only in capitals", () => {
    const names = readdirSync("mobile/src", { recursive: true, encoding: "utf8" }).map((file) => file.replace(/\\/g, "/"))
      .filter((file) => /\.tsx?$/.test(file)).map((file) => file.replace(/\.tsx?$/, ""));
    expect(names.length).toBeGreaterThan(100);
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const name of names) {
      const first = seen.get(name.toLowerCase());
      if (first !== undefined && first !== name) clashes.push(`${first} and ${name}`);
      seen.set(name.toLowerCase(), name);
    }
    expect(clashes).toEqual([]);
  });
});
