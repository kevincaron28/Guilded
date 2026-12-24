import { beforeEach, describe, expect, it, vi } from "vitest";
import { frenchTypography as fr } from "../src/fr-typography.js";
import { MessageFlags } from "discord.js";

const db = vi.hoisted(() => ({
  memberOnboarding: { findUnique: vi.fn(), upsert: vi.fn() },
  character: { count: vi.fn(), findMany: vi.fn() },
  professionSkill: { count: vi.fn() },
  raidSignup: { count: vi.fn() },
  characterVerifyCode: { upsert: vi.fn() },
  guild: { findUnique: vi.fn() },
  guildRankRole: { findMany: vi.fn() }
}));
vi.mock("../src/database.js", () => ({ prisma: db }));
vi.mock("../src/services/character-pairing.js", () => ({
  issueCharacterPairingCode: vi.fn().mockResolvedValue({ code: "ABCD-1234", expiresAt: new Date("2026-10-02T12:00:00Z") })
}));

import {
  checklistText, handleOnboardingInteraction, onboardingGuildService, onboardingIncomplete, runOnboardingNudges, welcomePanel
} from "../src/services/onboarding.js";
import { handleMemberJoin, welcomeGuildService } from "../src/services/housekeeping.js";
import { issueCharacterPairingCode } from "../src/services/character-pairing.js";

const HOUR = 60 * 60 * 1000;
const role = (id: string, name: string, permissions = 0n, managed = false) => ({ id, name, managed, permissions: { bitfield: permissions } });
const baseSettings = {
  language: "en", welcomeRoleIds: ["wow", "poe"], welcomeRolePrompt: null, rulesChannelId: "rules", rulesGate: true,
  applicantRoleId: "applicant", memberRoleId: "member", onboardingNudge: true, welcomeDelivery: "CHANNEL", welcomeChannelId: null, welcomeMessageTemplate: null
};

function fakeMember(held: string[] = [], extra: Record<string, unknown> = {}) {
  const has = new Set(held);
  return {
    id: "u1", user: { id: "u1", username: "Kev", bot: false },
    roles: {
      cache: { has: (id: string) => has.has(id) },
      add: vi.fn(async (target: string | { id: string }) => { has.add(typeof target === "string" ? target : target.id); }),
      remove: vi.fn(async (target: { id: string }) => { has.delete(target.id); })
    },
    send: vi.fn().mockResolvedValue(undefined),
    ...extra
  };
}

function fakeGuild(member: ReturnType<typeof fakeMember>, roles = [role("wow", "World of Warcraft"), role("poe", "Path of Exile 2")]) {
  const guild = {
    id: "g1", name: "Quebec Gold", memberCount: 1,
    roles: { cache: new Map(roles.map((entry) => [entry.id, entry])) },
    members: { fetch: vi.fn().mockResolvedValue(member), cache: new Map([[member.id, member]]) }
  };
  (member as unknown as { guild: unknown }).guild = guild;
  return guild;
}

function click(customId: string, guild: ReturnType<typeof fakeGuild>, values?: string[]) {
  return {
    customId, guild, user: { id: "u1" }, client: { guilds: { fetch: vi.fn().mockResolvedValue(guild) } },
    values: values ?? [], isStringSelectMenu: () => values !== undefined,
    deferReply: vi.fn(), deferUpdate: vi.fn(), editReply: vi.fn()
  };
}

const customIds = (payload: { components: { toJSON(): unknown }[] }) =>
  (payload.components[0]!.toJSON() as { components: { custom_id: string }[] }).components.map((component) => component.custom_id);

