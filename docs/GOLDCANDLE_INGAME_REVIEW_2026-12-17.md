# GoldCandle in-game review, 17 December 2026

Tested on Kevin's PC in WoW Forever (client 1.60.1) on Lebowski Banker (level 1, Orgrimmar, PvP realm) with GoldCandle 0.5.2 from the 10.1.0 release worktree and the Guilded companion 10.1.0. TradeSkillMaster, Blackthornes Tradeskills and Auctionator are installed beside it. The competitor review below is from their file names, slash commands, option names and locale strings only; no code, text or art was copied.

## What was checked

| Check | Result |
| --- | --- |
| Addon loads, no Lua error window (`/console scriptErrors 1`) | Pass. Note: GoldCandle and Guilded were turned off for this character in AddOns.txt; turned on for the test (backup `AddOns.txt.bak-1017`). |
| Companion fills in app prices (GP5) | Pass: companion log "GoldCandle prices filled in (US pvp, 7676 items)", `GoldCandleData\Prices.lua` written. |
| `/gc market` (GP6) | Pass: "GoldCandle app prices: US PvP, Horde, 7676 items, from 2 h ago." |
| Post tab, Post scan at the auction house | Pass: 35 bag items priced, "6 to do, 0 done, 32 kept, 0 failed". Nothing was posted. |
| Prices filed under the faction (#1728) | Pass: SavedVariables holds "PvP - Horde", no "Neutral" key. |
| Craft tab without a profession | Pass: "No recipes yet. Open each profession window once on each character". The Craft tab with a profession window open was not run (the banker has no profession; Holyroller has GoldCandle turned off). |
| Cancel tab | Pass: says "Open the auction house to scan" away from it. |
| Groups tab, Group my flips only there | Pass. |
| Ledger: 30-day profit, character button after the tabs | Pass (305g profit, In 419g, Spent 248g). |
| Ledger > Alts | Works, but see rough edge 2. |
| Alt price chart, Sell junk, Daily run | Not run: the chart needs a held key over a tooltip, Sell junk sells items, the Daily run posts and buys. |

## Bugs found

1. **Help lines lose text.** WoW reads "|" followed by a letter as an escape code, so `/gc market pvp|normal|rp|rppvp [us|eu|kr|tw]` printed "pvp ormalpppvp [us|eurw]" ("|n" is a new line, "|r" ends a colour, "|t" and "|k" are texture and hyperlink codes). Same in 15 Guilded, Dungeons and Duels help lines (for example `/guilded officer add|remove` printed "addemove"). Fixed in the polish PR (branch `claude/addon-help-pipes`): those strings write "||" now, with a test that fails on any new one.
2. **Ledger > Alts shows one character.** It lists only Lebowski Banker (27g) while the window's top line says 379g. Characters where GoldCandle is turned off never report, so the Alts view and the gold total disagree. Suggest: say "characters with GoldCandle on" under the list, or fill gold from the Guilded addon's character data when GoldCandle is off there.
3. **Companion log spelling:** "US pvp" in the companion log, "US PvP" in game. Cosmetic.
4. `/gc` is also WoW's guild chat shortcut when GoldCandle is not loaded: on a character with GoldCandle off, `/gc market` posts "market" in guild chat. Worth a line in the README ("turn GoldCandle on for this character first").

## Compared with TradeSkillMaster, Blackthornes Tradeskills and Auctionator

Ranked by value to someone who sells on the auction house every day.

1. **Sniper (live new-cheap-listing watch)** — TSM Sniper, Blackthornes Snipe. GoldCandle's Great deals come from whole-house scans only. Idea: a Watch mode on the Buy tab that rescans the newest listings every few seconds and flags only new ones under the buy rule.
2. **Shopping lists with a max price** — all three. Idea: a wishlist group plus "scan my list", import and export of a name list.
3. **Posting history at the Post step** — Auctionator, TSM Accounting. The ledger already has it; show "last posted at X, sold N of M" under each Post row. Small.
4. **One-step macros** — Auctionator's cancel-undercut and post commands. Idea: `/gc cancel` and `/gc post` so the Daily run's steps can be key-bound. Small.
5. **Destroying (mill, prospect, disenchant from bags)** — TSM, Blackthornes. Reuse the Disenchant tab's next button.
6. **Bank moves (to bags, to bank, restock to N)** — TSM Banking, Blackthornes. Medium.
7. **Login summary of gold waiting in mail** — Blackthornes sale alarm. Small.
8. **Guild price sharing** — Blackthornes, TSM Sync. Large; fits Guilded (already on the roadmap as GP8, waiting on Kevin).
9. **Crafting extras:** cooldown tracking, "used in" tooltip, restock-to-N per recipe. Each small.
10. **Custom price formulas** — TSM. Large; on GoldCandle's own roadmap.
11. **More languages** — Blackthornes has de, es, ru, zh, fr; GoldCandle has en and fr.

Where GoldCandle is already ahead: the one-key Daily run (cancel, post, buy in one flow), a deeper ledger (real profit with costs, deposits of unsold listings, 7-day, 30-day and all-time), stock age and dead-stock flags, final-price checks and spend limits, TSM import, a 703-item starter list, the companion's app prices for every item before the first scan, and the alt overview of mail and auctions.

## What a simple daily profit routine still needs

- The Daily run already does cancel, post and buy with one key. What is missing for "I'm sure to make a profit": a one-line result at the end ("posted 12, bought 4 for 230g, expected profit 410g"), the login mail summary (item 7) and posting history on the Post rows (item 3), so a bad price is visible before Post is pressed.
- Turn GoldCandle on for every character that sells, so the ledger and Alts views see all of them (rough edge 2).
