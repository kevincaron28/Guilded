import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error a plain script without types
import { overlapsIn } from "../../scripts/guilded-preview/overlaps.mjs";

// (31 December 2026) The game check of 10.4.0 found French buttons lying on each other at 90%, though every picture made here was fine: at
// any window size but 100% the game gives a place back a hair off, and its letters are up to 11% wider. This draws every screen of the
// addon (scripts/guilded-preview) with both, in English and French, small and normal, and measures what lies on what.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CASES = [
  { name: "French, small window", args: ["--lang", "fr", "--scale", "0.9", "--wider", "1.11"] },
  { name: "English, small window", args: ["--lang", "en", "--scale", "0.9", "--wider", "1.11"] },
  { name: "French, normal window", args: ["--lang", "fr"] },
  { name: "English, normal window", args: ["--lang", "en"] },
  { name: "French, made smaller while open", args: ["--lang", "fr", "--scale", "0.8", "--wider", "1.11", "--resize", "page-*"] }
];
const dirs = new Map<string, string>();
const said = new Map<string, string>();

function draw(name: string, args: string[]): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "guilded-layout-"));
  dirs.set(name, dir);
  return new Promise((resolve, reject) => {
    const run = spawn(process.execPath, [join(root, "scripts", "guilded-preview", "dump.mjs"), dir, ...args], { cwd: root });
    let text = "";
    run.stderr.on("data", (part) => { text += String(part); });
    run.on("error", reject);
    run.on("close", (code) => { said.set(name, text); if (code === 0) resolve(); else reject(new Error(text)); });
  });
}

beforeAll(async () => {
  // Two at a time: other test files run beside this one.
  for (let i = 0; i < CASES.length; i += 2) await Promise.all(CASES.slice(i, i + 2).map((c) => draw(c.name, c.args)));
}, 900_000);
afterAll(() => { for (const dir of dirs.values()) rmSync(dir, { recursive: true, force: true }); });

type Frame = { regions?: { kind: string; lines?: string[] }[] };
const linesOf = (dir: string, scene: string) => (JSON.parse(readFileSync(join(dir, `${scene}.json`), "utf8")) as Frame[])
  .flatMap((frame) => frame.regions ?? []).filter((r) => r.kind === "text").map((r) => r.lines ?? []);

describe.each(CASES)("every screen: $name", ({ name }) => {
  it("draws every screen without an error", () => {
    expect(said.get(name)).toBe("");
    expect(readdirSync(dirs.get(name)!).length).toBeGreaterThan(name.includes("while open") ? 40 : 80);
  });
  it("lays no button, box or text on another, and cuts no button off", () => {
    expect(overlapsIn(dirs.get(name)!)).toEqual([]);
  });
  it("keeps every member of the gear list on one line, so nobody stands beside another member's gear", () => {
    const columns = linesOf(dirs.get(name)!, "page-gear").filter((lines) => lines.length >= 8).map((lines) => lines.length);
    expect(columns.length).toBeGreaterThanOrEqual(4);
    expect(new Set(columns).size).toBe(1);
  });
  it("speaks of the core's own way on the loot page of a +1 core, with no GP on it", () => {
    const words = linesOf(dirs.get(name)!, "page-loot-plus1").flat();
    expect(words).toContain("MS > OS +1");
    expect(words.filter((line) => /council|conseil|\bGP\b/i.test(line))).toEqual([]);
  });
});
