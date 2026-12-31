import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// In-game finding, 31 December 2026: after a /reload with the companion closed, a guildmate's newer board (the 50 best scores,
// without anybody's own page) replaced the companion's copy, and "Your season score" went from 615 to "none yet".
let session: LuaSession | undefined;
afterEach(() => session?.close());

function setup(): LuaSession {
  const s = newLuaSession();
  session = s;
  s.run("NS = {}; GuildedDB = nil");
  for (const file of ["Core.lua", "Compat.lua", "Modules/Scores.lua", "Modules/SeasonDetails.lua", "Modules/SeasonSync.lua", "Modules/DungeonScorePanel.lua"]) s.load(file);
  s.run(`fire_event("PLAYER_LOGIN")
    NS.isGuildMember = function() return true end
    NS.isOfficerName = function() return true end
    NS.util.tooFarAhead = function() return false end
    NS.scores.isMember = function() return true end
    UnitLevel = function() return 60 end
    ME = NS.playerName()
    function companion(points)
      NS.getDb().dungeonBoard = { season = "S2", status = "ACTIVE", updatedAt = "2026-12-31T10:00:00Z", detailsAvailable = true, ratingVersion = 6,
        brackets = { { key = "30-44", min = 30, max = 44, bestCount = 5 }, { key = "60", min = 60, max = 60, bestCount = 8 } }, rows = {},
        profiles = { { name = ME, points = points, bracket = "60", details = {} }, { name = ME, points = 90, bracket = "30-44", details = {} } } }
    end
    function shared(kind, stamp, text)
      local total = math.ceil(#text / 190)
      for p = 1, total do
        fire_event("CHAT_MSG_ADDON", "GuildedSeason", kind .. "|" .. stamp .. "|" .. p .. "|" .. total .. "|" .. string.sub(text, (p - 1) * 190 + 1, p * 190), "GUILD", "Officer")
      end
    end
    function board(stamp, count, season)
      local lines = { "S;" .. (season or "S2") .. ";ACTIVE" }
      for i = 1, count do lines[#lines + 1] = "R;Raider" .. i .. ";" .. (3050 - i) end
      shared("BOARD", stamp, table.concat(lines, "\\n"))
      shared("BRACKETS", stamp, "B;1;30-44;30;44;5\\nB;1;60;60;60;8\\nK;1;1;60")
    end
    function score() return tostring(NS.scores.scoreOf(ME, 60)) end
    function page() return tostring(NS.dungeonScorePanel.model(ME, 1).total) end`);
  return s;
}

describe("your own season score after a guildmate's board", () => {
  it("stays when the shared list of 50 has no room for it, also after a second one", () => {
    const s = setup();
    s.run(`companion(615); board("2026-12-31T12:00:00Z", 50)`);
    expect(s.run("return NS.getDb().dungeonBoard.updatedAt")).toBe("2026-12-31T12:00:00Z");
    expect(s.run("return score()")).toBe("615");
    expect(s.run("return page()")).toBe("615");
    s.run(`board("2026-12-31T13:00:00Z", 50)`);
    expect(s.run("return score()")).toBe("615");
  });

  it("is never put in the guild's list, so nothing of it is passed on", () => {
    const s = setup();
    s.run(`companion(615); board("2026-12-31T12:00:00Z", 50)`);
    expect(s.run("return #NS.getDb().dungeonBoard.rows")).toBe("50");
  });

  it("goes when it really changed: a list with room, a score that belonged in it, another season", () => {
    const s = setup();
    s.run(`companion(615); board("2026-12-31T12:00:00Z", 20)`);
    expect(s.run("return score()")).toBe("nil");
    s.run(`companion(3100); board("2026-12-31T12:00:00Z", 50)`);
    expect(s.run("return score()")).toBe("nil");
    s.run(`companion(615); board("2026-12-31T12:00:00Z", 50, "S3")`);
    expect(s.run("return score()")).toBe("nil");
  });
});
