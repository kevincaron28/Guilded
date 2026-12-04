import { describe, expect, it } from "vitest";
import { progressLine, requiredProgress, setupErrorNote, type SetupCheck } from "../src/services/setup-status.js";

describe("setup progress line", () => {
  it("counts the required rows only", () => {
    const checks: SetupCheck[] = [
      { label: "roles", ok: true, optional: false, fix: "" },
      { label: "announcements", ok: false, optional: false, fix: "" },
      { label: "welcome", ok: false, optional: true, fix: "" }
    ];
    expect(requiredProgress(checks)).toEqual({ done: 1, total: 2 });
  });

  it("draws a bar and says when everything is done, in both languages", () => {
    expect(progressLine(3, 4)).toBe("▰▰▰▱ 3 of 4 required items done.");
    expect(progressLine(4, 4)).toBe("▰▰▰▰ All 4 required items done.");
    expect(progressLine(2, 4, "fr")).toBe("▰▰▱▱ 2 éléments nécessaires sur 4 faits.");
  });
});

describe("setup errors in plain words", () => {
  const discordError = (code: number, message: string) => Object.assign(new Error(message), { code });

  it("explains a missing permission with the fix", () => {
    expect(setupErrorNote(discordError(50013, "Missing Permissions"))).toContain("Give my role \"Manage Roles\" and \"Manage Channels\"");
    expect(setupErrorNote(new Error("Missing Permissions"), "fr")).toContain("Gérer les rôles");
  });

  it("explains Discord's role and channel limits and a hidden channel", () => {
    expect(setupErrorNote(discordError(30005, "Maximum number of guild roles reached (250)"))).toContain("limit of 250 roles");
    expect(setupErrorNote(discordError(30013, "Maximum number of guild channels reached (500)"))).toContain("limit of 500 channels");
    expect(setupErrorNote(discordError(50001, "Missing Access"))).toContain("I can't see that channel");
  });

  it("keeps any other error short and points at /report bug", () => {
    const note = setupErrorNote(new Error("x".repeat(1000)));
    expect(note.length).toBeLessThan(450);
    expect(note).toContain("/report bug");
  });
});
