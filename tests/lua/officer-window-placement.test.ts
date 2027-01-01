import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// 20 Nov 2026: officer windows (main window, Roster admin, Ready to promote) never cover each other.
let s: LuaSession | undefined;
afterEach(() => s?.close());

const FAKE = `
  UIParent.GetWidth = function() return 1920 end; UIParent.GetHeight = function() return 1080 end
  NS = { util = {}, commandHandlers = {}, commandHelp = {} }
  function fake(l, b, w, h, shown)
    local f = { l = l, b = b, w = w, h = h, shown = shown, pts = {} }
    function f:IsShown() return self.shown end
    function f:Hide() self.shown = false end
    function f:SetDontSavePosition(v) self.noSave = v end
    function f:SetUserPlaced(v) self.userPlaced = v end
    function f:GetLeft() return self.l end
    function f:GetRight() return self.l + self.w end
    function f:GetBottom() return self.b end
    function f:GetTop() return self.b + self.h end
    function f:GetWidth() return self.w end
    function f:GetHeight() return self.h end
    function f:ClearAllPoints() self.pts = {} end
    function f:SetPoint(point, rel, relPoint, x, y)
      assert(point == "TOPLEFT" and relPoint == "BOTTOMLEFT" and rel == UIParent)
      self.l = x; self.b = y - self.h
    end
    return f
  end
  function overlaps(a, b) return a.l < b.l + b.w and a.l + a.w > b.l and a.b < b.b + b.h and a.b + a.h > b.b end`;

function setup() {
  s = newLuaSession();
  s.run(FAKE);
  s.load("Util.lua");
  return s;
}

