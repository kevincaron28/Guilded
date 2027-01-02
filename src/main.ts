import { readFileSync } from "node:fs";
import { PROCESS_STARTED_AT, replayPendingRunPosts } from "./services/pending-run-posts.js";
import { announceDungeonRuns } from "./services/import-followup.js";
import { applySharpLimits, discordCacheOptions } from "./memory-limits.js";
import { executeAutomation } from "./commands/automation.js";
import { runRecurringDeliveries } from "./services/recurring-discord.js";
import { dispatchGroupWatches } from "./services/group-watch-discord.js";
import { BG_PREFIX, executeBattleground, handleBattlegroundComponent } from "./commands/battleground.js";
import "./services/diagnostic-console.js";
import { withEdition } from "./services/edition-context.js";
import { guildWhere, interactionGuildScope, entityGuildScope, runInGuildScope, withGuildScope, forEachGuildScope } from "./services/guild-scope.js";
import { RETIRED_COMMANDS, retiredHandler } from "./commands/moved.js";
import { executeLeaderboard } from "./commands/leaderboard.js";
import type { Guild, Interaction } from "discord.js";
import { allowedBridgeApps, handleRawBridgePacket } from "./services/game-bridge-link.js";
import { hostedPilot, pilotGuildScope, replacePilotApprovals, replacePilotLite } from "./hosted-pilot.js";
import { runRaidNightChecks } from "./services/raid-night-check.js";
import { createPilotRequests, PILOT_REQUEST_PREFIX } from "./services/pilot-requests.js";
import { warnIdleLite, welcomeApprovedOwner } from "./services/pilot-welcome.js";
import { PILOT_DENIED, PILOT_LITE_DENIED } from "./services/pilot-policy.js";
import { commandSetFor } from "./commands/lite.js";
import { onServerClassesChanged, serverClasses, withClassChoices } from "./commands/edition-choices.js";
import { gateOutcome, serverWideCommand, skipsGuildScope } from "./services/interaction-gate.js";
import { ensureCoreDiscord } from "./services/raid-core.js";
import { fillGuildWeeklyRaids } from "./services/core-weekly-raids.js";
import { runRaidNudges } from "./services/raid-nudge.js";
import { runLeaderPrompts } from "./services/open-raid.js";
import { runOpenRaidVoice } from "./services/open-raid-voice.js";
import { recordOpenRaidVoice, runOpenRaidAttendance } from "./services/open-raid-attendance.js";
import { handleLeaderPanelButton, RAID_LEAD_PREFIX } from "./commands/raid-open.js";
import { createRaidService } from "./services/raid.js";
import { runAuctionAutoClose } from "./services/auction-close.js";
import { runTeamSchedules } from "./services/activity-core.js";
import { autocompleteTeam, executeTeam, handleTeamButton } from "./commands/team.js";
import { TEAM_BUTTON_PREFIX } from "./services/activity-core-discord.js";
import { buttonErrorText, guildService, INTERACTION_FAILED, interactionLang } from "./commands/context.js";
import { adoptCommunityHonors } from "./services/community-honors.js";
import { rememberRookieJoin } from "./services/monthly-rookie.js";
import { COMMUNITY_PREFIX, executeCommunity, handleCommunityButton, handleCommunityModal, runCommunityActivities } from "./commands/community.js";
import { handleCommunityHub } from "./commands/community-hub.js";
import { COMMUNITY_HUB_PREFIX } from "./services/community-panels.js";
import { pendingSignupRaidIds, syncSignupEmbed } from "./commands/raid.js";
import { runDiscordJobs } from "./services/discord-jobs.js";
import { queueGuildScheduledEvents } from "./services/scheduled-events.js";
import { dropGuildJobs, handleDeletedChannel } from "./services/channel-limbo.js";
import { commandRegistration } from "./services/command-registration.js";
import { interactionLabel, interactionReportOrigin, withReportContext, type InteractionReportInput, type ReportScope } from "./services/report-context.js";
import { queueCharacterDisplayRefresh } from "./services/character-display-refresh.js";
import { executeSystem } from "./commands/system.js";
import { executeConfig } from "./commands/settings.js";
import { updateProfessionDirectory } from "./services/profession-directory.js";
import {
  Client,
  Collection,
  DiscordAPIError,
  Events,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  type ChatInputCommandInteraction,
  MessageFlags,
} from "discord.js";
import { commands } from "./commands/index.js";
import { legacyView, resolveCommand } from "./commands/router.js";
import { executeProfile } from "./commands/profile.js";
import { isExpiredInteraction, replyWithCommandError } from "./commands/context.js";
import { ALLIANCE_ATTENDANCE_PREFIX, handleAllianceAttendanceSelect, handleAllianceSignupButton } from "./commands/raid-alliance.js";
import { ALLIANCE_SIGNUP_PREFIX } from "./services/raid-alliance-posts.js";
import { handleRaidSupplies, RAID_SUPPLY_PREFIX } from "./commands/raid-supplies.js";
import { handleRaidClassSelect, handleRaidLevelSelect, handleRaidMineSelect, handleRaidPrefSelect, handleRaidSignupButton, handleRaidSpecSelect, handleRaidTempRoleButton, RAID_CLASS_PREFIX, RAID_LEVEL_PREFIX, RAID_PREF_PREFIX, RAID_SIGNUP_PREFIX, RAID_SPEC_PREFIX } from "./commands/raid.js";
import { RAID_MINE_PREFIX } from "./services/raid-mine.js";
import { runRaidDmReminders } from "./services/raid-signup-extras.js";
import { handleOfficerButton, handleOfficerModal, handleOfficerSelect } from "./commands/officer-tools.js";
import { handleOfficerPanel, isCoreRecruitId, OFFICER_PANEL_PREFIX } from "./commands/officer-panel.js";
import { handleCoreRecruit } from "./commands/core-recruit.js";
import { handleCoreStrategy } from "./commands/core-strategies.js";
import { STRATEGY_PREFIX } from "./services/core-strategies.js";
import { handleTransferButton, handleTransferSelect, TRANSFER_PREFIX } from "./commands/character-transfer.js";
import { expireTransfers } from "./services/character-transfer.js";
import { OFFICER_PREFIX } from "./services/officer-buttons.js";
import { executeLoot } from "./commands/loot.js";
import { executeEpgp } from "./commands/epgp.js";
import { APPLY_PREFIX, executeApply, handleApplyButton, handleApplyModal } from "./commands/application.js";
import { executeTag } from "./commands/tag.js";
import { handleSelfRoleButton, SELF_ROLE_PREFIX, selfRoleLanguage } from "./commands/selfroles.js";
import { handleSelfMenu, SELF_MENU_PREFIX } from "./commands/selfrole-menu.js";
import { EP_AWARD_PREFIX, handleEpAwardButton } from "./commands/ep-award.js";
import { executeCore } from "./commands/core.js";
import { ACHIEVEMENT_SHARE_PREFIX, handleAchievementShare } from "./commands/achievements.js";
import { handleDungeonTimeline } from "./commands/dungeon-post.js";
import { DUNGEON_TIMELINE_PREFIX } from "./services/dungeon-announce.js";
import { syncAllRankRoles } from "./services/rank-roles.js";
import { syncAllNicknames } from "./services/nickname-sync.js";
import { eachGuild } from "./services/each-guild.js";
import { createMemberSync, handleMemberJoined, handleMemberUpdated } from "./services/member-sync.js";
import { onMemberChanged } from "./services/member-sync-events.js";
import { postAllWeeklyPromotions } from "./services/promotion.js";
import { refreshInviteGuides, sendRecruitReminders } from "./services/recruiting-kit.js";
import { handleLinkedButton, LINKED_PREFIX } from "./services/companion-link-dm.js";
import { handlePanelInteraction, PANEL_PREFIX } from "./services/character-panel.js";
import { handleLinkMoveButton, LINK_MOVE_PREFIX } from "./services/link-conflict-dm.js";
import { handleCharacterDm } from "./services/dm-character-link.js";
import { memberPlaysWow } from "./services/wow-role.js";
import { handleInviteDm, handleInviteRequestInteraction, INVITE_REQUEST_PREFIX, say as inviteRequestReply, submitInviteRequest } from "./services/invite-request.js";
import { postAllWeeklyGuildBanks } from "./services/guild-bank.js";
import { sweepBankDonations } from "./services/bank-donations.js";
import { postAllWeeklyMemberTrends } from "./services/member-trend.js";
import { runInviteChannelSweeps, scheduleInviteCleanups } from "./services/invite-cleanup.js";
import { DISMISS_PREFIX, handleInGuildButton, handleInviteDismissButton, LEFT_PREFIX, STOP_PREFIX, sweepInGuild } from "./services/invite-in-guild.js";
import { DROP_PREFIX, handleInviteConfirmButton, handleRequesterLeft, KEEP_PREFIX, sweepDepartedRequesters, sweepInviteExpiry } from "./services/invite-expiry.js";
import { backCheckAllInvites, CONFIRM_NAME_PREFIX, FIX_NAME_PREFIX, handleInviteDoneButton, handleInviteNameButton, handleInviteMessage, handleInviteReaction, handleWowRoleGiven, rescueMissedPosts } from "./services/invite-channel.js";
import { ROSTER_BUTTON_PREFIX, handleRosterButton } from "./commands/roster.js";
import { RANK_ROLES_BUTTON_PREFIX, handleRankRolesButton } from "./commands/rank-roles.js";
import { sweepAchievementAnnouncements } from "./services/achievement-announce.js";
import { sweepRaidAchievementCheers } from "./services/raid-cheers.js";
import { purgeOldPvpEvents } from "./services/world-pvp-events.js";
import { sweepServerAnniversaries } from "./services/server-anniversary.js";
import { handlePollButton, handleWeeklyQuestionButton, POLL_PREFIX, WEEKLY_QUESTION_PREFIX } from "./commands/poll.js";
import { CRAFT_PREFIX, handleCraftButton, handleCraftModal, handleCraftSelect } from "./commands/craft-board.js";
import { handleProfessionCategoryButton, handleProfessionDetails, handleProfessionPage } from "./commands/profession-details.js";
import { PROFESSION_DETAILS_PREFIX, PROFESSION_PAGE_PREFIX } from "./services/profession-details.js";
import { PROFESSION_CATEGORY_PREFIX } from "./services/profession-messages.js";
import {
  cleanupDungeonGroups, DUNGEON_GROUP_PREFIX, handleDungeonGroupButton, handleDungeonGuideButton, handleDungeonGuideModal, handleDungeonGuideSelect
} from "./commands/dungeon-group.js";
import { DUNGEON_GUIDE_PREFIX, FINDER_RAID_PREFIX } from "./services/dungeon-guide.js";
import { handleFinderRaidModal, handleFinderRaidSelect, releaseOpenRaids } from "./commands/finder-raid.js";
import { answerCandidate, answerMessage, FAQ_MODAL_PREFIX, handleFaqModal } from "./commands/faq.js";
import { GROUP_ALERT_OPEN_ID, GROUP_ALERT_PREFIX, handleGroupAlertComponent, openGroupAlerts } from "./commands/group-alerts.js";
import { runDailyRecaps, runWeeklyRecords, runWeeklyReports } from "./commands/stats.js";
import { runAutoDecay } from "./services/auto-decay.js";
import { executeBank, handleBankHoldButton, handleBankRequestButton } from "./commands/bank.js";
import { BANK_HOLD_PREFIX } from "./services/guild-bank-hold.js";
import { executeDeleteMyData } from "./commands/delete-my-data.js";
import { BANK_REQUEST_PREFIX } from "./services/guild-bank-member.js";
import { executeCraft } from "./commands/craft.js";
import { OFFER_PREFIX, handleOfferButton, sweepCraftOffers } from "./commands/craft-offers.js";
import { greetNewGuild, halfSetup, handleFinishSetup, isLiveSetupMessage, logSetupStatus } from "./commands/setup.js";
import { FINISH_SETUP_PREFIX, runSetupReminders } from "./services/setup-welcome.js";
import { scoreAbandonedDailyRuns } from "./services/daily-run.js";
import { startReleasePosts } from "./services/release-feed.js";
import { startLineMemory } from "./services/line-memory.js";
import { announceAvailableUpdate } from "./services/update-check.js";
import { executeUninstall } from "./commands/uninstall.js";
import { executeHelp } from "./commands/help.js";
import { handleAutocomplete } from "./commands/autocomplete.js";
import { prisma } from "./database.js";
import { runRaidReminders } from "./services/reminders.js";
import { runMobileAlerts } from "./services/mobile-alerts.js";
import { queueHelpCallPush } from "./services/mobile-notices.js";
import { onHelpCallStored } from "./services/guild-map.js";
import { queueExpiredPolls } from "./services/poll-expiry.js";
import { runCooldownPings } from "./services/recipes.js";
import { updateDungeonLeaderboard } from "./services/dungeon-leaderboard.js";
import { updateDuelBoard } from "./services/duel-board.js";
import { retireActivityBoard } from "./services/activity-retire.js";
import { updateRaceBoard } from "./services/race-board.js";
import { updateBgLadder } from "./services/bg-ladder.js";
import { scheduleWeeklyRecap } from "./services/world-pvp-extras.js";
import { refreshExistingBotGuides } from "./services/bot-messages.js";
import { refreshBgPanels } from "./services/battleground-setup.js";
import { BACKUP_DIR, runBackup } from "./services/backup.js";
import { asLang, tx } from "./i18n.js";
import { queueSeasonEndCards, queueSeasonStartCard } from "./services/season-cards.js";
import { loadClassBook } from "./services/ladder-classes.js";
import { freezeSeasonRules, loadOfficialWindows, officialWindowAt, rotateOfficialSeasons, startOfficialSeason, type OfficialRotation } from "./services/official-seasons.js";
import { refreshSeasonCalendar, setSeasonCalendar } from "./services/season-calendar.js";
import { announceBlockedRaidSeasons, rotateRaidSeasons } from "./services/raid-season.js";
import { postToLogChannel } from "./services/housekeeping.js";
import { remindSeason2 } from "./services/season2-reminder.js";
import { finalizeClosingSeasons } from "./services/dungeon-admin.js";
import { regradeRoleGrades } from "./services/role-grades.js";
import { executeOwnerProbes, OWNER_PROBES_COMMAND, ownerProbesCommand } from "./commands/owner-probes.js";
import { executeOwnerRaidKills, OWNER_RAID_KILLS_COMMAND, ownerRaidKillsCommand } from "./commands/raid-kills-admin.js";
import { executeOwnerBoards, OWNER_BOARDS_COMMAND, ownerBoardsCommand } from "./commands/public-boards-admin.js";
import { executeOwnerPreviews, handleItemPreviewButton, OWNER_PREVIEWS_COMMAND, ownerPreviewsCommand } from "./commands/owner-previews.js";
import { ITEM_PREVIEW_PREFIX } from "./services/item-preview-step0.js";
import { handlePreviewMessage } from "./services/item-preview.js";
import { professionCardFor } from "./services/profession-link-card-live.js";
import { PreviewGate } from "./services/item-preview-data.js";
import { itemData } from "./item-data.js";
import { withDeadline } from "./services/blizzard-items.js";
import { botOwnerId, executeOwnerSeason, OWNER_SEASON_COMMAND, ownerSeasonCommand } from "./commands/owner-season.js";
import { ANYWHERE_COMMAND, anywhereCommand, executeAnywhere } from "./commands/anywhere.js";
import { executeOwnerConsole, OWNER_CONSOLE_COMMAND, ownerConsoleCommand } from "./commands/owner-console.js";
import { OWNER_COMMAND_NAMES, withOwnerCommands } from "./services/owner-commands.js";
import { createOwnerConsole } from "./services/owner-console.js";
import { consoleTools } from "./services/owner-console-tools.js";
import { CONSOLE_PREFIX } from "./services/owner-console-model.js";
import { updateCommunityLeaderboard } from "./services/community-leaderboard.js";
import { cleanupPastRaidPosts } from "./services/raid-post-cleanup.js";
import { cleanupRaidAlerts } from "./services/raid-alert-cleanup.js";
import { sweepRaidSignups } from "./services/raid-signup-sweep.js";
import { cleanupDungeonPosts } from "./services/dungeon-post-cleanup.js";
import { cleanupHonorsChannels } from "./services/honors-cleanup.js";
import { cleanupRecapChannels } from "./services/recap-channel.js";
import { sweepRaidTempRoles } from "./services/raid-temp-role.js";
import { runWclDiscovery } from "./services/wcl-check.js";
import { config } from "./config.js";
import { armoryClientFromEnv } from "./services/blizzard-armory.js";
import { fillArmoryGuilds } from "./services/armory-character-guilds.js";
import { ARMORY_INTERVAL_MS, syncAllArmoryGuilds } from "./services/armory-sync.js";
import { syncOutsideArmory } from "./services/armory-outside.js";
import { backgroundRunning, drainBackground, resumeImportsLeftWaiting, standingsParts, startCompanionApi } from "./companion-api.js";
import { warmStandings } from "./services/standings-warmup.js";
import { markGuildChanged } from "./services/standings-feed.js";
import { invalidateDungeonBoard } from "./services/dungeon-board-cache.js";
import { countDailyLimitRuns } from "./services/daily-limit-runs.js";
import { shareRuns } from "./services/cross-guild-runs.js";
import { handleWebApplicationButton, WEB_APPLY_PREFIX } from "./services/recruitment-discord.js";
import { refreshPugBoard } from "./services/pug-board.js";
import { handlePugComponent } from "./commands/pug-requests.js";
import { PUG_PREFIX } from "./services/pug-discord.js";
import { sweepPugRequests } from "./services/pug-requests.js";
import { prismaWebStore } from "./services/web-store.js";
import { prismaSupporterStore } from "./services/supporters.js";
import { supporterCodeTools } from "./services/supporter-codes-live.js";
import { publishGuildRuns } from "./services/public-runs.js";
import { backfillPublicRunGuilds } from "./services/public-run-guild-backfill.js";
import { keepStampsOnDisk, standingsFeed } from "./services/standings-feed.js";
import { executePoe } from "./commands/poe.js";
import { POE_TRACKING_ENABLED } from "../companion/active-games.mjs";
import { executeParticipation } from "./commands/participation.js";
import { executePromotionStatus, handlePromotionButton } from "./commands/promotion.js";
import { PROMOTION_STATUS_BUTTON } from "./services/promotion-status.js";
import { createParticipationTracker } from "./services/participation-discord.js";
import { createActivityTracker, VOICE_TICK_MS } from "./services/activity-totals.js";
import { createVoiceTimeTracker } from "./services/voice-time.js";
import { handleGameReminderButton, GAME_REMINDER_PREFIX } from "./commands/game-reminders.js";
import { handleOnboardingInteraction, ONBOARD_PREFIX, runOnboardingNudges, runGameReminders, runLinkReminders } from "./services/onboarding.js";
import { handleMemberJoin, handleMemberRolesChange, handleMemberLeave, handleWelcomeRoleButton, WELCOME_ROLE_PREFIX } from "./services/housekeeping.js";
import { createErrorReportService, isMemberAnswer } from "./services/error-report.js";
import { startCompanionNotice } from "./services/companion-937-notice.js";
import { sendSyncHealthAlert } from "./services/sync-health-alert.js";
import { buildGuildedReference } from "./services/guilded-reference.js";
import { pruneGrowingTables, runRetention } from "./services/retention.js";
import { runStatSnapshots } from "./services/stat-snapshots.js";
import { discordTrialDelivery, remindEndedTrials } from "./services/trial-reminders.js";
import { warnDoNotInvite } from "./services/do-not-invite.js";
import { DNI_PREFIX, handleDniButton } from "./services/do-not-invite-flow.js";
import { handleStarReaction } from "./services/starboard.js";
import { logMessageDelete, logMessageEdit } from "./services/message-log.js";
import { sheetsClientFromEnv } from "./services/google-sheets.js";
import { SYNC_EVERY_MS, syncAllSheets } from "./services/sheet-sync.js";
import { dmRefused } from "./services/dm-refused.js";
import { checkGoldCandleAlerts, goldCandleData } from "./services/goldcandle-prices.js";
import { postGoldCandleRecaps } from "./services/goldcandle-recaps.js";
import { DASHBOARD_EVERY_MS, sendPlayCounts } from "./services/trash-pull-dashboard.js";
import { checkStreams, removeMemberStreams, PLATFORM_NAMES } from "./services/stream-alerts.js";
import { STREAM_PREFIX, handleStreamComponent, streamProviders } from "./commands/streams.js";
import { watchPrivateReplies } from "./services/private-reply-cleanup.js";

