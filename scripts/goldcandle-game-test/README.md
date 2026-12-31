# Game check: GoldCandle 0.9.0 beta, together with Guilded 10.4.0

For a session on Kevin's PC. Prepared 31 December 2026. Preparing it is not a go-ahead: start only when Kevin has said yes to running
it, and never while Kevin is playing.

> **Wait for the next kit before a new run.** The code in this one (pull request commit ef79302b) did not pass on 31 December: the click on a
> name works and the game keeps running, but closing or reopening the mailbox after it shows "GoldCandle has been blocked from an action only
> available to the Blizzard UI". The kit is made again from the final commit once that is fixed. The list below is already the new one.
>
> **Don't use the earlier 0.9.0 kit** (made from commit a98634d2, kit commit 80669cb8). A click on a character in its mailbox list can
> crash the game, as in the public 0.8.0. The right kit says `Code: GoldCandle 0.9.0 beta with the mail click fix, checked`. If it says
> only `GoldCandle 0.9.0 beta, checked`, stop and fetch this one.
>
> If the earlier kit is already installed: keep its backup folder and use that same folder here. Skip `backup`, because a new one would
> save the faulty build as the "before". Run `install` again with this kit.
>
> Kit commit 043fadde has the same addon code as this one: only the text of GoldCandle's changelog differs. If it is already installed,
> there is nothing to install again.

**What it checks:** that clicking a character at the mailbox no longer crashes the game, the "New on the auction house" list in the Buy tab, the old Guilded Market data fix, and nothing else that is new
since 0.8.0. The branch `claude/goldcandle-game-test-kit-090` is the 0.9.0 pull request plus this folder. It is never merged.

## Can it run with the Guilded 10.4.0 check?

Yes, in one WoW restart. The two install different folders, and each has its own undo, in any order. It is even the better way:
the 10.4.0 companion brings the list's real data by itself. Four things to keep to:

1. **Back up GoldCandle first**, before the new companion is installed or opened. It writes into the same price file.
2. **Never copy or delete with `Guilded*`.** GoldCandle's folder `GuildedMarket` starts with the same word.
3. **Close WoW for the install.** Character select is not enough: WoW reads the version lines when it starts, and this changes two.
4. **The companion has to be built from main 5013d641 (28 December) or later.** Older test companions don't send the new items.

## Limits

- Buy, bid, post, cancel, craft, mail and trade nothing with GoldCandle. Never press its big gold button, its keyboard key, **Skip**, or
  **Start the daily run**. Searching is all this check does.
- Never type `/gc legacy apply`.
- No merge, no companion release, no CurseForge upload.
- Passwords, codes and the WoW sign-in are Kevin's.
- At the mailbox, never press **Send**, **Open all** or an attachment in the inbox.
- If a step prints `STOP`, or something looks wrong, stop GoldCandle's part there, undo it and report. The Guilded check can go on.

## What to install

| What | From | Goes to |
| --- | --- | --- |
| `GoldCandle` 0.9.0 and `GuildedMarket` 0.9.0 | this branch, with `kit.mjs install` | the two folders of the same name in `Interface\AddOns` |
| Guilded, Guilded Dungeons, Guilded Duels and the companion 10.4.0 | the 10.4.0 check's own steps | its own folders |

Nothing else. `GoldCandleData` stays: the companion writes it.

## Before starting

- `<game folder>`: the `_forever_` folder of the WoW install
- `<account folder>`: its name comes with the request to run this check (in `WTF\Account`; keep the quotes, `#` starts a comment in some shells)
- Node 22 or newer, and the Guilded checkout.

