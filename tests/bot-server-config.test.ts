import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Audit 3 Dec 2026: the old server address stayed hardcoded in scripts after the move to the A1 (4 Dec 2026). The deploy
// and recovery helpers now read one file, so a move or a rollback changes one line.
describe("the bot server address", () => {
  it("is one user@host line in deploy/bot-server.txt", () => {
    const lines = readFileSync("deploy/bot-server.txt", "utf8").split(/\r?\n/).filter(Boolean);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^[a-z_][a-z0-9_-]*@[A-Za-z0-9.-]+$/);
  });

  it("is not written into the scripts that connect to it", () => {
    for (const path of ["redeploy-oracle.bat", "scripts/backup-oracle-offsite.mjs"]) {
      const text = readFileSync(path, "utf8");
      expect(text, path).toContain("deploy");
      expect(text, path).toMatch(/bot-server\.txt/);
      expect(text, path).not.toMatch(/ubuntu@\d+\.\d+\.\d+\.\d+/);
    }
  });
});
