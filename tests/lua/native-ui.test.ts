import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// 5 Dec 2026 polish: Guilded's pieces in the game's own windows (Modules/NativeUI.lua), the sidebar footer wording
// (SyncNow.lua), the options tab widths and quick settings (SettingsPage.lua), the profession buttons (ClientTools.lua)
// and the standalone addons' options page (Util.lua).
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

// Frames that remember their anchors and size, and can be given a rectangle.
const FRAMES = String.raw`
  local base = CreateFrame
  function CreateFrame(...)
    local f = base(...)
    f.points = {}
    f.SetPoint = function(self, ...) table.insert(self.points, { ... }) end
    f.ClearAllPoints = function(self) self.points = {} end
    f.SetSize = function(self, w, h) self.w, self.h = w, h end
    f.SetText = function(self, text) self.text = text end
    f.Show = function(self) self.shown = true end
    f.Hide = function(self) self.shown = false end
    f.IsShown = function(self) return self.shown == true end
    f.SetChecked = function(self, on) self.checked = on end
    f.GetChecked = function(self) return self.checked end
    return f
  end
  function rectFrame(l, r, t, b, shown)
    local f = CreateFrame()
    f.GetLeft = function() return l end; f.GetRight = function() return r end
    f.GetTop = function() return t end; f.GetBottom = function() return b end
    f.shown = shown ~= false
    return f
  end
`;

function native(extra = ""): LuaSession {
  const s = session = newLuaSession();
  s.run(`${FRAMES}
    COMBAT = false
    function InCombatLockdown() return COMBAT end
    MESSAGES = {}
    NS = { message = function(t) MESSAGES[#MESSAGES + 1] = t end, normalizeName = function(n) return n end,
      isGuildMember = function(n) return n == "Ann Lee" end, playerName = function() return "Kev Caron" end,
      openToolsPage = function(name) OPENED = name end, showCopyText = function(t, title) COPIED, COPY_TITLE = t, title end,
      moduleActive = function(key) return not (OFF and OFF[key]) end }
    ${extra}`);
  s.load("Modules/NativeUI.lua");
  return s;
}

