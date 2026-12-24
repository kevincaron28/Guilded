import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ensureCampaignContent, LOOKS } from "../campaign/content";
import { BOSSES, MONSTERS } from "../play/engine";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["campaign/art.ts", "play/art.ts", "play/foe-sheets.ts"].map((f) => readFileSync(join(src, f), "utf8")).join("\n");
const painted = new Set([...files.matchAll(/(\w+): require\("[^"]*\/portraits\/\w+\.png"\)/g)].map((m) => m[1]!));

describe("the codex", () => {
  it("has a face for every monster and boss (a found entry never shows a question mark)", () => {
    ensureCampaignContent();
    const bare = [...MONSTERS, ...BOSSES].map((m) => m.id).filter((id) => !painted.has(id) && !painted.has(LOOKS[id]?.sprite ?? ""));
    expect(bare).toEqual([]);
  });
});