// GuildMembers is a privileged intent: it must also be enabled for this bot
// application under "Server Members Intent" in the Discord Developer Portal,
// or login will fail with "Used disallowed intents". The same goes for
// MessageContent ("Message Content Intent"), asked for only when
// MESSAGE_CONTENT_INTENT=true (5.0 answer channel, /mod faq).
// libvips cache and thread limits for the 1 GB VM (src/memory-limits.ts).
applySharpLimits();
const client = new Client({
  ...discordCacheOptions(),
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.DirectMessages,
    ...(config.MESSAGE_CONTENT_INTENT ? [GatewayIntentBits.MessageContent] : [])
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.User, Partials.Channel],
  // Never ping @everyone, @here or a role by default; a send that really means to ping a role passes roles: [id].
  allowedMentions: { parse: ["users"], repliedUser: false }
});
const participationTracker = createParticipationTracker(prisma, config.MESSAGE_CONTENT_INTENT);
// Numbers-only activity totals for the message, voice and reaction achievements (never message text).
const activityTotals = createActivityTracker(prisma);
// Raw voice time (solo counts, AFK does not) for the promotion rule.
const voiceTime = createVoiceTimeTracker(prisma);
const answerCommandList = buildGuildedReference(commands);
const errorReportService = createErrorReportService(prisma);
// Before the companion API answers: unchanged standings keep their stamp across restarts.
const standingsStamps = await keepStampsOnDisk(standingsFeed);
const companionApi = startCompanionApi(client);
// Background jobs run unattended (no interaction to reply to), so this is
// their only way to surface a failure beyond the console/journalctl.
const reportJobError = (source: string, origin: ReportScope = {}) => (error: unknown) => {
  console.warn(`${source} failed`, error);
  void errorReportService.report(client, error, { source, ...origin });
};
// Same idea for a button/select/modal handler, with the guild and user it happened to.
// An answer to the member's own mistake (see isMemberAnswer) is logged, not reported.
const reportInteractionError = (source: string, interaction: InteractionReportInput & { guildId: string | null; guild: { name: string } | null; user: { id: string } }, error: unknown): void => {
  if (isMemberAnswer(error)) { console.warn(`${source}: ${(error as Error).message}`); return; }
  // 10062: Discord dropped the interaction before the bot could answer (more than 3 s after the click, usually event
  // loop or gateway lag). Nothing can be sent back and it is not a code bug, so it is logged, not filed as a report.
  if (isExpiredInteraction(error)) { console.warn(`${source}: answered too late, Discord already dropped the interaction (10062)`); return; }
  console.error(`${source} failed`, error);
  void errorReportService.report(client, error, { source, guildId: interaction.guildId, guildName: interaction.guild?.name, userId: interaction.user.id, ...interactionReportOrigin(interaction), operation: `${source} ${interactionLabel(interaction)}`.trim() });
};

// Stops cleanly: no new companion requests, Discord and the database closed. systemd sends
// SIGTERM on every redeploy; without this an import could be cut off mid-request.
let stopping = false;
async function shutdown(code: number): Promise<void> {
  if (stopping) return;
  stopping = true;
  // Never hang on a stuck connection: systemd would wait, then kill it anyway.
  setTimeout(() => process.exit(code), 10_000).unref();
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
  // Waiting standings long polls (up to 12-15 s) answer now, so closing the server does not outlast the 10 s above.
  standingsFeed.endWaits();
  const closed = new Promise<void>((resolve) => companionApi.close(() => resolve()));
  companionApi.closeIdleConnections();
  await Promise.race([closed, pause(4_000)]);
  // Background follow-ups (Discord posts, an import's follow-up) finish while Discord and the database are still open.
  if (!await drainBackground(4_000)) console.warn(`Shutdown: ${backgroundRunning()} background task(s) still running, stopping anyway`);
  await standingsStamps.flush().catch(() => undefined);
  await client.destroy().catch(() => undefined);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(code);
}
process.on("SIGTERM", () => { void shutdown(0); });
process.on("SIGINT", () => { void shutdown(0); });

// After an uncaught exception the process is in an unknown state (the companion API may not
// even be listening). The cause is saved and reported first, then the process exits so systemd
// starts a clean one; staying up half-broken is worse than a ten-second restart.
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception, restarting", error);
  const reported = errorReportService.report(client, error, { source: "uncaughtException" });
  void Promise.race([reported, new Promise((resolve) => setTimeout(resolve, 5_000))]).finally(() => shutdown(1));
});
// A rejected promise nobody awaited is a bug in one handler, not a broken process: report it and carry on.
process.on("unhandledRejection", (error) => { void errorReportService.report(client, error, { source: "unhandledRejection" }); });
const handlers = new Collection<string, (interaction: ChatInputCommandInteraction) => Promise<void>>();
// Retired top-level commands (commands restructure, November 2026): a call Discord still routes says where they went.
for (const name of Object.keys(RETIRED_COMMANDS)) handlers.set(name, retiredHandler(name));
handlers.set("leaderboard", executeLeaderboard);
handlers.set("profile", executeProfile);
handlers.set("config", executeConfig);
handlers.set("loot", executeLoot);
handlers.set("epgp", executeEpgp);
handlers.set("apply", executeApply);
handlers.set("tag", executeTag);
handlers.set("core", executeCore);
handlers.set("team", executeTeam);
handlers.set("bg", executeBattleground);
handlers.set("automation", executeAutomation);
handlers.set("bank", executeBank);
handlers.set("craft", executeCraft);
handlers.set("help", executeHelp);
handlers.set("uninstall", executeUninstall);
handlers.set("system", executeSystem);
handlers.set("community", executeCommunity);
if (POE_TRACKING_ENABLED) handlers.set("poe", executePoe); // Forever-only focus: companion/active-games.mjs
handlers.set("participation", executeParticipation);
handlers.set("promotion", executePromotionStatus);

async function repairCoreRaids(guild: import("discord.js").Guild, provision = false): Promise<void> {
  const record = await guildService.ensureGuild(guild.id, guild.name);
  if (provision) {
    const cores = await prisma.raidCore.findMany({ where: { guildId: record.id } });
    for (const core of cores) await ensureCoreDiscord(guild, prisma, record.id, core.id);
  }
  await fillGuildWeeklyRaids(prisma, record.id, reportJobError("Core weekly raid schedule"));
  await runTeamSchedules(prisma, record.id, reportJobError("Weekly dungeon/PvP teams"));
  const raids = await prisma.raid.findMany({ where: { guildId: record.id, coreId: { not: null }, OR: [
    // Only upcoming raids need missing signup posts recreated.
    { status: "PLANNED", scheduledAt: { gt: new Date() }, ...(provision ? {} : { OR: [{ signupMessageId: null },
      // Recruiting: one post in the guild's channel and one in the core's. Private: the core's only, so a second copy has to go.
      { recruitingAt: { not: null }, mirrorSignupMessageId: null }, { recruitingAt: null, mirrorSignupMessageId: { not: null } }] }) },
    { id: { in: pendingSignupRaidIds(record.id) } }
  ] }, select: { id: true } });
  for (const raid of raids) await syncSignupEmbed(guild, record.id, raid.id);
}