describe("side tabs docked under the game's own tabs", () => {
  it("puts the tab directly under the last native tab, with the same size and gap", () => {
    const s = native();
    s.run(`
      HOST = rectFrame(0, 400, 500, 0)
      -- Four native tabs on the right edge, 32 high, 20 apart; one hidden tab and one inner frame that are not tabs.
      HOST.ChatTab = rectFrame(400, 432, 460, 428); HOST.RosterTab = rectFrame(400, 432, 408, 376)
      HOST.GuildBenefitsTab = rectFrame(400, 432, 356, 324); HOST.GuildInfoTab = rectFrame(400, 432, 304, 272)
      HOST.Hidden = rectFrame(400, 432, 252, 220, false)
      TAB = NS.nativeUI.sideTab(HOST, { title = "Guilded", onClick = function() CLICKED = true end })
      FOUND = NS.nativeUI.dock(TAB, HOST, { names = { "ChatTab", "RosterTab", "GuildBenefitsTab", "GuildInfoTab", "Hidden" }, trustNames = true })`);
    expect(s.run("return tostring(FOUND)")).toBe("true");
    const p = "TAB.points[1]";
    expect(s.run(`return ${p}[1] .. ' ' .. tostring(${p}[2] == HOST.GuildInfoTab) .. ' ' .. ${p}[3] .. ' ' .. ${p}[5]`)).toBe("TOP true BOTTOM -20");
    expect(s.run("return TAB.w .. 'x' .. TAB.h")).toBe("32x32");
    s.run("TAB.scripts.OnClick(TAB)");
    expect(s.run("return tostring(CLICKED)")).toBe("true");
  });

  it("docks the guild tab under WoW Forever's fifth guild tab (Preferred play), not on top of it", () => {
    // Seen in game 6 Dec 2026: GuildPreferredPlaySettingsTab sits under Info (Benefits hidden) and covered the Guilded tab.
    const minimap = readFileSync(new URL("../../addon/Guilded/Modules/Minimap.lua", import.meta.url), "utf8");
    const names = /view.TAB_NAMES = ({[^}]*})/.exec(minimap)?.[1];
    expect(names).toContain("GuildPreferredPlaySettingsTab");
    const s = native();
    s.run(`
      HOST = rectFrame(0, 400, 500, 0)
      HOST.ChatTab = rectFrame(400, 432, 460, 428); HOST.RosterTab = rectFrame(400, 432, 408, 376)
      HOST.GuildBenefitsTab = rectFrame(400, 432, 356, 324, false); HOST.GuildInfoTab = rectFrame(400, 432, 356, 324)
      HOST.GuildPreferredPlaySettingsTab = rectFrame(400, 432, 304, 272)
      TAB = NS.nativeUI.sideTab(HOST, { title = "Guilded" })
      NS.nativeUI.dock(TAB, HOST, { names = ${names}, trustNames = true, spacing = 20 })`);
    expect(s.run("return tostring(TAB.points[1][2] == HOST.GuildPreferredPlaySettingsTab) .. ' ' .. TAB.points[1][5]")).toBe("true -20");
  });

  it("finds unnamed side tabs by their place on the window's right edge, and docks under the lowest", () => {
    const s = native();
    s.run(`
      HOST = rectFrame(0, 400, 500, 0)
      A = rectFrame(401, 437, 440, 404); B = rectFrame(401, 437, 396, 360); BIG = rectFrame(0, 380, 480, 20)
      HOST.GetChildren = function() return A, B, BIG end
      TAB = NS.nativeUI.sideTab(HOST, {})
      NS.nativeUI.dock(TAB, HOST, { names = {} })`);
    expect(s.run("return tostring(TAB.points[1][2] == B) .. ' ' .. TAB.points[1][5] .. ' ' .. TAB.w")).toBe("true -8 36");
  });

  it("uses the game's own anchor gap before the window was laid out, and the fallback without any tab", () => {
    const s = native();
    s.run(`
      HOST = CreateFrame()
      HOST.RosterTab = CreateFrame(); HOST.RosterTab.shown = true
      HOST.GuildInfoTab = CreateFrame(); HOST.GuildInfoTab.shown = true
      HOST.GuildInfoTab.GetPoint = function() return "TOP", HOST.RosterTab, "BOTTOM", 0, -20 end
      TAB = NS.nativeUI.sideTab(HOST, {})
      NS.nativeUI.dock(TAB, HOST, { names = { "RosterTab", "GuildInfoTab" }, trustNames = true, spacing = 4 })`);
    expect(s.run("return tostring(TAB.points[1][2] == HOST.GuildInfoTab) .. ' ' .. TAB.points[1][5]")).toBe("true -20");
    s.run(`EMPTY = CreateFrame(); TAB2 = NS.nativeUI.sideTab(EMPTY, {})
      NS.nativeUI.dock(TAB2, EMPTY, { names = { "ChatTab" }, fallback = function(t) FELL = true end })`);
    expect(s.run("return tostring(FELL)")).toBe("true");
  });

  it("on a shown window counts only frames really on screen, and only the named tabs when they are found", () => {
    const s = native();
    s.run(`
      HOST = rectFrame(0, 400, 500, 0); HOST.IsVisible = function() return true end
      local function vis(f) f.IsVisible = function() return true end; return f end
      HOST.ChatTab = vis(rectFrame(400, 432, 460, 428)); HOST.GuildInfoTab = vis(rectFrame(400, 432, 356, 324))
      -- A hidden dialog's checkbox: IsShown says true, but it is not on screen (WoW Forever, 5 December 2026).
      DIALOG = rectFrame(0, 400, 300, 100); CHECK = rectFrame(410, 430, 200, 180)
      DIALOG.GetChildren = function() return CHECK end
      HOST.GetChildren = function() return DIALOG end
      TAB = NS.nativeUI.sideTab(HOST, {})
      NS.nativeUI.dock(TAB, HOST, { names = { "ChatTab", "GuildInfoTab" }, trustNames = true })`);
    expect(s.run("return tostring(TAB.points[1][2] == HOST.GuildInfoTab)")).toBe("true");
    s.run(`CHECK.IsVisible = function() return false end; HOST.ChatTab = nil; HOST.GuildInfoTab = nil
      NS.nativeUI.dock(TAB, HOST, { names = {}, fallback = function() FELL = true end })`);
    expect(s.run("return tostring(FELL)")).toBe("true");
  });

  it("uses WoW Forever's SocialUIFrame for the Social tab when it exists", () => {
    const s = native();
    s.run(`FriendsFrame = rectFrame(0, 380, 500, 0); SocialUIFrame = rectFrame(0, 380, 500, 0)
      SocialUIFrame.GetChildren = function() return rectFrame(380, 412, 450, 418), rectFrame(380, 412, 410, 378) end
      NS.nativeUI.attachAll()`);
    expect(s.run("return tostring(NS.nativeUI.friendsHost == SocialUIFrame) .. ' ' .. NS.nativeUI.friendsTab.points[1][5]")).toBe("true -8");
  });

  it("draws the tab above the window's art, with the emblem inset to the size of the game's icons", () => {
    const s = native();
    s.run(`
      local base = CreateFrame
      CreateFrame = function(...) local f = base(...)
        f.SetFrameLevel = function(self, l) self.level = l end
        f.SetFrameStrata = function(self, st) self.strata = st end
        f.SetNormalTexture = function(self, t) self.normal = base(); self.normal.points = {}
          self.normal.SetPoint = function(n, ...) table.insert(n.points, { ... }) end; self.normal.ClearAllPoints = function(n) n.points = {} end end
        f.GetNormalTexture = function(self) return self.normal end
        return f end
      HOST = rectFrame(0, 400, 500, 0); HOST.GetFrameLevel = function() return 3 end; HOST.GetFrameStrata = function() return "HIGH" end
      TAB = NS.nativeUI.sideTab(HOST, {})`);
    expect(s.run("return TAB.level .. ' ' .. TAB.strata .. ' ' .. TAB.normal.points[1][4] .. ' ' .. TAB.normal.points[2][5]")).toBe("13 HIGH 3 3");
  });

  it("never moves a tab in combat", () => {
    const s = native();
    s.run(`HOST = rectFrame(0, 400, 500, 0); HOST.ChatTab = rectFrame(400, 432, 460, 428)
      TAB = NS.nativeUI.sideTab(HOST, {}); TAB.points = { "kept" }; COMBAT = true
      FOUND = NS.nativeUI.dock(TAB, HOST, { names = { "ChatTab" }, trustNames = true })`);
    expect(s.run("return tostring(FOUND) .. ' ' .. tostring(TAB.points[1])")).toBe("false kept");
  });

  it("adds a Guilded tab to the Social window that opens the raid view", () => {
    const s = native();
    s.run(`FriendsFrame = rectFrame(0, 380, 500, 0)
      FriendsFrame.GetChildren = function() return rectFrame(380, 412, 450, 418), rectFrame(380, 412, 410, 378) end
      NS.nativeUI.attachAll()`);
    expect(s.run("return tostring(NS.nativeUI.friendsTab ~= nil) .. ' ' .. NS.nativeUI.friendsTab.points[1][5]")).toBe("true -8");
    s.run("NS.nativeUI.friendsTab.scripts.OnClick(NS.nativeUI.friendsTab)");
    expect(s.run("return OPENED")).toBe("Signups");
    s.run("OFF = { raidsignup = true }; NS.nativeUI.friendsTab.scripts.OnClick(NS.nativeUI.friendsTab)");
    expect(s.run("return OPENED")).toBe("Open raids");
    s.run("COMBAT = true; OPENED = nil; NS.nativeUI.friendsTab.scripts.OnClick(NS.nativeUI.friendsTab)");
    expect(s.run("return tostring(OPENED)")).toBe("nil");
  });

  it("does nothing at login when the game has none of these windows", () => {
    const s = native();
    s.run("fire_event('PLAYER_LOGIN'); fire_event('ADDON_LOADED')");
    expect(s.run("return tostring(NS.nativeUI.friendsTab) .. tostring(NS.nativeUI.gearButton) .. tostring(NS.nativeUI.menusAdded)")).toBe("nilnilnil");
  });
});

