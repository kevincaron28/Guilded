#!/usr/bin/env node
// Test kit for GoldCandle's "new on the auction house" list on Kevin's PC (GL7 in ROADMAP.md). README.md beside this file has
// the steps. Every command names the files it touches; nothing else on the PC changes, and nothing is sent anywhere.
//
//   node kit.mjs check    --wow <game folder> --account <WTF account folder>
//   node kit.mjs backup   ... --backup <new folder>      WoW closed
//   node kit.mjs install  ... --backup <that folder>     WoW closed; refuses without a verified backup
//   node kit.mjs data     ... --backup <that folder>     real new items for the list ([--demo]: made-up first prices)
//   node kit.mjs undo-data ... --backup <that folder>    the companion's own price file back
//   node kit.mjs restore  ... --backup <that folder>     WoW closed; addon folders and price file back ([--saved]: saved data too)
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The addon code of GoldCandle 0.9.0 beta and the companion code it was tried with (line endings aside). */
const EXPECTED = { GoldCandle: "90c36a1ca5b09265", GuildedMarket: "b1d21617131af1ea", companion: "1b5c3707b3b44c97" };
const CODE = "GoldCandle 0.9.0 beta with the mail click fix";
const ADDONS = ["GoldCandle", "GuildedMarket"];
const DATA = "GoldCandleData";
const SAVED = ["GoldCandle.lua", "GoldCandle.lua.bak", "GuildedMarket.lua", "GuildedMarket.lua.bak"];
const NEW_DAYS = 3, NEW_MAX = 50; // Trends.lua ns.NEW_DAYS, ns.NEW_MAX

const [command, ...rest] = process.argv.slice(2);
const option = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const flag = (name) => rest.includes(`--${name}`);
const stop = (message) => { console.error(`STOP: ${message}`); process.exit(1); };
const say = (message) => console.log(message);

const wow = option("wow") && resolve(option("wow")), account = option("account");
if (!command || !wow || !account) stop("say what to do: check, backup, install, data, undo-data or restore, with --wow and --account.");
const addons = join(wow, "Interface", "AddOns"), accountFolder = join(wow, "WTF", "Account", account), saved = join(accountFolder, "SavedVariables");
for (const folder of [addons, saved]) if (!existsSync(folder)) stop(`not found: ${folder}`);
const pricesFile = join(addons, DATA, "Prices.lua");

