# GoldCandle 0.6.1 beta

GoldCandle is still in beta: it works today, and more testing and planned features come before it is complete.
This file covers everything since 0.5.2, the last beta on CurseForge.

## New in 0.6.1: craft tab polish

- Clicking a recipe in Profit or Level up now only selects it. Press **Queue 1**, **Queue 5** or **Queue this step** to add it to the queue. A stray click no longer adds crafts (and their materials) by accident.
- Level up opens on the profession you have open, not the first one by name.
- GoldCandle's window moves out of the way when a profession window opens on top of it, and goes back when you close the profession window.
- The shopping list says which queued crafts need each material. **Clear queue** is in Queue and Shopping, and takes two clicks so one click never empties it.
- The old Enchanting window gets the queue pane too.

## From 0.6.0

- **Prices before your first scan:** with the Guilded companion app on your PC, GoldCandle gets the latest auction house prices about every 30 minutes. Your own fresh scans still win. `/gc market` shows what was loaded.
- **Price formulas like TSM:** each rule's prices can be a formula, checked as you type. TSM's syntax works, and nothing is ever posted under the vendor price.
- **Custom prices:** name your own and use them in any formula. Importing from TSM now brings your exact price strings over.
- **Alt list at the mailbox:** click a character to fill the Send Mail page; give each one a role (AH flipper, gear, banker) and GoldCandle gets the right items ready for it. You still press Send.
- **Open all summary:** gold collected, sales and their real profit, expired items, with GoldCandle's own chime.
- **Sniper:** watches new listings of what you buy and chimes when one is under your price. You still click to buy.
- **Shopping lists:** `/gc list <name> add <item> <max price> [amount]`, then search them at the auction house.
- **Bank:** Take to post moves what you sell into your bags, and works with bag addons like Baganator and ElvUI.
- **Steadier posting:** a post the auction house never answers now fails only that row instead of stopping all posting.
- Post and Cancel rows show the item's last 30 days on hover, the daily run ends with a summary, and a login line shows gold waiting in the mail.
- `/candle` and `/goldc` are GoldCandle's own commands, and `/candle post`, `cancel`, `buy`, `run` and `next` work in macros.
- Other addons can read GoldCandle's prices through `GoldCandle_API`.

Nothing in GoldCandle posts, buys or sends mail by itself: every step waits for your click.
