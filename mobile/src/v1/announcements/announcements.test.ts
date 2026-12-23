import { describe, expect, it } from "vitest";
import { composerProblem, isAnnouncementList, isLongPost, linkPieces, newSince, newsPushTarget, parseAnnouncements, parseNewsDrafts, withNewsDraft } from "./announcements";

describe("announcements", () => {
  it("reads a list and skips broken rows", () => {
    const list = parseAnnouncements({ officer: true, announcements: [{ id: "a", title: "T", body: "B", author: "Aelira", pushed: true, createdAt: "2026-12-08T12:00:00Z", mine: true }, { id: 5 }, null] });
    expect(list.officer).toBe(true);
    expect(list.announcements).toEqual([{ id: "a", title: "T", body: "B", author: "Aelira", pushed: true, createdAt: "2026-12-08T12:00:00Z", mine: true, pinned: false, edited: false }]);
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

describe("page review 12 helpers", () => {
  const post = (id: string, createdAt: string, mine = false) => ({ id, title: "t", body: "b", author: null, pushed: false, createdAt, mine });
  it("marks posts newer than my last visit, never mine, none on a first visit", () => {
    const posts = [post("a", "2026-12-22T10:00:00Z"), post("b", "2026-12-20T10:00:00Z"), post("c", "2026-12-22T11:00:00Z", true)];
    expect([...newSince(posts, "2026-12-21T00:00:00Z")]).toEqual(["a"]);
    expect(newSince(posts, undefined).size).toBe(0);
  });
  it("folds long posts only", () => {
    expect(isLongPost("short")).toBe(false);
    expect(isLongPost("x".repeat(300))).toBe(true);
    expect(isLongPost("1\n2\n3\n4\n5")).toBe(true);
  });
  it("finds web links and leaves trailing punctuation out", () => {
    expect(linkPieces("See https://guildedwow.com/raids. Thanks")).toEqual([{ text: "See " }, { text: "https://guildedwow.com/raids", url: "https://guildedwow.com/raids" }, { text: ". Thanks" }]);
    expect(linkPieces("no link")).toEqual([{ text: "no link" }]);
  });
  it("keeps one draft per server and drops empty ones", () => {
    const drafts = withNewsDraft({}, "123456", { title: "Raid moved", body: "", push: true });
    expect(parseNewsDrafts(JSON.stringify(drafts))).toEqual({ "123456": { title: "Raid moved", body: "", push: true } });
    expect(withNewsDraft(drafts, "123456", { title: " ", body: "", push: false })).toEqual({});
    expect(parseNewsDrafts("not json")).toEqual({});
    expect(parseNewsDrafts(JSON.stringify({ bad: { title: "x" } }))).toEqual({});
  });
});

describe("pinned and edited (page review 12)", () => {
  it("reads both from newer servers and defaults them off", () => {
    const list = parseAnnouncements({ officer: false, announcements: [{ id: "a", title: "T", body: "B", pinned: true, editedAt: "2026-12-22T12:00:00Z" }, { id: "b", title: "T", body: "B" }] });
    expect(list.announcements.map((a) => [a.pinned, a.edited])).toEqual([[true, true], [false, false]]);
  });
});
