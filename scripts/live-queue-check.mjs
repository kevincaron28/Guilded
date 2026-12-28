// Read-only look at what waits in the live Guilded bot's database (Kevin, 28 December 2026: "see if any waiting runs or messages
// that are stalled"). Prints counts and ages only: no member name, no Discord id, no message text. Nothing is written: every query runs
// in its own READ ONLY transaction with a 5 second limit, one at a time on one connection, and the whole check stops after 90 seconds.
// Run it from the bot's folder with the bot's own settings; the bot keeps running and is not touched:
//   cd /opt/guilded && sudo -u guilded node --import tsx /tmp/live-queue-check.mjs
import { pathToFileURL } from "node:url";
import { join } from "node:path";

setTimeout(() => { console.log("STOPPED: 90 seconds are over."); process.exit(2); }, 90_000).unref();
const { createPrismaClient } = await import(pathToFileURL(join(process.cwd(), "src/database.ts")).href);
const db = createPrismaClient();

const n = (from, where, at) => `SELECT count(*)::int AS n, min(${at}) AS oldest, max(${at}) AS newest FROM ${from} WHERE ${where}`;
const ago = (time) => `now() - interval '${time}'`;
const run = `"DungeonRun"`;
// [group, what it means, query]. A query gives n (how many), oldest and newest; or several rows with "what".
const CHECKS = [
  ["MESSAGES", "posts due for over 15 min and not sent", n(`"DiscordJob"`, `status='PENDING' AND "nextAttemptAt" < ${ago("15 min")}`, `"nextAttemptAt"`)],
  ["MESSAGES", "posts that keep failing, tried 3 times or more", n(`"DiscordJob"`, `status='PENDING' AND attempts >= 3`, `"createdAt"`)],
  ["MESSAGES", "posts whose sender stopped half way", n(`"DiscordJob"`, `status='PENDING' AND "leaseToken" IS NOT NULL AND "lockedUntil" < now()`, `"lockedUntil"`)],
  ["MESSAGES", "waiting or given up in 14 days, by kind and error", `SELECT status || ' ' || kind || ' ' || split_part(key, ':', 1) || ' error=' || coalesce("lastError", '-') || ' most tries=' || max(attempts) AS what, count(*)::int AS n, min("updatedAt") AS oldest, max("updatedAt") AS newest FROM "DiscordJob" WHERE status = 'FAILED' AND "updatedAt" > ${ago("14 days")} OR status = 'PENDING' AND attempts >= 1 GROUP BY status, kind, split_part(key, ':', 1), "lastError" ORDER BY 2 DESC LIMIT 25`],
  ["MESSAGES", "one job started again very often (over 500 times)", `SELECT kind || ' ' || status || ' started ' || max(revision) || ' times' AS what, count(*)::int AS n, min("createdAt") AS oldest, max("updatedAt") AS newest FROM "DiscordJob" WHERE revision > 500 AND kind NOT LIKE '%BOARD' GROUP BY kind, status ORDER BY 2 DESC LIMIT 8`],
  ["RUNS", "run cards still owed after a restart", n(`"PendingRunPost"`, `"createdAt" < ${ago("15 min")}`, `"createdAt"`)],
  ["RUNS", "uploads never applied: member uploads", n(`"AddonImport"`, `status='PREVIEWED' AND "pairedMemberId" IS NOT NULL AND "createdAt" < ${ago("10 min")}`, `"createdAt"`)],
  ["RUNS", "of these, followed by a newer applied upload", n(`"AddonImport" a`, `a.status='PREVIEWED' AND a."pairedMemberId" IS NOT NULL AND a."createdAt" < ${ago("10 min")} AND EXISTS (SELECT 1 FROM "AddonImport" b WHERE b."guildId"=a."guildId" AND b."pairedMemberId"=a."pairedMemberId" AND b.status='APPLIED' AND b."createdAt" > a."createdAt")`, `a."createdAt"`)],
  ["RUNS", "uploads never applied: other uploads, 30 days", n(`"AddonImport"`, `status='PREVIEWED' AND "pairedMemberId" IS NULL AND "createdAt" BETWEEN ${ago("30 days")} AND ${ago("10 min")}`, `"createdAt"`)],
  ["RUNS", "good copies filed under a refused or unfinished run", n(`"DungeonRunReceipt" c JOIN ${run} r ON r.id=c."runId"`, `c.outcome='copy' AND c.state='COMPLETED' AND (NOT r.valid OR r.state<>'COMPLETED') AND coalesce(r."invalidReason",'') NOT LIKE 'officer:%'`, `r."endedAt"`)],
  ["RUNS", "finished runs refused in 30 days, by reason", `SELECT coalesce(regexp_replace(split_part("invalidReason", ':', 1), '[0-9]+', 'N', 'g'), '-') AS what, count(*)::int AS n, min("endedAt") AS oldest, max("endedAt") AS newest FROM ${run} WHERE state='COMPLETED' AND NOT valid AND "endedAt" > ${ago("30 days")} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`],
  ["RUNS", "runs from PCs not signed in, waiting over a day, by reason", `SELECT status || ' ' || coalesce(reason, '-') AS what, count(*)::int AS n, min("firstSeenAt") AS oldest, max("lastSeenAt") AS newest FROM "DungeonRunWitness" WHERE status IN ('pending','held') AND "lastSeenAt" < ${ago("24 hours")} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`],
  ["RUNS", "runs told to try again over 3 days ago", n(`"DungeonRunReceipt"`, `outcome='retry' AND "createdAt" < ${ago("3 days")}`, `"createdAt"`)],
  ["RUNS", "servers with over 500 unlinked players in 45 days (kept points can stick)", `SELECT g.name AS what, count(*)::int AS n, min(r."endedAt") AS oldest, max(r."endedAt") AS newest FROM "DungeonRunPlayer" p JOIN ${run} r ON r.id=p."runId" JOIN "Guild" g ON g.id=r."guildId" WHERE p."memberId" IS NULL AND r.valid AND r.state='COMPLETED' AND r."endedAt" > ${ago("45 days")} GROUP BY g.name HAVING count(*) > 500 ORDER BY 2 DESC LIMIT 8`],
  ["RUNS", "runs of public servers not on the public boards, 30 days, by server", `SELECT g.name AS what, count(*)::int AS n, min(r."endedAt") AS oldest, max(r."endedAt") AS newest FROM ${run} r JOIN "Guild" g ON g.id=r."guildId" JOIN "GuildSettings" s ON s."guildId"=g.id WHERE s."publicDungeonRuns" AND r.valid AND r.state='COMPLETED' AND r."endedAt" > ${ago("30 days")} AND r."createdAt" < ${ago("1 hour")} AND NOT EXISTS (SELECT 1 FROM "PublicRunUpload" u JOIN "PublicRun" p ON p.id=u."runId" WHERE p."runRef"=r."runRef" AND u."uploaderKey"='guild:' || r."guildId") GROUP BY g.name ORDER BY 2 DESC LIMIT 8`],
  ["SEASONS", "closed over 73 h ago and never finished", n(`"DungeonSeason"`, `status='CLOSING' AND "endsAt" < ${ago("73 hours")}`, `"endsAt"`)],
  ["SEASONS", "servers still on an older season", n(`"DungeonSeason" d JOIN "Guild" g ON g.id=d."guildId"`, `d.status='ACTIVE' AND NOT g."isTestServer" AND d."startsAt" < (SELECT max(o."startsAt") - interval '1 hour' FROM "OfficialSeason" o WHERE o."startsAt" < ${ago("1 hour")} AND o."gameEdition"='forever')`, `d."startsAt"`)],
  ["GROUPS", "started groups with no voice channel, over 24 h", n(`"DungeonGroup"`, `status='STARTED' AND "voiceChannelId" IS NULL AND "startedAt" < ${ago("24 hours")}`, `"startedAt"`)],
  ["GROUPS", "open groups over 25 h old", n(`"DungeonGroup"`, `status='OPEN' AND "createdAt" < ${ago("25 hours")}`, `"createdAt"`)],
  ["GROUPS", "closed groups whose post was never cleared", n(`"DungeonGroup"`, `status='CLOSED' AND "signupMessageId" IS NOT NULL AND "closedAt" < ${ago("49 hours")}`, `"closedAt"`)],
  ["RAIDS", "past raids whose sign-up post is still recorded", n(`"Raid"`, `("signupMessageId" IS NOT NULL OR "mirrorSignupMessageId" IS NOT NULL) AND "scheduledAt" < ${ago("3 days")}`, `"scheduledAt"`)],
  ["RAIDS", "private core raids shared with another guild", n(`"Raid"`, `status='PLANNED' AND "coreId" IS NOT NULL AND "recruitingAt" IS NULL AND "allianceId" IS NOT NULL`, `"scheduledAt"`)],
  ["RAIDS", "private core raids an outsider can see through \"can't come\"", n(`"RaidSignup" s JOIN "Raid" r ON r.id=s."raidId"`, `s.status='CANCELLED' AND r.status='PLANNED' AND r."coreId" IS NOT NULL AND r."recruitingAt" IS NULL AND NOT EXISTS (SELECT 1 FROM "RaidCoreMember" m WHERE m."coreId"=r."coreId" AND m."memberId"=s."memberId")`, `r."scheduledAt"`)],
  ["RAIDS", "raid voice channels stuck while being made", n(`"Raid"`, `"tempVoiceChannelId"='pending' AND "scheduledAt" < now()`, `"scheduledAt"`)],
  ["RAIDS", "ended trials the officers were not told about", n(`"RaidCoreMember" c JOIN "Member" m ON m.id=c."memberId"`, `c.trial AND c."trialEndsAt" < ${ago("2 hours")} AND c."trialRemindedAt" IS NULL AND m.status='ACTIVE' AND NOT m."isTest"`, `c."trialEndsAt"`)],
  ["COMMUNITY", "nominations waiting over 7 days", n(`"CommunityKudos"`, `status='PENDING' AND "createdAt" < ${ago("7 days")}`, `"createdAt"`)],
  ["COMMUNITY", "nominations with no card for the officers", n(`"CommunityKudos"`, `status='PENDING' AND ("cardMessageId" IS NULL OR "cardMessageId" LIKE 'posting%') AND "createdAt" < ${ago("1 hour")}`, `"createdAt"`)],
  ["COMMUNITY", "activities past their end and still open", n(`"CommunityActivity"`, `status='OPEN' AND "endsAt" < ${ago("10 min")}`, `"endsAt"`)],
  ["COMMUNITY", "badge posts stuck", n(`"CommunityBadge"`, `delivery='ATTEMPTED' AND "attemptedAt" < ${ago("1 hour")} OR delivery='PENDING' AND "nextAttemptAt" < ${ago("1 hour")}`, `"nextAttemptAt"`)],
  ["COMMUNITY", "monthly seasons from an earlier month still running", n(`"CommunitySeason"`, `status='ACTIVE' AND monthly AND "createdAt" < ${ago("35 days")}`, `"createdAt"`)],
  ["OTHER", "craft offers past their end and still active", n(`"CraftOffer"`, `status='ACTIVE' AND "expiresAt" < ${ago("30 min")}`, `"expiresAt"`)],
  ["OTHER", "live streams with no post", n(`"StreamAccount"`, `"liveId" IS NOT NULL AND "messageId" IS NULL AND "lastLiveAt" > ${ago("30 min")}`, `"liveSince"`)],
  ["OTHER", "ended streams still marked live", n(`"StreamAccount"`, `"liveId" IS NOT NULL AND "lastLiveAt" < ${ago("30 min")}`, `"lastLiveAt"`)],
  ["OTHER", "phone messages waiting past their end", n(`"MobileDelivery"`, `status IN ('PENDING','ACCEPTED') AND "expiresAt" < ${ago("10 min")}`, `"expiresAt"`)],
  ["OTHER", "phones not checked for over 30 min", n(`"MobileDevice"`, `enabled AND "checkedAt" < ${ago("30 min")}`, `"checkedAt"`)],
  ["OTHER", "invite requests unanswered 4 days after the question", n(`"InviteRequest"`, `status='PENDING' AND "confirmAskedAt" < ${ago("4 days")}`, `"confirmAskedAt"`)],
  ["OTHER", "handled invites whose messages were not cleared", n(`"InviteRequest"`, `"cleanedAt" IS NULL AND "cleanupAt" < ${ago("1 day")}`, `"cleanupAt"`)],
  ["OTHER", "character moves stuck", n(`"CharacterTransfer"`, `status IN ('PENDING','MOVING') AND "expiresAt" < ${ago("15 min")} OR status='MOVING' AND "createdAt" < ${ago("10 min")}`, `"createdAt"`)],
  ["OTHER", "polls past their end and still open", n(`"Poll"`, `NOT closed AND "closesAt" < ${ago("10 min")}`, `"closesAt"`)],
  ["OTHER", "auctions past their end and still open", n(`"Auction"`, `status='ACTIVE' AND "closesAt" < ${ago("15 min")}`, `"closesAt"`)],
  ["OTHER", "player requests to other guilds past their end", n(`"PugRequest"`, `status='OPEN' AND "expiresAt" < ${ago("10 min")}`, `"expiresAt"`)],
  ["OTHER", "price alerts used up without a message", n(`"GoldCandleAlert"`, `NOT active AND delivered = false`, `"firedAt"`)]
];

