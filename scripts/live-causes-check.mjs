// Third read-only look at the live Guilded bot (Kevin, 28 December 2026: "see if any waiting runs or messages that are stalled"): why the
// items of the first look are stuck. Prints server names, counts, ages and reasons: no member name, no character, no Discord id, no text.
// Nothing is written: the database session itself is switched to read only before anything is read (checked below, it stops otherwise), and
// Discord is only asked (GET, at most 12 requests, with the bot's own sign-in, which is never printed). It stops after 100 seconds.
// Run it from the bot's folder with the bot's own settings; the bot keeps running and is not touched:
//   cd /opt/guilded && sudo -u guilded node --import tsx /tmp/live-causes-check.mjs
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
  if (++asked > 12) return { status: "not asked (limit)" };
  const answer = await fetch(`https://discord.com/api/v10${path}`, { headers: { authorization: `Bot ${process.env.DISCORD_TOKEN}` }, signal: AbortSignal.timeout(8_000) });
  const body = await answer.json().catch(() => null);
  return { status: answer.status, code: body?.code, body };
};
const said = (answer) => `${answer.status}${answer.status === 200 ? "" : ` code ${answer.code ?? "-"}`}`;

console.log(`Guilded causes check, ${day(new Date())} UTC. Read only.`);
const names = new Map((await db.guild.findMany({ select: { id: true, name: true } })).map((row) => [row.id, row.name]));
const UPDATE = new Date("2026-12-28T14:27:00Z"); // the first bot update of the day: uploads carry a mark since then

await part("1. BOSSES THAT DIED WITHIN 10 SECONDS, in the runs the public boards refuse", async () => {
  const { routesOfInstance, isBoss } = await load("src/services/dungeon-bosses.ts");
  const rows = await db.$queryRawUnsafe(`SELECT r."guildId", r."dungeonName", r."instanceId", r."competitionData"->'encounters' AS encounters, extract(epoch from r."endedAt" - r."startedAt")::int AS seconds FROM "DungeonRun" r JOIN "Guild" g ON g.id=r."guildId" JOIN "GuildSettings" s ON s."guildId"=g.id WHERE s."publicDungeonRuns" AND NOT g."isTestServer" AND r.valid AND r.state='COMPLETED' AND r."endedAt" > now() - interval '30 days' AND NOT EXISTS (SELECT 1 FROM "PublicRunUpload" u JOIN "PublicRun" p ON p.id=u."runId" WHERE p."runRef"=r."runRef" AND u."uploaderKey"='guild:' || r."guildId") LIMIT 200`);
  const pairs = [], verdicts = [];
  for (const row of rows) {
    const kills = (Array.isArray(row.encounters) ? row.encounters : []).filter((kill) => kill?.success && Number(kill.at)).sort((a, b) => a.at - b.at);
    const bosses = routesOfInstance(row.instanceId).flatMap((route) => route.bosses), label = (kill) => `${kill.name ?? "?"} [${kill.id}${kill.kind ? ` ${kill.kind}` : ""}${kill.source ? ` ${kill.source}` : ""}${kill.viaPeer ? " from a guildmate" : ""}]`;
    const same = (a, b) => a.id === b.id && a.kind === b.kind || !!a.name && !!b.name && a.name.trim().toLowerCase() === b.name.trim().toLowerCase() || bosses.some((boss) => isBoss(boss, a) && isBoss(boss, b));
    let close = 0;
    for (let i = 1; i < kills.length; i++) if (kills[i].at - kills[i - 1].at < 10) { close++; pairs.push(`${row.dungeonName}: ${label(kills[i - 1])} then ${label(kills[i])}, ${kills[i].at - kills[i - 1].at} s apart${same(kills[i - 1], kills[i]) ? " (the same boss twice)" : ""}`); }
    if (!close) continue;
    // The rule in the prepared fix: one kill per boss, two bosses may die together, three within ten seconds may not, 45 seconds per boss.
    const distinct = kills.filter((kill, index) => !kills.slice(0, index).some((earlier) => same(earlier, kill) && Math.abs(kill.at - earlier.at) <= 10));
    const three = distinct.some((kill, index) => index > 1 && kill.at - distinct[index - 2].at < 10), short = row.seconds < distinct.length * 45;
    verdicts.push(`${names.get(row.guildId)}: ${three ? "still refused by the new rule: three bosses within 10 s" : short ? "still refused: under 45 s per boss" : "passes the new rule"}`);
  }
  console.log("   the bosses:"); show(pairs, (line) => line);
  console.log("   the runs:"); show(verdicts, (line) => line);
});

