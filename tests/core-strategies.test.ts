import { readdirSync, readFileSync, statSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField, type OverwriteData } from "discord.js";

const mocks = vi.hoisted(() => ({ core: vi.fn(), row: vi.fn(), audit: vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), coreFull: vi.fn() }));
vi.mock("../src/database.js", () => ({ prisma: {
  raidCore: { findFirst: mocks.core, findUnique: mocks.coreFull }, guildSettings: { findUnique: async () => ({ language: "en" }) },
  raidCoreStrategy: { findUnique: mocks.row, upsert: mocks.upsert, updateMany: mocks.updateMany }, auditLog: { create: mocks.audit }
} }));
const { createCoreChannels, deleteCoreDiscord, renameCoreDiscord, restrictCorePrivateChannels } = await import("../src/services/core-channels.js");
const { parseStrategyId, saveCoreStrategy, strategyEditId, strategySaveId, syncCoreStrategies } = await import("../src/services/core-strategies.js");
const { bossCard, MAX_PLAN, STRATEGY_RAIDS, strategyList, strategyRaidFor } = await import("../src/services/core-strategy-cards.js");
const { RAID_CATALOG, RAID_NAME_HINTS, RAID_SIZES } = await import("../src/services/raid-progress.js");
const { handleCoreStrategy } = await import("../src/commands/core-strategies.js");
const { withEdition } = await import("../src/services/edition-context.js");

const { ViewChannel: VIEW, SendMessages: SEND } = PermissionFlagsBits;
type Row = { id: string; coreId: string; raidKey: string; bossKey: string; messageId: string | null; plan: string; planAt: Date | null };
type Payload = { files?: { name: string }[]; attachments?: unknown[]; embeds: { data: { title?: string; description?: string; image?: { url: string } } }[]; components: { toJSON(): { components: { custom_id: string; label: string }[] } }[] };

