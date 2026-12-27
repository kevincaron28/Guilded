import { afterEach, describe, expect, it } from "vitest";
import { standingsToLua } from "../../companion/standings-format.mjs";
import { newLuaSession, type LuaSession } from "./harness.js";

// Dungeon stats (Modules/DungeonStats.lua): per-dungeon detail and guild comparison, computed
// from saved runs, shown on the season cards, a detail page and the guild board.
const sessions: LuaSession[] = [];
afterEach(() => { for (const s of sessions) s.close(); sessions.length = 0; });

const board = { id: "S2", season: "Season 2", status: "ACTIVE", ratingVersion: 6, detailsAvailable: false,
  rows: [{ name: "Officer", points: 1200 }, { name: "Tester", points: 900 }, { name: "Third", points: 300 }] };

// RFC runs: two counted for Tester (one completed, one abandoned), a faster one by Officer, and
// runs that must not count (a guest, an invalid run, another game edition, a run Tester barely saw).
const RUNS = `
  DB.dungeon = { runs = {
    r1 = { state="COMPLETED", name="Ragefire Chasm", durationSec=1200, startedAt=1000, endedAt=2200,
      encounters={ {id=1,name="Oggleflint",success=true,at=1300}, {id=2,name="Taragaman",success=true,at=1900} },
      players={ Tester={presentSec=1200,deaths=2}, Officer={presentSec=1200,deaths=0} } },
    r2 = { state="COMPLETED", name="Ragefire Chasm", durationSec=900, startedAt=5000, endedAt=5900,
      encounters={ {id=1,name="Oggleflint",success=true,at=5200}, {id=2,name="Taragaman",success=true,at=5800} },
      players={ Officer={presentSec=900,deaths=1}, Guest={presentSec=900} } },
    r3 = { state="COMPLETED", name="Ragefire Chasm", durationSec=600, startedAt=7000, endedAt=7600,
      encounters={ {id=1,name="Oggleflint",success=true,at=7100} }, players={ Guest={presentSec=600} } },
    r4 = { state="ABANDONED", name="Ragefire Chasm", startedAt=8000, endedAt=8300, players={ Tester={presentSec=300,deaths=1} } },
    r5 = { state="INVALID", name="Ragefire Chasm", durationSec=100, startedAt=9000, endedAt=9100, players={ Tester={deaths=9} } },
    r6 = { state="COMPLETED", name="Ragefire Chasm", gameEdition="classic-era", durationSec=500, startedAt=9500, endedAt=10000, players={ Tester={presentSec=500} } },
    r7 = { state="COMPLETED", name="Ragefire Chasm", durationSec=1000, startedAt=11000, endedAt=12000, players={ Tester={presentSec=100} } },
  } }`;

function setup(lang = "en") {
  const s = newLuaSession(); sessions.push(s);
  s.run(`NS={}; GuildedDB=nil; function UnitLevel() return 25 end`);
  for (const file of ["Core.lua", "Locale.lua", "Modules/Scores.lua", "Modules/SeasonDetails.lua", "Modules/DungeonStats.lua", "Modules/DungeonScorePanel.lua"]) s.load(file);
  s.run(`fire_event("PLAYER_LOGIN"); DB=NS.getDb()
    NS.getSettings = function() return { language = "${lang}" } end
    DB.roster.Officer={inGuild=true}; DB.roster.Third={inGuild=true}; DB.roster.Guest={inGuild=false}
    ${RUNS}`);
  s.run(standingsToLua({ updatedAt: "stamp", standings: [], dungeonBoard: board }));
  s.run(`DB.dungeonBoard=GuildedDungeonBoard
    local oldCreate = CreateFrame
    function CreateFrame(...)
      local f = oldCreate(...)
      f.shown = true
      f.CreateFontString = function() return CreateFrame() end
      f.CreateTexture = function() return CreateFrame() end
      f.SetText = function(self, text) self.text = text end
      f.GetText = function(self) return self.text end
      f.SetWidth = function(self, w) self.width = w end
      f.Show = function(self) self.shown = true end
      f.Hide = function(self) self.shown = false end
      f.IsShown = function(self) return self.shown end
      f.GetFrameLevel = function() return 1 end
      return f
    end
    TIP = {}
    GameTooltip = { SetOwner=function() TIP = {} end, Show=function() end, Hide=function() end,
      AddLine=function(_, t) TIP[#TIP+1]=t end, AddDoubleLine=function(_, a, b) TIP[#TIP+1]=a..": "..b end }
    P = NS.dungeonScorePanel.build(UIParent); P.mode = "season"; P:Refresh()
    -- The card frame showing a dungeon (turning to its page first).
    function CARD(name)
      local model = NS.dungeonScorePanel.model("Tester")
      for i, row in ipairs(model.cards) do
        if row.name == name then P.page = math.ceil(i / 8); P:Refresh(); return P.cards[(i - 1) % 8 + 1] end
      end
    end`);
  return s;
}

