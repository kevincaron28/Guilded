# GoldCandle - beta

An auction house helper for WoW Forever, made to replace TradeSkillMaster and Auctionator for flipping:
a one-key daily run, a full ledger with the real profit of every item and character, the age of
everything your characters hold (dead stock flagged), and lessons from your own flips that the buy
scan follows. It needs no other addon.

## Beta

GoldCandle is in beta. It works, but it still needs more testing in the real WoW Forever client, and more
features are planned before it is complete:

- price charts in game, under tooltips and on the item page (in testing for the next version);
- the price history and region values of the GoldCandle app brought into the game, by a small desktop helper;

Report anything that looks wrong (a price, a post, a ledger line) in the [project Discord](https://discord.gg/YjzFwtP64V).

## Coming from Guilded Market

GoldCandle was called Guilded Market up to 0.1.0. The download also holds a small `GuildedMarket`
folder: keep it enabled for one login and a new GoldCandle copies your groups, rules, prices, ledger and
alts by itself; the old file stays as it was, for recovery. When GoldCandle already has data, `/gc legacy`
shows what the old file holds and `/gc legacy apply` copies what is missing (your values win).
`/gmarket` and `/gmk` still work. Set the key binding again (Options > Keybindings >
AddOns > GoldCandle).

## First use

Nothing to set up. At the first login:

- **With TradeSkillMaster enabled:** GoldCandle brings over by itself your groups, the numbers of your
  Auctioning and Shopping operations, your sales, buys, expired and cancelled history, gold logs and what
  each alt holds. Then TSM can be disabled. `/gc import` (or **Import from TSM** in Groups) previews an
  import again later; it only adds what is new.
- **Without TSM:** GoldCandle groups everything you bought and sold again ("Flips", and "Gear" for gear),
  then adds its starter list: 703 items in 8 "Forever Flipping" groups (mats, crates and trade goods,
  gear and recipes...) tuned for WoW Forever's auction house. Items you already grouped stay where they
  are. Drop any item on a group to add it; **Group my flips** (Groups tab) or `/gc autogroup` groups new
  flips again.

The default rules use the formulas below, so the scans are right without touching a number.

| | Mats and trade goods (Flip) | Gear and recipes (Gear) |
| --- | --- | --- |
| Post floor | max(115% of cost / 0.95, 85% of safe market, vendor floor) | same, with the Gear numbers |
| Usual price | max(135% of cost / 0.95, 115% of market, 125% of vendor floor) | same |
| Highest price | 300% of market; above it, post at the highest | same |
| Duration, cap | 8 h, 20 up at once | 24 h, 2 up at once |
| Cancel and repost | when reposting gains at least max(5s, 5% of safe market) | same |
| Buy under | max(95% of vendor price, 75% of safe market) | 60% of safe market |
| Buy only if (with TSM's region data) | sale rate 0.3 or more and 25 or more sold a day | sale rate 0.2 or more and 1 or more sold a day |

Safe market is the lowest of the house's market value and its 14-day value, and, with TSM loaded,
TSM's region market and region sale average. Vendor
floor is what a merchant pays / 0.95 + 8%. Rules saved by an older GoldCandle with the old defaults
(repost gain 1g, gear bought under 75%) move to these; numbers you changed stay.

- Open each character's bank once, so the Stock tab knows what sits there.
- At the auction house, press **Scan whole house** once (allowed every 15 minutes) so every item has a
  market value.

## Rules, groups and price formulas (like TSM)

A **group** holds items; each group uses a **rule** (TSM calls it an operation): duration, how many to keep up,
and four prices (floor, usual, highest, buy under). Every rule starts as percentages you raise or lower by click
(Settings). For full control, any of the four prices can be a **formula** instead, in TSM's own syntax:

    /gc formula Flip floor max(115% cost / 0.95, 85% safemarket, vendorfloor)
    /gc formula Gear buy min(60% safemarket, 90% disenchant)
    /gc formula Flip usual clear        (back to the percentages)

Or click a line under **Price formulas** in Settings: the window checks the formula and shows what it gives the
item you dropped there. **Custom prices** are your own names for a formula (`/gc customprice myfloor 90% market`),
usable in any rule. Prices: `market`, `historical`, `safemarket`, `lowest`, `vendorsell`, `vendorbuy`,
`vendorfloor`, `cost`, `disenchant`, `craftcost`, `app`, `appmin`, `appavg`, and in usual and highest formulas
`floor` and `usual`; with TSM loaded, any TSM source (`dbregionsaleavg`...). Functions: `min`, `max`, `avg`, `first`,
`round`, `roundup`, `rounddown`, `check`, `ifgt`, `ifgte`, `iflt`, `iflte`, `ifeq`. Safety stays on whatever you
type: nothing is posted under the vendor floor, and an item a formula cannot price uses the percentages.

Import from TSM brings your operations' price strings over as formulas and your custom price sources as custom
prices, so an imported setup prices exactly as TSM did.

## The daily run (Daily tab)

1. At a mailbox, **Open all**: sale gold, expired and cancelled items come back and the ledger records
   them.
2. At the auction house, the Daily tab opens. Press the gold button or your GoldCandle key, again and
   again: GoldCandle runs **Cancel**, then **Post**, then **Buy**. Each step scans by itself; a step with
   nothing left to click moves on. Click a row to do it next, **Skip** passes it, **Next step** and
   **Stop the run** are there when you want them.
3. The run ends with a summary card and a line in chat (time, cancelled, posted and its value, bought,
   spent, expected profit), kept in the last 60 runs.

At the bank, **Take to post** (or `/gc restock`) moves into your bags what your groups post, up to each
rule's post limit minus what is already in your bags or up. At login a line says how much gold and how
many items wait in your characters' mail. For macros, `/candle post`, `/candle cancel`, `/candle buy`,
`/candle run` and `/candle next` do the next click (`/candle` and `/goldc` are GoldCandle's own names:
if GoldCandle is off they do nothing, where `/gc` would talk in guild chat).

The Daily page also shows the last run, the last 24 hours, when the mail was collected, what is ready
to post, your auctions up, how old the whole house scan is and your dead stock.

## The scans

The big gold button does one thing per click, as the game requires: post, cancel or buy the next row.

- **Post**: your grouped items in your bags. Price: the cheapest listing of someone else, matched, never
  undercut (the house sells the newest listing first at equal prices). Under your floor it stays in your
  bags, unless only a few commodity units are under it (up to half your post limit): those sell first, so
  GoldCandle matches the next price at or above your floor. Nobody selling: the usual price. Everyone too high: the highest price. Never below what a
  merchant pays, after the house's cut, plus 8%. A lone listing far under the rest is left out, as Blackthornes
  Tradeskills does: one listing (at most a tenth of the units others list) under half the next price, with at least
  two more units above it. It sells first anyway, so GoldCandle matches the next price ("One listing far under the
  rest left out"), and Cancel does not cancel your auction for it. `/gc lone off` matches it again.
- **Cancel**: your auctions that someone listed cheaper, or newer at your price, when reposting stays at
  or above your floor; and auctions that can be reposted at least the repost threshold higher (max(5s, 5% of safe market)).
- **Buy**: your grouped items listed at or under their buy price. It follows your lessons: an item
  graded "avoid" is skipped, a slow one is capped to what you sell in a few days (a click on the row
  buys anyway; `/gc lessons` turns this off). Commodities take two clicks: buy, then confirm the final
  price. If the price went above the buy price in between, the row is skipped.
- **Vendor**: anything listed below what a merchant pays for it (uses the whole house scan).
- **Sniper** (top row of the Buy tab, or `/gc snipe`): while the house is open, asks for the lowest price
  of every item your groups and shopping lists buy, 100 items per question, round and round. When one is
  listed under its buy price it chimes and opens a shopping scan of it; you still click to buy.
- **Shopping lists**: `/gc list mats add Linen Cloth 5s 200` (item, the most per unit as an amount or a
  formula such as `80% market`, how many); `/gc list mats` searches the list; `/gc list` shows them all;
  `/gc list mats remove Linen Cloth`. The sniper watches them too.

Post and Cancel rows show the item's last 30 days when you hover them: posted, sold, average price,
sell-through and expired.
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

## Mail

- **Mailboxes**: every character's mail, saved when that character opens a mailbox: sales, expired and
  cancelled items, cash on delivery, mail from your alts, the gold and items in each, and when it runs out.
  A line at login warns when mail with items or gold runs out within 3 days (it goes back to its sender,
  or is lost for auction house mail).
- **Sent**: every mail you send. Items mailed to one of your own characters count in its stock at once.
- **Alt list** beside the mailbox: every other character with its role and professions. Click one: the
  Send page gets its name and what is ready for it. Right-click gives a role: the **AH flipper** gets your
  grouped trade goods, the **asset manager** gear and recipes, the **banker** the rest; a profession alt
  gets the reagents of queued crafts only it knows. `/gc role <name> flipper|assets|banker|none`.
- **Gold from someone you don't know**: Open all collects the rest first, then asks before it takes that
  gold (Blizzard can put a hold on an account that receives gold it thinks was bought). Your characters,
  guildmates, your character's friends list and people you mailed or traded with are never asked about. Nothing is blocked: you can
  open any mail yourself, and a switch in Settings turns the question off.
- **Summary card** after Open all: gold, sales and their profit, items, expired items and mails left, with
  GoldCandle's own chime.
- **Banker**: click a row to pick where grouped items go (one banker for everything, or a character per
  group, or "keep here"). At a mailbox, **Fill mail** on the Send page attaches them and fills the name;
  you check and press Send. `/gc banker <name>`, `/gc mailto <group> <name|keep|off>`.

## Auctions

Every character's auctions, saved each time it opens the auction house: undercut ones first (someone
listed it cheaper since), ended ones, sold ones whose gold waits in the mail, with the time left. Click
an undercut one at the auction house to go to Cancel.

## Prices from the Guilded companion

With the Guilded companion app open on the PC, GoldCandle has prices before your first scan:

- **The GoldCandle app's prices**: the companion downloads your auction house's latest prices (lowest, market,
  listed, 7-day average) about every 30 minutes into the `GoldCandleData` addon, read at login or `/reload`.
  `/gc market` shows the house, faction, item count and age; `/gc market pvp|normal|rp|rppvp [us|eu|kr|tw]` picks
  your house when the companion guessed it; `/gc market off|on`.
- **New on the auction house**: under the great deals of the Buy tab, items seen for sale on your auction house for the
  first time in the last 3 days, with today's lowest price, the first price and how far it moved. What sells for the
  most gold comes first, 50 at most. Click one to search it, or the first line for all of them: one of each, up to 20%
  over the price shown, and every buy still needs your click. The line says when there are more than 50. The
  list needs Guilded companion 10.4.0 or newer; without it, or when the prices are more than a day old, it does not show.
- **Guild prices** (when the companion is signed in with Discord and you are a member of a Guilded server): the
  companion shares your own fresh scans (per item only the market value, the lowest listing, how many were listed
  and when you scanned, for your house and faction; never a character, realm or gold) and brings back the freshest
  price per item from your guildmates' scans, kept for 14 days. Your scans are shared only when the house is known
  (`/gc market` or the realm names), so a guessed house never mixes two houses' prices. `/gc market guild off|on`
  stops or restarts both ways; `/gc market off` stops them too. Other addons see them as the source "Guildmates".
- **Which price is used**: your own fresh scan (up to 14 days old); then whichever is newer of a guildmate's scan
  and the GoldCandle app's price (the app's on a tie); then your own older scan, Auctionator, then TSM.
- **Sells fast / slowly** in item tooltips, from the GoldCandle app's units sold in the last 24 hours against the
  units listed now: fast when at least 5 sold and a day's sales clear what is listed; slowly when at least 3 are
  listed and that is a week or more of sales at that pace (or nothing sold). Items the app counted no sales for
  get no mark. `GoldCandle_API.GetSaleSpeed(item)` gives "fast", "slow" or nil, with the sold and listed counts.

## Streamer mode

GoldCandle follows the Guilded addon's streamer mode (`/guilded streamer`, or Settings > General > Streaming in
Guilded). While it hides gold amounts, your own gold shows `***`: the totals in the window's title and the minimap
tooltip, the gold goal, Ledger (in, spent, profit, house cut, per character, Alts, Gold), the Daily page's last 24
hours, the mail and daily run cards. Auction prices, craft and deal estimates stay, because they are the house's,
not yours. `/guilded streamer hide gold off` shows gold again in both addons. Without the Guilded addon nothing changes.

