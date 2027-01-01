import { afterEach, describe, expect, it } from "vitest";
import { addonSource, newLuaSession, type LuaSession } from "./harness.js";

// Builds the real tools window (Modules/Minimap.lua) against frames that answer
// with plausible values, to catch errors in the layout code and check who
// sees which tab and what the Home page says.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const RICH_FRAMES = String.raw`
  local numbers = { GetWidth = 100, GetHeight = 100, GetEffectiveScale = 1, GetFrameLevel = 1, GetLeft = 0, GetTop = 0, GetRight = 100, GetBottom = 0, GetStringWidth = 50 }
  function CreateFrame(_, frameName, parent)
    local f = { scripts = {}, shown = false, text = "", children = {}, points = {}, frameName = frameName }
    if parent and type(parent.children) == "table" then table.insert(parent.children, f) end
    setmetatable(f, { __index = function(_, k)
      if numbers[k] then return function() return numbers[k] end end
      if k == "GetText" then return function(self) return self.text end end
      if k == "SetText" then return function(self, v) self.text = v or "" end end
      if k == "Show" then return function(self) self.shown = true end end
      if k == "Hide" then return function(self) self.shown = false end end
      if k == "IsShown" then return function(self) return self.shown end end
      if k == "HasFocus" or k == "GetChecked" or k == "IsVisible" then return function() return false end end
      if k == "GetCenter" then return function() return 0, 0 end end
      if k == "CreateFontString" or k == "CreateTexture" then return function() return CreateFrame() end end
      return function(self) return self end
    end })
    f.SetScript = function(self, name, fn) self.scripts[name] = fn end
    f.GetScript = function(self, name) return self.scripts[name] end
    f.HookScript = function(self, name, fn) self.scripts[name] = self.scripts[name] or fn end
    f.GetChildren = function(self) return unpack(self.children) end
    f.SetFrameLevel = function(self, level) self.level = level end
    f.GetFrameLevel = function(self) return rawget(self, "level") or 1 end
    f.SetScrollChild = function(self, child) self.scrollChild = child end
    f.SetScale = function(self, scale) self.scale = scale end
    f.ClearAllPoints = function(self) self.points = {} end
    f.SetPoint = function(self, ...) table.insert(self.points, {...}) end
    f.SetSize = function(self, width, height) self.width = width; self.height = height end
    f.SetWidth = function(self, width) self.width = width end
    f.SetHeight = function(self, height) self.height = height end
    f.SetVerticalScroll = function(self, value) self.verticalScroll = value end
    f.GetVerticalScroll = function(self) return rawget(self, "verticalScroll") or 0 end
    -- Like the game's scrollbar: starts with a stale (short) range, clamps to it and snaps to its step,
    -- and moves its frame when its value changes.
    f.ScrollBar = {
      step = 1, max = 0,
      Show = function(self) self.shown = true end, Hide = function(self) self.shown = false end,
      SetValueStep = function(self, v) self.step = v end,
      SetMinMaxValues = function(self, a, b) self.min = a; self.max = b end,
      GetMinMaxValues = function(self) return self.min or 0, self.max end,
      SetValue = function(self, v)
        v = math.max(self.min or 0, math.min(self.max, v))
        v = math.floor(v / self.step + 0.5) * self.step
        self.value = v
        f:SetVerticalScroll(v)
      end,
    }
    FRAMES[#FRAMES + 1] = f
    return f
  end
  Minimap = CreateFrame()
  UIParent = CreateFrame()
  GameTooltip = CreateFrame()
  UISpecialFrames = {}
  function UnitIsPlayer() return true end
`;

function openWindow(rank: number, extraLua = "", extraFiles: string[] = []): LuaSession {
  session = newLuaSession();
  session.run(RICH_FRAMES);
  session.run(String.raw`
    GuildedDB = nil; NS = {}
    MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetGuildInfo() return "Alpha", "Rank", ${rank} end
    ${extraLua}
  `);
  for (const file of ["Core.lua", "Compat.lua", "Modules/Sync.lua", "Modules/SyncNow.lua", "Modules/LootRoll.lua", "Modules/ConsumableData.lua", "Modules/Consumables.lua", "Modules/Ready.lua", ...extraFiles, "Modules/NativeUI.lua", "Modules/StandingsTable.lua", "Modules/LootAnswers.lua", "Modules/Minimap.lua"]) session.load(file);
  session.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); NS.commandHandlers["menu"]()`);
  return session;
}

// 9.6.8: a stand-in dungeons panel. The real one is tested in dungeon-season-ui; here only where its page lives.
const DUNGEON_PANEL = String.raw`NS.dungeonScorePanel = { open = function(mode) openedMode = mode end }
  NS.dungeonScorePanel.embed = function(page)
    if NS.dungeonScorePanel.embedded then return NS.dungeonScorePanel.embedded end -- one pane, like the real embed
    PANE = { shown = false, refreshed = 0, Show = function(self) self.shown = true end, Hide = function(self) self.shown = false end,
      IsShown = function(self) return self.shown end, Refresh = function(self) self.refreshed = self.refreshed + 1 end, setTab = function(tab) PANE.tab = tab end }
    NS.dungeonScorePanel.embedded = PANE
    return PANE
  end
  -- These mock frames do not run OnShow by themselves: the current page's is run by hand.
  function SHOW_PAGE() local t = NS.windowState().tabs[NS.windowState().currentTab]; if t.page.scripts.OnShow then t.page.scripts.OnShow(t.page) end end
  function GP() for _, f in ipairs(FRAMES) do if f.frameName == "GuildedPanel" then return f end end end`;

const visibleTabs = (s: LuaSession) => s.run(`local n = {}; for _, t in ipairs(NS.windowState().tabs) do if t.visible then n[#n + 1] = t.name end end; return table.concat(n, ",")`);
// The standings table's rows in view: "1|Kev|4.00|80|10|" (rank, name, PR, EP, GP, last raid).
const standingsRows = (s: LuaSession) => s.run(`local out = {} for _, r in ipairs(NS.standingsTable.rows) do if r.shown ~= false then out[#out + 1] = table.concat({ r.rank.text, r.name.text, r.pr.text, r.ep.text, r.gp.text, r.last.text }, "|") end end return table.concat(out, "\\n")`);
// The bids or council answers in view on the Loot or Council page: "1 Seria off-spec PR 0.00" per row.
const lootRows = (s: LuaSession, board: string) => s.run(`local out = {} for _, r in ipairs(NS.windowState().${board}.rows) do if r.shown ~= false then out[#out + 1] = table.concat({ r.rank.text, r.name.text, r.answer.text, r.pr.text }, " ") end end return table.concat(out, "\\n")`);
const homeText = (s: LuaSession, field: string) => s.run(`return NS.windowState().${field}.text`);

describe("standalone games host window", () => {
  it("builds without Guilded and starts a lobby through its actual button", () => {
    session = newLuaSession(); const s = session;
    s.run(RICH_FRAMES);
    s.run(`NS={}; function IsInGroup() return true end`);
    for (const file of ["Locale.lua", "Questions.lua", "Core.lua", "Window.lua"]) {
      s.run(`loadaddon("GuildedGames", [====[${addonSource(`../GuildedGames/${file}`)}]====], NS)`);
    }
    s.run(`NS.open(); for _, f in ipairs(FRAMES) do if f.text=="High roll" then f.scripts.OnClick(f); break end end`);
    expect(s.run(`return NS.state().game..":"..NS.state().phase`)).toBe("high:JOINING");
    // The window shows readable names, not the internal keys ("high - JOINING").
    expect(s.run(`return NS.L("high") .. " - " .. NS.L("JOINING")`)).toBe("High roll - Joining");
    expect(s.run(`return tostring(NS.util)..":"..tostring(GuildedDB)`)).toBe("nil:nil");
    s.run(`NS.cancel(); function InCombatLockdown() return true end; NS.open()`);
    expect(s.chat().join("\n")).toContain("after combat");
  });
});

describe("the five member tabs", () => {
  const shownGroups = (s: LuaSession) => s.run(`local n = {}; for _, g in ipairs({ "Home", "Guild", "Layer", "Dungeons", "Crafting", "Raids", "Settings" }) do local b = NS.windowState().groupButtons[g]; if b and b.shown then n[#n + 1] = g end end; return table.concat(n, ",")`);
  const shownPages = (s: LuaSession) => s.run(`local n = {}; for _, t in ipairs(NS.windowState().tabs) do if t.button.shown then n[#n + 1] = t.name end end; return table.concat(n, ",")`);

  it("shows the five tabs and Settings, and only the open tab lists its pages", () => {
    const s = openWindow(5, `NS.dungeonScorePanel = { open = function(mode) openedMode = mode end }`);
    expect(shownGroups(s)).toBe("Home,Guild,Layer,Dungeons,Crafting,Raids,Settings");
    expect(shownPages(s)).toBe("Home,Me");
    s.run(`NS.windowState().groupButtons.Raids.scripts.OnClick()`);
    expect(shownPages(s)).toBe("Open raids,Reserves,Signups");
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick()`);
    expect(shownPages(s)).toBe("Guild overview,Standings,Dungeon board,Duels"); // 9.6.10: the dungeon board moved to Guild
  });

  it("shows Guild as one page with its sections in a row at the top, and Crafting as a single page", () => {
    const s = openWindow(5);
    const row = () => s.run(`local out = {}; for _, t in ipairs(NS.windowState().tabs) do if t.button.shown then local p = t.button.points[#t.button.points]; out[#out + 1] = t.name .. "@" .. tostring(p[5]) end end; return table.concat(out, ",")`);
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick()`);
    expect(row()).toBe("Guild overview@-16,Standings@-16,Duels@-16"); // all on the first line, which ends before the window's - / + / close buttons
    expect(s.run(`return NS.windowState().pageTitle.text`)).toBe("");
    s.run(`NS.windowState().groupButtons.Crafting.scripts.OnClick()`);
    expect(row()).toBe("");   // one page: no section row
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].name`)).toBe("Crafting");
    // Old names open the right section of the right tab.
    s.run(`NS.windowState().selectTabByName("Crafting")`);
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].group`)).toBe("Crafting");
  });

  it("keeps every old page name working", () => {
    const s = openWindow(5, DUNGEON_PANEL);
    for (const [name, group] of [["Home", "Home"], ["Me", "Home"], ["Crafting", "Crafting"], ["Open raids", "Raids"], ["Signups", "Raids"], ["Duels", "Guild"], ["Tools", "Settings"], ["Announcements", "Settings"], ["Info", "Settings"]]) {
      s.run(`NS.windowState().selectTabByName("${name}")`);
      expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].group`), name).toBe(group);
    }
    // 9.6.8 (owner, 11 December 2026: a misclick on Dungeons left the window): Dungeons is a page of this window again.
    s.run(`NS.windowState().selectTabByName("Dungeons")`);
    expect(s.run("return tostring(openedMode)")).toBe("nil");
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].name`)).toBe("Dungeons");
    s.run("SHOW_PAGE()");
    expect(s.run("return tostring(PANE.shown) .. ' ' .. tostring(PANE.refreshed > 0)")).toBe("true true");
    // 9.6.10 (owner, 12 December 2026): the guild's dungeon board is a page of Guild, Runs a page of Dungeons; both use the one pane.
    s.run(`NS.windowState().selectTabByName("Dungeon board")`);
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].group`)).toBe("Guild");
    s.run("SHOW_PAGE()");
    expect(s.run("return tostring(PANE.tab)")).toBe("board");
    s.run(`NS.windowState().selectTabByName("Dungeon runs")`);
    s.run("SHOW_PAGE()");
    expect(s.run("return tostring(PANE.tab)")).toBe("run");
  });

  it("opens Standings from the Guild page and Dungeons from its tab", () => {
    const s = openWindow(5, DUNGEON_PANEL);
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick()`);
    s.run(`for _, t in ipairs(NS.windowState().tabs) do if t.name == "Standings" then t.button.scripts.OnClick() end end`);
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Standings");
    s.run(`NS.windowState().groupButtons.Dungeons.scripts.OnClick()`);
    // 9.6.8: the Dungeons entry shows its page in this window; nothing opens in the group finder.
    expect(s.run("return tostring(openedMode)")).toBe("nil");
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Dungeons");
    expect(s.run("return tostring(GP():IsShown())")).toBe("true");
    // "< Guilded" in the finder brings the window back on the page it showed last.
    s.run(`GP():Hide(); NS.openGuildedWindow()`);
    expect(s.run("return tostring(GP():IsShown()) .. ' ' .. NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("true Dungeons");
  });
  it("shows the raid-night tools to a raid leader or officer under Raids, not hidden until a raid starts", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().groupButtons.Raids.scripts.OnClick()`);
    const pages = s.run(`local n = {}; for _, t in ipairs(NS.windowState().tabs) do if t.button.shown then n[#n + 1] = t.name end end; return table.concat(n, ",")`);
    for (const name of ["Open raids", "Signups", "Ready", "Raid"]) expect(pages).toContain(name);
    expect(s.run(`return tostring(NS.windowState().groupButtons.Raids.shown)`)).toBe("true");
  });
});

