# GoldCandle: new on the auction house (GL5)

A list in the addon of items seen for sale on your auction house for the first time. Prepared 27 December 2026; nothing is
built yet. It waits for Kevin's pick of one of the three designs below.

## What is already there

The GoldCandle collector (Trading-Wow, `collector/collect.ts` and `store.ts` `newRow`) writes `new/<house>.json` beside
`latest/<house>.json` at every snapshot, for every region, at the same public address:

```
{ "t": 1766880000, "items": { "13491": [490795, 1200000] } }
```

`t` is the snapshot time (seconds). Each item has the hour it was first seen (unix time / 3600) and its market price then
(copper). It lists items first seen in the last 7 days that were also listed in the last 24 hours. One player's own scans
can't replace it: they can't tell a new item from one that was never scanned.

## What the companion must pass on

Only two numbers per item are missing in the addon. Today's lowest price, market price, number listed and daily sales are
already in `GoldCandleMarketData` (`companion/goldcandle-prices.mjs`, `pricesLua`).

1. Download `new/<house>.json` beside each `latest/<house>.json` (same region prefix and 10 minute cache). A failed or missing
   file never holds up the prices: they are written without the list.
2. Use it only when its `t` equals the prices' `t`, so first prices and today's prices belong to the same snapshot. Keep whole
   positive numbers only, an hour not after `t` and at most 7 days before it, and items that have a price row.
3. Write it in `Prices.lua` in each faction's table: `new = { [itemID] = { firstHour, firstPrice } }`, in blocks like the prices.
   No new file and no change to the toc. An older GoldCandle ignores it, and a newer GoldCandle without it says that the
   list needs the companion.
4. The addon reads it at login or `/reload`, as it does the prices, so the list is as old as the last one of those. It must show the
   age, and hide the list after a day. `/gc market off` hides it too.

Not measured: how many items the file holds on a usual day (`data.kcaron.top` can't be reached from the build session).
Rare gear may fill it, so the list starts with what sells and is worth the most, and stops at 50.

## The three designs

| Design | Where | Counts as new | For and against |
| --- | --- | --- | --- |
| 1 | In the Buy tab, under Great deals | 3 days | You see it where you buy, one click searches an item. Short: no filters |
| 2 | Its own New tab | 7 days, or 3 with a button | First price and today's price side by side, and a button for only what sells. A twelfth tab in a full row |
| 3 | Three lines on the Daily page | Since yesterday | Seen at every start with no click. Only the top three |

All three use the same companion data, so a second one can be added later without changing it. More than 7 days would need a
change in the collector (`NEW_DAYS`).

## Order of work after the pick

1. Companion: the points above, tests in `tests/goldcandle-prices.test.ts`. It ships with the next companion.
2. Addon: `ns.newItems(days)` in `Prices.lua`, the picked page in `Window.lua`, French lines, tests in
   `tests/lua/goldcandle.test.ts` beside the other companion price tests, README and changelog.
3. A look in the game, after a companion with point 1 has written the file on Kevin's PC.