## Prices, gold and the window

- The item page draws two weeks of the lowest price seen each day, the week's trend (also in tooltips)
  and the hour of the day it is usually cheapest. Only grouped, held or charted items keep a history.
- Hold Alt over any item for its price chart under the tooltip: the lowest price of each of the last
  7 days and a typical day by hour, the cheapest hour in green. `/gc chart alt|shift|ctrl|off` changes the key.
- `/gc goal 10000g` sets a gold goal for all your characters: a bar under the title and a line on Daily.
- A sound when an auction sells (Mail tab: coins, bell or off; `/gc sound`).
- A minimap button (click: open, right-click: mail, drag: move; `/gc minimap` hides it) whose tooltip
  sums up gold, the last 24 hours, auctions and mail.
- Drag the window's bottom right corner to make it taller: more rows show.

## Crafting (Craft tab)

Open each profession window once on each character: GoldCandle then knows its recipes and rank. All
2,512 WoW Forever recipes ship with the addon (from the game's own tables); what the window lists wins.

- **Profit**: every recipe your characters know that makes an item: what it costs (each reagent bought,
  from a merchant or crafted, whichever is cheaper), what it is worth (the house after its cut, a
  merchant or disenchanting, whichever pays best), the profit and how many sell a day. Click a recipe to
  pick it, then **Queue 1** or **Queue 5** (a click alone never queues). **Queue all profitable** queues three days of your sales (at least one) less what you hold.
- **Queue**: crafts across characters, with the crafts their reagents need when crafting them is cheaper.
  Click a craft for one less, right-click to take it off; **Clear queue** (click twice) empties it.
  Beside the profession window, a pane has a Craft button for each queued recipe there, and GoldCandle's
  window moves beside them when it would cover them (back to its spot when the profession window closes).
- **In the game's own profession window**: under the reagents of the recipe you select, a panel shows the
  profit or loss of one craft (all it makes), its materials, what it sells for after the 5% cut, the
  break-even price, the skill-up chance and what a point costs, how many you can make now and what they
  bring, sales of the last day, the lowest listing and how many your characters hold; when the materials
  alone would bring more, it says so. The last line gives where the prices come from and how old the oldest
  is. Hover it for the cost of each reagent. In the recipe list, each recipe shows its profit (green) or
  loss (red). A missing price is named instead of guessed, and an old one gets a ~. Same prices as
  **Profit**. Two switches in Settings turn the panel and the list figures off.
- **Shopping**: what the queue still needs after the bags, bank and mail of all your characters (and
  which character to mail it from, and which queued crafts need it). **Buy at the house** runs a shopping scan under 110% of market.
  Your shopping lists come below it: click one to search it at the house, right-click twice to delete it.
  **Paste a list** (or `/gc paste`) takes the line the GoldCandle app copies, less what your characters
  already hold, and stops at the number wanted however often you run it.
- **Level up**: opens on the profession whose window is open (the button switches). The cheapest route from your rank to your profession's maximum. At each point it picks
  the recipe with the lowest expected cost for that point (materials less what a merchant pays for the
  result, by the skill-up chance), and it can buy a recipe where that pays: from a trainer, a merchant or
  the auction house, its price counted once. Trainers and recipe merchants are remembered when one of your
  characters opens them (who, where, price, limited stock); recipe items on the house come from your
  scans and are matched to their recipe by name; the skill a recipe needs comes from the trainer or the
  recipe item's tooltip (else it is estimated 15 points under yellow). Click a step to pick it, then **Queue this step**, or **Queue the whole route**.
  A picked step opens its two next cheapest crafts, with what the whole route costs more: click one to use it
  there, right-click the step to go back. The first line chooses where recipes are bought: a merchant, the
  auction house, or whichever is cheaper. Recipes from the auction house join the shopping list when queued.
- **Disenchant**: gear in your bags worth more disenchanted than sold, a **Disenchant next** button that
  breaks the next one, and gear on the house listed under its disenchant value (results follow the
  classic disenchant table, valued at today's market).
- **Favor** (`/gc favor`): Merchant's Favor and your merchant faction (Azeroth Commerce Authority or
  Durotar Supply and Logistics). It shows your Favor and standing, the fastest way to the rank you pick
  with **Goal** (the three one-time camp quests, then Craftsman's Writs, then Forged Delivery Receipts
  for the rest, with their Favor and gold), the crates in your bags and what filling each costs, all 30
  Waylaid Crates ranked by gold per Favor (the crate's price plus its cheapest bundle; hover one for every
  bundle and which ones your characters hold), and what each reward still needs. Favor per crate:
  Apprentice 5 / 10, Journeyman 10 / 20, Expert 15 / 30 (raw / crafted); Artisan 20 / 40 is shown with a ~
  until it is confirmed in game. Filled crates give Favor, not reputation.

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
  limit (**Spend limits** on the Buy and Vendor tabs). A shopping list over those limits says so, with what it
  costs, above its first row. Purchases count as held at once, so a second scan never buys them twice.
- Gear is compared by its random suffix and bonus ids, so "of the Bear" is never priced from
  "of the Monkey", and a bag item is checked again just before it is posted.
- A scan the house stops answering can be retried; a post or buy whose outcome is unknown stops the
  scan until you look at the auction house.
- Sale mails are checked against the inbox before they are recorded, and a sale's amounts come from
  its invoice (total, house cut, deposit).
- WoW Forever often names no realm: GoldCandle keeps the realm your data was saved under. `/gc realm`
  shows it; `/gc realm <name>` changes it for this character.

## Commands

`/gc` (or `/goldcandle`) opens the window. `craft`, `queue`, `favor`, `mail`, `auctions`, `banker`, `mailto`, `goal`, `chart`, `minimap`, `sound`, `stock`, `ledger`, `settings`, `price`, `autogroup`,
`lessons`, `import [profile]`, `legacy`, `realm`, `market`, `lone`, `rule`, `rules`, `group <name>`, `tooltip`, `debug`, `formula`, `customprice`,
`role`, `list`, `snipe`, `restock`, `post`, `cancel`, `buy`, `run`, `next`. `/candle` and `/goldc` are the same command.

0.4.0 joins 0.3.1 (published on CurseForge on 9 December) with the ledger, stock and daily run work.
It needs real-client checks on WoW Forever: the daily run, posts and their deposits from the
game's own Sell frame, the sale mail's house cut and quantity, the stock ages after a bank visit, and the
new pages. Automated Lua tests do not establish those.
