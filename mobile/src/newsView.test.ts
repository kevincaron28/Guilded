import { describe, expect, it } from "vitest";
import { byDay, EMPTY_NEWS_STATE, hasTopic, isNew, isSaved, markRead, newsShareText, parseNewsState, toggleSaved } from "./newsView";

const item = (title: string, at: string | null, n = 1) => ({ title, url: `https://www.wowhead.com/news/${n}`, publishedAt: at });

describe("News tab memory", () => {
  it("reads a bad or empty answer as empty", () => {
    expect(parseNewsState("")).toEqual(EMPTY_NEWS_STATE);
    expect(parseNewsState("{\"read\":[1,\"a\"],\"saved\":[{\"title\":2}]}")).toEqual({ lastVisit: 0, read: ["a"], saved: [] });
  });
  it("marks headlines newer than my last visit, never on the first visit", () => {
    const h = item("A", "2026-12-22T12:00:00Z");
    expect(isNew(h, 0)).toBe(false);
    expect(isNew(h, Date.parse("2026-12-22T11:00:00Z"))).toBe(true);
    expect(isNew(h, Date.parse("2026-12-22T13:00:00Z"))).toBe(false);
  });
  it("keeps read and saved headlines", () => {
    const h = item("A", null);
    const read = markRead(EMPTY_NEWS_STATE, h.url);
    expect(markRead(read, h.url)).toBe(read);
    const saved = toggleSaved(read, h);
    expect(isSaved(saved, h.url)).toBe(true);
    expect(isSaved(toggleSaved(saved, h), h.url)).toBe(false);
    expect(parseNewsState(JSON.stringify(saved))).toEqual(saved);
  });
  it("finds topics in titles", () => {
    expect(hasTopic("Hotfixes for December 22", "hotfix")).toBe(true);
    expect(hasTopic("Patch 1.2 notes", "patch")).toBe(true);
    expect(hasTopic("New raid boss guide", "raid")).toBe(true);
    expect(hasTopic("Arena season starts", "pvp")).toBe(true);
    expect(hasTopic("Dispatch from the team", "patch")).toBe(false);
  });
  it("groups by day", () => {
    const now = new Date(2026, 11, 22, 15).getTime();
    const groups = byDay([item("a", new Date(2026, 11, 22, 9).toISOString(), 1), item("b", new Date(2026, 11, 21, 20).toISOString(), 2), item("c", null, 3), item("d", new Date(2026, 11, 10).toISOString(), 4)], now);
    expect(groups.map((g) => [g.day, g.items.map((i) => i.title)])).toEqual([["today", ["a"]], ["yesterday", ["b"]], ["earlier", ["c", "d"]]]);
  });
  it("shares title and link", () => {
    expect(newsShareText(item("A", null))).toBe("A\nhttps://www.wowhead.com/news/1");
  });
});
