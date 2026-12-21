# 10.1.1 release acceptance

Status: prepared 20 December 2026 (owner, 20 December 2026: "yes do that" to fixing the alliance bugs and shipping them as 10.1.1 with the Play rebuilds and Recall). Deploying and publishing wait for Kevin's typed OK and a database backup.

| Provider | State |
| --- | --- |
| GitHub | v10.1.1 to publish; site/releases.json to sign. |
| Installer | server (+ .prev-10.1.0) and the R2 mirror. |
| CurseForge | Guilded, Guilded Dungeons, Guilded Duels 10.1.1; GoldCandle 0.6.1 Beta (project 1856816). |
| Microsoft Store | 10.1.1.0 once the earlier submission has passed certification (the companion changed). |
| Google Play | Guilded app 1.2.0 (40) and Trash Pull 0.12.0 (22), only if Play Console has no 1.2.0 / 0.12.0 in review or live already. |
| Bot | back up, deploy main head (four migrations, columns with defaults only: two applied already); each server gets one "Guilded 10.1.1 is live" post. |

## Already checked

- The three alliance test bugs (#1762, #1764, #1765) merged 17 December 12:10 Toronto and were deployed 17:24 UTC that day (dump `~/guilded-recovery/2026-12-17T17-23-42-570Z`).
- 10.0.3 shipped inside 10.1.0 (deployed 17 December 13:5x UTC), so `TRASH_PULL_RECALL_ACCOUNT_FILE` (#1746, key at `/etc/guilded/trash-pull-recall.json`) has been read by the live bot since then.
- Mobile code is unchanged between the 19 December store builds (1ae2e317) and main.

## Automatic (cloud, this PR)

- `npx tsc --noEmit -p .`, `npx eslint .`, `node addon/Guilded/validate-addon.mjs`, `npx vitest run` with placeholder env: results in the PR.

## Before the deploy

- Read the live bot's commit on the server (`git -C /opt/guilded log -1` or the deploy log) to see which of #1769, #1771, #1773, #1775 are live already.
- Read the Play Games Recall lines since 17 December: `journalctl -u guilded --since 2026-12-17 | grep -i recall`. A "refused ... 410 InvalidRecallSessionId" line means the new key did not fix it and the next suspect is the app's session handling (real phone test); no refusal lines and some successful links mean Recall works.

## Checks owed after the deploy

- `/health` ok, botVersion 10.1.1; one "Guilded 10.1.1 is live" post per server, and the older Guilded release posts gone from that channel (pins kept) (#1781).
- guildedwow.com/leaderboards/ opens in under 17 s twice in a row (#1775).
- Companion 10.1.1 on a PC with two WoW accounts that both ran GoldCandle: the log says "GoldCandle: N characters of your other WoW accounts added", `AddOns\GoldCandleData\Accounts.lua` exists, and after /reload Ledger > Alts lists the other account's characters (#1756).
- GoldCandle 0.6.1 in game, with the retests owed from 0.6.0: posting after an unanswered post, Take to post with a bag addon, the mailbox alt list, the sale chime, the login mail line.
- Older owed checks: docs/V10_1_0_RELEASE_ACCEPTANCE.md "Checks owed".

## Ship steps (PC session, after Kevin's OK)

1. Merge the "Release 10.1.1" PR; wait for green CI on main.
2. `redeploy-oracle.bat --yes` from `C:\Users\Kev\Desktop\Quebec Gold Bot` on clean, pulled main (it dumps the database first); check `127.0.0.1:8787/health`.
3. Build the zips and installer at main, then `gh release create v10.1.1 "%USERPROFILE%\Desktop\guilded-release-10.1.1\*" --title "Guilded 10.1.1" --notes-file docs\V10_1_1_RELEASE_NOTES.md --latest`.
4. `node scripts/release/upload-installer.mjs --apply` (server and R2).
5. `node scripts/release/curseforge.mjs --apply`; `npm run goldcandle:zip` then `node scripts/curseforge-upload.mjs --goldcandle` for GoldCandle 0.6.1.
6. Website PR: `site/releases.json` (10.1.1, installer size and sha256, `addonZips` from `SHA256SUMS`), signed with `node scripts/release/sign-feed.mjs --apply`; CurseForge pointer once approved.
7. Play Console: upload the two bundles above (runs 50482836454 and 50482838035) after checking nothing is in review.
8. Microsoft Store 10.1.1.0 once the earlier submission passes certification.

## Ship

Results of the ship steps, 21 Dec 2026.

- GitHub release v10.1.1, CurseForge Guilded file 10487878 and the website feed (#1785) were published by the release session.
- Bot redeployed at 414184de (10.1.1 plus #1784, rosters use the spec written on the application) at 11:54 UTC with `redeploy-oracle.bat --yes`: about 11 s down, slash commands accepted in every server, `127.0.0.1:8787/health` ok with botVersion 10.1.1, one bot process. Database dump: `/home/ubuntu/guilded-recovery/2026-12-21T11-54-05-504Z`.
- GoldCandle 0.6.1 is on CurseForge project 1856816 (file 10487891, 21 Dec 00:40 UTC; an earlier 0.6.1 upload, 10452847, from 19 Dec is also listed). No new upload.
- Google Play: still to do. Guild Sync (top.kcaron.guilded) latest bundle is versionCode 38 and Trash Pull (top.kcaron.trashpull) is 20; nothing is in review. The versionCode 40 bundle is 181 MB, too big for the PC session's browser upload, and there is no Play service account for `eas submit`, so the upload needs Kevin or the cloud session.
- Microsoft Store: submission 32 (14 Dec) passed certification and is live; no submission is pending, so 10.1.1.0 can be submitted next.
