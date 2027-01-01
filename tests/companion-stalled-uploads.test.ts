import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createEngine } from "../companion/engine.mjs";
import { personalPayloadFrom } from "../companion/personal-runs-content.mjs";
import { deviceUploadBody } from "../companion/device-sync.mjs";
import { damagedFilesMessage, parseSavedFiles, savedIdentityFrom } from "../companion/addon-files.mjs";

const dirs: string[] = [];
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function game() {
  const root = mkdtempSync(join(tmpdir(), "stalled-uploads-")); dirs.push(root);
  const saved = join(root, "WTF", "Account", "ACC", "SavedVariables");
  mkdirSync(saved, { recursive: true });
  mkdirSync(join(root, "Interface", "AddOns", "Guilded"), { recursive: true });
  return { file: join(saved, "Guilded.lua"), dungeons: join(saved, "GuildedDungeons.lua"), duels: join(saved, "GuildedDuels.lua") };
}
const config = (file: string) => ({ watchFile: file, realm: "R", uploadUrl: "https://bot.test/api/v1/addon-imports", guildDiscordId: "123", companionCredential: "x".repeat(32) });
const now = Math.floor(Date.now() / 1000);

// (28 December 2026) Uploads and runs that stayed on the PC although the bot was there to take them.
describe("saved files beside Guilded.lua", () => {
  it("a damaged leftover GuildedDungeons.lua / GuildedDuels.lua does not stop Guilded.lua, is said once, and is sent once it is whole again", async () => {
    for (const other of ["dungeons", "duels"] as const) {
      const g = game();
      writeFileSync(g.file, `GuildedDB = { version = 3, guildKey = "G-R", epgp = { Kev = { ledger = { { id = "Kev-1-1", epAmount = 5, gpAmount = 0, type = "EP_AWARD", reason = "Raid", at = "2026-12-28T00:00:00Z", by = "Kev" } } } } }`);
      writeFileSync(g[other], other === "dungeons" ? `GuildedDungeonsDB = {\n ["dungeon"] = {\n  ["runs"] = {\n   ["QG-1"` : `GuildedDuelsDB = {\n ["duels"] = {\n  ["ext`);
      const uploads: string[] = [], warnings: string[] = [];
      vi.stubGlobal("fetch", vi.fn(async (url, options) => { if (String(url).includes("addon-imports")) uploads.push(String(options.body)); return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], transactionCount: 1, importId: "t" }); }));
      const engine = createEngine(config(g.file), { onLog: (entry: { level: string; message: string }) => { if (entry.level === "warn") warnings.push(entry.message); } });
      try {
        await engine.start();
        await vi.waitFor(() => expect(engine.state().uploads > 0 || engine.state().uploadError).toBeTruthy(), { timeout: 4000 });
        const s = engine.state();
        expect(s.uploadError).toBeNull();
        expect(s.standingsError).toBeNull();
        expect(uploads).toHaveLength(1);
        engine.uploadNow();
        await vi.waitFor(() => expect(uploads).toHaveLength(2), { timeout: 4000 });
        const file = other === "dungeons" ? "GuildedDungeons.lua" : "GuildedDuels.lua";
        expect(warnings.filter((line) => line.includes(file))).toEqual([damagedFilesMessage([file])]);
        // Nothing of the damaged file was marked as sent: once WoW writes it whole again, what it holds goes up.
        writeFileSync(g[other], other === "dungeons"
          ? `GuildedDungeonsDB = { guildKey = "G-R", character = { name = "Kev", realm = "R", class = "MAGE" }, myCharacters = { a = { name = "Kev", guildKey = "G-R" } }, dungeon = { runs = { ["QG-1"] = { id = "QG-1", state = "COMPLETED", instanceId = 389, startedAt = ${now - 2000}, endedAt = ${now - 1000}, players = { Kev = { class = "MAGE" } } } } } }`
          : `GuildedDuelsDB = { guildKey = "G-R", character = { name = "Kev", realm = "R", class = "MAGE" }, duels = { external = { { id = "x", winner = "Kev", loser = "Bob", winnerRealm = "R", loserRealm = "R", side = "winner", reason = "knockout", at = ${now - 1000} } } } }`);
        engine.uploadNow();
        await vi.waitFor(() => expect(uploads.at(-1)).toContain(other === "dungeons" ? "QG-1" : "Bob"), { timeout: 4000 });
      } finally { await engine.stop(); }
    }
  }, 30_000);

  it("a damaged side file alone still fails as before: there is no other data to go on with", () => {
    const standalone = `GuildedDungeonsDB = {\n ["dungeon"] = {`;
    expect(() => parseSavedFiles({ standalone }, "R")).toThrow();
    expect(() => savedIdentityFrom({ standalone })).toThrow();
    const guilded = `GuildedDB = { version = 3, guildKey = "G-R", character = { name = "Kev", class = "MAGE" }, epgp = {} }`;
    expect(parseSavedFiles({ guilded, standalone }, "R")).toMatchObject({ source: "guilded", damaged: ["GuildedDungeons.lua"] });
    expect(parseSavedFiles({ guilded }, "R")).not.toHaveProperty("damaged");
    expect(savedIdentityFrom({ guilded, standalone }).character).toMatchObject({ name: "Kev" });
  });
});

