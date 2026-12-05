import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeStandaloneDatabases, parseSavedFiles, readSavedExport, readSavedIdentity, watchedSavedFiles } from "../companion/addon-files.mjs";
import { deviceUploadBody } from "../companion/device-sync.mjs";
import { duelsMarkerPath, parseDuelChallenge, readDeviceReceipts, writeDeviceReceipts, writeDuelsMarker } from "../companion/device-receipts.mjs";
import { createEngine } from "../companion/engine.mjs";
import { checkInstalledAddon } from "../companion/addon-install.mjs";
import { readCarryReceipts, writeCarryReceipts } from "../companion/carry.mjs";
import { newLuaSession, type LuaSession } from "./lua/harness.js";
import { tocFiles } from "../scripts/build-duels-addon.mjs";

// Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md): a PC with the standalone duel addon and the companion gets its duels to the
// duel ladders. The saved file below is written by the REAL addon (Lua harness), not by hand.
const dirs: string[] = [];
let lua: LuaSession | undefined;
afterEach(() => { lua?.close(); lua = undefined; for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const CLOCK = 1_800_000_000;

const SERIALIZER = String.raw`
function SER(v)
  local t = type(v)
  if t == "table" then
    local keys = {}
    for k in pairs(v) do keys[#keys + 1] = k end
    table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
    local out = {}
    for _, k in ipairs(keys) do out[#out + 1] = "[" .. SER(k) .. "]=" .. SER(v[k]) end
    return "{" .. table.concat(out, ",") .. "}"
  elseif t == "string" then return string.format("%q", v)
  else return tostring(v) end
end`;

/** GuildedDuels.lua as the real addon writes it after Tester won a guild duel against Bob and lost one to Zed (outside the guild). */
function duelsSaved(): string {
  lua = newLuaSession();
  lua.run(`NS = {}; GuildedDB = nil; GuildedDuelsDB = nil; TEST_ADDON_NAME = "GuildedDuels"
    C_AddOns = { IsAddOnLoaded = function(name) return name == "GuildedDuels" end }
    function GetServerTime() return ${CLOCK} end
    DUEL_WINNER_KNOCKOUT = "%1$s has defeated %2$s in a duel"
    ROSTER = { { "Tester-TestRealm", 60, "WARRIOR" }, { "Bob-TestRealm", 58, "MAGE" } }
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) local r = ROSTER[i]; return r[1], "Member", 4, r[2], r[3], "Zone", "", "", true, 0, r[3] end`);
  for (const file of tocFiles()) lua.run(`loadaddon("GuildedDuels", [=====[${readFileSync(new URL(`../addon/GuildedDuels/${file}`, import.meta.url), "utf8")}]=====], NS)`);
  lua.run(`TEST_ADDON_NAME = nil; fire_event("PLAYER_LOGIN"); NS.comm.send = function() return true end
    fire_event("CHAT_MSG_SYSTEM", "Tester has defeated Bob in a duel")
    fire_event("CHAT_MSG_SYSTEM", "Zed has defeated Tester in a duel")`);
  lua.run(SERIALIZER);
  const text = `GuildedDuelsDB = ${lua.run("return SER(GuildedDuelsDB)")}\n`;
  lua.close(); lua = undefined;
  return text;
}

function layout(files: { duels?: string; guilded?: string; dungeons?: string }, addons: string[] = ["GuildedDuels"]) {
  const root = mkdtempSync(join(tmpdir(), "qg-duels-"));
  dirs.push(root);
  const game = join(root, "_forever_");
  const saved = join(game, "WTF", "Account", "ACC", "SavedVariables");
  mkdirSync(saved, { recursive: true });
  for (const addon of addons) {
    const folder = join(game, "Interface", "AddOns", addon);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${addon}.toc`), "## Interface: 16001\n## Version: 9.5.9\n");
  }
  if (files.duels !== undefined) writeFileSync(join(saved, "GuildedDuels.lua"), files.duels);
  if (files.guilded !== undefined) writeFileSync(join(saved, "Guilded.lua"), files.guilded);
  if (files.dungeons !== undefined) writeFileSync(join(saved, "GuildedDungeons.lua"), files.dungeons);
  return { game, saved, addons: join(game, "Interface", "AddOns"), duelsFile: join(saved, "GuildedDuels.lua"), guildedFile: join(saved, "Guilded.lua") };
}

describe("a PC with Guilded Duels alone", () => {
  it("exports the guild duel, the outside duel, the guild key and the character from GuildedDuels.lua", async () => {
    const { duelsFile } = layout({ duels: duelsSaved() });
    const { full, source, noGuildKey } = await readSavedExport(duelsFile, "TestRealm");
    expect(source).toBe("standalone");
    expect(noGuildKey).toBe(false);
    expect(full.wowGuild).toBe("Test Guild-TestRealm");
    expect(full.character).toMatchObject({ name: "Tester", class: "WARRIOR" });
    expect(full.duelResults).toEqual([expect.objectContaining({ winner: "Tester", loser: "Bob", reason: "knockout" })]);
    expect(full.externalDuels).toEqual([expect.objectContaining({ winner: "Zed", loser: "Tester", side: "loser", loserClass: "Warrior" })]);
    expect(full.dungeonRuns ?? []).toEqual([]);
  });

  it("sends the outside duel in the unsigned device upload, and the guild duel to a bot that takes member lanes (9.5.12)", () => {
    const { full } = parseSavedFiles({ duels: duelsSaved(), duelsAt: CLOCK * 1000 }, "TestRealm");
    const body = deviceUploadBody(full);
    expect(body.guild).toEqual({ name: "Test Guild", realm: "TestRealm" });
    expect(body.characters.map((entry: { name: string }) => entry.name)).toEqual(["Tester"]);
    expect(body).toMatchObject({ externalDuels: [expect.objectContaining({ winner: "Zed", loser: "Tester", side: "loser" })] });
    expect(body).not.toHaveProperty("duelResults");
    expect(deviceUploadBody(full, { memberLanes: true })).toMatchObject({ duelResults: [expect.objectContaining({ winner: "Tester", loser: "Bob" })] });
    // A parked guild's runs-only upload never carries duels.
    expect(deviceUploadBody(full, { runsOnly: true })).not.toHaveProperty("externalDuels");
  });

  it("knows who this PC is from GuildedDuels.lua alone", async () => {
    const { duelsFile } = layout({ duels: duelsSaved() });
    const identity = await readSavedIdentity(duelsFile);
    expect(identity.character).toMatchObject({ name: "Tester" });
  });

  it("watches all three saved files", () => {
    expect(watchedSavedFiles("C:/WoW/SavedVariables/GuildedDuels.lua")).toEqual(["C:/WoW/SavedVariables/GuildedDuels.lua", expect.stringMatching(/Guilded\.lua$/), expect.stringMatching(/GuildedDungeons\.lua$/)]);
  });

  it("writes the companion's alive marker into the addon folder, and only when it changed", async () => {
    const { addons } = layout({});
    const first = await writeDuelsMarker(addons, undefined, new Date(CLOCK * 1000));
    expect(first).toMatchObject({ path: duelsMarkerPath(addons), unchanged: false });
    expect(readFileSync(duelsMarkerPath(addons), "utf8")).toMatch(/^GuildedCompanionFeatures = \{ \["group-relay"\] = true, \["carry-records"\] = true, hb = 1, at = \d+/m);
    expect((await writeDuelsMarker(addons, undefined, new Date(CLOCK * 1000 + 60_000)))?.unchanged).toBe(true);
    // No GuildedDuels folder: nothing is written.
    const other = mkdtempSync(join(tmpdir(), "qg-duels-none-")); dirs.push(other);
    expect(await writeDuelsMarker(other)).toBeNull();
    expect(existsSync(join(other, "GuildedDuels"))).toBe(false);
  });

  it("writes carried-record receipts into GuildedDuels/Carry.lua too", async () => {
    const { duelsFile, addons } = layout({ duels: "" }, ["GuildedDuels"]);
    const config = { watchFile: duelsFile };
    const written = await writeCarryReceipts(config, { carriedReceipts: ["carry:externalDuel:1800000000-abc"] });
    expect(written).toContain(join(addons, "GuildedDuels", "Carry.lua"));
    expect([...await readCarryReceipts(config)]).toContain("externalDuel:1800000000-abc");
  });

  it("lists an installed Guilded Duels beside Guilded, so the companion updates it with Guilded", async () => {
    const { guildedFile } = layout({ guilded: "GuildedDB = {}" }, ["Guilded", "GuildedDuels"]);
    const addon = await checkInstalledAddon(guildedFile);
    expect(addon.extras).toEqual([{ name: "GuildedDuels", version: "9.5.9" }]);
  });
});

describe("Guilded Duels beside the other addons", () => {
  it("with Guilded Dungeons: one standalone export with the runs of one and the duels of the other", () => {
    const dungeons = `GuildedDungeonsDB = { guildKey = "Test Guild-TestRealm", character = { name = "Tester", realm = "TestRealm", class = "WARRIOR" },
      myCharacters = { Tester = { name = "Tester", realm = "TestRealm", class = "WARRIOR", guildKey = "Test Guild-TestRealm", capturedAt = 1 }, Oldalt = { name = "Oldalt", realm = "TestRealm", class = "MAGE", guildKey = "Test Guild-TestRealm", capturedAt = 1 } },
      dungeon = { runs = { ["R1"] = { id = "R1", state = "COMPLETED", instanceId = 389, name = "Ragefire Chasm", difficultyId = 1, startedAt = ${CLOCK - 900}, endedAt = ${CLOCK}, completedBy = "final boss", recorder = "Tester",
        players = { Tester = { presentSec = 900, level = 60, inGuild = true } }, encounters = {} } } } }\n`;
    const { full, source } = parseSavedFiles({ standalone: dungeons, standaloneAt: CLOCK * 1000 - 5000, duels: duelsSaved(), duelsAt: CLOCK * 1000 }, "TestRealm");
    expect(source).toBe("standalone");
    expect(full.wowGuild).toBe("Test Guild-TestRealm");
    expect(full.dungeonRuns.map((run: { id: string }) => run.id)).toEqual(["R1"]);
    expect(full.duelResults).toHaveLength(1);
    expect(full.externalDuels).toHaveLength(1);
    expect(full.alts.map((entry: { name: string }) => entry.name).sort()).toEqual(["Oldalt", "Tester"]);
  });

  it("with Guilded: adds the duels Guilded does not have, never twice", () => {
    const guilded = `GuildedDB = { version = 3, guildKey = "Test Guild-TestRealm", character = { name = "Tester", realm = "TestRealm", class = "WARRIOR", level = 60, gameEdition = "forever" },
      myCharacters = { Tester = { name = "Tester", realm = "TestRealm", class = "WARRIOR", level = 60 } },
      duels = { results = { ["Tester|Bob|${CLOCK}"] = { winner = "Tester", loser = "Bob", at = ${CLOCK}, reason = "knockout" } } } }`;
    const { full, source } = parseSavedFiles({ guilded, duels: duelsSaved(), duelsAt: CLOCK * 1000 }, "TestRealm");
    expect(source).toBe("both");
    expect(full.duelResults).toHaveLength(1);
    expect(full.externalDuels).toEqual([expect.objectContaining({ winner: "Zed", loser: "Tester" })]);
  });

  it("takes who logged in last from the newer file", () => {
    const merged = mergeStandaloneDatabases({ guildKey: "Old-R", character: { name: "Old" }, myCharacters: {} }, { character: { name: "New" }, myCharacters: {} }, { dungeonsAt: 1, duelsAt: 2 });
    expect(merged.character.name).toBe("New");
    // The newer file's character had no guild: the older file's guild key does not leak in.
    expect(merged.guildKey).toBeUndefined();
  });
});

// (5 December 2026) The bot holds an unsigned PC's duel without the challenge it handed out with the last upload. The challenge reached
// the addon only through Guilded's Standings.lua, which a PC with Guilded Duels alone never loads: its duels were held for good.
describe("the duel challenge reaches Guilded Duels without Guilded", () => {
  const CHALLENGE = "0123456789abcdef0123456789abcdef";
  const KEY = "k".repeat(43);

  /** The real Guilded Duels with `companionLua` as its Companion.lua: the nonce on the record of a duel with an outsider. */
  function nonceAfterDuel(companionLua: string): string {
    lua = newLuaSession();
    lua.run(`NS = {}; GuildedDB = nil; GuildedDuelsDB = nil; GuildedCompanion = nil; TEST_ADDON_NAME = "GuildedDuels"
      C_AddOns = { IsAddOnLoaded = function(name) return name == "GuildedDuels" end }
      function GetServerTime() return ${CLOCK} end
      DUEL_WINNER_KNOCKOUT = "%1$s has defeated %2$s in a duel"
      ROSTER = { { "Tester-TestRealm", 60, "WARRIOR" } }
      function GetNumGuildMembers() return #ROSTER end
      function GetGuildRosterInfo(i) local r = ROSTER[i]; return r[1], "Member", 4, r[2], r[3], "Zone", "", "", true, 0, r[3] end`);
    for (const file of tocFiles()) {
      const source = file === "Companion.lua" ? companionLua : readFileSync(new URL(`../addon/GuildedDuels/${file}`, import.meta.url), "utf8");
      lua.run(`loadaddon("GuildedDuels", [=====[${source}]=====], NS)`);
    }
    lua.run(`TEST_ADDON_NAME = nil; fire_event("PLAYER_LOGIN"); NS.comm.send = function() return true end
      fire_event("CHAT_MSG_SYSTEM", "Zed has defeated Tester in a duel")`);
    const nonce = lua.run(`local _, r = next(GuildedDuelsDB.duels.external or {}); return tostring(r and r.nonce)`);
    lua.close(); lua = undefined;
    return nonce;
  }

  it("an unsigned upload writes the challenge into GuildedDuels/Companion.lua, and the addon's next duel carries it", async () => {
    const { duelsFile, addons } = layout({ duels: duelsSaved() });
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
      if (!String(url).endsWith("/api/v1/device/uploads")) return Response.json({ error: "unexpected" }, { status: 500 });
      return Response.json({ status: "synced", server: { discordId: "1", name: "Quebec Gold" }, guild: { name: "Test Guild", realm: "TestRealm" }, characters: 1, duelChallenge: CHALLENGE });
    }));
    const engine = createEngine({ watchFile: duelsFile, uploadUrl: "https://bot.test/api/v1/addon-imports", device: true, deviceSecret: KEY }, { onLog: () => undefined });
    try {
      expect(await engine.start()).toBe(true);
      await vi.waitFor(() => expect(existsSync(duelsMarkerPath(addons)) && readFileSync(duelsMarkerPath(addons), "utf8")).toContain(CHALLENGE), { timeout: 10_000 });
    } finally { await engine.stop(); vi.unstubAllGlobals(); }
    const marker = readFileSync(duelsMarkerPath(addons), "utf8");
    expect(marker).toMatch(/^GuildedCompanionFeatures = \{/m);
    expect(marker).toContain(`GuildedCompanion = GuildedCompanion or { mode = "device", duelChallenge = "${CHALLENGE}", duelChallengeAt = `);
    // No Guilded folder was made for it.
    expect(existsSync(join(addons, "Guilded"))).toBe(false);
    expect(nonceAfterDuel(marker)).toBe(CHALLENGE);
  });

  it("keeps the challenge across a restart with no Guilded folder (the first write of a start has no bot answer)", async () => {
    const { duelsFile, addons } = layout({ duels: "" });
    const config = { watchFile: duelsFile };
    await writeDeviceReceipts(config, { duelChallenge: CHALLENGE }, undefined, new Date(CLOCK * 1000));
    expect((await readDeviceReceipts(config)).duelChallenge).toEqual({ nonce: CHALLENGE, at: CLOCK });
    await writeDeviceReceipts(config, null, undefined, new Date(CLOCK * 1000 + 3_600_000));
    expect(readFileSync(duelsMarkerPath(addons), "utf8")).toContain(`duelChallenge = "${CHALLENGE}", duelChallengeAt = ${CLOCK}`);
  });

  it("beside Guilded Dungeons, its Accepted.lua (loaded first) carries the challenge too", async () => {
    const { duelsFile, addons } = layout({ duels: "" }, ["GuildedDungeons", "GuildedDuels"]);
    await writeDeviceReceipts({ watchFile: duelsFile }, { duelChallenge: CHALLENGE, acceptedRunRefs: ["run-1"] }, undefined, new Date(CLOCK * 1000));
    const accepted = readFileSync(join(addons, "GuildedDungeons", "Accepted.lua"), "utf8");
    expect(accepted).toContain(`GuildedCompanion = GuildedCompanion or { mode = "device", updatedAt = "${new Date(CLOCK * 1000).toISOString()}", duelChallenge = "${CHALLENGE}", duelChallengeAt = ${CLOCK} }`);
    expect(parseDuelChallenge(accepted)).toEqual({ nonce: CHALLENGE, at: CLOCK });
    expect(nonceAfterDuel(accepted)).toBe(CHALLENGE);
  });

  it("a signed-in companion's marker carries no device line (the addon only takes a device's challenge)", async () => {
    const { addons } = layout({});
    await writeDuelsMarker(addons, undefined, new Date(CLOCK * 1000), { device: true, duelChallenge: { nonce: CHALLENGE, at: CLOCK } });
    expect(readFileSync(duelsMarkerPath(addons), "utf8")).toContain("GuildedCompanion = GuildedCompanion or");
    expect((await writeDuelsMarker(addons, undefined, new Date(CLOCK * 1000)))?.unchanged).toBe(false);
    expect(readFileSync(duelsMarkerPath(addons), "utf8")).not.toContain("GuildedCompanion =");
    expect(nonceAfterDuel(readFileSync(duelsMarkerPath(addons), "utf8"))).toBe("nil");
  });
});
