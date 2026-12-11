import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../scripts/extract-recipes.mjs";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { RAID_CATALOG } from "../src/services/raid-progress.js";

// data/dungeons/encounters.csv is the WoW Forever client's own list of dungeons, raids and boss encounters (scripts/extract-dungeons.mjs,
// Map.db2 + DungeonEncounter.db2). The boss lists are written by hand; these checks keep them complete against the client.
// Difficulties 198 and 215 are Season of Discovery raid versions of Blackfathom Deeps, Gnomeregan and the Sunken Temple: not Forever's.
const FOREVER_DIFFICULTIES = new Set(["0", "1", "201"]);
interface Row { instance: string; encounter: string; difficulty: string; name: string }
const rows = parseCsv(readFileSync("data/dungeons/encounters.csv", "utf8")) as unknown as Row[];
const encounters = rows.filter((r) => r.encounter && FOREVER_DIFFICULTIES.has(r.difficulty))
  .map((r) => ({ instance: Number(r.instance), id: Number(r.encounter), name: r.name }));
const norm = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "").replace("geilhast", "gelihast");

describe("data/dungeons/encounters.csv against the boss lists", () => {
  it("knows every instance the bot scores", () => {
    const instances = new Set(rows.map((r) => Number(r.instance)));
    for (const list of ROUTE_BOSSES) expect(instances.has(list.instanceId), list.key).toBe(true);
    for (const id of Object.keys(RAID_CATALOG)) expect(instances.has(Number(id)), id).toBe(true);
  });

  it("every boss the client lists for a scored dungeon is on one of its lists, under the client's id", () => {
    const missing: string[] = [];
    for (const instance of new Set(ROUTE_BOSSES.map((l) => l.instanceId))) {
      const ids = new Set(ROUTE_BOSSES.filter((l) => l.instanceId === instance).flatMap((l) => l.bosses.flatMap((b) => b.ids)));
      for (const e of encounters.filter((x) => x.instance === instance)) if (!ids.has(e.id)) missing.push(`${instance} ${e.id} ${e.name}`);
    }
    expect(missing).toEqual([]);
  });

  it("a list boss with the client's name carries the client's id", () => {
    const wrong: string[] = [];
    for (const list of ROUTE_BOSSES) for (const boss of list.bosses) {
      const names = [boss.name, ...(boss.aliases ?? [])].map(norm);
      for (const e of encounters.filter((x) => x.instance === list.instanceId && names.includes(norm(x.name)))) {
        if (!boss.ids.includes(e.id)) wrong.push(`${list.key} ${boss.name} lacks ${e.id}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("the addon's final-boss ids (Compat.lua) are the final bosses of the lists", () => {
    const lua = readFileSync("addon/Guilded/Compat.lua", "utf8");
    const block = /local finalBossFallbacks = \{([\s\S]*?)\n\}/.exec(lua)?.[1] ?? "";
    const entries = [...block.replace(/--[^\n]*/g, "").matchAll(/\[(\d+)\]\s*=\s*(\{[^}]*\}|\d+)/g)];
    expect(entries.length).toBeGreaterThan(15);
    for (const [, instance, value] of entries) {
      const finals = ROUTE_BOSSES.filter((l) => l.instanceId === Number(instance)).flatMap((l) => l.bosses.filter((b) => b.final).flatMap((b) => b.ids));
      for (const id of (value ?? "").match(/\d+/g) ?? []) expect(finals, `${instance}: ${id}`).toContain(Number(id));
    }
  });
});
