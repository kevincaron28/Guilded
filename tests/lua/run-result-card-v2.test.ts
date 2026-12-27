import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
let session: LuaSession | undefined;
afterEach(() => session?.close());

// 9.3.5: the in-game result card's party table (level, guild, +gain, season total) from GuildedDungeonCards, written by the companion.
const FRAME_SETUP = `NS = {}; COMBAT = false; LOCKED = false; LABELS = {}; HEIGHTS = {}; SHOWN = 0; VISIBLE = false; SCROLL_TOP = nil
  InCombatLockdown = function() return LOCKED end
  UnitAffectingCombat = function() return COMBAT end
  local original = CreateFrame
  CreateFrame = function(kind, name, ...)
    local frame = original(kind, name, ...)
    frame.CreateTexture = function() return setmetatable({}, {__index=function() return function() end end}) end
    frame.CreateFontString = function()
      local label = setmetatable({}, {__index=function() return function() end end})
      label.SetText = function(self, text) self.text = text end
      label.Show = function(self) self.shown = true end
      label.Hide = function(self) self.shown = false end
      label.GetStringHeight = function() return 100 end
      LABELS[#LABELS + 1] = label
      return label
    end
    if name == "GuildedRunResults" then
      RESULT_FRAME = frame
      frame.SetSize = function() end
      frame.SetHeight = function(_, h) HEIGHTS[#HEIGHTS + 1] = h end
      frame.Show = function() SHOWN = SHOWN + 1; VISIBLE = true end
      frame.Hide = function() VISIBLE = false end
      frame.IsShown = function() return VISIBLE end
    end
    return frame
  end`;
const RUN = 'RUN = {id="QG-1",name="Ragefire Chasm",state="COMPLETED",durationSec=1105,encounters={},players={Aldric={class="WARRIOR",role="TANK",deaths=0}}}';
const shownText = () => session!.run('local out = {} for _, l in ipairs(LABELS) do if l.shown then out[#out+1] = l.text end end return table.concat(out, "|")');

describe("result card v2 party table", () => {
  it("shows level, guild, +gain and season total when the receipt data is there, five players at most", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    session.run(RUN);
    session.run(String.raw`GuildedDungeonCards = { ["QG-1"] = {
      { n = "Aldric", l = 24, g = "Qu\195\169bec Gold", a = 36, t = 412 }, { n = "Brenna", l = 23, g = "Qu\195\169bec Gold", a = 0, t = 388 },
      { n = "Cedric", l = 24 }, { n = "Dara", a = 12, t = 57 }, { n = "Edric" }, { n = "Sixth", l = 5 } } }`);
    session.run("NS.runResults.show(RUN)");
    const text = shownText();
    expect(text).toContain("Lv|Guild|This run|Season");
    expect(text).toContain("Aldric");
    expect(text).toContain("24|Qu\u00e9bec Gold|");
    expect(text).toContain("+36");
    expect(text).toContain("412");
    expect(text).toContain("+0");
    expect(text).toContain("388");
    expect(text).not.toContain("Sixth");
    // Taller card for the table, details opening adds the usual extra.
    expect(session.run("return HEIGHTS[#HEIGHTS]")).toBe("372");
  });
  it("shows exactly today's card without the receipt data", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    session.run(RUN);
    session.run("NS.runResults.show(RUN)");
    expect(shownText()).not.toContain("This run");
    expect(session.run("return HEIGHTS[#HEIGHTS]")).toBe("276");
    expect(session.run("return tostring(NS.runResults.cardRows(RUN))")).toBe("nil");
    // A table of another run, or junk, is not this run's data.
    session.run('GuildedDungeonCards = { ["OTHER"] = { { n = "X", l = 1 } }, ["QG-1"] = "junk" }');
    expect(session.run("return tostring(NS.runResults.cardRows(RUN))")).toBe("nil");
  });
  it("leaves the table out of a card that gets the data later and does nothing in combat", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    session.run(RUN);
    session.run("NS.runResults.show(RUN)");
    expect(session.run("return SHOWN")).toBe("1");
    session.run('GuildedDungeonCards = { ["QG-1"] = { { n = "Aldric", l = 24, a = 3, t = 9 } } }; COMBAT = true');
    session.run("NS.runResults.checkCards()");
    expect(session.run("return SHOWN")).toBe("1"); // in combat: nothing redrawn
    expect(shownText()).not.toContain("This run");
    session.run('COMBAT = false; NS.runResults.checkCards()');
    expect(session.run("return SHOWN")).toBe("2"); // out of combat: the card on screen is redrawn with the table
    expect(shownText()).toContain("This run");
    session.run("NS.runResults.checkCards()");
    expect(session.run("return SHOWN")).toBe("2"); // and only once
  });
  it("labels the columns in French, German and Spanish and keeps blanks blank", () => {
    session = newLuaSession(); session.run("NS = {}"); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    session.run('GetLocale = function() return "frFR" end');
    expect(session.run('return table.concat(NS.runResults.cardHeader(), "|")')).toBe("|Niv|Guilde|Cette run|Saison");
    session.run('GetLocale = function() return "deDE" end');
    expect(session.run('return table.concat(NS.runResults.cardHeader(), "|")')).toBe("|Stufe|Gilde|Dieser Lauf|Saison");
    session.run('GetLocale = function() return "esES" end');
    expect(session.run('return table.concat(NS.runResults.cardHeader(), "|")')).toBe("|Nv|Hermandad|Esta partida|Temporada");
    expect(session.run('local c = NS.runResults.cardCells({ n = "Edric|cffff0000" }); return c[2] .. "|" .. c[3] .. "|" .. c[4] .. "|" .. c[5] .. "|" .. c[1]')).toBe("|||||cffffd36aEdriccffff0000|r");
  });
  it("gives a simulated run a sample table for /gdg results", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    session.run('NS.runResults.simCard("SIM-1")');
    expect(session.run('return NS.runResults.cardRows({id="SIM-1",test=true})[1].n')).toBe("Tester One");
    expect(session.run('return tostring(NS.runResults.cardRows({id="SIM-1"}))')).toBe("nil"); // never for a real run
    session.run('NS.runResults.remove("SIM-1")');
    expect(session.run('return tostring(NS.runResults.cardRows({id="SIM-1",test=true}))')).toBe("nil");
  });
});

