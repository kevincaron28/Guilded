# Trash Pull's shop (27 December 2026)

Kevin, 27 December 2026: "Where are trashpull in gsme shop? start researching and creating cosmetics and shop items for micro
transactions maybe use po2 as insparation" ("po2" read as Path of Exile 2). Built on branch `claude/trash-pull-shop`. **Nothing is on
sale**: the shop stays hidden until a product is active in Play Console, and that waits for his yes. Aimed at the 2 February update,
not at the 7 January launch.

## What Path of Exile 2 does

| | There | Here |
| --- | --- | --- |
| Kinds | Armour sets, wings and other back pieces, weapon effects, skill effects, finishers, portals, footprints, pets | Outfits, wings, a companion, a boss finisher. One picture of wings or a pet fits all nine heroes, so they are the cheapest to make |
| Prices | Sets seen at 450 to 840 points (US$45 to 84), wings 350, small winter pieces 20 to 150; packs US$60 to 480 | CA$1.99 to 3.99 a piece |
| Money | Points, ten to the dollar, sold in packs | The price in dollars on the button, no coins in between |
| Chance | A US$5 mystery box, 60 pieces, no duplicates, the rarest at 0.15% | None |
| Complaints | "Outrageous" set prices, no trying before buying (the top wish in a long player list), effects that hide the fight, a piece locked to one character, no refund, promised dyes that never came | One free fight a day with any piece, wings and pets for every hero at once, effects that stay behind the hero |
| Praise | Packs whose looks never reach the shop, and full value in points | Keep the supporter pack's looks out of the shop |

Sources: pathofexile.com/forum threads 3675938 and 3911867, pathofexile.com/shop, games.gg (1.0 packs, Conquerors box),
theclick.gg (winter pieces), all read on 27 December 2026.

## The shop

- **Where:** a "Shop" medallion on the home with the raccoon's face. No red mark, no pop-up, no countdown.
- **The page:** the raccoon's den. The player's own hero stands on the pedestal and wears whatever is tapped. Three tabs: Collection
  (money), For embers, Mine.
- **Trying:** "Try it in a fight" starts the next one-minute fight with the piece on, once a day for each piece.
- **Wearing:** one outfit per hero; wings, companion and finisher for all heroes together. They show everywhere: on the home, in every
  kind of fight, and on the win screen. An outfit replaces the painted gear tiers and the colour looks while it is on.
- **Who owns what:** Google Play is the record, as with the supporter pack. A refund takes the piece back and a copied save gives nothing.
- **Never for sale:** embers, gold, gear, energy, anything random.

## First collection: The Crypt Collection / La collection de la crypte

Prices are proposals; Kevin decides.

| Piece | French | For | Price | Product |
| --- | --- | --- | --- | --- |
| Bandit King | Roi des bandits | Rogue outfit | CA$3.99 | `set_bandit_king` |
| Gravekeeper | Gardien des tombes | Warrior outfit | CA$3.99 | `set_gravekeeper` |
| Snowy Owl Sage | Sage harfang | Mage outfit | CA$3.99 | `set_snowy_owl` |
| Ghostbone Wings | Ailes d'os spectrales | Every hero | CA$2.99 | `back_ghostbone` |
| Scraps the Raccoon | Grappille le raton | Every hero | CA$2.99 | `pet_scraps` |
| Grave Grab | Poigne du tombeau | Every hero, when a boss falls | CA$1.99 | `finish_grave_grab` |
| All six | Les six | | CA$12.99 (19.94 apart) | `bundle_crypt` |
| Window Shopper | Lèche-vitrine | Title | 150 embers | |
| Lantern frame | Cadre de la lanterne | Name frame | 400 embers | |
| Ghostfire frame | Cadre de feu spectral | Name frame | 800 embers | |

The warrior set was first a black and lava armour (Ashen Sovereign). It was set aside on 27 December: the free Dragonfire set that
sign-ups get has the same colours, and a paid piece must never look like a copy of a free one.

The all-in-one shows only to players who own none of the six, so nobody pays twice for a piece.

## Art

Painted in Kevin's ChatGPT from the game's own heroes on flat magenta; cut and packed by `mobile/scripts/gen-shop-art.py`. An outfit is
one picture with two poses (standing, striking). The other six classes need one each. What a fight draws sits in one small sheet
(`atlas-shop.webp`, 0.6 MB) that loads only while something is worn.