function useSettings(settings: Record<string, unknown>) {
  for (const service of [onboardingGuildService, welcomeGuildService]) {
    vi.spyOn(service, "ensureGuild").mockResolvedValue({ id: "db-g1" } as never);
    vi.spyOn(service, "getSettings").mockResolvedValue(settings as never);
    vi.spyOn(service, "ensureMember").mockResolvedValue({ id: "m1" } as never);
  }
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(issueCharacterPairingCode).mockClear();
  db.memberOnboarding.findUnique.mockReset().mockResolvedValue(null);
  db.memberOnboarding.upsert.mockReset().mockResolvedValue({});
  db.character.count.mockReset().mockResolvedValue(0);
  db.professionSkill.count.mockReset().mockResolvedValue(0);
  db.raidSignup.count.mockReset().mockResolvedValue(0);
  db.character.findMany.mockReset().mockResolvedValue([]);
  db.characterVerifyCode.upsert.mockReset().mockResolvedValue({ code: "ABCDEFGH" });
  db.guildRankRole.findMany.mockReset().mockResolvedValue([]);
  db.guild.findUnique.mockReset().mockResolvedValue({ officerSyncAt: new Date() });
});

describe("onboarding checklist", () => {
  it("shows optional progress without making professions or a first raid an access gate", () => {
    const progress = { rules: true, games: true, character: true, professions: false, firstRaid: false };
    expect(onboardingIncomplete(progress)).toBe(false);
    const text = checklistText(progress, "en", "Guild");
    expect(text).toContain("⬜ Share your professions (optional)");
    expect(text).toContain("⬜ Confirm your first raid signup (optional)");
    expect(text).toContain("Your Discord access is ready");
  });
  it("is incomplete while the rules or the games are open", () => {
    expect(onboardingIncomplete({ rules: false, games: true, character: true })).toBe(true);
    expect(onboardingIncomplete({ rules: true, games: false, character: true })).toBe(true);
    expect(onboardingIncomplete({ rules: true, games: true, character: false })).toBe(false);
  });

  it("lets addon-only members finish without a character link, including servers with no game roles", () => {
    expect(onboardingIncomplete({ rules: null, games: null, character: false })).toBe(false);
    expect(onboardingIncomplete({ rules: null, games: null, character: true })).toBe(false);
  });

  it("lists only the steps the server uses", () => {
    const text = checklistText({ rules: true, games: false, character: false }, "fr", "Quebec Gold");
    expect(text).toContain("✅ Lire et accepter les règles");
    expect(text).toContain("⬜ Choisir tes jeux");
    expect(text).toContain("facultatif; l'addon fonctionne seul");
    expect(checklistText({ rules: null, games: null, character: true }, "en", "QG")).not.toContain("rules");
  });

  it("builds a panel that names the rules channel", () => {
    const panel = welcomePanel({ welcomeRoleIds: ["wow"], rulesChannelId: "rules" }, { id: "g1", name: "QG" }, "fr");
    expect(panel.embeds[0]!.data.title).toBe("👋 Commence ici");
    expect(panel.embeds[0]!.data.description).toContain("<#rules>");
    expect(customIds(panel)).toEqual(["onboard:rules:g1", "onboard:games:g1", "onboard:pair:g1", "onboard:chat:g1", "onboard:steps:g1"]);
  });
});

