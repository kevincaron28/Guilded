import { createLinkedSignIns, linkedSignInConfig, prismaLinkedSignInStore } from "./services/linked-signins.js";
import { autoApplyMark, resumeWaitingImports, type WaitingImport } from "./services/import-resume.js";
import { clearPendingRunPosts, notePendingRunPosts, settlePendingRunPosts } from "./services/pending-run-posts.js";
import { createPugWeb } from "./services/pug-web.js";
import { createWebGroupFinder, prismaWebGroupFinder, withGroupFinderLink } from "./services/web-group-finder.js";
import { createWebMemberGuild, prismaWebMemberGuild } from "./services/web-member-guild.js";
import { issueDuelChallenge } from "./services/duel-integrity.js";
import { charactersMeSection, meCharacterList } from "./services/me-characters.js";
import { createMeCharacterActions } from "./services/me-character-actions.js";
import { meSection, type MeSectionInput } from "./services/me-layout.js";
import { revokeCompanionCredential } from "./services/companion-revoke.js";
import { credentialBySecret, renewCompanionCredential } from "./services/companion-renew.js";
import { allowMobileReport, mobileReportText } from "./services/mobile-app-report.js";
import { addCounts, allowCount, parseCounts } from "./services/trash-pull-counter.js";
import { createErrorReportService } from "./services/error-report.js";
import { createDatabaseCheck } from "./services/database-health.js";
import { apiRoute, createApiFailureReporter } from "./services/api-failure-report.js";
import { feedDays, guildFeedFor } from "./services/mobile-guild-feed.js";
import { guildRosterFor } from "./services/mobile-guild-roster.js";
import { bankRequestFor, guildBankFor } from "./services/mobile-guild-bank.js";
import { raidLootFor } from "./services/mobile-raid-loot.js";
import { attendanceView, createRaidFromTemplate, manageRaid, raidTemplatesFor } from "./services/mobile-raid-manage.js";
import { cancelCraftRequestFor, craftingFor, requestCraftFor } from "./services/mobile-crafting.js";
import { MobileCredentialUnknown, configureMobileDevice, mobileDeviceStatus, retireMobileDevice } from "./services/mobile-alerts.js";
import { officerRaidRoster, sendOfficerReminder } from "./services/mobile-raid-officer.js";
import { currentGuildScope, guildScopeOf, guildWhere, loadGuildScope, runInGuildScope, withGuildScope } from "./services/guild-scope.js";
import { hostedPilot } from "./hosted-pilot.js";
import { findMobileRoute } from "./mobile-v1/index.js";
import { assertForeverEdition, EDITION_LABELS, GameEditionError, gameEditionOf } from "./services/game-edition.js";
import { withEdition } from "./services/edition-context.js";
import { runSeasonTitles, type ClosedSeasons } from "./services/season-titles.js";
import { addonName } from "./services/addon-name.js";
import { characterKey, realmKey } from "../companion/character-identity.mjs";
import { relayProfessions } from "./services/profession-relay.js";
import { createLinkedRolesWeb } from "./services/linked-roles-web.js";
import { createSheetCreateWeb } from "./services/sheet-create-web.js";
import { googleOAuthConfig } from "./services/sheet-create.js";
import { sheetsClientFromEnv } from "./services/google-sheets.js";
import { retiredAvailabilityRoute, retiredPicturesRoute, retiredToolsRoute } from "./services/retired-pages.js";
import { createGankLogWeb, loadGankLogView } from "./services/gank-log-web.js";
import { autoLinkUnclaimed } from "./services/character-autolink.js";
import { linkUploaderCharacters, repairMissingLinks } from "./services/upload-linking.js";
import { laterSplitPart, uploadPart } from "./services/upload-part.js";
import { guildDataDigest, isRepeatGuildData, isRepeatUpload, rememberAppliedUpload, rememberGuildData, runUploadLanes, uploadRepeatKey, type UploadStep } from "./services/upload-repeat.js";
import { linkedCharacterCount, scheduleLinkedCharacters } from "./services/companion-link-dm.js";
import { hasPermission } from "./permissions.js";
import { claimOffer, offerByDm, offerByDmToUsers, offersFor, snoozeOffer } from "./services/device-claim-offer.js";
import { companionMe } from "./services/companion-me.js";
import { albumFor } from "./services/companion-album.js";
import { makeMainFor, mePromotionFor, meCharactersFor, unlinkFor } from "./services/me-api.js";
import { mySignupsFor, signUpFor } from "./services/mobile-raid-signup.js";
import { raidRecapFor } from "./services/mobile-raid-recap.js";
import { createDailyWorldWeb, dailyRunFor, submitDailyRun, versionOf } from "./services/daily-run.js";
import { reserveFor } from "./services/mobile-reserve.js";
import { createRaidService } from "./services/raid.js";
import { applyWorldPvpUpload, parseWorldPvpUploads } from "./services/world-pvp.js";
import { applyPvpEvents, parsePvpEvents } from "./services/world-pvp-events.js";
import { applyHardcoreUpload, parseHardcoreUpload } from "./services/hardcore.js";
import { applyDeviceMemberLanes } from "./services/device-member.js";
import { applyRaidKills, applyRaidLockouts, applyRaidPulls, createRaidProgressWeb, parseRaidKills, parseRaidLockouts, parseRaidPulls, setRaidBossAlert } from "./services/raid-progress.js";
import { createLevelBoardWeb } from "./services/public-levels.js";
import { scheduleBgLadderRefresh } from "./services/pvp-board-refresh.js";
import { applyGuildMapUpload, guildMapFor, parseGuildMapUpload, setMapSharing } from "./services/guild-map.js";
import { liveNewsFeed } from "./services/news-feed.js";
import { updateProfessionDirectory } from "./services/profession-directory.js";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { CoopRelay } from "./services/coop-relay.js";
import { TrashPullHub } from "./services/trash-pull-hub.js";
import { recallFromEnv } from "./services/play-games-recall.js";
import { PrismaStore } from "./services/trash-pull-store.js";
import { acceptWebSocket } from "./services/ws-lite.js";
import { createHash } from "node:crypto";
import { config } from "./config.js";
import { createDevicePages, prismaDeviceStore } from "./services/companion-devices.js";
import { memberLinkStatus } from "./services/link-status.js";
import { prisma } from "./database.js";
import { createAddonImportService } from "./services/addon-import.js";
import { createEpgpService } from "./services/epgp.js";
import { dungeonBoardCache, invalidateDungeonBoard } from "./services/dungeon-board-cache.js";
import { nextRaidRoster } from "./services/raid-roster.js";
import { maySeeRaid, raidViewers } from "./services/core-privacy.js";
import { itemInsights } from "./services/item-insights.js";
import { refreshCoreLoot } from "./services/core-loot.js";
import { lootRulesForAddon } from "./services/loot-rules-export.js";
import { cancelledRaidsForAddon, upcomingRaidsForAddon } from "./services/calendar-sync.js";
import { groupPostResults, groupsForAddon } from "./services/finder-addon.js";
import { raidCheckForAddon } from "./services/raid-check-addon.js";
import { fairBenchForAddon } from "./services/fair-bench-addon.js";
import { raidSupplies, suppliesForAddon } from "./services/raid-supplies.js";
import { goldCandleData } from "./services/goldcandle-prices.js";
import { publicRaids } from "./services/public-raids.js";
import { createPlayerProfiles, prismaProfileStore } from "./services/player-profiles.js";
import { createAchievementsWeb } from "./services/achievements-web.js";
import { createGuildDirectory, prismaGuildDirectoryStore } from "./services/guild-directory.js";
import { calendarEventsWithin, discordCalendarEvents, mergeCalendarEvents } from "./services/discord-calendar.js";
import { createAuditService } from "./services/audit.js";
import { announceDungeonRuns, followUpImport } from "./services/import-followup.js";
import { applyAttempts, applyFailureLogLine, applyFailureText, applyWithRetry, classifyApplyFailure, type ApplyFailure } from "./services/import-apply-failure.js";
import { exchangeCharacterPairingCode, findPairingServer, hashCompanionSecret, issueMemberCredential } from "./services/character-pairing.js";
import { linkVerifiedCharacters, tellVerified } from "./services/character-verify.js";
import { tellLinkConflicts } from "./services/link-conflict-dm.js";
import { applyGuildmateRelay } from "./services/guildmate-relay.js";
import { applyGuildData } from "./services/guild-data.js";
import { postToLogChannel } from "./services/housekeeping.js";
import { promptDepartures } from "./services/do-not-invite-flow.js";
import { dniNamesForGuild } from "./services/do-not-invite.js";
import { announcePromotions } from "./services/promotion.js";
import { applyGuildBank } from "./services/guild-bank.js";
import { holdBankUpload, postBankHoldNotice } from "./services/guild-bank-hold.js";
import { serverKnowsWowGuild } from "./services/wow-guilds.js";
import { RETRY_OUTCOME, saveRunReceipts } from "./services/dungeon-import.js";
import { retryWriteConflict, serializeByKey } from "./services/transaction-retry.js";
import { alertLowStock, bankForAddon, parseAddonBankRequests, postRequestCard } from "./services/guild-bank-member.js";
import { createBankService } from "./services/bank.js";
import { reserveRequestsForAddon } from "./services/reserve-requests.js";
import { applyOrderActions, applyOrderRequests, craftOrdersForAddon, parseAddonOrderActions, parseAddonOrderRequests, unpostedGameRequests } from "./services/craft-orders.js";
import { applyBoardVotes, applyRelayedBoardVotes, boardEnabled, createBoardService, parseAddonBoardPosts, parseAddonBoardVotes } from "./services/guild-board.js";
import { asLang } from "./i18n.js";
import { LEFT_SERVER_CODE, leftServerRetrySeconds, leftServerText } from "./services/bot-left-server.js";
import { serveCompanionWeb } from "./services/companion-redirect.js";
import { createGuildPageServer, loadGuildPageView } from "./services/guild-page.js";
import { publicKeystones } from "./services/keystone-board.js";
import { createGuildRecapLookup } from "./services/guild-page-recap.js";
import { weeklyReport } from "./services/weekly-report.js";
import { weeklyRecapExtras } from "./services/weekly-recap-data.js";
import { hiddenLookup } from "./services/profile-privacy.js";
import type { Client } from "discord.js";
import { BotLeftServer, CompanionUnavailable, companionAccess, personalSnapshot } from "./services/companion-access.js";
import { createMemberData, memberDataStore } from "./services/member-data.js";
import { createPrivacyWeb } from "./services/profile-privacy-web.js";
import { deleteMyDataByCredential } from "./services/data-deletion.js";
import { promotionForAddon } from "./services/promotion-feed.js";
import { readFileSync } from "node:fs";
import { ZodError } from "zod";
import { addonCharacterSchema } from "./integrations/addon.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { RECEIPT_CARD_RUNS, runCardsOf } from "./services/dungeon-card.js";
import { roleBoardsForAddon, roleGradesOf, roleWaitsOf, withGrades, type RunGrade } from "./services/role-grades.js";
import { enemiesForAddon } from "./services/enemy-list.js";
import { createRoleBoardWeb } from "./services/role-board-web.js";
import { GAME_ON_HOLD_NOTE, POE_TRACKING_ENABLED } from "../companion/active-games.mjs";
import { createPoeMappingService, poeAreaName, PoeMappingError } from "./services/poe-mapping.js";
import { notify } from "./services/notify.js";
import { allowManageWrite, createCompanionManage, ManageError } from "./services/companion-manage.js";
import { createCompanionHub } from "./services/companion-hub.js";
import { baselineAchievements } from "./services/achievement-announce.js";
import { setupChecks } from "./services/setup-status.js";
import { syncCoreRoster } from "./services/raid-core.js";
import { createWebApp, isWebPath, webFormLimit, type WebRoute } from "./services/web-app.js";
import { guildDashboardAccess } from "./services/guild-dashboard-access.js";
import { feedAccess, recentSnapshots, statsCsv, MAX_FEED_DAYS } from "./services/stat-snapshots.js";
import { collectionFor, craftCard, openPack, tcgAllowed, TcgError } from "./services/tcg-store.js";
import { markSeenInApp } from "./services/tcg-presence.js";
import { DUEL_ROUTES, handleDuelRoute } from "./services/tcg-duel-api.js";
import { cancelTrade, confirmTrade, editTrade, getTrade, listTrades, offerTrade, setTradingOff, tradableCards, tradePartners } from "./services/tcg-trade.js";
import { concedeMatch, getMatch, isAiLevel, isClassKey, listMatches, parseIntent, pveProgress, startMatch, submitIntent } from "./services/tcg-match.js";
import { announceOrderChanges, postCraftRequest } from "./commands/craft-board.js";
import { webAuthConfig } from "./services/web-auth.js";
import { prismaWebStore } from "./services/web-store.js";
import { prismaSupporterStore, supporterStatusFor } from "./services/supporters.js";
import { KOFI_MAX_BODY, KOFI_PATH } from "./services/kofi-webhook.js";
import { cleanLedger, ledgerByKey, saveLedger } from "./services/market-ledger.js";
import { cleanSharedUpload, sharedResponse, shareGuildPrices } from "./services/goldcandle-guild-prices.js";
import { createKofiWebhook } from "./services/kofi-webhook-live.js";
import { createSupporterWeb } from "./services/supporter-web.js";
import { supporterCodeTools } from "./services/supporter-codes-live.js";
import { postWebApplication } from "./services/recruitment-discord.js";
import { refreshSeasonCalendar } from "./services/season-calendar.js";
import { createLeaderboardPages, guildDungeonSummary, prismaLeaderboardStore } from "./services/public-leaderboard.js";
import { createLandingSnapshots, defaultLandingSnapshotDir } from "./services/landing-snapshot.js";
import { prismaYourGuildSlugs, withBoardSnapshot, withYourGuild } from "./services/board-extras.js";
import { exchangePersonalCode, isPersonalCode, issuePersonalCredential, personalAccess, prismaPersonalStore } from "./services/personal-pairing.js";
import { claimDevice, DEVICE_FEATURES, DEVICE_LIMITS, networkKey, DeviceError, deviceFor, handleDeviceUpload, memberForCredential, pickServer, prismaInstallStore, registerDevice, windowLimiter } from "./services/companion-device.js";
import { loadOfficialWindows } from "./services/official-seasons.js";
import { companionSignInRoute, createCompanionSignIn } from "./services/companion-signin.js";
import { guildMembership, splitStrangerRuns, withOwnNames } from "./services/guild-participants.js";
import { recordHealthReport } from "./services/sync-health.js";
import { carrySignedGroupRuns, runIds } from "./services/relay-public.js";
import { applyCarriedRecords, ownCarrierKeys } from "./services/carried-records.js";
import { recordGlobalDuels } from "./services/duel-global.js";
import { storeClientProbes } from "./services/client-probes.js";
import { ingestPublicRuns, ownPlayersFilter, pickScoreCharacter, PUBLIC_LIMITS, prismaPublicRunStore, PublicUploadError } from "./services/public-runs.js";
import { publicAddonBoard } from "./services/public-addon-board.js";
import { publicSeasons } from "./services/public-score.js";
import { inviteListForAddon, pendingInvites } from "./services/invite-queue.js";
import { applyInviteReports, parseInviteReports } from "./services/invite-expiry.js";
import { backCheckInvites, completeInvitesFromRoster } from "./services/invite-channel.js";
import { prelinkInvitedCharacters, tellPrelinked } from "./services/invite-prelink.js";
import { MIN_PROTOCOL, PROTOCOL_VERSION, clientVersionSummary, compatFields, noteClientVersion } from "./compat.js";
import { COMPANION_FEATURES, acceptsGzip, markGuildChanged, standingsFeed, type FeedParts } from "./services/standings-feed.js";
import type { Guild as PrismaGuild } from "./generated/prisma/client.js";
import { createStandingsAuthCache } from "./services/standings-auth-cache.js";
import { commandRegistration } from "./services/command-registration.js";
import { deriveSealKey } from "./services/run-challenge.js";
import { readBackupHeartbeat } from "./services/backup-heartbeat.js";
import { ownerLogTarget } from "./services/owner-log-target.js";
import { createCharacterPortraits, defaultPortraitDir, type CharacterPortraits } from "./services/character-portrait.js";
import { createCharacterSheets, defaultSheetDir, type CharacterSheets } from "./services/armory-profile.js";
import { armoryClientFromEnv } from "./services/blizzard-armory.js";

/** Blizzard character pictures for website character pages (one cache, made on first use; by character id only, no Battle.net call). */
let figureCache: CharacterPortraits | undefined;
const characterFigures = () => figureCache ??= createCharacterPortraits({ cacheDir: defaultPortraitDir() });
/** Armory character sheets (gear, talents, stats) for the same pages; nothing without the bot's Battle.net app. */
let sheetCache: CharacterSheets | undefined;
const characterSheets = () => sheetCache ??= createCharacterSheets({ cacheDir: defaultSheetDir(),
  client: armoryClientFromEnv({ BATTLENET_CLIENT_ID: config.BATTLENET_CLIENT_ID, BATTLENET_CLIENT_SECRET: config.BATTLENET_CLIENT_SECRET }) });
const BOT_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version as string;

const importService = createAddonImportService(prisma);

/** After an upload: link the characters people asked to be invited as (invite-prelink.ts), tell them, never fail the upload. */
async function prelinkAfterUpload(client: Client, database: typeof prisma, guild: { id: string; discordId: string }, seen: Parameters<typeof prelinkInvitedCharacters>[2]): Promise<void> {
  try {
    const results = await prelinkInvitedCharacters(database, guild.id, seen);
    // A name asked for in the invite channel that someone else holds waits for the officers (queueNamedClaim): tell them now.
    const settings = await database.guildSettings.findUnique({ where: { guildId: guild.id }, select: { language: true } });
    await tellLinkConflicts(client, database, guild, asLang(settings?.language));
    if (!results.length) return;
    markGuildChanged(guild.id);
    const language = await database.guildSettings.findUnique({ where: { guildId: guild.id }, select: { language: true } });
    await tellPrelinked(client, guild.discordId, language?.language, results);
  } catch (error) { console.warn("Invite pre-link failed", error); }
}

/**
 * (9.4 T1.3) How long a companion should wait after a 503: 15 to 45 seconds, different for every answer. After a restart every
 * companion failed at once and came back on the same schedule; the spread, with the companion's own jitter, breaks that herd.
 */
export function retryAfterSeconds(random: () => number = Math.random): number {
  return 15 + Math.min(30, Math.floor(Math.max(0, random()) * 31));
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...(status === 503 && !response.hasHeader("retry-after") ? { "retry-after": String(retryAfterSeconds()) } : {}) });
  response.end(JSON.stringify(body));
}

/** Guild-only answers (the guildmate map): never stored by a cache or proxy. */
function privateJson(response: ServerResponse, body: unknown): void {
  response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" });
  response.end(JSON.stringify(body));
}

/** The request was answered with "the bot is no longer in this server" (services/bot-left-server.ts). */
const LEFT_SERVER_ANSWERED = "left-server-answered" as const;

const standingsAuth = createStandingsAuthCache<{ guild: PrismaGuild; access: NonNullable<Awaited<ReturnType<typeof companionAccess>>>; phone: boolean }>();

import { allowCompanionRevocation, wellFormedCredential, clientAddress, isLockedOut, recordFailure, BodyTooLargeError, readBody } from "./companion-api-guard.js";
export { allowCompanionRevocation, wellFormedCredential, clientAddress, isLockedOut, recordFailure, resetFailures, BodyTooLargeError, readBody } from "./companion-api-guard.js";


const auditService = createAuditService(prisma);
const manage = createCompanionManage(prisma);
const hub = createCompanionHub(prisma, { baselineAchievements: (guildId) => baselineAchievements(prisma, guildId) });
// Public guild pages (/g/<slug>/): read-only HTML, no pairing needed.
// A guild that publishes its runs also shows its members' top scores, recent runs and records there.
const guildPageRuns = prismaLeaderboardStore(prisma, (id) => hostedPilot.allows(id), { hideProfiles: true });
// The last raid week on the guild page (roadmap WP6): the weekly recap's own data, kept an hour per guild; names only for guilds that publish runs.
const recapHidden = hiddenLookup(prisma);
const guildRecaps = createGuildRecapLookup({
  report: (guildId, now) => weeklyReport(prisma, guildId, now),
  records: (guildId, start, end) => weeklyRecapExtras({ dungeonHighlight: prisma.dungeonHighlight }, guildId, start, end, end).then((extras) => extras.records ?? []),
  hidden: () => recapHidden.get()
});
// What officers turned on, plus the week's recap: the guild's leaderboard page shows it too (one page per guild, 31 Dec 2026).
const loadGuildSections = async (slug: string) => {
  const view = await loadGuildPageView(prisma, slug, (id) => hostedPilot.allows(id));
  if (view?.guildId) view.recap = await guildRecaps.get(view.guildId, Boolean(view.dungeonPage)).catch((error: unknown) => { console.warn("Guild page weekly recap failed:", error); return null; });
  if (view?.dungeonPage && view.guildId && view.edition === "retail") {
    view.keystones = await publicKeystones(prisma, view.guildId, () => recapHidden.get()).catch((error: unknown) => { console.warn("Guild page Mythic+ section failed:", error); return null; });
  }
  return view;
};
const guildPages = createGuildPageServer(async (slug) => {
  const view = await loadGuildSections(slug);
  if (view?.dungeonPage && view.guildId) {
    const guildId = view.guildId;
    view.dungeons = await withEdition(gameEditionOf({ gameEdition: view.edition ?? "forever" }), async () => guildDungeonSummary(guildPageRuns, guildId, await loadOfficialWindows(prisma)))
      .catch((error: unknown) => { console.warn("Guild page dungeon section failed:", error); return null; });
  }
  return view;
});

// The website's signed-in pages (/auth/, /recruitment/, /me/, /leaderboards/), served through the Worker.
async function readForm(request: IncomingMessage, path: string): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk);
    if (size > webFormLimit(path)) throw new BodyTooLargeError("Form is too large.");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}
const headerOf = (request: IncomingMessage, name: string) => { const value = request.headers[name]; return Array.isArray(value) ? value[0] : value; };

const personalStore = prismaPersonalStore(prisma);
const publicRuns = prismaPublicRunStore(prisma);
// Personal companions' public-run uploads, per account and hour (on top of the per-run limit).
const publicUploads = new Map<string, number[]>();
export function allowPublicUpload(accountId: string, now = Date.now()): boolean {
  const recent = (publicUploads.get(accountId) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= PUBLIC_LIMITS.requestsPerHour) { publicUploads.set(accountId, recent); return false; }
  publicUploads.set(accountId, [...recent, now]);
  if (publicUploads.size > 5_000) publicUploads.delete(publicUploads.keys().next().value!);
  return true;
}

// Zero-setup companion (docs/ZERO_SETUP_COMPANION.md): device keys without Discord sign-in, rate-limited
// per IP and per device. Their uploads only ever store reported characters (companion-device.ts).
const mobileReports = createErrorReportService(prisma);
const deviceRegistrations = windowLimiter(DEVICE_LIMITS.registrationsPerIpPerHour, 3_600_000);
const deviceUploadsPerDevice = windowLimiter(DEVICE_LIMITS.uploadsPerDevicePerHour, 3_600_000);
// New reported names per network and server (networkKey|Guild id), over every device key of that network: one network cannot fill a server.
const deviceNewCharacters = windowLimiter(DEVICE_LIMITS.newCharactersPerNetworkPerGuildPerDay, 86_400_000, 20_000);
const deviceUploadsPerIp = windowLimiter(DEVICE_LIMITS.uploadsPerIpPerHour, 3_600_000);
// (9.3.1) Runs-only uploads (a parked guild's runs) have their own hourly budget, so they never use up the loaded guild's.
const deviceRunsOnlyPerDevice = windowLimiter(DEVICE_LIMITS.runsOnlyPerDevicePerHour, 3_600_000);
const deviceHeader = (request: IncomingMessage) => headerOf(request, "x-companion-device");