describe("the section row of the Guild page", () => {
  it("keep every button inside the page width, sized to its text, in English", () => {
    const s = openWindow(1);
    for (const group of ["Home", "Guild", "Raids", "Officer"]) {
      s.run(`NS.windowState().groupButtons.${group}.scripts.OnClick()`);
      const rows = JSON.parse(s.run(`local t = {}; for _, r in ipairs(NS.windowState().sectionLayout) do
        local b; for _, tab in ipairs(NS.windowState().tabs) do if tab.name == r.name then b = tab.button end end
        t[#t + 1] = string.format('{"x":%d,"line":%d,"width":%d,"real":%d,"text":%q}', r.x, r.line, r.width, b.width, b.text) end
        return "[" .. table.concat(t, ",") .. "]"`)) as { x: number; line: number; width: number; real: number; text: string }[];
      expect(rows.length).toBeGreaterThan(1);
      const pageWidth = Number(s.run("return NS.layoutMath.PAGE_WIDTH"));
      for (const r of rows) {
        expect(r.real).toBe(r.width);
        expect(r.x + r.width).toBeLessThanOrEqual(pageWidth);          // never past the right edge
        expect(r.width).toBeGreaterThanOrEqual(Math.min(200, r.text.length * 6 + 20)); // fits its text (measured, plus its padding)
        expect(r.line).toBeLessThanOrEqual(1);                          // the page starts below two lines
        if (r.line === 0) expect(r.x + r.width).toBeLessThanOrEqual(pageWidth - 90); // clear of the - / + / close buttons
      }
    }
  });
});

