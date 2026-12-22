import { describe, expect, it } from "vitest";
import type { CharacterCard } from "./api";
import { specRole, suggestedRole } from "./answerRole";

const character = (over: Partial<CharacterCard>): CharacterCard => ({ id: "1", name: "Mira", displayName: null, realm: "R", className: "PRIEST", spec: null, level: 60, isMain: true,
  edition: "forever", rank: null, guildName: "G", serverName: null, current: true, cores: [], ...over });

describe("the role a raid answer starts on", () => {
  it("reads a spec", () => {
    expect(specRole("Restoration")).toBe("HEALER");
    expect(specRole("Protection")).toBe("TANK");
    expect(specRole("Fury")).toBe("DPS");
    expect(specRole(null)).toBeNull();
  });
  it("takes the main's raid team role first, then its spec", () => {
    expect(suggestedRole([character({ cores: [{ name: "A", role: "TANK", bench: false, trial: false, backup: false }], spec: "Holy" })], {})).toEqual({ role: "TANK", from: "main", name: "Mira" });
    expect(suggestedRole([character({ spec: "Holy" })], {})).toEqual({ role: "HEALER", from: "main", name: "Mira" });
  });
  it("falls back to the role I answer with most, never a can't come", () => {
    const answers = {
      a: { raidId: "a", status: "SIGNED_UP" as const, role: "HEALER" as const, late: false, closesAt: null },
      b: { raidId: "b", status: "MAYBE" as const, role: "HEALER" as const, late: false, closesAt: null },
      c: { raidId: "c", status: "CANCELLED" as const, role: "TANK" as const, late: false, closesAt: null }
    };
    expect(suggestedRole([], answers)).toEqual({ role: "HEALER", from: "answers" });
    expect(suggestedRole([], {})).toBeNull();
  });
});
