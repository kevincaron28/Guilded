import { createHash } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { characterKey } from "../../companion/character-identity.mjs";
import { guildEdition } from "./game-edition.js";
import { displayCharacterName } from "./character-display.js";
import { a1, type SheetsClient } from "./google-sheets.js";
import { guildLockouts, lockoutsOf, lockoutText, RAID_CATALOG, RAID_NAME_HINTS, RAID_SIZES } from "./raid-progress.js";

// Raid sheet sync (owner, 6 December 2026: "Bot writes the sheet"). An officer links a Google Sheet laid out like the
// "Raid Cores" template (tabs Roster & Gear, Attendance & Bench, Loot & Wishlist, Boss Progression, Teams & Config) with
// /core sheet, and every 15 minutes the bot writes what it knows into it. docs/RAID_SHEET_SYNC.md has the setup.
//
// Rules, so the sheet stays the officers' own:
//   * columns are found by their header text, anywhere in a tab's first 15 rows; a missing tab or column is skipped;
//   * rows are matched by their key columns (e.g. Character Name + Raid Core); unknown rows are added below the table;
//   * only the columns listed here are written; Notes, Strategy Notes and every other column are never touched;
//   * a cell holding a formula is never overwritten, and a value the bot does not know (null) leaves the cell as it is
//     (the template's Attendance % and Active Flag columns and the attendance summary are formulas: the sheet computes them);
//   * no row is ever deleted or cleared (a roster row the bot no longer has gets Active Flag 0);
//   * only cells whose value changed are written, so a quiet sync makes no edit in the sheet's history.

/** A value to write. null: leave the cell as it is. ifEmpty: write only into an empty cell (a default an officer may change). */
export type SheetValue = string | number | null | { value: string | number; ifEmpty: true };
export type SheetRow = Record<string, SheetValue>;

export interface TableSpec {
  tab: string;
  /** A header that is in this table only: the table is the run of filled header cells around it. */
  anchor: string;
  keys: string[];
  /** Columns the bot writes (besides the keys of a new row). */
  columns: string[];
  /** Written into existing rows the bot has no data for. */
  stale?: SheetRow;
}

export interface TableData { spec: TableSpec; rows: SheetRow[] }
export interface CellWrite { row: number; col: number; value: string | number }
export interface TablePlan { writes: CellWrite[]; added: number; updated: number; skipped?: string }

const HEADER_ROWS = 15;
export const SYNC_EVERY_MS = 15 * 60_000;

/** The empty template officers copy (File > Make a copy), shared read-only with anyone who has the link. */
export const SHEET_TEMPLATE_ID = "1AFfdBTrmZbgiiNTS6_EQ8z0xsNb8KzjT0y8qWzT2MeE";
export const SHEET_TEMPLATE_COPY_URL = `https://docs.google.com/spreadsheets/d/${SHEET_TEMPLATE_ID}/copy`;

/**
 * The code an officer types into a sheet to prove their server may link it (6 December 2026). Anyone who knows a sheet's
 * address could otherwise point their own server at it and have the bot write their guild into someone else's sheet: the
 * bot can edit every sheet shared with it. The code is fixed per server and sheet, so typing it in proves edit access.
 */
export function sheetLinkCode(guildId: string, spreadsheetId: string): string {
  return `GUILDED-${createHash("sha256").update(`sheet-link|${guildId}|${spreadsheetId}`).digest("hex").slice(0, 8).toUpperCase()}`;
}

/** True when the code is in any cell of the first 40 rows of any tab. */
export async function sheetHasCode(client: SheetsClient, spreadsheetId: string, code: string): Promise<boolean> {
  const { tabs } = await client.tabs(spreadsheetId);
  const grids = await client.read(spreadsheetId, tabs.map((tab) => a1(tab, "A1:Z40")));
  return grids.some((grid) => grid.some((row) => row.some((cell) => String(cell ?? "").toUpperCase().includes(code))));
}

