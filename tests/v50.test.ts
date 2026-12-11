import { ChannelType, Collection } from "discord.js";
import { frenchTypography as fr } from "../src/fr-typography.js";
import { describe, expect, it, vi } from "vitest";
import { PermissionFlagsBits } from "discord.js";
import { deleteCoreDiscord, guildViewerRoleIds, openCoreChannels, setupCoreDiscord } from "../src/services/core-channels.js";
import {
  activePollAnswer, aiMessages, applicationStatusAnswer, askAi, commandHelpAnswer, createAnswerLimiter, foldText, looksLikeActivePollQuestion,
  looksLikeApplicationStatusQuestion, looksLikeBankRequestQuestion, looksLikeBotHealthQuestion, looksLikeCommandHelpQuestion, looksLikeCraftRequestQuestion,
  looksLikeLootRulesQuestion, looksLikeMyCharactersQuestion, looksLikeOpenGroupsQuestion, looksLikePersonalStandingQuestion, looksLikeQuestion,
  looksLikeScheduleQuestion, lootRulesAnswer, matchFaq, myBankRequestAnswer, myCharactersAnswer, myCraftRequestAnswer,
  openGroupsAnswer, parseTriggers, personalStandingAnswer, scheduleAnswer, USER_COOLDOWN_MS
} from "../src/services/answers.js";
import { botHealthAnswer } from "../src/services/bot-messages.js";
import { buildGuildedReference } from "../src/services/guilded-reference.js";
import { alertRecipients, dungeonLevelsFromTitle, fitsGroup, parseLevelRange, rolesFromTitle, type AlertGroup } from "../src/services/group-alerts.js";

// 5.0 on Discord: core channels made and deleted with the core; group alerts; the answer channel.

type FakeChannel = {
  id: string; name: string; type: ChannelType; parentId: string | null;
  created?: { id: string; allow?: bigint[]; deny?: bigint[] }[];
  overwrites: Record<string, Record<string, boolean>>;
  permissionOverwrites: { cache: Collection<string, { id: string }>; edit: (id: string, value: Record<string, boolean>) => Promise<void> };
  edit: (value: { parent?: string | null }) => Promise<void>;
  delete: () => Promise<void>;
};

function fakeGuild(options: { canManageRoles?: boolean; openServer?: boolean } = {}) {
  let next = 1;
  const channels = new Collection<string, FakeChannel>();
  const roles = new Collection<string, { id: string; name: string; mentionable: boolean }>();
  const makeChannel = (name: string, type: ChannelType, parentId: string | null = null, overwriteIds: string[] = []): FakeChannel => {
    const id = `c${next++}`;
    const channel: FakeChannel = {
      id, name, type, parentId, overwrites: {},
      permissionOverwrites: {
        cache: new Collection(overwriteIds.map((overwriteId) => [overwriteId, { id: overwriteId, type: 0, allow: { has: () => false }, deny: { has: () => false } }])),
        edit: async (target, value) => { channel.overwrites[target] = { ...channel.overwrites[target], ...value }; }
      },
      edit: async (value) => { if ("parent" in value) channel.parentId = value.parent ?? null; },
      delete: async () => { channels.delete(id); }
    };
    channels.set(id, channel);
    return channel;
  };
  const guild = {
    id: "g",
    roles: {
      everyone: { id: "everyone", permissions: { has: () => options.openServer !== false } },
      cache: roles,
      fetch: async (id?: string) => {
        if (!id) return roles;
        const role = roles.get(id);
        return role ? { ...role, edit: async (value: { name: string; mentionable: boolean }) => { roles.set(id, { ...role, ...value }); }, setName: async () => undefined, delete: async () => { roles.delete(id); } } : null;
      },
      create: async ({ name }: { name: string }) => {
        if (options.canManageRoles === false) throw new Error("Missing Permissions");
        const role = { id: `r${next++}`, name, mentionable: true };
        roles.set(role.id, role);
        return role;
      }
    },
    members: { me: { id: "bot" } },
    channels: {
      cache: channels,
      fetch: async (id?: string) => (id ? channels.get(id) ?? null : channels),
      create: async ({ name, type, parent, permissionOverwrites }: { name: string; type: ChannelType; parent?: string; permissionOverwrites?: { id: string }[] }) => {
        const channel = makeChannel(name, type, parent ?? null, (permissionOverwrites ?? []).map((overwrite) => overwrite.id));
        channel.created = permissionOverwrites ?? [];
        return channel;
      }
    }
  };
  return { guild, channels, roles, makeChannel };
}

function fakeDatabase(core: Record<string, unknown>) {
  const row = { ...core };
  return {
    row,
    raidCore: {
      findMany: async () => [{ ...row }],
      findUniqueOrThrow: async () => ({ ...row }),
      findUnique: async () => ({ ...row }),
      update: async ({ data }: { data: Record<string, unknown> }) => { Object.assign(row, data); return { ...row }; }
    },
    raidCoreMember: {}
  };
}

const baseCore = { id: "k1", name: "Tuesday MC", roleId: null, categoryId: null, rosterChannelId: null, lootChannelId: null, raidLogChannelId: null, rosterMessageId: "m-old", signupChannelId: null, chatChannelId: null, voiceChannelId: null, attendanceChannelId: null };

