import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The bids and council answers as rows with an Award button each (Modules/LootAnswers.lua), run on the real bidding and council
// modules: what matters is that a press awards the player it was meant for, for the right GP, and nobody else.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const WIDGETS = String.raw`
  function widget()
    local w = { shown = true, enabled = true, text = "" }
    setmetatable(w, { __index = function() return function(self) return self end end })
    function w:SetText(t) self.text = t end
    function w:Show() self.shown = true end
    function w:Hide() self.shown = false end
    function w:Enable() self.enabled = true end
    function w:Disable() self.enabled = false end
    function w:CreateTexture() return widget() end
    return w
  end
  UI = { width = 576, run = function(text) RAN = text; NS.runCommand(text); BOARD.draw() end,
    newLabel = function(_, text) local w = widget(); w.text = text; return w end,
    newButton = function(_, text, _, click) local w = widget(); w.text = text; w.click = click; return w end,
    at = function(w) return w end }
  function ROWS() local out = {} for _, r in ipairs(BOARD.rows) do if r.shown then
    out[#out + 1] = table.concat({ r.rank.text, r.name.text, r.answer.text, r.note.text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""), r.button.shown and ("[" .. r.button.text .. "]") or "-" }, "/") end end
    return table.concat(out, "\n") end
  function PRESS(name) for _, r in ipairs(BOARD.rows) do if r.shown and r.name.text == name then r.button.click() return end end error("no row " .. name) end
  function LAST() local l = NS.getDb().loot; local r = l[#l]; return r and (r.player .. "/" .. r.item .. "/" .. r.cost) or "none" end`;

function officer(page: "loot" | "council", gp = 0): LuaSession {
  session = newLuaSession();
  session.run(`NS = {}; GuildedDB = nil; TIMERS = {}
    MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "test", "1", "date", 16001 end
    function GetGuildInfo() return "Alpha", "Rank", 0 end`);
  for (const file of ["Core.lua", "Modules/Bidding.lua", "Modules/Council.lua", "Modules/Sim.lua", "Modules/LootAnswers.lua"]) session.load(file);
  session.run(`fire_event("PLAYER_LOGIN"); NS.commandHandlers["sim"]({ "start" })`);
  session.run(WIDGETS);
  session.run(`CreateFrame = function() return widget() end
    C_Timer.After = function(seconds, fn) TIMERS[#TIMERS + 1] = { seconds = seconds, fn = fn } end
    BOARD = NS.lootAnswers.build(nil, UI, { bids = ${page === "loot"}, gp = function() return "${gp}" end, awarded = function() AWARDED = (AWARDED or 0) + 1 end })
    NS.onBiddingChange = BOARD.draw; NS.onCouncilChange = BOARD.draw; BOARD.draw()`);
  return session;
}

describe("the live loot rows", () => {
  it("shows bids best first, six a page, and says so when there is nothing", () => {
    const s = officer("loot");
    expect(s.run("return BOARD.head.text")).toBe("No bidding running.");
    s.run(`NS.runCommand("bid start 10 Lionheart Helm")`);
    expect(s.run("return BOARD.empty.text")).toBe("No bids yet.");
    s.run(`for i = 1, 8 do NS.bidding.addBid("Player" .. string.char(64 + i), 10 + i) end`);
    expect(s.run("return ROWS()").split("\n")).toHaveLength(6);
    expect(s.run("return ROWS()").split("\n")[0]).toBe("1/PlayerH/18 GP//[Award]");
    expect(s.run("return BOARD.pageLabel.text")).toBe("1 / 2");
    s.run("BOARD.following.click()");
    expect(s.run("return ROWS()")).toBe("7/PlayerB/12 GP//[Award]\n8/PlayerA/11 GP//[Award]");
  });

  it("awards a bid on the second press only, to that player at their own bid", () => {
    const s = officer("loot");
    s.run(`NS.runCommand("bid start 10 Lionheart Helm"); NS.bidding.addBid("Nora Lightwell", 25); NS.bidding.addBid("Alder Ashwood", 40); PRESS("Nora Lightwell")`);
    expect(s.run("return LAST()")).toBe("none");
    expect(s.run("return ROWS()")).toContain("2/Nora Lightwell/25 GP//[Confirm?]");
    s.run(`PRESS("Nora Lightwell")`);
    expect(s.run("return LAST()")).toBe("Nora Lightwell/Lionheart Helm/25");
    expect(s.run(`return NS.getDb().epgp["Nora Lightwell"].gp`)).toBe("25");
    expect(s.run("return tostring(NS.bidding.current) .. AWARDED")).toBe("nil1");
  });

  it("never awards whoever moved under the mouse: the confirmation stays with its player", () => {
    const s = officer("loot");
    s.run(`NS.runCommand("bid start 10 Lionheart Helm"); NS.bidding.addBid("Ann", 25); BOARD.rows[1].button.click(); NS.bidding.addBid("Bob", 90); BOARD.rows[1].button.click()`);
    expect(s.run("return LAST()")).toBe("none");
    expect(s.run("return ROWS()")).toBe("1/Bob/90 GP//[Confirm?]\n2/Ann/25 GP//[Award]");
    // Left alone, the question goes away by itself; an older timer does not end a newer question.
    s.run("for _, t in ipairs(TIMERS) do if t.seconds == 10 then t.fn() end end");
    expect(s.run("return ROWS()")).toContain("1/Bob/90 GP//[Award]");
  });

  it("refuses an award to someone without a bid", () => {
    const s = officer("loot");
    s.run(`NS.runCommand("bid start 10 Lionheart Helm"); NS.bidding.addBid("Ann", 25); NS.runCommand("bid award Zed")`);
    expect(s.run("return LAST()")).toBe("none");
    expect(s.chat().join("\n")).toContain("Zed has no bid on Lionheart Helm.");
    s.run(`NS.runCommand("bid award")`);
    expect(s.run("return LAST()")).toBe("Ann/Lionheart Helm/25");
  });

  it("shows council answers with what the officers weigh, and charges the GP in the box", () => {
    const s = officer("council", 15);
    s.run(`NS.runCommand("council start Lionheart Helm"); NS.council.addResponse("Ann", "up", "Old Cap (50)"); NS.council.addResponse("Bob", "bis"); NS.council.addResponse("Cy", "pass")
      NS.council.addVote("Kev", NS.council.current.id, "Ann")`);
    expect(s.run("return ROWS()")).toBe("1/Bob/BiS//[Award]\n2/Ann/Upgrade/1 vote, wears Old Cap (50)/[Award]");
    expect(s.run("return BOARD.head.text")).toContain("1 passed.");
    s.run(`PRESS("Ann"); PRESS("Ann")`);
    expect(s.run("return LAST()")).toBe("Ann/Lionheart Helm/15");
  });

  it("priority loot has no Award button while answers come in, so a press can not give it to the wrong player", () => {
    const s = officer("loot");
    s.run(`NS.council.startPriority("Test Sword", 20, 60); NS.council.addResponse("Ann", "os"); NS.council.addResponse("Bob", "want")`);
    expect(s.run("return ROWS()")).toBe("1/Bob/wants it//-\n2/Ann/off-spec//-");
    s.run(`NS.council.current.open = false; NS.council.current.eligibleWinner = "Bob"; BOARD.draw()`);
    expect(s.run("return ROWS()")).toBe("1/Bob/wants it//[Award]\n2/Ann/off-spec//-");
    s.run(`NS.council.current.pricing = {}; PRESS("Bob"); PRESS("Bob")`);
    expect(s.run("return LAST()")).toBe("Bob/Test Sword/20");
  });

  it("lists another officer's council to vote on with one press", () => {
    const s = officer("council");
    s.run(`NS.council.voting = { id = "1", item = "Lionheart Helm", host = "Zed", candidates = { { name = "Ann", tier = "bis" }, { name = "Nora Lightwell", tier = "up" } } }; BOARD.draw()`);
    expect(s.run("return ROWS()")).toBe("1/Ann/BiS//[Vote]\n2/Nora Lightwell/Upgrade//[Vote]");
    s.run(`PRESS("Nora Lightwell")`);
    expect(s.run("return NS.council.voting.mine")).toBe("Nora Lightwell");
    expect(s.run("return ROWS()")).toContain("2/Nora Lightwell/Upgrade/your vote/[Vote]");
  });

  it("gives members no buttons", () => {
    const s = officer("loot");
    s.run(`NS.runCommand("bid start 10 Lionheart Helm"); NS.bidding.addBid("Ann", 25); NS.isOfficer = function() return false end; BOARD.draw()`);
    expect(s.run("return ROWS()")).toBe("1/Ann/25 GP//-");
  });
});

describe("rolls in chat", () => {
  it("lists the /roll lines of the game as they come, with an Award button once the time is up", () => {
    const s = officer("council");
    s.run(`NS.runCommand("rolls Lionheart Helm 20")`);
    s.run(`fire_event("CHAT_MSG_SYSTEM", "Kev rolls 41 (1-100)"); fire_event("CHAT_MSG_SYSTEM", "Ann rolls 77 (1-100)"); fire_event("CHAT_MSG_SYSTEM", "Zed rolls 99 (1-99)")`);
    expect(s.run("return ROWS()")).toBe(["/|cffffd100Main spec (2)|r///-", "1/Ann/rolled 77/+0/-", "2/Kev/rolled 41/+0/-", "/|cffffd100Off-spec (1)|r///-", "1/Zed/rolled 99/+0/-"].join("\n"));
    expect(s.run("return BOARD.head.text")).toContain("(rolls in chat) - 20s left");
    s.run(`for _, t in ipairs(TIMERS) do if t.seconds == 20 then t.fn() end end`);
    expect(s.run("return ROWS()").split("\n")[1]).toBe("1/Ann/rolled 77/+0/[Award]");
    s.run(`PRESS("Ann"); PRESS("Ann")`);
    expect(s.run("return LAST()")).toBe("Ann/Lionheart Helm/0");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
  });
});
