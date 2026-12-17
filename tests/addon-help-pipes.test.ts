import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// WoW reads "|" followed by a letter as an escape code in any chat line or tooltip: "|n" is a new line, "|r" ends a
// colour, "|t", "|k", "|h", "|a" open or close textures, hyperlinks and atlases. A help line such as
// "/gc market pvp|normal|rp" therefore printed "pvp" and "ormal" run together. Slash command help must write "||",
// which the game shows as one "|".
const ADDONS = ["GoldCandle", "Guilded", "GuildedDungeons", "GuildedDuels"];

function luaFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return luaFiles(path);
    return entry.name.endsWith(".lua") ? [path] : [];
  });
}

describe("slash command help in the addons", () => {
  it("escapes every | that sits between words", () => {
    const offenders: string[] = [];
    for (const addon of ADDONS) {
      for (const file of luaFiles(join("addon", addon))) {
        readFileSync(file, "utf8")
          .split(/\r?\n/)
          .forEach((line, index) => {
            if (/^\s*--/.test(line)) return;
            for (const literal of line.match(/"(?:[^"\\]|\\.)*"/g) ?? []) {
              // Only help text: a slash command in the string. Colour codes and data formats are left alone.
              if (!/\/g[a-z]*\b|Usage:/.test(literal) || /\|c[fF]{2}|\|H|\|T/.test(literal)) continue;
              if (/[A-Za-z0-9\]>)]\|(?!\|)[nrtTkKhHaA]/.test(literal.replace(/\|\|/g, ""))) {
                offenders.push(`${file}:${index + 1}: ${literal.slice(0, 80)}`);
              }
            }
          });
      }
    }
    expect(offenders).toEqual([]);
  });
});
