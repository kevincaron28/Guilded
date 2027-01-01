import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newLuaSession } from "./harness.js";

// /guilded guest (Modules/GuestView.lua). The whole addon with it: core-raid-privacy.test.ts, "a second account on the officer's PC".
describe("the test switch for a second WoW account", () => {
  it("forgets every list the companion writes", () => {
    const sources = ["standings-format.mjs", "standings.mjs", "group-relay.mjs", "device-receipts.mjs", "presentation.mjs"].map((file) => readFileSync(new URL(`../../companion/${file}`, import.meta.url), "utf8")).join("\n");
    const written = new Set([...sources.matchAll(/\b(Guilded[A-Z][A-Za-z]*) ?(?:=|\[)/g)].map((match) => match[1]!).filter((name) => !/DB$/.test(name)));
    const s = newLuaSession();
    s.run("NS = {}; function NS.isOfficer() return false end"); s.load("Modules/GuestView.lua");
    const forgotten = new Set(s.run(`return table.concat(NS.guestView.LISTS, " ")`).split(" ").concat("GuildedStandings"));
    expect([...written].filter((name) => !forgotten.has(name))).toEqual([]);
    expect(written.size).toBeGreaterThan(25);
    s.close();
  });
  it("is refused on an officer, and changes nothing until it is asked for", () => {
    const s = newLuaSession();
    s.run(`NS = { message = function(t) SAID = t end, isOfficer = function() return true end }; 
      GuildedDB = { raids = {} }; GuildedCoreRaids = { { id = "x" } }`);
    s.load("Modules/GuestView.lua");
    s.run(`fire_event("ADDON_LOADED", "Guilded"); fire_event("PLAYER_LOGIN"); NS.commandHandlers.guest({ "on" }); fire_event("PLAYER_LOGOUT")`);
    expect(s.run("return SAID .. tostring(#GuildedCoreRaids) .. tostring(GuildedDB.raids ~= nil)")).toBe("Not on an officer: this is for a second WoW account that plays a guildmate.1true");
    // The app's own folder loads after Guilded and would bring the lists back.
    s.run(`GuildedDB = { guestView = true }; fire_event("ADDON_LOADED", "Guilded"); GuildedCoreRaids = { { id = "x" } }; fire_event("ADDON_LOADED", "GuildedData")`);
    expect(s.run("return tostring(GuildedCoreRaids) .. tostring(GuildedStandings.updatedAt)")).toBe("nilnil");
    s.close();
  });
  it("is refused on an account with something to lose: a raid, loot or points, or a character linked to Discord", () => {
    for (const [saved, linked, allowed] of [
      [`{ raids = { { id = "1" } } }`, "nil", false], [`{ epgp = { ["Ana Bell"] = { ep = 1 } } }`, "nil", false],
      ["{}", `{ ["ana bell"] = { confirmed = true } }`, false], [`{ myCharacters = { ["Main Man"] = { name = "Main Man" } } }`, `{ ["main man"] = { confirmed = false } }`, false],
      [`{ raids = {}, epgp = {}, loot = {} }`, `{ ["main man"] = { confirmed = true } }`, true]
    ] as const) {
      const s = newLuaSession();
      s.run(`NS = { message = function(t) SAID = t end, isOfficer = function() return false end, playerName = function() return "Ana Bell" end }; GuildedDB = ${saved}; GuildedLinked = ${linked}`);
      s.load("Modules/GuestView.lua");
      s.run(`NS.commandHandlers.guest({ "on" }); fire_event("PLAYER_LOGOUT")`);
      expect(s.run("return tostring(GuildedDB.guestView) .. SAID")).toBe(allowed ? "trueType /reload now." : "nilNot on this account: it has Guilded data of its own, and this would erase it.");
      s.close();
    }
  });
});
