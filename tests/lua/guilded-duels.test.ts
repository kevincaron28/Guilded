import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { check, expectedCopy, SHARED, tocFiles } from "../../scripts/build-duels-addon.mjs";
import { tocFiles as dungeonsTocFiles } from "../../scripts/build-dungeons-addon.mjs";

// Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md): the standalone duel addon, loaded from its own .toc order, with Guilded's
// own duel code (Shared/Duels.lua). Real-client checks (two players dueling, the card, the window) are still owed.
let s: LuaSession;
afterEach(() => s?.close());

const CLOCK = 1_800_000_000;
function load(options: { guilded?: boolean; dungeons?: boolean } = {}) {
  s = newLuaSession();
  const loaded = [options.guilded ? '"Guilded"' : null, options.dungeons ? '"GuildedDungeons"' : null, '"GuildedDuels"'].filter(Boolean).join(", ");
  s.run(`NS = {}; GuildedDB = nil; GuildedDungeonsDB = nil; GuildedDuelsDB = nil; CLOCK = ${CLOCK}
    LOADED = {}; for _, name in ipairs({ ${loaded} }) do LOADED[name] = true end
    C_AddOns = { IsAddOnLoaded = function(name) return LOADED[name] == true end }
    function GetServerTime() return CLOCK end
    DUEL_WINNER_KNOCKOUT = "%1$s has defeated %2$s in a duel"
    DUEL_WINNER_RETREAT = "%2$s has fled from %1$s in a duel"
    ROSTER = { { "Tester-TestRealm", 3, 60, "WARRIOR" }, { "Bob-TestRealm", 4, 58, "MAGE" }, { "Cy-TestRealm", 4, 55, "PRIEST" } }
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) local r = ROSTER[i]; return r[1], "Member", r[2], r[3], r[5], "Zone", "", "", true, 0, r[4] end`);
  if (options.dungeons) {
    s.run(`TEST_ADDON_NAME = "GuildedDungeons"; NS2 = {}`);
    for (const file of dungeonsTocFiles()) s.run(`loadaddon("GuildedDungeons", [=====[${readFileSync(new URL(`../../addon/GuildedDungeons/${file}`, import.meta.url), "utf8")}]=====], NS2)`);
  }
  s.run(`TEST_ADDON_NAME = "GuildedDuels"`);
  for (const file of tocFiles()) {
    const source = readFileSync(new URL(`../../addon/GuildedDuels/${file}`, import.meta.url), "utf8");
    s.run(`loadaddon("GuildedDuels", [=====[${source}]=====], NS)`);
  }
  s.run(`TEST_ADDON_NAME = nil; fire_event("PLAYER_LOGIN")
    SENT_LINES = {}; NS.comm.send = function(prefix, text, channel) SENT_LINES[#SENT_LINES + 1] = prefix .. ">" .. channel .. ">" .. text; return true end`);
}
const say = (text: string) => s.run(`fire_event("CHAT_MSG_SYSTEM", ${JSON.stringify(text)})`);
const count = (path: string) => Number(s.run(`local n = 0; for _ in pairs(${path} or {}) do n = n + 1 end; return tostring(n)`));
const lastChat = () => s.chat().at(-1) ?? "";