describe("dungeon stats", () => {
  it("computes your record and the guild's per dungeon from counted runs only", () => {
    const s = setup();
    s.run(`D = NS.dungeonStats.compute("Tester").list[1]`);
    expect(s.run("return D.name .. ' ' .. D.runs .. ' ' .. D.completed .. ' ' .. D.best .. ' ' .. math.floor(D.average)")).toBe("Ragefire Chasm 3 1 1200 1200");
    // Deaths: 2 + 1 over the two runs where your addon counted them.
    expect(s.run("return D.deaths .. '/' .. D.deathRuns")).toBe("3/2");
    // Guild: Officer 15:00 (the guest's 10:00 run does not count), you 20:00.
    expect(s.run("return D.guildBest.name .. ' ' .. D.guildBest.sec .. ' ' .. math.floor(D.guildAverage) .. ' #' .. D.rank .. '/' .. D.members .. ' ' .. D.topPercent")).toBe("Officer 900 1050 #2/2 100");
    expect(s.run("local t = {} for _, b in ipairs(D.bosses) do t[#t+1] = b.name .. '=' .. b.mine .. '/' .. b.guild end return table.concat(t, ',')"))
      .toBe("Oggleflint=300/200,Taragaman=900/800");
    expect(s.run("local t = NS.dungeonStats.compute('Tester').totals return t.runs .. ' ' .. t.completed .. ' ' .. t.dungeons")).toBe("3 1 1");
  });

  it("colours scores on the item-quality ladder and compares you with the board", () => {
    const s = setup();
    expect(s.run("return NS.dungeonStats.colorize(95, 0.95) .. NS.dungeonStats.colorize(10, 0.1)")).toBe("|cffff800095|r|cff9d9d9d10|r");
    expect(s.run("return NS.dungeonStats.boardLine(NS.dungeonStats.boardSummary(DB.dungeonBoard.rows, 'Tester'))"))
      .toBe("You: #2 of 3 (top 67%)  |  Guild best: Officer 1200  |  Average: 800");
    expect(s.run("return P.summary.text")).toContain("(#2 of 3, top 67%)");
    // The short form (a narrow pane) drops the guild best so the header stays on one line.
    expect(s.run("return NS.dungeonStats.boardLine(NS.dungeonStats.boardSummary(DB.dungeonBoard.rows, 'Tester'), true)"))
      .toBe("You: #2 of 3 (top 67%)  |  Average: 800");
  });

  it("puts runs and rank on the card and the full record in its tooltip", () => {
    const s = setup();
    s.run(`C = CARD("Ragefire Chasm")`);
    expect(s.run("return C.extra.text")).toBe("3 runs  #2/2");
    s.run(`C:GetScript("OnEnter")(C)`);
    const tip = s.run("return table.concat(TIP, '|')");
    expect(tip).toContain("Your runs: 3 (1 completed)");
    expect(tip).toContain("Best time: 20:00  (avg 20:00)");
    expect(tip).toContain("Deaths per run: 1.5");
    expect(tip).toContain("Guild best: 15:00 (Officer)");
    expect(tip).toContain("Your rank: #2 / 2");
    expect(tip).toContain("Click for details.");
  });

  it("opens a dungeon's detail page on click with tiles, bars and boss splits", () => {
    const s = setup();
    s.run(`C = CARD("Ragefire Chasm"); C:GetScript("OnMouseUp")(C, "LeftButton")`);
    expect(s.run("return tostring(P.detail.shown) .. ' ' .. P.detail.title.text")).toBe("true Ragefire Chasm");
    expect(s.run("return P.detail.tiles.best.value.text .. ' ' .. P.detail.tiles.runs.value.text .. ' ' .. P.detail.tiles.deaths.value.text")).toBe("20:00 1 / 3 1.5");
    expect(s.run("return P.detail.rank.text")).toBe("Your best is #2 of 2 guild members (top 100%).");
    // Bars: shorter is faster; the slowest of the three fills the track.
    expect(s.run("local b = P.detail.bars return (b.you.fill.width == b.you.width and 'full' or 'part') .. ' ' .. b.best.value.text .. ' ' .. b.average.value.text")).toBe("full 15:00 Officer 17:30");
    expect(s.run("local r = P.detail.splits[1] return r.name.text .. ' ' .. r.mine.text .. ' ' .. r.guild.text .. ' ' .. r.delta.text")).toBe("Oggleflint 5:00 3:20 |cffff6060+1:40|r");
    expect(s.run("return tostring(P.detail.splits[3].shown)")).toBe("false");
    // Cards are covered; Back (or another tab) returns to them.
    expect(s.run("return tostring(C.shown)")).toBe("false");
    s.run(`P.detail.back:GetScript("OnClick")(P.detail.back)`);
    expect(s.run("return tostring(P.detail.shown) .. ' ' .. tostring(C.shown)")).toBe("false true");
    s.run(`P.openDetail(C.row); P.setTab("board")`);
    expect(s.run("return tostring(P.detail.shown) .. ' ' .. tostring(P.detailCard)")).toBe("false false");
  });

  it("draws the guild board as a stats table with your row lit and the comparison line", () => {
    const s = setup();
    s.run(`P.setTab("board")`);
    expect(s.run("return NS.dungeonScorePanel.boardText(P)")).toBe("1. Officer - 1200\n2. Tester - 900\n3. Third - 300");
    const rows = "P.rankings.rows";
    expect(s.run(`return tostring(${rows}[1].lit.shown) .. tostring(${rows}[2].lit.shown)`)).toBe("falsetrue");
    expect(s.run(`return ${rows}[1].label.text`)).toContain("Officer");
    expect(s.run(`return ${rows}[1].points.text`)).toContain("1200");
    // This week's points and last season's score come from the same board relay; level from the live roster.
    s.run(`DB.dungeonBoard.week = { rows = { { name = "Officer", points = 150 } } }
      DB.dungeonBoard.history = { { season = "Season 1", status = "ENDED", rows = { { name = "Tester", points = 700 } } } }
      P.setTab("board")`);
    expect(s.run(`return ${rows}[1].week.text .. ' ' .. ${rows}[2].last.text`)).toBe("|cff7fdc7f+150|r 700");
    expect(s.run(`return ${rows}[1].last.text`)).toContain("-");
    expect(s.run(`return tostring(${rows}[4].shown) .. ' ' .. tostring(P.rankings.header.shown)`)).toBe("false true");
    expect(s.run("return P.nextLine.text")).toBe("You: #2 of 3 (top 67%)  |  Guild best: Officer 1200  |  Average: 800");
  });

  it("is translated in French, German and Spanish", () => {
    for (const [lang, title, back] of [["fr", "Temps par boss", "Retour"], ["de", "Bosszeiten", "Zurück"], ["es", "Tiempos por jefe", "Volver"]]) {
      const s = setup(lang);
      expect(s.run("return P.detail.splitTitle.text")).toBe(title);
      expect(s.run("return P.detail.back.text")).toBe(back);
    }
  });
});