PowerShell, from the Guilded checkout. Set `$kit` and `$pc` again in every new shell. The backup folder must not exist yet.
If `.gc-game-test` is already there from an earlier kit (28 December, or this morning's), run `git worktree remove .gc-game-test` first.

```
git fetch origin claude/goldcandle-game-test-kit-090
git worktree add --detach .gc-game-test FETCH_HEAD
$kit = ".gc-game-test\scripts\goldcandle-game-test\kit.mjs"
$pc = "--wow","<game folder>","--account","<account folder>","--backup","<new backup folder>"
node $kit check @pc
```

It must say `Code: GoldCandle 0.9.0 beta with the mail click fix, checked`.

## Install, in this order

1. Close WoW (Exit Game) and quit the companion (its icon by the clock, Quit).
2. `node $kit backup @pc`
3. `node $kit install @pc`
4. Install Guilded 10.4.0 and its companion, as the 10.4.0 check says.
5. Open the new companion. Wait for "GoldCandle prices filled in" in its activity log, then run `node $kit check @pc` again and keep its
   output: for each faction, how many new items came, the number the Buy tab should show, and the first ten.
   If it says `none sent`, the companion is too old: see "Without the new companion" below.
6. Start WoW.

## What to check

At character select, AddOns:

- Pick **the character that is used** in the list at the top of that window. Each character has its own ticks.
- **GoldCandle**, **GoldCandle Data** and **GuildedMarket** are all ticked for it. Without GoldCandle Data the new items list never shows. On
  31 December it was off for one character.
- GoldCandle and GuildedMarket read 0.9.0, and neither says "Out of date".

Note any tick that had to be changed, and put it back at the end unless Kevin wants it on. Then enter with a character that
can reach an auction house.

### First: the mailbox

Any character will do, as long as GoldCandle knows at least two others. Send nothing. If the game closes or freezes at any step, stop
everything here: note the step, put what the newest file in the game folder's `Errors` folder says into the report, and undo.
Nothing goes out then.

Type this once after every login and every `/reload`. It prints the name of the blocked function in chat, which the popup doesn't say:

```
/run local f=CreateFrame("Frame")for _,e in ipairs({"ADDON_ACTION_FORBIDDEN","ADDON_ACTION_BLOCKED"})do f:RegisterEvent(e)end f:SetScript("OnEvent",function(_,e,a,n)print(e,a,n)end)
```

"Close and reopen" means: close the mail window, open the mailbox again, close it once more. No "has been blocked" popup at any of the three, and
nothing printed by the line above. If one shows, press **Ignore**, never **Disable**, and copy the printed line word for word.
Do `/reload` where the table says so: a block caused by an earlier step stays until then.

| # | Do | What should be seen |
| --- | --- | --- |
| M1 | Open a mailbox | The game's mail window, with GoldCandle's **Send to** list beside it. The list holds Kevin's own characters only, never guildmates |
| M2 | Close and reopen, before any click on GoldCandle | No popup. This is the "before" |
| M3 | On the inbox page, click a character in **Send to** that has nothing "ready" | The name is in the To box from its first letter, and the game keeps running |
| M4 | Close and reopen | No popup |
| M5 | `/reload`. Open the mailbox, press the game's own **Send Mail** tab by hand, click the same character, then close and reopen | No popup |
| M6 | `/reload`. The same as M5 with a character that has something "ready", so that items get attached | Items attached, nothing sent. No popup when closing and reopening. The items are back in the bags |
| M7 | Click a second character while items are attached | A chat line says to send them or take them off first |
| M8 | Clear the To box and type a guildmate's name by hand, letter by letter | The letters appear as typed, the game suggests names, and it keeps running. This is the only way to a guildmate |
| M9 | Click the longest name of the list | The whole name shows in the To box, last letter included, and nothing touches the Postage label |
| M10 | Look at **Fill mail** on the Send Mail page, without and with items attached | It covers no attachment slot, no money box and none of the game's buttons |
| M11 | `/reload`. **Fill mail**, when a group has a character to go to (skip otherwise), then close and reopen | Filled like M6, no popup |
| M12 | `/gc debug` | "No errors recorded." |

Take one picture of M9 and one of M10 with items attached. Then close the mailbox.

### Then: the new items list

| # | Type or click | What should be seen |
| --- | --- | --- |
| 1 | `/dump (GetBuildInfo())` | The game version. Note it: 1.60.1 or 1.60.2 |
| 2 | `/dump C_AddOns.IsAddOnLoaded("GuildedMarket")` | `true`. On 1.60.2 this is the fix; on 1.60.1 it shows that nothing broke |
| 3 | `/gc legacy` | One line: what the old file holds, or "No pending legacy migration." No error |
| 4 | Auction house, GoldCandle, **Buy** tab, before any scan. No line at all? Check GoldCandle Data's tick first | "New on the auction house, last 3 days: N. Click here to search them all.", under the great deals if there are any. N is the kit's number for this character's faction, like "12" or "50 / 137". A little lower is fine after a whole house scan |
| 5 | Item names | Real names in their colours. "item 123" may show for a moment and must go away by itself |
| 6 | Titles | Great deals line: **Profit**. New items line: **First price**. Without great deals, the title at the top is **First price** |
| 7 | The first ten rows | They match the kit's list: number listed, price now, first price (rounded to silver from 1g, to gold from 100g). Nothing cut off |
| 8 | Hover the new line, then one item | The line: how old the prices are, and "50 of 137 shown." when there are more. The item: when it was first seen and its exact first price |
| 9 | Click one cheap new item | Craft > Shopping searches it: one line at most, titled **First price**, no estimated gain. "Nothing to do." is fine when it sold out or went up more than 20%. Press nothing, go back to **Buy** |
| 10 | Click the "New on the auction house" line | It searches one of each. Let it finish or press **Stop**. A line saying that the list costs more than the limit is right. Press nothing that buys |
| 11 | `/run GoldCandleDB.settings.language = "fr"`, then `/reload` (skip if WoW asks to allow scripts) | "Nouveautés à l'hôtel des ventes, 3 derniers jours", "1er prix" on the rows, "Premier prix" as the title, nothing cut off. Item names stay English. **Then always** `/run GoldCandleDB.settings.language = nil` and `/reload` |
| 12 | `/gc debug` | "No errors recorded." Copy any line it shows |

Take two more real pictures: the Buy tab (4) and the search (9).

## Undo

GoldCandle alone, with WoW closed and the companion quit:

```
node $kit restore @pc
git worktree remove .gc-game-test
```

That puts back the released 0.8.0 and the price file as it was; then open the companion again. Saved data stays as the game wrote it. `restore @pc --saved`
puts the saved copies back too: only when something in them broke and Kevin hasn't played since. Guilded 10.4.0 is undone by its own steps
and doesn't mind either way.

If everything passed, 0.9.0 can stay installed instead, if Kevin wants: it is the same code as the pull request. Keep the backup folder until
the beta is out.

## Without the new companion

Only if step 5 said `none sent`. Do it after the Guilded check, because the companion has to be closed for it:

1. Quit the companion. WoW can stay open.
2. `node $kit data @pc`. It runs the companion code of this branch once in a scratch folder, downloads the same public price files, and writes only
   `GoldCandleData\Prices.lua`. No sign-in, nothing sent. It needs the checkout's `node_modules`; if they are missing, stop and ask Kevin, install nothing.
3. If it stops because the file came without new items, note that and add `--demo`: real items, made-up first prices, for the look only.
4. `/reload`, then the table from row 4.
5. `node $kit undo-data @pc`, and open the companion again.

## Report

- The mailbox rows M1 to M12 first: did the game keep running at every click, and which rows gave a blocked popup, with the printed line?
- Which addons were ticked for the character, and any tick that was changed.
- Game version, and whether GuildedMarket loaded.
- N in the game against the kit's number, and how many new items came in all (nobody has measured a normal day yet).
- Whether the data came from the 10.4.0 companion, from `data`, or from `--demo`.
- Every row that didn't match, word for word, and `/gc debug`.
- The four pictures, and whether 0.9.0 was left in or undone.