describe("Guilded Duels without Guilded", () => {
  it("records a guild duel in its own saved table and tells the guild", () => {
    load();
    say("Tester has defeated Bob in a duel");
    expect(count("GuildedDuelsDB.duels.results")).toBe(1);
    expect(s.run("local _, r = next(GuildedDuelsDB.duels.results); return r.winner .. '>' .. r.loser .. ':' .. r.reason .. ':' .. tostring(r.wlv) .. ':' .. tostring(r.lcl)")).toBe("Tester>Bob:knockout:60:MAGE");
    expect(s.run("return table.concat(SENT_LINES, '\\n')")).toMatch(/^GuildedDuel>GUILD>D\|Tester\|Bob\|\d+\|knockout$/m);
    expect(s.run("return tostring(GuildedDB) .. tostring(GuildedDungeonsDB)")).toBe("nilnil");
    // The same rating as Guilded and the bot: everyone starts at 1000.
    const rows = s.run("local rows = NS.duels.standings(); return rows[1].name .. '=' .. math.floor(rows[1].score + 0.5) .. ',' .. rows[2].name .. '=' .. math.floor(rows[2].score + 0.5)");
    expect(rows).toMatch(/^Tester=10\d\d,Bob=9\d\d$/);
  });

  it("keeps a duel with a player outside the guild for the upload (global ladder), never on the guild ladder", () => {
    load();
    say("Zed has defeated Tester in a duel");
    expect(count("GuildedDuelsDB.duels.results")).toBe(0);
    expect(count("GuildedDuelsDB.duels.external")).toBe(1);
    expect(s.run("local _, r = next(GuildedDuelsDB.duels.external); return r.winner .. '>' .. r.loser .. ':' .. r.side .. ':' .. r.loserClass")).toBe("Zed>Tester:loser:Warrior");
  });

  it("hears a guildmate's duel over the guild channel (Guilded and Guilded Duels share the prefix)", () => {
    load();
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedDuel", "D|Bob|Cy|${CLOCK - 60}|knockout", "GUILD", "Bob-TestRealm")`);
    expect(count("GuildedDuelsDB.duels.results")).toBe(1);
    // A stranger, or a guildmate reporting someone else's duel, is not believed.
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedDuel", "D|Bob|Cy|${CLOCK - 400}|knockout", "GUILD", "Zed-TestRealm")`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedDuel", "D|Bob|Cy|${CLOCK - 800}|knockout", "GUILD", "Tester-TestRealm")`);
    expect(count("GuildedDuelsDB.duels.results")).toBe(1);
  });

  it("saves who the file belongs to, for the companion (guild key, characters of the account)", () => {
    load();
    expect(s.run("return GuildedDuelsDB.guildKey")).toBe("Test Guild-TestRealm");
    expect(s.run("return GuildedDuelsDB.character.name .. ':' .. GuildedDuelsDB.character.class")).toBe("Tester:WARRIOR");
    expect(s.run("return GuildedDuelsDB.myCharacters.Tester.guildKey")).toBe("Test Guild-TestRealm");
    expect(s.run("return tostring(GuildedDuelsDB.addonVersion ~= nil)")).toBe("true");
  });

  it("answers /gduels with its own commands in its lines", () => {
    load();
    say("Tester has defeated Bob in a duel");
    say("Zed has defeated Tester in a duel");
    s.run(`SlashCmdList["GUILDEDDUELS"]("status")`);
    expect(s.chat().join("\n")).toContain("[Guilded Duels] Saved duels: 1 with guildmates, 1 with other players.");
    s.run(`SlashCmdList["GUILDEDDUELS"]("nonsense")`);
    expect(lastChat()).toContain("/gduels (window) | me | top");
    // The shared module says "/guilded duels card ..."; with Guilded Duels alone that command is /gduels.
    s.run(`SlashCmdList["GUILDEDDUELS"]("card")`);
    expect(lastChat()).toContain("/gduels card on | off | test");
    expect(lastChat()).not.toContain("/guilded");
    s.run(`SlashCmdList["GUILDEDDUELS"]("card off")`);
    expect(s.run("return tostring(GuildedDuelsDB.settings.duelCard)")).toBe("false");
    s.run(`SlashCmdList["GUILDEDDUELS"]("me")`);
    // The guild ladder only: the duel with Zed (outside the guild) goes to the global ladder through the companion.
    expect(lastChat()).toMatch(/Duels: 1 wins, 0 losses/);
    s.run(`SlashCmdList["GUILDEDDUELS"]("top")`);
    expect(s.chat().join("\n")).toContain("Guild duel leaderboard:");
  });

  it("opens its window with the duel ladder page", () => {
    load();
    say("Tester has defeated Bob in a duel");
    s.run(`SlashCmdList["GUILDEDDUELS"]("")`);
    expect(s.run("return tostring(NS.openWindow())")).toBe("true");
    expect(s.run("return tostring(NS.duels.refreshPage ~= nil)")).toBe("true");
    expect(s.run("local n = 0; for _, d in ipairs(GuildedDuelsDB.diagnostics or {}) do n = n + 1 end; return tostring(n)")).toBe("0");
    expect(s.run("return tostring(NS.duels.view().total)")).toBe("2");
  });
});

describe("Guilded Duels next to Guilded", () => {
  it("stays quiet and hands /gduels to Guilded", () => {
    load({ guilded: true });
    s.run(`GOT = {}; SlashCmdList.GUILDED = function(text) GOT[#GOT + 1] = text end`);
    say("Tester has defeated Bob in a duel");
    expect(count("(GuildedDuelsDB.duels or {}).results")).toBe(0);
    expect(s.run("return tostring(GuildedDuelsDB.character.name)")).toBe("nil");
    s.run(`SlashCmdList["GUILDEDDUELS"]("")`);
    s.run(`SlashCmdList["GUILDEDDUELS"]("me")`);
    expect(s.run(`return table.concat(GOT, "|")`)).toBe("duels show|duels me");
  });
});