client.once(Events.ClientReady, (readyClient) => {
  // A run that outlasts its interval (slow database, backup) must not stack a second copy on the small connection pool.
  const noOverlap = <T>(run: () => Promise<T>) => { let busy = false; return async (): Promise<T | undefined> => { if (busy) return undefined; busy = true; try { return await run(); } finally { busy = false; } }; };
  let refreshingPugs = false;
  const refreshPugs = async () => {
    if (refreshingPugs) return;
    refreshingPugs = true;
    try {
      for (const guild of readyClient.guilds.cache.values()) {
        await forEachGuildScope(prisma, guild.id, () => refreshPugBoard(guild, prisma, hostedPilot.allows)).catch(reportJobError("Open raid board"));
      }
    } finally { refreshingPugs = false; }
  };
  void refreshPugs();
  // (14 Dec 2026) Run cards a stopped bot still owed (pending-run-posts.ts), once the start-up has settled.
  setTimeout(() => void replayPendingRunPosts(prisma, {
    fetchGuild: (discordId) => readyClient.guilds.fetch(discordId).catch(() => null),
    post: (discordGuild, dungeons, guildId) => withGuildScope(prisma, guildId, () => announceDungeonRuns(discordGuild, dungeons, guildId)),
    log: (line) => console.info(line)
  }).catch(reportJobError("Pending run posts")), 15_000).unref?.();
  // (28 Dec 2026) Uploads a stopped bot had received but not applied yet (import-resume.ts), after the owed cards above.
  setTimeout(() => resumeImportsLeftWaiting(readyClient, PROCESS_STARTED_AT), 30_000).unref?.();
  setInterval(() => void ownerConsole.refresh().catch(reportJobError("Owner console board")), 5 * 60_000);
  setInterval(() => void refreshPugs(), 60_000);
  let mobileAlertsRunning = false;
  let mobileSchemaUnavailable = false;
  const mobileAlerts = async () => {
    if (mobileAlertsRunning || mobileSchemaUnavailable) return;
    mobileAlertsRunning = true;
    try { await runMobileAlerts(prisma, readyClient); }
    catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2021", "P2022"].includes(String(error.code))) {
        mobileSchemaUnavailable = true;
        console.warn("Mobile alerts paused: apply database migrations and restart the bot.");
      } else throw error;
    }
    finally { mobileAlertsRunning = false; }
  };
  void mobileAlerts().catch(reportJobError("Mobile raid alerts"));
  setInterval(() => void mobileAlerts().catch(reportJobError("Mobile raid alerts")), 60_000);
  // GoldCandle price alerts (/craft market, 7 December 2026): prices change hourly, so a check every 15 minutes is plenty.
  // A missing table (migration not applied yet) pauses the job instead of logging every 15 minutes.
  let goldCandlePaused = false;
  const goldCandleAlerts = async () => {
    if (goldCandlePaused) return;
    const send = async (userId: string, text: string) => {
      try { await (await readyClient.users.fetch(userId)).send(text); return true; }
      catch (error) { if (dmRefused(error)) return false; throw error; }
    };
    try { await checkGoldCandleAlerts(prisma, goldCandleData, send); }
    catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2021", "P2022"].includes(String(error.code))) {
        goldCandlePaused = true;
        console.warn("GoldCandle alerts paused: apply database migrations and restart the bot.");
      } else throw error;
    }
  };
  setInterval(() => void goldCandleAlerts().catch(reportJobError("GoldCandle price alerts")), 15 * 60_000);
  // GoldCandle recaps (optional /setup channel): each new daily, weekly and monthly recap once, checked every 20 minutes.
  let goldCandleRecapsPaused = false;
  const goldCandleRecaps = async () => {
    if (goldCandleRecapsPaused) return;
    try {
      await postGoldCandleRecaps(prisma, goldCandleData, async (channelId, embed) => {
        const channel = await readyClient.channels.fetch(channelId).catch((error: unknown) => (error && typeof error === "object" && "code" in error && [10003, 50001].includes(Number(error.code)) ? "gone" as const : null));
        if (channel === "gone") return "gone";
        if (!channel || !channel.isSendable()) return "failed";
        return channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).then(() => "sent" as const, () => "failed" as const);
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2021", "P2022"].includes(String(error.code))) {
        goldCandleRecapsPaused = true;
        console.warn("GoldCandle recaps paused: apply database migrations and restart the bot.");
      } else throw error;
    }
  };
  setInterval(() => void goldCandleRecaps().catch(reportJobError("GoldCandle recaps")), 20 * 60_000);
  // Go-live announcements (/setup > Streams, 7 December 2026): every saved stream checked every 2 minutes (YouTube every 5).
  // Platforms without keys are skipped; a missing table pauses the job like GoldCandle's.
  let streamsPaused = false;
  let streamsRunning = false;
  const streamWarned = new Set<string>();
  const goLive = async () => {
    if (streamsPaused || streamsRunning || !streamProviders.providers.length) return;
    streamsRunning = true;
    try {
      await checkStreams(prisma, streamProviders.providers, {
        isMember: async (discordId, userId) => {
          const guild = readyClient.guilds.cache.get(discordId);
          if (!guild) return null;
          return guild.members.fetch(userId).then(() => true, (error: unknown) => (error && typeof error === "object" && "code" in error && Number(error.code) === 10007 ? false : null));
        },
        post: async (channelId, payload, again) => {
          const channel = await readyClient.channels.fetch(channelId).catch((error: unknown) => (error && typeof error === "object" && "code" in error && [10003, 50001].includes(Number(error.code)) ? "gone" as const : null));
          if (channel === "gone") return "gone";
          if (!channel || !channel.isSendable()) return "failed";
          if (again) {
            // Discord may have posted it and lost the answer: never a second post for one broadcast.
            const recent = await channel.messages.fetch({ limit: 50 }).catch(() => null);
            if (!recent) return "failed";
            const own = recent.find((message) => message.author.id === readyClient.user.id && message.content === payload.content
              && message.embeds.some((embed) => embed.url === payload.embeds[0]?.["url"] && embed.timestamp === payload.embeds[0]?.["timestamp"]));
            if (own) return { id: own.id };
          }
          return channel.send(payload).then((message) => ({ id: message.id }), () => "failed" as const);
        },
        remove: async (channelId, messageId) => {
          try {
            const channel = await readyClient.channels.fetch(channelId);
            if (channel?.isTextBased()) await channel.messages.delete(messageId);
          } catch (error) {
            // Discord's own refusal (the post or channel is gone, no access) is final; a failed connection is tried again.
            if (!(error instanceof DiscordAPIError)) throw error;
          }
        },
        warn: (platform, error) => {
          // One line per platform until it works again, not one every 2 minutes.
          if (streamWarned.has(platform)) return;
          streamWarned.add(platform);
          console.warn(`Go-live check: ${PLATFORM_NAMES[platform]} could not be asked`, error);
        }
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2021", "P2022"].includes(String(error.code))) {
        streamsPaused = true;
        console.warn("Go-live announcements paused: apply database migrations and restart the bot.");
      } else throw error;
    } finally { streamsRunning = false; }
  };
  setInterval(() => void goLive().catch(reportJobError("Go-live announcements")), 2 * 60_000);
  // Phone app 0.6.0: a guildmate's call for help reaches the other members' phones (push and "help calls" on), sent at once
  // rather than on the next minute tick. Listener errors never fail the upload (guild-map.ts catches them).
  onHelpCallStored(async (call) => {
    if (mobileSchemaUnavailable) return;
    if (await queueHelpCallPush(prisma, call)) void mobileAlerts().catch(reportJobError("Mobile raid alerts"));
  });
  // Cross-guild PUG requests: close finished ones, retire orphaned posts (delivery itself runs in the job queue).
  const sweepPugsOnce = noOverlap(() => sweepPugRequests(prisma, hostedPilot.allows));
  const sweepPugs = () => void sweepPugsOnce().catch(reportJobError("PUG board sweep"));
  sweepPugs();
  setInterval(sweepPugs, 60_000);
  // After a restart the caches are cold: build the standings once, in the background, for the few guilds whose companions were
  // active in the last hours (one at a time, a pause between), after the startup work above has had its turn.
  setTimeout(() => {
    void warmStandings(prisma, {
      build: async (target) => { await standingsParts({ id: target.guildId, discordId: target.guildDiscordId }, { memberId: target.memberId, actorId: target.actorId }, readyClient); }
    }).catch(reportJobError("Standings warm-up"));
  }, 25_000).unref();
  // Lite list first, then servers that joined while offline, then commands (full or Lite per server).
  void (async () => {
    await pilotRequests.restore();
    for (const guild of readyClient.guilds.cache.values()) {
      if (!hostedPilot.allows(guild.id)) await pilotRequests.request(guild).catch(reportJobError("Pilot approval DM"));
    }
    await registerCommandsEverywhere();
  })().catch((error: unknown) => { commandRegistration.failed("startup", error); reportJobError("Command registration")(error); });
  // One server at a time, each failure reported for its server without stopping the others (each-guild.ts).
  const perGuild = (source: string, operation?: string) => (error: unknown, guild: Guild) =>
    reportJobError(source, { guildId: guild.id, guildName: guild.name, ...(operation ? { operation } : {}) })(error);
  const voice = noOverlap(() => eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => participationTracker.sampleVoice(guild), perGuild("Participation voice checkpoint")));
  void voice().catch(reportJobError("Participation voice checkpoint"));
  setInterval(() => void voice().catch(reportJobError("Participation voice checkpoint")), 30_000);
  const activityTick = noOverlap(async () => {
    await eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => activityTotals.voice(guild), perGuild("Activity totals"));
    await eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => voiceTime.tick(guild), perGuild("Activity totals"));
    await activityTotals.flush();
    await voiceTime.flush();
  });
  setInterval(() => void activityTick().catch(reportJobError("Activity totals")), VOICE_TICK_MS);
  const communityActivities = noOverlap(() => runCommunityActivities(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), reportJobError("Community honors"), reportJobError("Community activities")));
  void (async () => {
    for (const guild of readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values()) {
      const created = await adoptCommunityHonors(guild, prisma).catch(reportJobError("Community honors setup"));
      if (created?.length) console.info(`Community honors added in ${guild.name}: ${created.join(", ")}`);
    }
  })().finally(() => void communityActivities());
  setInterval(() => void communityActivities(), 60_000);
  const communityRest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
  let refreshingCommunityBoards = false;
  const refreshCommunityBoards = async () => {
    if (refreshingCommunityBoards) return;
    refreshingCommunityBoards = true;
    try {
      for (const guild of readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values()) {
        await updateCommunityLeaderboard(communityRest, prisma, guild.id, readyClient.user.id).catch(reportJobError("Community leaderboard"));
      }
    } finally { refreshingCommunityBoards = false; }
  };
  void refreshCommunityBoards();
  setInterval(() => void refreshCommunityBoards(), 5 * 60_000);
  void runDiscordJobs(readyClient).catch(reportJobError("Discord delivery queue"));
  setInterval(() => void runDiscordJobs(readyClient).catch(reportJobError("Discord delivery queue")), 60_000);
  // Opt-in achievement celebrations: hourly evaluation of guilds that turned them on (no-op otherwise).
  setInterval(() => void sweepAchievementAnnouncements(prisma, new Date(), reportJobError("Achievement announcements")).catch(reportJobError("Achievement announcements")), 60 * 60_000);
  setInterval(() => void sweepRaidAchievementCheers(prisma, new Date(), reportJobError("Raid achievement cards")).catch(reportJobError("Raid achievement cards")), 60 * 60_000);
  // (10.0) Role grades of the current season's runs, recomputed from the stored meter numbers (role-grades.ts); writes only changes.
  setTimeout(() => void regradeRoleGrades(prisma).catch(reportJobError("Role grades")), 3 * 60_000).unref?.();
  setInterval(() => void regradeRoleGrades(prisma).catch(reportJobError("Role grades")), 15 * 60_000).unref?.();
  // Trash Pull's anonymous daily totals to the owner's private dashboard, once an hour (off without OWNER_DASHBOARD_KEY).
  const trashPullNumbers = () => void sendPlayCounts(prisma, config.OWNER_DASHBOARD_KEY).catch(reportJobError("Trash Pull numbers for the dashboard"));
  setTimeout(trashPullNumbers, 2 * 60_000).unref?.();
  setInterval(trashPullNumbers, DASHBOARD_EVERY_MS).unref?.();
  // World PvP events older than five weeks are deleted for every member, once a day (and shortly after start).
  setTimeout(() => void purgeOldPvpEvents(prisma).catch(reportJobError("PvP events purge")), 5 * 60_000).unref?.();
  setInterval(() => void purgeOldPvpEvents(prisma).catch(reportJobError("PvP events purge")), 24 * 3_600_000);
  // The server's birthday: one card per anniversary, to the same opt-in channel (no-op until announcements are on).
  setInterval(() => void sweepServerAnniversaries(prisma, new Date(), reportJobError("Server anniversary")).catch(reportJobError("Server anniversary")), 60 * 60_000);
  // WoW guild rank to Discord role: on by default, inert for a guild until an officer maps a rank.
  setInterval(() => void syncAllRankRoles(prisma, readyClient.guilds.cache.values(), reportJobError("Rank roles")), 60 * 60_000);
  // Opt-in (off until an officer turns it on): member nicknames follow "Name (Main)".
  // On by default: at most one weekly "Ready to promote" list per server, only when someone is ready.
  // Waiting guild-invite requests whose character is already in the stored roster get their check mark (start-up, then hourly).
  void backCheckAllInvites(readyClient, prisma).catch(reportJobError("Guild invite back-check"));
  // 15 Dec 2026: the pinned invite guide says how to link a character; each server's existing guide is edited to the current text.
  setTimeout(() => void refreshInviteGuides(readyClient, prisma, (id) => hostedPilot.allows(id)).catch(reportJobError("Guild invite guide refresh")), 30_000).unref?.();
  setInterval(() => void backCheckAllInvites(readyClient, prisma).catch(reportJobError("Guild invite back-check")), 60 * 60_000);
  // About an hour after a request is handled its messages are removed from the invite channel (the deadline is stored on the row).
  setInterval(() => void scheduleInviteCleanups(prisma).catch(reportJobError("Guild invite clean-up")), 10 * 60_000).unref?.();
  // 9.3.5: old invite requests are asked once (a DM) and closed when unanswered (invite-expiry.ts); first pass shortly after start-up.
  const inviteExpiry = () => {
    void sweepDepartedRequesters(readyClient, prisma).catch(reportJobError("Guild invite departed requesters"));
    // A character the game says is in another guild: the member is told to leave it first (invite-in-guild.ts).
    void sweepInGuild(readyClient, prisma).catch(reportJobError("Guild invite already in a guild"));
    void sweepInviteExpiry(readyClient, prisma).catch(reportJobError("Guild invite expiry"));
  };
  setTimeout(inviteExpiry, 5 * 60_000).unref?.();
  setInterval(inviteExpiry, 30 * 60_000).unref?.();
  // 9.3.5: the whole invite channel is tidied at most once an hour per server (a dry-run count is logged and a copy saved to backups/ first).
  // Posts typed while the bot was restarting are read first (start-up, then before each tidy, which would delete them).
  const missedInvitePosts = async () => { if (config.MESSAGE_CONTENT_INTENT) await rescueMissedPosts(readyClient, prisma).catch(reportJobError("Guild invite missed posts")); };
  setTimeout(() => void missedInvitePosts(), 2 * 60_000).unref?.();
  const inviteChannelTidy = () => void missedInvitePosts().then(() => runInviteChannelSweeps(readyClient, prisma)).catch(reportJobError("Guild invite channel tidy"));
  setTimeout(inviteChannelTidy, 10 * 60_000).unref?.();
  setInterval(inviteChannelTidy, 60 * 60_000).unref?.();
  setInterval(() => void sendRecruitReminders(readyClient, prisma).catch(reportJobError("Recruiting cooldown reminders")), 60 * 60_000);
  setInterval(() => void postAllWeeklyPromotions(prisma, readyClient.guilds.cache.values(), reportJobError("Weekly promotions")), 60 * 60_000);
  // 9.0, on by default: at most one weekly guild bank summary per server, only when the bank moved.
  setInterval(() => void postAllWeeklyGuildBanks(prisma, readyClient.guilds.cache.values(), reportJobError("Weekly guild bank")), 60 * 60_000);
  // 6 Dec 2026: linked raid sheets (/core sheet) are written every 15 minutes; off until GOOGLE_SERVICE_ACCOUNT_FILE is set.
  // A sheet Google refuses keeps its error for /core sheet status; it is logged here, not posted to the error channel.
  let sheetsRunning = false;
  const sheets = async () => {
    if (sheetsRunning) return;
    sheetsRunning = true;
    try {
      const client = sheetsClientFromEnv();
      if (client) await syncAllSheets(prisma, client, new Date(), (error) => console.warn("Raid sheet sync:", error instanceof Error ? error.message : error));
    } catch (error) {
      console.warn("Raid sheet sync skipped:", error instanceof Error ? error.message : error);
    } finally { sheetsRunning = false; }
  };
  setInterval(() => void sheets(), SYNC_EVERY_MS).unref?.();
  // 21 Nov 2026, on by default: a thank-you card in the WoW chat channel for new guild bank donors (bank-donations.ts).
  setInterval(() => void sweepBankDonations(prisma, readyClient.guilds.cache, reportJobError("Guild bank donor cards")).catch(reportJobError("Guild bank donor cards")), 5 * 60_000);
  // Officer member-trend card: once a week after the weekly report, officer log channel only, on by default.
  setInterval(() => void postAllWeeklyMemberTrends(prisma, readyClient.guilds.cache.values(), reportJobError("Weekly member trend")), 60 * 60_000);
  // First run a few minutes after start-up (a deploy restarts the hourly clock), then hourly.
  setTimeout(() => void syncAllNicknames(prisma, readyClient.guilds.cache.values(), reportJobError("Nickname sync")), 3 * 60_000);
  setInterval(() => void syncAllNicknames(prisma, readyClient.guilds.cache.values(), reportJobError("Nickname sync")), 60 * 60_000);
  // Crafter offers past their time are closed (a no-op for servers that never turned them on).
  const craftOfferSweep = noOverlap(() => sweepCraftOffers(readyClient));
  setInterval(() => void craftOfferSweep().catch(reportJobError("Craft offer expiry")), 10 * 60_000);
  const pollExpiry = noOverlap(() => queueExpiredPolls(prisma));
  void pollExpiry().catch(reportJobError("Poll expiry"));
  setInterval(() => void pollExpiry().catch(reportJobError("Poll expiry")), 60_000);
  // Repair missing event jobs after a restart and advance game nights at their times.
  let reconcilingEvents = false;
  const reconcileEvents = async () => {
    if (reconcilingEvents) return;
    reconcilingEvents = true;
    try {
      await eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => withReportContext({ guildId: guild.id, guildName: guild.name, operation: "scheduled-events.reconcile" }, () => forEachGuildScope(prisma, guild.id, async () => {
        const record = await prisma.guild.findUnique({ where: guildWhere(guild.id), select: { id: true } });
        if (record) await queueGuildScheduledEvents(prisma, record.id);
      })), perGuild("Discord scheduled events", "scheduled-events.reconcile"));
    } finally { reconcilingEvents = false; }
  };
  void reconcileEvents().catch(reportJobError("Discord scheduled events"));
  setInterval(() => void reconcileEvents().catch(reportJobError("Discord scheduled events")), 60_000);
  console.info(`Logged in as ${readyClient.user.tag}`);
  // One server at a time: starting every server's boards and raid repair at once, next to the
  // other startup jobs, used up the database connection pool on 19 October 2026.
  void (async () => {
    for (const guild of readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values()) {
      const origin = { guildId: guild.id, guildName: guild.name };
      await forEachGuildScope(prisma, guild.id, async () => {
        await updateDungeonLeaderboard(guild).catch(reportJobError("Dungeon leaderboard", origin));
        await updateDuelBoard(guild).catch(reportJobError("Duel board", origin));
        await updateRaceBoard(guild).catch(reportJobError("Race board", origin));
        await updateBgLadder(guild).catch(reportJobError("Battleground ladder", origin));
        await retireActivityBoard(guild).catch(reportJobError("Activity board retirement", origin));
        await updateProfessionDirectory(guild).catch(reportJobError("Profession directory", origin));
        await repairCoreRaids(guild, true).catch(reportJobError("Core channels and raid posts", origin));
      });
      await refreshExistingBotGuides(guild, prisma).catch(reportJobError("Pinned bot guides", origin));
      await refreshBgPanels(guild, prisma).catch(reportJobError("PvP panels", origin));
    }
  })();
  // The live boards are edited in place every 30 minutes (and after uploads), so a season change or a missed
  // refresh never leaves a stale panel for long. Both are no-ops for a server without the channel/opt-in.
  let refreshingBoards = false;
  const refreshBoards = async () => {
    if (refreshingBoards) return;
    refreshingBoards = true;
    try {
      for (const guild of readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values()) {
        const origin = { guildId: guild.id, guildName: guild.name };
        await forEachGuildScope(prisma, guild.id, async () => {
          await updateDungeonLeaderboard(guild).catch(reportJobError("Dungeon leaderboard refresh", origin));
          await updateDuelBoard(guild).catch(reportJobError("Duel board refresh", origin));
          await updateRaceBoard(guild).catch(reportJobError("Race board refresh", origin));
          await updateBgLadder(guild).catch(reportJobError("Battleground ladder refresh", origin));
          await scheduleWeeklyRecap(prisma, guild.id).catch(reportJobError("World PvP recap", origin));
        });
      }
    } finally { refreshingBoards = false; }
  };
  setInterval(() => void refreshBoards(), 30 * 60 * 1000);
  logSetupStatus(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values()).catch(reportJobError("Setup status log"));
  // Release posts in each server's announcements channel: the running Guilded version once per startup (it only
  // changes on a redeploy; each guild is marked before posting), then data/releases.json from main every 30 minutes.
  startReleasePosts(readyClient, reportJobError("Release posts"));
  startLineMemory(prisma).catch(reportJobError("Line memory"));
  // Sync health: a once-a-day developer summary in the error-log channel (hourly tick, one post a day).
  setInterval(() => void sendSyncHealthAlert(readyClient, prisma).catch(reportJobError("Sync health alert")), 60 * 60 * 1000);
  // One DM to members whose website companion stopped on 9.3.7 (owner decision, 17 Nov 2026); COMPANION_937_NOTICE=dry logs only, =off disables.
  startCompanionNotice(readyClient, prisma, process.env["COMPANION_937_NOTICE"], reportJobError("Companion 9.3.7 notice"));
  // A self-hosted bot learns about newer releases here (start, then daily).
  const updateCheck = () => announceAvailableUpdate(readyClient).catch(reportJobError("Update check"));
  void updateCheck();
  setInterval(() => void updateCheck(), 24 * 60 * 60 * 1000);
  // Daily database backup to backups/ (keeps 14 days). Its one long transaction holds a
  // connection, so the first check waits until the startup jobs above are done; then hourly.
  const backup = () => runBackup(prisma)
    .then((result) => { if (result) console.info(`Backup saved: backups/${result.file} (${result.rows} rows).`); })
    .catch(reportJobError("Database backup"));
  setTimeout(() => void backup(), 3 * 60 * 1000);
  setInterval(() => void backup(), 60 * 60 * 1000);
  // Old uploads, repeated gear checks and old error reports are pruned (services/retention.ts).
  const retention = () => runRetention(prisma)
    .then((removed) => { if (removed.imports || removed.snapshots || removed.errors) console.info(`Retention: removed ${removed.imports} old upload(s), ${removed.snapshots} old gear check(s), ${removed.errors} old error report(s).`); })
    // Audit 3 Dec (BOT 12): tables that only grew. A dry run that logs counts unless RETENTION_GROWTH=on.
    .then(() => pruneGrowingTables(prisma))
    .catch(reportJobError("Data retention"));
  setTimeout(() => void retention(), 5 * 60 * 1000);
  setInterval(() => void retention(), 6 * 60 * 60 * 1000);
  // 8.5 track G: one statistics row per guild per UTC day (stat-snapshots.ts); a run later the same day refreshes it.
  const statSnapshots = () => runStatSnapshots(prisma, (id) => readyClient.guilds.cache.get(id)?.memberCount ?? null)
    .catch(reportJobError("Statistics snapshots"));
  setTimeout(() => void statSnapshots(), 7 * 60 * 1000);
  setInterval(() => void statSnapshots(), 6 * 60 * 60 * 1000);
  // Blizzard Armory roster per server (services/armory-sync.ts, docs/ARMORY_SYNC.md): every 6 h (first run 9-14 min in), one guild at a time; no-op without Battle.net credentials.
  const armoryClient = armoryClientFromEnv({ BATTLENET_CLIENT_ID: config.BATTLENET_CLIENT_ID, BATTLENET_CLIENT_SECRET: config.BATTLENET_CLIENT_SECRET });
  // Then the guilds that are not on Guilded but that Guilded met in runs and duels (services/armory-outside.ts): a few dozen per run, each at most daily.
  const armory = () => syncAllArmoryGuilds(prisma, armoryClient, { log: (message) => console.warn(message) }).catch(reportJobError("Armory roster sync"))
    .then(() => syncOutsideArmory(prisma, armoryClient, { log: (message) => console.warn(message) })).catch(reportJobError("Armory roster sync (guilds not on Guilded)"))
    // Then the guilds of public run players no addon saw a guild for (services/armory-character-guilds.ts), and the 30-day cleanup.
    .then(() => fillArmoryGuilds(prisma, armoryClient)).then((r) => { if (r && (r.filled || r.cleared || r.forgotten)) console.info(`Armory guilds: ${r.filled} run rows filled, ${r.asked} characters asked, ${r.cleared} rows cleared, ${r.forgotten} forgotten`); })
    .catch(reportJobError("Armory character guilds"));
  if (armoryClient) {
    setTimeout(() => void armory(), 9 * 60 * 1000 + Math.floor(Math.random() * 5 * 60 * 1000));
    setInterval(() => void armory(), ARMORY_INTERVAL_MS + Math.floor(Math.random() * 10 * 60 * 1000));
  }
  // Ended trial periods are announced once in the core's officer log (services/trial-reminders.ts).
  const trials = () => remindEndedTrials(prisma, discordTrialDelivery(readyClient, prisma, (id) => hostedPilot.allows(id)))
    .catch(reportJobError("Trial reminders"));
  setTimeout(() => void trials(), 6 * 60 * 1000);
  setInterval(() => void trials(), 60 * 60 * 1000);
  // Opted-in guilds' dungeon runs go to the public leaderboards (/mod leaderboard, 7.0).
  setInterval(() => void publishGuildRuns(prisma, undefined, undefined, reportJobError("Public dungeon runs")).catch(reportJobError("Public dungeon runs")), 15 * 60 * 1000);
  // Runs over a PC's daily limit are counted the next days, as the bot told them (daily-limit-runs.ts). No cards: they are a day old by then.
  const limitRuns = () => countDailyLimitRuns(prisma, {
    eligible: (discordId) => hostedPilot.allows(discordId) && readyClient.guilds.cache.has(discordId),
    onStored: async ({ guildId, deviceId, characterKeys, result }) => {
      invalidateDungeonBoard(guildId);
      markGuildChanged(guildId);
      if (result.shareable?.length) await shareRuns(prisma, { guildId, deviceId, characterKeys, receivedAt: new Date() }, result.shareable, { eligible: (discordId) => readyClient.guilds.cache.has(discordId) });
    },
    failed: reportJobError("Runs over the daily limit")
  }).then((stored) => { if (stored) console.info(`Runs over the daily limit: ${stored} counted.`); }).catch(reportJobError("Runs over the daily limit"));
  setTimeout(() => void limitRuns(), 12 * 60 * 1000);
  setInterval(() => void limitRuns(), 60 * 60 * 1000);
  // Once per start, 8 minutes in: fills the in-game guild of public runs stored before the column existed (idempotent, only rows without one).
  setTimeout(() => void backfillPublicRunGuilds(prisma, reportJobError("Public run guild backfill")).then((done) => console.info(`Public run guild backfill: ${done.runs} runs read, ${done.fromRuns} from run players, ${done.fromRosters} from rosters.`)).catch(reportJobError("Public run guild backfill")), 8 * 60 * 1000).unref?.();
  // Dungeon seasons follow the owner's calendar (/guilded-season, official-seasons.ts): every guild
  // rotates at a season's start, after a backup to backups/seasons. Idempotent across restarts.
  let rotating = false;
  const rotateSeasons = () => {
    if (rotating) return;
    rotating = true;
    // The public leaderboards' rules freeze when a season starts, then only gain new routes.
    // WoW Forever only (the Classic Era quarterly calendar job is retired; stored seasons stay as they are).
    // 9.3: the seasons open before this tick; the ones ENDED after it are the only ones that get a podium card.
    let openSeasons: { id: string; guildId: string }[] = [];
    (async () => { await withEdition("forever", () => freezeSeasonRules(prisma, new Date())
      .then((change) => {
        if (change?.frozen) console.info(`Public dungeon rules frozen for ${change.season}.`);
        else if (change) console.info(`Public dungeon rules for ${change.season} gained routes ${change.routes.join(", ") || "-"}, brackets ${change.brackets.join(", ") || "-"}.`);
      })
      .catch(reportJobError("Public season rules"))
      .then(async () => { openSeasons = await prisma.dungeonSeason.findMany({ where: { status: { in: ["ACTIVE", "CLOSING"] } }, select: { id: true, guildId: true } }); })
      .then(() => loadOfficialWindows(prisma))
      .then(async (windows) => {
        // The one master calendar: duels and Guilded Clash read this copy (season-calendar.ts), raid attendance gets its season below,
        // and the owner is reminded (once a day) while the planned Season 2 is not scheduled yet.
        setSeasonCalendar(windows);
        const running = officialWindowAt(windows, new Date());
        if (running) {
          const raids = await rotateRaidSeasons(prisma, { number: running.number, start: running.start }, new Date(), (discordId) => hostedPilot.allows(discordId), "forever").catch(reportJobError("Raid seasons"));
          for (const row of raids ?? []) if (!row.blockedBy) console.info(`Raid attendance season started: ${row.ended ?? "none"} -> ${row.season} (guild ${row.guildId}).`);
          await announceBlockedRaidSeasons(raids ?? [], running.number, async (discordId, text) => {
            const guild = await readyClient.guilds.fetch(discordId).catch(() => null);
            if (guild) await postToLogChannel(guild, text);
          }).catch(reportJobError("Raid season notice"));
        }
        await remindSeason2(readyClient, prisma, botOwnerId).catch(reportJobError("Season 2 reminder"));
        return windows;
      })
      .then((windows) => rotateOfficialSeasons(prisma, windows, new Date(), (discordId) => hostedPilot.allows(discordId), () => runBackup(prisma, new Date(), `${BACKUP_DIR}/seasons`, 24), startOfficialSeason(prisma), reportJobError("Dungeon season change"))
        // Seasons whose upload grace ended still get their results when the change of season itself could not run.
        .catch((error: unknown) => { reportJobError("Dungeon seasons")(error); return [] as OfficialRotation[]; }))
      .then(async (rotated) => {
        const finalized = await finalizeClosingSeasons(prisma, new Date(), id => hostedPilot.allows(id), reportJobError("Dungeon season results"))
          .catch((error: unknown) => { reportJobError("Dungeon season results")(error); return []; });
        for (const guildId of finalized) if (!rotated.some(row=>row.guildId===guildId)) rotated.push({ guildId, season: "Upload grace finalized", ended: null });
        // The cards below are only queued in this tick: one guild that fails must not cost the next ones theirs.
        for (const row of rotated) try {
          console.info(`Dungeon season rotated: ${row.ended ?? "none"} -> ${row.season} (guild ${row.guildId}).`);
          const guild = await prisma.guild.findUnique({ where: { id: row.guildId }, select: { discordId: true } });
          const discordGuild = guild ? readyClient.guilds.cache.get(guild.discordId) ?? null : null;
          await withGuildScope(prisma, row.guildId, () => updateDungeonLeaderboard(discordGuild)).catch(reportJobError("Dungeon leaderboard after season rotation"));
          // 9.3: the podium of a season only once it ended WITH its results (after the upload grace for rated seasons), and the card of the one that begins.
          const cardLang = asLang((await prisma.guildSettings.findUnique({ where: { guildId: row.guildId }, select: { language: true } }))?.language);
          const cardClasses = await loadClassBook(prisma, row.guildId).catch(() => new Map<string, string>());
          await queueSeasonEndCards(prisma, row.guildId, cardLang, cardClasses, openSeasons.filter(season => season.guildId === row.guildId).map(season => season.id)).catch(reportJobError("Season end cards"));
          if (row.season !== "Upload grace finalized") await queueSeasonStartCard(prisma, row.guildId, cardLang).catch(reportJobError("Season start card"));
        } catch (error) { reportJobError("Season cards")(error); }
      })
      .catch(reportJobError("Dungeon seasons"))); })().finally(() => { rotating = false; });
  };
  void refreshSeasonCalendar(prisma).catch(() => undefined);
  setTimeout(rotateSeasons, 60_000);
  setInterval(rotateSeasons, 5 * 60 * 1000);
  let recurringBusy = false;
  const recurring = async () => {
    if (recurringBusy) return;
    recurringBusy = true;
    try {
      await runRecurringDeliveries(readyClient, prisma, new Date(), reportJobError("Opt-in recurring delivery")).catch(reportJobError("Opt-in recurring delivery"));
      await dispatchGroupWatches(readyClient, prisma, new Date(), reportJobError("Opt-in vacancy delivery")).catch(reportJobError("Opt-in vacancy delivery"));
    } finally { recurringBusy = false; }
  };
  void recurring();
  setInterval(() => void recurring(), 5 * 60_000);
  // The channel reminder, then the private "Remind me" messages members asked for on the signup post.
  const raidReminderRun = noOverlap(async () => {
    await runRaidReminders(readyClient, prisma).catch(reportJobError("Raid reminder check"));
    await runRaidDmReminders(readyClient, prisma).catch(reportJobError("Raid Remind me messages"));
    // Open raids: the leader's message two hours before (missing roles, invite lines).
    await runLeaderPrompts(readyClient, prisma, pilotGuildScope).catch(reportJobError("Open raid leader messages"));
    // Open raids: their own voice channel from 2 hours before, deleted once empty after the raid.
    await runOpenRaidVoice(readyClient, prisma, pilotGuildScope).catch(reportJobError("Open raid voice channels"));
    // Open raids: who is in the raid's voice channel is marked present by itself.
    await recordOpenRaidVoice(readyClient, prisma, pilotGuildScope).catch(reportJobError("Open raid voice attendance"));
    // Open raids: who came, in the officers' raid attendance channel, once each raid is over.
    await runOpenRaidAttendance(prisma, pilotGuildScope).catch(reportJobError("Open raid attendance lists"));
  });
  const raidNudgeRun = noOverlap(() => runRaidNudges(readyClient, prisma));
  const auctionCloseRun = noOverlap(() => runAuctionAutoClose(readyClient, prisma));
  // A weekly raid nobody ended still gets its next week posted.
  const weeklyRollRun = noOverlap(async () => {
    for (const rolled of await createRaidService(prisma).rollStaleWeekly(new Date(), pilotGuildScope)) {
      const record = await prisma.guild.findUnique({ where: { id: rolled.guildId }, select: { discordId: true } });
      const discordGuild = record ? readyClient.guilds.cache.get(record.discordId) : undefined;
      if (!discordGuild || !hostedPilot.allows(discordGuild.id)) continue;
      await withGuildScope(prisma, rolled.guildId, () => syncSignupEmbed(discordGuild, rolled.guildId, rolled.id));
    }
  });
  setInterval(() => {
    void raidNudgeRun().catch(reportJobError("Day-before raid message"));
  }, 5 * 60 * 1000);
  setInterval(() => {
    void weeklyRollRun().catch(reportJobError("Weekly raid roll-over"));
  }, 15 * 60 * 1000);
  // Temporary raid roles: removed once a raid is over, given a week before the next ones.
  const tempRoleRun = noOverlap(() => sweepRaidTempRoles(readyClient, prisma, (id) => hostedPilot.allows(id)));
  setInterval(() => {
    void tempRoleRun().catch(reportJobError("Temporary raid roles"));
    void expireTransfers(prisma).catch(reportJobError("Character moves"));
  }, 5 * 60 * 1000);
  // Loot auctions close by themselves when their time is up.
  setInterval(() => {
    void auctionCloseRun().catch(reportJobError("Auction auto-close"));
  }, 15_000);
  const cooldownPingRun = noOverlap(() => runCooldownPings(readyClient, prisma));
  const wclDiscoveryRun = noOverlap(() => runWclDiscovery(readyClient, prisma));
  const dungeonGroupCleanupRun = noOverlap(() => cleanupDungeonGroups(readyClient));
  // Raid reminders: checked every 5 minutes so a "60 minutes before" ping
  // lands within a few minutes of that mark.
  setInterval(() => {
    void raidReminderRun().catch(reportJobError("Raid reminder check"));
  }, 5 * 60 * 1000);
  // Profession cooldowns: a DM to members who asked for it, when one of theirs is ready.
  setInterval(() => {
    void cooldownPingRun().catch(reportJobError("Cooldown pings"));
  }, 10 * 60 * 1000);
  // Warcraft Logs: new reports of the guild set with /config wcl-guild, every 10 minutes.
  setInterval(() => {
    void wclDiscoveryRun().catch(reportJobError("Warcraft Logs check"));
  }, 10 * 60 * 1000);
  // Signup posts of raids that ended more than a day ago are removed (the raid itself is kept).
  const cleanupRaids = async () => {
    await cleanupPastRaidPosts(readyClient, prisma).catch(reportJobError("Past raid signup posts"));
    await cleanupRaidAlerts(readyClient, prisma).catch(reportJobError("Past raid alerts"));
    // The raid sign-up channel's older posts (past raids' sign-ups, members' earlier posts), where officers switched it on.
    await sweepRaidSignups(readyClient, prisma).catch(reportJobError("Raid signup channel cleanup"));
    // Ordinary dungeon run posts older than two weeks, where officers switched it on.
    await cleanupDungeonPosts(readyClient, prisma).catch(reportJobError("Old dungeon posts"));
    // Old cards in the hall-of-fame channel, where officers switched it on.
    await cleanupHonorsChannels(readyClient, prisma).catch(reportJobError("Old hall of fame posts"));
    // Daily recaps and level 60 cards older than a week, where the race shares the weekly report channel.
    await cleanupRecapChannels(readyClient, prisma).catch(reportJobError("Old recap channel posts"));
  };
  void cleanupRaids();
  setInterval(() => void cleanupRaids(), 6 * 60 * 60 * 1000);
  // Dungeon group voice channels: deleted after a few empty minutes.
  setInterval(() => {
    void dungeonGroupCleanupRun().catch(reportJobError("Dungeon group cleanup"));
  }, 2 * 60 * 1000);
  let repairing = false;
  setInterval(() => {
    if (repairing) return;
    repairing = true;
    eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => withReportContext({ guildId: guild.id, guildName: guild.name, operation: "raid-signup.repair" }, () => forEachGuildScope(prisma, guild.id, () => repairCoreRaids(guild))), perGuild("Raid signup repair", "raid-signup.repair"))
      .catch(reportJobError("Raid signup repair")).finally(() => { repairing = false; });
  }, 5 * 60 * 1000);
  // The hourly jobs run a few minutes after start and then every hour: several deploys a day used to push the first run
  // back each time, so a raid night check could be late or skipped. Each job keeps its own "once" guard (a stored date or
  // claim), so running again after a restart repeats nothing.
  const hourly = noOverlap(async () => {
    const jobs: Promise<unknown>[] = [];
    // Retry failed approval DMs without querying Postgres or resending delivered requests.
    for (const guild of readyClient.guilds.cache.values()) {
      if (!hostedPilot.allows(guild.id)) jobs.push(pilotRequests.request(guild).catch(reportJobError("Pilot approval DM", { guildId: guild.id, guildName: guild.name })));
    }
    // Lite servers nobody used for 30 days are told, then left 7 days later.
    jobs.push(pilotRequests.sweepIdle().catch(reportJobError("Idle Lite servers")));
    // Set-up, active Lite servers are approved by themselves when HOSTED_AUTO_APPROVE_DAYS is set (all waiting servers at once with HOSTED_AUTO_APPROVE_INSTANT).
    jobs.push(pilotRequests.sweepAutoApprove().catch(reportJobError("Automatic Lite approval")));
    // The owner console's optional daily digest (off unless the owner turned it on).
    jobs.push(ownerConsole.digestTick().catch(reportJobError("Owner console digest")));
    // Re-evaluate snapshot age even when nobody clicks a signup or uploads new gear.
    jobs.push(eachGuild(readyClient.guilds.cache.filter(guild => hostedPilot.allows(guild.id)).values(), guild => withReportContext({ guildId: guild.id, guildName: guild.name, operation: "character-display.refresh" }, () => forEachGuildScope(prisma, guild.id, async () => {
      const record = await guildService.ensureGuild(guild.id, guild.name);
      await queueCharacterDisplayRefresh(prisma, record.id);
    })), perGuild("Character display refresh", "character-display.refresh")).catch(reportJobError("Character display refresh")));
    jobs.push(runWeeklyReports(readyClient).catch(reportJobError("Weekly report check")));
    // 9.1: the daily recap card, once per server day (on by default, officers switch it off with /officer reports posts recap-posts:false).
    jobs.push(runDailyRecaps(readyClient).catch(reportJobError("Daily recap check")));
    // The weekly records card: opt-in per server (officers: /officer reports posts records-posts:true).
    jobs.push(runWeeklyRecords(readyClient).catch(reportJobError("Weekly records check")));
    // 9.1: the raid night check card, once per planned raid about four hours before it starts (officers switch it off).
    jobs.push(runRaidNightChecks(readyClient, prisma, pilotGuildScope).catch(reportJobError("Raid night check")));
    // Automatic EPGP decay after each weekly reset (guilds that turned it on).
    jobs.push(runAutoDecay(prisma).catch(reportJobError("Automatic decay")));
    // One private reminder to new members who have not finished onboarding (guilds that turned it on).
    jobs.push(runOnboardingNudges(readyClient).catch(reportJobError("Onboarding reminders")));
    jobs.push(runGameReminders(readyClient).catch(reportJobError("Game reminders")));
    // One private reminder to WoW members with no linked character (off by default; only where the welcome goes by DM).
    jobs.push(runLinkReminders(readyClient).catch(reportJobError("Link reminders")));
    // One reminder to the owner of a server that still has not run (or finished) /setup a day after the bot joined.
    jobs.push(runSetupReminders(prisma, readyClient, (id) => hostedPilot.tier(id), halfSetup).catch(reportJobError("Setup reminders")));
    // Daily Dungeon Run: runs left open past their day and the grace are scored as they stand.
    jobs.push(scoreAbandonedDailyRuns(prisma).catch(reportJobError("Daily Dungeon Run scoring")));
    await Promise.all(jobs);
  });
  const runHourly = () => void hourly().catch(reportJobError("Hourly jobs"));
  setTimeout(runHourly, 3 * 60_000);
  setInterval(runHourly, 60 * 60 * 1000);
});