describe("core channels made with the core", () => {
  it("creates the role, the officer role, category and four text channels plus voice, and removes the roster left in the shared channel", async () => {
    const { guild, channels, roles } = fakeGuild();
    const database = fakeDatabase(baseCore);
    const removed: (string | null)[] = [];
    const result = await setupCoreDiscord(guild as never, database as never, "k1", async (messageId) => { removed.push(messageId); });
    expect(result.error).toBeUndefined();
    expect(result.created).toEqual(["⚔️ Tuesday MC", "#tuesday-mc-signups", "#tuesday-mc-journal", "#tuesday-mc-officiers", "#tuesday-mc-chat", "🔊 Tuesday MC"]);
    expect([...roles.values()].map((role) => role.name)).toEqual(["Tuesday MC", "Officier Tuesday MC"]);
    expect(channels.size).toBe(6);
    expect(database.row).toMatchObject({ categoryId: expect.any(String), chatChannelId: expect.any(String), attendanceChannelId: expect.any(String), rosterMessageId: null });
    expect(removed).toEqual(["m-old"]);
  });

  it("never throws: a missing Manage Roles permission comes back as the reason", async () => {
    const { guild, channels } = fakeGuild({ canManageRoles: false });
    const result = await setupCoreDiscord(guild as never, fakeDatabase(baseCore) as never, "k1", async () => undefined);
    expect(result.created).toEqual([]);
    expect(result.error).toContain("Manage Roles");
    expect(channels.size).toBe(0);
  });
});

describe("core Discord deletion", () => {
  it("deletes all five linked channels, additional category children, the category, its role and officer role, leaving other cores alone", async () => {
    const { guild, channels, roles, makeChannel } = fakeGuild();
    const database = fakeDatabase(baseCore);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const extra = makeChannel("core-plans", ChannelType.GuildText, database.row["categoryId"] as string);
    // A linked channel moved outside the category must still be deleted.
    channels.get(database.row["lootChannelId"] as string)!.parentId = null;
    const other = makeChannel("other-core-chat", ChannelType.GuildText);
    roles.set("other-role", { id: "other-role", name: "Other Core", mentionable: true });
    expect(await deleteCoreDiscord(guild as never, database.row as never)).toEqual({ removed: 9, failed: [] });
    expect(channels.has(extra.id)).toBe(false);
    expect([...channels.keys()]).toEqual([other.id]);
    expect([...roles.keys()]).toEqual(["other-role"]);
  });

  it("keeps the category and role after a channel fails and succeeds on retry", async () => {
    const { guild, channels, roles } = fakeGuild();
    const database = fakeDatabase(baseCore);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const chat = channels.get(database.row["chatChannelId"] as string)!;
    const remove = chat.delete;
    chat.delete = vi.fn().mockRejectedValue(new Error("Missing Permissions"));
    expect(await deleteCoreDiscord(guild as never, database.row as never)).toEqual({ removed: 4, failed: [`channel ${chat.id}`] });
    expect(channels.has(database.row["categoryId"] as string)).toBe(true);
    expect(roles.has(database.row["roleId"] as string)).toBe(true);
    chat.delete = remove;
    expect(await deleteCoreDiscord(guild as never, database.row as never)).toEqual({ removed: 4, failed: [] });
    expect(channels.size).toBe(0);
    expect(roles.size).toBe(0);
  });

  it("reports failed category discovery without losing any cleanup targets", async () => {
    const { guild, channels } = fakeGuild();
    const database = fakeDatabase(baseCore);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    guild.channels.fetch = vi.fn().mockRejectedValue(new Error("Network unavailable"));
    expect(await deleteCoreDiscord(guild as never, database.row as never)).toEqual({ removed: 0, failed: [`channels in category ${database.row["categoryId"]}`] });
    expect(channels.size).toBe(6);
  });

  it("reports role permission failures and tolerates already deleted channels/roles", async () => {
    const { guild, channels, roles, makeChannel } = fakeGuild();
    const chat = makeChannel("old-chat", ChannelType.GuildText);
    const core = { ...baseCore, roleId: "old-role", chatChannelId: chat.id, signupChannelId: "gone" };
    guild.channels.fetch = vi.fn(async (id?: string) => {
      if (id === "gone") throw { code: 10003 };
      return (id ? channels.get(id) ?? null : channels) as never;
    });
    guild.roles.fetch = vi.fn().mockRejectedValue({ code: 50013 });
    expect(await deleteCoreDiscord(guild as never, core)).toEqual({ removed: 1, failed: ["role old-role"] });
    guild.roles.fetch = vi.fn().mockRejectedValue({ code: 10011 });
    expect(await deleteCoreDiscord(guild as never, core)).toEqual({ removed: 0, failed: [] });
    expect(channels.size).toBe(0);
    expect(roles.size).toBe(0);
  });

  it("reports fetch failures for linked channels instead of treating them as deleted", async () => {
    const { guild } = fakeGuild();
    guild.channels.fetch = vi.fn().mockRejectedValue({ code: 50001 });
    expect(await deleteCoreDiscord(guild as never, { ...baseCore, chatChannelId: "inaccessible" })).toEqual({ removed: 0, failed: ["channel inaccessible"] });
  });
});

