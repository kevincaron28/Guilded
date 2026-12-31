import assert from "node:assert/strict";
import { ChannelType, PermissionFlagsBits as P } from "discord.js";

// Setup as a server meets it (31 December 2026): the real /setup and /config against a pretend Discord that refuses what
// Discord refuses, and a real disposable database. New servers, servers with their own channels and roles, missing bot
// permissions, no Community features, every WoW version, and servers set up on an older version.
const value = process.env["TEST_DATABASE_URL"];
if (!value) throw new Error("TEST_DATABASE_URL required");
const url = new URL(value);
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/guilded_release_test") throw new Error("Disposable local database required");
process.env["DATABASE_URL"] = value;

const { CAREFUL_EVERYONE, FakeDiscord, FAKE_GUILD_ID, fakeCommand } = await import("../tests/helpers/fake-discord.js");
const { BOT_INVITE_PERMISSIONS } = await import("../src/services/bot-permissions.js");
const { executeSetup } = await import("../src/commands/setup.js");
const { executeConfig } = await import("../src/commands/settings.js");
const { executeRaid } = await import("../src/commands/raid.js");
const { withEdition } = await import("../src/services/edition-context.js");
const { GAME_EDITIONS } = await import("../companion/game-edition.mjs");
const { executeOfficerPanel, handleOfficerPanel, PANEL_SUBJECTS } = await import("../src/commands/officer-panel.js");
const { prisma } = await import("../src/database.js");

type Options = ConstructorParameters<typeof FakeDiscord>[0];
type Screen = ReturnType<typeof fakeCommand>;
type Json = Record<string, unknown>;
const fields = (await prisma.$queryRaw<{ column_name: string }[]>`SELECT column_name FROM information_schema.columns WHERE table_name = 'GuildSettings' AND data_type = 'text'`).map((row) => row.column_name);
const channelFields = fields.filter((name) => /ChannelId$/.test(name));

async function clear(): Promise<void> {
  await prisma.guild.deleteMany({ where: { discordId: FAKE_GUILD_ID } });
  await prisma.streamAnnounceConfig.deleteMany({ where: { discordId: FAKE_GUILD_ID } });
}
const server = (options: Partial<Options> = {}) => new FakeDiscord({ permissions: BOT_INVITE_PERMISSIONS, everyone: CAREFUL_EVERYONE, ...options });
const settings = async () => (await prisma.guildSettings.findFirstOrThrow({ where: { guild: { discordId: FAKE_GUILD_ID } } })) as unknown as Json;
/** The "Last action" line above the setup screen. */
function said(screen: Screen): string {
  const embed = (screen.last as { embeds?: { fields?: { name: string; value: string }[] }[] } | null)?.embeds?.[0];
  return embed?.fields?.find((field) => /Last action|Dernière action/i.test(field.name))?.value ?? (screen.last as { content?: string } | null)?.content ?? "";
}
async function setup(discord: InstanceType<typeof FakeDiscord>, french = false): Promise<Screen> {
  const screen = fakeCommand(discord, { sub: "start" });
  await executeSetup(screen.interaction);
  if (french) await screen.click("setup:lang-fr");
  return screen;
}
async function config(discord: InstanceType<typeof FakeDiscord>, sub: string, options: Json = {}): Promise<string> {
  const command = fakeCommand(discord, { command: "config", sub, ...options });
  await executeConfig(command.interaction);
  const last = command.last as { content?: string; embeds?: { fields: { name: string; value: string }[] }[] };
  return [last.content ?? "", ...(last.embeds ?? []).flatMap((embed) => embed.fields.map((field) => `${field.name}\n${field.value}`))].join("\n");
}
const CORE = ["notifyChannelId", "raidSignupChannelId", "logChannelId", "readinessChannelId", "craftChannelId", "dungeonSignupChannelId", "dungeonLeaderboardChannelId", "weeklyReportChannelId", "guideChannelId"];
async function complete(discord: InstanceType<typeof FakeDiscord>, label: string): Promise<void> {
  const now = await settings();
  for (const field of CORE) assert.ok(typeof now[field] === "string" && discord.channels.has(now[field]), `${label}: ${field} is missing`);
}