// The companion's "Sign in with Discord" (7.2): pending requests, shared by the page and the API.
const companionSignIn = createCompanionSignIn();
const signInStarts = new Map<string, number[]>();
export function allowSignInStart(address: string, now = Date.now()): boolean {
  const key = networkKey(address);
  const recent = (signInStarts.get(key) ?? []).filter((at) => now - at < 3_600_000);
  if (recent.length >= 30) { signInStarts.set(key, recent); return false; }
  signInStarts.set(key, [...recent, now]);
  if (signInStarts.size > 5_000) signInStarts.delete(signInStarts.keys().next().value!);
  return true;
}

// Approved servers the bot is in, where this Discord user is a member right now.
async function signInServers(client: Client | undefined, discordUserId: string) {
  if (!client?.isReady()) return [];
  const guilds = await prisma.guild.findMany({ select: { id: true, discordId: true, name: true, gameEdition: true, wowSpace: { select: { memberRoleId: true } } } });
  const found: { discordId: string; name: string; wowGuildId: string; gameEdition: string }[] = [];
  for (const guild of guilds) {
    if (!hostedPilot.allows(guild.discordId)) continue;
    const discordGuild = client.guilds.cache.get(guild.discordId);
    // Cache when the gateway already has this member. The chosen server is
    // checked again with a fresh fetch before a credential is issued.
    const member = discordGuild ? await discordGuild.members.fetch({ user: discordUserId }).catch(() => null) : null;
    if (member && (!guild.wowSpace?.memberRoleId || member.permissions.has("Administrator") || member.roles.cache.has(guild.wowSpace.memberRoleId))) found.push({ discordId: guild.discordId, wowGuildId: guild.id, gameEdition: guild.gameEdition, name: `${discordGuild!.name} / ${guild.name} · ${EDITION_LABELS[guild.gameEdition as keyof typeof EDITION_LABELS] ?? guild.gameEdition}` });
  }
  return found;
}

async function signInGuildCredential(client: Client | undefined, account: { discordUserId: string; username: string; displayName: string | null }, guildDiscordId: string, wowGuildId?: string, deviceName?: string) {
  if (!client || !(await signInServers(client, account.discordUserId)).some((server) => server.discordId === guildDiscordId && (!wowGuildId || server.wowGuildId === wowGuildId))) return null;
  const guild = await prisma.guild.findFirst({ where: wowGuildId ? { id: wowGuildId, discordId: guildDiscordId } : { discordId: guildDiscordId, scopeKey: "default" }, select: { id: true, wowSpace: { select: { memberRoleId: true } } } });
  if (!guild) return null;
  // One fresh lookup for the server they picked, not one per guild in the list.
  const discordGuild = client.guilds.cache.get(guildDiscordId) ?? await client.guilds.fetch(guildDiscordId).catch(() => null);
  const live = discordGuild ? await discordGuild.members.fetch({ user: account.discordUserId, force: true }).catch(() => null) : null;
  if (!live || (guild.wowSpace?.memberRoleId && !live.permissions.has("Administrator") && !live.roles.cache.has(guild.wowSpace.memberRoleId))) return null;
  const member = await prisma.member.upsert({
    where: { guildId_discordUserId: { guildId: guild.id, discordUserId: account.discordUserId } },
    create: { guildId: guild.id, discordUserId: account.discordUserId, displayName: account.displayName ?? account.username },
    update: {}
  });
  // Same rule as companionAccess: only active members get (and keep) companion access.
  if (member.status !== "ACTIVE") return null;
  return issueMemberCredential(prisma, member.id, deviceName);
}

export function createSiteApp(client?: Client) {
  const achievementsWeb = createAchievementsWeb(prisma, hostedPilot.allows);
  // The profile summary (website pick WP5) reads the leaderboards' season ranking; `leaderboards` is set below, before any request.
  const profiles = createPlayerProfiles(prismaProfileStore(prisma, hostedPilot.allows), achievementsWeb, (characters) => leaderboards.standings(characters));
  const directory = createGuildDirectory(prismaGuildDirectoryStore(prisma, (id) => hostedPilot.allows(id)));
  // One set of last good board copies (WP7): the leaderboard pages' and the Raids board's, all dropped by the leaderboard cache's clear.
  const boardSnapshots = createLandingSnapshots({ dir: defaultLandingSnapshotDir() });
  const leaderboards = createLeaderboardPages({ store: prismaLeaderboardStore(prisma, (id) => hostedPilot.allows(id), { hideProfiles: true }), personal: personalStore, calendar: () => loadOfficialWindows(prisma), refreshSeasons: () => refreshSeasonCalendar(prisma, 60_000), figures: (id) => characterFigures().figureForId(id), figureFromUrl: (url) => characterFigures().figureForUrl(url), sheets: { forName: (name) => characterSheets().forName(name), icon: (key) => characterSheets().icon(key) }, snapshots: boardSnapshots, guildSections: loadGuildSections });
  // Warm the leaderboards landing page once, about 20 s after start (so the first visitor does not pay the cold load), then keep it fresh
  // in the background: every minute while somebody asked for a leaderboard page in the last 10 minutes, else every 10 minutes (a cold load
  // takes longer than the website waits, so the first visitor after a quiet night got an error).
  let warmedAt = 0;
  const warmLeaderboards = () => { if (client && !client.isReady()) return; warmedAt = Date.now(); void leaderboards.warm().catch((error) => console.warn("Leaderboard warm-up failed", error instanceof Error ? error.message : error)); };
  setTimeout(warmLeaderboards, 20_000).unref();
  setInterval(() => { if (leaderboards.recentlyUsed() || Date.now() - warmedAt >= 10 * 60_000) warmLeaderboards(); }, 60_000).unref();
  // Season titles (season-titles.ts): who reached which score, written down every quarter of an hour. Nothing is posted anywhere.
  const closedSeasons: ClosedSeasons = new Map();
  let titlesRunning = false;
  const recordTitles = async () => {
    if (titlesRunning || client && !client.isReady()) return;
    titlesRunning = true;
    try {
      for (const pass of await withEdition("forever", () => runSeasonTitles(prisma, leaderboards.titles, new Date(), closedSeasons))) {
        if (pass.earned || pass.restored || pass.removed) console.log(`Season ${pass.season} titles${pass.final ? " (season over)" : ""}: ${pass.earned} earned, ${pass.restored} given back, ${pass.removed} taken away`);
      }
    } catch (error) { console.warn("Season titles failed", error instanceof Error ? error.message : error); } finally { titlesRunning = false; }
  };
  setInterval(() => void recordTitles(), 15 * 60_000).unref();
  const signInPage = companionSignInRoute({
    signIn: companionSignIn,
    servers: (discordUserId) => signInServers(client, discordUserId),
    issueGuild: (account, guildDiscordId, wowGuildId, deviceName) => signInGuildCredential(client, account, guildDiscordId, wowGuildId, deviceName),
    knowsGuild: async (server, guildKey) => {
      if (!server.wowGuildId) return false;
      const row = await prisma.guild.findUnique({ where: { id: server.wowGuildId }, select: { id: true, name: true } });
      return row ? (await serverKnowsWowGuild(prisma, row, guildKey))?.known === true : false;
    },
    // Officers and owners of a server may link to it before it knows their in-game guild (they are the ones who set it up).
    isOfficer: async (account, server) => {
      // Not ready (just started): fail open rather than refuse an officer; the signed upload still skips a wrong server's import.
      if (!client?.isReady()) return true;
      if (!server.wowGuildId) return false;
      const discordGuild = client.guilds.cache.get(server.discordId);
      const member = discordGuild ? await discordGuild.members.fetch({ user: account.discordUserId }).catch(() => null) : null;
      return !!member && (discordGuild!.ownerId === member.id || await withGuildScope(prisma, server.wowGuildId, async () => hasPermission(member, "officer")));
    },
    issuePersonal: async (accountId, deviceName) => (await issuePersonalCredential(personalStore, accountId, deviceName)).companionCredential
  });
  const devices = createDevicePages(prismaDeviceStore(prisma));
  const privacyWeb = createPrivacyWeb(prisma);
  const supporterWeb = createSupporterWeb({ supporters: prismaSupporterStore(prisma), codes: supporterCodeTools(prisma) });
  const linkedSignInConfig_ = linkedSignInConfig(webAuthConfig(config), config);
  const linkedSignIns = linkedSignInConfig_ ? createLinkedSignIns({ config: linkedSignInConfig_, store: prismaLinkedSignInStore(prisma) }) : null;
  const memberAccess = guildDashboardAccess(prisma, client, id => hostedPilot.allows(id), "member");
  const memberData = createMemberData(memberDataStore(prisma, memberAccess));
  // Members-only gank log and enemy list (ROADMAP E1/E2 website part, 16 Dec 2026).
  // The group finder on My Guilded (WP10, 23 Dec 2026): the phone's list and join logic, the Discord post refresh.
  const groupFinderWeb = createWebGroupFinder(prismaWebGroupFinder(prisma, client, id => hostedPilot.allows(id)));
  const gankLogWeb = createGankLogWeb(memberAccess, (guildId, now) => loadGankLogView(prisma, guildId, now));
  // Guild news, polls, activity and My week on My Guilded (WP13, 23 Dec 2026): the phone's own services, members only.
  const memberGuildWeb = createWebMemberGuild(prismaWebMemberGuild(prisma, client, memberAccess, id => hostedPilot.allows(id)));
  const routes: WebRoute[] = [retiredToolsRoute, signInPage, ...(linkedSignIns ? [linkedSignIns.route] : []), retiredPicturesRoute, retiredAvailabilityRoute, devices.route, memberData.route, gankLogWeb.route, withBoardSnapshot(createRaidProgressWeb(prisma).route, boardSnapshots), createRoleBoardWeb(prisma).route, createDailyWorldWeb(prisma).route, createLevelBoardWeb(prisma, id => hostedPilot.allows(id)).route, leaderboards.route, liveNewsFeed().route, directory.route, privacyWeb.route, supporterWeb.route, achievementsWeb.route, profiles.route, createPugWeb(prisma, id => hostedPilot.allows(id)).route, createMeCharacterActions(prisma, { client }).route, groupFinderWeb.route, memberGuildWeb.route, createLinkedRolesWeb(prisma, webAuthConfig(config)).route,
    createSheetCreateWeb(prisma, googleOAuthConfig(process.env), () => { try { return sheetsClientFromEnv(); } catch { return null; } }).route];
  // WP8 (board-extras.ts): a signed-in member's own guild rows marked on every board page; every other page passes through unchanged.
  const yourGuild = prismaYourGuildSlugs(prisma);
  const siteRoutes = routes.map((route) => withYourGuild(route, yourGuild));
  // One basic page (owner, 15 Nov 2026): your characters (read-only), connected devices, your data, recruitment card and applications.
  const meSections: MeSectionInput[] = [
    meSection({ id: "characters", group: "overview", render: withGroupFinderLink(charactersMeSection(discordUserId => memberLinkStatus(prisma, discordUserId), meCharacterList(prisma)), groupFinderWeb.meLink) }),
    gankLogWeb.meSection,
    memberGuildWeb.meSection,
    meSection({ id: "connections", group: "account", render: async ctx => `${linkedSignIns?.enabled ? await linkedSignIns.meSection(ctx) : ""}${await devices.meSection(ctx)}` }),
    // The "hide my profile" switch lives with the member's data (one basic /me/ page keeps its three sections).
    meSection({ id: "your-data", group: "account", render: async ctx => `${await memberData.meSection(ctx)}${await privacyWeb.meSection(ctx)}${await supporterWeb.meSection(ctx)}` })
  ];
  return createWebApp({
    publicRaids: now => publicRaids(prisma, hostedPilot.allows, now),
    store: prismaWebStore(prisma), auth: webAuthConfig(config), allows: (id) => hostedPilot.allows(id), routes: siteRoutes, meSections, supporters: prismaSupporterStore(prisma), ...(linkedSignIns ? { linkedSignIns } : {}),
    postApplication: (view) => view.guildId ? withGuildScope(prisma, view.guildId, () => postWebApplication(client, view)) : postWebApplication(client, view),
    tellOwner: async (text) => {
      const target = await ownerLogTarget(client ?? null);
      if (target) await target.channel.send({ content: text.slice(0, 1900), allowedMentions: { parse: [] } });
    }
  });
}

// A failed automatic import is told to the officers once an hour per cause, not on every upload.
const APPLY_FAILURE_REPEAT_MS = 60 * 60_000;
const applyFailureTold = new Map<string, number>();
export function shouldTellApplyFailure(key: string, now = Date.now()): boolean {
  const last = applyFailureTold.get(key);
  if (last !== undefined && now - last < APPLY_FAILURE_REPEAT_MS) return false;
  if (applyFailureTold.size > 500) applyFailureTold.clear();
  applyFailureTold.set(key, now);
  return true;
}

type AutoApplied = { epgp: number; discovered: number; held: number; voided: number; rejected: number };
interface AutoApplyInput { guildId: string; discordId: string; importId: string; createdBy: string; since: Date; retried: boolean; onApplied?: () => void; client?: Client | undefined }

// Applies a stored upload, then records and follows it up. `onApplied` runs once the import has
// committed: a later follow-up failure must not be reported as "not applied".
export async function autoApplyImportWith(input: AutoApplyInput): Promise<AutoApplied> {
  const result = await importService.apply(input.guildId, input.importId, input.createdBy);
  input.onApplied?.();
  // Only an import that carried dungeon runs makes the (slow to build) dungeon board stale; it is rebuilt in the background.
  if (result.dungeons?.results?.length) invalidateDungeonBoard(input.guildId);
  markGuildChanged(input.guildId);
  // The follow-up is all Discord (cards, notices, directory, boards): the response carries only the counts below.
  // (14 Dec 2026) The run posts it owes are written down first, so a restart before the follow-up ends does not lose them
  // (pending-run-posts.ts: the next start posts them).
  const pendingPosts = input.client ? await notePendingRunPosts(prisma, input.guildId, input.discordId, result.dungeons) : null;
  // The import is committed: a journal row that cannot be written must not cost its cards and notices.
  await auditService.record({
    guildId: input.guildId, actorId: input.createdBy, action: "IMPORT_APPLIED", entityId: input.importId,
    metadata: { auto: true, ...(input.retried ? { retried: true } : {}), epgpTransactionCount: result.epgpTransactions.length, readinessSnapshotCount: result.readinessSnapshots.length, discovered: result.discovery.discovered }
  }).catch((error: unknown) => console.warn(`Audit row of an applied import failed (import ${input.importId.slice(-8)})`, error));
  inGuildBackground(input.guildId, "Follow-up of an addon import", async (overCap) => {
    const discordGuild = input.client ? await input.client.guilds.fetch(input.discordId).catch(() => null) : null;
    // Settled as soon as the cards are handed over, whatever happens to the rest of the follow-up. A follow-up that fails before that
    // keeps the row, so the next start posts the cards.
    let settled = false;
    await followUpImport(discordGuild, input.guildId, result, { since: input.since, refresh: !overCap,
      onRunPosts: async (owed) => { settled = true; await settlePendingRunPosts(prisma, pendingPosts, result.dungeons, owed); } });
    if (!settled) await clearPendingRunPosts(prisma, pendingPosts);
  });
  return { epgp: result.epgpTransactions.length, discovered: result.discovery.discovered, held: result.held.rows.length, voided: result.voided, rejected: result.rejected.length };
}

// Background retries after a transient database failure (P2028 and friends), outside the upload
// request: the Worker gives up on a request after 20 seconds. One pending retry per import.
const APPLY_RETRY_DELAYS_MS = [30_000, 120_000] as const;
const pendingApplyRetries = new Set<string>();
function retryApplyLaterWith(input: Omit<AutoApplyInput, "retried" | "onApplied"> & { officer: boolean; tellOfficers: (failure: ApplyFailure, attempts: number) => Promise<void> }): void {
  if (pendingApplyRetries.has(input.importId) || pendingApplyRetries.size > 200) return;
  pendingApplyRetries.add(input.importId);
  const startedAt = Date.now();
  const run = async () => {
    let committed = false;
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, APPLY_RETRY_DELAYS_MS[0]).unref?.());
      const { attempts } = await applyWithRetry(() => autoApplyImportWith({ ...input, retried: true, onApplied: () => { committed = true; } }),
        { delaysMs: APPLY_RETRY_DELAYS_MS.slice(1) });
      console.info(`import-apply-retried import=${input.importId.slice(-8)} attempts=${attempts + 1} ms=${Date.now() - startedAt}`);
    } catch (error) {
      if (committed) { console.error("Follow-up of a retried addon import failed", error); return; }
      const failure = classifyApplyFailure(error);
      if (failure.reason === "already-applied") return; // the companion's resend got there first
      const attempts = applyAttempts(error) + 1;
      console.info(applyFailureLogLine({ guildId: input.guildId, importId: input.importId, failure, attempts, ms: Date.now() - startedAt, officer: input.officer, retriedDuplicate: false }));
      await input.tellOfficers(failure, attempts).catch((notifyError: unknown) => console.error("Officer notice for a failed import failed", notifyError));
    } finally {
      pendingApplyRetries.delete(input.importId);
    }
  };
  void run();
}

/** Applies the uploads a stopped bot left waiting (import-resume.ts): called once, shortly after the start. */
export function resumeImportsLeftWaiting(client: Client, startedAt: Date): void {
  const base = (row: WaitingImport) => ({ guildId: row.guildId, discordId: row.discordId, importId: row.id, createdBy: row.createdBy, since: row.createdAt, client });
  inBackground("Uploads left waiting by a restart", () => resumeWaitingImports(prisma, {
    startedAt,
    // The checks of a new upload (companionAccess), as things are now: a sender who left, or is no officer any more, gets nothing applied.
    mayApply: async (row) => {
      if (!hostedPilot.allows(row.discordId)) return false;
      const discordGuild = client.guilds.cache.get(row.discordId);
      const member = await discordGuild?.members.fetch({ user: row.createdBy, force: true }).catch(() => null);
      if (!member) return false;
      return withGuildScope(prisma, row.guildId, async () => {
        const memberRoleId = currentGuildScope()?.memberRoleId;
        if (memberRoleId && !member.permissions.has("Administrator") && !member.roles.cache.has(memberRoleId)) return false;
        if (!row.mark.startsWith("officer")) return true;
        const settings = await prisma.guildSettings.findUnique({ where: { guildId: row.guildId }, select: { autoApplyImports: true } });
        return !!settings?.autoApplyImports && hasPermission(member, "officer");
      });
    },
    apply: (row) => withGuildScope(prisma, row.guildId, async () => {
      const began = Date.now();
      const officer = row.mark.startsWith("officer");
      let committed = false;
      try { await runGuildApply(row.guildId, () => autoApplyImportWith({ ...base(row), retried: true, onApplied: () => { committed = true; } })); }
      catch (error) {
        if (committed) { console.error("Follow-up of an import left waiting failed", error); return; }
        const failure = classifyApplyFailure(error);
        if (failure.reason === "already-applied") return; // the companion's resend got there first
        console.info(applyFailureLogLine({ guildId: row.guildId, importId: row.id, failure, attempts: 1, ms: Date.now() - began, officer, retriedDuplicate: true }));
        // Only the journal hears it: the import stays listed for the officers (/setup import), and each start would post the same notice again.
        if (failure.transient) retryApplyLaterWith({ ...base(row), officer, tellOfficers: async () => undefined });
      }
    }),
    postRuns: async (row, results) => {
      const dungeons = { results, duplicates: 0, malformed: 0 };
      const pendingPosts = await notePendingRunPosts(prisma, row.guildId, row.discordId, dungeons);
      inGuildBackground(row.guildId, "Run cards of a replaced import", async () => {
        const discordGuild = await client.guilds.fetch(row.discordId).catch(() => null);
        const owed: string[] = [];
        await withGuildScope(prisma, row.guildId, () => announceDungeonRuns(discordGuild, dungeons, row.guildId, (runRef) => owed.push(runRef)));
        await settlePendingRunPosts(prisma, pendingPosts, dungeons, owed);
      });
    }
  }));
}

// The references the addon needs back: its own ledger entries the bot has stored (so they stop
// counting as "not sent yet"), everyone's recent ones (other officers' awards shared in game)
// and `void:<ref>` for entries reversed after a /guilded void. Not the whole guild's history.
const RECENT_REF_DAYS = 30;
const MAX_REFS = 5_000;
export async function ledgerRefsFor(database: Pick<PrismaClient, "epgpTransaction" | "character">, guildId: string, memberId: string, now = new Date()): Promise<string[]> {
  const mine = await database.character.findMany({ where: { memberId }, select: { name: true, realm: true, gameEdition: true } });
  const rows = await database.epgpTransaction.findMany({
    where: { guildId, OR: [
      { sourceRef: { startsWith: "addon:" }, createdAt: { gte: new Date(now.getTime() - RECENT_REF_DAYS * 86_400_000) } },
      ...mine.map((character) => ({ sourceRef: { startsWith: `addon:qg:${addonName(character.name, character.realm, gameEditionOf(character))}-` } }))
    ] },
    select: { sourceRef: true }, orderBy: { createdAt: "desc" }, take: MAX_REFS
  });
  const reversals = await database.epgpTransaction.findMany({
    where: { guildId, type: "REVERSAL", sourceRef: { startsWith: "reversal:" } },
    select: { sourceRef: true }, orderBy: { createdAt: "desc" }, take: 1_000
  });
  const reversedIds = reversals.flatMap((row) => row.sourceRef ? [row.sourceRef.slice("reversal:".length)] : []);
  const voided = reversedIds.length ? await database.epgpTransaction.findMany({
    where: { guildId, id: { in: reversedIds }, sourceRef: { startsWith: "addon:" } }, select: { sourceRef: true }
  }) : [];
  return [...rows.flatMap((row) => row.sourceRef ? [row.sourceRef] : []), ...voided.map((row) => `void:${row.sourceRef}`)];
}

// Loot rows the bot has recorded from addon uploads, so the companion stops resending them.
// A row not listed here (older, or held back) is simply sent again; the bot skips duplicates.
export async function lootRefsFor(database: Pick<PrismaClient, "lootAward">, guildId: string): Promise<string[]> {
  const rows = await database.lootAward.findMany({
    where: { guildId, sourceRef: { startsWith: "qg-loot:" } },
    select: { sourceRef: true }, orderBy: { awardedAt: "desc" }, take: MAX_REFS
  });
  return rows.flatMap((row) => row.sourceRef ? [row.sourceRef] : []);
}

// The public Worker aborts the origin after 20s. A cold standings read must
// finish inside that, including time spent waiting for a pool connection.
export const STANDINGS_READ_BUDGET_MS = { query: 15_000, poolWait: 3_000, workerAbort: 20_000 } as const;

/**
 * One log line per standings request (hotfix 2, 8.5): status, time, bytes, the guild as a short
 * hash, whether it was a long poll. A client that hangs up first (the companion's or the website
 * proxy's 20 s limit) is logged as "closed". Never the credential, never the Discord id itself.
 */
export function standingsTimingLine(input: { guild: string | null; status: number | "closed"; ms: number; bytes: number; wait: string | null; conditional: boolean }): string {
  const guild = input.guild ? createHash("sha256").update(input.guild).digest("hex").slice(0, 8) : "none";
  return `standings guild=${guild} status=${input.status} ms=${Math.round(input.ms)} bytes=${input.bytes} wait=${input.wait ?? 0} conditional=${input.conditional ? 1 : 0}`;
}
/**
 * The long-poll answers were 95% of the journal (one line every ~3 s). Kept: every error, every client hang-up, a slow answer (a normal
 * answer over 2 s, a long poll more than 3 s past its wait) and one healthy line per guild every ten minutes as a heartbeat.
 */
