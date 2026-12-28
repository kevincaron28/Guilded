# Game test: "New on the auction house" in GoldCandle (GL7)

For a session on Kevin's PC. Prepared 27 December 2026 (Kevin: "Get the test ready"). Preparing it is not a go-ahead: start only
when Kevin has said yes to running it, and only while Kevin isn't playing.

**Code under test:** main `5013d641ea7b0a03fbe004f5ce9e5bee348461dc` (#2030, and #2027 for the old Guilded Market data). The branch
`claude/goldcandle-game-test-kit` is that commit plus this folder. It is never merged.

## Limits

- Buy, bid, post, cancel, craft, mail and trade nothing. In GoldCandle, never press the big gold button, its keyboard key,
  **Skip**, or **Start the daily run**. Searching is all this test does.
- Never type `/gc legacy apply`.
- No version bump, no companion release, no CurseForge upload, no change to the companion's settings.
- Passwords, codes and the WoW sign-in are Kevin's.
- Only the folders `GoldCandle` and `GuildedMarket`, and the file `GoldCandleData\Prices.lua`, change. If a step prints `STOP`, or
  something looks wrong, stop there, run "Put everything back", and report.

## How the list gets real data without a companion release

The companion on the PC doesn't send the new items yet. `kit.mjs data` runs the merged companion code once, in a scratch
folder: it reads a copy of GoldCandle's saved data to know the auction house, downloads the same public price files as the
companion, and writes one file, `GoldCandleData\Prices.lua`. It has no sign-in, sends nothing and leaves the installed companion
alone. If the new items file can't be downloaded, `--demo` marks eight real items as new with made-up first prices, and the file
says so in its first line.

The installed companion writes the same file, so it has to be closed during the test.

## Before starting

Check these on the PC, they come from notes of the last test:

- `<game folder>`: the `_forever_` folder of the WoW install
- `<account folder>`: its name comes with the request to run this test (in `WTF\Account`; keep the quotes, `#` starts a comment in some shells)
- Node 22 or newer, and the Guilded checkout with its `node_modules` (used for earlier builds). Run no `npm install`: if
  `node_modules` is missing, stop and ask Kevin.

## Steps

PowerShell, from the Guilded checkout. Use a backup folder that doesn't exist yet. Set `$kit` and `$pc` again in every new shell.

**1. Get the test code** (a second working folder inside the checkout; the checkout itself stays as it is):

```
git fetch origin claude/goldcandle-game-test-kit
git worktree add --detach .gc-game-test FETCH_HEAD
$kit = ".gc-game-test\scripts\goldcandle-game-test\kit.mjs"
$pc = "--wow","<game folder>","--account","<account folder>","--backup","<new backup folder>"
node $kit check @pc
```

It must say `Code: main 5013d641, checked`. Note what it says of the price file: `none sent (older companion)` is expected.

**2. Close WoW** (Exit Game) **and the Guilded companion** (its icon by the clock, Quit).

**3. Back up, then install:**

```
node $kit backup @pc
node $kit install @pc
```

**4. Start WoW, stop at character select, open AddOns.** GuildedMarket and GoldCandle must not say "Out of date".

**5. Enter with a character that can reach an auction house** (Horde). Look, with the older
companion's price file still in place:

| Type or click | What should be seen |
| --- | --- |
| `/dump (GetBuildInfo())` | The game version. Note it: 1.60.1 or 1.60.2 |
| `/dump C_AddOns.IsAddOnLoaded("GuildedMarket")` | `true`. On 1.60.2 this is the #2027 fix; on 1.60.1 it only shows that nothing broke |
| `/gc legacy` | One line: what the old Guilded Market file holds, or "No pending legacy migration." Either is fine, no error |
| Open the auction house, GoldCandle's **Buy** tab, before any scan | **No** "New on the auction house" line. If there are great deals, the last column's title is **Profit** |
| `/gc debug` | "No errors recorded." |

**6. Bring in the real new items.** Leave WoW open, close the auction house, then:

```
node $kit data @pc
```

Copy its output into the report: for each faction, how many new items the file holds, how many the Buy tab should show, and the
first ten. If it stops because there are no new items, note that and run it again with `--demo` at the end. Then type `/reload` in WoW.

**7. Open the auction house and the Buy tab again**, before any scan:

| Look at | What should be seen |
| --- | --- |
| The new line | "New on the auction house, last 3 days: N. Click here to search them all.", under the great deals. N is the Horde number the kit printed. A little lower is fine if this character scanned the whole house after the prices were made |
| Item names | Real names in their quality colours, icons too. "item 123" may show for a moment and must go away by itself |
| The order and the prices | The first ten match the kit's list: number listed, price now, first price |
| Titles | Great deals line: **Profit**. New items line: **First price**. Without great deals, the column title at the top is **First price** |
| Hover one item | Its tooltip, "First seen ... at ...", sales in the last 24 hours when there are any, "Click to search it now." |
| Scroll the list | No leftover text, no error |

Take a picture of this page.

**8. Click one new item** (a cheap one). GoldCandle goes to Craft > Shopping and searches it. Expect one line at most to buy, "first ..." with
its first price, the column title **First price**, and no estimated gain. "Nothing to do." is fine when it sold out or went up more than 20%.
Press nothing. Go back to **Buy**.

**9. Click the "New on the auction house" line** itself. It searches all of them, one of each. Let it finish, or press **Stop** after a
while. A line saying that the list costs more than the limit is right. Press nothing that buys. Take a picture.

**10. French, quick look** (skip it if WoW asks to allow custom scripts):

```
/run GoldCandleDB.settings.language = "fr"
/reload
```

The Buy tab should say "Nouveautés à l'hôtel des ventes, 3 derniers jours", "1er prix" on each line and "Premier prix" as the title, with nothing cut
off. Item names stay English. Then, always:

```
/run GoldCandleDB.settings.language = nil
/reload
```

**11. `/gc debug`** once more: "No errors recorded." Copy any line it shows.

## Put everything back

1. Exit WoW the normal way, so that it saves.
2. `node $kit restore @pc`. The released GoldCandle 0.8.0 and the companion's own price file are back. Saved data stays as the game wrote
   it: the test adds nothing to it but prices seen in the searches. Only if something in it broke and Kevin hasn't played since: `node $kit restore @pc --saved`.
3. Open the Guilded companion again. It writes its price file by itself.
4. `git worktree remove .gc-game-test`
5. Keep the backup folder until Kevin says that everything is fine.

## Report

- Game version, and whether GuildedMarket loaded.
- N in the game against the kit's number, and how many new items the file held in all (nobody has measured a normal day yet).
- Real data or `--demo`.
- Each row above that didn't match, word for word, with `/gc debug`.
- The two pictures, and that everything was put back.
