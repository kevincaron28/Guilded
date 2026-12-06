# 9.6.0 release acceptance

Status: published 6 December 2026.

| Provider | State |
| --- | --- |
| GitHub | v9.6.0 published (tag bbcd9686); site/releases.json signed with key 78a54941ce4398df and lists the Guilded, Guilded Dungeons and Guilded Duels zips. |
| Installer | server (+ .prev-9.5.14) and R2 mirror, sha256 6c3ed201. |
| CurseForge | uploaded 6 December 2026, in review: Guilded 10084008, Guilded Dungeons 10084009, Guilded Duels 10084010 (its first file). The pointer in site/releases.json follows approval. |
| Microsoft Store | 9.6.0.0 msix built (Desktop\guilded-store-9.6.0, sha256 6a8dc0a2), not submitted: waits on Submission 28. |
| Bot | already live with #1456-#1460; the version bump deploys after merge |

## Seen in game before the release (6 December 2026, owner PC, main build)

- Guild window Guilded tab: on main it sat under WoW Forever's Preferred play tab; with #1463 it docks below it and opens Guilded. Seen working.
- Profession windows: the Guild crafters and Share my recipes buttons show and open.
- To invite window (#1467) with 400 test names held in memory: the wheel moves 3 lines a notch, the scrollbar drag reaches the last name, "test25" finds 10, and the window fits the screen. The owner's action bars covered its lower right corner; #1474 puts it above them, also seen in game.
- Guild window Guilded tab on main (after #1463): docked under Preferred play and opens the Guild overview (403 members).

## Checks owed

- The guild window Guilded tab on a member's client after the update.
- A PC with Guilded Dungeons alone and an unsigned companion: its public score shows in game and its own runs reach the public boards (#1417).
- Leaving the guild (#1469), not tried (it needs a /gquit on a test character): after /gquit the character shows as left, drops from the roster copy and the PC's list, and the guild log has the quit.
- The Daily Dungeon Run on the phone and its weekly report line (#1466, #1470) after the bot deploy.
- The companion update from 9.5.14 to 9.6.0 installs (checked the old way), and 9.6.0 then installs the three addon zips from the signed list.