describe("group alerts: who gets pinged for a new group", () => {
  const group: AlertGroup = { kind: "DUNGEON", minLevel: 55, maxLevel: 60, rolesNeeded: ["HEALER"], leaderDiscordId: "lead" };
  const person = (id: string, over: Partial<{ kinds: string[]; roles: string[]; levels: (number | null)[] }> = {}) =>
    ({ discordUserId: id, kinds: ["DUNGEON"], roles: [], levels: [58], ...over });

  it("pings opted-in members whose kind, level and role fit, never the leader", () => {
    const recipients = alertRecipients(group, [
      person("fits"),
      person("healer", { roles: ["HEALER", "DPS"] }),
      person("tankOnly", { roles: ["TANK"] }),
      person("tooLow", { levels: [30] }),
      person("altFits", { levels: [22, 57] }),
      person("unknownLevel", { levels: [null] }),
      person("pvpOnly", { kinds: ["PVP"] }),
      person("lead")
    ]);
    expect(recipients).toEqual(["fits", "healer", "altFits", "unknownLevel"]);
  });

  it("ignores roles for kinds without role slots, and levels when the group has none", () => {
    expect(fitsGroup({ ...group, kind: "PVP" }, person("x", { kinds: ["PVP"], roles: ["TANK"] }))).toBe(true);
    expect(fitsGroup({ ...group, minLevel: null, maxLevel: null }, person("x", { levels: [12] }))).toBe(true);
  });

  it("skips members already pinged through the kind's LFG role, and caps the mentions", () => {
    expect(alertRecipients(group, [person("a"), person("b")], new Set(["a"]))).toEqual(["b"]);
    const many = Array.from({ length: 60 }, (_, i) => person(`p${i}`));
    expect(alertRecipients(group, many)).toHaveLength(40);
  });

  it("guesses the level range from the dungeon in the title, in English or French", () => {
    expect(dungeonLevelsFromTitle("Strat UD tonight need heal")).toEqual({ min: 58, max: 60 });
    expect(dungeonLevelsFromTitle("Mortemines ce soir")).toEqual({ min: 17, max: 26 });
    expect(dungeonLevelsFromTitle("Upper Blackrock Spire run")).toEqual({ min: 58, max: 60 });
    expect(dungeonLevelsFromTitle("Donjon d'Ombrecroc")).toEqual({ min: 22, max: 30 });
    expect(dungeonLevelsFromTitle("first quest run")).toBeNull();
  });

  it("reads the Levels box and the roles a title asks for", () => {
    expect(parseLevelRange("55-60")).toEqual({ min: 55, max: 60 });
    expect(parseLevelRange("60 à 55")).toEqual({ min: 55, max: 60 });
    expect(parseLevelRange("58+")).toEqual({ min: 58, max: 80 });
    expect(parseLevelRange("60")).toEqual({ min: 60, max: 60 });
    expect(parseLevelRange("soon")).toBeNull();
    expect(rolesFromTitle("Deadmines, need tank and healer")).toEqual(["TANK", "HEALER"]);
    expect(rolesFromTitle("BRD besoin d'un soigneur")).toEqual(["HEALER"]);
    expect(rolesFromTitle("Scholo tonight")).toEqual([]);
  });
});

describe("answer channel: officer answers", () => {
  const entries = [
    { id: "time", triggers: ["raid time", "quand raid"], answer: "Tuesday 8 pm" },
    { id: "loot", triggers: ["loot"], answer: "We use EPGP" },
    { id: "lootRules", triggers: ["loot rules"], answer: "See #rules" },
    { id: "apply", triggers: ["apply", "postuler"], answer: "Use /apply" }
  ];

  it("matches when the message has every word of a trigger, the most specific trigger winning", () => {
    expect(matchFaq(entries, "Hey, what TIME is the raid?")?.id).toBe("time");
    expect(matchFaq(entries, "Quand est le raid ce soir ?")?.id).toBe("time");
    expect(matchFaq(entries, "what are the loot rules")?.id).toBe("lootRules");
    expect(matchFaq(entries, "how does loot work")?.id).toBe("loot");
    expect(matchFaq(entries, "Comment postuler?")?.id).toBe("apply");
    expect(matchFaq(entries, "raiding is fun")).toBeNull();
    expect(matchFaq(entries, "??")).toBeNull();
  });

  it("reads triggers one per line or comma separated, folded, without duplicates", () => {
    expect(parseTriggers("Raid Time\nquand RAID, raid time;  x ; Équipe")).toEqual(["raid time", "quand raid", "equipe"]);
    expect(foldText("Où est l'Écran?")).toBe("ou est l ecran");
  });

  it("answers a member at most once per cooldown, and caps AI answers per guild per day", () => {
    let now = 0;
    const limiter = createAnswerLimiter(() => now);
    expect(limiter.allowUser("g:a")).toBe(true);
    expect(limiter.allowUser("g:a")).toBe(false);
    expect(limiter.allowUser("g:b")).toBe(true);
    now += USER_COOLDOWN_MS;
    expect(limiter.allowUser("g:a")).toBe(true);
    expect(limiter.allowAi("g", 2)).toBe(true);
    expect(limiter.allowAi("g", 2)).toBe(true);
    expect(limiter.allowAi("g", 2)).toBe(false);
    now += 86_400_000;
    expect(limiter.allowAi("g", 2)).toBe(true);
  });

  it("does not consume the cooldown or daily quota until an answer is recorded", () => {
    const limiter = createAnswerLimiter(() => 1_000);
    expect(limiter.canAnswerUser("g:a")).toBe(true);
    expect(limiter.canUseAi("g", 1)).toBe(true);
    expect(limiter.canAnswerUser("g:a")).toBe(true);
    expect(limiter.canUseAi("g", 1)).toBe(true);
    limiter.recordUserAnswer("g:a");
    limiter.recordAiAnswer("g");
    expect(limiter.canAnswerUser("g:a")).toBe(false);
    expect(limiter.canUseAi("g", 1)).toBe(false);
  });

  it("recognizes English and French help questions even without punctuation", () => {
    expect(looksLikeQuestion("how do I link my character", false)).toBe(true);
    expect(looksLikeQuestion("Comment utiliser la carte", false)).toBe(true);
    expect(looksLikeQuestion("help with the addon", false)).toBe(true);
    expect(looksLikeQuestion("I was raiding last night", false)).toBe(false);
    expect(looksLikeQuestion("anything", true)).toBe(true);
  });

  it("recognizes raid-timing questions but not unrelated raid chatter", () => {
    expect(looksLikeScheduleQuestion("raid night?")).toBe(true);
    expect(looksLikeScheduleQuestion("when is the next raid")).toBe(true);
    expect(looksLikeScheduleQuestion("quand est le raid ce soir")).toBe(true);
    expect(looksLikeScheduleQuestion("what's the core schedule")).toBe(true);
    expect(looksLikeScheduleQuestion("I was raiding last night")).toBe(false);
    expect(looksLikeScheduleQuestion("what are the raid loot rules")).toBe(false);
  });
});

