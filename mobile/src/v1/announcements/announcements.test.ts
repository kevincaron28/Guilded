import { describe, expect, it } from "vitest";
import { composerProblem, isAnnouncementList, newsPushTarget, parseAnnouncements } from "./announcements";

describe("announcements", () => {
  it("reads a list and skips broken rows", () => {
    const list = parseAnnouncements({ officer: true, announcements: [{ id: "a", title: "T", body: "B", author: "Aelira", pushed: true, createdAt: "2026-12-08T12:00:00Z", mine: true }, { id: 5 }, null] });
    expect(list.officer).toBe(true);
    expect(list.announcements).toEqual([{ id: "a", title: "T", body: "B", author: "Aelira", pushed: true, createdAt: "2026-12-08T12:00:00Z", mine: true }]);
    expect(parseAnnouncements(null)).toEqual({ announcements: [], officer: false });
    expect(isAnnouncementList(list)).toBe(true);
    expect(isAnnouncementList({})).toBe(false);
  });
  it("checks the composer", () => {
    expect(composerProblem("", "x")).toBe("title");
    expect(composerProblem("t", "  ")).toBe("body");
    expect(composerProblem("t".repeat(81), "x")).toBe("long");
    expect(composerProblem("t", "x".repeat(1001))).toBe("long");
    expect(composerProblem("t", "x")).toBeNull();
  });
  it("reads a tapped push", () => {
    expect(newsPushTarget({ type: "news", guildDiscordId: "123", id: "a" })).toEqual({ guildDiscordId: "123", id: "a" });
    expect(newsPushTarget({ type: "raid", guildDiscordId: "123" })).toBeNull();
  });
});
