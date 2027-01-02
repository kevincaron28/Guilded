import { channelAccessNote } from "../services/channel-access.js";
import { serializeRaidPosts, syncRaidPosts } from "../services/raid-signup-posts.js";
import { corePrivateChannel, isPrivateRaid, raidPostChannels } from "../services/core-privacy.js";
import { privateRaidNote, stopRecruiting } from "../services/raid-recruit.js";
import { queueRaidSpotPush } from "../services/mobile-notices.js";
import { deliverDiscordJob, dispatchDiscordJob, enqueueDiscordJob } from "../services/discord-jobs.js";
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, SlashCommandBuilder, StringSelectMenuBuilder,
  type ButtonInteraction, type ChatInputCommandInteraction, type StringSelectMenuInteraction, type Guild as DiscordGuild, type GuildMember,
  MessageFlags,
} from "discord.js";
import { RaidAttendanceStatus, RaidBossStatus, RaidRole, type Character } from "../generated/prisma/client.js";
import { prisma } from "../database.js";
import { loadCardTimeZone } from "../services/card-format.js";
import { notifications, notify } from "../services/notify.js";
import { showEpProposal } from "./ep-award.js";
import { postRaidReport, raidReportEmbed } from "./raid-report.js";
import { buildRaidReport } from "../services/raid-report.js";
import { raidEndCard } from "../services/end-cards.js";
import { scoreCardPng } from "../services/score-card.js";
import { executeRaidHistory, executeRaidSeason } from "./raid-season.js";
import { bossProgress } from "../services/progress.js";
import { discordEnd, discordWhen, whenOf, type PlannedTimes } from "../services/raid-time.js";
import { askWhen } from "./when.js";
import { asLang, t, tx, type Lang } from "../i18n.js";
import { siteUrl } from "../site-url.js";
import { createRaidService, DpsKindFullError, SignupsClosedError } from "../services/raid.js";
import { coreSpotLabel, createRaidCoreService } from "../services/raid-core.js";
import { buildSignupEmbed, openKindSpots, openSpots, type SignupRow } from "../services/signup-embed.js";
import { hasCorePermission, hasPermission } from "../permissions.js";
import { guildService, requireGuildContext } from "./context.js";
import { BRAND } from "../brand.js";
import { pickSignupCharacter } from "./signup-character-picker.js";
import { SIGNUP_CHARACTER_SELECT, loadClassEmojis, cleanCharacterName, displayCharacterName } from "../services/character-display.js";
import { guildLockouts, lockoutsOf, raidInstanceOf } from "../services/raid-progress.js";
import { currentEdition } from "../services/edition-context.js";
import { guildEdition } from "../services/game-edition.js";
import { signupLayout } from "../services/signup-layout.js";
import { syncRaidTempRole } from "../services/raid-temp-role.js";
import { SPEC_ROLE_EMOJI, dpsKind, signupSpec, specRole, specsForRole } from "../services/dps-kind.js";
import { specDisplayName } from "../wow-specializations.js";
import { expandBossList } from "../services/group-form.js";
import { signupClassOf, signupDpsKind } from "../services/raid.js";
import { CLASS_NAMES_FR } from "../permissions.js";
import { editionClass, editionClasses } from "../services/edition-facts.js";
import { officerEntryButton } from "../services/officer-buttons.js";
import { voiceAttendancePlan, voiceAttendanceSummary } from "../services/voice-attendance.js";
import { notSignedText, notSignedYet, rememberRaidRole, rememberedRaidRole, remindReplyText, rolesForClass, toggleRaidDmReminder } from "../services/raid-signup-extras.js";
import { raidLootLine } from "../services/core-loot.js";
import { OPEN_RAID_LOOT, lootLabel, raidCommunityPoints, runsOpenRaid } from "../services/open-raid.js";
import { executeOpenRaid, handleLeadButton } from "./raid-open.js";
import { RAID_SUPPLY_PREFIX } from "./raid-supplies.js";
import { gameNamesOf, gameSignupRows, unlinkedLeadOf, withoutNamedDoubles } from "../services/calendar-sync.js";
import { raidLevelMarks, signupLevelProblem, UnderLevelError, type LevelProblem } from "../services/raid-level.js";
import { postToLogChannel } from "../services/housekeeping.js";
import { answerMine, askMine, RAID_MINE_PREFIX, shownMine } from "../services/raid-mine.js";
import { notMineRow } from "../services/companion-link-dm.js";
import { sameNamesFor, samePeopleOf } from "../services/raid-same-person.js";
import { allianceSignupRows } from "../services/raid-alliance.js";
import { promoteAllianceWaitlist, syncAllianceMirrors } from "../services/raid-alliance-posts.js";

const raidService = createRaidService(prisma);