describe("util.placeBeside", () => {
  it("puts Roster admin beside the main window and Ready to promote beside both, with no overlap", () => {
    setup();
    s!.run(`GuildedPanel = fake(560, 200, 600, 600, true); GuildedRosterAdmin = fake(300, 100, 720, 580, false); GuildedPromotionPanel = fake(0, 0, 480, 500, false)`);
    s!.run(`NS.util.placeBeside(GuildedRosterAdmin); GuildedRosterAdmin.shown = true`);
    expect(s!.run(`return tostring(overlaps(GuildedRosterAdmin, GuildedPanel))`)).toBe("false");
    expect(s!.run(`return tostring(GuildedRosterAdmin.l >= 0 and GuildedRosterAdmin.l + GuildedRosterAdmin.w <= 1920)`)).toBe("true");
    s!.run(`NS.util.placeBeside(GuildedPromotionPanel); GuildedPromotionPanel.shown = true`);
    expect(s!.run(`return tostring(overlaps(GuildedPromotionPanel, GuildedPanel) or overlaps(GuildedPromotionPanel, GuildedRosterAdmin))`)).toBe("false");
    expect(s!.run(`return tostring(GuildedPromotionPanel.l >= 0 and GuildedPromotionPanel.l + GuildedPromotionPanel.w <= 1920)`)).toBe("true");
  });

  it("uses the left side when the right has no room", () => {
    setup();
    s!.run(`GuildedPanel = fake(1000, 200, 800, 600, true); GuildedRosterAdmin = fake(0, 0, 500, 400, false)`);
    s!.run(`NS.util.placeBeside(GuildedRosterAdmin)`);
    expect(s!.run(`return tostring(overlaps(GuildedRosterAdmin, GuildedPanel))`)).toBe("false");
    expect(s!.run(`return tostring(GuildedRosterAdmin.l + GuildedRosterAdmin.w <= GuildedPanel.l)`)).toBe("true");
  });

  it("with no room anywhere sits fully over the biggest window, not half on it", () => {
    setup();
    s!.run(`GuildedPanel = fake(100, 100, 1700, 800, true); GuildedRosterAdmin = fake(0, 0, 500, 400, false)`);
    s!.run(`NS.util.placeBeside(GuildedRosterAdmin)`);
    expect(s!.run(`local a, b = GuildedRosterAdmin, GuildedPanel; return tostring(a.l >= b.l and a.l + a.w <= b.l + b.w and a.b >= b.b and a.b + a.h <= b.b + b.h)`)).toBe("true");
  });

  it("covering the page, a window that fills it reaches the main window's corner, and is its own size again beside it", () => {
    setup();
    s!.run(`UIParent.GetWidth = function() return 1500 end
      GuildedPanel = fake(100, 50, 1300, 900, true); GuildedPanel.guildedMenu = { x = 200, y = 60 }
      GuildedRosterAdmin = fake(0, 0, 720, 580, false); GuildedRosterAdmin.guildedFillPage = { 720, 580 }
      function GuildedRosterAdmin:SetSize(w, h) self.w, self.h = w, h end`);
    const box = () => s!.run(`NS.util.placeBeside(GuildedRosterAdmin); local a = GuildedRosterAdmin; return string.format("%d,%d,%d,%d", a.l, a.b, a.w, a.h)`);
    expect(box()).toBe("300,50,1100,840");
    expect(box()).toBe("300,50,1100,840");
    s!.run(`GuildedPanel.w = 600`);
    expect(box()).toBe("708,370,720,580");
  });

  it("Roster admin is no wider than the page it covers, so it ends at the main window's edge (seen in game 1 Jan 2027)", () => {
    const code = (file: string) => readFileSync(`addon/Guilded/Modules/${file}.lua`, "utf8");
    const width = Number(/WINDOW_WIDTH = \d+, (\d+)/.exec(code("RosterAdmin"))![1]);
    const panel = Number(/local PANEL_WIDTH = (\d+)/.exec(code("Minimap"))![1]);
    const sidebar = Number(/local SIDEBAR_WIDTH = (\d+)/.exec(code("Minimap"))![1]);
    expect(width).toBeLessThanOrEqual(panel - (sidebar + 26 - 10));
  });

  it("with the main window and Roster admin filling the width, goes over the main window and keeps Roster admin visible (9.5.4)", () => {
    setup();
    s!.run(`GuildedPanel = fake(60, 300, 590, 600, true); GuildedRosterAdmin = fake(660, 400, 520, 430, true); GuildedPromotionPanel = fake(0, 0, 480, 400, false)
      UIParent.GetWidth = function() return 1200 end; raised = false; function GuildedPromotionPanel:Raise() raised = true end
      function GuildedPromotionPanel:SetFrameStrata(s) self.strata = s end`);
    s!.run(`NS.util.placeBeside(GuildedPromotionPanel); GuildedPromotionPanel.shown = true`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.shown) .. " " .. tostring(GuildedPanel.shown)`)).toBe("true true");
    expect(s!.run(`return tostring(overlaps(GuildedPromotionPanel, GuildedRosterAdmin))`)).toBe("false");
    expect(s!.run(`local a, b = GuildedPromotionPanel, GuildedPanel; return tostring(a.l >= b.l and a.l + a.w <= b.l + b.w)`)).toBe("true");
    expect(s!.run(`return tostring(raised) .. " " .. tostring(GuildedPromotionPanel.strata)`)).toBe("true FULLSCREEN");
  });

  it("when the window is wider than the main window and nothing is free, closes the other side window and goes beside the main window (seen in game 20 Nov)", () => {
    setup();
    s!.run(`GuildedPanel = fake(60, 300, 400, 600, true); GuildedRosterAdmin = fake(480, 400, 520, 430, true); GuildedPromotionPanel = fake(0, 0, 480, 400, false)
      UIParent.GetWidth = function() return 1000 end; raised = false; function GuildedPromotionPanel:Raise() raised = true end
      function GuildedPromotionPanel:SetFrameStrata(s) self.strata = s end`);
    s!.run(`NS.util.placeBeside(GuildedPromotionPanel); GuildedPromotionPanel.shown = true`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.shown) .. " " .. tostring(GuildedPanel.shown)`)).toBe("false true");
    expect(s!.run(`return tostring(overlaps(GuildedPromotionPanel, GuildedPanel))`)).toBe("false");
    expect(s!.run(`return tostring(raised) .. " " .. tostring(GuildedPromotionPanel.strata)`)).toBe("true DIALOG");
  });

  it("covers one window squarely, one strata up, only when the screen is narrower than it and the main window", () => {
    setup();
    s!.run(`GuildedPanel = fake(60, 300, 590, 600, true); GuildedPromotionPanel = fake(0, 0, 480, 400, false)
      UIParent.GetWidth = function() return 900 end; function GuildedPromotionPanel:SetFrameStrata(s) self.strata = s end`);
    s!.run(`NS.util.placeBeside(GuildedPromotionPanel)`);
    expect(s!.run(`local a, b = GuildedPromotionPanel, GuildedPanel; return tostring(a.l == b.l and a.b + a.h == b.b + b.h)`)).toBe("true");
    expect(s!.run(`return tostring(GuildedPromotionPanel.strata)`)).toBe("FULLSCREEN");
  });

  it("never lets WoW save a dragged window's spot, and places again one frame later (a restored spot is undone)", () => {
    setup();
    s!.run(`TIMERS = {}; C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }
      GuildedPanel = fake(560, 200, 600, 600, true); GuildedRosterAdmin = fake(300, 100, 720, 580, false)`);
    s!.run(`NS.util.placeBeside(GuildedRosterAdmin); GuildedRosterAdmin.shown = true`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.noSave) .. " " .. tostring(GuildedRosterAdmin.userPlaced)`)).toBe("true false");
    s!.run(`GuildedRosterAdmin.l = 600; GuildedRosterAdmin.b = 250`); // WoW puts the window back where it was once dragged
    expect(s!.run(`return tostring(overlaps(GuildedRosterAdmin, GuildedPanel))`)).toBe("true");
    s!.run(`for _, fn in ipairs(TIMERS) do fn() end`);
    expect(s!.run(`return tostring(overlaps(GuildedRosterAdmin, GuildedPanel))`)).toBe("false");
  });

  it("is raised above the other shown officer windows", () => {
    setup();
    s!.run(`GuildedPanel = fake(560, 200, 600, 600, true); GuildedPanel.level = 40; function GuildedPanel:GetFrameLevel() return self.level end
      GuildedRosterAdmin = fake(300, 100, 720, 580, false); GuildedRosterAdmin.level = 1
      function GuildedRosterAdmin:GetFrameLevel() return self.level end; function GuildedRosterAdmin:SetFrameLevel(v) self.level = v end`);
    s!.run(`NS.util.placeBeside(GuildedRosterAdmin)`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.level > 40)`)).toBe("true");
  });

  // 27 Dec 2026 (in-game test of 10.4.0): Roster admin stayed on top of every page chosen after it.
  it("choosing a page closes the officer window that lies over the main window, not one beside it", () => {
    setup();
    s!.run(`GuildedPanel = fake(60, 300, 590, 600, true); GuildedRosterAdmin = fake(60, 400, 520, 430, true); GuildedPromotionPanel = fake(660, 400, 480, 400, true)
      NS.util.closeCovering()`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.shown) .. " " .. tostring(GuildedPromotionPanel.shown) .. " " .. tostring(GuildedPanel.shown)`)).toBe("false true true");
  });

  it("measures the main window in screen units at 60% and at 150%", () => {
    setup();
    // The game gives edges in the frame's own scale: 1000 to 2000 at 60% is 600 to 1200 on the screen.
    s!.run(`UIParent.GetEffectiveScale = function() return 1 end
      GuildedPanel = fake(1000, 500, 1000, 1000, true); GuildedPanel.GetEffectiveScale = function() return 0.6 end; GuildedRosterAdmin = fake(0, 0, 520, 400, false)
      NS.util.placeBeside(GuildedRosterAdmin); GuildedRosterAdmin.shown = true`);
    expect(s!.run(`return string.format("%.0f %.0f", GuildedRosterAdmin.l, GuildedRosterAdmin.b + GuildedRosterAdmin.h)`)).toBe("1208 900");
    s!.run(`NS.util.closeCovering()`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.shown)`)).toBe("true");
    // At 150%, 100 to 700 is 150 to 1050 on the screen: a window at 800 lies over it.
    s!.run(`GuildedPanel = fake(100, 100, 600, 500, true); GuildedPanel.GetEffectiveScale = function() return 1.5 end; GuildedRosterAdmin = fake(800, 300, 520, 400, true)
      NS.util.closeCovering()`);
    expect(s!.run(`return tostring(GuildedRosterAdmin.shown)`)).toBe("false");
  });

  // 28 Dec 2026 (in-game check of 10.4.0): Roster admin opened over the menu and the page tabs.
  it("with no room beside it, opens over the page and leaves the menu and the tabs free, at every size", () => {
    for (const scale of [0.6, 1, 1.5]) {
      setup();
      // 794 x 604 of its own units, in the middle of a 1365 x 768 screen.
      s!.run(`UIParent.GetWidth = function() return 1365 end; UIParent.GetHeight = function() return 768 end; UIParent.GetEffectiveScale = function() return 1 end
        K = ${scale}; GuildedPanel = fake((1365 / K - 794) / 2, (768 / K - 604) / 2, 794, 604, true); GuildedPanel.GetEffectiveScale = function() return K end
        GuildedPanel.guildedMenu = { x = 176, y = 46 }; GuildedRosterAdmin = fake(0, 0, 720, 370, false)
        NS.util.placeBeside(GuildedRosterAdmin); GuildedRosterAdmin.shown = true`);
      expect(s!.run(`local r, p = GuildedRosterAdmin, GuildedPanel; return tostring(r.l >= (p.l + 176) * K - 0.01) .. tostring(r.b + r.h <= (p.b + p.h - 46) * K + 0.01) .. tostring(r.l + r.w <= 1365 and r.b >= 0)`)).toBe("truetruetrue");
      s!.run(`NS.util.closeCovering()`); // and it still steps aside when a page is chosen
      expect(s!.run(`return tostring(GuildedRosterAdmin.shown)`)).toBe("false");
      if (scale !== 1.5) s!.close();
    }
  });

  it("does nothing when no other Guilded window is shown", () => {
    setup();
    s!.run(`GuildedRosterAdmin = fake(300, 100, 720, 580, false); GuildedPanel = fake(0, 0, 10, 10, false)`);
    expect(s!.run(`return tostring(NS.util.placeBeside(GuildedRosterAdmin))`)).toBe("false");
  });
});