function filesOf(folder) {
  const out = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) out.push(...filesOf(path));
    else if (entry.isFile()) out.push(path);
  }
  return out.sort();
}
/** One hash for a folder's names and contents. `text`: Windows line endings count as plain ones (a git checkout adds them). */
function hashOf(folder, { text = false, only = () => true } = {}) {
  const lines = [];
  for (const path of filesOf(folder)) {
    const name = relative(folder, path).replace(/\\/g, "/");
    if (!only(name)) continue;
    let body = readFileSync(path);
    if (text && !/\.(tga|ogg|blp)$/i.test(name)) body = Buffer.from(body.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
    lines.push(`${name} ${createHash("sha256").update(body).digest("hex")}`);
  }
  return createHash("sha256").update(lines.sort().join("\n")).digest("hex").slice(0, 16);
}
const fileHash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

function needWowClosed() {
  if (process.platform !== "win32") return;
  const running = execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8" }).split(/\r?\n/).filter((line) => /^"wow[^"]*\.exe"/i.test(line));
  if (running.length) stop("WoW is running. Close it the normal way first (Exit Game), then run this again.");
}
function needRepo({ companion = false } = {}) {
  for (const name of ADDONS) if (hashOf(join(repo, "addon", name), { text: true }) !== EXPECTED[name]) stop(`addon/${name} in ${repo} is not the code of ${CODE}.`);
  if (companion && hashOf(join(repo, "companion"), { text: true, only: (name) => /^[^/]+\.mjs$/.test(name) }) !== EXPECTED.companion) stop(`companion/ in ${repo} is not the code of ${CODE}.`);
}
function backupFolder() {
  const folder = option("backup");
  if (!folder) stop("--backup <folder> is missing.");
  return resolve(folder);
}
function needBackup() {
  const folder = backupFolder(), list = join(folder, "backup.json");
  if (!existsSync(list)) stop(`no backup in ${folder}. Run backup first.`);
  const made = JSON.parse(readFileSync(list, "utf8"));
  if (made.wow !== wow || made.account !== account) stop("that backup is from another game folder or account.");
  for (const [name, hash] of Object.entries(made.files)) if (!existsSync(join(folder, name)) || fileHash(join(folder, name)) !== hash) stop(`the backup is damaged: ${name}`);
  return { folder, made };
}
/** Replaces one addon folder. Only ever GoldCandle or GuildedMarket inside AddOns. */
function replaceAddon(name, from) {
  if (!ADDONS.includes(name)) stop(`refusing to touch ${name}`);
  const target = join(addons, name);
  if (basename(target) !== name || dirname(target) !== addons) stop(`refusing to touch ${target}`);
  rmSync(target, { recursive: true, force: true });
  if (from) { cpSync(from, target, { recursive: true }); if (hashOf(from) !== hashOf(target)) stop(`${name} did not copy completely.`); }
}
const interfaceOf = (toc) => existsSync(toc) ? /^## Interface:\s*(.+?)\s*$/m.exec(readFileSync(toc, "utf8"))?.[1] : null;

/** What the list should show for a price file: per faction { prices, sent, shown, top }. The same rules as ns.newItems. */
export function expectedList(text, now) {
  const out = {};
  for (const faction of ["Alliance", "Horde"]) {
    const t = Number(new RegExp(`houses\\.${faction} = \\{ house = \\d+, t = (\\d+)`).exec(text)?.[1] ?? 0);
    if (!t) continue;
    const prices = new Map();
    for (const block of text.split("\n;(function(t)\n").slice(1)) {
      if (!block.includes(`end)(GoldCandleMarketData.houses.${faction}.items)`)) continue;
      for (const m of block.split("\nend)(")[0].matchAll(/^t\[(\d+)\]=\{([\d,]+)\}$/gm)) prices.set(Number(m[1]), m[2].split(",").map(Number));
    }
    const table = new RegExp(`houses\\.${faction}\\.new = \\{\\n([\\s\\S]*?)\\n?\\}\\n`).exec(text)?.[1];
    const rows = [...(table ?? "").matchAll(/^\[(\d+)\]=\{(\d+),(\d+)\},$/gm)].map((m) => ({ id: Number(m[1]), at: Number(m[2]) * 3600, first: Number(m[3]) }));
    const listed = rows.map((r) => { const p = prices.get(r.id) ?? []; const sold = p[4] > 0 ? p[4] : 0; return { ...r, now: p[0], qty: p[2], worth: sold * (p[1] || p[0]) }; })
      .filter((r) => r.now > 0 && r.qty > 0 && now - r.at <= NEW_DAYS * 86400 && now - t <= 86400)
      .sort((a, b) => b.worth - a.worth || b.at - a.at || a.id - b.id);
    out[faction] = { ageMin: Math.round((now - t) / 60), prices: prices.size, sent: table === undefined ? null : rows.length, match: listed.length, shown: Math.min(listed.length, NEW_MAX), top: listed.slice(0, 10) };
  }
  return out;
}
const gold = (copper) => `${Math.floor(copper / 10000)}g ${Math.floor(copper / 100) % 100}s ${copper % 100}c`;
function describe(text) {
  for (const [faction, e] of Object.entries(expectedList(text, Date.now() / 1000))) {
    say(`${faction}: ${e.prices} prices, ${e.ageMin} min old. New items in the file: ${e.sent === null ? "none sent (a companion from before 10.4.0 wrote it)" : e.sent}. In the last ${NEW_DAYS} days and listed: ${e.match}, so the Buy tab should say ${e.match > e.shown ? `${e.shown} / ${e.match}` : e.match}.`);
    for (const r of e.top) say(`   item ${r.id}: x${r.qty}, now ${gold(r.now)}, first ${gold(r.first)}, ${Math.round((Date.now() / 1000 - r.at) / 3600)} h ago`);
  }
}
const market = (text) => /region = "([a-z]*)", ruleset = "([a-z]*)"/.exec(text)?.slice(1).join(" ");

/** The price file as the merged companion writes it, made in a scratch folder: the real companion code, no sign-in, nothing uploaded. */
async function freshPrices() {
  const { syncGoldCandlePrices } = await import(pathToFileURL(join(repo, "companion", "goldcandle-prices.mjs")).href);
  const root = mkdtempSync(join(tmpdir(), "goldcandle-test-"));
  try {
    const scratch = join(root, basename(wow)), account2 = join(scratch, "WTF", "Account", account), saved2 = join(account2, "SavedVariables");
    mkdirSync(saved2, { recursive: true });
    mkdirSync(join(scratch, "Interface", "AddOns", "GoldCandle"), { recursive: true });
    cpSync(join(repo, "addon", "GoldCandle", "GoldCandle.toc"), join(scratch, "Interface", "AddOns", "GoldCandle", "GoldCandle.toc"));
    // What the companion reads to know your auction house: GoldCandle's saved data, the realm folders' names, Config.wtf.
    if (existsSync(join(saved, "GoldCandle.lua"))) cpSync(join(saved, "GoldCandle.lua"), join(saved2, "GoldCandle.lua"));
    for (const entry of readdirSync(accountFolder, { withFileTypes: true })) if (entry.isDirectory() && entry.name.toLowerCase() !== "savedvariables") mkdirSync(join(account2, entry.name));
    if (existsSync(join(wow, "WTF", "Config.wtf"))) cpSync(join(wow, "WTF", "Config.wtf"), join(scratch, "WTF", "Config.wtf"));
    const result = await syncGoldCandlePrices({ watchFile: join(saved2, "Guilded.lua"), ...(option("url") ? { goldCandleDataUrl: option("url") } : {}) }, undefined, {});
    if (result.status !== "written") stop(`the prices did not download: ${result.error ?? result.status}`);
    return readFileSync(result.path, "utf8");
  } finally { rmSync(root, { recursive: true, force: true }); }
}
/** Made-up first sightings for the eight items that sell most, when the real file can't be used. */
function demo(text) {
  const hour = Math.floor(Date.now() / 3600_000);
  let out = `-- TEST DATA: the "new" items below are made up by the GoldCandle test kit. Undo with: node kit.mjs undo-data\n${text}`;
  for (const faction of ["Alliance", "Horde"]) {
    const block = text.split("\n;(function(t)\n").slice(1).filter((b) => b.includes(`end)(GoldCandleMarketData.houses.${faction}.items)`)).join("\n");
    const rows = [...block.matchAll(/^t\[(\d+)\]=\{([\d,]+)\}$/gm)].map((m) => [Number(m[1]), ...m[2].split(",").map(Number)]).filter((r) => r[1] > 0 && r[3] > 0);
    rows.sort((a, b) => (b[5] ?? 0) * b[2] - (a[5] ?? 0) * a[2]);
    if (rows.length) out += `GoldCandleMarketData.houses.${faction}.new = {\n${rows.slice(0, 8).map((r, i) => `[${r[0]}]={${hour - 4 - i * 8},${Math.max(1, Math.round(r[1] * (i % 2 ? 0.8 : 1.25)))}},`).join("\n")}\n}\n`;
  }
  return out;
}

const commands = {
  check() {
    needRepo();
    say(`Code: ${CODE}, checked. Game folder: ${wow}`);
    for (const name of [...ADDONS, DATA]) say(`${name}: ${existsSync(join(addons, name)) ? `there (Interface ${interfaceOf(join(addons, name, `${name}.toc`))})` : "not installed"}`);
    for (const name of SAVED) if (existsSync(join(saved, name))) say(`${name}: ${statSync(join(saved, name)).size} bytes`);
    if (existsSync(pricesFile)) describe(readFileSync(pricesFile, "utf8")); else say("No price file yet: the companion hasn't written one.");
  },
  backup() {
    needWowClosed();
    const folder = backupFolder();
    if (existsSync(folder) && readdirSync(folder).length) stop(`${folder} is not empty. Use a new folder.`);
    if (!existsSync(join(addons, "GoldCandle"))) stop("GoldCandle is not installed here.");
    const files = {};
    mkdirSync(folder, { recursive: true });
    for (const name of [...ADDONS, DATA]) if (existsSync(join(addons, name))) cpSync(join(addons, name), join(folder, "AddOns", name), { recursive: true });
    mkdirSync(join(folder, "SavedVariables"), { recursive: true });
    for (const name of SAVED) if (existsSync(join(saved, name))) cpSync(join(saved, name), join(folder, "SavedVariables", name));
    for (const path of filesOf(folder)) files[relative(folder, path).replace(/\\/g, "/")] = fileHash(path);
    for (const name of Object.keys(files)) {
      const from = name.startsWith("AddOns/") ? join(addons, name.slice(7)) : join(saved, name.slice(15));
      if (fileHash(from) !== files[name]) { rmSync(join(folder, name)); stop(`${name} changed while it was copied (is WoW or the companion writing?). Use a new folder and try again.`); }
    }
    writeFileSync(join(folder, "backup.json"), JSON.stringify({ made: new Date().toISOString(), wow, account, files }, null, 1));
    say(`Backed up and verified: ${Object.keys(files).length} files in ${folder}`);
  },
  install() {
    needWowClosed(); needRepo(); needBackup();
    for (const name of ADDONS) { replaceAddon(name, join(repo, "addon", name)); say(`${name}: test build installed (Interface ${interfaceOf(join(addons, name, `${name}.toc`))})`); }
  },
  async data() {
    needRepo({ companion: true }); const { folder } = needBackup();
    if (!existsSync(join(folder, "AddOns", DATA, "Prices.lua"))) stop("the backup has no price file: open the Guilded companion once, wait for its prices, and make a new backup.");
    let text = await freshPrices();
    const mine = market(readFileSync(join(folder, "AddOns", DATA, "Prices.lua"), "utf8"));
    if (mine && mine !== market(text)) stop(`these prices are for ${market(text)}, but the companion's were for ${mine}. Nothing was written.`);
    if (flag("demo")) text = demo(text);
    describe(text);
    if (!/\.new = \{/.test(text)) stop("the prices came without new items. Nothing was written. Note it, then use --demo for the look.");
    writeFileSync(pricesFile, text);
    say(`${flag("demo") ? "TEST DATA with made-up first prices" : "Real data"} written to ${pricesFile}. Type /reload in WoW now.`);
  },
  "undo-data"() {
    const { folder } = needBackup(), from = join(folder, "AddOns", DATA, "Prices.lua");
    if (!existsSync(from)) stop("the backup has no price file.");
    cpSync(from, pricesFile); say("The companion's own price file is back. Type /reload if WoW is open.");
  },
  restore() {
    needWowClosed(); const { folder } = needBackup();
    for (const name of ADDONS) { const from = join(folder, "AddOns", name); replaceAddon(name, existsSync(from) ? from : null); say(`${name}: ${existsSync(from) ? "back as it was" : "removed (it wasn't there before)"}`); }
    if (existsSync(join(folder, "AddOns", DATA, "Prices.lua"))) { cpSync(join(folder, "AddOns", DATA, "Prices.lua"), pricesFile); say("Price file: back as it was"); }
    if (!flag("saved")) { say("Saved data: left as the game wrote it. --saved puts the copies back, only when something in it broke."); return; }
    for (const name of SAVED) if (existsSync(join(folder, "SavedVariables", name))) { cpSync(join(folder, "SavedVariables", name), join(saved, name)); say(`${name}: back as it was`); }
  },
};
if (!Object.hasOwn(commands, command)) stop(`unknown command ${command}`);
await commands[command]();
