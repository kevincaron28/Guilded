import { describe, expect, it, vi } from "vitest";
import { CharacterNeededError, officerCharacterText, ownedSignupCharacter } from "../src/services/signup-character.js";
import { buildSignupEmbed } from "../src/services/signup-embed.js";
import { channelSpec, categoryNames } from "../src/setup-names.js";
import { PermissionFlagsBits as F } from "discord.js";
import { reportChannelOverwrites } from "../src/services/report-channel-permissions.js";
import { isMemberAnswer } from "../src/services/error-report.js";

describe("character identities in signups", () => {
  it("classifies bilingual missing and ambiguous character responses as expected validation", async () => {
    for (const rows of [[], [{ id: "a", name: "Ann", realm: "A" }, { id: "b", name: "Ann", realm: "B" }]]) {
      const db = { character: { findMany: vi.fn().mockResolvedValue(rows) } };
      const error = await ownedSignupCharacter(db as never, "g", "m").catch(error => error);
      expect(error).toBeInstanceOf(Error);
      expect(error.message.length).toBeGreaterThan(200);
      expect(isMemberAnswer(error)).toBe(true);
    }
    const dbError = new TypeError("Database failure");
    const db = { character: { findMany: vi.fn().mockRejectedValue(dbError) } };
    const error = await ownedSignupCharacter(db as never, "g", "m").catch(error => error);
    expect(error).toBe(dbError);
    expect(isMemberAnswer(error)).toBe(false);
  });
  it("tells a player with no character from a name that isn't theirs, so an officer reads which one it is", async () => {
    const reason = async (rows: unknown[], value?: string) => {
      const error = await ownedSignupCharacter({ character: { findMany: vi.fn().mockResolvedValue(rows) } } as never, "g", "m", value).catch((caught: unknown) => caught);
      return error instanceof CharacterNeededError ? error.reason : error;
    };
    const ann = { id: "a", name: "Ann", realm: "A" };
    expect(await reason([])).toBe("none");
    expect(await reason([], "Ann")).toBe("none");
    expect(await reason([ann], "Bob")).toBe("unmatched");
    expect(await reason([ann, { ...ann, id: "b", realm: "B" }], "Ann")).toBe("ambiguous");
    expect(officerCharacterText("Daisuke", "none")).toMatch(/^Daisuke has no linked character yet[\s\S]*Daisuke n'a pas encore/);
    expect(officerCharacterText("Daisuke", "unmatched")).toMatch(/Daisuke's own linked characters/);
  });
  const characters = [{ id: "a", name: "Ann", realm: "Quebec", memberId: "m" }, { id: "b", name: "Ann", realm: "Toronto", memberId: "m" }];
  const findMany = vi.fn().mockResolvedValue(characters);
  const database = { character: { findMany } };
  it("uses an owned ID or an unambiguous name and realm, never another player's character", async () => {
    expect((await ownedSignupCharacter(database as never, "g", "m", "b")).realm).toBe("Toronto");
    expect((await ownedSignupCharacter(database as never, "g", "m", "Ann-Quebec")).id).toBe("a");
    await expect(ownedSignupCharacter(database as never, "g", "m", "Ann")).rejects.toThrow(/Name the character and its realm\..*royaume/);
    await expect(ownedSignupCharacter(database as never, "g", "m", "foreign")).rejects.toThrow(/Choisis ton personnage/);
    // English guilds read it too: the services that throw it do not know the guild's language.
    await expect(ownedSignupCharacter(database as never, "g", "m")).rejects.toThrow(/^Pick one of your linked characters.* \/ Choisis ton personnage/);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId: "m", member: { guildId: "g" } } }));
  });
  it("marks only the primary character or an approved backup as belonging to the core", () => {
    const input = { lang: "fr" as const, raid: { id: "r", title: "Raid", description: null, status: "PLANNED" as const, scheduledAt: new Date(), tankLimit: null, healerLimit: null, dpsLimit: null },
      core: { name: "Alpha", members: [{ memberId: "m", characterId: "main", backupCharacterIds: ["backup"], displayName: "Main", role: "DPS" as const, bench: false }] },
      signups: [{ memberId: "m", characterId: "unlisted-alt", displayName: "Alt — Quebec", role: "DPS" as const, status: "SIGNED_UP" }] };
    expect(buildSignupEmbed(input).data.fields?.find(field => field.name.startsWith("⚔️"))?.value).toBe("Alt — Quebec");
    for (const characterId of ["main", "backup"]) {
      expect(buildSignupEmbed({ ...input, signups: [{ ...input.signups[0]!, characterId }] }).data.fields?.find(field => field.name.startsWith("⚔️"))?.value).toBe("⭐ Alt — Quebec");
    }
  });
  it("gives the WoW weekly report a managed read-only destination and recognizes the previous raid category", () => {
    expect(channelSpec("weeklyReportChannelId", "fr")).toMatchObject({ name: "bilan-hebdo-wow", access: "readonly", category: "boards" });
    expect(categoryNames("raid")).toContain("⚔️ Raids");
    expect(categoryNames("raid")).toContain("⚔️ Raids WoW");
  });
  it("preserves game visibility without copying open discussion permissions into the report", () => {
    const result = reportChannelOverwrites([{ id: "guild", type: 0, allow: 0n, deny: F.ViewChannel }, { id: "wow", type: 0, allow: F.ViewChannel | F.ReadMessageHistory | F.SendMessages, deny: 0n }], "guild", ["officer"]);
    expect(result.find(o => o.id === "guild")!.deny & F.ViewChannel).toBe(F.ViewChannel);
    expect(result.find(o => o.id === "guild")!.deny & F.SendMessages).toBe(F.SendMessages);
    expect(result.find(o => o.id === "wow")!.allow & F.SendMessages).toBe(0n);
    expect(result.find(o => o.id === "wow")!.allow & F.ViewChannel).toBe(F.ViewChannel);
    expect(result.find(o => o.id === "officer")!.allow).toBe(F.SendMessages);
  });
});