describe("the section row split and the save wording", () => {
  it("splits a row that needs two lines evenly, never one button alone under the others", () => {
    const s = openWindow(1);
    // Six wide buttons: the greedy fill gives 5 + 1; the balanced split gives 3 + 3 (or 4 + 2), never 5 + 1.
    const lines = JSON.parse(s.run(`local texts = { "Guild event log", "Calendar", "Administration", "Local guild", "Roster admin", "Officer tools" }
      local plan = NS.layoutMath.balanceSectionRow(texts, NS.layoutMath.sectionWidth)
      local a, b = 0, 0
      for _, slot in ipairs(plan) do if slot.line == 0 then a = a + 1 else b = b + 1 end end
      return string.format("[%d,%d]", a, b)`)) as [number, number];
    expect(lines[0] + lines[1]).toBe(6);
    expect(lines[1]).toBeGreaterThanOrEqual(2);
  });

  it("lays the Officer group out on one line (9.5.4: short labels)", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().groupButtons.Officer.scripts.OnClick()`);
    const perLine = s.run(`local n = {}; for _, r in ipairs(NS.windowState().sectionLayout) do n[r.line + 1] = (n[r.line + 1] or 0) + 1 end; return table.concat(n, "+")`);
    expect(perLine).toBe("6");
  });

  it("names the save button in the status line after what it does", () => {
    const s = openWindow(1);
    s.run(`NS.isOfficer = function() return true end; NS.verifyStatus = function() return { linked = false } end`);
    expect(s.run("return NS.syncNow.statusLine()")).toContain("Save my addon data");
    s.run(`NS.verifyStatus = function() return { linked = true } end`);
    expect(s.run("return NS.syncNow.statusLine()")).toContain("Send to Discord");
  });

  it("says Send to Discord only for an officer whose character is linked", () => {
    const s = openWindow(1);
    s.run(`NS.isOfficer = function() return true end; NS.verifyStatus = function() return { linked = false } end`);
    expect(s.run("return tostring(NS.sendsToDiscord())")).toBe("false");
    s.run(`NS.verifyStatus = function() return { linked = true } end`);
    expect(s.run("return tostring(NS.sendsToDiscord())")).toBe("true");
    s.run(`NS.isOfficer = function() return false end`);
    expect(s.run("return tostring(NS.sendsToDiscord())")).toBe("false");
  });
});

describe("the tools window (sidebar and Home page)", () => {
  it("routes dungeon shortcuts to one pane and keeps calendar administration officer-only", () => {
    const s = openWindow(5, DUNGEON_PANEL);
    s.run(`NS.windowState().selectTabByName("Scores")`);
    // 9.6.8: the old season names open this window's Dungeons page on My season, not the group finder.
    expect(s.run("return tostring(openedMode) .. ' ' .. tostring(PANE.tab)")).toBe("nil season");
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Dungeons");
    s.run(`NS.windowState().selectTabByName("Calendar")`);
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Dungeons"); // a member stays where they were
    expect(s.run(`local n = {}; for _, t in ipairs(NS.windowState().tabs) do n[#n+1]=t.name end; return table.concat(n,",")`)).not.toMatch(/Season|Scores/);
    expect(s.run('return tostring(NS.windowState().homeSave == NS.windowState().sidebarSave)')).toBe("true");
  });

  it("keeps long review reports in a scrollable viewport without dropping lines", () => {
    const s = openWindow(1);
    s.run('NS.showCopyText(string.rep("Review row\\n", 50), "Audit")');
    expect(s.run('for _,f in ipairs(FRAMES) do if f.frameName=="GuildedCharacterExport" then return f.scroll.height..":"..f.box.height end end')).toBe("240:824");
    expect(s.run('for _,f in ipairs(FRAMES) do if f.frameName=="GuildedCharacterExport" then return tostring(f.scroll.scrollChild==f.box) end end')).toBe("true");
    s.run('NS.showCopyText("GGRM1:fixture", "Archive")');
    expect(s.run('for _,f in ipairs(FRAMES) do if f.frameName=="GuildedCharacterExport" then return f.scroll.height..":"..f.box.text end end')).toBe("24:GGRM1:fixture");
  });

  it("puts the copy box beside a tall window instead of over it (11 Dec 2026)", () => {
    const s = openWindow(1);
    s.run(`UIParent.GetWidth = function() return 1920 end; UIParent.GetHeight = function() return 1080 end
      PANEL = { GetTop = function() return 1000 end, GetBottom = function() return 60 end, GetLeft = function() return 700 end, GetRight = function() return 1220 end }`);
    s.run('NS.showCopyText("/gpromote Nia", "Copy", PANEL)');
    const side = () => s.run('for _,f in ipairs(FRAMES) do if f.frameName=="GuildedCharacterExport" then return tostring(f.side) end end');
    expect(side()).toBe("RIGHT"); // no room below or above: to the left of the window
    s.run("PANEL.GetBottom = function() return 400 end");
    s.run('NS.showCopyText("/gpromote Nia", "Copy", PANEL)');
    expect(side()).toBe("TOP"); // room below: just below, as before
  });

  it("puts the officer pages in one Officer tab, for officers only", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().groupButtons.Officer.scripts.OnClick()`);
    expect(s.run(`local n = {}; for _, t in ipairs(NS.windowState().tabs) do if t.group == "Officer" and t.button.shown then n[#n + 1] = t.name end end; return table.concat(n, ",")`))
      .toBe("Gear,Calendar,EPGP,Local guild,Roster admin,Officer tools");
    session?.close();
    const member = openWindow(5);
    expect(member.run("return tostring(NS.windowState().groupButtons.Officer)")).toBe("nil");
  });
  it("opens who runs which version on the Officer Tools page, and Back returns to its buttons", () => {
    const s = openWindow(1, "", ["Modules/AddonCheck.lua"]);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Officer tools"); SCROLLS = 0; local real = UI.updateGuildScroll; UI.updateGuildScroll = function() SCROLLS = SCROLLS + 1; real() end
      UI.showVersions(true)`);
    expect(s.run(`return tostring(UI.versionsOpen) .. " " .. SCROLLS`)).toBe("true 1");
    expect(s.run(`UI.showVersions(false); return tostring(UI.versionsOpen) .. " " .. SCROLLS`)).toBe("false 2");
  });
  it("keeps short officer pages stationary and anchors repeated calendar selections", () => {
    const s = openWindow(1);
    s.run(`UI=NS.windowState(); UI.selectTabByName("EPGP"); UI.guildScroll.GetHeight=function() return 300 end
      UI.selectTabByName("EPGP")
      UI.guildScroll:GetScript("OnMouseWheel")(UI.guildScroll, -1)`);
    expect(s.run('return UI.guildScrollRange..":"..UI.guildScroll:GetVerticalScroll()')).toBe("0:0");
    expect(s.run('return tostring(UI.guildScroll.ScrollBar.shown)')).toBe("false");
    s.run(`UI.selectTabByName("Calendar"); UI.selectTabByName("Calendar")`);
    expect(s.run(`local p=UI.tabs[UI.currentTab].page; return tostring(#p.points==1 and p.points[1][1]=="TOPLEFT" and p.points[1][2]==UI.guildScroll)`)).toBe("true");
    s.run(`UI.guildScroll.GetHeight=function() return 100 end; UI.selectTabByName("EPGP"); UI.guildScroll:GetScript("OnMouseWheel")(UI.guildScroll,-1)`);
    expect(s.run('return UI.guildScroll:GetVerticalScroll()')).toBe("48");
  });

  it("a Crafting page that fits is exactly the window's height, so the wheel cannot scroll it into empty space", () => {
    const s = openWindow(5);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Crafting"); UI.guildScroll.GetHeight = function() return 640 end
      local page = UI.tabs[UI.currentTab].page; page.GetHeight = function() return SET_H end; page.SetHeight = function(_, h) SET_H = h end
      UI.craftHeight = function() return 600 end; UI.relayoutCrafting()`);
    expect(s.run("return UI.guildScrollRange")).toBe("0");
    expect(s.run("return SET_H")).toBe("640");
    expect(s.run('return tostring(UI.guildScroll.ScrollBar.shown)')).toBe("false");
    // The game re-measuring a larger range a frame later neither moves the page nor brings the bar back.
    s.run(`UI.guildScroll.GetVerticalScrollRange = function() return 11 end
      UI.guildScroll:GetScript("OnMouseWheel")(UI.guildScroll, -1)`);
    expect(s.run("return UI.guildScroll:GetVerticalScroll()")).toBe("0");
    // A taller page (Advanced open) still scrolls, with the usual room under it.
    s.run(`UI.craftHeight = function() return 900 end; UI.relayoutCrafting()`);
    expect(Number(s.run("return UI.guildScrollRange"))).toBeGreaterThan(0);
    expect(Number(s.run("return SET_H"))).toBeGreaterThan(900);
  });

  it("gives the Layer invite page its real height inside the scroll (its fifth row ends near y=-316)", () => {
    const s = openWindow(5);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Layer invite"); UI.guildScroll.GetHeight = function() return 100 end; UI.selectTabByName("Layer invite")`);
    expect(s.run("return tostring(UI.guildScroll.shown and UI.guildScroll.scrollChild == UI.tabs[UI.currentTab].page)")).toBe("true");
    expect(s.run("return UI.guildScrollRange")).toBe("254");
  });

  it("Layer invite is a sidebar button of its own for every member, and its page has the two layer switches kept in step with the settings", () => {
    const s = openWindow(5, "", ["Modules/LayerInvite.lua"]);
    expect(s.run(`return tostring(NS.windowState().groupButtons.Layer ~= nil and NS.windowState().groupButtons.Layer.shown)`)).toBe("true");
    s.run(`NS.windowState().groupButtons.Layer.scripts.OnClick()`);
    expect(s.run(`local UI = NS.windowState(); return UI.tabs[UI.currentTab].name`)).toBe("Layer invite");
    expect(s.run(`return tostring(NS.windowState().tabs[NS.windowState().currentTab].page.shown)`)).toBe("true");
    // The shared frame mock does not keep a check state: give the two boxes one, then draw the page again.
    s.run(`for _, b in pairs(NS.layerInvite.pageBoxes) do b.SetChecked = function(self, v) self.c = v and true or false end; b.GetChecked = function(self) return self.c == true end end; NS.layerInvite.refreshPage()`);
    const boxes = () => s.run(`local b = NS.layerInvite.pageBoxes; return tostring(b.helper:GetChecked()) .. "," .. tostring(b.auto:GetChecked())`);
    expect(boxes()).toBe("true,false");
    s.run(`local b = NS.layerInvite.pageBoxes; b.auto:SetChecked(true); b.auto.scripts.OnClick(b.auto)`);
    expect(s.run(`return tostring(NS.getDb().layer.auto) .. "," .. tostring(NS.layerInvite.autoInvite())`)).toBe("true,true");
    expect(boxes()).toBe("true,true");
    // Same getters and setters as Settings: turning it off from the command (what Settings runs) shows on the page.
    s.run(`NS.commandHandlers["layer"]({ "layer", "auto", "off" }); NS.layerInvite.refreshPage()`);
    expect(boxes()).toBe("true,false");
    // In combat the switch only changes the saved setting.
    s.run(`IN_COMBAT = true; InCombatLockdown = function() return true end; local b = NS.layerInvite.pageBoxes; b.helper:SetChecked(false); b.helper.scripts.OnClick(b.helper)`);
    expect(s.run(`return tostring(NS.layerInvite.helper())`)).toBe("false");
  });

  it("scrolls the long pages and leaves the short ones on the window", () => {
    const s = openWindow(1);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Standings")`);
    expect(s.run("return tostring(UI.guildScroll.shown and UI.guildScroll.scrollChild == UI.tabs[UI.currentTab].page)")).toBe("true");
    // Home scrolls too (its Discord block runs below the window's bottom edge); My character fits.
    s.run(`UI.selectTabByName("Home")`);
    expect(s.run("return tostring(UI.guildScroll.shown and UI.guildScroll.scrollChild == UI.tabs[UI.currentTab].page)")).toBe("true");
    s.run(`UI.selectTabByName("Me")`);
    expect(s.run("return tostring(UI.guildScroll.shown)")).toBe("false");
  });
  it("defers the guild tab in combat and does not replace native handlers", () => {
    const s = openWindow(1);
    s.run(`
      CommunitiesFrame = CreateFrame()
      CommunitiesFrame.ChatTab = false
      CommunitiesFrame.RosterTab = false
      CommunitiesFrame.GuildBenefitsTab = false
      CommunitiesFrame.SetDisplayMode = false
      CommunitiesFrame.GuildInfoTab = CreateFrame()
      CommunitiesFrame.GuildInfoTab:SetScript("OnClick", function() nativeClicked = true end)
      nativeHandler = CommunitiesFrame.GuildInfoTab:GetScript("OnClick")
      function InCombatLockdown() return true end
    `);
    // Guild integration loads with Minimap.lua, including on /reload.
    s.run(`NS.guildPanel.attach()`);
    expect(s.run(`return tostring(NS.guildPanel.tab == nil)`)).toBe("true");
    s.run(`function InCombatLockdown() return false end; NS.guildPanel.attach(); firstTab = NS.guildPanel.tab; NS.guildPanel.attach()`);
    expect(s.run(`return tostring(firstTab == NS.guildPanel.tab)`)).toBe("true");
    expect(s.run(`return tostring(CommunitiesFrame.GuildInfoTab:GetScript("OnClick") == nativeHandler)`)).toBe("true");
  });

  it("gives a raid leader who is not an officer the Raids pages but no Officer tab", () => {
    const s = openWindow(5, `function UnitIsGroupLeader() return true end`);
    const tabs = visibleTabs(s);
    for (const name of ["Ready", "Open raids", "Signups"]) expect(tabs).toContain(name);
    for (const name of ["Raid", "Gear", "EPGP", "Local guild", "Roster admin", "Officer tools"]) expect(tabs).not.toContain(name);
    expect(s.run("return tostring(NS.windowState().groupButtons.Officer)")).toBe("nil");
    expect(s.run("return tostring(NS.windowState().groupButtons.Raids ~= nil)")).toBe("true");
  });

  it("adds the Guilded tab to the guild window when that window loads later, and opens the main window from it", () => {
    const s = openWindow(5);
    s.run(`function InCombatLockdown() return false end; NS.guildPanel.attach()`);
    expect(s.run("return tostring(NS.guildPanel.tab == nil)")).toBe("true"); // no guild window yet: nothing breaks
    s.run(`
      CommunitiesFrame = CreateFrame()
      CommunitiesFrame.ChatTab = false; CommunitiesFrame.RosterTab = false; CommunitiesFrame.GuildBenefitsTab = false
      CommunitiesFrame.SetDisplayMode = false; CommunitiesFrame.GuildInfoTab = CreateFrame()
      fire_event("ADDON_LOADED")
      for _, f in ipairs(FRAMES) do if f.frameName == "GuildedPanel" then PANEL = f end end; PANEL:Hide()`);
    expect(s.run("return tostring(NS.guildPanel.tab ~= nil)")).toBe("true");
    s.run(`NS.guildPanel.tab.scripts.OnClick(NS.guildPanel.tab)`);
    expect(s.run("return tostring(PANEL:IsShown())")).toBe("true");
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].group")).toBe("Guild");
  });

  it("adds the calendar button when the calendar loads later: the Calendar page for officers, the raid sign-up for members", () => {
    const officer = openWindow(1);
    officer.run("NS.guildPanel.calendarTab = nil; fire_event('PLAYER_LOGIN')");
    expect(officer.run("return tostring(NS.guildPanel.calendarTab == nil)")).toBe("true"); // no calendar yet
    officer.run(`CalendarFrame = CreateFrame(); fire_event("ADDON_LOADED")`);
    expect(officer.run("return tostring(NS.guildPanel.calendarTab ~= nil and NS.guildPanel.calendarTab.shown)")).toBe("true");
    officer.run("NS.guildPanel.calendarTab.scripts.OnClick(NS.guildPanel.calendarTab)");
    expect(officer.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Calendar");
    session?.close();
    const member = openWindow(5);
    member.run(`CalendarFrame = CreateFrame(); fire_event("ADDON_LOADED")`);
    // (5 Dec 2026) Members get the button too: it opens the raid sign-up (Guilded's raid nights).
    expect(member.run("return tostring(NS.guildPanel.calendarTab ~= nil and NS.guildPanel.calendarTab.shown == true)")).toBe("true");
    member.run("NS.guildPanel.calendarTab.scripts.OnClick(NS.guildPanel.calendarTab)");
    expect(member.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Signups");
  });

  it("filters core rosters, uses each pool, and never changes the loot selection", () => {
    const s = openWindow(1, `
      GuildedStandings = { updatedAt = "2026-10-14", baseGp = 0, players = {
        { name = "Kev", ep = 100, gp = 10 }, { name = "Outsider", ep = 900, gp = 10 }
      } }
      GuildedLoot = { cores = {
        { id = "a", name = "Alpha", pool = true, baseGp = 10,
          players = { { name = "Kev", ep = 80, gp = 10 }, { name = "Outsider", ep = 900, gp = 10 } },
          roster = { { name = "Kev" }, { name = "Backup", backup = true } } },
        { id = "b", name = "Beta", pool = false, roster = { { name = "Outsider" } } }
      } }
    `);
    s.run(`NS.windowState().playerBox:SetText("Kev"); NS.windowState().selectTabByName("Standings")`);
    expect(homeText(s, "standingsView")).toBe("Core: Alpha");
    expect(standingsRows(s)).toContain("Kev");
    expect(standingsRows(s)).toContain("Backup");
    expect(standingsRows(s)).not.toContain("Outsider");
    expect(homeText(s, "standingsPlayer")).toContain("EP 80   GP 10   PR 4.00");
    s.run(`NS.getSettings().activeCore = "a"; NS.windowState().standingsView.scripts.OnClick()`);
    expect(homeText(s, "standingsView")).toBe("Core: Beta");
    expect(standingsRows(s)).toContain("Outsider");
    expect(standingsRows(s)).not.toContain("Kev");
    expect(homeText(s, "standingsScope")).toContain("shared guild");
    expect(homeText(s, "standingsPlayer")).toContain("not in this core");
    expect(s.run(`return NS.getSettings().activeCore`)).toBe("a");
    s.run(`NS.windowState().standingsView.scripts.OnClick()`);
    expect(homeText(s, "standingsView")).toBe("Guild-wide standings");
    expect(standingsRows(s)).toContain("Outsider");
    expect(homeText(s, "standingsPlayer")).toContain("EP 100");
    s.run(`NS.windowState().standingsView.scripts.OnClick(); NS.getDb().lootRules.cores[1].roster = {}; NS.windowState().selectTabByName("Standings")`);
    expect(homeText(s, "standingsList")).toContain("No characters in this view.");
    expect(standingsRows(s)).not.toContain("Outsider");
  });

  it("shows live priority answers on Loot as well as Council, with officer feedback", () => {
    const s = openWindow(1);
    s.load("Modules/Council.lua");
    s.run(`
      NS.getActiveRaid = function() return { test = true } end
      NS.council.startPriority("Test Sword", 20, 60)
      NS.council.addResponse("Seria", "os")
    `);
    expect(lootRows(s, "lootRows")).toContain("Seria off-spec");
    expect(lootRows(s, "councilRows")).toContain("Seria off-spec");
    expect(s.chat().join("\n")).toContain("Seria answered Off-spec for Test Sword.");
    s.run(`NS.council.addResponse("Seria", "os")`);
    expect(s.chat().filter(x => x.includes("answered Off-spec"))).toHaveLength(1);
    s.run(`NS.council.addResponse("Seria", "want")`);
    expect(lootRows(s, "lootRows")).toContain("Seria wants it");
  });

  it("opens without errors and starts on Home", () => {
    const s = openWindow(1);
    expect(s.chat().join("\n")).not.toContain("failed");
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].name`)).toBe("Home");
  });

  it("has no map shortcut in the quick menu and does not restore retired marker controls", () => {
    const s = openWindow(1, `
      local original = CreateFrame
      function CreateFrame(kind, name, ...)
        local frame = original(kind, name, ...)
        if name then _G[name] = frame end
        return frame
      end
    `);
    s.run(`
      local db = NS.getDb()
      db.raidPlans = { test = { boss = "Test", lines = { "Keep this" } } }
      db.markersShown = true
      db.markerWindow = { point = "CENTER", x = 12 }
      fire_event("PLAYER_LOGIN")
      NS.commandHandlers["map"] = function(args) MAP_ACTION = args[1] end
      GuildedMinimapButton.scripts.OnClick(GuildedMinimapButton, "RightButton")
      for _, f in ipairs(FRAMES) do if f.frameName == "GuildedQuickMenu" then for _, b in ipairs(f.buttons) do if b.scripts.OnClick then b.scripts.OnClick() end end end end
    `);
    expect(s.run("return tostring(MAP_ACTION)")).toBe("nil");
    expect(s.run("return tostring(NS.raidTools)")).toBe("nil");
    expect(s.run('return tostring(NS.commandHandlers["rt"])')).toBe("nil");
    expect(s.run('return NS.getDb().raidPlans.test.lines[1]')).toBe("Keep this");
    expect(s.run('return NS.getDb().markerWindow.x')).toBe("12");
    expect(s.chat().join("\n")).not.toContain("failed");
  });

  it("Info and data runs the formerly slash-only commands from buttons", () => {
    const s = openWindow(1);
    s.run(`CALLED = {}
      for _, name in ipairs({ "peers", "relay", "professions", "names", "bgcapture", "ledgersync", "bridge", "options", "digest", "chattags", "invites", "promote", "autoinvite", "lootroll", "consumes" }) do
        NS.commandHandlers[name] = function(args) CALLED[#CALLED + 1] = name .. ":" .. table.concat(args or {}, ",") end
      end
      NS.windowState().selectTabByName("Info")`);
    const labels = ["Who runs which version", "Data relay status", "Sync EP/GP history now", "Interface options", "Invite queue", "Pending loot rolls"];
    for (const label of labels) s.run(`for _, f in ipairs(FRAMES) do if f.text == "${label}" and f.scripts.OnClick then f.scripts.OnClick(f) end end`);
    expect(s.run(`return table.concat(CALLED, ";")`)).toBe("peers:;relay:;ledgersync:now;options:;invites:;lootroll:");
  });

  it("officers see every group in order; members only what they can use", () => {
    expect(visibleTabs(openWindow(1))).toBe("Home,Guild overview,Crafting,Me,Open raids,Layer invite,Standings,Gear,Ready,Reserves,Signups,Calendar,Raid,EPGP,Local guild,Officer tools,Loot,Council,Guild groups,Duels,Tools");
    session?.close();
    expect(visibleTabs(openWindow(5))).toBe("Home,Guild overview,Crafting,Me,Open raids,Layer invite,Standings,Reserves,Signups,Guild groups,Duels,Tools");
  });

  it("lets ordinary members page through open raids, filter them and copy the matching host", () => {
    const s = openWindow(5);
    s.load("Modules/PublicRaids.lua");
    s.run(`
      function GetServerTime() return NS.util.isoEpoch("2026-10-20T18:00:00Z") end
      GuildedPublicRaids = { fetchedAt = "2026-10-20T18:00:00Z", raids = {} }
      for i = 1, 7 do GuildedPublicRaids.raids[i] = {
        title = "Raid " .. i, guildName = "Host", at = "2026-10-21T18:00:00Z", realm = "Forever",
        faction = "HORDE", language = "fr", tanks = 0, healers = 1, dps = 0, inviteUrl = "https://discord.gg/host" .. i
      } end
      NS.showCopyText = function(t) COPIED = t end
      NS.commandHandlers.pug({})
      NS.windowState().pugRealm:SetText("")
      NS.windowState().refreshPugs()
    `);
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Open raids");
    expect(homeText(s, "pugPages")).toBe("1 / 3");
    s.run("NS.windowState().pugPage = 2; NS.windowState().refreshPugs(); NS.windowState().pugRows[1].button.scripts.OnClick()");
    expect(s.run("return COPIED")).toBe("https://discord.gg/host4");
    s.run('NS.windowState().pugRealm:SetText("Other"); NS.windowState().refreshPugs()');
    expect(s.run("return NS.windowState().pugRows[1].label.text")).toContain("No open raids");
    expect(s.run("return tostring(NS.windowState().pugRows[1].button.shown)")).toBe("false");
  });

  it("Home says who you are, what is running, and why there is no standing yet", () => {
    const s = openWindow(1);
    expect(homeText(s, "homeGreeting")).toContain("Kev");
    expect(homeText(s, "homeGreeting")).toContain("Rank");   // the game's own rank name (mocked as "Rank")
    expect(homeText(s, "homeNow")).toContain("No raid is running");
    expect(homeText(s, "homeGear")).toContain("No gear check yet");
    expect(s.run(`return NS.windowState().syncStatus`)).toContain("Everything is saved");
  });

  it("Home tells a member without the Windows app what works in the game at once, and only pages they have", () => {
    const s = openWindow(5);
    s.run(`NS.companionLink = { needed = function() return NEEDED ~= false end }; NS.windowState().selectTabByName("Home")`);
    const now = () => { s.run(`NS.windowState().selectTabByName("Me"); NS.windowState().selectTabByName("Home")`); return homeText(s, "homeNow"); };
    expect(now()).toContain("Ready in the game now, without the Windows app:");
    expect(now()).toContain("- My character: your gear check and attunements.");
    expect(now()).toContain("With the free Windows app:");
    expect(now()).not.toContain("Standings: none received yet");
    // A page that is not listed is not named.
    s.run(`for _, t in ipairs(NS.windowState().tabs) do if t.name == "Crafting" then t.available = function() return false end end end`);
    expect(now()).not.toContain("Crafting:");
    // With the app, nothing but the one line on the standings.
    s.run(`NEEDED = false`);
    expect(now()).toContain("Standings: none received yet");
    expect(now()).not.toContain("Ready in the game now");
  });

  it("Home shows the standing when Discord has sent it, and unsent changes when something happened", () => {
    const s = openWindow(1);
    s.run(`
      GuildedDB.standings = { updatedAt = "2026-09-28T00:00:00Z", baseGp = 0, players = { Kev = { ep = 120, gp = 40, pr = 3 } } }
      NS.syncNow.mark()
      SlashCmdList["GUILDED"]("menu"); SlashCmdList["GUILDED"]("menu")
    `);
    expect(s.run(`return NS.windowState().syncStatus`)).toContain("Changes are waiting");
    expect(s.run(`return NS.windowState().sidebarSync.text`)).toContain("Saved in game, waiting for /reload");
  });

  it("the Player field appears only on pages that act on a player", () => {
    const s = openWindow(1);
    const shown = () => s.run(`return tostring(NS.windowState().playerBox.shown)`);
    expect(shown()).toBe("false");                       // Home
    s.run(`NS.windowState().selectTabByName("Raid")`);
    expect(shown()).toBe("true");
    s.run(`NS.windowState().selectTabByName("Tools")`);
    expect(shown()).toBe("false");
  });

  it("puts the raid night check under the raid's own controls, for officers, and grows the page with what is missing", () => {
    const now = 1_800_000_000; // the harness's server time
    const s = openWindow(1, String.raw`
      GuildedRaidCheck = { id = "r1", title = "Molten Core", at = "${new Date((now + 1800) * 1000).toISOString()}", pricesAt = ${now - 600}, house = "US - PvP - Horde", players = {
        { "Amy Holy", "H", "PRIEST", 13511, 13931, ${now - 300}, "FD" }, { "Bob Steel", "D", "WARRIOR", 13510, 20452, ${now - 300}, "F" } }, items = {
        [13510] = { kind = "flask", name = "Flask of the Titans", price = 1850000, last = 0, crafters = { "Moss" } } } }
    `, ["Modules/RaidCheck.lua"]);
    s.run(`NS.windowState().selectTabByName("Raid"); BOTTOM = NS.raidCheck.bottom()`);
    const texts = s.run(`local out = {}; for _, f in ipairs(FRAMES) do if type(f.text) == "string" and f.text ~= "" then out[#out + 1] = f.text end end; return table.concat(out, "\\n")`);
    expect(texts).toContain("Molten Core");
    expect(texts).toContain("2 signed up, 2 scanned");
    expect(texts).toContain("Flask of the Titans  |cffffffffx1|r");
    expect(texts).toContain("|cffffd700185g|r");
    expect(texts).toContain("Crafters: Moss");
    // Below the last raid button (y -234, 22 high), and shorter again once nobody is missing anything.
    expect(Number(s.run("return BOTTOM"))).toBeGreaterThan(400);
    s.run(`for _, row in ipairs(GuildedRaidCheck.players) do row[7] = "" end; NS.raidCheck.refresh()`);
    expect(Number(s.run("return BOTTOM - NS.raidCheck.bottom()"))).toBeGreaterThan(100);
  });

  it("shows Reserves or Council only when the raid's own loot system uses them", () => {
    const withLoot = (rank: number, lootMode?: string) => {
      const s = newLuaSession();
      s.run(RICH_FRAMES);
      s.run(String.raw`
        GuildedDB = nil; NS = {}
        MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
        function GetGuildInfo() return "Alpha", "Rank", ${rank} end
      `);
      for (const file of ["Core.lua", "Compat.lua", "Modules/Sync.lua", "Modules/SyncNow.lua", "Modules/LootRoll.lua", "Modules/ConsumableData.lua", "Modules/Consumables.lua", "Modules/Ready.lua", "Modules/Loot.lua", "Modules/NativeUI.lua", "Modules/StandingsTable.lua", "Modules/LootAnswers.lua", "Modules/Minimap.lua"]) s.load(file);
      s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD")`);
      if (lootMode) s.run(`NS.getSettings().lootMode = ${JSON.stringify(lootMode)}`);
      s.run(`NS.commandHandlers["menu"]()`);
      return s;
    };
    // No mode set: falls back to the guild default (EPGP) — neither shows.
    const none = withLoot(1);
    expect(visibleTabs(none)).not.toContain("Reserves");
    expect(visibleTabs(none)).not.toContain("Council");
    none.close();

    const reserve = withLoot(1, "RESERVE");
    expect(visibleTabs(reserve)).toContain("Reserves");
    expect(visibleTabs(reserve)).not.toContain("Council");
    reserve.close();

    const council = withLoot(1, "COUNCIL");
    expect(visibleTabs(council)).toContain("Council");
    expect(visibleTabs(council)).not.toContain("Reserves");
    council.close();

    // EPGP priority uses the Council tab's award flow too.
    const priority = withLoot(1, "PRIORITY");
    expect(visibleTabs(priority)).toContain("Council");
    expect(visibleTabs(priority)).not.toContain("Reserves");
    priority.close();
  });

  it("titles each page with what it is for", () => {
    const s = openWindow(1);
    // Pages of a group with several pages (Home, Guild, Raids, Officer) are named by the row of buttons on top instead (their hints are tooltips).
    expect(s.run(`return NS.windowState().pageTitle.text`)).toBe("");
    s.run(`NS.windowState().selectTabByName("EPGP")`);
    expect(s.run(`return NS.windowState().pageTitle.text`)).toBe("");
    // A single-page group keeps its title and hint.
    s.run(`NS.dungeonScorePanel = NS.dungeonScorePanel or {}; NS.windowState().selectTabByName("Tools")`);
    expect(s.run(`return NS.windowState().pageTitle.text`)).toContain("Settings");
  });
});

describe("the Ready page", () => {
  const readyText = (s: LuaSession) => s.run(`local w = NS.windowState(); local out = { w.readySummary.text }; for i, r in ipairs(w.readyRows) do if r.name.text ~= "" then out[#out + 1] = r.name.text .. "|" .. r.status.text .. "|" .. r.why.text end end; return table.concat(out, string.char(10))`);

  it("shows just you when solo, and updates when opened", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().selectTabByName("Ready")`);
    const text = readyText(s);
    expect(text).toContain("Not in a group: showing only you.");
    expect(text).toContain("Kev");
  });

  it("draws one icon per check for each player, and none for empty rows", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().selectTabByName("Ready")`);
    // Solo: your row is there, and every check says "unknown" (a question mark) until a raid needs them.
    expect(s.run(`local r = NS.windowState().readyRows; return tostring(r[1].cells.flask.shown) .. tostring(r[1].cells.buffs.shown) .. tostring(r[2].cells.flask.shown)`)).toBe("truetruefalse");
    // WoW Forever has no augment or vantus runes: RC, flask, food, weapon and raid buffs.
    expect(s.run(`return #NS.windowState().readyHeaders`)).toBe("5");
  });

  it("shows how the latest ready check went", () => {
    const s = openWindow(1);
    s.run(`NS.ready.onReadyCheck("player", 30); NS.windowState().selectTabByName("Ready")`);
    expect(s.run(`return NS.windowState().readySummary.text`)).toContain("Ready check in progress: 1 ready, 0 not ready, 0 no answer");
  });

  it("officers and group leaders see the page; other members do not", () => {
    expect(visibleTabs(openWindow(1))).toContain("Ready");
    expect(visibleTabs(openWindow(5))).not.toContain("Ready");
    const leader = openWindow(5, `function UnitIsGroupLeader() return true end`);
    expect(visibleTabs(leader)).toContain("Ready");
    leader.run(`NS.windowState().selectTabByName("Ready")`);
    expect(leader.chat().join(" ")).not.toContain("failed");
    const assistant = openWindow(5, `function UnitIsGroupAssistant() return true end`);
    expect(visibleTabs(assistant)).toContain("Ready");
  });
});

