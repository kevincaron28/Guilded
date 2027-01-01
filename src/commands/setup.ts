import { finderIsMerged } from "../services/group-finder.js";
import { bindGuildScope } from "../services/guild-scope.js";
import { currentGuildScope, guildWhere } from "../services/guild-scope.js";
import { isPermissionRoleName } from "../permissions.js";
import {
  ActionRowBuilder,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  PermissionsBitField,
  RoleSelectMenuBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type Guild as DiscordGuild,
  type GuildBasedChannel,
  type GuildMember,
  type MessageComponentInteraction,
  OverwriteType,
  type OverwriteResolvable,
  type CategoryChannel,
  type Role,
  MessageFlags,
} from "discord.js";
import type { GuildSettings } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { config } from "../config.js";
import { classLeaderRoleName, hasPermission, isPermissionRole, permissionRoleNames, roleNamesFor, type Permission } from "../permissions.js";
import { currentEdition } from "../services/edition-context.js";
import { editionClass, editionClasses } from "../services/edition-facts.js";
import { commandVisibility } from "../services/command-visibility.js";
import { inviteChannelCandidates, pickInviteChannel } from "../services/invite-extras.js";
import { formatChecks, progressLine, publicSharingNotice, requiredProgress, setupChecks, setupComplete, setupErrorNote, type ChannelFact, type SetupFacts } from "../services/setup-status.js";
import { rosterFreshness } from "../services/guild-data.js";
import { blockedMemberCount, botCanRename } from "../services/nickname-sync.js";
import { guildService, requireGuildContext } from "./context.js";
import { openBoardChannels } from "../services/board-permissions.js";
import { honorRolesBlocked } from "../services/community-honors.js";
import { deleteWhosWhoPost, hasWhosWhoPost } from "../services/whos-who-board.js";
import { archiveForRetire, deleteRetiredChannel, forgetRetirePlan, isManagedChannel, retirePlan } from "../services/channel-retire.js";
import { sendWelcome, welcomeDelivery } from "../services/housekeeping.js";
import { ensureWelcomePanel, MAX_ONBOARDING_ROLES, rulesGateActive } from "../services/onboarding.js";
import { isValidTimeZone } from "../services/raid-time.js";
import { updateDungeonLeaderboard } from "../services/dungeon-leaderboard.js";
import { ensureDungeonSignupGuide } from "../services/dungeon-guide.js";
import { ensureAllCoresDiscord } from "../services/raid-core.js";
import { channelAccessNote, officerChannelNote } from "../services/channel-access.js";
import { botMessageFacts, ensureBotGuide, gettingStartedPost, updateBotMessages } from "../services/bot-messages.js";
import { dungeonGuideState, LFG_ROLE_NAMES } from "../services/dungeon-guide.js";
import { ensureTextBoardGuide, guideButtons as craftGuideButtons, guideText as craftGuideText } from "./craft-board.js";
import { grantable, grantableOptions, missingPermissionNote } from "../services/grantable.js";
import { asLang, tx, type Lang } from "../i18n.js";
import { selfRoleProblem } from "../services/selfrole.js";
import { CATEGORY_NAMES, COMMUNITY_CATEGORY_NAMES, COMMUNITY_CHANNEL_SPECS, communityChannelNames, PVP_SETUP_NAMES, BG_SETUP_NAMES, WOW_HUB_CHANNELS, RETIRED_HUB_CHANNELS, looseChannelName, isSetupLeftover, categoryNames, channelNames, channelSpec, type Access, type CategoryKey, type ChannelField } from "../setup-names.js";
import { forgetAnswerSettings } from "./faq.js";
import { BRAND } from "../brand.js";
import { hostedPilot } from "../hosted-pilot.js";
import { LITE_SETUP_STEPS } from "./lite.js";
import { cantPostLine, FINISH_SETUP_PREFIX, finishSetupLabel, missingSetupPermissions, STORE_URL, welcomeNewServer, type HalfSetup } from "../services/setup-welcome.js";
import { COMPANION_DOWNLOAD_URL } from "../services/companion-download.js";
import { boardTagNames, postBoardGuide } from "./craft-board.js";
import { ensureRaceBoard, RACE_CHANNEL_NAMES } from "../services/race-board.js";
import { boardChannelIds, repairBoardPermissions } from "../services/board-permissions.js";
import { ensureBattlegroundSetup, ensurePvpModule, BG_SETUP_PARTS, BG_SETUP_FIELDS } from "../services/battleground-setup.js";
import { communitySetupState, ensureCommunitySetup } from "../services/community-setup.js";
import { REALMS, REGIONS, houseLabel, type Region } from "../services/goldcandle-prices.js";
import { enabledPlatforms, ensureStreamPanel } from "./streams.js";
import { PLATFORM_NAMES } from "../services/stream-alerts.js";
import { channelIsGone, clearDanglingChannels } from "../services/dangling-channels.js";
import { ensureInviteGuide } from "../services/recruiting-kit.js";

// Guided first-time setup. One private message that walks an admin through
// seven steps with buttons and dropdowns only (no IDs, no typing):
//   1 roles  2 channels  3 dungeon channels  4 extra channels  5 welcome  6 auto-roles  7 EPGP & automation  8 summary
// Safe to re-run any time: it shows what's already set and changes only
// what you click. `/setup start status:true` shows just the checklist.

export const setupCommand = new SlashCommandBuilder()
  .setName("setup")
  .setDescription(`Guided ${BRAND.name} setup (admins). Safe to rerun.`)
  .setDescriptionLocalizations({ fr: `Configuration guidée de ${BRAND.name} (administrateurs). Peut être relancée en tout temps.` })
  .addBooleanOption((o) => o.setName("status").setDescription("Only show the setup checklist"));

const REQUIRED_ROLES: Permission[] = ["guildMaster", "officer", "raidLeader", "dkpOfficer"];
const OPTIONAL_ROLES: Permission[] = ["lootLeader", "classLeader"];
const ADDON_URL = "https://www.curseforge.com/wow/addons/guilded";

const RECOMMENDED_EPGP = {
  attendanceDkp: 10,
  lateAttendanceDkp: 5,
  bossKillDkp: 5,
  epCompletionBonus: 10,
  baseGp: 100,
  epgpDecayPercent: 0.1,
  minimumBid: 10,
  bidIncrement: 5
};

const STEP_TITLES = [
  "Welcome", "Step 1 of 7 — Permission roles", "Step 2 of 7 — Channels", "Step 3 of 7 — Raid team channels",
  "Step 4 of 7 — Dungeon channels", "Step 5 of 7 — Welcome message", "Step 6 of 7 — New member roles",
  "Step 7 of 7 — EPGP, time & language", "All done"
];
const LAST_STEP = 7;
/** A step as its screen is headed ("Step 5 of 7 — Welcome message"), for the commands that change the same setting (settings.ts). */
export const setupStepName = (step: number, lang: Lang): string => tx(lang, STEP_TITLES[step] ?? "");
// The checklist's "use an existing channel for…" choice, until the channel is picked (per guild).
const pendingField = new Map<string, ChannelField>();
// "Retire an old channel": picking (true) until a channel is chosen and archived; then confirming (retirePlan).
const retiring = new Set<string>();
// 9.0.2: the retired Who's who post. An officer presses the offer button, then confirms or keeps it (per guild).
const whosAsk = new Set<string>();
const SUMMARY_STEP = 8;
const BG_SETUP_STEP = 9;
// GoldCandle (7 December 2026, owner): optional market channel with the GoldCandle auction house recaps.
const GOLDCANDLE_STEP = 10;
// Go-live announcements (7 December 2026, owner): optional streams channel with the "Add my stream" panel.
const STREAMS_STEP = 11;
const STREAM_CHANNEL_NAME: Record<Lang, string> = { en: "live-streams", fr: "streams-en-direct" };
// Wizard messages that still have a live collector. A click on any other `setup:` message (the bot restarted,
// or the wizard timed out) gets an "expired" reply from main.ts instead of Discord's "This interaction failed".
const liveWizardMessages = new Set<string>();
export const isLiveSetupMessage = (messageId: string): boolean => liveWizardMessages.has(messageId);

/** Saved channel ids whose channel was deleted are cleared, so setup treats them as not set (retired #bot-faq included). */
async function pruneDanglingChannels(guild: DiscordGuild, guildId: string): Promise<void> {
  const settings = await guildService.getSettings(guildId);
  if (!settings) return;
  const cleared = await clearDanglingChannels(guild, settings as unknown as Record<string, unknown>,
    (data) => guildService.updateSettings(guildId, data as Parameters<typeof guildService.updateSettings>[1]));
  if (cleared.includes("answerChannelId")) forgetAnswerSettings(guild.id);
}

// Common choices; anything else can be set with /config timezone.
const TIMEZONES: [string, string][] = [
  ["Eastern — Quebec, Ontario, New York", "America/Toronto"],
  ["Atlantic — Maritimes", "America/Halifax"],
  ["Central — Manitoba, Texas", "America/Winnipeg"],
  ["Mountain — Alberta", "America/Edmonton"],
  ["Pacific — British Columbia, California", "America/Vancouver"],
  ["France / Central Europe", "Europe/Paris"],
  ["UK / Ireland", "Europe/London"],
  ["UTC", "UTC"]
];

// ---------------------------------------------------------------------
// Facts about the server, for the checklist
// ---------------------------------------------------------------------

const POSTING = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];

async function channelFact(guild: DiscordGuild, channelId: string | null | undefined): Promise<ChannelFact | null> {
  if (!channelId) return null;
  // A channel Discord says is gone counts as not set; any other failure keeps the old "can't see it" fact.
  const gone = await channelIsGone(guild, channelId);
  if (gone) return null;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel) return { name: "deleted-channel", exists: false, botCanPost: false };
  const me = guild.members.me;
  const perms = me ? channel.permissionsFor(me) : null;
  return {
    name: channel.name,
    exists: true,
    botCanPost: !!perms?.has(POSTING)
  };
}

function botCanAssign(guild: DiscordGuild, roleId: string): { name: string; botCanAssign: boolean } | null {
  const role = guild.roles.cache.get(roleId);
  if (!role) return null;
  const me = guild.members.me;
  const ok = !!me && me.permissions.has(PermissionFlagsBits.ManageRoles) && me.roles.highest.comparePositionTo(role) > 0;
  return { name: role.name, botCanAssign: ok };
}

export async function gatherFacts(guild: DiscordGuild, guildId: string, settings: GuildSettings): Promise<SetupFacts> {
  await guild.roles.fetch();
  const signupChannel = settings.dungeonSignupChannelId
    ? await guild.channels.fetch(settings.dungeonSignupChannelId).catch(() => null)
    : null;
  const guideState = signupChannel?.isTextBased() && "messages" in signupChannel
    ? await dungeonGuideState(signupChannel).catch(() => "missing" as const)
    : null;
  const signupGuide = guideState ? guideState !== "missing" : settings.dungeonSignupChannelId ? false : null;
  const lang = asLang(settings.language);
  const signupCanPin = signupChannel
    ? !!guild.members.me && !!signupChannel.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.PinMessages)
    : null;
  const autoRoles = [settings.applicantRoleId, settings.memberRoleId, settings.rulesRoleId, ...settings.welcomeRoleIds]
    .filter((id): id is string => !!id)
    .map((id) => botCanAssign(guild, id))
    .filter((role): role is { name: string; botCanAssign: boolean } => role !== null);
  return {
    existingRoleNames: guild.roles.cache.map((role) => role.name),
    // One entry per required role: either language's name satisfies it.
    requiredRoleNames: REQUIRED_ROLES.map((permission) => permissionRoleNames(permission)),
    notifyChannel: await channelFact(guild, settings.notifyChannelId),
    raidChannel: await channelFact(guild, settings.raidSignupChannelId),
    logChannel: await channelFact(guild, settings.logChannelId),
    dungeonSignupChannel: await channelFact(guild, settings.dungeonSignupChannelId),
    dungeonSignupGuide: signupGuide,
    dungeonSignupCanPin: signupCanPin,
    dungeonLeaderboardChannel: await channelFact(guild, settings.dungeonLeaderboardChannelId),
    welcomeChannel: welcomeDelivery(settings) === "DM" ? null : await channelFact(guild, settings.welcomeChannelId),
    autoRoles,
    ...(await openBoardChannels(guild, prisma, guildId).then((open) => ({ openBoardChannels: open })).catch(() => ({}))),
    ...(honorRolesBlocked(guildId) ? { honorRolesBlocked: true } : {}),
    ...(settings.nicknameSyncEnabled !== false ? { nicknameSyncReady: botCanRename(guild), nicknameBlockedMembers: blockedMemberCount(guild) } : {}),
    epgpConfigured: settings.baseGp > 0,
    remindersOn: settings.raidReminderMinutes > 0,
    weeklyReportOn: settings.weeklyReportEnabled,
    companionPaired: (await prisma.companionCredential.count({ where: { revokedAt: null, member: { guildId, status: "ACTIVE" } } })) > 0,
    linkedCharacters: await prisma.character.count({ where: { member: { guildId, isTest: false } } }),
    officerSyncAt: (await prisma.guild.findUnique({ where: { id: guildId }, select: { officerSyncAt: true } }))?.officerSyncAt ?? null,
    ...(await rosterFreshness(prisma, guildId).then((rosterUpdate) => ({ rosterUpdate })).catch(() => ({}))),
    dungeonSignupGuideOutdated: guideState === "outdated",
    extraChannels: await Promise.all((["readinessChannelId", "craftChannelId", "craftOrdersChannelId", "craftArchiveChannelId", "craftLadderChannelId", "applicationChannelId", "attendanceChannelId", "guideChannelId", "dungeonChannelId", "weeklyReportChannelId", "inviteChannelId"] as const)
      .map(async (field) => ({ field, fact: await channelFact(guild, settings[field]) }))),
    messageContentIntent: config.MESSAGE_CONTENT_INTENT,
    community: await communitySetupState(prisma, guildId).catch(() => null),
    botMessages: await botMessageFacts(guild, prisma, settings, lang, craftGuideText(lang)).catch(() => []),
    commandAccess: await commandVisibility(guild),
    ...(settings.worldPvpEnabled !== false && !settings.bgStatsChannelId ? { worldPvpPanelMissing: true } : {})
  };
}

// ---------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------

