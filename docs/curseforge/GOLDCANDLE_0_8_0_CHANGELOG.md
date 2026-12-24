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

## Also new

- **A lone listing far under the rest** is left out when posting and cancelling, so one cheap listing no longer drags your price down (`/gc lone off` matches it again).
- **Streamer mode**: with the Guilded addon's streamer mode on (`/guilded streamer`), your own gold and profit show `***`. Auction prices stay.

## Ready for the next Guilded companion update

These wait for data from the companion app's next version; until then nothing changes for you.

- **Guild prices**: guildmates' fresh scans fill in items you have not scanned lately. Only item prices and scan times are shared, never a character or your gold. `/gc market guild off` stops it.
- **Sells fast / slowly** in item tooltips, and the last day's sales in the profession window.