describe("answer channel: raid-schedule fast path", () => {
  function fakeScheduleDatabase(options: { cores?: { name: string; schedule: string }[]; raids?: { title: string; scheduledAt: Date; core: { name: string } | null }[] } = {}) {
    return {
      raidCore: { findMany: async () => options.cores ?? [] },
      raid: { findMany: async () => options.raids ?? [] }
    };
  }

  it("returns null when the guild has no core schedule and no planned raid", async () => {
    const database = fakeScheduleDatabase();
    expect(await scheduleAnswer(database as never, "g1", "America/New_York", "en")).toBeNull();
  });

  it("lists each core's schedule and the next planned raids", async () => {
    const database = fakeScheduleDatabase({
      cores: [{ name: "Tuesday MC", schedule: "Tuesdays 8pm" }],
      raids: [{ title: "MC Week 3", scheduledAt: new Date("2025-01-07T20:00:00-05:00"), core: { name: "Tuesday MC" } }]
    });
    const answer = await scheduleAnswer(database as never, "g1", "America/New_York", "en", new Date("2025-01-01T00:00:00-05:00"));
    expect(answer).not.toBeNull();
    expect(answer).toContain("Raid schedule:");
    expect(answer).toContain("**Tuesday MC** — Tuesdays 8pm");
    expect(answer).toContain("Next raid:");
    expect(answer).toContain("MC Week 3 [Tuesday MC]");
  });

  it("answers in French when the guild's language is fr", async () => {
    const database = fakeScheduleDatabase({ cores: [{ name: "Coeur Mardi", schedule: "Mardis 20h" }] });
    const answer = await scheduleAnswer(database as never, "g1", "America/New_York", "fr");
    expect(answer).toContain(fr("Horaire de raid :"));
    expect(answer).toContain("**Coeur Mardi** — Mardis 20h");
  });
});

describe("answer channel: loot-rules fast path", () => {
  it("recognizes loot-rules questions but not unrelated loot chatter", () => {
    expect(looksLikeLootRulesQuestion("how does loot work")).toBe(true);
    expect(looksLikeLootRulesQuestion("epgp rules?")).toBe(true);
    expect(looksLikeLootRulesQuestion("comment fonctionne le loot")).toBe(true);
    expect(looksLikeLootRulesQuestion("nice loot last night")).toBe(false);
  });

  it("returns null without guild settings", () => {
    expect(lootRulesAnswer(null, "en")).toBeNull();
  });

  it("explains council loot with no numbers", () => {
    const answer = lootRulesAnswer({ lootMode: "COUNCIL", baseGp: 0, epgpDecayPercent: 0, epgpDecayIntervalHours: 0 }, "en");
    expect(answer).toBe("This guild uses council loot: officers decide who gets each drop. There is no bidding.");
  });

  it("explains the EPGP formula, adding decay only when it is enabled", () => {
    const noDecay = lootRulesAnswer({ lootMode: "EPGP", baseGp: 100, epgpDecayPercent: 0, epgpDecayIntervalHours: 0 }, "en");
    expect(noDecay).toContain("EP ÷ (GP + 100)");
    expect(noDecay).not.toContain("decay");

    const withDecay = lootRulesAnswer({ lootMode: "EPGP", baseGp: 100, epgpDecayPercent: 0.1, epgpDecayIntervalHours: 168 }, "en");
    expect(withDecay).toContain("decay by 10% every 168h");
    expect(withDecay).toContain("Check your own numbers with /epgp.");
  });
});

