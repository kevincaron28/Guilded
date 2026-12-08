# Guilded 9.6.3 release notes

Prepared 8 December 2026. Protocol 2, WoW Forever only. Addon and companion catch-up: everything merged for them since 9.6.2. The bump adds no database migration; the bot parts are already live.

Checks: docs/V9_6_3_RELEASE_ACCEPTANCE.md.

## Addon

- Ready to promote scrolls: all sections sit in one scroll frame instead of hiding members behind "+N more" lines; the header with Promote next stays in view and waiting members are capped at 60 (#1536).
- In-game raid events: the description starts with the Discord start time on the creating PC's clock and its UTC offset, plus the realm hour, because WoW Forever's realm runs on US Central (#1529).
- The event creator's automatic Confirmed is no longer sent to Discord; after an officer's calendar sync, your own game answer follows your Guilded answer; members who can't come are known to the addon (#1535).
- Open raids: the Sign-ups page shows the loot method and the leader, with a Lead button and `/guilded signups lead N` (#1510).
- Sign-up counts split DPS into melee and ranged; French uses the English game terms Heal, PvP, melee and range (#1517).
- Guilded Dungeons and Guilded Duels: the same French wording.

## Companion

- When signed in, the companion sends a summary of the GoldCandle ledger (per-item buys, sales and profit over 90 days, the newest 200 rows, gold per day; no other players' names) when that file changed (#1505).
- Passes who can't come to the addon (#1535).
- Build-tool audit fixes: cross-spawn patched, tar 8.1.4 for electron-builder (#1521).

## Bot, website and phone

- Already live: open raids (#1510), raid sign-up fixes (#1517, #1525, #1535), GoldCandle in Discord (#1505).
