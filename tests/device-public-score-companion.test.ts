import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publicAddonBoard } from "../src/services/public-addon-board.js";
import { publicRules, type PublicPeriod, type ScoreRun } from "../src/services/public-score.js";
import { deviceUploadBody } from "../companion/device-sync.mjs";
import { SCORE_END, SCORE_START, standaloneDungeonsInstalled, writeDeviceReceipts } from "../companion/device-receipts.mjs";
import { tocFiles } from "../scripts/build-dungeons-addon.mjs";
import { newLuaSession } from "./lua/harness.js";

// (9.5.15) The companion half: an unsigned PC with Guilded Dungeons asks for its public score and hands it to the addon in Accepted.lua.

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const now = new Date("2026-10-23T12:00:00Z");
const me = { character: "Tester", realm: "TestRealm", level: 20, minLevel: 20, role: "TANK", className: "WARRIOR", presentSec: 2400 };
const periods: PublicPeriod[] = [{ id: "current", label: "Current", labelFr: "Actuelle", from: new Date("2026-10-20"), to: null, rules: publicRules() }];
const scoreRun: ScoreRun = { runId: "r1", instanceId: 36, routeKey: "36", difficultyId: 0, dungeonName: "The Deadmines", durationSec: 2400, endedAt: now, confirmations: 2,
  evidence: { startedAt: new Date(now.getTime() - 2_400_000), completedBy: "final boss", encounters: [] }, players: [me] };

function layout(addons: string[]) {
  const root = mkdtempSync(join(tmpdir(), "qg-score-"));
  dirs.push(root);
  const game = join(root, "_forever_");
  const saved = join(game, "WTF", "Account", "ACC", "SavedVariables");
  mkdirSync(saved, { recursive: true });
  for (const addon of addons) mkdirSync(join(game, "Interface", "AddOns", addon), { recursive: true });
  const watchFile = join(saved, "GuildedDungeons.lua");
  writeFileSync(watchFile, "GuildedDungeonsDB = {}\n");
  return { config: { watchFile }, accepted: join(game, "Interface", "AddOns", "GuildedDungeons", "Accepted.lua") };
}

/** The shipped Guilded Dungeons with this Accepted.lua, after a login: the score it shows for Tester at level 20. */
function scoreInGame(accepted: string): string {
  const lua = newLuaSession();
  try {
    lua.run('NS={}; GuildedDungeonsDB=nil; function IsInGuild() return false end; function UnitLevel() return 20 end; C_AddOns={IsAddOnLoaded=function() return false end}');
    for (const file of tocFiles()) {
      const source = file === "Accepted.lua" ? accepted : readFileSync(new URL(`../addon/GuildedDungeons/${file}`, import.meta.url), "utf8");
      lua.run(`loadaddon("GuildedDungeons", [=====[${source}]=====], NS)`);
    }
    lua.run("fire_event(\"PLAYER_LOGIN\")");
    return lua.run('return tostring(NS.scores.scoreOf("Tester",20))');
  } finally { lua.close(); }
}

describe("an unsigned PC's public score in Guilded Dungeons", () => {
  it("asks for the score only when told to (Guilded Dungeons installed), never in a parked guild's runs-only upload", () => {
    const full = { wowGuild: "Test Guild-TestRealm", character: { name: "Tester", realm: "TestRealm" } };
    expect(deviceUploadBody(full, { includeScore: true })).toMatchObject({ includeScore: true });
    expect(deviceUploadBody(full)).not.toHaveProperty("includeScore");
    const { config } = layout(["GuildedDungeons"]);
    expect(standaloneDungeonsInstalled(config)).toBe(true);
    expect(standaloneDungeonsInstalled(layout(["GuildedDuels"]).config)).toBe(false);
  });

  it("writes the bot's board into Accepted.lua, the shipped addon shows it, and later writes without a score keep it", async () => {
    const { config, accepted } = layout(["GuildedDungeons"]);
    const board = publicAddonBoard([scoreRun], me, periods, now)!;
    await writeDeviceReceipts(config, { acceptedRunRefs: ["QG-1"], runNotes: {}, publicScore: board }, undefined, now);
    const first = readFileSync(accepted, "utf8");
    expect(first).toContain(SCORE_START);
    expect(first).toContain('GuildedDungeonsPublicScore.character = "Tester"');
    expect(scoreInGame(first)).toBe("200");
    // The heartbeat and the first write after a start carry no answer: the score stays.
    await writeDeviceReceipts(config, null, undefined, new Date(now.getTime() + 60_000));
    await writeDeviceReceipts(config, { acceptedRunRefs: ["QG-2"], runNotes: {} }, undefined, new Date(now.getTime() + 120_000));
    const kept = readFileSync(accepted, "utf8");
    expect(kept.split(SCORE_START)).toHaveLength(2);
    expect(kept.split(SCORE_END)).toHaveLength(2);
    expect(kept).toContain('"QG-2"');
    expect(scoreInGame(kept)).toBe("200");
    // The bot answered none (no realm, nothing public yet): the old board goes.
    await writeDeviceReceipts(config, { acceptedRunRefs: [], runNotes: {}, publicScore: null }, undefined, now);
    const cleared = readFileSync(accepted, "utf8");
    expect(cleared).toContain("GuildedDungeonsPublicScore = nil");
    expect(scoreInGame(cleared)).toBe("nil");
  });
});