export const TABLES = {
  roster: { tab: "Roster & Gear", anchor: "Character Name", keys: ["Character Name", "Raid Core"],
    columns: ["Roster Status", "Class", "Spec", "Role", "Armor Type", "Equipped iLvl", "Enchants & Gems", "Consumables Ready", "Attunement / Vault", "Attendance %", "Active Flag", "Lockout"],
    stale: { "Active Flag": 0 } },
  attendance: { tab: "Attendance & Bench", anchor: "Raid Date", keys: ["Raid Date", "Raid Core", "Character Name"], columns: ["Role", "Attendance Status", "Notes"] },
  loot: { tab: "Loot & Wishlist", anchor: "Item Name", keys: ["Date", "Item Name", "Character Name"], columns: ["Raid Core", "Boss", "Priority/Status"] },
  bosses: { tab: "Boss Progression", anchor: "Boss Name", keys: ["Raid Core", "Raid Instance", "Boss Name"], columns: ["Status", "Kills", "First Kill Date", "Best Pull %"] },
  teams: { tab: "Teams & Config", anchor: "Core Name", keys: ["Core Name"], columns: ["Target Size", "Raid Days", "Status"] }
} satisfies Record<string, TableSpec>;

const header = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const isFormula = (value: unknown) => typeof value === "string" && value.startsWith("=");
const round = (value: number) => String(Math.round(value * 10_000) / 10_000);

/** How a cell compares: "77.8%" = 0.778, "628.5" = 628.5, "12/1/2026" = "2026-12-01", text ignores case. */
export function comparable(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return round(value);
  const text = String(value).trim().replace(/^'/, "");
  const percent = /^(-?\d+(?:\.\d+)?)\s*%$/.exec(text);
  if (percent?.[1]) return round(Number(percent[1]) / 100);
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return round(Number(text));
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (us?.[1] && us[2] && us[3]) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso?.[1]) return iso[1];
  return text.toLowerCase();
}

/** Text a player typed must never become a formula when the sheet reads it as typed. */
function safe(value: string | number): string | number {
  return typeof value === "string" && /^[=+\-@]/.test(value) && Number.isNaN(Number(value)) ? `'${value}` : value;
}

function locate(grid: unknown[][], spec: TableSpec): { headerRow: number; columns: Map<string, number>; from: number; to: number } | null {
  const anchor = header(spec.anchor);
  for (let row = 0; row < Math.min(grid.length, HEADER_ROWS); row += 1) {
    const cells = grid[row] ?? [];
    const at = cells.findIndex((cell) => header(cell) === anchor);
    if (at < 0) continue;
    let from = at;
    let to = at;
    while (from > 0 && header(cells[from - 1]) !== "") from -= 1;
    while (to + 1 < cells.length && header(cells[to + 1]) !== "") to += 1;
    const columns = new Map<string, number>();
    for (let col = from; col <= to; col += 1) if (!columns.has(header(cells[col]))) columns.set(header(cells[col]), col);
    return { headerRow: row, columns, from, to };
  }
  return null;
}