export const raidCommand = new SlashCommandBuilder()
  .setName("raid")
  .setDescription("Manage guild raids and attendance.")
  .addSubcommand((sub) => sub.setName("create").setDescription("Create a raid.")
    .addStringOption((o) => o.setName("title").setDescription("Title (pick a past one, or type)").setMinLength(3).setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("time").setDescription("When, e.g. friday 8pm to 11pm").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("description").setDescription("Description"))
    .addStringOption((o) => o.setName("bosses").setDescription("Comma-separated boss names").setAutocomplete(true))
    .addStringOption((o) => o.setName("core").setDescription("Raid core (signup priority)").setAutocomplete(true))
    .addStringOption((o) => o.setName("preset").setDescription("Seat preset").setAutocomplete(true))
    .addBooleanOption((o) => o.setName("weekly").setDescription("Repeat weekly"))
    .addIntegerOption((o) => o.setName("tanks").setDescription("Tank slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("healers").setDescription("Healer slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("dps").setDescription("DPS slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("melee").setDescription("Melee DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("ranged").setDescription("Ranged DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("close_hours").setDescription("Close signups N hours before").setMinValue(1).setMaxValue(168)))
  // Open raids (December 2026, services/open-raid.ts): any member, no core, a loot method and a volunteer leader.
  .addSubcommand((sub) => sub.setName("open").setDescription("Post an open guild raid (no core) and lead it.")
    .addStringOption((o) => o.setName("title").setDescription("Title").setMinLength(3).setMaxLength(100).setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("time").setDescription("When, e.g. friday 8pm to 11pm").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("loot").setDescription("Loot method (default: need roll, MS > OS)")
      .addChoices(...OPEN_RAID_LOOT.map(value => ({ name: lootLabel("en", value)!, value, name_localizations: { fr: lootLabel("fr", value)! } }))))
    .addStringOption((o) => o.setName("preset").setDescription("Seat preset").setAutocomplete(true))
    .addBooleanOption((o) => o.setName("lead").setDescription("You lead it (default: yes)"))
    .addStringOption((o) => o.setName("description").setDescription("Description").setMaxLength(500))
    .addIntegerOption((o) => o.setName("tanks").setDescription("Tank slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("healers").setDescription("Healer slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("dps").setDescription("DPS slot cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("melee").setDescription("Melee DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("ranged").setDescription("Ranged DPS cap").setMinValue(0)))
  .addSubcommand((sub) => sub.setName("progress").setDescription("Guild boss progression: first kills, kill counts, latest kill."))
  .addSubcommand((sub) => sub.setName("season").setDescription("Officers: start a raid attendance season, or list the seasons.")
    .addStringOption((o) => o.setName("name").setDescription("Name of the season to start (the current one ends)").setMaxLength(60))
    .addStringOption((o) => o.setName("start").setDescription("First day, YYYY-MM-DD (default: now)")))
  .addSubcommand((sub) => sub.setName("history").setDescription("Officers: who attended each raid of a season, with a spreadsheet file.")
    .addStringOption((o) => o.setName("season").setDescription("Season (default: the current one)").setAutocomplete(true))
    .addStringOption((o) => o.setName("core").setDescription("Only this raid core").setAutocomplete(true))
    .addUserOption((o) => o.setName("player").setDescription("Only this member's raids")))
  .addSubcommand((sub) => sub.setName("report").setDescription("Raid summary. Raid leaders post it once the raid has ended.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("award-ep").setDescription("Propose EP for a raid from attendance and boss kills; approve with a button.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("note").setDescription("Add an officer note to a raid (general, a boss, or what to improve).")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("text").setDescription("The note").setMaxLength(1000).setRequired(true))
    .addStringOption((o) => o.setName("boss").setDescription("Boss this note is about (optional)")))
  .addSubcommand((sub) => sub.setName("edit").setDescription("Edit a planned raid.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("title").setDescription("New title"))
    .addStringOption((o) => o.setName("time").setDescription("New time, e.g. friday 8pm to 11pm"))
    .addStringOption((o) => o.setName("description").setDescription("New description"))
    .addIntegerOption((o) => o.setName("tanks").setDescription("Tank cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("healers").setDescription("Healer cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("dps").setDescription("DPS cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("melee").setDescription("Melee cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("ranged").setDescription("Ranged cap").setMinValue(0))
    .addIntegerOption((o) => o.setName("close_hours").setDescription("Close signups N hours before (0: never)").setMinValue(0).setMaxValue(168))
    .addBooleanOption((o) => o.setName("weekly").setDescription("Repeat weekly")))
  .addSubcommand((sub) => sub.setName("fill").setDescription("Short on players? Post the open spots for the whole guild and ping the core's bench.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("message").setDescription("Optional extra text").setMaxLength(300)))
  .addSubcommand((sub) => sub.setName("cancel").setDescription("Cancel a raid.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addBooleanOption((o) => o.setName("stop_weekly").setDescription("Also end the weekly repeat")))
  .addSubcommand((sub) => sub.setName("cancel-signup").setDescription("Cancel your raid signup.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("missing").setDescription("Officers: core members who have not answered a raid yet.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("status").setDescription("View raid status.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("roster").setDescription("View the raid roster.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("start").setDescription("Start a raid.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("end").setDescription("End a raid.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true)))
  .addSubcommand((sub) => sub.setName("boss").setDescription("Mark a raid boss's kill status.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Boss name").setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName("status").setDescription("Boss status").setRequired(true)
      .addChoices(
        { name: "Killed", value: "KILLED" },
        { name: "Pending", value: "PENDING" }
      )))
  .addSubcommand((sub) => sub.setName("attendance").setDescription("Record a member's raid attendance.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addUserOption((o) => o.setName("player").setDescription("Member to record").setRequired(true))
    .addStringOption((o) => o.setName("status").setDescription("Attendance status").setRequired(true)
      .addChoices(
        { name: "Present", value: "PRESENT" },
        { name: "Late", value: "LATE" },
        { name: "Benched (standby: same EP as the raid)", value: "BENCHED" },
        { name: "Absent", value: "ABSENT" }
      ))
    .addStringOption((o) => o.setName("notes").setDescription("Optional notes")))
  .addSubcommand((sub) => sub.setName("attendance-voice").setDescription("Mark everyone in a voice channel present; lists signups who aren't there.")
    .addStringOption((o) => o.setName("raid").setDescription("Raid").setAutocomplete(true).setRequired(true))
    .addChannelOption((o) => o.setName("channel").setDescription("Voice channel (default: the one you are in)").addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)));

// Raid Leaders and above manage every raid; a core's officers manage that core's raids (and create
// raids for it with core:). A raid with no core stays with Raid Leaders.
async function requireRaidManager(interaction: ChatInputCommandInteraction, guildId: string, subcommand: string): Promise<void> {
  const member = interaction.member as Parameters<typeof hasPermission>[0] | null;
  if (member && hasPermission(member, "raidLeader")) return;
  // An open raid's leader and the member who posted it run that raid.
  const openId = subcommand === "create" ? null : interaction.options.getString("raid");
  if (openId) {
    const open = await prisma.raid.findFirst({ where: { id: openId, guildId, open: true }, select: { open: true, createdBy: true, leaderMemberId: true } });
    const self = open ? await prisma.member.findFirst({ where: { guildId, discordUserId: interaction.user.id }, select: { id: true } }) : null;
    if (open && self && runsOpenRaid(open, { id: self.id, discordUserId: interaction.user.id }) && subcommand !== "award-ep") return;
  }
  if (member) {
    const coreValue = subcommand === "create" ? interaction.options.getString("core") : null;
    const raidId = subcommand === "create" ? null : interaction.options.getString("raid");
    const core = coreValue
      ? await prisma.raidCore.findFirst({ where: { guildId, OR: [{ id: coreValue }, { name: { equals: coreValue, mode: "insensitive" } }] }, select: { officerRoleId: true } })
      : raidId ? (await prisma.raid.findFirst({ where: { id: raidId, guildId }, select: { core: { select: { officerRoleId: true } } } }))?.core ?? null : null;
    if (hasCorePermission(member, core, "roster")) return;
  }
  throw new Error("Only Raid Leaders, Officers, Guild Masters, Administrators, or that raid's core officers can manage raids.");
}
const isRaidManager = async (interaction: ChatInputCommandInteraction, guildId: string, subcommand: string) =>
  requireRaidManager(interaction, guildId, subcommand).then(() => true, () => false);

// "friday 8pm to 11pm" etc. in the guild's timezone, asking what is unclear (commands/when.ts). Null: the question expired.
async function askRaidTime(interaction: ChatInputCommandInteraction, guildId: string, value: string, lang: Lang, sameDay?: Date) {
  const settings = await guildService.getSettings(guildId);
  return askWhen(interaction, { time: value }, { zone: settings?.timezone ?? "America/Toronto", lang, expired: t(lang, "when.expired"), ...(sameDay ? { sameDay } : {}) });
}

// Buttons on the live signup post, so signing up needs no command. Only
// shown while the raid is still planned.
export const RAID_SIGNUP_PREFIX = "raidsignup:";
// Class & role and Remind me (4 December 2026) are on unless officers turned them off (/setup start, raid step).
type SignupExtras = { classRole: boolean; remindMe: boolean; supplies?: boolean; lead?: boolean };
export const signupExtrasOf = (settings: { raidClassRole?: boolean | null; raidRemindMe?: boolean | null; raidSupplies?: boolean | null } | null | undefined): SignupExtras =>
  ({ classRole: settings?.raidClassRole !== false, remindMe: settings?.raidRemindMe !== false, supplies: settings?.raidSupplies !== false });
export function signupButtons(raidId: string, status: string, lang: Lang, extras: SignupExtras = { classRole: true, remindMe: true }) {
  // A cancelled raid keeps one Officer button so an officer can reopen it.
  if (status === "CANCELLED") return [new ActionRowBuilder<ButtonBuilder>().addComponents(officerEntryButton("raid", raidId, lang))];
  if (status !== "PLANNED") return [];
  const b = (action: string, label: string, style: ButtonStyle) =>
    new ButtonBuilder().setCustomId(`${RAID_SIGNUP_PREFIX}${raidId}:${action}`).setLabel(label).setStyle(style);
  // Raid supplies (commands/raid-supplies.ts). A row holds five buttons: on an open raid with every button on it gets its own row.
  const supplies = extras.supplies ? [new ButtonBuilder().setCustomId(`${RAID_SUPPLY_PREFIX}${raidId}:open`).setLabel(t(lang, "button.supplies")).setStyle(ButtonStyle.Secondary)] : [];
  const ownRow = supplies.length > 0 && extras.classRole && extras.remindMe && !!extras.lead;
  return [new ActionRowBuilder<ButtonBuilder>().addComponents(
    b("TANK", t(lang, "button.tank"), ButtonStyle.Primary),
    b("HEALER", t(lang, "button.healer"), ButtonStyle.Success),
    b("DPS", t(lang, "button.dps"), ButtonStyle.Danger),
    b("MAYBE", t(lang, "button.maybe"), ButtonStyle.Secondary),
    b("CANCEL", t(lang, "button.cancel"), ButtonStyle.Secondary)
  ), new ActionRowBuilder<ButtonBuilder>().addComponents(
    b("LATE", t(lang, "button.late"), ButtonStyle.Secondary),
    ...(extras.classRole ? [b("CLASSROLE", t(lang, "button.classRole"), ButtonStyle.Secondary)] : []),
    ...(extras.remindMe ? [b("REMIND", t(lang, "button.remindMe"), ButtonStyle.Secondary)] : []),
    // Open raids: volunteer as the leader, or open the Leader panel (commands/raid-open.ts).
    ...(extras.lead ? [b("LEAD", t(lang, "button.lead"), ButtonStyle.Primary)] : []),
    ...(ownRow ? [] : supplies),
    officerEntryButton("raid", raidId, lang)),
  ...(ownRow ? [new ActionRowBuilder<ButtonBuilder>().addComponents(supplies)] : [])];
}

// "Playing a different spec for this raid?": shown under a signup reply when the player's class
// has more than one spec for their role. The choice changes their icon and melee/ranged group.
export const RAID_SPEC_PREFIX = "raidspec:";
async function specMenu(raidId: string, memberId: string, lang: Lang): Promise<ActionRowBuilder<StringSelectMenuBuilder>[]> {
  const signup = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } },
    select: { role: true, status: true, spec: true, character: { select: { className: true, spec: true } }, member: { select: { signupClass: true, characters: { where: { isMain: true }, take: 1, select: { className: true, spec: true } } } } } });
  const character = signup ? signupClassOf(signup.character, signup.member) : null;
  if (!signup || signup.status === "CANCELLED" || !character) return [];
  const specs = specsForRole(character.className, signup.role);
  if (specs.length < 2) return [];
  const name = (spec: (typeof specs)[number]) => specDisplayName(spec, lang, true, currentEdition());
  const own = specs.find(spec => spec.name === character.spec);
  const kindWord = (spec: (typeof specs)[number]) => {
    const kind = dpsKind(character.className, spec.name);
    return signup.role === "DPS" && kind ? t(lang, `role.${kind}` as const) : t(lang, `role.${signup.role}` as const);
  };
  return [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`${RAID_SPEC_PREFIX}${raidId}`).setPlaceholder(t(lang, "signup.specPrompt"))
    .addOptions(
      { label: (own || character.spec ? t(lang, "signup.specCurrent", { spec: own ? name(own) : character.spec! }) : t(lang, "signup.specNone")).slice(0, 100), value: "current", default: !signup.spec },
      ...specs.map(spec => ({ label: name(spec).slice(0, 100), description: kindWord(spec).slice(0, 100), emoji: SPEC_ROLE_EMOJI[specRole(spec)], value: spec.name, default: signup.spec === spec.name }))
    ))];
}

// "Which class do you play?": shown under the signup reply of a member with no saved character, so the post and the
// raid leader see a real composition. Saved on the member and reused for their next signups.
export const RAID_CLASS_PREFIX = "raidclass:";
async function classMenu(raidId: string, guildId: string, memberId: string, lang: Lang): Promise<{ rows: ActionRowBuilder<StringSelectMenuBuilder>[]; unknown: boolean }> {
  const none = { rows: [], unknown: false };
  const signup = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } }, select: { status: true, member: { select: { signupClass: true } } } });
  if (!signup || signup.status === "CANCELLED") return none;
  if (await prisma.character.count({ where: { memberId, member: { guildId } } })) return none;
  const picked = signup.member.signupClass, classes = editionClasses(await guildEdition(prisma, guildId));
  return { unknown: !picked, rows: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`${RAID_CLASS_PREFIX}${raidId}`).setPlaceholder(t(lang, "signup.classPrompt"))
    .addOptions(classes.map(value => ({ label: lang === "fr" ? CLASS_NAMES_FR[value] ?? value : value, value, default: picked === value }))))] };
}
// The class menu (no saved character), the spec menu and "Is one of these characters you?" (raid-mine.ts) under a signup reply.
// `again`: the reply is drawn again after one of its menus was used, and only keeps the question it already had.
async function signupMenus(raidId: string, guildId: string, memberId: string, lang: Lang, again?: StringSelectMenuInteraction) {
  const asked = await classMenu(raidId, guildId, memberId, lang);
  const mine = await askMine(prisma, guildId, raidId, memberId, lang, again ? shownMine(again.message.components) : "reply");
  return { components: [...asked.rows, ...await specMenu(raidId, memberId, lang), ...mine.rows], unknownClass: asked.unknown, mineText: mine.text };
}

const closedText = (lang: Lang, error: SignupsClosedError) => t(lang, "reply.signupsClosed", { when: `<t:${Math.floor(error.closedAt.getTime() / 1000)}:R>` });

/** "Thrall 3/8" for each named character saved to the sign-up's raid with at least one boss dead this reset. */
async function savedForRaid(guildId: string, title: string, coreSize: number | null, names: readonly (string | null)[]): Promise<string[]> {
  const edition = await guildEdition(prisma, guildId);
  const instanceId = raidInstanceOf(title, coreSize, edition);
  // Another WoW version's raid is told by the name the game gives its lockouts: "Karazhan" in the sign-up's title.
  const named = title.toLowerCase();
  if (!instanceId && edition === "forever") return [];
  const lockouts = await guildLockouts(prisma, guildId);
  if (!lockouts.size) return [];
  const out: string[] = [];
  for (const name of new Set(names.filter((value): value is string => !!value).map((name) => cleanCharacterName(name)))) {
    const row = lockoutsOf(lockouts, name)?.find((entry) => (instanceId ? entry.instanceId === instanceId : named.includes(entry.instanceName.toLowerCase())) && entry.killed > 0);
    if (row) out.push(`${name} ${row.killed}/${row.total}`);
  }
  return out;
}

const failedSignupSyncs = new Map<string, Set<string>>();
export const pendingSignupRaidIds = (guildId: string): string[] => [...(failedSignupSyncs.get(guildId) ?? [])];

/** Where a new raid was posted, or why nobody sees it yet and what to do. */
export async function openRaidPostNote(guild: DiscordGuild | null, raidId: string, channelId: string | null | undefined, lang: Lang): Promise<string> {
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const posted = await prisma.raid.findUnique({ where: { id: raidId }, select: { signupChannelId: true, signupMessageId: true } });
  if (posted?.signupMessageId && posted.signupChannelId) return say(`It is in <#${posted.signupChannelId}>, with its signup buttons.`, `Il est dans <#${posted.signupChannelId}>, avec ses boutons d'inscription.`);
  if (!channelId) return say("⚠️ Nobody sees it yet: no raid signup channel is set. Pick one with `/config channel`, or press **Create missing channels** in `/setup start`.",
    "⚠️ Personne ne le voit encore : aucun salon d'inscription n'est défini. Choisis-en un avec `/config channel`, ou appuie sur **Créer les salons manquants** dans `/setup start`.");
  return await channelAccessNote(guild, channelId, lang) || say(`It will be posted in <#${channelId}> in a moment.`, `Il sera publié dans <#${channelId}> dans un instant.`);
}

export async function syncSignupEmbed(discordGuild: DiscordGuild, guildId: string, raidId: string, delivery = false): Promise<void> {
  if (!delivery) {
    const job = await enqueueDiscordJob(prisma, guildId, `raid:${raidId}`, "RAID_POST", { raidId });
    await deliverDiscordJob(prisma, job.id, current => dispatchDiscordJob(discordGuild, current));
    return;
  }
  await serializeRaidPosts(`${guildId}:${raidId}`, async () => {
  try {
    const raid = await raidService.getStatus(raidId, guildId);
    // (17 Dec 2026 live test) A shared raid's partner waitlisters move up before the sign-ups below are read, so the host's own
    // post shows them signed up too (it was drawn before syncAllianceMirrors promoted them). A failure never blocks the post.
    if (raid.allianceId && raid.status === "PLANNED") await promoteAllianceWaitlist(discordGuild.client, raidId).catch((error: unknown) => console.warn("Alliance waitlist not moved up", error));
    const guildSettings = await guildService.getSettings(guildId);
    const lang = asLang(guildSettings?.language);
    const everyone = await raidService.signups(raidId, guildId);
    // "Can't come" answers, for the post's Declined list (the signups above leave them out).
    const declined = await prisma.raidSignup.findMany({ where: { raidId, status: "CANCELLED" }, orderBy: { cancelledAt: "desc" }, take: 100,
      select: { memberId: true, characterName: true, role: true, member: { select: { displayName: true } } } });
    const core = raid.coreId
      ? await prisma.raidCore.findUnique({ where: { id: raid.coreId }, select: { name: true, raidSize: true, lootMode: true, reservesPerPlayer: true, members: { select: { memberId: true, characterId: true, backups: { select: { characterId: true, role: true, character: { select: { name: true } } } }, role: true, bench: true, member: { select: { displayName: true } }, character: { select: SIGNUP_CHARACTER_SELECT } } } } })
      : null;
    // A core raid shows the character each core member brings to this core ("Kevin · Thrall").
    const coreLabel = new Map(core?.members.map((m) => [m.memberId, coreSpotLabel(m)]) ?? []);
    const label = (signup: { memberId: string; characterName: string | null; member: { displayName: string } }) =>
      signup.characterName ? characterAndMember(cleanCharacterName(signup.characterName), signup.member.displayName) : coreLabel.get(signup.memberId) ?? signup.member.displayName;
    // Open raids show their loot method and leader (or that one is wanted).
    const leaderRow = raid.leaderMemberId ? everyone.find(signup => signup.memberId === raid.leaderMemberId) : undefined;
    const leaderName = raid.leaderMemberId
      ? leaderRow ? label(leaderRow) : (await prisma.member.findUnique({ where: { id: raid.leaderMemberId }, select: { displayName: true } }))?.displayName ?? null
      // A raid made from an in-game event whose maker is not linked yet shows that character as its lead (no Discord member to ping).
      : raid.open ? (() => { const name = unlinkedLeadOf(raid.calendarUnlinked); return name ? `\u{1F3AE} ${name}` : null; })() : null;
    // (10 Dec 2026) Who is already saved to this raid this reset, from their addon's lockouts (a raid named in the title or the core's size).
    const saved = await savedForRaid(guildId, raid.title, core?.raidSize ?? null, everyone.map((signup) => signup.characterName ?? (signup.character?.memberId === signup.memberId ? signup.character.name : null)))
      .catch((error: unknown) => { console.warn("Raid lockouts not read", error); return []; });
    // (2 Jan 2027) Who is known to be under the raid's level, in-game answers too. A failed read marks nobody.
    const low = raid.status === "PLANNED" ? await raidLevelMarks(prisma, guildId, raid.title, currentEdition(), everyone, gameNamesOf(raid.calendarUnlinked))
      .catch((error: unknown) => { console.warn("Raid levels not read", error); return null; }) : null;
    const input = {
      lang, raid, classEmojis: await loadClassEmojis(discordGuild),
            ...(saved.length ? { saved } : {}),
      coreOnly: isPrivateRaid(raid),
      ...(low?.levels.size ? { minLevel: low.min } : {}),
      askMine: raid.status === "PLANNED" && signupExtrasOf(guildSettings).classRole,
      ...(raid.open || (raid.lootMethod && !core) ? { openRaid: { open: raid.open, loot: raidLootLine(lang, raid, null), leader: leaderName } } : {}),
      signups: [...everyone.map((signup): SignupRow => {
        const owned = signup.character?.memberId === signup.memberId && signup.member.guildId === guildId ? signup.character : null;
        // A spec picked for this raid replaces the character's own spec (icon and melee/ranged).
        // With no saved character at all, the class picked under the signup reply.
        const declared = !owned && !signup.member.characters.length && signup.member.signupClass ? { className: signup.member.signupClass, spec: null } : null;
        const shown = owned ?? declared;
        const character = shown ? { ...shown, spec: signupSpec(signup, shown) } : null;
        return { memberId: signup.memberId, characterId: signup.characterId, character, displayName: label(signup), role: signup.role, status: signup.status, late: signup.late, roleGuessed: signup.roleGuessed,
          kind: signup.role === "DPS" ? signupDpsKind({ spec: signup.spec, character, member: signup.member }) : null };
      }), ...gameSignupRows(withoutNamedDoubles(raid.calendarUnlinked, everyone, sameNamesFor(await samePeopleOf(prisma, guildId, gameNamesOf(raid.calendarUnlinked)), everyone))),
      // Alliance raids (10.1): the other guilds' sign-ups, tagged with their guild.
      ...await allianceSignupRows(prisma, raidId)].map((row): SignupRow => low?.levels.has(row.memberId) ? { ...row, tooLow: low.levels.get(row.memberId)! } : row),
      core: core ? { name: core.name, loot: raidLootLine(lang, raid, core, guildSettings?.lootMode), members: core.members.map((m) => {
        const character = m.character?.memberId === m.memberId ? m.character : null;
        return { memberId: m.memberId, characterId: m.characterId, character, backupCharacterIds: m.backups.map(backup => backup.characterId), displayName: coreSpotLabel(m), role: m.role, bench: m.bench,
          kind: m.role === "DPS" && character ? dpsKind(character.className, character.spec) : null };
      }) } : undefined
    };
    const embed = buildSignupEmbed(input);
    const event = await prisma.discordEventLink.findUnique({ where: { guildId_sourceType_sourceId: { guildId, sourceType: "raid", sourceId: raidId } }, select: { discordId: true } });

    const settings = await guildService.getSettings(guildId);
    const coreChannels = raid.coreId ? await prisma.raidCore.findFirst({ where: { id: raid.coreId, guildId }, select: { signupChannelId: true, chatChannelId: true } }) : null;
    // A core's raid stays in the core's own channel until an officer recruits for it (services/core-privacy.ts).
    const privateRaid = isPrivateRaid(raid);
    const channels = raidPostChannels(raid, coreChannels, settings);
    const posted = await syncRaidPosts(discordGuild, prisma, raid, channels.main, channels.core,
      { embeds: [embed], components: signupButtons(raid.id, raid.status, lang, { ...signupExtrasOf(settings), lead: raid.open }), allowedMentions: { parse: [] } },
      signupLayout({
        ...input,
        signups: [...input.signups, ...declined.map((signup) => ({ memberId: signup.memberId, displayName: label(signup), role: signup.role, status: "CANCELLED" }))],
        guild: { name: discordGuild.name, iconUrl: discordGuild.iconURL({ size: 128 }) },
        eventUrl: event?.discordId && /^\d{15,22}$/.test(event.discordId) ? `https://discord.com/events/${discordGuild.id}/${event.discordId}` : null
      }, signupButtons(raid.id, raid.status, lang, { ...signupExtrasOf(settings), lead: raid.open })), { privateRaid, recruiting: !!raid.coreId && !privateRaid });
    if (posted === "public-post-deleted") {
      // The recruiting post was deleted by hand: that ends the recruiting, and the next pass leaves only the core's own post.
      await stopRecruiting(prisma, { guildId, raidId, by: "discord-post-deleted" });
      await enqueueDiscordJob(prisma, guildId, `raid:${raidId}`, "RAID_POST", { raidId });
    }
    failedSignupSyncs.get(guildId)?.delete(raidId);
    // The temporary raid role follows the same sign-ups; a failure never blocks the post.
    await syncRaidTempRole(discordGuild, prisma, raidId).catch((error: unknown) => console.warn("Temporary raid role failed", error));
    // A shared raid's copies in the alliance's other guilds follow the same post; a failure never blocks it.
    if (raid.allianceId || await prisma.raidAlliancePost.count({ where: { raidId } })) await syncAllianceMirrors(discordGuild.client, raidId).catch((error: unknown) => console.warn("Alliance raid posts failed", error));
  } catch (error) {
    if (!failedSignupSyncs.has(guildId)) failedSignupSyncs.set(guildId, new Set());
    failedSignupSyncs.get(guildId)!.add(raidId);
    console.error("Failed to sync raid signup embed", error);
    throw error;
  }
  });
}

// DMs players moved off the waitlist. Best effort: closed DMs are ignored,
// and the updated signup embed shows the change anyway.
export async function tellPromoted(
  interaction: { client: Pick<ChatInputCommandInteraction["client"], "users"> },
  promoted: Array<{ raidId: string; role: RaidRole; member: { discordUserId: string } }>
): Promise<void> {
  for (const signup of promoted) {
    const raid = await prisma.raid.findUnique({
      where: { id: signup.raidId },
      select: { guildId: true, title: true, scheduledAt: true, isTest: true, guild: { select: { settings: { select: { language: true } } } } }
    });
    const lang = asLang(raid?.guild.settings?.language);
    await interaction.client.users.send(signup.member.discordUserId, t(lang, "dm.promoted", {
      role: t(lang, `role.${signup.role}` as const),
      raid: raid?.title ?? "raid",
      when: raid ? `<t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:F>` : ""
    })).catch(() => undefined);
    // Phone app 0.6.0: the same news as a push on the member's phones that have push and "raid spots" on.
    if (raid && !raid.isTest) await queueRaidSpotPush(prisma, { guildId: raid.guildId, discordUserId: signup.member.discordUserId, raidId: signup.raidId, role: signup.role, title: raid.title, scheduledAt: raid.scheduledAt })
      .catch(() => undefined);
  }
}

// Tells a player a core member took their slot (they're first on the waitlist).
export async function tellBumped(
  client: Pick<ChatInputCommandInteraction["client"], "users">,
  bumped: { raidId: string; role: RaidRole; member: { discordUserId: string } } | null
): Promise<void> {
  if (!bumped) return;
  const raid = await prisma.raid.findUnique({
    where: { id: bumped.raidId },
    select: { title: true, guild: { select: { settings: { select: { language: true } } } } }
  });
  const lang = asLang(raid?.guild.settings?.language);
  await client.users.send(bumped.member.discordUserId, t(lang, "dm.bumped", {
    role: t(lang, `role.${bumped.role}` as const), raid: raid?.title ?? "raid"
  })).catch(() => undefined);
}

// When an officer doesn't pass core:, guess it instead of leaving the raid core-less (which
// means no one gets signup priority and /guilded drop can't tell which loot system to use).
// Weekly repeats already carry their core forward (raid.ts service); this covers the first
// time a title is used. Two signals, in order, both unambiguous enough to trust without asking:
// the same title was linked to a core before, or there is only one core to begin with.
async function inferCoreId(guildId: string, title: string): Promise<string | null> {
  const previous = await prisma.raid.findFirst({
    where: { guildId, title: { equals: title.trim(), mode: "insensitive" }, coreId: { not: null }, isTest: false },
    orderBy: { scheduledAt: "desc" },
    select: { coreId: true }
  });
  if (previous?.coreId) return previous.coreId;
  const cores = await prisma.raidCore.findMany({ where: { guildId }, select: { id: true }, take: 2 });
  return cores.length === 1 ? (cores[0]?.id ?? null) : null;
}

/** The reply that names next week's raid and how to end the series. */
export function nextWeeklyText(lang: Lang, next: { title: string } & PlannedTimes): string {
  const when = `<t:${Math.floor(next.scheduledAt.getTime() / 1000)}:F>${discordEnd(next.plannedEndAt, lang)}`;
  return lang === "fr"
    ? `Raid hebdomadaire : le prochain **${next.title}** est prévu le ${when}. Pour sauter une semaine : /lead cancel. Pour arrêter la répétition : /lead edit avec weekly:False.`
    : `Weekly raid: the next **${next.title}** is set for ${when}. Skip a week with /lead cancel; end the repeat with /lead edit weekly:False.`;
}

export async function executeRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const context = await requireGuildContext(interaction);
  if (!context) return;
  const subcommand = interaction.options.getSubcommand();
  const lang = asLang((await guildService.getSettings(context.guildId))?.language);
  const say = (en: string, fr: string) => lang === "fr" ? fr : en;
  const management = ["create", "edit", "cancel", "start", "end", "attendance", "attendance-voice", "boss", "note", "award-ep", "fill", "missing"].includes(subcommand);
  if (management) await requireRaidManager(interaction, context.guildId, subcommand);
  // These post or edit the signup message (and a core's mirror) before answering, which can take
  // longer than Discord's 3 seconds.
  if (["create", "edit", "cancel", "start", "end", "attendance-voice"].includes(subcommand)) await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (subcommand === "open") {
    await executeOpenRaid(interaction, context);
    return;
  }
  if (subcommand === "create") {
    const description = interaction.options.getString("description");
    // The "All bosses" suggestion (or "all" / "tous") lists the raid's bosses, from the preset or the title (services/group-form.ts).
    const bosses = expandBossList(interaction.options.getString("bosses"), interaction.options.getString("preset"), interaction.options.getString("title"));
    const tanks = interaction.options.getInteger("tanks");
    const healers = interaction.options.getInteger("healers");
    const dps = interaction.options.getInteger("dps");
    const melee = interaction.options.getInteger("melee");
    const ranged = interaction.options.getInteger("ranged");
    const title = interaction.options.getString("title", true);
    const coreName = interaction.options.getString("core");
    const preset = interaction.options.getString("preset");
    const closeHours = interaction.options.getInteger("close_hours");
    let core =coreName ? await createRaidCoreService(prisma).byIdOrName(context.guildId, coreName) : null;
    let coreGuessed = false;
    if (!core) {
      const inferredId = await inferCoreId(context.guildId, title);
      if (inferredId) {
        core = await createRaidCoreService(prisma).byIdOrName(context.guildId, inferredId);
        coreGuessed = true;
      }
    }
    const planned = await askRaidTime(interaction, context.guildId, interaction.options.getString("time", true), lang);
    if (!planned) return;
    const raid = await raidService.create({
      ...(core ? { coreId: core.id } : {}),
      guildId: context.guildId,
      title,
      ...(preset ? { preset } : {}),
      scheduledAt: planned.start,
      plannedEndAt: planned.end,
      createdBy: interaction.user.id,
      ...(interaction.options.getBoolean("weekly") ? { repeatWeekly: true } : {}),
      ...(closeHours === null ? {} : { signupsCloseHours: closeHours }),
      ...(description === null ? {} : { description }),
      ...(bosses === null ? {} : { bosses: bosses.split(",") }),
      ...(tanks === null ? {} : { tankLimit: tanks }),
      ...(healers === null ? {} : { healerLimit: healers }),
      ...(dps === null ? {} : { dpsLimit: dps }),
      ...(melee === null ? {} : { meleeLimit: melee }),
      ...(ranged === null ? {} : { rangedLimit: ranged })
    });
    if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raid.id);
    // Discord shows <t:...> in each reader's own timezone, so this doubles as a check.
    const when = discordWhen(whenOf(raid), lang);
    const coreNote = core
      ? say(` for the **${core.name}** core (its ${core.members.length} members get signup priority)${coreGuessed ? " — guessed from your other raids/cores, pass core: to change it" : ""}`,
        ` pour le core **${core.name}** (ses ${core.members.length} membres ont la priorité)${coreGuessed ? " — deviné d'après tes autres raids et cores; ajoute core: pour le changer" : ""}`)
      : "";
    const createSettings = await guildService.getSettings(context.guildId);
    const zone = createSettings?.timezone ?? "America/Toronto";
    await interaction.editReply({ components: [], content: say(`Created raid **${raid.title}** for ${when}${coreNote}.`, `Raid **${raid.title}** créé pour ${when}${coreNote}.`)
      + (core ? "" : `\n${await openRaidPostNote(interaction.guild, raid.id, createSettings?.raidSignupChannelId, lang)}`)
      + say(`\nWrong time? \`/lead edit\` changes this raid. Times you type follow **${zone}**; \`/config timezone\` changes that.`,
        `\nMauvaise heure ? \`/lead edit\` change ce raid. Les heures tapées suivent **${zone}**; \`/config timezone\` change ça.`)
      + (core ? `\n${await privateRaidNote(prisma, context.guildId, core.id, lang)}` : "") });
    return;
  }

  if (subcommand === "progress") {
    const progress = await bossProgress(prisma, context.guildId);
    const day = (date: Date) => `<t:${Math.floor(date.getTime() / 1000)}:d>`;
    const lines = progress.map((boss) => say(
      `**${boss.boss}** - first kill ${day(boss.firstKill)} (${boss.firstKillRaid}), ${boss.kills} kill${boss.kills === 1 ? "" : "s"}, latest ${day(boss.lastKill)}`,
      `**${boss.boss}** - première victoire ${day(boss.firstKill)} (${boss.firstKillRaid}), ${boss.kills} victoire${boss.kills === 1 ? "" : "s"}, dernière ${day(boss.lastKill)}`));
    let text = "";
    for (const line of lines) {
      if (text.length + line.length > 3700) break;
      text += `${line}\n`;
    }
    const board = siteUrl(lang === "fr" ? "/leaderboards/raids/?lang=fr" : "/leaderboards/raids/");
    const empty = say("No boss kills recorded yet. The addon records them in raids; leaders can also mark them with /lead boss.",
      "Aucun boss vaincu pour l'instant. L'addon les enregistre en raid; les chefs peuvent aussi les noter avec /lead boss.");
    await interaction.reply({ embeds: [new EmbedBuilder().setTitle(`${BRAND.emoji} ${BRAND.name} progression`)
      .setDescription(`${text || `${empty}\n`}[${say("Raid progress board", "Tableau de progression des raids")}](${board})`)
      .setFooter({ text: say(`${progress.length} boss(es) killed`, `${progress.length} boss vaincu(s)`) })] });
    return;
  }

  if (subcommand === "season") {
    await executeRaidSeason(interaction, context.guildId);
    return;
  }
  if (subcommand === "history") {
    await executeRaidHistory(interaction, context.guildId);
    return;
  }

  const raidId = interaction.options.getString("raid", true);
  if (subcommand === "fill") {
    await postFillCall(interaction, context.guildId, raidId);
    return;
  }
  if (subcommand === "missing") {
    const list = await notSignedYet(prisma, raidId, context.guildId);
    await interaction.reply({ content: notSignedText(lang, list), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return;
  }
  if (subcommand === "cancel-signup") {
    const { promoted } = await raidService.cancelSignup(raidId, context.guildId, context.memberId);
    if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raidId);
    await tellPromoted(interaction, promoted);
    await interaction.reply({ content: say("Your raid signup was cancelled.", "Votre inscription au raid est annulée."), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "report") {
    const report = await buildRaidReport(prisma, context.guildId, raidId);
    const raid = await prisma.raid.findFirst({ where: { id: raidId, guildId: context.guildId }, select: { coreId: true, status: true } });
    const leader = await isRaidManager(interaction, context.guildId, subcommand);
    // Posting for everyone: a raid leader, once the raid has ended. Anyone else sees a private copy.
    const publish = leader && raid?.status === "COMPLETED";
    if (publish && raid.coreId) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const posted = await postRaidReport(interaction.guild, context.guildId, raidId);
      await interaction.editReply({ content: posted ? say("Posted in this core's raid reports channel.", "Publié dans le salon des rapports de ce core.") : say("No report channel is configured for this core.", "Aucun salon de rapports n'est réglé pour ce core.") });
    } else {
      await interaction.deferReply(publish ? {} : { flags: MessageFlags.Ephemeral });
      const png = await scoreCardPng(raidEndCard(report, lang, await loadCardTimeZone(prisma, context.guildId))).catch(() => null);
      const embed = raidReportEmbed(report, lang);
      const note = leader && !publish ? say("Only you can see this. End the raid with `/lead end` to post it.", "Vous seul voyez ceci. Terminez le raid avec `/lead end` pour le publier.") : null;
      await interaction.editReply({ ...(note ? { content: note } : {}), embeds: [embed], ...(png ? { files: [new AttachmentBuilder(png, { name: "raid.png" })] } : {}), allowedMentions: { parse: [] } });
    }
    return;
  }
  if (subcommand === "award-ep") {
    await showEpProposal(interaction, context.guildId, raidId, say("Proposed EP (nothing is recorded until you approve):", "EP proposés (rien n'est enregistré avant votre approbation) :"));
    return;
  }
  if (subcommand === "note") {
    const note = await raidService.addNote(raidId, context.guildId, interaction.options.getString("text", true), interaction.user.id,
      interaction.options.getString("boss") ?? undefined);
    await interaction.reply({ content: say(`Note added${note.bossName ? ` for **${note.bossName}**` : ""}. It shows in \`/raid status\`.`,
      `Note ajoutée${note.bossName ? ` pour **${note.bossName}**` : ""}. Elle apparaît dans \`/raid status\`.`), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "status") {
    const raid = await raidService.getStatus(raidId, context.guildId);
    const bosses = raid.bosses.length ? raid.bosses.map((boss) => `${boss.status === "KILLED" ? "✅" : "⬜"} ${boss.name}`).join("\n") : say("No bosses recorded.", "Aucun boss inscrit.");
    // Notes are officer-written; only raid leaders see them.
    const canSeeNotes = await isRaidManager(interaction, context.guildId, subcommand);
    const notes = canSeeNotes && raid.notes.length
      ? `\n\n**Notes**\n${raid.notes.map((note) => `• ${note.bossName ? `[${note.bossName}] ` : ""}${note.body}`).join("\n")}`
      : "";
    const statusWord = say(raid.status, ({ PLANNED: "PRÉVU", ACTIVE: "EN COURS", COMPLETED: "TERMINÉ", CANCELLED: "ANNULÉ" } as const)[raid.status]);
    const weekly = raid.repeatWeekly ? say("\nRepeats weekly", "\nRevient chaque semaine") : "";
    const text = `**${raid.title}** — ${statusWord}\n${say("Start", "Début")}: <t:${Math.floor(raid.scheduledAt.getTime() / 1000)}:F>${discordEnd(raid.plannedEndAt, lang)}${weekly}\n${say("Signups", "Inscriptions")}: ${raid._count.signups}\n${say("Attendance records", "Présences notées")}: ${raid._count.attendance}\n${bosses}${notes}`;
    await interaction.reply({ content: text.length > 1950 ? `${text.slice(0, 1940)}…` : text, flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "roster") {
    const roster = await raidService.roster(raidId, context.guildId);
    // DPS players show melee or ranged when their spec (or the one picked for this raid) is known.
    const kinds = new Map((await raidService.signups(raidId, context.guildId)).map((signup) => [signup.id, signup.role === "DPS" ? signupDpsKind(signup) : null]));
    const kindLabel = { MELEE: say("melee", "mêlée"), RANGED: say("ranged", "à distance") };
    await interaction.reply({ content: roster.length ? roster.map((signup) => {
      const kind = kinds.get(signup.id);
      return `• ${signup.characterName ? cleanCharacterName(signup.characterName) : signup.member.displayName} (<@${signup.member.discordUserId}>) — ${t(lang, `role.${signup.role}` as const)}${kind ? ` (${kindLabel[kind]})` : ""}${signup.late ? say(" ⏰ late", " ⏰ en retard") : ""}`;
    }).join("\n") : say("No members are signed up.", "Personne n'est inscrit."), flags: MessageFlags.Ephemeral });
    return;
  }
  if (subcommand === "edit") {
    const title = interaction.options.getString("title");
    const time = interaction.options.getString("time");
    const description = interaction.options.getString("description");
    const tanks = interaction.options.getInteger("tanks");
    const healers = interaction.options.getInteger("healers");
    const dps = interaction.options.getInteger("dps");
    const melee = interaction.options.getInteger("melee");
    const ranged = interaction.options.getInteger("ranged");
    const closeHours = interaction.options.getInteger("close_hours");
    const weekly = interaction.options.getBoolean("weekly");
    const before = time === null ? null : await prisma.raid.findFirst({ where: { id: raidId, guildId: context.guildId }, select: { scheduledAt: true } });
    const planned = time === null ? null : await askRaidTime(interaction, context.guildId, time, lang, before?.scheduledAt);
    if (time !== null && !planned) return;
    const raid = await raidService.edit(raidId, context.guildId, {
      ...(weekly === null ? {} : { repeatWeekly: weekly }),
      ...(closeHours === null ? {} : { signupsCloseHours: closeHours }),
      ...(title === null ? {} : { title }),
      // No end typed: the raid keeps its length.
      ...(planned ? { scheduledAt: planned.start, ...(planned.end ? { plannedEndAt: planned.end } : {}) } : {}),
      ...(description === null ? {} : { description }),
      ...(tanks === null ? {} : { tankLimit: tanks }),
      ...(healers === null ? {} : { healerLimit: healers }),
      ...(dps === null ? {} : { dpsLimit: dps }),
      ...(melee === null ? {} : { meleeLimit: melee }),
      ...(ranged === null ? {} : { rangedLimit: ranged })
    });
    if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raidId);
    await tellPromoted(interaction, raid.promoted);
    const when = planned ? ` ${discordWhen(whenOf(raid), lang)}.` : "";
    await interaction.editReply({
      components: [],
      content: lang === "fr"
        ? `Raid **${raid.title}** mis à jour.${when}${raid.promoted.length ? ` ${raid.promoted.length} joueur(s) ont quitté la liste d’attente.` : ""}`
        : `Updated raid **${raid.title}**.${when}${raid.promoted.length ? ` Moved ${raid.promoted.length} player(s) off the waitlist.` : ""}`
    });
    return;
  }
  if (subcommand === "cancel") {
    const stopRepeating = interaction.options.getBoolean("stop_weekly") ?? false;
    const raid = await raidService.cancel(raidId, context.guildId, { stopRepeating });
    if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raidId);
    // Cancelling a weekly raid skips that week: the next one is posted right away.
    const next = await raidService.createNextRepeat(raidId, context.guildId);
    if (next && interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, next.id);
    await interaction.editReply({ content: say(`Cancelled raid **${raid.title}**.`, `Raid **${raid.title}** annulé.`)
      + (next ? ` ${nextWeeklyText(lang, next)}` : "") + (stopRepeating ? say(" The weekly repeat is off.", " La répétition hebdomadaire est arrêtée.") : "") });
    return;
  }
  if (subcommand === "start" || subcommand === "end") {
    const raid = subcommand === "start"
      ? await raidService.start(raidId, context.guildId)
      : await raidService.end(raidId, context.guildId);
    if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, raidId);
    if (subcommand === "end") {
      // Community points for everyone who showed up (and the open raid leader's bonus); EP stays the officers' approval below.
      await raidCommunityPoints(prisma, raidId, interaction.user.id).catch((error: unknown) => console.warn("Raid community points failed", error));
      // Ending a raid shows the proposed EP with Approve / Cancel buttons.
      await showEpProposal(interaction, context.guildId, raidId, say(`Ended raid **${raid.title}**.`, `Raid **${raid.title}** terminé.`));
    } else {
      await interaction.editReply({ content: say(`Started raid **${raid.title}**.`, `Raid **${raid.title}** commencé.`) });
    }
    // The announcements channel is the whole guild's: a private core raid starts and ends without a word there.
    if (!isPrivateRaid(raid)) await notify(interaction.guild, subcommand === "start" ? notifications.raidStarted(raid.title) : notifications.raidEnded(raid.title));
    if (subcommand === "end") {
      const next = await raidService.createNextRepeat(raidId, context.guildId);
      if (next) {
        if (interaction.guild) await syncSignupEmbed(interaction.guild, context.guildId, next.id);
        await interaction.followUp({ content: nextWeeklyText(lang, next), flags: MessageFlags.Ephemeral }).catch(() => undefined);
      }
    }
    return;
  }
  if (subcommand === "boss") {
    const bossName = interaction.options.getString("name", true);
    const status = interaction.options.getString("status", true) as RaidBossStatus;
    // A boss not typed when the raid was created is added now.
    const found = await prisma.raidBoss.findFirst({ where: { raidId, name: { equals: bossName.trim(), mode: "insensitive" } } });
    const boss = found ?? await raidService.addBoss(raidId, context.guildId, bossName);
    const updated = await raidService.setBossStatus(raidId, context.guildId, boss.id, status);
    const word = updated.status === "KILLED" ? say("killed", "vaincu") : say("pending", "à faire");
    await interaction.reply({ content: say(`Marked **${updated.name}** as ${word}.`, `**${updated.name}** est noté ${word}.`)
      + (found ? "" : say(" (Added to this raid's bosses.)", " (Ajouté aux boss de ce raid.)")), flags: MessageFlags.Ephemeral });
    if (updated.status === "KILLED") {
      const raid = await prisma.raid.findUnique({ where: { id: raidId }, select: { title: true, coreId: true, recruitingAt: true } });
      // As for its start and end: a private core raid is never named in the guild's announcements.
      if (raid && !isPrivateRaid(raid)) await notify(interaction.guild, notifications.bossKilled(updated.name, raid.title));
    }
    return;
  }
  if (subcommand === "attendance-voice") {
    await recordVoiceAttendance(interaction, context.guildId, raidId);
    return;
  }
  const player = interaction.options.getUser("player", true);
  const target = await guildService.ensureMember(context.guildId, player.id, player.username);
  const attendance = await raidService.recordAttendance({
    raidId,
    guildId: context.guildId,
    memberId: target.id,
    status: interaction.options.getString("status", true) as RaidAttendanceStatus,
    recordedBy: interaction.user.id,
    ...(interaction.options.getString("notes") === null ? {} : { notes: interaction.options.getString("notes", true) })
  });
  await interaction.reply({ content: `Recorded **${attendance.status}** attendance for ${player.username}.`, flags: MessageFlags.Ephemeral });
  // An attendance fixed after the end corrects the raid's community points.
  await raidCommunityPoints(prisma, raidId, interaction.user.id).catch((error: unknown) => console.warn("Raid community points failed", error));
}

// /lead attendance-voice (see services/voice-attendance.ts for the rules).
async function recordVoiceAttendance(interaction: ChatInputCommandInteraction, guildId: string, raidId: string): Promise<void> {
  const raid = await raidService.getStatus(raidId, guildId);
  if (!raid) throw new Error("Raid not found in this guild.");
  if (raid.status !== "ACTIVE" && raid.status !== "COMPLETED") throw new Error("Start the raid first (/lead start): attendance is for an active or completed raid.");
  const picked = interaction.options.getChannel("channel");
  const channel = picked
    ? await interaction.guild?.channels.fetch(picked.id).catch(() => null)
    : (interaction.member as GuildMember | null)?.voice?.channel ?? null;
  if (!channel?.isVoiceBased()) throw new Error("Join the raid's voice channel, or pick it with channel:.");
  const inVoice = [...channel.members.values()].filter((member) => !member.user.bot)
    .map((member) => ({ discordUserId: member.id, displayName: member.displayName }));
  const known = await prisma.member.findMany({
    where: { guildId, discordUserId: { in: inVoice.map((person) => person.discordUserId) }, status: "ACTIVE", isTest: false },
    select: { id: true, discordUserId: true }
  });
  const recorded = new Set((await prisma.raidAttendance.findMany({ where: { raidId, memberId: { in: known.map((member) => member.id) } }, select: { memberId: true } })).map((row) => row.memberId));
  const signups = (await raidService.signups(raidId, guildId)).map((signup) => ({ discordUserId: signup.member.discordUserId, name: signup.characterName ?? signup.member.displayName, status: signup.status }));
  const plan = voiceAttendancePlan({ inVoice, known, recorded, signups });
  // The snapshot above only decides who to try; the insert itself skips anyone recorded meanwhile.
  const marked = await raidService.recordPresentIfMissing(raidId, guildId, plan.mark, interaction.user.id, `voice: ${channel.name}`.slice(0, 200));
  if (raid.status === "COMPLETED") await raidCommunityPoints(prisma, raidId, interaction.user.id).catch((error: unknown) => console.warn("Raid community points failed", error));
  await interaction.editReply({ content: voiceAttendanceSummary({ raid: raid.title, channel: channel.name, marked, kept: plan.kept.length + plan.mark.length - marked, strangers: plan.strangers, missing: plan.missing }), allowedMentions: { parse: [] } });
}

// /lead fill: a call for players in the guild's shared raid signup channel (everyone reads it), or in the core's own
// channel for a core raid nobody is recruiting for, with the free slots, the core members still missing and a link to the signup post. The core's
// bench (its replacements) is pinged; nobody else is.
async function postFillCall(interaction: ChatInputCommandInteraction, guildId: string, raidId: string): Promise<void> {
  const raid = await raidService.getStatus(raidId, guildId);
  const settings = await guildService.getSettings(guildId);
  const lang = asLang(settings?.language);
  if (raid.status !== "PLANNED") throw new Error(tx(lang, "Signups are closed for this raid."));
  const everyone = await raidService.signups(raidId, guildId);
  const core = raid.coreId
    ? await prisma.raidCore.findUnique({ where: { id: raid.coreId }, select: { name: true, signupChannelId: true, chatChannelId: true, members: { select: { memberId: true, bench: true, member: { select: { discordUserId: true } } } } } })
    : null;
  const answered = new Set(everyone.map((signup) => signup.memberId));
  const free = openSpots({ TANK: raid.tankLimit, HEALER: raid.healerLimit, DPS: raid.dpsLimit }, everyone);
  const freeKinds = openKindSpots({ MELEE: raid.meleeLimit, RANGED: raid.rangedLimit },
    everyone.map((signup) => ({ role: signup.role, status: signup.status, kind: signup.role === "DPS" ? signupDpsKind(signup) : null })));
  const missing = core?.members.filter((m) => !m.bench && !answered.has(m.memberId)).length ?? 0;
  const bench = core?.members.filter((m) => m.bench && !answered.has(m.memberId)).map((m) => m.member.discordUserId) ?? [];
  if (!free.length && !missing && raid.tankLimit !== null && raid.healerLimit !== null && raid.dpsLimit !== null) {
    throw new Error(tx(lang, "Every slot of this raid is taken: no call needed."));
  }
  const when = Math.floor(raid.scheduledAt.getTime() / 1000);
  const spots = free.length || freeKinds.length
    ? [...free.map((spot) => `${spot.open} ${t(lang, `role.${spot.role}` as const)}`),
      ...freeKinds.map((spot) => `${spot.open} ${t(lang, `role.${spot.kind}` as const)}`)].join(" · ")
    : t(lang, "fill.any");
  const link = raid.signupChannelId && raid.signupMessageId
    ? `https://discord.com/channels/${interaction.guildId}/${raid.signupChannelId}/${raid.signupMessageId}`
    : null;
  const extra = interaction.options.getString("message");
  const lines = [
    t(lang, "fill.title", { raid: raid.title, core: core ? ` (${core.name})` : "", time: `<t:${when}:F>`, relative: `<t:${when}:R>` }),
    t(lang, "fill.spots", { spots }),
    ...(missing ? [t(lang, isPrivateRaid(raid) ? "fill.missingCore" : "fill.missing", { count: missing })] : []),
    ...(extra ? [extra] : []),
    link ? t(lang, "fill.link", { link }) : t(lang, "fill.command"),
    ...(bench.length ? [`${t(lang, "fill.bench")} ${bench.map((id) => `<@${id}>`).join(" ")}`] : [])
  ];
  // The guild's shared signup channel (read by everyone); else where the command was used. A private core raid's call stays
  // in the core's own channel, and is refused when there is none.
  const home = isPrivateRaid(raid) ? corePrivateChannel(core, settings) : settings?.raidSignupChannelId ?? null;
  const target = home ? await interaction.guild?.channels.fetch(home).catch(() => null) : null;
  if (isPrivateRaid(raid) && !target?.isTextBased()) throw new Error(tx(lang, "This core has no private channel of its own, so the call was not posted. Create its channels with /core edit first."));
  const channel = target?.isTextBased() ? target : interaction.channel;
  if (!channel?.isSendable()) throw new Error("I can't post in the raid signup channel. Check my permissions there.");
  await channel.send({ content: lines.join("\n").slice(0, 1900), allowedMentions: { users: bench.slice(0, 40), parse: [] } });
  await interaction.reply({ content: `Posted the call for players in <#${channel.id}>${bench.length ? ` and pinged ${bench.length} bench player(s)` : ""}.`, flags: MessageFlags.Ephemeral });
}

// A warning added to a signup reply when the member is also down for another raid at about the
// same time (two cores with overlapping raid nights). Empty when there is none.
async function clashNote(raidId: string, guildId: string, memberId: string, lang: Lang): Promise<string> {
  const clashes = await raidService.clashingSignups(raidId, guildId, memberId).catch(() => []);
  return clashes.map((entry) => `\n${t(lang, "reply.clash", { raid: entry.raid.title, time: `<t:${Math.floor(entry.raid.scheduledAt.getTime() / 1000)}:f>` })}`).join("");
}

/**
 * "Thrall · Kevin" on the sign-up post; the member's name alone when it already names the character (a synced nickname such as
 * "Kev (Lebowski Holyroller)" showed as "Lebowski Holyroller · Kev (Lebowski Holyroller)", which read as two players, 7 Dec 2026).
 */
export function characterAndMember(character: string, member: string): string {
  return member.toLocaleLowerCase().includes(character.toLocaleLowerCase()) ? member : `${character} · ${member}`;
}

// Clicks on the signup post's buttons. Maybe keeps your current role (DPS if
// you had none); Can't come cancels, which can move a waitlisted player up.
export async function handleRaidSignupButton(interaction: ButtonInteraction): Promise<void> {
  const [raidId, action] = interaction.customId.slice(RAID_SIGNUP_PREFIX.length).split(":");
  if (!interaction.guild || !raidId || !action) return;
  if (action === "LEAD") { await handleLeadButton(interaction, raidId); return; }
  // Late and Can't come never open the character picker: acknowledge before any database work
  // (Late takes the raid lock). Role clicks acknowledge as soon as the settings say no picker is needed.
  if (action === "LATE" || action === "CANCEL" || action === "REMIND" || action === "CLASSROLE") await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const settings = await guildService.getSettings(guild.id);
  const lang = asLang(settings?.language);
  if (!settings?.characterSignups && !interaction.deferred) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let content: string;
  let components: ActionRowBuilder<StringSelectMenuBuilder>[] = [];
  if (action === "REMIND") {
    // A private reply only: the post itself does not change.
    content = settings?.raidRemindMe === false ? t(lang, "reply.buttonOff") : remindReplyText(lang, await toggleRaidDmReminder(prisma, raidId, guild.id, member.id));
    await interaction.editReply({ content, components });
    return;
  }
  if (action === "CLASSROLE") {
    if (settings?.raidClassRole === false) await interaction.editReply({ content: t(lang, "reply.buttonOff"), components });
    else await interaction.editReply(await classRolePanel(raidId, guild.id, member.id, lang));
    return;
  }
  if (action === "LATE") {
    const signup = await raidService.toggleLate(raidId, guild.id, member.id);
    content = !signup ? t(lang, "reply.lateNeedsSignup") : signup.late ? t(lang, "reply.late") : t(lang, "reply.notLate");
  } else if (action === "CANCEL") {
    const existing = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId: member.id } } });
    if (!existing) {
      content = t(lang, "reply.notSignedUp");
    } else if (existing.status === "CANCELLED") {
      // Pressing Can't come again on a Can't come answer (from here, the phone or the game) takes the answer away entirely,
      // as the phone's "Remove my reply" does (owner, 7 Dec 2026: "how to remove myself from not coming").
      await raidService.withdrawSignup(raidId, guild.id, member.id);
      content = t(lang, "reply.withdrawn");
    } else {
      const { promoted } = await raidService.cancelSignup(raidId, guild.id, member.id);
      await tellPromoted(interaction, promoted);
      content = t(lang, "reply.cancelled");
    }
  } else {
    const existing = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId: member.id } } });
    // Maybe keeps the current role; with none yet, the role remembered from earlier raids (Class & role).
    const role = (action === "MAYBE" ? existing?.role ?? await rememberedRaidRole(prisma, guild.id, member.id) ?? "DPS" : action) as RaidRole;
    // Past the deadline, say so before opening the character picker (the service checks again).
    const closesAt = (await prisma.raid.findFirst({ where: { id: raidId, guildId: guild.id }, select: { signupsCloseAt: true } }))?.signupsCloseAt;
    if (closesAt && closesAt.getTime() <= Date.now()) {
      if (interaction.deferred) await interaction.editReply({ content: closedText(lang, new SignupsClosedError(closesAt)) });
      else await interaction.reply({ content: closedText(lang, new SignupsClosedError(closesAt)), flags: MessageFlags.Ephemeral });
      return;
    }
    const picked = settings?.characterSignups ? await pickSignupCharacter(interaction, guild.id, member.id, undefined, true) : null;
    if (settings?.characterSignups && !picked) return;
    const character = picked === "none" ? null : picked;
    if (!interaction.replied && !interaction.deferred) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    ({ content, components } = await saveRaidAnswer(interaction, { raidId, guildId: guild.id, memberId: member.id, lang, role, maybe: action === "MAYBE", character, classOnly: picked === "none" }));
  }
  if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components });
  else await interaction.reply({ content, components, flags: MessageFlags.Ephemeral });
  await syncSignupEmbed(interaction.guild, guild.id, raidId);
}