// (10.0) Role grades page: the bot's best tanks, healers and DPS reach the addon as GuildedRoleBoards (companion standings file).
describe("role grades page", () => {
  it("reads the companion's role boards, colours grades like the website, and is empty without them", () => {
    const s = setup();
    expect(s.run(`return tostring(#NS.dungeonStats.roleRows("dps"))`)).toBe("0");
    s.run(standingsToLua({ updatedAt: "stamp", standings: [], roleBoards: {
      tank: [{ n: "Aye", c: "WARRIOR", g: 87.5, b: 99, d: 4 }], healer: [], dps: [{ n: "Zed", g: 100, b: 100, d: 3 }, { n: "", g: 1, b: 1, d: 3 }] } }));
    expect(s.run(`return tostring(#NS.dungeonStats.roleRows("dps")) .. tostring(#NS.dungeonStats.roleRows("healer"))`)).toBe("10");
    expect(s.run(`return table.concat(NS.dungeonStats.roleCells(1, NS.dungeonStats.roleRows("tank")[1]), ";")`))
      .toBe("1;Aye;|cffa335ee87.5|r;|cffe268a899|r;4");
    expect(s.run(`return NS.dungeonStats.gradeText(100) .. NS.dungeonStats.gradeText(10) .. NS.dungeonStats.gradeText(-1)`)).toBe("|cffe5cc80100|r|cff9d9d9d10|r");
  });

  // 27 Dec 2026 (in-game test of 10.4.0): "No graded members yet" was printed over the column titles.
  it("shows the column titles only above a list", () => {
    const s = setup();
    s.run(`TITLES = {}
      local function frame(text) local f = CreateFrame(); f.text = text; return f end
      NS.dungeonStats.buildRolePage(frame(), { newButton = function(_, text) return frame(text) end, at = function(f) return f end, width = 560,
        newLabel = function(_, text) local f = frame(text); if text == "Player" or text == "Grade" then TITLES[#TITLES + 1] = f end return f end })`);
    const titles = () => s.run(`return #TITLES .. tostring(TITLES[1].shown) .. tostring(TITLES[2].shown)`);
    expect(titles()).toBe("2falsefalse");
    s.run(standingsToLua({ updatedAt: "stamp", standings: [], roleBoards: { tank: [], healer: [], dps: [{ n: "Zed", g: 100, b: 100, d: 3 }] } }));
    s.run("NS.dungeonStats.refreshRolePage()");
    expect(titles()).toBe("2truetrue");
  });
});

