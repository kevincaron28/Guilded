import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The Trade button (Modules/Trades.lua) on the real Core.lua and Loot.lua, with a small copy of the game's bags and trade window:
// PickupContainerItem takes an item on the cursor, ClickTradeButton lays it in a slot, and the game says which slot changed.
const open: LuaSession[] = [];
afterEach(() => { while (open.length) open.pop()!.close(); });

const HELM = "|cffa335ee|Hitem:12640:0:7|h[Lionheart Helm]|h|r";
const HELM2 = "|cffa335ee|Hitem:12640:0:9|h[Lionheart Helm]|h|r";
const RING = "|cffa335ee|Hitem:18814::|h[Choker of the Fire Lord]|h|r";

function client(name: string, rank = 1, bags: string[] = [HELM]): LuaSession {
  const s = newLuaSession();
  open.push(s);
  s.run(String.raw`
    GuildedDB, NS, CLOCK, TIMERS, SENT, NOW = nil, {}, 100, {}, {}, 1800000000
    function GetBuildInfo() return "1.60.1", "1", "date", 16001 end
    function GetTime() return CLOCK end
    function GetServerTime() return NOW end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = fn end }
    function run_timers() local t = TIMERS; TIMERS = {}; for _, fn in ipairs(t) do fn() end end
    -- Kev is the officer who awards, Ann and Bob raid.
    MOCK_RAID, MOCK_GROUP_SIZE = true, 3
    MOCK_UNITS = { player = { name = "${name}" }, raid1 = { name = "Kev" }, raid2 = { name = "Ann" }, raid3 = { name = "Bob" } }
    local RANKS = { Kev = 1, Ann = 4, Bob = 4 }
    function GetGuildInfo() return "Alpha", "Rank", ${rank} end
    function GetNumGuildMembers() return 3 end
    function GetGuildRosterInfo(i) local n = ({ "Kev", "Ann", "Bob" })[i]; return n .. "-TestRealm", "Rank", RANKS[n], 60 end
    C_ChatInfo.SendAddonMessage = function(prefix, text, channel, target) if prefix == "GuildedTrade" then SENT[#SENT + 1] = channel .. ":" .. tostring(target) .. ":" .. text end end
    ERR_TRADE_COMPLETE = "Trade complete."
    function InCombatLockdown() return false end
    BAG, CURSOR, GIVE, NEAR = { ${bags.map((link) => JSON.stringify(link)).join(", ")} }, nil, {}, true
    C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and 16 or 0 end, GetContainerItemLink = function(_, slot) return BAG[slot] end,
      PickupContainerItem = function(_, slot) CURSOR = slot end }
    function ClearCursor() CURSOR = nil end
    function ClickTradeButton(slot) assert(TRADING, "no trade window"); GIVE[slot] = BAG[CURSOR]; CURSOR = nil; fire_event("TRADE_PLAYER_ITEM_CHANGED", slot) end
    function GetTradePlayerItemLink(slot) return GIVE[slot] end
    TAKE = {}
    function GetTradeTargetItemLink(slot) return TAKE[slot] end
    function given(slot, link) TAKE[slot] = link; fire_event("TRADE_TARGET_ITEM_CHANGED", slot) end
    function CheckInteractDistance() return NEAR end
    ASKED = {}
    function InitiateTrade(unit) ASKED[#ASKED + 1] = unit; opened(MOCK_UNITS[unit].name) end
    function opened(who) TRADING = who; MOCK_UNITS.NPC = { name = who }; GIVE = {}; fire_event("TRADE_SHOW"); run_timers() end
    function finish() fire_event("TRADE_CLOSED"); TRADING = nil; fire_event("UI_INFO_MESSAGE", 1, ERR_TRADE_COMPLETE) end
    function owed() local out = {}; for _, r in ipairs(NS.trades.list()) do out[#out + 1] = (r.mine and "me" or r.trade.holder) .. ">" .. r.trade.winner .. ":" .. r.trade.link:match("%[(.-)%]") end return table.concat(out, ",") end
    -- A corpse is opened: the game names no holder.
    function drop(link) NS.loot.recordDrop(link, nil, "corpse|" .. link .. #NS.loot.drops(), 4) end
  `);
  for (const file of ["Core.lua", "Compat.lua", "Modules/Loot.lua", "Modules/Trades.lua"]) s.load(file);
  // The window itself is drawn by scripts/guilded-preview; here its parts only take calls and remember if they show.
  s.run(String.raw`
    fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); CHAT_LOG = {}
    function CreateFrame()
      local w = { shown = false }
      setmetatable(w, { __index = function(_, k)
        if k == "TitleText" then return nil end
        if k == "CreateFontString" or k == "CreateTexture" then return function() return CreateFrame() end end
        return function(self) return self end
      end })
      function w:Show() self.shown = true end
      function w:Hide() self.shown = false end
      function w:IsShown() return self.shown end
      return w
    end`);
  return s;
}
const say = (s: LuaSession) => s.chat().join("\n");
const hear = (s: LuaSession, from: string, text: string, channel = "WHISPER") => s.run(`fire_event("CHAT_MSG_ADDON", "GuildedTrade", ${JSON.stringify(text)}, "${channel}", "${from}")`);