// 1. Brand-new servers, one press.
const without = (...names: bigint[]) => names.reduce((bits, name) => bits & ~name, BOT_INVITE_PERMISSIONS);
const fresh: [string, Partial<Options>, boolean][] = [
  ["Community on", { community: true }, false],
  ["Community off", {}, false],
  ["Community off, French", { locale: "fr" }, true],
  ["no Pin Messages", { permissions: without(P.PinMessages) }, false],
  ["no Manage Threads, Attach Files or Manage Messages", { permissions: without(P.ManageThreads, P.AttachFiles, P.ManageMessages) }, true],
  ["its own channels and roles", { roles: [{ name: "Membre" }, { name: "Officier" }, { name: "Admin", permissions: P.Administrator }], botAbove: 2,
    channels: [{ name: "Texte", type: ChannelType.GuildCategory }, { name: "général", parent: "Texte" }, { name: "secret", hidden: true }, { name: "Vocal", type: ChannelType.GuildVoice }] }, true]
];
for (const [label, options, french] of fresh) {
  await clear();
  const discord = server(options), before = [...discord.channels.values()].map((channel) => ({ ...channel }));
  const screen = await setup(discord, french);
  await screen.click("setup:quick-setup");
  await complete(discord, label);
  assert.deepEqual(screen.refusals, [], `${label}: a screen broke a Discord limit`);
  for (const channel of before) assert.equal(discord.channels.get(channel.id)?.name, channel.name, `${label}: an existing channel changed`);
  const count = discord.channels.size;
  await screen.click("setup:restart").catch(() => undefined);
  const again = await setup(discord, french);
  await again.click("setup:quick-setup");
  assert.equal(discord.channels.size, count, `${label}: a second run made channels twice`);
}

// 2. Without a permission setup can't do without, it stops, names it, and changes nothing.
for (const [name, bit] of [["Manage Roles", P.ManageRoles], ["Manage Channels", P.ManageChannels]] as const) {
  await clear();
  const discord = server({ permissions: without(bit) }), roles = discord.roles.size;
  const screen = await setup(discord);
  await screen.click("setup:quick-setup");
  assert.match(said(screen), new RegExp(name), `${name} is not named`);
  assert.equal(discord.channels.size, 0); assert.equal(discord.roles.size, roles);
}

// 3. Every WoW version opens and walks through the same screens.
for (const edition of GAME_EDITIONS) await withEdition(edition, async () => {
  await clear();
  const screen = await setup(server());
  for (let step = 0; step < 8; step++) await screen.click("setup:next");
  assert.deepEqual(screen.refusals, [], edition);
});