/** A database with one core, and a Discord server with the roles a core meets. */
function world(over: Record<string, unknown> = {}, language = "en", gameEdition = "forever") {
  let next = 1;
  const core: Record<string, unknown> = { id: "k1", guildId: "g", name: "Pull Before Ready", raidSize: 10, archivedAt: null, membersOnly: true, roleId: "core", officerRoleId: "coreofficer", categoryId: null,
    rosterChannelId: null, signupChannelId: null, lootChannelId: null, raidLogChannelId: null, chatChannelId: null, voiceChannelId: null, attendanceChannelId: null, officerChannelId: null,
    applicationChannelId: null, strategyChannelId: null, strategyMessageId: null, ...over };
  const rows: Row[] = [];
  const at = (where: { coreId_raidKey_bossKey: { raidKey: string; bossKey: string } }) => rows.find((row) => row.raidKey === where.coreId_raidKey_bossKey.raidKey && row.bossKey === where.coreId_raidKey_bossKey.bossKey);
  const database = {
    guild: { findUnique: async () => ({ gameEdition }) },
    guildSettings: { findUnique: async () => ({ language }) },
    raidCore: { findUnique: async () => ({ ...core, strategies: rows.map((row) => ({ ...row })) }), findUniqueOrThrow: async () => ({ ...core }), findMany: async () => [{ ...core }],
      update: async ({ data }: { data: Record<string, unknown> }) => Object.assign(core, data) },
    raidCoreMember: {},
    raidCoreStrategy: {
      upsert: async ({ where, create, update }: { where: Parameters<typeof at>[0]; create: Partial<Row>; update: Partial<Row> }) => {
        const row = at(where);
        if (row) return { ...Object.assign(row, update) };
        const made: Row = { id: `s${next++}`, coreId: "k1", raidKey: "", bossKey: "", messageId: null, plan: "", planAt: null, ...create };
        rows.push(made);
        return { ...made };
      },
      updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
        const hit = rows.filter((row) => (Object.keys(where) as (keyof Row)[]).every((key) => where[key] instanceof Date ? row[key] instanceof Date && (row[key] as Date).getTime() === (where[key] as Date).getTime() : row[key] === where[key]));
        for (const row of hit) Object.assign(row, data);
        return { count: hit.length };
      },
      deleteMany: async ({ where }: { where: { id: string } }) => { rows.splice(0, rows.length, ...rows.filter((row) => row.id !== where.id)); return { count: 1 }; }
    }
  };

  const roles = new Collection([["gm", "Guild Master"], ["officer", "Officer"], ["leader", "Raid Leader"], ["core", "Pull Before Ready"], ["coreofficer", "Pull Before Ready Officer"], ["wow", "World of Warcraft"]]
    .map(([id, name]) => [id as string, { id: id as string, name: name as string, setName: async () => undefined, delete: async () => undefined }]));
  const channels = new Collection<string, ReturnType<typeof channel>>();
  const channel = (id: string, name: string, type: ChannelType, entries: OverwriteData[] = []) => {
    const cache = new Collection(entries.map((entry) => [String(entry.id), { id: String(entry.id), allow: new PermissionsBitField(entry.allow ?? 0n), deny: new PermissionsBitField(entry.deny ?? 0n) }]));
    const sent = new Map<string, Payload>(), order: string[] = [], pins: string[] = [];
    const made = { id, name, type, parentId: null as string | null, sent, order, pins, attach: true, permissionsFor: () => ({ has: () => made.attach }), permissionOverwrites: { cache, edit: async () => undefined, delete: async () => undefined },
      setName: async (value: string) => { made.name = value; }, delete: async () => { channels.delete(id); },
      send: async (payload: Payload) => { const message = `m${next++}`; sent.set(message, payload); order.push(message); return { id: message }; },
      messages: {
        edit: async (message: string, payload: Payload) => { if (!sent.has(message)) throw Object.assign(new Error("Unknown Message"), { code: 10008 }); sent.set(message, payload); },
        delete: async (message: string) => { sent.delete(message); }, pin: async (message: string) => { pins.push(message); }
      } };
    channels.set(id, made);
    return made;
  };
  const guild = { id: "discord", members: { me: { id: "bot" } },
    roles: { everyone: { id: "everyone", permissions: { has: () => true } }, cache: roles, fetch: async (id?: string) => id ? roles.get(id) ?? null : roles, create: async ({ name }: { name: string }) => { const role = { id: `r${next++}`, name, setName: async () => undefined, delete: async () => undefined }; roles.set(role.id, role); return role; } },
    channels: { cache: channels, fetch: async (id?: string) => id ? channels.get(id) ?? null : channels,
      create: async ({ name, type, permissionOverwrites }: { name: string; type: ChannelType; permissionOverwrites: OverwriteData[] }) => channel(`c${next++}`, name, type, permissionOverwrites) } };
  return { core, rows, database: database as never, guild: guild as never, channels, channel, strategies: () => channels.find((entry) => entry.name.endsWith("-strategies")) };
}
const title = (payload: Payload) => payload.embeds[0]!.data.title;
const text = (payload: Payload) => payload.embeds[0]!.data.description ?? "";
const forever = <T>(work: () => T) => withEdition("forever", work);

beforeEach(() => { vi.clearAllMocks(); });

