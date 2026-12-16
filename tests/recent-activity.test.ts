import { describe, expect, it } from "vitest";
import { mixRecent, newestWithin, RECENT_REF, recentRef, type RecentItem } from "../src/services/recent-activity.js";

const item = (kind: RecentItem["kind"], at: string): RecentItem => ({ kind, ref: recentRef(kind, at), at, title: `${kind} ${at}`, detail: "", url: "/", card: "/x.png" });

describe("recent activity feed", () => {
  it("takes each kind in turn, newest first, up to the total", () => {
    const runs = [item("dungeon", "2026-12-15T10:00:00Z"), item("dungeon", "2026-12-16T10:00:00Z"), item("dungeon", "2026-12-14T10:00:00Z")];
    const duels = [item("duel", "2026-12-16T09:00:00Z")];
    const kills = [item("raid", "2026-12-10T09:00:00Z")];
    expect(mixRecent([runs, duels, kills]).map((entry) => entry.title)).toEqual([
      "dungeon 2026-12-16T10:00:00Z", "duel 2026-12-16T09:00:00Z", "raid 2026-12-10T09:00:00Z", "dungeon 2026-12-15T10:00:00Z", "dungeon 2026-12-14T10:00:00Z"
    ]);
    expect(mixRecent([runs, duels, kills], 2)).toHaveLength(2);
    expect(mixRecent([[], [], []])).toEqual([]);
  });

  it("keeps only rows inside the window, newest first", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const rows = [new Date("2026-12-16T11:00:00Z"), new Date("2026-12-01T11:00:00Z"), new Date("2026-12-15T11:00:00Z"), new Date("2027-01-01T00:00:00Z")];
    expect(newestWithin(rows, (row) => row, now, 7, 10)).toEqual([rows[0], rows[2]]);
    expect(newestWithin(rows, (row) => row, now, 7, 1)).toEqual([rows[0]]);
  });

  it("makes short stable references that never carry a name", () => {
    const ref = recentRef("duel", "kev-doomhowl", "amy-doomhowl", 1);
    expect(ref).toMatch(RECENT_REF);
    expect(ref).toBe(recentRef("duel", "kev-doomhowl", "amy-doomhowl", 1));
    expect(ref).not.toContain("kev");
  });
});