describe("role grade on the result card (10.0)", () => {
  it("colours the grade beside the name like the website, and shows nothing without one", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua");
    expect(session.run('return NS.runResults.cardCells({ n = "Kev", r = 87 })[6]')).toBe("|cffa335ee87|r");
    expect(session.run('return NS.runResults.cardCells({ n = "Kev", r = 100 })[6]')).toBe("|cffe5cc80100|r");
    expect(session.run('return NS.runResults.cardCells({ n = "Kev" })[6]')).toBe("");
    expect(session.run('return NS.runResults.cardCells({ n = "Kev", e = 62 })[6]')).toBe("~|cff0070ff62|r");
    expect(session.run('return tostring(NS.runResults.gradeText(140))')).toBe("nil");
  });
  it("gives the grade its own column, so a long name cannot push it off the card, and none without a grade", () => {
    session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua"); session.run(RUN);
    session.run('GuildedDungeonCards = { ["QG-1"] = { { n = "Lebowski Holyroller", l = 57, e = 62 }, { n = "Bob", l = 57, r = 81 } } }; NS.runResults.show(RUN)');
    expect(shownText()).toContain("Grade");
    expect(shownText().split("|cffffd36aLebowski Holyroller|r")).toHaveLength(2);
    expect(shownText()).toContain("~|cff0070ff62|r");
    session.run('GuildedDungeonCards = { ["QG-1"] = { { n = "Lebowski Holyroller", l = 57 } } }; NS.runResults.show(RUN)');
    expect(shownText()).not.toContain("Grade");
  });
});

// 26 December 2026: a run without a role grade says why, instead of nothing.
describe("why a run has no role grade", () => {
  const ME = String.raw`NS.playerName = function() return "Holy Roller" end; NS.normalizeName = function(n) return n end
    RUN = { id = "QG-9", name = "Sunken Temple", state = "COMPLETED", durationSec = 4800, encounters = {}, gameEdition = "forever", meterSec = 900, integrity = { observer = "Holy Roller" },
      players = { ["Holy Roller"] = { class = "PALADIN", role = "HEALER", deaths = 0 } } }`;
  const load = () => { session = newLuaSession(); session.run(FRAME_SETUP); session.load("Locale.lua"); session.load("Modules/RunResults.lua"); session.run(ME); };
  const note = (rows = "nil", run = "RUN") => session!.run(`return tostring(NS.runResults.gradeNote(${run}, ${rows}))`);
  it("tells how many more runs of the role are needed, from the bot's row", () => {
    load();
    expect(note('{ { n = "Holy Roller", w = 6 } }')).toBe("No role grade yet (Healer): this dungeon needs 6 more runs of that role this season, all guilds counted.");
    expect(note('{ { n = "Someone Else", w = 6 } }')).toBe("nil"); // another player's row says nothing about you
    expect(note('{ { n = "Holy Roller", r = 71 } }')).toBe("nil");
    // An early grade, yours or a groupmate's beside your full one: the line says what the ~ means. Your own missing grade comes first.
    expect(note('{ { n = "Holy Roller", e = 62 } }')).toContain("~ Early grade: fewer than 20 runs");
    expect(note('{ { n = "Holy Roller", r = 71 }, { n = "Tank", e = 40 } }')).toContain("~ Early grade");
    expect(note('{ { n = "Holy Roller", w = 6 }, { n = "Dps", e = 40 } }')).toContain("6 more runs");
    expect(note()).toBe("nil"); // the meter was read and the bot has not answered yet
  });
  it("says when the game's meter gave no numbers, before the bot answers too, and only for a run this PC recorded", () => {
    load();
    expect(note('{ { n = "Holy Roller", w = 0 } }')).toContain("gave no numbers");
    session!.run("RUN.meterSec = nil");
    expect(note()).toContain("gave no numbers");
    session!.run('RUN.integrity.observer = "Friend"');
    expect(note()).toBe("nil");
    session!.run('RUN.integrity.observer = "Holy Roller"; RUN.state = "ABANDONED"');
    expect(note()).toBe("nil");
    session!.run('RUN.state = "COMPLETED"; RUN.gameEdition = "retail"');
    expect(note()).toBe("nil");
  });
  it("makes room for the line on the card and takes it away with the grade", () => {
    load();
    session!.run('GuildedDungeonCards = { ["QG-9"] = { { n = "Holy Roller", l = 57, w = 6 } } }; NS.runResults.show(RUN)');
    expect(session!.run("return HEIGHTS[#HEIGHTS]")).toBe("402");
    expect(session!.run('local out = "" for _, l in ipairs(LABELS) do if l.text and string.find(l.text, "6 more runs", 1, true) then out = "yes" end end return out')).toBe("yes");
    session!.run('GuildedDungeonCards["QG-9"][1] = { n = "Holy Roller", l = 57, r = 71 }; NS.runResults.checkCards()');
    expect(session!.run("return HEIGHTS[#HEIGHTS]")).toBe("372");
  });
});