// Saves a role or Maybe answer and words the private reply: a role button, or another character picked after the raid's level refused one.
async function saveRaidAnswer(interaction: ButtonInteraction | StringSelectMenuInteraction, answer: { raidId: string; guildId: string; memberId: string; lang: Lang; role: RaidRole; maybe: boolean;
  character: Pick<Character, "id" | "name" | "displayName" | "realm"> | null; classOnly: boolean }): Promise<{ content: string; components: ActionRowBuilder<StringSelectMenuBuilder>[] }> {
  const { raidId, guildId, memberId, lang, role, character } = answer;
  const signup = await raidService.signup(raidId, guildId, memberId, role, answer.maybe ? "MAYBE" : "AVAILABLE", character?.id, true, answer.classOnly).catch((error: unknown) => {
    if (error instanceof SignupsClosedError || error instanceof UnderLevelError) return error;
    throw error;
  });
  if (signup instanceof SignupsClosedError) return { content: closedText(lang, signup), components: [] };
  // Nothing was saved and an earlier answer stays: say why, and offer their own characters that can go (services/raid-level.ts).
  if (signup instanceof UnderLevelError) return levelReply(lang, raidId, role, signup.problem, false);
  await tellBumped(interaction.client, signup.bumped);
  await tellPromoted(interaction, signup.promoted);
  // A role button is a choice: it is remembered for the next raids (per character, or per member).
  if (!answer.maybe) await rememberRaidRole(prisma, guildId, memberId, role, signup.characterId).catch(() => undefined);
  const roleText = t(lang, `role.${role}` as const);
  const replies: Record<string, string> = {
    SIGNED_UP: t(lang, "reply.signedUp", { role: roleText }),
    MAYBE: t(lang, "reply.maybe", { role: roleText }),
    WAITLISTED: t(lang, "reply.waitlisted", { role: roleText })
  };
  let content = (character ? `**${displayCharacterName(character)} — ${character.realm}** : ` : "") + (replies[signup.status] ?? "Signup saved.") + await clashNote(raidId, guildId, memberId, lang);
  const menus = await signupMenus(raidId, guildId, memberId, lang);
  let components = menus.components;
  if (menus.unknownClass) content += `\n${t(lang, "reply.pickClass")}`;
  if (menus.mineText) content += `\n\n${menus.mineText}`;
  // A place they already had with a character under the raid's level (answered in game, or before this rule) is theirs to keep or change.
  if (!answer.maybe) {
    const title = (await prisma.raid.findFirst({ where: { id: raidId, guildId }, select: { title: true } }))?.title ?? "";
    const problem = await signupLevelProblem(prisma, guildId, memberId, signup.characterId, title, currentEdition()).catch(() => null);
    if (problem) {
      const asked = levelReply(lang, raidId, role, problem, true);
      content += `\n\n${asked.content}`;
      components = [...components, ...asked.components];
    }
  }
  return { content, components };
}

