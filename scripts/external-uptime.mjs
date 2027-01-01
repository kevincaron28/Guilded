#!/usr/bin/env node
// The uptime check that runs outside Oracle, on GitHub Actions (.github/workflows/uptime.yml, docs/UPTIME_MONITOR.md).
// Public addresses only: no secret is read here and nothing is written anywhere but the workflow log and its output.
//
//   node scripts/external-uptime.mjs guilded|goblin [--watch-minutes N]
//
// It checks every 10 minutes for N minutes (0, the default: once) and stops at the first confirmed failure, so GitHub's
// failure email and the Discord alert go out at once.

import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ROUND_MINUTES = 10;
/** Goblin prices: Blizzard refreshes Forever's auction houses every few hours and some nights not at all. */
export const MAX_PRICE_AGE_HOURS = 12;
/** The same rule as Trading-Wow's collector/extras-status.ts. */
export const MAX_FAILED_RUNS = 2;
export const MAX_EXTRAS_BEHIND_HOURS = 2;
/** Recaps work through a backlog a few houses a run (Trading-Wow, since 3 Dec 2026): alert when one is due this long. */
export const MAX_RECAP_BACKLOG_HOURS = 48;
/** The off-site backup runs once a night, so 30 hours means a night was missed. */
export const MAX_BACKUP_AGE_HOURS = 30;
/** The collector's heartbeat (`run`, Trading-Wow audit S4): its timer starts a run every hour, so 3 hours means it stopped. */
export const MAX_RUN_AGE_HOURS = 3;

const SITE = "https://guilded.kcaron.top";
const GOBLIN = "https://raw.githubusercontent.com/kevincaron28/Trading-Wow/data/status.json";

const contains = (text) => (body) => (body.includes(text) ? null : `"${text}" not in the page`);

function parse(body) {
  try { return JSON.parse(body); } catch { return null; }
}

/** What is wrong with the bot's /health answer, or null. `backupAt` is only judged once the bot publishes it. */
export function healthProblem(body, now = Date.now()) {
  const health = parse(body);
  if (health?.ok !== true) return health?.database === "unavailable" ? "database unavailable" : "not ok";
  if (health.backupAt === undefined) return null;
  const age = (now - Date.parse(health.backupAt)) / 3_600_000;
  if (!Number.isFinite(age)) return "the backup time cannot be read";
  return age > MAX_BACKUP_AGE_HOURS ? `the last off-site backup is ${Math.round(age)} hours old` : null;
}

/** What is wrong with Goblin Ledger's status.json, or null. */
export function goblinProblem(body, now = Date.now()) {
  const status = parse(body);
  if (!Number.isFinite(status?.prices)) return "status.json cannot be read";
  const problems = [];
  // `run` is judged only once the collector publishes it, like the bot's backupAt.
  if (status.run !== undefined) {
    const runAge = (now / 1000 - status.run) / 3600;
    if (!Number.isFinite(runAge)) problems.push("the last collector run cannot be read");
    else if (runAge > MAX_RUN_AGE_HOURS) problems.push(`no collector run for ${Math.round(runAge)} hours`);
  }
  const age =(now / 1000 - status.prices) / 3600;
  if (age > MAX_PRICE_AGE_HOURS) problems.push(`prices are ${Math.round(age)} hours old`);
  const behind = (t) => status.prices - t > MAX_EXTRAS_BEHIND_HOURS * 3600;
  const ix = status.indexes;
  if (!ix) problems.push("indexes missing");
  else if (ix.failedRuns >= MAX_FAILED_RUNS) problems.push(`indexes failed ${ix.failedRuns} runs in a row`);
  else if (behind(ix.ok)) problems.push("indexes are behind the prices");
  const r = status.recaps;
  if (!r) problems.push("recaps missing");
  else if (r.ran === undefined) {
    // status.json from before 3 Dec 2026 (no backlog fields): the old rule.
    if (r.failedRuns >= MAX_FAILED_RUNS) problems.push(`recaps failed ${r.failedRuns} runs in a row`);
    else if (behind(r.ok)) problems.push("recaps are behind the prices");
  } else {
    // Since 3 Dec 2026 `recaps.ok` moves only when the whole backlog is built, which takes several hourly runs after a
    // Blizzard refresh: the same rule as Trading-Wow's collector/extras-status.ts `extrasProblem`.
    const hours = (t) => Math.round((status.prices - t) / 3600);
    if (r.failedRuns >= MAX_FAILED_RUNS) problems.push(`recaps made no progress ${r.failedRuns} runs in a row (${r.pending ?? "?"} houses pending)`);
    else if (r.pending && Number.isFinite(r.oldestDue) && status.prices - r.oldestDue > MAX_RECAP_BACKLOG_HOURS * 3600) problems.push(`recaps backlog: ${r.pending} houses pending, the oldest due ${hours(r.oldestDue)} hours ago`);
    else if (behind(r.ran)) problems.push(`recaps have not run for ${hours(r.ran)} hours`);
  }
  return problems.length ? problems.join(", ") : null;
}

