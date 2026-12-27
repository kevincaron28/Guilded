# GoldCandle 0.8.0 beta

GoldCandle is still in beta: it works today, and more testing and planned features come before it is complete.
This file covers what changed since 0.7.0.

## New: craft profit in the game's own profession window

- **Profit or loss for the recipe you select**, under its reagents: one craft's profit (recipes that make several count them all), materials, what it sells for after the 5% cut, the break-even price, the skill-up chance and what a point costs, how many you can make now, the lowest listing and how many your characters hold. It says when the materials alone would bring more. Hover it for the cost of each reagent.
- **Profit in the recipe list**: green for a profit, red for a loss, at the end of each recipe's line.
- Nothing is guessed: a missing price is named, an old one is marked with ~ and its age.
- Two switches in Settings turn the panel or the list figures off.

## New: detail panel and Edit post

- **Detail panel**: click a row in Post, Cancel, Buy, Vendor or a Shopping scan (or on the Daily run) for its rule, buyout, deposit, floor, usual and highest prices, where the market price comes from, your last 30 days of sales and every listing GoldCandle saw, cheapest first. Its X hides it, **Details** brings it back.
- **Edit post**: change a post's price, quantity and duration before it goes up, with quick buttons for the lowest listing, your floor, usual or highest price, or 1c under. It warns when you go under your floor and never goes under what a merchant pays. **Reset to GoldCandle's price** undoes it.

## New: leveling and shopping

- **Backup crafts**: in Craft > Level up, click a step to see its two next cheapest crafts, each with what the whole route would cost more. Click one to use it for that step; right-click the step goes back to the cheapest.
- **Where recipes come from**: the first line of Level up picks a merchant, the auction house, or whichever is cheaper. A recipe from the auction house goes on the shopping list with its step.
- **Paste a shopping list** (`/gc paste`, or Craft > Shopping > **Paste a list**). It shows what the list would buy before you keep it, and takes off what your characters already hold and recipes you know. The GoldCandle app's next version makes these lists.
- **Shopping scans buy the exact amount**: what you buy counts at once, before you open the mailbox, so a second scan buys only what is still missing.
- **Over your spend limits**: the Shopping tab says so before the first click, with what the list costs.
- **Recipes follow Blizzard's December changes**: 217 recipes changed on December 8 and 11, nearly all to need less, and GoldCandle now counts the new amounts.

## Also new

- **Open all asks before it takes gold from someone you don't know**, once per sender. Your own characters, guildmates, friends, people you mailed or traded with and auction house mail are never asked about. A switch in Settings turns it off.
- **A lone listing far under the rest** is left out when posting and cancelling, so one cheap listing no longer drags your price down (`/gc lone off` matches it again).
- **Streamer mode**: with the Guilded addon's streamer mode on (`/guilded streamer`), your own gold and profit show `***`. Auction prices stay.

## Fixes

- **Mail**: picking a second character in the mailbox list no longer puts their name over items attached for the first. **Open all** takes the gold of every mail even with full bags, and goes on past a mail that cannot be taken. Expired mail is no longer announced.
- **Shopping lists** buy gear and recipes only up to the quantity you asked for, cheapest first. If a listing is gone when you click, the next cheapest takes its place.
- **Sniper** shows a skipped listing once instead of over and over, and stays out of the daily run.
- **Start the daily run** always starts it, and **Stop the run** always stops it.
- **Amounts with a thousands comma**, such as `10,000g`, are read as thousands.
- **Flip grades** count only units whose cost is known, so farmed items no longer hide a loss.
- **Your own cheaper listing** no longer shows as an undercut.
- **The craft queue** no longer covers the profession window's tabs.
- **Your characters are recognised again on WoW Forever**: GoldCandle took a character's last name for its realm, so each one looked like it was on a realm of its own. Mail from your alts says so, Send to lists all of them, and their stock and prices count together. Characters saved twice are joined at your next login; sales, gold history and prices are kept.
- **Mail from a guildmate** says "From a guildmate".
- **GoldCandle's Open all button** stands beside the mailbox tabs and no longer covers Prev.
- **Edit post**: right-clicking a post also makes it the one the big button posts, and a price you were still typing is forgotten when you click another row.
- **Hover text** follows the line under the mouse while a list scrolls.
- **Your other characters show their professions again** in Ledger > Alts and Send to, instead of "no profession".
- **Recipes your characters know are kept** when a character saved twice is joined, and when a profession window opens before its recipes have loaded.

## Ready for the next Guilded companion update

These wait for data from the companion app's next version; until then nothing changes for you.

- **Guild prices**: guildmates' fresh scans fill in items you have not scanned lately. Only item prices and scan times are shared, never a character or your gold. `/gc market guild off` stops it.
- **Sells fast / slowly** in item tooltips, and the last day's sales in the profession window.