describe("the boss lists", () => {
  it("names exactly the bosses the raid boards know, at the raid's own size", () => {
    const names = (key: string) => STRATEGY_RAIDS.find((raid) => raid.key === key)!.bosses.map((boss) => boss.name).sort();
    // The secret ninth boss is in the guide only: its encounter id is not known to the raid boards.
    expect(names("barrow")).toEqual([...Object.values(RAID_CATALOG[3052]!.bosses).map((boss) => boss.en), "Umbrinoth"].sort());
    expect(names("onyxia")).toEqual(["Onyxia"]);
    expect(names("hyjal")).toHaveLength(RAID_NAME_HINTS[2981]!.bossCount);
    expect(names("hyjal")).toEqual(expect.arrayContaining(Object.values(RAID_NAME_HINTS[2981]!.bosses)));
    expect(STRATEGY_RAIDS.map((raid) => raid.size)).toEqual([RAID_SIZES[3052], RAID_SIZES[2981], RAID_SIZES[249]]);
  });

  it("follows the core's size, and lists nothing for a size or a WoW version it has no bosses for", () => {
    expect(strategyRaidFor(10, "forever")?.name).toBe("Barrow Deeps");
    expect(strategyRaidFor(null, "forever")).toBeNull();
    expect(strategyRaidFor(25, "forever")).toBeNull();
    expect(strategyRaidFor(10, "classic-tbc")).toBeNull();
  });

  it("has a picture for the overview and every boss of a guide, small enough to post", () => {
    for (const raid of STRATEGY_RAIDS.filter((entry) => entry.guide)) {
      const folder = new URL(`../data/raid-guides/${raid.key}/`, import.meta.url);
      expect(readdirSync(folder).sort()).toEqual([...(raid.overview ? ["overview"] : []), ...raid.bosses.map((boss) => boss.key)].map((name) => `${name}.jpg`).sort());
      for (const file of readdirSync(folder)) expect(statSync(new URL(file, folder)).size).toBeLessThan(500_000);
    }
    expect(STRATEGY_RAIDS.filter((entry) => entry.guide).map((entry) => entry.key)).toEqual(["barrow", "hyjal", "onyxia"]);
    // Onyxia is alone: her picture is on her card, none on the list.
    expect(STRATEGY_RAIDS.filter((entry) => !entry.overview).map((entry) => entry.key)).toEqual(["onyxia"]);
  });

  it("fits a full plan on a card and every boss list in Discord's limit, and keeps boss names in English", () => {
    for (const lang of ["en", "fr"] as const) for (const guide of [true, false]) for (const raid of STRATEGY_RAIDS) {
      expect(bossCard(raid.bosses[0]!, "x".repeat(MAX_PLAN), new Date(), lang, guide).description.length).toBeLessThanOrEqual(4096);
      const list = strategyList({ raid, guide, raidSize: raid.size, planned: new Set(raid.bosses.map((boss) => boss.key)), chatChannelId: "1".repeat(20), link: () => `https://discord.com/channels/${"1".repeat(20)}/${"1".repeat(20)}/${"1".repeat(20)}` }, lang).description;
      expect(list.length).toBeLessThanOrEqual(4096);
      for (const boss of raid.bosses) expect(list).toContain(boss.name);
      for (const boss of raid.bosses) expect(strategySaveId("c".repeat(25), raid.key, boss.key, new Date()).length).toBeLessThanOrEqual(100);
    }
  });
});

