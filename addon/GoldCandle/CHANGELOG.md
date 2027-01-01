# GoldCandle 0.9.1 beta (1 January 2027)

- **Open all and Fill mail stand clear of the controller hint.** With a controller, the game draws its RB hint right after the mail window's last tab. It hid the first letter of Fill mail in French.
- **New group** has more room for its French label.
- **Your other WoW account on WoW Forever.** Its characters stayed hidden in Ledger > Alts when the two accounts filed them under different labels ("PvP" and "Forever"). They now join when the game keeps both in the same realm folder.
- **GoldCandle Data switched off.** GoldCandle now says so, once at login and on `/gc market`, instead of asking you to keep the companion open.
- **Lowest listed** in the tooltip is the newest price known, whoever saw it: your scan, a guildmate's or the GoldCandle app's.
- **Restock from the bank** counts what you already have on the auction house again.
- **Smaller fixes.** TSM with nothing in it is no longer announced as imported; the Daily page counts your auctions before the auction house is opened; the statuses on Post and the Stock filters are no longer cut off; the French texts say "tu" everywhere.

# GoldCandle 0.9.0 beta (31 December 2026)

- **New on the auction house.** The Buy tab lists the items seen for sale on your auction house for the first time in the last 3 days, under the great deals: today's lowest price, the first price and how far it moved. What sells for the most gold comes first, 50 at most. Click one to search it, or the first line to search one of each. Every buy still needs your click. The list comes with the GoldCandle app's prices through the Guilded companion, version 10.4.0 or newer; with an older companion nothing changes.
- **Clicking a character to mail.** A click on a name in the Send to list, or on Fill mail, could crash the game, since 0.6.2. GoldCandle set the text size and width of the game's To box every time its text changed, the game counted that as another change, and it never ended. It now widens the box once, before the name goes in, and no longer touches its text size, so the end of a very long name can be cut off. The full name is under the Send to list and in the chat line. Items are also only attached while the Send Mail page is open.
- **"GoldCandle has been blocked" at the mailbox.** After a click on a name in the Send to list, closing or reopening the mailbox could show that message. GoldCandle no longer presses the game's Send Mail tab for you: from the inbox, click a name, then click Send Mail yourself, and the mail fills in. On the Send Mail page one click still does it all.
- **Fill mail** moved beside the mail window's tabs, clear of the money boxes.
- **Your old Guilded Market data on WoW 1.60.2.** The small GuildedMarket folder that hands it to GoldCandle only named 1.60.1, so the 1.60.2 game could skip it as out of date and leave your old prices, groups and ledger behind. The old file stays on your PC. If you already use GoldCandle on 1.60.2, `/gc legacy` shows what it holds and `/gc legacy apply` brings over what is missing.

# GoldCandle 0.8.0 beta (27 December 2026)

Crafting, shopping and mail:

- **Open all asks before it takes gold from someone you don't know.** It collects everything else first, then asks once per sender: **Take it** or **Leave it in the mailbox**. Your own characters, guildmates, friends and people you mailed or traded with are never asked about, and neither is auction house mail. A switch in Settings turns it off.
- **Shopping scans buy the exact amount.** What you buy counts as yours at once, before you open the mailbox, so a second scan of the craft queue or a list buys only what is still missing. If a gear or recipe listing is gone when you click, the next cheapest takes its place.
- **Paste a shopping list** copied from the GoldCandle app (`/gc paste`, or Craft > Shopping > **Paste a list**). It shows what the list would buy before you keep it, takes off what your characters already hold and recipes you know, and stops at the number wanted however often you run it. A line it can't read is refused with the reason. Your lists now show under Craft > Shopping: click one to search it, right-click twice to delete it.
- **Level up: backup crafts.** Click a step and its two next cheapest crafts open under it, each with what the whole route would cost more. Click one to use it for that step: the rest of the route is worked out again. Right-click the step to go back to the cheapest.
- **Level up: where recipes come from.** The first line picks a merchant, the auction house, or whichever is cheaper. Queue a step that needs a recipe from the auction house and the recipe goes on the shopping list too.
- **Over your spend limits?** When a list costs more than your limit a scan, or wants more units of an item than it allows, the Shopping tab says so before the first click, with what it costs. Click the line to change the limits.
- **Recipes follow Blizzard's December changes.** 217 recipes changed on December 8 and 11, nearly all to need less, and GoldCandle still counted the old amounts for a recipe your characters hadn't opened. Profit, the craft queue, shopping lists and Level up now use the new ones.

