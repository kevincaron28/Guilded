import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The Guild crafters panel beside a profession window (Modules/CrafterPanel.lua, 11 Dec 2026): it replaced the copy box that
// only listed names. Who can craft the selected recipe, online or last seen, skill, zone, and Whisper / Invite / Request.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });

const FRAMES = String.raw`
  local base = CreateFrame
  function CreateFrame(kind, name, parent, template)
    local f = base(kind)
    f.kind, f.shown, f.text, f.enabled = kind, false, "", true
    f.Show = function(self) self.shown = true end
    f.Hide = function(self) self.shown = false end
    f.IsShown = function(self) return self.shown end
    f.SetText = function(self, v) self.text = v or "" end
    f.GetText = function(self) return self.text end
    f.SetEnabled = function(self, v) self.enabled = v end
    f.hookList = {}; f.HookScript = function(self, n, fn) self.hookList[n] = fn end
    f.CreateFontString = function() return CreateFrame("FontString") end
    f.CreateTexture = function() return CreateFrame("Texture") end
    return f
  end
`;

function setup() {
  s = newLuaSession();
  s.run(FRAMES);
  s.run("NS = {}; GuildedDB = nil");
  s.load("Core.lua"); s.load("Compat.lua"); s.load("Locale.lua"); s.load("Modules/Recipes.lua"); s.load("Modules/CraftOrders.lua");
  s.load("Modules/RosterProfessions.lua"); s.load("Modules/ClientTools.lua"); s.load("Modules/CrafterPanel.lua");
  s.run(`fire_event("PLAYER_LOGIN")
    NS.getSettings().language = "en"
    MESSAGES = {}; NS.message = function(text) MESSAGES[#MESSAGES + 1] = text end
    InCombatLockdown = function() return false end
    local book = NS.recipes.book()
    book.names[6657] = "Fish Bowl"
    book.people["Ann Walker"] = { Fishing = { v = 1799990000, keys = { 6657, 1 } } }
    book.people["Bo Dee"] = { Fishing = { v = 1799980000, keys = { 6657 } } }
    book.people["Cy Ra"] = { Fishing = { v = 1799970000, keys = { 2 } } }
    book.people["Di Vo"] = { Alchemy = { v = 1799970000, keys = { 3 } } }
    NS.getDb().peerRoster = { ["Bo Dee"] = { professions = "Fishing:225,Cooking:150" }, ["Ann Walker"] = { professions = "Fishing:75" } }
    ONLINE = { ["Bo Dee"] = true }; CLOCK = 0
    GetTime = function() CLOCK = CLOCK + 1; return CLOCK end
    local roster = { "Ann Walker", "Bo Dee", "Cy Ra", "Di Vo" }
    GetNumGuildMembers = function() return #roster end
    GetGuildRosterInfo = function(i)
      local n = roster[i]
      return n, "Member", 3, 40, "Mage", n == "Bo Dee" and "Orgrimmar" or "Barrens", "", "", ONLINE[n] == true, 0, "MAGE"
    end
    GetGuildRosterLastOnline = function(i) return 0, 0, 3, 0 end
    GetTradeSkillLine = function() return "Fishing" end
    GetTradeSkillSelectionIndex = function() return SELECTED end
    GetTradeSkillItemLink = function(i) return LINKS[i] end
    LINKS = { "|cffffffff|Hitem:6657::::::::|h[Fish Bowl]|h|r", "|cffffffff|Hitem:9999::::::::|h[Odd Hat]|h|r" }
    SELECTED = 1
    CHAT = {}; NS.comm.chat = function(text, channel, target) CHAT[#CHAT + 1] = channel .. ">" .. tostring(target) .. ":" .. text; return true end
    P = NS.crafterPanel`);
  return s;
}