describe("making the channel", () => {
  it("is asked for: the repair at every bot start makes the core's other channels and never this one", async () => {
    const { core, database, guild, strategies } = world();
    const created = await createCoreChannels(guild, database, "k1");
    expect(created).toContain("#pull-before-ready-chat");
    expect(strategies()).toBeUndefined();
    expect(core["strategyChannelId"]).toBeNull();
    // main.ts repairs every core of every server at each start: it must not ask for the channel.
    const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(main).toContain("ensureCoreDiscord(guild, prisma, record.id, core.id);");
    expect(main).not.toMatch(/ensureCoreDiscord\([^)]*strategies/);
  });

  it("is read by the core only and written by its officers and the Guild Master, in French under the same name", async () => {
    const { core, database, guild, strategies } = world({ membersOnly: false }, "fr");
    expect(await createCoreChannels(guild, database, "k1", { strategies: true })).toContain("#pull-before-ready-strategies");
    const made = strategies()!;
    expect(core["strategyChannelId"]).toBe(made.id);
    const entries = made.permissionOverwrites.cache;
    expect([...entries.values()].filter((entry) => entry.allow.has(VIEW)).map((entry) => entry.id).sort()).toEqual(["bot", "core", "coreofficer", "gm"]);
    expect(entries.get("everyone")!.deny.has(VIEW)).toBe(true);
    expect(entries.get("core")!.deny.has(SEND)).toBe(true);
    expect(entries.get("coreofficer")!.allow.has(SEND)).toBe(true);
    expect(await createCoreChannels(guild, database, "k1", { strategies: true })).toEqual([]);
  });

  it("adds only this channel to a core made before it, and presses after that change nothing", async () => {
    const { core, database, guild, channels, strategies } = world();
    await createCoreChannels(guild, database, "k1");
    const before = { ...core }, had = [...channels.keys()];
    expect(await createCoreChannels(guild, database, "k1", { strategies: true })).toEqual(["#pull-before-ready-strategies"]);
    expect(core).toEqual({ ...before, strategyChannelId: strategies()!.id });
    expect([...channels.keys()]).toEqual([...had, strategies()!.id]);
    // Renamed by hand: it is still this core's channel.
    strategies()!.name = "nos-strats";
    expect(await createCoreChannels(guild, database, "k1", { strategies: true })).toEqual([]);
    expect(channels.size).toBe(had.length + 1);
  });

  it("gives access by role only, so a player who joins or leaves the core follows its role", async () => {
    const { database, guild, strategies } = world();
    await createCoreChannels(guild, database, "k1", { strategies: true });
    const roles = (guild as { roles: { cache: Collection<string, unknown> } }).roles.cache;
    for (const id of strategies()!.permissionOverwrites.cache.keys()) expect(id === "bot" || id === "everyone" || roles.has(id)).toBe(true);
  });

  it("still makes everything else when this channel is refused, says why, and makes it once on the next press", async () => {
    for (const [language, problem, said] of [
      ["en", Object.assign(new Error("Maximum number of guild channels reached (500)"), { code: 30013 }), "already has 500 channels"],
      ["fr", Object.assign(new Error("Invalid Form Body parent_id[CHANNEL_PARENT_MAX_CHANNELS]: Maximum number of channels in category reached (50)"), { code: 50035 }), "a déjà 50 salons"],
      ["fr", Object.assign(new Error("Missing Permissions"), { code: 50013 }), "Gérer les salons"]
    ] as const) {
      const { core, database, guild, channels, strategies } = world({}, language);
      const discord = (guild as { channels: { create: (input: { name: string }) => Promise<unknown> } }).channels, create = discord.create;
      discord.create = async (input) => { if (input.name.endsWith("-strategies")) throw problem; return create(input); };
      await expect(createCoreChannels(guild, database, "k1", { strategies: true })).rejects.toThrow(said);
      expect(channels.size).toBe(6);
      for (const field of ["categoryId", "signupChannelId", "raidLogChannelId", "officerChannelId", "chatChannelId", "voiceChannelId"]) expect(channels.has(core[field] as string)).toBe(true);
      expect(core["strategyChannelId"]).toBeNull();
      discord.create = create;
      expect(await createCoreChannels(guild, database, "k1", { strategies: true })).toEqual(["#pull-before-ready-strategies"]);
      expect(channels.size).toBe(7);
      expect(core["strategyChannelId"]).toBe(strategies()!.id);
    }
  });

  it("keeps what it made when Discord refuses a channel halfway, so nothing is made twice", async () => {
    const { core, database, guild, channels } = world();
    const discord = (guild as { channels: { create: (input: { name: string }) => Promise<unknown> } }).channels, create = discord.create;
    discord.create = async (input) => { if (input.name.endsWith("-officers")) throw Object.assign(new Error("Missing Permissions"), { code: 50013 }); return create(input); };
    await expect(createCoreChannels(guild, database, "k1", { strategies: true })).rejects.toThrow("Manage Channels");
    expect(channels.size).toBe(3);
    expect(channels.has(core["signupChannelId"] as string)).toBe(true);
    discord.create = create;
    await createCoreChannels(guild, database, "k1", { strategies: true });
    expect(channels.size).toBe(7);
    expect(new Set(channels.map((entry) => entry.name)).size).toBe(7);
  });

  it("closes an opened channel again but keeps a player an officer let in by hand", async () => {
    const { guild, channel } = world();
    const made = channel("strat", "x-strategies", ChannelType.GuildText, [{ id: "everyone", allow: [VIEW] }, { id: "officer", allow: [VIEW] }, { id: "wow", allow: [VIEW] }]);
    const deleted: string[] = [], edits: [string, Record<string, boolean>][] = [];
    made.permissionOverwrites.delete = (async (id: string) => { deleted.push(id); }) as never;
    made.permissionOverwrites.edit = (async (id: string, set: Record<string, boolean>) => { edits.push([id, set]); }) as never;
    await restrictCorePrivateChannels(guild, { roleId: "core", officerRoleId: "coreofficer", chatChannelId: null, voiceChannelId: null, strategyChannelId: "strat" });
    expect(deleted).toEqual(["officer"]);
    expect(edits).toContainEqual(["everyone", { ViewChannel: false }]);
    expect(edits.find(([id]) => id === "core")![1]).toMatchObject({ ViewChannel: true, SendMessages: false });
    expect(edits.find(([id]) => id === "coreofficer")![1]).toMatchObject({ ViewChannel: true, SendMessages: true });
  });

  it("follows a rename and goes with a deleted core", async () => {
    const { core, database, guild, strategies, channels } = world();
    await createCoreChannels(guild, database, "k1", { strategies: true });
    core["name"] = "Friday";
    await renameCoreDiscord(guild, core as never, "en", "Pull Before Ready");
    expect(strategies()!.name).toBe("friday-strategies");
    await deleteCoreDiscord(guild, core as never);
    expect(channels.size).toBe(0);
  });
});

