// Second read-only look at the live Guilded bot (Kevin, 28 December 2026: "see if any waiting runs or messages that are stalled"): why the
// items of the first look are stuck. Prints server names, counts, ages and reasons: no member name, no character, no Discord id, no text.
// Nothing is written: the database session itself is switched to read only before anything is read (checked below, it stops otherwise), and
// Discord is only asked (GET, at most 40 requests, with the bot's own sign-in, which is never printed). It stops after 100 seconds.
// Run it from the bot's folder with the bot's own settings; the bot keeps running and is not touched:
//   cd /opt/guilded && sudo -u guilded node --import tsx /tmp/live-details-check.mjs
import { pathToFileURL } from "node:url";
import { join } from "node:path";

process.env.PGOPTIONS = "-c default_transaction_read_only=on -c statement_timeout=8000";
setTimeout(() => { console.log("STOPPED: 100 seconds are over."); process.exit(2); }, 100_000).unref();
const load = (file) => import(pathToFileURL(join(process.cwd(), file)).href);
const db = (await load("src/database.ts")).createPrismaClient();
const [{ on }] = await db.$queryRawUnsafe(`SELECT current_setting('transaction_read_only') AS "on"`);
if (on !== "on") { console.log("STOPPED: the database session is not read only."); process.exit(1); }

const day = (value) => value ? new Date(value).toISOString().slice(0, 16).replace("T", " ") : "-";
const ago = (days) => new Date(Date.now() - days * 86_400_000);
const tally = (rows, of) => [...rows.reduce((map, row) => { const key = of(row); map.set(key, (map.get(key) ?? 0) + 1); return map; }, new Map())].sort((a, b) => b[1] - a[1]);
const show = (rows, of) => { for (const [what, n] of tally(rows, of)) console.log(`${String(n).padStart(6)}  ${what}`); if (!rows.length) console.log("     0"); };
const why = (error) => String(error?.message ?? error).replace(/\s+/g, " ").replace(/\d{15,}/g, "#").slice(0, 160);
const part = async (title, run) => { console.log(`\n${title}`); try { await run(); } catch (error) { console.log(`     ?  could not be read (${why(error)})`); } };
let asked = 0;
const discord = async (path) => {
  if (++asked > 40) return { status: "not asked (limit)" };
  const answer = await fetch(`https://discord.com/api/v10${path}`, { headers: { authorization: `Bot ${process.env.DISCORD_TOKEN}` }, signal: AbortSignal.timeout(8_000) });
  const body = await answer.json().catch(() => null);
  return { status: answer.status, code: body?.code, body };
};
const said = (answer) => `${answer.status}${answer.status === 200 ? "" : ` code ${answer.code ?? "-"}`}`;

console.log(`Guilded details check, ${day(new Date())} UTC. Read only.`);
const names = new Map((await db.guild.findMany({ select: { id: true, name: true } })).map((row) => [row.id, row.name]));

