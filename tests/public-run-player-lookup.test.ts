import { describe, expect, it, vi } from "vitest";
import { Prisma, type PrismaClient } from "../src/generated/prisma/client.js";
import { acceptedRunIdsForPlayers } from "../src/services/public-run-player-lookup.js";
import { prismaProfileStore } from "../src/services/player-profiles.js";

// 3 Dec 2026: profile and player pages looked players up with Prisma's insensitive equals (ILIKE), which no index serves.
// They now ask lower(character)/lower(realm), which "PublicRunPlayer_lower_character_realm_idx" answers.
type Sql = { strings: readonly string[]; values: unknown[] };
function capture(rows: { id: string }[] = []) {
  const calls: Sql[] = [];
  const $queryRaw = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => { calls.push(Prisma.sql(strings, ...values) as unknown as Sql); return rows; });
  return { calls, $queryRaw };
}
const text = (sql: Sql) => sql.strings.join("?").replace(/\s+/g, " ");

describe("indexed public run player lookup", () => {
  it("compares lower(character) and lower(realm), never ILIKE, and escapes LIKE wildcards in a prefix", async () => {
    const db = capture([{ id: "b" }, { id: "a" }]);
    const ids = await acceptedRunIdsForPlayers(db as unknown as PrismaClient, [
      { name: "Kev", realm: "Doomhowl", gameEdition: "forever" },
      { name: "50%_off ", realm: null, prefix: true }
    ], 50);
    expect(ids).toEqual(["b", "a"]);
    const sql = db.calls[0]!;
    expect(text(sql)).not.toMatch(/ILIKE/i);
    expect(text(sql)).toContain(`lower(p."character") = lower(?)`);
    expect(text(sql)).toContain(`lower(p."realm") = lower(?)`);
    expect(text(sql)).toContain(`lower(p."character") LIKE (lower(?) || '%') ESCAPE '\\'`);
    expect(text(sql)).toContain(`r.status = 'ACCEPTED'`);
    expect(text(sql)).toContain("ORDER BY r.\"endedAt\" DESC, r.id ASC LIMIT ?");
    expect(sql.values).toEqual(["Kev", "Doomhowl", "forever", "50\\%\\_off ", 50]);
  });

  it("asks nothing for no names", async () => {
    const db = capture();
    expect(await acceptedRunIdsForPlayers(db as unknown as PrismaClient, [])).toEqual([]);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });

  it("a profile reads its runs by the ids the index found", async () => {
    const db = capture([{ id: "r1" }]);
    const findMany = vi.fn(async () => []);
    const database = {
      ...db,
      publicProfileHidden: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
      webAccount: { findUnique: vi.fn(async () => ({ id: "p", discordUserId: "d", username: "me", displayName: null, characters: [{ name: "Kev", realm: "Forever" }] })) },
      character: { findMany: vi.fn(async () => []) },
      publicRun: { findMany }
    };
    await prismaProfileStore(database as unknown as PrismaClient, () => true).get("p");
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "ACCEPTED", id: { in: ["r1"] } } }));
    expect(db.calls[0]!.values).toEqual(["Kev", "Forever", "forever", 50]);
  });
});
