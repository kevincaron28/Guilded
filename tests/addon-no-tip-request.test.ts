import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Blizzard's UI Add-On Development Policy (https://us.forums.blizzard.com/en/wow/t/24534) keeps donation requests out of
// the game: they belong on the add-on's web page. The Settings page showed one until 24 December 2026. The tip link
// stays on CurseForge, the website, the bot's /help and the companion app.
const TIP_REQUEST = /ko-?fi\.com|kcaron\.top\/support|patreon|paypal|buymeacoffee|buy me a coffee|a coffee helps|donat(?:e|ion)/i;

function luaFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? luaFiles(path) : /\.(?:lua|toc|xml)$/i.test(name) ? [path] : [];
  });
}

describe("no tip request inside the game", () => {
  const files = luaFiles("addon");

  it("finds the addon files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("knows a tip request when it sees one", () => {
    expect("Guilded is free. A coffee helps pay for hosting: kcaron.top/support").toMatch(TIP_REQUEST);
  });

  it("no addon file asks for money", () => {
    const found = files.flatMap((file) => readFileSync(file, "utf8").split(/\r?\n/)
      .flatMap((line, index) => TIP_REQUEST.test(line) ? [`${file}:${index + 1}: ${line.trim().slice(0, 120)}`] : []));
    expect(found).toEqual([]);
  });
});