const button = (id: string, label: string, style: ButtonStyle = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(`setup:${id}`).setLabel(label).setStyle(style).setDisabled(disabled);

function navRow(step: number, lang: Lang, extra: ButtonBuilder[] = []) {
  const row = new ActionRowBuilder<ButtonBuilder>();
  if (step > 1) row.addComponents(button("back", tx(lang, "◀ Back")));
  row.addComponents(...extra);
  row.addComponents(button("next", step >= LAST_STEP ? tx(lang, "Finish ▶") : tx(lang, "Next ▶"), ButtonStyle.Primary));
  return row;
}

// The pinned onboarding panel follows the welcome settings: called after each change to them.
async function refreshWelcomePanel(guild: DiscordGuild, guildId: string, lang: Lang): Promise<void> {
  const settings = await guildService.getSettings(guildId);
  if (!settings?.welcomeChannelId) return;
  const channel = await guild.channels.fetch(settings.welcomeChannelId).catch(() => null);
  if (channel?.isTextBased() && "messages" in channel) await ensureWelcomePanel(channel, settings, lang).catch(() => undefined);
}

const channelLabel = (lang: Lang, id: string | null) => id ? `<#${id}>` : tx(lang, "*not set*");
const roleLabel = (lang: Lang, id: string | null) => id ? `<@&${id}>` : tx(lang, "*not set*");
const same = (lang: Lang, id: string | null | undefined, fallback: string) => id ? `<#${id}>` : tx(lang, fallback);

/** The progress line on the wizard steps: the four required items (roles, then the three core channels), read without network calls. */
function quickProgress(guild: DiscordGuild, settings: GuildSettings, lang: Lang): string {
  const rolesOk = REQUIRED_ROLES.every((permission) => guild.roles.cache.some((role) => isPermissionRole(permission, role)));
  const done = [rolesOk, Boolean(settings.notifyChannelId), Boolean(settings.raidSignupChannelId), Boolean(settings.logChannelId)].filter(Boolean).length;
  return progressLine(done, 4, lang);
}

/** A warning line when the bot's role lacks what /setup needs to create roles and channels; empty when it has it. */
function permissionWarning(guild: DiscordGuild, lang: Lang): string[] {
  const missing = missingSetupPermissions(guild, lang);
  return missing.length ? [tx(lang, "⚠️ **I'm missing {permissions}.** I can't create roles or channels until you turn them on: Server Settings > Roles > {name}.", { permissions: missing.join(", "), name: BRAND.name }), ""] : [];
}

/** What every server needs, as the checklist names it: the four officer roles and these three channels. */
const REQUIRED_CHANNELS: [ChannelField, string][] = [["notifyChannelId", "Announcements channel"], ["raidSignupChannelId", "Raid signups channel"], ["logChannelId", "Officer log channel"]];

/** A required channel as Discord shows it: usable, not there, or there but closed to the bot's role (`cantPost`, with its name when the bot sees it). Throws when Discord can't answer. */
async function requiredChannel(guild: DiscordGuild, id: string | null): Promise<"ok" | "missing" | { cantPost: string | null }> {
  if (!id || await channelIsGone(guild, id)) return "missing";
  let channel: GuildBasedChannel | null;
  try { channel = await guild.channels.fetch(id); }
  catch (error) {
    if (Number((error as { code?: unknown } | null)?.code) === 50001) return { cantPost: null };
    throw error;
  }
  if (!channel) return "missing";
  const me = guild.members.me ?? await guild.members.fetchMe();
  return channel.permissionsFor(me)?.has(POSTING) ? "ok" : { cantPost: channel.name };
}

/** What the setup still lacks: nothing at all set up (`untouched`), stopped halfway, or a channel the bot can't post in. Null when it is complete. */
export async function unfinishedSetup(guild: DiscordGuild, settings: GuildSettings): Promise<HalfSetup | null> {
  const lang = asLang(settings.language);
  const rolesMissing = () => REQUIRED_ROLES.some((permission) => !guild.roles.cache.some((role) => isPermissionRole(permission, role)));
  // Checked every hour for the reminder: Discord is asked only when the roles it told us about look incomplete.
  if (rolesMissing()) await guild.roles.fetch();
  const missing: string[] = [];
  if (rolesMissing()) {
    missing.push(tx(lang, "Permission roles (Guild Master, Officer, Raid Leader, DKP Officer)"));
  }
  const cantPost: string[] = [];
  for (const [field, label] of REQUIRED_CHANNELS) {
    const state = await requiredChannel(guild, settings[field]);
    if (state === "missing") missing.push(tx(lang, label));
    else if (state !== "ok") cantPost.push(state.cantPost ? `${tx(lang, label)} (#${state.cantPost})` : tx(lang, label));
  }
  if (!missing.length && !cantPost.length) return null;
  const untouched = missing.length > REQUIRED_CHANNELS.length && !settings.guideChannelId && REQUIRED_CHANNELS.every(([field]) => !settings[field]);
  return { lang, missing, cantPost, untouched, logChannelId: settings.logChannelId, timeZone: settings.timezone };
}

/** The same for a server read by its Discord id, for the hourly reminder (services/setup-welcome.ts). Reads only: ensureGuild would empty the leaderboard caches. */
export async function halfSetup(guild: DiscordGuild): Promise<HalfSetup | null> {
  const settings = (await prisma.guild.findUnique({ where: guildWhere(guild.id), select: { settings: true } }))?.settings;
  return settings ? unfinishedSetup(guild, settings) : null;
}

export async function renderStep(step: number, guild: DiscordGuild, guildId: string, note: string) {
  const settings = await guildService.getSettings(guildId);
  if (!settings) throw new Error("Guild settings are missing.");
  const lang = asLang(settings.language);
  const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
  const roleName = (permission: Permission) => roleNamesFor(lang)[permission];
  const embed = new EmbedBuilder().setTitle(`${BRAND.emoji} ${T("{name} setup", { name: BRAND.name })} — ${T(STEP_TITLES[step] ?? "")}`).setColor(BRAND.color);
  const components: ActionRowBuilder<ButtonBuilder | ChannelSelectMenuBuilder | RoleSelectMenuBuilder | StringSelectMenuBuilder>[] = [];

  if (step === 0) {
    const state = await unfinishedSetup(guild, settings).catch(() => null);
    const half = state && !state.untouched ? state : null;
    embed.setDescription([
      ...permissionWarning(guild, lang),
      ...(half?.missing.length ? [T("**Almost ready.** Still missing: {missing}. **⚡ Finish setup** creates only that.", { missing: half.missing.join(", ") }), ""] : []),
      ...(half?.cantPost.length ? [...half.cantPost.map((channel) => `⚠️ ${cantPostLine(lang, channel)}`), ""] : []),
      "🗣️ **Language / Langue**: English or Français, with the buttons below / avec les boutons ci-dessous.",
      "",
      T("**⚡ Set it all up for me**: the officer roles (you get Guild Master), every {name} channel in tidy categories, read-only boards and the pinned guides. About a minute.", { name: BRAND.name }),
      T("**Step by step**: pick your own channels, the welcome message and EPGP."),
      "",
      T("Safe to run again any time: nothing is deleted, and every click is saved."),
      "",
      publicSharingNotice(settings, lang)
    ].join("\n"));
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("lang-en", "English", lang === "en" ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("lang-fr", "Français", lang === "fr" ? ButtonStyle.Success : ButtonStyle.Secondary)
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...(half?.missing.length ? [button("finish", finishSetupLabel(lang), ButtonStyle.Success)] : []),
        button("quick-setup", T("⚡ Set it all up for me"), half?.missing.length ? ButtonStyle.Secondary : ButtonStyle.Success),
        button("next", T("Step by step ▶"), ButtonStyle.Primary),
        button("jump-summary", T("Just show me the checklist"))
      )
    );
  }

  if (step === 1) {
    await guild.roles.fetch();
    const has = (permission: Permission) => guild.roles.cache.some((role) => isPermissionRole(permission, role));
    const lines = [...REQUIRED_ROLES, ...OPTIONAL_ROLES].map((permission) =>
      `${has(permission) ? "✅" : REQUIRED_ROLES.includes(permission) ? "❌" : "➖"} **${roleName(permission)}**${OPTIONAL_ROLES.includes(permission) ? T(" (optional)") : ""}`);
    embed.setDescription([
      T("The bot decides who can do what **by role name**. Server admins can always do everything."),
      "",
      ...lines,
      "",
      T("• **{gm} / {officer}** — everything (settings, imports, moderation, loot).", { gm: roleName("guildMaster"), officer: roleName("officer") }),
      T("• **{raidLeader}** — create and run raids, attendance, EP proposals.", { raidLeader: roleName("raidLeader") }),
      T("• **{dkp}** — award and correct EP/GP.", { dkp: roleName("dkpOfficer") }),
      "",
      T("Press **Create missing roles**, then give them to your officers (right-click a member → Roles)."),
      "",
      T("Discord hides /lead, /officer and /organize from roles without Manage Events or Manage Server. Give {raidLeader} \"Manage Events\", or allow {officer}, {gm} and {raidLeader} on those commands in Server Settings > Integrations > Guilded.", { raidLeader: roleName("raidLeader"), officer: roleName("officer"), gm: roleName("guildMaster") })
    ].join("\n"));
    const missing = REQUIRED_ROLES.filter((permission) => !has(permission));
    const missingOptional = OPTIONAL_ROLES.filter((permission) => !has(permission));
    components.push(navRow(1, lang, [
      button("create-roles", missing.length ? T("Create missing roles ({count})", { count: missing.length }) : T("All roles exist"), ButtonStyle.Success, missing.length === 0),
      button("create-optional-roles", T("Create optional roles ({count})", { count: missingOptional.length }), ButtonStyle.Secondary, missingOptional.length === 0),
      button("give-gm", T("Give me {gm}", { gm: roleName("guildMaster") }), ButtonStyle.Secondary, !has("guildMaster"))
    ]));
    // One Class Leader role per class, picked from a menu (only the classes your guild plays, from its WoW version).
    const classes = editionClasses(currentEdition());
    components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId("setup:class-leaders").setPlaceholder(T("Create a Class Leader role per class..."))
      .setMinValues(1).setMaxValues(classes.length)
      .addOptions(classes.map((className) => ({
        label: classLeaderRoleName(className, lang),
        value: className,
        ...(guild.roles.cache.some((role) => role.name === classLeaderRoleName(className, "en") || role.name === classLeaderRoleName(className, "fr")) ? { description: T("Already exists") } : {})
      })))));
  }

  if (step === 2) {
    // Rows of the removed countdown boards stay in the database; their channels can be retired from here.
    const oldCountdownChannels = (await (async () => prisma.gameEventBoard.findMany({ where: { guildId }, select: { channelId: true }, take: 5 }))().catch(() => [])).map((row) => row.channelId).filter((id) => guild.channels.cache.has(id));
    embed.setDescription([
      T("Already have channels for these? **Pick them from the menus below** — nothing gets created or moved. Don't have them yet? Skip the menus and press **\"Create the missing ones for me\"**: I'll make only the ones you haven't picked (the log channel will be private to officers), sorted into tidy categories."),
      "",
      T("📢 **Announcements** — raid started, boss kills, loot, EP awards: {channel}", { channel: channelLabel(lang, settings.notifyChannelId) }),
      T("📅 **Raid signups** — signup posts that update live, and raid reminders: {channel}", { channel: channelLabel(lang, settings.raidSignupChannelId) }),
      T("📜 **Raid reports and loot logs** — each raid core has its own, in the core's category (`/core setup` makes them). There is no server-wide one."),
      T("🔒 **Officer log** (WoW guild officers) — joins/leaves, moderation, bank and craft requests: {channel}", { channel: channelLabel(lang, settings.logChannelId) }),
      T("📖 **Bot guide** — the getting-started guide, pinned; also where update notices post: {channel} (\"Create the missing ones for me\" makes this one too, or pick it later with `/config channel`)", { channel: channelLabel(lang, settings.guideChannelId) }),
      ...(oldCountdownChannels.length ? [T("⏳ **Countdowns** were removed from Guilded. To remove the old {channels}, press **Retire an old channel** below and pick it: its messages are saved to a file first and nothing is deleted until you confirm.", { channels: oldCountdownChannels.map((id) => `<#${id}>`).join(", ") })] : []),
      ...(settings.answerChannelId ? [T("💬 **Bot FAQ** is retired and no longer created. To remove the old {channel}, press **Retire an old channel** below and pick it: its messages are saved to a file first and nothing is deleted until you confirm.", { channel: channelLabel(lang, settings.answerChannelId) })] : []),
      T("🎉 **Community** — activities, leaderboard and chat, with a first season and participation rewards already on, plus a private **Discord admin** channel for community reviews (separate from the WoW officer channels). (\"Create the missing ones for me\" makes these too.)")
    ].join("\n"));
    const select = (id: string, placeholder: string) => new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder().setCustomId(`setup:${id}`).setPlaceholder(placeholder)
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1));
    components.push(
      select("ch-notify", T("📢 Pick the announcements channel")),
      select("ch-raid", T("📅 Pick the raid signups channel")),
      select("ch-log", T("🔒 Pick the officer log channel")),
      navRow(2, lang, [button("create-channels", T("Create the missing ones for me"), ButtonStyle.Success)])
    );
  }

  const channelSelect = (id: string, placeholder: string) => new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
    new ChannelSelectMenuBuilder().setCustomId(`setup:${id}`).setPlaceholder(placeholder)
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ...(id === "ch-craft" ? [ChannelType.GuildForum] : [])).setMinValues(1).setMaxValues(1));

  if (step === 3) {
    embed.setDescription([
      T("**Optional.** Skip with **Next** if you don't want these. Already have channels for these? Pick them from the menus below. Otherwise press **\"Create the missing ones for me\"**."),
      "",
      T("🛡️ **Raid readiness** — private, officers and raid leaders only: who is ready for raid night: {channel}", { channel: channelLabel(lang, settings.readinessChannelId) }),
      T("🔨 **Craft board** — a forum where every craft request is its own post with tags and buttons (bank requests stay in the officer log): {channel}", { channel: same(lang, settings.craftChannelId, "the officer log") }),
      T("📋 **Applications** — private, officers only: a heads-up when someone applies with `/apply`: {channel}", { channel: same(lang, settings.applicationChannelId, "the officer log") }),
      T("🧾 **Raid attendance** — private, officers only: who was present, late, benched or absent, posted with each raid report: {channel}", { channel: same(lang, settings.attendanceChannelId, "the officer log") })
    ].join("\n"));
    components.push(
      channelSelect("ch-readiness", T("🛡️ Pick the raid readiness channel (keep it private)")),
      channelSelect("ch-attendance", T("🧾 Pick the raid attendance channel (keep it private)")),
      channelSelect("ch-craft", T("🔨 Pick the craft board channel")),
      navRow(3, lang, [button("create-raidteam-channels", T("Create the missing ones for me"), ButtonStyle.Success)])
    );
  }

  if (step === 4) {
    embed.setDescription([
      T("**Optional.** Skip with **Next** if you don't run the dungeon challenge. Already have channels for these? Pick them from the menus below. Otherwise press **\"Create the missing ones for me\"**."),
      "",
      T("🏆 **Dungeon leaderboard** — one message I keep updated after every imported dungeon run: {channel}", { channel: channelLabel(lang, settings.dungeonLeaderboardChannelId) }),
      T("📝 **Dungeon signups** — a pinned **Post a dungeon group** button starts a signup post; groups get a temporary voice channel: {channel}", { channel: channelLabel(lang, settings.dungeonSignupChannelId) }),
      T("🏰 **Dungeon runs** — each completed dungeon and new records: {channel}", { channel: same(lang, settings.dungeonChannelId, "same as announcements") })
    ].join("\n"));
    components.push(
      channelSelect("ch-dungeon-lb", T("🏆 Pick the dungeon leaderboard channel")),
      channelSelect("ch-dungeon-signup", T("📝 Pick the dungeon signups channel")),
      channelSelect("ch-dungeon", T("🏰 Pick the dungeon runs channel")),
      navRow(4, lang, [
        button("create-dungeon-channels", T("Create the missing ones for me"), ButtonStyle.Success),
        button("dungeon-guide", T("Post/repair signup guide"), ButtonStyle.Secondary, !settings.dungeonSignupChannelId)
      ])
    );
  }

  if (step === 5) {
    const delivery = welcomeDelivery(settings);
    const offered = settings.welcomeRoleIds.map((id) => `<@&${id}>`).join(", ");
    const onOff = (value: boolean) => (value ? T("on") : T("off"));
    embed.setDescription([
      T("**Optional.** Skip with **Next** if you don't want a welcome message."),
      "",
      T("📨 **Sent to:** {where}", { where: delivery === "DM" ? T("a private message (DM)") : delivery === "BOTH" ? T("a private message and the welcome channel") : T("the welcome channel") }),
      T("👋 **Welcome channel:** {channel}{extra}", { channel: channelLabel(lang, settings.welcomeChannelId), extra: delivery === "DM" ? T(" (not needed for DM only; used if their DMs are closed)") : "" }),
      T("🎮 **Game roles:** {roles}", { roles: offered || T("*none*") }),
      T("📜 **Rules channel:** {channel}", { channel: channelLabel(lang, settings.rulesChannelId) }),
      T("🔒 **Rules required first:** {state}", { state: onOff(rulesGateActive(settings)) }),
      T("⏰ **One reminder after a day:** {state}", { state: onOff(settings.onboardingNudge) }),
      "",
      T("The welcome message and a pinned **Start here** panel in the welcome channel carry the same buttons: rules, game menu, linking your WoW character and a personal checklist. Every answer is private. Game roles (up to 25, create them first in Server Settings → Roles) let people see only the games they picked."),
      "",
      T("**Rules required first:** nobody picks a game or links a character before accepting the rules, and the applicant role (step 6) is given on acceptance instead of on join."),
      "",
      T("Press **Send me a preview** to see exactly what new people get.")
    ].join("\n"));
    const deliveryButton = (value: string, label: string) => button(`delivery-${value}`, label, delivery === value ? ButtonStyle.Success : ButtonStyle.Secondary);
    components.push(
      new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder().setCustomId("setup:ch-welcome")
        .setPlaceholder(T("👋 Pick the welcome channel")).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder().setCustomId("setup:welcome-roles")
        .setPlaceholder(T("🎮 Game roles people can pick (up to 25; pick none to remove)")).setMinValues(0).setMaxValues(MAX_ONBOARDING_ROLES)),
      new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder().setCustomId("setup:ch-rules")
        .setPlaceholder(T("📜 Pick the rules channel")).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        deliveryButton("CHANNEL", T("Post in channel")),
        deliveryButton("DM", T("Private message")),
        deliveryButton("BOTH", T("Both")),
        button("welcome-preview", T("Send me a preview"), ButtonStyle.Primary)
      ),
      navRow(5, lang, [
        button("rules-gate", T("Rules required"), rulesGateActive(settings) ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("welcome-nudge", T("Reminder"), settings.onboardingNudge ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("welcome-off", T("Turn welcome off"))
      ])
    );
  }

  if (step === 6) {
    embed.setDescription([
      T("**Optional.** Skip with **Next** if you don't use these."),
      "",
      T(rulesGateActive(settings)
        ? "🆕 **Applicant role** — given after accepting the rules: {role}"
        : "🆕 **Applicant role** — given automatically when someone joins: {role}", { role: roleLabel(lang, settings.applicantRoleId) }),
      T("🛡️ **Member role** — given when an application is approved (`/mod application approve`): {role}", { role: roleLabel(lang, settings.memberRoleId) }),
      T("📜 **Rules role** — given for accepting the rules (needs the rules channel of step 5): {role}", { role: roleLabel(lang, settings.rulesRoleId) }),
      "",
      T("**My role must be above these roles** (Server Settings → Roles, drag me higher). The final checklist tells you if it isn't.")
    ].join("\n"));
    components.push(
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder().setCustomId("setup:role-applicant")
        .setPlaceholder(T("🆕 Pick the applicant role")).setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder().setCustomId("setup:role-member")
        .setPlaceholder(T("🛡️ Pick the member role")).setMinValues(1).setMaxValues(1)),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder().setCustomId("setup:role-rules")
        .setPlaceholder(T("📜 Pick the rules role (pick none to remove)")).setMinValues(0).setMaxValues(1)),
      navRow(6, lang, [button("autoroles-off", T("Turn auto-roles off"))])
    );
  }

  if (step === 7) {
    const tzLabel = TIMEZONES.find(([, value]) => value === settings.timezone)?.[0] ?? settings.timezone;
    const onOff = (value: boolean) => (value ? T("on") : T("off"));
    embed.setDescription([
      T("**EPGP points** (current):"),
      T("• Raid attendance: **{ep} EP** (late: {late})", { ep: settings.attendanceDkp, late: settings.lateAttendanceDkp }),
      T("• Per boss killed: **{boss} EP**, full clear bonus: **{clear} EP**", { boss: settings.bossKillDkp, clear: settings.epCompletionBonus }),
      T("• Base GP: **{gp}** (stops new players with tiny GP from topping the list)", { gp: settings.baseGp }),
      T("• Weekly decay: **{percent}%**", { percent: Math.round(settings.epgpDecayPercent * 100) }),
      T("**Recommended:** 10 attendance / 5 late / 5 per boss / 10 full clear / base GP 100 / 10% decay. Fine-tune later with `/config set`."),
      "",
      T("📋 **Day-before raid message** (no answer or Maybe): **{nudge}**", { nudge: onOff(settings.raidNudge !== false) }),
      T("⏰ **Raid reminders:** {reminders}   📊 **Weekly report:** {weekly}   🤖 **Auto-apply uploads:** {auto}", {
        reminders: settings.raidReminderMinutes > 0 ? T("on ({minutes} min before start)", { minutes: settings.raidReminderMinutes }) : T("off"),
        weekly: onOff(settings.weeklyReportEnabled), auto: onOff(settings.autoApplyImports)
      }),
      T("🔗 **Link by full name** (a character whose first and last name is a member's Discord name is linked, and they get a private message): **{state}**", { state: onOff(settings.nameLinkEnabled !== false) }),
      T("🕗 **Timezone** (for typing raid times like \"friday 8pm\"): **{zone}**", { zone: tzLabel }),
      T("🗣️ **Language** for member messages: **{language}**", { language: lang === "fr" ? "Français" : "English" })
    ].join("\n"));
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("epgp-recommended", T("Use recommended values"), ButtonStyle.Success),
        button("reminders", settings.raidReminderMinutes > 0 ? T("Turn reminders off") : T("Turn reminders on (60 min)")),
        button("raid-nudge", settings.raidNudge !== false ? T("Day-before message: on") : T("Day-before message: off"), settings.raidNudge !== false ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("weekly", settings.weeklyReportEnabled ? T("Turn weekly report off") : T("Turn weekly report on")),
        button("auto-import", settings.autoApplyImports ? T("Auto-apply uploads: on") : T("Auto-apply uploads: off"), settings.autoApplyImports ? ButtonStyle.Success : ButtonStyle.Secondary)
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("raid-classrole", settings.raidClassRole !== false ? T("Class & role button: on") : T("Class & role button: off"), settings.raidClassRole !== false ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("raid-remindme", settings.raidRemindMe !== false ? T("Remind me button: on") : T("Remind me button: off"), settings.raidRemindMe !== false ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("raid-supplies", settings.raidSupplies !== false ? T("Supplies button: on") : T("Supplies button: off"), settings.raidSupplies !== false ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("name-link", settings.nameLinkEnabled !== false ? T("Link by full name: on") : T("Link by full name: off"), settings.nameLinkEnabled !== false ? ButtonStyle.Success : ButtonStyle.Secondary),
        button("open-raids", settings.openRaidsLeadersOnly ? T("Members post raids: off") : T("Members post raids: on"), settings.openRaidsLeadersOnly ? ButtonStyle.Secondary : ButtonStyle.Success)
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("setup:tz")
        .setPlaceholder(T("🕗 Pick your timezone"))
        .addOptions(TIMEZONES.map(([label, value]) => ({ label: T(label), value, default: value === settings.timezone })))),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("setup:lang")
        .setPlaceholder("🗣️ Language / Langue")
        .addOptions(
          { label: "English", value: "en", default: lang !== "fr" },
          { label: "Français", value: "fr", default: lang === "fr" }
        )),
      navRow(7, lang)
    );
  }

  if (step === BG_SETUP_STEP) {
    const fr = lang === "fr";
    embed.setTitle(fr ? "PvP — module facultatif" : "Battlegrounds — optional module").setDescription(fr
      ? "Installer/réparer crée uniquement les salons manquants et actualise les panneaux statiques. Les salons existants gardent leurs accès et leur historique. Sans Gérer les salons, choisis les salons ci-dessous. Aucun enregistrement, consentement, classement ou envoi automatique activé."
      : "Install/repair creates only missing channels and updates static panels. Existing channels retain access and history. Without Manage Channels, select the existing channels below. No capture, consent, ranking or automatic posting is enabled.");
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("bg-install", fr ? "Installer / réparer les panneaux" : "Install / repair panels", ButtonStyle.Success),
      button("jump-summary", fr ? "Retour" : "Back")));
    for (const part of BG_SETUP_PARTS) {
      const label = part === "groups" ? (fr ? "Groupes" : "Groups") : part === "results" ? (fr ? "Résultats privés" : "Private results") : part === "duels" ? (fr ? "Classement des duels" : "Duel ladder") : (fr ? "Statistiques et classement CdB" : "Statistics and battleground ladder");
      embed.addFields({ name: label, value: channelLabel(lang, settings[BG_SETUP_FIELDS[part].channel]) });
      components.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
        .setCustomId(`setup:bg-select-${part}`).setPlaceholder(`${label} — ${fr ? "utiliser un salon existant" : "use an existing channel"}`)
        .setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)));
    }
  }

  if (step === GOLDCANDLE_STEP) {
    const fr = lang === "fr";
    const region = (REGIONS as readonly string[]).includes(settings.goldCandleRegion) ? settings.goldCandleRegion as Region : "us";
    embed.setTitle(fr ? "GoldCandle — salon facultatif" : "GoldCandle — optional channel").setDescription(fr
      ? "GoldCandle suit les prix de l'hôtel des ventes de WoW Forever. Avec un salon choisi ici, le bot y publie chaque récap quotidien, hebdo et mensuel de l'hôtel des ventes choisi (indice GoldCandle 100, plus fortes hausses et baisses, or échangé). Les membres ont déjà les prix et les alertes avec `/craft market`. Rien n'est publié tant qu'aucun salon n'est choisi. Appli : https://kcaron.top/fr/goldcandle/ · Android : https://play.google.com/store/apps/details?id=top.kcaron.goldline"
      : "GoldCandle tracks WoW Forever auction house prices. With a channel picked here, the bot posts every daily, weekly and monthly recap of the chosen auction house there (GoldCandle 100 index, biggest risers and fallers, gold traded). Members already have prices and alerts with `/craft market`. Nothing is posted until a channel is picked. App: https://kcaron.top/goldcandle/ · Android: https://play.google.com/store/apps/details?id=top.kcaron.goldline");
    embed.addFields(
      { name: fr ? "Salon" : "Channel", value: channelLabel(lang, settings.goldCandleChannelId) },
      { name: fr ? "Hôtel des ventes" : "Auction house", value: houseLabel(region, settings.goldCandleHouse, lang === "fr" ? "fr" : "en") });
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("gc-create", fr ? `Créer #${channelSpec("goldCandleChannelId", lang).name}` : `Create #${channelSpec("goldCandleChannelId", lang).name}`, ButtonStyle.Success, Boolean(settings.goldCandleChannelId)),
      button("gc-off", fr ? "Arrêter les récaps" : "Stop the recaps", ButtonStyle.Danger, !settings.goldCandleChannelId),
      button("jump-summary", fr ? "Retour" : "Back")));
    components.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
      .setCustomId("setup:gc-select").setPlaceholder(fr ? "Ou utiliser un salon existant" : "Or use an existing channel")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1)));
    components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId("setup:gc-house").setPlaceholder(fr ? "Hôtel des ventes des récaps" : "Auction house for the recaps")
      .addOptions((["us"] as const).flatMap((r) => Object.values(REALMS).flatMap((realm) => Object.values(realm.houses).map((house) => ({
        label: houseLabel(r, house, lang === "fr" ? "fr" : "en"), value: `${r}:${house}`, default: r === region && house === settings.goldCandleHouse
      })))).slice(0, 25))));
  }

  if (step === STREAMS_STEP) {
    const fr = lang === "fr";
    const row = await prisma.streamAnnounceConfig.findUnique({ where: { discordId: guild.id } }).catch(() => null);
    const followed = await prisma.streamAccount.count({ where: { discordId: guild.id } }).catch(() => 0);
    const platforms = enabledPlatforms().map((p) => PLATFORM_NAMES[p]).join(", ");
    embed.setTitle(fr ? "Streams — salon facultatif" : "Streams — optional channel").setDescription(fr
      ? "Les membres ajoutent leur chaîne Twitch, Kick ou YouTube avec le bouton épinglé **Ajouter mon stream** (ou `/community stream add`). Le bot vérifie toutes les 2 minutes et publie ici une fois quand quelqu'un passe en direct, puis retire ce message quand le direct se termine. Un membre qui quitte le serveur est retiré tout seul. Rien n'est publié tant qu'aucun salon n'est choisi."
      : "Members add their Twitch, Kick or YouTube channel with the pinned **Add my stream** button (or `/community stream add`). The bot checks every 2 minutes and posts here once when someone goes live, then removes that post when the stream ends. A member who leaves the server is removed automatically. Nothing is posted until a channel is picked.");
    embed.addFields(
      { name: fr ? "Salon" : "Channel", value: channelLabel(lang, row?.channelId ?? null), inline: true },
      { name: fr ? "Seulement WoW" : "Only WoW streams", value: row?.wowOnly ? (fr ? "Oui" : "Yes") : (fr ? "Non, tous les jeux" : "No, every game"), inline: true },
      { name: fr ? "Rôle notifié" : "Ping role", value: row?.pingRoleId ? `<@&${row.pingRoleId}>` : (fr ? "Aucun" : "None"), inline: true },
      { name: fr ? "Chaînes suivies" : "Channels followed", value: String(followed), inline: true },
      { name: fr ? "Plateformes actives" : "Active platforms", value: platforms || (fr ? "Aucune : le propriétaire du bot doit ajouter les clés Twitch, Kick ou YouTube." : "None: the bot owner has to add the Twitch, Kick or YouTube keys."), inline: false });
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("st-create", `${fr ? "Créer" : "Create"} #${STREAM_CHANNEL_NAME[lang]}`, ButtonStyle.Success, Boolean(row?.channelId)),
      button("st-panel", fr ? "Republier le bouton" : "Repost the button", ButtonStyle.Secondary, !row?.channelId),
      button("st-wow", row?.wowOnly ? (fr ? "Tous les jeux" : "Every game") : (fr ? "Seulement WoW" : "Only WoW"), ButtonStyle.Secondary, !row?.channelId),
      button("st-off", fr ? "Arrêter les annonces" : "Stop announcing", ButtonStyle.Danger, !row?.channelId),
      button("jump-summary", fr ? "Retour" : "Back")));
    components.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
      .setCustomId("setup:st-select").setPlaceholder(fr ? "Ou utiliser un salon existant" : "Or use an existing channel")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(1).setMaxValues(1)));
    components.push(new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(new RoleSelectMenuBuilder()
      .setCustomId("setup:st-role").setPlaceholder(fr ? "Rôle à notifier (facultatif, vide : aucun)" : "Role to ping (optional, empty: none)")
      .setMinValues(0).setMaxValues(1)));
  }

  if (step === SUMMARY_STEP) {
    const checks = setupChecks(await gatherFacts(guild, guildId, settings), lang);
    const done = setupComplete(checks);
    // 8.5: with the PvP module and race board on (the defaults), its missing channels count too, so the button still works when every core channel exists.
    const missingPvp = settings.pvpModuleEnabled ? BG_SETUP_PARTS.filter((part) => !settings[BG_SETUP_FIELDS[part].channel]
      // Setup doesn't make a second group channel beside the group finder, so it isn't missing.
      && !(part === "groups" && finderIsMerged(settings))).length : 0;
    const missingChannels = ALL_CHANNELS.filter((field) => !settings[field]).length + missingPvp + (settings.raceBoardEnabled && !settings.raceBoardChannelId ? 1 : 0);
    await guild.roles.fetch();
    const missingRoles = REQUIRED_ROLES.filter((permission) => !guild.roles.cache.some((role) => isPermissionRole(permission, role))).length;
    const progress = requiredProgress(checks);
    embed.setFooter({ text: progressLine(progress.done, progress.total, lang) });
    embed.setDescription([
      ...permissionWarning(guild, lang),
      done ? T("✅ **You're ready!** Everything required is set up. 🎉") : T("**Almost there**: {count} required item(s) left. Fix the ❌ items below (each says how).", { count: progress.total - progress.done }),
      "",
      publicSharingNotice(settings, lang),
      "",
      formatChecks(checks)
    ].join("\n").slice(0, 4000));
    // Its own field, so a long checklist on a brand-new server never cuts the next steps off.
    embed.addFields({ name: T("Next steps"), value: [
      T("1. Raid times use **{zone}**. If your guild plays elsewhere, change it now with `/config timezone`.", { zone: settings.timezone }),
      T("2. Give your officers their role, then press **Post a getting-started message for members** below."),
      T("3. First raid: `/lead create`, with a title and a time like \"friday 8pm\". It is posted with its signup buttons. A fixed team? `/core setup`."),
      T("4. WoW players only: install the addon ({url}). On Windows, the companion (optional, {store}) sends runs and duels here by itself, and one officer with it confirms everyone's character links.", { url: ADDON_URL, store: `${STORE_URL} · ${COMPANION_DOWNLOAD_URL}` }),
      T("5. Just looking? `/setup testraid start` makes a fake raid, `/setup testraid cleanup` removes it. `/help` lists every command.")
    ].join("\n").slice(0, 1024) });
    // A missing channel/role after an update used to mean walking back through
    // every wizard step just to reach the one that creates it. These fix
    // everything at once, right from the checklist, in the standard categories
    // (bot-created names) — to link an existing channel instead, use /config.
    // What fixes something or comes next first; the extras after. A button with nothing left to create is not shown.
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      ...(missingChannels ? [button("create-all-channels", T("Create missing channels ({count})", { count: missingChannels }), ButtonStyle.Success)] : []),
      ...(missingRoles ? [button("create-roles", T("Create missing roles ({count})", { count: missingRoles }), ButtonStyle.Success)] : []),
      button("post-guide", T("Post a getting-started message for members"), done ? ButtonStyle.Success : ButtonStyle.Secondary, !settings.notifyChannelId),
      button("update-messages", T("Update bot messages")),
      button("lock-boards", T("Lock board channels"))
    ));
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("organize", T("Tidy my channels into categories")),
      button("create-community", T("Set up community")),
      button("lfg-roles", T("Create LFG ping roles")),
      button("gc-open", "GoldCandle (" + (lang === "fr" ? "facultatif" : "optional") + ")"),
      button("st-open", "Streams (" + (lang === "fr" ? "facultatif" : "optional") + ")")
    ));
    // Link an existing channel instead of creating one: pick which, then the channel.
    const plan = retirePlan(guildId);
    const canRetire = Boolean(plan) || retiring.has(guildId) || RETIRED_CHANNELS.some((field) => Boolean(settings[field]))
      || await (async () => (await prisma.gameEventBoard.count({ where: { guildId } })) > 0)().catch(() => false);
    const pending = plan || retiring.has(guildId) ? undefined : pendingField.get(guildId);
    if (plan) {
      components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("retire-confirm", T("Delete #{name} for good", { name: plan.name }).slice(0, 80), ButtonStyle.Danger),
        button("retire-cancel", T("Keep it"), ButtonStyle.Secondary)));
    } else if (retiring.has(guildId)) {
      components.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
        .setCustomId("setup:retire-pick").setPlaceholder(T("Pick the old channel to archive and retire")).setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)));
    } else components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
      .setCustomId("setup:pick-field").setPlaceholder(T("Use an existing channel for..."))
      .addOptions([...ALL_CHANNELS].map((field) => ({
        label: `#${channelSpec(field, lang).name}`.slice(0, 100), value: field,
        description: settings[field] ? T("Set") : T("Not set"), default: pending === field
      })))));
    if (pending) {
      components.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(new ChannelSelectMenuBuilder()
        .setCustomId("setup:ch-pick").setPlaceholder(T("Pick the channel for #{name}", { name: channelSpec(pending, lang).name }))
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ...(pending === "craftChannelId" ? [ChannelType.GuildForum] : []))
        .setMinValues(1).setMaxValues(1)));
    }
    components.push(whosAsk.has(guildId) && hasWhosWhoPost(settings)
      ? new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("whos-confirm", T("Delete the old Who's who post"), ButtonStyle.Danger),
        button("whos-keep", T("Keep it"), ButtonStyle.Secondary))
      : new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("restart", T("Go through setup again")),
        button("bg-open", lang === "fr" ? "PvP (facultatif)" : "Battlegrounds (optional)"),
        button("close", T("Close"), ButtonStyle.Primary),
        // Only where an old Guilded channel is left to retire: on a new server it sat where "Next" was a step earlier.
        ...(canRetire ? [button("retire", T("Retire an old channel"), ButtonStyle.Secondary, Boolean(plan) || retiring.has(guildId))] : []),
        ...(hasWhosWhoPost(settings) ? [button("whos-ask", T("Old Who's who post"), ButtonStyle.Secondary)] : [])
      ));
  }

  // Every wizard step shows how far the required part is (the checklist sets its own, exact, line).
  if (step >= 0 && step <= LAST_STEP) embed.setFooter({ text: quickProgress(guild, settings, lang) });
  if (note) embed.addFields({ name: T("Last action"), value: note.slice(0, 1000) });
  fitEmbed(embed);
  return { embeds: [embed], components };
}