// Bot just added to a server: point whoever invited it at /setup.
client.on(Events.GuildCreate, (guild) => {
  if (!hostedPilot.allows(guild.id)) {
    // Waiting for approval: Guilded Lite when a slot is free (recorded before the owner DM is sent).
    void pilotRequests.request(guild).catch(reportJobError("Pilot approval DM", { guildId: guild.id, guildName: guild.name })).then(async () => {
      const lite = hostedPilot.tier(guild.id) === "lite" ? commandSetFor("lite", commands) : null;
      if (!lite) return;
      await registerCommands(guild.id, lite);
      await greetNewGuild(guild, true);
    }).catch(reportJobError("Registering Lite commands for new guild", { guildId: guild.id, guildName: guild.name }));
    return;
  }
  registerCommands(guild.id).catch(reportJobError("Registering commands for new guild", { guildId: guild.id, guildName: guild.name }));
  greetNewGuild(guild).catch((error: unknown) => { console.error("Greeting new guild failed", error); void errorReportService.report(client, error, { source: "Greeting new guild", guildId: guild.id, guildName: guild.name }); });
});

// Removed from a server (an outage is GuildUnavailable instead): free a waiting server's Lite slot, and drop the posts
// still queued there instead of retrying them for a day (18 Dec 2026).
client.on(Events.GuildDelete, (guild) => {
  if (!hostedPilot.allows(guild.id)) void pilotRequests.forget(guild.id).catch(reportJobError("Pilot request cleanup", { guildId: guild.id }));
  void (async () => {
    // One row per in-game guild sharing this server.
    for (const record of await prisma.guild.findMany({ where: { discordId: guild.id }, select: { id: true } })) await dropGuildJobs(prisma, record.id);
  })().catch(reportJobError("Dropping a left server's posts", { guildId: guild.id }));
});