describe("the tools window in 4.6", () => {
  it("has no Availability page any more, and asking for it by its old name changes nothing", () => {
    const s = openWindow(5);
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick()`);
    const before = s.run(`return NS.windowState().tabs[NS.windowState().currentTab].name`);
    s.run(`NS.windowState().selectTabByName("Availability")`);
    expect(s.run(`return NS.windowState().tabs[NS.windowState().currentTab].name`)).toBe(before);
    expect(s.run(`for _, f in ipairs(FRAMES) do if f.text == "Share availability" or f.text == "Observe locally" then return "found" end end return "none"`)).toBe("none");
    expect(s.run(`return tostring(NS.presence)`)).toBe("nil");
    expect(s.chat().join("\n")).not.toContain("failed");
  });
  it("remembers where it was dragged and its size", () => {
    const s = openWindow(1);
    s.run(`local panel = _G.GuildedPanel or NS.windowState().tabs[1].page
      for _, f in ipairs(FRAMES) do if f.scripts.OnDragStop and f.GetPoint then PANEL = f end end`);
    s.run(`PANEL.GetPoint = function() return "TOPLEFT", nil, "TOPLEFT", 120.7, -80.2 end; PANEL.scripts.OnDragStop(PANEL)`);
    expect(s.run(`local p = GuildedDB.settings.panelPoint; return table.concat({ p[1], p[2], p[3], p[4] }, ",")`)).toBe("TOPLEFT,TOPLEFT,120,-81");
    s.run(`NS.commandHandlers["menu"]({ "scale", "bigger" })`);
    s.run(`NS.commandHandlers["menu"]({ "scale", "bigger" })`);
    expect(s.run("return GuildedDB.settings.panelScale")).toBe("1.2");
    s.run(`NS.commandHandlers["menu"]({ "scale", "9" })`);
    expect(s.run("return GuildedDB.settings.panelScale")).toBe("1.5");
    s.run(`NS.commandHandlers["menu"]({ "scale", "reset" })`);
    expect(s.run("return tostring(GuildedDB.settings.panelScale) .. ':' .. tostring(GuildedDB.settings.panelPoint)")).toBe("nil:nil");
  });

  it("has a key binding to open it", () => {
    const s = openWindow(5);
    expect(s.run("return type(Guilded_ToggleWindow) .. ':' .. BINDING_HEADER_GUILDED")).toBe("function:Guilded");
  });

  it("shows the Crafting page for everyone while the Recipes module is on", () => {
    const s = openWindow(5);
    s.run(`NS.windowState().selectTabByName("Crafting")`);
    expect(s.run("return NS.windowState().tabs[NS.windowState().currentTab].name")).toBe("Crafting");
    expect(s.chat().join("\n")).not.toContain("failed");
  });
});

describe("Home shows how fresh the shared data is (6.3)", () => {
  it("dates the standings and dungeon standings, and keeps the floating window opaque", () => {
    const s = openWindow(5, `
      function GetServerTime() return 1800000000 end
      GuildedDB = { settings = {}, standings = { updatedAt = "2027-01-15T08:00:00Z", players = {}, from = "companion" },
        dungeonBoard = { season = "S1", updatedAt = "2027-01-15T07:00:00Z", rows = {}, from = "Amy" } }`);
    s.run(`NS.windowState().selectTabByName("Home")`);
    const now = homeText(s, "homeNow");
    expect(now).toMatch(/Standings: Connected snapshot, (today|yesterday|\d\d\/\d\d) \d\d:\d\d\./);
    expect(now).toMatch(/Dungeon standings: .*, shared by Amy\./);
    expect(now).not.toContain("2027-01-15T");
    // Guilded's own frame paints a solid background: the flat black backing would only cover it (24 Dec 2026).
    expect(s.run("return tostring(NS.windowState().solidBack.shown)")).toBe("false");
  });
});

describe("in-game UI fixes from the 5 November pass", () => {
  it("scrolls with a useful step and keeps padding under the last row", () => {
    const s = openWindow(1);
    // 24 modules x 22 px + 16 px padding, in a 100 px viewport.
    expect(s.run("local m = NS.layoutMath; return m.scrollRange(500, 300) .. ':' .. m.SCROLL_STEP .. ':' .. m.SCROLL_PADDING")).toBe("224:48:24");
    s.run(`UI = NS.windowState(); UI.moduleScroll:GetScript("OnMouseWheel")(UI.moduleScroll, -1)`);
    expect(s.run("return UI.moduleScroll:GetVerticalScroll()")).toBe("48");
    s.run(`for _ = 1, 100 do UI.moduleScroll:GetScript("OnMouseWheel")(UI.moduleScroll, -1) end`);
    expect(s.run("return tostring(UI.moduleScroll:GetVerticalScroll() == NS.layoutMath.scrollRange(#NS.MODULES * 22 + NS.layoutMath.SCROLL_PADDING, 100))")).toBe("true");
    s.run(`UI.moduleScroll:GetScript("OnMouseWheel")(UI.moduleScroll, 1000)`);
    expect(s.run("return UI.moduleScroll:GetVerticalScroll()")).toBe("0");
  });

  it("lets the wheel reach the very end even when the scrollbar's own range is stale or stepped", () => {
    const s = openWindow(1);
    s.run(`UI = NS.windowState(); BAR = UI.moduleScroll.ScrollBar`);
    expect(s.run("return BAR.max")).toBe("0"); // stale: the game has not re-measured yet
    const end = "NS.layoutMath.scrollRange(#NS.MODULES * 22 + NS.layoutMath.SCROLL_PADDING, 100)";
    s.run(`for _ = 1, 100 do UI.moduleScroll:GetScript("OnMouseWheel")(UI.moduleScroll, -1) end`);
    expect(s.run(`return tostring(UI.moduleScroll:GetVerticalScroll() == ${end})`)).toBe("true");
    // One tick moves a useful distance and the bar keeps its step at 1 (no 48 px snapping).
    expect(s.run("return BAR.step")).toBe("1");
    s.run(`UI.moduleScroll:SetVerticalScroll(0); BAR:SetValue(0); NS.resetScrollWanted(UI.moduleScroll); UI.moduleScroll:GetScript("OnMouseWheel")(UI.moduleScroll, -1)`);
    expect(s.run("return UI.moduleScroll:GetVerticalScroll()")).toBe("48");
  });

  it("prints scroll numbers for /guilded debug scroll without needing /script", () => {
    const s = openWindow(1);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Standings")
      UI.guildScroll:GetScript("OnMouseWheel")(UI.guildScroll, -1); NS.commandHandlers.debug({ "scroll" })`);
    const out = s.chat().join(" | ");
    expect(out).toContain("scroll debug, page Standings");
    expect(out).toContain("estimated range=");
    expect(out).toContain("wheel ticks=1");
  });

  it("has one Settings tab: announcements are inside it, Info and data is its closed Advanced view", () => {
    const s = openWindow(1);
    const names = s.run(`local names = {}; for _, t in ipairs(NS.windowState().tabs) do names[#names + 1] = t.name end; return table.concat(names, ",")`);
    expect(names).not.toContain("Announcements");
    expect(names).not.toContain("Info");
    expect(names).toContain("Tools");
    // Closed by default; the old page names still open Settings (Info opens the Advanced view).
    s.run(`NS.windowState().selectTabByName("Tools")`);
    expect(s.run(`return tostring(NS.windowState().settingsAdvanced:IsShown())`)).toBe("false");
    expect(s.run(`return tostring(NS.windowState().settingsGeneral:IsShown())`)).toBe("true");
    // From another tab (showing the page resets it to the general view first).
    s.run(`NS.windowState().selectTabByName("Home")`);
    s.run(`NS.windowState().selectTabByName("Info")`);
    expect(s.run(`return tostring(NS.windowState().settingsAdvanced:IsShown())`)).toBe("true");
    expect(s.run(`return tostring(NS.windowState().settingsGeneral:IsShown())`)).toBe("false");
    s.run(`NS.windowState().selectTabByName("Home")`);
    s.run(`NS.windowState().selectTabByName("Announcements")`);
    expect(s.run(`return tostring(NS.windowState().settingsAdvanced:IsShown())`)).toBe("false");
    expect(s.run(`return tostring(NS.windowState().settingsGeneral:IsShown())`)).toBe("true");
  });

  it("lays the Settings page out without overlaps, with the call alerts in the scrolling Advanced view", () => {
    const s = openWindow(1);
    // Every widget anchored TOPLEFT to its parent: its box from the anchor and its own size (a check box adds its label).
    const report = s.run(String.raw`
      local W = NS.windowState()
      local function box(f)
        local p = f.points[1]
        local w = rawget(f, "width") or 100
        -- The frames' fixed string width (50) widens every short button to 70 here: size those by their text instead.
        local text = rawget(f, "text")
        if w == 70 and type(text) == "string" then w = math.max(30, #text * 7 + 20) end
        local h = rawget(f, "height") or 22
        local label = rawget(f, "label")
        if type(label) == "table" and type(label.text) == "string" then w = w + 2 + #label.text * 6 end
        return p[4], p[5], w, h
      end
      local problems, count = {}, 0
      local function walk(parent)
        local list = {}
        for _, f in ipairs(parent.children) do
          local p = f.points[1]
          if p and p[1] == "TOPLEFT" and p[2] == parent and type(p[4]) == "number" and type(p[5]) == "number" then list[#list + 1] = f end
          walk(f)
        end
        for i = 1, #list do
          local x1, y1, w1, h1 = box(list[i])
          count = count + 1
          for j = i + 1, #list do
            local x2, y2, w2, h2 = box(list[j])
            if x1 < x2 + w2 and x2 < x1 + w1 and y1 > y2 - h2 and y2 > y1 - h1 then
              problems[#problems + 1] = string.format("(%d,%d %dx%d) overlaps (%d,%d %dx%d)", x1, y1, w1, h1, x2, y2, w2, h2)
            end
          end
        end
      end
      walk(W.settingsGeneral)
      walk(W.settingsAdvanced)
      return count .. "|" .. table.concat(problems, "; ")`);
    const [count, problems] = report.split("|");
    expect(Number(count)).toBeGreaterThan(20);
    expect(problems).toBe("");
    // The block is in the Advanced view (which scrolls), not squeezed into the general page above the Modules list.
    expect(s.run(`return tostring(NS.windowState().callAlertSound ~= nil) .. tostring(NS.windowState().callAlertHeight)`)).toBe("true104");
    expect(s.run(`local W = NS.windowState(); local function inside(parent, target) for _, f in ipairs(parent.children) do if f == target or inside(f, target) then return true end end return false end return tostring(inside(W.settingsAdvanced, W.callAlertSound)) .. tostring(inside(W.settingsGeneral, W.callAlertSound))`)).toBe("truefalse");
    // The block fits in its reserved height: label 0, buttons -16, checks -44 and -68 (24 high).
    expect(s.run(`local W = NS.windowState(); return W.callAlertQuiet.points[1][5] - W.callAlertSound.points[1][5]`)).toBe("-24");
  });

  it("makes Settings a quick-settings page with real check boxes and one button to the game's options", () => {
    const s = openWindow(5);
    s.run(`NS.windowState().selectTabByName("Tools")`);
    const labels = s.run(`local out = {}; for _, f in ipairs(FRAMES) do if f.text and f.text ~= "" then out[#out + 1] = f.text end end; return table.concat(out, "|")`);
    expect(labels).toContain("All settings: Options > AddOns > Guilded");
    for (const gone of ["Login summary on", "Login summary off", "Main names in chat on", "Main names in chat off"]) expect(labels).not.toContain(gone);
    expect(s.run(`return tostring(NS.windowState().quickChecks ~= nil)`)).toBe("true");
  });

  it("hangs the Modules heading below the help text instead of at a fixed offset", () => {
    const s = openWindow(5);
    expect(s.run(`local top; for _, p in ipairs(NS.windowState().moduleScroll.points) do if p[1] == "TOPLEFT" then top = p end end
      return tostring(top[2] ~= nil and top[3] == "BOTTOMLEFT" and top[5] == -6)`)).toBe("true");
  });

  it("offers linking on Home without a code box, and shows the state", () => {
    const s = openWindow(5, `function IsInGuild() return true end; GetInventoryItemLink = function() return nil end`);
    s.run(`NS.windowState().selectTabByName("Home")`);
    expect(homeText(s, "linkStatus")).toContain("Not linked to Discord yet.");
    // No verify code box any more (links are confirmed by sync); a code saved before still shows as waiting.
    expect(s.run(`return tostring(NS.windowState().linkBox)`)).toBe("nil");
    s.run(`GuildedDB.verifyCode = "ABCDEFGH"; NS.windowState().selectTabByName("Home")`);
    expect(homeText(s, "linkStatus")).toContain("Waiting for the next sync");
    // Once the member shows up in the shared standings, the addon knows they are linked.
    s.run(`NS.getStanding = function() return { ep = 1, gp = 1, pr = 1 } end; NS.windowState().selectTabByName("Home")`);
    expect(homeText(s, "linkStatus")).toContain("Linked to Discord.");
  });

  it("hides the link block for guilds without Discord and for players outside a guild", () => {
    const s = openWindow(5, `function IsInGuild() return false end`);
    s.run(`NS.windowState().selectTabByName("Home")`);
    expect(s.run("return tostring(NS.windowState().linkStatus.shown)")).toBe("false");
  });

  it("no longer sends officers to a Loot tab the guild window does not have", () => {
    const s = openWindow(1);
    const labels = s.run(`local out = {}; for _, f in ipairs(FRAMES) do if f.text and f.text ~= "" then out[#out + 1] = f.text end end; return table.concat(out, " ")`);
    expect(labels).not.toContain("are on the Loot tab");
    expect(labels).toContain("Loot page of the /guilded window");
  });

  it("hides the Unsent changes block on pages that only read", () => {
    const s = openWindow(5);
    s.run(`UI = NS.windowState(); UI.selectTabByName("Open raids")`);
    expect(s.run("return tostring(UI.sidebarSync.shown)")).toBe("false");
    s.run(`UI.selectTabByName("Home")`);
    expect(s.run("return tostring(UI.sidebarSync.shown)")).toBe("true");
  });

  it("starts Open raids on the player's own realm and hides paging for a single page", () => {
    const s = openWindow(5, `function GetRealmName() return "Forever" end`);
    expect(s.run("return NS.windowState().pugRealm:GetText()")).toBe("Forever");
    s.load("Modules/PublicRaids.lua");
    s.run(`NS.windowState().refreshPugs()`);
    expect(s.run("return tostring(NS.windowState().pugPaging[1].shown)")).toBe("false");
  });

});