await part("1. BOARDS THAT CAN'T BE POSTED: what Discord says about their channel", async () => {
  const jobs = await db.discordJob.findMany({ where: { kind: { in: ["DUNGEON_BOARD", "PROFESSIONS", "DUEL_BOARD", "RACE_BOARD", "BG_LADDER", "CORE_ROSTER"] }, OR: [{ status: "PENDING", attempts: { gte: 1 } }, { status: "FAILED", updatedAt: { gte: ago(14) } }] }, select: { guildId: true, kind: true, status: true, attempts: true, lastError: true, deliveredAt: true } });
  const column = { DUNGEON_BOARD: "dungeonLeaderboardChannelId", PROFESSIONS: "craftChannelId", DUEL_BOARD: "duelBoardChannelId", RACE_BOARD: "raceBoardChannelId", BG_LADDER: "bgStatsChannelId", CORE_ROSTER: "coreChannelId" };
  for (const job of jobs) {
    const settings = await db.guildSettings.findUnique({ where: { guildId: job.guildId } }), guild = await db.guild.findUnique({ where: { id: job.guildId }, select: { discordId: true } });
    const channelId = settings?.[column[job.kind]];
    console.log(`     ${names.get(job.guildId)}: ${job.kind} ${job.status} tries ${job.attempts} error ${job.lastError ?? "-"}, last posted ${day(job.deliveredAt)}`);
    console.log(`        the bot in this server: ${said(await discord(`/guilds/${guild.discordId}`))}`);
    if (!channelId) { console.log("        no channel is set for it"); continue; }
    const channel = await discord(`/channels/${channelId}`);
    console.log(`        its channel: ${said(channel)}${channel.status === 200 ? ` type ${channel.body.type} (0 text, 5 news, 15 forum)` : ""}`);
    if (channel.status === 200 && job.kind === "DUNGEON_BOARD") {
      const saved = settings.dungeonLeaderboardMessageId ? await discord(`/channels/${channelId}/messages/${settings.dungeonLeaderboardMessageId}`) : null;
      console.log(`        its saved message: ${saved ? said(saved) : "none saved"}; reading the channel: ${said(await discord(`/channels/${channelId}/messages?limit=1`))}`);
    }
    if (channel.status === 200 && channel.body.type === 15) {
      const active = await discord(`/guilds/${guild.discordId}/threads/active`), old = await discord(`/channels/${channelId}/threads/archived/public?limit=100`);
      const threads = [...(active.body?.threads ?? []).filter((thread) => thread.parent_id === channelId), ...(old.body?.threads ?? [])];
      console.log(`        its posts: open ${said(active)}, archived ${said(old)}, ${threads.length} in all, ${threads.filter((thread) => thread.name === "Guild profession directory").length} named "Guild profession directory", ${threads.filter((thread) => thread.flags & 2).length} pinned; profession posts ${settings.professionPostsEnabled ? "on" : "off"}`);
    }
  }
  if (!jobs.length) console.log("     none waiting now");
});

