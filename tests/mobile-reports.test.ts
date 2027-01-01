import { describe, expect, it, vi } from "vitest";
import { gankLogFor, guildHealthFor } from "../src/services/mobile-reports.js";
import { MOBILE_V1_ROUTES } from "../src/mobile-v1/index.js";

const NOW = new Date("2027-01-01T12:00:00Z");
const OLD = new Date("2026-06-01T00:00:00Z");
function db(over: Record<string, unknown> = {}) {
  return {
    guild: { findFirst: vi.fn().mockResolvedValue({ id: "g1" }) },
    member: { findFirst: vi.fn().mockResolvedValue({ guildId: "g1" }), findMany: vi.fn().mockResolvedValue([
      { createdAt: OLD, status: "ACTIVE", displayName: "tomas", discordUserId: "111222333", _count: { characters: 1 }, characters: [{ name: "Tomas", isMain: true, lastSeenAt: new Date("2026-11-02T20:00:00Z") }] },
      { createdAt: OLD, status: "ACTIVE", displayName: "kev", discordUserId: "444555666", _count: { characters: 1 }, characters: [{ name: "Kev", isMain: true, lastSeenAt: NOW }] }]) },
    character: { findMany: vi.fn().mockResolvedValue([{ className: "Mage", race: "Gnome", level: 60 }]) },
    application: { count: vi.fn().mockResolvedValue(2) },
    guildSettings: { findUnique: vi.fn().mockResolvedValue({ pvpGankLogEnabled: true, pvpEnemyListEnabled: true }) },
    guildHelpCall: { findMany: vi.fn().mockResolvedValue([{ character: "Borin", zone: "The Barrens", attackers: [{ name: "Slasher" }], calledAt: NOW, clearedAt: null }]) },
    worldPvpEvent: { findMany: vi.fn().mockResolvedValue([]) },
    guildEnemy: { findMany: vi.fn().mockResolvedValue([{ name: "Slasher", note: "camps", approved: true, listed: true, status: "LISTED" }]) },
    ...over
  } as never;
}

describe("gank log and guild health on the phone", () => {
  it("gives a member the week's log and the list", async () => {
    const answer = await gankLogFor(db(), "user", "123456", () => true, NOW);
    expect(answer?.on).toEqual({ gankLog: true, enemies: true });
    expect(answer?.lines[0]).toMatchObject({ character: "Borin", zone: "The Barrens", attackers: [{ name: "Slasher" }] });
  });
  it("answers nothing to somebody outside the guild or a server Guilded does not serve", async () => {
    expect(await gankLogFor(db({ member: { findFirst: vi.fn().mockResolvedValue(null) } }), "user", "123456")).toBeNull();
    expect(await gankLogFor(db(), "user", "123456", () => false)).toBeNull();
    expect(await gankLogFor(db(), "user", "abc")).toBeNull();
  });
  it("lists who was not seen for 30 days, without any Discord id", async () => {
    const answer = await guildHealthFor(db(), "123456", NOW);
    expect(answer).toMatchObject({ members: 2, openApplications: 2, inactiveTotal: 1, inactive: [{ name: "Tomas", member: "tomas", lastSeen: "2026-11-02T20:00:00.000Z" }] });
    expect(JSON.stringify(answer)).not.toMatch(/111222333|444555666/);
  });
  it("keeps guild health for officers: refused when Discord cannot confirm the role", async () => {
    const route = MOBILE_V1_ROUTES.find((row) => row.path === "/api/v1/me/guild-health")!;
    const fail = vi.fn(), ok = vi.fn();
    await route.handle({ prisma: db(), client: null, discordUserId: "user", url: new URL("https://x/api/v1/me/guild-health?guild=123456"), allows: () => true, ok, fail } as never);
    expect(fail).toHaveBeenCalledWith(403, expect.any(String));
    expect(ok).not.toHaveBeenCalled();
  });
});