describe("right-click menus on players", () => {
  const MENU = `
    function newRoot() local r = { buttons = {} }
      function r:CreateButton(text, fn) self.buttons[#self.buttons + 1] = { text = text, fn = fn } end
      function r:CreateDivider() end
      function r:CreateTitle(text) self.title = text end
      return r end`;

  it("registers through Menu.ModifyMenu only, and adds the character line (and the duel line for guildmates)", () => {
    const s = native(`NS.duels = { headToHead = function(a, b) return b == "Ann Lee" and { wins = 3, losses = 1 } or { wins = 0, losses = 0 } end }
      MODIFIED = {}
      Menu = { ModifyMenu = function(tag, fn) MODIFIED[tag] = fn end }
      function UnitIsPlayer(unit) return unit ~= "npc" end ${MENU}`);
    s.run("NS.nativeUI.attachMenus()");
    expect(s.run("return tostring(MODIFIED.MENU_UNIT_PLAYER ~= nil) .. tostring(MODIFIED.MENU_UNIT_RAID_PLAYER ~= nil)")).toBe("truetrue");
    s.run(`R = newRoot(); MODIFIED.MENU_UNIT_PLAYER(nil, R, { name = "Ann Lee" })`);
    expect(s.run("local t = {}; for _, b in ipairs(R.buttons) do t[#t + 1] = b.text end; return table.concat(t, ',')"))
      .toBe("Guilded: view character,Guilded: duel record");
    s.run("R.buttons[2].fn()");
    expect(s.run("return MESSAGES[#MESSAGES]")).toBe("Your duels with Ann Lee: 3 won, 1 lost.");
    s.run(`R = newRoot(); MODIFIED.MENU_UNIT_PLAYER(nil, R, { name = "Bob Ray", server = "Forever" })`);
    expect(s.run("return #R.buttons")).toBe("1");
    s.run("R.buttons[1].fn()");
    expect(s.run("return COPIED")).toBe("https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/bob-ray");
    // NPCs and combat: no Guilded lines at all.
    s.run(`R = newRoot(); MODIFIED.MENU_UNIT_TARGET(nil, R, { unit = "npc", name = "Hogger" })`);
    expect(s.run("return #R.buttons")).toBe("0");
    s.run(`COMBAT = true; R = newRoot(); MODIFIED.MENU_UNIT_PLAYER(nil, R, { name = "Ann Lee" })`);
    expect(s.run("return #R.buttons")).toBe("0");
  });

  it("on WoW Forever builds the full First Last name (the menu's server is the surname) for the armory link", () => {
    const s = native(`MODIFIED = {}
      Menu = { ModifyMenu = function(tag, fn) MODIFIED[tag] = fn end }
      function GetRealmName() return "Forever" end
      ${MENU}`);
    s.run(`NS.util.isForever = function() return true end; NS.util.characterKey = function(n) return n end
      NS.util.fullNameFor = function(first) return first == "Athena" and "Athena Featherfall" or nil end
      NS.util.unitKey = function(unit) return unit == "target" and "Ann Lee" or nil end
      NS.nativeUI.attachMenus()`);
    s.run(`R = newRoot(); MODIFIED.MENU_UNIT_PLAYER(nil, R, { name = "Athena", server = "Featherfall" }); R.buttons[1].fn()`);
    expect(s.run("return COPIED")).toBe("https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/athena-featherfall");
    s.run(`COPIED = nil; R = newRoot(); MODIFIED.MENU_UNIT_PLAYER(nil, R, { name = "Athena", server = "Forever" }); R.buttons[1].fn()`);
    expect(s.run("return COPIED")).toBe("https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/athena-featherfall");
    s.run(`COPIED = nil; R = newRoot(); MODIFIED.MENU_UNIT_TARGET(nil, R, { unit = "target", name = "Ann" }); R.buttons[1].fn()`);
    expect(s.run("return COPIED")).toBe("https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/ann-lee");
  });

  it("stays out of the menus on a client without Menu.ModifyMenu", () => {
    const s = native(`Menu = nil`);
    s.run("NS.nativeUI.attachMenus()");
    expect(s.run("return tostring(NS.nativeUI.menusAdded)")).toBe("nil");
  });

  it("builds the armory link from a full name, in French for French players", () => {
    const s = native();
    expect(s.run(`return NS.nativeUI.armoryUrl("Kev Caron-Forever")`)).toBe("https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/kev-caron");
    s.run(`NS.language = function() return "fr" end`);
    expect(s.run(`return NS.nativeUI.armoryUrl("O'Neil  Dupont")`)).toBe("https://worldofwarcraft.blizzard.com/fr-fr/forever/us/armory/character/o%27neil-dupont");
    expect(s.run(`return tostring(NS.nativeUI.armoryUrl(""))`)).toBe("nil");
  });
});

