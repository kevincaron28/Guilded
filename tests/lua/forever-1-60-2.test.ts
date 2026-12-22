import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// WoW Forever 1.60.2 (on the PTR since 16 December 2026) reports interface 16002. Guilded must still know it is
// on Forever, or every Forever-only path (full-name keys, synced realms, guild invite fallbacks) switches off.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });

function client(api: number) {
  s = newLuaSession();
  s.run(`GuildedDB = nil; NS = {}; MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "test", "1", "Dec 1 2026", ${api} end
    function GetRealmName() return "RealmB" end
    function GetGuildInfo() return "Alpha", "Officer", 1, "RealmA" end`);
  s.load("Core.lua"); s.load("Compat.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("GUILD_ROSTER_UPDATE")`);
  return s;
}

describe("WoW Forever 1.60.2 (interface 16002)", () => {
  it.each([16001, 16002, 16100])("treats interface %i as WoW Forever", (api) => {
    const lua = client(api);
    expect(lua.run("return tostring(NS.util.isForever())")).toBe("true");
    expect(lua.run("return NS.util.gameEdition()")).toBe("forever");
    // Forever-only behaviour still runs: a character on another segment files under the guild's home realm.
    expect(lua.run("return GuildedDB.guildKey")).toBe("Alpha-RealmA");
  });

  it.each([[11509, "classic-era"], [20506, "classic-tbc"], [50504, "classic-mists"], [120107, "unknown"]])("does not treat interface %i as WoW Forever", (api, edition) => {
    const lua = client(api);
    expect(lua.run("return tostring(NS.util.isForever())")).toBe("false");
    expect(lua.run("return NS.util.gameEdition()")).toBe(edition);
  });
});