Craft profit in the game's own profession window:

- **Profit or loss for the selected recipe**, under its reagents: one craft's profit (recipes that make several count them all) and margin, materials, what it sells for after the 5% cut, the break-even price, skill-up chance and cost per point, how many you can make now and their total profit, sales of the last day, the lowest listing and how many your characters hold. It says when the materials alone sell for more. Hover it for the cost of each reagent.
- **Profit in the recipe list**: green or red at the end of each recipe's line. A long name keeps its room.
- Nothing is guessed: a missing price is named, an old one is marked with ~ and its age, and an item with no auction price yet says so. The numbers are the Craft tab's.
- Two switches in Settings: **Craft profit and stats in the profession window** and **Craft profit in its recipe list**.

Prices shared with your guild, and other ideas from Blackthornes Tradeskills:

- **Guild prices**: with the Guilded companion signed in, your fresh scans are shared with your guildmates through Guilded, and theirs fill in items you have not scanned lately. Your own fresh scan still comes first; then the newer of a guildmate's scan and the GoldCandle app's price. Only item prices and scan times are shared, never a character or your gold. `/gc market guild off` stops it.
- **A lone listing far under the rest** is left out when posting and cancelling: GoldCandle matches the next price instead of selling everything far too cheap (`/gc lone off` matches it again).
- **Sells fast / slowly** in item tooltips, from the GoldCandle app's sales of the last 24 hours against what is listed now.