// "El Corsair is level 48, and Hyjal Summit needs level 60": with a menu of the player's own characters that can go, if any.
export const RAID_LEVEL_PREFIX = "raidlevel:"; // + raid id : role
function levelReply(lang: Lang, raidId: string, role: RaidRole, problem: LevelProblem, kept: boolean) {
  const about = { name: displayCharacterName({ name: problem.name, displayName: null }), level: problem.level, raid: problem.raid, min: problem.min };
  const lines = [t(lang, kept ? "level.kept" : "level.refused", about), t(lang, problem.fitting.length ? "level.pickOther" : "level.noOther", about), ...(kept ? [] : [t(lang, "level.maybe", about)])];
  return { content: lines.join("\n"), components: problem.fitting.length ? [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`${RAID_LEVEL_PREFIX}${raidId}:${role}`).setPlaceholder(t(lang, "level.prompt"))
    .addOptions(problem.fitting.map(character => ({ label: character.name.slice(0, 100), value: character.id, description: `${lang === "fr" ? CLASS_NAMES_FR[character.className] ?? character.className : character.className} ${character.level}`.slice(0, 100) }))))] : [] };
}

export async function handleRaidLevelSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const [raidId, role] = interaction.customId.slice(RAID_LEVEL_PREFIX.length).split(":");
  const characterId = interaction.values[0];
  if (!interaction.guild || !raidId || !characterId || !role || !["TANK", "HEALER", "DPS"].includes(role)) return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  const character = await prisma.character.findFirst({ where: { id: characterId, memberId: member.id, member: { guildId: guild.id } } });
  if (!character) { await interaction.editReply({ content: t(lang, "ask.gone"), components: [] }); return; }
  await interaction.editReply(await saveRaidAnswer(interaction, { raidId, guildId: guild.id, memberId: member.id, lang, role: role as RaidRole, maybe: false, character, classOnly: false }));
  await syncSignupEmbed(interaction.guild, guild.id, raidId);
}