export const STANDINGS_HEARTBEAT_MS = 10 * 60_000;
const standingsHeartbeat = new Map<string, number>();
export function shouldLogStandings(input: { guild: string | null; status: number | "closed"; ms: number; wait: string | null }, now = Date.now()): boolean {
  if (input.status === "closed" || input.status >= 400) return true;
  const waitMs = Math.max(0, Math.min(15, Number(input.wait) || 0)) * 1000;
  if (input.ms > waitMs + (waitMs ? 3_000 : 2_000)) return true;
  const key = input.guild ?? "none";
  const last = standingsHeartbeat.get(key);
  if (last !== undefined && now - last < STANDINGS_HEARTBEAT_MS) return false;
  standingsHeartbeat.set(key, now);
  return true;
}
export function resetStandingsHeartbeat(): void { standingsHeartbeat.clear(); }
function logStandingsTiming(request: IncomingMessage, response: ServerResponse, url: URL, startedAt: number): void {
  let bytes = 0;
  const end = response.end.bind(response) as (...args: unknown[]) => ServerResponse;
  (response as unknown as { end: (...args: unknown[]) => ServerResponse }).end = (...args: unknown[]) => {
    const chunk = args[0];
    if (typeof chunk === "string") bytes += Buffer.byteLength(chunk);
    else if (chunk instanceof Uint8Array) bytes += chunk.byteLength;
    return end(...args);
  };
  let logged = false;
  const log = (status: number | "closed") => {
    if (logged) return;
    logged = true;
    const ms = Date.now() - startedAt;
    if (!shouldLogStandings({ guild: url.searchParams.get("guild"), status, ms, wait: url.searchParams.get("wait") })) return;
    console.info(standingsTimingLine({ guild: url.searchParams.get("guild"), status, ms, bytes, wait: url.searchParams.get("wait"),
      conditional: typeof request.headers["if-none-match"] === "string" || url.searchParams.has("since") }));
  };
  response.on("finish", () => log(response.statusCode));
  response.on("close", () => { if (!response.writableFinished) log("closed"); });
}

async function officerPromotionFeed(client: Client, guild: { id: string; discordId: string }) {
  const discordGuild = client.guilds.cache.get(guild.discordId);
  if (!discordGuild) return null;
  const edition = (await prisma.guild.findUnique({ where: { id: guild.id }, select: { gameEdition: true } }))?.gameEdition ?? "forever";
  return Promise.race([promotionForAddon(prisma, discordGuild, guild.id, edition), new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_000))]);
}

// Read-only EP/GP/PR per linked character and what goes with it. The companion writes it
// into the addon folder so /guilded standings shows the bot's numbers.
/**
 * After a raid is ended from the phone (page review 4, 22 Dec 2026): refresh its post, give the community points, post the EP proposal
 * with Approve / Cancel in the officer log channel and post next week's raid if it repeats, as /lead end does. "proposal" says where the
 * EP went: "posted", "no-channel" (no log channel set: approve with /lead award-ep) or "nothing" (nobody marked). Never throws.
 */
async function endedFromPhone(client: Client | undefined, guild: { id: string; discordId: string }, raidId: string, actorId: string, refreshPost: (raidId: string) => Promise<void>): Promise<{ proposal: "posted" | "no-channel" | "nothing" }> {
  await refreshPost(raidId);
  const { raidCommunityPoints } = await import("./services/open-raid.js");
  await raidCommunityPoints(prisma, raidId, actorId).catch((error: unknown) => console.warn("Phone app: raid community points failed", error));
  let proposal: "posted" | "no-channel" | "nothing" = "no-channel";
  try {
    const raid = await prisma.raid.findUnique({ where: { id: raidId }, select: { title: true } });
    const { epProposalMessage } = await import("./commands/ep-award.js");
    const message = await epProposalMessage(guild.id, raidId, `Ended raid **${raid?.title ?? "raid"}** from the phone app (<@${actorId}>).`);
    if (!message) proposal = "nothing";
    else {
      const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id }, select: { logChannelId: true } });
      const channel = client && settings?.logChannelId ? await (await client.guilds.fetch(guild.discordId)).channels.fetch(settings.logChannelId).catch(() => null) : null;
      if (channel?.isTextBased() && "send" in channel) { await channel.send({ ...message, allowedMentions: { parse: [] } }); proposal = "posted"; }
    }
  } catch (error) { console.warn("Phone app: EP proposal post failed:", error instanceof Error ? error.message : String(error)); }
  try {
    const next = await createRaidService(prisma).createNextRepeat(raidId, guild.id);
    if (next) await refreshPost(next.id);
  } catch (error) { console.warn("Phone app: next weekly raid failed:", error instanceof Error ? error.message : String(error)); }
  return { proposal };
}

// Every addon that passes the next raid on to guildmates (OfficerBridge.lua) leaves out ids that start with "discord:". The addon reads
// that id nowhere else, so the prefix keeps a private core raid from being passed on by addons older than this change too.
const NOT_RELAYED = "discord:core:";

export async function standingsParts(guild: { id: string; discordId: string }, access: { memberId: string; actorId: string; officer?: boolean; raidLeader?: boolean; phone?: boolean }, client?: Client): Promise<FeedParts> {
  // At most 4 s (hotfix 2): otherwise the member's last known events (discord-calendar.ts). 9.4: it is a Discord call, not a database
  // read, so it runs while the reads below do (it used to finish before they started, adding up to 4 s to every rebuild).
  const calendarRead = calendarEventsWithin(() => discordCalendarEvents(client, guild.discordId, access.actorId),
    `${guild.discordId}:${access.actorId}`).catch(() => {
    console.warn("Discord calendar events could not be fetched; exporting bot raids only.");
    return [];
  });
  // Officers only: who the promotion rule says is ready (never in the shared part, never for members).
  const promotion = access.officer && client ? await officerPromotionFeed(client, guild).catch(() => null) : null;
  // Reads that need no snapshot consistency with the standings and ledger: plain client, in
  // parallel, before the transaction. Inside it they ran the 15 s budget out under load (P2028,
  // 7 Nov, the same fix as #487 for loot rules). A failing one fails the answer as before
  // (items keep their empty fallback), so a transient error never writes empty data.
  // The reads below that are the same for every member are made once per guild and shared by every request that arrives while one
  // is running (and are read again after a change): fourteen companions of one guild used to run all of them fourteen times
  // at once, which ran the connection pool out (P2028, 14 Nov 2026).
  const guildReads = standingsFeed.shared(guild.id, "reads", async () => {
    // How each raid core decides loot, with its item prices and own-pool standings. Configuration,
    // read outside the transaction below: its per-core queries ran the 15 s budget out (P2028, 7 Nov).
    const lootRead = lootRulesForAddon(prisma, guild.id, async (coreId, coreBaseGp) =>
      (await createEpgpService(prisma).getGuildStandings(guild.id, coreBaseGp, coreId)).map((row) => ({ character: addonName(row.character, row.realm), ...(row.displayName ? { displayName: row.displayName } : {}), main: row.main, ep: row.ep, gp: row.gp })));
    lootRead.catch(() => undefined);
    const [loot, dungeonBoard, nextRaid, items, botRaids, craftOrders, reserveRequests, cancelledRaids, roleBoards, enemies, groups, viewers] = await Promise.all([
      lootRead,
      // Kept per guild (dungeon-board-cache.ts): scoring every run took 5-15 s and was repeated after every change of the guild.
      dungeonBoardCache.get(prisma, guild.id, () => markGuildChanged(guild.id)),
      nextRaidRoster(prisma, guild.id),
      itemInsights(prisma, guild.id).catch(() => []),
      // (14 Dec 2026) With the server's time zone: the addon writes each raid into the calendar at its hour there (calendar-time.ts).
      (async () => upcomingRaidsForAddon(prisma, guild.id, new Date(), (await prisma.guildSettings.findUnique({ where: { guildId: guild.id }, select: { timezone: true } }).catch(() => null))?.timezone))(),
      // Crafting orders in game (craft-orders.ts): Discord craft requests for the addon's Orders page; the same for everyone.
      craftOrdersForAddon(prisma, guild.id),
      // Reserves asked for in Discord or on the phone, for the loot keeper's addon (Modules/Reserve.lua).
      reserveRequestsForAddon(prisma, guild.id),
      // Raids cancelled on Discord, so an officer's addon removes their in-game calendar events (Modules/Calendar.lua).
      cancelledRaidsForAddon(prisma, guild.id).catch(() => [] as string[]),
      // (10.0) The guild's role grade boards (role-grades.ts), top 10 a role, for the addon's Role grades page.
      roleBoardsForAddon(prisma, guild.id).catch(() => null),
      // (10.1, E3) The guild's enemy list (names and officers' notes) for the addon's tooltips and alerts; null when the officers turned it off.
      // The same for every member of the guild, and only ever in the guild's own members' feed.
      enemiesForAddon(prisma, guild.id),
      // (23 Dec 2026) The guild's open groups for the addon's Groups page (finder-addon.ts): the same list Discord and the phone show.
      groupsForAddon(prisma, guild.id),
      // (27 Dec 2026) Who may see each upcoming raid: a core's raid is the core's until an officer recruits for it (core-privacy.ts).
      raidViewers(prisma, guild.id)
    ]);
    return { loot, dungeonBoard, nextRaid, items, botRaids, craftOrders, reserveRequests, cancelledRaids, roleBoards, enemies, groups, viewers };
  });
  const [{ loot, dungeonBoard, nextRaid, items, botRaids, craftOrders, reserveRequests, cancelledRaids, roleBoards, enemies, groups, viewers }, bank, officerInvites, officerDni, pilotRaids, scheduledEvents, groupPosts, raidCheck, fairBench] = await Promise.all([
    guildReads,
    // 9.1 guild bank (guild-bank-member.ts): contents to search in game, the low list, this member's requests.
    bankForAddon(prisma, guild.id, access.memberId, !!access.officer),
    // Officers only (8.5 batch 3): the names waiting for a guild invite, for the addon's "To invite" panel. The bot does not
    // know which guild ranks hold the invite right, so members' files never carry applicants' names.
    access.officer ? pendingInvites(prisma, guild.id, 500).then(inviteListForAddon) : Promise.resolve(null),
    // 9.4 T10, officers only: the do-not-invite NAMES (no reason, no Discord id) so the addon can flag them in the invite panels.
    // A member's feed never carries it; the stamp is per member and officer flag, so it cannot reach a member through the shared part.
    access.officer ? dniNamesForGuild(prisma, guild.id).catch(() => null) : Promise.resolve(null),
    publicRaids(prisma, hostedPilot.allows),
    calendarRead,
    // (23 Dec 2026) This member's groups posted from the addon and the bot's answers (posted / refused / waiting), never empty-failing.
    groupPostResults(prisma, guild.id, access.memberId),
    // (24 Dec 2026) Officers only: the raid night check for the addon's Raid page (raid-check-addon.ts), read once per guild and shared.
    access.officer ? standingsFeed.shared(guild.id, "raidCheck", () => raidCheckForAddon(prisma, goldCandleData, guild.id)).catch(() => null) : Promise.resolve(null),
    // (31 Dec 2026) Officers only: who of the next core raids' sign-ups sat out lately (fair-bench-addon.ts), read once per guild and shared.
    access.officer ? standingsFeed.shared(guild.id, "fairBench", () => fairBenchForAddon(prisma, guild.id)).catch(() => null) : Promise.resolve(null)
  ]);
  // Every addon turns each raid of `raids` into an in-game event that the whole guild sees, and passes the list on to guildmates without
  // a companion. So a private core raid is never in it, whatever the addon's version: it goes apart (`coreRaids`), and only to
  // its core, those who answered it, officers and raid leaders. The phone makes no events, so it gets one list.
  const viewer = { memberId: access.memberId, leads: !!(access.officer || access.raidLeader) };
  const privateIds = new Set(viewers.flatMap((raid) => raid.viewers ? [raid.id] : []));
  // Both lists are read at the same time: a core raid made in between is in `botRaids` and not in `viewers`. Nobody knows yet who may see it,
  // so it waits for the next answer instead of counting as public.
  const known = new Set(viewers.map((raid) => raid.id));
  const mayRead = new Set(viewers.flatMap((raid) => maySeeRaid(raid, viewer) ? [raid.id] : []));
  // Only its maker's addon makes a core raid's in-game event (one event, not one per officer), and only it gets the names to invite.
  const coreRaids = botRaids.filter((raid) => privateIds.has(raid.id) && mayRead.has(raid.id)).map((raid) => {
    const made = viewers.find((row) => row.id === raid.id);
    return access.phone || made?.createdBy !== access.actorId ? raid : { ...raid, make: true, invite: made?.invite ?? [] };
  });
  const raids = mergeCalendarEvents([...botRaids.filter((raid) => !privateIds.has(raid.id) && (!raid.core || known.has(raid.id))), ...(access.phone ? coreRaids : [])], scheduledEvents);
  // The next raid's group and supplies: this member's own next raid, which may be a private one the rest of the guild must not get.
  const soonest = (withinMs: number) => viewers.find((raid) => mayRead.has(raid.id) && raid.at.getTime() <= Date.now() + withinMs);
  const ownNext = soonest(36 * 3_600_000), ownSupplies = soonest(7 * 86_400_000);
  const [coreNextRaid, supplies] = await Promise.all([
    ownNext?.viewers ? standingsFeed.shared(guild.id, `nextRaid:${ownNext.id}`, () => nextRaidRoster(prisma, guild.id, new Date(), ownNext.id)).catch(() => null) : null,
    // (24 Dec 2026) Every member: the next raid's flasks and food, read once per raid; then this member's own offer apart (raid-supplies.ts).
    ownSupplies ? standingsFeed.shared(guild.id, `raidSupplies:${ownSupplies.id}`, () => raidSupplies(prisma, goldCandleData, guild.id, { raidId: ownSupplies.id }))
      .then((list) => suppliesForAddon(list, access.memberId)).catch(() => null) : null
  ]);
  // One snapshot per guild, shared like the reads above; only this member's ledger refs are read for them (they only grow, so reading
  // them just after the snapshot never makes the addon resend less than it should).
  const guildSnapshot = await standingsFeed.shared(guild.id, "snapshot", () => prisma.$transaction((transaction) => guildConsistentReads(transaction as unknown as PrismaClient, guild.id),
    { isolationLevel: "RepeatableRead", timeout: STANDINGS_READ_BUDGET_MS.query, maxWait: STANDINGS_READ_BUDGET_MS.poolWait }));
  const acceptedLedgerRefs = await ledgerRefsFor(prisma, guild.id, access.memberId);
  const { accounts, unconfirmedAccounts, baseGp, standings, acceptedLootRefs, acceptedRunRefs, runNotes, pendingRunNotes } = guildSnapshot;
  const runCards = guildSnapshot.runCards ?? {};
  // Shared: the same for every member, so it sets the stamp. Discord events are filtered
  // per member and dungeon/ledger acknowledgements do not change what the addon shows.
  return {
    shared: { accounts, ...(unconfirmedAccounts?.length ? { unconfirmedAccounts } : {}), baseGp, craftOrders, ...(reserveRequests.length ? { reserveRequests } : {}), dungeonBoard, ...(roleBoards ? { roleBoards } : {}), ...(enemies ? { enemies } : {}), groups, nextRaid, items, loot: loot ? { ...loot, cores: loot.cores.map((core) => ({ ...core, accounts })) } : null, standings },
    personal: { acceptedLedgerRefs, acceptedLootRefs, acceptedRunRefs, runNotes, ...(Object.keys(pendingRunNotes).length ? { pendingRunNotes } : {}), ...(Object.keys(runCards).length ? { runCards } : {}), raids, ...(coreRaids.length && !access.phone ? { coreRaids } : {}), ...(coreNextRaid ? { nextRaid: access.phone ? coreNextRaid : { ...coreNextRaid, id: `${NOT_RELAYED}${coreNextRaid.id}` } } : {}), ...(cancelledRaids.length ? { cancelledRaids } : {}), ...(promotion ? { promotion } : {}),
      ...(officerInvites ? { officerInvites } : {}),
      ...(access.officer && officerDni ? { officerDni } : {}),
      ...(access.officer && raidCheck ? { raidCheck } : {}),
      ...(access.officer && fairBench ? { fairBench } : {}),
      ...(supplies ? { raidSupplies: supplies } : {}),
      bank,
      ...(Object.keys(groupPosts).length ? { groupPosts } : {}),
      publicRaids: { raids: pilotRaids } },
    // (9.3.5) A new or changed result card changes the stamp too, so a card that arrives after its run was acknowledged is fetched and written.
    stampOnly: { botRaids, runCards, cancelledRaids },
    // publicRaids.fetchedAt is filled in by the feed and is not part of the ETag (the addon expires vacancies after 10 minutes; the feed refreshes it at least every 5).
    volatileFetchedAt: ["publicRaids"]
  };
}

/**
 * The only reads inside the standings transaction (RepeatableRead): what must agree with each other
 * in one snapshot, the standings with the base GP and the characters' accounts, and the ledger, loot
 * and run refs the addon uses to stop resending what the bot has. Everything else is read before.
 */
export async function standingsConsistentReads(database: PrismaClient, guildId: string, memberId: string) {
  return { ...(await guildConsistentReads(database, guildId)), acceptedLedgerRefs: await ledgerRefsFor(database, guildId, memberId) };
}

/** The guild-wide part of the consistent reads: the same for every member, so one snapshot serves all of them. */
export async function guildConsistentReads(database: PrismaClient, guildId: string) {
  const baseGp = (await database.guildSettings.findUnique({ where: { guildId } }))?.baseGp ?? 0;
  // Dungeon runs the bot has stored lately, so the addon can mark them as synced (roadmap D3).
  // 9.0.8: plus every ref an upload brought (receipts: copies of a stored run and refused runs too, which
  // used to wait in the addon forever), the most recently uploaded first so a run still being resent is
  // always in the list. `runNotes` says in a few words why a run earned nothing.
  const since = new Date(Date.now() - 45 * 86_400_000);
  const receiptTable = (database as Partial<Pick<PrismaClient, "dungeonRunReceipt">>).dungeonRunReceipt;
  const receipts = receiptTable ? await receiptTable.findMany({
    // (9.3) A "retry" receipt is not an acknowledgement: the addon keeps that run and sends it again after an update.
    where: { guildId, seenAt: { gte: since }, outcome: { not: RETRY_OUTCOME } },
    select: { runRef: true, reason: true },
    orderBy: { seenAt: "desc" },
    take: 1000
  }) : [];
  // (9.3.5) The in-game result card rows (level, guild, +gain, season total) of the newest stored runs; the addon ignores a missing field.
  const cardRows = receiptTable ? await receiptTable.findMany({
    where: { guildId, seenAt: { gte: since }, outcome: { not: RETRY_OUTCOME }, card: { not: Prisma.DbNull } },
    select: { runRef: true, card: true }, orderBy: { seenAt: "desc" }, take: RECEIPT_CARD_RUNS
  }) : [];
  // (10.0) Each card row carries its player's role grade (`r`, or `e` for an early one) when the run has one, else why not yet (`w`); an older addon ignores them.
  const cardRefs = cardRows.map((row) => row.runRef);
  const runCards = withGrades(runCardsOf(cardRows), await roleGradesOf(database as PrismaClient, guildId, cardRefs).catch(() => new Map<string, RunGrade>()),
    await roleWaitsOf(database as PrismaClient, guildId, cardRefs).catch(() => new Map<string, number>()));
  // (9.3) Runs received but not counted yet (a retry receipt: unreadable, or waiting for a guildmate's own copy): answered apart,
  // never as accepted, so the companion's sync line says why instead of counting them "unconfirmed" (same as the device answer).
  const waiting = receiptTable ? await receiptTable.findMany({
    where: { guildId, seenAt: { gte: since }, outcome: RETRY_OUTCOME },
    select: { runRef: true, reason: true },
    orderBy: { seenAt: "desc" },
    take: 300
  }) : [];
  const storedRefs = (await database.dungeonRun.findMany({
    where: { guildId, createdAt: { gte: since } },
    select: { runRef: true },
    orderBy: { createdAt: "desc" },
    take: 500
  })).map((row) => row.runRef);
  // A ref whose receipt says "retry" is not held even when a (unfinished) run is stored under it: the addon keeps and resends it.
  const waitingRefs = new Set(waiting.map((row) => row.runRef));
  const acceptedRunRefs = [...new Set([...receipts.map((row) => row.runRef), ...storedRefs])].filter((ref) => !waitingRefs.has(ref)).slice(0, 1200);
  const runNotes = Object.fromEntries(receipts.flatMap((row) => row.reason ? [[row.runRef, row.reason] as const] : []).slice(0, 300));
  const pendingRunNotes: Record<string, string> = Object.fromEntries(waiting.flatMap((row) => row.reason && !acceptedRunRefs.includes(row.runRef) ? [[row.runRef, row.reason.slice(0, 80)] as const] : []));
  const characters = await database.character.findMany({ where: { member: { guildId } }, select: { name: true, realm: true, memberId: true, confirmedAt: true } });
  const accounts = Object.fromEntries(characters.map((c) => [addonName(c.name, c.realm), c.memberId]));
  // (E2E check 3 Dec 2026) The characters of `accounts` the bot holds only as reported (no sign-in or officer confirmed them): the
  // companion writes them as "Reported, not confirmed" instead of "Linked to Discord". Additive: older companions ignore it.
  const unconfirmedAccounts = characters.filter((c) => !c.confirmedAt).map((c) => addonName(c.name, c.realm));
  const acceptedLootRefs = await lootRefsFor(database, guildId);
  const standings = (await createEpgpService(database).getGuildStandings(guildId, baseGp)).map(row => ({ ...row, character: addonName(row.character, row.realm) }));
  return { accounts, unconfirmedAccounts, baseGp, standings, acceptedLootRefs, acceptedRunRefs, runNotes, pendingRunNotes, ...(Object.keys(runCards).length ? { runCards } : {}) };
}

// The guild board part of an upload: in-game votes (own and relayed) and officers' in-game news.
import { inBackground, inGuildBackground, craftRequestNeedsPost, LANES_WAIT_MS, applyWaitMs, runGuildApply, startApplyLane, applyFinishedLine, raceDeadline, createUploadTimer } from "./companion-api-lanes.js";
export { inBackground, backgroundRunning, drainBackground, inGuildBackground, craftRequestNeedsPost, APPLY_GRACE_MS, LANES_WAIT_MS, applyWaitMs, runGuildApply, startApplyLane, applyFinishedLine, raceDeadline, createUploadTimer } from "./companion-api-lanes.js";

// A refused roster shrink is told to the officers once a day per guild (guild-data.ts shrinkLimit).
const shrinkTold = new Map<string, number>();
async function tellShrinkRefused(client: Client, guild: { id: string; discordId: string }, count: number): Promise<void> {
  if (Date.now() - (shrinkTold.get(guild.id) ?? 0) < 24 * 3_600_000) return;
  const discordGuild = client.guilds.cache.get(guild.discordId);
  if (!discordGuild) return;
  shrinkTold.set(guild.id, Date.now());
  await withGuildScope(prisma, guild.id, () => postToLogChannel(discordGuild, (lang) => lang === "fr"
    ? `⚠️ La liste de guilde envoyée par un membre retirerait ${count} personnages d'un coup. Personne n'a été marqué comme parti. Si c'est un vrai ménage, un officier avec le compagnon (connecté avec Discord) doit envoyer la liste.`
    : `⚠️ A member's guild roster upload would remove ${count} characters at once. Nobody was marked as left. If this is a real clean-out, an officer running the companion (signed in with Discord) needs to upload the roster.`));
}