describe("one press hands the item over", () => {
  it("opens the trade with the winner, lays the item in, and forgets it once the trade is done", () => {
    const s = client("Kev", 1, ["|Hitem:1::|h[Hearthstone]|h", HELM]);
    s.run(`drop(${JSON.stringify(HELM)}); NS.loot.noteAward("Lionheart Helm", "Ann")`);
    expect(s.run("return owed()")).toBe("me>Ann:Lionheart Helm"); // the corpse named nobody, but it is in Kev's bags
    expect(s.run("return tostring(NS.trades.isShown())")).toBe("true"); // the window came up by itself
    s.run("NS.trades.start(NS.trades.list()[1].trade)");
    expect(s.run("return ASKED[1] .. '|' .. tostring(GIVE[1] == BAG[2])")).toBe("raid2|true");
    s.run("finish()");
    expect(s.run("return owed() .. tostring(NS.trades.isShown())")).toBe("false");
    expect(say(s)).toContain("to Ann.");
  });

  it("gives everything owed to the same player in one trade, and nothing owed to another", () => {
    const s = client("Kev", 1, [HELM, RING, HELM2]);
    s.run(`drop(${JSON.stringify(HELM)}); drop(${JSON.stringify(RING)}); drop(${JSON.stringify(HELM2)})
      NS.loot.noteAward(${JSON.stringify(RING)}, "Ann"); NS.loot.noteAward("Lionheart Helm", "Ann"); NS.loot.noteAward("Lionheart Helm", "Bob")`);
    s.run(`for _, r in ipairs(NS.trades.list()) do if r.trade.winner == "Ann" then NS.trades.start(r.trade) break end end`);
    expect(s.run("return tostring(GIVE[1] ~= nil) .. tostring(GIVE[2] ~= nil) .. tostring(GIVE[3])")).toBe("truetruenil");
    s.run("finish()");
    expect(s.run("return owed()")).toBe("me>Bob:Lionheart Helm");
  });

  it("does not touch a trade somebody else opened until the button is pressed", () => {
    const s = client("Kev");
    s.run(`drop(${JSON.stringify(HELM)}); NS.loot.noteAward("Lionheart Helm", "Ann"); opened("Ann")`);
    expect(s.run("return tostring(GIVE[1])")).toBe("nil");
    s.run("NS.trades.start(NS.trades.list()[1].trade)");
    expect(s.run("return #ASKED .. tostring(GIVE[1] ~= nil)")).toBe("0true");
    s.run("NS.trades.start(NS.trades.list()[1].trade)"); // pressed twice: not laid in twice
    expect(s.run("return tostring(GIVE[2])")).toBe("nil");
  });

  it("keeps the item on the list when the trade is closed without finishing, or was with somebody else", () => {
    const s = client("Kev");
    s.run(`drop(${JSON.stringify(HELM)}); NS.loot.noteAward("Lionheart Helm", "Ann"); NS.trades.start(NS.trades.list()[1].trade); fire_event("TRADE_CLOSED"); TRADING = nil`);
    expect(s.run("return owed()")).toBe("me>Ann:Lionheart Helm");
    s.run(`CLOCK = CLOCK + 30; opened("Bob"); CURSOR = 1; ClickTradeButton(1); finish()`);
    expect(s.run("return owed()")).toBe("me>Ann:Lionheart Helm");
  });

  it("says what is missing: too far away, not here, not in the bags", () => {
    const s = client("Kev");
    s.run(`drop(${JSON.stringify(HELM)}); NS.loot.noteAward("Lionheart Helm", "Ann"); T = NS.trades.list()[1].trade; NEAR = false; NS.trades.start(T)`);
    expect(say(s)).toContain("Walk up to Ann, then press Trade again.");
    s.run(`NEAR = true; MOCK_UNITS.raid2 = nil; NS.trades.start(T)`);
    expect(say(s)).toContain("Ann is not in your group. Target them and press Trade again.");
    s.run(`BAG = {}; NS.trades.start(T)`);
    expect(say(s)).toContain("is not in your bags.");
    expect(s.run("return #ASKED")).toBe("0");
  });
});