describe("the character window's gear check line", () => {
  it("counts what the last gear check found and opens My character", () => {
    const s = native(`DB = { readiness = {} }; NS.getDb = function() return DB end`);
    expect(s.run("return NS.nativeUI.gearText()")).toBe("Guilded gear check");
    s.run(`DB.readiness["Kev Caron"] = { findings = { { severity = "INFO" } } }`);
    expect(s.run("return NS.nativeUI.gearText()")).toBe("Gear check: nothing to fix");
    s.run(`table.insert(DB.readiness["Kev Caron"].findings, { severity = "WARN" })`);
    expect(s.run("return NS.nativeUI.gearText()")).toBe("Gear check: 1 thing to fix");
    s.run(`table.insert(DB.readiness["Kev Caron"].findings, { severity = "BAD" })`);
    expect(s.run("return NS.nativeUI.gearText()")).toBe("Gear check: 2 things to fix");
    s.run(`PaperDollFrame = CreateFrame(); CharacterModelFrame = CreateFrame(); NS.nativeUI.attachPaperDoll()`);
    const b = "NS.nativeUI.gearButton";
    expect(s.run(`return ${b}.text .. ' | ' .. tostring(${b}.points[1][2] == CharacterModelFrame)`)).toBe("Gear check: 2 things to fix | true");
    s.run(`${b}.scripts.OnClick(${b})`);
    expect(s.run("return OPENED")).toBe("Me");
  });

  it("sits on WoW Forever's model scene, drawn above it", () => {
    const s = native();
    s.run(`PaperDollFrame = CreateFrame(); CharacterModelScene = CreateFrame()
      CharacterModelScene.GetFrameLevel = function() return 4 end
      local base = CreateFrame
      CreateFrame = function(...) local f = base(...); f.SetFrameLevel = function(self, l) self.level = l end; return f end
      NS.nativeUI.attachPaperDoll()`);
    const b = "NS.nativeUI.gearButton";
    expect(s.run(`return tostring(${b}.points[1][2] == CharacterModelScene) .. ' ' .. ${b}.level`)).toBe("true 14");
  });
});

