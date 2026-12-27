import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gameVersionIds, gameVersionNames } from "../scripts/release/game-versions.mjs";

describe("CurseForge game versions of an upload", () => {
  const versions = [{ id: 11, name: "1.60.1", gameVersionTypeID: 1 }, { id: 12, name: "1.60.2", gameVersionTypeID: 1 }, { id: 13, name: "1.15.9" }, { id: 14, name: "1.15.9" }];

  it("reads one name or several with commas", () => {
    expect(gameVersionNames("1.60.1")).toEqual(["1.60.1"]);
    expect(gameVersionNames(" 1.60.1, 1.60.2 ,1.60.1")).toEqual(["1.60.1", "1.60.2"]);
    expect(() => gameVersionNames(" , ")).toThrow(/missing/);
  });

  it("finds every id, and refuses a name CurseForge has not or has twice", () => {
    expect(gameVersionIds(["1.60.1", "1.60.2", "1.60.1"], versions)).toEqual({ "1.60.1": 11, "1.60.2": 12 });
    expect(() => gameVersionIds(["1.60.1", "1.60.9"], versions)).toThrow(/1\.60\.9, found 0/);
    expect(() => gameVersionIds(["1.15.9"], versions)).toThrow(/found 2/);
  });

  it("files GoldCandle and Forever's zips under every client their file lists", () => {
    const script = readFileSync("scripts/curseforge-upload.mjs", "utf8");
    const names = gameVersionNames(script.match(/forever: "([^"]+)"/)[1]);
    const interfaces = names.map(name => { const [a, b, c] = name.split(".").map(Number); return a * 10000 + b * 100 + c; });
    const toc = readFileSync("addon/GoldCandle/GoldCandle.toc", "utf8").match(/^## Interface: (.+)$/m)[1].split(",").map(Number);
    expect(interfaces).toEqual(toc);
    const forever = readFileSync("scripts/build-addon-editions.mjs", "utf8").match(/forever: \[([^\]]+)\]/)[1].split(",").map(Number);
    expect(interfaces).toEqual(forever);
  });
});
