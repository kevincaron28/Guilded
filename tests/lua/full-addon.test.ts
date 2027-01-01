import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Loads every file of the addon in the order of the real .toc, in one session, like the game does, then
// runs a command from each part. The other Lua tests load one module at a time, so this is the one that
// catches a load-order or shared-name problem between modules before a release.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const toc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "addon", "Guilded", "Guilded.toc"), "utf8");
const FILES = toc.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.endsWith(".lua")).map((line) => line.replace(/\\/g, "/"));

// Frames that answer with plausible values (same idea as the window test).
const FRAMES = String.raw`
  local numbers = { GetWidth = 100, GetHeight = 100, GetEffectiveScale = 1, GetFrameLevel = 1, GetLeft = 0, GetTop = 0, GetRight = 100, GetBottom = 0, GetStringWidth = 50 }
  function CreateFrame()
    local f = { scripts = {}, shown = false, text = "" }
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
    FRAMES[#FRAMES + 1] = f
    return f
  end
  Minimap = CreateFrame()
  UIParent = CreateFrame()
  GameTooltip = CreateFrame()
  UISpecialFrames = {}
  function UnitIsPlayer() return true end
`;

function fullAddon(rank: number, guildless = false, api = 16001): LuaSession {
  session = newLuaSession();
  session.run(FRAMES);
  session.run(`function GetBuildInfo() return "test", "1", "Dec 1 2026", ${api} end`);
  session.run(String.raw`
    GuildedDB = nil; NS = {}
    MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetGuildInfo() if ${guildless} then return nil end return "Alpha", "Rank", ${rank} end
    if ${guildless} then function IsInGuild() return false end end
    -- What the game has and the test harness does not.
    function GetInventoryItemLink() return nil end
    function GetInventoryItemDurability() return nil end
  `);
  for (const file of FILES) session.load(file);
  session.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); NS.commandHandlers["menu"]()`);
  return session;
}

// One harmless command per part of the addon.
const COMMANDS = [
  "help", "modules", "standings", "peers", "status",
  "calendar list", "reserve list", "recipes mine", "cooldowns", "council status", "core", "drop mode",
  "bid status", "digest", "sync status", "bgcapture status"
];

const problems = (s: LuaSession) => s.chat().filter((line) => /(^|\s)(error|failed)|attempt to|stack traceback/i.test(line));
const diagnostics = (s: LuaSession) => s.run(`local n = 0; for _, d in ipairs((NS.getDb() or {}).diagnostics or {}) do if d.kind == "LUA_ERROR" then n = n + 1 end end; return tostring(n)`);

describe("the whole addon, loaded in .toc order", () => {
  it("defaults fresh users to addon-only without a forced chooser and preserves existing connected setup", () => {
    const s = fullAddon(1);
    s.run(`
      PROMPTS = 0
      C_Timer.After = function(_, fn) PROMPTS = PROMPTS + 1 end
      NS.getSettings().setupMode = nil
      NS.getSettings().activeCore = "local-roster"
      NS.getSettings().lootMode = "RESERVES"
      NS.options.checkFirstRun()
    `);
    expect(s.run(`return PROMPTS`)).toBe("0");
    expect(s.run(`return NS.getSettings().setupMode`)).toBe("local");
    expect(s.run(`return NS.getSettings().activeCore..":"..NS.getSettings().lootMode`)).toBe("local-roster:RESERVES");
    s.run(`NS.options.chooseSetup("local"); NS.options.checkFirstRun()`);
    expect(s.run(`return PROMPTS`)).toBe("0");
    s.run(`NS.getSettings().setupMode = nil; GuildedStandings.updatedAt = "2026-10-14"; NS.options.checkFirstRun()`);
    expect(s.run(`return NS.getSettings().setupMode`)).toBe("connected");
    expect(s.run(`return PROMPTS`)).toBe("0");
  });

  it("switches the automatic addon-only default to connected once a companion saves standings, but never a real choice", () => {
    const s = fullAddon(1);
    s.run(`NS.getSettings().setupMode = nil; GuildedStandings = nil; NS.options.checkFirstRun()`);
    expect(s.run(`return tostring(NS.getSettings().setupModeAuto)`)).toBe("true");
    s.run(`GuildedStandings = { updatedAt = "2026-11-04" }; NS.options.checkFirstRun()`);
    expect(s.run(`return NS.getSettings().setupMode`)).toBe("connected");
    expect(s.chat().join("\n")).toContain("Your companion is connected, so Guilded now uses your Discord standings");
    expect(s.chat().join("\n")).not.toContain("Connected setup selected");

    // Chosen in-game only: kept, with a one-time hint for installs from before 8.1.
    s.run(`NS.options.chooseSetup("local"); NS.options.checkFirstRun(); NS.options.checkFirstRun()`);
    expect(s.run(`return NS.getSettings().setupMode`)).toBe("local");
    expect(s.chat().filter((line) => line.includes("To use them in game: /guilded setup connected"))).toHaveLength(1);
  });

  it("offers standalone setup without changing saved guild data or permissions", () => {
    const s = fullAddon(5);
    s.run(`
      NS.options.openSetup()
      NS.getDb().epgp.Kev = { ep = 50, gp = 10, ledger = {} }
      NS.getDb().lootRules = { coreOnly = true, cores = { { id = "kept", name = "Kept" } } }
      NS.options.chooseSetup("local")
      NS.windowState().selectTabByName("Home")
    `);
    expect(s.run(`return tostring(NS.isInGameOnly())`)).toBe("true");
    expect(s.run(`return NS.windowState().homeSave.text`)).toBe("Save my addon data");
    expect(s.run(`return NS.windowState().syncStatus`)).toMatch(/No (Discord connection|companion) is required/);
    expect(s.run(`return NS.getDb().epgp.Kev.ep`)).toBe("50");
    expect(s.run(`return NS.getDb().lootRules.cores[1].id`)).toBe("kept");
    expect(s.run(`return tostring(NS.isOfficer())`)).toBe("false");
    s.run(`NS.syncNow.mark(); NS.windowState().selectTabByName("Home")`);
    expect(s.run(`return NS.windowState().syncStatus`)).toContain("Local changes");
    s.run(`NS.windowState().selectTabByName("Standings")`);
    expect(s.run(`return NS.standingsTable.rows[1].name.text .. " " .. NS.standingsTable.rows[1].ep.text`)).toContain("Kev");
    expect(s.run(`return NS.windowState().standingsList.text`)).toContain("Local ledger");
    s.run(`NS.commandHandlers.setup({"connected"}); NS.windowState().selectTabByName("Home")`);
    expect(s.run(`return tostring(NS.isInGameOnly())`)).toBe("false");
    expect(s.run(`return NS.getDb().epgp.Kev.ep`)).toBe("50");
    expect(s.run(`return tostring(NS.options.chooseSetup("invalid"))`)).toBe("false");
    expect(problems(s)).toEqual([]);
    expect(diagnostics(s)).toBe("0");
  });

  it("lists the files it is about to load", () => {
    expect(FILES.length).toBeGreaterThan(20);
    expect(FILES[0]).toBe("Util.lua");
    expect(FILES.slice(0, 5)).toEqual(["Util.lua", "Skin.lua", "Modules/GuestView.lua", "Transport.lua", "CorePresentation.lua"]);
    for (const name of ["Modules/Bidding.lua", "Modules/Council.lua", "Modules/Loot.lua", "Modules/Reserve.lua", "Modules/Recipes.lua", "Modules/Calendar.lua", "Modules/Minimap.lua"]) {
      expect(FILES).toContain(name);
    }
  });

  // 9.2: features WoW blocks were removed. A 9.1.6 saved file still has their keys, and a guildmate on
  // 9.1.6 still sends their addon messages; neither may raise an error, and the old command explains itself.
  it("ignores removed-feature saved keys and old guildmates' messages, and explains removed commands", () => {
    const s = fullAddon(1);
    s.run(`
      local db = NS.getDb()
      db.motd = { enabled = true, mode = "rotate", lines = { "Raid Friday" }, intended = { text = "Raid Friday" } }
      fire_event("PLAYER_LOGIN")
      fire_event("CHAT_MSG_ADDON", "GuildedMotd", "HELLO|1", "GUILD", "Old-Officer")
      fire_event("GUILD_MOTD", "Raid Friday")
      SlashCmdList["GUILDED"]("motd config")
      SlashCmdList["GUILDED"]("motd on")
      NS.windowState().selectTabByName("Home")
    `);
    expect(s.run(`return tostring(NS.guildMotd)`)).toBe("nil");
    expect(s.chat().filter((line) => line.includes("/guilded motd was removed in 9.2"))).toHaveLength(2);
    expect(s.run(`return GuildedDB and tostring(NS.getDb().motd.enabled) or ""`)).toBe("true");
    expect(problems(s).filter((line) => !line.includes("removed in 9.2"))).toEqual([]);
    expect(diagnostics(s)).toBe("0");
  });

  it("explains the commands of every feature removed in 9.2 and ignores their old guildmate messages", () => {
    const s = fullAddon(1);
    s.run(`
      local db = NS.getDb()
      db.welcome = { enabled = true }
      db.officerAuto = { off = { greet = true }, greeted = { Zed = 1 }, lang = "fr" }
      db.probes = { achievements = {} }
      for _, prefix in ipairs({ "GuildedGreet", "GuildedRec" }) do
        fire_event("CHAT_MSG_ADDON", prefix, "GREETED|1|Zed", "GUILD", "Old-Officer")
        fire_event("CHAT_MSG_ADDON", prefix, "WELCOMED|1|Zed", "GUILD", "Old-Officer")
      end
      fire_event("CHAT_MSG_SYSTEM", "Zed has joined the guild.")
      for _, command in ipairs({ "welcome on", "finder", "import history", "officer auto greet off", "partners" }) do
        SlashCmdList["GUILDED"](command)
      end
    `);
    const chat = s.chat().join("\n");
    for (const name of ["welcome", "finder", "import history", "officer auto greet", "partners"]) {
      expect(chat).toContain(`/guilded ${name} was removed in 9.2`);
    }
    expect(s.run(`return type(NS.commandHandlers.welcome) .. type(NS.commandHandlers.finder) .. type(NS.levelPartners)`)).toBe("nilnilnil");
    expect(problems(s).filter((line) => !line.includes("removed in 9.2"))).toEqual([]);
    expect(diagnostics(s)).toBe("0");
  });

  it("writes the client's maps with /guilded probe maps, and refuses anything else or combat", () => {
    const s = fullAddon(1);
    s.run(`
      local maps = { [10] = { name = "Eastern Kingdoms", parentMapID = 0, mapType = 2 }, [20] = { name = "Elwynn|Forest", parentMapID = 10, mapType = 3 } }
      C_Map = C_Map or {}
      C_Map.GetMapInfo = function(id) return maps[id] end
      C_Map.GetMapRectOnMap = function(id, parent) return 0.1, 0.2, 0.3, 0.4 end
      SlashCmdList["GUILDED"]("probe maps")
    `);
    expect(s.run(`local m = NS.getDb().probes.maps; return #m.rows .. "|" .. m.rows[1] .. "|" .. m.rows[2]`)).toBe("2|10|Eastern Kingdoms|2|0|||||20|Elwynn Forest|3|10|0.10000|0.20000|0.30000|0.40000");
    expect(s.chat().join(" ")).toContain("2 maps written");
    s.run(`NS.getDb().probes = nil; SlashCmdList["GUILDED"]("probe")`);
    expect(s.run(`return tostring(NS.getDb().probes)`)).toBe("nil");
    s.run(`INCOMBAT = true; function InCombatLockdown() return INCOMBAT end; SlashCmdList["GUILDED"]("probe maps"); SlashCmdList["GUILDED"]("probe comm")`);
    expect(s.run(`return tostring(NS.getDb().probes)`)).toBe("nil");
  });

  it("reads what the client offers for auction achievements with /guilded probe auctions: read-only, shapes only, saved for diagnostics, not in combat", () => {
    const s = fullAddon(1);
    s.run(`
      ERR_AUCTION_SOLD_S = "Your auction of %s has sold."; AUCTION_SOLD_MAIL_SUBJECT = "Auction successful: %s"
      function GetInboxNumItems() return 2, 2 end
      function GetInboxHeaderInfo(i) return "icon", "stationery", "Auction House", i == 1 and "Auction successful: Linen Cloth" or "Hello", 5000, 0, 20, 0, false, false, false, false, false end
      function GetInboxInvoiceInfo(i) if i == 1 then return "seller", "Linen Cloth", "Buyer", 100, 200, 10, 5, 1 end end
      function GetNumAuctionItems() return 1, 1 end
      function GetAuctionItemInfo() return "Linen Cloth", "icon", 1, 1, true, 1, "", 1, 1, 0, 0, "", "", "Kev", "Kev", 0, 2589, true end
      function GetStatisticsCategoryList() return { 1 } end
      function GetCategoryNumAchievements() return 2 end
      function GetAchievementInfo(cat, i) if i == 1 then return 328, "Total gold acquired" end return 329, "Kills" end
      function GetStatistic(id) return "12" end
      function GetMoney() return 0 end
      SlashCmdList["GUILDED"]("probe auctions")
    `);
    expect(s.run(`local a = NS.getDb().probes.auctions; return tostring(a.fn.GetInboxHeaderInfo) .. "|" .. tostring(a.fn.GetInboxInvoiceInfo) .. "|" .. a.inbox.mails .. "|" .. a.inbox.soldSubjects .. "|" .. a.inbox.invoiceTypes.seller .. "|" .. a.inbox.invoiceReturns`)).toBe("true|true|2|1|1|string,string,string,number,number,number,number,number");
    expect(s.run(`local a = NS.getDb().probes.auctions; return a.globals.ERR_AUCTION_SOLD_S .. "|" .. a.owned.saleStatusType .. "|" .. a.owned.saleStatus .. "|" .. a.owned.returns:gsub("[^,]", ""):len() .. "|" .. a.stats[1]`)).toBe("Your auction of %s has sold.|number|0|17|328|Total gold acquired|value");
    // Shapes only: no amount, no item or player name is saved.
    expect(s.run(`local a = NS.getDb().probes.auctions; local function walk(t) for _, v in pairs(t) do if type(v) == "table" then if walk(v) then return true end elseif tostring(v):find("Linen") or tostring(v):find("Buyer") or tostring(v):find("5000") then return true end end end; return walk(a) and "found" or "clean"`)).toBe("clean");
    expect(s.chat().join(" ")).toContain("Auction probe: inbox yes, invoices yes");
    s.run(`NS.getDb().probes = nil; INCOMBAT = true; function InCombatLockdown() return INCOMBAT end; SlashCmdList["GUILDED"]("probe auctions")`);
    expect(s.run(`return tostring(NS.getDb().probes)`)).toBe("nil");
  });

  it("drops probes.maps at the next login, and /guilded probe comm joins a channel, sends on it and by whisper through ns.comm, and leaves", () => {
    const s = fullAddon(1);
    s.run(`
      TIMERS = {}; JOINED = {}; LEFT = {}; SENT = {}
      C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }
      function JoinTemporaryChannel(name) JOINED[#JOINED + 1] = name end
      function GetChannelName(name) return JOINED[1] == name and 5 or 0 end
      function LeaveChannelByName(name) LEFT[#LEFT + 1] = name end
      SlashCmdList["GUILDED"]("probe comm")
    `);
    s.run(`for i = 1, #TIMERS do TIMERS[i]() end`);
    const out = s.run(`
      local c = NS.getDb().probes.comm
      local sent = {}
      for _, m in ipairs(SENT) do if m.prefix == "GuildedProbe" then sent[#sent + 1] = m.target .. ":" .. m.text end end
      return #JOINED .. "|" .. #LEFT .. "|" .. table.concat(sent, ",") .. "|" .. c.steps[#c.steps]`);
    expect(out).toContain("1|1|");
    expect(out).toContain("probe-channel");
    expect(out).toContain("probe-whisper");
    expect(out).toContain("left the channel");
    // the saved map list survives one login, and an armed probe runs on its own
    s.run(`NS.getDb().probes = { maps = { rows = { "x" } }, commAuto = true }; TIMERS = {}; JOINED = {}; fire_event("PLAYER_LOGIN"); for i = 1, #TIMERS do TIMERS[i]() end`);
    expect(s.run(`return type(NS.getDb().probes.maps) .. tostring(NS.getDb().probes.commAuto) .. #JOINED`)).toMatch(/^tablenil[12]$/);
    // ...the map probe waits one more login for the companion to upload it, then goes
    s.run(`fire_event("PLAYER_LOGIN")`);
    expect(s.run(`return tostring(NS.getDb().probes.maps)`)).toBe("nil");
  });

  it("answers /guilded free with a removal line, never sends availability traffic, and ignores older addons' GuildedFree messages", () => {
    const s = fullAddon(1);
    s.run(`
      for _, text in ipairs({ "1|forever|F|ANY", "1|forever|G|ANY", "garbage" }) do
        fire_event("CHAT_MSG_ADDON", "GuildedFree", text, "GUILD", "Old-Officer")
      end
      for _, command in ipairs({ "free", "free share on", "free activity" }) do SlashCmdList["GUILDED"](command) end
    `);
    const chat = s.chat().join("\n");
    expect(chat).toContain("/guilded free was removed: Availability sharing was removed because nobody used it.");
    expect(chat).not.toContain("removed in 9.2: Availability");
    expect(s.run(`return type(NS.presence) .. type(NS.commandHandlers.free) .. tostring(NS.moduleName and NS.moduleName("presence"))`)).toMatch(/^nilnil/);
    expect(s.run(`return tostring(NS.comm.pending("GuildedFree"))`)).toBe("0");
    expect(problems(s)).toEqual([]);
    expect(diagnostics(s)).toBe("0");
    // No module registers or sends the old prefix; its saved variable stays declared so nothing is deleted.
    const sources = readdirSync("addon/Guilded/Modules").map((file) => readFileSync(`addon/Guilded/Modules/${file}`, "utf8")).join("\n");
    expect(sources).not.toContain("GuildedFree");
    expect(readFileSync("addon/Guilded/Guilded.toc", "utf8")).toContain("GuildedPresenceDB");
  });

  it("loads, logs in and opens the window as an officer without a single error", () => {
    const s = fullAddon(1);
    expect(problems(s)).toEqual([]);
    expect(diagnostics(s)).toBe("0");
    expect(s.run(`return tostring(NS.windowState() ~= nil)`)).toBe("true");
  });

  it("has an options page and an Addon Compartment entry", () => {
    const s = fullAddon(1);
    expect(s.run(`return type(Guilded_OnAddonCompartmentClick) .. type(Guilded_OnAddonCompartmentEnter) .. type(Guilded_OnAddonCompartmentLeave)`)).toBe("functionfunctionfunction");
    expect(s.run(`return tostring(#NS.options.switches() > 19 + #NS.MODULES and #NS.settingsPage.TABS == 7)`)).toBe("true");
    // A switch runs the same command you could type.
    s.run(`for _, sw in ipairs(NS.options.switches()) do if sw.module == "bidding" then sw.set(false) end end`);
    expect(s.run(`return tostring(GuildedDB.settings.modules.bidding)`)).toBe("false");
    s.run(`SlashCmdList["GUILDED"]("options")`);
    expect(problems(s)).toEqual([]);
  });

  it("every part registered its commands", () => {
    const s = fullAddon(1);
    for (const name of ["council", "lc", "drop", "core", "reserve", "res", "recipes", "cooldowns", "calendar", "bid", "menu"]) {
      expect(s.run(`return type(NS.commandHandlers[${JSON.stringify(name)}])`), name).toBe("function");
    }
  });

  it.each([1, 5])("answers a command from each part without errors at guild rank %i", (rank) => {
    // Each rank boots a complete Lua VM. Give each independent scenario its own
    // test budget and let afterEach close it, including when an assertion fails.
    const s = fullAddon(rank);
    for (const command of COMMANDS) {
      s.run(`SlashCmdList["GUILDED"](${JSON.stringify(command)})`);
    }
    expect(problems(s), `rank ${rank}`).toEqual([]);
    expect(diagnostics(s), `rank ${rank}`).toBe("0");
  });

  // Classic Era and its Hardcore realms (1.15.9, interface 11509) TBC Anniversary (2.5.6, 20506) Mists Classic (5.5.4, 50504) and Retail (12.1.7, 120107) run Guilded in game only (docs/plans/OTHER_WOW_VERSIONS.md).
  it.each([[16002, "forever"], [11509, "classic-era"], [20506, "classic-tbc"], [50504, "classic-mists"], [120107, "retail"]])("loads and runs every command on interface %i (%s) without a Lua error", (api, edition) => {
    const s = fullAddon(1, false, api);
    expect(s.run("return NS.util.gameEdition()")).toBe(edition);
    for (const command of COMMANDS) s.run(`SlashCmdList["GUILDED"](${JSON.stringify(command)})`);
    s.run(`NS.windowState().selectTabByName("Home")`);
    expect(problems(s)).toEqual([]);
    expect(diagnostics(s)).toBe("0");
  });

  it("works for a player with no guild and no Discord", () => {
    const s = fullAddon(1, true);
    for (const command of [...COMMANDS, "inspect", "character", "share", "dungeon", "verify", "verify ABCD-EFGH"]) {
      s.run(`SlashCmdList["GUILDED"](${JSON.stringify(command)})`);
    }
    expect(problems(s)).toEqual([]);
    expect(diagnostics(s)).toBe("0");
    expect(s.chat().join("\n")).toContain("Readiness captured");
    // /guilded verify says it is not needed instead of saving a code nobody would hear.
    expect(s.chat().join("\n")).toContain("No longer needed: links are confirmed by sync.");
    expect(s.run(`return tostring(NS.getDb().verifyCode)`)).toBe("nil");
  });

  it("the loot commands work together: the core is picked, the system follows, a bid opens", () => {
    const s = fullAddon(1);
    s.run(`
      NS.options.chooseSetup("connected")
      local db = NS.getDb()
      db.lootRules = { updatedAt = "x", default = "EPGP", minimumBid = 15, values = {}, cores = {
        { id = "c1", name = "Bid Raid", mode = "EPGP", pool = false, reserves = 1, baseGp = 0, values = {}, players = {} },
        { id = "c2", name = "Council Raid", mode = "COUNCIL", pool = false, reserves = 1, baseGp = 0, values = {}, players = {} } } }
      IsInRaid = function() return true end
      IsInGroup = function() return true end
      SlashCmdList["GUILDED"]("core council raid")
    `);
    expect(s.run(`return NS.loot.mode()`)).toBe("COUNCIL");
    s.run(`SlashCmdList["GUILDED"]("drop Big Sword 30")`);
    expect(s.run(`return NS.council.current and NS.council.current.item or "none"`)).toBe("Big Sword");
    s.run(`SlashCmdList["GUILDED"]("council cancel"); SlashCmdList["GUILDED"]("core bid raid"); SlashCmdList["GUILDED"]("drop Other Item 30")`);
    expect(s.run(`return NS.bidding.current and NS.bidding.current.item or "none"`)).toBe("Other Item");
    expect(s.run(`return NS.bidding.current.min`)).toBe("15");
  });
});