describe("the sidebar footer", () => {
  function sync(): LuaSession {
    const s = session = newLuaSession();
    s.run(`NS = {}`);
    s.load("Modules/SyncNow.lua");
    s.run(`function date(fmt, t) if fmt == "%Y-%m-%d" then return (t or 0) >= 1800000000 - 100 and "2027-01-15" or "2027-01-14" end return "13:46" end`);
    return s;
  }
  it("says in plain words what is waiting, and the last save as a time of day", () => {
    const s = sync();
    expect(s.run("return NS.syncNow.footerText(true, true, 1800000000 - 60)"))
      .toBe("Saved in game, waiting for /reload so the companion can send it.\nLast /reload: today 13:46");
    expect(s.run("return NS.syncNow.footerText(true, false, nil)")).toBe("Saved in game, waiting for /reload or logout to reach your saved file.");
    expect(s.run("return NS.syncNow.footerText(false, true, 1800000000 - 86400)")).toBe("All saved\nLast /reload: yesterday 13:46");
  });
  it("tells on the button that it reloads the interface", () => {
    const s = sync();
    expect(s.run(`return NS.syncNow.buttonTip(true, "Everything is saved.")`)).toMatch(/^Reloads your interface \(\/reload\)\. .*Discord\.\n\nEverything is saved\.$/);
    expect(s.run(`return NS.syncNow.buttonTip(false)`)).toBe("Reloads your interface (/reload), so the game writes Guilded's data to your saved file now.");
  });
});