describe("answer channel: open-groups fast path", () => {
  function fakeGroupsDatabase(groups: { title: string; maxSize: number; signups: number }[] = []) {
    return {
      dungeonGroup: {
        findMany: async () => groups.map((g) => ({ title: g.title, maxSize: g.maxSize, _count: { signups: g.signups } }))
      }
    };
  }

  it("recognizes open-groups questions", () => {
    expect(looksLikeOpenGroupsQuestion("any groups open?")).toBe(true);
    expect(looksLikeOpenGroupsQuestion("des groupes ouverts?")).toBe(true);
    expect(looksLikeOpenGroupsQuestion("I joined a group yesterday")).toBe(false);
  });

  it("returns null when no group is open", async () => {
    expect(await openGroupsAnswer(fakeGroupsDatabase() as never, "g1", "en")).toBeNull();
  });

  it("lists open groups with their fill", async () => {
    const answer = await openGroupsAnswer(fakeGroupsDatabase([{ title: "Deadmines", maxSize: 5, signups: 3 }]) as never, "g1", "en");
    expect(answer).toContain("Open groups:");
    expect(answer).toContain("Deadmines (3/5)");
  });
});

describe("answer channel: active-poll fast path", () => {
  function fakePollDatabase(poll: { question: string; options: string[] } | null) {
    return { poll: { findFirst: async () => poll } };
  }

  it("recognizes active-poll questions", () => {
    expect(looksLikeActivePollQuestion("any poll open?")).toBe(true);
    expect(looksLikeActivePollQuestion("un sondage en cours?")).toBe(true);
    expect(looksLikeActivePollQuestion("I voted yesterday")).toBe(false);
  });

  it("returns null when no poll is open", async () => {
    expect(await activePollAnswer(fakePollDatabase(null) as never, "g1", "en")).toBeNull();
  });

  it("shows the open poll's question and options", async () => {
    const answer = await activePollAnswer(fakePollDatabase({ question: "Which raid next?", options: ["MC", "BWL"] }) as never, "g1", "en");
    expect(answer).toBe("Open poll: Which raid next? (MC, BWL)");
  });
});

describe("answer channel: personal EPGP fast path", () => {
  function fakeEpgpDatabase(sum: { epAmount: number | null; gpAmount: number | null }) {
    return { epgpTransaction: { aggregate: async () => ({ _sum: sum }) } };
  }

  it("recognizes personal-standing questions but not the general loot-rules ones", () => {
    expect(looksLikePersonalStandingQuestion("what's my ep")).toBe(true);
    expect(looksLikePersonalStandingQuestion("combien j'ai de gp")).toBe(true);
    expect(looksLikePersonalStandingQuestion("how does epgp work")).toBe(false);
  });

  it("returns null when the member has never earned or spent any EP/GP", async () => {
    const database = fakeEpgpDatabase({ epAmount: null, gpAmount: null });
    expect(await personalStandingAnswer(database as never, "m1", 0, "en")).toBeNull();
  });

  it("reports EP, GP and PR", async () => {
    const database = fakeEpgpDatabase({ epAmount: 100, gpAmount: 50 });
    const answer = await personalStandingAnswer(database as never, "m1", 0, "en");
    expect(answer).toBe("Your EPGP: EP 100, GP 50, PR 2.00.");
  });
});

describe("answer channel: my-characters fast path", () => {
  function fakeCharactersDatabase(characters: { name: string; className: string; level: number | null; isMain: boolean }[] = []) {
    return { character: { findMany: async () => characters } };
  }

  it("recognizes my-characters questions", () => {
    expect(looksLikeMyCharactersQuestion("what are my characters")).toBe(true);
    expect(looksLikeMyCharactersQuestion("mes personnages?")).toBe(true);
    expect(looksLikeMyCharactersQuestion("that character is strong")).toBe(false);
  });

  it("returns null when the member has none linked yet", async () => {
    expect(await myCharactersAnswer(fakeCharactersDatabase() as never, "m1", "en")).toBeNull();
  });

  it("lists characters, marking the main", async () => {
    const database = fakeCharactersDatabase([
      { name: "Thrall", className: "Shaman", level: 60, isMain: true },
      { name: "Thralt", className: "Warrior", level: 45, isMain: false }
    ]);
    const answer = await myCharactersAnswer(database as never, "m1", "en");
    expect(answer).toBe("Your characters: Thrall (60 Shaman, main), Thralt (45 Warrior)");
  });
});

describe("answer channel: application-status fast path", () => {
  function fakeApplicationDatabase(application: { status: string; character: string } | null) {
    return { application: { findFirst: async () => application } };
  }

  it("recognizes application-status questions", () => {
    expect(looksLikeApplicationStatusQuestion("what's my application status")).toBe(true);
    expect(looksLikeApplicationStatusQuestion("statut de ma candidature")).toBe(true);
    expect(looksLikeApplicationStatusQuestion("that guild accepted new recruits")).toBe(false);
  });

  it("returns null when the member has never applied", async () => {
    expect(await applicationStatusAnswer(fakeApplicationDatabase(null) as never, "m1", "en")).toBeNull();
  });

  it("reports each status in plain language", async () => {
    const cases: [string, string][] = [
      ["PENDING", "still pending review"], ["APPROVED", "approved"], ["TRIAL", "on trial"], ["REJECTED", "not accepted"]
    ];
    for (const [status, expected] of cases) {
      const answer = await applicationStatusAnswer(fakeApplicationDatabase({ status, character: "Thrall" }) as never, "m1", "en");
      expect(answer).toBe(`Your application for Thrall is ${expected}.`);
    }
  });
});

