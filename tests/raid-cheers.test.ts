import { ChannelType } from "discord.js";
import { describe, expect, it } from "vitest";
import { achievementById, setGeneratedAchievements } from "../src/services/achievements-catalogue.js";
import { raidKillCard } from "../src/services/end-cards.js";
import { announceRaidAchievements, findRaidChatChannelIds, isRaidAchievement, queueRaidKillCheer, raidChatChannel } from "../src/services/raid-cheers.js";

const text = (id: string, name: string, parentId: string | null = null) => ({ id, name, type: ChannelType.GuildText, parentId });
const NOW = new Date("2026-12-16T03:00:00Z");

describe("raid chat channel", () => {
  it("finds channels named like a raid chat, emoji and accents ignored, best name first", () => {
    expect(findRaidChatChannelIds([text("a", "general"), text("b", "💬・raid"), text("c", "Chat-Raid"), { id: "d", name: "chat-raid", type: ChannelType.GuildVoice, parentId: null }])).toEqual(["c", "b"]);
  });
  it("prefers the officer's channel, then the server's raid chat, then the core's chat; nothing when switched off", async () => {
    const db = (settings: Record<string, unknown>) => ({
      guildSettings: { findUnique: async () => settings },
      raidCore: { findFirst: async () => ({ chatChannelId: "core-chat" }) }
    }) as never;
    const channels = [text("pick", "loot"), text("core-chat", "pbr-chat"), text("named", "chat-raid")];
    expect(await raidChatChannel(db({ raidCheersEnabled: true, raidCheerChannelId: "pick" }), "g1", "core1", channels)).toBe("pick");
    // The server's chat-raid comes before the core's own chat, so every member sees the card.
    expect(await raidChatChannel(db({ raidCheersEnabled: true, raidCheerChannelId: "deleted" }), "g1", "core1", channels)).toBe("named");
    expect(await raidChatChannel(db({ raidCheersEnabled: true }), "g1", null, channels)).toBe("named");
    // A server without a raid chat falls back to the core's chat; an open raid (no core) then has nowhere to go.
    expect(await raidChatChannel(db({ raidCheersEnabled: true }), "g1", "core1", [text("x", "general"), text("core-chat", "pbr-chat")])).toBe("core-chat");
    expect(await raidChatChannel(db({ raidCheersEnabled: true }), "g1", null, [text("x", "general")])).toBeNull();
    expect(await raidChatChannel(db({ raidCheersEnabled: false, raidCheerChannelId: "pick" }), "g1", "core1", channels)).toBeNull();
    // A channel the bot may not post in (a game-linked chat) is passed over.
    expect(await raidChatChannel(db({ raidCheersEnabled: true }), "g1", "core1", channels, async (id) => id !== "named")).toBe("core-chat");
  });
  it("uses the hall of fame before a core's chat when the server has no raid chat (Québec Gold's layout)", async () => {
    const db = { guildSettings: { findUnique: async () => ({ raidCheersEnabled: true }) }, raidCore: { findFirst: async () => ({ chatChannelId: "core-chat" }) },
      communityHonors: { findUnique: async () => ({ channelId: "fame" }) } } as never;
    expect(await raidChatChannel(db, "g1", "core1", [text("core-chat", "pbr-chat"), text("fame", "🏅・palmarès")])).toBe("fame");
    expect(await raidChatChannel(db, "g1", null, [text("fame", "🏅・palmarès")])).toBe("fame");
    // The server's own raid chat still comes first.
    expect(await raidChatChannel(db, "g1", "core1", [text("named", "chat-raid"), text("fame", "🏅・palmarès")])).toBe("named");
  });
});

