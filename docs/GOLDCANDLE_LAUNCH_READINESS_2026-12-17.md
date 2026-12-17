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
