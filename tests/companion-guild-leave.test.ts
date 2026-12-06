import { describe, expect, it } from "vitest";
import { deviceUploadBody } from "../companion/device-sync.mjs";
import { parseAddonExportDatabase } from "../companion/lua-export-content.mjs";
import { parseAddonSnapshot } from "../src/integrations/addon.js";

// (9.5.16) A character the addon saw leave the guild (roster entry inGuild = false, addon Core.lua noteGuildLeft) is exported
// without its old rank and marked leftGuild, and an unsigned upload no longer reports it as one of the guild's characters.
type Exported = { character: { name: string; guildRankName?: string; leftGuild?: boolean }; alts?: { name: string; guildRankName?: string; leftGuild?: boolean }[] };

const base = (inGuild: boolean) => ({
  guildKey: "Quebec Gold-Realm",
  character: { name: "Frosted Bud", realm: "Realm", class: "ROGUE", race: "Human", level: 20, gameEdition: "forever", interface: 16001 },
  myCharacters: { "Ann Alt": { name: "Ann Alt", realm: "Realm", class: "MAGE", race: "Human", level: 30, gameEdition: "forever", interface: 16001 } },
  roster: {
    "Frosted Bud": { inGuild, rankName: "Initiate", rankIndex: 4, ...(inGuild ? {} : { leftAt: "2026-12-06T10:00:00Z" }) },
    "Ann Alt": { inGuild: true, rankName: "Member", rankIndex: 3 }
  },
  dungeon: { runs: { r1: { id: "r1", state: "COMPLETED", instanceId: 389, name: "Ragefire Chasm", difficultyId: 1, startedAt: 1_799_990_000, endedAt: 1_799_991_000,
    recorder: "Frosted Bud", encounters: {}, reporters: {}, players: { "Frosted Bud": { class: "ROGUE", role: "DAMAGER", level: 20, deaths: 0, presentSec: 900, inGuild: true } } } } }
});

describe("a character that left the guild", () => {
  it("keeps its rank while in the guild", () => {
    const parsed = parseAddonExportDatabase(base(true), "Realm") as Exported;
    expect(parsed.character).toMatchObject({ name: "Frosted Bud", guildRankName: "Initiate" });
    expect(parsed.character.leftGuild).toBeUndefined();
  });

  it("is exported without the old rank and marked leftGuild; the alt still in the guild keeps its rank", () => {
    const parsed = parseAddonExportDatabase(base(false), "Realm") as Exported;
    expect(parsed.character.leftGuild).toBe(true);
    expect(parsed.character).not.toHaveProperty("guildRankName");
    expect(parsed.alts?.find((row) => row.name === "Ann Alt")).toMatchObject({ guildRankName: "Member" });
  });

  it("is not reported by an unsigned upload, but a run it played before leaving is still sent", () => {
    const parsed = parseAddonExportDatabase(base(false), "Realm");
    const body = deviceUploadBody(parsed) as { characters: { name: string }[]; dungeonRuns?: unknown[] };
    expect(body.characters.map((row) => row.name)).toEqual(["Ann Alt"]);
    expect(body.dungeonRuns).toHaveLength(1);
  });

  it("the bot accepts the export with the extra field (an older bot simply ignores it)", () => {
    const parsed = parseAddonExportDatabase(base(false), "Realm");
    const snapshot = parseAddonSnapshot(parsed);
    expect(snapshot.character?.name).toBe("Frosted Bud");
    expect(snapshot.character?.guildRankName).toBeUndefined();
  });
});
