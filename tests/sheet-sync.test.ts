import { generateKeyPairSync, createVerify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createSheetsClient, signedAssertion, spreadsheetIdFrom, type Fetch, type SheetsClient } from "../src/services/google-sheets.js";
import { columnName, comparable, dayIn, loadSheetTables, planTable, sheetHasCode, sheetLinkCode, sheetRole, TABLES, writeSheet, type TableData } from "../src/services/sheet-sync.js";

const ROSTER_HEADER = ["Character Name", "Raid Core", "Roster Status", "Class", "Spec", "Role", "Armor Type", "Tier Token", "Equipped iLvl",
  "Enchants & Gems", "Consumables Ready", "Attunement / Vault", "Attendance %", "Notes", "Active Flag"];

describe("planTable", () => {
  const grid: unknown[][] = [
    ROSTER_HEADER,
    ["Kaelthas", "10-Man Core", "Core Raider", "Paladin", "Protection", "Tank", "Plate", "Lawbringer (T1)", 628.5, "Complete", "Ready", "Complete", 1, "Raid Leader", 1],
    ["Borin", "10-Man Core", "Bench", "Hunter", "Beast Mastery", "Ranged DPS", "Mail", "", 618.5, "Complete", "Ready", "Complete", 0, "Backup ranged", 1],
    ["Formula", "10-Man Core", "Core Raider", "Mage", "", "", "", "", "=AVERAGE(1,2)", "", "", "", "", "", 1]
  ];
  const table = (rows: TableData["rows"]): TableData => ({ spec: TABLES.roster, rows });

  it("writes only changed bot columns, adds new rows below, and marks rows it no longer has inactive", () => {
    const plan = planTable(grid, table([
      { "Character Name": "kaelthas", "Raid Core": "10-Man Core", "Roster Status": "Core Raider", "Equipped iLvl": "630.0", "Attendance %": "100.0%", Notes: "ignored", "Active Flag": 1 },
      { "Character Name": "Formula", "Raid Core": "10-Man Core", "Equipped iLvl": "600.0" },
      { "Character Name": "Newbie", "Raid Core": "10-Man Core", Class: "Druid", "Active Flag": 1 }
    ]));
    // Kaelthas: only the item level changed (100.0% = 1, "Core Raider" matches, Notes is never a bot column).
    expect(plan.writes).toContainEqual({ row: 1, col: 8, value: "630.0" });
    expect(plan.writes.filter((w) => w.row === 1)).toHaveLength(1);
    // The formula cell is left alone.
    expect(plan.writes.filter((w) => w.row === 3)).toHaveLength(0);
    // Newbie goes under the last used row, with its keys.
    expect(plan.writes.filter((w) => w.row === 4)).toEqual([
      { row: 4, col: 0, value: "Newbie" }, { row: 4, col: 1, value: "10-Man Core" }, { row: 4, col: 3, value: "Druid" }, { row: 4, col: 14, value: 1 }
    ]);
    // Borin is not in the bot's roster: Active Flag 0, nothing else.
    expect(plan.writes.filter((w) => w.row === 2)).toEqual([{ row: 2, col: 14, value: 0 }]);
    expect(plan).toMatchObject({ added: 1, updated: 2 });
  });

  it("leaves a cell alone for null, and writes an ifEmpty default only into an empty cell", () => {
    const plan = planTable(grid, table([
      { "Character Name": "Kaelthas", "Raid Core": "10-Man Core", "Equipped iLvl": null, Spec: { value: "Holy", ifEmpty: true } },
      { "Character Name": "Formula", "Raid Core": "10-Man Core", Spec: { value: "Arcane", ifEmpty: true } }
    ]));
    expect(plan.writes.filter((w) => w.row === 1)).toEqual([]);
    expect(plan.writes).toContainEqual({ row: 3, col: 4, value: "Arcane" });
  });

  it("never lets player text become a formula", () => {
    const plan = planTable([ROSTER_HEADER], table([{ "Character Name": "=HYPERLINK(\"x\")", "Raid Core": "C" }]));
    expect(plan.writes[0]?.value).toBe("'=HYPERLINK(\"x\")");
  });

  it("treats a row of formulas only as empty, so new rows land right under the data", () => {
    const sheet = [ROSTER_HEADER, ["Kaelthas", "10-Man Core", ...Array(10).fill(""), "=IF(A2=\"\",\"\",1)", "", "=IF(A2=\"\",\"\",1)"],
      ["", "", ...Array(10).fill(""), "=IF(A3=\"\",\"\",1)", "", "=IF(A3=\"\",\"\",1)"]];
    const plan = planTable(sheet, table([{ "Character Name": "Vexia", "Raid Core": "10-Man Core", "Attendance %": "50.0%", "Active Flag": 1 }]));
    // Row 3 (index 2) is used; its formula cells are kept.
    expect(plan.writes).toEqual([{ row: 2, col: 0, value: "Vexia" }, { row: 2, col: 1, value: "10-Man Core" }]);
  });

  it("finds two tables side by side on one tab, and skips a table whose key column is missing", () => {
    const sheet = [
      ["Raid Date", "Raid Core", "Character Name", "Role", "Attendance Status", "Lockout", "Notes", "", "Character Name", "Raid Core", "Attendance %", "Bench Count"],
      ["2026-12-01", "10-Man Core", "Borin", "Ranged DPS", "Benched", "Unsaved", "Ready on Discord", "", "Borin", "10-Man Core", "=1", 1]
    ];
    const log = planTable(sheet, { spec: TABLES.attendance, rows: [
      { "Raid Date": "2026-12-01", "Raid Core": "10-Man Core", "Character Name": "Borin", "Attendance Status": "Present", Notes: null },
      { "Raid Date": "2026-12-08", "Raid Core": "10-Man Core", "Character Name": "Borin", "Attendance Status": "Late" }
    ] });
    expect(log.writes).toContainEqual({ row: 1, col: 4, value: "Present" });
    expect(log.writes).toContainEqual({ row: 2, col: 0, value: "2026-12-08" });
    expect(log.writes.every((w) => w.col <= 6)).toBe(true);
    expect(planTable([["Character Name", "Notes"]], { spec: TABLES.roster, rows: [] }).skipped).toMatch(/Raid Core/);
    expect(planTable([], { spec: TABLES.roster, rows: [] }).skipped).toMatch(/no "Character Name" header/);
  });
});