/** Discord refuses a whole message when an embed's title, description, fields and footer add up to more than 6000 characters. */
export const EMBED_TOTAL_LIMIT = 6000;

export function embedTextLength(embed: EmbedBuilder): number {
  const data = embed.data;
  return (data.title?.length ?? 0) + (data.description?.length ?? 0) + (data.footer?.text.length ?? 0) + (data.author?.name.length ?? 0)
    + (data.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);
}

/** Cuts text to `max` characters with an ellipsis, never through an emoji's surrogate pair. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

/**
 * The checklist (up to 4000 characters), the next steps and a quick setup's long "Last action" note used to reach
 * 6000 in French on a brand-new server, and Discord then refused the screen (17 December 2026). The checklist gives way.
 */
function fitEmbed(embed: EmbedBuilder): void {
  const over = embedTextLength(embed) - EMBED_TOTAL_LIMIT;
  const description = embed.data.description;
  if (over > 0 && description) embed.setDescription(clip(description, description.length - over));
}

// ---------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------

// Loot Leader and Class Leader: not needed to run the bot, created on request.
async function createOptionalRoles(guild: DiscordGuild, lang: Lang): Promise<string> {
  await guild.roles.fetch();
  const created: string[] = [];
  for (const permission of OPTIONAL_ROLES) {
    if (guild.roles.cache.some((role) => permissionRoleNames(permission).includes(role.name))) continue;
    const name = roleNamesFor(lang)[permission];
    await guild.roles.create({ name, reason: `${BRAND.name} /setup` });
    created.push(name);
  }
  return created.length ? tx(lang, "Created roles: {roles}. Now give them to your officers.", { roles: created.join(", ") }) : tx(lang, "All roles already existed.");
}