// 27 Dec 2026 (in-game test of 10.4.0): the page inside the game's group finder.
describe("the small dungeons window", () => {
  const suggestion = (lang: string, perLetter: number) => {
    const s = setup(lang);
    s.run(`function VISIBLE(t) return (t:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end
      P.width = 440; P.nextLine.GetUnboundedStringWidth = function(self) return #VISIBLE(self.text) * ${perLetter} end
      local view = NS.dungeonScorePanel; local old = view.model
      view.model = function(...) local m = old(...); m.cards = { { name = "Temple of Atal'Hakkar (Sunken Temple)", dungeonKey = "109", instanceId = 109, guidance = { fit = "ok", targetSec = 3600, next = { durationSec = 3500, gain = 160 } } } }; return m end
      P:Refresh()`);
    return s.run("return VISIBLE(P.nextLine.text)");
  };
  it("keeps the best next improvement on one line: the hint goes first, then the second name", () => {
    expect(suggestion("en", 4)).toBe("Best next improvement: Temple of Atal'Hakkar (Sunken Temple) (+160). Hover for the scenario.");
    expect(suggestion("en", 6)).toBe("Best next improvement: Temple of Atal'Hakkar (Sunken Temple) (+160).");
    expect(suggestion("en", 7)).toBe("Best next improvement: Temple of Atal'Hakkar (+160).");
    expect(suggestion("fr", 6)).toContain("Temple of Atal'Hakkar (+160).");
  });

  it("gives every column of the guild board its room, and none overlaps the next", () => {
    const s = setup();
    for (const width of [408, 588]) {
      const ends = s.run(`local c = NS.dungeonScorePanel.boardColumns(${width}); local out, x = {}, 0
        for _, k in ipairs({ "name", "score", "week", "last", "level" }) do out[#out + 1] = tostring(c[k].x >= x and c[k].w >= 40); x = c[k].x + c[k].w end
        return table.concat(out, ",") .. "," .. tostring(x <= ${width})`);
      expect(ends).toBe("true,true,true,true,true,true");
    }
    expect(Number(s.run("return NS.dungeonScorePanel.boardColumns(408).last.w"))).toBeGreaterThanOrEqual(70);
  });
});