describe("sheet values", () => {
  it("compares the way the sheet shows values", () => {
    expect(comparable("77.8%")).toBe(comparable(0.778));
    expect(comparable("628.5")).toBe(comparable(628.5));
    expect(comparable("12/1/2026")).toBe("2026-12-01");
    expect(comparable("Killed")).toBe(comparable("killed"));
    expect(columnName(0)).toBe("A");
    expect(columnName(25)).toBe("Z");
    expect(columnName(26)).toBe("AA");
  });

  it("works out the sheet's role and the guild's day", () => {
    expect(sheetRole("TANK", "Druid", null)).toBe("Tank");
    expect(sheetRole("DPS", "Rogue", null)).toBe("Melee DPS");
    expect(sheetRole("DPS", "Priest", "Shadow")).toBe("Ranged DPS");
    expect(sheetRole("DPS", "Druid", "Balance")).toBe("Ranged DPS");
    expect(sheetRole("DPS", "Shaman", null)).toBeNull();
    expect(dayIn(new Date("2026-12-10T01:00:00Z"), "America/Toronto")).toBe("2026-12-09");
  });
});

describe("Google client", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = { client_email: "guilded@example.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

  it("signs a valid service account assertion", () => {
    const jwt = signedAssertion(account, new Date("2026-12-06T12:00:00Z"));
    const [header, claims, signature] = jwt.split(".");
    const verify = createVerify("RSA-SHA256");
    verify.update(`${header}.${claims}`);
    expect(verify.verify(publicKey, Buffer.from(signature!, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toMatchObject({
      iss: account.client_email, scope: "https://www.googleapis.com/auth/spreadsheets", exp: Date.parse("2026-12-06T12:00:00Z") / 1000 + 3600
    });
  });

  it("reads a sheet id from a link", () => {
    expect(spreadsheetIdFrom("https://docs.google.com/spreadsheets/d/1YshmxAQcqeY37SrWgzRW1bKlRZECi5ChFjgRz46crh8/edit?gid=1003#gid=1003"))
      .toBe("1YshmxAQcqeY37SrWgzRW1bKlRZECi5ChFjgRz46crh8");
    expect(spreadsheetIdFrom("not a sheet")).toBeNull();
  });

  it("reuses its token and explains a refused sheet", async () => {
    const calls: string[] = [];
    const fetcher: Fetch = async (url) => {
      calls.push(url);
      if (url.includes("oauth2")) return { ok: true, status: 200, json: async () => ({ access_token: "t", expires_in: 3600 }), text: async () => "" };
      return { ok: false, status: 403, json: async () => ({}), text: async () => JSON.stringify({ error: { message: "The caller does not have permission" } }) };
    };
    const client = createSheetsClient(account, fetcher, () => new Date("2026-12-06T12:00:00Z"));
    await expect(client.tabs("abc")).rejects.toThrow(/share the sheet/);
    await expect(client.read("abc", ["'Roster & Gear'!A1:Z3000"])).rejects.toThrow(/share the sheet/);
    expect(calls.filter((url) => url.includes("oauth2"))).toHaveLength(1);
  });
});

describe("writeSheet", () => {
  it("reads every present tab once, writes the planned cells, and names a missing tab", async () => {
    const writes: { range: string; values: unknown[][] }[][] = [];
    const client: SheetsClient = {
      email: "bot@example.com",
      tabs: async () => ({ title: "Raid Cores", tabs: ["Roster & Gear", "Dashboard"] }),
      read: async (_, ranges) => ranges.map(() => [ROSTER_HEADER]),
      write: async (_, data) => { writes.push(data); },
      spreadsheet: async () => ({})
    };
    const result = await writeSheet(client, "id", [
      { spec: TABLES.roster, rows: [{ "Character Name": "Vexia", "Raid Core": "10-Man Core" }] },
      { spec: TABLES.loot, rows: [] }
    ]);
    expect(result).toMatchObject({ title: "Raid Cores", added: 1, cells: 2, skipped: ["Loot & Wishlist: no such tab"] });
    expect(writes[0]).toEqual([{ range: "'Roster & Gear'!A2", values: [["Vexia"]] }, { range: "'Roster & Gear'!B2", values: [["10-Man Core"]] }]);
  });
});

describe("loadSheetTables", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const character = (id: string, name: string, className: string, spec: string | null = null) =>
    ({ id, name, displayName: null, realm: "Forever", className, spec, raidRole: null, isMain: true });
  const kael = character("c1", "Kaelthas", "Paladin", "Protection");
  const vex = character("c2", "Vexia", "Mage", "Arcane");
  const raid = (id: string, day: string, rows: [string, string][]) => ({
    id, coreId: "core10", scheduledAt: new Date(`${day}T01:00:00Z`), status: "COMPLETED",
    attendance: rows.map(([memberId, status]) => ({ memberId, status, notes: null })), signups: []
  });
  const db = {
    guildSettings: { findUnique: async () => ({ timezone: "America/Toronto" }) },
    raidCore: { findMany: async () => [{
      id: "core10", name: "10-Man Core", raidSize: 10, weeklySchedule: "mardi 20h", schedule: null, archivedAt: null,
      members: [
        { memberId: "m1", role: "TANK", bench: false, trial: false, addedAt: new Date("2026-12-01"), character: kael, member: { characters: [kael] } },
        { memberId: "m2", role: "DPS", bench: true, trial: false, addedAt: new Date("2026-12-01"), character: null, member: { characters: [vex] } }
      ]
    }] },
    raid: { findMany: async () => [raid("r1", "2026-12-10", [["m1", "PRESENT"], ["m2", "BENCHED"]]), raid("r2", "2026-12-17", [["m1", "LATE"], ["m2", "ABSENT"]])] },
    inspectedCharacterSnapshot: { findMany: async () => [{ characterId: "c1", itemLevel: 61.25, findings: [{ code: "MISSING_ENCHANTS" }, { code: "NO_FOOD" }] }] },
    characterAttunement: { findMany: async () => [{ characterId: "c1", completed: true }] },
    lootAward: { findMany: async () => [{ awardedAt: new Date("2026-12-10T02:00:00Z"), itemName: "Chillhowl's Fang", raidId: "r1", bossName: "Chillhowl", member: { displayName: "kev", characters: [vex] } }] },
    wishlistEntry: { findMany: async () => [{ characterId: "c1", itemName: "Onyxia Hide", priority: 1, createdAt: new Date("2026-12-05T12:00:00Z") }] },
    raidKill: { findMany: async () => [
      { instanceId: 3052, encounterId: 3491, bossName: "Chillhowl", killedAt: new Date("2026-12-10T02:30:00Z"), members: ["kaelthas"] },
      { instanceId: 3052, encounterId: 3491, bossName: "Chillhowl", killedAt: new Date("2026-12-17T02:30:00Z"), members: ["vexia"] }
    ] },
    raidBossKnown: { findMany: async () => [] },
    raidPull: { findMany: async () => [{ instanceId: 3052, encounterId: 3486, bossName: "Elder Tangleclaw", wipes: 4, bestPct: 0.21 }] },
    raidLockout: { findMany: async () => [
      { characterKey: "kaelthas", instanceId: 0, instanceName: "", killed: 0, total: 1, resetAt: new Date("2026-12-24T00:00:00Z") },
      { characterKey: "kaelthas", instanceId: 3052, instanceName: "Barrow Deeps", killed: 3, total: 8, resetAt: new Date("2026-12-24T00:00:00Z") }
    ] }
  };

  it("builds every tab's rows from the bot's records", async () => {
    const tables = await loadSheetTables(db as never, "g1", now);
    const rows = (name: string) => tables.find((t) => t.spec === TABLES[name as keyof typeof TABLES])!.rows;
    expect(rows("roster")).toEqual([
      expect.objectContaining({ "Character Name": "Kaelthas", "Roster Status": "Core Raider", Role: "Tank", "Armor Type": "Plate", "Equipped iLvl": "61.3",
        "Enchants & Gems": "Missing", "Consumables Ready": "Needs Food", "Attunement / Vault": "Complete", "Attendance %": "100.0%", "Active Flag": 1, Lockout: "Barrow Deeps 3/8" }),
      // Vexia has no core character set: their main is used. Benched counts as attended, absent does not.
      expect.objectContaining({ "Character Name": "Vexia", "Roster Status": "Bench", Role: "Ranged DPS", "Equipped iLvl": null, "Attendance %": "50.0%", "Active Flag": 0, Lockout: null })
    ]);
    // A raid at 20:00 Toronto time is on that day, not the next UTC day.
    expect(rows("attendance")).toContainEqual(expect.objectContaining({ "Raid Date": "2026-12-09", "Character Name": "Kaelthas", "Attendance Status": "Present" }));
    expect(rows("loot")).toEqual([
      expect.objectContaining({ "Item Name": "Chillhowl's Fang", "Character Name": "Vexia", "Raid Core": "10-Man Core", "Priority/Status": "Awarded" }),
      expect.objectContaining({ "Item Name": "Onyxia Hide", "Character Name": "Kaelthas", "Priority/Status": "BiS Wishlist" })
    ]);
    const bosses = rows("bosses");
    // Barrow Deeps' eight bosses and its secret ninth, Umbrinoth.
    expect(bosses).toHaveLength(9);
    expect(bosses).toContainEqual(expect.objectContaining({ "Raid Instance": "Barrow Deeps", "Boss Name": "Chillhowl", Status: "Killed", Kills: 2, "First Kill Date": "2026-12-09" }));
    expect(bosses).toContainEqual(expect.objectContaining({ "Boss Name": "Amethrax", Status: { value: "Not Started", ifEmpty: true }, Kills: 0 }));
    // Wipes without a kill: In Progress with the lowest boss health a wipe reached; a killed boss is at 0.
    expect(bosses).toContainEqual(expect.objectContaining({ "Boss Name": "Elder Tangleclaw", Status: "In Progress", "Best Pull %": 0.21 }));
    expect(bosses).toContainEqual(expect.objectContaining({ "Boss Name": "Chillhowl", "Best Pull %": 0 }));
    expect(rows("teams")).toEqual([{ "Core Name": "10-Man Core", "Target Size": 10, "Raid Days": "mardi 20h", Status: { value: "Active", ifEmpty: true } }]);
  });
});

describe("sheet link code", () => {
  it("is fixed per server and sheet, and found anywhere near the top of any tab", async () => {
    const code = sheetLinkCode("g1", "sheet1");
    expect(code).toMatch(/^GUILDED-[0-9A-F]{8}$/);
    expect(sheetLinkCode("g1", "sheet1")).toBe(code);
    expect(sheetLinkCode("g2", "sheet1")).not.toBe(code);
    const client = (cells: unknown[][][]): SheetsClient => ({
      email: "bot@example.com", tabs: async () => ({ title: "Raid Cores", tabs: ["Dashboard", "Teams & Config"] }),
      read: async () => cells, write: async () => {}, spreadsheet: async () => ({})
    });
    expect(await sheetHasCode(client([[["x"]], [["", "Guilded link code"], ["", code.toLowerCase()]]]), "sheet1", code)).toBe(true);
    expect(await sheetHasCode(client([[["x"]], [["GUILDED-00000000"]]]), "sheet1", code)).toBe(false);
  });
});