await part("2. MEMBER UPLOADS NEVER APPLIED", async () => {
  const { parseAddonSnapshot } = await load("src/integrations/addon.ts");
  const { assertAddonGuildScope } = await load("src/services/addon-scope.ts");
  const rows = await db.addonImport.findMany({ where: { status: "PREVIEWED", pairedMemberId: { not: null }, createdAt: { lt: ago(10 / 1440) } }, orderBy: { createdAt: "asc" }, take: 80,
    select: { id: true, guildId: true, createdAt: true, pairedMemberId: true, source: true, payload: true, pairedMember: { select: { status: true } }, guild: { select: { gameEdition: true, wowSpace: { select: { name: true, realm: true } } } } } });
  const people = new Map();
  for (const row of rows) {
    const key = `${row.guildId}|${row.pairedMemberId}`;
    if (!people.has(key)) people.set(key, []);
    let reason = "nothing wrong with the file";
    try { const snapshot = parseAddonSnapshot(row.payload); assertAddonGuildScope(snapshot, row.guild); }
    catch (error) { reason = error?.name === "ZodError" ? `the file can't be read (${error.issues?.[0]?.path?.filter((item) => typeof item === "string").join(".")}: ${error.issues?.[0]?.code})` : why(error); }
    const data = row.payload ?? {};
    people.get(key).push({ ...row, reason, mark: data.autoApply ?? "no mark (sent before today's update)", runs: Array.isArray(data.dungeonRuns) ? data.dungeonRuns.length : 0, stored: Array.isArray(data.earlyDungeonResults), refs: (Array.isArray(data.dungeonRuns) ? data.dungeonRuns : []).map((run) => run?.id).filter((id) => typeof id === "string") });
  }
  let number = 0;
  for (const mine of people.values()) {
    const { guildId, pairedMemberId, pairedMember } = mine[0], applied = { guildId, pairedMemberId, status: "APPLIED" };
    const last = await db.addonImport.findFirst({ where: applied, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    const refs = [...new Set(mine.flatMap((row) => row.refs))], held = new Set((await db.dungeonRun.findMany({ where: { guildId, runRef: { in: refs } }, select: { runRef: true } })).map((row) => row.runRef));
    const receipts = new Set((await db.dungeonRunReceipt.findMany({ where: { guildId, runRef: { in: refs } }, select: { runRef: true } })).map((row) => row.runRef));
    console.log(`     member ${++number} of ${names.get(guildId)} (${pairedMember?.status}): ${mine.length} waiting, ${day(mine[0].createdAt)} to ${day(mine.at(-1).createdAt)}; ${await db.addonImport.count({ where: applied })} applied in 14 days, the last ${day(last?.createdAt)}`);
    console.log(`        ${refs.length} runs in them: ${held.size} stored, ${refs.filter((ref) => !held.has(ref) && receipts.has(ref)).length} answered another way, ${refs.filter((ref) => !held.has(ref) && !receipts.has(ref)).length} not known to this server`);
    for (const [what, n] of tally(mine, (row) => `${row.reason}; ${row.mark}; from ${row.source}${row.stored ? "; its runs were stored first" : ""}`)) console.log(`        ${n} x ${what}`);
  }
  if (!rows.length) console.log("     none");
});

await part("3. RUNS NOT ON THE PUBLIC BOARDS: what the bot would do with each one now", async () => {
  const [{ ingestPublicRuns, prismaPublicRunStore, agrees }, { gameEditionOf }] = await Promise.all([load("src/services/public-runs.ts"), load("src/services/game-edition.ts")]);
  const missing = await db.$queryRawUnsafe(`SELECT r.id FROM "DungeonRun" r JOIN "Guild" g ON g.id=r."guildId" JOIN "GuildSettings" s ON s."guildId"=g.id WHERE s."publicDungeonRuns" AND NOT g."isTestServer" AND r.valid AND r.state='COMPLETED' AND r."endedAt" > now() - interval '30 days' AND r."createdAt" < now() - interval '1 hour' AND NOT EXISTS (SELECT 1 FROM "PublicRunUpload" u JOIN "PublicRun" p ON p.id=u."runId" WHERE p."runRef"=r."runRef" AND u."uploaderKey"='guild:' || r."guildId") ORDER BY r."endedAt" DESC LIMIT 150`);
  const real = prismaPublicRunStore(db), out = [];
  for (const { id } of missing) {
    const row = await db.dungeonRun.findUnique({ where: { id }, include: { players: true, guild: { select: { gameEdition: true, settings: { select: { publicDungeonRunsSince: true } } } } } });
    const server = names.get(row.guildId), since = row.guild.settings?.publicDungeonRunsSince, uploaderKey = `guild:${row.guildId}`;
    if (since && row.startedAt < since) { out.push(`${server}: played before the server switched the public boards on`); continue; }
    const data = row.competitionData ?? {}, reports = Array.isArray(data.observerReports) && data.observerReports.length ? data.observerReports : null;
    const levels = new Map((data.players ?? []).map((player) => [String(player.name).trim().toLowerCase(), player]));
    const runs = reports ?? [{ gameEdition: gameEditionOf(row.guild), id: row.runRef, protocolVersion: row.protocolVersion, state: row.state, instanceId: row.instanceId, name: row.dungeonName, difficultyId: row.difficultyId,
      startedAt: Math.floor(row.startedAt.getTime() / 1000), endedAt: Math.floor(row.endedAt.getTime() / 1000), reporters: row.reporters, ...(row.recorder ? { recorder: row.recorder } : {}), ...(row.completedBy ? { completedBy: row.completedBy.slice(0, 40) } : {}),
      ...(row.reporterNames.length ? { reporterNames: row.reporterNames.slice(0, 10) } : {}), encounters: data.encounters ?? [], integrity: data.integrity ?? undefined,
      players: row.players.map((player) => { const seen = levels.get(player.character.trim().toLowerCase()); return { character: player.character, realm: "-", ...(player.class ? { class: player.class } : {}), ...(player.role ? { role: player.role } : {}), ...(seen?.level ? { level: seen.level } : {}), ...(seen?.minLevel ? { minLevel: seen.minLevel } : {}), deaths: player.deaths, presentSec: player.presentSec, inGuild: player.inGuild }; }) }];
    const found = [];
    // The bot's own checks, with a store that only answers what it would do.
    const dry = { supportsEvidenceRevisions: true, uploadsSince: async () => 0, storedRefs: async () => [], findRun: async (key) => { const stored = await real.findRun(key); return stored; },
      createRun: async () => { found.push("nothing stops it: would be added"); return { historyOnly: false }; }, discardRelayRun: async () => { found.push("would replace a carried copy"); return true; },
      addUpload: async (runId, _uploader, summary) => { const stored = await real.findRun(summary.runKey); const agree = agrees(stored, summary);
        found.push(stored.uploaders.includes(uploaderKey) ? `already on the boards from this server, under a party member's code (${stored.status})` : `on the boards from someone else (${stored.status}), this server's copy ${agree ? "agrees and would be added" : "says something different"}`); return { agree, duplicate: agree }; } };
    const result = await ingestPublicRuns(dry, { uploaderKey, character: null, source: "guild", runs: runs.slice(0, 50) }).catch((error) => { found.push(`error: ${why(error)}`); return { rejected: [] }; });
    for (const refused of result.rejected) if (!refused.reason.startsWith("other party members")) found.push(`refused: ${refused.reason}${refused.check ? ` (${refused.check})` : ""}`);
    out.push(`${server}${reports ? "" : " (no original report kept)"}: ${[...new Set(found)].sort().join(" + ") || "nothing to send (not finished in its report)"}`);
  }
  show(out, (line) => line);
});

await part("4. RUNS HELD BY THE DAILY LIMIT", async () => {
  const rows = await db.dungeonRunWitness.findMany({ where: { status: "pending", reason: { startsWith: "Daily limit" } }, select: { guildId: true, deviceId: true, firstSeenAt: true, lastSeenAt: true, endedAt: true, payload: true, runRef: true } });
  let number = 0;
  for (const deviceId of new Set(rows.map((row) => row.deviceId))) {
    const mine = rows.filter((row) => row.deviceId === deviceId), device = await db.companionDevice.findUnique({ where: { id: deviceId }, select: { lastSeenAt: true, claimedMemberId: true, revokedAt: true, tokenHash: true } });
    const stored = await db.dungeonRunWitness.count({ where: { deviceId, trust: "device", decidedAt: { gte: ago(1) } } }), copies = await db.dungeonRun.count({ where: { runRef: { in: mine.map((row) => row.runRef) }, guildId: { in: mine.map((row) => row.guildId) } } });
    console.log(`     PC ${++number}${device?.tokenHash.startsWith("xguild-inbox:") ? " (runs shared between servers)" : ""}, ${[...new Set(mine.map((row) => names.get(row.guildId)))].join(", ")}: ${mine.length} runs played ${day(mine.map((row) => row.endedAt).sort((a, b) => a - b)[0])} to ${day(mine.map((row) => row.endedAt).sort((a, b) => b - a)[0])}, ${mine.filter((row) => row.payload).length} with their data kept, ${copies} already counted another way`);
    console.log(`        this PC: last seen ${day(device?.lastSeenAt)}, ${device?.claimedMemberId ? "signed in since" : "never signed in"}${device?.revokedAt ? ", switched off" : ""}, ${stored} runs counted in the last day`);
  }
  if (!rows.length) console.log("     none");
});

await part("5. OLD LEFTOVERS: which server, and is the bot still in it", async () => {
  const seen = new Map();
  const inServer = async (guildId) => { if (!seen.has(guildId)) { const guild = await db.guild.findUnique({ where: { id: guildId }, select: { discordId: true } }); seen.set(guildId, said(await discord(`/guilds/${guild.discordId}`))); } return seen.get(guildId); };
  const list = async (what, rows) => { for (const row of rows) console.log(`     ${what}: ${names.get(row.guildId)}, bot in the server: ${await inServer(row.guildId)}`); };
  await list("dungeon season not moved on", await db.$queryRawUnsafe(`SELECT d."guildId" FROM "DungeonSeason" d JOIN "Guild" g ON g.id=d."guildId" WHERE d.status='ACTIVE' AND NOT g."isTestServer" AND d."startsAt" < (SELECT max(o."startsAt") - interval '1 hour' FROM "OfficialSeason" o WHERE o."startsAt" < now() - interval '1 hour' AND o."gameEdition"='forever') LIMIT 5`));
  await list("monthly community season not moved on", await db.communitySeason.findMany({ where: { status: "ACTIVE", monthly: true, createdAt: { lt: ago(35) } }, select: { guildId: true }, take: 5 }));
  await list("closed group with its post", await db.dungeonGroup.findMany({ where: { status: "CLOSED", signupMessageId: { not: null }, closedAt: { lt: ago(2) } }, select: { guildId: true }, take: 5 }));
  await list("badge never posted", (await db.$queryRawUnsafe(`SELECT s."guildId" FROM "CommunityBadge" b JOIN "CommunitySeason" s ON s.id=b."seasonId" WHERE b.delivery IN ('ATTEMPTED','PENDING') AND coalesce(b."attemptedAt", b."nextAttemptAt") < now() - interval '1 hour' LIMIT 5`)));
});

await db.$disconnect();
console.log(`\nDone. ${asked} questions to Discord. Nothing was changed.`);
process.exit(0);