await part("2. UPLOADS SINCE THE FIRST UPDATE TODAY, by server, mark and state", async () => {
  const rows = await db.addonImport.findMany({ where: { createdAt: { gte: UPDATE } }, select: { guildId: true, status: true, payload: true, pairedMemberId: true }, take: 500 });
  show(rows, (row) => `${names.get(row.guildId)}: ${row.status}, ${row.payload?.autoApply ?? "no mark"}${row.pairedMemberId ? "" : ", not a paired member"}`);
});

await part("3. UPLOADS STILL WAITING: does the server apply them by itself, and is the sender an officer there", async () => {
  const { hasPermission } = await load("src/permissions.ts"), { withGuildScope } = await load("src/services/guild-scope.ts");
  const rows = await db.addonImport.findMany({ where: { status: "PREVIEWED", createdAt: { gte: ago(14) } }, orderBy: { createdAt: "asc" }, take: 200, select: { id: true, guildId: true, createdBy: true, createdAt: true, payload: true, guild: { select: { discordId: true, settings: { select: { autoApplyImports: true } } } } } });
  const people = new Map();
  for (const row of rows) { const key = `${row.guildId}|${row.createdBy}`; people.set(key, [...people.get(key) ?? [], row]); }
  const roles = new Map();
  let number = 0;
  for (const mine of people.values()) {
    const { guildId, createdBy, guild } = mine[0];
    if (!roles.has(guild.discordId)) roles.set(guild.discordId, (await discord(`/guilds/${guild.discordId}`)).body);
    const server = roles.get(guild.discordId), answer = await discord(`/guilds/${guild.discordId}/members/${createdBy}`), held = (server?.roles ?? []).filter((role) => answer.body?.roles?.includes(role.id) || role.id === guild.discordId);
    const admin = server?.owner_id === createdBy || held.some((role) => BigInt(role.permissions ?? 0) & 8n);
    const officer = answer.status === 200 ? await withGuildScope(db, guildId, async () => hasPermission({ permissions: { has: () => admin }, roles: { cache: held } }, "officer")) : null;
    console.log(`     sender ${++number}, ${names.get(guildId)}: ${mine.length} waiting, ${day(mine[0].createdAt)} to ${day(mine.at(-1).createdAt)}`);
    console.log(`        automatic imports on this server: ${guild.settings?.autoApplyImports ? "on" : "off"}; the sender is ${officer === null ? `not readable (${said(answer)})` : officer ? `an officer${admin ? " (administrator)" : ""}` : "not an officer"}`);
    for (const [what, n] of tally(mine, (row) => `${row.payload?.autoApply ?? "no mark"}, carries ${Object.entries(row.payload ?? {}).filter(([, value]) => Array.isArray(value) && value.length).map(([key]) => key).sort().join(" ") || "nothing"}`)) console.log(`        ${n} x ${what.slice(0, 300)}`);
    console.log(`        ends of the file numbers, newest three, for the journal: ${mine.slice(-3).map((row) => row.id.slice(-8)).join(" ")}`);
  }
  if (!rows.length) console.log("     none");
});

await db.$disconnect();
console.log(`\nDone. ${asked} questions to Discord. Nothing was changed.`);
process.exit(0);