describe("boss kill card", () => {
  it("is a raid card: boss as title, raiders ticked, first kill and full clear as badges", () => {
    const card = raidKillCard({ boss: "Chillhowl", raid: "Barrow Deeps", difficulty: "10 players", killedAt: NOW, durationSec: 247, raiders: ["Hulke Hogan", "Xaldina Xaldin"], groupSize: 10, firstKill: true, progress: { done: 8, total: 8 }, coreName: "Pull Before Ready" });
    expect(card.eyebrow).toBe("Guilded · Raids · Boss down");
    expect(card.title).toBe("Chillhowl");
    expect(card.subtitle).toContain("Barrow Deeps · 10 players");
    expect(card.backdrop).toEqual({ kind: "raid", key: "barrow-deeps", fallbackKey: "default" });
    expect(card.checks).toEqual(["Hulke Hogan", "Xaldina Xaldin"]);
    expect(card.stats.map((stat) => stat.value)).toEqual(["4:07", "2/10", "8/8"]);
    expect(card.badges?.map((badge) => badge.text)).toEqual(["Guild first kill!", "Barrow Deeps cleared this week", "Pull Before Ready"]);
  });
  it("speaks French, and says when the fight length or the boss list is unknown", () => {
    const card = raidKillCard({ boss: "Onyxia", raid: "Repaire d'Onyxia", difficulty: null, killedAt: NOW, durationSec: null, raiders: [], groupSize: 0, firstKill: false, progress: null }, "fr");
    expect(card.eyebrow).toBe("Guilded · Raids · Boss vaincu");
    expect(card.backdrop?.key).toBe("onyxias-lair");
    expect(card.stats.map((stat) => stat.value)).toEqual(["—", "0", "Encore"]);
    expect(card.badges).toEqual([]);
  });
});

function killDb(options: { enabled?: boolean; language?: string; killedAt?: Date; earlier?: number; noCore?: boolean; week?: number[]; kill?: Record<string, unknown> } = {}) {
  const jobs: { key: string; payload: Record<string, unknown> }[] = [];
  const kill = { id: "k1", guildId: "g1", instanceId: 3052, instanceName: "Barrow Deeps", encounterId: 3491, bossName: "Chillhowl", difficultyId: 175, difficultyName: "10 Player",
    killedAt: options.killedAt ?? new Date(NOW.getTime() - 3_600_000), durationSec: 300, groupSize: 10, guildCount: 3, members: ["hulke hogan", "xaldina xaldin", "zibish brainles"], valid: true, ...options.kill };
  const db = {
    guildSettings: { findUnique: async (args: { select: Record<string, boolean> }) => ({ raidCheersEnabled: options.enabled ?? true, language: options.language ?? "en", ...(args.select["timezone"] ? { timezone: "America/Toronto" } : {}) }) },
    raidKill: {
      findFirst: async () => kill,
      count: async () => options.earlier ?? 0,
      findMany: async () => (options.week ?? [3486, 3489]).map((encounterId) => ({ encounterId }))
    },
    guildRosterEntry: { findMany: async () => [{ nameKey: "hulke hogan", name: "Hulke Hogan" }] },
    character: { findMany: async () => [{ name: "Hulke Hogan", memberId: "m1" }, { name: "Xaldina Xaldin", memberId: "m2" }, { name: "Someone Else", memberId: "m9" }] },
    raidCoreMember: { findMany: async () => options.noCore ? [] : [{ memberId: "m1", core: { id: "core1", name: "Pull Before Ready" } }, { memberId: "m2", core: { id: "core1", name: "Pull Before Ready" } }] },
    raidCore: { findFirst: async () => null },
    discordJob: { upsert: async (args: { where: { guildId_key: { key: string } }; create: { payload: Record<string, unknown> } }) => { jobs.push({ key: args.where.guildId_key.key, payload: args.create.payload }); return {}; } }
  };
  return { db: db as never, jobs };
}

