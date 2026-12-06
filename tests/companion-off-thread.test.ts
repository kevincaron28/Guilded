import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { PARSE_IN_WORKER, configureOffThread, parseOffThread } from "../companion/off-thread.mjs";
import { readSavedExport, readSavedIdentity } from "../companion/addon-files.mjs";
import { sheetFiles, sheetFilesOffThread } from "../companion/sheet-export.mjs";

// The saved files parsed on a worker thread (companion/off-thread.mjs): switch off until after the first raid night.
const SAVED = `GuildedDB = {
  ["character"] = { ["name"] = "Ana", ["realm"] = "Soulseeker", ["class"] = "MAGE", ["level"] = 20 },
  ["wowGuild"] = "Guild-Soulseeker",
  ["alts"] = { { ["name"] = "Bo", ["realm"] = "Soulseeker" } },
}
`;
const dir = mkdtempSync(join(tmpdir(), "guilded-off-thread-"));
const file = join(dir, "Guilded.lua");
writeFileSync(file, SAVED);
const fallbacks: Error[] = [];
const on = () => configureOffThread({ enabled: true, onFallback: (error: Error) => fallbacks.push(error) });
const never = () => { throw new Error("parsed on the main thread"); };
afterEach(() => { configureOffThread(); fallbacks.length = 0; });
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));

describe("parsing off the main thread", () => {
  it("is switched off, and then parses where it always did", async () => {
    expect(PARSE_IN_WORKER).toBe(false);
    await expect(parseOffThread("addonExport", ["nonsense", "-"], () => "inline")).resolves.toBe("inline");
  });

  it("gives the same export, identity and spreadsheets from the worker", async () => {
    const plain = { exported: await readSavedExport(file, "-", { skip: new Set(["x"]) }), identity: await readSavedIdentity(file) };
    on();
    const threaded = { exported: await readSavedExport(file, "-", { skip: new Set(["x"]) }), identity: await readSavedIdentity(file) };
    // exportedAt is the moment of the parse.
    const stable = (value: unknown) => JSON.parse(JSON.stringify(value, (key, entry) => (key === "exportedAt" ? undefined : entry)));
    expect(stable(threaded)).toEqual(stable(plain));
    const sheets = await sheetFilesOffThread(SAVED);
    expect(sheets.map((sheet: { name: string }) => sheet.name)).toEqual(sheetFiles(SAVED).map((sheet) => sheet.name));
    expect(fallbacks).toEqual([]);
  });

  it("brings a parser error back with its message, without parsing again", async () => {
    on();
    await expect(parseOffThread("addonExport", ["Other = {}", "-"], never)).rejects.toThrow(/GuildedDB was not found/);
    expect(fallbacks).toEqual([]);
  });

  it("parses here when the worker cannot run or dies without an answer", async () => {
    on();
    configureOffThread({ entry: pathToFileURL(join(dir, "missing-worker.mjs")) });
    await expect(parseOffThread("addonExport", [SAVED, "-"], () => "inline")).resolves.toBe("inline");
    const quits = join(dir, "quits.mjs");
    writeFileSync(quits, "process.exit(3);\n");
    configureOffThread({ entry: pathToFileURL(quits) });
    await expect(parseOffThread("addonExport", [SAVED, "-"], () => "inline")).resolves.toBe("inline");
    expect(fallbacks).toHaveLength(2);
  });

  it("keeps the main thread running while the worker parses", async () => {
    on();
    const big = `GuildedDB = { ["notes"] = { ${'"a note about nothing in particular", '.repeat(60_000)} } }`;
    let ticks = 0;
    const timer = setInterval(() => { ticks++; }, 5);
    try { await parseOffThread("addonExport", [big, "-"], never); }
    finally { clearInterval(timer); }
    expect(ticks).toBeGreaterThan(0);
  });
});
