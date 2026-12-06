import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Cleanup from the 3 December companion audit (item 10).
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("companion cleanup", () => {
  it("imports the Store companion's settings in one place", () => {
    expect(read("companion-app/main.cjs").match(/\.migrateStoreSettings\(/g)).toHaveLength(1);
  });

  it("tags each published addon with its CurseForge project, as the upload script has it", () => {
    const upload = read("scripts/curseforge-upload.mjs");
    for (const [addon, id] of [["Guilded", "1712677"], ["GuildedDungeons", "1754138"], ["GuildedDuels", "1849264"]] as const) {
      expect(read(`addon/${addon}/${addon}.toc`), addon).toMatch(new RegExp(`^## X-Curse-Project-ID: ${id}?$`, "m"));
      expect(upload).toContain(id);
    }
  });
});