A detail panel beside the window, and Edit post (like TSM's Auctioning page):

- **Detail panel**: in Post, Cancel, Buy, Vendor and Shopping scans, and on the Daily run's steps, a panel docks beside GoldCandle's window for the row you click (or the next one the big button does): its rule, buyout, total, deposit cost, duration and why GoldCandle picked that price, the rule's floor, usual and highest prices, the market price and where it comes from, the merchant price, your last 30 days of posts and sales, and every listing the house showed for it, cheapest first, with your floor, usual price and your post marked among them and your own listings in gold. It opens on whichever side of the window has room on screen; its X hides it and **Details** brings it back.
- **Edit post**: change a post's price per unit, quantity and duration before it goes up (Edit post in the panel, or right-click the row). Quick buttons set the lowest listing, your floor, usual or highest price, or 1c under; a click on a listing posts at that price (shift-click: 1c under). The edit lasts for this scan; **Reset to GoldCandle's price** puts the suggestion back. A row GoldCandle kept back (under your floor, post limit) can be posted this way too. A number still being typed belongs to its own post, and the big button applies it before it posts. Limits: never under what a merchant pays after the house's cut, at most what your bags hold, gear stays one per post; the panel warns when you go under your floor, over your highest price or over your post limit.

Streamer mode: with the Guilded addon's streamer mode on (`/guilded streamer`), your own gold and profit show `***` in GoldCandle's window, minimap tooltip, cards and chat lines. Auction prices stay.

Fixes from the test in game (26 December 2026):

- **Your characters are recognised again on WoW Forever.** The game gives a character's last name where a realm would be, and GoldCandle took it for one, so each character looked like it was on a realm of its own. Mail from your alts says **From an alt** again, **Send to** lists all of them, and their stock and prices count together. Characters saved twice are joined at your next login; sales, gold history and prices are kept.
- **Mail from a guildmate** says **From a guildmate**.
- **Mailbox**: GoldCandle's **Open all** button stands beside the mailbox tabs and no longer covers **Prev**.
- **Edit post**: right-clicking a post also makes it the one the big button posts, and a price you were still typing is forgotten when you click another row.
- **Level up**: a backup craft counts the crafts of its own step only, not those of the next step too.
- **Hover text** follows the line under the mouse while a list scrolls, and the recipe you select in the profession window.

Fixes from the second look in game (27 December 2026):

- **Your saved recipes stay** when a character saved twice is joined. The newer copy often held only the profession's rank, and it replaced the recipes the older one had read. The mailbox, auctions and level-up choices last seen are kept the same way. If an earlier test build already emptied a character's recipes, open that profession's window once on that character and they are back.
- **Your other characters show their professions again** in Ledger > Alts and Send to. The game answers "none" while a character logs out, and GoldCandle saved that. Ranks were never lost, so they show again at once. Rested experience is kept through a logout too.
- **A profession window that opens before its recipes have loaded** no longer empties the recipes read before.

Fixes from a full review of the addon before this release:

- **Mail**: picking a second character in the mailbox list no longer puts their name over items attached for the first; it says so instead. **Open all** still takes the gold of every mail when your bags are full, and goes on past a mail that cannot be taken. Mail past its last day is no longer announced or counted. The Mail tab's Banker and the mailbox list's Banker role change together, and a second right-click on a group undoes **keep here**.
- **Shopping lists** buy gear and recipes up to the quantity you asked for, cheapest first; the rest wait for a click.
- **Sniper**: a listing you skipped, or your own, is shown once, and again only when it is cheaper or comes back. It stays out of the daily run.
- **Daily run**: **Start the daily run** always starts it, never a buy or post left over in another tab, and works after an empty scan tab. **Stop the run** works during the whole house scan's 15 minutes.
- **Amounts with a thousands comma** (`10,000g`, as GoldCandle writes them) are read as thousands, not as 10g.
- **What flips teach**: an item is graded on the units whose cost is known; farmed ones no longer count as free and turn a losing flip into a great one.
- **Auctions tab**: your own cheaper listing is no undercut, and another suffix's price is not compared with yours.
- **Craft queue** beside the profession window opens past the game's profession tabs, and GoldCandle's window keeps off them too.
- **Settings**: an item dropped there shows its price preview; renaming a custom price keeps the old one until the new name is good; Import from TSM says what is missing; `/gc price` reads both kinds of item link. A post you call off at the game's warning no longer lends its details to the next one in the Ledger.

# GoldCandle 0.7.0 beta (23 December 2026)

Merchant's Favor (Craft tab > **Favor**, or `/gc favor`):

- Your Merchant's Favor and your standing with Azeroth Commerce Authority or Durotar Supply and Logistics, read from the game.
- The fastest way to the rank you pick with **Goal**: the three one-time camp quests (Shipping Label 2,000, You're Hired! 3,000, Special Deliveries 4,000), then Craftsman's Writs (one-time each since the 8 December hotfix: 175, 225 from level 20, 300 from level 35), then Forged Delivery Receipts (50 reputation for 15 Favor and an empty crate) for the rest, with the Favor and gold they cost. A second line shows receipts alone, for when writs do not drop.
- All 30 Waylaid Crates ranked by gold per Favor at your house's prices: the crate plus its cheapest bundle, every bundle and what your characters already hold on hover. Crates in your bags show only the fill.
- What each reward (Pack Kodo, Packmule Treat, Advertising License Application, tabard, certifications, receipts, quills) still needs in Favor, crates and gold.

# GoldCandle 0.6.3 beta (23 December 2026)

Ready for WoW Forever 1.60.2:

- The addon's file lists WoW Forever 1.60.2's interface (16002) beside 1.60.1's (16001), so the game sees GoldCandle as made for the new patch. No other change.

# GoldCandle 0.6.2 beta (22 December 2026)

Mailbox fixes from the 22 December in-game check:

- The alt list beside Send Mail writes names the way the mail box takes them: "Lebowski Holyroller", not "Lebowski-Holyroller". The dash came from the game's character folders, which the Guilded companion reads for characters GoldCandle has not seen yet. A character already known is no longer listed a second time under its folder name, and a name typed with a dash (`/gc banker Lebowski-Holyroller`) finds the right character instead of only its first name.
- The To box shows the whole name: GoldCandle widens it up to the Postage label when it fills it, and uses a smaller font only when the name still does not fit. Before, the start was cut off ("wski Holyroller").
- **Open all** stays on the inbox page; it no longer shows half hidden behind the money boxes on the Send Mail page.
- The alt list is wider, so a long name, its profession and "ready" fit on one line.

# GoldCandle 0.6.1 beta (19 December 2026)

Craft tab polish from the 18 December in-game check:

- A click on a recipe in Profit or Level up only picks it now; **Queue 1**, **Queue 5** and **Queue this step** below the list queue it, and say what they queued. Before, one stray click added a craft to the queue (and its materials to the shopping list). **Queue the whole route** moved to a button too.
- Level up opens on the profession whose window is open (Enchanting when Enchanting is open, not the first profession by name); the button still switches.
- GoldCandle's window moves beside the profession window and its queue pane when it would cover them, and goes back to its spot when the profession window closes. Drag it and it stays where you put it.
- Shopping rows say which queued crafts need each material, and Shopping has **Clear queue** too. Clear queue takes two clicks, so one click never empties it.
- The old Enchanting window (when the game uses it) gets the queue pane too, and closing it is noticed.

# GoldCandle 0.6.0 beta (17 December 2026)

- Prices from the GoldCandle app: the Guilded companion app on your PC fills in the GoldCandle app's latest prices for your auction house about every 30 minutes (lowest, market, listed, 7-day average), so the Post tab has a price before your first scan. Your own fresh scans still win; the app's prices come before your older scans, Auctionator and TSM, and are never used once two weeks old. You still press Post.
- `/gc market` says which house and how many prices were loaded and how old they are; `/gc market pvp|normal|rp|rppvp [us|eu|kr|tw]` picks your house (WoW Forever no longer tells addons the ruleset), `/gc market off|on` turns them off or on.
- Price formulas like TSM: each rule's floor, usual, highest and buy prices can be a formula instead of the percentages (Settings > Price formulas, or `/gc formula <rule> floor max(115% cost / 0.95, 85% safemarket, vendorfloor)`), checked and previewed as you type. TSM's syntax works as is: money (5g, 1g20s), percentages, + - * /, min, max, avg, first, round, check, ifgt/iflt, and the prices market, historical, safemarket, lowest, vendorsell, vendorbuy, vendorfloor, cost, disenchant, craftcost and the GoldCandle app's app, appmin and appavg, plus any TSM price source while TSM is loaded. Whatever a formula says, nothing is posted under the vendor floor, and a formula that knows nothing about an item leaves it to the percentages.
- Custom prices: name your own (Settings > Custom prices, or `/gc customprice myfloor 90% market`) and use the name in any formula.
- Import from TSM now brings each operation's exact price strings over as formulas and your TSM custom price sources as custom prices, so imported rules price exactly like TSM did (GoldCandle keeps its own safemarket, vendorfloor and costbasis).
- Alt list beside the mailbox: every other character with its role and professions. Click one and the Send Mail page gets its name and everything ready for it; right-click gives it a role. Roles: the **AH flipper** gets your grouped trade goods, the **asset manager** gear and recipes, the **banker** the rest (a group's own choice in Mail > Banker still wins), and a profession alt the reagents of crafts queued that only it knows. `/gc role <name> flipper|assets|banker|none` does the same. You still press Send.
- A summary card after Open all: gold collected, sales and their real profit, items into your bags, expired items back to post again and mails left, with GoldCandle's own chime (made for GoldCandle). The chime is now the default sale sound (coins, bell or off still in Mail).
- Sniper (Buy tab, `/gc snipe`): watches new listings of everything you buy, 100 items per question, and opens a shopping scan with a chime when one is under its buy price. You still click to buy.
- Bank: **Take to post** now shows with bag addons that replace the bank window (Baganator, Bagnon, ArkInventory, AdiBags, ElvUI), under their bank window, or at the top of the screen when GoldCandle cannot find it.
- A post or cancel the auction house never answers (another addon scanning at the same moment, lag) now fails that row only, with a message, and the next click goes on. Before, GoldCandle stopped posting until the auction house was reopened, without saying so. An unanswered purchase still stops buying until you reopen it, and now says so.
- Shopping list polish from the first in-game test: adding an item names it even before the game loaded it; `/gc list <name>` away from the auction house shows what the list holds; list rows say which list they are for and count as cost, not gain; a quick second click after Stop no longer restarts the scan.
- Shopping lists with a most-per-unit price, an amount or a formula: `/gc list <name> add <item> <max> [quantity]`, `/gc list <name>` to search.
- Post scan: a few commodity units under your floor (up to half your post limit) no longer keep your stock in the bags; GoldCandle matches the next price at or above the floor. The cancel scan agrees.
- Post and Cancel rows show the item's last 30 days on hover (posted, sold, average, sell-through, expired).
- Bank: **Take to post** (or `/gc restock`) moves what your groups post into your bags, up to each rule's post limit.
- At login, one line with the gold and items waiting in your characters' mail.
- `/candle` and `/goldc` are GoldCandle's own names (when GoldCandle is off, `/gc` is guild chat). `/candle post`, `cancel`, `buy`, `run` and `next` do the next click, for macros.
- The daily run ends with a summary card.
- Ledger > Alts: characters of your other WoW accounts come from the Guilded companion app (it reads their GoldCandle data on your PC); characters GoldCandle never saw are listed as not seen yet.
- Other addons can read GoldCandle's prices: `GoldCandle_API.GetPrice(item)`, `GetPriceAge(item)` and `GetPriceSource(item)`.

# GoldCandle 0.5.2 beta

- Craft tab works on WoW Forever's profession window (the current crafting functions): it reads your rank, every recipe you know and its reagents, and the pane beside the window crafts again. Found in the first in-game test of 0.5.1.
- Recipe vendors and merchant prices are read through the game's current merchant functions too.
- The level route now uses the recipes you do not know yet that the profession window says a trainer or a merchant teaches (with the price when the window shows it), so it plans several recipes the way to the top, and **Queue the whole route** queues every step at once.
- Price chart: hold Alt over any item for the lowest price of each of the last 7 days and a typical day by hour (when it is cheapest), right under the tooltip. Items you look at this way keep a history from then on. `/gc chart alt|shift|ctrl|off` changes the key.
- Daily tab no longer stops on an error once mail has been collected; the level-up line shows what you buy and the net after selling; the pane beside the profession window follows the queue.
- Items this house was never scanned for are valued at TSM's market value when TSM is loaded (crafts, tooltips, disenchanting), so craft profits no longer miss half the recipes. Posting and buying still wait for GoldCandle's own scan.
- Ledger > Alts: every character's level, rested experience, zone, professions with their ranks, gold, mail (and what runs out soon) and auctions. Profession ranks are read as you play, so the level route no longer needs the profession window open first.
- Great deals on the Buy tab: any item the last whole-house scan saw at 60% of its market or less, worth at least 1g resold; click one, or the first row for all, and the shopping scan finds and buys them under their limit.
- A Sell junk button on the merchant window (grey items, 12 a click so Buyback can undo it), and a switch to sell them by itself on arrival (off by default).
- Text cut off in a column shows whole in the row's tooltip; label and value rows (Daily) give the value the room it needs.
- The shopping scan highlights the Craft tab and says what a buy is for instead of a meaningless profit; the Cancel tab's button reads "Scan my auctions".
- The Group my flips button shows only on the Groups tab (it sat on top of other tabs' footer buttons).
- Ledger: the character button sits after the tabs instead of on top of Gold and Alts; the price chart spreads over the tooltip's full width; the craft pane follows whichever profession window is open; Sell junk does nothing away from a merchant.

# GoldCandle 0.5.1 beta

- Commodities are now told apart by asking the auction house about the item in your bags (it was always falling back to the stack size, which got items not yet loaded wrong).
- Prices stay in your faction's auction house when the game does not know your faction yet at login.
- Level up is now the cheapest route from your rank to the top, and it can buy recipes where that pays: from a trainer, a merchant (remembered with who, where, price and limited stock when one of your characters opens it) or the auction house (recipe items from your scans, matched to their recipe by name). The skill a recipe needs comes from the trainer or the recipe item's tooltip.

# GoldCandle 0.5.0 beta

- Mail tab: every character's mailbox with what waits there and when it runs out (a line at login when mail with items or gold expires within 3 days), a log of the mail you send, and items mailed to your own characters counted in their stock at once.
- Banker: choose a character for all grouped items, or one per group; at a mailbox **Fill mail** puts those items on the Send page (you still press Send).
- Auctions tab: every character's auctions, the ones someone undercut since, sold ones whose gold is on its way, and when each runs out.
- Two weeks of lowest prices per item, drawn on the item page, with the week's trend (also in tooltips) and the hour it is usually cheapest.
- A gold goal (`/gc goal 10000g`), a sale sound (coins, bell or off), a minimap button, a wider window with ten tabs and a taller window on demand (drag the bottom right corner).
- Craft tab: what every recipe your characters know costs and earns (each reagent bought, from a merchant or crafted, whichever is cheaper; sold at the house, to a merchant or disenchanted, whichever pays best), how fast it sells, and a queue across characters with the crafts its reagents need, a shopping list (bags, bank and mail of every character counted) and a shopping scan at the house.
- A pane beside the profession window with Craft buttons for what is queued there; the queue goes down by what lands in your bags.
- Level up: the cheapest skill points from the recipes you know (cost less resale, by skill-up chance), and recipes near your rank you do not know yet.
- Disenchant: what gear disenchants into (classic table, at today's market), gear in your bags worth more disenchanted than sold with a Disenchant next button, and gear on the house listed under its disenchant value.
- All 2,512 WoW Forever recipes ship with the addon (Data\Recipes.lua, from the game's own tables); what a profession window lists wins.

# GoldCandle 0.4.1 beta

- Plug and play: at the first login TSM's groups, rules and history come over by themselves; without TSM, your own flips plus a starter list of 703 items in 8 groups.
- Tuned default formulas: vendor floor = merchant price / 0.95 + 8%, cancel and repost at max(5s, 5% of safe market), gear bought under 60% of safe market, and with TSM's region data, buy only items that sell (sale rate 0.3 and 25 a day for mats, 0.2 and 1 a day for gear).
- Rules saved with the old defaults move to the new ones; changed numbers stay.

# GoldCandle 0.4.0 beta

- One-key daily run: cancel, post, then buy, with a summary of every run.
- A full ledger: what every unit really cost (oldest bought first), the house cut each sale mail names, deposits of listings that did not sell, per character, an item page and CSV export.
- Stock: how long everything on every character has sat, dead and slow stock, and lessons from your own flips that the buy scan follows.
- Settings: rules edited by click, per-item prices and never post / never buy, starter groups without TSM, sortable columns.
- Keeps the realm your data was saved under when WoW Forever names none, and the TSM vendor floor (merchant price / 0.95 + 20%).

# GoldCandle 0.3.1 beta

- Use the documented suffix and bonus fields to compare gear variants, and verify the full item payload before posting from a bag.

# GoldCandle 0.3.0 beta

- Review scan decisions with their quantity, spend, rule limits and price provenance. Stale estimates remain visible for reference.
- Strengthen scan cancellation, quote validation and exact item checks. Buying has per-scan and per-item limits.
- Reconcile collected mail from inbox updates. Store invoice totals and show unmatched sale cost separately from realized profit.
- Preview TSM imports before applying changes. Record Guilded Market migration without replacing the original SavedVariables.
- Keep realm and faction holdings separate and retain the last usable inventory snapshot when a container cannot be read.
- Edit rule values in the addon window and inspect a sample calculation before applying.

This is a beta for WoW Forever 1.60.1. Live auction and mail behavior depends on the exact game build and requires testing alongside other auction addons.