/** The cells to write for one table, from what the sheet holds now (`grid`, from A1) and what the bot knows (`rows`). */
export function planTable(grid: unknown[][], data: TableData): TablePlan {
  const { spec } = data;
  const found = locate(grid, spec);
  if (!found) return { writes: [], added: 0, updated: 0, skipped: `${spec.tab}: no "${spec.anchor}" header` };
  const missingKeys = spec.keys.filter((key) => !found.columns.has(header(key)));
  if (missingKeys.length) return { writes: [], added: 0, updated: 0, skipped: `${spec.tab}: no "${missingKeys.join('", "')}" column` };
  const keyCols = spec.keys.map((key) => found.columns.get(header(key))!);
  const cell = (row: number, col: number) => grid[row]?.[col];

  const existing = new Map<string, number>();
  let last = found.headerRow;
  for (let row = found.headerRow + 1; row < grid.length; row += 1) {
    let used = false;
    // A row of formulas only (the template fills its formula columns down to row 100) is still an empty row.
    for (let col = found.from; col <= found.to; col += 1) if (!isFormula(cell(row, col)) && comparable(cell(row, col)) !== "") used = true;
    if (!used) continue;
    last = row;
    const key = keyCols.map((col) => comparable(cell(row, col))).join("\u0001");
    if (!keyCols.some((col) => comparable(cell(row, col)) === "")) existing.set(key, existing.get(key) ?? row);
  }

  const writes: CellWrite[] = [];
  const write = (row: number, name: string, value: SheetValue | undefined): boolean => {
    const col = found.columns.get(header(name));
    if (col === undefined || value === null || value === undefined) return false;
    // A new row lands on a row that may already hold the template's formulas: those stay too.
    const current = cell(row, col);
    if (isFormula(current)) return false;
    const target = typeof value === "object" ? value.value : value;
    if (typeof value === "object" && comparable(current) !== "") return false;
    if (comparable(current) === comparable(target)) return false;
    writes.push({ row, col, value: safe(target) });
    return true;
  };

  const seen = new Set<string>();
  let added = 0;
  let updated = 0;
  for (const data_ of data.rows) {
    const keyValues = spec.keys.map((key) => data_[key]);
    if (keyValues.some((value) => value === null || value === undefined || typeof value === "object" || comparable(value) === "")) continue;
    const key = keyValues.map(comparable).join("\u0001");
    if (seen.has(key)) continue;
    seen.add(key);
    const at = existing.get(key);
    if (at === undefined) {
      last += 1;
      for (const name of [...spec.keys, ...spec.columns]) write(last, name, data_[name]);
      added += 1;
    } else {
      let changed = false;
      for (const name of spec.columns) changed = write(at, name, data_[name]) || changed;
      if (changed) updated += 1;
    }
  }
  if (spec.stale) {
    for (const [key, row] of existing) {
      if (seen.has(key)) continue;
      let changed = false;
      for (const [name, value] of Object.entries(spec.stale)) changed = write(row, name, value) || changed;
      if (changed) updated += 1;
    }
  }
  return { writes, added, updated };
}

