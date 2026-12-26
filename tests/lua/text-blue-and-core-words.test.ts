import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { readTable } from "../../scripts/addon-locale.mjs";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

// WCAG contrast against the panels' navy: 4.5 is the least for small text.
const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => [0, 2, 4].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe("blue text on the navy panels (SP8)", () => {
  it("turns the game's Shaman blue into a readable one and leaves every other colour alone", () => {
    session = newLuaSession();
    session.run("NS = {}");
    session.load("Util.lua");
    const blue = session.run("return NS.util.TEXT_BLUE");
    expect(contrast("0070dd", "0d1220")).toBeLessThan(4.5);
    expect(contrast(blue, "0d1220")).toBeGreaterThan(6);
    expect(session.run(String.raw`local r, g, b = NS.util.textRGB(0, 0.44, 0.87) return string.format("%02x%02x%02x", math.floor(r * 255 + 0.5), math.floor(g * 255 + 0.5), math.floor(b * 255 + 0.5))`)).toBe(blue);
    expect(session.run(String.raw`return NS.util.textHex("ff0070dd") .. " " .. NS.util.textHex("ff0070de") .. " " .. NS.util.textHex("ffc79c6e")`)).toBe(`ff${blue} ff${blue} ffc79c6e`);
    expect(session.run(String.raw`return table.concat({ NS.util.textRGB(0.78, 0.61, 0.43) }, " ") .. " " .. tostring(NS.util.textRGB(nil)) .. " " .. tostring(NS.util.textHex(nil))`)).toBe("0.78 0.61 0.43 nil nil");
  });
});

describe("one word for a raid core in each language (SP5, SP6)", () => {
  const source = readFileSync("addon/Guilded/Locale.lua", "utf8");
  it.each([["FR", /noyau/i], ["DE", /raid-?kern|kern-/i], ["ES", /n\u00facleo/i]] as const)("%s", (lang, old) => {
    const wrong = [...readTable(source, lang)].filter(([key, text]) => /\bcores?\b/i.test(key) && old.test(text));
    expect(wrong).toEqual([]);
  });
  it("French says core, and groupe only for the game's own group", () => {
    const french = [...readTable(source, "FR")];
    expect(french.filter(([key, text]) => /groupes? de raid/i.test(text) && !/raid group/i.test(key))).toEqual([]);
    expect(french.filter(([key, text]) => /\bcores?\b/i.test(key) && /groupe/i.test(text) && !/group/i.test(key))).toEqual([]);
  });
});