describe("the cards", () => {
  async function posted(over: Record<string, unknown> = {}, language = "en", gameEdition = "forever") {
    const made = world(over, language, gameEdition);
    await createCoreChannels(made.guild, made.database, "k1", { strategies: true });
    await forever(() => syncCoreStrategies(made.guild, made.database, "k1"));
    return { ...made, room: made.strategies()! };
  }

  it("pins the list on top with a link to each boss's card, each with its button", async () => {
    const { core, rows, room } = await posted();
    const messages = room.order.map((id) => room.sent.get(id)!);
    const [barrow, hyjal] = STRATEGY_RAIDS;
    expect(messages.map(title)).toEqual(["Barrow Deeps · strategies", ...barrow!.bosses.map((boss) => boss.name), "Hyjal Summit · strategies", ...hyjal!.bosses.map((boss) => boss.name), "Onyxia"]);
    // The other raids: on the list, with their own list and pictures.
    expect(text(messages[0]!)).toContain(`**Also in this channel:** [Hyjal Summit](https://discord.com/channels/discord/${room.id}/${room.order[10]}) · [Onyxia's Lair](https://discord.com/channels/discord/${room.id}/${room.order[24]})`);
    expect(text(messages[10]!)).toContain(`[Bandalar](https://discord.com/channels/discord/${room.id}/${room.order[11]})`);
    expect(room.pins).toEqual([room.order[0]]);
    expect(core["strategyMessageId"]).toBe(room.order[0]);
    expect(text(messages[0]!)).toContain(`[Chillhowl](https://discord.com/channels/discord/${room.id}/${room.order[1]})`);
    expect(text(messages[0]!)).toContain("Notes from our officers: 0 of 9");
    // Kevin's pictures: the overview on the list, one on each boss's card.
    expect(messages.map((payload) => payload.embeds[0]!.data.image?.url)).toEqual(["overview", ...barrow!.bosses.map((boss) => boss.key), "overview", ...hyjal!.bosses.map((boss) => boss.key), "onyxia"].map((name) => `attachment://${name}.jpg`));
    expect(messages.map((payload) => payload.files![0]!.name)).toEqual(["overview", ...barrow!.bosses.map((boss) => boss.key), "overview", ...hyjal!.bosses.map((boss) => boss.key), "onyxia"].map((name) => `${name}.jpg`));
    expect(messages[1]!.components[0]!.toJSON().components[0]).toMatchObject({ custom_id: strategyEditId("k1", "barrow", "chillhowl"), label: "Add our notes" });
    expect(rows).toHaveLength(24);
  });

  it("speaks French on a French server", async () => {
    const { room } = await posted({}, "fr");
    expect(text(room.sent.get(room.order[0]!)!)).toContain("Seul ce core lit ce salon");
    expect(room.sent.get(room.order[1]!)!.components[0]!.toJSON().components[0]!.label).toBe("Ajouter nos notes");
  });

  it("brings each raid's own guide, in the raid's order, on English and French servers", async () => {
    for (const language of ["en", "fr"]) for (const raid of STRATEGY_RAIDS) {
      const { room, rows } = await posted({ raidSize: raid.size }, language);
      const messages = room.order.map((id) => room.sent.get(id)!);
      expect(messages.slice(1, 1 + raid.bosses.length).map(title)).toEqual(raid.bosses.map((boss) => boss.name));
      expect(messages.slice(0, 1 + raid.bosses.length).map((payload) => payload.files![0]?.name)).toEqual([raid.overview ? "overview.jpg" : undefined, ...raid.bosses.map((boss) => `${boss.key}.jpg`)]);
      expect(text(messages[0]!)).toContain(language === "fr" ? `Notes de nos officiers : 0 sur ${raid.bosses.length}` : `Notes from our officers: 0 of ${raid.bosses.length}`);
      // Every raid's bosses are there once, whichever raid is the core's.
      for (const boss of STRATEGY_RAIDS.flatMap((entry) => entry.bosses)) expect(messages.filter((payload) => title(payload) === boss.name)).toHaveLength(1);
      expect(rows.filter((row) => row.bossKey === "overview").map((row) => row.raidKey).sort()).toEqual(["barrow", "hyjal"].filter((key) => key !== raid.key));
    }
  });

  it("goes by the core's own guild, whoever asks: a refresh from elsewhere never takes the cards away", async () => {
    const { guild, database, room } = await posted();
    const before = [...room.sent.keys()];
    expect(await withEdition("classic-tbc", () => syncCoreStrategies(guild, database, "k1"))).toBe(true);
    expect([...room.sent.keys()]).toEqual(before);
    // Another WoW version has no boss list: one message, and its officers write there.
    const other = await posted({}, "en", "classic-tbc");
    expect(other.room.order).toHaveLength(1);
    expect(text(other.room.sent.get(other.room.order[0]!)!)).toContain("no boss list for this size");
  });

  it("works without the right to pin, and says so when it may not post, with nothing lost", async () => {
    const made = world();
    await createCoreChannels(made.guild, made.database, "k1", { strategies: true });
    const room = made.strategies()!;
    room.messages.pin = async () => { throw Object.assign(new Error("Missing Permissions"), { code: 50013 }); };
    expect(await syncCoreStrategies(made.guild, made.database, "k1")).toBe(true);
    expect(room.order).toHaveLength(25);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const edit = room.messages.edit, saved = made.rows.map((row) => ({ ...row }));
    room.messages.edit = async () => { throw Object.assign(new Error("Missing Access"), { code: 50001 }); };
    expect(await syncCoreStrategies(made.guild, made.database, "k1")).toBe(false);
    expect(made.rows).toEqual(saved);
    room.messages.edit = edit;
    expect(await syncCoreStrategies(made.guild, made.database, "k1")).toBe(true);
    expect(room.order).toHaveLength(25);
    log.mockRestore();
  });

  it("waits for the core's size, then fills in without a second list", async () => {
    const made = await posted({ raidSize: null });
    // Every raid is there already; the size only says which one is the core's own.
    expect(made.room.order).toHaveLength(26);
    expect(text(made.room.sent.get(made.room.order[0]!)!)).toContain("Set the core's size");
    made.core["raidSize"] = 10;
    // Two at once (a double click) still post each card once.
    await Promise.all([forever(() => syncCoreStrategies(made.guild, made.database, "k1")), forever(() => syncCoreStrategies(made.guild, made.database, "k1"))]);
    expect(made.room.order).toHaveLength(26);
    expect(made.room.sent.size).toBe(25);
    expect(title(made.room.sent.get(made.room.order[0]!)!)).toBe("Barrow Deeps · strategies");
  });

  it("saves a plan, updates its card and the count, and never replaces a plan written meanwhile", async () => {
    const { rows, room, database, guild } = await posted();
    const input = { coreId: "k1", raidKey: "barrow", bossKey: "chillhowl", stamp: "0" };
    expect(await saveCoreStrategy(database, { ...input, plan: " Tank by the door \n" })).toBe("saved");
    expect(await saveCoreStrategy(database, { ...input, plan: "Something else" })).toBe("changed");
    const row = rows.find((entry) => entry.bossKey === "chillhowl")!;
    expect(row.plan).toBe("Tank by the door");
    await forever(() => syncCoreStrategies(guild, database, "k1", { raidKey: "barrow", bossKey: "chillhowl" }));
    expect(text(room.sent.get(row.messageId!)!)).toMatch(/^Tank by the door\n-# Updated <t:\d+:D>$/);
    expect(text(room.sent.get(room.order[0]!)!)).toContain("📝 [Chillhowl]");
    expect(text(room.sent.get(room.order[0]!)!)).toContain("Notes from our officers: 1 of 9");
    const stamp = parseStrategyId(strategySaveId("k1", "barrow", "chillhowl", row.planAt))!.stamp;
    expect(await saveCoreStrategy(database, { ...input, stamp, plan: "" })).toBe("saved");
    expect(row.plan).toBe("");
  });

  it("gives a channel made before the pictures the pictures too, once, and keeps its officers' notes", async () => {
    const { rows, room, database, guild } = await posted();
    // As the first version left it: text cards only, eight of them, one with a plan.
    await saveCoreStrategy(database, { coreId: "k1", raidKey: "barrow", bossKey: "amethrax", plan: "Spread", stamp: "0" });
    const old = rows.find((entry) => entry.bossKey === "amethrax")!.messageId!;
    room.sent.set(old, { embeds: [{ data: { title: "Amethrax", description: "Spread" } }], components: [] });
    const secret = rows.findIndex((entry) => entry.bossKey === "umbrinoth");
    room.sent.delete(rows[secret]!.messageId!);
    rows.splice(secret, 1);
    await forever(() => syncCoreStrategies(guild, database, "k1"));
    const card = room.sent.get(old)!;
    expect(text(card)).toContain("Spread");
    expect(card.embeds[0]!.data.image!.url).toBe("attachment://amethrax.jpg");
    expect(card.files).toHaveLength(1);
    expect(card.attachments).toEqual([]);
    expect([...room.sent.values()].map(title)).toContain("Umbrinoth");
    expect(room.sent.size).toBe(25);
  });

  it("adds the other raids to a channel that has only its own, once, notes and cards untouched", async () => {
    const { core, rows, room, database, guild } = await posted();
    // As PR 2052 left Pull Before Ready's channel: its own raid only.
    await saveCoreStrategy(database, { coreId: "k1", raidKey: "barrow", bossKey: "chillhowl", plan: "Tank by the door", stamp: "0" });
    for (const row of rows.filter((entry) => entry.raidKey !== "barrow")) room.sent.delete(row.messageId!);
    rows.splice(0, rows.length, ...rows.filter((entry) => entry.raidKey === "barrow"));
    const own = [...room.sent.keys()], pinned = core["strategyMessageId"];
    expect(own).toHaveLength(10);
    for (let press = 0; press < 2; press++) expect(await syncCoreStrategies(guild, database, "k1")).toBe(true);
    expect([...room.sent.keys()].slice(0, 10)).toEqual(own);
    expect(room.sent.size).toBe(25);
    expect(core["strategyMessageId"]).toBe(pinned);
    expect(room.pins).toEqual([pinned]);
    expect(text(room.sent.get(rows.find((row) => row.bossKey === "chillhowl")!.messageId!)!)).toContain("Tank by the door");
  });

  it("updates another raid's card and its list when an officer writes a note there", async () => {
    const { rows, room, database, guild } = await posted();
    await saveCoreStrategy(database, { coreId: "k1", raidKey: "hyjal", bossKey: "bandalar", plan: "Stack left", stamp: "0" });
    expect(await syncCoreStrategies(guild, database, "k1", { raidKey: "hyjal", bossKey: "bandalar" })).toBe(true);
    const at = (key: string) => text(room.sent.get(rows.find((row) => row.raidKey === "hyjal" && row.bossKey === key)!.messageId!)!);
    expect(at("bandalar")).toContain("Stack left");
    expect(at("overview")).toContain("Notes from our officers: 1 of 13");
    expect(text(room.sent.get(room.order[0]!)!)).toContain("0 of 9");
    expect(room.sent.size).toBe(25);
  });

  it("falls back to text cards where the bot may not attach files", async () => {
    const { room, guild, database } = await posted();
    room.attach = false;
    await forever(() => syncCoreStrategies(guild, database, "k1"));
    const card = room.sent.get(room.order[1]!)!;
    expect(card.files).toEqual([]);
    expect(text(card)).toBe("No plan yet.");
  });

  it("keeps written plans when the core changes raid, and brings them back after the channel was deleted", async () => {
    const made = await posted();
    await saveCoreStrategy(made.database, { coreId: "k1", raidKey: "barrow", bossKey: "amethrax", plan: "Spread", stamp: "0" });
    made.core["raidSize"] = 20;
    await forever(() => syncCoreStrategies(made.guild, made.database, "k1"));
    const titles = () => [...made.strategies()!.sent.values()].map(title);
    expect(titles()).toContain("Amethrax");
    expect(titles()[0]).toBe("Hyjal Summit · strategies");
    expect(titles().filter((name) => name === "Hyjal Summit · strategies")).toHaveLength(1);
    expect(titles()).toContain("Barrow Deeps · strategies");
    expect(titles()).toHaveLength(25);
    // Deleted by hand: a refresh leaves it deleted, an officer's "Create channels & role" makes it again with the plan.
    made.core["raidSize"] = 10;
    await made.room.delete();
    expect(await forever(() => syncCoreStrategies(made.guild, made.database, "k1"))).toBe(false);
    expect(made.strategies()).toBeUndefined();
    await createCoreChannels(made.guild, made.database, "k1", { strategies: true });
    await forever(() => syncCoreStrategies(made.guild, made.database, "k1"));
    expect([...made.strategies()!.sent.values()].find((payload) => title(payload) === "Amethrax")!.embeds[0]!.data.description).toContain("Spread");
    expect(titles()).toHaveLength(25);
  });
});

describe("the button and its form", () => {
  const roles = new Collection([["coreofficer", { id: "coreofficer", name: "Pull Before Ready Officer" }], ["core", { id: "core", name: "Pull Before Ready" }]]);
  const click = (customId: string, role: string, over: Record<string, unknown> = {}) => ({ customId, guildId: "discord", guild: { id: "discord", roles: { cache: roles }, channels: { fetch: async () => null } }, user: { id: "u1" },
    member: { permissions: { has: () => false }, roles: { cache: roles.filter((entry) => entry.id === role) } }, isButton: () => true, reply: vi.fn(), showModal: vi.fn(), deferReply: vi.fn(), editReply: vi.fn(), followUp: vi.fn(), ...over });
  beforeEach(() => { mocks.core.mockResolvedValue({ id: "k1", guildId: "g", name: "Pull Before Ready", officerRoleId: "coreofficer" }); mocks.coreFull.mockResolvedValue(null); });

  it("opens the form with the current plan for the core's officer, and refuses a member", async () => {
    mocks.row.mockResolvedValue({ plan: "Tank by the door", planAt: new Date(1_000_000) });
    const officer = click(strategyEditId("k1", "barrow", "chillhowl"), "coreofficer");
    await handleCoreStrategy(officer as never);
    const modal = officer.showModal.mock.calls[0]![0].toJSON();
    expect(modal.title).toBe("Chillhowl");
    expect(JSON.stringify(modal)).toContain("Tank by the door");
    expect(mocks.core.mock.calls[0]![0].where).toEqual({ id: "k1", guild: { discordId: "discord" } });
    const member = click(strategyEditId("k1", "barrow", "chillhowl"), "core");
    await handleCoreStrategy(member as never);
    expect(member.showModal).not.toHaveBeenCalled();
    expect(member.reply.mock.calls[0]![0].content).toContain("required");
  });

  it("checks the right again on the form, and hands the text back when another officer was faster", async () => {
    const form = { isButton: () => false, fields: { getTextInputValue: () => "My plan" } };
    const member = click(strategySaveId("k1", "barrow", "chillhowl", null), "core", form);
    await handleCoreStrategy(member as never);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    mocks.updateMany.mockResolvedValue({ count: 0 });
    const officer = click(strategySaveId("k1", "barrow", "chillhowl", null), "coreofficer", { ...form, id: "i1" });
    await handleCoreStrategy(officer as never);
    const answer = officer.editReply.mock.calls[0]![0];
    expect(answer.content).toContain("Another officer changed");
    expect(answer.embeds[0].data.description).toBe("My plan");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("ignores an id it did not write", () => {
    for (const bad of ["corestrat:edit:k1:barrow:nobody", "corestrat:save:k1:barrow:chillhowl", "corestrat:drop:k1:barrow:chillhowl", "other:edit:k1:barrow:chillhowl"]) expect(parseStrategyId(bad)).toBeNull();
  });
});