// "Class Leader (Warrior)" and so on for the picked classes (either language's name counts as there).
async function createClassLeaderRoles(guild: DiscordGuild, lang: Lang, classes: string[]): Promise<string> {
  await guild.roles.fetch();
  const created: string[] = [];
  for (const className of classes.filter((name) => editionClass(name, currentEdition()))) {
    const scope = currentGuildScope();
    if (scope?.permissionRoles) {
      const key = `classLeader:${className}`;
      if (scope.permissionRoles[key] && guild.roles.cache.has(scope.permissionRoles[key])) continue;
      const name = `${classLeaderRoleName(className, lang)} · ${scope.guild.name}`.slice(0, 100);
      const role = await guild.roles.create({ name, reason: `${BRAND.name} /setup` });
      scope.permissionRoles[key] = role.id;
      await prisma.wowGuild.update({ where: { scopeGuildId: scope.guild.id }, data: { permissionRoles: scope.permissionRoles } });
      created.push(name);
      continue;
    }
    const names = [classLeaderRoleName(className, "en"), classLeaderRoleName(className, "fr")];
    if (guild.roles.cache.some((role) => names.includes(role.name))) continue;
    const name = classLeaderRoleName(className, lang);
    await guild.roles.create({ name, reason: `${BRAND.name} /setup` });
    created.push(name);
  }
  return created.length ? tx(lang, "Created roles: {roles}. Now give them to your officers.", { roles: created.join(", ") }) : tx(lang, "All roles already existed.");
}

// Roles that use /lead (Discord shows it to Manage Events). DKP Officer awards points with other commands.
const LEAD_ROLES: Permission[] = ["guildMaster", "officer", "raidLeader"];
const botCanGrant = (guild: DiscordGuild, flag: bigint): boolean => {
  const me = guild.members.me;
  return Boolean(me && (me.permissions.has(PermissionFlagsBits.Administrator) || me.permissions.has(flag)));
};

async function createMissingRoles(guild: DiscordGuild, lang: Lang): Promise<string> {
  await guild.roles.fetch();
  const created: string[] = [];
  for (const permission of REQUIRED_ROLES) {
    // Either language's name counts as already there.
    if (guild.roles.cache.some((role) => isPermissionRole(permission, role))) continue;
    const scope = currentGuildScope();
    const name = (roleNamesFor(lang)[permission] + (scope?.permissionRoles ? ` · ${scope.guild.name}` : "")).slice(0, 100);
    // Leaders get Manage Events (when the bot may grant it), so Discord shows them /lead with no
    // Server Settings > Integrations step. Other permissions stay as the server sets them.
    const permissions = LEAD_ROLES.includes(permission) && botCanGrant(guild, PermissionFlagsBits.ManageEvents) ? [PermissionFlagsBits.ManageEvents] : [];
    const role = await guild.roles.create({ name, permissions, reason: `${BRAND.name} /setup` });
    if (scope?.permissionRoles) {
      scope.permissionRoles[permission] = role.id;
      await prisma.wowGuild.update({ where: { scopeGuildId: scope.guild.id }, data: { permissionRoles: scope.permissionRoles } });
    }
    created.push(name);
  }
  return created.length ? tx(lang, "Created roles: {roles}. Now give them to your officers.", { roles: created.join(", ") }) : tx(lang, "All roles already existed.");
}

// The guide comes before the announcements, which share its channel on a new server (see SHARED_CHANNELS).
export const CORE_CHANNELS: ChannelField[] = ["guideChannelId", "notifyChannelId", "raidSignupChannelId", "logChannelId"];
const RAIDTEAM_CHANNELS: ChannelField[] = ["readinessChannelId", "craftChannelId", "craftOrdersChannelId", "craftArchiveChannelId", "craftLadderChannelId", "applicationChannelId", "attendanceChannelId", "weeklyReportChannelId", "inviteChannelId"];
const DUNGEON_CHANNELS: ChannelField[] = ["dungeonLeaderboardChannelId", "dungeonSignupChannelId", "dungeonChannelId"];
// Every channel field /setup can create. Also used by /setup uninstall to find what to remove.
export const ALL_CHANNELS: ChannelField[] = [...CORE_CHANNELS, ...RAIDTEAM_CHANNELS, ...DUNGEON_CHANNELS];
// Server-wide raid log, loot log and roster channel: no longer created or offered (each core has
// its own), and the #bot-faq answer channel (9.0: unused, no longer created). Kept so /setup uninstall still finds the
// ones an earlier version made; "Retire an old channel" archives and deletes #bot-faq after a confirmation.
export const RETIRED_CHANNELS: ChannelField[] = ["raidLogChannelId", "lootChannelId", "coreChannelId", "answerChannelId"];
// Managed when explicitly enabled, but not created or counted as missing by general setup.
export const OPTIONAL_CHANNELS: ChannelField[] = ["pugChannelId"];

// The category for a group of channels; created once and reused (found by its English or French name).
async function ensureCategory(guild: DiscordGuild, key: CategoryKey, lang: Lang) {
  await guild.channels.fetch();
  const scope = currentGuildScope();
  if (scope?.permissionRoles) {
    const name = `${CATEGORY_NAMES[lang][key]} · ${scope.guild.name}`.slice(0, 100);
    const owned = await prisma.wowGuildChannel.findMany({ where: { discordId: guild.id, scopeGuildId: scope.guild.id }, select: { channelId: true } });
    const category = guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && channel.name === name && owned.some(row => row.channelId === channel.id))
      ?? await guild.channels.create({ name, type: ChannelType.GuildCategory, reason: `${BRAND.name} /setup` });
    await prisma.wowGuildChannel.upsert({ where: { discordId_channelId: { discordId: guild.id, channelId: category.id } }, create: { discordId: guild.id, channelId: category.id, scopeGuildId: scope.guild.id }, update: {} });
    return category;
  }
  const names = categoryNames(key);
  const existing = guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && channel.name === CATEGORY_NAMES[lang][key])
    ?? guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && names.includes(channel.name));
  if (existing?.type === ChannelType.GuildCategory) {
    if (key === "guild") {
      if (existing.name !== CATEGORY_NAMES[lang][key]) await existing.setName(CATEGORY_NAMES[lang][key]);
      await existing.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: true, ReadMessageHistory: true });
    }
    return existing;
  }
  // Québec Gold folded the Guilded category into its own server category (20 December 2026): a new server gets the guide in the
  // "🏠 <server>" category that also holds the welcome and rules channels. A server that already has a Guilded category keeps it.
  if (key === "guild") {
    const home = `🏠 ${guild.name}`.slice(0, 100);
    const found = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name === home);
    if (found?.type === ChannelType.GuildCategory) return found;
    return guild.channels.create({ name: home, type: ChannelType.GuildCategory, reason: `${BRAND.name} /setup`,
      permissionOverwrites: [{ id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] }] });
  }
  return guild.channels.create({ name: CATEGORY_NAMES[lang][key], type: ChannelType.GuildCategory, reason: `${BRAND.name} /setup` });
}

// The permission overwrites for a kind of channel. Leadership can always
// post in read-only channels; the bot can always post everywhere it makes.
function overwritesFor(guild: DiscordGuild, access: Access, sharedSupport = false): OverwriteResolvable[] | undefined {
  const wanted = wantedOverwrites(guild, access, sharedSupport);
  return wanted && grantable(guild, wanted);
}
function wantedOverwrites(guild: DiscordGuild, access: Access, sharedSupport: boolean): OverwriteResolvable[] | undefined {
  const named = (permissions: Permission[]) => guild.roles.cache.filter((role) => permissions.some((permission) => isPermissionRole(permission, role)));
  const officers = named(["guildMaster", "officer"]);
  const leaders = named(["guildMaster", "officer", "raidLeader", "lootLeader", "classLeader"]);
  const me = guild.members.me;
  const bot: OverwriteResolvable[] = me
    ? [{
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks,
        ...(access === "pinned" ? [PermissionFlagsBits.PinMessages] : [])
      ]
    }]
    : [];
  if (access === "officers" || access === "leaders") {
    const who = access === "officers" ? officers : leaders;
    return [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      ...who.map((role) => ({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] })),
      ...bot
    ];
  }
  if (access === "board") {
    // The craft board: everyone reads and talks inside a request's post and can press its
    // buttons, but cannot start posts of their own (requests go through the bot, so they
    // keep their tags and buttons). Leadership can post and tidy threads.
    return [
      {
        id: guild.roles.everyone.id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.AddReactions, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles],
        deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads]
      },
      ...leaders.map((role) => ({ id: role.id, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageThreads] })),
      ...(me ? [{ id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.ManageThreads, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory] }] : [])
    ];
  }
  if (access === "readonly" || access === "pinned") {
    return [
      { id: guild.roles.everyone.id,
        ...(sharedSupport ? { allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] } : {}),
        deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads] },
      ...officers.map((role) => ({ id: role.id, allow: [PermissionFlagsBits.SendMessages] })),
      ...bot
    ];
  }
  return sharedSupport ? [
    { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
    ...bot
  ] : undefined;
}

// The server's own layout, learned from channels setup already saved: the category a group of
// channels lives in, and the game role WoW channels are limited to. A server that moved
// Guilded's channels into its own categories, or hid them behind a game role, keeps that
// layout when setup adds or tidies channels. A new server has neither, so the defaults apply.
const GAME_CHANNELS: ChannelField[] = ["raidSignupChannelId", "notifyChannelId", "weeklyReportChannelId", "coreChannelId",
  "dungeonSignupChannelId", "dungeonLeaderboardChannelId", "dungeonChannelId", "craftChannelId"];
const SETUP_CATEGORY_NAMES = new Set((["guild", "info", "raid", "voice", "boards", "dungeon", "craft", "officers"] as CategoryKey[]).flatMap((key) => categoryNames(key)));
const LEADERSHIP: Permission[] =["guildMaster", "officer", "raidLeader", "dkpOfficer", "lootLeader", "classLeader"];

type SavedChannels = Partial<Record<ChannelField, string | null>>;
export function serverLayout(guild: DiscordGuild, saved: SavedChannels, key: CategoryKey, except?: ChannelField): { categoryId: string | null; gateRoleIds: string[] } {
  const live = (field: ChannelField) => {
    const id = field === except ? null : saved[field];
    const channel = id ? guild.channels.cache.get(id) : undefined;
    return channel && "permissionOverwrites" in channel ? channel : undefined;
  };
  const siblings = [...ALL_CHANNELS, ...RETIRED_CHANNELS].filter((field) => channelSpec(field, "en").category === key);
  const home = siblings.map(live).find((channel) => channel?.parentId);
  let gateRoleIds: string[] = [];
  if (key === "raid" || key === "boards" || key === "info" || key === "dungeon" || key === "craft") {
    const leadership = (name: string) => LEADERSHIP.some((permission) => isPermissionRoleName(permission, name));
    const gated = GAME_CHANNELS.map(live).find((channel) => channel?.permissionOverwrites.cache.get(guild.roles.everyone.id)?.deny.has(PermissionFlagsBits.ViewChannel));
    gateRoleIds = gated ? [...gated.permissionOverwrites.cache.values()]
      .filter((entry) => entry.type === OverwriteType.Role && entry.id !== guild.roles.everyone.id && entry.allow.has(PermissionFlagsBits.ViewChannel)
        && !leadership(guild.roles.cache.get(entry.id)?.name ?? ""))
      .map((entry) => entry.id) : [];
  }
  return { categoryId: home?.parentId ?? null, gateRoleIds };
}

// Limits a channel's overwrites to the server's game role(s): hidden from @everyone, visible to
// the game role and to the roles the overwrites already let in (leadership, the bot).
export function withGameGate(overwrites: OverwriteResolvable[], everyoneId: string, gateRoleIds: string[]): OverwriteResolvable[] {
  const view = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory];
  const entries: OverwriteResolvable[] = overwrites.map((entry) => {
    const allow = new PermissionsBitField(entry.allow ?? []);
    const deny = new PermissionsBitField(entry.deny ?? []);
    if (entry.id === everyoneId) return { ...entry, allow: allow.remove(PermissionFlagsBits.ViewChannel).bitfield, deny: deny.add(PermissionFlagsBits.ViewChannel).bitfield };
    return { ...entry, allow: allow.add(view).bitfield, deny: deny.remove(view).bitfield };
  });
  if (!entries.some((entry) => entry.id === everyoneId)) entries.unshift({ id: everyoneId, allow: 0n, deny: PermissionFlagsBits.ViewChannel });
  for (const id of gateRoleIds) {
    if (!entries.some((entry) => entry.id === id)) entries.push({ id, allow: new PermissionsBitField(view).bitfield, deny: 0n });
  }
  return entries;
}

// Puts the craft board's permissions right again (for a board made by an older version,
// or one someone changed). Only the entries the board needs are touched.
export async function repairCraftBoardPermissions(guild: DiscordGuild, channelId: string): Promise<boolean> {
  await guild.roles.fetch();
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildForum) return false;
  for (const entry of overwritesFor(guild, "board") ?? []) {
    const flags = (list: unknown, value: boolean) => Object.fromEntries((Array.isArray(list) ? list : []).map((flag) => [new PermissionsBitField(flag as bigint).toArray()[0], value]));
    const edits = { ...flags(entry.allow, true), ...flags(entry.deny, false) };
    // A game-specific board may deliberately hide itself from @everyone.
    // Repair posting/thread permissions without undoing that visibility gate.
    if (channel.permissionOverwrites.cache.get(entry.id as string)?.deny.has(PermissionFlagsBits.ViewChannel)) {
      delete edits["ViewChannel"];
      delete edits["ReadMessageHistory"];
    }
    await channel.permissionOverwrites.edit(entry.id as string, edits as never);
  }
  return true;
}

// Creates only the channels in `fields` that aren't set yet, each in its own
// category with the right permissions; never touches ones that are set.
/** The go-live channel, in the Community category when the server has one (Québec Gold's layout). */
async function createStreamsChannel(guild: DiscordGuild, lang: Lang) {
  await guild.roles.fetch();
  const community = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && Object.values(COMMUNITY_CATEGORY_NAMES).includes(channel.name));
  return guild.channels.create({
    name: STREAM_CHANNEL_NAME[lang], type: ChannelType.GuildText, permissionOverwrites: overwritesFor(guild, "readonly", true) ?? [],
    ...(community ? { parent: community.id } : {}),
    topic: lang === "fr" ? "Nos membres en direct sur Twitch, Kick et YouTube. Ajoute ta chaîne avec le bouton épinglé." : "Our members live on Twitch, Kick and YouTube. Add your channel with the pinned button.",
    reason: "Guilded setup: streams channel"
  });
}

/** The Streams screen's buttons and menus. Returns the line shown above the screen. */
async function streamsSetupAction(i: MessageComponentInteraction, guild: DiscordGuild, action: string, lang: Lang): Promise<string> {
  const fr = lang === "fr";
  const discordId = guild.id;
  const save = (data: { channelId?: string | null; wowOnly?: boolean; pingRoleId?: string | null; panelMessageId?: string | null }) =>
    prisma.streamAnnounceConfig.upsert({ where: { discordId }, create: { discordId, lang, ...data }, update: { lang, ...data } });
  const postPanel = async (channelId: string) => {
    const blocked = await channelAccessNote(guild, channelId, lang);
    if (blocked) return `\n${blocked}`;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased() || !channel.isSendable()) return fr ? " Le bot ne peut pas écrire dans ce salon." : " The bot can't post in that channel.";
    return ensureStreamPanel(channel, discordId).then(() => "", (error: unknown) => ` ${fr ? "Bouton non publié" : "Button not posted"}: ${error instanceof Error ? error.message : String(error)}`);
  };
  if (action === "st-create") {
    const channel = await createStreamsChannel(guild, lang);
    await save({ channelId: channel.id, panelMessageId: null });
    return `${fr ? "Annonces des directs dans" : "Go-live posts go to"} <#${channel.id}>.${await postPanel(channel.id)}`;
  }
  if (i.isChannelSelectMenu() && action === "st-select" && i.values[0]) {
    await save({ channelId: i.values[0], panelMessageId: null });
    return `${fr ? "Annonces des directs dans" : "Go-live posts go to"} <#${i.values[0]}>.${await postPanel(i.values[0])}`;
  }
  const row = await prisma.streamAnnounceConfig.findUnique({ where: { discordId } });
  if (action === "st-off") {
    await save({ channelId: null, panelMessageId: null });
    return fr ? "Annonces arrêtées. Le salon et les chaînes des membres restent." : "Announcements stopped. The channel and members' channels stay.";
  }
  if (action === "st-wow") {
    await save({ wowOnly: !row?.wowOnly });
    return !row?.wowOnly ? (fr ? "Seuls les directs de World of Warcraft seront annoncés (YouTube : tous)." : "Only World of Warcraft streams will be announced (YouTube: all).") : (fr ? "Les directs de tous les jeux seront annoncés." : "Streams of every game will be announced.");
  }
  if (i.isRoleSelectMenu() && action === "st-role") {
    const roleId = i.values[0] ?? null;
    await save({ pingRoleId: roleId });
    if (row?.channelId) await postPanel(row.channelId);
    return roleId ? (fr ? `<@&${roleId}> sera notifié; les membres le prennent avec le bouton 🔔.` : `<@&${roleId}> will be pinged; members take it with the 🔔 button.`) : (fr ? "Aucun rôle notifié." : "No role pinged.");
  }
  if (action === "st-panel" && row?.channelId) {
    const problem = await postPanel(row.channelId);
    return problem || (fr ? "Bouton à jour." : "Button updated.");
  }
  return "";
}