describe("Guild crafters panel", () => {
  it("lists who can craft the recipe: online first, then skill, with zone, skill and last seen", () => {
    setup();
    const out = s!.run(`local d = P.build(LINKS[1], "Fishing")
      local t = { d.mode, d.name, d.others, d.online }
      for _, r in ipairs(d.crafters) do t[#t + 1] = r.name .. "/" .. tostring(r.online) .. "/" .. tostring(r.skill) .. "/" .. tostring(r.zone) end
      return table.concat(t, "|")`);
    expect(out).toBe("recipe|Fish Bowl|2|1|Bo Dee/true/225/Orgrimmar|Ann Walker/false/75/Barrens");
    const status = s!.run(`local d = P.build(LINKS[1], "Fishing") return P.statusText(d.crafters[1]) .. "##" .. P.statusText(d.crafters[2])`);
    expect(status).toContain("online");
    expect(status).toContain("Orgrimmar");
    expect(status).toContain("Fishing 225");
    expect(status).toContain("seen 3d ago");
  });

  it("falls back to everyone with the profession when nobody is known for the recipe, or none is picked", () => {
    setup();
    const unknown = s!.run(`local d = P.build(LINKS[2], "Fishing") local t = { d.mode, tostring(d.unknownRecipe) }
      for _, r in ipairs(d.crafters) do t[#t + 1] = r.name end return table.concat(t, ",")`);
    expect(unknown).toBe("profession,true,Bo Dee,Ann Walker,Cy Ra");
    expect(s!.run(`return P.build(nil, "Fishing").mode`)).toBe("profession");
    expect(s!.run(`return P.build(nil, "Tailoring").mode`)).toBe("empty");
  });

  it("the button opens the panel instead of the copy box, follows the selection and filters online only", () => {
    setup();
    s!.run(`TradeSkillFrame = CreateFrame("Frame"); NS.clientTools.attach(); COPIED = nil; NS.showCopyText = function(t) COPIED = t end
      BTN = NS.clientTools.buttons.TradeSkillFrame; BTN.scripts.OnClick(BTN)
      F = P.frame()`);
    expect(s!.run(`return tostring(F.shown) .. ":" .. tostring(COPIED)`)).toBe("true:nil");
    expect(s!.run(`return P.heading.text`)).toContain("Fish Bowl");
    expect(s!.run(`return P.summary.text`)).toBe("2 guildmates can craft it, 1 online now.");
    expect(s!.run(`return P.rows[1].name.text .. "#" .. tostring(P.rows[1].frame.shown) .. "#" .. tostring(P.rows[3].frame.shown)`)).toMatch(/Bo Dee.*#true#false/);
    // Offline rows keep Request but cannot whisper or invite.
    expect(s!.run(`return tostring(P.rows[2].whisper.enabled) .. tostring(P.rows[2].request.shown)`)).toBe("falsetrue");
    s!.run(`P.onlineButton.scripts.OnClick()`);
    expect(s!.run(`return tostring(P.rows[1].frame.shown) .. tostring(P.rows[2].frame.shown)`)).toBe("truefalse");
    // A click on another recipe in the profession window: the panel follows it.
    s!.run(`SELECTED = 2; F.scripts.OnUpdate(F, 0.3)`);
    expect(s!.run(`return P.heading.text`)).toContain("Fishing");
    expect(s!.run(`return tostring(P.rows[1].request.shown)`)).toBe("false");
    // Closing the profession window closes the panel; the button toggles it.
    s!.run(`TradeSkillFrame.hookList.OnHide()`);
    expect(s!.run(`return tostring(F.shown)`)).toBe("false");
  });

  it("Whisper sends one line to that crafter with the item link; Request opens the Crafting page asking them", () => {
    setup();
    s!.run(`P.toggle("trade", CreateFrame("Frame"), LINKS[1])
      P.rows[1].whisper.scripts.OnClick()
      OPENED = nil; NS.craftOrders.openRequest = function(entry, name, shown) OPENED = entry.key .. ":" .. tostring(entry.name) .. ":" .. tostring(name) end
      P.rows[1].request.scripts.OnClick()`);
    expect(s!.run(`return CHAT[1]`)).toBe("WHISPER>Bo Dee:Hi Bo! Could you craft |cffffffff|Hitem:6657::::::::|h[Fish Bowl]|h|r for me? I can bring the materials.");
    expect(s!.run(`return OPENED`)).toBe("6657:Fish Bowl:Bo Dee");
    s!.run(`P.anyoneButton.scripts.OnClick()`);
    expect(s!.run(`return OPENED`)).toBe("6657:Fish Bowl:nil");
  });

  it("speaks French", () => {
    setup();
    s!.run(`NS.getSettings().language = "fr"; P.toggle("trade", CreateFrame("Frame"), LINKS[1])`);
    expect(s!.run(`return P.summary.text`)).toBe("2 membres peuvent le fabriquer, 1 en ligne maintenant.");
    expect(s!.run(`return P.whisperText(P.data.crafters[1], P.data, nil)`)).toBe("Salut Bo ! Tu pourrais me fabriquer [Fish Bowl] ? Je peux fournir les composants.");
  });
});