// The spec menu under a signup reply. A move into a full melee or ranged group is refused.
export async function handleRaidSpecSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const raidId = interaction.customId.slice(RAID_SPEC_PREFIX.length);
  if (!interaction.guild || !raidId) return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  const value = interaction.values[0];
  let content: string;
  try {
    const saved = await raidService.setSignupSpec(raidId, guild.id, member.id, value && value !== "current" ? value : null);
    await tellPromoted(interaction, saved.promoted);
    content = saved.chosen
      ? t(lang, "reply.specSaved", { spec: specDisplayName(saved.chosen, lang, false, currentEdition()), kind: saved.role === "DPS" && saved.kind ? t(lang, `role.${saved.kind}` as const) : t(lang, `role.${saved.role}` as const) })
      : t(lang, "reply.specCleared");
  } catch (error) {
    if (!(error instanceof DpsKindFullError)) throw error;
    content = t(lang, "reply.kindFull", { kind: t(lang, `role.${error.kind}` as const) });
  }
  await interaction.editReply({ content, components: (await signupMenus(raidId, guild.id, member.id, lang, interaction)).components });
  await syncSignupEmbed(interaction.guild, guild.id, raidId);
}

// "Is one of these characters you?" (services/raid-mine.ts): the player's own word links the character that answered in game, so
// this raid and later ones show them once. Their sign-up itself (role, character, place in line) is not touched.
export async function handleRaidMineSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const raidId = interaction.customId.slice(RAID_MINE_PREFIX.length);
  const value = interaction.values[0];
  if (!interaction.guild || !raidId || !value) return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  const answer = await answerMine(prisma, guild.id, raidId, member.id, value, interaction.component.options.map(option => option.value));
  const content = answer.kind === "linked" ? t(lang, "mine.linked", { name: displayCharacterName(answer.character) })
    : answer.kind === "none" ? t(lang, "mine.noted") : answer.kind === "refused" ? answer.reason : t(lang, "ask.gone");
  const { components } = await signupMenus(raidId, guild.id, member.id, lang, interaction);
  await interaction.editReply({ content, components: [...components, ...(answer.kind === "linked" ? [notMineRow(lang, [answer.character])] : [])], allowedMentions: { parse: [] } });
  // One quiet line for the officers, as an unlink has, so a name picked by mistake (or on purpose) is seen and can be put right.
  if (answer.kind === "linked") await postToLogChannel(interaction.guild, t(lang, "mine.officerLog", { user: `<@${interaction.user.id}>`, name: displayCharacterName(answer.character) }));
  if (answer.kind === "linked") for (const id of answer.raidIds) await syncSignupEmbed(interaction.guild, guild.id, id);
}