describe("queueing a boss kill card", () => {
  it("queues one raid chat card per kill, for the core whose players were there", async () => {
    const { db, jobs } = killDb();
    expect(await queueRaidKillCheer(db, "g1", "k1", NOW)).toBe(true);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.key).toBe("raid-kill:k1");
    expect(jobs[0]!.payload["route"]).toBe("raidChat");
    expect(jobs[0]!.payload["coreId"]).toBe("core1");
    const card = jobs[0]!.payload["card"] as { title: string; checks: string[]; stats: { value: string }[]; badges: { text: string }[] };
    expect(card.title).toBe("Chillhowl");
    expect(card.checks).toEqual(["Hulke Hogan", "Xaldina Xaldin", "Zibish Brainles"]);
    expect(card.stats[2]!.value).toBe("3/8");
    expect(card.badges.map((badge) => badge.text)).toContain("Guild first kill!");
    expect(JSON.stringify(jobs[0]!.payload)).not.toMatch(/@everyone|@here|<@&/);
    expect(String((jobs[0]!.payload["message"] as { content: string }).content)).toMatch(/Chillhowl/);
  });
  it("queues an open raid's kill (no core) for the server's raid chat", async () => {
    const { db, jobs } = killDb({ noCore: true });
    expect(await queueRaidKillCheer(db, "g1", "k1", NOW)).toBe(true);
    expect(jobs[0]!.payload["route"]).toBe("raidChat");
    expect(jobs[0]!.payload["coreId"]).toBeNull();
  });
  it("says it again without the first-kill badge, and speaks French", async () => {
    const { db, jobs } = killDb({ earlier: 2, language: "fr" });
    await queueRaidKillCheer(db, "g1", "k1", NOW);
    const card = jobs[0]!.payload["card"] as { eyebrow: string; badges: { text: string }[] };
    expect(card.eyebrow).toBe("Guilded · Raids · Boss vaincu");
    expect(card.badges.map((badge) => badge.text)).not.toContain("Première victoire de la guilde !");
  });
  it("posts nothing when switched off or for a kill reported a day late", async () => {
    for (const options of [{ enabled: false }, { killedAt: new Date(NOW.getTime() - 30 * 3_600_000) }]) {
      const { db, jobs } = killDb(options);
      expect(await queueRaidKillCheer(db, "g1", "k1", NOW)).toBe(false);
      expect(jobs).toHaveLength(0);
    }
  });
});

describe("raid achievements", () => {
  it("knows the guild raid badges and the game's raid achievements", () => {
    setGeneratedAchievements([{ achievementId: 9001, name: "Barrow Deeps", description: "Defeat every boss", categoryName: "Legacy: Raids", points: 10 }, { achievementId: 9002, name: "Explorer", description: "", categoryName: "Adventure", points: 10 }]);
    expect(isRaidAchievement(achievementById("raids-1"))).toBe(true);
    expect(isRaidAchievement(achievementById("raid-clears-5"))).toBe(true);
    expect(isRaidAchievement(achievementById("dungeon-runs-1"))).toBe(false);
    expect(isRaidAchievement(achievementById("forever-ach-9001"))).toBe(true);
    expect(isRaidAchievement(achievementById("forever-ach-9002"))).toBe(false);
    setGeneratedAchievements([]);
  });

  function achievementDb(options: { inCore?: boolean; earnedAt?: Date; keys?: string[] } = {}) {
    const rows = (options.keys ?? ["raids-1", "dungeon-runs-1"]).map((key, i) => ({ id: `r${i}`, key, earnedAt: options.earnedAt ?? new Date(NOW.getTime() - 3_600_000), announcedAt: null as Date | null }));
    const jobs: { key: string; payload: Record<string, unknown> }[] = [];
    const db = {
      guildSettings: { findUnique: async () => ({ raidCheersEnabled: true, achievementsEnabled: true, achievementBaselineVersion: 0, achievementAnnounceEnabled: false, language: "en" }) },
      raidCoreMember: { findFirst: async () => options.inCore === false ? null : { coreId: "core1" } },
      member: { findFirst: async () => ({ discordUserId: "123456789012345678", displayName: "Kev" }) },
      memberAchievement: {
        findMany: async (args: { where: { earnedAt: { gte: Date } } }) => rows.filter((row) => row.announcedAt === null && row.earnedAt >= args.where.earnedAt.gte),
        updateMany: async (args: { where: { id: { in: string[] } }; data: { announcedAt: Date } }) => { const hit = rows.filter((row) => args.where.id.in.includes(row.id) && row.announcedAt === null); for (const row of hit) row.announcedAt = args.data.announcedAt; return { count: hit.length }; },
        count: async () => rows.length
      },
      discordJob: { upsert: async (args: { where: { guildId_key: { key: string } }; create: { payload: Record<string, unknown> } }) => { jobs.push({ key: args.where.guildId_key.key, payload: args.create.payload }); return {}; } },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db)
    };
    return { db: db as never, rows, jobs };
  }

  it("posts a core member's new raid achievements in the raid chat with the achievement card, once", async () => {
    const { db, rows, jobs } = achievementDb();
    expect(await announceRaidAchievements(db, "g1", "m1", NOW)).toBe(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.payload["route"]).toBe("raidChat");
    expect(jobs[0]!.payload["coreId"]).toBe("core1");
    expect(jobs[0]!.payload["mentionUsers"]).toEqual(["123456789012345678"]);
    expect((jobs[0]!.payload["card"] as { eyebrow: string }).eyebrow).toBe("Guilded · Achievement unlocked");
    expect(rows.map((row) => row.announcedAt !== null)).toEqual([true, false]); // the dungeon badge waits for the regular announcements
    expect(await announceRaidAchievements(db, "g1", "m1", NOW)).toBe(0);
    expect(jobs).toHaveLength(1);
  });
  it("posts the raid achievements of a member in no core (open raids) too", async () => {
    const { db, jobs } = achievementDb({ inCore: false });
    expect(await announceRaidAchievements(db, "g1", "m1", NOW)).toBe(1);
    expect(jobs[0]!.payload["route"]).toBe("raidChat");
    expect(jobs[0]!.payload["coreId"]).toBeNull();
  });
  it("leaves old achievements alone", async () => {
    for (const options of [{ earnedAt: new Date(NOW.getTime() - 5 * 86_400_000) }]) {
      const { db, jobs, rows } = achievementDb(options);
      expect(await announceRaidAchievements(db, "g1", "m1", NOW)).toBe(0);
      expect(jobs).toHaveLength(0);
      expect(rows.every((row) => row.announcedAt === null)).toBe(true);
    }
  });
});

