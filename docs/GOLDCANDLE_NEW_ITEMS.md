# GoldCandle: new on the auction house (GL5)

A list in the addon of items seen for sale on your auction house for the first time. Kevin picked design 1 on 27 December 2026
("Build 1, merge the fix"): the Buy tab, under the great deals, last 3 days. Built the same day, addon and companion side, in the
"GoldCandle: new on the auction house" pull request. Not seen in the game yet.

## What works when

- **Addon (`Trends.lua` `ns.newItems`, `Window.lua` Buy tab):** in GoldCandle 0.9.0. By itself it shows nothing: it needs
  the companion's data.
- **Companion (`companion/goldcandle-prices.mjs`):** in Guilded companion 10.4.0, when it is built from main 5013d641 or
  later. An older companion sends only the
  prices: GoldCandle then leaves the list out and everything else works as before. A new companion with an older GoldCandle is
  fine too: the addon ignores the extra table.

## What is already there

The GoldCandle collector (Trading-Wow, `collector/collect.ts` and `store.ts` `newRow`) writes `new/<house>.json` beside
`latest/<house>.json` at every snapshot, for every region, at the same public address:

```
{ "t": 1766880000, "items": { "13491": [490795, 1200000] } }
```

`t` is the snapshot time (seconds). Each item has the hour it was first seen (unix time / 3600) and its market price then
(copper). It lists items first seen in the last 7 days that were also listed in the last 24 hours. One player's own scans
can't replace it: they can't tell a new item from one that was never scanned.

## What the companion passes on

Only two numbers per item were missing in the addon. Today's lowest price, market price, number listed and daily sales are
already in `GoldCandleMarketData`.

1. It downloads `new/<house>.json` after each `latest/<house>.json` (same region prefix and 10 minute cache). A failed or missing
   file never holds up the prices; the last one read since the companion started still stands. It doesn't have to be from
   the same snapshot, because an item's first hour and first price never change.
2. It keeps whole first hours within the 7 days before the file's time, real prices and items that have a price row, 2,000 at most.
3. It writes them in `Prices.lua` in each faction's table: `new = { [itemID] = { firstHour, firstPrice } }`. No new file, same toc.

## What the addon does with it

- Items first seen in the last 3 days and listed now, 50 at most: what sells for the most gold a day first, then the newest. With more
  than 50, the line says "50 / 137".
- Your own newer scan wins: its lowest price, and an item that a whole-house scan didn't find is left out.
- The first price has its own column title. With great deals above, each part's line carries its title: Profit, then First price.
- The percentage compares today's lowest price with the first price. Hover for when it was first seen, its exact first
  price and how many sell; hover the list's own line for the age of the prices.
- A click searches one of each, up to 20% over the price shown. It never shows a gain, because nobody knows yet what a new item is
  worth. Every buy still needs its clicks, and the spend limits hold.
- Nothing shows without the companion's data, with `/gc market off`, or when the prices are more than a day old.

Not measured: how many items the file holds on a usual day (`data.kcaron.top` can't be reached from the build session). Rare gear
may fill it, which is why what sells comes first.

## The three designs (1 was picked)

| Design | Where | Counts as new | For and against |
| --- | --- | --- | --- |
| 1 | In the Buy tab, under Great deals | 3 days | You see it where you buy, one click searches an item. Short: no filters |
| 2 | Its own New tab | 7 days, or 3 with a button | First price and today's price side by side, and a button for only what sells. A twelfth tab in a full row |
| 3 | Three lines on the Daily page | Since yesterday | Seen at every start with no click. Only the top three |

All three use the same companion data, so a second one can be added later without changing it. More than 7 days would need a
change in the collector (`NEW_DAYS`).

## To look at in game

Needs a build of both parts on Kevin's PC, on Kevin's yes and while Kevin isn't playing.

1. With the new companion open, `AddOns\GoldCandleData\Prices.lua` has a `.new = {` table for each faction.
2. After `/reload`, at the auction house: the Buy tab before any scan shows the list, with names (not "item 123") within a few seconds.
3. Click one item: the search opens on Shopping and shows at most one to buy, with its first price. Press nothing that buys.
4. The hover text, and the list in French.