describe("Guilded Duels next to Guilded Dungeons (no Guilded)", () => {
  it("lets Guilded Dungeons carry, and Guilded Dungeons hands over Guilded Duels' outside duels", () => {
    load({ dungeons: true });
    say("Zed has defeated Tester in a duel");
    expect(count("GuildedDuelsDB.duels.external")).toBe(1);
    expect(s.run(`return tostring(NS.moduleActive("carry")) .. tostring(NS2.moduleActive("carry"))`)).toBe("falsetrue");
    const own = s.run(`local out = {}; for _, r in ipairs(NS2.carry.collectOwn(true)) do out[#out + 1] = r.kind .. ':' .. r.data.winner .. '>' .. r.data.loser end; return table.concat(out, ',')`);
    expect(own).toBe("externalDuel:Zed>Tester");
    // Each addon keeps its own saved table.
    expect(s.run("return tostring(GuildedDungeonsDB.duels)")).toBe("nil");
  });
});

describe("full Guilded answers /gduels by itself", () => {
  it("opens the Duels page of the Guilded window (or runs the duel command)", () => {
    s = newLuaSession();
    s.run(`SLASH_GUILDEDDUELS1 = nil; DB = {}; SETTINGS = {}; OPENED = {}
      NS = { getDb = function() return DB end, getSettings = function() return SETTINGS end, util = {}, commandHandlers = {}, commandHelp = {},
        message = function(text) MSGS = (MSGS or "") .. text .. "\\n" end, isSecret = function() return false end,
        isGuildMember = function() return false end, openToolsPage = function(name) OPENED[#OPENED + 1] = name end }`);
    s.load("Locale.lua");
    s.load("Modules/Duels.lua");
    expect(s.run("return SLASH_GUILDEDDUELS1")).toBe("/gduels");
    s.run(`SlashCmdList["GUILDEDDUELS"]("")`);
    expect(s.run("return table.concat(OPENED, ',')")).toBe("Duels");
    s.run(`SlashCmdList["GUILDEDDUELS"]("me")`);
    expect(s.run("return MSGS")).toContain("No duel recorded for you yet.");
  });
});

describe("Guilded Duels ships Guilded's own duel code", () => {
  it("has exact copies of the shared files", () => {
    check();
    for (const entry of SHARED) {
      const from = typeof entry === "string" ? `../../addon/Guilded/${entry}` : `../../${entry.from}`;
      expect(expectedCopy(entry)).toContain(readFileSync(new URL(from, import.meta.url), "utf8").replace(/\r\n/g, "\n").slice(0, 200));
    }
  });
});