/** A1 name of a column (0 = A). */
export function columnName(col: number): string {
  let name = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

// ---- What the bot knows -----------------------------------------------------------------------------------------

const ARMOR: Record<string, string> = {
  warrior: "Plate", paladin: "Plate", hunter: "Mail", shaman: "Mail", rogue: "Leather", druid: "Leather", priest: "Cloth", mage: "Cloth", warlock: "Cloth"
};
const RANGED_CLASSES = new Set(["mage", "warlock", "hunter", "priest"]);
const MELEE_CLASSES = new Set(["warrior", "rogue", "paladin"]);

/** The sheet's role: Tank, Healer, Melee DPS or Ranged DPS (null when a hybrid's spec is unknown). */
export function sheetRole(role: string | null | undefined, className: string, spec: string | null | undefined): string | null {
  if (role === "TANK") return "Tank";
  if (role === "HEALER") return "Healer";
  const cls = className.toLowerCase();
  const sp = (spec ?? "").toLowerCase();
  if (RANGED_CLASSES.has(cls)) return "Ranged DPS";
  if (MELEE_CLASSES.has(cls)) return "Melee DPS";
  if (/balance|elemental/.test(sp)) return "Ranged DPS";
  if (/feral|enhancement/.test(sp)) return "Melee DPS";
  return null;
}

const percent = (part: number, whole: number) => `${(Math.round((part / whole) * 1000) / 10).toFixed(1)}%`;
/** The guild's calendar day of a moment (a raid at 20:00 in Toronto is 01:00 UTC the next day). */
export function dayIn(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

type Db = Pick<PrismaClient, "raidCore" | "raid" | "inspectedCharacterSnapshot" | "characterAttunement" | "lootAward" | "wishlistEntry" | "raidKill" | "raidBossKnown" | "guildSettings" | "raidPull" | "raidLockout">;

const ATTENDED = new Set(["PRESENT", "LATE", "BENCHED"]);
const STATUS: Record<string, string> = { PRESENT: "Present", LATE: "Late", ABSENT: "Absent", BENCHED: "Benched" };
const WISH: Record<number, string> = { 1: "BiS Wishlist", 2: "Major Upgrade", 3: "Minor Upgrade" };
const DAY = 86_400_000;

/** Every table's rows for one guild, from the bot's own records. */
export async function loadSheetTables(db: Db, guildId: string, now: Date): Promise<TableData[]> {
  const settings = await db.guildSettings.findUnique({ where: { guildId }, select: { timezone: true } });
  const zone = settings?.timezone ?? "America/Toronto";
  const forever = await guildEdition(db, guildId) === "forever";
  const cores = await db.raidCore.findMany({
    where: { guildId },
    include: { members: { include: { character: true, member: { include: { characters: true } } } } },
    orderBy: { name: "asc" }
  });
  type Spot = { core: (typeof cores)[number]; spot: (typeof cores)[number]["members"][number]; character: (typeof cores)[number]["members"][number]["character"] };
  const spots: Spot[] = cores.filter((core) => !core.archivedAt).flatMap((core) => core.members.map((spot) => ({
    core, spot, character: spot.character ?? spot.member.characters.find((c) => c.isMain) ?? spot.member.characters[0] ?? null
  })));
  const characterIds = [...new Set(spots.map((s) => s.character?.id).filter((id): id is string => Boolean(id)))];
  const coreIds = cores.map((core) => core.id);

  const [raids, snapshots, attunements, loot, wishes, kills, approved, pulls, lockouts] = await Promise.all([
    db.raid.findMany({
      where: { guildId, isTest: false, coreId: { in: coreIds }, status: { not: "CANCELLED" }, scheduledAt: { gte: new Date(now.getTime() - 120 * DAY), lte: now } },
      include: { attendance: true, signups: true },
      orderBy: { scheduledAt: "asc" }
    }),
    db.inspectedCharacterSnapshot.findMany({
      where: { characterId: { in: characterIds }, inspectedAt: { gte: new Date(now.getTime() - 14 * DAY) } },
      include: { findings: true }, orderBy: { inspectedAt: "desc" }
    }),
    db.characterAttunement.findMany({ where: { characterId: { in: characterIds } } }),
    db.lootAward.findMany({
      where: { guildId, awardedAt: { gte: new Date(now.getTime() - 180 * DAY) } },
      include: { member: { include: { characters: true } } }, orderBy: { awardedAt: "asc" }
    }),
    db.wishlistEntry.findMany({ where: { characterId: { in: characterIds } }, orderBy: { createdAt: "asc" } }),
    db.raidKill.findMany({ where: { guildId, valid: true }, orderBy: { killedAt: "asc" } }),
    db.raidBossKnown.findMany(),
    db.raidPull.findMany({ where: { guildId } }),
    guildLockouts(db, guildId, now)
  ]);

  const name = (character: { name: string; displayName?: string | null; realm?: string | null } | null | undefined) => character ? displayCharacterName(character) : null;
  const latest = new Map<string, (typeof snapshots)[number]>();
  for (const snapshot of snapshots) if (!latest.has(snapshot.characterId)) latest.set(snapshot.characterId, snapshot);
  const attuned = new Map<string, boolean[]>();
  for (const row of attunements) attuned.set(row.characterId, [...(attuned.get(row.characterId) ?? []), row.completed]);

  // Attendance per core member: raids of their core since they joined it that have attendance recorded.
  const raidsByCore = new Map<string, typeof raids>();
  for (const raid of raids) if (raid.coreId && raid.attendance.length) raidsByCore.set(raid.coreId, [...(raidsByCore.get(raid.coreId) ?? []), raid]);
  const attendanceOf = (spot: Spot) => {
    const counted = (raidsByCore.get(spot.core.id) ?? []).filter((raid) => raid.scheduledAt.getTime() >= spot.spot.addedAt.getTime() - DAY);
    const mine = counted.map((raid) => raid.attendance.find((row) => row.memberId === spot.spot.memberId)?.status);
    return { total: counted.length, attended: mine.filter((status) => status && ATTENDED.has(status)).length, benched: mine.filter((status) => status === "BENCHED").length };
  };

  const roster: SheetRow[] = [];
  for (const s of spots) {
    if (!s.character) continue;
    const snapshot = latest.get(s.character.id);
    const codes = new Set(snapshot?.findings.map((finding) => finding.code) ?? []);
    const needs = [codes.has("NO_FLASK") ? "Flask" : "", codes.has("NO_FOOD") ? "Food" : ""].filter(Boolean);
    const attune = attuned.get(s.character.id);
    const stats = attendanceOf(s);
    const role = s.spot.role ?? s.character.raidRole;
    roster.push({
      "Character Name": name(s.character), "Raid Core": s.core.name,
      "Roster Status": s.spot.trial ? "Trial" : s.spot.bench ? "Bench" : "Core Raider",
      Class: s.character.className, Spec: s.character.spec ?? null,
      Role: sheetRole(role, s.character.className, s.character.spec),
      "Armor Type": ARMOR[s.character.className.toLowerCase()] ?? null,
      "Equipped iLvl": snapshot?.itemLevel != null ? snapshot.itemLevel.toFixed(1) : null,
      "Enchants & Gems": snapshot ? (codes.has("MISSING_ENCHANTS") ? "Missing" : "Complete") : null,
      "Consumables Ready": snapshot ? (needs.length ? `Needs ${needs.join("/")}` : "Ready") : null,
      "Attunement / Vault": attune ? (attune.every(Boolean) ? "Complete" : "In Progress") : null,
      "Attendance %": stats.total ? percent(stats.attended, stats.total) : null,
      "Active Flag": s.spot.bench ? 0 : 1,
      // This raid week's lockouts the character's addon reported ("Onyxia's Lair 1/1"), "Not saved", or unknown (no report).
      Lockout: (() => { const rows = lockoutsOf(lockouts, s.character.name); return rows ? (rows.length ? lockoutText(rows) : "Not saved") : null; })()
    });
  }

  // One row per attendance record: the character they brought to that core, else their sign-up, else their main.
  const coreName = new Map(cores.map((core) => [core.id, core.name]));
  const spotOf = new Map(spots.map((s) => [`${s.core.id}|${s.spot.memberId}`, s]));
  const attendance: SheetRow[] = [];
  for (const raid of raids) {
    for (const row of raid.attendance) {
      const spot = spotOf.get(`${raid.coreId}|${row.memberId}`);
      const signup = raid.signups.find((entry) => entry.memberId === row.memberId && entry.status !== "CANCELLED");
      const characterName = name(spot?.character) ?? signup?.characterName ?? null;
      if (!characterName) continue;
      const className = spot?.character?.className ?? "";
      attendance.push({
        "Raid Date": dayIn(raid.scheduledAt, zone), "Raid Core": coreName.get(raid.coreId ?? "") ?? null, "Character Name": characterName,
        Role: sheetRole(signup?.role ?? spot?.spot.role ?? null, className, signup?.spec ?? spot?.character?.spec),
        "Attendance Status": STATUS[row.status] ?? row.status, Notes: row.notes?.trim() || null
      });
    }
  }

  // Loot: awards (with the raid's core when the award names a raid), then wishlists of core characters.
  const raidCore = new Map(raids.map((raid) => [raid.id, coreName.get(raid.coreId ?? "") ?? null]));
  const lootRows: SheetRow[] = loot.map((award) => {
    const main = award.member.characters.find((c) => c.isMain) ?? award.member.characters[0];
    return {
      Date: dayIn(award.awardedAt, zone), "Item Name": award.itemName, "Character Name": name(main) ?? award.member.displayName,
      "Raid Core": award.raidId ? raidCore.get(award.raidId) ?? null : null, Boss: award.bossName ?? null, "Priority/Status": "Awarded"
    };
  });
  const coreOfCharacter = new Map(spots.filter((s) => s.character).map((s) => [s.character!.id, s.core.name]));
  const characterById = new Map(spots.filter((s) => s.character).map((s) => [s.character!.id, s.character!]));
  for (const wish of wishes) {
    lootRows.push({
      Date: dayIn(wish.createdAt, zone), "Item Name": wish.itemName, "Character Name": name(characterById.get(wish.characterId)),
      "Raid Core": coreOfCharacter.get(wish.characterId) ?? null, "Priority/Status": WISH[wish.priority] ?? null
    });
  }

  // Boss progression: each core's raid (from its size), every boss the bot knows there, kills given to the core whose
  // characters made up most of the kill's guild members (or the only core running that raid).
  const instanceOfSize = new Map(Object.entries(RAID_SIZES).map(([id, size]) => [size, Number(id)]));
  const raidName = (id: number) => RAID_CATALOG[id]?.name.en ?? RAID_NAME_HINTS[id]?.name ?? kills.find((k) => k.instanceId === id)?.instanceName ?? null;
  const bossesOf = (id: number): string[] => {
    const names = Object.values(RAID_CATALOG[id]?.bosses ?? {}).map((boss) => boss.en);
    if (!RAID_CATALOG[id]) {
      names.push(...Object.values(RAID_NAME_HINTS[id]?.bosses ?? {}));
      for (const boss of approved) if (boss.instanceId === id && !names.includes(boss.bossName)) names.push(boss.bossName);
    }
    return names;
  };
  const activeCores = cores.filter((core) => !core.archivedAt);
  const coreInstance = new Map(activeCores.map((core) => [core.id, forever && core.raidSize ? instanceOfSize.get(core.raidSize) ?? null : null]));
  const coreKeys = new Map(activeCores.map((core) => [core.id, new Set(spots.filter((s) => s.core.id === core.id && s.character)
    // A kill's members carry no realm in some versions, so a "Name-Realm" character counts under its plain name too.
    .flatMap((s) => { const own = String(characterKey(s.character!.name, "", "forever")); return forever || !own.includes("-") ? [own] : [own, own.split("-")[0]!]; }))]));
  const tally = new Map<string, { kills: number; first: Date }>();
  // Another WoW version's raids are not listed by the bot: its table has the bosses each core killed, under the names the game gives.
  const killedIn = new Map<string, { core: string; instanceId: number; boss: string }>();
  for (const kill of kills) {
    const candidates = activeCores.filter((core) => !forever || coreInstance.get(core.id) === kill.instanceId);
    let best: { id: string; score: number } | null = null;
    for (const core of candidates) {
      const score = kill.members.filter((member) => coreKeys.get(core.id)?.has(member)).length;
      if (!best || score > best.score) best = { id: core.id, score };
    }
    const owner = best && (best.score > 0 || candidates.length === 1) ? best.id : null;
    if (!owner) continue;
    if (!forever) killedIn.set(`${owner}|${kill.instanceId}|${kill.bossName.toLowerCase()}`, { core: owner, instanceId: kill.instanceId, boss: kill.bossName });
    const key = `${owner}|${kill.bossName.toLowerCase()}`;
    const entry = tally.get(key);
    tally.set(key, { kills: (entry?.kills ?? 0) + 1, first: entry && entry.first < kill.killedAt ? entry.first : kill.killedAt });
  }
  const pulled = (instanceId: number, boss: string) => pulls.find((pull) => pull.instanceId === instanceId && pull.bossName.toLowerCase() === boss.toLowerCase() && pull.wipes > 0);
  const bossRows: SheetRow[] = [];
  for (const core of activeCores) {
    const instance = coreInstance.get(core.id);
    if (!instance) continue;
    for (const boss of bossesOf(instance)) {
      const done = tally.get(`${core.id}|${boss.toLowerCase()}`);
      bossRows.push({
        "Raid Core": core.name, "Raid Instance": raidName(instance), "Boss Name": boss,
        Status: done ? "Killed" : pulled(instance, boss) ? "In Progress" : { value: "Not Started", ifEmpty: true }, Kills: done?.kills ?? 0, "First Kill Date": done ? dayIn(done.first, zone) : null,
        // The lowest boss health a wipe reached (0 once killed), from the addon's pulls.
        "Best Pull %": done ? 0 : pulled(instance, boss)?.bestPct ?? null
      });
    }
  }

  for (const core of activeCores) for (const row of killedIn.values()) {
    if (row.core !== core.id) continue;
    const done = tally.get(`${core.id}|${row.boss.toLowerCase()}`)!;
    bossRows.push({ "Raid Core": core.name, "Raid Instance": raidName(row.instanceId), "Boss Name": row.boss, Status: "Killed", Kills: done.kills, "First Kill Date": dayIn(done.first, zone), "Best Pull %": 0 });
  }

  const teams: SheetRow[] = cores.map((core) => ({
    "Core Name": core.name, "Target Size": core.raidSize ?? null, "Raid Days": core.weeklySchedule ?? core.schedule ?? null,
    Status: core.archivedAt ? "Archived" : { value: "Active", ifEmpty: true }
  }));

  return [
    { spec: TABLES.roster, rows: roster },
    { spec: TABLES.attendance, rows: attendance },
    { spec: TABLES.loot, rows: lootRows },
    { spec: TABLES.bosses, rows: bossRows },
    { spec: TABLES.teams, rows: teams }
  ];
}

export interface SheetSyncResult { title: string; added: number; updated: number; cells: number; skipped: string[] }

/** Writes one guild's tables into its linked sheet. Throws Google's reason when the sheet cannot be read or written. */
export async function writeSheet(client: SheetsClient, spreadsheetId: string, tables: TableData[]): Promise<SheetSyncResult> {
  const meta = await client.tabs(spreadsheetId);
  const titles = new Map(meta.tabs.map((title) => [title.trim().toLowerCase(), title]));
  const skipped: string[] = [];
  const present = tables.filter((table) => {
    if (titles.has(table.spec.tab.toLowerCase())) return true;
    if (!skipped.includes(`${table.spec.tab}: no such tab`)) skipped.push(`${table.spec.tab}: no such tab`);
    return false;
  });
  const tabNames = [...new Set(present.map((table) => titles.get(table.spec.tab.toLowerCase())!))];
  const grids = new Map<string, unknown[][]>();
  const read = await client.read(spreadsheetId, tabNames.map((tab) => a1(tab, "A1:Z3000")));
  tabNames.forEach((tab, index) => grids.set(tab, read[index] ?? []));

  const data: { range: string; values: unknown[][] }[] = [];
  let added = 0;
  let updated = 0;
  for (const table of present) {
    const tab = titles.get(table.spec.tab.toLowerCase())!;
    const plan = planTable(grids.get(tab) ?? [], table);
    if (plan.skipped) skipped.push(plan.skipped);
    added += plan.added;
    updated += plan.updated;
    for (const cell of plan.writes) data.push({ range: a1(tab, `${columnName(cell.col)}${cell.row + 1}`), values: [[cell.value]] });
  }
  await client.write(spreadsheetId, data);
  return { title: meta.title, added, updated, cells: data.length, skipped };
}

type LinkDb = Db & Pick<PrismaClient, "sheetLink">;

/** Syncs one guild's linked sheet and records the outcome on the link. */
export async function syncGuildSheet(db: LinkDb, client: SheetsClient, guildId: string, now = new Date()): Promise<SheetSyncResult | null> {
  const link = await db.sheetLink.findUnique({ where: { guildId } });
  if (!link) return null;
  try {
    const result = await writeSheet(client, link.spreadsheetId, await loadSheetTables(db, guildId, now));
    await db.sheetLink.update({ where: { guildId }, data: { syncedAt: now, error: null, title: result.title || link.title,
      lastResult: `${result.added} added, ${result.updated} updated${result.skipped.length ? `; skipped ${result.skipped.join("; ")}` : ""}`.slice(0, 500) } });
    return result;
  } catch (error) {
    await db.sheetLink.update({ where: { guildId }, data: { error: (error instanceof Error ? error.message : String(error)).slice(0, 500), errorAt: now } });
    throw error;
  }
}

/** The 15-minute job: every linked sheet, one after another. A failing sheet keeps its error and does not stop the others. */
export async function syncAllSheets(db: LinkDb, client: SheetsClient, now = new Date(), onError: (error: unknown) => void = () => {}): Promise<number> {
  const links = await db.sheetLink.findMany({ select: { guildId: true } });
  let done = 0;
  for (const link of links) {
    try {
      if (await syncGuildSheet(db, client, link.guildId, now)) done += 1;
    } catch (error) {
      onError(error);
    }
  }
  return done;
}
