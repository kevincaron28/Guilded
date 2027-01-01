import { describe, expect, it } from "vitest";
import { addRecentTool, BAR_TOOLS, markNewsSeen, newPosts, openPollsToAnswer, parseBarTool, parseRecentTools, parseToolsSeen } from "./toolsPrefs";

describe("tools grid (review 7)", () => {
  it("keeps the top bar tool to the known ones", () => {
    expect(parseBarTool("map")).toBe("map");
    // Groups is always in the bar (28 Dec 2026): a phone that had picked it shows Crafting beside it, not Groups twice.
    expect(BAR_TOOLS as string[]).not.toContain("groups");
    expect(parseBarTool("groups")).toBe("crafting");
    expect(parseBarTool("")).toBe("crafting");
    expect(parseBarTool("members")).toBe("crafting");
  });

  it("keeps three recent tools, newest first, no repeats", () => {
    const known = ["map", "bank", "polls", "news"];
    expect(parseRecentTools('["map","x","map","bank","polls","news"]', known)).toEqual(["map", "bank", "polls"]);
    expect(parseRecentTools("not json", known)).toEqual([]);
    expect(addRecentTool(["map", "bank", "polls"], "bank")).toEqual(["bank", "map", "polls"]);
    expect(addRecentTool(["map", "bank", "polls"], "news")).toEqual(["news", "map", "bank"]);
  });

  it("counts open polls I have not voted in and posts since my last visit", () => {
    expect(openPollsToAnswer([{ closed: false, mine: [] }, { closed: false, mine: [1] }, { closed: true, mine: [] }])).toBe(1);
    const posts = [{ createdAt: "2026-12-22T10:00:00Z", mine: false }, { createdAt: "2026-12-20T10:00:00Z", mine: false }, { createdAt: "2026-12-22T11:00:00Z", mine: true }];
    expect(newPosts(posts, "2026-12-21T00:00:00Z")).toBe(1);
    expect(newPosts(posts, undefined)).toBe(0);
    const seen = markNewsSeen(parseToolsSeen(""), "123456", new Date("2026-12-22T12:00:00Z"));
    expect(parseToolsSeen(JSON.stringify(seen))).toEqual({ "123456": { news: "2026-12-22T12:00:00.000Z" } });
  });
});
