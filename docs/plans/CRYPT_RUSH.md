# Crypt rush: the one-minute daily crypt (engine 4)

Owner ask (11 December 2026): make the daily crypt "a lot more fun", with the goal of a one-minute crypt.

## What changed for the player

| Moment | What happens |
| --- | --- |
| Before the run | The door, the Trash Pull hub and the countdown name **today's omen**, one rule for everyone that day (8 omens). The class you played last is already picked. |
| 0:00 | A ring of trash surrounds the hero at once, so there's no walk to the action. Crowds pour in every second from just off screen. A big swarm comes every 8 seconds. |
| ~0:04 | First card. About 6 cards come in the minute. |
| all run | **Kill combo.** Each kill within 2 s of the last adds to the combo. The multiplier rises +0.5 every 8 kills, up to x5. A hit halves the combo. |
| 0:20 | A **shrine** (fury, greed or chance, from the seed) offers a risk-or-reward deal. |
| 0:22 | An elite and its chest. The Night of Elites omen adds two more. |
| 0:38 | **The Crypt Lord wakes** beside the hero. Its roar shatters the swarm: every non-elite falls and counts toward the combo, which leaves a duel. |
| 0:50 or the Crypt Lord's fall | **Frenzy.** Kills count double, a ring of trash comes every 2.5 s and the monsters enrage. A fast kill buys a longer frenzy. |
| 1:00 | The crypt shuts. Felling the Crypt Lord no longer ends the run early. |
| Result | Kill points, best combo, Crypt Lord bonus and Still standing. A **Wordle-style strip** has six 10-second cells (🟩 clean, 🟨 scratch, 🟥 close call, 👑 Crypt Lord down, 💀 fallen, ⬛ not reached), plus **Share my crypt** and the phone's own crypt-day streak. |

Score = kill points (trash 10, others 10 × the monster's experience, elites 250, times the multiplier, ×2 in the frenzy, + the omen's bonus) + 2,500 and 40 a second before 1:00 for the Crypt Lord + 500 for being alive at 1:00.

## Rules of the code

- `src/services/daily-run-engine.ts` (synced to `mobile/src/play/engine.ts`): `createDailyRun(seed, hero, version)`. Version 3 is `createRun` unchanged. Version 4 adds `RushState` (`run.rush`), `RUSH_MODS` plus the omen's mods (an omen's `mods` **replace** base values, so bossHp stays a percent of the base boss), the "arc" spawn shape, `rushTick` (frenzy rings), the roar in `spawnBoss`, `rushKill` and `rushHurt`. Everything new is gated on `run.rush`. The six-minute crypt's logs replay identically: a golden check over 108 runs matched before and after.
- Logs start with their version (`3.` or `4.`). `RunLog.v` is absent for 3. A version-4 log is refused past 60 s.
- The bot scores both versions (`ENGINE_VERSIONS`). The phone names its version with `?v=4` on `GET /api/v1/me/daily-run` and `/leaderboards/daily-run.json`. With no `v`, the bot assumes 3 (the phones from before the rush). Boards, ghosts and the world board are per version. The week total adds both. One run per member per day still applies: a member who started a 6-minute run finishes it as one (the phone sends the log's own version).
- A phone on engine 4 that meets a bot still on 3 offers practice with "opens as soon as your guild's Guilded is updated", not "update the app".

## Release order

The bot and the apps can go out in any order. With the bot first, old apps keep their 6-minute board and new apps get the rush. With the apps first, new apps play practice rushes until the bot is deployed. Drop version 3 from `ENGINE_VERSIONS` once both apps on Play carry engine 4.

## Pacing check

`npm run crypt-rush:sim -- --days 40` (40 days × 9 classes × 4 scripted players). At the time of writing, the "brave" player (kites, then closes on the Crypt Lord) fells it in 30-83% of runs depending on class, around 0:44. About 6 cards come per run, the first at about 4-7 s. Squishy classes (mage, rogue, shaman) die before 0:38 in 10-20% of runs. Replay takes about 15 ms and a log is about 1.2 KB.