describe("more waiting runs than one upload carries", () => {
  const run = (id: string, at: number, who: string) => `["${id}"] = { id = "${id}", state = "COMPLETED", instanceId = 389, name = "Ragefire Chasm", difficultyId = 1, startedAt = ${at - 1500}, endedAt = ${at}, completedBy = "final boss", recorder = "${who}", reporters = { ["${who}"] = true }, encounters = { [1] = { id = 2735, success = true, at = ${at} } }, players = { ["${who}"] = { class = "MAGE", role = "DPS", level = 20, presentSec = 1500, deaths = 0 } } }`;
  const mates = Array.from({ length: 50 }, (_, i) => run(`QG-mate-${i}`, now - 3600 - i * 600, "Mate Other"));
  const save = `GuildedDB = { version = 3, interface = 16001, guildKey = "G-R", character = { name = "Kev Me", class = "MAGE", level = 20, interface = 16001 }, epgp = {}, dungeon = { runs = { ${[run("QG-mine", now - 86400 * 2, "Kev Me"), ...mates].join(",\n")} } } }`;

  it("personal mode: the member's own waiting run is sent even when 50 guildmates' runs are newer", () => {
    const payload = personalPayloadFrom([save], "R");
    expect(payload.runs.some((r: { id: string }) => r.id === "QG-mine")).toBe(true);
  });
  it("zero-setup mode: same", async () => {
    const { parseAddonExportText } = await import("../companion/lua-export-content.mjs");
    const body = deviceUploadBody(parseAddonExportText(save, "R"), {}) as { dungeonRuns: { id: string }[] };
    expect(body.dungeonRuns.some((r) => r.id === "QG-mine")).toBe(true);
  });
});

describe("the bot did not answer when the companion started", () => {
  it("one failed standings request at start: a big ledger still goes up once the bot answers", async () => {
    const g = game();
    const entries = Array.from({ length: 6000 }, (_, i) => `{ id = "Kev-${now - i}-${i}", epAmount = 5, gpAmount = 0, type = "EP_AWARD", reason = "Raid ${randomBytes(40).toString("hex")}", at = "2026-12-01T00:00:00Z", by = "Kev" }`);
    writeFileSync(g.file, `GuildedDB = { version = 3, guildKey = "G-R", epgp = { Kev = { ledger = { ${entries.join(",")} } } }, carry = { records = { ["run:abcd"] = { kind = "run", key = "abcd", author = "Someone", data = { id = "x" }, at = ${now}, got = ${now} } } } }`);
    for (const failFirst of [false, true]) {
      let standings = 0; const uploads: number[] = []; 
      vi.stubGlobal("fetch", vi.fn(async (url, options) => {
        if (String(url).includes("/standings")) { if (++standings === 1 && failFirst) throw new TypeError("fetch failed");
          return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], features: ["gzip-upload", "ledger-delta", "loot-delta", "carry-records"], personal: { acceptedLedgerRefs: [] } }); }
        if (String(url).includes("addon-imports")) uploads.push((options.body as Buffer).length);
        return Response.json({ transactionCount: 1, importId: "t", autoApplied: { epgp: 1, discovered: 0 } });
      }));
      const engine = createEngine(config(g.file));
      try {
        await engine.start();
        await vi.waitFor(() => expect(engine.state().uploads > 0 || engine.state().uploadError).toBeTruthy(), { timeout: 8000 });
        await engine.refreshStandings(); // the bot is back: features are known now
        await new Promise((r) => setTimeout(r, 2500));
        expect.soft(uploads.length).toBe(1);
      } finally { await engine.stop(); }
    }
  }, 30000);

  it.each([false, true])("carried records of other players reach the bot (first standings request failed: %s)", async (failFirst) => {
    const file = game().file;
    writeFileSync(file, `GuildedDB = { version = 3, guildKey = "G-R", epgp = {}, carry = { records = { ["run:abcd"] = { kind = "run", key = "abcd", author = "Someone", data = { id = "x" }, at = ${now}, got = ${now} } } } }`);
    let standings = 0; const bodies: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (String(url).includes("/standings")) { if (++standings === 1 && failFirst) throw new TypeError("fetch failed");
        return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], features: ["ledger-delta", "carry-records"] }); }
      if (String(url).includes("addon-imports")) bodies.push(String(options.body));
      return Response.json({ transactionCount: 1, importId: "t", autoApplied: { epgp: 0, discovered: 0 } });
    }));
    const engine = createEngine(config(file));
    try {
      await engine.start();
      await vi.waitFor(() => expect(engine.state().uploads).toBeGreaterThan(0), { timeout: 5000 });
      await engine.refreshStandings(); await new Promise((r) => setTimeout(r, 1500));
      expect(bodies.some((b) => b.includes("carriedRecords"))).toBe(true);
    } finally { await engine.stop(); }
  });
});