// A channel the bot posts in was deleted: clear it from the settings, drop the posts waiting for it, tell the owner once.
client.on(Events.ChannelDelete, (channel) => {
  if (channel.isDMBased() || !hostedPilot.allows(channel.guild.id)) return;
  const guild = channel.guild;
  void (async () => {
    for (const record of await prisma.guild.findMany({ where: { discordId: guild.id }, select: { id: true } })) await handleDeletedChannel(prisma, guild, record.id, channel.id);
  })().catch(reportJobError("Deleted channel cleanup", { guildId: guild.id, guildName: guild.name }));
});

client.on(Events.GuildMemberAdd, async (member) => {
  if (!hostedPilot.allows(member.guild.id)) return;
  try {
    const record = await prisma.guild.findUnique({ where: guildWhere(member.guild.id), select: { id: true } });
    if (record && member.joinedAt && !member.user.bot) await rememberRookieJoin(prisma, record.id, member.id, member.joinedAt);
    await handleMemberJoin(member.guild, member);
    if (!member.user.bot) await warnDoNotInvite(member.guild, { discordUserId: member.id }, `<@${member.id}> (${member.user.tag})`, "join");
  } catch (error) {
    console.error("GuildMemberAdd handling failed", error);
    void errorReportService.report(client, error, { source: "GuildMemberAdd", guildId: member.guild.id, guildName: member.guild.name, userId: member.id });
  }
});