// The class menu under a signup reply (members with no saved character).
export async function handleRaidClassSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const raidId = interaction.customId.slice(RAID_CLASS_PREFIX.length);
  const value = interaction.values[0];
  if (!interaction.guild || !raidId || !value) return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  let content: string;
  // A character saved since the menu was shown decides the class by itself.
  if (await prisma.character.count({ where: { memberId: member.id, member: { guildId: guild.id } } })) {
    content = t(lang, "reply.hasCharacter");
  } else {
    const saved = await raidService.setSignupClass(raidId, guild.id, member.id, value);
    await tellPromoted(interaction, saved.promoted);
    const className = lang === "fr" ? CLASS_NAMES_FR[value] ?? value : value;
    content = t(lang, "reply.classSaved", { className }) + (saved.waitlisted && saved.kind ? `\n${t(lang, "reply.classWaitlisted", { kind: t(lang, `role.${saved.kind}` as const) })}` : "");
  }
  await interaction.editReply({ content, components: (await signupMenus(raidId, guild.id, member.id, lang, interaction)).components });
  await syncSignupEmbed(interaction.guild, guild.id, raidId);
}

// "Class & role" on the signup post: a private panel with the class menu (members with no saved character) and the
// raid role menu. The role is remembered for the next raids and, when the member is down for this raid, moves their
// signup to that role (with the same caps, waitlist and core priority as the role buttons).
export const RAID_PREF_PREFIX = "raidpref:";
async function classRolePanel(raidId: string, guildId: string, memberId: string, lang: Lang): Promise<{ content: string; components: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] }> {
  const signup = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId } },
    select: { status: true, role: true, characterId: true, character: { select: { memberId: true, name: true, displayName: true, className: true } } } });
  const settings = await guildService.getSettings(guildId);
  const member = await prisma.member.findFirst({ where: { id: memberId, guildId }, select: { signupClass: true, raidTempRoleOff: true,
    characters: { orderBy: [{ isMain: "desc" }, { createdAt: "asc" }], take: 1, select: { name: true, displayName: true, className: true } } } });
  const own = signup?.character?.memberId === memberId ? signup.character : member?.characters[0] ?? null;
  const className = own?.className ?? member?.signupClass ?? null;
  const active = signup && signup.status !== "CANCELLED" ? signup.role : null;
  const current = active ?? await rememberedRaidRole(prisma, guildId, memberId, signup?.characterId);
  const classLabel = (value: string) => lang === "fr" ? CLASS_NAMES_FR[value] ?? value : value;
  const rows: ActionRowBuilder<StringSelectMenuBuilder>[] = [];
  const classes = own ? [] : editionClasses(await guildEdition(prisma, guildId));
  if (!own) rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`${RAID_PREF_PREFIX}${raidId}:class`).setPlaceholder(t(lang, "signup.classPrompt"))
    .addOptions(classes.map(value => ({ label: classLabel(value), value, default: className === value })))));
  rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`${RAID_PREF_PREFIX}${raidId}:role`).setPlaceholder(t(lang, "signup.rolePrompt"))
    .addOptions(rolesForClass(className).map(role => ({ label: t(lang, `role.${role}` as const), value: role, default: current === role })))));
  const buttons: ActionRowBuilder<ButtonBuilder>[] = settings?.raidTempRoles === false ? [] : [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
    .setCustomId(`${RAID_PREF_PREFIX}${raidId}:temprole`).setStyle(ButtonStyle.Secondary)
    .setLabel(t(lang, member?.raidTempRoleOff ? "button.tempRoleOff" : "button.tempRoleOn")))];
  const content = own
    ? t(lang, "reply.roleIntro", { character: displayCharacterName(own), className: classLabel(own.className) })
    : t(lang, "reply.classRoleIntro");
  const mine = await askMine(prisma, guildId, raidId, memberId, lang, "panel");
  return { content: mine.text ? `${content}\n\n${mine.text}` : content, components: [...rows, ...mine.rows, ...buttons] };
}