describe("minimap button shortcuts (Track E2)", () => {
  const setup = (rank = 5) => {
    const s = openWindow(rank);
    s.run(String.raw`
      KEYS = {}
      function IsAltKeyDown() return KEYS.alt == true end
      function IsShiftKeyDown() return KEYS.shift == true end
      function IsControlKeyDown() return KEYS.ctrl == true end
      COMBAT = false
      function InCombatLockdown() return COMBAT end
      DONE = {}
      NS.runCommand = function(text) DONE[#DONE + 1] = text end
      NS.dungeonScorePanel = { open = function(mode) DONE[#DONE + 1] = "dungeons " .. mode end }
    `);
    return s;
  };
  const click = (s: LuaSession, button: string, keys = "") =>
    s.run(`KEYS = { ${keys} }; return NS.minimapClick(${JSON.stringify(button)})`);

  it("routes each click to its action", () => {
    const s = setup();
    expect(click(s, "LeftButton")).toBe("window");
    // The other modifier clicks are gone: they open the window like a plain click.
    expect(click(s, "LeftButton", "shift = true")).toBe("window");
    expect(click(s, "LeftButton", "ctrl = true")).toBe("window");
    expect(click(s, "LeftButton", "alt = true")).toBe("window");
    expect(click(s, "MiddleButton")).toBe("window");
    expect(click(s, "RightButton")).toBe("menu");
    expect(click(s, "RightButton", "shift = true")).toBe("unavailable");
    s.run(`NS.callForHelp = { open = function() DONE[#DONE + 1] = "sos" end }; COMBAT = true`);
    expect(click(s, "RightButton", "shift = true")).toBe("help"); // works in combat
    expect(s.run(`return table.concat(DONE, ",")`)).toBe("sos");
  });
  it("lists the short set of clicks in the tooltip", () => {
    const s = setup();
    // The compartment callback fills a tooltip of Guilded's own (CreateFrame), never the game's GameTooltip.
    s.run(`TIP = {}; GAME = 0
      GameTooltip = { SetOwner = function() GAME = GAME + 1 end, AddLine = function() GAME = GAME + 1 end, Show = function() GAME = GAME + 1 end, Hide = function() GAME = GAME + 1 end }
      local make = CreateFrame
      CreateFrame = function(kind, name, ...)
        if name == "GuildedCompartmentTooltip" then
          return { SetOwner = function() end, AddLine = function(_, t) TIP[#TIP + 1] = t end, Show = function() end, Hide = function() end }
        end
        return make(kind, name, ...)
      end
      Guilded_OnAddonCompartmentEnter(nil, UIParent)
      Guilded_OnAddonCompartmentLeave()`);
    expect(s.run("return GAME")).toBe("0");
    const tip = s.run(`return table.concat(TIP, "|")`);
    for (const word of ["Left-click", "Right-click: quick menu"]) expect(tip).toContain(word);
    for (const word of ["Shift-click", "Ctrl-click", "Alt-click", "Middle-click"]) expect(tip).not.toContain(word);
  });
  it("does nothing protected in combat, apart from toggling Guilded's own window", () => {
    const s = setup();
    s.run(`COMBAT = true`);
    expect(click(s, "RightButton")).toBe("blocked");
    expect(s.run(`return #DONE`)).toBe("0");
  });

  it("hides the click catcher when the menu closes by Escape, so the next click reaches the button", () => {
    const s = setup();
    click(s, "RightButton");
    s.run(`for _, f in ipairs(FRAMES) do if f.frameName == "GuildedQuickMenu" then MENU = f end end`);
    expect(s.run(`return tostring(MENU.catcher.shown)`)).toBe("true");
    // Escape hides the frame through UISpecialFrames; the game then runs its OnHide script.
    s.run(`MENU:Hide(); MENU.scripts.OnHide(MENU)`);
    expect(s.run(`return tostring(MENU.catcher.shown)`)).toBe("false");
    expect(click(s, "LeftButton")).toBe("window");
  });

  it("the quick menu has three items: dungeons, call for help, settings (no separate guild map entry)", () => {
    const s = setup();
    click(s, "RightButton");
    s.run(`for _, f in ipairs(FRAMES) do if f.frameName == "GuildedQuickMenu" then MENU = f end end`);
    expect(s.run(`return tostring(#MENU.buttons)`)).toBe("2");
    s.run(`NS.callForHelp = { open = function() DONE[#DONE + 1] = "help" end }`);
    click(s, "RightButton");
    const names = s.run(`local t = {}; for i = 1, #MENU.buttons do if MENU.buttons[i].shown then t[#t + 1] = MENU.buttons[i].text.text end end; return table.concat(t, ",")`);
    expect(names).toBe("Dungeons,Call for help,Settings");
  });

  it("the quick menu has a Layer invite entry that asks for an invite like the tab's Change layer button", () => {
    const s = setup();
    s.run(`NS.layerInvite = { ask = function() DONE[#DONE + 1] = "layer" end }`);
    click(s, "RightButton");
    s.run(`for _, f in ipairs(FRAMES) do if f.frameName == "GuildedQuickMenu" then MENU = f end end`);
    const names = s.run(`local t = {}; for i = 1, #MENU.buttons do if MENU.buttons[i].shown then t[#t + 1] = MENU.buttons[i].text.text end end; return table.concat(t, ",")`);
    expect(names).toBe("Dungeons,Layer invite,Settings");
    s.run(`for i = 1, #MENU.buttons do if MENU.buttons[i].text.text == "Layer invite" then MENU.buttons[i].scripts.OnClick(MENU.buttons[i]) end end`);
    expect(s.run(`return tostring(DONE[#DONE])`)).toBe("layer");
  });

  it("the quick menu has Guild invites (the To invite window) only for a player whose rank can invite to the guild", () => {
    const s = setup();
    s.run(`CAN = false
      NS.layerInvite = { ask = function() DONE[#DONE + 1] = "layer" end }
      NS.inviteQueue = { canInvite = function() return CAN end, open = function() DONE[#DONE + 1] = "invites" end }`);
    const names = () => {
      click(s, "RightButton");
      s.run(`for _, f in ipairs(FRAMES) do if f.frameName == "GuildedQuickMenu" then MENU = f end end`);
      return s.run(`local t = {}; for i = 1, #MENU.buttons do if MENU.buttons[i].shown then t[#t + 1] = MENU.buttons[i].text.text end end; return table.concat(t, ",")`);
    };
    expect(names()).toBe("Dungeons,Layer invite,Settings");
    s.run(`CAN = true`);
    expect(names()).toBe("Dungeons,Layer invite,Guild invites,Settings");
    s.run(`for i = 1, #MENU.buttons do if MENU.buttons[i].shown and MENU.buttons[i].text.text == "Guild invites" then MENU.buttons[i].scripts.OnClick(MENU.buttons[i]) end end`);
    expect(s.run(`return tostring(DONE[#DONE])`)).toBe("invites");
    // Rank lost the right: the entry goes away again.
    s.run(`CAN = false`);
    expect(names()).toBe("Dungeons,Layer invite,Settings");
  });
});

