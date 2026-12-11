# GoldCandle - development preview

An auction house helper for WoW Forever, made to replace TradeSkillMaster and Auctionator for flipping:
a one-key daily run, a full ledger with the real profit of every item and character, the age of
everything your characters hold (dead stock flagged), and lessons from your own flips that the buy
scan follows. It needs no other addon.

## Coming from Guilded Market

GoldCandle was called Guilded Market up to 0.1.0. The download also holds a small `GuildedMarket`
folder: keep it enabled for one login and a new GoldCandle copies your groups, rules, prices, ledger and
alts by itself; the old file stays as it was, for recovery. When GoldCandle already has data, `/gc legacy`
shows what the old file holds and `/gc legacy apply` copies what is missing (your values win).
`/gmarket` and `/gmk` still work. Set the key binding again (Options > Keybindings >
AddOns > GoldCandle).

## First use

- **Coming from TSM:** keep TradeSkillMaster enabled, open **Groups** and press **Import from TSM** (or
  type `/gc import`). A preview shows what will come over: your groups, the numbers of your Auctioning
  and Shopping operations, your sales, buys, expired and cancelled history, gold logs and what each alt
  holds. Apply it, then TSM can be disabled.
- **Without TSM:** at the first login GoldCandle makes starter groups from everything you bought and sold
  again ("Flips", and "Gear" for gear). **Group my flips** (Groups tab) or `/gc autogroup` does it again.
  Drop any item on a group to add it.
- Open each character's bank once, so the Stock tab knows what sits there.
- At the auction house, press **Scan whole house** once (allowed every 15 minutes) so every item has a
  market value.

## The daily run (Daily tab)

1. At a mailbox, **Open all**: sale gold, expired and cancelled items come back and the ledger records
   them.
2. At the auction house, the Daily tab opens. Press the gold button or your GoldCandle key, again and
   again: GoldCandle runs **Cancel**, then **Post**, then **Buy**. Each step scans by itself; a step with
   nothing left to click moves on. Click a row to do it next, **Skip** passes it, **Next step** and
   **Stop the run** are there when you want them.
3. The run ends with a summary in chat (time, cancelled, posted and its value, bought, spent, expected
   profit), kept in the last 60 runs.

The Daily page also shows the last run, the last 24 hours, when the mail was collected, what is ready
to post, your auctions up, how old the whole house scan is and your dead stock.

## The scans

The big gold button does one thing per click, as the game requires: post, cancel or buy the next row.

- **Post**: your grouped items in your bags. Price: the cheapest listing of someone else, matched, never
  undercut (the house sells the newest listing first at equal prices). Under your floor it stays in your
  bags. Nobody selling: the usual price. Everyone too high: the highest price. Never below what a
  merchant pays, after the house's cut, plus 20%.
- **Cancel**: your auctions that someone listed cheaper, or newer at your price, when reposting stays at
  or above your floor; and auctions that can be reposted at least the repost gain (1g) higher.
- **Buy**: your grouped items listed at or under their buy price. It follows your lessons: an item
  graded "avoid" is skipped, a slow one is capped to what you sell in a few days (a click on the row
  buys anyway; `/gc lessons` turns this off). Commodities take two clicks: buy, then confirm the final
  price. If the price went above the buy price in between, the row is skipped.
- **Vendor**: anything listed below what a merchant pays for it (uses the whole house scan).

## Ledger

- **Resale**: per item, bought, sold and the real profit: what the sales brought in after the house's
  cut (the cut each sale mail names), minus what those units cost (oldest units are sold first) and the
  deposits of listings that did not sell. Click a column title to sort. Click an item for its page.
- **Item page**: 7 days, 30 days and all time side by side (bought, sold, house cut, cost, profit, per
  unit, margin, sell-through, expired, cancelled, days to sell, listings), where it is now on each
  character, the lots you still hold with their age and cost, its lesson, your own prices and
  switches, and its history.
- **Characters**: what each character brought in, spent and made. Click one, or use the character
  button, to see only that character everywhere in the ledger.
- **Sales** and **Buys**: every row, newest first, with a search box. **Gold**: all characters, day by
  day, and gold + stock at market.
- **Export**: the period as CSV (one line per item on Resale, every row elsewhere) to copy.
- Periods: today, 7 days, 30 days, all.

Sales are read from the sale mails (Open all, or taking the gold by hand). Buys are recorded when the
house confirms them, including merchant buys. Posts are recorded with their deposit when the house
creates the listing, also from the game's own Sell frame.

## Stock

Everything your characters hold (bags, bank, mail, auctions; bound items left out), oldest problems
first: **Dead stock** (older than twice the time it usually takes you to sell it, or two weeks with no
sale), **Slow**, **Under water** (the market after the cut pays less than it cost) and **Fresh**. Filter
by status or by character (your banker in one click). The age comes from your buys (the newest lots
that add up to what you hold) or, for crafted or farmed items, from when GoldCandle first saw them.
Hover for the lesson: past flips, profit per unit, days to sell, sell-through, how many you sell a day,
and advice. A line at login says when you have dead stock (once a day).

## Your control (Settings)

- **Rules**: every number of a rule in one page: click raises, right-click lowers, Shift for bigger
  steps. Drop an item on the page to preview its floor, usual, highest and buy price. **Copy rule as**
  makes a new rule from the one shown; right-click a group in Groups to change its rule.
- **One item**: on its page, **Never post it** and **Never buy it**, and its own prices with
  `/gc price <item> floor 1g`, `max 5g`, `buy 50s`, `off` to clear one, `clear` for all.
- **Switches**: lessons in the buy scan, tooltip lines, the dead stock line at login.

## Safety

- Every buy is checked against the final price the house quotes: a quote above your buy price, or
  older than a few seconds, is not bought. Each scan has a spending limit and a per-item quantity
  limit (**Spend limits** on the Buy and Vendor tabs).
- Gear is compared by its random suffix and bonus ids, so "of the Bear" is never priced from
  "of the Monkey", and a bag item is checked again just before it is posted.
- A scan the house stops answering can be retried; a post or buy whose outcome is unknown stops the
  scan until you look at the auction house.
- Sale mails are checked against the inbox before they are recorded, and a sale's amounts come from
  its invoice (total, house cut, deposit).
- WoW Forever often names no realm: GoldCandle keeps the realm your data was saved under. `/gc realm`
  shows it; `/gc realm <name>` changes it for this character.

## Commands

`/gc` (or `/goldcandle`) opens the window. `stock`, `ledger`, `settings`, `price`, `autogroup`,
`lessons`, `import [profile]`, `legacy`, `realm`, `rule`, `rules`, `group <name>`, `tooltip`, `debug`.

0.4.0 joins 0.3.1 (published on CurseForge on 9 December) with the ledger, stock and daily run work.
It needs real-client checks on WoW Forever: the daily run, posts and their deposits from the
game's own Sell frame, the sale mail's house cut and quantity, the stock ages after a bank visit, and the
new pages. Automated Lua tests do not establish those.
