import { describe, expect, it } from "vitest";
import { readTable } from "../../scripts/addon-locale.mjs";
import { addonSource } from "./harness.js";

// Owner rule since 9.5.0: the member reading the line is "tu". "vous" stays only where a line speaks to several people:
// the lines posted to the raid or group chat, and the notes about guildmates being online together.
const PLURAL = [
  "Bidding on %s: min %d GP",
  "Loot council on %s: answer in the Guilded popup",
  "Soft reserves are open%s",
  "%s costs %d GP.",
  "Then each rolls up to the number",
  "Roll winner: %s",
  "Ledgers differed: entries merge",
  "Ledger sync: entries from %s are not merged yet"
];

const french = readTable(addonSource("Locale.lua"), "FR") as Map<string, string>;
// "vous", its possessives, and the verb forms in -ez (not the words that only look like one).
const VOUS = /(?<!\p{L})(?:vous|votre|vos|vôtres?|veuillez|faites|dites|êtes)(?!\p{L})|(?<!\p{L})(?!(?:assez|chez|nez)(?!\p{L}))\p{L}+ez(?!\p{L})/iu;
const says = (text: string) => VOUS.test(text.replace(/rendez-vous/gi, ""));
const plural = (english: string) => PLURAL.some((start) => english.trimStart().startsWith(start));

describe("the addon's French", () => {
  it("says tu to the member", () => {
    const wrong = [...french].filter(([english, text]) => says(text) && !plural(english)).map(([english, text]) => `${english} => ${text}`);
    expect(wrong).toEqual([]);
  });

  it("keeps the plural for lines said to a whole group", () => {
    for (const start of PLURAL) {
      expect([...french].some(([english, text]) => english.trimStart().startsWith(start) && says(text)), start).toBe(true);
    }
  });
});