// The member's own switch for temporary raid roles, on the Class & role panel. Their current roles follow at once.
export async function handleRaidTempRoleButton(interaction: ButtonInteraction): Promise<void> {
  const [raidId, kind] = interaction.customId.slice(RAID_PREF_PREFIX.length).split(":");
  if (!interaction.guild || !raidId || kind !== "temprole") return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const lang = asLang((await guildService.getSettings(guild.id))?.language);
  const off = !(await prisma.member.findFirst({ where: { id: member.id, guildId: guild.id }, select: { raidTempRoleOff: true } }))?.raidTempRoleOff;
  await prisma.member.updateMany({ where: { id: member.id, guildId: guild.id }, data: { raidTempRoleOff: off } });
  const panel = await classRolePanel(raidId, guild.id, member.id, lang);
  await interaction.editReply({ content: t(lang, off ? "reply.tempRoleOff" : "reply.tempRoleOn"), components: panel.components });
  const raids = await prisma.raid.findMany({ where: { guildId: guild.id, status: { in: ["PLANNED", "ACTIVE"] }, signups: { some: { memberId: member.id, status: "SIGNED_UP" } } }, select: { id: true }, take: 20 });
  for (const raid of raids) await syncRaidTempRole(interaction.guild, prisma, raid.id);
}