describe("rules gate", () => {
  it("holds the applicant role back on join", async () => {
    const member = fakeMember();
    useSettings(baseSettings);
    await handleMemberJoin(fakeGuild(member) as never, member as never);
    expect(member.roles.add).not.toHaveBeenCalled();
  });

  it("gives the applicant role on join when the gate is off", async () => {
    const member = fakeMember();
    useSettings({ ...baseSettings, rulesGate: false });
    await handleMemberJoin(fakeGuild(member) as never, member as never);
    expect(member.roles.add).toHaveBeenCalledWith("applicant");
  });

  it("asks for the rules before a pairing code, but never before the games", async () => {
    const member = fakeMember();
    const guild = fakeGuild(member);
    useSettings(baseSettings);
    for (const action of ["pair", "companion"]) {
      const interaction = click(`onboard:${action}:g1`, guild);
      await handleOnboardingInteraction(interaction as never);
      const payload = interaction.editReply.mock.calls[0]![0];
      expect(payload.content).toContain("<#rules>");
      expect(customIds(payload)).toEqual(["onboard:accept:g1"]);
    }
    // Owner, 10 December 2026: a game picked before the rules still opens its channels.
    const pick = click("onboard:pick:g1", guild, ["wow"]);
    await handleOnboardingInteraction(pick as never);
    expect(member.roles.add).toHaveBeenCalled();
  });

  it("records the acceptance and gives the applicant role then", async () => {
    const member = fakeMember();
    const guild = fakeGuild(member);
    useSettings(baseSettings);
    const interaction = click("onboard:accept:g1", guild);
    await handleOnboardingInteraction(interaction as never);
    expect(db.memberOnboarding.upsert).toHaveBeenCalledTimes(1);
    expect(member.roles.add).toHaveBeenCalledWith("applicant", "Rules accepted");
    expect(interaction.editReply.mock.calls[0]![0].content).toContain("✅ Read and accept the rules");
  });

  it("does not turn a guild member back into an applicant", async () => {
    const member = fakeMember(["member"]);
    useSettings(baseSettings);
    await handleOnboardingInteraction(click("onboard:accept:g1", fakeGuild(member)) as never);
    expect(member.roles.add).not.toHaveBeenCalled();
  });

  // Owner, 24 December 2026: the applicant role on join, the member role for accepting the rules.
  describe("with a rules role", () => {
    const roles = [role("wow", "World of Warcraft"), role("poe", "Path of Exile 2"), role("community", "Membre")];
    const settings = { ...baseSettings, rulesGate: false, memberRoleId: null, rulesRoleId: "community" };

    it("gives only the applicant role on join to someone new", async () => {
      const member = fakeMember();
      useSettings(settings);
      await handleMemberJoin(fakeGuild(member, roles) as never, member as never);
      expect(member.roles.add.mock.calls).toEqual([["applicant"]]);
    });

    it("gives both on join to someone who accepted before", async () => {
      db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: new Date() });
      const member = fakeMember();
      useSettings(settings);
      await handleMemberJoin(fakeGuild(member, roles) as never, member as never);
      expect(member.roles.add.mock.calls).toEqual([["community", "Rules already accepted"], ["applicant"]]);
    });

    it.each([["off", false, [["community", "Rules accepted"]]], ["on", true, [["applicant", "Rules accepted"], ["community", "Rules accepted"]]]])("gives it on acceptance with the gate %s", async (_label, rulesGate, calls) => {
      const member = fakeMember();
      useSettings({ ...settings, rulesGate });
      await handleOnboardingInteraction(click("onboard:accept:g1", fakeGuild(member, roles)) as never);
      expect(db.memberOnboarding.upsert).toHaveBeenCalledTimes(1);
      expect(member.roles.add.mock.calls).toEqual(calls);
    });

    it("keeps it on a second press", async () => {
      const member = fakeMember();
      const guild = fakeGuild(member, roles);
      useSettings(settings);
      await handleOnboardingInteraction(click("onboard:accept:g1", guild) as never);
      db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: new Date() });
      await handleOnboardingInteraction(click("onboard:accept:g1", guild) as never);
      expect(member.roles.add).toHaveBeenCalledTimes(1);
      expect(member.roles.remove).not.toHaveBeenCalled();
    });

    it("gives it on the rules button to someone who accepted before it was set", async () => {
      db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: new Date() });
      const member = fakeMember(["applicant"]);
      useSettings(settings);
      await handleOnboardingInteraction(click("onboard:rules:g1", fakeGuild(member, roles)) as never);
      expect(member.roles.add.mock.calls).toEqual([["community", "Rules already accepted"]]);
    });

    it.each([["is gone", []], ["has staff powers", [role("community", "Membre", 8n)]]])("gives nothing and says so when the role %s", async (_label, guildRoles) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const member = fakeMember();
      useSettings(settings);
      const interaction = click("onboard:accept:g1", fakeGuild(member, guildRoles));
      await handleOnboardingInteraction(interaction as never);
      expect(member.roles.add).not.toHaveBeenCalled();
      expect(interaction.editReply.mock.calls[0]![0].content).toContain("I couldn't give you your role");
    });
  });

  // Owner, 24 December 2026: someone who accepted the rules, left and came back stayed locked out of the community channels.
  describe("when the rules were accepted before", () => {
    beforeEach(() => { db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: new Date() }); });

    it("gives the applicant role back on join", async () => {
      const member = fakeMember();
      useSettings(baseSettings);
      await handleMemberJoin(fakeGuild(member) as never, member as never);
      expect(member.roles.add.mock.calls).toEqual([["applicant", "Rules already accepted"]]);
    });

    it("leaves a bot alone on join", async () => {
      const member = fakeMember([], { user: { id: "u1", username: "Robot", bot: true } });
      useSettings(baseSettings);
      await handleMemberJoin(fakeGuild(member) as never, member as never);
      expect(member.roles.add).not.toHaveBeenCalled();
    });

    it("gives the applicant role back on the rules button", async () => {
      const member = fakeMember();
      useSettings(baseSettings);
      const interaction = click("onboard:rules:g1", fakeGuild(member));
      await handleOnboardingInteraction(interaction as never);
      expect(member.roles.add.mock.calls).toEqual([["applicant", "Rules already accepted"]]);
      expect(interaction.editReply.mock.calls[0]![0].content).toContain("You already accepted the rules");
    });

    it("says so on the rules button when Discord refuses the role", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const member = fakeMember();
      member.roles.add.mockRejectedValue(new Error("Missing Permissions"));
      useSettings(baseSettings);
      const interaction = click("onboard:rules:g1", fakeGuild(member));
      await handleOnboardingInteraction(interaction as never);
      expect(interaction.editReply.mock.calls[0]![0].content).toContain("I couldn't give you your role");
    });

    it.each([["the applicant role", "applicant"], ["the Member role", "member"], ["a mapped rank role", "veteran"]])("changes nothing on the rules button for someone with %s", async (_label, held) => {
      db.guildRankRole.findMany.mockResolvedValue([{ discordRoleId: "veteran" }]);
      const member = fakeMember([held]);
      useSettings(baseSettings);
      await handleOnboardingInteraction(click("onboard:rules:g1", fakeGuild(member)) as never);
      expect(member.roles.add).not.toHaveBeenCalled();
    });
  });

  it("gives no role on the rules button before the rules are accepted", async () => {
    const member = fakeMember();
    useSettings(baseSettings);
    const interaction = click("onboard:rules:g1", fakeGuild(member));
    await handleOnboardingInteraction(interaction as never);
    expect(member.roles.add).not.toHaveBeenCalled();
    expect(customIds(interaction.editReply.mock.calls[0]![0])).toEqual(["onboard:accept:g1"]);
  });

  it("does not stop the welcome when the acceptance lookup fails on join", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.memberOnboarding.findUnique.mockRejectedValue(new Error("database down"));
    const member = fakeMember();
    useSettings(baseSettings);
    await expect(handleMemberJoin(fakeGuild(member) as never, member as never)).resolves.toBeUndefined();
    expect(member.roles.add).not.toHaveBeenCalled();
  });
});

