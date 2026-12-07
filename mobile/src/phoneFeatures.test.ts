import { describe, expect, it } from "vitest";
import { filterMembers, goldText, lastSeenText, noMemberFilters, parseGuildBank, parseGuildRoster, parseRaidLoot, searchBank } from "./guildData";
import { addLine, readTicks, removeLine, tick, weekLines } from "./myWeek";
import { parseAttendance, parseTemplates } from "./officerRaid";
import { isFavourite, parseFavourites, parseLevels, parsePlayerSearch, parsePvp, playerSearchUrl, rankMove, toggleFavourite } from "./players";
import { nextWeeklyReset } from "./resets";

// Phone app, December 2026: the parsers and the small rules behind Members, Bank, Loot tonight, Officer tools, Players, PvP and My week.

describe("member list", () => {
  const roster = parseGuildRoster({ readAt: "2026-12-07T10:00:00Z", members: [
    { name: "Bram", level: 32, className: "Rogue", rank: "Alt", rankIndex: 5, lastOnlineAt: "2026-12-05T10:00:00Z", linked: "alt", mainName: "Aria", mine: true },
    { name: "Aria", level: 60, className: "Mage", rank: "Officer", rankIndex: 1, lastOnlineAt: null, linked: "main", mine: true },
    { name: "Cleo", level: 12, className: "Priest", rank: "Initiate", rankIndex: 6, linked: "weird" },
    { level: 1 }
  ] });
  it("reads the roster defensively and sorts by rank, level and last seen", () => {
    expect(roster.members.map((m) => m.name)).toEqual(["Bram", "Aria", "Cleo"]);
    expect(roster.members[2]!.linked).toBeNull();
    expect(filterMembers(roster, noMemberFilters, "rank").map((m) => m.name)).toEqual(["Aria", "Bram", "Cleo"]);
    expect(filterMembers(roster, noMemberFilters, "level").map((m) => m.name)).toEqual(["Aria", "Bram", "Cleo"]);
    expect(filterMembers(roster, noMemberFilters, "seen")[0]!.name).toBe("Aria");
  });
  it("filters by search (name, rank or main), class, linked and mains", () => {
    expect(filterMembers(roster, { ...noMemberFilters, search: "aria" }, "name").map((m) => m.name)).toEqual(["Aria", "Bram"]);
    expect(filterMembers(roster, { ...noMemberFilters, linkedOnly: true }, "name").map((m) => m.name)).toEqual(["Aria", "Bram"]);
    expect(filterMembers(roster, { ...noMemberFilters, mainsOnly: true }, "name").map((m) => m.name)).toEqual(["Aria", "Cleo"]);
    expect(filterMembers(roster, { ...noMemberFilters, className: "Priest" }, "name").map((m) => m.name)).toEqual(["Cleo"]);
  });
  it("says when the game last saw someone", () => {
    const now = Date.parse("2026-12-07T12:00:00Z");
    expect(lastSeenText(roster.members[0]!, "en", now)).toBe("seen 2 days ago");
    expect(lastSeenText(roster.members[0]!, "fr", now)).toBe("vu il y a 2 jours");
    expect(lastSeenText(roster.members[1]!, "en", now)).toBe("online when last read");
  });
  it("refuses an answer with no member list", () => { expect(() => parseGuildRoster({})).toThrow(); });
});

describe("guild bank", () => {
  it("reads contents, gold and requests, or the officers' off switch", () => {
    expect(parseGuildBank({ off: true })).toEqual({ off: true });
    const bank = parseGuildBank({ observedAt: "2026-12-06T00:00:00Z", money: "4523100", items: [{ id: 2589, name: "Linen Cloth", count: 40, tabs: [{ tab: 1, name: "Mats", count: 40 }] }, { id: 1 }],
      requests: [{ id: "r1", item: "Linen Cloth", quantity: 20, status: "PENDING", createdAt: "2026-12-06T01:00:00Z" }] });
    expect(bank).toMatchObject({ off: false, money: 4523100, items: [{ name: "Linen Cloth", tabs: ["Mats"] }], requests: [{ id: "r1", quantity: 20 }] });
    if (!bank.off) expect(searchBank(bank.items, "linen")).toHaveLength(1);
  });
  it("writes gold the way the game does", () => {
    expect(goldText(4_523_100)).toBe("452g 31s");
    expect(goldText(56)).toBe("56c");
    expect(goldText(0)).toBe("0c");
  });
});

