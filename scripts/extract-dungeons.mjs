#!/usr/bin/env node
// Writes data/dungeons/encounters.csv: every dungeon and raid of the WoW Forever client with its boss encounters, read from the
// game's own tables (Map.db2 and DungeonEncounter.db2, the DB2 exports wago.tools serves for each build, product "wowf").
//
//   node scripts/extract-dungeons.mjs                         latest wowf build
//   node scripts/extract-dungeons.mjs --build 1.60.1.71346    a named build
//   node scripts/extract-dungeons.mjs --dir /tmp/csv          tables already downloaded (Map.csv, DungeonEncounter.csv)
//
// The boss lists the bot scores with (src/services/dungeon-bosses.ts) and the addon's final bosses (addon/Guilded/Compat.lua) are
// written by hand; tests/dungeon-encounters-data.test.ts checks them against this file, so a boss the client knows but a list lacks
// (or a list boss missing the client's id) fails the tests. Loot tables are not in the client (they are server data).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./extract-recipes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const KIND = { 1: "dungeon", 2: "raid" };

async function table(name, build, dir) {
  const file = join(dir, `${name}.csv`);
  if (!existsSync(file)) {
    const res = await fetch(`https://wago.tools/db2/${name}/csv?build=${build}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return parseCsv(readFileSync(file, "utf8"));
}

async function latestBuild() {
  const res = await fetch("https://wago.tools/api/builds");
  if (!res.ok) throw new Error(`builds: HTTP ${res.status}`);
  const builds = (await res.json()).wowf;
  if (!Array.isArray(builds) || !builds.length) throw new Error("no wowf build listed");
  return builds[0].version;
}

const csvField = (value) => (/[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

async function main() {
  const build = opt("build") || (opt("dir") ? "local" : await latestBuild());
  const dir = opt("dir") || join(tmpdir(), `guilded-recipes-${build}`);
  mkdirSync(dir, { recursive: true });
  const [maps, encounters] = await Promise.all(["Map", "DungeonEncounter"].map((t) => table(t, build, dir)));
  const instances = maps.filter((m) => KIND[m.InstanceType]).map((m) => ({ id: Number(m.ID), kind: KIND[m.InstanceType], name: m.MapName_lang }));
  const byMap = new Map(instances.map((m) => [m.id, m]));
  const rows = encounters.filter((e) => byMap.has(Number(e.MapID))).map((e) => ({
    map: Number(e.MapID), id: Number(e.ID), difficulty: Number(e.DifficultyID), order: Number(e.OrderIndex), name: e.Name_lang }))
    .sort((a, b) => a.map - b.map || a.difficulty - b.difficulty || a.order - b.order || a.id - b.id);
  const lines = ["instance,kind,instance_name,encounter,difficulty,order,name"];
  for (const m of instances.sort((a, b) => a.id - b.id)) {
    const own = rows.filter((r) => r.map === m.id);
    if (!own.length) lines.push([m.id, m.kind, csvField(m.name), "", "", "", ""].join(","));
    for (const r of own) lines.push([m.id, m.kind, csvField(m.name), r.id, r.difficulty, r.order, csvField(r.name)].join(","));
  }
  const out = join(root, "data", "dungeons");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "encounters.csv"), lines.join("\n") + "\n");
  writeFileSync(join(out, "SOURCE.txt"),
    `Extracted by scripts/extract-dungeons.mjs from the WoW Forever tables (wago.tools DB2 export, product wowf, build ${build}).\n` +
    `Tables: Map, DungeonEncounter. ${instances.length} instances (${instances.filter((m) => m.kind === "raid").length} raids), ${rows.length} encounters.\n` +
    `Not in the client tables: loot (server data) and the encounters of The Barrow Deeps (3052) and Hyjal Summit (2981), which this build hides.\n`);
  console.log(`${instances.length} instances, ${rows.length} encounters`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
