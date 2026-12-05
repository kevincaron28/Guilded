import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readTable } from "../../scripts/addon-locale.mjs";
import { luaStrings, trimLocale } from "../../scripts/trim-locale.mjs";
import * as duels from "../../scripts/build-duels-addon.mjs";
import * as dungeons from "../../scripts/build-dungeons-addon.mjs";
import { addonSource, newLuaSession } from "./harness.js";

// The standalone addons ship only the translations their own files can ask for (scripts/trim-locale.mjs).
const full = addonSource("Locale.lua").replace(/\r\n/g, "\n");

describe("trimming Locale.lua", () => {
  it("drops only the keys it is told to, in the tables, the language blocks and the later lines", () => {
    const source = [
      "local _, ns = ...",
      "local FR = {",
      '  ["end"] = "fin", ["Gone"] = "parti",',
      '  ["Also gone"] = "aussi",',
      "}",
      "local DE = {",
      '  ["Gone"] = "weg",',
      "}",
      "",
      'FR["Gone too"] = "parti aussi"',
      'FR["Kept " .. "joined"] = "gardee"',
      "ns.FR = FR"
    ].join("\n");
    const trimmed = trimLocale(source, (key: string) => /gone/i.test(key));
    expect(trimmed).not.toMatch(/Gone|gone/);
    expect(trimmed).toContain('["end"] = "fin",');
    expect(trimmed).toContain("local DE = {\n}\n\n");
    expect(trimmed).toContain('FR["Kept " .. "joined"] = "gardee"');
    expect(luaStrings([trimmed]).has("Kept joined")).toBe(true);
  });

  for (const [name, addon] of [["GuildedDuels", duels], ["GuildedDungeons", dungeons]] as const) {
    it(`keeps every translation ${name} can ask for, and is much smaller`, () => {
      const copy = readFileSync(addon.copyPath("Locale.lua"), "utf8").replace(/\r\n/g, "\n");
      const own = luaStrings(addon.tocFiles().filter((file: string) => !file.endsWith("Locale.lua"))
        .map((file: string) => readFileSync(new URL(`../../addon/${name}/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")));
      for (const language of ["FR", "DE", "ES"]) {
        const before = readTable(full, language) as Map<string, string>, after = readTable(copy, language) as Map<string, string>;
        const asked = [...before].filter(([key]) => own.has(key));
        expect(asked.length).toBeGreaterThan(50);
        for (const [key, text] of asked) expect(after.get(key), `${language}: ${key}`).toBe(text);
      }
      expect(copy.length).toBeLessThan(full.length / 3);
      // It still loads and translates.
      const s = newLuaSession();
      try {
        s.run(`NS = {}; function GetLocale() return "frFR" end; loadaddon("${name}", [=====[${copy}]=====], NS)`);
        expect(s.run(`return NS.language() .. ":" .. NS.L("Achievements") .. NS.L("not a key")`)).toMatch(/^fr:.+not a key$/);
      } finally { s.close(); }
    });
  }
});