describe("game menu and pairing", () => {
  const accepted = () => db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: new Date() });

  it("offers only harmless roles, with the held ones ticked", async () => {
    accepted();
    const member = fakeMember(["poe"]);
    const guild = fakeGuild(member, [role("wow", "World of Warcraft"), role("poe", "Path of Exile 2"), role("admin", "Admin", 8n)]);
    useSettings({ ...baseSettings, welcomeRoleIds: ["wow", "poe", "admin", "gone"] });
    const interaction = click("onboard:games:g1", guild);
    await handleOnboardingInteraction(interaction as never);
    const menu = interaction.editReply.mock.calls[0]![0].components[0].toJSON().components[0];
    expect(menu.options.map((option: { value: string; default?: boolean }) => [option.value, !!option.default])).toEqual([["wow", false], ["poe", true]]);
  });

  it("adds the ticked roles and removes the unticked ones", async () => {
    accepted();
    const member = fakeMember(["poe"]);
    const guild = fakeGuild(member);
    useSettings(baseSettings);
    const interaction = click("onboard:pick:g1", guild, ["wow", "admin"]);
    await handleOnboardingInteraction(interaction as never);
    expect(member.roles.add.mock.calls.map((call) => (call[0] as { id: string }).id)).toEqual(["wow"]);
    expect(member.roles.remove.mock.calls.map((call) => (call[0] as { id: string }).id)).toEqual(["poe"]);
    expect(interaction.editReply.mock.calls[0]![0].content).toContain("**World of Warcraft**");
    expect(interaction.deferUpdate).toHaveBeenCalledOnce();
  });

  it("shows addon-first character instructions privately without issuing a companion code", async () => {
    accepted();
    const member = fakeMember();
    useSettings(baseSettings);
    const interaction = click("onboard:pair:g1", fakeGuild(member));
    await handleOnboardingInteraction(interaction as never);
    const payload = interaction.editReply.mock.calls[0]![0];
    // The Windows app steps come first; the line to paste in game is the fallback second field.
    expect(payload.embeds[0].data.fields[0].value).toContain("**Sign in with Discord**");
    expect(payload.embeds[0].data.fields[1].value).not.toContain("/guilded verify");
    expect(payload.embeds[0].data.fields[1].value).toContain("DM me your character's full name");
    expect(issueCharacterPairingCode).not.toHaveBeenCalled();
    expect(interaction.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
    expect(interaction.deferReply.mock.invocationCallOrder[0]).toBeLessThan(interaction.guild.members.fetch.mock.invocationCallOrder[0]!);
  });

  it("explains guild chat and the Discord link privately, pointing at the invite channel when there is one", async () => {
    accepted();
    useSettings({ ...baseSettings, inviteChannelId: "inv1", inviteQueueEnabled: true });
    const withChannel = click("onboard:chat:g1", fakeGuild(fakeMember()));
    await handleOnboardingInteraction(withChannel as never);
    expect(withChannel.editReply.mock.calls[0]![0].content).toContain("<#inv1>");
    expect(withChannel.editReply.mock.calls[0]![0].content).toContain("Blizzard");
    useSettings({ ...baseSettings, inviteChannelId: null });
    const without = click("onboard:chat:g1", fakeGuild(fakeMember()));
    await handleOnboardingInteraction(without as never);
    expect(without.editReply.mock.calls[0]![0].content).toContain("/character link");
    expect(without.editReply.mock.calls[0]![0].content).not.toContain("<#");
  });

  it("shows a French member their existing main and alts before the code", async () => {
    accepted();
    const member = fakeMember();
    useSettings({ ...baseSettings, language: "fr" });
    db.character.findMany.mockResolvedValue([
      { name: "Ray", realm: "Forever", isMain: true },
      { name: "Other", realm: "Forever", isMain: false }
    ]);
    const interaction = click("onboard:pair:g1", fakeGuild(member));
    await handleOnboardingInteraction(interaction as never);
    const description = interaction.editReply.mock.calls[0]![0].embeds[0].data.description;
    expect(description).toContain(fr("Personnage principal : **Ray**"));
    expect(description).toContain(fr("Alt : **Other**"));
    const instructions = interaction.editReply.mock.calls[0]![0].embeds[0].data.fields[1].value;
    expect(instructions).not.toContain("/guilded verify");
    expect(instructions).toContain("confirmé à la prochaine synchronisation");
  });

  it("shows the companion steps without making a code, which only its own button issues", async () => {
    accepted();
    const member = fakeMember();
    useSettings(baseSettings);
    const interaction = click("onboard:companion:g1", fakeGuild(member));
    await handleOnboardingInteraction(interaction as never);
    const payload = interaction.editReply.mock.calls[0]![0];
    expect(payload.embeds[0].data.fields[1].value).not.toContain("/guilded verify");
    expect(payload.embeds[0].data.fields[0].value).toContain("**Sign in with Discord**");
    expect(issueCharacterPairingCode).not.toHaveBeenCalled();
    expect(payload.components[0].toJSON().components.at(-1)).toMatchObject({ custom_id: "onboard:paircode:g1" });
    expect(interaction.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });

    // A code only when the member asks for one, so no other prompt replaces it unused.
    const asked = click("onboard:paircode:g1", fakeGuild(member));
    await handleOnboardingInteraction(asked as never);
    expect(issueCharacterPairingCode).toHaveBeenCalledOnce();
    expect(asked.editReply.mock.calls[0]![0].content).toContain("```\nABCD-1234\n```");
  });

  it("keeps a held game checked when removing its role fails", async () => {
    accepted();
    const member = fakeMember(["poe"]);
    member.roles.remove.mockRejectedValue(new Error("Missing permissions"));
    useSettings(baseSettings);
    const interaction = click("onboard:pick:g1", fakeGuild(member), []);
    await handleOnboardingInteraction(interaction as never);
    const text = interaction.editReply.mock.calls[0]![0].content;
    expect(text).toContain("**Path of Exile 2**");
    expect(text).toContain("✅ Pick your games");
    expect(text).toContain("I couldn't change");
  });

  it("reports successful role changes even before Discord updates the original cache", async () => {
    accepted();
    const member = fakeMember();
    member.roles.add.mockResolvedValue(undefined);
    useSettings(baseSettings);
    const interaction = click("onboard:pick:g1", fakeGuild(member), ["wow"]);
    await handleOnboardingInteraction(interaction as never);
    expect(member.roles.cache.has("wow")).toBe(false);
    expect(interaction.editReply.mock.calls[0]![0].content).toContain("✅ Pick your games");
  });
});

