import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { ACHIEVEMENTS, achievementGameVisible, type AchievementDef } from "../src/services/achievements-catalogue.js";
import { badgeInner, badgeSvg } from "../src/services/achievement-badges.js";
import { DELETE_CONFIRM_WORD, deleteMyDataByCredential } from "../src/services/data-deletion.js";
import { createMemberData } from "../src/services/member-data.js";
import { poeTrackingEnabled } from "../companion/active-games.mjs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Delete my data: companion credential flow", () => {
  function db(found: "guild" | "personal" | "none") {
    const tx = { member: { findMany: vi.fn(async () => [{ id: "m1" }]), update: vi.fn(async () => ({})) } } as Record<string, unknown>;
    for (const name of ["webAccount", "communityBadgeSharing", "publicProfileHidden", "bankDonationHidden", "supporter", "goldCandleAlert", "marketLedger", "streamAccount", "battlegroundReport", "battlegroundConsent", "memberAchievement", "dailyDungeonRun", "tcgAccount", "doNotInvite", "guildEnemy", "tcgCard", "tcgLog", "memberMilestone", "hardcoreCharacter", "recurringRecap", "groupAlert", "webAvailability", "poeLevelReached", "poeMapVisit", "guildMapSighting", "guildHelpCall", "reserveRequest", "worldPvpWeek", "worldPvpEvent", "characterPairing", "characterVerifyCode", "characterVerifyClaim", "mobileDelivery", "mobileDevice", "companionCredential", "character", "raidAllianceSignup", "raidAllianceAttendance"]) tx[name] = { deleteMany: vi.fn(async () => ({ count: 1 })) };
    tx["raidAllianceLoot"] = { updateMany: vi.fn(async () => ({ count: 0 })) };
    tx["character"] = { ...(tx["character"] as object), findMany: vi.fn(async () => []) };
    tx["supporterCode"] = { updateMany: vi.fn(async () => ({ count: 0 })) };
    tx["webAccount"] = { ...(tx["webAccount"] as object), findMany: vi.fn(async () => []) };
    tx["webEmailLogin"] = { findMany: vi.fn(async () => []) };
    tx["webEmailToken"] = { deleteMany: vi.fn(async () => ({ count: 0 })) };
    const client = {
      member: { findMany: vi.fn(async () => [{ id: "m1" }]) }, character: { findMany: vi.fn(async () => []) },
      companionCredential: { findFirst: vi.fn(async () => found === "guild" ? { member: { discordUserId: "111111111111111111" } } : null) },
      webCompanionCredential: { findFirst: vi.fn(async () => found === "personal" ? { account: { discordUserId: "222222222222222222" } } : null) },
      $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx))
    };
    return { client, tx, prisma: client as unknown as PrismaClient };
  }
  it("deletes nothing without the confirm word", async () => {
    const f = db("guild");
    expect(await deleteMyDataByCredential(f.prisma, "hash", "delete me")).toBe("confirm");
    expect(await deleteMyDataByCredential(f.prisma, "hash", undefined)).toBe("confirm");
    expect(f.client.$transaction).not.toHaveBeenCalled();
  });
  it("rejects an unknown or revoked credential before anything else", async () => {
    const f = db("none");
    expect(await deleteMyDataByCredential(f.prisma, "hash", DELETE_CONFIRM_WORD)).toBeNull();
    expect(f.client.$transaction).not.toHaveBeenCalled();
  });
  it("erases for a guild credential and for a personal one", async () => {
    for (const kind of ["guild", "personal"] as const) {
      const f = db(kind);
      expect(await deleteMyDataByCredential(f.prisma, "hash", ` ${DELETE_CONFIRM_WORD} `)).toMatchObject({ account: true });
      expect(f.client.$transaction).toHaveBeenCalledTimes(1);
    }
  });
  it("the companion no longer deletes anything itself: it links to the static deletion page, and the bot endpoint stays for released companions", () => {
    const main = read("companion-app/main.cjs"), html = read("companion-app/renderer/main.html");
    expect(main).not.toContain("deleteMyDataEverywhere");
    expect(main).not.toContain('registerIpc("delete-my-data"');
    expect(html).toContain("/delete-my-data/");
    expect(read("src/companion-api.ts")).toContain("deleteMyDataByCredential(");
  });
});

describe("Delete my data: the /me page", () => {
  const ctx = { t: (en: string) => en, lang: "en", csrf: "tok", account: { discordUserId: "1" } } as never;
  it("has no delete button or typed confirm field: deletion is the Discord command", async () => {
    const html = await createMemberData(async () => ({}) as never).meSection(ctx);
    expect(html).not.toContain('name="confirm"');
    expect(html).not.toContain("/me/data/delete");
  });
});

describe("PoE2 surfaces follow the active-games switch", () => {
  const poeDef = { ...ACHIEVEMENTS[0]!, id: "poe2-test", game: "poe2" } as AchievementDef;
  it("badges for poe2 are empty while tracking is off and draw when it is on (data is untouched)", () => {
    expect(poeTrackingEnabled([])).toBe(false);
    expect(achievementGameVisible(poeDef)).toBe(false);
    expect(badgeSvg(poeDef, true)).toBe("");
    expect(badgeInner(poeDef, true)).toBe("");
    expect(achievementGameVisible(poeDef, poeTrackingEnabled(["poe2"]))).toBe(true);
    expect(ACHIEVEMENTS.every(def => achievementGameVisible(def))).toBe(true);
  });
  it("the companion UI has no PoE2 or Diablo screen", () => {
    const html = read("companion-app/renderer/main.html");
    expect(html).not.toMatch(/PoE2|Path of Exile|Diablo/);
    for (const marker of ['data-page="poe"', 'id="page-poe"', 'id="poeSettings"', 'id="poeEnabled"']) expect(html, marker).not.toContain(marker);
  });
});
