# Trash Pull's shop (27 December 2026)

Kevin, 27 December 2026: "Where are trashpull in gsme shop? start researching and creating cosmetics and shop items for micro
transactions maybe use po2 as insparation" ("po2" read as Path of Exile 2). Built on branch `claude/trash-pull-shop`. **Nothing is on
sale**, and no player sees the shop: `mobile/src/game/shopOpen.ts` says whether a build shows it (on for 1.4.0, not merged yet) and whether its packs sell (off, Kevin's yes). It opens
with the first update after the 7 January launch; the sale is aimed at the 2 February update.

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
- **The page:** the raccoon's den. The player's own hero stands on the pedestal and wears whatever is tapped. Four shelves: Outfits (the
  hero's own first, its other colours in the panel), Extras (wings, companions), Effects (finishers, PULLs, trails) and Names (frames, a
  title). Buying takes two taps. The purse at the top opens the coins' side: how to earn them first, then the packs, Remove ads and the
  supporter pack.
- **Trying:** "Try it in a fight" starts the next one-minute fight with the piece on, once a day for each piece.
- **Wearing:** one outfit per hero; one of each other kind for all heroes together. They show everywhere: on the home, in every kind of
  fight, and on the win screen. An outfit replaces the painted gear tiers and the colour looks while it is on. The shop's PULL and the
  supporter pack's take each other off.
- **Who owns what:** the wallet in the account (`mobile/src/game/shinies.ts`): coins earned, coins bought, pieces got. It follows the cloud
  save. Only the server says how many coins were bought.
- **Never for sale:** embers, gold, gear, energy, anything random.

## First collection: The Crypt Collection / La collection de la crypte

**Since the second currency (below) every piece is priced in Shinies and no piece has a product of
its own; the bundle is gone.** The table is kept for the names and the first prices.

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

## Art

Painted in Kevin's ChatGPT from the game's own heroes on flat magenta; cut and packed by `mobile/scripts/gen-shop-art.py`. An outfit is
one picture with two poses (standing, striking); its other colours are made from it (`shop_dyes.py`), and the trails, PULLs, frame signs
and the coin by `shop_bits.py`. In a fight each outfit or colour has its own small sheet (`assets/play/shop/`, about 150 KB, read only when
someone in the fight wears it) and everything else shares `atlas-shop.webp`. The shop adds about 9 MB to the game's download; the Guilded
app leaves the outfit sheets out (`mobile/metro.config.js`).

## How it moves and what it costs a fight

- The page follows the calm menus (`mobile/src/game/motion.ts`): fades, a slow float on the pedestal, no zoom.
- `node mobile/scripts/perf/run.mjs --worn` dresses every hero in everything, trail and PULL included. A frame's own work goes from 0.87 to
  0.88 ms alone and from 0.80 to 0.93 ms with five heroes all wearing everything (8.3 ms is a whole frame at 120 a second), with 6 and 21
  more drawing calls. An outfit's sheet is about 2 MB unpacked, the shared one about 2 MB.
- A trail is at most 30 small things a hero, used again and again. A PULL throws as many pieces as the usual one.
- Not measured: a real phone.

## In a group fight

Each phone sends what its hero wears with its title and frame (`campaign/account.ts SeatAccount.wear`). Every other phone draws it: outfit,
wings and companion on that hero, the outfit in the party's list, and the finisher of whoever has one when the boss falls (your own first).
A phone believes only pieces it knows, on the hero they are for; an older version ignores them. It never changes the fight
(`mobile/src/coop/wear.test.ts`). The relay passes it on as it is, so the bot needs no change.

## Second currency and a bigger collection (Kevin, 27 December 2026)

"Lets create alot more items for sell and have a second currencly that is also obtainable from dailies ot other ways to encourage fred to
play people to also earned payed cosmetics." This replaces real prices on each piece. He saw the plan and
answered "Build it hidden" the same day. **Built on the branch, hidden; the prices are settled ("Keep these prices", the same evening).**

- **Shinies / Brillants**: a teal bottle cap with a paw. Looks only. Embers stay for the Hall, are never sold and never convert.
- **Prices**: outfit 400, wings or companion 300, finisher or PULL effect 200, new colour, trail or frame 100. Packs 200 / 400 / 1,100 /
  2,400 for CA$1.99 / 3.99 / 9.99 / 19.99 (four consumable products in place of the seven one-time ones). The dollar value shows beside
  each price, packs match item prices, nothing is random, nothing expires.
- **Earned**: 4 a daily bounty, +3 for all three, 25 for the week's first weekly crypt, 20 every 7th sign-in, 25 a zone boss's first win.
- **What that gives** (`scripts/trash-pull-day-sim.ts`, scripted people, nine heroes, 28 days): with four fights a day the first outfit on
  day 18, then about 129 a week; with ten, day 12, then about 143 a week. Measured again with the built wallet (four fights a day, nine
  heroes): first 100 on day 5 or 6, first 400 on day 15 to 17, 640 to 740 after four weeks. "Take 4 shrine deals" was finished on 38% of
  days with ten fights: it asks for 3 now.
- **Collection**: 64 pieces. 9 outfits, 18 colours, 8 trails, 6 PULL effects, 6 wings, 6 companions, 5 finishers, 6 frames.
- **When it opens**: with an update whose `shopOpen.ts` says so (`OPEN`, then `SALE`), never from the server: Google Play's rules warn against
  features that are hidden and then switched on from outside. The wallet is made when it opens, and earning starts then.
- **When it sells**: `TRASH_PULL_SHOP_ACCOUNT_FILE` set on the bot (a service account that may see and manage Trash Pull's orders) and the
  four packs active in Play Console, as well as `SALE`.
- **Bought coins** (`src/services/trash-pull-packs.ts`, table `TrashPullPack`): the phone hands the purchase token to the hub, the server asks
  Google whether it is paid, counts it once (by the token's hash), then uses it up. Refunds are read every six hours and take the coins
  back; the balance may go below zero, and the pieces stay. A purchase made with no signal is handed over at the next start.
- **Open, with purchases on hold** (Kevin, 27 December 2026, 9:40 PM: "I thinkw e should also launch the store with purchases on hold? and make
  sure everything in the store is top wuality, cool looking and encourages micro transactions"): `OPEN` on, `SALE` off. Players see all 64
  pieces, try one in a fight a day, and get them with the Shinies they earn. The four packs show their size and "Soon", with nothing to press,
  no price and no date. It comes with 1.4.0, the first update after the January 7 launch.
- **The rework of 28 December 2026**, after a critical look at every piece in the game: the six PULLs were one ring in six colours and now each
  has its own shape on the ground (`scripts/shop_sigils.py`); the eight trails are larger and brighter; six colours changed only the cloth and
  now change the metal, bone or fur and the flame too; the painted frames carry their sign at three places. An outfit shows what was painted
  for it and can be seen whole on the hero (`shop.ts` LOOKS); each piece is still got by itself, with no set price and no countdown.
- **With the class powers** (1.3.4, 28 December 2026): a bought PULL keeps its own shape on the ground, and the class's ending (cracks, roots, smoke,
  frost, traps) plays over it in the bought PULL's colour. A rogue's shadows wear the outfit. A druid who turns into the bear shows the bear for as
  long as it lasts, then outfit and wings come back; the companion and the trail stay. Pictures: scenes `shop-power-<hero>`.
- **Rules read on 27 December 2026**: Google Play payments policy (currency only in the title it was bought for; the shown price matches
  Play's); Quebec Consumer Protection Act 187.1 to 187.5 (no expiry date on what is paid in advance; not settled for game coins); the EU
  consumer agencies' principles on in-game currency, March 2025 (not binding: real prices shown, packs that match). Not read: Quebec's
  rules on loyalty programs and on advertising to children.

## Left to do

### Opening it: version 1.4.0, the first update after January 7

Kevin, 28 December 2026, 5:02 AM: "Plan it for then" (to "Should I plan the store opening for the first update after January 7?"). It takes the
place of the hidden merge he had agreed to for January 8. The branch holds the update as it would go out: `OPEN` on, `SALE` off, version 1.4.0,
the news card, and the words in [release-1.4.0.md](../../mobile/store/trash-pull/release-1.4.0.md). **Three yeses are still his: the merge, the send to
the testers, the public release.** The days are a plan, and Google's review can move them.

| When | What | Needs |
| --- | --- | --- |
| Until January 7 | The branch stays apart. Take `main` in whenever it changes, and run its checks | - |
| January 8 | See that the launch version is out for everyone. If the launch moved, all of this moves with it. Take `main` in: no newer migration may come after `20270516100000_trash_pull_packs`. Phone tests, full project check green on the exact commit, pictures. Look at other open pull requests that touch the same files, merge, see `main` green | **Kevin's yes to the merge** |
| January 8 or 9 | The bot's next usual update: the new table and the server's part, which do nothing without the key file. Store build, `check`, then `testers` | **Kevin's yes to the send** |
| Once the testers have it | The five-minute phone check in release-1.4.0.md, frame rate with everything worn included | Kevin's phone |
| Around January 15 | The public release, with the shop's line on the store page and the release words | **Kevin's yes** |
| February 2 | The sale: server key, four packs, a test purchase, then `SALE` on, in an update of its own | **Kevin's yes, on its own** |

If something serious is found in 1.4.0, set `OPEN` back to false in the next version: the earned Shinies and pieces stay in the save, and the shop leaves the home.
Delete the pictures branch `trash-pull-polish-shop-shots` once it is merged.

- [x] Kevin's yes to build the second currency, its earning and the list above, hidden ("Build it hidden", 27 December 2026).
- [x] Nine outfits and 18 colours, 8 trails, 6 PULLs, 6 painted frames, the wallet, the new page and the server (27 December 2026).
- [x] The last 14: 5 wings (Moth, Crow, Snowy Owl, Maple, Candlelight), 5 companions (Lily the Toad, Quill the Crow, Professor Fluff,
      Wick the Moth, Sir Acorn) and 4 finishers (Bell Toll, Toad Gulp, Root Grasp, Murder of Crows), painted and in the game 27 December 2026.
      The toad leaps, the crow and the owl take off on the move, the moth always flies (looks.ts PET_MOVES); the bell falls from above, the toad
      gulps, the crows whirl up into the sky (FINISH_MOVES). Prompts: art-source/references/prompts-last-14.md in the project folder.
- [x] Prices settled (Kevin, 27 December 2026, "Keep these prices"): outfits 400 Shinies, wings and companions 300, finishers and PULLs 200, colours, trails and frames 100.
- [x] The weakest pieces redrawn, and looks shown together (28 December 2026).
- [x] Open the store with purchases on hold, with the first update after January 7 (Kevin, 28 December 2026: "Plan it for then"). Built as 1.4.0 on the branch.
- [ ] Merge 1.4.0, send it to the testers, make it public: each Kevin's own yes.
- [ ] The server's key: a Google service account with access to orders, only Kevin can approve it in Play Console.

- [x] Kevin's pick: all six pieces (27 December 2026, "Keep all six"). The date is still his to confirm.
- [x] Outfits for the paladin, hunter, priest, shaman, warlock and druid: painted 27 December 2026, in the game the same day.
- [x] Partners see it in co-op.
- [x] Remove ads and the supporter pack are on the shop page too (they stay in Settings).
- [x] Worn pieces show in the crypts too (gear tiers and colours still don't: every run there starts the same).
- [ ] A phone check of the frame rate with everything worn.
- [ ] Merge. Kevin's yes, after the 7 January launch version is out.
- [ ] Play Console: the four packs, a test purchase on a phone, the store text's line on purchases (English and French), the content
      rating's purchase answer. Each waits for Kevin's yes.
- [ ] **Put it on sale**: activate the products. Kevin's yes, on its own.
