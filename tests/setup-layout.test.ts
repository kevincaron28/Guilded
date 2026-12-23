import { describe, expect, it } from "vitest";
import { CATEGORY_NAMES, WOW_HUB_CHANNELS, categoryNames, channelSpec, looseChannelName } from "../src/setup-names.js";

// Québec Gold's layout is the standard for a new server (owner, 11 December 2026).
describe("setup layout like Québec Gold", () => {
  it("puts every board in one leaderboards category", () => {
    for (const field of ["weeklyReportChannelId", "dungeonLeaderboardChannelId", "dungeonChannelId"] as const) expect(channelSpec(field, "fr").category).toBe("boards");
    expect(CATEGORY_NAMES.fr.boards).toContain("Classements");
  });
  it("puts sign-ups and the group finder in WoW chat, the invite channel in WoW info, announcements with the guide", () => {
    expect(channelSpec("raidSignupChannelId", "fr").category).toBe("raid");
    expect(channelSpec("dungeonSignupChannelId", "fr").category).toBe("raid");
    expect(channelSpec("inviteChannelId", "fr").category).toBe("info");
    expect(channelSpec("notifyChannelId", "fr").category).toBe("guild");
  });
  it("still finds the categories older versions made", () => {
    expect(categoryNames("raid")).toEqual(expect.arrayContaining(["⚔️ Raiding", "⚔️ Raids WoW"]));
    expect(categoryNames("dungeon")).toEqual(expect.arrayContaining(["🏰 Dungeons", "🏰 Donjons"]));
  });
  it("matches existing channels with emoji or separators, so nothing is duplicated", () => {
    expect(looseChannelName("📢・wow-annonces")).toBe(looseChannelName("wow-annonces"));
    expect(looseChannelName("⚔Raid 1")).toBe(looseChannelName("Raid 1"));
    expect(looseChannelName("🎙Guilde WoW")).toBe(looseChannelName("Guilde WoW"));
  });
  it("has the info, chat and voice channels with distinct names in each language", () => {
    for (const lang of ["en", "fr"] as const) {
      const names = WOW_HUB_CHANNELS.map((spec) => looseChannelName(spec[lang]));
      expect(new Set(names).size).toBe(names.length);
    }
    expect(WOW_HUB_CHANNELS.filter((spec) => spec.voice).length).toBe(6);
    expect(WOW_HUB_CHANNELS.find((spec) => spec.fr === "Officier WoW")?.access).toBe("officers");
  });
  it("no longer makes the channels Québec Gold archived or deleted in December 2026", () => {
    const made = WOW_HUB_CHANNELS.map((spec) => spec.fr);
    for (const gone of ["infos-wow", "chat-raids", "wow-leveling", "wow-question-aide", "wow-pvp", "Raid 2", "Donjons 3"]) expect(made).not.toContain(gone);
    for (const kept of ["wow-annonces", "wow-règles", "wow-patch-notes", "chat-wow", "chat-guilde", "Guilde WoW", "Raid 1", "Donjons 1", "Donjons 2", "PvP"]) expect(made).toContain(kept);
  });
});