// 8.5 in-game test (French Forever): the minimap button was missing and /guilded minimap show was silent.
describe("the minimap button", () => {
  // A frame that really reports whether it is visible, and a client that rejects the middle button and the highlight texture.
  const STRICT_CLIENT = String.raw`
    local make = CreateFrame
    function CreateFrame(kind, frameName, ...)
      local f = make(kind, frameName, ...)
      if frameName == "GuildedMinimapButton" then
        MINIMAP_BUTTON = f
        f.IsVisible = function(self) return self.shown end
        f.RegisterForClicks = function(self, ...)
          for _, name in ipairs({ ... }) do if name == "MiddleButtonUp" then error("unknown click type") end end
          self.clicks = { ... }
        end
        f.SetHighlightTexture = function() error("no such texture") end
      end
      return f
    end
  `;
  const minimap = (s: LuaSession, ...args: string[]) => s.run(`NS.commandHandlers["minimap"]({ ${args.map((a) => JSON.stringify(a)).join(", ")} }); return NS.windowState and "ok" or "ok"`);

  it("is anchored and shown even when the client refuses parts of its setup", () => {
    const s = openWindow(1, STRICT_CLIENT);
    expect(s.run(`return tostring(MINIMAP_BUTTON.shown) .. ":" .. #MINIMAP_BUTTON.points .. ":" .. #MINIMAP_BUTTON.clicks`)).toBe("true:1:2");
  });

  it("always says what show, hide and reset did", () => {
    const s = openWindow(1, STRICT_CLIENT);
    minimap(s, "hide");
    expect(s.chat().join("\n")).toContain("Minimap button hidden");
    expect(s.run(`return tostring(MINIMAP_BUTTON.shown)`)).toBe("false");
    minimap(s, "show");
    expect(s.chat().join("\n")).toContain("Minimap button shown");
    expect(s.run(`return tostring(MINIMAP_BUTTON.shown) .. ":" .. tostring(GuildedDB.settings.minimapHidden)`)).toBe("true:false");
    minimap(s, "reset");
    expect(s.chat().filter((line) => line.includes("Minimap button shown")).length).toBe(2);
  });

  it("defaults to the lower right, away from the game's own round buttons (9.0.1)", () => {
    const s = openWindow(1, STRICT_CLIENT);
    // Button x/y offset from the minimap centre: lower right is positive x, negative y.
    expect(s.run(`local p = MINIMAP_BUTTON.points[#MINIMAP_BUTTON.points]; return (p[4] > 0 and p[5] < 0) and "lower-right" or (p[4] .. "," .. p[5])`)).toBe("lower-right");
  });

  it("moves a position saved at the old default once, and keeps a dragged one", () => {
    const moved = openWindow(1, STRICT_CLIENT + `
      GuildedDB = { settings = { minimapAngle = math.rad(220) } }`);
    expect(moved.run(`return tostring(GuildedDB.settings.minimapAngle)`)).toBe("nil");
    expect(moved.run(`return tostring(GuildedDB.settings.minimapAngleMoved)`)).toBe("true");
    const custom = openWindow(1, STRICT_CLIENT + `
      GuildedDB = { settings = { minimapAngle = math.rad(100) } }`);
    expect(custom.run(`return string.format("%.2f", GuildedDB.settings.minimapAngle)`)).toBe("1.75");
  });

  it("moves the button onto the screen when the minimap itself is hidden", () => {
    const s = openWindow(1, STRICT_CLIENT);
    // Button shows but the game says it is not visible (its parent is hidden).
    s.run(`MINIMAP_BUTTON.IsVisible = function() return false end`);
    minimap(s, "show");
    expect(s.chat().join("\n")).toContain("top right of the screen");
    expect(s.run(`return MINIMAP_BUTTON.points[1][1]`)).toBe("TOPRIGHT");
  });
});