// Preserve tenure before a leave/rejoin, independently of character and roster resets.
client.on(Events.GuildMemberRemove, async member => {
  if (!hostedPilot.allows(member.guild.id)) return;
  try {
    const record = await prisma.guild.findUnique({ where: guildWhere(member.guild.id), select: { id: true } });
    if (record && member.joinedAt && !member.user.bot) await rememberRookieJoin(prisma, record.id, member.id, member.joinedAt);
  } catch (error) { console.error("Rookie membership history failed", error); }
  // 9.3.5: someone who leaves the Discord server no longer waits for a guild invite there.
  if (!member.user.bot) await handleRequesterLeft(prisma, member.guild.id, member.id).catch(reportJobError("Invite request cancel on leave"));
  // Go-live announcements: a member who leaves the server takes their streams with them.
  if (!member.user.bot) await removeMemberStreams(prisma, member.guild.id, member.id).catch(reportJobError("Streams cleanup on leave"));
});

// The officer log's "joined the guild" line: someone got the Member role or a leadership role.
client.on(Events.GuildMemberUpdate, async (before, after) => {
  if (!hostedPilot.allows(after.guild.id)) return;
  try {
    await forEachGuildScope(prisma, after.guild.id, () => handleMemberRolesChange(after.guild, before, after));
  } catch (error) {
    console.error("GuildMemberUpdate handling failed", error);
    void errorReportService.report(client, error, { source: "GuildMemberUpdate", guildId: after.guild.id, guildName: after.guild.name, userId: after.id });
  }
});

client.on(Events.GuildMemberRemove, async (member) => {
  if (!hostedPilot.allows(member.guild.id)) return;
  try {
    await forEachGuildScope(prisma, member.guild.id, async () => {
      await handleMemberLeave(member.guild, member);
      const record = await prisma.guild.findUnique({ where: guildWhere(member.guild.id), select: { id: true } });
      if (record && !member.user?.bot) await releaseOpenRaids(member.guild, record.id, member.id, text => postToLogChannel(member.guild, text));
    });
  } catch (error) {
    console.error("GuildMemberRemove handling failed", error);
    void errorReportService.report(client, error, { source: "GuildMemberRemove", guildId: member.guild.id, guildName: member.guild.name, userId: member.id });
  }
});

// 17 Nov: one member's nickname and rank role follow right away (debounced, rate limited per server); the hourly passes stay as the safety net.
const memberSync = createMemberSync({ prisma, getGuild: (id) => client.guilds.cache.get(id), allows: (id) => hostedPilot.allows(id), report: reportJobError("Member sync") });
onMemberChanged((change) => memberSync.mark(change));
client.on(Events.GuildMemberAdd, (member) => { if (hostedPilot.allows(member.guild.id)) handleMemberJoined(memberSync, member); });
client.on(Events.GuildMemberUpdate, (before, after) => { if (hostedPilot.allows(after.guild.id)) handleMemberUpdated(memberSync, before, after); });

// The guild-invite channel (8.5 batch 3): reactions and the World of Warcraft role DM do not need message text.
client.on(Events.MessageReactionAdd, (reaction, user) => { if (reaction.message.guildId && hostedPilot.allows(reaction.message.guildId)) void handleInviteReaction(client, prisma, reaction, user).catch(reportJobError("Guild invite reaction", { guildId: reaction.message.guildId, channelId: reaction.message.channelId })); });
client.on(Events.GuildMemberUpdate, (before, after) => { if (hostedPilot.allows(after.guild.id)) void handleWowRoleGiven(before, after, prisma).catch(reportJobError("Guild invite DM", { guildId: after.guild.id })); });
// A plain DM that looks like a full name: a guild invite request when the role DM asked for one, else it links that character (dm-character-link.ts), and a name the server does not know yet (not in the in-game guild) is posted in the invite channel so officers can invite it (DirectMessages is not a privileged intent).
client.on(Events.MessageCreate, message => { if (!message.guildId && !message.author.bot) void (async () => { const invited = await handleInviteDm(message, prisma); await handleCharacterDm(message, prisma, { afterInvite: invited, requestInvite: async (place, parsed) => {
  const outcome = await submitInviteRequest(message.client, prisma, { discordGuildId: place.discordGuildId, discordUserId: message.author.id, parsed });
  return outcome.status === "unavailable" || outcome.status === "notWow" ? null : inviteRequestReply(outcome.lang, outcome);
}, canLink: (place) => memberPlaysWow(message.client, prisma, place.discordGuildId, message.author.id) }); })().catch(reportJobError("Guild invite DM reply")); });
// 19 Nov: WoW's Discord link relays guild chat as the real Discord user plus their character name; that links the character (game-bridge-link.ts). Read from the raw packet (discord.js drops lobby_member); needs no Message Content intent.
const bridgeApps = allowedBridgeApps(config.GAME_BRIDGE_APP_IDS);
client.on(Events.Raw, (packet) => { void handleRawBridgePacket(client, prisma, packet, bridgeApps, (id) => hostedPilot.allows(id)).catch(reportJobError("Game bridge link")); });
client.on(Events.MessageCreate, message => { if (message.guildId && hostedPilot.allows(message.guildId)) void activityTotals.message(message).catch(reportJobError("Activity totals messages", { guildId: message.guildId, channelId: message.channelId })); });
client.on(Events.MessageReactionAdd, (reaction, user) => { if (reaction.message.guildId && hostedPilot.allows(reaction.message.guildId)) void activityTotals.reaction(reaction, user).catch(reportJobError("Activity totals reactions", { guildId: reaction.message.guildId, channelId: reaction.message.channelId })); });
client.on(Events.MessageCreate, message => { if (message.guildId && hostedPilot.allows(message.guildId)) void participationTracker.message(message).catch(reportJobError("Participation messages", { guildId: message.guildId, channelId: message.channelId, messageId: message.id })); });
client.on(Events.MessageReactionAdd, (reaction, user) => { if (reaction.message.guildId && hostedPilot.allows(reaction.message.guildId)) void participationTracker.reaction(reaction, user).catch(reportJobError("Participation reactions", { guildId: reaction.message.guildId, channelId: reaction.message.channelId, messageId: reaction.message.id })); });
client.on(Events.MessageDelete, message => { if (message.guildId && hostedPilot.allows(message.guildId)) void participationTracker.deleted(message).catch(reportJobError("Participation deleted message", { guildId: message.guildId, channelId: message.channelId })); });
// Opt-in per server (/config starboard, /config message-log); both do nothing until turned on.
client.on(Events.MessageReactionAdd, reaction => { if (reaction.message.guildId && hostedPilot.allows(reaction.message.guildId)) void handleStarReaction(reaction).catch(reportJobError("Starboard", { guildId: reaction.message.guildId, channelId: reaction.message.channelId })); });
client.on(Events.MessageReactionRemove, reaction => { if (reaction.message.guildId && hostedPilot.allows(reaction.message.guildId)) void handleStarReaction(reaction).catch(reportJobError("Starboard", { guildId: reaction.message.guildId, channelId: reaction.message.channelId })); });
client.on(Events.MessageUpdate, (before, after) => { if (after.guildId && hostedPilot.allows(after.guildId)) void logMessageEdit(before, after).catch(reportJobError("Message log", { guildId: after.guildId, channelId: after.channelId })); });
client.on(Events.MessageDelete, message => { if (message.guildId && hostedPilot.allows(message.guildId)) void logMessageDelete(message).catch(reportJobError("Message log", { guildId: message.guildId, channelId: message.channelId })); });
client.on(Events.MessageBulkDelete, messages => { void (async () => { for (const message of messages.values()) if (message.guildId && hostedPilot.allows(message.guildId)) await withReportContext({ guildId: message.guildId, channelId: message.channelId }, () => participationTracker.deleted(message)); })().catch(reportJobError("Participation deleted messages")); });
client.on(Events.VoiceStateUpdate, (_before, after) => { if (hostedPilot.allows(after.guild.id)) void participationTracker.sampleVoice(after.guild).catch(reportJobError("Participation voice change", { guildId: after.guild.id, channelId: after.channelId })); });
client.on(Events.GuildMemberUpdate, (_before, after) => { if (hostedPilot.allows(after.guild.id)) void participationTracker.sampleVoice(after.guild).catch(reportJobError("Participation eligibility change", { guildId: after.guild.id })); });
client.on(Events.GuildMemberRemove, member => { if (hostedPilot.allows(member.guild.id)) void participationTracker.sampleVoice(member.guild).catch(reportJobError("Participation member left", { guildId: member.guild.id })); });
client.on(Events.GuildRoleUpdate, (_before, role) => { if (hostedPilot.allows(role.guild.id)) void participationTracker.sampleVoice(role.guild).catch(reportJobError("Participation role permissions", { guildId: role.guild.id })); });
client.on(Events.ChannelUpdate, (_before, channel) => { if ("guild" in channel && hostedPilot.allows(channel.guild.id)) void participationTracker.sampleVoice(channel.guild).catch(reportJobError("Participation channel permissions", { guildId: channel.guild.id, channelId: channel.isTextBased() ? channel.id : null })); });
client.on(Events.GuildUpdate, (_before, guild) => { if (hostedPilot.allows(guild.id)) void participationTracker.sampleVoice(guild).catch(reportJobError("Participation guild settings", { guildId: guild.id })); });
client.on(Events.GuildUnavailable, guild => participationTracker.reset(guild.id));
client.on(Events.ShardDisconnect, () => participationTracker.reset());
client.on(Events.ShardReconnecting, () => participationTracker.reset());
client.on(Events.ShardResume, () => participationTracker.reset());
// The answer channel (5.0): only when the bot may read message text.
if (config.MESSAGE_CONTENT_INTENT) {
  client.on(Events.MessageCreate, (message) => { if (message.guildId && hostedPilot.allows(message.guildId)) void handleInviteMessage(message, prisma).catch(reportJobError("Guild invite post", { guildId: message.guildId, channelId: message.channelId, messageId: message.id })); });
  // Discord-only item previews (docs/ITEM_PREVIEWS.md): inert until an owner enables a server.
  const previewGate = new PreviewGate();
  // Cached and rate-limited; the null provider without a Battle.net app. At most 4 s per lookup: a slow Battle.net
  // (12 s on 8 Nov) posts the preview with a Wowhead search link instead of holding it back.
  const previewProvider = withDeadline(itemData, 4_000);
  const previewBackoff = new Map<string, number>();
  client.on(Events.MessageCreate, (message) => {
    if (!message.guildId || !hostedPilot.allows(message.guildId) || !message.content.includes("[")) return; // every item link has a bracket
    void handlePreviewMessage({
      loadConfig: (discordGuildId) => prisma.itemPreviewConfig.findUnique({ where: { discordGuildId } }),
      disable: async (discordGuildId, reason) => { await prisma.itemPreviewConfig.updateMany({ where: { discordGuildId }, data: { enabled: false, disabledReason: reason } }); },
      secret: config.ITEM_PREVIEW_SECRET, botUserId: client.user?.id,
      fetch: (url, init) => fetch(url, init), provider: previewProvider, gate: previewGate, backoff: previewBackoff,
      language: async (discordId) => (await prisma.guildSettings.findFirst({ where: { guild: { discordId } }, select: { language: true } }))?.language === "fr" ? "fr" : "en",
      ...(config.PUBLIC_SITE_URL ? { siteUrl: config.PUBLIC_SITE_URL } : {}),
      professionCard: (discordGuildId, profession, names, discordUserId) => professionCardFor(prisma, previewProvider, discordGuildId, profession, names, discordUserId)
    }, { guildId: message.guildId, channelId: message.channelId, content: message.content, authorId: message.author.id, webhookId: message.webhookId,
      authorName: message.webhookId ? message.author.username : message.member?.displayName ?? message.author.displayName }).catch((error: unknown) => {
      console.warn("Item preview failed", error instanceof Error ? error.name : "error");
    });
  });
  client.on(Events.MessageCreate, (message) => {
    if (!message.guildId || !hostedPilot.allows(message.guildId) || !answerCandidate(message)) return;
    void (async () => {
      const scope = await interactionGuildScope(prisma, {discordId:message.guildId!,userId:message.author.id,channelId:message.channelId,parentId:"parentId" in message.channel ? message.channel.parentId : null});
      if (scope) await runInGuildScope(scope, () => answerMessage(message, answerCommandList));
      else await answerMessage(message, answerCommandList);
    })().catch((error: unknown) => {
      console.warn("Answer channel failed", error);
      void errorReportService.report(client, error, { source: "Answer channel", guildId: message.guildId, guildName: message.guild?.name, userId: message.author.id, channelId: message.channelId, messageId: message.id, operation: "answer-channel.reply" });
    });
  });
}