describe("a big upload with a part the bot cannot take", () => {
  it("a part the bot keeps failing on (500) is retried with a growing wait", async () => {
    const file = game().file;
    const ms = Array.from({ length: 700 }, (_, i) => `["m${i}"] = { character = "Kev", kind = "level", value = ${i % 60}, at = ${now - i}, id = "m${i}" }`);
    writeFileSync(file, `GuildedDB = { version = 3, guildKey = "G-R", epgp = {}, dungeon = { runs = { ${Array.from({ length: 450 }, (_, i) => `["r${i}"] = { id = "r${i}", state = "COMPLETED", instanceId = 389, startedAt = ${now - 2000}, endedAt = ${now - 1000}, players = { Kev = { class = "MAGE" } } }`).join(",")} } }, milestones = { ${ms.join(",")} } }`);
    const waits: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (String(url).includes("/standings")) return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], features: [] });
      const part = options.headers["x-companion-part"];
      return part && !part.startsWith("1/") ? Response.json({ error: "boom" }, { status: 500 }) : Response.json({ transactionCount: 1, importId: "t", autoApplied: { epgp: 0, discovered: 0 } });
    }));
    const engine = createEngine(config(file));
    try {
      await engine.start();
      for (let i = 1; i <= 4; i++) {
        await vi.waitFor(() => expect(engine.state().uploads).toBe(i), { timeout: 8000 });
        await vi.waitFor(() => expect(engine.state().pendingUpload).toBe(false), { timeout: 8000 });
        waits.push(Math.round((Date.parse(engine.state().retryAt!) - Date.now()) / 1000));
        if (i < 4) engine.uploadNow();
      }
      expect(waits[0]).toBeGreaterThan(50); // never sooner than about a minute: the whole upload goes again
      expect(waits[3]).toBeGreaterThan(waits[0]! * 1.9);
    } finally { await engine.stop(); }
  }, 40000);

  it("a part the bot asks to wait for (Retry-After) is retried after that time", async () => {
    const file = game().file;
    writeFileSync(file, `GuildedDB = { version = 3, guildKey = "G-R", epgp = {}, dungeon = { runs = { ${Array.from({ length: 450 }, (_, i) => `["r${i}"] = { id = "r${i}", state = "COMPLETED", instanceId = 389, startedAt = ${now - 2000}, endedAt = ${now - 1000}, players = { Kev = { class = "MAGE" } } }`).join(",")} } } }`);
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (String(url).includes("/standings")) return Response.json({ protocolVersion: 2, updatedAt: "x", baseGp: 0, standings: [], features: [] });
      return options.headers["x-companion-part"]?.startsWith("1/") ? Response.json({ transactionCount: 1, importId: "t", autoApplied: { epgp: 0, discovered: 0 } })
        : Response.json({ error: "busy" }, { status: 503, headers: { "retry-after": "200" } });
    }));
    const engine = createEngine(config(file));
    try {
      await engine.start();
      await vi.waitFor(() => expect(engine.state().syncPhase).toBe("retry"), { timeout: 8000 });
      const wait = (Date.parse(engine.state().retryAt!) - Date.now()) / 1000;
      expect(wait).toBeGreaterThan(195);
      expect(wait).toBeLessThanOrEqual(200);
    } finally { await engine.stop(); }
  });
});
