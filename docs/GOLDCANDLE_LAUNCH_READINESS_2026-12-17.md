# GoldCandle launch readiness, 17 December 2026

Kevin asked (17 December): GoldCandle better than TradeSkillMaster (TSM) and Blackthornes Tradeskills, a
simple daily routine that makes a profit, TSM-like customizing (custom prices, operation groups) that is
easy, a profitable default setup, an alt list at the mailbox with a gold and item summary and a sound, and
the GoldCandle companion finished. This builds on the in-game review of the same day
([GOLDCANDLE_INGAME_REVIEW_2026-12-17.md](GOLDCANDLE_INGAME_REVIEW_2026-12-17.md)). Work is in PR 1756.

The comparison uses public pages only (CurseForge descriptions, option names); TSM's own site refuses
automated readers. No code, text, art or sound was copied: the chime was synthesized for GoldCandle.

## Feature comparison

| Need | TSM | Blackthornes | GoldCandle after PR 1756 |
| --- | --- | --- | --- |
| Post, cancel, buy, vendor scans, one click each | Yes | Partly (sell drawer) | Yes, plus the one-key Daily run (cancel, post, buy) |
| Never undercut, never under vendor | Option | No | Always (the house sells the newest listing first) |
| Custom price formulas | Yes | No | Yes, TSM syntax, checked and previewed as you type |
| Custom price sources | Yes | No | Yes (`/gc customprice`, Settings) |
| Operation groups | Yes | No | Rules per group; TSM import brings exact strings |
| Sniper | Yes | Yes | Yes (Buy tab, `/gc snipe`), 100 items per question |
| Shopping lists with a max price | Yes | Yes | Yes (`/gc list`), amount or formula |
| Ledger, resale profit | Yes (Accounting) | Sales tab | Real profit per lot, deposits, house cut, per character, CSV |
| Stock age, dead stock, lessons | No | No | Yes |
| Posting history at the Post step | Partly | No | Yes, on hover |
| Mailbox alt list with roles | Mailing ops | Yes | Yes: flipper, asset manager, banker, profession alts |
| Mail summary with a sound | No | Yes | Yes, with GoldCandle's own chime |
| Gold waiting in mail at login | No | Sale alarm | Yes |
| Bank restock to the post limit | Banking | Yes | Yes (Take to post, `/gc restock`) |
| Macros for each step | Yes | No | `/candle post`, `cancel`, `buy`, `run`, `next` |
| Alts of other WoW accounts | Sync | No | Yes, through the Guilded companion |
| Prices before the first scan | Desktop app | Price API | GoldCandle app prices through the companion |
| Destroying (mill, prospect) | Yes | Yes | Disenchant only. Milling and prospecting need herbs and ores from content Forever may not have; left out until seen in game |
| Guild price sharing | Sync | Yes | Not yet (roadmap GP8) |
| Languages | Many | 6 | English, French |

## Default setup

The defaults are Kevin's TSM "Flipping" profile, tuned by the 11 December audit
(`/mnt/project-files/tsm-audit-2026-12-11/`): floor max(115% cost / 0.95, 85% safe market, vendor floor),
usual max(135% cost, 115% market, 125% vendor floor), highest 300% market, buy max(95% vendor, 75% safe
market), vendor floor = vendor price / 0.95 + 8%, repost threshold max(5s, 5% of safe market), gear buy
60% with region sale-rate gates. New in this PR: the post scan looks past a few commodity units under the
floor (up to half the post limit) instead of keeping the whole stock in the bags, since the house sells
those first. First login imports TSM when it is there, with its exact price strings and custom sources.

## In-game checks still owed

Automated Lua tests cover each feature with a mocked client; none of this was seen in game yet.

1. Settings > Price formulas: edit a formula, see the preview, right-click to clear.
2. Mailbox: the alt list beside the mail frame; click fills Send; right-click sets a role.
3. Open all: the summary card and the chime.
4. Bank: Take to post moves the right stacks.
5. `/candle post` in a macro at the auction house.
6. Buy tab: sniper row on, finds a cheap listing, chimes, buy needs a click.
7. `/gc list mats add <item> 5s 20`, then `/gc list mats`.
8. Post scan with a thin wall under the floor posts at the next price.
9. Companion on a PC with two WoW accounts: Ledger > Alts lists the second account's characters.
10. Login line for gold waiting in mail.

## In-game results, 17 December 2026 (PC, Lebowski Banker, Orgrimmar, GoldCandle from main c61f59db)

Installed by copying `addon/GoldCandle` from main over the 0.5.2 install (0.5.2 kept in
`backups/goldcandle-0.5.2-installed-1717`), client restarted because the TOC gained Formula.lua, Helpers.lua and Sniper.lua.
Loaded with no Lua error. Nothing was bought, posted, mailed or cancelled.

| Check | Result |
| --- | --- |
| 1. Price formulas | Pass. Settings shows "Price formulas (optional, like TSM)"; clicking Floor opens the editor with "The formula reads well."; adding `+ bogus(` shows "Unknown function 'bogus'." at once and removing it returns to "reads well". Preview (drop an item) not tried. |
| 5. `/candle post` | Not run: my permission check blocked typing it because it can post. Owed (Kevin). |
| 6. Sniper | Pass. `/gc snipe` at the auction house: "watching 224 items, 100 per question", then "2 items listed under your buy price. Click to buy."; the Buy row waits for a click (97 Essence of Earth, 99g, under its limit); Skip works; `/gc snipe off` says "Sniper off." The chime could not be heard from here. |
| 7. Shopping list | Pass with rough edges: `/gc list mats add Linen Cloth 5s 20` answers "item 2589 added to mats" (an item id, not its name); `/gc list mats` away from the house says "Open the auction house first." instead of showing the list; at the house it finds 20 Linen Cloth at 22c under the 5s limit and waits for "Buy 20 for 4s 40c", but the row says "for your craft queue" and "Estimated gain -40c", wording from the craft queue. |
| 8. Post scan | Runs and waits for a click per item ("Post 1 · 64s 58c per unit"), 30-day history line on the selected row, "Lowest is under your floor" kept. The thin-wall case was not seen in these 35 items. Stop then Scan again sits on the same button: one extra click restarted the scan. |
| 2, 3, 4, 10 Mailbox, Open all, Bank, login mail line | Not run: the character would have to walk to the mailbox and bank; owed. |
| 9. Companion alts of a second account | Not run: one WoW account on this PC. |

Recheck after PR 1761 (main 01f1dc5e, same session): all four rough edges are fixed in game. `/gc list mats add Linen Cloth 5s 20`
answers "Linen Cloth added to mats."; `/gc list mats` away from the house prints the list ("1 items, run it at the auction house:
Linen Cloth: up to 5s each, 20 wanted"); at the house the row reads "list mats" and the footer "Shopping list cost 4s 40c";
a double click on Stop leaves "Scan stopped" with Scan again, no restart. Mailbox, Open all, bank and the login mail line are
still owed: walking the character there from the auction house failed (interact-to-move did not move it), so a player has to
take Lebowski Banker to the Orgrimmar bank and mailbox.
