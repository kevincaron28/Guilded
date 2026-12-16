import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Streamer mode (Modules/StreamerMode.lua, roadmap 16 December 2026): one account-wide switch that keeps gold, the
// Discord name, the guild's enemy list, IDs and problem reports off the screen while a member streams.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function withStreamer(extra = ""): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    MSGS = {}
    SETTINGS = {}
    NS = { getSettings = function() return SETTINGS end, commandHandlers = {}, commandHelp = {},
           isSecret = function() return false end,
           message = function(t) MSGS[#MSGS + 1] = t end }
    ${extra}
  `);
  session.load("Modules/StreamerMode.lua");
  return session;
}

const cmd = (s: LuaSession, line: string) => {
  const args = line.split(" ").filter(Boolean).map((a) => JSON.stringify(a)).join(", ");
  s.run(`NS.commandHandlers["streamer"]({ ${args} })`);
};
const scrub = (s: LuaSession, text: string) => s.run(`return NS.streamer.scrub(${JSON.stringify(text)})`);
const last = (s: LuaSession) => s.run(`return MSGS[#MSGS] or ""`);

describe("streamer mode switch", () => {
  it("is off by default and changes nothing while off", () => {
    const s = withStreamer();
    expect(s.run(`return tostring(NS.streamer.on())`)).toBe("false");
    expect(scrub(s, "Guild bank: 1,234g 5s 6c")).toBe("Guild bank: 1,234g 5s 6c");
    expect(s.run(`return tostring(NS.streamer.hides("gold"))`)).toBe("false");
  });

  it("/guilded streamer turns it on and off, saved in the account settings", () => {
    const s = withStreamer();
    cmd(s, "");
    expect(s.run(`return tostring(SETTINGS.streamerMode)`)).toBe("true");
    expect(last(s)).toContain("Streamer mode is on");
    expect(last(s)).toContain("Gold amounts");
    expect(last(s)).not.toContain("loot standing");   // opt-in part, not listed by default
    cmd(s, "");
    expect(s.run(`return tostring(SETTINGS.streamerMode)`)).toBe("nil");
    expect(last(s)).toContain("Streamer mode is off");
    cmd(s, "on");
    expect(s.run(`return tostring(NS.streamer.on())`)).toBe("true");
    cmd(s, "OFF");
    expect(s.run(`return tostring(NS.streamer.on())`)).toBe("false");
  });

  it("hides every part by default except the loot standing, and each part can be changed", () => {
    const s = withStreamer();
    cmd(s, "on");
    for (const part of ["gold", "discord", "enemies", "ids", "diag"]) expect(s.run(`return tostring(NS.streamer.hides("${part}"))`)).toBe("true");
    expect(s.run(`return tostring(NS.streamer.hides("standing"))`)).toBe("false");
    cmd(s, "hide gold off");
    expect(s.run(`return tostring(NS.streamer.hides("gold"))`)).toBe("false");
    expect(s.run(`return tostring(SETTINGS.streamerHide.gold)`)).toBe("false");
    cmd(s, "hide standing on");
    expect(s.run(`return tostring(NS.streamer.hides("standing"))`)).toBe("true");
    // Back to the default: nothing saved for it.
    cmd(s, "hide gold on");
    expect(s.run(`return tostring(SETTINGS.streamerHide.gold)`)).toBe("nil");
    cmd(s, "hide nonsense on");
    expect(last(s)).toContain("Usage: /guilded streamer hide");
  });

  it("shows a line at the top of the screen while on, unless the member turns it off", () => {
    const s = withStreamer();
    expect(s.run(`return tostring(NS.streamer.refreshBadge())`)).toBe("false");
    cmd(s, "on");
    expect(s.run(`return tostring(NS.streamer.badgeShown)`)).toBe("true");
    cmd(s, "badge off");
    expect(s.run(`return tostring(NS.streamer.badgeShown)`)).toBe("false");
    expect(s.run(`return tostring(SETTINGS.streamerBadge)`)).toBe("false");
    cmd(s, "badge on");
    expect(s.run(`return tostring(NS.streamer.badgeShown)`)).toBe("true");
    cmd(s, "off");
    expect(s.run(`return tostring(NS.streamer.badgeShown)`)).toBe("false");
  });
});

describe("masking written-out text", () => {
  it("masks gold amounts, Discord IDs and character GUIDs", () => {
    const s = withStreamer(`SETTINGS.streamerMode = true`);
    expect(scrub(s, "Guild bank on 2026-12-16: 12 items, 1,234g 5s 6c.")).toBe("Guild bank on 2026-12-16: 12 items, ***.");
    expect(scrub(s, "Tip 25g - for my alt")).toBe("Tip ***g - for my alt");
    expect(scrub(s, "Earned 300 gold today")).toBe("Earned *** gold today");
    expect(scrub(s, "12|TInterface\\MoneyFrame\\UI-GoldIcon:0:0:2:0|t 34|TInterface\\MoneyFrame\\UI-SilverIcon:0:0:2:0|t"))
      .toBe("***|TInterface\\MoneyFrame\\UI-GoldIcon:0:0:2:0|t ***|TInterface\\MoneyFrame\\UI-SilverIcon:0:0:2:0|t");
    expect(scrub(s, "Discord user 123456789012345678 linked")).toBe("Discord user *** linked");
    expect(scrub(s, "player Player-4372-0ABC1234 target")).toBe("player Player-*** target");
  });

  it("leaves colour codes, item links, times and versions alone", () => {
    const s = withStreamer(`SETTINGS.streamerMode = true`);
    const kept = [
      "|cffd4af37[Guilded]|r loaded 10.0.2",
      "|cff1eff00|Hitem:19019:0:0:0:0:0:0:0|h[Thunderfury]|h|r x1",
      "Next try in 5s, 3 of 40 raiders, 2g4 group",
      "Season 2 starts at 23:00",
    ];
    for (const text of kept) expect(scrub(s, text)).toBe(text);
  });

  it("follows the parts: gold shown again when the member keeps gold visible", () => {
    const s = withStreamer(`SETTINGS.streamerMode = true; SETTINGS.streamerHide = { gold = false }`);
    expect(scrub(s, "Bank: 50g")).toBe("Bank: 50g");
    expect(scrub(s, "id 123456789012345678")).toBe("id ***");
  });

  it("draws a copy box's text invisible when it holds a hidden value, and copying still has all of it", () => {
    const s = withStreamer(`SETTINGS.streamerMode = true
      BOX = { color = { 1, 1, 1, 1 }, SetTextColor = function(self, r, g, b, a) self.color = { r, g, b, a } end,
              GetTextColor = function(self) return self.color[1], self.color[2], self.color[3], self.color[4] end }
      HINT = { text = "", shown = false, SetText = function(self, t) self.text = t end, Show = function(self) self.shown = true end, Hide = function(self) self.shown = false end }`);
    expect(s.run(`return tostring(NS.streamer.styleCopyBox(BOX, "Bank\\t1234g", HINT))`)).toBe("true");
    expect(s.run(`return tostring(BOX.color[4])`)).toBe("0");
    expect(s.run(`return HINT.text`)).toContain("Ctrl+C");
    expect(s.run(`return tostring(NS.streamer.styleCopyBox(BOX, "Invite: Ann, Bob", HINT))`)).toBe("false");
    expect(s.run(`return tostring(BOX.color[4])`)).toBe("1");
    expect(s.run(`return tostring(HINT.shown)`)).toBe("false");
  });
});

describe("streamer mode in the other parts of the addon", () => {
  it("shows the Discord name as *** in the linked line", () => {
    const s = withStreamer(String.raw`
      time = function() return 1800000000 end
      NS.playerName = function() return "Ann" end
      NS.getDb = function() return {} end
      GuildedLinked = { ann = { discord = "KevDiscord", confirmed = true } }
      GuildedLinkedMeta = { updatedAt = "2027-01-14T00:00:00Z" }`);
    s.load("Modules/CompanionLink.lua");
    const state = () => s.run(`local st = NS.companionLink.linkedState(); return st and st.name or "nil"`);
    expect(state()).toBe("KevDiscord");
    cmd(s, "on");
    expect(state()).toBe("***");
    expect(s.run(`return tostring(NS.companionLink.linkedState().confirmed)`)).toBe("true");
    cmd(s, "hide discord off");
    expect(state()).toBe("KevDiscord");
  });

  it("keeps the enemy list's names and notes off the screen", () => {
    const s = withStreamer(String.raw`
      CLOCK = 100
      UNITS = { target = "Stabby-Realm" }
      function GetTime() return CLOCK end
      function IsInInstance() return false end
      function UnitExists(u) return UNITS[u] ~= nil end
      function UnitIsPlayer() return true end
      function UnitCanAttack() return true end
      function UnitName(u) return UNITS[u] end
      function InCombatLockdown() return false end
      GuildedEnemies = { updatedAt = "2027-05-02T00:00:00Z", list = { { n = "Stabby", note = "camps the flight path" }, { n = "Quiet" } } }
      NS.util = {}
      NS.moduleActive = function(key) return key == "worldpvp" end
      NS.isGuildMember = function() return false end`);
    s.load("Locale.lua");
    s.load("Modules/EnemyList.lua");
    cmd(s, "on");
    s.run(`MSGS = {}; NS.commandHandlers["enemies"]({})`);
    const listed = s.run(`return table.concat(MSGS, "\\n")`);
    expect(listed).toContain("2 name(s)");
    expect(listed).not.toContain("Stabby");
    expect(listed).not.toContain("camps");
    s.run(`MSGS = {}; fire_event("PLAYER_TARGET_CHANGED")`);
    const nearby = s.run(`return table.concat(MSGS, "\\n")`);
    expect(nearby).toContain("Stabby");          // the player is on screen anyway
    expect(nearby).not.toContain("camps the flight path");
    s.run(`LINES = {}; TIP = { GetUnit = function() return "Stabby", "target" end, AddLine = function(_, t) LINES[#LINES + 1] = t end }
      GameTooltip = TIP; NS.enemyList.decorateUnit(TIP)`);
    expect(s.run(`return LINES[1]`)).toBe("On the guild's enemy list");
  });

  it("hides the guild bank's gold in /guilded gbank", () => {
    const s = withStreamer(String.raw`
      NS.getDb = function() return {} end
      NS.moduleActive = function() return true end
      GuildedBank = { at = 1800000000, items = {}, money = 12345678 }`);
    s.load("Modules/GuildBank.lua");
    s.run(`MSGS = {}; NS.commandHandlers["gbank"]({})`);
    expect(s.run(`return table.concat(MSGS, "\\n")`)).toContain("1234g 56s 78c");
    cmd(s, "on");
    s.run(`MSGS = {}; NS.commandHandlers["gbank"]({})`);
    const hidden = s.run(`return table.concat(MSGS, "\\n")`);
    expect(hidden).toContain("***");
    expect(hidden).not.toContain("1234g");
  });
});

describe("streamer mode with the real Core.lua", () => {
  function loggedIn(): LuaSession {
    session = newLuaSession();
    session.run(`GuildedDB = nil; NS = {}; MOCK_UNITS = { player = { name = "Kev" } }`);
    session.load("Core.lua");
    session.load("Locale.lua");
    session.load("Modules/StreamerMode.lua");
    session.run(`fire_event("PLAYER_LOGIN")`);
    return session;
  }

  it("masks every Guilded chat line and hides the problem report details", () => {
    const s = loggedIn();
    s.run(`CHAT_LOG = {}; NS.message("Bank holds 900g and Player-1-00AA")`);
    expect(s.chat().join("\n")).toContain("900g");
    s.run(`SlashCmdList.GUILDED("streamer on")`);
    expect(s.run(`return tostring(GuildedDB.settings.streamerMode)`)).toBe("true");
    s.run(`CHAT_LOG = {}; NS.message("Bank holds 900g and Player-1-00AA")`);
    const masked = s.chat().join("\n");
    expect(masked).toContain("Bank holds ***g and Player-***");
    s.run(`CHAT_LOG = {}; NS.logDiagnostic("LUA_ERROR", "whisper to Secretfriend failed")`);
    const live = s.chat().join("\n");
    expect(live).toContain("LUA_ERROR");
    expect(live).not.toContain("Secretfriend");
    s.run(`CHAT_LOG = {}; SlashCmdList.GUILDED("diag")`);
    const diag = s.chat().join("\n");
    expect(diag).toContain("Streamer mode hides the details");
    expect(diag).not.toContain("Secretfriend");
    s.run(`SlashCmdList.GUILDED("streamer off"); CHAT_LOG = {}; SlashCmdList.GUILDED("diag")`);
    expect(s.chat().join("\n")).toContain("Secretfriend");
  });
});
