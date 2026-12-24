import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Screen polish (24 December 2026): buttons as wide as their translated words, days in the player's language.
let s: LuaSession | null = null;
afterEach(() => { s?.close(); s = null; });
const util = () => {
  s = newLuaSession();
  s.run(`NS = { L = function(text) return ({ Fri = "Ven", Dec = "d\\195\\169c." })[text] or text end }`);
  s.load("Util.lua");
  return s;
};

describe("Util.lua: words that fit", () => {
  it("widens a button for a long word and never makes it narrower than asked", () => {
    const button = (words: number) => util().run(`local w; local b = { SetWidth = function(_, v) w = v end, GetFontString = function() return { GetStringWidth = function() return ${words} end } end }
      return tostring(NS.util.fitButton(b, 76)) .. ":" .. tostring(w)`);
    expect(button(30)).toBe("76:76");
    expect(button(80.4)).toBe("105:105");
  });
  it("keeps the asked width when the client cannot measure the words", () => {
    expect(util().run(`local w; NS.util.fitButton({ SetWidth = function(_, v) w = v end }, 90); return tostring(w)`)).toBe("90");
  });
  it("writes a raid's day and hour with the player's own day and month names", () => {
    expect(util().run(`function date(format) return ({ ["%a"] = "Fri", ["%d"] = "25", ["%b"] = "Dec", ["%H:%M"] = "20:00" })[format] end; return NS.util.dayText(1)`)).toBe("Ven 25 d\u00e9c. 20:00");
  });
});
