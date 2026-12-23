// Trash Pull's first minutes (roadmap 1.1 "a quicker first fight, a clear next goal after it, and the first unlock in under
// 15 minutes"). A scripted new player per class plays the campaign from a fresh save, with the account (renown, embers) as the
// game keeps it, and the report says how long the first fight takes and when the first account unlock (renown level 2) lands.
// Play time is each run's own length plus 20 seconds a stage for the briefing and the result screen.
// Usage: npx tsx scripts/trash-pull-first-minutes-sim.ts [--seeds 20] [--plain]  (--plain: the first fight at its full length, as before 1.1)
import { HEROES, choose, step, type RunState } from "../mobile/src/play/engine.js";
import { greedyPick, kiter } from "./trash-pull-bots.js";
import { ZONES } from "../mobile/src/campaign/content.js";
import { heroSave, newSave, reward, stageRun, judge, heroPower } from "../mobile/src/campaign/progress.js";
import { grantRun, newAccount, renownLevel } from "../mobile/src/campaign/account.js";
import { firstFightOf } from "../mobile/src/campaign/firstFight.js";

function play(run: RunState, secondWind: boolean): RunState {
  let risen = false;
  while (run.phase !== "done" || (secondWind && !risen && !run.alive)) {
    if (run.phase === "done") { risen = true; run.alive = true; run.hp = Math.round(run.maxHp * 0.4); run.phase = "play"; run.killedBy = ""; continue; }
    if (run.phase === "levelup") choose(run, greedyPick(run));
    else step(run, kiter(run));
  }
  return run;
}

const at = process.argv.indexOf("--seeds");
const seeds = at > 0 ? Number(process.argv[at + 1]) : 12;
const plain = process.argv.includes("--plain");
const stages = ZONES[0]!.stages;
const rows: { first: number; firstWon: number; firstKills: number; unlock: number; stagesToUnlock: number; heroLevel: number; talent: number }[] = [];
for (let s = 0; s < seeds; s++) for (const def of HEROES) {
  const save = newSave(), account = newAccount();
  const hero = def.id;
  let seconds = 0, first = 0, firstWon = 0, firstKills = 0, unlock = 0, talent = 0, played = 0, unlockRuns = 0, unlockLevel = 0, seed = 1000 + s * 97 + def.id.length;
  for (let i = 0; i < stages.length && !talent; ) {
    const stage = stages[i]!;
    const h = heroSave(save, hero);
    const quick = !plain && firstFightOf(save, stage.id);
    const run = play(stageRun(hero, h, stage.id, seed++, false, account, quick), heroPower(hero, h).secondWind);
    const result = judge(run, stage);
    reward(save, hero, stage.id, run, result);
    grantRun(account, run, stage, result.won, 0, "2027-01-12");
    seconds += run.tick / 30 + 20; played++;
    if (i === 0 && !first) { first = run.tick / 30; firstWon = result.won ? 1 : 0; firstKills = run.kills; }
    if (!unlock && renownLevel(account.renown).level >= 2) { unlock = seconds; unlockRuns = played; unlockLevel = heroSave(save, hero).level; }
    if (heroSave(save, hero).level >= 10) talent = seconds;
    if (result.won) i++;
    if (played > 60) break;
  }
  rows.push({ first, firstWon, firstKills, unlock, stagesToUnlock: unlockRuns, heroLevel: unlockLevel, talent: talent || seconds });
}
const avg = (f: (r: typeof rows[number]) => number) => rows.reduce((n, r) => n + f(r), 0) / rows.length;
const max = (f: (r: typeof rows[number]) => number) => Math.max(...rows.map(f));
console.log(`runs: ${rows.length} (${seeds} seeds x ${HEROES.length} classes)`);
console.log(`first fight: ${avg((r) => r.first).toFixed(0)} s on average (longest ${max((r) => r.first).toFixed(0)} s), won ${Math.round(100 * avg((r) => r.firstWon))}% first try, ${avg((r) => r.firstKills).toFixed(0)} kills`);
console.log(`first unlock (renown level 2): ${(avg((r) => r.unlock) / 60).toFixed(1)} min on average (longest ${(max((r) => r.unlock) / 60).toFixed(1)} min), after ${avg((r) => r.stagesToUnlock).toFixed(1)} runs; hero level then ${avg((r) => r.heroLevel).toFixed(1)}`);
console.log(`first talent point (hero level 10): ${(avg((r) => r.talent) / 60).toFixed(1)} min on average`);