client.on(Events.InteractionCreate, async interaction => {
  // First and at once: collectors get this same interaction next, and their answers must be noticed too.
  watchPrivateReplies(interaction);
  try {
    const globalButton = "customId" in interaction && [PILOT_REQUEST_PREFIX, COMMUNITY_PREFIX, WELCOME_ROLE_PREFIX, SELF_ROLE_PREFIX, SELF_MENU_PREFIX, ONBOARD_PREFIX, GAME_REMINDER_PREFIX, INVITE_REQUEST_PREFIX, LINKED_PREFIX, PUG_PREFIX, CONSOLE_PREFIX, ITEM_PREVIEW_PREFIX, DNI_PREFIX, STREAM_PREFIX, FINISH_SETUP_PREFIX].some(prefix => interaction.customId.startsWith(prefix));

    // Per Discord server, not per in-game guild: the owner's commands and what serverWideCommand lists.
    const globalCommand = ("commandName" in interaction && ((OWNER_COMMAND_NAMES as readonly string[]).includes(interaction.commandName) || interaction.commandName === ANYWHERE_COMMAND))
      || ((interaction.isChatInputCommand() || interaction.isAutocomplete()) && serverWideCommand(commands, interaction)) || skipsGuildScope(interaction);
    const scope = interaction.guildId && hostedPilot.allows(interaction.guildId) && !globalCommand && !globalButton
      ? ("customId" in interaction ? await entityGuildScope(prisma, interaction.guildId, interaction.customId) : null)
        ?? await interactionGuildScope(prisma, { discordId: interaction.guildId, userId: interaction.user.id, channelId: interaction.channelId, parentId: interaction.channel && "parentId" in interaction.channel ? interaction.channel.parentId : null }) : null;
    if (scope && interaction.guild) {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (scope.memberRoleId && !member.permissions.has("Administrator") && !member.roles.cache.has(scope.memberRoleId)) throw new Error(tx(await interactionLang(interaction), "You need this in-game guild's member role."));
      await runInGuildScope(scope, () => handleGuildInteraction(interaction));
    } else await handleGuildInteraction(interaction);
  } catch (error) {
    if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => undefined);
    else if (interaction.isRepliable()) {
      // The member's own answer (a plain short Error) as is, translated; anything else gets the generic line, never an internal message.
      if (!isMemberAnswer(error)) console.warn("Interaction failed", error);
      const content = await buttonErrorText(interaction, error, INTERACTION_FAILED).catch(() => INTERACTION_FAILED);
      if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
  }
});

