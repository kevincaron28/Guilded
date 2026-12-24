import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { raidSuppliesToLua } from "../../companion/standings-format.mjs";

// Raid supplies in game (Modules/RaidSupplies.lua), fed with what the companion writes (companion/standings-format.mjs raidSuppliesToLua).
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2026, 11, 26, 19, 42) / 1000);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const item = (id: number, kind: string, need: number, over: Record<string, unknown> = {}) => ({ id, kind, name: `Item ${id}`, need, price: 100, last: 120, bank: 0, mine: 0, offered: 0, others: [], crafters: [], ...over });
const LIST = { id: "r1", title: "Molten Core", at: iso(NOW + 3600), raiders: 5, pricesAt: NOW - 600, house: "US", items: [
  item(13510, "flask", 5, { mine: 1, offered: 3, others: [{ name: "Bob Steel", quantity: 2 }], crafters: ["Moss"], bank: 1 }),
  item(20452, "food", 25)
] };

function withList(list: unknown = LIST, extra = "", updated = NOW - 3600): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    DB = {}
    CHAT = {}
    NS = {
      L = function(t) return t end,
      moduleActive = function() return MODULE_OFF ~= true end,
      normalizeName = function(n) return n end,
      playerName = function() return "Amy Holy" end,
      getDb = function() return DB end,
      message = function(t) CHAT[#CHAT + 1] = t end,
      commandHandlers = {}, commandHelp = {}
    }
    ${raidSuppliesToLua(list, iso(updated)).join("\n")}
    ${extra}
  `);
  session.load("Modules/RaidSupplies.lua");
  return session;
}
const counts = (s: LuaSession) => s.run(`local v = NS.raidSupplies.view(); if not v then return "none" end; local out = {}
  for _, i in ipairs(v.items) do out[#out + 1] = i.id .. ":" .. i.mine .. "/" .. i.offered .. "/" .. i.need .. "/" .. i.left end; return table.concat(out, " ")`);

describe("RaidSupplies.lua", () => {
  it("shows the bot's list: mine, promised, needed, still to find", () => {
    const s = withList();
    expect(counts(s)).toBe("13510:1/3/5/2 20452:0/0/25/25");
    expect(s.run(`return NS.raidSupplies.lineFor("r1")`)).toBe("Flasks 3/5, food 0/25 promised");
    expect(s.run(`return NS.raidSupplies.lineFor("other")`)).toBeFalsy();
    expect(s.run(`return NS.raidSupplies.peopleText(NS.raidSupplies.view().items[1])`)).toBe("Bringing it: you x1, Bob Steel x2");
  });

  it("saves a click for the companion and shows it at once", () => {
    const s = withList();
    s.run(`NS.raidSupplies.offer("r1", 13510, 3)`);
    expect(counts(s)).toBe("13510:3/5/5/0 20452:0/0/25/25");
    expect(s.run(`local a = DB.supplyAnswers["r1:13510"]; return a.qty .. " " .. a.name .. " " .. a.at`)).toBe(`3 Amy Holy ${NOW}`);
    expect(s.run(`return tostring(NS.raidSupplies.view().pending)`)).toBe("true");
    s.run(`NS.raidSupplies.offer("r1", 13510, -4)`);
    expect(counts(s)).toBe("13510:0/2/5/3 20452:0/0/25/25");
    s.run(`NS.raidSupplies.offer("r1", 13510, 9999)`);
    expect(s.run(`return tostring(DB.supplyAnswers["r1:13510"].qty)`)).toBe("200");
  });

  it("lets a newer list win over an older click", () => {
    const s = withList(LIST, `DB.supplyAnswers = { ["r1:13510"] = { qty = 4, at = ${NOW - 7200}, name = "Amy Holy" } }`);
    expect(counts(s)).toBe("13510:1/3/5/2 20452:0/0/25/25");
  });

  it("costs what is left after the bank, and nothing when a price is missing", () => {
    const s = withList();
    expect(s.run(`return tostring(NS.raidSupplies.cost(NS.raidSupplies.view()))`)).toBe("2600");
    const missing = withList({ ...LIST, items: [item(13510, "flask", 5, { price: 0 })] });
    expect(missing.run(`return tostring(NS.raidSupplies.cost(NS.raidSupplies.view()))`)).toBe("nil");
  });

  it("is gone when the raid is over, turned off or never came", () => {
    expect(counts(withList({ ...LIST, at: iso(NOW - 5 * 3600) }))).toBe("none");
    session?.close();
    expect(counts(withList(LIST, "MODULE_OFF = true"))).toBe("none");
    session?.close();
    const none = withList(null);
    expect(counts(none)).toBe("none");
    none.run(`NS.commandHandlers.supplies()`);
    expect(none.run(`return CHAT[1]`)).toContain("No supplies list yet");
    expect(none.run(`return tostring(DB.supplyAnswers)`)).toBe("nil");
  });

  it("forgets old clicks and saves nothing when it is off", () => {
    const s = withList(LIST, `DB.supplyAnswers = { ["r0:13510"] = { qty = 4, at = ${NOW - 20 * 86400}, name = "Amy Holy" } }`);
    s.run(`NS.raidSupplies.prune()`);
    expect(s.run(`return tostring(DB.supplyAnswers)`)).toBe("nil");
    s.run(`MODULE_OFF = true; NS.raidSupplies.offer("r1", 13510, 1)`);
    expect(s.run(`return tostring(DB.supplyAnswers)`)).toBe("nil");
  });

  it("opens its window", () => {
    const s = withList(LIST, `
      local function widget(name)
        local w = { scripts = {}, shown = false, texts = {}, enabled = true }
        w.TitleText = { SetText = function() end }
        function w:Show() self.shown = true end
        function w:Hide() self.shown = false end
        function w:IsShown() return self.shown end
        function w:SetText(t) self.text = t; TEXTS[#TEXTS + 1] = t end
        function w:Enable() self.enabled = true end
        function w:Disable() self.enabled = false end
        function w:SetScript(k, fn) self.scripts[k] = fn end
        function w:GetStringHeight() return 24 end
        function w:CreateFontString() return widget() end
        function w:CreateTexture() return widget() end
        return setmetatable(w, { __index = function() return function() end end })
      end
      TEXTS, FRAMES, UISpecialFrames, UIParent = {}, {}, {}, {}
      function CreateFrame(_, name) local w = widget(); FRAMES[#FRAMES + 1] = w; if name then _G[name] = w end return w end
      NS.skinned = function(_, w) return w end`);
    s.run(`NS.commandHandlers.supplies()`);
    expect(s.run(`return tostring(NS.raidSupplies.isShown())`)).toBe("true");
    // The window must not take the name of the companion's table.
    expect(s.run(`return GuildedRaidSupplies.id`)).toBe("r1");
    // The first + adds one flask, the food's adds five.
    s.run(`for _, f in ipairs(FRAMES) do if f.text == "+" then f.scripts.OnClick(f) end end`);
    expect(counts(s)).toBe("13510:2/4/5/1 20452:5/5/25/20");
    expect(s.run(`return table.concat(TEXTS, "|")`)).toContain("4 / 5");
  });
});