const day = (value) => value ? new Date(value).toISOString().slice(0, 16).replace("T", " ") : "-";
let group = "", failed = 0;
console.log(`Guilded live check, ${day(new Date())} UTC. Read-only. Counts and ages only.`);
for (const [name, label, sql] of CHECKS) {
  if (name !== group) { group = name; console.log(`\n${name}`); }
  try {
    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '5s'");
      return tx.$queryRawUnsafe(sql);
    }, { timeout: 8_000 });
    if (rows.length === 1 && rows[0].what === undefined) console.log(`${String(rows[0].n).padStart(6)}  ${label}${rows[0].n ? ` (oldest ${day(rows[0].oldest)}, newest ${day(rows[0].newest)})` : ""}`);
    else {
      console.log(`${rows.length ? "      " : "     0"}  ${label}${rows.length ? ":" : ""}`);
      for (const row of rows) console.log(`${String(row.n).padStart(10)}  ${row.what} (oldest ${day(row.oldest)}, newest ${day(row.newest)})`);
    }
  } catch (error) { failed++; console.log(`     ?  ${label}: could not be read (${String(error?.message ?? error).replace(/\s+/g, " ").slice(-160)})`); }
}
await db.$disconnect();
console.log(`\nDone: ${CHECKS.length - failed} of ${CHECKS.length} checks read. Nothing was changed.`);
process.exit(0);