// Craft requests being posted to Discord right now, so a later upload does not post the same one twice.
const postingCraftRequests = new Set<string>();

async function applyGuildBoardUpload(guildId: string, memberId: string, officer: boolean, snapshot: { boardVotes: unknown[]; boardRelayVotes: unknown[]; boardPosts: unknown[];
  character?: { name: string; displayName?: string | null | undefined } | undefined }, client?: Client): Promise<boolean> {
  const own = parseAddonBoardVotes(snapshot.boardVotes);
  const relayed = parseAddonBoardVotes(snapshot.boardRelayVotes, true);
  const posts = officer ? parseAddonBoardPosts(snapshot.boardPosts) : [];
  if (!own.length && !relayed.length && !posts.length) return false;
  if (!await boardEnabled(prisma, guildId)) return false;
  const polls = new Set([...await applyBoardVotes(prisma, guildId, memberId, own), ...await applyRelayedBoardVotes(prisma, guildId, memberId, relayed)]);
  const author = snapshot.character?.displayName || snapshot.character?.name || "Officer";
  const created = posts.length ? await createBoardService(prisma).fromAddon(guildId, memberId, author, posts) : [];
  if (client && (polls.size || created.length)) {
    // Loaded only when needed: the poll command module is not part of the API's start-up.
    inGuildBackground(guildId, "Game board Discord update", async (overCap) => {
      const { postGameNews, syncPollById } = await import("./commands/poll.js");
      if (!overCap) for (const pollId of polls) await syncPollById(client, pollId).catch((error: unknown) => console.warn("Poll refresh after game votes failed", error));
      for (const post of created) await postGameNews(client, guildId, post).catch((error: unknown) => console.warn("Game news post failed", error));
    });
  }
  return polls.size > 0 || created.length > 0;
}

