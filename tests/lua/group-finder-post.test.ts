import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2026, 11, 23, 12, 0) / 1000);

// Posting a new group from the addon's Guild groups page (23 Dec 2026): the request is saved for the companion, shown as on its
// way until the bot's answer comes back in GuildedGroupPosts (companion/standings-format.mjs groupPostsToLua), then posted or refused.
function module(extra = ""): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    DB = {}
    CHAT = {}
    GuildedGroups = { updatedAt = "2026-12-23T11:50:00Z", list = {} }
    NS = {
      L = function(t) return t end,
      moduleActive = function() return true end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end,
      playerName = function() return PLAYER or "Lebowski" end,
      getDb = function() return DB end,
      message = function(t) CHAT[#CHAT + 1] = t end,
      commandHandlers = {}, commandHelp = {}
    }
    ${extra}
  `);
  session.load("Modules/GroupFinder.lua");
  return session;
}
const onlyPost = `local id, post = next(DB.groupPosts); return id, post`;

describe("GroupFinder.lua: posting a new group", () => {
  it("saves the request for the companion with the dungeon, levels, time, roles wanted, the player's role and note", () => {
    const s = module();
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "brd", levels = " 55-60 ", when = "20:00", roles = { TANK = true, HEALER = true }, role = "DPS", note = "quick|run" })))`)).toBe("true");
    expect(s.run(`${onlyPost.replace("return id, post", "")} return string.format("%s %s %s %s %s %s %s %d %s", string.sub(id, 1, 1), post.dungeon, post.levels, post.when, table.concat(post.roles, ","), post.role, post.note, post.at - NOW, post.name)`))
      .toBe("p brd 55-60 20:00 TANK,HEALER DPS quick run 0 Lebowski");
    expect(s.run(`return tostring(string.match((next(DB.groupPosts)), "^[%w_-]+$") ~= nil and #(next(DB.groupPosts)) >= 4)`)).toBe("true");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Posting Blackrock Depths. Not on Discord yet: it goes there after your next /reload or logout.");
    expect(s.run(`return NS.groupFinder.postText(NS.groupFinder.posts()[1])`)).toBe("Posting Blackrock Depths. Not on Discord yet: it goes there after your next /reload or logout.");
    expect(s.run(`return NS.groupFinder.role()`)).toBe("DPS");
  });

  it("keeps one post waiting at a time, and refuses a missing dungeon or bad levels", () => {
    const s = module();
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "other" })))`)).toBe("false");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Pick a dungeon, or name it in the note.");
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "brd", levels = "sixty" })))`)).toBe("false");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Levels: one level or a range, like 60 or 55-60.");
    expect(s.run(`return tostring(DB.groupPosts)`)).toBe("nil");
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "other", note = "Onyxia attunement", role = "TANK" })))`)).toBe("true");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Posting Onyxia attunement. Not on Discord yet: it goes there after your next /reload or logout.");
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "strat" })))`)).toBe("false");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Your last group is still on its way to Discord: wait for the bot's answer.");
  });

  it("shows the bot's answer: posted with its title, or refused with the reason in the player's words, and marks it done", () => {
    const s = module(`DB.groupPosts = {
      p1 = { dungeon = "brd", roles = {}, role = "TANK", at = NOW - 60, name = "Lebowski" },
      p2 = { dungeon = "strat", roles = {}, role = "TANK", at = NOW - 120, name = "Lebowski" },
      p3 = { dungeon = "scholo", roles = {}, role = "TANK", at = NOW - 180, name = "Lebowski" },
      p4 = { dungeon = "zf", roles = {}, role = "TANK", at = NOW - 240, name = "Lebowski" } }
      GuildedGroupPosts = {
        p1 = { status = "posted", group = "grp1", title = "Blackrock Depths, Need Tank", code = "", message = "" },
        p2 = { status = "refused", group = "", title = "", code = "too-many", message = "You already have open groups" },
        p3 = { status = "refused", group = "", title = "", code = "something-new", message = "The bot's own words." },
        p4 = { status = "waiting", group = "", title = "", code = "", message = "" } }`);
    const texts = s.run(`local out = {} for _, entry in ipairs(NS.groupFinder.posts()) do out[#out + 1] = entry.state .. ": " .. NS.groupFinder.postText(entry) end return table.concat(out, "\\n")`).split("\n");
    expect(texts).toEqual([
      "posted: Posted on Discord: Blackrock Depths, Need Tank. It shows in this list after the next companion refresh.",
      "refused: Not posted: You already have open groups: close one in Discord before posting another.",
      "refused: Not posted: The bot's own words.",
      "pending: Posting Zul'Farrak. Not on Discord yet: it goes there after your next /reload or logout."
    ]);
    expect(s.run(`return tostring(DB.groupPosts.p1.done) .. tostring(DB.groupPosts.p2.done) .. tostring(DB.groupPosts.p4.done)`)).toBe("truetruenil");
    // A waiting answer still blocks a second post.
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "brd" })))`)).toBe("false");
  });

  it("stops waiting after six hours (the bot refuses older requests), lets the player forget a waiting one, and drops posts after a day", () => {
    const s = module(`DB.groupPosts = { old = { dungeon = "brd", roles = {}, at = NOW - 7 * 3600, name = "Lebowski" }, gone = { dungeon = "brd", roles = {}, at = NOW - 2 * 86400, name = "Lebowski" } }`);
    expect(s.run(`return NS.groupFinder.postText(NS.groupFinder.posts()[1])`)).toBe("Not posted: It waited too long for the companion: post it again.");
    expect(s.run(`return tostring(DB.groupPosts.old.done)`)).toBe("true");
    s.run(`NS.groupFinder.prunePosts()`);
    expect(s.run(`return tostring(DB.groupPosts.old ~= nil) .. " " .. tostring(DB.groupPosts.gone)`)).toBe("true nil");
    s.run(`NS.groupFinder.post({ dungeon = "brd" })`);
    const id = s.run(`return NS.groupFinder.waitingPost().id`);
    expect(s.run(`return tostring(NS.groupFinder.forgetPost("${id}"))`)).toBe("true");
    expect(s.run(`return tostring(NS.groupFinder.waitingPost())`)).toBe("nil");
  });

  it("picks the dungeon for the player's level and finds one by its short or English name", () => {
    const s = module();
    const key = (code: string) => s.run(`return NS.groupFinder.DUNGEONS[${code}].key`);
    expect(key(`NS.groupFinder.dungeonFor(55)`)).toBe("lbrs");
    expect(key(`NS.groupFinder.dungeonFor(20)`)).toBe("dm");
    expect(key(`NS.groupFinder.dungeonFor(nil)`)).toBe("brd");
    expect(s.run(`return NS.groupFinder.findDungeon("BRD").key .. NS.groupFinder.findDungeon("stratholme").key .. NS.groupFinder.findDungeon("scarlet").key`)).toBe("brdstratsm");
    expect(s.run(`return tostring(NS.groupFinder.findDungeon("x"))`)).toBe("nil");
    expect(s.run(`return tostring(NS.groupFinder.validLevels("60")) .. tostring(NS.groupFinder.validLevels("55+")) .. tostring(NS.groupFinder.validLevels("55 - 60")) .. tostring(NS.groupFinder.validLevels("6000"))`)).toBe("truetruetruefalse");
  });

  it("answers /guilded groups post DUNGEON [role] [note]", () => {
    const s = module();
    s.run(`NS.commandHandlers.groups({ "post", "strat", "healer", "living", "side" })`);
    expect(s.run(`${onlyPost.replace("return id, post", "")} return post.dungeon .. " " .. post.role .. " " .. post.note`)).toBe("strat HEALER living side");
    s.run(`DB.groupPosts = nil`);
    s.run(`NS.commandHandlers.groups({ "post", "nowhere" })`);
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Name the dungeon (brd, strat or its English name) or the PvP group (bg, wsg, ab, av, worldpvp).");
  });

  it("saves a PvP group with the usual size of its place, or the size typed", () => {
    const s = module();
    const post = `${onlyPost.replace("return id, post", "")} return post.dungeon .. " " .. post.size .. " " .. post.role .. " " .. tostring(post.note)`;
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "av", role = "HEALER" })))`)).toBe("true");
    expect(s.run(post)).toBe("av 40 HEALER nil");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Posting Alterac Valley. Not on Discord yet: it goes there after your next /reload or logout.");
    s.run(`DB.groupPosts = nil`);
    expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "worldpvp", size = "8", note = "Hillsbrad", role = "DPS" })))`)).toBe("true");
    expect(s.run(post)).toBe("worldpvp 8 DPS Hillsbrad");
    s.run(`DB.groupPosts = nil`);
    for (const size of ["1", "41", "ten"]) {
      expect(s.run(`return tostring((NS.groupFinder.post({ dungeon = "wsg", size = "${size}" })))`)).toBe("false");
      expect(s.run(`return CHAT[#CHAT]`)).toBe("Players: a number from 2 to 40.");
    }
    // A dungeon never carries a size.
    s.run(`NS.groupFinder.post({ dungeon = "brd", size = "8" })`);
    expect(s.run(`${onlyPost.replace("return id, post", "")} return tostring(post.size)`)).toBe("nil");
  });

  it("answers /guilded groups post for PvP, and offers arenas only where the game has them", () => {
    const s = module();
    s.run(`NS.util = { isForever = function() return FOREVER end }`);
    const post = `${onlyPost.replace("return id, post", "")} return post.dungeon .. " " .. post.role .. " " .. tostring(post.note)`;
    for (const [args, saved] of [[`"WSG", "healer", "living", "side"`, "wsg HEALER living side"], [`"world", "pvp", "tank"`, "worldpvp TANK nil"], [`"bg"`, "bg TANK nil"], [`"arena", "dps"`, "arena DPS nil"]]) {
      s.run(`DB.groupPosts = nil; NS.commandHandlers.groups({ "post", ${args} })`);
      expect(s.run(post)).toBe(saved);
    }
    expect(s.run(`return table.concat(NS.groupFinder.types(), " ")`)).toBe("DUNGEON BATTLEGROUND ARENA WORLDPVP");
    s.run(`FOREVER = true; DB.groupPosts = nil`);
    expect(s.run(`return table.concat(NS.groupFinder.types(), " ")`)).toBe("DUNGEON BATTLEGROUND WORLDPVP RAID");
    s.run(`NS.commandHandlers.groups({ "post", "arena" })`);
    expect(s.run(`return tostring(DB.groupPosts)`)).toBe("nil");
  });

  it("says the guild's bot needs an update when an older one refuses a PvP group", () => {
    const s = module(`DB.groupPosts = { p1 = { dungeon = "wsg", size = 10, roles = {}, role = "TANK", at = NOW - 60, name = "Lebowski" } }
      GuildedGroupPosts = { p1 = { status = "refused", group = "", title = "", code = "invalid", message = "Pick a dungeon, or name it in the note." } }`);
    expect(s.run(`return NS.groupFinder.postText(NS.groupFinder.posts()[1])`)).toBe("Not posted: Your guild's bot can't post PvP groups yet: it needs an update.");
  });

  it("names what a PvP group plays in the list", () => {
    const s = module();
    const kind = (entry: string) => s.run(`return tostring(NS.groupFinder.kindText(${entry}))`);
    expect([kind(`{ kind = "PVP", activity = "battleground" }`), kind(`{ kind = "PVP", activity = "arena" }`), kind(`{ kind = "WORLDPVP" }`), kind(`{ kind = "DUNGEON" }`)]).toEqual(["Battleground", "Arena", "World PvP", "nil"]);
  });

  it("builds the Post a group form on the page and posts what it holds", () => {
    const s = module(`
      BUTTONS = {}
      local function widget() local w = CreateFrame(); w.SetText = function(self, t) self.value = t end; w.GetText = function(self) return self.value end; return w end
      UI = {
        width = 560,
        at = function(w) return w end,
        newLabel = function(_, text) local w = widget(); w.value = text; return w end,
        newButton = function(_, text, _, fn) local b = widget(); b.value = text; b.scripts.OnClick = fn; BUTTONS[text] = b; return b end,
        newEdit = function() return widget() end,
        newCheck = function(_, text) local c = widget(); c.label = text; c.GetChecked = function(self) return self.checked == true end; return c end,
      }
      PAGE = CreateFrame()`);
    s.run(`NS.groupFinder.buildPage(PAGE, UI)`);
    expect(s.run(`return NS.groupFinder.view.mode`)).toBe("list");
    s.run(`BUTTONS["Post a group"].scripts.OnClick()`);
    expect(s.run(`return NS.groupFinder.view.mode`)).toBe("post");
    // UnitLevel is 60 in the harness: the last level-60 dungeon is picked; Next moves on to Other, then back to the first.
    expect(s.run(`return NS.groupFinder.view.form.dungeonText.value`)).toBe("Stratholme (58-60)");
    s.run(`BUTTONS["Previous"].scripts.OnClick()`);
    expect(s.run(`return NS.groupFinder.view.form.dungeonText.value`)).toBe("Scholomance (58-60)");
    s.run(`local f = NS.groupFinder.view.form; f.levels:SetText("58-60"); f.note:SetText("full clear"); f.checks.HEALER.checked = true`);
    s.run(`BUTTONS["DPS"].scripts.OnClick()`);
    s.run(`BUTTONS["Post this group"].scripts.OnClick()`);
    expect(s.run(`${onlyPost.replace("return id, post", "")} return post.dungeon .. " " .. post.levels .. " " .. table.concat(post.roles, ",") .. " " .. post.role .. " " .. post.note`))
      .toBe("scholo 58-60 HEALER TANK full clear");
    expect(s.run(`return NS.groupFinder.view.mode`)).toBe("list");
    expect(s.run(`return NS.groupFinder.view.myPost.value`)).toBe("Posting Scholomance. Not on Discord yet: it goes there after your next /reload or logout.");
    // PvP on the same form: the battleground's usual size follows the pick until the player types another.
    s.run(`DB.groupPosts = nil; BUTTONS["Post a group"].scripts.OnClick(); local f = NS.groupFinder.view.form; f.levels:SetText(""); f.checks.HEALER.checked = false; BUTTONS["Battleground"].scripts.OnClick()`);
    const shown = `local f = NS.groupFinder.view.form; return f.dungeonText.value .. " " .. f.size.value`;
    expect(s.run(shown)).toBe("Any battleground 10");
    s.run(`BUTTONS["Previous"].scripts.OnClick()`);
    expect(s.run(shown)).toBe("Alterac Valley 40");
    s.run(`NS.groupFinder.view.form.size:SetText("25"); BUTTONS["Previous"].scripts.OnClick()`);
    expect(s.run(shown)).toBe("Arathi Basin 25");
    s.run(`BUTTONS["Post this group"].scripts.OnClick()`);
    expect(s.run(`${onlyPost.replace("return id, post", "")} return post.dungeon .. " " .. post.size .. " " .. post.role .. " " .. #post.roles`)).toBe("ab 25 TANK 0");
    // An open raid (roadmap FR1): the day instead of the levels, the loot instead of the role, and no roles wanted.
    s.run(`FOREVER = true; NS.util = { isForever = function() return true end }; DB.groupPosts = nil; PAGE = CreateFrame(); NS.groupFinder.buildPage(PAGE, UI); BUTTONS["Post a group"].scripts.OnClick(); BUTTONS["Raid"].scripts.OnClick()`);
    expect(s.run(`return NS.groupFinder.view.form.dungeonText.value .. " " .. NS.groupFinder.view.form.roleLabel.value`)).toBe("Barrow Deeps (10) Loot");
    s.run(`BUTTONS["Next"].scripts.OnClick(); BUTTONS["Today"].scripts.OnClick(); BUTTONS["Today"].scripts.OnClick(); BUTTONS["MS > OS +1"].scripts.OnClick(); BUTTONS["MS > OS +1"].scripts.OnClick()`);
    s.run(`NS.groupFinder.view.form.when:SetText("7:00"); BUTTONS["Post this group"].scripts.OnClick()`);
    expect(s.run(`return CHAT[#CHAT] .. tostring(DB.groupPosts)`)).toBe("Morning or evening? Type it like 8pm or 20:00.nil");
    s.run(`NS.groupFinder.view.form.when:SetText("20:00 to 23:00"); BUTTONS["Post this group"].scripts.OnClick()`);
    expect(s.run(`${onlyPost.replace("return id, post", "")} return table.concat({ post.dungeon, post.day, post.when, post.loot, tostring(post.levels), tostring(post.role) }, " ")`))
      .toBe("raid-hyjal 2026-12-25 20:00 to 23:00 SOFT_RES nil nil");
    expect(s.run(`return NS.groupFinder.view.mode .. " " .. NS.groupFinder.postText(NS.groupFinder.posts()[1])`)).toMatch(/^list Posting Hyjal Summit\./);
  });

  it("reads a raid's hours, and says what to type when they can be two things", () => {
    const s = module();
    const hours = (text: string) => s.run(`local read, problem = NS.groupFinder.raidHours("${text}"); return tostring(read) .. "|" .. tostring(problem)`);
    for (const good of ["8pm", "20:00", "8pm to 11pm", "20:00 to 23:00", "7 to 10pm", "20h", "19h30", "12:00", "0:30"]) expect(hours(good)).toBe(`${good}|nil`);
    for (const unclear of ["7", "7:00", "7:30 to 10:30"]) expect(hours(unclear)).toBe("nil|Morning or evening? Type it like 8pm or 20:00.");
    for (const bad of ["", "tonight", "29:00"]) expect(hours(bad)).toBe("nil|Type when it starts, like 8pm or 20:00, or 8pm to 11pm.");
    expect(s.run(`return table.concat({ NS.groupFinder.raidDay(0) }, " ") .. ", " .. table.concat({ NS.groupFinder.raidDay(1) }, " ") .. ", " .. table.concat({ NS.groupFinder.raidDay(9) }, " ")`)).toBe("2026-12-23 Today, 2026-12-24 Tomorrow, 2027-01-01 Fri 1");
  });

  it("says what became of a raid, and that an older bot can't post one", () => {
    const s = module(`DB.groupPosts = { p1 = { dungeon = "raid-barrow", day = "2026-12-26", when = "8pm", roles = {}, at = NOW - 60, name = "Lebowski" } }`);
    const answer = (lua: string) => { s.run(`GuildedGroupPosts = { p1 = ${lua} }`); return s.run(`return NS.groupFinder.postText(NS.groupFinder.posts()[1])`); };
    expect(answer(`{ status = "posted", title = "Barrow Deeps" }`)).toBe("Posted on Discord: Barrow Deeps. You lead it: sign up on the Sign-ups page after the next companion refresh.");
    expect(answer(`{ status = "refused", code = "invalid", message = "Pick a dungeon" }`)).toBe("Not posted: Your guild's bot can't post raids from the game yet: it needs an update.");
    expect(answer(`{ status = "refused", code = "other", message = "Only Raid Leaders post raids here." }`)).toBe("Not posted: Only Raid Leaders post raids here.");
  });
});