/**
 * Channels that setup no longer makes on their own (Québec Gold's merges, 20 December 2026): the bot's announcements go in the guide
 * channel (guilded-annonces merged into guilded-guide), and finished craft requests and the top crafters go in the open craft requests
 * channel (archive-artisanat and meilleurs-artisans merged into commandes-artisanat). A server that already has its own channel for one
 * keeps it; an officer can still pick a separate channel in the menus.
 */
export const SHARED_CHANNELS: Partial<Record<ChannelField, ChannelField>> = {
  notifyChannelId: "guideChannelId", craftArchiveChannelId: "craftOrdersChannelId", craftLadderChannelId: "craftOrdersChannelId"
};

/** Discord's answers that a retry as a text channel can't fix: permissions, no access, channel limits. */
const NOT_ABOUT_THE_KIND = new Set<unknown>([50013, 50001, 30013]);

/** The craft board as a forum; a server without Discord's Community features, where forums don't exist, gets a text channel. */
async function createForumOrText(guild: DiscordGuild, options: { name: string; topic: string; parent: string; permissionOverwrites?: OverwriteResolvable[] }, lang: Lang) {
  try {
    return await guild.channels.create({ ...options, type: ChannelType.GuildForum, availableTags: boardTagNames(lang).map((name) => ({ name })) });
  } catch (error) {
    if (NOT_ABOUT_THE_KIND.has((error as { code?: unknown } | null)?.code)) throw error;
    console.warn(`Setup: Discord refused a forum (${errorText(error)}); making the craft board a text channel`);
    return guild.channels.create({ ...options, type: ChannelType.GuildText });
  }
}

export async function createSectionChannels(guild: DiscordGuild, guildId: string, fields: ChannelField[], lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  const missing = fields.filter((field) => !settings?.[field]);
  if (missing.length === 0) return tx(lang, "Those channels were already set. Pick different ones from the menus if you want.");
  await guild.roles.fetch();
  await guild.channels.fetch();
  const made: string[] = [];
  // A guide message failing to post (missing permission, API hiccup) should
  // never hide that the channel itself was created and saved — collect it as
  // a warning on the final message instead of losing the confirmation, and
  // log it so the underlying cause (e.g. missing Pin Messages) is visible.
  const warnings: string[] = [];
  const guidedFor = (channel: string, error: unknown) => {
    console.warn(`Guide message not posted in ${channel}`, error);
    warnings.push(tx(lang, "Couldn't post the guide message in {channel} ({error}). Run setup again or use \"organize channels\" to retry.", {
      channel, error: refusalText(guild, error, lang)
    }));
  };
  const update: Partial<Record<ChannelField, string>> = {};
  const notes: string[] = [];
  const makeOne = async (field: ChannelField): Promise<void> => {
    const host = SHARED_CHANNELS[field];
    const hostId = host ? update[host] ?? settings?.[host] : undefined;
    if (hostId && guild.channels.cache.has(hostId)) {
      await guildService.updateSettings(guildId, { [field]: hostId });
      update[field] = hostId;
      return;
    }
    const spec = channelSpec(field, lang);
    // The guide channel is visible to the whole server (read-only); the invite channel is in the WoW category but stays open to everyone who wants in (no game-role gate).
    let overwrites = overwritesFor(guild, spec.access, spec.category === "guild" || field === "inviteChannelId");
    if (field === "weeklyReportChannelId" && settings?.raidSignupChannelId) {
      const source = await guild.channels.fetch(settings.raidSignupChannelId);
      if (!source || !("permissionOverwrites" in source)) throw new Error("Raid signup permissions unavailable; WoW report access was not broadened.");
      const { reportChannelOverwrites } = await import("../services/report-channel-permissions.js");
      const writers = (overwrites ?? []).filter(entry => new PermissionsBitField(entry.allow).has(PermissionFlagsBits.SendMessages)).map(entry => entry.id as string);
      overwrites = grantable(guild, reportChannelOverwrites(source.permissionOverwrites.cache.map(overwrite => ({ id: overwrite.id, type: overwrite.type, allow: overwrite.allow.bitfield, deny: overwrite.deny.bitfield })), guild.id, writers));
    }
    // Follow the server's own layout: next to the group's other channels, behind its game role.
    const layout = spec.category === "guild" ? null : serverLayout(guild, { ...settings, ...update }, spec.category, field);
    const gateRoles = currentGuildScope()?.memberRoleId ? [currentGuildScope()!.memberRoleId!] : layout?.gateRoleIds ?? [];
    if (gateRoles.length && overwrites && spec.access !== "officers" && spec.access !== "leaders" && field !== "inviteChannelId" && field !== "guideChannelId") {
      overwrites = withGameGate(overwrites, guild.roles.everyone.id, gateRoles);
    }
    const ownCategory = layout?.categoryId ? guild.channels.cache.get(layout.categoryId) : undefined;
    const existing = !currentGuildScope()?.permissionRoles && guild.channels.cache.find(candidate => candidate.type === ChannelType.GuildText
      && isSetupLeftover(field, candidate.name, candidate.parentId ? guild.channels.cache.get(candidate.parentId)?.name : undefined));
    // The guild-invite channel is adopted whatever its category, and its permissions stay the server's own.
    const adopted = field === "inviteChannelId" && !currentGuildScope()?.permissionRoles
      ? (() => { const kept = pickInviteChannel(inviteChannelCandidates(guild)); return kept ? guild.channels.cache.get(kept.id) : undefined; })() : undefined;
    const category = adopted || (existing && spec.category !== "guild") ? null
      : ownCategory?.type === ChannelType.GuildCategory ? ownCategory : await ensureCategory(guild, spec.category, lang);
    const channel = existing || adopted || (spec.forum
      ? await createForumOrText(guild, {
        name: spec.name, topic: spec.topic, parent: category!.id,
        ...(overwrites ? { permissionOverwrites: overwrites } : {})
      }, lang)
      : await guild.channels.create({
        name: spec.name, type: ChannelType.GuildText, topic: spec.topic, parent: category!.id,
        ...(overwrites ? { permissionOverwrites: overwrites } : {})
      }));
    if (adopted?.type === ChannelType.GuildText && adopted.topic !== spec.topic) await adopted.setTopic(spec.topic, `${BRAND.name} /setup`).catch((error: unknown) => guidedFor(`<#${adopted.id}>`, error));
    // An existing invite channel is MOVED into the WoW category (never duplicated), unless the admin keeps it in a category of their own.
    if (adopted?.type === ChannelType.GuildText) {
      const parent = adopted.parentId ? guild.channels.cache.get(adopted.parentId) : undefined;
      if (!parent || SETUP_CATEGORY_NAMES.has(parent.name)) {
        const target = ownCategory?.type === ChannelType.GuildCategory ? ownCategory : await ensureCategory(guild, spec.category, lang);
        if (adopted.parentId !== target.id) await adopted.setParent(target.id, { lockPermissions: false, reason: `${BRAND.name} /setup` }).catch((error: unknown) => guidedFor(`<#${adopted.id}>`, error));
      }
    }
    // Recovered guide/FAQ/signup channels belong to setup too; reapply their
    // documented access so a reused guide cannot keep stale write permissions.
    if (existing && overwrites && "permissionOverwrites" in existing) {
      await existing.permissionOverwrites.set(overwrites);
      if (category) await existing.setParent(category.id, { lockPermissions: false });
    }
    // Save each channel before posting guides so a partial setup remains recoverable. Setup making
    // the WoW report's own channel turns the weekly report on (step 7 can still turn it off).
    await guildService.updateSettings(guildId, { [field]: channel.id, ...(field === "weeklyReportChannelId" ? { weeklyReportEnabled: true } : {}) });
    if (field === "answerChannelId") forgetAnswerSettings(guild.id);
    if (spec.forum && channel.type === ChannelType.GuildText) {
      await ensureTextBoardGuide(channel, lang).catch((error: unknown) => guidedFor(`<#${channel.id}>`, error));
      notes.push(tx(lang, "The craft board is an ordinary channel here: Discord only allows forums on servers with its Community features on."));
    }
    if (spec.forum && channel.type === ChannelType.GuildForum) await postBoardGuide(channel, lang).catch((error: unknown) => guidedFor(`<#${channel.id}>`, error));
    if (field === "guideChannelId" && channel.isTextBased()) await ensureBotGuide(channel, lang).catch((error: unknown) => guidedFor(`<#${channel.id}>`, error));
    update[field] = channel.id;
    made.push(`<#${channel.id}>${spec.access === "officers" ? tx(lang, " (officers only)") : spec.access === "leaders" ? tx(lang, " (officers and raid leaders only)") : ""}`);
  };
  // One refused channel never stops the others: each is tried, and what failed is named with the reason.
  const refused = new Map<string, string[]>();
  for (const field of missing) {
    try { await makeOne(field); } catch (error) {
      console.warn(`Setup: #${channelSpec(field, lang).name} was not made: ${errorText(error)}`);
      const reason = refusalNote(guild, error, lang);
      refused.set(reason, [...(refused.get(reason) ?? []), `#${channelSpec(field, lang).name}`]);
    }
  }
  for (const [reason, names] of refused) notes.push(tx(lang, "Couldn't make {channels}: {reason}", { channels: names.join(", "), reason }));
  if (update.dungeonSignupChannelId) {
    const channel = await guild.channels.fetch(update.dungeonSignupChannelId);
    if (channel?.isTextBased() && "send" in channel) {
      await ensureDungeonSignupGuide(channel, lang).catch((error: unknown) => guidedFor(`<#${channel.id}>`, error));
    }
  }
  if (update.dungeonLeaderboardChannelId) await updateDungeonLeaderboard(guild).catch((error: unknown) => guidedFor(`<#${update.dungeonLeaderboardChannelId}>`, error));
  const summary = made.length ? tx(lang, "Configured {channels}. Existing Guilded channels were reused; missing ones were created.", { channels: made.join(", ") }) : refused.size ? "" : tx(lang, "Those channels were already set. Pick different ones from the menus if you want.");
  return [summary, ...notes, warnings.length ? `⚠️ ${warnings.join(" ")}` : ""].filter(Boolean).join("\n");
}

// Tidies channels the bot made earlier (same name as the standard one):
// moves each into its category. The shared support hub gets its documented
// public permissions; game and staff channels retain their existing gates.
// Channels you picked yourself (any other name) are left alone.
export async function organizeChannels(guild: DiscordGuild, guildId: string, lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  if (!settings) return tx(lang, "No settings found.");
  await guild.roles.fetch();
  const tidied: string[] = [];
  const skipped: string[] = [];
  for (const field of ALL_CHANNELS) {
    const channelId = settings[field];
    if (!channelId) continue;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildForum)) continue;
    const spec = channelSpec(field, lang);
    if (!channelNames(field).includes(channel.name)) { skipped.push(`<#${channel.id}>`); continue; }
    // A category the server chose (not one of setup's own) is where the admin wants it: leave it there.
    const parent = channel.parentId ? guild.channels.cache.get(channel.parentId) : undefined;
    if (parent && !SETUP_CATEGORY_NAMES.has(parent.name)) { skipped.push(`<#${channel.id}>`); continue; }
    // Otherwise join the group's other channels if the server keeps them elsewhere.
    const home = spec.category === "guild" ? null : serverLayout(guild, settings, spec.category, field).categoryId;
    const ownCategory = home ? guild.channels.cache.get(home) : undefined;
    const category = ownCategory?.type === ChannelType.GuildCategory ? ownCategory : await ensureCategory(guild, spec.category, lang);
    const overwrites = spec.category === "guild" ? overwritesFor(guild, spec.access, true)
      : channel.permissionOverwrites.cache.map(overwrite => ({ id: overwrite.id, type: overwrite.type, allow: overwrite.allow.bitfield, deny: overwrite.deny.bitfield }));
    await channel.edit({ parent: category.id, permissionOverwrites: overwrites ?? [], reason: `${BRAND.name} /setup organize` });
    tidied.push(`<#${channel.id}>`);
  }
  return `${tidied.length ? tx(lang, "Tidied {channels}.", { channels: [...new Set(tidied)].join(", ") }) : tx(lang, "Nothing of mine to tidy yet: run \"Create the missing ones for me\" in step 2, 3 or 4 first.")}`
    + `${skipped.length ? ` ${tx(lang, "Left alone (renamed or your own): {channels}.", { channels: [...new Set(skipped)].join(", ") })}` : ""}`;
}

// The getting-started guide and ensureBotGuide live in services/bot-messages.ts (the checklist
// checks and updates them there); re-exported for the callers that import them from here.
export { ensureBotGuide };


/** Re-posts or edits every pinned bot message (guides, install post, panels) to the current text. */
async function refreshBotMessages(guild: DiscordGuild, guildId: string, lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  if (!settings) return "";
  return updateBotMessages(guild, settings, lang, {
    craftGuide: async () => {
      if (!settings.craftChannelId) return;
      const forum = await guild.channels.fetch(settings.craftChannelId).catch(() => null);
      if (forum?.type === ChannelType.GuildText) { await ensureTextBoardGuide(forum, lang); return; }
      if (forum?.type !== ChannelType.GuildForum) return;
      const pinned = (await forum.threads.fetchActive().catch(() => null))?.threads.find((thread) => thread.flags.has("Pinned"));
      const starter = pinned ? await pinned.fetchStarterMessage().catch(() => null) : null;
      if (starter?.editable) { if (starter.content !== craftGuideText(lang)) await starter.edit({ content: craftGuideText(lang), components: craftGuideButtons(lang) }); }
      else if (!pinned) await postBoardGuide(forum, lang);
    },
    leaderboard: () => updateDungeonLeaderboard(guild),
    rosters: () => ensureAllCoresDiscord(guild, prisma, guildId),
    inviteGuide: () => ensureInviteGuide(guild.client, prisma, guildId)
  });
}

/** Board channels the bot just made are read-only for members at once (fresh-install test, 11 December 2026). */
async function withLockedBoards(guild: DiscordGuild, guildId: string, lang: Lang, created: string): Promise<string> {
  const locked = await repairBoardPermissions(guild, prisma, guildId, lang).catch(() => "");
  return [created, locked].filter(Boolean).join("\n");
}

/** Every channel /setup can make, the community, PvP and race boards, read-only boards and the pinned messages. */
async function createEverything(guild: DiscordGuild, guildId: string, lang: Lang, userId: string): Promise<string> {
  const channels = await createSectionChannels(guild, guildId, ALL_CHANNELS, lang);
  const community = await ensureCommunitySetup(guild, prisma, guildId, lang, userId)
    .catch((error: unknown) => `⚠️ ${tx(lang, "Community setup didn't finish: {error}", { error: refusalText(guild, error, lang) })}`);
  const pvp = await ensurePvpModule(guild, prisma, guildId, lang, userId);
  const race = await ensureRaceBoard(guild, guildId, lang);
  const locked = await repairBoardPermissions(guild, prisma, guildId, lang).catch(() => "");
  const messages = await refreshBotMessages(guild, guildId, lang).catch(() => "");
  return [channels, community, pvp, race, locked, messages].filter(Boolean).join("\n");
}

/** Gives the person running setup the Guild Master role when they don't have it. Empty when nothing changed. */
async function giveGuildMaster(guild: DiscordGuild, userId: string, lang: Lang): Promise<string> {
  const role = guild.roles.cache.find((r) => isPermissionRole("guildMaster", r));
  if (!role) return "";
  const member = await guild.members.fetch(userId);
  if (member.roles.cache.has(role.id)) return "";
  await member.roles.add(role, `${BRAND.name} /setup`);
  return tx(lang, "Gave you {role}.", { role: role.name });
}

/**
 * The one-click setup on the first screen (fresh-install test, 11 December 2026): roles (Guild Master for
 * whoever runs it), every channel in its category, read-only boards, the pinned guides, and the recommended
 * EPGP values when none are set yet. Existing roles and channels are reused, so it is safe to press again.
 */
/**
 * Québec Gold's plain WoW channels (owner, 11 December 2026): info, chat and voice, each in its category. Channels the
 * server already has under either language's name (emoji ignored) are skipped; nothing is moved, renamed or deleted.
 */