export async function handleRaidPrefSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const [raidId, kind] = interaction.customId.slice(RAID_PREF_PREFIX.length).split(":");
  const value = interaction.values[0];
  if (!interaction.guild || !raidId || !value || (kind !== "class" && kind !== "role")) return;
  await interaction.deferUpdate();
  const guild = await guildService.ensureGuild(interaction.guild.id, interaction.guild.name);
  const member = await guildService.ensureMember(guild.id, interaction.user.id,
    (interaction.member as GuildMember | null)?.displayName ?? interaction.user.username);
  const settings = await guildService.getSettings(guild.id);
  const lang = asLang(settings?.language);
  if (settings?.raidClassRole === false) { await interaction.editReply({ content: t(lang, "reply.buttonOff"), components: [] }); return; }
  const signup = await prisma.raidSignup.findUnique({ where: { raidId_memberId: { raidId, memberId: member.id } }, select: { status: true, role: true, characterId: true } });
  const active = signup && signup.status !== "CANCELLED" ? signup : null;
  const lines: string[] = [];
  let changed = false;
  if (kind === "class") {
    if (!editionClass(value, await guildEdition(prisma, guild.id))) return;
    if (await prisma.character.count({ where: { memberId: member.id, member: { guildId: guild.id } } })) {
      lines.push(t(lang, "reply.hasCharacter"));
    } else {
      const className = lang === "fr" ? CLASS_NAMES_FR[value] ?? value : value;
      lines.push(t(lang, "reply.classOnlySaved", { className }));
      if (active) {
        const saved = await raidService.setSignupClass(raidId, guild.id, member.id, value).catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
        if (saved instanceof Error) await prisma.member.updateMany({ where: { id: member.id, guildId: guild.id }, data: { signupClass: value } });
        else {
          changed = true;
          await tellPromoted(interaction, saved.promoted);
          if (saved.waitlisted && saved.kind) lines.push(t(lang, "reply.classWaitlisted", { kind: t(lang, `role.${saved.kind}` as const) }));
        }
      } else await prisma.member.updateMany({ where: { id: member.id, guildId: guild.id }, data: { signupClass: value } });
    }
  } else {
    if (!(["TANK", "HEALER", "DPS"] as string[]).includes(value)) return;
    const role = value as RaidRole;
    await rememberRaidRole(prisma, guild.id, member.id, role, active?.characterId);
    lines.push(t(lang, "reply.roleSaved", { role: t(lang, `role.${role}` as const) }));
    if (active && active.role !== role) {
      const moved = await raidService.signup(raidId, guild.id, member.id, role, active.status === "MAYBE" ? "MAYBE" : "AVAILABLE", active.characterId ?? undefined, true, !active.characterId)
        .catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
      if (moved instanceof SignupsClosedError) lines.push(t(lang, "reply.roleClosed"));
      else if (moved instanceof Error) lines.push(moved.message);
      else {
        changed = true;
        await tellBumped(interaction.client, moved.bumped);
        await tellPromoted(interaction, moved.promoted);
        lines.push(moved.status === "WAITLISTED" ? t(lang, "reply.roleWaitlisted", { role: t(lang, `role.${role}` as const) }) : t(lang, "reply.roleMoved", { role: t(lang, `role.${role}` as const) }));
      }
    }
  }
  const panel = await classRolePanel(raidId, guild.id, member.id, lang);
  await interaction.editReply({ content: lines.join("\n"), components: panel.components });
  if (changed) await syncSignupEmbed(interaction.guild, guild.id, raidId);
}