// 4. Older servers: no settings at all, deleted channels and roles, a channel hidden since, a language no longer offered.
const deleted = "123456789012345678";
for (const [label, make] of [
  ["no settings row", null],
  ["deleted channels and roles", () => ({ ...Object.fromEntries(fields.filter((name) => /(Channel|Message|Role|Category)Id$/.test(name)).map((name) => [name, deleted])), language: "fr", welcomeRoleIds: [deleted] })],
  ["hidden channel", (discord: InstanceType<typeof FakeDiscord>) => Object.fromEntries(channelFields.map((name) => [name, discord.channelNamed("secret")!.id]))],
  ["unknown language", () => ({ language: "de" })]
] as const) {
  await clear();
  const discord = server({ channels: [{ name: "general" }, { name: "secret", hidden: true }] });
  const row = await prisma.guild.create({ data: { discordId: FAKE_GUILD_ID, name: "Older" } });
  if (make) await prisma.guildSettings.create({ data: { guildId: row.id, ...make(discord) } as never });
  const screen = await setup(discord);
  for (let step = 0; step < 8; step++) await screen.click("setup:next");
  await screen.click("setup:update-messages");
  if (label === "hidden channel") assert.match(said(screen), /I can't post in <#\d+> yet.*View Channels/);
  else { await screen.click("setup:create-all-channels"); await complete(discord, label); }
  assert.ok(await config(discord, "view"), label);
  if (label === "deleted channels and roles") assert.match(await config(discord, "view"), /supprimé/);
  assert.deepEqual(screen.refusals, [], label);
}

// 5. Changing settings afterwards: the answer names what is wrong, in the server's language.
for (const french of [false, true]) {
  await clear();
  const discord = server({ channels: [{ name: "general" }, { name: "secret", hidden: true }], roles: [{ name: "Officer" }, { name: "Trial" }] });
  await setup(discord, french);
  const open = discord.guild.channels.cache.find((channel) => channel.name === "general"), hidden = discord.guild.channels.cache.find((channel) => channel.name === "secret");
  const role = (name: string) => discord.guild.roles.cache.find((entry) => entry.name === name);
  const cannot = french ? /Je ne peux pas encore publier.*Voir les salons/ : /I can't post in.*View Channels/;
  for (const which of ["notify-channel", "raid-channel", "craft-channel", "dungeon-channel", "dungeon-leaderboard-channel", "dungeon-signup-channel", "guide"]) {
    assert.doesNotMatch(await config(discord, "channel", { which, channel: open }), /⚠️/, which);
    assert.match(await config(discord, "channel", { which, channel: hidden }), cannot, which);
  }
  for (const which of ["log-channel", "readiness-channel", "application-channel"]) assert.match(await config(discord, "channel", { which, channel: open }), french ? /Tout le monde peut lire/ : /Everyone can read/, which);
  assert.match(await config(discord, "starboard", { channel: hidden }), cannot);
  assert.match(await config(discord, "farewell", { channel: hidden }), cannot);
  assert.match(await config(discord, "set", { setting: "attendanceDkp", value: 12 }), french ? /Présence : 12 DKP \(avant : 10\)/ : /Attendance: 12 DKP \(it was 10\)/);
  await assert.rejects(config(discord, "roles", { applicant: role("Officer") }), french ? /rôle d'équipe/ : /staff or bot role/);
  assert.match(await config(discord, "roles", { applicant: role("Trial") }), /<@&\d+>/);
}
// 6. A first evening: setup opens in the officer's own Discord language, and a new raid says where it is or why nobody sees it.
{
  await clear();
  const discord = server({ channels: [{ name: "general" }, { name: "secret", hidden: true }] });
  const create = async (): Promise<string> => {
    const command = fakeCommand(discord, { command: "raid", sub: "create", title: "Molten Core", time: "friday 8pm" });
    await executeRaid(command.interaction);
    return (command.last as { content: string }).content;
  };
  assert.match(await create(), /Nobody sees it yet.*\/config channel/);
  await config(discord, "channel", { which: "raid-channel", channel: discord.guild.channels.cache.find((channel) => channel.name === "secret") });
  assert.match(await create(), /I can't post in/);
  await config(discord, "channel", { which: "raid-channel", channel: discord.guild.channels.cache.find((channel) => channel.name === "general") });
  assert.match(await create(), /It is in <#\d+>[^]*America\/Toronto/);
  await clear();
  const screen = fakeCommand(server(), { sub: "start", locale: "fr" });
  await executeSetup(screen.interaction);
  await screen.click("setup:quick-setup");
  assert.equal((await settings())["language"], "fr");
  const shown = JSON.stringify(screen.last);
  assert.match(shown, /America\/Toronto/);
  assert.doesNotMatch(shown, /create-all-channels|"disabled":true/, "nothing is left to create after the one-press setup");
}
// 7. The officer menu: every screen opens and every button answers, on an empty server and on one with a core and a raid.
for (const french of [false, true]) for (const full of [false, true]) {
  await clear();
  const discord = server({ channels: [{ name: "general" }] });
  const screen = await setup(discord, french);
  const guildId = (await prisma.guild.findFirstOrThrow({ where: { discordId: FAKE_GUILD_ID } })).id;
  if (full) {
    const core = await prisma.raidCore.create({ data: { guildId, name: "Pull Before Ready", schedule: "Wednesday 8 PM" } });
    await prisma.raid.create({ data: { guildId, coreId: core.id, title: "Barrow Deeps", createdBy: "test", scheduledAt: new Date(Date.now() + 86_400_000) } });
  }
  const typed = fakeCommand(discord, { command: "officer", sub: "panel" });
  await executeOfficerPanel(typed.interaction);
  const home = typed.last as unknown;
  const answer = async (shown: unknown, id: string, values?: string[], ephemeral = true): Promise<unknown> => {
    await handleOfficerPanel(typed.press(shown, id, values, ephemeral) as never);
    return structuredClone(typed.last) as unknown;
  };
  for (const subject of PANEL_SUBJECTS) {
    const opened = (await answer(home, `opanel:${guildId}:go-${subject.key}`, undefined, false)) as { components: { components: { custom_id: string; options?: { value: string }[] }[] }[] };
    const pick = opened.components.flatMap((row) => row.components).find((part) => part.options);
    assert.equal(Boolean(pick), full && Boolean(subject.pick), `${subject.key}: the list to pick from`);
    if (pick) assert.ok(((await answer(opened, pick.custom_id, [pick.options![0]!.value])) as { components: unknown[] }).components.length, `${subject.key}: nothing opened for the pick`);
    for (const tool of subject.tools) {
      const before = typed.replies.length + typed.modals.length;
      await answer(opened, `opanel:${guildId}:${tool.key}`);
      assert.ok(typed.replies.length + typed.modals.length > before, `${tool.path} did not answer`);
      assert.deepEqual(typed.open, [], `${tool.path} answers where everyone can read`);
      if (process.env["SHOW"]) console.log(`[${french ? "fr" : "en"}${full ? " full" : ""}] ${tool.path} →`, JSON.stringify((typed.last as { content?: string }).content ?? "").slice(0, 300));
    }
    await answer(opened, `opanel:${guildId}:home`);
  }
  assert.deepEqual(typed.refusals, []); assert.deepEqual(screen.refusals, []);
}
await clear();
await prisma.$disconnect();
console.log("Setup and settings: new, existing, restricted, older servers, every WoW version and the officer menu passed.");
process.exit(0);