async function ensureWowHub(guild: DiscordGuild, guildId: string, lang: Lang): Promise<string> {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const settings = await guildService.getSettings(guildId);
  // Categories don't count: the "💬 Chat WoW" category must not stop #chat-wow (fresh-install test, 11 December 2026).
  const taken = new Set(guild.channels.cache.filter((channel) => channel.type !== ChannelType.GuildCategory).map((channel) => looseChannelName(channel.name)));
  const scope = currentGuildScope();
  const gateRoles = scope?.memberRoleId ? [scope.memberRoleId] : serverLayout(guild, settings ?? {}, "raid").gateRoleIds;
  const made: string[] = [];
  for (const spec of WOW_HUB_CHANNELS) {
    if (taken.has(looseChannelName(spec.en)) || taken.has(looseChannelName(spec.fr))) continue;
    let overwrites = overwritesFor(guild, spec.access);
    if (gateRoles.length && spec.access !== "officers") overwrites = withGameGate(overwrites ?? [], guild.roles.everyone.id, gateRoles);
    const category = await ensureCategory(guild, spec.key, lang);
    const channel = await guild.channels.create({
      name: spec[lang], type: spec.voice ? ChannelType.GuildVoice : ChannelType.GuildText, parent: category.id,
      ...(spec.topic && !spec.voice ? { topic: spec.topic[lang] } : {}),
      ...(overwrites ? { permissionOverwrites: overwrites } : {}), reason: `${BRAND.name} /setup`
    });
    taken.add(looseChannelName(spec[lang]));
    made.push(spec.voice ? `🔊 ${channel.name}` : `<#${channel.id}>`);
  }
  return made.length ? (lang === "fr" ? `Salons WoW ajoutés : ${made.join(", ")}.` : `WoW channels added: ${made.join(", ")}.`) : "";
}

/**
 * Every board in one leaderboards category (Québec Gold's layout): the race to 60 board (made without a category) and the
 * PvP boards (made in their own PvP category) move next to the dungeon boards. A board the server keeps in a category of its
 * own stays there. The emptied PvP category is removed and the PvP module then makes new boards in the leaderboards category.
 */
async function arrangeBoards(guild: DiscordGuild, guildId: string, lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  if (!settings) return "";
  await guild.channels.fetch();
  const pvpNames = [PVP_SETUP_NAMES.en.category, PVP_SETUP_NAMES.fr.category, BG_SETUP_NAMES.en.category, BG_SETUP_NAMES.fr.category];
  const isPvpCategory = (name: string) => pvpNames.some((prefix) => name === prefix || name.startsWith(`${prefix} · `));
  const home = serverLayout(guild, settings, "boards").categoryId;
  const ownHome = home ? guild.channels.cache.get(home) : undefined;
  const target = ownHome?.type === ChannelType.GuildCategory ? ownHome : await ensureCategory(guild, "boards", lang);
  const boards = [settings.raceBoardChannelId, settings.bgStatsChannelId, settings.bgResultsChannelId, settings.duelBoardChannelId];
  const moved: string[] = [];
  for (const id of boards) {
    const channel = id ? guild.channels.cache.get(id) : undefined;
    if (!channel || channel.type !== ChannelType.GuildText || channel.parentId === target.id) continue;
    const parent = channel.parentId ? guild.channels.cache.get(channel.parentId) : undefined;
    if (parent && !SETUP_CATEGORY_NAMES.has(parent.name) && !isPvpCategory(parent.name)) continue;
    await channel.setParent(target.id, { lockPermissions: false, reason: `${BRAND.name} /setup` });
    moved.push(`<#${channel.id}>`);
  }
  const pvpCategory = settings.bgCategoryId ? guild.channels.cache.get(settings.bgCategoryId) : undefined;
  if (pvpCategory?.type === ChannelType.GuildCategory && isPvpCategory(pvpCategory.name)
    && !guild.channels.cache.some((channel) => channel.parentId === pvpCategory.id)) {
    await pvpCategory.delete(`${BRAND.name} /setup: PvP boards moved to the leaderboards category`).catch(() => undefined);
    await prisma.guildSettings.update({ where: { guildId }, data: { bgCategoryId: target.id } });
  }
  return moved.length ? (lang === "fr" ? `Classements regroupés : ${moved.join(", ")}.` : `Boards grouped: ${moved.join(", ")}.`) : "";
}

/**
 * Puts setup's categories in Québec Gold's order: Community, Guilded, WoW info, WoW chat, WoW voice, leaderboards, crafting,
 * officers. Skipped when the server keeps the raid sign-ups in a category of its own (its layout is its own).
 */
async function orderCategories(guild: DiscordGuild, guildId: string): Promise<void> {
  const settings = await guildService.getSettings(guildId);
  await guild.channels.fetch();
  const signups = settings?.raidSignupChannelId ? guild.channels.cache.get(settings.raidSignupChannelId) : undefined;
  const signupParent = signups?.parentId ? guild.channels.cache.get(signups.parentId) : undefined;
  if (signupParent && !SETUP_CATEGORY_NAMES.has(signupParent.name)) return;
  const groups: string[][] = [Object.values(COMMUNITY_CATEGORY_NAMES),
    ...(["guild", "info", "raid", "voice", "boards", "dungeon", "craft", "officers"] as CategoryKey[]).map((key) => categoryNames(key))];
  const categories = groups.map((names) => guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && names.includes(channel.name)))
    .flatMap((channel) => channel?.type === ChannelType.GuildCategory ? [channel] : []);
  if (categories.length < 2) return;
  const base = Math.min(...categories.map((channel) => channel.position));
  await guild.channels.setPositions(categories.map((channel, index) => ({ channel: channel.id, position: base + index })));
}

// ---------------------------------------------------------------------
// Québec Gold's welcome area, WoW game role and channel order (comparison of 12 December 2026)
// ---------------------------------------------------------------------

const WOW_ROLE_NAMES = ["World of Warcraft", "WoW", "WoW Forever", "World of Warcraft Forever"];
const WELCOME_AREA: Record<"welcome" | "rules", { en: string; fr: string; topic: { en: string; fr: string } }> = {
  welcome: { en: "welcome", fr: "bienvenue", topic: { en: "Start here: rules, pick your games, link your WoW character.", fr: "Commence ici : règles, choisis tes jeux, lie ton personnage WoW." } },
  rules: { en: "rules", fr: "règles", topic: { en: "Server rules. Officers: write them here, members accept them from the welcome panel.", fr: "Les règles du serveur. Officiers : écrivez-les ici, les membres les acceptent dans le panneau de bienvenue." } }
};

/**
 * The WoW game role members pick in the welcome panel (Québec Gold's layout). Made only when the server offers no game
 * roles yet, or already offers this one; a server with game roles of its own keeps its own. Null when skipped.
 */
export async function ensureWowGameRole(guild: DiscordGuild, guildId: string): Promise<{ role: Role; created: boolean } | null> {
  if (currentGuildScope()) return null;
  const settings = await guildService.getSettings(guildId);
  if (!settings) return null;
  await guild.roles.fetch();
  const isWow = (role: Role) => WOW_ROLE_NAMES.some((name) => looseChannelName(name) === looseChannelName(role.name));
  const offered = settings.welcomeRoleIds.map((id) => guild.roles.cache.get(id)).filter((role): role is Role => Boolean(role));
  if (offered.length && !offered.some(isWow)) return null;
  let role = offered.find(isWow) ?? guild.roles.cache.find(isWow);
  const created = !role;
  role ??= await guild.roles.create({ name: WOW_ROLE_NAMES[0]!, mentionable: false, reason: `${BRAND.name} /setup: WoW game role` });
  if (!settings.welcomeRoleIds.includes(role.id) && settings.welcomeRoleIds.length < MAX_ONBOARDING_ROLES) {
    await guildService.updateSettings(guildId, { welcomeRoleIds: [...settings.welcomeRoleIds, role.id] });
  }
  return { role, created };
}

/**
 * Québec Gold's first category: a welcome channel with the Start here panel and a rules channel, named after the server and
 * kept at the top. Only the ones the server lacks are made; a channel already saved or named like them is reused.
 */
async function ensureWelcomeArea(guild: DiscordGuild, guildId: string, lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  if (!settings) return "";
  await guild.channels.fetch();
  const live = (id: string | null) => (id ? guild.channels.cache.get(id) : undefined);
  const named = (key: keyof typeof WELCOME_AREA) => guild.channels.cache.find((channel) => channel.type === ChannelType.GuildText
    && [WELCOME_AREA[key].en, WELCOME_AREA[key].fr].some((name) => looseChannelName(name) === looseChannelName(channel.name)));
  const missing = (["welcome", "rules"] as const).filter((key) => !live(key === "welcome" ? settings.welcomeChannelId : settings.rulesChannelId));
  if (!missing.length) return "";
  const categoryName = `🏠 ${guild.name}`.slice(0, 100);
  let category: CategoryChannel | undefined;
  const update: { welcomeChannelId?: string; rulesChannelId?: string } = {};
  const made: string[] = [];
  for (const key of missing) {
    let channel = named(key);
    if (!channel) {
      category ??= guild.channels.cache.find((c): c is CategoryChannel => c.type === ChannelType.GuildCategory && c.name === categoryName)
        ?? await guild.channels.create({ name: categoryName, type: ChannelType.GuildCategory, reason: `${BRAND.name} /setup` });
      const overwrites = overwritesFor(guild, "readonly");
      channel = await guild.channels.create({ name: WELCOME_AREA[key][lang], type: ChannelType.GuildText, parent: category.id, topic: WELCOME_AREA[key].topic[lang],
        ...(overwrites ? { permissionOverwrites: overwrites } : {}), reason: `${BRAND.name} /setup` });
      made.push(`<#${channel.id}>`);
    }
    if (key === "welcome") update.welcomeChannelId = channel.id; else update.rulesChannelId = channel.id;
  }
  const updated = await guildService.updateSettings(guildId, update);
  if (category) await category.setPosition(0).catch(() => undefined);
  const welcome = live(updated.welcomeChannelId);
  if (welcome?.type === ChannelType.GuildText) await ensureWelcomePanel(welcome, updated, lang).catch(() => undefined);
  return made.length ? (lang === "fr" ? `Accueil : ${made.join(", ")}.` : `Welcome area: ${made.join(", ")}.`) : "";
}

/**
 * Québec Gold shows the WoW channels only to members who picked the WoW game role. Run on the setup's WoW categories once
 * the role and the welcome panel exist: a channel already hidden from @everyone (officers, a gate of the server's own) and
 * the guild invite channel (people ask to join there) are left as they are.
 */
export async function gateWowChannels(guild: DiscordGuild, guildId: string, role: Role, lang: Lang): Promise<string> {
  const settings = await guildService.getSettings(guildId);
  if (!settings || (!settings.welcomeChannelId && welcomeDelivery(settings) === "CHANNEL")) return "";
  await guild.channels.fetch();
  await guild.roles.fetch();
  const everyone = guild.roles.everyone.id;
  const keys: CategoryKey[] = ["info", "raid", "voice", "boards", "dungeon", "craft"];
  const categoryIds = new Set(guild.channels.cache.filter((channel) => channel.type === ChannelType.GuildCategory
    && keys.some((key) => categoryNames(key).includes(channel.name))).map((channel) => channel.id));
  const leaders = guild.roles.cache.filter((r) => LEADERSHIP.some((permission) => isPermissionRole(permission, r)));
  const me = guild.members.me;
  let count = 0;
  for (const channel of guild.channels.cache.values()) {
    if (!channel.parentId || !categoryIds.has(channel.parentId) || !("permissionOverwrites" in channel)) continue;
    if (channel.id === settings.inviteChannelId) continue;
    if (channel.permissionOverwrites.cache.get(everyone)?.deny.has(PermissionFlagsBits.ViewChannel)) continue;
    const reason = `${BRAND.name} /setup: WoW channels for the WoW game role`;
    if (me) await channel.permissionOverwrites.edit(me.id, grantableOptions(guild, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, EmbedLinks: true, ManageMessages: true }), { reason });
    for (const leader of leaders.values()) await channel.permissionOverwrites.edit(leader.id, { ViewChannel: true, ReadMessageHistory: true }, { reason });
    await channel.permissionOverwrites.edit(role.id, { ViewChannel: true, ReadMessageHistory: true }, { reason });
    await channel.permissionOverwrites.edit(everyone, { ViewChannel: false }, { reason });
    count++;
  }
  if (!count) return "";
  return lang === "fr"
    ? `${count} salons WoW visibles seulement avec le rôle ${role.name} (choisi dans le panneau de bienvenue).`
    : `${count} WoW channels now show only to the ${role.name} role (picked in the welcome panel).`;
}

/** Channel names in Québec Gold's order inside each setup category; channels not listed keep their order after these. */
export function qgChannelOrder(): string[][] {
  // Retired hub channels still sort where they used to, so a server that kept them sees no reshuffle.
  const was = ["wow-info", "wow-announcements", "wow-rules", "wow-patch-notes", "wow-chat", "guild-chat", "raid-chat", "wow-leveling", "wow-help", "wow-media", "wow-pvp",
    "Guild WoW", "Raid 1", "Raid 2", "Dungeon 1", "Dungeon 2", "Dungeon 3", "PvP", "Officers WoW"];
  const hub = (key: "info" | "raid" | "voice") => [...WOW_HUB_CHANNELS, ...RETIRED_HUB_CHANNELS].filter((spec) => spec.key === key)
    .sort((a, b) => was.indexOf(a.en) - was.indexOf(b.en)).map((spec) => [spec.en, spec.fr]);
  const raidHub = hub("raid");
  const pvpHub = raidHub.filter(([en]) => en === "wow-pvp");
  const fields = (...list: ChannelField[]) => list.map((field) => channelNames(field));
  const pvp = (part: "stats" | "results" | "duels") => [PVP_SETUP_NAMES.en[part], PVP_SETUP_NAMES.fr[part], BG_SETUP_NAMES.en[part as "stats"] ?? "", BG_SETUP_NAMES.fr[part as "stats"] ?? "", "resultats-pvp", "classement-cdb"].filter(Boolean);
  const community = (...keys: (keyof typeof COMMUNITY_CHANNEL_SPECS.en)[]) => keys.map((key) => communityChannelNames(key));
  return [
    [...community("chat", "activities", "standings", "honors"), Object.values(STREAM_CHANNEL_NAME), ...community("admin")],
    fields("guideChannelId", "notifyChannelId"),
    [...fields("inviteChannelId"), ...hub("info")],
    [...raidHub.filter(([en]) => en !== "wow-pvp"), ...fields("raidSignupChannelId", "pugChannelId", "dungeonSignupChannelId"), ...pvpHub],
    hub("voice"),
    [...fields("weeklyReportChannelId"), [...RACE_CHANNEL_NAMES], ...fields("dungeonLeaderboardChannelId", "dungeonChannelId"), pvp("stats"), pvp("results"), pvp("duels"), ...fields("raidLogChannelId", "lootChannelId")]
  ].map((groups) => groups.map((names) => names.map(looseChannelName).join("|")));
}

/** Puts the channels of setup's categories in Québec Gold's order. Only setup's own categories are touched. */
async function orderSetupChannels(guild: DiscordGuild): Promise<void> {
  await guild.channels.fetch();
  const categories: string[][] = [Object.values(COMMUNITY_CATEGORY_NAMES), categoryNames("guild"), categoryNames("info"), categoryNames("raid"), categoryNames("voice"), categoryNames("boards")];
  const orders = qgChannelOrder();
  for (const [index, names] of categories.entries()) {
    const category = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && names.includes(channel.name));
    if (!category) continue;
    const order = orders[index] ?? [];
    const rank = (name: string) => { const loose = looseChannelName(name); const at = order.findIndex((entry) => entry.split("|").includes(loose)); return at < 0 ? order.length : at; };
    for (const voice of [false, true]) {
      const children = [...guild.channels.cache.values()]
        .flatMap((channel) => channel.parentId === category.id && !channel.isThread() && (channel.type === ChannelType.GuildVoice) === voice ? [channel] : [])
        .sort((a, b) => a.position - b.position);
      const sorted = [...children].sort((a, b) => rank(a.name) - rank(b.name));
      if (sorted.every((channel, i) => channel.id === children[i]?.id) || children.length < 2) continue;
      const base = Math.min(...children.map((channel) => channel.position));
      // No `parent`: they are already in the category, and Discord refuses a batch where more than one entry sets a
      // parent (error 40009, "could not order channels" after every quick setup on 17 December 2026).
      await guild.channels.setPositions(sorted.map((channel, i) => ({ channel: channel.id, position: base + i })));
    }
  }
}

async function quickSetup(guild: DiscordGuild, guildId: string, lang: Lang, userId: string): Promise<string> {
  const roles = await createMissingRoles(guild, lang);
  const gm = await giveGuildMaster(guild, userId, lang).catch(() => "");
  const everything = await createEverything(guild, guildId, lang, userId);
  const hub = await ensureWowHub(guild, guildId, lang)
    .catch((error: unknown) => `⚠️ ${lang === "fr" ? "Salons WoW incomplets" : "WoW channels didn't finish"}: ${refusalText(guild, error, lang)}`);
  const streams = await (async () => {
    const config = await prisma.streamAnnounceConfig.findUnique({ where: { discordId: guild.id } });
    const named = guild.channels.cache.some((channel) => Object.values(STREAM_CHANNEL_NAME).includes(channel.name));
    if (config?.channelId || named) return "";
    const channel = await createStreamsChannel(guild, lang);
    await prisma.streamAnnounceConfig.upsert({ where: { discordId: guild.id }, create: { discordId: guild.id, lang, channelId: channel.id }, update: { lang, channelId: channel.id, panelMessageId: null } });
    await ensureStreamPanel(channel, guild.id).catch(() => undefined);
    return `<#${channel.id}>`;
  })().catch(() => "");
  const boards = await arrangeBoards(guild, guildId, lang).catch(() => "");
  await orderCategories(guild, guildId).catch((error: unknown) => console.warn("Setup: could not order categories", error));
  await orderSetupChannels(guild).catch((error: unknown) => console.warn("Setup: could not order channels", error));
  const wow = await ensureWowGameRole(guild, guildId).catch(() => null);
  const welcome = await ensureWelcomeArea(guild, guildId, lang)
    .catch((error: unknown) => `⚠️ ${lang === "fr" ? "Accueil incomplet" : "Welcome area didn't finish"}: ${refusalText(guild, error, lang)}`);
  const gate = wow ? await gateWowChannels(guild, guildId, wow.role, lang).catch(() => "") : "";
  const settings = await guildService.getSettings(guildId);
  let epgp = "";
  if (settings && settings.baseGp <= 0) {
    await guildService.updateSettings(guildId, RECOMMENDED_EPGP);
    epgp = tx(lang, "Recommended EPGP values saved.");
  }
  const wowRole = wow?.created ? (lang === "fr" ? `Rôle de jeu ${wow.role.name} créé.` : `Game role ${wow.role.name} created.`) : "";
  return [roles, gm, everything, hub, streams && (lang === "fr" ? `Directs : ${streams}.` : `Live streams: ${streams}.`), boards, wowRole, welcome, gate, epgp].filter(Boolean).join("\n");
}