describe("an officer adding someone else to a core", () => {
  const rows = [
    { id: "a", name: "Lebowski", realm: "Doomhowl", isMain: true },
    { id: "b", name: "Holyroller", realm: "Doomhowl", isMain: false },
    { id: "c", name: "Dude", realm: "Soulseeker", isMain: false }
  ];
  const database = { character: { findMany: vi.fn().mockResolvedValue(rows) } };
  it("takes the core's realm, then the main, instead of refusing a linked player", async () => {
    expect((await ownedSignupCharacter(database as never, "g", "m", undefined, { realm: "Soulseeker" })).id).toBe("c");
    expect((await ownedSignupCharacter(database as never, "g", "m", undefined, { realm: "Doomhowl" })).id).toBe("a");
    expect((await ownedSignupCharacter(database as never, "g", "m", undefined, { realm: null })).id).toBe("a");
    expect((await ownedSignupCharacter(database as never, "g", "m", "Holyroller", { realm: null })).id).toBe("b");
  });
  it("still asks a member signing up themselves, and names the choices", async () => {
    await expect(ownedSignupCharacter(database as never, "g", "m")).rejects.toThrow(/royaume\. \(Lebowski \(Doomhowl\), Holyroller \(Doomhowl\), Dude \(Soulseeker\)\)/);
  });
  it("takes the highest level when no main was picked, and a picked main over a higher alt", async () => {
    const levels = [
      { id: "low", name: "Lebowski", realm: "WoW Forever", isMain: true, level: 11, mainChosenAt: null },
      { id: "high", name: "Lebowski Holyroller", realm: "WoW Forever", isMain: false, level: 55, mainChosenAt: null }
    ];
    const byLevel = { character: { findMany: vi.fn().mockResolvedValue(levels) } };
    expect((await ownedSignupCharacter(byLevel as never, "g", "m", undefined, { realm: null })).id).toBe("high");
    const picked = { character: { findMany: vi.fn().mockResolvedValue(levels.map(row => row.id === "low" ? { ...row, mainChosenAt: new Date() } : row)) } };
    expect((await ownedSignupCharacter(picked as never, "g", "m", undefined, { realm: null })).id).toBe("low");
  });
});