describe("reminder", () => {
  const now = new Date("2026-10-02T12:00:00Z");
  const joined = (hoursAgo: number, extra: Record<string, unknown> = {}) => {
    const member = fakeMember([], { joinedTimestamp: now.getTime() - hoursAgo * HOUR, ...extra });
    return { member, client: { guilds: { cache: new Map([["g1", fakeGuild(member)]]) } } };
  };

  it("reminds once, a day after joining, and marks it before sending", async () => {
    const { member, client } = joined(30);
    useSettings(baseSettings);
    member.send.mockImplementation(async () => { expect(db.memberOnboarding.upsert).toHaveBeenCalledTimes(1); });
    expect(await runOnboardingNudges(client as never, now)).toBe(1);
    expect(customIds(member.send.mock.calls[0]![0])).toContain("onboard:rules:g1");
    db.memberOnboarding.findUnique.mockResolvedValue({ nudgedAt: now });
    expect(await runOnboardingNudges(client as never, now)).toBe(0);
  });

  it("leaves alone the too recent, the long-time members, the finished and the servers with it off", async () => {
    useSettings(baseSettings);
    for (const hours of [2, 200]) {
      const { member, client } = joined(hours);
      expect(await runOnboardingNudges(client as never, now)).toBe(0);
      expect(member.send).not.toHaveBeenCalled();
    }
    const done = joined(30);
    done.member.roles.cache.has = (id: string) => id === "wow";
    db.memberOnboarding.findUnique.mockResolvedValue({ rulesAcceptedAt: now });
    expect(await runOnboardingNudges(done.client as never, now)).toBe(0);
    db.memberOnboarding.findUnique.mockResolvedValue(null);
    useSettings({ ...baseSettings, onboardingNudge: false });
    expect(await runOnboardingNudges(joined(30).client as never, now)).toBe(0);
  });
});

describe("stop reminders button", () => {
  it("remembers the member's choice and answers without asking for the rules first", async () => {
    useSettings(baseSettings);
    const member = fakeMember();
    const interaction = click("onboard:stop:g1", fakeGuild(member));
    await handleOnboardingInteraction(interaction as never);
    expect(db.memberOnboarding.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ remindersStopped: true }), update: { remindersStopped: true }
    }));
    expect(interaction.editReply.mock.calls[0]![0].content).toContain("no more reminders");
  });
});
