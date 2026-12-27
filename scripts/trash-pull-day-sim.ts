// What a day of Trash Pull pays: scripted people play some fights a day for a month, sign in, and work on the day's three bounties.
// For the shop's earned currency (docs/plans/TRASH_PULL_SHOP.md). One JSON line per day. Usage:
//   npx tsx scripts/trash-pull-day-sim.ts --fights 10 --days 30 --heroes warrior,mage [--seed 1] [--until] > rows.jsonl
// --until: the day goes on until the three bounties are done (at most --fights fights), to count what finishing them takes.
import { writeSync } from "node:fs";
import { HEROES } from "../mobile/src/play/engine.js";
import { ZONES, ensureCampaignContent } from "../mobile/src/campaign/content.js";
import { heroPower, heroSave, judge, newSave, reward, stageRun } from "../mobile/src/campaign/progress.js";
import { bountyDay } from "../mobile/src/campaign/bounties.js";
import { grantRun, hallPrice, HALL, heatOf, buyHall, newAccount, renownLevel, withAccount } from "../mobile/src/campaign/account.js";
import { claimDaily } from "../mobile/src/game/dailyGifts.js";
import { openWallet, shinies } from "../mobile/src/game/shinies.js";
import { play, upkeep } from "./trash-pull-balance-sim.js";

const arg = (name: string, or: string) => (process.argv.indexOf(name) > 0 ? process.argv[process.argv.indexOf(name) + 1]! : or);
ensureCampaignContent();
const fights = Number(arg("--fights", "10")), days = Number(arg("--days", "30")), until = process.argv.includes("--until"), only = arg("--heroes", "").split(",").filter(Boolean);
const stages = ZONES.flatMap((z) => z.stages).filter((s) => s.kind !== "raid");
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

for (const def of HEROES.filter((h) => !only.length || only.includes(h.id))) {
  const save = newSave(), hero = def.id;
  let account = newAccount(), at = 0, seed = Number(arg("--seed", "1")) * 1_000_003 + HEROES.indexOf(def) * 7919;
  openWallet(account); // the shop is open from the first day
  for (let d = 0; d < days; d++) {
    const day = addDay("2027-04-01", d), start = account.embers;
    account = claimDaily(account, day).account;
    const gifts = account.embers - start;
    let run$ = 0, bounty$ = 0, secs = 0, wins = 0, n = 0, doneAt = 0;
    for (; n < fights && !(until && doneAt); n++) {
      upkeep(save, hero);
      const open = bountyDay(account.bounty, day, renownLevel(account.renown).level);
      const big = open.list.some((b, i) => b.kind === "big" && !open.paid[i]);
      // forward through the campaign; a big fight already won once when the day asks for one; any won fight once all are won
      const cleared = stages.slice(0, at), bigs = cleared.filter((s) => s.kind === "zone" || s.kind === "dungeon");
      const stage = big && bigs.length ? bigs[bigs.length - 1]! : at < stages.length ? stages[at]! : stages[(seed * 31) % stages.length]!;
      // Heat is a switch the player turns on: one point of it when the day asks for a win with Heat
      const heat: Record<string, number> = at > 0 && open.list.some((b, i) => b.kind === "heat" && !open.paid[i]) ? { fury: 1 } : {};
      const h = heroSave(save, hero), power = heroPower(hero, h);
      const run = stageRun(hero, h, stage.id, seed++, false, undefined, {});
      run.mods = withAccount(run.mods!, 0, {}, account.renown, heat); // the cards still locked by renown; the Hall is left out
      const t = play(run, "person", seed, power.secondWind), result = judge(run, stage);
      reward(save, hero, stage.id, run, result, false);
      const g = grantRun(account, run, stage, result.won, heatOf(heat), day);
      run$ += g.embers; bounty$ += g.bounties.reduce((s, b) => s + b.embers, 0) + g.bountyBonus;
      secs += t.secs; if (result.won) { wins++; if (stage === stages[at]) at++; }
      if (g.bountyBonus && !doneAt) doneAt = n + 1;
    }
    for (let i = 0; i < 50; i++) { const next = HALL.filter((x) => (account.hall[x.id] ?? 0) < x.ranks).sort((a, b) => hallPrice(a, (account.hall[a.id] ?? 0) + 1) - hallPrice(b, (account.hall[b.id] ?? 0) + 1)).find((x) => buyHall(account, x.id)); if (!next) break; }
    const b = account.bounty!;
    writeSync(1, `${JSON.stringify({ hero, day: d + 1, shinies: shinies(account), fights: n, wins, minutes: Math.round(secs / 6) / 10, runs: run$, bounties: bounty$, gifts, done: b.paid.filter(Boolean).length, kinds: b.list.map((x, i) => `${x.kind}${x.need}${b.paid[i] ? "" : "-"}`), doneAt, stage: at, renown: renownLevel(account.renown).level })}\n`);
  }
}
