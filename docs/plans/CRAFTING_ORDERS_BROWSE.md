# Crafting orders: browse like the auction house (12 December 2026)

Roadmap 12 Dec item 6. Owner ask: a crafting window in the addon and the phone app that works like
Dragonflight crafting orders: find a recipe by category or search when unsure, see who is online,
explain the order strategy, and a recommendation for guild bank mats (Forever has no guild bank mail).

## What ships

- **Catalog of every shipped recipe (2,512).** `npm run reagents:catalog` reads the client Item and
  ItemSparse tables (wago.tools, build 1.60.1.71346) into `data/recipes/catalog.csv` (class,
  subclass, slot, quality, required level, item level). `scripts/recipe-catalog-categories.mjs`
  sorts each recipe into an auction-house style tree: Weapons, Armor (type then slot), Consumables,
  Enchants (by slot), Bags, Trade goods, Miscellaneous. `npm run reagents:build` writes the tree into
  `addon/Guilded/Data/Reagents.lua` (`catalog`) and `data/recipes/catalog.json` for the bot.
- **Addon** (`Modules/CraftCatalog.lua`, `Modules/CraftOrders.lua`): left tree (Favourites, Recent,
  then categories with counts), filter row (guild can craft / online now / profession), a results
  table sortable by name, level, crafters and online, item tooltips on hover, and an order form with
  quantity, tip, note and a delivery line (crafter online: trade now; offline: mail; nobody known).
  Original UI, no Blizzard art. Text in EN/FR/DE/ES.
- **Phone** (`mobile/src/guild/CraftScreen.tsx`): Guild can craft / Every recipe, a category browser
  with breadcrumbs and counts, quality colours, level, "seen today" crafters, and the ask card with
  materials (I bring / crafter supplies) and a tip. EN/FR.
- **Bot API** `/api/v1/me/crafting`: optional `cat=`, `all=1`, `tree=1`; items gain optional
  `category`, `quality`, `level`, `crafterSeen`, `known`. Old phones send none of these and get the
  same answer as before. Requests take an optional `materials` flag.

## Order strategy (what Dragonflight does, adapted to Forever)

Dragonflight has three order types: Public (any crafter, through the AH), Guild (guild members only)
and Personal (one named crafter). The customer chooses who supplies reagents and adds a commission.
On Forever there is no crafting-order NPC, so Guilded keeps the useful parts:

- **Ask one crafter** (Personal). Pick an online crafter first: a trade in person is instant.
- **Ask the guild** (Guild) when nobody you know is online; any crafter can claim it.
- **Materials**: "I bring" is the default (the cheapest for the crafter and the usual guild norm);
  "crafter supplies" is for cheap or common mats, and then a tip is expected.
- **Tip**: written at the front of the note (`Tip 5g - ...`), so older addons and the bot read it
  as plain note text. No wire change.
- **Delivery**: trade window when both are online, otherwise mail (cash on delivery for the tip
  if the crafter wants).

## Guild bank decision (owner, 12 December 2026)

No guild bank for crafting orders by default. Later, maybe, an officer toggle "guild bank supplies
mats" that files an officer bank request to mail the mats to the crafter. Not built.

## Deploy order

Bot deploy (new API fields) before the phone build. The addon adds a new file
(`Modules/CraftCatalog.lua`), so players restart the game after the update.