describe("answer channel: bank-request fast path", () => {
  function fakeBankDatabase(request: { item: string; quantity: number; status: string; reply: string | null } | null) {
    return { bankRequest: { findFirst: async () => request } };
  }

  it("recognizes bank-request questions", () => {
    expect(looksLikeBankRequestQuestion("where's my bank request")).toBe(true);
    expect(looksLikeBankRequestQuestion("ma demande de banque")).toBe(true);
    expect(looksLikeBankRequestQuestion("the bank is closed")).toBe(false);
  });

  it("returns null when the member has never made one", async () => {
    expect(await myBankRequestAnswer(fakeBankDatabase(null) as never, "m1", "en")).toBeNull();
  });

  it("reports the status, appending the officer's reply when present", async () => {
    const database = fakeBankDatabase({ item: "Thorium Bar", quantity: 20, status: "APPROVED", reply: "Pick it up next raid." });
    const answer = await myBankRequestAnswer(database as never, "m1", "en");
    expect(answer).toBe("Your bank request for Thorium Bar x20 is approved, waiting to be handed out. Pick it up next raid.");
  });

  it("omits the trailing note when there is no reply", async () => {
    const database = fakeBankDatabase({ item: "Thorium Bar", quantity: 20, status: "PENDING", reply: null });
    const answer = await myBankRequestAnswer(database as never, "m1", "en");
    expect(answer).toBe("Your bank request for Thorium Bar x20 is waiting for an officer.");
  });
});

describe("answer channel: craft-request fast path", () => {
  function fakeCraftDatabase(request: { item: string; quantity: number; status: string } | null) {
    return { craftRequest: { findFirst: async () => request } };
  }

  it("recognizes craft-request questions", () => {
    expect(looksLikeCraftRequestQuestion("is my craft request done")).toBe(true);
    expect(looksLikeCraftRequestQuestion("ma commande d'artisanat")).toBe(true);
    expect(looksLikeCraftRequestQuestion("that craft looks great")).toBe(false);
  });

  it("returns null when the member has never made one", async () => {
    expect(await myCraftRequestAnswer(fakeCraftDatabase(null) as never, "m1", "en")).toBeNull();
  });

  it("reports the status", async () => {
    const database = fakeCraftDatabase({ item: "Arcanite Rod", quantity: 1, status: "CLAIMED" });
    const answer = await myCraftRequestAnswer(database as never, "m1", "en");
    expect(answer).toBe("Your craft request for Arcanite Rod x1 is claimed by a crafter.");
  });
});

describe("answer channel: command-help fast path", () => {
  it("recognizes command-help questions", () => {
    expect(looksLikeCommandHelpQuestion("what commands does this bot have")).toBe(true);
    expect(looksLikeCommandHelpQuestion("quelles commandes existent")).toBe(true);
    expect(looksLikeCommandHelpQuestion("how do I use this bot")).toBe(true);
    expect(looksLikeCommandHelpQuestion("comment fonctionne ce bot")).toBe(true);
    expect(looksLikeCommandHelpQuestion("nice raid last night")).toBe(false);
  });

  it("always answers, pointing to /help", () => {
    const answer = commandHelpAnswer(false, "en");
    expect(answer).toContain("Use /help");
    expect(answer).not.toContain("/setup start");
  });

  it("adds an officer-only line about /setup and /mod faq", () => {
    const answer = commandHelpAnswer(true, "en");
    expect(answer).toContain("/setup start");
    expect(answer).toContain("/mod faq");
  });
});

describe("answer channel: bot-health fast path", () => {
  it("recognizes bot-health questions", () => {
    expect(looksLikeBotHealthQuestion("is the bot outdated")).toBe(true);
    expect(looksLikeBotHealthQuestion("are the pinned messages out of date")).toBe(true);
    expect(looksLikeBotHealthQuestion("le bot a besoin d'une mise a jour")).toBe(true);
    expect(looksLikeBotHealthQuestion("great raid tonight")).toBe(false);
  });

  it("reports everything current when no channels are configured", async () => {
    const guild = { channels: { fetch: async () => null } } as never;
    const database = { raidCore: { findMany: async () => [] } } as never;
    const settings = { guildId: "g1" } as never;
    const answer = await botHealthAnswer(guild, database, settings, "en", "craft guide text");
    expect(answer).toBe("Everything looks current: no outdated or missing bot messages found.");
  });

  it("lists missing bot messages with a fix hint", async () => {
    const channel = { isTextBased: () => true, messages: { fetchPinned: async () => new Collection() } };
    const guild = { channels: { fetch: async () => channel } } as never;
    const database = { raidCore: { findMany: async () => [] } } as never;
    const settings = { guildId: "g1", guideChannelId: "c1" } as never;
    const answer = await botHealthAnswer(guild, database, settings, "en", "craft guide text");
    expect(answer).toBe(
      "These bot messages need attention:\n• Pinned bot guide — missing\n• Pinned install post — missing\nAn officer can fix these: run /setup start, then press \"Update bot messages\"."
    );
  });
});