/** Creates only what a setup that stopped halfway still misses: the officer roles and the core channels not set yet. */
async function finishSetup(guild: DiscordGuild, guildId: string, lang: Lang, userId: string): Promise<string> {
  await pruneDanglingChannels(guild, guildId);
  await guild.roles.fetch();
  const rolesMissing = REQUIRED_ROLES.some((permission) => !guild.roles.cache.some((role) => isPermissionRole(permission, role)));
  const roles = rolesMissing ? await createMissingRoles(guild, lang) : "";
  const gm = rolesMissing ? await giveGuildMaster(guild, userId, lang).catch(() => "") : "";
  const settings = await guildService.getSettings(guildId);
  const channels = REQUIRED_CHANNELS.some(([field]) => !settings?.[field]) ? await createSectionChannels(guild, guildId, CORE_CHANNELS, lang) : "";
  return [roles, gm, channels].filter(Boolean).join("\n") || tx(lang, "Nothing was missing: setup is complete.");
}

const finishing = new Set<string>();

/** The Finish setup button on the reminder: works from a private message, for the server's owner and its officers. */
export async function handleFinishSetup(interaction: ButtonInteraction): Promise<void> {
  const guild = interaction.client.guilds.cache.get(interaction.customId.slice(FINISH_SETUP_PREFIX.length));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const own: Lang = interaction.locale?.startsWith("fr") ? "fr" : "en";
  if (!guild || (interaction.guildId && interaction.guildId !== guild.id) || hostedPilot.tier(guild.id) === "blocked") {
    await interaction.editReply({ content: tx(own, "I'm no longer in that server.") }); return;
  }
  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  const record = await guildService.ensureGuild(guild.id, guild.name);
  const lang = asLang((await guildService.getSettings(record.id))?.language);
  if (!member || !hasPermission(member, "officer")) {
    await interaction.editReply({ content: tx(lang, "Only server admins or Officers / Guild Masters can run setup. (The server owner always can.)") }); return;
  }
  // Two quick presses must not create two of everything.
  if (finishing.has(guild.id)) { await interaction.editReply({ content: tx(lang, "Already on it: this takes a few seconds.") }); return; }
  finishing.add(guild.id);
  try {
    const note = await finishSetup(guild, record.id, lang, interaction.user.id).catch((error: unknown) => refusalNote(guild, error, lang));
    const left = await halfSetup(guild).catch(() => null);
    if (!left?.missing.length) await interaction.message.edit({ components: [] }).catch(() => undefined);
    const next = left?.missing.length ? tx(lang, "Still missing: {missing}. Fix the line above, then press the button again.", { missing: left.missing.join(", ") })
      : left ? left.cantPost.map((channel) => `⚠️ ${cantPostLine(lang, channel)}`).join("\n")
      : tx(lang, "✅ The basics are ready. `/setup start` on the server has the rest, all optional.");
    await interaction.editReply({ content: `${clip(note, 1990 - next.length)}\n\n${next}`, allowedMentions: { parse: [] } });
  } finally { finishing.delete(guild.id); }
}

// ---------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------

