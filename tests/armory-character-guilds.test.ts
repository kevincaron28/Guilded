import { describe, expect, it } from "vitest";
import { armoryGuildsOf, fillArmoryGuilds } from "../src/services/armory-character-guilds.js";
import { fillKnownGuilds } from "../src/services/card-known-guilds.js";

const NOW = new Date("2026-12-13T22:00:00Z");
const DAY = 86_400_000;

type Row = { nameKey: string; name: string; guild: string | null; fetchedAt: Date };
type Fresh = { where: { nameKey: { in: string[] }; fetchedAt: { gte: Date } } };
type Player = { id: string; character: string; displayName: string | null; guild: string | null; armoryGuildAt: Date | null };
type Update = { where: { armoryGuildAt?: { lt: Date }; id?: { in: string[] } }; data: Partial<Player> };

function cache(rows: { nameKey: string; name: string; guild: string | null; fetchedAt: Date }[] = []) {
  return {
    rows,
    armoryCharacterGuild: {
      findMany: async ({ where }: Fresh) => rows.filter((r) => where.nameKey.in.includes(r.nameKey) && r.fetchedAt >= where.fetchedAt.gte),
      upsert: async ({ where, create }: { where: { nameKey: string }; create: Row }) => { const i = rows.findIndex((r) => r.nameKey === where.nameKey); if (i >= 0) rows[i] = create; else rows.push(create); },
      deleteMany: async ({ where }: { where: { fetchedAt: { lt: Date } } }) => { const before = rows.length; rows.splice(0, rows.length, ...rows.filter((r) => !(r.fetchedAt < where.fetchedAt.lt))); return { count: before - rows.length }; },
      count: async ({ where }: Fresh) => rows.filter((r) => where.nameKey.in.includes(r.nameKey) && r.fetchedAt >= where.fetchedAt.gte).length
    }
  };
}
const client = (guilds: Record<string, string | null>, seen: string[] = []) => ({
  fetchForeverCharacterBasics: async (slug: string) => { seen.push(slug); return slug in guilds ? { id: null, name: slug.split("-")[0]!, level: 30, className: null, race: null, gender: null, faction: null, guild: guilds[slug] ?? null } : null; }
}) as never;

describe("guilds from Blizzard's Armory", () => {
  it("asks only full names it has no fresh answer for, caches the answer (guild or none) and respects the per-call cap", async () => {
    const db = cache([{ nameKey: "milk sláp", name: "Milk Sláp", guild: "BIack Sabbath", fetchedAt: new Date(NOW.getTime() - DAY) },
      { nameKey: "old one", name: "Old One", guild: "Stale", fetchedAt: new Date(NOW.getTime() - 8 * DAY) }]);
    const seen: string[] = [];
    const out = await armoryGuildsOf(db as never, client({ "zaraveil-thesoulbound": "Never Say Die Records", "old-one": null }, seen), ["Milk Sláp", "Zaraveil Thesoulbound", "Old One", "Solo", "Third Person"], { now: NOW, maxFetch: 2 });
    expect(seen).toEqual(["zaraveil-thesoulbound", "old-one"]);
    expect(out.get("milk sláp")).toBe("BIack Sabbath");
    expect(out.get("zaraveil thesoulbound")).toBe("Never Say Die Records");
    expect(out.get("old one")).toBeNull();
    expect(out.has("third person")).toBe(false);
    expect(db.rows.find((r) => r.nameKey === "old one")).toMatchObject({ guild: null, fetchedAt: NOW });
  });

  it("does not take a profile whose name starts differently (a slug collision)", async () => {
    const db = cache();
    const odd = { fetchForeverCharacterBasics: async () => ({ id: null, name: "Someone", level: 1, className: null, race: null, gender: null, faction: null, guild: "Wrong" }) } as never;
    expect((await armoryGuildsOf(db as never, odd, ["Aye Bee"], { now: NOW })).get("aye bee")).toBeNull();
  });

  it("the scheduled pass forgets old answers, clears stale Armory-filled rows and fills recent rows with no guild", async () => {
    const db = cache([{ nameKey: "gone guy", name: "Gone Guy", guild: "X", fetchedAt: new Date(NOW.getTime() - 31 * DAY) }]);
    const players: Player[] = [
      { id: "p1", character: "Zaraveil", displayName: "Zaraveil Thesoulbound", guild: null, armoryGuildAt: null },
      { id: "p2", character: "Solo", displayName: null, guild: null, armoryGuildAt: null },
      { id: "p3", character: "Stale Row", displayName: null, guild: "Old", armoryGuildAt: new Date(NOW.getTime() - 40 * DAY) }
    ];
    const publicRunPlayer = {
      updateMany: async ({ where, data }: Update) => {
        const stale = where.armoryGuildAt;
        const hit = players.filter((p) => stale ? (p.armoryGuildAt && p.armoryGuildAt < stale.lt) : (where.id!.in.includes(p.id) && p.guild === null));
        hit.forEach((p) => Object.assign(p, data));
        return { count: hit.length };
      },
      findMany: async () => players.filter((p) => p.guild === null).map(({ id, character, displayName }) => ({ id, character, displayName }))
    };
    const result = await fillArmoryGuilds({ ...db, publicRunPlayer } as never, client({ "zaraveil-thesoulbound": "Never Say Die Records" }), NOW);
    expect(result).toMatchObject({ forgotten: 1, cleared: 1, filled: 1 });
    expect(players[0]).toMatchObject({ guild: "Never Say Die Records", armoryGuildAt: NOW });
    expect(players[1]!.guild).toBeNull();
    expect(players[2]).toMatchObject({ guild: null, armoryGuildAt: null });
  });

  it("the run card takes the Armory's guild before other uploads' guess", async () => {
    const db = { ...cache(), publicRunPlayer: { findMany: async () => [{ character: "Milk Sláp", displayName: null, guild: "From uploads" }, { character: "Zaraveil Thesoulbound", displayName: null, guild: "From uploads" }] } };
    const details = [{ character: "Zaraveil Thesoulbound", deaths: 0, presentSec: 1, points: 0 }, { character: "Milk Sláp", deaths: 0, presentSec: 1, points: 0 }];
    expect(await fillKnownGuilds(db as never, [{ playerDetails: details }], NOW, client({ "zaraveil-thesoulbound": "Never Say Die Records" }))).toBe(2);
    expect(details.map((d) => (d as { guild?: string }).guild)).toEqual(["Never Say Die Records", "From uploads"]);
  });
});