async function handleGuildInteraction(interaction: Interaction): Promise<void> {
  // 10.1 /guilded profile and runs (commands/anywhere.ts): installed to a person's own account, used in DMs and servers without the bot,
  // so it runs before the hosting tier gate; it reads only the person's own data.
  if (interaction.isChatInputCommand() && interaction.commandName === ANYWHERE_COMMAND) {
    await executeAnywhere(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  // The owner's private console: every id is owner-checked inside, in the home server only.
  if ("customId" in interaction && interaction.customId.startsWith(CONSOLE_PREFIX)) {
    await ownerConsole.handle(interaction).catch((error: unknown) => reportInteractionError("Owner console", interaction, error));
    return;
  }
  // A setup wizard screen whose collector is gone (bot restarted, or the wizard timed out): say so instead of "This interaction failed".
  if (interaction.isMessageComponent() && interaction.customId.startsWith("setup:") && !isLiveSetupMessage(interaction.message.id)) {
    await interaction.reply({ content: "This setup screen has expired. Run `/setup start` again; your choices are saved. / Cet écran de configuration a expiré. Relance `/setup start`; tes choix sont enregistrés.", flags: MessageFlags.Ephemeral }).catch(() => undefined);
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(DNI_PREFIX)) {
    try { await handleDniButton(interaction); }
    catch (error) {
      reportInteractionError("Do-not-invite button", interaction, error);
      if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: tx(await interactionLang(interaction), "Could not do that. Try /mod dni."), flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(ITEM_PREVIEW_PREFIX)) {
    await handleItemPreviewButton(interaction).catch((error: unknown) => reportInteractionError("Item preview step 0", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId === PROMOTION_STATUS_BUTTON) {
    await handlePromotionButton(interaction).catch(async (error: unknown) => {
      reportInteractionError("Promotion status", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(PILOT_REQUEST_PREFIX)) {
    try { await pilotRequests.handle(interaction); }
    catch (error) {
      reportInteractionError("Pilot approval", interaction, error);
      const content = "Unable to apply this decision. Check the pilot capacity and host configuration, then retry. / Décision impossible : vérifie la limite du pilote et la configuration, puis réessaie.";
      if (interaction.deferred) await interaction.editReply(content).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  const tier = interaction.guildId ? hostedPilot.tier(interaction.guildId) : "approved";
  // Lite: only the Lite slash commands (stale registrations included); its own buttons and modals pass.
  const denial = gateOutcome(tier, interaction, interaction.isChatInputCommand() || interaction.isAutocomplete());
  // The delete-my-data buttons (/character privacy action:delete) belong to the command's own collector, in every tier: no reply here.
  if (denial === "collector") return;
  if (tier === "lite") void pilotRequests.touch(interaction.guildId!).catch(reportJobError("Lite activity", { guildId: interaction.guildId, channelId: interaction.channelId }));
  if (denial !== null) {
    if (interaction.isAutocomplete()) await interaction.respond([]).catch(() => undefined);
    else if (interaction.isRepliable()) await interaction.reply({ content: tier === "lite" ? PILOT_LITE_DENIED : PILOT_DENIED, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(STREAM_PREFIX)) {
    try { await handleStreamComponent(interaction); }
    catch (error) {
      reportInteractionError("Streams panel", interaction, error);
      const content = "Could not do that. Try /community stream. / Impossible pour l'instant. Essaie /community stream.";
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(PUG_PREFIX)) {
    try { await handlePugComponent(interaction); }
    catch (error) {
      reportInteractionError("PUG board interaction", interaction, error);
      const content = "Could not update the PUG board. / Impossible de mettre à jour le tableau PUG.";
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(BG_PREFIX)) {
    try {
      if (tier === "lite") throw new Error(PILOT_LITE_DENIED);
      await handleBattlegroundComponent(interaction);
    } catch (error) {
      reportInteractionError("Battleground interaction", interaction, error);
      const content = error instanceof Error && error.message.length < 250 ? error.message : "Could not update BG / Impossible de modifier le groupe PvP.";
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isAutocomplete() && interaction.commandName === "team") {
    await autocompleteTeam(interaction).catch(async () => { if (!interaction.responded) await interaction.respond([]).catch(() => undefined); });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(TEAM_BUTTON_PREFIX)) {
    try { await handleTeamButton(interaction); }
    catch (error) {
      reportInteractionError("Team interaction", interaction, error);
      const content = error instanceof Error && error.message.length < 250 ? error.message : "Could not update the session / Impossible de modifier la séance.";
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isUserSelectMenu() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(COMMUNITY_PREFIX)) {
    try {
      if (interaction.customId.startsWith(COMMUNITY_HUB_PREFIX)) await handleCommunityHub(interaction);
      else if (interaction.isButton()) await handleCommunityButton(interaction);
      else if (interaction.isModalSubmit()) await handleCommunityModal(interaction);
    } catch (error) {
      reportInteractionError("Community interaction", interaction, error);
      const content = error instanceof Error && error.message.length < 200 ? error.message : "Impossible de traiter cette demande / Could not process this request.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isAutocomplete()) {
    await handleAutocomplete(interaction);
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(WELCOME_ROLE_PREFIX)) {
    await handleWelcomeRoleButton(interaction).catch(async (error: unknown) => {
      reportInteractionError("Welcome role button", interaction, error);
      const content = "That didn't work, try again or ask an officer.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(LINK_MOVE_PREFIX)) {
    await handleLinkMoveButton(interaction, prisma).catch(async (error: unknown) => {
      reportInteractionError("Character move undo button", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) && interaction.customId.startsWith(PANEL_PREFIX)) {
    await handlePanelInteraction(interaction, prisma).catch(async (error: unknown) => {
      reportInteractionError("Character panel", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(LINKED_PREFIX)) {
    await handleLinkedButton(interaction, prisma).catch(async (error: unknown) => {
      reportInteractionError("Linked characters button", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(INVITE_REQUEST_PREFIX)) {
    const handler = interaction.isButton() && (interaction.customId.startsWith(KEEP_PREFIX) || interaction.customId.startsWith(DROP_PREFIX)) ? handleInviteConfirmButton(interaction, prisma)
      : interaction.isButton() && (interaction.customId.startsWith(LEFT_PREFIX) || interaction.customId.startsWith(STOP_PREFIX)) ? handleInGuildButton(interaction, prisma)
      : interaction.isButton() && interaction.customId.startsWith(DISMISS_PREFIX) ? handleInviteDismissButton(interaction, prisma)
      : interaction.isButton() && (interaction.customId.startsWith(CONFIRM_NAME_PREFIX) || interaction.customId.startsWith(FIX_NAME_PREFIX)) ? handleInviteNameButton(interaction, prisma)
      : interaction.isButton() && interaction.customId.startsWith(`${INVITE_REQUEST_PREFIX}done:`) ? handleInviteDoneButton(interaction, prisma) : handleInviteRequestInteraction(interaction, prisma);
    await handler.catch(async (error: unknown) => {
      reportInteractionError("Guild invite request", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(FINISH_SETUP_PREFIX)) {
    await handleFinishSetup(interaction).catch(async (error: unknown) => {
      reportInteractionError("Finish setup", interaction, error);
      const content = "That didn't work. Run `/setup start` on your server. / Ça n'a pas fonctionné. Lance `/setup start` sur ton serveur.";
      if (interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(GAME_REMINDER_PREFIX)) {
    await handleGameReminderButton(interaction).catch(async (error: unknown) => {
      reportInteractionError("Game reminders", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(ONBOARD_PREFIX)) {
    await handleOnboardingInteraction(interaction).catch(async (error: unknown) => {
      reportInteractionError("Onboarding", interaction, error);
      const content = "That didn't work, try again or ask an officer. / Ça n'a pas fonctionné; réessaie ou demande à un officier.";
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content, components: [], embeds: [] }).catch(() => undefined);
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isModalSubmit() && interaction.customId.startsWith(FAQ_MODAL_PREFIX)) {
    await handleFaqModal(interaction).catch((error: unknown) => {
      if (!(error instanceof Error && error.message.length < 200)) reportInteractionError("Answer form", interaction, error);
      if (!interaction.replied) void buttonErrorText(interaction, error, "Could not save the answer.").then((content) => interaction.reply({ content, flags: MessageFlags.Ephemeral })).catch(() => undefined);
    });
    return;
  }
  if (interaction.isModalSubmit() && interaction.customId.startsWith(CRAFT_PREFIX)) {
    await handleCraftModal(interaction).catch((error: unknown) => reportInteractionError("Craft form", interaction, error));
    return;
  }
  if (interaction.isModalSubmit() && interaction.customId.startsWith(`${DUNGEON_GUIDE_PREFIX}create`)) {
    await handleDungeonGuideModal(interaction).catch((error: unknown) => {
      reportInteractionError("Dungeon group form", interaction, error);
      void buttonErrorText(interaction, error, "Could not post the dungeon group.").then(async (content) => {
        if (interaction.deferred) await interaction.editReply({ content });
        else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral });
      }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isModalSubmit() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(FINDER_RAID_PREFIX)) {
    try {
      if (interaction.isModalSubmit()) await handleFinderRaidModal(interaction);
      else await handleFinderRaidSelect(interaction);
    } catch (error) {
      reportInteractionError("Group finder raid", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not post the raid.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(BANK_REQUEST_PREFIX)) {
    await handleBankRequestButton(interaction).catch((error: unknown) => reportInteractionError("Bank request button", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(BANK_HOLD_PREFIX)) {
    await handleBankHoldButton(interaction).catch((error: unknown) => reportInteractionError("Bank upload review button", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(OFFER_PREFIX)) {
    await handleOfferButton(interaction).catch((error: unknown) => reportInteractionError("Craft offer button", interaction, error));
    return;
  }
  if (interaction.isStringSelectMenu() && (interaction.customId.startsWith(`${CRAFT_PREFIX}askwho:`) || interaction.customId === `${CRAFT_PREFIX}notifypick`)) {
    await handleCraftSelect(interaction).catch((error: unknown) => reportInteractionError("Craft menu", interaction, error));
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(PROFESSION_DETAILS_PREFIX)) {
    await handleProfessionDetails(interaction).catch((error: unknown) => reportInteractionError("Profession details", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(PROFESSION_CATEGORY_PREFIX)) {
    await handleProfessionCategoryButton(interaction).catch((error: unknown) => reportInteractionError("Profession category details", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(PROFESSION_PAGE_PREFIX)) {
    await handleProfessionPage(interaction).catch((error: unknown) => reportInteractionError("Profession details page", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(CRAFT_PREFIX)) {
    await handleCraftButton(interaction).catch((error: unknown) => reportInteractionError("Craft button", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(DUNGEON_TIMELINE_PREFIX)) {
    await handleDungeonTimeline(interaction).catch((error: unknown) => reportInteractionError("Dungeon timeline", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(ACHIEVEMENT_SHARE_PREFIX)) {
    await handleAchievementShare(interaction).catch((error: unknown) => reportInteractionError("Achievement share", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(POLL_PREFIX)) {
    await handlePollButton(interaction).catch((error: unknown) => reportInteractionError("Poll button", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(WEEKLY_QUESTION_PREFIX)) {
    await handleWeeklyQuestionButton(interaction).catch((error: unknown) => reportInteractionError("Weekly question review", interaction, error));
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId === `${DUNGEON_GUIDE_PREFIX}kind`) {
    await handleDungeonGuideSelect(interaction).catch((error: unknown) => {
      reportInteractionError("Group finder menu", interaction, error);
      if (!interaction.replied) void interactionLang(interaction).then((lang) => interaction.reply({ content: tx(lang, "Could not open the group form."), flags: MessageFlags.Ephemeral })).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId === GROUP_ALERT_OPEN_ID) {
    await openGroupAlerts(interaction).catch((error: unknown) => {
      reportInteractionError("Group alerts button", interaction, error);
      if (!interaction.replied) void interactionLang(interaction).then((lang) => interaction.reply({ content: tx(lang, "Could not open your group alerts."), flags: MessageFlags.Ephemeral })).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(GROUP_ALERT_PREFIX)) {
    await handleGroupAlertComponent(interaction).catch((error: unknown) => {
      reportInteractionError("Group alerts", interaction, error);
      if (!interaction.replied) void interactionLang(interaction).then((lang) => interaction.reply({ content: tx(lang, "Could not save your group alerts."), flags: MessageFlags.Ephemeral })).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId === `${DUNGEON_GUIDE_PREFIX}create`) {
    await handleDungeonGuideButton(interaction).catch((error: unknown) => {
      reportInteractionError("Dungeon signup guide button", interaction, error);
      if (!interaction.replied) {
        void interactionLang(interaction).then((lang) => interaction.reply({ content: tx(lang, "Could not open the dungeon group form."), flags: MessageFlags.Ephemeral })).catch(() => undefined);
      }
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(DUNGEON_GROUP_PREFIX)) {
    try {
      await handleDungeonGroupButton(interaction);
    } catch (error) {
      reportInteractionError("Dungeon group button", interaction, error);
      const content = error instanceof Error && error.message.length < 200 ? error.message : tx(await interactionLang(interaction), "Could not update the group.");
      if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(RANK_ROLES_BUTTON_PREFIX)) {
    await handleRankRolesButton(interaction).catch((error: unknown) => {
      reportInteractionError("Rank roles preview", interaction, error);
      if (!interaction.replied) void interactionLang(interaction).then((lang) => interaction.reply({ content: tx(lang, "That didn't work, try again."), flags: MessageFlags.Ephemeral })).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(ROSTER_BUTTON_PREFIX)) {
    await handleRosterButton(interaction).catch((error: unknown) => {
      reportInteractionError("Roster gaps", interaction, error);
      const content = "That didn't work, try again.";
      if (interaction.replied || interaction.deferred) void interaction.editReply({ content, components: [] }).catch(() => undefined);
      else void interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(TRANSFER_PREFIX)) {
    try {
      if (interaction.isButton()) await handleTransferButton(interaction);
      else await handleTransferSelect(interaction);
    } catch (error) {
      reportInteractionError("Character move", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not do that.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isChannelSelectMenu() || interaction.isModalSubmit()) && isCoreRecruitId(interaction.customId)) {
    try {
      await handleCoreRecruit(interaction);
    } catch (error) {
      reportInteractionError("Core recruiting post", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not prepare that post.");
      if (interaction.replied || interaction.deferred) await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith(STRATEGY_PREFIX)) {
    try {
      await handleCoreStrategy(interaction);
    } catch (error) {
      reportInteractionError("Core boss plan", interaction, error);
      const content = await buttonErrorText(interaction, error, "That didn't work, try again.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) && interaction.customId.startsWith(OFFICER_PANEL_PREFIX)) {
    try {
      await handleOfficerPanel(interaction);
    } catch (error) {
      reportInteractionError("Officer panel", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not open that list.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) && interaction.customId.startsWith(OFFICER_PREFIX)) {
    try {
      if (interaction.isButton()) await handleOfficerButton(interaction);
      else if (interaction.isStringSelectMenu()) await handleOfficerSelect(interaction);
      else await handleOfficerModal(interaction);
    } catch (error) {
      reportInteractionError("Officer tools", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not apply that change.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(RAID_LEAD_PREFIX)) {
    try {
      await handleLeaderPanelButton(interaction);
    } catch (error) {
      reportInteractionError("Open raid leader panel", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not do that for this raid.");
      if (interaction.replied || interaction.deferred) await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  // Alliance raids (10.1): a partner guild's buttons on its copy of a shared raid, and the host's attendance menus.
  if (interaction.isButton() && interaction.customId.startsWith(ALLIANCE_SIGNUP_PREFIX)) {
    await handleAllianceSignupButton(interaction);
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(ALLIANCE_ATTENDANCE_PREFIX)) {
    await handleAllianceAttendanceSelect(interaction);
    return;
  }
  // Raid supplies: the Supplies button on a raid post, its item menu and its "how many" form.
  if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) && interaction.customId.startsWith(RAID_SUPPLY_PREFIX)) {
    try {
      await handleRaidSupplies(interaction);
    } catch (error) {
      reportInteractionError("Raid supplies", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not open the supplies list.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(RAID_SIGNUP_PREFIX)) {
    try {
      await handleRaidSignupButton(interaction);
    } catch (error) {
      reportInteractionError("Raid signup button", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not update your signup.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(RAID_PREF_PREFIX)) {
    try {
      await handleRaidTempRoleButton(interaction);
    } catch (error) {
      reportInteractionError("Temporary raid role switch", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not change your raid role setting.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(RAID_PREF_PREFIX)) {
    try {
      await handleRaidPrefSelect(interaction);
    } catch (error) {
      reportInteractionError("Raid class and role choice", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not save your class and role.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(RAID_LEVEL_PREFIX)) {
    try {
      await handleRaidLevelSelect(interaction);
    } catch (error) {
      reportInteractionError("Raid character choice", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not save your sign-up.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(RAID_MINE_PREFIX)) {
    try {
      await handleRaidMineSelect(interaction);
    } catch (error) {
      reportInteractionError("Raid in-game answer choice", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not save your answer.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(RAID_CLASS_PREFIX)) {
    try {
      await handleRaidClassSelect(interaction);
    } catch (error) {
      reportInteractionError("Raid class choice", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not save your class.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith(RAID_SPEC_PREFIX)) {
    try {
      await handleRaidSpecSelect(interaction);
    } catch (error) {
      reportInteractionError("Raid spec choice", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not change your spec.");
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(EP_AWARD_PREFIX)) {
    try {
      await handleEpAwardButton(interaction);
    } catch (error) {
      reportInteractionError("EP award button", interaction, error);
      const content = await buttonErrorText(interaction, error, "Could not record the EP award.");
      if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isModalSubmit() && interaction.customId.startsWith(APPLY_PREFIX)) {
    await handleApplyModal(interaction).catch((error: unknown) => reportInteractionError("Application form", interaction, error));
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(WEB_APPLY_PREFIX)) {
    await handleWebApplicationButton(interaction, prismaWebStore(prisma)).catch(async (error: unknown) => {
      reportInteractionError("Website application button", interaction, error);
      if (!interaction.replied) await interaction.reply({ content: "Could not save this answer, try again. / Réponse non enregistrée, réessaie.", flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(APPLY_PREFIX)) {
    await handleApplyButton(interaction).catch(async (error: unknown) => {
      reportInteractionError("Application button", interaction, error);
      const content = error instanceof Error ? error.message : "Impossible d'ouvrir ta candidature.";
      if (interaction.replied || interaction.deferred) await interaction.editReply({ content, components: [] }).catch(() => undefined);
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    });
    return;
  }
  if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isRoleSelectMenu()) && interaction.customId.startsWith(SELF_MENU_PREFIX)) {
    try {
      await handleSelfMenu(interaction, await selfRoleLanguage(interaction.guild));
    } catch (error) {
      reportInteractionError("Class and raid role menu", interaction, error);
      const roleFailure = tx(await interactionLang(interaction), "Could not update that role. Please try again or contact an officer.");
      if (interaction.deferred || interaction.replied) await interaction.editReply({ content: roleFailure, components: [] }).catch(() => undefined);
      else await interaction.reply({ content: roleFailure, flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
    return;
  }
  if (interaction.isButton() && interaction.customId.startsWith(SELF_ROLE_PREFIX)) {
    try {
      await handleSelfRoleButton(interaction);
    } catch (error) {
      reportInteractionError("Self-role button", interaction, error);
      if (!interaction.replied) {
        const roleFailure = tx(await interactionLang(interaction), "Could not update that role. Please try again or contact an officer.");
        if (interaction.deferred) {
          await interaction.editReply({ content: roleFailure }).catch(() => undefined);
        } else {
          await interaction.reply({ content: roleFailure, flags: MessageFlags.Ephemeral }).catch(() => undefined);
        }
      }
    }
    return;
  }
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === OWNER_CONSOLE_COMMAND) {
    await executeOwnerConsole(interaction, ownerConsole, () => botOwnerId(client), prismaSupporterStore(prisma), supporterCodeTools(prisma)).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  if (interaction.commandName === OWNER_PREVIEWS_COMMAND) {
    await executeOwnerPreviews(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  if (interaction.commandName === OWNER_BOARDS_COMMAND) {
    await executeOwnerBoards(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  if (interaction.commandName === OWNER_RAID_KILLS_COMMAND) {
    await executeOwnerRaidKills(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  if (interaction.commandName === OWNER_PROBES_COMMAND) {
    await executeOwnerProbes(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  if (interaction.commandName === OWNER_SEASON_COMMAND) {
    await executeOwnerSeason(interaction).catch((error: unknown) => replyWithCommandError(interaction, error));
    return;
  }
  // /character privacy action:delete (was /delete-my-data), with the same error report as before.
  if (interaction.commandName === "character" && interaction.options.getSubcommandGroup(false) === null && interaction.options.getSubcommand(false) === "privacy" && interaction.options.getString("action") === "delete") {
    await executeDeleteMyData(interaction, error => reportInteractionError("Delete my data", interaction, error));
    return;
  }
  const found = resolveCommand(commands, interaction);
  const handler = found.handler ?? handlers.get(found.legacy);
  if (!handler) {
    await interaction.reply({ content: tx(await interactionLang(interaction), "That command is not available."), flags: MessageFlags.Ephemeral });
    return;
  }
  try {
    await handler(found.merged ? legacyView(interaction, found.legacy, found.sub) : interaction);
  } catch (error) {
    await replyWithCommandError(interaction, error);
  }
}

// Replaces the server's whole command list: the full set, or Guilded Lite's (commands/lite.ts).
// The bot owner's commands exist only in the owner's own server (OWNER_CONSOLE_GUILD_ID, services/owner-commands.ts),
// never in a guild's community: registering here also removes them from any server that had them before.
const ownerCommandJson = () => [ownerSeasonCommand, ownerPreviewsCommand, ownerProbesCommand, ownerRaidKillsCommand, ownerBoardsCommand, ownerConsoleCommand].map((command) => command.toJSON());
async function registerCommands(guildId: string, body: unknown[] | null = commands.map((command) => command.toJSON())): Promise<void> {
  const full = withOwnerCommands(guildId, body, config.OWNER_CONSOLE_GUILD_ID, ownerCommandJson());
  if (!full) return;
  const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, guildId), { body: withClassChoices(full, await serverClasses(prisma, guildId)) });
}

onServerClassesChanged(async (guildId) => {
  const body = commandSetFor(hostedPilot.tier(guildId), commands);
  if (body) await registerCommands(guildId, body);
});

// Commands are per-guild, so every server the bot is in needs them registered.
// The outcome is shown on /health (commandRegistration) for deploy/update.sh.
async function registerCommandsEverywhere(): Promise<void> {
  commandRegistration.start();
  const guildIds = new Set<string>([config.DISCORD_GUILD_ID, config.OWNER_CONSOLE_GUILD_ID, ...client.guilds.cache.keys()]);
  for (const guildId of guildIds) {
    const body = commandSetFor(hostedPilot.tier(guildId), commands);
    if (!body && guildId !== config.OWNER_CONSOLE_GUILD_ID) continue;
    await registerCommands(guildId, body).catch((error: unknown) => {
      console.warn(`Command registration failed for guild ${guildId}`, error);
      commandRegistration.failed(guildId, error);
      void errorReportService.report(client, error, { source: "Command registration", guildId, guildName: client.guilds.cache.get(guildId)?.name, operation: "commands.register" });
    });
  }
  commandRegistration.finish();
  await registerUserInstallCommands();
}

// 10.1: the one global command (/guilded profile and runs), for people who add Guilded to their own Discord account. A global PUT replaces
// only the application's global commands (server commands above are untouched). A failure (for example User Install still off in the
// Developer Portal) is logged and reported but never counted on /health, so it cannot hold a deploy.
async function registerUserInstallCommands(): Promise<void> {
  try {
    const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
    await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: [anywhereCommand.toJSON()] });
  } catch (error) {
    console.warn("User-install command registration failed", error);
    void errorReportService.report(client, error, { source: "User-install command registration", operation: "commands.register-global" });
  }
}

const pilotRequests = createPilotRequests(client, { enabled: hostedPilot.enabled, allows: hostedPilot.allows, replace: replacePilotApprovals, approved: () => hostedPilot.guildIds,
  liteLimit: config.HOSTED_LITE_LIMIT, replaceLite: replacePilotLite,
  activate: async guild => { await registerCommands(guild.id); await greetNewGuild(guild, false, false); },
  demote: async guild => { const lite = commandSetFor("lite", commands); if (lite) await registerCommands(guild.id, lite).catch(reportJobError("Registering Lite commands after demotion", { guildId: guild.id, guildName: guild.name })); },
  welcome: guild => welcomeApprovedOwner(client, guild), warnIdle: guild => warnIdleLite(client, guild),
  autoApprove: { days: config.HOSTED_AUTO_APPROVE_DAYS, members: config.HOSTED_AUTO_APPROVE_MEMBERS, instant: config.HOSTED_AUTO_APPROVE_INSTANT,
    // Settings exist after any command; the bot-guide channel only after /setup start.
    ready: async id => Boolean(await prisma.guildSettings.findFirst({ where: { guild: { discordId: id }, guideChannelId: { not: null } }, select: { guildId: true } })) } });
const ownerConsole = createOwnerConsole({ db: prisma, client, homeGuildId: config.OWNER_CONSOLE_GUILD_ID, ownerId: () => botOwnerId(client),
  tier: id => hostedPilot.tier(id), setTier: (id, tier) => pilotRequests.setTier(id, tier), remove: (id, name) => pilotRequests.remove(id, name), version: JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version as string, tools: consoleTools });
await client.login(config.DISCORD_TOKEN);
