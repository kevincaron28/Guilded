// Reads what /guilded check wrote on both WoW accounts of one PC and says what passed (test build only, addon/Guilded/Modules/SelfCheck.lua).
//   node scripts/selfcheck-report.mjs "<...>\WTF\Account\<one>\SavedVariables\Guilded.lua" "<the other account's>"     (any order, any number)
// Read only. The game writes those files at /reload and logout. The officer's file alone answers the solo part.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { readDatabase } from "../companion/lua-export-content.mjs";

const list = (value) => (Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : []);
/** How long a guildmate's game may need to hear of a change: the list in the addon says "within ten minutes". */
const MINUTES = 12;

/** The watch's log as { start, end, changes: { key: [[at, value]] } }. */
function history(watch) {
  const changes = {};
  for (const text of list(watch?.log)) {
    const [at, key, ...rest] = String(text).split("|");
    (changes[key] ??= []).push([Number(at), rest.join("|")]);
  }
  return changes;
}
const valuesIn = (changes = [], from, to) => changes.filter(([at], i) => at < to && (changes[i + 1]?.[0] ?? Infinity) > from).map(([, value]) => value);

/** @returns {{ state: "PASS" | "FAIL" | "OPEN", text: string }[]} */
export function report(officer, second) {
  const out = [];
  const say = (good, text, more = "") => out.push({ state: good === null ? "OPEN" : good ? "PASS" : "FAIL", text: text + (more ? ` (${more})` : "") });
  const runs = list(officer?.selfCheck?.runs), others = list(second?.selfCheck?.runs);
  const lastOf = (all, kind) => all.filter((run) => run.kind === kind).at(-1);
  const both = [[lastOf(runs, "alone"), "Solo practice check"], [lastOf(runs, "two"), "Practice check with two, officer"], [lastOf(others, "player 2"), "Practice check with two, second account"]];
  for (const [run, name] of both) {
    if (!run) { say(null, `${name}: not run yet`); continue; }
    const lines = list(run.lines).map(String), failed = lines.filter((line) => line.startsWith("FAIL")), skipped = lines.filter((line) => line.startsWith("SKIP"));
    say(run.done ? failed.length === 0 : null, `${name}: ${lines.filter((line) => line.startsWith("PASS")).length} passed, ${failed.length} failed${run.done ? "" : ", not finished"}`, [...failed, ...skipped].join("; "));
  }
  const [, [two], [theirs]] = both;
  if (two?.done && theirs?.done) say(list(two.rows).join() === list(theirs.rows).join(), "Both accounts have the same loot list", `${list(two.rows).join(", ")} / ${list(theirs.rows).join(", ")}`);

  const mine = history(officer?.selfCheck?.watch), guest = history(second?.selfCheck?.watch);
  const stages = mine.signup ?? [];
  const privateAt = stages.findIndex(([, value]) => value === "private");
  const openAt = stages.findIndex(([, value], i) => i > privateAt && value === "open");
  const closedAt = stages.findIndex(([, value], i) => i > openAt && value === "private");
  if (second && second.selfCheck?.watch?.guest !== true) say(false, "The second account plays a guildmate (/guilded guest on)");
  if (privateAt < 0) say(null, "Core raid privacy: the officer's page never showed Test night as private");
  else if (!guest.signup) say(null, "Core raid privacy: the second account wrote nothing down");
  else {
    const from = stages[privateAt][0], until = openAt > 0 ? stages[openAt][0] : Infinity;
    const together = Math.min(until, Math.max(...Object.values(guest).flat().map(([at]) => at), ...Object.values(mine).flat().map(([at]) => at))) - Math.max(from, guest.start?.[0]?.[0] ?? Infinity);
    const seen = (key) => valuesIn(guest[key], from, until).filter((value) => value !== "no" && value !== "0");
    if (!(together > 0)) say(null, "While private: the second account was not watching then");
    else for (const [key, where] of [["signup", "on Raid sign-up"], ["calendar", "in the calendar"], ["messages", "in any message"], ["saved", "in its saved data"]]) {
      say(seen(key).length === 0, `While private: nothing of Test night ${where} of the second account`, seen(key).join(", "));
    }
    if (openAt < 0) say(null, "Recruiting: not tried yet");
    else {
      const stop = closedAt > 0 ? stages[closedAt][0] : Infinity, start = stages[openAt][0];
      say(valuesIn(guest.signup, start, stop).includes("open"), "While recruiting: Test night is on the second account's Raid sign-up");
      say(valuesIn(guest.calendar, start, stop).some((value) => value.includes("guild")), "While recruiting: Test night is in the second account's calendar");
      if (closedAt < 0) say(null, "Recruiting stopped: not tried yet");
      else {
        const last = (key) => guest[key]?.at(-1) ?? [0, "?"], late = stop + MINUTES * 60;
        say(last("signup")[1] === "no" && last("signup")[0] < late, "After recruiting: gone from the second account's Raid sign-up", last("signup")[1]);
        say(!/guild|core/.test(last("calendar")[1]) && last("calendar")[0] < late, "After recruiting: its calendar no longer names the raid", last("calendar")[1]);
        say((mine.calendar?.at(-1)?.[1] ?? "").includes("core"), "After recruiting: the core still has its own event", mine.calendar?.at(-1)?.[1]);
      }
    }
  }
  const highest = (changes, key) => Math.max(0, ...(changes[key] ?? []).map(([, value]) => Number(value)));
  say(highest(mine, "answers") > 0 ? true : null, "An answer given on the second account reached the officer's page");
  const groups = highest(mine, "groups");
  say(groups === 0 ? null : highest(guest, "groups") > 0, "Open groups reach the second account", groups === 0 ? "no open group to show" : "");
  return out;
}

/** Which saved file is whose, in any order: the second account plays a guildmate or rolled in the officer's check. */
export function sides(databases) {
  const checked = databases.filter((one) => one?.selfCheck);
  const isSecond = (one) => one.selfCheck.watch?.guest === true || list(one.selfCheck.runs).some((run) => run.kind === "player 2");
  return { officer: checked.find((one) => !isSecond(one)) ?? null, second: checked.find(isSecond) ?? null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const databases = await Promise.all(process.argv.slice(2).map(async (file) => {
    const text = await readFile(file, "utf8").catch(() => "");
    return /^GuildedDB\s*=/m.test(text) ? readDatabase(text, "GuildedDB") : null;
  }));
  const { officer, second } = sides(databases);
  if (!officer && !second) { console.error("No check in these files yet: WoW writes them at /reload or logout."); process.exit(2); }
  const result = report(officer, second);
  for (const one of result) console.log(`${one.state}  ${one.text}`);
  process.exit(result.some((one) => one.state === "FAIL") ? 1 : 0);
}