describe("the player who carries the item knows", () => {
  it("is told by the officer's addon, trades, and the officer's list clears itself", () => {
    const kev = client("Kev", 1, []), ann = client("Ann", 4);
    // Personal or group loot: the game says Ann got it, the council gives it to Bob.
    kev.run(`NS.loot.recordDrop(${JSON.stringify(HELM)}, "Ann", "k", 4); NS.loot.noteAward("Lionheart Helm", "Bob")`);
    expect(kev.run("return owed()")).toBe("Ann>Bob:Lionheart Helm");
    const owed = kev.run("return SENT[1]");
    expect(owed).toBe(`WHISPER:Ann:OWED|1800000000|Bob|${HELM}`);
    hear(ann, "Kev-TestRealm", owed.slice("WHISPER:Ann:".length));
    hear(ann, "Kev-TestRealm", owed.slice("WHISPER:Ann:".length)); // twice: still one
    expect(ann.run("return owed()")).toBe("me>Bob:Lionheart Helm");
    expect(say(ann)).toContain("You carry it: press Trade in the window");
    ann.run("NS.trades.start(NS.trades.list()[1].trade); finish()");
    expect(ann.run("return owed()")).toBe("");
    const done = ann.run("return SENT[1]");
    expect(done).toMatch(/^WHISPER:Kev[^:]*:DONE\|1800000000\|Bob\|/);
    hear(kev, "Ann-TestRealm", done.replace(/^WHISPER:[^:]+:/, ""));
    expect(kev.run("return owed()")).toBe("");
  });

  it("listens only to an officer in the group, about a drop of the last hours", () => {
    const ann = client("Ann", 4);
    hear(ann, "Bob-TestRealm", `OWED|1800000000|Bob|${HELM}`); // no officer
    hear(ann, "Stranger-TestRealm", `OWED|1800000000|Bob|${HELM}`);
    hear(ann, "Kev-TestRealm", `OWED|1800000000|Bob|${HELM}`, "GUILD");
    hear(ann, "Kev-TestRealm", `OWED|1799980000|Bob|${HELM}`); // more than 4 hours old
    hear(ann, "Kev-TestRealm", `OWED|1800009000|Bob|${HELM}`); // not dropped yet
    hear(ann, "Kev-TestRealm", `OWED|1800000000|Ann|${HELM}`); // her own
    expect(ann.run("return owed()")).toBe("");
  });

  it("clears the officer's list when only the winner has the addon", () => {
    const kev = client("Kev", 1, []), bob = client("Bob", 4, []);
    kev.run(`NS.loot.recordDrop(${JSON.stringify(HELM)}, "Ann", "k", 4); NS.loot.noteAward("Lionheart Helm", "Bob")`);
    const wait = kev.run("return SENT[2]");
    expect(wait).toBe(`WHISPER:Bob:WAIT|1800000000|Ann|${HELM}`);
    hear(bob, "Ann-TestRealm", wait.slice("WHISPER:Bob:".length)); // no officer
    expect(bob.run("return owed()")).toBe("");
    hear(bob, "Kev-TestRealm", wait.slice("WHISPER:Bob:".length));
    expect(bob.run("return owed()")).toBe("Ann>Bob:Lionheart Helm");
    expect(say(bob)).toContain("Ann carries it and will trade it to you.");
    bob.run(`opened("Ann"); given(1, ${JSON.stringify(RING)}); finish()`); // another item
    expect(bob.run("return owed() .. #SENT")).toBe("Ann>Bob:Lionheart Helm0");
    bob.run(`opened("Ann"); given(1, ${JSON.stringify(HELM)}); fire_event("TRADE_CLOSED")`); // called off
    expect(bob.run("return owed()")).toBe("Ann>Bob:Lionheart Helm");
    bob.run(`CLOCK = CLOCK + 30; opened("Ann"); given(1, ${JSON.stringify(HELM)}); finish()`);
    expect(bob.run("return owed()")).toBe("");
    hear(kev, "Bob-TestRealm", bob.run("return SENT[1]").replace(/^WHISPER:[^:]+:/, ""));
    expect(kev.run("return owed() .. NS.loot.tradesText()")).toBe("");
  });

  it("clears an item the officer won and was given", () => {
    const kev = client("Kev", 1, []);
    kev.run(`NS.loot.recordDrop(${JSON.stringify(HELM)}, "Ann", "k", 4); NS.loot.noteAward("Lionheart Helm", "Kev")`);
    expect(kev.run("return owed() .. #SENT")).toBe("Ann>Kev:Lionheart Helm1"); // no message to oneself
    kev.run(`opened("Ann"); given(1, ${JSON.stringify(HELM)}); finish()`);
    expect(kev.run("return owed()")).toBe("");
  });

  it("the officer takes a line off with Done when neither of the two has the addon", () => {
    const kev = client("Kev", 1, []);
    kev.run(`BUTTONS = {}; local make = CreateFrame
      function CreateFrame(kind, ...) local w = make(kind, ...); if kind == "Button" then BUTTONS[#BUTTONS + 1] = w; function w:SetScript(_, fn) self.click = fn end; function w:SetText(t) self.text = t end end return w end
      NS.loot.recordDrop(${JSON.stringify(HELM)}, "Ann", "k", 4); NS.loot.noteAward("Lionheart Helm", "Bob"); NS.trades.open()`);
    expect(kev.run("return #BUTTONS .. BUTTONS[1].text .. tostring(NS.trades.isShown())")).toBe("1Donetrue");
    kev.run("BUTTONS[1].click()");
    expect(kev.run("return owed() .. #ASKED .. tostring(NS.trades.isShown())")).toBe("0false");
  });

  it("a DONE from somebody else does not clear the list", () => {
    const kev = client("Kev", 1, []);
    kev.run(`NS.loot.recordDrop(${JSON.stringify(HELM)}, "Ann", "k", 4); NS.loot.noteAward("Lionheart Helm", "Bob")`);
    hear(kev, "Cid-TestRealm", `DONE|1800000000|Bob|${HELM}`);
    expect(kev.run("return owed()")).toBe("Ann>Bob:Lionheart Helm");
  });
});