export const TARGETS = {
  guilded: [
    { name: "bot", url: "https://guildedwow.com/health", problem: healthProblem },
    // Since origin protection (28 October 2026) the bot's own address answers only the website's Worker.
    { name: "bot via website", url: `${SITE}/health`, problem: healthProblem },
    { name: "website", url: `${SITE}/`, problem: contains("Guilded") },
    { name: "creator page", url: "https://kcaron.top/", problem: contains("K Caron Projects") },
    { name: "guild page", url: `${SITE}/g/quebec-gold/`, problem: (body) => (/Qu[eé]bec Gold/.test(body) ? null : 'page without "Quebec Gold"') },
    { name: "leaderboards", url: `${SITE}/leaderboards/?lang=en`, problem: contains("WoW Forever leaderboards"), repeat: true },
    { name: "guild directory", url: `${SITE}/recruitment/guilds/?lang=en`, problem: contains("Find a guild") }
  ],
  goblin: [{ name: "Goblin Ledger", url: GOBLIN, bust: true, patient: true, problem: goblinProblem }]
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function visit(check, { fetch, now }) {
  try {
    const url = check.bust ? `${check.url}?t=${Math.floor(now() / 1000)}` : check.url;
    const response = await fetch(url, { headers: { "User-Agent": "guilded-uptime" }, signal: AbortSignal.timeout(20_000) });
    const body = await response.text();
    // An unhealthy bot answers 503 with a body that says why.
    const problem = check.problem(body, now());
    return response.ok ? problem : `HTTP ${response.status}${problem === "database unavailable" ? `, ${problem}` : ""}`;
  } catch {
    return "no answer";
  }
}

/** Three tries about 20 seconds apart, so a restart or a network blip is not an outage. */
export async function runCheck(check, io) {
  let problem = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    problem = await visit(check, io);
    if (!problem) return null;
    if (attempt < 3) await io.sleep(20_000);
  }
  return problem;
}

/** Ten quick visits find a page that fails every other time (Cloudflare error 1016, 29 October 2026). */
export async function unreliable(check, io) {
  let bad = 0;
  for (let i = 0; i < 10; i++) if (await visit(check, io)) bad++;
  return bad > 1 ? `${bad} of 10 visits failed` : null;
}

/** GitHub itself serves status.json, and now and then it answers 5xx for a minute: that says nothing about the prices. */
const hostTrouble = (problem) => problem === "no answer" || /^HTTP 5\d\d$/.test(problem);

/** A `patient` check whose host does not answer gets one more round before it counts as down (a single check does not wait). */
export async function watch(checks, { watchMinutes = 0, fetch = globalThis.fetch, sleep = pause, now = Date.now, log = console.log } = {}) {
  const io = { fetch, sleep, now };
  const end = now() + watchMinutes * 60_000;
  const unanswered = new Set();
  for (let round = 1; ; round++) {
    const failed = [];
    for (const check of checks) {
      const problem = (await runCheck(check, io)) ?? (round === 1 && check.repeat ? await unreliable(check, io) : null);
      if (problem && check.patient && watchMinutes > 0 && hostTrouble(problem) && !unanswered.has(check.name)) {
        unanswered.add(check.name);
        log(`${new Date(now()).toISOString()} ${check.name}: ${problem}, checked again next round`);
        continue;
      }
      if (problem) failed.push(`${check.name}: ${problem}`);
      else unanswered.delete(check.name);
    }
    const up = checks.filter((c) => !unanswered.has(c.name)).map((c) => c.name);
    if (failed.length) log(`${new Date(now()).toISOString()} DOWN: ${failed.join("; ")}`);
    else if (up.length) log(`${new Date(now()).toISOString()} ok: ${up.join(", ")}`);
    if (failed.length || now() + ROUND_MINUTES * 60_000 > end) return failed;
    await sleep(ROUND_MINUTES * 60_000);
  }
}

async function main() {
  const [target, flag, value] = process.argv.slice(2);
  const checks = TARGETS[target];
  const watchMinutes = flag === "--watch-minutes" ? Number(value) : 0;
  if (!checks || !Number.isFinite(watchMinutes)) throw new Error("Usage: external-uptime.mjs guilded|goblin [--watch-minutes N]");
  const failed = await watch(checks, { watchMinutes });
  if (!failed.length) return;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `failed=${failed.join("; ")}\n`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