export async function executeSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  // A new guild's first database request may be cold; acknowledge before configuration reads.
  if (interaction.guild && interaction.guildId && interaction.member) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const context = await requireGuildContext(interaction);
  if (!context || !interaction.guild) return;
  const saved = await guildService.getSettings(context.guildId);
  // The first time setup is opened on a server, it speaks the officer's own Discord language; the two buttons still change it.
  const untouched = saved && Number(saved.updatedAt) - Number(saved.createdAt) < 1000 && !saved.notifyChannelId && !saved.raidSignupChannelId;
  const startLang = untouched && interaction.locale?.startsWith("fr") ? "fr" : asLang(saved?.language);
  if (!interaction.member || !hasPermission(interaction.member as GuildMember, "officer")) {
    await interaction.editReply({ content: tx(startLang, "Only server admins or Officers / Guild Masters can run setup. (The server owner always can.)") });
    return;
  }
  const guild = interaction.guild;
  const guildId = context.guildId;
  if (!saved) await guildService.ensureSettings(guildId);
  if (untouched && startLang !== asLang(saved.language)) await guildService.updateSettings(guildId, { language: startLang });
  // Guilded Lite (hosted, awaiting approval): roles and channels only.
  const lite = hostedPilot.tier(guild.id) === "lite";

  // `status:true` used to reply once with no collector, so its buttons (Create
  // missing channels/roles, Tidy, etc.) were dead — a click did nothing. It
  // now gets the same interactive collector as the full wizard, just starting
  // on the checklist instead of step 1, so fixing what's missing never means
  // walking back through every step.
  let step = interaction.options.getBoolean("status") ? SUMMARY_STEP : 0;
  let note = "";
  // Retired and deleted channels (#bot-faq) are forgotten before the first screen is drawn.
  await pruneDanglingChannels(guild, guildId).catch((error: unknown) => console.warn("Setup: could not clear deleted channel ids", error));
  await interaction.editReply(await renderStep(step, guild, guildId, note));
  const message = await interaction.fetchReply();
  liveWizardMessages.add(message.id);
  const collector = message.createMessageComponentCollector({
    time: 15 * 60_000,
    filter: (i) => i.user.id === interaction.user.id
  });
  // The language can change during setup (the first screen, or step 7), so read it fresh.
  const currentLang = async () => asLang((await guildService.getSettings(guildId))?.language);

  // Clicks run one at a time, in the order they arrive. Without this, a
  // double-click (or two clicks close together) would start two overlapping
  // database reads before either had written back, so both could see the
  // same channel as "missing" and create it twice — and whichever finished
  // last would silently overwrite the other's saved channel ids, leaving
  // some channels created in Discord but never recorded as set. Queuing
  // means the second click always reads the first click's finished result.
  let queue: Promise<void> = Promise.resolve();

  async function handleClick(i: MessageComponentInteraction, action: string): Promise<void> {
    if (action === "close") {
      await interaction.editReply({ content: tx(await currentLang(), "Setup closed. Run `/setup start` any time to come back, or `/setup start status:true` for the checklist."), embeds: [], components: [] }).catch(() => undefined);
      collector.stop("closed");
      return;
    }
    try {
      note = "";
      // A channel deleted while the wizard was open must not stay "set" on the next screen.
      await pruneDanglingChannels(guild, guildId).catch(() => undefined);
      const lang = await currentLang();
      const T = (english: string, vars: Record<string, string | number> = {}) => tx(lang, english, vars);
      // The community section comes with the channels by default; a failure there never hides
      // the channels that were created.
      // Creating channels, roles and the community takes Discord several seconds per item: say so
      // before starting, or the screen looks stuck.
      if (/^create-|^organize$|^lfg-roles$|^quick-setup$|^finish$/.test(action)) {
        // Without these nothing can be made: say which, before anything is half done.
        const missing = missingSetupPermissions(guild, lang);
        if (missing.length) {
          note = T("⚠️ Nothing was changed yet. I'm missing {permissions}: turn them on in Server Settings > Roles > {name}, then press the button again.", { permissions: missing.join(", "), name: BRAND.name });
          await showResult(i, action, await renderStep(step, guild, guildId, note), note, lang);
          return;
        }
        await interaction.editReply(await renderStep(step, guild, guildId, `⏳ ${T("Working on it: creating everything can take up to 30 seconds...")}`)).catch(() => undefined);
      }
      const withCommunity = async (channels: string) => `${channels}
${await ensureCommunitySetup(guild, prisma, guildId, lang, i.user.id)
        .catch((error: unknown) => `⚠️ ${T("Community setup didn't finish: {error}", { error: refusalText(guild, error, lang) })}`)}`;
      if (action === "bg-open") step = BG_SETUP_STEP;
      else if (action === "gc-open") step = GOLDCANDLE_STEP;
      else if (action.startsWith("st-")) {
        if (action === "st-open") step = STREAMS_STEP;
        else note = await streamsSetupAction(i, guild, action, lang);
      }
      else if (action === "gc-create") {
        note = await createSectionChannels(guild, guildId, ["goldCandleChannelId"], lang);
        await guildService.updateSettings(guildId, { goldCandlePosted: {} });
      } else if (action === "gc-off") {
        await guildService.updateSettings(guildId, { goldCandleChannelId: null });
        note = lang === "fr" ? "Récaps GoldCandle arrêtés. Le salon reste là." : "GoldCandle recaps stopped. The channel stays.";
      } else if (i.isChannelSelectMenu() && action === "gc-select" && i.values[0]) {
        await guildService.updateSettings(guildId, { goldCandleChannelId: i.values[0], goldCandlePosted: {} });
        note = [lang === "fr" ? `Les récaps GoldCandle iront dans <#${i.values[0]}>.` : `GoldCandle recaps will go to <#${i.values[0]}>.`,
          await channelAccessNote(guild, i.values[0], lang)].filter(Boolean).join("\n");
      } else if (i.isStringSelectMenu() && action === "gc-house" && i.values[0]) {
        const [r, h] = i.values[0].split(":");
        if ((REGIONS as readonly string[]).includes(r ?? "") && Number.isInteger(Number(h))) {
          await guildService.updateSettings(guildId, { goldCandleRegion: r!, goldCandleHouse: Number(h), goldCandlePosted: {} });
          note = lang === "fr" ? `Hôtel des ventes : ${houseLabel(r as Region, Number(h), "fr")}.` : `Auction house: ${houseLabel(r as Region, Number(h), "en")}.`;
        }
      }
      else if (action === "bg-install") note = await ensureBattlegroundSetup(guild, prisma, guildId, lang, i.user.id);
      else if (i.isChannelSelectMenu() && action.startsWith("bg-select-")) {
        const part = BG_SETUP_PARTS.find(p => action === `bg-select-${p}`);
        if (part && i.values[0]) note = await ensureBattlegroundSetup(guild, prisma, guildId, lang, i.user.id, { part, channelId: i.values[0] });
      }
      else if (action === "next") step = lite ? LITE_SETUP_STEPS.find((s) => s > step) ?? SUMMARY_STEP : Math.min(SUMMARY_STEP, step + 1);
      else if (action === "back") step = lite ? Math.max(1, ...LITE_SETUP_STEPS.filter((s) => s < step)) : Math.max(1, step - 1);
      else if (action === "jump-summary") step = SUMMARY_STEP;
      else if (action === "restart") step = 1;
      else {
        if (action === "lang-en" || action === "lang-fr") {
          const chosen = action === "lang-fr" ? "fr" : "en";
          await guildService.updateSettings(guildId, { language: chosen });
          note = tx(chosen, "Language: English for roles, channels and member messages.");
        } else if (action === "create-roles") note = await createMissingRoles(guild, lang);
        else if (action === "create-optional-roles") note = await createOptionalRoles(guild, lang);
        else if (i.isStringSelectMenu() && action === "class-leaders") note = await createClassLeaderRoles(guild, lang, i.values);
        else if (action === "give-gm") note = await giveGuildMaster(guild, i.user.id, lang);
        else if (action === "create-channels") note = await withCommunity(await createSectionChannels(guild, guildId, CORE_CHANNELS, lang));
        else if (action === "create-raidteam-channels") note = await withLockedBoards(guild, guildId, lang, await createSectionChannels(guild, guildId, RAIDTEAM_CHANNELS, lang));
        else if (action === "create-dungeon-channels") note = await withLockedBoards(guild, guildId, lang, await createSectionChannels(guild, guildId, DUNGEON_CHANNELS, lang));
        else if (action === "create-all-channels") note = await createEverything(guild, guildId, lang, i.user.id);
        else if (action === "create-community") note = await ensureCommunitySetup(guild, prisma, guildId, lang, i.user.id);
        else if (action === "finish") {
          note = await finishSetup(guild, guildId, lang, i.user.id);
          step = SUMMARY_STEP;
        }
        else if (action === "quick-setup") {
          note = await quickSetup(guild, guildId, lang, i.user.id);
          step = SUMMARY_STEP;
        }
        else if (action === "dungeon-guide") {
          const settings = await guildService.getSettings(guildId);
          const channel = settings?.dungeonSignupChannelId
            ? await guild.channels.fetch(settings.dungeonSignupChannelId).catch(() => null)
            : null;
          if (channel?.isTextBased() && "send" in channel) {
            await ensureDungeonSignupGuide(channel, lang);
            note = T("Pinned dungeon signup guide is ready in <#{id}>.", { id: channel.id });
          } else {
            note = T("Set a dungeon signups channel with /config channel, then run /dungeon guide again.");
          }
        }
        else if (action === "organize") note = await organizeChannels(guild, guildId, lang);
        else if (i.isStringSelectMenu() && action === "pick-field") {
          const field = i.values[0] as ChannelField | undefined;
          if (field && (ALL_CHANNELS as string[]).includes(field)) pendingField.set(guildId, field);
        } else if (action === "update-messages") {
          note = await refreshBotMessages(guild, guildId, lang);
        } else if (action === "lfg-roles") {
          await guild.roles.fetch();
          const created: string[] = [];
          for (const name of Object.values(LFG_ROLE_NAMES)) {
            if (guild.roles.cache.some((role) => role.name.toLowerCase() === name.toLowerCase())) continue;
            await guild.roles.create({ name, mentionable: false, reason: `${BRAND.name} /setup: group finder pings` });
            created.push(name);
          }
          note = created.length
            ? T("Created {roles}. Offer them in the welcome role buttons (step 5) so members can opt in to group finder pings.", { roles: created.join(", ") })
            : T("All LFG ping roles already exist.");
        } else if (action === "retire") {
          retiring.add(guildId); forgetRetirePlan(guildId);
          note = T("Pick the old channel. Its messages are saved to a file first, and nothing is deleted until you confirm.");
        } else if (i.isChannelSelectMenu() && action === "retire-pick") {
          const channelId = i.values[0];
          const settings = await guildService.getSettings(guildId);
          // 9.0: the retired #bot-faq answer channel may be picked; the bot stops answering there once it is archived.
          const retiringFaq = Boolean(channelId) && channelId === settings?.answerChannelId;
          const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
          if (!channel || channel.type !== ChannelType.GuildText) note = T("Pick a text channel.");
          else if (!retiringFaq && isManagedChannel(settings as Record<string, unknown> | null, channel.id)) note = T("<#{id}> is a channel Guilded uses, so it cannot be retired here.", { id: channel.id });
          else {
            const destination = settings?.logChannelId ? await guild.channels.fetch(settings.logChannelId).catch(() => null) : null;
            const target = destination?.isTextBased() && "send" in destination ? destination : i.channel && "send" in i.channel ? i.channel : null;
            if (!target) note = T("There is no officer log channel to keep the archive in. Run the full setup first.");
            else {
              const made = await archiveForRetire(guild, channel, target);
              retiring.delete(guildId);
              if (retiringFaq) { await guildService.updateSettings(guildId, { answerChannelId: null }); forgetAnswerSettings(guild.id); }
              note = T("Saved {count} messages of #{name} to a file in <#{where}>. Press the red button to delete the channel for good, or Keep it.", { count: made.archived, name: made.name, where: made.archiveChannelId });
            }
          }
        } else if (action === "retire-cancel") {
          retiring.delete(guildId); forgetRetirePlan(guildId);
          note = T("Kept the channel. The archive file stays where it was posted.");
        } else if (action === "lock-boards") {
          note = (await repairBoardPermissions(guild, prisma, guildId, lang).catch(() => "")) || T("Board channels are already read-only for members.");
        } else if (action === "whos-ask") {
          whosAsk.add(guildId);
          note = T("The Who's who post was retired: mains and alts now show on the roster card, in /character and on the guild page. Press the red button to delete the old message, or Keep it. Nothing is deleted until you confirm.");
        } else if (action === "whos-keep") {
          whosAsk.delete(guildId);
          note = T("Kept the old Who's who post. It is no longer updated.");
        } else if (action === "whos-confirm") {
          whosAsk.delete(guildId);
          const outcome = await deleteWhosWhoPost(guild);
          note = outcome.ok ? T("Deleted the old Who's who post.") : T("Nothing was deleted: {reason}", { reason: outcome.message });
        } else if (action === "retire-confirm") {
          retiring.delete(guildId);
          const outcome = await deleteRetiredChannel(guild, await guildService.getSettings(guildId) as Record<string, unknown> | null, `${BRAND.name} /setup retire, confirmed by ${i.user.tag}`);
          note = outcome.ok ? T("Deleted #{name}. Its {count} messages are in the archive file.", { name: outcome.name ?? "", count: outcome.archived ?? 0 }) : T("Nothing was deleted: {reason}", { reason: outcome.message });
        } else if (i.isChannelSelectMenu() && action === "ch-pick") {
          const field = pendingField.get(guildId);
          const channelId = i.values[0];
          if (field && channelId) {
            await guildService.updateSettings(guildId, { [field]: channelId });
            if (boardChannelIds({ [field]: channelId }).length) await repairBoardPermissions(guild, prisma, guildId, lang).catch(() => "");
            if (field === "answerChannelId") forgetAnswerSettings(guild.id);
            pendingField.delete(guildId);
            const blocked = await channelAccessNote(guild, channelId, lang);
            note = [T("Saved <#{id}>.", { id: channelId }), blocked, await officerChannelNote(guild, field, channelId, lang)].filter(Boolean).join("\n");
            if (field === "guideChannelId" && !blocked) {
              const channel = await guild.channels.fetch(channelId).catch(() => null);
              if (channel?.isTextBased() && "messages" in channel) await ensureBotGuide(channel, lang);
            }
            if (field === "dungeonSignupChannelId" && !blocked) {
              const channel = await guild.channels.fetch(channelId).catch(() => null);
              if (channel?.isTextBased() && "send" in channel) await ensureDungeonSignupGuide(channel, lang);
            }
          }
        } else if (i.isChannelSelectMenu()) {
          const channelId = i.values[0];
          const field = { "ch-notify": "notifyChannelId", "ch-raid": "raidSignupChannelId", "ch-log": "logChannelId", "ch-welcome": "welcomeChannelId", "ch-rules": "rulesChannelId", "ch-dungeon": "dungeonChannelId", "ch-dungeon-lb": "dungeonLeaderboardChannelId", "ch-dungeon-signup": "dungeonSignupChannelId", "ch-readiness": "readinessChannelId", "ch-attendance": "attendanceChannelId", "ch-craft": "craftChannelId" }[action];
          if (channelId && field) {
            await guildService.updateSettings(guildId, { [field]: channelId });
            const blocked = await channelAccessNote(guild, channelId, lang);
            note = [T("Saved <#{id}>.", { id: channelId }), blocked, await officerChannelNote(guild, field, channelId, lang)].filter(Boolean).join("\n");
            if (field === "dungeonLeaderboardChannelId") {
              await guildService.updateSettings(guildId, { dungeonLeaderboardMessageId: null });
              if (!blocked) await updateDungeonLeaderboard(guild);
            }
            if (field === "dungeonSignupChannelId" && !blocked) {
              const channel = await guild.channels.fetch(channelId);
              if (channel?.isTextBased() && "send" in channel) await ensureDungeonSignupGuide(channel, lang);
            }
            if ((field === "welcomeChannelId" || field === "rulesChannelId") && !blocked) await refreshWelcomePanel(guild, guildId, lang);
          }
        } else if (i.isRoleSelectMenu() && action === "welcome-roles") {
          await guildService.updateSettings(guildId, { welcomeRoleIds: i.values.slice(0, MAX_ONBOARDING_ROLES) });
          await refreshWelcomePanel(guild, guildId, lang);
          const blocked = i.values.map((id) => botCanAssign(guild, id)).filter((role) => role && !role.botCanAssign).map((role) => role?.name);
          note = i.values.length
            ? `${T("Game roles: {roles}.", { roles: i.values.map((id) => `<@&${id}>`).join(", ") })}${blocked.length ? ` ${T("**My role is below {roles}**, so I can't hand those out yet: Server Settings → Roles, drag my role above them.", { roles: blocked.join(", ") })}` : ""}`
            : T("Removed the game roles from the welcome.");
        } else if (i.isStringSelectMenu() && action === "tz") {
          const timezone = i.values[0];
          if (timezone && isValidTimeZone(timezone)) {
            await guildService.updateSettings(guildId, { timezone });
            note = T("Timezone saved: raid times like \"friday 8pm\" now mean 8pm {zone}.", { zone: timezone.replace("_", " ") });
          }
        } else if (i.isStringSelectMenu() && action === "lang") {
          const language = i.values[0] === "fr" ? "fr" : "en";
          await guildService.updateSettings(guildId, { language });
          note = tx(language, "Language: English for roles, channels and member messages.");
        } else if (action.startsWith("delivery-")) {
          const value = action.slice("delivery-".length);
          await guildService.updateSettings(guildId, { welcomeDelivery: value });
          note = value === "DM" ? T("New members get the welcome by private message (the channel is used only if their DMs are closed).")
            : value === "BOTH" ? T("New members get the welcome by private message and in the welcome channel.")
              : T("The welcome is posted in the welcome channel.");
        } else if (action === "welcome-preview") {
          const current = await guildService.getSettings(guildId);
          const member = await guild.members.fetch(i.user.id);
          const sent = current ? await sendWelcome(guild, member, current) : { dm: false, channel: false };
          note = sent.dm || sent.channel
            ? T("Preview sent{where}. Try the buttons!", { where: `${sent.dm ? T(" to your DMs") : ""}${sent.dm && sent.channel ? T(" and") : ""}${sent.channel ? T(" in the welcome channel") : ""}` })
            : T("Nothing was sent: pick a welcome channel, or choose Private message. (If you chose DM, your DMs from server members may be off.)");
        } else if (action === "autoroles-off") {
          await guildService.updateSettings(guildId, { applicantRoleId: null, memberRoleId: null, rulesRoleId: null });
          note = T("Automatic Applicant / Member / Rules roles are off.");
        } else if (i.isRoleSelectMenu()) {
          const roleId = i.values[0];
          const field = action === "role-applicant" ? "applicantRoleId" : action === "role-rules" ? "rulesRoleId" : "memberRoleId";
          const autoRole = roleId ? guild.roles.cache.get(roleId) : undefined;
          if (action === "role-rules" && !roleId) {
            await guildService.updateSettings(guildId, { rulesRoleId: null });
            note = T("No role is given for accepting the rules.");
          } else if (autoRole && selfRoleProblem({ id: autoRole.id, name: autoRole.name, managed: autoRole.managed, permissions: autoRole.permissions.bitfield }, guild.id)) {
            // The Applicant role goes to everyone who joins: the Officer role could be picked there until 31 December 2026.
            note = action === "role-rules" ? T("<@&{id}> is a staff or bot role, so accepting the rules can't give it. Pick another role.", { id: autoRole.id })
              : T("<@&{id}> is a staff or bot role, so it can't be given automatically. Pick another role.", { id: autoRole.id });
          } else if (roleId) {
            await guildService.updateSettings(guildId, { [field]: roleId });
            const check = botCanAssign(guild, roleId);
            note = check?.botCanAssign ? T("Saved <@&{id}>.", { id: roleId }) : T("Saved <@&{id}>, but **my role is below it** so I can't hand it out yet: Server Settings → Roles, drag my role above it.", { id: roleId });
          }
        } else if (action === "welcome-off") {
          await guildService.updateSettings(guildId, { welcomeChannelId: null, welcomeDelivery: "CHANNEL", welcomeRoleIds: [], rulesChannelId: null, rulesGate: false, onboardingNudge: false });
          note = T("Welcome message is off.");
        } else if (action === "rules-gate") {
          const current = await guildService.getSettings(guildId);
          if (!current?.rulesChannelId) {
            note = T("Pick the rules channel first (third menu).");
          } else {
            await guildService.updateSettings(guildId, { rulesGate: !current.rulesGate });
            note = current.rulesGate
              ? T("Rules are no longer required first. The applicant role is given on join again.")
              : T("Rules are required first: nobody links a character before accepting them, and the applicant role is given on acceptance. Games can be picked any time.");
          }
        } else if (action === "welcome-nudge") {
          const current = await guildService.getSettings(guildId);
          await guildService.updateSettings(guildId, { onboardingNudge: !current?.onboardingNudge });
          note = current?.onboardingNudge
            ? T("Reminder off.")
            : T("Reminder on: someone who has not finished a day after joining gets one private message, once.");
        } else if (action === "epgp-recommended") {
          await guildService.updateSettings(guildId, RECOMMENDED_EPGP);
          note = T("Recommended EPGP values saved.");
        } else if (action === "reminders") {
          const settings = await guildService.getSettings(guildId);
          const on = (settings?.raidReminderMinutes ?? 0) > 0;
          await guildService.updateSettings(guildId, { raidReminderMinutes: on ? 0 : 60 });
          note = on ? T("Raid reminders off.") : T("Raid reminders on: signed-up players get pinged 60 minutes before start.");
        } else if (action === "raid-classrole" || action === "raid-remindme") {
          const settings = await guildService.getSettings(guildId);
          const classRole = action === "raid-classrole";
          const on = classRole ? settings?.raidClassRole !== false : settings?.raidRemindMe !== false;
          await guildService.updateSettings(guildId, classRole ? { raidClassRole: !on } : { raidRemindMe: !on });
          note = classRole
            ? (on ? T("Class & role button off: new and refreshed raid posts no longer show it.") : T("Class & role button on: members pick their class and raid role on the raid post."))
            : (on ? T("Remind me button off: no reminder is sent by private message.") : T("Remind me button on: members get one private message before the raid starts."));
        } else if (action === "raid-supplies") {
          const on = (await guildService.getSettings(guildId))?.raidSupplies !== false;
          await guildService.updateSettings(guildId, { raidSupplies: !on });
          note = on ? T("Supplies button off: no flask and food list on raid posts or in game.") : T("Supplies button on: members see the flasks and food a raid needs, and say what they bring.");
        } else if (action === "open-raids") {
          const leadersOnly = (await guildService.getSettings(guildId))?.openRaidsLeadersOnly === true;
          await guildService.updateSettings(guildId, { openRaidsLeadersOnly: !leadersOnly });
          note = leadersOnly ? T("Members can post open raids: up to two planned at once each. Raid cores stay with their officers.") : T("Only Raid Leaders and officers can post open raids. Raids already posted stay.");
        } else if (action === "name-link") {
          const on = (await guildService.getSettings(guildId))?.nameLinkEnabled !== false;
          await guildService.updateSettings(guildId, { nameLinkEnabled: !on });
          note = on ? T("Link by full name off: members are asked \"Is this your character?\" instead.") : T("Link by full name on: a full name match is linked right away, and the member can press Not mine.");
        } else if (action === "raid-nudge") {
          const settings = await guildService.getSettings(guildId);
          const on = settings?.raidNudge !== false;
          await guildService.updateSettings(guildId, { raidNudge: !on });
          note = on
            ? T("Day-before raid message off.")
            : T("Day-before raid message on: those who have not answered or answered Maybe get one mention about a day before.");
        } else if (action === "auto-import") {
          const current = await guildService.getSettings(guildId);
          await guildService.updateSettings(guildId, { autoApplyImports: !current?.autoApplyImports });
          note = current?.autoApplyImports
            ? T("Auto-apply is off: officers apply uploads with /setup import apply.")
            : T("Auto-apply is on: what the companion uploads is applied and announced right away.");
        } else if (action === "weekly") {
          const settings = await guildService.getSettings(guildId);
          await guildService.updateSettings(guildId, { weeklyReportEnabled: !settings?.weeklyReportEnabled });
          note = settings?.weeklyReportEnabled ? T("Weekly report off.") : T("Weekly report on (posts in the announcements channel).");
        } else if (action === "post-guide") {
          const settings = await guildService.getSettings(guildId);
          const channel = settings?.notifyChannelId ? await guild.channels.fetch(settings.notifyChannelId).catch(() => null) : null;
          if (channel?.isTextBased()) {
            await channel.send({ embeds: [gettingStartedPost(asLang(settings?.language))] });
            note = T("Posted the getting-started guide in <#{id}>. Pin it there so new members see it.", { id: channel.id });
          } else note = T("Set an announcements channel first (step 2).");
        }
      }
      await showResult(i, action, await renderStep(step, guild, guildId, note), note);
    } catch (error) {
      console.warn(`Setup click ${action} failed: ${errorText(error)}`);
      const lang = await currentLang().catch(() => "en" as Lang);
      note = refusalNote(guild, error, lang);
      const screen = await renderStep(step, guild, guildId, note).catch((renderError: unknown) => {
        console.warn(`Setup: could not draw the screen after ${action}: ${errorText(renderError)}`);
        return null;
      });
      await showResult(i, action, screen, note, lang);
    }
  }

  // The last screen of a click. It used to be one `interaction.editReply` whose failure was swallowed, so a refused
  // screen left "Working on it" up for good (quick setup on two new servers, 17 December 2026). Now: the /setup
  // reply's own token, then the click's (fresh: the reply's lasts 15 minutes from the command, and a quick setup on a
  // new server can outlast it), then a short text version, each failure logged with Discord's reason.
  async function showResult(i: MessageComponentInteraction, action: string, screen: Awaited<ReturnType<typeof renderStep>> | null, note: string, lang?: Lang): Promise<void> {
    const attempts: [string, () => Promise<unknown>][] = [];
    if (screen) attempts.push(["screen", () => interaction.editReply(screen)], ["screen via the click", () => i.editReply(screen)]);
    const short = { content: shortResult(note, lang ?? await currentLang().catch(() => "en" as Lang)), embeds: [], components: [] };
    attempts.push(["short reply", () => interaction.editReply(short)], ["short reply via the click", () => i.editReply(short)],
      ["follow-up", () => i.followUp({ content: short.content, flags: MessageFlags.Ephemeral })]);
    for (const [what, attempt] of attempts) {
      try {
        await attempt();
        return;
      } catch (error) {
        console.warn(`Setup: the ${what} after ${action} was refused: ${errorText(error)}`);
      }
    }
  }

  collector.on("collect", bindGuildScope((i: MessageComponentInteraction) => {
    const action = i.customId.replace("setup:", "");
    // Ack the click immediately (Discord allows 3 seconds) regardless of how
    // long this click's turn in the queue takes to come up; the visible
    // message update always goes through `interaction.editReply` below, once
    // it's this click's turn. Nothing runs before this line, and every button,
    // menu and step change takes this path: slow work only ever happens in handleClick.
    if (!i.deferred && !i.replied) void i.deferUpdate().catch((error: unknown) => console.warn(`Setup click ${i.customId} was not acknowledged`, error));
    queue = queue.then(() => handleClick(i, action)).catch((error: unknown) => console.error("Setup click failed", error));
  }));

  collector.on("end", bindGuildScope(async (_collected, reason) => {
    liveWizardMessages.delete(message.id);
    if (reason === "closed") return;
    await interaction.editReply({ content: tx(await currentLang().catch(() => "en" as Lang), "Setup timed out after 15 minutes — your choices are saved. Run `/setup start` to continue."), embeds: [], components: [] }).catch(() => undefined);
  }));
}

/** The same inside a sentence that has its own ⚠️: our own messages stay as they are. */
const refusalText = (guild: DiscordGuild, error: unknown, lang: Lang): string => typeof (error as { code?: unknown } | null)?.code === "number"
  ? refusalNote(guild, error, lang).replace(/^⚠️ /, "") : error instanceof Error ? error.message : String(error);

/** Why Discord refused, with the bot's permissions that are really off when that is the cause. */
function refusalNote(guild: DiscordGuild, error: unknown, lang: Lang): string {
  const code = (error as { code?: unknown } | null)?.code;
  const missing = code === 50013 || code === 50001 ? missingPermissionNote(guild, lang, BRAND.name) : "";
  return missing ? `⚠️ ${missing}` : setupErrorNote(error, lang);
}

const errorText = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  return code !== undefined ? `${message} (code ${String(code)})` : message;
};

/** The fallback when Discord refuses the full screen: the note, cut to fit a 2000-character message, and the way back. */
export function shortResult(note: string, lang: Lang): string {
  const back = tx(lang, "Run `/setup start status:true` to see the checklist.");
  return `${clip(note.trim() || tx(lang, "Done."), 2000 - back.length - 2)}\n\n${back}`;
}

// The bot was added (or approved): the owner's welcome DM with the three steps, the same text in the system
// channel, and one reminder a day later if /setup is still not done (services/setup-welcome.ts). Once per server.
// `dmOwner: false` when the owner already got the approval DM for the same event.
export async function greetNewGuild(guild: DiscordGuild, lite = false, dmOwner = true): Promise<void> {
  await welcomeNewServer(prisma, guild, { dmOwner, lite });
}

// Printed in the bot's console window at startup, so whoever runs the bot
// sees right away if setup isn't finished.
/** One line for every server whose setup is unfinished (it was one line per server at every start). */
export function unfinishedSetupLine(unfinished: readonly { name: string; missing: readonly string[] }[]): string | null {
  if (!unfinished.length) return null;
  return `Setup not finished for ${unfinished.length} server${unfinished.length === 1 ? "" : "s"}: ${unfinished.map((entry) => `"${entry.name}" (${entry.missing.join("; ")})`).join(", ")}. Run /setup start in Discord.`;
}

export async function logSetupStatus(guilds: Iterable<DiscordGuild>): Promise<void> {
  const unfinished: { name: string; missing: string[] }[] = [];
  for (const guild of guilds) {
    try {
      const record = await guildService.ensureGuild(guild.id, guild.name);
      const settings = await guildService.getSettings(record.id);
      if (!settings) continue;
      const checks = setupChecks(await gatherFacts(guild, record.id, settings));
      const missing = checks.filter((check) => !check.ok && !check.optional);
      if (missing.length === 0) console.info(`Setup complete for "${guild.name}".`);
      else unfinished.push({ name: guild.name, missing: missing.map((check) => check.label) });
    } catch (error) {
      console.warn(`Could not check setup for "${guild.name}": ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const line = unfinishedSetupLine(unfinished);
  if (line) console.info(line);
}
