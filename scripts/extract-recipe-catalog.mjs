#!/usr/bin/env node
// Writes data/recipes/catalog.csv: for every recipe in data/recipes/recipes.csv, what the crafting orders browser needs to place
// and show it (12 December 2026): the item's class, subclass and equip slot (Item.db2), its quality, required level and item
// level (ItemSparse.db2). Enchants (negative keys) have no item: their row is all zeros and the category comes from the name.
//
//   node scripts/extract-recipe-catalog.mjs                        latest wowf build
//   node scripts/extract-recipe-catalog.mjs --dir C:\csv --build 1.60.1.71346   tables already downloaded (Item.csv, ItemSparse.csv)
//
// Run it after scripts/extract-recipes.mjs, then `npm run reagents:build` (which writes the categories into Reagents.lua and
// data/recipes/catalog.json).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv, table, latestBuild } from "./extract-recipes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

async function main() {
  const build = opt("build") || (opt("dir") ? "local" : await latestBuild());
  const dir = opt("dir") || join(tmpdir(), `guilded-recipes-${build}`);
  mkdirSync(dir, { recursive: true });
  const [items, sparse] = await Promise.all(["Item", "ItemSparse"].map((t) => table(t, build, dir)));
  const item = new Map(items.map((r) => [r.ID, r]));
  const extra = new Map(sparse.map((r) => [r.ID, r]));
  const recipes = parseCsv(readFileSync(join(root, "data", "recipes", "recipes.csv"), "utf8"));
  const lines = ["key,class,subclass,slot,quality,level,ilvl"];
  let missing = 0;
  for (const r of recipes) {
    const key = Number(r.key);
    if (key < 0) { lines.push(`${key},0,0,0,0,0,0`); continue; }
    const it = item.get(String(key)), sp = extra.get(String(key));
    if (!it) missing++;
    lines.push([key, it?.ClassID ?? 0, it?.SubclassID ?? 0, it?.InventoryType ?? 0, sp?.OverallQualityID ?? 1,
      sp?.RequiredLevel ?? 0, sp?.ItemLevel ?? 0].join(","));
  }
  writeFileSync(join(root, "data", "recipes", "catalog.csv"), lines.join("\n") + "\n");
  console.log(`${recipes.length} recipes, ${missing} without an Item row (build ${build})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