describe("boss kill screen (16 Dec 2026)", () => {
  const input = { boss: "Chillhowl", raid: "Barrow Deeps", difficulty: "10 players", killedAt: NOW, durationSec: 247, raiders: ["Hulke Hogan", "Xaldina Xaldin", "Zibish Brainles"], groupSize: 12, firstKill: true, progress: { done: 3, total: 8 }, coreName: "Pull Before Ready",
    raiderClasses: ["Warrior", "Mage", null], bossArt: "boss-chillhowl" };
  it("carries the boss, the raiders with their classes and the facts to celebrate", () => {
    const visual = raidKillCard(input).raidKill!;
    expect(visual.label).toBe("Boss defeated");
    expect(visual.boss).toBe("Chillhowl");
    expect(visual.place).toBe("Barrow Deeps · 10 players");
    expect(visual.bossArt).toBe("boss-chillhowl");
    expect(visual.pills).toEqual([{ text: "Guild first kill!", gold: true }, { text: "Fight 4:07" }, { text: "3/8 this week", gold: false }, { text: "Pull Before Ready" }]);
    expect(visual.whoLabel).toBe("Who downed it · 3 of 12 from the guild");
    expect(visual.raiders).toEqual([{ name: "Hulke Hogan", className: "Warrior" }, { name: "Xaldina Xaldin", className: "Mage" }, { name: "Zibish Brainles", className: undefined }]);
  });
  it("speaks French and leaves out what is unknown", () => {
    const visual = raidKillCard({ ...input, durationSec: null, firstKill: false, progress: { done: 8, total: 8 }, coreName: null, groupSize: 3, raiderClasses: undefined, bossArt: null }, "fr").raidKill!;
    expect(visual.label).toBe("Boss vaincu");
    expect(visual.bossArt).toBeUndefined();
    expect(visual.pills).toEqual([{ text: "Barrow Deeps complété cette semaine", gold: true }]);
    expect(visual.whoLabel).toBe("Qui l'a vaincu · 3 raiders");
    expect(visual.raiders.every((raider) => raider.className === undefined)).toBe(true);
  });
  it("counts Barrow Deeps out of eight, and Umbrinoth as a bonus kill beside them", async () => {
    const all = [3483, 3484, 3485, 3486, 3487, 3489, 3490, 3491];
    const secret = killDb({ week: all, kill: { encounterId: 3488, bossName: "" } });
    expect(await queueRaidKillCheer(secret.db, "g1", "k1", NOW)).toBe(true);
    const visual = (secret.jobs[0]!.payload["card"] as { raidKill: { boss: string; pills: { text: string }[] } }).raidKill;
    expect(visual.boss).toBe("Umbrinoth");
    expect(visual.pills.map((pill) => pill.text)).toContain("Barrow Deeps cleared this week");
  });
  it("names a Hyjal Summit boss by its id and counts x/13 this week", async () => {
    const wild = killDb({ week: [3337, 3343], kill: { instanceId: 2981, instanceName: "", encounterId: 3349, bossName: "", difficultyId: 148, groupSize: 20 } });
    expect(await queueRaidKillCheer(wild.db, "g1", "k1", NOW)).toBe(true);
    const visual = (wild.jobs[0]!.payload["card"] as { raidKill: { boss: string; place: string; bossArt: string; pills: { text: string }[] } }).raidKill;
    expect(visual.boss).toBe("The Wild King");
    expect(visual.place).toBe("Hyjal Summit · 20 players");
    expect(visual.bossArt).toBe("boss-the-wild-king");
    expect(visual.pills.map((pill) => pill.text)).toContain("3/13 this week");
    const other = killDb({ language: "fr", kill: { instanceId: 2981, instanceName: "Sommet d'Hyjal", encounterId: 3337, bossName: "Bandalar, gardien du sommet", difficultyId: 148, groupSize: 20 } });
    expect(await queueRaidKillCheer(other.db, "g1", "k1", NOW)).toBe(true);
    const fr = (other.jobs[0]!.payload["card"] as { raidKill: { boss: string; place: string; bossArt: string } }).raidKill;
    expect(fr.boss).toBe("Bandalar");
    expect(fr.place).toBe("Hyjal Summit · 20 joueurs");
    expect(fr.bossArt).toBe("boss-bandalar");
  });
  it("names the fallen boss's painting slot from the English name", async () => {
    const { bossArtKey } = await import("../src/services/end-cards.js");
    expect(bossArtKey("Chillhowl")).toBe("boss-chillhowl");
    expect(bossArtKey("Elder Tangleclaw")).toBe("boss-elder-tangleclaw");
  });
  it("fits up to 20 raiders, then shows how many more", async () => {
    const { raiderSlots, shortRaiderName } = await import("../src/services/card-raid-kill.js");
    expect(raiderSlots(0)).toMatchObject({ rows: 0 });
    expect(raiderSlots(10)).toMatchObject({ shown: 10, more: 0, rows: 1 });
    expect(raiderSlots(20)).toMatchObject({ shown: 20, more: 0, rows: 2 });
    expect(raiderSlots(40)).toMatchObject({ shown: 19, more: 21, rows: 2 });
    expect(shortRaiderName("Hulke Hogan")).toBe("Hulke");
  });
  it("draws a 1200 x 630 card with every string readable, for 3 and for 40 raiders, on a bright painting", async () => {
    const sharp = (await import("sharp")).default;
    const { renderRaidKillCard } = await import("../src/services/card-raid-kill.js");
    const { assertCardRules } = await import("../src/services/card-kit.js");
    const art = await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#d98a3a" } }).jpeg().toBuffer();
    const many = Array.from({ length: 40 }, (_, i) => `Raider${i} Name`);
    for (const card of [raidKillCard(input), raidKillCard({ ...input, raiders: many, raiderClasses: many.map((_, i) => ["Priest", "Rogue", "Druid", "Death Knight"][i % 4]!), groupSize: 40 }, "fr")]) {
      const { png, report } = await renderRaidKillCard({ ...card.raidKill!, strip: card.footer }, art);
      expect(await sharp(png).metadata()).toMatchObject({ width: 1200, height: 630 });
      expect(() => assertCardRules(report)).not.toThrow();
    }
  }, 60_000);
  it("is the layout the card renderer picks, and an older queued kill card without it still draws", async () => {
    const { scoreCardPng } = await import("../src/services/score-card.js");
    const card = raidKillCard(input);
    expect((await scoreCardPng(card))?.subarray(1, 4).toString()).toBe("PNG");
    const { raidKill: gone, ...old } = card;
    void gone;
    expect((await scoreCardPng(old))?.subarray(1, 4).toString()).toBe("PNG");
  }, 60_000);
});