describe("loot tonight", () => {
  it("reads the raid, the drops and my wishlist", () => {
    const loot = parseRaidLoot({ raid: { id: "r", title: "Molten", status: "ACTIVE", at: "2026-12-09T23:00:00Z" },
      given: [{ item: "Flame Band", to: "Cleo", amount: 50, wishlisted: ["Aria", 3] }], wishlist: [{ item: "Flame Band", character: "Aria", priority: 1, droppedTo: "Cleo" }] });
    expect(loot.raid?.status).toBe("ACTIVE");
    expect(loot.given[0]).toEqual({ item: "Flame Band", to: "Cleo", boss: null, amount: 50, mine: false, wishlisted: ["Aria"] });
    expect(loot.wishlist[0]!.droppedTo).toBe("Cleo");
    expect(parseRaidLoot({ raid: null, given: [], wishlist: [] }).raid).toBeNull();
  });
});

describe("officer tools", () => {
  it("reads templates and the attendance sheet", () => {
    expect(parseTemplates({ templates: [{ id: "t1", name: "Thursday", title: "Thursday raid", time: "thursday 20:00", weekly: true }, { id: "bad" }] }))
      .toEqual([{ id: "t1", name: "Thursday", title: "Thursday raid", time: "thursday 20:00", weekly: true }]);
    const sheet = parseAttendance({ raid: { id: "r", title: "T", status: "ACTIVE", at: "x" }, players: [{ memberId: "m", name: "Aria", role: "TANK", late: true, attendance: "LATE" }, { name: "nobody" }] });
    expect(sheet?.players).toEqual([{ memberId: "m", name: "Aria", role: "TANK", signup: null, late: true, attendance: "LATE" }]);
    expect(parseAttendance({})).toBeNull();
  });
});

describe("players, favourites and PvP", () => {
  it("builds the search address and reads the answer", () => {
    expect(playerSearchUrl("https://x", " Aria ", "Mage")).toBe("https://x/players/search.json?q=Aria&class=Mage");
    expect(parsePlayerSearch({ players: [{ id: "abc", name: "Aria", level: 60 }, { name: "no id" }], next: null }).players).toEqual([{ id: "abc", name: "Aria", realm: null, className: null, role: null, level: 60, guild: null }]);
  });
  it("follows and unfollows, keeps at most 20, and shows how a rank moved", () => {
    let list = parseFavourites("not json");
    expect(list).toEqual([]);
    list = toggleFavourite(list, { name: "Aria", className: "Mage", level: 60 });
    expect(isFavourite(list, "aria")).toBe(true);
    expect(parseFavourites(JSON.stringify(list))).toEqual(list);
    expect(toggleFavourite(list, { name: "ARIA", className: null, level: null })).toEqual([]);
    for (let i = 0; i < 30; i++) list = toggleFavourite(list, { name: `P${i}`, className: null, level: null });
    expect(list).toHaveLength(20);
    expect(rankMove({ name: "a", className: null, level: null, lastRank: 10 }, 7)).toBe(3);
    expect(rankMove({ name: "a", className: null, level: null, lastRank: null }, 7)).toBeNull();
  });
  it("reads the PvP and race to 60 boards", () => {
    const pvp = parsePvp({ period: "all", world: { kills: 9, deaths: 3, players: [{ name: "Aria", kills: 9, deaths: 3 }] }, battlegrounds: { games: 2, players: [], maps: [{ map: "Gulch", games: 2, wins: 1 }] } });
    expect(pvp.period).toBe("all");
    expect(pvp.world.players[0]).toMatchObject({ name: "Aria", kills: 9 });
    expect(pvp.battlegrounds.maps).toEqual([{ map: "Gulch", games: 2, wins: 1 }]);
    expect(parseLevels({ total: 2, at60: 1, characters: [{ name: "Aria", level: 60, class: "Mage", guild: "Gold" }, { name: "x" }] }).characters).toEqual([{ name: "Aria", level: 60, className: "Mage", guild: "Gold", reached60At: null }]);
  });
});

describe("my week", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  it("keeps ticks until the reset, then clears them but keeps my own lines", () => {
    let week = readTicks("", now, "na");
    expect(week.until).toBe(nextWeeklyReset(now, "na"));
    week = addLine(tick(week, "Molten Core"), "Weekly quest");
    week = addLine(week, "weekly QUEST");
    expect(week.extra).toEqual(["Weekly quest"]);
    expect(weekLines(["Molten Core", "Onyxia"], week)).toEqual([
      { line: "Molten Core", own: false, done: true }, { line: "Onyxia", own: false, done: false }, { line: "Weekly quest", own: true, done: false }
    ]);
    const nextWeek = readTicks(JSON.stringify(week), week.until + 1000, "na");
    expect(nextWeek.done).toEqual([]);
    expect(nextWeek.extra).toEqual(["Weekly quest"]);
    expect(removeLine(week, "Weekly quest").extra).toEqual([]);
    expect(readTicks("{bad", now, "na").done).toEqual([]);
  });
});