// `client` lets an upload be applied and announced by the bot itself (auto-apply).
export function startCompanionApi(client?: Client): ReturnType<typeof createServer> {
  const autoApplyImport = (input: Omit<AutoApplyInput, "client">) => autoApplyImportWith({ ...input, client });
  const retryApplyLater = (input: Omit<Parameters<typeof retryApplyLaterWith>[0], "client">) => retryApplyLaterWith({ ...input, client });
  const site = createSiteApp(client);
  // A raid boss no catalog knows, killed by two guilds, is told in the owner's log channel (raid-progress.ts setRaidBossAlert).
  setRaidBossAlert(async (text) => {
    const target = await ownerLogTarget(client ?? null);
    if (target) await target.channel.send({ content: text.slice(0, 1900), allowedMentions: { parse: [] } });
  });
  const kofiWebhook = createKofiWebhook(client);
  const databaseAnswers = createDatabaseCheck(() => prisma.$queryRaw`SELECT 1`);
  const apiErrors = createErrorReportService(prisma);
  const reportApiFailure = createApiFailureReporter((error, route) => apiErrors.report(client ?? null, error, { source: "Companion API", operation: route }));
  // One compact line an hour: which companion versions called (in memory, nothing stored).
  setInterval(() => { const line = clientVersionSummary(true); if (line) console.log(`Companion versions in the last hour: ${line}`); }, 3_600_000).unref();
  const server = createServer(async (request, response) => {
    const requestStartedAt = Date.now();
    try {
      response.setHeader("cache-control", "no-store");
      response.setHeader("x-content-type-options", "nosniff");
      // Compatibility (docs/COMPAT_POLICY.md): count which companion versions are calling; old companions send none.
      const clientVersion = noteClientVersion(request.headers["x-companion-version"]);
      if (request.method === "GET" && request.url === "/health") {
        // `ok` means Discord is connected and the database answers; `database` (additive) says whether the second one does.
        // `backupAt` / `restoreTestAt` (additive, only when known): the off-site backup's last successes, for the uptime monitor.
        const database = await databaseAnswers();
        const ok = (client?.isReady() ?? false) && database;
        json(response, ok ? 200 : 503, { ok, botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, ...compatFields(clientVersion), features: COMPANION_FEATURES, commands: commandRegistration.state(), database: database ? "ok" : "unavailable", ...readBackupHeartbeat() });
        return;
      }
      const url = new URL(request.url ?? "/", "http://localhost");
      if (await serveCompanionWeb(request, response, url.pathname)) return;
      if (isWebPath(url.pathname)) {
        const answer = await site.respond({
          method: request.method ?? "GET", path: url.pathname, query: url.searchParams,
          headers: Object.fromEntries(["cookie", "origin", "referer", "accept-language", "content-type", "user-agent"].map((name) => [name, headerOf(request, name)])),
          ...(request.method === "POST" ? { body: await readForm(request, url.pathname) } : {})
        });
        if (answer) {
          response.writeHead(answer.status, answer.headers);
          response.end(request.method === "HEAD" ? undefined : answer.binaryBody ?? answer.body);
          return;
        }
      }
      const page = await guildPages.respond(request.method ?? "GET", url.pathname, url.searchParams);
      if (page) {
        response.writeHead(page.status, page.headers);
        response.end(request.method === "HEAD" ? undefined : page.body);
        return;
      }
      // Ko-fi payments (services/kofi-webhook.ts): checked by Ko-fi's verification token; wrong tokens share the lockout.
      if (request.method === "POST" && url.pathname === KOFI_PATH) {
        const address = clientAddress(request);
        if (isLockedOut(address)) { json(response, 429, { error: "Too many failed attempts. Try again in a few minutes." }); return; }
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of request) {
          size += Buffer.byteLength(chunk);
          if (size > KOFI_MAX_BODY) throw new BodyTooLargeError("Request body is too large.");
          chunks.push(Buffer.from(chunk));
        }
        const answer = await kofiWebhook(Buffer.concat(chunks).toString("utf8"));
        if (answer.badToken) recordFailure(address);
        json(response, answer.status, answer.body);
        return;
      }
      // GoldCandle "My trading": the app reads a member's ledger summary with the private key from /craft market ledger.
      // Any origin may read it (the GoldCandle web app and Android app); a wrong key answers 404 and counts as a failure.
      if (request.method === "GET" && url.pathname === "/api/v1/goldcandle/ledger") {
        const address = clientAddress(request);
        const cors = { "access-control-allow-origin": "*", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", "content-type": "application/json; charset=utf-8" };
        if (isLockedOut(address)) { response.writeHead(429, cors); response.end(JSON.stringify({ error: "Too many failed attempts. Try again in a few minutes." })); return; }
        const ledger = await ledgerByKey(prisma, url.searchParams.get("key"));
        if (!ledger) recordFailure(address);
        response.writeHead(ledger ? 200 : 404, cors);
        response.end(JSON.stringify(ledger ?? { error: "Not found" }));
        return;
      }
      // 8.5 track G: the Google Sheets feed. The key is in the address (IMPORTDATA cannot send headers); it is never logged
      // here, and a wrong key answers 404 exactly like a missing feed, with the shared failure counter.
      if (request.method === "GET" && url.pathname === "/api/v1/stats-feed") {
        const address = clientAddress(request);
        if (isLockedOut(address)) { json(response, 429, { error: "Too many failed attempts. Try again in a few minutes." }); return; }
        const guildId = url.searchParams.get("guild") ?? "";
        if (!await feedAccess(prisma, guildId, url.searchParams.get("key") ?? "")) { if (wellFormedCredential(url.searchParams.get("key"))) recordFailure(address); json(response, 404, { error: "Not found" }); return; }
        const csv = statsCsv(await recentSnapshots(prisma, guildId, Number(url.searchParams.get("days")) || MAX_FEED_DAYS));
        response.writeHead(200, { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" });
        response.end(csv);
        return;
      }
      const isImport = request.method === "POST" && url.pathname === "/api/v1/addon-imports";
      const isPairing = request.method === "POST" && url.pathname === "/api/v1/addon-pairings";
      const isStandings = request.method === "GET" && url.pathname === "/api/v1/standings";
      if (isStandings) logStandingsTiming(request, response, url, requestStartedAt);
      const isPoeUpload = request.method === "POST" && url.pathname === "/api/v1/poe/visits";
      const isPoeLevels = request.method === "POST" && url.pathname === "/api/v1/poe/levels";
      const isPublicRuns = request.method === "POST" && url.pathname === "/api/v1/public-runs";
      const isPersonalStatus = request.method === "GET" && url.pathname === "/api/v1/companion/personal-status";
      // Track L: who is signed in, their Guilded servers, and the join invite for their in-game guild.
      const isCompanionMe = request.method === "GET" && url.pathname === "/api/v1/companion/me";
      const isAlbum = request.method === "GET" && url.pathname === "/api/v1/companion/achievements";
      // Phone app 0.5.0 (My characters, promotion status): the signed-in member's own data and their own two actions (services/me-api.ts).
      const isMeCharacters = request.method === "GET" && url.pathname === "/api/v1/me/characters";
      const isMeMain = request.method === "POST" && url.pathname === "/api/v1/me/characters/main";
      const isMeUnlink = request.method === "POST" && url.pathname === "/api/v1/me/characters/unlink";
      const isMePromotion = request.method === "GET" && url.pathname === "/api/v1/me/promotion";
      // Phone app 0.5.1: the member's own answer on each upcoming raid, and sign up / maybe / can't come (services/mobile-raid-signup.ts).
      const isMeSignups = request.method === "GET" && url.pathname === "/api/v1/me/raid-signups";
      const isMeSignup = request.method === "POST" && url.pathname === "/api/v1/me/raid-signup";
      // Phone app: the last finished raid of the member's server, for the recap card (services/mobile-raid-recap.ts).
      const isMeRaidRecap = request.method === "GET" && url.pathname === "/api/v1/me/raid-recap";
      // Phone app: ask for or take back a soft reserve (services/mobile-reserve.ts).
      const isMeReserve = request.method === "POST" && url.pathname === "/api/v1/me/reserve";
      // Phone app 0.6.0: the guild activity feed of the member's own guild (services/mobile-guild-feed.ts).
      const isMeGuildFeed = request.method === "GET" && url.pathname === "/api/v1/me/guild-feed";
      // Phone app 0.6.0: crafting from the phone (services/mobile-crafting.ts).
      const isMeCrafting = request.method === "GET" && url.pathname === "/api/v1/me/crafting";
      const isMeCraftRequest = request.method === "POST" && url.pathname === "/api/v1/me/craft-request";
      const isMeCraftCancel = request.method === "POST" && url.pathname === "/api/v1/me/craft-request/cancel";
      // Phone app: whether the signed-in member is a supporter, so the app shows them no ad (docs/plans/SUPPORTER_REMOVES_ADS.md).
      const isMeSupporter = request.method === "GET" && url.pathname === "/api/v1/me/supporter";
      // Phone app: the Daily Dungeon Run (today's seed, my run, streak and the guild's boards; a run's picks), docs/plans/DAILY_DUNGEON_RUN.md.
      const isMeDailyRun = request.method === "GET" && url.pathname === "/api/v1/me/daily-run";
      const isMeDailyRunSubmit = request.method === "POST" && url.pathname === "/api/v1/me/daily-run";
      // Phone app (December 2026): the guild's member list, the guild bank (read-only) and a bank request, and loot on raid night.
      const isMeGuildRoster = request.method === "GET" && url.pathname === "/api/v1/me/guild-roster";
      const isMeGuildBank = request.method === "GET" && url.pathname === "/api/v1/me/guild-bank";
      const isMeBankRequest = request.method === "POST" && url.pathname === "/api/v1/me/bank-request";
      const isMeRaidLoot = request.method === "GET" && url.pathname === "/api/v1/me/raid-loot";
      // GoldCandle "My trading": the signed-in companion's Guilded Market ledger summary (services/market-ledger.ts).
      const isMeMarketLedger = request.method === "POST" && url.pathname === "/api/v1/me/market-ledger";
      // GoldCandle prices shared between guildmates (GP8, services/goldcandle-guild-prices.ts).
      const isMeGuildPrices = request.method === "POST" && url.pathname === "/api/v1/me/goldcandle-prices";
      // Phone app 1.0 (December 2026): one file per feature in src/mobile-v1/.
      const mobileV1Route = findMobileRoute(request.method, url.pathname);
      const isMeApi = mobileV1Route !== null || isMeMarketLedger || isMeGuildPrices || isMeGuildRoster || isMeGuildBank || isMeBankRequest || isMeRaidLoot || isMeCharacters || isMeMain || isMeUnlink || isMePromotion || isMeSignups || isMeSignup || isMeRaidRecap || isMeReserve || isMeGuildFeed || isMeCrafting || isMeCraftRequest || isMeCraftCancel || isMeSupporter || isMeDailyRun || isMeDailyRunSubmit;
      // Guilded Collection (TCG stage 1): the phone's card collection, daily pack and crafting. Signed-in member only.
      const isCards = (request.method === "GET" && url.pathname === "/api/v1/companion/cards") || (request.method === "POST" && (url.pathname === "/api/v1/companion/cards/open" || url.pathname === "/api/v1/companion/cards/craft"));
      // Guilded Clash (TCG stage C): matches against the AI or a PvE boss. Signed-in member only; ids travel in the query or body.
      const clashMethods: Record<string, string> = { start: "POST", match: "GET", intent: "POST", concede: "POST", matches: "GET", pve: "GET",
        "trade/partners": "GET", "trade/cards": "GET", trades: "GET", trade: "GET", "trade/offer": "POST", "trade/edit": "POST", "trade/confirm": "POST", "trade/cancel": "POST", "trade/settings": "POST", ...DUEL_ROUTES };
      const clashRoute = url.pathname.startsWith("/api/v1/companion/clash/") ? url.pathname.slice("/api/v1/companion/clash/".length) : null;
      const isClash = clashRoute !== null && Object.hasOwn(clashMethods, clashRoute) && request.method === clashMethods[clashRoute];
      // Track M: the phone's guildmate map (guild members only) and the member's own sharing switch.
      const isMapView = request.method === "GET" && url.pathname === "/api/v1/companion/guild-map";
      const isMapEdit = request.method === "POST" && url.pathname === "/api/v1/companion/guild-map";
      const isPoeStatus = request.method === "GET" && url.pathname === "/api/v1/poe/status";
      const isPoeRecent = request.method === "GET" && url.pathname === "/api/v1/poe/visits";
      // /leave (9.1.4, "Remove this server"): the same revoke of the calling credential only; /logout stays for older companions.
      const isLogout = request.method === "POST" && (url.pathname === "/api/v1/companion/logout" || url.pathname === "/api/v1/companion/leave");
      const isDeleteData = request.method === "POST" && url.pathname === "/api/v1/companion/delete-my-data";
      const isSignInStart = request.method === "POST" && url.pathname === "/api/v1/companion/sign-in";
      const isSignInPoll = request.method === "POST" && url.pathname === "/api/v1/companion/sign-in/poll";
      const isRenew = request.method === "POST" && url.pathname === "/api/v1/companion/renew";
      const isMobileReport = request.method === "POST" && url.pathname === "/api/v1/mobile/report";
      const isPlayCount = request.method === "POST" && url.pathname === "/api/v1/trashpull/count";
      const isMobileDevice = ["GET", "POST"].includes(request.method ?? "") && url.pathname === "/api/v1/mobile/device";
      // Phone raid alerts (4 Dec 2026): one raid's sign-ups by role for every member; who has not answered and "Send a reminder"
      // for officers and raid leaders only (services/mobile-raid-officer.ts).
      const isMobileRaidRoster = request.method === "GET" && url.pathname === "/api/v1/mobile/raid-roster";
      const isMobileRaidReminder = request.method === "POST" && url.pathname === "/api/v1/mobile/raid-reminder";
      // Phone officer tools (December 2026): raid templates, post a raid from one, start a raid, take attendance (services/mobile-raid-manage.ts).
      const isMobileRaidTemplates = request.method === "GET" && url.pathname === "/api/v1/mobile/raid-templates";
      const isMobileRaidCreate = request.method === "POST" && url.pathname === "/api/v1/mobile/raid-create";
      const isMobileAttendanceView = request.method === "GET" && url.pathname === "/api/v1/mobile/raid-attendance";
      const isMobileAttendanceEdit = request.method === "POST" && url.pathname === "/api/v1/mobile/raid-attendance";
      const isMobileRaidManage = isMobileRaidTemplates || isMobileRaidCreate || isMobileAttendanceView || isMobileAttendanceEdit;
      // The companion's own pages: wishlists for members; prices, core rules and rosters for Raid Leaders.
      const isManageView = request.method === "GET" && url.pathname === "/api/v1/manage";
      const isManageEdit = request.method === "POST" && url.pathname === "/api/v1/manage";
      // The companion's hub: my characters, reserves and (officers) the server page.
      const isHubView = request.method === "GET" && url.pathname === "/api/v1/hub";
      const isHubEdit = request.method === "POST" && url.pathname === "/api/v1/hub";
      // One-click claim (device-claim-offer.ts): the characters this PC's zero-setup install reported, offered to the signed-in member.
      const isClaimView = request.method === "GET" && url.pathname === "/api/v1/companion/claim-offers";
      const isClaimEdit = request.method === "POST" && url.pathname === "/api/v1/companion/claim-offers";
      // Zero-setup companion: register a device key, upload as that device, claim it after a sign-in.
      const isDeviceRegister = request.method === "POST" && url.pathname === "/api/v1/device/register";
      const isDeviceUpload = request.method === "POST" && url.pathname === "/api/v1/device/uploads";
      const isDeviceClaim = request.method === "POST" && url.pathname === "/api/v1/device/claim";
      if (!isRenew && !isMobileReport && !isPlayCount && !isMobileDevice && !isDeviceRegister && !isDeviceUpload && !isDeviceClaim && !isImport && !isPairing && !isSignInStart && !isSignInPoll && !isPublicRuns && !isPersonalStatus && !isCompanionMe && !isAlbum && !isMeApi && !isCards && !isClash && !isStandings && !isPoeUpload && !isPoeLevels && !isPoeStatus && !isPoeRecent && !isLogout && !isDeleteData && !isManageView && !isManageEdit && !isHubView && !isHubEdit && !isClaimView && !isClaimEdit && !isMapView && !isMapEdit && !isMobileRaidRoster && !isMobileRaidReminder && !isMobileRaidManage) {
        json(response, 404, { error: "Not found" });
        return;
      }
      const address = clientAddress(request);
      if (isLockedOut(address)) {
        json(response, 429, { error: "Too many failed attempts. Try again in a few minutes." });
        return;
      }
      if (isPlayCount) {
        // Trash Pull's anonymous play counts (services/trash-pull-counter.ts): event names and sizes only, no sign-in.
        if (!allowCount(networkKey(address))) { json(response, 429, { error: "Too many counts from this network. Try again later." }); return; }
        const counts = parseCounts(await readBody(request));
        if (!counts) { json(response, 400, { error: "Not a count." }); return; }
        await addCounts(prisma, counts);
        json(response, 200, { ok: true });
        return;
      }
      if (isMobileReport) {
        // The phone's friendly error screen: one consented bug report, no sign-in, five per network per hour.
        if (!allowMobileReport(networkKey(address))) { json(response, 429, { error: "Too many reports from this network. Try again later." }); return; }
        const text = mobileReportText(await readBody(request));
        if (!text) { json(response, 400, { error: "That error report is not valid." }); return; }
        const ref = await mobileReports.report(client ?? null, text, { source: "bug-report", consented: true, operation: "Phone app error report", notificationChannelId: config.ERROR_LOG_CHANNEL_ID ?? null });
        json(response, ref ? 200 : 503, ref ? { ok: true, ref } : { error: "The report could not be saved. Try again later." });
        return;
      }
      if (isRenew) {
        const payload = await readBody(request) as { nextCredential?: unknown } | null;
        const ok = await renewCompanionCredential(prisma, request.headers["x-companion-credential"], payload?.nextCredential);
        if (!ok && wellFormedCredential(request.headers["x-companion-credential"])) recordFailure(address);
        json(response, ok ? 200 : 401, ok ? { ok: true, companionCredential: payload?.nextCredential } : { error: "This device connection is no longer valid. Sign in again." });
        return;
      }
      if (isDeviceRegister || isDeviceUpload || isDeviceClaim) {
        const devices = prismaInstallStore(prisma, (discordId) => client?.guilds.cache.get(discordId)?.name ?? null);
        if (isDeviceRegister) {
          if (!deviceRegistrations(networkKey(address))) { json(response, 429, { error: "Too many new companions from this network. Try again later." }); return; }
          json(response, 200, await registerDevice(devices));
          return;
        }
        const device = await deviceFor(devices, deviceHeader(request));
        if (!device) { if (wellFormedCredential(deviceHeader(request))) recordFailure(address); json(response, 401, { error: "This companion's device key is not known. Restart the companion to get a new one." }); return; }
        if (isDeviceClaim) {
          // Both the device key and the member's own credential from a Discord sign-in in the same app.
          if (!allowCompanionRevocation(`device-claim:${networkKey(address)}`)) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
          const memberId = await memberForCredential(prisma, headerOf(request, "x-companion-credential"));
          if (!memberId) { recordFailure(address); json(response, 401, { error: "Sign in with Discord first." }); return; }
          const ok = await claimDevice(devices, device, memberId);
          json(response, ok ? 200 : 409, ok ? { ok: true } : { error: "This companion was already confirmed by another Discord account." });
          return;
        }
        // The rate limits come before the body is read. A runs-only upload (a parked guild) says so in a header and has its own budget.
        const runsOnlyHeader = headerOf(request, "x-guilded-runs-only") === "1";
        if (!(runsOnlyHeader ? deviceRunsOnlyPerDevice(device.id) : deviceUploadsPerDevice(device.id)) || !deviceUploadsPerIp(networkKey(address))) { json(response, 429, { error: "Too many uploads in the last hour. Try again later." }); return; }
        const deviceBody = await readBody(request);
        if (device.guildId && headerOf(request, "x-companion-health")) void recordHealthReport(prisma, { guildId: device.guildId, ownerKey: `device:${device.id}`, memberId: null, header: headerOf(request, "x-companion-health"), version: clientVersion });
        const runsOnly = (deviceBody as { runsOnly?: unknown } | null)?.runsOnly === true;
        // A runs-only body without the header spends the runs-only budget as well.
        if (runsOnly && !runsOnlyHeader && !deviceRunsOnlyPerDevice(device.id)) { json(response, 429, { error: "Too many uploads in the last hour. Try again later." }); return; }
        const deviceProbes = (deviceBody as { probes?: unknown } | null)?.probes;
        if (deviceProbes && typeof deviceProbes === "object") void storeClientProbes(prisma, deviceProbes, clientVersion ?? null).catch(() => undefined);
        try {
          const answered = await handleDeviceUpload(devices, device, deviceBody, { allows: (id) => hostedPilot.allows(id),
            newCharacterBudget: (guildId) => deviceNewCharacters(`${networkKey(address)}|${guildId}`),
            applyRaidKills: async (kills, source, extras) => {
              const target = await prisma.guild.findFirst({ where: { discordId: source.discordId, scopeKey: "default" }, select: { id: true } });
              if (!target) return;
              // A device a member of this guild signed in (Discord) speaks as that member. Any other device stays a device: its kills
              // need three of the guild's own characters, its own among them, and never reach the public board (raid-progress.ts).
              const claimed = source.claimedMemberId ? await prisma.member.findFirst({ where: { id: source.claimedMemberId, guildId: target.id }, select: { id: true } }) : null;
              const trust = claimed ? "member" as const : "device" as const;
              const reporterKeys = new Set(source.names);
              if (kills.length) await applyRaidKills(prisma, { guildId: target.id, trust, reporterKeys, kills: parseRaidKills(kills) });
              if (extras?.pulls.length) await applyRaidPulls(prisma, { guildId: target.id, trust, reporterKeys, pulls: parseRaidPulls(extras.pulls) });
              if (extras?.lockouts.length) await applyRaidLockouts(prisma, { guildId: target.id, trust, reporterKeys, lockouts: parseRaidLockouts(extras.lockouts) });
            },
            applyExternalDuels: async (duels, source) => {
              await prisma.$transaction((tx) => recordGlobalDuels(tx, { reporterKey: `install:device:${source.deviceId}`, deviceId: source.deviceId }, duels));
            },
            // (9.5.12) The device's own world PvP, PvP events, guild duels and milestones, under its stand-in member (device-member.ts).
            applyMemberLanes: async (lanes, source) => {
              const done = await applyDeviceMemberLanes(prisma, { guildId: source.guildId, deviceId: source.deviceId, characters: source.characters, upload: lanes });
              if (done.worldPvp || done.duels?.counted || done.milestones) markGuildChanged(source.guildId);
              if (done.worldPvp) void scheduleBgLadderRefresh(prisma, source.guildId);
            },
            sealKey: deviceHeader(request) ? deriveSealKey(deviceHeader(request)!) : null,
            // (9.6.0) The same board a signed personal upload gets (public data, realm-scoped), for a device that set includeScore.
            publicScore: async (character) => publicAddonBoard(await prismaLeaderboardStore(prisma).characterRuns(character.name, character.realm), { character: character.name, realm: character.realm },
              publicSeasons(new Date(), await loadOfficialWindows(prisma))),
            applyCarried: async (records, carrier) => (await applyCarriedRecords(prisma, { carrier: `device:${carrier.deviceId}`, carrierKeys: new Set(carrier.names), records, relay: { store: publicRuns, onPlaced: (placed) => { void import("./services/cross-guild-post.js").then((module) => module.shareAndAnnounce(client, { guildId: null, deviceId: carrier.deviceId, characterKeys: [...carrier.names], receivedAt: new Date() }, placed)).catch(() => undefined); } } })).receipts,
            afterShare: (origin, placed) => { void import("./services/cross-guild-post.js").then((module) => module.shareAndAnnounce(client, origin, placed)).catch(() => undefined); } });
          // A fresh challenge for the duel records the addon makes next (the companion writes it where the addon reads it).
          // A runs-only upload (a parked guild) is not the device's own sync: no challenge for it.
          const duelChallenge = runsOnly ? null : await issueDuelChallenge(prisma, device.id).catch(() => null);
          json(response, 200, { ...answered, botVersion: BOT_VERSION, deviceFeatures: DEVICE_FEATURES, ...(duelChallenge ? { duelChallenge } : {}) });
        } catch (error) {
          if (error instanceof DeviceError) { json(response, error.status, { error: error.message }); return; }
          throw error;
        }
        return;
      }
      if (isLogout) {
        // Unknown/already-revoked secrets get the same idempotent response, so
        // bound attempts independently of the failed-authentication counter.
        if (!allowCompanionRevocation(networkKey(address))) { json(response, 429, { error: "Too many disconnect requests. Try again in a minute." }); return; }
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        const ok = await revokeCompanionCredential(prisma, secret);
        if (ok && typeof secret === "string") { standingsAuth.forget(secret); await retireMobileDevice(prisma, secret); }
        if (!ok && wellFormedCredential(secret)) recordFailure(address);
        json(response, ok ? 200 : 400, ok ? { ok: true } : { error: "A valid companion credential is required." });
        return;
      }
      if (isDeleteData) {
        // "Delete my data" from the companion: same erasure as the website, confirmed with the word DELETE.
        if (!allowCompanionRevocation(networkKey(address))) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const payload = await readBody(request).catch(() => null) as { confirm?: unknown } | null;
        const done = await deleteMyDataByCredential(prisma, hashCompanionSecret(secret), payload?.confirm);
        if (done === null) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        if (done === "confirm") { json(response, 400, { error: "Type DELETE to confirm." }); return; }
        json(response, 200, { ok: true, ...done });
        return;
      }
      if (isSignInStart) {
        // Needs the website's Discord sign-in; a bot without it keeps pairing codes only.
        const auth = webAuthConfig(config);
        if (!auth) { json(response, 503, { error: "Sign-in with Discord is not set up on this bot. Use a pairing code instead." }); return; }
        if (!allowSignInStart(address)) { json(response, 429, { error: "Too many sign-in attempts. Try again later." }); return; }
        // The Windows app's 127.0.0.1 port (8.1): approval then needs no typed code (companion-signin.ts).
        // The phone app (0.12.0) sends appReturn: the page then sends the proof back to the app instead of asking for the code.
        const startPayload = await readBody(request).catch(() => null) as { loopback?: unknown; appReturn?: unknown; guild?: unknown } | null;
        // A zero-setup companion sends its device key: the page then puts the server it syncs to first.
        const signInDevice = await deviceFor(prismaInstallStore(prisma), deviceHeader(request)).catch(() => null);
        const started = companionSignIn.start({ loopback: startPayload?.loopback, appReturn: startPayload?.appReturn, prefer: signInDevice?.guildId ?? null, guildKey: (startPayload as { guild?: unknown } | null)?.guild });
        if (!started) { json(response, 503, { error: "Too many sign-ins in progress. Try again in a few minutes." }); return; }
        const page = new URL("/me/companion", auth.siteUrl);
        page.searchParams.set("request", started.requestId);
        json(response, 200, { requestId: started.requestId, confirm: started.confirm, expiresAt: started.expiresAt.toISOString(), expiresInSeconds: Math.max(0, Math.round((started.expiresAt.getTime() - Date.now()) / 1000)), url: page.href, loopbackAccepted: companionSignIn.loopbackFor(started.requestId) !== null, appReturnAccepted: companionSignIn.appReturnFor(started.requestId) });
        return;
      }
      if (isSignInPoll) {
        const payload = await readBody(request) as { requestId?: unknown; proof?: unknown } | null;
        const answer = await companionSignIn.poll(payload?.requestId, payload?.proof);
        if (answer === "pending") { json(response, 202, { status: "pending" }); return; }
        if (answer === "expired") { json(response, 410, { error: "This sign-in expired. Choose Sign in with Discord again." }); return; }
        json(response, 200, answer);
        return;
      }
      if (isPairing) {
        const payload = await readBody(request);
        if (!payload || typeof payload !== "object" || !("code" in payload)) {
          json(response, 400, { error: "code is required" });
          return;
        }
        // The server ID is optional since 6.5.1: the code identifies the server on its own.
        const pairingPayload = payload as { guildDiscordId?: unknown; code: unknown };
        if ((pairingPayload.guildDiscordId !== undefined && typeof pairingPayload.guildDiscordId !== "string") || typeof pairingPayload.code !== "string") {
          json(response, 400, { error: "guildDiscordId and code must be strings" });
          return;
        }
        // A personal code from the website (7.0): no guild, public dungeon runs only.
        if (isPersonalCode(pairingPayload.code)) {
          const personal = await exchangePersonalCode(personalStore, pairingPayload.code);
          if (!personal) { recordFailure(address); json(response, 401, { error: "This companion code is invalid, expired or already used. Press Sign in with Discord in the companion to connect it again." }); return; }
          json(response, 200, { ...personal, personal: true });
          return;
        }
        let serverId: string = typeof pairingPayload.guildDiscordId === "string" ? pairingPayload.guildDiscordId.trim() : "";
        if (!serverId) {
          const found = await findPairingServer(prisma, pairingPayload.code);
          if (found === "ambiguous") { json(response, 409, { error: "This code matches more than one server. Enter your Discord server ID too." }); return; }
          if (!found) { recordFailure(address); json(response, 401, { error: "Pairing code is invalid, expired, or already used. Run /character link again." }); return; }
          serverId = found;
        }
        if (!hostedPilot.allows(serverId)) { json(response, 403, { error: "This server is on Guilded Lite: companion sync unlocks when the Guilded owner approves it." }); return; }
        const guild = await prisma.guild.findUnique({ where: guildWhere(serverId), select: { id: true } });
        if (!guild) {
          json(response, 404, { error: "Guild is not initialized" });
          return;
        }
        let result;
        try { result = await exchangeCharacterPairingCode(prisma, serverId, pairingPayload.code); }
        catch (error) {
          if (!(error instanceof Error) || !error.message.startsWith("Pairing code is invalid")) throw error;
          recordFailure(address); json(response, 401, { error: "Pairing code is invalid, expired, or already used. Run /character link again." }); return;
        }
        json(response, 200, { ...result, guildDiscordId: serverId });
        return;
      }
      if (isCompanionMe) {
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const answer = await companionMe({
          async accountFor(tokenHash) {
            const member = await prisma.companionCredential.findFirst({ where: { tokenHash, revokedAt: null, member: { status: "ACTIVE" } }, select: { member: { select: { discordUserId: true, displayName: true } } } });
            if (member) {
              const web = await prisma.webAccount.findUnique({ where: { discordUserId: member.member.discordUserId }, select: { username: true, displayName: true } });
              return { discordUserId: member.member.discordUserId, username: web?.username ?? member.member.displayName, displayName: web?.displayName ?? member.member.displayName, personal: false };
            }
            const personal = await prisma.webCompanionCredential.findFirst({ where: { tokenHash, revokedAt: null }, select: { account: { select: { discordUserId: true, username: true, displayName: true } } } });
            return personal ? { ...personal.account, personal: true } : null;
          },
          servers: async (discordUserId) => (await signInServers(client, discordUserId)).map((server) => ({ discordId: server.discordId, name: server.name })),
          avatar: async (discordUserId) => client ? (await client.users.fetch(discordUserId)).displayAvatarURL({ size: 64, extension: "png" }) : null,
          async joinTarget(nameKey, realmKey) {
            const found = pickServer(await prismaInstallStore(prisma, (discordId) => client?.guilds.cache.get(discordId)?.name ?? null).candidates(nameKey, realmKey));
            if (!("pick" in found) || !hostedPilot.allows(found.pick.discordId)) return null;
            const row = { guild: await prisma.guild.findFirst({ where: { discordId: found.pick.discordId, scopeKey: "default" }, select: { discordId: true, page: { select: { inviteUrl: true } } } }) };
            if (!row.guild) return null;
            const name = client?.guilds.cache.get(row.guild.discordId)?.name ?? null;
            return name ? { discordId: row.guild.discordId, name, inviteUrl: row.guild.page?.inviteUrl ?? null } : null;
          }
        }, { tokenHash: hashCompanionSecret(secret), guild: url.searchParams.get("guild"), realm: url.searchParams.get("realm") });
        if (!answer) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        json(response, 200, answer);
        return;
      }
      if (isCards) {
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const tokenHash = hashCompanionSecret(secret);
        const owner = await prisma.companionCredential.findFirst({ where: { tokenHash, revokedAt: null, member: { status: "ACTIVE" } }, select: { member: { select: { discordUserId: true } } } })
          ?? await prisma.webCompanionCredential.findFirst({ where: { tokenHash, revokedAt: null }, select: { account: { select: { discordUserId: true } } } });
        const discordUserId = owner ? ("member" in owner ? owner.member.discordUserId : owner.account.discordUserId) : null;
        if (!discordUserId) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
        const allows = (id: string) => hostedPilot.allows(id);
        if (!await tcgAllowed(prisma, discordUserId, allows)) { json(response, 403, { error: "The card collection is off for your server, or you are not in a server that has Guilded." }); return; }
        try {
          if (request.method === "GET") { json(response, 200, await collectionFor(prisma as never, discordUserId, lang, allows)); return; }
          if (url.pathname.endsWith("/open")) {
            if (!allowCompanionRevocation(`cards:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
            json(response, 200, await openPack(prisma as never, discordUserId, lang, allows)); return;
          }
          const body = await readBody(request).catch(() => null) as { card?: unknown } | null;
          if (typeof body?.card !== "string" || body.card.length > 80) { json(response, 400, { error: "card is required." }); return; }
          json(response, 200, await craftCard(prisma as never, discordUserId, body.card, lang, allows)); return;
        } catch (error) {
          if (error instanceof TcgError) { json(response, error.status, { error: error.message }); return; }
          throw error;
        }
      }
      if (isClash) {
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const tokenHash = hashCompanionSecret(secret);
        const owner = await prisma.companionCredential.findFirst({ where: { tokenHash, revokedAt: null, member: { status: "ACTIVE" } }, select: { member: { select: { discordUserId: true } } } })
          ?? await prisma.webCompanionCredential.findFirst({ where: { tokenHash, revokedAt: null }, select: { account: { select: { discordUserId: true } } } });
        const discordUserId = owner ? ("member" in owner ? owner.member.discordUserId : owner.account.discordUserId) : null;
        if (!discordUserId) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
        if (!await tcgAllowed(prisma, discordUserId, (id) => hostedPilot.allows(id))) { json(response, 403, { error: "The card game is off for your server, or you are not in a server that has Guilded." }); return; }
        try {
          markSeenInApp(discordUserId);
          if (Object.hasOwn(DUEL_ROUTES, clashRoute)) {
            if (DUEL_ROUTES[clashRoute] === "POST" && !allowCompanionRevocation(`clash-pvp:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
            const reply = await handleDuelRoute(prisma as never, clashRoute, discordUserId, url.searchParams, () => readBody(request), (id) => hostedPilot.allows(id));
            json(response, reply.status, reply.body); return;
          }
          if (clashRoute.startsWith("trade") || clashRoute === "trades") {
            const allows = (id: string) => hostedPilot.allows(id);
            if (clashRoute === "trade/partners") { json(response, 200, await tradePartners(prisma as never, discordUserId, allows)); return; }
            if (clashRoute === "trade/cards") { json(response, 200, await tradableCards(prisma as never, discordUserId, lang)); return; }
            if (clashRoute === "trades") { json(response, 200, await listTrades(prisma as never, discordUserId, lang)); return; }
            if (clashRoute === "trade") {
              const id = url.searchParams.get("id") ?? "";
              if (!id || id.length > 40) { json(response, 400, { error: "id is required." }); return; }
              json(response, 200, await getTrade(prisma as never, discordUserId, id, lang)); return;
            }
            if (!allowCompanionRevocation(`clash-trade:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
            const body = await readBody(request).catch(() => null) as { to?: unknown; give?: unknown; want?: unknown; id?: unknown; off?: unknown } | null;
            if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
            if (clashRoute === "trade/settings") {
              if (typeof body.off !== "boolean") { json(response, 400, { error: "off (true or false) is required." }); return; }
              json(response, 200, await setTradingOff(prisma as never, discordUserId, body.off)); return;
            }
            if (clashRoute === "trade/offer") {
              if (typeof body.to !== "string" || !body.to || body.to.length > 32) { json(response, 400, { error: "to (a guildmate) is required." }); return; }
              json(response, 200, await offerTrade(prisma as never, discordUserId, { to: body.to, give: body.give, want: body.want ?? [] }, lang, allows)); return;
            }
            if (typeof body.id !== "string" || !body.id || body.id.length > 40) { json(response, 400, { error: "id is required." }); return; }
            if (clashRoute === "trade/edit") { json(response, 200, await editTrade(prisma as never, discordUserId, body.id, { give: body.give, want: body.want ?? [] }, lang)); return; }
            if (clashRoute === "trade/confirm") { json(response, 200, await confirmTrade(prisma as never, discordUserId, body.id, lang, allows)); return; }
            json(response, 200, await cancelTrade(prisma as never, discordUserId, body.id, lang)); return;
          }
          if (clashRoute === "matches") { json(response, 200, await listMatches(prisma as never, discordUserId)); return; }
          if (clashRoute === "pve") { json(response, 200, await pveProgress(prisma as never, discordUserId, lang)); return; }
          if (clashRoute === "match") {
            const id = url.searchParams.get("id") ?? "";
            if (!id || id.length > 40) { json(response, 400, { error: "id is required." }); return; }
            json(response, 200, await getMatch(prisma as never, discordUserId, id)); return;
          }
          if (!allowCompanionRevocation(`clash:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Try again in a minute." }); return; }
          const body = await readBody(request).catch(() => null) as { mode?: unknown; cls?: unknown; level?: unknown; opponent?: unknown; boss?: unknown; id?: unknown; action?: unknown } | null;
          if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          if (clashRoute === "start") {
            if ((body.mode !== "ai" && body.mode !== "pve") || !isClassKey(body.cls)) { json(response, 400, { error: "mode (ai or pve) and cls (your class) are required." }); return; }
            if (body.level !== undefined && !isAiLevel(body.level)) { json(response, 400, { error: "level must be easy, normal or hard." }); return; }
            if (body.opponent !== undefined && !isClassKey(body.opponent)) { json(response, 400, { error: "opponent must be a class." }); return; }
            if (body.mode === "pve" && (typeof body.boss !== "string" || body.boss.length > 40)) { json(response, 400, { error: "boss is required for the gauntlet." }); return; }
            json(response, 200, await startMatch(prisma as never, discordUserId, { mode: body.mode, cls: body.cls, ...(body.level !== undefined ? { level: body.level as never } : {}), ...(body.opponent !== undefined ? { opponentCls: body.opponent as never } : {}), ...(typeof body.boss === "string" ? { boss: body.boss } : {}) })); return;
          }
          if (typeof body.id !== "string" || !body.id || body.id.length > 40) { json(response, 400, { error: "id is required." }); return; }
          if (clashRoute === "concede") { json(response, 200, await concedeMatch(prisma as never, discordUserId, body.id)); return; }
          const action = parseIntent(body.action);
          if (!action) { json(response, 400, { error: "action is not a valid move." }); return; }
          json(response, 200, await submitIntent(prisma as never, discordUserId, body.id, action)); return;
        } catch (error) {
          if (error instanceof TcgError) { json(response, error.status, { error: error.message }); return; }
          throw error;
        }
      }
      if (isMeApi) {
        // The member's own characters and promotion progress. Credential -> Discord user; an id in a body is re-checked against that user.
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const tokenHash = hashCompanionSecret(secret);
        const owner = await prisma.companionCredential.findFirst({ where: { tokenHash, revokedAt: null, member: { status: "ACTIVE" } }, select: { member: { select: { discordUserId: true } } } })
          ?? await prisma.webCompanionCredential.findFirst({ where: { tokenHash, revokedAt: null }, select: { account: { select: { discordUserId: true } } } });
        const discordUserId = owner ? ("member" in owner ? owner.member.discordUserId : owner.account.discordUserId) : null;
        if (!discordUserId) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        if (mobileV1Route) {
          await mobileV1Route.handle({
            prisma, client: client ?? null, discordUserId, request, url,
            allows: (id) => hostedPilot.allows(id),
            body: async () => { const value = await readBody(request).catch(() => null) as unknown; return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; },
            allowWrite: (key) => allowCompanionRevocation(`${key}:${discordUserId}`),
            markGuildChanged,
            ok: (body) => privateJson(response, body),
            fail: (status, message, extra) => json(response, status, { ...extra, error: message })
          });
          return;
        }
        if (isMeCharacters) { privateJson(response, await meCharactersFor(prisma, discordUserId)); return; }
        if (isMePromotion) { privateJson(response, await mePromotionFor(prisma, discordUserId, (id) => hostedPilot.allows(id))); return; }
        if (isMeSignups) { privateJson(response, await mySignupsFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id))); return; }
        if (isMeRaidRecap) { privateJson(response, await raidRecapFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id))); return; }
        if (isMeCrafting) { privateJson(response, await craftingFor(prisma, discordUserId, url.searchParams.get("guild"), url.searchParams.get("q"), (id) => hostedPilot.allows(id),
          { category: url.searchParams.get("cat"), all: url.searchParams.get("all") === "1", tree: url.searchParams.get("tree") === "1" })); return; }
        if (isMeCraftCancel) {
          if (!allowCompanionRevocation(`craft-cancel:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Wait a minute and try again." }); return; }
          const body = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const outcome = await cancelCraftRequestFor(prisma, discordUserId, body, (id) => hostedPilot.allows(id));
          if (outcome.status !== "ok") {
            if (outcome.status === "refused") json(response, 409, { error: outcome.message });
            else if (outcome.status === "gone") json(response, 404, { error: "That craft request is not in your guild." });
            else json(response, 400, { error: "That craft request is not valid." });
            return;
          }
          markGuildChanged(outcome.guildId);
          privateJson(response, { ok: true, id: outcome.id });
          // The Discord post and the crafter hear about it, like a cancel from the addon. Never fails the answer.
          if (client) {
            void withGuildScope(prisma, outcome.guildId, () => announceOrderChanges(client, outcome.guildDiscordId, [{ requestId: outcome.id, action: "cancel", memberId: outcome.memberId, character: "" }]))
              .catch((error: unknown) => console.warn("Phone app: craft cancel update failed:", error instanceof Error ? error.message : String(error)));
          }
          return;
        }
        if (isMeCraftRequest) {
          if (!allowCompanionRevocation(`craft-request:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Wait a minute and try again." }); return; }
          const body = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const outcome = await requestCraftFor(prisma, discordUserId, body, (id) => hostedPilot.allows(id));
          if (outcome.status !== "ok") {
            if (outcome.status === "refused") json(response, 409, { error: outcome.message });
            else if (outcome.status === "gone") json(response, 404, { error: "Nobody in the guild knows that recipe any more." });
            else json(response, 400, { error: "That craft request is not valid." });
            return;
          }
          markGuildChanged(outcome.guildId);
          privateJson(response, { ok: true, id: outcome.id });
          // Posted like a Discord or in-game request (forum post or the craft orders line, the asked crafter pinged). Never fails the answer;
          // a request that did not reach Discord stays in the guild's open list and every addon's Orders page.
          if (client && !postingCraftRequests.has(outcome.id)) {
            postingCraftRequests.add(outcome.id);
            void (async () => {
              try {
                if (!await craftRequestNeedsPost(outcome.id)) return;
                const discordGuild = await client.guilds.fetch(outcome.guildDiscordId).catch(() => null);
                await withGuildScope(prisma, outcome.guildId, () => postCraftRequest(discordGuild, outcome.id, outcome.asked));
              } catch (error) { console.warn("Phone app: craft request post failed:", error instanceof Error ? error.message : String(error)); }
              finally { postingCraftRequests.delete(outcome.id); }
            })();
          }
          return;
        }
        if (isMeMarketLedger) {
          if (!allowCompanionRevocation(`market-ledger:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Wait a minute and try again." }); return; }
          const summary = cleanLedger(await readBody(request).catch(() => null));
          if (!summary) { json(response, 400, { error: "That ledger summary is not valid." }); return; }
          await saveLedger(prisma, discordUserId, summary);
          privateJson(response, { ok: true, items: summary.items.length });
          return;
        }
        if (isMeGuildPrices) {
          if (!allowCompanionRevocation(`goldcandle-prices:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Wait a minute and try again." }); return; }
          const upload = cleanSharedUpload(await readBody(request).catch(() => null), Math.floor(Date.now() / 1000));
          if (!upload) { json(response, 400, { error: "Those prices are not valid." }); return; }
          const answer = await shareGuildPrices(prisma, discordUserId, upload, (id) => hostedPilot.allows(id));
          if (answer.status === "not-member") { json(response, 403, { error: "Guild prices are for members of a Guilded server.", reason: "not-member" }); return; }
          const packed = sharedResponse({ ok: true, houses: answer.houses }, acceptsGzip(request.headers["accept-encoding"]));
          response.writeHead(200, packed.headers);
          response.end(packed.body);
          return;
        }
        if (isMeSupporter) { privateJson(response, await supporterStatusFor(prismaSupporterStore(prisma), discordUserId, new Date())); return; }
        if (isMeDailyRun) { privateJson(response, await dailyRunFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id), new Date(), versionOf(url.searchParams.get("v")))); return; }
        if (isMeDailyRunSubmit) {
          if (!allowCompanionRevocation(`daily-run:${discordUserId}`)) { json(response, 429, { error: "Too many requests. Wait a minute and try again." }); return; }
          const body = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const outcome = await submitDailyRun(prisma, discordUserId, body, (id) => hostedPilot.allows(id));
          if (outcome.status === "ok") { privateJson(response, outcome.answer); return; }
          const code = { invalid: 400, gone: 404, version: 409, closed: 409, conflict: 409 }[outcome.status];
          json(response, code, { error: outcome.message, reason: outcome.status });
          return;
        }
        if (isMeGuildRoster) {
          const roster = await guildRosterFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id));
          if (!roster) { json(response, 404, { error: "Sign in as a member of this guild to see its members." }); return; }
          privateJson(response, roster); return;
        }
        if (isMeGuildBank) {
          const bank = await guildBankFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id));
          if (bank.status === "gone") { json(response, 404, { error: "Sign in as a member of this guild to see its bank." }); return; }
          privateJson(response, bank.status === "off" ? { off: true } : bank); return;
        }
        if (isMeRaidLoot) {
          const loot = await raidLootFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id));
          if (!loot) { json(response, 404, { error: "Sign in as a member of this guild first." }); return; }
          privateJson(response, loot); return;
        }
        if (isMeBankRequest) {
          if (!allowCompanionRevocation(`bank-request:${discordUserId}`)) { json(response, 429, { error: "Too many changes. Wait a minute and try again." }); return; }
          const wanted = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!wanted || typeof wanted !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const bank = createBankService(prisma);
          const outcome = await bankRequestFor(prisma, bank, discordUserId, wanted, (id) => hostedPilot.allows(id));
          if (outcome.status === "invalid") { json(response, 400, { error: "That request is not valid." }); return; }
          if (outcome.status === "gone") { json(response, 404, { error: "Sign in as a member of this guild first." }); return; }
          if (outcome.status === "refused") { json(response, 409, { error: outcome.message }); return; }
          // The officer card, as /bank request posts it. Never fails the request.
          if (client) {
            const full = await prisma.bankRequest.findUnique({ where: { id: outcome.id }, include: { member: true } });
            if (full) await postRequestCard(client, prisma, full).catch((error: unknown) => console.warn("Bank request card failed", error));
          }
          privateJson(response, { ok: true, id: outcome.id, item: outcome.item }); return;
        }
        if (isMeGuildFeed) { privateJson(response, await guildFeedFor(prisma, discordUserId, url.searchParams.get("guild"), (id) => hostedPilot.allows(id), new Date(), feedDays(url.searchParams.get("days")))); return; }
        if (isMeSignup) {
          if (!allowCompanionRevocation(`raid-signup:${discordUserId}`)) { json(response, 429, { error: "Too many changes. Wait a minute and try again." }); return; }
          const answer = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!answer || typeof answer !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const outcome = await signUpFor(prisma, createRaidService(prisma), discordUserId, answer, (id) => hostedPilot.allows(id), async (effects) => {
            // What the post's buttons do after a change: refresh the signup post, tell a promoted or bumped player. Never fails the answer.
            if (!client) return;
            try {
              const { syncSignupEmbed, tellBumped, tellPromoted } = await import("./commands/raid.js");
              await tellBumped(client, effects.bumped);
              await tellPromoted({ client }, effects.promoted);
              await syncSignupEmbed(await client.guilds.fetch(effects.guildDiscordId), effects.guildId, effects.raidId);
            } catch (error) { console.warn("Phone app: raid sign-up follow-up failed:", error instanceof Error ? error.message : String(error)); }
          });
          if (outcome.status === "ok") { privateJson(response, { ok: true, signup: outcome.signup }); return; }
          if (outcome.status === "invalid") { json(response, 400, { error: "That sign-up answer is not valid." }); return; }
          if (outcome.status === "gone") { json(response, 404, { error: "That raid is no longer open." }); return; }
          if (outcome.status === "closed") { json(response, 409, { error: "Signups are closed for this raid.", closed: true, closesAt: outcome.closesAt }); return; }
          json(response, 409, { error: outcome.message });
          return;
        }
        if (isMeReserve) {
          if (!allowCompanionRevocation(`reserve:${discordUserId}`)) { json(response, 429, { error: "Too many changes. Wait a minute and try again." }); return; }
          const wanted = await readBody(request).catch(() => null) as Record<string, unknown> | null;
          if (!wanted || typeof wanted !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
          const outcome = await reserveFor(prisma, discordUserId, wanted, (id) => hostedPilot.allows(id));
          if (outcome.status === "ok") { privateJson(response, { ok: true, outcome: outcome.outcome }); return; }
          if (outcome.status === "invalid") { json(response, 400, { error: "That reserve request is not valid." }); return; }
          if (outcome.status === "gone") { json(response, 404, { error: "That character is not one of yours." }); return; }
          json(response, 409, { error: outcome.message });
          return;
        }
        if (!allowCompanionRevocation(`me-characters:${discordUserId}`)) { json(response, 429, { error: "Too many changes. Wait a minute and try again." }); return; }
        const body = await readBody(request).catch(() => null) as { character?: unknown } | null;
        if (!body || typeof body !== "object") { json(response, 400, { error: "A JSON body is required." }); return; }
        const outcome = isMeMain ? await makeMainFor(prisma, discordUserId, body.character) : await unlinkFor(prisma, client ?? null, discordUserId, body.character);
        if (outcome.status === "ok") { privateJson(response, { ok: true, ...await meCharactersFor(prisma, discordUserId) }); return; }
        if (outcome.status === "forbidden") { json(response, 403, { error: "That character is not one of yours." }); return; }
        if (outcome.status === "gone") { json(response, 409, { error: "That character was already unlinked." }); return; }
        json(response, 503, { error: "That could not be done right now. Try again later." });
        return;
      }
      if (isAlbum) {
        // Phone badge album: the signed-in member's own stored achievements (companion-album.ts). Read-only.
        const secret = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
        if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) { json(response, 401, { error: "Sign in with Discord in the companion first." }); return; }
        const tokenHash = hashCompanionSecret(secret);
        const owner = await prisma.companionCredential.findFirst({ where: { tokenHash, revokedAt: null, member: { status: "ACTIVE" } }, select: { member: { select: { discordUserId: true } } } })
          ?? await prisma.webCompanionCredential.findFirst({ where: { tokenHash, revokedAt: null }, select: { account: { select: { discordUserId: true } } } });
        const discordUserId = owner ? ("member" in owner ? owner.member.discordUserId : owner.account.discordUserId) : null;
        if (!discordUserId) { recordFailure(address); json(response, 401, { error: "This companion link is no longer valid. Sign in with Discord again." }); return; }
        json(response, 200, await albumFor(prisma, discordUserId, url.searchParams.get("lang") === "fr" ? "fr" : "en", (id) => hostedPilot.allows(id)));
        return;
      }
      if (isPersonalStatus) {
        const secret = request.headers["x-companion-credential"];
        const account = await personalAccess(personalStore, typeof secret === "string" ? secret : undefined);
        if (!account) { recordFailure(address); json(response, 401, { error: "This personal companion link is no longer valid. Sign in again." }); return; }
        json(response, 200, { ok: true, scope: "personal" });
        return;
      }
      if (isPublicRuns) {
        // Personal companions (website accounts) send their own finished dungeon runs.
        const secret = request.headers["x-companion-credential"];
        const account = await personalAccess(personalStore, typeof secret === "string" ? secret : undefined);
        if (!account) { recordFailure(address); json(response, 401, { error: "Press Sign in with Discord in the companion to connect it." }); return; }
        if (!allowPublicUpload(account.accountId)) { json(response, 429, { error: "Too many uploads in the last hour. Try again later." }); return; }
        const body = await readBody(request) as { character?: { name?: unknown; displayName?: unknown; realm?: unknown; gameEdition?: unknown; interface?: unknown }; runs?: unknown; includeScore?: unknown; characters?: unknown } | null;
        let gameEdition;
        try {
          gameEdition = gameEditionOf(body?.character ?? {});
          assertForeverEdition(gameEdition);
        } catch (error) {
          json(response, 409, { error: error instanceof Error ? error.message : "Invalid WoW edition" }); return;
        }
        const character = typeof body?.character?.name === "string" ? body.character.name.slice(0, 40) : null;
        const parsedDisplay = addonCharacterSchema.shape.displayName.safeParse(body?.character?.displayName);
        const displayName = parsedDisplay.success ? parsedDisplay.data : undefined;
        if (!character) { json(response, 400, { error: "character.name is required" }); return; }
        return await withEdition(gameEdition, async () => {
        const rawRealm = typeof body?.character?.realm === "string" ? body.character.realm.trim().slice(0, 100) : "";
        const realm = gameEdition === "forever" ? rawRealm : realmKey(rawRealm);
        if (gameEdition !== "forever" && !realm) { json(response, 400, { error: "character.realm is required" }); return; }
        try {
          // (9.3.0) The account's other saved characters: a run of any of them counts and links, not only the one that logged in last.
          const own = [{ name: character, realm }, ...(Array.isArray(body?.characters) ? body.characters : []).slice(0, 12).flatMap((entry: { name?: unknown; realm?: unknown } | null) => {
            const name = typeof entry?.name === "string" ? entry.name.trim().slice(0, 40) : "";
            if (!name) return [];
            const otherRealm = typeof entry?.realm === "string" ? entry.realm.trim().slice(0, 100) : "";
            return [{ name, realm: gameEdition === "forever" ? otherRealm : realmKey(otherRealm) }];
          })];
          const others = own.slice(1).map((entry) => characterKey(entry.name, entry.realm, gameEdition));
          const result = await ingestPublicRuns(publicRuns, { uploaderKey: `account:${account.accountId}`, gameEdition, character: characterKey(character, realm, gameEdition), characters: others, source: "personal", runs: body?.runs });
          const refs = [...result.accepted, ...result.confirmed, ...result.duplicates];
          let scoreCharacter = { name: character, realm };
          if (refs.length) {
            // Link only this uploader's own characters (the one that logged in and the account's saved ones) in a run accepted
            // from this request. Party members are never claimed as the account's alts.
            const players = await prisma.publicRunPlayer.findMany({
              where: { OR: ownPlayersFilter(own, gameEdition === "forever"), run: { gameEdition, runRef: { in: refs }, status: "ACCEPTED", uploads: { some: { uploaderKey: `account:${account.accountId}` } } } },
              select: { character: true, realm: true }, distinct: ["character", "realm"]
            });
            for (const player of players) if (player.realm) await prisma.webCharacter.upsert({
              where: { accountId_gameEdition_name_realm: { accountId: account.accountId, gameEdition, name: player.character, realm: player.realm } },
              create: { accountId: account.accountId, gameEdition, name: player.character, realm: player.realm, ...(displayName ? { displayName } : {}) }, update: displayName ? { displayName } : {}
            });
            // The score shown is the logged-in character's when it ran, else the first own character that did.
            scoreCharacter = pickScoreCharacter(players, { name: character, realm });
          }
          // Explicit opt-in keeps old companions' response and cost unchanged. Public
          // data may be read without claiming ownership; names are always realm-scoped.
          const publicScore = body?.includeScore === true && scoreCharacter.realm && scoreCharacter.realm !== "-"
            ? publicAddonBoard(await prismaLeaderboardStore(prisma).characterRuns(scoreCharacter.name, scoreCharacter.realm), { character: scoreCharacter.name, realm: scoreCharacter.realm },
              publicSeasons(new Date(), await loadOfficialWindows(prisma))) : undefined;
          json(response, 200, { ...result, gameEdition, ...(body?.includeScore === true ? { publicScore: publicScore ?? null } : {}), botVersion: BOT_VERSION });
        } catch (error) {
          if (error instanceof PublicUploadError) { json(response, error.status, { error: error.message }); return; }
          throw error;
        }
        });
      }
      const payload = isImport || isPoeUpload || (isMobileDevice && request.method === "POST") || isMobileRaidReminder || isMobileRaidCreate || isMobileAttendanceEdit || isPoeLevels || isManageEdit || isHubEdit || isClaimEdit || isMapEdit ? await readBody(request) : null;
      const bodyReadAt = Date.now();
      const requestPayload = payload as { guildDiscordId?: unknown; export?: unknown } | null;
      const guildDiscordId = isStandings || isPoeStatus || isPoeRecent || isManageView || isHubView || isClaimView || isMapView || isMobileRaidRoster || isMobileRaidTemplates || isMobileAttendanceView || (isMobileDevice && request.method === "GET") ? url.searchParams.get("guild") : requestPayload?.guildDiscordId;
      if (typeof guildDiscordId !== "string") { json(response, 400, { error: "guildDiscordId is required" }); return; }
      if (!hostedPilot.allows(guildDiscordId)) { json(response, 403, { error: "This server is on Guilded Lite: companion sync unlocks when the Guilded owner approves it." }); return; }
      const header = request.headers["x-companion-credential"] ?? request.headers.authorization?.replace(/^Bearer\s+/i, "");
      // The credential binds the in-game guild. A caller cannot change scope by
      // substituting another guild ID in a request or selecting another file.
      // GET standings polls reuse who-is-this for 30 s (standings-auth-cache.ts); every other route checks in full.
      const cachedAuth = isStandings && typeof header === "string" ? standingsAuth.get(header, guildDiscordId) : undefined;
      const credential = cachedAuth ? { member: { guild: cachedAuth.guild } } : typeof header === "string" ? await prisma.companionCredential.findFirst({
        where: { ...(isMobileDevice ? credentialBySecret(header) : { tokenHash: hashCompanionSecret(header) }), revokedAt: null, member: { guild: { discordId: guildDiscordId }, status: "ACTIVE" } },
        // One query for the credential, its member and the guild with its Discord scope: companionAccess and the guild scope reuse it
        // (they each looked the same credential and guild up again: 2 of the 4 round trips of `auth` + `access`, 20 Nov 2026).
        select: { memberId: true, mobileDevice: { select: { id: true } }, member: { select: { discordUserId: true, guild: { include: { wowSpace: true } } } } }
      }) : null;
      const guild = credential?.member.guild;
      if (!guild) { json(response, 401, { error: "Pair this companion with /character link in the selected in-game guild." }); return; }
      return await runInGuildScope(guildScopeOf(guild) ?? await loadGuildScope(prisma, guild.id, guildDiscordId), async () => {
      const scopeLoadedAt = Date.now();
      const access = cachedAuth ? cachedAuth.access : typeof header === "string" ? await companionAccess(prisma, client, guild.id, guild.discordId, header, isMobileDevice, { known: credential && "memberId" in credential && credential.memberId ? { memberId: credential.memberId, discordUserId: credential.member.discordUserId } : undefined, cacheMs: isImport ? 10_000 : 0 })
        .catch(async (error: unknown) => {
          if (!(error instanceof BotLeftServer)) throw error;
          // A server with several in-game guilds has one row each: the default one carries the Discord server's own name.
          const [settings, home] = await Promise.all([
            prisma.guildSettings.findUnique({ where: { guildId: guild.id }, select: { language: true } }),
            prisma.guild.findFirst({ where: { discordId: guild.discordId, scopeKey: "default" }, select: { name: true } })
          ]).catch(() => [null, null] as const);
          const server = home?.name ?? guild.name;
          const body = { error: leftServerText(server, asLang(settings?.language)), code: LEFT_SERVER_CODE, server };
          // A definite answer for the apps that stop on it: companions that say so, and the phone's pages (asked for on open, never in a
          // loop). Older companions sync again by themselves only after a 503, so they keep one, with a long wait (docs/COMPAT_POLICY.md).
          if (!(isImport || isStandings || isClaimView || isClaimEdit || isPoeUpload || isPoeLevels || isPoeStatus || isPoeRecent) || headerOf(request, "x-companion-left-server")) json(response, 410, body);
          else {
            response.setHeader("retry-after", String(leftServerRetrySeconds()));
            json(response, 503, body);
          }
          return LEFT_SERVER_ANSWERED;
        }) : null;
      if (access === LEFT_SERVER_ANSWERED) return;
      const accessAt = Date.now();
      // Only the phone app ever registers a phone, so a companion can never pass for one (old companions name no version).
      const phone = cachedAuth ? cachedAuth.phone : !!(credential && "mobileDevice" in credential && credential.mobileDevice);
      if (isStandings && access && !cachedAuth && typeof header === "string") standingsAuth.set(header, guildDiscordId, { guild, access, phone });
      if (!access) {
        if (wellFormedCredential(header)) recordFailure(address);
        json(response, 401, { error: "Pair this companion with /character link. The shared upload token no longer grants access." }); return;
      }
      if (isImport && headerOf(request, "x-companion-health")) void recordHealthReport(prisma, { guildId: guild.id, ownerKey: `member:${access.memberId ?? access.actorId}`, memberId: access.memberId ?? null, header: headerOf(request, "x-companion-health"), version: clientVersion });
      if (isMobileDevice) {
        // helpCalls and raidSpots are additive (phone app 0.6.0); older apps read only `enabled`.
        if (request.method === "GET") { json(response, 200, { ok: true, ...await mobileDeviceStatus(prisma, header as string) }); return; }
        const device = await configureMobileDevice(prisma, header as string, payload);
        json(response, 200, { ok: true, enabled: device.enabled, helpCalls: device.helpCalls, raidSpots: device.raidSpots, newRaids: device.newRaids, raidNudges: device.raidNudges,
          raidReminders: device.raidReminders, raidChanges: device.raidChanges, helpChannel: device.helpChannel,
          groupJoins: device.groupJoins, groupAccepted: device.groupAccepted, groupFull: device.groupFull, groupMatches: device.groupMatches, groupFilter: device.groupFilter ?? null });
        return;
      }
      if (isMobileRaidRoster || isMobileRaidReminder) {
        // Who is coming is open to every member of the guild (Kevin, 11 Dec 2026); "has not answered" and the reminder stay behind the same
        // officer check as the companion's officer pages: a fresh Discord role read (companionAccess), never the phone's word.
        const leads = Boolean(access.officer || access.raidLeader);
        if (!access.memberId || (isMobileRaidReminder && !leads)) { json(response, 403, { error: "Only officers and raid leaders can see this." }); return; }
        if (isMobileRaidRoster) {
          const outcome = await officerRaidRoster(prisma, guild.id, url.searchParams.get("raid"), new Date(), { officer: leads, memberId: access.memberId });
          if (outcome.status === "invalid") { json(response, 400, { error: "That raid is not valid." }); return; }
          if (outcome.status === "gone") { json(response, 404, { error: "That raid is no longer open." }); return; }
          privateJson(response, outcome.roster);
          return;
        }
        if (!allowManageWrite(access.memberId)) { json(response, 429, { error: "Too many changes in a short time. Try again in a few minutes." }); return; }
        const outcome = await sendOfficerReminder(prisma, guild.id, (payload as { raidId?: unknown } | null)?.raidId);
        if (outcome.status === "invalid") { json(response, 400, { error: "That raid is not valid." }); return; }
        if (outcome.status === "gone") { json(response, 404, { error: "That raid is no longer open." }); return; }
        if (outcome.status === "closed") { json(response, 409, { error: "Signups are closed for this raid.", closed: true }); return; }
        privateJson(response, { ok: true, sent: outcome.sent, alreadyReminded: outcome.alreadyReminded, withoutPhone: outcome.withoutPhone });
        return;
      }
      if (isMobileRaidManage) {
        // Officers and raid leaders only, the same fresh Discord role check as the raid roster above.
        if (!access.memberId || !(access.officer || access.raidLeader)) { json(response, 403, { error: "Only officers and raid leaders can do this." }); return; }
        if (isMobileRaidTemplates) { privateJson(response, await raidTemplatesFor(prisma, guild.id)); return; }
        if (isMobileAttendanceView) {
          const view = await attendanceView(prisma, guild.id, url.searchParams.get("raid"));
          if (view.status === "invalid") { json(response, 400, { error: "That raid is not valid." }); return; }
          if (view.status === "gone") { json(response, 404, { error: "That raid is no longer open." }); return; }
          privateJson(response, { raid: view.raid, players: view.players }); return;
        }
        if (!allowManageWrite(access.memberId)) { json(response, 429, { error: "Too many changes in a short time. Try again in a few minutes." }); return; }
        const body = (payload ?? {}) as { raidId?: unknown; start?: unknown; end?: unknown; memberId?: unknown; status?: unknown; template?: unknown; time?: unknown };
        const actor = access.actorId;
        const raids = createRaidService(prisma);
        const refreshPost = async (raidId: string) => {
          if (!client) return;
          try {
            const { syncSignupEmbed } = await import("./commands/raid.js");
            await syncSignupEmbed(await client.guilds.fetch(guild.discordId), guild.id, raidId);
          } catch (error) { console.warn("Phone app: raid post refresh failed:", error instanceof Error ? error.message : String(error)); }
        };
        if (isMobileRaidCreate) {
          const outcome = await createRaidFromTemplate(prisma, raids, guild.id, actor, body);
          if (outcome.status === "invalid") { json(response, 400, { error: "That raid request is not valid." }); return; }
          if (outcome.status === "gone") { json(response, 404, { error: "That template was not found." }); return; }
          if (outcome.status === "refused") { json(response, 409, { error: outcome.message }); return; }
          await refreshPost(outcome.raid.id);
          privateJson(response, { ok: true, raid: outcome.raid }); return;
        }
        const outcome = await manageRaid(prisma, raids, guild.id, actor, body);
        if (outcome.status === "invalid") { json(response, 400, { error: "That change is not valid." }); return; }
        if (outcome.status === "gone") { json(response, 404, { error: "That raid or player is not on this raid." }); return; }
        if (outcome.status === "refused") { json(response, 409, { error: outcome.message }); return; }
        if (body.start === true) await refreshPost(body.raidId as string);
        // Ended from the phone (page review 4): what /lead end does after ending, with the EP proposal posted for officers to approve.
        const ended = body.end === true ? await endedFromPhone(client, guild, body.raidId as string, actor, refreshPost) : null;
        const view = await attendanceView(prisma, guild.id, body.raidId);
        privateJson(response, { ok: true, ...(ended ? { ended } : {}), ...(view.status === "ok" ? { raid: view.raid, players: view.players } : {}) }); return;
      }
      if (isMapView || isMapEdit) {
        // Signed-in members of this guild only (the credential is bound to it); never public, never cached.
        if (!access.memberId) { json(response, 403, { error: "Sign in as a member of this guild to see the guild map." }); return; }
        if (isMapEdit) {
          const share = (payload as { share?: unknown } | null)?.share;
          if (typeof share !== "boolean") { json(response, 400, { error: "share must be true or false" }); return; }
          const done = await setMapSharing(prisma, access.memberId, share);
          privateJson(response, { ok: true, ...done, map: await guildMapFor(prisma, guild.id, access.memberId) });
          return;
        }
        privateJson(response, await guildMapFor(prisma, guild.id, access.memberId));
        return;
      }
      if (isClaimView || isClaimEdit) {
        // The member's own offers only (the credential names the member); never lists another member's installs.
        if (!access.memberId) { json(response, 403, { error: "Sign in as a member of this guild first." }); return; }
        if (isClaimView) {
          const offers = await offersFor(prisma, access.memberId);
          privateJson(response, { offers: offers.map((offer) => ({ deviceId: offer.deviceId, characters: offer.characters, taken: offer.taken })) });
          return;
        }
        const choice = payload as { deviceId?: unknown; action?: unknown } | null;
        if (typeof choice?.deviceId !== "string" || choice.deviceId.length > 64 || (choice.action !== "link" && choice.action !== "later")) { json(response, 400, { error: "deviceId and action (link or later) are required" }); return; }
        if (!allowManageWrite(access.memberId)) { json(response, 429, { error: "Too many changes in a short time. Try again in a few minutes." }); return; }
        if (choice.action === "later") {
          if (!(await snoozeOffer(prisma, access.memberId, choice.deviceId))) { json(response, 404, { error: "That offer is not available any more." }); return; }
          privateJson(response, { ok: true, snoozed: true });
          return;
        }
        const result = await claimOffer(prisma, access.memberId, choice.deviceId);
        if (!result) { json(response, 404, { error: "That offer is not available any more." }); return; }
        if (result.linked.length) markGuildChanged(guild.id);
        privateJson(response, { ok: true, linked: result.linked, skipped: result.skipped });
        return;
      }
      if (isHubView) {
        // The /setup checklist is read from Discord for officers only; if Discord cannot be reached the page says so.
        let checks = null;
        if (access.officer && client) {
          const language = url.searchParams.get("lang") === "fr" ? "fr" : "en";
          try {
            const { gatherFacts } = await import("./commands/setup.js");
            const discordGuild = await client.guilds.fetch(guild.discordId);
            const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
            if (settings) checks = setupChecks(await gatherFacts(discordGuild, guild.id, settings), language);
          } catch (error) { console.warn("Companion hub could not read the setup checklist", error); }
        }
        // What the companion's Link everything list shows next to the characters (link-status.ts): never fails the hub.
        const link = await memberLinkStatus(prisma, access.actorId, guild.id).catch(() => null);
        const battleTag = link?.battleNet ? (await prisma.battleNetIdentity.findFirst({ where: { account: { discordUserId: access.actorId } }, select: { battleTag: true } }).catch(() => null))?.battleTag ?? null : null;
        const view = await hub.view(guild.id, access, checks);
        // The Discord server's own name, from the bot's cache, so the companion can show it beside each character.
        const withServers = { ...view, characters: view.characters.map((c) => ({ ...c, guild: { ...c.guild, serverName: client?.guilds.cache.get(c.guild.discordId)?.name ?? null } })) };
        // Page review 16: the server's icon for the phone's banner (optional; older phones ignore it).
        const { guildIconUrl } = await import("./services/guild-icon.js");
        const withIcon = { ...withServers, guild: { ...withServers.guild, iconUrl: guildIconUrl(client, guild.discordId) } };
        json(response, 200, { ...withIcon, ...(link ? { link: { battleNet: link.battleNet, characters: link.characters, battleTag } } : {}), botVersion: BOT_VERSION });
        return;
      }
      if (isHubEdit) {
        if (!allowManageWrite(access.memberId)) { json(response, 429, { error: "Too many changes in a short time. Try again in a few minutes." }); return; }
        let result;
        try { result = await hub.applyServer(guild.id, access, (payload as { change?: unknown }).change); }
        catch (error) {
          if (error instanceof ManageError) { json(response, error.status, { error: error.message }); return; }
          if (error instanceof ZodError) { json(response, 400, { error: "That change is not valid." }); return; }
          throw error;
        }
        markGuildChanged(guild.id);
        if (result.audit) await auditService.record({ guildId: guild.id, actorId: access.actorId, action: "CONFIG_UPDATED", metadata: { via: "companion", ...result.audit } });
        json(response, 200, { ok: true, message: result.message, botVersion: BOT_VERSION });
        return;
      }
      if (isManageView) {
        json(response, 200, { ...await manage.view(guild.id, access), botVersion: BOT_VERSION });
        return;
      }
      if (isManageEdit) {
        if (!allowManageWrite(access.memberId)) { json(response, 429, { error: "Too many changes in a short time. Try again in a few minutes." }); return; }
        let result;
        try { result = await manage.apply(guild.id, access, (payload as { change?: unknown }).change); }
        catch (error) {
          if (error instanceof ManageError) { json(response, error.status, { error: error.message }); return; }
          // The services' own short messages ("not in this core", a realm mismatch) are shown; a database error is not.
          if (error instanceof Error && !(error instanceof ZodError) && !error.constructor.name.startsWith("Prisma") && error.message.length < 300) { json(response, 400, { error: error.message }); return; }
          throw error;
        }
        markGuildChanged(guild.id);
        if (result.audit) await auditService.record({ guildId: guild.id, actorId: access.actorId, action: "CONFIG_UPDATED", ...(result.rosterCoreId ? { entityId: result.rosterCoreId } : {}), metadata: { via: "companion", ...result.audit } });
        if (result.rosterCoreId) {
          // The roster message and the core's role follow the change, as after /core add (never throws).
          const discordGuild = client ? await client.guilds.fetch(guild.discordId).catch(() => null) : null;
          // A new loot method also shows on the core's upcoming raids and its recruiting post.
          if (result.lootChanged) await refreshCoreLoot(discordGuild, prisma, guild.id, result.rosterCoreId);
          else await syncCoreRoster(discordGuild, prisma, guild.id, result.rosterCoreId);
        }
        json(response, 200, { ok: true, message: result.message, ...(result.rosterCoreId ? { rosterCoreId: result.rosterCoreId } : {}), botVersion: BOT_VERSION });
        return;
      }
      // Forever-only focus (companion/active-games.mjs): PoE2 is paused. Old companions are told tracking is off
      // (status) or that it is paused (everything else); nothing is stored and saved data stays untouched.
      if ((isPoeRecent || isPoeStatus || isPoeLevels || isPoeUpload) && !POE_TRACKING_ENABLED) {
        if (isPoeStatus) json(response, 200, { enabled: false, paused: true, botVersion: BOT_VERSION });
        else json(response, 409, { error: GAME_ON_HOLD_NOTE[0], paused: true });
        return;
      }
      if (isPoeRecent) {
        const visits = await createPoeMappingService(prisma).recent(guild.id, access.memberId);
        json(response, 200, { visits: visits.map(row => ({ character: row.character, league: row.league, mode: row.mode, areaId: row.areaId, areaName: poeAreaName(row.areaId), areaLevel: row.areaLevel, startedAt: row.startedAt, endedAt: row.endedAt, durationSeconds: row.durationSeconds, endReason: row.endReason })), botVersion: BOT_VERSION }); return;
      }
      if (isPoeStatus) {
        const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
        json(response, 200, { enabled: settings?.poeTrackingEnabled ?? false, botVersion: BOT_VERSION });
        return;
      }
      if (isPoeLevels) {
        const result = await createPoeMappingService(prisma).ingestLevels(guild.id, access.memberId, payload);
        json(response, 200, { ...result, botVersion: BOT_VERSION });
        return;
      }
      if (isPoeUpload) {
        const result = await createPoeMappingService(prisma).ingest(guild.id, access.memberId, payload);
        json(response, 200, { ...result, botVersion: BOT_VERSION });
        return;
      }
      if (isStandings) {
        // A companion that has this answer already says so (header, or `since` because the
        // website proxy forwards only a few headers); it may also wait for the next change.
        const ifNoneMatch = (typeof request.headers["if-none-match"] === "string" ? request.headers["if-none-match"] : null) ?? url.searchParams.get("since");
        const waitMs = Math.max(0, Math.min(15, Number(url.searchParams.get("wait")) || 0)) * 1000;
        const answer = await standingsFeed.get({
          guildId: guild.id, memberKey: `${access.memberId}:${access.actorId}:${access.officer ? 1 : 0}${access.raidLeader ? "l" : ""}${phone ? "p" : ""}`, ifNoneMatch, waitMs,
          header: { protocolVersion: PROTOCOL_VERSION, ...compatFields(null), botVersion: BOT_VERSION, features: COMPANION_FEATURES, gameEdition: guild.gameEdition, wowGuildId: guild.id, wowGuildName: guild.name },
          compose: () => standingsParts(guild, { ...access, phone }, client)
        });
        response.setHeader("etag", answer.etag);
        response.setHeader("vary", "Accept-Encoding");
        if (answer.status === 304) { response.writeHead(304); response.end(); return; }
        // Caddy here does not compress, so the bot does (once per build, cached): the body is ~1 MB of JSON.
        if (answer.gzip && acceptsGzip(request.headers["accept-encoding"])) {
          const packed = await answer.gzip();
          response.writeHead(200, { "content-type": "application/json; charset=utf-8", "content-encoding": "gzip", "content-length": packed.length });
          response.end(packed);
          return;
        }
        response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        response.end(answer.body);
        return;
      }
      if (!requestPayload?.export) { json(response, 400, { error: "export is required" }); return; }
      const pairedMemberId = access.memberId;
      const createdBy = access.actorId;
      // From the first line of the handler: `body` (read, gunzip, parse), `auth` (credential and guild scope) and `access` come first.
      const uploadTimer = createUploadTimer(requestStartedAt);
      uploadTimer.mark("body", bodyReadAt); uploadTimer.mark("auth", scopeLoadedAt); uploadTimer.mark("access", accessAt);
      const timed = uploadTimer.time;
      const mark = uploadTimer.mark;
      response.once("close", () => console.info(uploadTimer.line(guild.id, Number(request.headers["content-length"]) || 0, !!access.officer)));
      let preview = await timed("preview", () => importService.preview(guild.id, requestPayload.export, createdBy));
      // (9.3.1) Runs that only reached the uploader's addon through a party or raid never enter a guild lane, signed in or not: they go
      // to the public boards' relay lane (relay-public.ts), with "group:" receipts so a later guildmate copy still reaches the guild.
      // The uploader's OWN characters only (database + exported character + alts), never the roster in snapshot.characters.
      // The three lookups below do not depend on each other, so they start together (they ran one after the other: the "before:guild-check" phase).
      const guildCheckRead = serverKnowsWowGuild(prisma, guild, preview.snapshot.wowGuild);
      guildCheckRead.catch(() => undefined);
      const membershipRead = guildMembership(prisma, guild.id, new Date());
      membershipRead.catch(() => undefined);
      const ownKeys = await ownCarrierKeys(prisma, { memberId: pairedMemberId, character: preview.snapshot.character, alts: preview.snapshot.alts });
      mark("own-keys");
      // Guild-only Discord: a run with no player of this guild (and none of the uploader's own characters) is not the guild's. It is handed to the
      // public relay lane below instead, never stored, carded, ranked or paid in this guild.
      // Those runs sit in the addon's own run list: besides the "group:" receipt they get a plain one (STRANGER_NOTE), or they wait for ever.
      let strangerIds = new Set<string>();
      {
        const sorted = splitStrangerRuns(preview.snapshot.dungeonRuns ?? [], withOwnNames(await membershipRead, ownKeys));
        if (sorted.strangers.length) {
          console.info(`dungeon-run no-guild-player guild=${guild.id.slice(-6)} count=${sorted.strangers.length}: sent to the public lane`);
          preview.snapshot.dungeonRuns = [...sorted.guild, ...sorted.strangers];
          strangerIds = new Set(runIds(sorted.strangers));
        }
      }
      await carrySignedGroupRuns(preview.snapshot, { carrier: `member:${access.memberId ?? access.actorId}`, ownKeys, strangerIds, store: publicRuns,
        onPlaced: (placed) => { void import("./services/cross-guild-post.js").then((module) => module.shareAndAnnounce(client, { guildId: null, characterKeys: [], receivedAt: new Date() }, placed)).catch(() => undefined); },
        // A "group:" receipt says the relay lane has the run; a stranger's plain receipt says this guild will not take it ("refused", with the note).
        saveReceipts: (rows) => prisma.$transaction((tx) => saveRunReceipts(tx, guild.id, rows.map(({ runRef, reason }) => ({ runRef, outcome: reason ? "refused" as const : "stored" as const, reason, runId: null })), new Date())).then(() => undefined) });
      mark("carried-runs");
      // (9.3.2) Records the uploader's addon carried for players near it: applied by each kind's own code, answered by key.
      const carriedRecords = preview.snapshot.carriedRecords ?? [];
      if (preview.snapshot.probes) void storeClientProbes(prisma, preview.snapshot.probes, clientVersion ?? null).catch(() => undefined);
      const carriedAnswer = carriedRecords.length
        ? await applyCarriedRecords(prisma, { carrier: `member:${access.actorId}`, carrierKeys: ownKeys, records: carriedRecords, relay: { store: publicRuns, onPlaced: (placed) => { void import("./services/cross-guild-post.js").then((module) => module.shareAndAnnounce(client, { guildId: null, characterKeys: [], receivedAt: new Date() }, placed)).catch(() => undefined); } } })
          .catch((error: unknown) => { console.error(`Carried records failed for member:${access.actorId}: ${error instanceof Error ? error.message : String(error)}`); return { receipts: [] as string[], applied: 0 }; })
        : { receipts: [] as string[], applied: 0 };
      mark("carried-records");
      const carriedExtra = carriedAnswer.receipts.length ? { carriedReceipts: carriedAnswer.receipts } : {};
      // T1 (10 Nov 2026): a signed upload only links and imports in a server that knows the saved file's in-game guild.
      // Officers stay exempt (their server may not list every guild an alt is in). The companion shows the warning.
      const guildCheck = await timed("guild-check", () => guildCheckRead).catch(() => undefined);
      if (guildCheck?.known === false && !access.officer) {
        json(response, 200, { skipped: "wrong-server", ...carriedExtra, ...uploadPart(preview.snapshot, false, "This server does not know the saved file's guild."), serverWowGuild: guildCheck, status: "SKIPPED", pairedCharacterStatus: "wrong-server", checksum: preview.checksum, scope: "personal", botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL });
        return;
      }
      const uploadStartedAt = new Date();
      // One read of the guild's settings for the whole upload (it was read up to four times), next to the character count.
      // 9.4: the settings read and the officer's "synced at" stamp touch nothing the linking reads or writes, so they run beside it (3 queries
      // at most at once). The character count must stay before the linking: it is the "before" of the first-link message.
      const settingsRead = prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
      settingsRead.catch(() => undefined);
      const officerSyncWrite = access.officer ? prisma.guild.update({ where: { id: guild.id }, data: { officerSyncAt: new Date() } }).catch(() => undefined) : null;
      const linkedBefore = pairedMemberId ? await linkedCharacterCount(prisma, pairedMemberId) : 0;
      const pairedCharacterStatus = pairedMemberId
        ? await timed("link-uploader", () => linkUploaderCharacters(prisma, guild.id, pairedMemberId, preview.snapshot))
        : "unpaired";
      const settings = await settingsRead;
      mark("settings");
      // First link, and later new characters: one batched DM listing the linked characters (owner decision, 8.5 track F).
      if (pairedMemberId && client) {
        scheduleLinkedCharacters(client, prisma, { guildDiscordId: guild.discordId, memberId: pairedMemberId, lang: asLang(settings?.language), before: linkedBefore });
        // A first link after Discord sign-in: if the install of this PC reported more characters of the account, offer them once (the companion shows it too).
        if (pairedCharacterStatus === "linked") setTimeout(() => { void offerByDm(client, prisma, pairedMemberId); }, 45_000).unref();
      }
      // Guildmates who pasted their /guilded verify code in game, as this uploader's addon heard them:
      // an officer's upload links and confirms; a member's links provisionally (character-verify.ts).
      if (officerSyncWrite) { await officerSyncWrite; mark("officer-sync"); }
      // Characters in an officer's roster upload are in the guild: their waiting invite posts get a check mark.
      if (access.officer && client) {
        const rosterNames = [preview.snapshot.character, ...preview.snapshot.characters].flatMap((entry) => entry ? [entry.name, ...(entry.displayName ? [entry.displayName] : [])] : []);
        void completeInvitesFromRoster(client, prisma, { id: guild.id, discordId: guild.discordId }, rosterNames)
          .then((done) => { if (done) markGuildChanged(guild.id); }).catch((error: unknown) => console.warn("Invite check marks failed", error));
        mark("invite-check-start");
      }
      if (access.officer || pairedMemberId) {
        const verified = await timed("verified-links", () => linkVerifiedCharacters(prisma, guild.id, { officer: access.officer, memberId: pairedMemberId }, preview.snapshot.characters))
          .catch((error: unknown) => { console.error("Linking verified characters failed", error); return []; });
        if (verified.length && client) {
          // Then, for the installs of the same WoW account that are not linked yet, one "Link these characters?" DM (device-claim-offer.ts).
          const linkedUsers = verified.filter((row) => row.status === "linked" && !row.movedFrom).map((row) => row.discordUserId);
          void tellVerified(client, guild.discordId, asLang(settings?.language), verified).catch(() => undefined)
            .then(() => linkedUsers.length ? offerByDmToUsers(client, prisma, guild.id, linkedUsers) : undefined);
        }
      }
      // Two members and one character (the uploader's own characters above, or a verify code): stronger
      // proof moved it, or it waits for an officer. Both members and the officer log hear it once.
      if ((access.officer || pairedMemberId) && client) {
        void tellLinkConflicts(client, prisma, { id: guild.id, discordId: guild.discordId }, asLang(settings?.language));
        mark("link-conflicts-start");
      }
      // 17 Nov 2026: the phases below ran one after the other and again for every repeated file (61% of uploads in the 15-16 Nov audit were
      // byte-identical to the uploader's last one: ~12 s each, nothing new stored). They are now independent lanes that run together
      // (lane A is the only one that writes Character rows, so guild data and the guildmate relay stay in order), and a payload the bot
      // applied without a failure in the last ten minutes skips the lanes' payload steps (upload-repeat.ts). What stays on every upload:
      // linking, the guild roster/events/MOTD (outside the checksum, so a repeated file still carries news), the answer to unposted craft requests.
      const repeatKey = uploadRepeatKey(guild.id, pairedMemberId ?? createdBy, !!access.officer);
      const fullChecksum = preview.checksum;
      const repeat = isRepeatUpload(repeatKey, fullChecksum);
      const uploadSnapshot = preview.snapshot;
      const bankRequests = pairedMemberId ? parseAddonBankRequests(uploadSnapshot.bankRequests) : [];
      const laneGuildData: UploadStep[] = [];
      // 8.5: the game's guild roster, event log and MOTD from any member's upload (guild-data.ts):
      // members without the addon reach the race board, last seen and roster gaps. Rank only from
      // officers. No markGuildChanged: none of it is in the standings feed. Never fails the upload.
      if (uploadSnapshot.guildRoster || uploadSnapshot.guildEvents.length || uploadSnapshot.guildInfo) {
        laneGuildData.push({ name: "guild-data", onError: (error) => console.error("Guild data upload failed", error), run: async () => {
          // 9 Nov 2026: two connections uploading one file at once collided on the same Character rows (P2034). Uploads for one
          // guild now apply one at a time, and a lost write conflict is retried with a short jittered backoff inside an 8 s budget.
          // 17 Nov 2026: the same roster/events/MOTD this uploader sent in the last ten minutes is already stored: no transaction.
          const dataKey = `${repeatKey}:guild-data`;
          const digest = guildDataDigest(uploadSnapshot);
          const guildData = isRepeatGuildData(dataKey, digest) ? undefined : await serializeByKey(`guild-data:${guild.id}`, () => retryWriteConflict(() => prisma.$transaction((tx) => applyGuildData(tx, guild.id, { memberId: pairedMemberId ?? null, officer: access.officer }, uploadSnapshot),
            { timeout: 60_000, maxWait: 15_000 })));
          if (guildData) rememberGuildData(dataKey, digest);
          // 16 Nov 2026: a rank moved up in the officer's roster: one line in the officer log (the bot is the single source; nothing public).
          const promotedDiscord = guildData?.promotions.length ? client?.guilds.cache.get(guild.discordId) : undefined;
          if (promotedDiscord && guildData) void announcePromotions(promotedDiscord, guildData.promotions, { db: prisma, guildId: guild.id });
          // A member's roster that would drop a large part of the guild changed nobody: the officers hear it, once a day.
          if (guildData?.shrinkRefused && client) void tellShrinkRefused(client, guild, guildData.shrinkRefused).catch((error: unknown) => console.warn("Roster shrink notice failed", error));
          // Someone left: ask the officer log once, for all of them ("Add to do-not-invite?"). Never adds by itself.
          if (guildData?.leftEntries.length && client) void promptDepartures(client.guilds.cache.get(guild.discordId), guild.id, guildData.leftEntries);
          // The whole guild roster (any member's upload) is now stored: waiting invite requests for those names are done.
          if (client && uploadSnapshot.guildRoster) {
            void backCheckInvites(client, prisma, { id: guild.id, discordId: guild.discordId })
              .then((done) => { if (done) markGuildChanged(guild.id); }).catch((error: unknown) => console.warn("Invite back-check failed", error));
          }
        } });
      }
      // 9.1: a member who asked for a guild invite naming a character gets it linked (provisionally) once it is seen in the guild.
      if (client) {
        laneGuildData.push({ name: "prelink", run: async () => {
          const seen = [uploadSnapshot.character, ...uploadSnapshot.characters].filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
          void prelinkAfterUpload(client, prisma, guild, seen);
        } });
      }
      // Guildmates heard in game (level, class, race, professions): applied to already-linked
      // characters only, never over newer first-hand data (guildmate-relay.ts). Never fails the upload.
      if (!access.officer && pairedMemberId) {
        // No markGuildChanged: levels and professions are not in the standings feed, and a
        // generation bump per member upload kept the feed from ever finishing (8.5 hotfix).
        laneGuildData.push({ name: "guildmate-relay", payload: true, onError: (error) => console.error("Guildmate relay failed", error), run: () => applyGuildmateRelay(prisma, guild.id, pairedMemberId, uploadSnapshot) });
      }
      const laneBank: UploadStep[] = [];
      // 9.0 guild bank ledger (guild-bank.ts): contents, gold history and the game's logs, deduped across uploaders.
      if (uploadSnapshot.guildBank !== undefined) {
        laneBank.push({ name: "guild-bank", payload: true, onError: (error) => console.error("Guild bank upload failed", error), run: async () => {
          // 3 December 2026 audit: only an officer's upload writes the bank; anyone else's waits for an officer (guild-bank-hold.ts).
          if (!access.officer) {
            const held = await serializeByKey(`guild-bank:${guild.id}`, () => retryWriteConflict(() => prisma.$transaction((tx) => holdBankUpload(tx, guild.id, pairedMemberId ?? createdBy, pairedMemberId ?? null, uploadSnapshot.guildBank),
              { timeout: 60_000, maxWait: 15_000 })));
            if (held?.notify && client) void postBankHoldNotice(client, prisma, guild.id, held.id).catch((error: unknown) => console.warn("Bank review notice failed", error));
            return;
          }
          const bankResult = await serializeByKey(`guild-bank:${guild.id}`, () => retryWriteConflict(() => prisma.$transaction((tx) => applyGuildBank(tx, guild.id, pairedMemberId ?? null, uploadSnapshot.guildBank),
            { timeout: 60_000, maxWait: 15_000 })));
          // 9.1: one alert in the log channel for items that just went below their minimum (/officer bank stock).
          if (bankResult?.contents && client) void alertLowStock(client, prisma, guild.id).catch((error: unknown) => console.warn("Bank stock alert failed", error));
        } });
      }
      // 9.3.5: an officer's addon reports the invites it sent per request, what the game answered and removed rows (invite-expiry.ts).
      if (access.officer && uploadSnapshot.inviteReports?.length) {
        laneBank.push({ name: "invite-reports", payload: true, onError: (error) => console.warn("Invite reports from the addon failed", error), run: () => applyInviteReports(prisma, guild.id, parseInviteReports(uploadSnapshot.inviteReports)) });
      }
      // 9.1: guild bank requests made in game, only the uploader's own (their pairing), each once.
      if (bankRequests.length && pairedMemberId) {
        laneBank.push({ name: "bank-requests", payload: true, onError: (error) => console.warn("Bank requests from the addon failed", error), run: async () => {
          const created = await createBankService(prisma).fromAddon(guild.id, pairedMemberId, bankRequests);
          if (client && created.length) inBackground("Bank request cards", async () => { for (const request of created) await postRequestCard(client, prisma, request).catch((error: unknown) => console.warn("Bank request card failed", error)); });
        } });
      }
      const laneCraft: UploadStep[] = [];
      if (pairedMemberId) {
        // Crafting orders in game (craft-orders.ts): claims, finishes and give-backs made on the addon's Orders page, the
        // uploader's own and guildmates' heard in game. Already-reflected actions change nothing, so a resent upload is harmless.
        laneCraft.push({ name: "craft-actions", payload: true, onError: (error) => console.warn("Craft order actions from the addon failed", error), run: async () => {
          const own = parseAddonOrderActions(uploadSnapshot.craftOrderActions);
          const relayed = parseAddonOrderActions(uploadSnapshot.craftOrderRelayActions, true);
          if (!own.length && !relayed.length) return;
          const orderChanges = await applyOrderActions(prisma, guild.id, pairedMemberId, own, relayed);
          if (orderChanges.length) {
            markGuildChanged(guild.id);
            if (client) {
              void announceOrderChanges(client, guild.discordId, orderChanges).catch((error: unknown) => console.warn("Craft order Discord update failed", error));
            }
          }
        } });
        // Craft requests made in game (craft-orders.ts): the uploader's own and ones a guildmate's addon heard. Each is
        // created once (its gameRef), only for a confirmed character of an active member, and posted like a Discord request.
        // Not a payload step: the retry of a request whose Discord post failed earlier belongs to every upload (a few per upload).
        laneCraft.push({ name: "craft-requests", run: async () => {
          const ownRequests = repeat ? [] : parseAddonOrderRequests(uploadSnapshot.craftOrderRequests);
          const relayedRequests = repeat ? [] : parseAddonOrderRequests(uploadSnapshot.craftOrderRelayRequests, true);
          const created = ownRequests.length || relayedRequests.length
            ? await applyOrderRequests(prisma, guild.id, pairedMemberId, ownRequests, relayedRequests).catch((error: unknown) => { console.warn("Craft requests from the addon failed", error); return []; })
            : [];
          const retry = await unpostedGameRequests(prisma, guild.id).catch(() => [] as string[]);
          const toPost = [...new Set([...created.map((request) => request.id), ...retry])];
          if (created.length) markGuildChanged(guild.id);
          const postNow = toPost.filter((id) => !postingCraftRequests.has(id));
          if (postNow.length && client) {
            for (const id of postNow) postingCraftRequests.add(id);
            inGuildBackground(guild.id, "Craft request posts", async () => {
              try {
                const discordGuild = await client.guilds.fetch(guild.discordId).catch(() => null);
                for (const id of postNow) {
                  if (!discordGuild) break;
                  // Another upload's task may have posted it while this one waited its turn: only a request with no forum post
                  // and no orders line yet (the same rule that picks the retries) is posted.
                  if (!await craftRequestNeedsPost(id)) continue;
                  const result = await withGuildScope(prisma, guild.id, () => postCraftRequest(discordGuild, id)).catch((error: unknown) => { console.warn("Craft request post failed", error); return null; });
                  if (!result?.posted && !retry.includes(id)) console.warn(`Craft request ${id} made in game was not posted to Discord yet; the next upload retries`);
                }
              } finally { for (const id of postNow) postingCraftRequests.delete(id); }
            });
          }
        } });
      }
      const laneBoard: UploadStep[] = [];
      if (pairedMemberId) {
        // 9.1 guild board (guild-board.ts): votes made in game, the uploader's own and guildmates' heard in
        // game; officers' news written in game. Each is idempotent, so a resent upload changes nothing.
        laneBoard.push({ name: "board", payload: true, onError: (error) => console.warn("Guild board upload failed", error), run: async () => {
          if (await applyGuildBoardUpload(guild.id, pairedMemberId, !!access.officer, uploadSnapshot, client)) markGuildChanged(guild.id);
        } });
        // Track M: the uploader's own last-seen positions and calls for help, for the phone map (guild-map.ts).
        if (uploadSnapshot.mapSightings.length || uploadSnapshot.helpCalls.length) {
          laneBoard.push({ name: "map", payload: true, onError: (error) => console.warn("Guild map upload failed", error), run: () => applyGuildMapUpload(prisma, guild.id, pairedMemberId, parseGuildMapUpload(uploadSnapshot.mapSightings, uploadSnapshot.helpCalls)) });
        }
        // World PvP: this week's counters, capped and checked against the guild's real calls (world-pvp.ts).
        if (uploadSnapshot.worldPvp.length) {
          laneBoard.push({ name: "world-pvp", payload: true, onError: (error) => console.warn("World PvP upload failed", error), run: async () => {
            if (await applyWorldPvpUpload(prisma, guild.id, pairedMemberId, parseWorldPvpUploads(uploadSnapshot.worldPvp))) { markGuildChanged(guild.id); void scheduleBgLadderRefresh(prisma, guild.id); }
          } });
        }
        // Raid progress: the boss kills this member's addon recorded (raid-progress.ts checks each one again).
        if (uploadSnapshot.raidKills.length || uploadSnapshot.raidPulls.length || uploadSnapshot.raidLockouts.length) {
          laneBoard.push({ name: "raid-kills", payload: true, onError: (error) => console.warn("Raid kills upload failed", error), run: async () => {
            if (uploadSnapshot.raidKills.length) {
              const stored = await applyRaidKills(prisma, { guildId: guild.id, trust: "member", kills: parseRaidKills(uploadSnapshot.raidKills) });
              if (stored.stored) markGuildChanged(guild.id);
            }
            // (10 Dec 2026) Wipes and lockouts: the same member trust as the kills.
            if (uploadSnapshot.raidPulls.length) await applyRaidPulls(prisma, { guildId: guild.id, trust: "member", pulls: parseRaidPulls(uploadSnapshot.raidPulls) });
            if (uploadSnapshot.raidLockouts.length) await applyRaidLockouts(prisma, { guildId: guild.id, trust: "member", lockouts: parseRaidLockouts(uploadSnapshot.raidLockouts) });
          } });
        }
        // Kills and deaths with their place: stored per event (no enemy name), shown by zone on the public PvP map of guilds that publish.
        if (uploadSnapshot.pvpEvents.length) {
          laneBoard.push({ name: "pvp-events", payload: true, onError: (error) => console.warn("PvP events upload failed", error), run: () => applyPvpEvents(prisma, guild.id, pairedMemberId, parsePvpEvents(uploadSnapshot.pvpEvents)) });
        }
        // 10.1 Hardcore: the uploader's own Hardcore characters and deaths; a new death gets its card (hardcore.ts).
        if (uploadSnapshot.hardcore.length) {
          laneBoard.push({ name: "hardcore", payload: true, onError: (error) => console.warn("Hardcore upload failed", error), run: async () => {
            await applyHardcoreUpload(prisma, guild.id, pairedMemberId, parseHardcoreUpload(uploadSnapshot.hardcore));
          } });
        }
      }
      const lanes = [{ name: "guild", steps: laneGuildData }, { name: "bank", steps: laneBank }, { name: "craft", steps: laneCraft }, { name: "board", steps: laneBoard }].filter((lane) => lane.steps.length);
      // 20 Nov 2026: the response no longer waits for a slow lane (production: a guild-data roster transaction queued behind other uploads
      // kept an upload for 14-16 s, until the website Worker's 20 s limit). The lanes keep running; the import's apply waits for them
      // (same order as before: lane A writes the Character rows before the apply), and the answer is bounded by LANES_WAIT_MS.
      const lanesDone = runUploadLanes(lanes, { repeat, track: uploadTimer.lane });
      void lanesDone.then((laneRun) => {
        if (repeat) console.info(`upload-repeat guild=${guild.id.slice(-6)} skipped=${laneRun.skipped.join(",") || "-"}`);
        // Only an upload whose payload steps all ran without a failure is remembered: a failed step is tried again by the next one.
        else if (!laneRun.failed) rememberAppliedUpload(repeatKey, fullChecksum);
      }, (error: unknown) => console.warn("Upload lanes failed", error));
      uploadTimer.mark("before:lanes");
      const lanesFinished = await raceDeadline(lanesDone.then(() => true, () => true), LANES_WAIT_MS);
      uploadTimer.mark(lanesFinished ? "lanes" : "lanes-deadline");
      if (!access.officer) {
        // 9.1: guildmates' recipes, cooldowns and attunements, for characters already linked in this guild.
        const [owned, linkedInGuild] = await Promise.all([
          prisma.character.findMany({ where: { memberId: pairedMemberId }, select: { name: true, realm: true, wowId: true } }),
          pairedMemberId ? prisma.character.findMany({ where: { member: { guildId: guild.id } }, select: { name: true, realm: true, memberId: true, gameEdition: true, wowId: true } }) : []
        ]);
        mark("personal-reads");
        preview = await importService.previewSnapshot(guild.id, personalSnapshot(preview.snapshot, owned, pairedMemberId ? { uploaderMemberId: pairedMemberId, linked: linkedInGuild } : undefined), createdBy);
        mark("personal-preview");
      }
      // The apply of an upload runs in a lane per guild and uploader, and the response waits for it only until the deadline.
      const laneKey = `${guild.id}:${pairedMemberId ?? createdBy}`;
      const guildHash = createHash("sha256").update(guild.id).digest("hex").slice(0, 8);
      type ApplyOutcome = { ok: true; result: AutoApplied; ms: number } | { ok: false; error: unknown; applied: boolean; ms: number };
      type ApplyJob = { importId: string; retried: boolean };
      const runApply = async (job: ApplyJob): Promise<ApplyOutcome> => {
        const began = Date.now();
        let applied = false;
        try {
          await lanesDone.catch(() => undefined);
          const result = await runGuildApply(guild.id, () => autoApplyImport({ guildId: guild.id, discordId: guild.discordId, importId: job.importId, createdBy, since: uploadStartedAt, retried: job.retried, onApplied: () => { applied = true; } }));
          return { ok: true, result, ms: Date.now() - began };
        } catch (error) { return { ok: false, error, applied, ms: Date.now() - began }; }
      };
      // Not applied: the reason goes to the server log, to the uploader (when still waiting) and, for a guild upload, to the officers.
      // A transient database failure is retried in the background first and only told to the officers if the retries fail too.
      const failApply = (outcome: Extract<ApplyOutcome, { ok: false }>, job: ApplyJob, late = false): string | null => {
        const failure = classifyApplyFailure(outcome.error);
        // The companion already showed "applying" and moved on: a member whose apply then failed for good is told by private message
        // (officers get the notice in the officer channel below). Closed DMs are skipped quietly.
        if (late && !access.officer && !failure.transient && !outcome.applied && client && shouldTellApplyFailure(`member:${guild.id}:${createdBy}:${failure.reason}`) && !/already been applied/i.test(outcome.error instanceof Error ? outcome.error.message : "")) {
          const text = settings?.language === "fr"
            ? `⚠️ **Guilded** : votre dernier envoi du companion a été reçu mais n'a pas pu être appliqué : ${applyFailureText(failure, "fr")} [${failure.reason}]\nRien n'en a été importé. Un officier peut regarder le journal du bot ; le prochain envoi réessaie.`
            : `⚠️ **Guilded**: your last companion upload was received but could not be applied: ${failure.message} [${failure.reason}]\nNothing from it was imported. An officer can check the bot's log; the next upload tries again.`;
          inBackground("Member notice for a failed late apply", async () => { await client.users.send(createdBy, { content: text, allowedMentions: { parse: [] } }).catch(() => undefined); });
        }
        if (job.retried) {
          if (/already been applied/i.test(outcome.error instanceof Error ? outcome.error.message : "")) return null;
          console.info(applyFailureLogLine({ guildId: guild.id, importId: job.importId, failure, attempts: 1, ms: outcome.ms, officer: !!access.officer, retriedDuplicate: true }));
          return failure.message;
        }
        // Application and notification are distinct: a committed import stays APPLIED even if follow-up fails.
        console.error("Auto-apply of an addon import failed", outcome.error);
        if (outcome.applied) return null;
        console.info(applyFailureLogLine({ guildId: guild.id, importId: job.importId, failure, attempts: 1, ms: outcome.ms, officer: !!access.officer, retriedDuplicate: false }));
        const tellOfficers = async (told: ApplyFailure, attempts: number) => {
          if (!access.officer || !shouldTellApplyFailure(`${guild.id}:${told.reason}:${told.message}`)) return;
          const discordGuild = client ? await client.guilds.fetch(guild.discordId).catch(() => null) : null;
          // The bracketed reason code matches the server log; the sentence and the frame follow the guild's language.
          await notify(discordGuild, settings?.language === "fr"
            ? `⚠️ **Import de l'addon non appliqué** (envoi de <@${createdBy}>) : ${applyFailureText(told, "fr")}${attempts > 1 ? ` (${attempts} essais)` : ""} [${told.reason}]\nRien n'a été importé. Corrigez la cause, ou appliquez-le à la main : \`/setup import apply id:${job.importId}\`.`
            : `⚠️ **Addon import not applied** (upload by <@${createdBy}>): ${told.message}${attempts > 1 ? ` (${attempts} tries)` : ""} [${told.reason}]\nNothing from it was imported. Fix the cause, or apply it by hand: \`/setup import apply id:${job.importId}\`.`, "officer");
        };
        if (failure.transient) retryApplyLater({ guildId: guild.id, discordId: guild.discordId, importId: job.importId, createdBy, since: uploadStartedAt, officer: !!access.officer, tellOfficers });
        else inBackground("Officer notice for a failed import", () => tellOfficers(failure, 1));
        return failure.transient ? `${failure.message} The bot tries again in a minute.` : failure.message;
      };
      // What happens to an apply that ends after the response went out (or that waited in the lane).
      const settleLate = (outcome: ApplyOutcome, job: ApplyJob) => {
        console.info(applyFinishedLine({ guildHash, ms: outcome.ms, late: true, ok: outcome.ok, ...(outcome.ok ? {} : { error: outcome.error }) }));
        if (!outcome.ok) failApply(outcome, job, true);
      };
      // Runs the apply (or queues it behind the one running) and waits for it only until the deadline.
      const applyWithDeadline = async (job: ApplyJob): Promise<{ state: "done"; outcome: ApplyOutcome } | { state: "applying" }> => {
        // A waiting import that a newer one replaces will never be applied: it stops listing as waiting (/setup import, handover, status).
        // A later part of a split upload (x-companion-part 2/4...) carries rows no other request has: it waits in the lane, never replaced.
        const first = startApplyLane(laneKey, job, runApply, settleLate, (replaced) => inBackground("Superseded import", async () => {
          await prisma.addonImport.updateMany({ where: { id: replaced.importId, guildId: guild.id, status: "PREVIEWED" }, data: { status: "SUPERSEDED" } });
        }), { keep: laterSplitPart(headerOf(request, "x-companion-part")) });
        if (!first) return { state: "applying" };
        const outcome = await raceDeadline(first, applyWaitMs());
        if (!outcome) { void first.then((late) => settleLate(late, job)); return { state: "applying" }; }
        // Finished inside the deadline: the answer carries the result. Logged with late=0 so the two kinds can be told apart.
        console.info(applyFinishedLine({ guildHash, ms: outcome.ms, late: false, ok: outcome.ok, ...(outcome.ok ? {} : { error: outcome.error }) }));
        return { state: "done", outcome };
      };
      // "Received, being applied": the upload is stored; the companion shows it as sent and does not send the same file again.
      const applyingAnswer = (status: number, importId: string) => json(response, status, {
        applying: true, ...carriedExtra, ...uploadPart(preview.snapshot, true), importId, checksum: preview.checksum, source: preview.snapshot.source, transactionCount: preview.transactionCount, pairedCharacterStatus,
        ...(guildCheck ? { serverWowGuild: guildCheck } : {}), status: "PREVIEWED", scope: access.officer ? "officer" : "personal", botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL
      });
      if (preview.duplicate) {
        const existing = preview.existingImport;
        // Unchanged data still repairs a member who has no linked character yet.
        if (pairedMemberId) inBackground("Repair of missing links", async () => { await repairMissingLinks(client ? await client.guilds.fetch(guild.discordId).catch(() => null) : null, prisma, guild.id, pairedMemberId); });
        // A member upload (and an officer guild with auto-apply) that was stored
        // but not applied must be tried again. Leaving it PREVIEWED made the
        // companion say "waiting for officer review", which a member cannot do.
        if ((existing?.status === "PREVIEWED" || existing?.status === "SUPERSEDED") && (!access.officer || settings?.autoApplyImports)) {
          // A file resent after a newer upload replaced it is the one to apply again: back to waiting, then applied.
          if (existing.status === "SUPERSEDED") await prisma.addonImport.updateMany({ where: { id: existing.id, guildId: guild.id, status: "SUPERSEDED" }, data: { status: "PREVIEWED" } });
          mark("before:auto-apply");
          const job = { importId: existing.id, retried: true };
          const answer = await applyWithDeadline(job);
          mark("auto-apply");
          if (answer.state === "applying") { applyingAnswer(200, existing.id); return; }
          if (!answer.outcome.ok) {
            const applyError = failApply(answer.outcome, job);
            if (applyError) {
              json(response, 409, { error: "This export was already received", ...carriedExtra, ...uploadPart(preview.snapshot, false, applyError), checksum: preview.checksum, pairedCharacterStatus, importId: existing.id, status: "PREVIEWED", applyError, botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL });
              return;
            }
          } else {
            json(response, 200, {
              autoApplied: answer.outcome.result, ...carriedExtra, ...uploadPart(preview.snapshot, true), importId: existing.id, checksum: preview.checksum, pairedCharacterStatus,
              status: "APPLIED", scope: access.officer ? "officer" : "personal", botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL
            });
            return;
          }
          json(response, 409, { error: "This export was already received", ...carriedExtra, ...uploadPart(preview.snapshot, true), checksum: preview.checksum, pairedCharacterStatus, importId: existing.id, status: "APPLIED", botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL });
          return;
        }
        json(response, 409, { error: "This export was already received", ...carriedExtra, ...uploadPart(preview.snapshot, existing?.status === "APPLIED" || existing?.status === "PREVIEWED", existing ? `This export was already received (${existing.status}).` : "This export was already received."), checksum: preview.checksum, pairedCharacterStatus, importId: existing?.id, status: existing?.status, botVersion: BOT_VERSION, protocolVersion: PROTOCOL_VERSION, minProtocol: MIN_PROTOCOL });
        return;
      }
      mark("duplicate-check");
      const professionRelay = access.officer && !settings?.autoApplyImports
        ? await timed("profession-relay", () => relayProfessions(prisma, guild.id, preview.snapshot)) : null;
      if (professionRelay) {
        // Discord work (linking by name, the directory post): in order, after the response is decided.
        inGuildBackground(guild.id, "Profession directory", async (overCap) => {
          const discordGuild = client ? await client.guilds.fetch(guild.discordId).catch(() => null) : null;
          if (discordGuild && professionRelay.discovered) await autoLinkUnclaimed(discordGuild, prisma, guild.id, { since: uploadStartedAt }).catch((error: unknown) => console.warn("Profession character linking failed", error));
          if (!overCap) await updateProfessionDirectory(discordGuild);
        });
      }
      const record = await timed("record", () => importService.record(guild.id, preview.snapshot, preview.checksum, createdBy, pairedMemberId,
        !access.officer || settings?.autoApplyImports ? autoApplyMark(!!access.officer, laterSplitPart(headerOf(request, "x-companion-part"))) : undefined));
      // Auto-apply (a guild opt-in: /config auto-import): apply now and follow up, no /setup import apply.
      let autoApplied: AutoApplied | null = null;
      let applyError: string | null = null;
      if (!access.officer || settings?.autoApplyImports) {
        mark("before:auto-apply");
        const job = { importId: record.id, retried: false };
        const answer = await applyWithDeadline(job);
        mark("auto-apply");
        if (answer.state === "applying") { applyingAnswer(201, record.id); return; }
        if (answer.outcome.ok) autoApplied = answer.outcome.result;
        else applyError = failApply(answer.outcome, job);
      }
      mark("apply-tail");
      // 9.0.9: does this server know the uploading character's WoW guild? The companion warns about a wrong connection.
      json(response, 201, {
        ...carriedExtra,
        ...uploadPart(preview.snapshot, !applyError, applyError),
        ...(guildCheck ? { serverWowGuild: guildCheck } : {}),
        autoApplied,
        applyError,
        professionRelay,
        importId: record.id,
        checksum: preview.checksum,
        source: preview.snapshot.source,
        transactionCount: preview.transactionCount,
        pairedCharacterStatus,
        status: autoApplied ? "APPLIED" : record.status,
        scope: access.officer ? "officer" : "personal",
        botVersion: BOT_VERSION,
        protocolVersion: PROTOCOL_VERSION, ...compatFields(clientVersion)
      });
      });
    } catch (error) {
      // Every 5xx answered below reaches the error log (rate limited). 4xx answers and a body that never fully arrived do not.
      const route = apiRoute(request.method, request.url);
      const mobileDevice = request.url?.split("?")[0] === "/api/v1/mobile/device";
      const callerError = error instanceof MobileCredentialUnknown || error instanceof ZodError || (error instanceof CompanionUnavailable && error.unknownServer)
        || (!mobileDevice && (error instanceof SyntaxError || error instanceof GameEditionError || error instanceof BodyTooLargeError
          || (error instanceof PoeMappingError && error.status < 500)));
      if (!callerError && !(!request.complete && request.socket.destroyed)) reportApiFailure(error, route);
      if (error instanceof CompanionUnavailable) { json(response, 503, { error: error.message }); return; }
      if (error instanceof MobileCredentialUnknown) { json(response, 401, { error: error.message }); return; }
      if (request.url?.split("?")[0] === "/api/v1/mobile/device") {
        // Prisma errors may echo write arguments. Push tokens never enter logs.
        json(response, error instanceof ZodError ? 400 : 503, { error: error instanceof ZodError ? "That mobile device setting is not valid." : "Mobile alert settings are temporarily unavailable. Try again shortly." });
        return;
      }
      if (error instanceof PoeMappingError) { json(response, error.status, { error: error.message }); return; }
      if (error instanceof GameEditionError) { json(response, 409, { error: error.message }); return; }
      if (error instanceof BodyTooLargeError) {
        json(response, 413, { error: "This upload is larger than the bot accepts. Update the companion: newer versions compress uploads and send only entries the bot does not have yet." });
        return;
      }
      console.error(`Companion API request failed: ${route}`, error);
      json(response, error instanceof ZodError || error instanceof SyntaxError ? 400 : 503, { error: "Request could not be processed. Check the export or ask an officer to inspect the server log." });
    }
  });
  // Trash Pull co-op (services/coop-relay.ts): the one WebSocket path; any other upgrade is refused.
  const COOP_PATH = "/api/v1/coop/ws";
  // The hub (services/trash-pull-hub.ts) wraps the relay: accounts, friends, lobbies, matchmaking.
  const coop = new TrashPullHub(new PrismaStore(prisma), { relay: new CoopRelay(), recall: recallFromEnv() });
  setInterval(() => coop.tick(), 66).unref();
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (new URL(request.url ?? "/", "http://localhost").pathname !== COOP_PATH) { socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); return; }
    const peer = acceptWebSocket(request, socket, head, 262_144);
    if (!peer) return;
    const io = coop.connect({ send: (text) => peer.send(text), close: (code, reason) => peer.close(code, reason) });
    peer.onMessage = io.message;
    peer.onClose = io.closed;
  });
  server.listen(config.COMPANION_API_PORT, config.COMPANION_API_HOST, () => {
    console.info(`Companion API listening on http://${config.COMPANION_API_HOST}:${config.COMPANION_API_PORT}`);
  });
  return server;
}