## How it moves and what it costs a fight

- The page follows the calm menus (`mobile/src/game/motion.ts`): fades, a slow float on the pedestal, no zoom.
- `node mobile/scripts/perf/run.mjs --worn` dresses every hero in everything. The frame's own work stays the same within chance (0.4 to
  0.7 ms alone, with three and with five heroes), with 3 to 12 more drawing calls on top of 106 to 129. The small sheet takes about 8 MB
  unpacked, and only when someone in the fight wears a piece. It is loaded while the home is idle, like the other sheets.
- Not measured: a real phone.

## In a group fight

Each phone sends what its hero wears with its title and frame (`campaign/account.ts SeatAccount.wear`). Every other phone draws it: outfit,
wings and companion on that hero, the outfit in the party's list, and the finisher of whoever has one when the boss falls (your own first).
A phone believes only pieces it knows, on the hero they are for; an older version ignores them. It never changes the fight
(`mobile/src/coop/wear.test.ts`). The relay passes it on as it is, so the bot needs no change.

## Second currency and a bigger collection (Kevin, 27 December 2026)

"Lets create alot more items for sell and have a second currencly that is also obtainable from dailies ot other ways to encourage fred to
play people to also earned payed cosmetics." This replaces real prices on each piece. **Proposed, waiting for his yes; nothing built yet.**

- **Shinies / Brillants**: a teal bottle cap with a paw. Looks only. Embers stay for the Hall, are never sold and never convert.
- **Prices**: outfit 400, wings or companion 300, finisher or PULL effect 200, new colour, trail or frame 100. Packs 200 / 400 / 1,100 /
  2,400 for CA$1.99 / 3.99 / 9.99 / 19.99 (four consumable products in place of the seven one-time ones). The dollar value shows beside
  each price, packs match item prices, nothing is random, nothing expires.
- **Earned**: 4 a daily bounty, +3 for all three, 25 for the week's first weekly crypt, 20 every 7th sign-in, 25 a zone boss's first win.
- **What that gives** (`scripts/trash-pull-day-sim.ts`, scripted people, nine heroes, 28 days): with four fights a day the first outfit on
  day 18, then about 129 a week; with ten, day 12, then about 143 a week. "Take 4 shrine deals" is finished on 38% of days: make it 3.
- **Collection**: 64 pieces. 9 outfits, 18 colours, 8 trails, 6 PULL effects, 6 wings, 6 companions, 5 finishers, 6 frames.
- **Bought coins** need a balance on the online account (services/trash-pull-store.ts), not only on the phone: Google keeps no record of a
  consumed pack. The server checks each purchase token with Google once, and takes coins back on a refund (the balance may go below zero).
- **Rules read on 27 December 2026**: Google Play payments policy (currency only in the title it was bought for; the shown price matches
  Play's); Quebec Consumer Protection Act 187.1 to 187.5 (no expiry date on what is paid in advance; not settled for game coins); the EU
  consumer agencies' principles on in-game currency, March 2025 (not binding: real prices shown, packs that match). Not read: Quebec's
  rules on loyalty programs and on advertising to children.

## Left to do

- [ ] Kevin's yes to the second currency, its earning and the list above.
- [ ] The six outfits (painted 27 December) and the 18 colours in the game; then trails and PULL effects; then Shinies; then the server.

- [x] Kevin's pick: all six pieces (27 December 2026, "Keep all six"). Prices and date are still his to confirm.
- [x] Outfits for the paladin, hunter, priest, shaman, warlock and druid: painted 27 December 2026, not in the game yet.
- [x] Partners see it in co-op.
- [x] Remove ads and the supporter pack are on the shop page too (they stay in Settings).
- [x] Worn pieces show in the crypts too (gear tiers and colours still don't: every run there starts the same).
- [ ] A phone check of the frame rate with everything worn.
- [ ] Merge. Kevin's yes, after the 7 January launch version is out.
- [ ] Play Console: the seven products, a test purchase on a phone, the store text's line on purchases (English and French), the content
      rating's purchase answer. Each waits for Kevin's yes.
- [ ] **Put it on sale**: activate the products. Kevin's yes, on its own.