describe("answer channel: AI answers", () => {
  it("calls an OpenAI-compatible endpoint with the guild facts and returns its text", async () => {
    let sent: { url: string; body: { model: string; messages: { role: string; content: string }[] }; auth: string | undefined } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>)["Authorization"] };
      return new Response(JSON.stringify({ choices: [{ message: { content: " Raid is Tuesday. " } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const messages = aiMessages("Guild: Quebec Gold.\nNext raids:\n- MC: Tuesday", "When is raid?", "Guilded", "/raid create — Create a raid.");
    const answer = await askAi({ baseUrl: "https://ai.example/v1/", model: "m", apiKey: "k" }, messages, fetchImpl);
    expect(answer).toEqual({ answer: "Raid is Tuesday." });
    expect(sent!.url).toBe("https://ai.example/v1/chat/completions");
    expect(sent!.auth).toBe("Bearer k");
    expect(sent!.body.model).toBe("m");
    expect(sent!.body.messages[0]!.content).toContain("Guild: Quebec Gold.");
    expect(sent!.body.messages[0]!.content).toContain("Do not invent commands, options, permissions");
    expect(sent!.body.messages[0]!.content).toContain("/raid create");
  });

  it("classifies provider, network and malformed-response failures for a visible fallback", async () => {
    const failing = (async () => new Response("provider details are not logged", { status: 429 })) as unknown as typeof fetch;
    expect(await askAi({ baseUrl: "http://x", model: "m" }, [], failing)).toEqual({ answer: null, failure: { kind: "http", status: 429 } });
    const empty = (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as unknown as typeof fetch;
    expect(await askAi({ baseUrl: "http://x", model: "m" }, [], empty)).toEqual({ answer: null, failure: { kind: "empty-response" } });
    const malformed = (async () => new Response("not json", { status: 200 })) as unknown as typeof fetch;
    expect(await askAi({ baseUrl: "http://x", model: "m" }, [], malformed)).toEqual({ answer: null, failure: { kind: "invalid-response" } });
    const throwing = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await askAi({ baseUrl: "http://x", model: "m" }, [], throwing)).toEqual({ answer: null, failure: { kind: "network" } });
  });
});

describe("Guilded AI product reference", () => {
  it("includes the current slash command schema and the addon help essentials", () => {
    const command = {
      name: "raid",
      toJSON: () => ({
        name: "raid",
        description: "Raids and signups",
        options: [{
          type: 1,
          name: "create",
          description: "Create a raid",
          options: [{ name: "title", description: "Raid name", required: true }]
        }]
      })
    };
    const reference = buildGuildedReference([command]);
    expect(reference).toContain("/raid — Raids and signups");
    expect(reference).toContain("/raid create — Create a raid");
    expect(reference).toContain("title (required): Raid name");
    expect(reference).toContain("/guilded help");
    expect(reference).toContain("/guilded map share on|off");
    expect(reference).not.toContain("/guilded lfg");
  });
});

describe("core roster and signups channels are readable by the whole guild", () => {
  const withGuildRoles = (openServer: boolean) => {
    const fake = fakeGuild({ openServer });
    for (const [id, name] of [["member", "Raider"], ["officer", "Officer"], ["other-core", "Weekend BWL"], ["welcome", "Friend"], ["random", "Muted"]]) {
      fake.roles.set(id as string, { id: id as string, name: name as string, mentionable: true });
    }
    const database = {
      ...fakeDatabase({ ...baseCore, guildId: "g" }),
      guildSettings: { findUnique: async () => ({ memberRoleId: "member", applicantRoleId: "gone", welcomeRoleIds: ["welcome"] }) }
    };
    database.raidCore.findMany = async () => [{ ...database.row, roleId: null }, { roleId: "other-core" }] as never;
    return { ...fake, database };
  };
  const view = PermissionFlagsBits.ViewChannel;

  it("lists the member, welcome, leadership and every core's role (not unknown or unrelated roles)", async () => {
    const { guild, database } = withGuildRoles(false);
    expect((await guildViewerRoleIds(guild as never, database as never, "g")).sort()).toEqual(["member", "officer", "other-core", "welcome"]);
  });

  it("on a server that hides channels from @everyone, the guild roles read the roster and signups, not @everyone", async () => {
    const { guild, database, channels } = withGuildRoles(false);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const roster = [...channels.values()].find((channel) => channel.name === "tuesday-mc-signups")!;
    const everyone = roster.created?.find((entry) => entry.id === "everyone");
    expect(everyone?.allow ?? []).not.toContain(view);
    expect(everyone?.deny).toContain(PermissionFlagsBits.SendMessages);
    for (const id of ["member", "officer", "other-core", "welcome"]) expect(roster.created?.find((entry) => entry.id === id)?.allow).toContain(view);
    // The core's own chat stays private to the core and leadership.
    const chat = [...channels.values()].find((channel) => channel.name === "tuesday-mc-chat")!;
    expect(chat.created?.find((entry) => entry.id === "member")).toBeUndefined();
  });

  it("keeps the core's officers channel to the Guild Master and the core's own officers: not guild officers, raid leaders, the core or @everyone", async () => {
    const { guild, database, channels, roles } = withGuildRoles(true);
    roles.set("leader", { id: "leader", name: "Raid Leader", mentionable: true });
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const attendance = [...channels.values()].find((channel) => channel.name === "tuesday-mc-officiers")!;
    expect(database.row["attendanceChannelId"]).toBe(attendance.id);
    expect(attendance.created?.find((entry) => entry.id === "everyone")?.deny).toContain(view);
    const coreOfficers = database.row["officerRoleId"] as string;
    expect(attendance.created?.find((entry) => entry.id === coreOfficers)?.allow).toContain(view);
    const coreRole = database.row["roleId"] as string;
    for (const id of [coreRole, "officer", "leader", "member"]) expect(attendance.created?.find((entry) => entry.id === id)).toBeUndefined();
  });

  it("on an open server, @everyone reads them too", async () => {
    const { guild, database, channels } = withGuildRoles(true);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const signups = [...channels.values()].find((channel) => channel.name === "tuesday-mc-signups")!;
    expect(signups.created?.find((entry) => entry.id === "everyone")?.allow).toContain(view);
  });

  it("inherits the WoW raid audience on an open multi-game server and repairs stale PoE access", async () => {
    const { guild, database, channels, roles, makeChannel } = withGuildRoles(true);
    roles.set("wow", { id: "wow", name: "World of Warcraft", mentionable: true });
    const source = makeChannel("wow-signups", ChannelType.GuildText);
    const permission = (id: string, allow: boolean, deny: boolean) => ({ id, type: 0,
      allow: { has: (flag: bigint) => allow && flag === view }, deny: { has: (flag: bigint) => deny && flag === view } });
    source.permissionOverwrites.cache.set("everyone", permission("everyone", false, true));
    source.permissionOverwrites.cache.set("wow", permission("wow", true, false));
    database.guildSettings.findUnique = async () => ({ raidSignupChannelId: source.id, memberRoleId: "member", welcomeRoleIds: ["welcome"] }) as never;
    expect(await guildViewerRoleIds(guild as never, database as never, "g")).toEqual(["wow"]);
    await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    const signups = [...channels.values()].find(channel => channel.name === "tuesday-mc-signups")!;
    expect(signups.created?.find(entry => entry.id === "everyone")?.deny).toContain(view);
    expect(signups.created?.find(entry => entry.id === "wow")?.allow).toContain(view);
    expect(signups.created?.find(entry => entry.id === "welcome")).toBeUndefined();
    expect(signups.created?.find(entry => entry.id === "member")).toBeUndefined();
    // Owner, 11 December 2026: the core's own role reads its signups; the journal is the core's only.
    const coreRole = database.row["roleId"] as string;
    expect(signups.created?.find(entry => entry.id === coreRole)?.allow).toContain(view);
    const journal = [...channels.values()].find(channel => channel.name === "tuesday-mc-journal")!;
    expect(journal.created?.find(entry => entry.id === "everyone")?.deny).toContain(view);
    expect(journal.created?.find(entry => entry.id === "wow")).toBeUndefined();
    expect(journal.created?.find(entry => entry.id === coreRole)?.allow).toContain(view);
    expect(journal.created?.find(entry => entry.id === coreRole)?.deny).toContain(PermissionFlagsBits.SendMessages);
    signups.permissionOverwrites.cache.set("everyone", permission("everyone", true, false));
    signups.permissionOverwrites.cache.set("welcome", permission("welcome", true, false));
    await openCoreChannels(guild as never, database as never, "g", [signups.id]);
    expect(signups.overwrites["welcome"]).toEqual({ ViewChannel: null, ReadMessageHistory: null });
    expect(signups.overwrites["everyone"]).toEqual({ ViewChannel: false, SendMessages: false });
  });

  it("refuses to create public core channels when the configured raid audience cannot be read", async () => {
    const { guild, database, channels } = withGuildRoles(true);
    database.guildSettings.findUnique = async () => ({ raidSignupChannelId: "missing" }) as never;
    const result = await setupCoreDiscord(guild as never, database as never, "k1", async () => undefined);
    expect(result.error).toContain("permissions were not broadened");
    expect(channels.size).toBe(0);
  });

  it("repairs an older core's channels: adds the guild roles and takes back an @everyone read on a hidden server", async () => {
    const { guild, database, makeChannel } = withGuildRoles(false);
    const roster = makeChannel("old-roster", ChannelType.GuildText);
    roster.permissionOverwrites.cache.set("everyone", { id: "everyone", allow: { has: () => true } } as never);
    roster.permissionOverwrites.cache.set("officer", { id: "officer", allow: { has: () => true } } as never);
    expect(await openCoreChannels(guild as never, database as never, "g", [roster.id, null])).toBe(1);
    expect(roster.overwrites["member"]).toEqual({ ViewChannel: true, ReadMessageHistory: true });
    expect(roster.overwrites["officer"]).toBeUndefined(); // already could read
    expect(roster.overwrites["everyone"]).toEqual({ ViewChannel: null, ReadMessageHistory: null, SendMessages: false });
  });
});