describe("the options page tabs and quick settings", () => {
  it("sizes each tab from its measured label and wraps to a second row when the canvas is narrow", () => {
    const s = session = newLuaSession();
    s.run(`${FRAMES} NS = { getSettings = function() return {} end, getDb = function() return {} end, isOfficer = function() return true end }`);
    s.load("Modules/SettingsPage.lua");
    s.run(`B = CreateFrame(); B.GetFontString = function() return { GetStringWidth = function() return 101.4 end } end`);
    expect(s.run(`return NS.settingsPage.tabWidth(B, "Dungeons and PvP")`)).toBe("128");
    expect(s.run(`return NS.settingsPage.tabWidth(CreateFrame(), "Chat")`)).toBe("56");
    s.run(`PARENT = CreateFrame(); PARENT.GetWidth = function() return 420 end
      UI = NS.settingsPage.build(PARENT, { width = 660 })`);
    expect(Number(s.run("return UI.tabRows"))).toBeGreaterThan(1);
    // No tab runs past the room the canvas has.
    expect(s.run(`local worst = 0
      for _, b in pairs(UI.tabButtons) do if b.shown then local p = b.points[1]; worst = math.max(worst, p[4] + b.w) end end
      return tostring(worst <= 420)`)).toBe("true");
  });
  it("offers the most used switches with short labels, reading and changing the same values", () => {
    const s = session = newLuaSession();
    s.run(`${FRAMES} SETTINGS = {}; RAN = {}
      NS = { getSettings = function() return SETTINGS end, getDb = function() return {} end, isOfficer = function() return false end,
        runCommand = function(line) RAN[#RAN + 1] = line end }`);
    s.load("Modules/SettingsPage.lua");
    expect(s.run(`local t = {}; for _, e in ipairs(NS.settingsPage.quickEntries()) do t[#t + 1] = e.short end; return table.concat(t, ",")`))
      .toBe("Minimap button,Login summary,Quiet login,Main names in chat,Announce my milestones,Reminder to /reload,Card after my duels");
    s.run(`Q = NS.settingsPage.quickEntries(); Q[1].set(false); Q[2].set(true)`);
    expect(s.run("return table.concat(RAN, ';')")).toBe("minimap hide;digest on");
    s.run("SETTINGS.minimapHidden = true");
    expect(s.run("return tostring(Q[1].get())")).toBe("false");
  });
});

describe("the profession window buttons", () => {
  it("dock at the bottom of the window's art, not of its transparent frame, and share recipes on a click", () => {
    const s = session = newLuaSession();
    s.run(`${FRAMES} COMBAT = false; InCombatLockdown = function() return COMBAT end
      NS = { moduleActive = function() return true end, message = function() end,
        commandHandlers = { recipes = function(args) SHARED = args[1] end } }`);
    s.load("Modules/ClientTools.lua");
    s.run(`TradeSkillFrame = CreateFrame(); TradeSkillFrame.GetHitRectInsets = function() return 0, 34, 14, 75 end; NS.clientTools.attach()`);
    const b = "NS.clientTools.buttons.TradeSkillFrame";
    expect(s.run(`local p = ${b}.points[1]; return p[1] .. ' ' .. p[3] .. ' ' .. p[4] .. ' ' .. p[5]`)).toBe("TOPRIGHT BOTTOMRIGHT -40 74");
    s.run(`NS.clientTools.shareButtons.TradeSkillFrame.scripts.OnClick()`);
    expect(s.run("return SHARED")).toBe("share");
    s.run(`COMBAT = true; SHARED = nil; NS.clientTools.shareButtons.TradeSkillFrame.scripts.OnClick()`);
    expect(s.run("return tostring(SHARED)")).toBe("nil");
  });
});

describe("the standalone addons' options page", () => {
  it("registers a page in the game's options with working check boxes and buttons", () => {
    const s = session = newLuaSession();
    s.run(`${FRAMES} ON = true
      Settings = { RegisterCanvasLayoutCategory = function(panel, name) return { ID = name, panel = panel } end,
        RegisterAddOnCategory = function(c) REGISTERED = c.ID end, OpenToCategory = function(id) OPENED = id end }
      NS = {}`);
    s.load("Util.lua");
    s.run(`PAGE = NS.util.optionsPage({ title = "Guilded Duels", version = "9.5.14", text = "Duels.",
      checks = { { "Show a card after each of my duels", "A card.", function() return ON end, function(v) ON = v end } },
      buttons = { { "Open the duels window", function() WINDOW = true end } } })`);
    expect(s.run("return REGISTERED")).toBe("Guilded Duels");
    s.run("PAGE.panel.scripts.OnShow()");
    expect(s.run("return tostring(PAGE.boxes[1].box.checked)")).toBe("true");
    s.run("PAGE.boxes[1].box.checked = false; PAGE.boxes[1].box.scripts.OnClick(PAGE.boxes[1].box)");
    expect(s.run("return tostring(ON) .. tostring(PAGE.boxes[1].box.checked)")).toBe("falsefalse");
    s.run("PAGE.open()");
    expect(s.run("return OPENED")).toBe("Guilded Duels");
    s.run("Settings = nil; InterfaceOptions_AddCategory = nil");
    expect(s.run(`return tostring(NS.util.optionsPage({ title = "X" }))`)).toBe("nil");
  });
});