describe("Home page link buttons (8.5 in-game fix)", () => {
  it("has no Save code or Remove code buttons any more (links are confirmed by sync)", () => {
    const s = openWindow(1);
    expect(s.run(`for _, f in ipairs(FRAMES) do if f.text == "Save code" or f.text == "Remove code" then return "found" end end; return "none"`)).toBe("none");
  });
});

describe("window geometry that must not move (UI polish)", () => {
  const ys = (s: LuaSession) => JSON.parse(s.run(`local t = {}; for _, g in ipairs({ "Home", "Guild", "Dungeons", "Crafting", "Raids", "Officer", "Settings" }) do
      local b = NS.windowState().groupButtons[g]
      if b and b.shown then t[#t + 1] = string.format('"%s":%d', g, b.points[1][5]) end end
      return "{" .. table.concat(t, ",") .. "}"`)) as Record<string, number>;

  it("keeps the left menu where it is when a section opens", () => {
    const s = openWindow(1);
    const base = ys(s);
    expect(Object.keys(base).length).toBeGreaterThan(3);
    for (const group of Object.keys(base)) {
      s.run(`NS.windowState().groupButtons.${group}.scripts.OnClick()`);
      expect(ys(s)).toEqual(base);
    }
  });

  it("puts the Player field below the section row and the page below the field", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick(); NS.windowState().selectTabByName("Standings")`);
    const g = (code: string) => Number(s.run(code));
    const lines = g(`return NS.windowState().sectionLines`);
    expect(lines).toBeGreaterThan(0);
    const rowBottom = 12 + 4 + 22 + 24 * (lines - 1); // 4 px lower under the 9.6.10 gold frame
    const boxTop = -g(`return NS.windowState().playerBox.points[1][5]`);
    expect(boxTop).toBeGreaterThanOrEqual(rowBottom);                                  // not over the row
    const scrollTop = -g(`for _, p in ipairs(NS.windowState().guildScroll.points) do if p[1] == "TOPLEFT" then return p[5] end end`);
    expect(scrollTop).toBeGreaterThanOrEqual(boxTop + 22);                             // not over the field
    // The gold rule sits between the row and the field, across neither.
    const ruleLine = () => -g(`for _, p in ipairs(NS.windowState().headerRule.points) do if p[1] == "TOPLEFT" then RULE = p[5] end end; return RULE`) + 8;
    expect(ruleLine()).toBeGreaterThanOrEqual(rowBottom);
    expect(ruleLine()).toBeLessThanOrEqual(boxTop);
    // Without the field the page starts below the row and its rule: at 70 under one line (66, plus 4 px under the 9.6.10 gold frame).
    s.run(`NS.windowState().selectTabByName("Guild overview")`);
    expect(g(`return NS.windowState().pageTop`)).toBe(lines > 1 ? rowBottom + 16 : 70);
    expect(ruleLine()).toBeGreaterThanOrEqual(lines > 1 ? rowBottom : 58);
    expect(g(`return NS.windowState().pageTop`)).toBeGreaterThan(ruleLine());
  });
});

// 27 December 2026 (in-game test of 10.4.0): the Admin page kept showing EP 0 and GP 0 after an award in a raid core with its own points.
describe("the Admin page in a guild with points per raid core", () => {
  it("shows the core's points and what this PC recorded for that core", () => {
    const s = openWindow(0, "", ["Modules/Loot.lua"]);
    s.run(`NS.loot.core = function() return { id = "c1", name = "Night Shift", pool = true } end
      NS.runCommand("award Kev 50 Boss kill"); NS.runCommand("gp Kev 20 Sword")
      NS.windowState().playerBox:SetText("Kev"); NS.windowState().selectTabByName("EPGP"); NS.commandHandlers["menu"](); NS.commandHandlers["menu"]()`);
    const text = s.run("return NS.windowState().epgpInfo.text");
    expect(text).toContain("Night Shift: EP 50   GP 20");
    expect(text).toContain("Recorded on this PC:  EP 50   GP 20");
  });
});

// Fresh-install test (22 December 2026): with Dungeon board open, Role grades and Duels on the Guild row's second
// line did nothing. The locked pane moved 30 px up into the gap above the page, and it takes clicks, so it covered that line.
describe("the locked dungeons pane under a two-line section row", () => {
  const LOCKED_PANE = String.raw`NS.dungeonScorePanel = { open = function(mode) openedMode = mode end }
    NS.dungeonStats = { buildRolePage = function() end, compute = function() return false end }
    NS.dungeonScorePanel.embed = function(page)
      if NS.dungeonScorePanel.embedded then return NS.dungeonScorePanel.embedded end
      PANE = { shown = false, refreshed = 0, parent = page, Show = function(self) self.shown = true end, Hide = function(self) self.shown = false end,
        IsShown = function(self) return self.shown end, Refresh = function(self) self.refreshed = self.refreshed + 1 end,
        SetParent = function(self, p) self.parent = p end, GetParent = function(self) return self.parent end,
        ClearAllPoints = function(self) self.lift = nil end, SetPoint = function(self, a, rel, b, x, y) self.lift = y end,
        lockTab = function(tab) PANE.tab = tab end, setTab = function(tab) PANE.tab = tab end }
      NS.dungeonScorePanel.embedded = PANE
      return PANE
    end
    function SHOW_PAGE() local t = NS.windowState().tabs[NS.windowState().currentTab]; if t.page.scripts.OnShow then t.page.scripts.OnShow(t.page) end end`;

  it("keeps the pane below the section row's last line, and lifts it the full 30 px under a one-line row", () => {
    const s = openWindow(5, LOCKED_PANE);
    const g = (code: string) => Number(s.run(code));
    s.run(`NS.windowState().groupButtons.Guild.scripts.OnClick(); NS.windowState().selectTabByName("Dungeon board"); SHOW_PAGE(); NS.windowState().placePageTop()`);
    expect(s.run("return tostring(PANE.tab)")).toBe("board");
    const lines = g(`return NS.windowState().sectionLines`);
    const rowBottom = 12 + 4 + 22 + 24 * (lines - 1);
    const paneTop = g(`return NS.windowState().pageTop`) - g(`return PANE.lift`);
    expect(paneTop).toBeGreaterThanOrEqual(rowBottom);
    // The Dungeons pages have a one-line row: the pane still takes the whole gap, as before.
    s.run(`NS.windowState().groupButtons.Dungeons.scripts.OnClick(); NS.windowState().selectTabByName("Dungeon runs"); SHOW_PAGE(); NS.windowState().placePageTop()`);
    expect(s.run("return tostring(PANE.tab)")).toBe("run");
    if (g(`return NS.windowState().sectionLines`) === 1) expect(g(`return PANE.lift`)).toBe(30);
  });
});

describe("the page title line under the section row", () => {
  it("shows where you are under a one-line row, and nothing where there is no room", () => {
    const s = openWindow(1);
    s.run(`NS.windowState().groupButtons.Home.scripts.OnClick()`);
    expect(s.run(`return tostring(NS.windowState().sectionLines)`)).toBe("1"); // Home has two short pages: one line
    expect(s.run(`return NS.windowState().pageHint.text`)).toContain("Home");
    expect(s.run(`return tostring(NS.windowState().pageHint.shown)`)).not.toBe("false");
    s.run(`NS.windowState().selectTabByName("Me")`); // My character acts on a player: the Player field takes the place
    expect(s.run(`return NS.windowState().pageHint.text`)).toBe("");
  });
});

// 9.3.1 taint guard (13 Nov 2026: "Guilded tried to call GuildedPanel:Show()" in a duel). A frame with a secure descendant is
// protected in combat, so the window must hold no secure frame, and the one secure button (the /reload save button) must not
// be touched in combat at all.
describe("taint guard: the window holds no secure frame", () => {
  const SECURE_SETUP = String.raw`
    SECURE = {}; COMBAT = false; TOUCHED = {}
    function InCombatLockdown() return COMBAT end
    local base = CreateFrame
    CreateFrame = function(kind, name, parent, template)
      local f = base(kind, name, parent, template)
      f.parentRef = parent
      if type(template) == "string" and template:find("Secure") then
        SECURE[#SECURE + 1] = f
        for _, method in ipairs({ "Show", "Hide", "SetPoint", "ClearAllPoints", "SetParent", "SetSize", "SetWidth", "SetHeight" }) do
          local original = f[method]
          f[method] = function(self, ...)
            if COMBAT then TOUCHED[#TOUCHED + 1] = method end
            return original(self, ...)
          end
        end
      end
      return f
    end`;
  // The follower frame is found by its name; the game fires PLAYER_REGEN_DISABLED just before the lockdown starts, so the
  // event runs while COMBAT is still false and the button can still be hidden.
  const regen = (which: string) => `for _, f in ipairs(FRAMES) do if f.frameName == "GuildedSendButtonFollower" then f.scripts.OnEvent(f, "PLAYER_REGEN_${which}") end end`;
  const startCombat = (s: LuaSession) => { s.run(regen("DISABLED")); s.run("COMBAT = true; TOUCHED = {}"); };
  const endCombat = (s: LuaSession) => { s.run(`COMBAT = false; ${regen("ENABLED")}`); };
  const waitLabel = (s: LuaSession) => s.run("return tostring(NS.windowState().sendWait.shown)");
  const buttonShown = (s: LuaSession) => s.run("return tostring(SECURE[1].shown)");
  const panelOf = (s: LuaSession) => s.run(`for _, f in ipairs(FRAMES) do if f.frameName == "GuildedPanel" then PANEL = f end end; return tostring(PANEL ~= nil)`);

  it("keeps the secure send button out of the window: parent UIParent, nothing anchored to the window", () => {
    const s = openWindow(5, SECURE_SETUP);
    // The button is built when the window is, which is after SECURE_SETUP wrapped CreateFrame.
    expect(panelOf(s)).toBe("true");
    expect(s.run("return #SECURE")).toBe("1");
    expect(s.run("return tostring(SECURE[1].parentRef == UIParent)")).toBe("true");
    // Not among the window's children, and no anchor point refers to the window (an anchor family would protect it too).
    expect(s.run(`local n = 0; for _, c in ipairs(PANEL.children) do if c == SECURE[1] then n = n + 1 end end; return n`)).toBe("0");
    expect(s.run(`local n = 0; for _, p in ipairs(SECURE[1].points) do if p[2] == PANEL then n = n + 1 end end; return n`)).toBe("0");
    expect(s.run("return tostring(NS.windowState().homeSave == NS.windowState().sidebarSave)")).toBe("true");
  });

  it("opens, closes, switches pages and moves the window in combat without touching a secure frame", () => {
    const s = openWindow(5, SECURE_SETUP);
    panelOf(s);
    s.run(`COMBAT = true; TOUCHED = {}`);
    s.run(`PANEL:Hide(); Guilded_ToggleWindow(); Guilded_ToggleWindow(); Guilded_ToggleWindow()`);
    s.run(`local st = NS.windowState(); for i = 1, math.min(#st.tabs, 6) do if st.tabs[i].visible then NS.windowState().selectTabByName(st.tabs[i].name) end end`);
    s.run(`NS.windowState().selectTabByName("Home")`); // a page that has the save button (the others are read-only)
    s.run(`PANEL:ClearAllPoints(); PANEL:SetPoint("CENTER", UIParent, "CENTER", 40, 10); PANEL.scripts.OnHide(PANEL); PANEL:Show(); PANEL.scripts.OnShow(PANEL)`);
    expect(s.run(`return table.concat(TOUCHED, ",")`)).toBe("");
    // The window follows the button back into place when the fight ends.
    s.run(`COMBAT = false; ${regen("ENABLED")}`);
    expect(s.run(`return tostring(SECURE[1].shown)`)).toBe("true");
    expect(s.run(`return tostring(NS.windowState().sendPending)`)).toBe("false");
  });

  // 10.0.3 (16 Dec 2026): opened from the minimap in a fight, the window could not be closed with its X. The template's click
  // goes through HideUIPanel, which does nothing for an addon window in combat; the X now hides the window itself.
  it("closes with its X in combat without going through HideUIPanel", () => {
    const s = openWindow(5, SECURE_SETUP + String.raw`
      PANEL_CALLS = 0
      function HideUIPanel(f) PANEL_CALLS = PANEL_CALLS + 1; if not COMBAT then f:Hide() end end`);
    panelOf(s);
    s.run(`COMBAT = true; TOUCHED = {}; PANEL:Show()`);
    expect(s.run(`return tostring(PANEL.shown)`)).toBe("true");
    s.run(`local close = NS.windowState().closeButton; close.scripts.OnClick(close, "LeftButton")`);
    expect(s.run(`return tostring(PANEL.shown)`)).toBe("false");
    expect(s.run(`return PANEL_CALLS`)).toBe("0");
    expect(s.run(`return table.concat(TOUCHED, ",")`)).toBe("");
  });

  it("hides the send button with the window and places it from the window's rectangle out of combat", () => {
    const s = openWindow(5, SECURE_SETUP);
    panelOf(s);
    expect(s.run(`return tostring(SECURE[1].shown)`)).toBe("true");
    s.run(`PANEL:Hide(); PANEL.scripts.OnHide(PANEL)`);
    expect(s.run(`return tostring(SECURE[1].shown)`)).toBe("false");
    s.run(`PANEL:Show(); PANEL.scripts.OnShow(PANEL)`);
    expect(s.run(`local p = SECURE[1].points[#SECURE[1].points]; return tostring(p[2] == UIParent) .. ":" .. p[1]`)).toBe("true:BOTTOMLEFT");
  });
  it("moves the send button with the window on every frame of a drag (17 Nov: it lagged behind), still never anchored to the window", () => {
    const s = openWindow(5, SECURE_SETUP);
    panelOf(s);
    s.run(`NS.windowState().selectTabByName("Home"); LEFT = 0; PANEL.GetLeft = function() return LEFT end
      for _, f in ipairs(FRAMES) do if f.frameName == "GuildedSendButtonFollower" then FOLLOW = f end end
      NS.windowState().updateSendButton()`);
    const x = () => s.run(`local p = SECURE[1].points[#SECURE[1].points]; return tostring(p[2] == UIParent) .. ":" .. tostring(p[4])`);
    expect(x()).toBe("true:18");
    // Not dragging: one short frame does not re-place it (the slow check runs a few times a second).
    s.run(`LEFT = 50; FOLLOW.scripts.OnUpdate(FOLLOW, 0.016)`);
    expect(x()).toBe("true:18");
    // Dragging: every frame places it from the window's new rectangle.
    s.run(`PANEL.scripts.OnDragStart(PANEL); LEFT = 100; FOLLOW.scripts.OnUpdate(FOLLOW, 0.016)`);
    expect(x()).toBe("true:118");
    s.run(`LEFT = 130; FOLLOW.scripts.OnUpdate(FOLLOW, 0.016)`);
    expect(x()).toBe("true:148");
    // Dropped: placed at once where the window stopped.
    s.run(`LEFT = 140; PANEL.scripts.OnDragStop(PANEL)`);
    expect(x()).toBe("true:158");
    expect(s.run("return tostring(NS.windowState().sendDragging)")).toBe("false");
    expect(s.run(`local n = 0; for _, p in ipairs(SECURE[1].points) do if p[2] == PANEL then n = n + 1 end end; return n`)).toBe("0");
    expect(s.run("return tostring(SECURE[1].parentRef == UIParent)")).toBe("true");
  });
  it("hides the send button when combat starts and keeps it hidden until combat ends: nothing invisible stays clickable", () => {
    const s = openWindow(5, SECURE_SETUP);
    panelOf(s);
    s.run(`NS.windowState().selectTabByName("Home")`);
    expect(buttonShown(s)).toBe("true");
    // 1. The window stays open and is dragged in combat.
    startCombat(s);
    expect(buttonShown(s)).toBe("false");
    expect(waitLabel(s)).toBe("true");
    s.run(`PANEL:ClearAllPoints(); PANEL:SetPoint("CENTER", UIParent, "CENTER", 90, 0); PANEL.scripts.OnShow(PANEL)`);
    expect(buttonShown(s)).toBe("false");
    // 2. The window is closed in combat.
    s.run(`PANEL:Hide(); PANEL.scripts.OnHide(PANEL)`);
    expect(buttonShown(s)).toBe("false");
    expect(waitLabel(s)).toBe("false");
    // 3. It is opened again in combat, and moved to a read-only page.
    s.run(`PANEL:Show(); PANEL.scripts.OnShow(PANEL)`);
    expect(buttonShown(s)).toBe("false");
    expect(waitLabel(s)).toBe("true");
    s.run(`NS.windowState().selectTabByName("Open raids")`);
    expect(buttonShown(s)).toBe("false");
    expect(waitLabel(s)).toBe("false");
    expect(s.run(`return table.concat(TOUCHED, ",")`)).toBe("");
    // After the fight: back, on the page that has it, and the label is gone.
    s.run(`NS.windowState().selectTabByName("Home")`);
    endCombat(s);
    expect(buttonShown(s)).toBe("true");
    expect(waitLabel(s)).toBe("false");
  });

  it("opens the window mid-fight without a send button (the button is hidden at the start of every fight)", () => {
    const s = openWindow(5, SECURE_SETUP);
    panelOf(s);
    s.run(`PANEL:Hide(); PANEL.scripts.OnHide(PANEL)`);
    startCombat(s);
    s.run(`PANEL:Show(); PANEL.scripts.OnShow(PANEL)`);
    expect(buttonShown(s)).toBe("false");
    expect(s.run(`return NS.windowState().sendWait.text`)).toContain("Save");
    endCombat(s);
    expect(buttonShown(s)).toBe("true");
  });
});

describe("Officer Gear table (9.5.5)", () => {
  it("keeps one line per member in every column, each with a name, clipped to the column", () => {
    const s = openWindow(1);
    s.run(`NS.ready.gearColumns = function()
      return { name = { "|cffffd100Alpha One|r", "|cffffd100Beta Two with a very long character name|r", "|cffffd100Gamma|r" },
        level = { "60", "53", "-" }, itemLevel = { "62", "50", "-" },
        problems = { "", "|cffff6060" .. string.rep("no enchant: Chest, ", 6) .. "|r", "" },
        seen = { "today", "3 d ago", "-" }, full = {}, fullByRow = { false, "x", false } }, 3
    end
    NS.windowState().selectTabByName("Gear")`);
    const names = s.run(`return NS.windowState().gearColumns.name.text`).split("\n");
    expect(names).toHaveLength(3);
    expect(names[0]).toContain("Alpha One");
    expect(names[1]).toContain("...");
    expect(names[2]).toContain("Gamma");
    const problems = s.run(`return NS.windowState().gearColumns.problems.text`).split("\n");
    expect(problems).toHaveLength(3);
    expect(problems[1]!.replace(/\|c[0-9a-f]{8}|\|r/g, "").length).toBeLessThanOrEqual(36);
    // Word wrap is never switched off: the game then draws only the first line of a multi-line column.
    expect(s.run(`return tostring(NS.windowState().gearColumns.name.wordWrap)`)).not.toBe("false");
  });
});

describe("rows of translated buttons (24 December 2026)", () => {
  const FAKES = `
    local function widget(kind, width)
      local w = { points = {}, width = width }
      function w:GetObjectType() return kind end
      function w:GetWidth() return self.width end
      function w:ClearAllPoints() self.points = {} end
      function w:SetPoint(...) self.points[#self.points + 1] = { ... } end
      function w:GetPoint(i) local p = self.points[i or 1]; if p then return p[1], p[2], p[3], p[4], p[5] end end
      return w
    end
    PAGE = {}
    A = NS.layoutMath.at(widget("Button", 160), PAGE, 0, -114)     -- wider than its 110 in French
    B = NS.layoutMath.at(widget("Button", 90), PAGE, 114, -114)
    HINT = NS.layoutMath.at(widget("FontString", 200), PAGE, 210, -119)
    FAR = NS.layoutMath.at(widget("Button", 90), PAGE, 500, -114)
    OTHER = NS.layoutMath.at(widget("Button", 90), PAGE, 114, -80)  -- another line
    TIED = NS.layoutMath.at(widget("Button", 90), PAGE, 120, -114); TIED:ClearAllPoints(); TIED:SetPoint("LEFT", FAR, "RIGHT", 6, 0)
    MOVED = NS.layoutMath.settleRows(PAGE)`;
  it("starts each button after the one before it, and leaves the rest where they were", () => {
    const s = openWindow(1);
    s.run(FAKES);
    const x = (name: string) => s.run(`return ${name}.points[1][1] .. ":" .. ${name}.points[1][4]`);
    expect(x("A")).toBe("TOPLEFT:0");
    expect(x("B")).toBe("TOPLEFT:164");
    expect(x("HINT")).toBe("TOPLEFT:258");
    expect(x("FAR")).toBe("TOPLEFT:500");
    expect(x("OTHER")).toBe("TOPLEFT:114");
    expect(x("TIED")).toBe("LEFT:6");
    expect(s.run("return MOVED")).toBe("2");
  });
});

describe("a chosen button is lit", () => {
  it("shows a gold wash and white text with LockHighlight, and takes both away again", () => {
    const s = openWindow(1);
    s.run(`local ui = NS.windowState(); B30, B60 = ui.secondsButtons[30], ui.secondsButtons[60]`);
    expect(s.run(`return tostring(rawget(B30, "guildedSkinWash") ~= nil) .. ":" .. tostring(rawget(B60, "guildedSkinWash") ~= nil)`)).toBe("true:false");
    s.run(`B30:UnlockHighlight(); B60:LockHighlight()`);
    expect(s.run(`return tostring(B30.guildedSkinWash.shown) .. ":" .. tostring(B60.guildedSkinWash.shown)`)).toBe("false:true");
  });
});
