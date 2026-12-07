# GoldCandle - development preview

A lean auction house helper for WoW Forever. It does a few things and no more: post, cancel, buy and
vendor scans, Open all in the mailbox, and a ledger that shows what each flip earned, across every
character. It needs no other addon.

GoldCandle shares its name with the GoldCandle phone app for WoW Forever auction prices.

## Coming from Guilded Market

GoldCandle was called Guilded Market up to 0.1.0. The download also holds a small `GuildedMarket`
folder: keep it enabled for one login and GoldCandle takes over your groups, rules, prices, ledger and
alts by itself. `/gmarket` and `/gmk` still work. Set the key binding again (Options > Keybindings >
AddOns > GoldCandle).

## First use

1. Keep TradeSkillMaster enabled for one login, then type `/gc import` (or Groups > Import from TSM).
   Your groups, the numbers of your Auctioning and Shopping operations, your sales, buys, expired and
   cancelled history, gold logs and what each alt holds are copied. TSM can be disabled afterwards.
   Importing again only adds what is new.
2. Open the auction house: the GoldCandle panel opens beside it. Press **Scan whole house** once
   (allowed every 15 minutes) so every item has a market value.

## The four scans

The big gold button does one thing per click, as the game requires: post, cancel or buy the next row.
**Skip** passes a row.

- **Post**: your grouped items in your bags. Price: the cheapest listing of someone else, matched, never
  undercut (the house sells the newest listing first at equal prices). Under your floor it stays in your
  bags. Nobody selling: the usual price. Everyone too high: the highest price. Never below what a
  merchant pays, after the house's cut, plus 20%.
- **Cancel**: your auctions that someone listed cheaper, or newer at your price, when reposting stays at
  or above your floor; and auctions that can be reposted at least the repost gain (1g) higher.
- **Buy**: your grouped items listed at or under their buy price (by default the larger of 75% of the
  market and 95% of the vendor price). Commodities take two clicks: buy, then confirm the final price.
  If the price went above the buy price in between, the row is skipped.
- **Vendor**: anything listed below what a merchant pays for it (uses the whole house scan).

## Rules

A group uses one rule. Two come built in and imported TSM operations add theirs:

| Rule | Duration | Up to | Floor | Usual | Highest |
|------|----------|-------|-------|-------|---------|
| Flip | 8 h | 20 | 85% of market, cost +15%, vendor floor | 115% of market | 300% of market |
| Gear | 24 h | 2 listings | 85% of market, cost +25%, vendor floor | 120% of market | 300% of market |

"Market" is a 14 day average of the cheap end of each scan, "cost" what the units you hold cost you
(your newest buys). Change a number with `/gc rule Flip cap 30`, `/gc rule Flip floorMarket 90`,
`/gc rule Gear duration 24`, `/gc rule Flip repostGain 50s`; `/gc rules` lists them.

## Ledger

- **Resale**: per item, what you bought and sold, at what average, and the profit after the house's cut.
- **Sales** and **Buys**: every row, newest first, with a search box.
- **Gold**: all characters together, day by day, and each character's gold.
- Periods: today, 7 days, 30 days, all.

Sales are read from the sale mails (Open all, or taking the gold by hand). Buys are recorded when the
house confirms them, including merchant buys.

## Commands

`/gc` (or `/goldcandle`) opens the window. `import [profile]`, `rule`, `rules`, `group <name>`, `tooltip`,
`debug`.

Preview 0.2.0 needs real-client checks on WoW Forever: searching, posting, cancelling and buying through
the modern auction house functions, the whole house scan, sale mails, and the window beside the auction
house. Automated Lua tests do not establish those.
