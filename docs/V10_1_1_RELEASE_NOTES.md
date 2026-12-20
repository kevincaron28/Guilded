# Guilded 10.1.1 release notes

Prepared 20 December 2026. Protocol 2, WoW Forever only. Migrations 20270508120000_core_members_only, 20270509120000_invite_in_guild, 20270510120000_release_cleanup and 20270511120000_dungeon_post_cleanup (each adds columns with defaults; #1779 and #1780 are already live, so their two are applied). The Guilded, Guilded Dungeons and Guilded Duels addons are unchanged since 10.1.0; their version follows the shared number, so a /reload after updating is enough.

Checks and ship steps: docs/V10_1_1_RELEASE_ACCEPTANCE.md.

Companion:
- GoldCandle sees the characters of your other WoW accounts on this PC. WoW keeps saved data per account, so GoldCandle on one account never saw the others. About every 30 minutes, when GoldCandle is installed, the companion reads every other account's GoldCandle data and writes what GoldCandle needs (gold, level, professions, what each character holds) into `AddOns\GoldCandleData\Accounts.lua`, with the names of characters GoldCandle never saw. GoldCandle 0.6.0 and later merge them at login, marked as another account's: they count in stock, Ledger > Alts and the mailbox list. Nothing leaves the PC. The companion log says "GoldCandle: N characters of your other WoW accounts added" (#1756).
- The companion's log names a house as "US PvP" or "EU RP-PvP" (#1756).

Bot, already live (17 December 2026, 17:24 UTC deploy), found in the 17 December alliance raid test on the two private test servers:
- Alliance raids: when a host player says Can't come and a partner player moves off the waitlist, the host's own post shows the partner as signed up too. The host post was drawn before the move (#1762).
- A raid post whose raid has a Discord event no longer shows its title as a raw `[⚜️ Raid](url)`: Discord does not render a masked link whose text holds an emoji, so the emoji now sits outside the link, and a title with its own emoji keeps a plain heading with a small "Discord event" link under it (#1764).
- The quick setup (⚡) reply no longer stays on "Working on it". In French on a new server the last screen came to 6,003 characters, over Discord's 6,000 limit, and the refusal was swallowed; the checklist now gives way, the final screen falls back to the click's own reply, then a short text reply, and every refusal is logged (#1765).
- New member journey: working jump links on the guides, the automatic install answer describes today's companion, guide links point to live pages (#1763).

Bot, with this deploy (merged 18 to 20 December; check the live commit first, a PC session may have deployed some of them):
- The public leaderboards stop timing out once hundreds of guilds are listed: 632 guilds overflowed the shared 500-entry cache, so each visit reloaded every guild (25 to 36 s; the website gives up after 17 s). Guild entries have their own cache, warm-ups never overlap and run every 10 minutes. The bot's memory limit goes from 560 MB to 1.5 GB: it ran out on 17, 18 and 19 December (#1775).
- Community points: one shared weekly game ceiling (125 per member and week) over every game source; gaming nights and challenges take an optional game tag; PoE 2 earns by Discord activity; boards show the split per game (#1773).
- A post for a deleted channel, a server the bot left or a post with no channel stops at the first answer instead of retrying for a day; a deleted channel is cleared from the server's settings and the owner is told once; one permission list for every invite link (#1771).
- Battle.net sign-ins: the accounts page shows each listed character's realm and whether it is confirmed, linked or not linked yet; matching also tries realm and name (#1769).
- The raid boss kill card has its 24 paintings (Barrow Deeps and its 8 bosses, Onyxia, Hyjal Summit and its 13 bosses) instead of the marked placeholders (#1770).

Bot, merged 20 December (#1777 to #1780 already live since the 20 December deploys; #1781 and #1782 come with this one):
- Levels: an old relayed copy of a guildmate can no longer lower a saved level, so the daily recap stops showing a false "+22 levels" (#1777).
- Nicknames: no brackets when the member's own name already shows the character (#1778).
- Raid cores: a "Members only" switch in `/core edit` hides the core's category, signups and roster channel from the rest of the guild; off by default (#1779).
- Guild invites: a member whose character is already in another guild gets one message to leave it first, and the request clears itself after 2 days; officers can dismiss it at once (#1780).
- Release posts: once the new release post is up, the bot removes its own older posts for the same product from that channel, so only the latest shows. Pins and people's messages are never touched. On by default; officers turn it off with `/officer reports posts release-cleanup:false` (#1781).
- Dungeon runs channel: an optional cleanup of ordinary run posts after 14 days, so records stay easy to find. Records, challenges, personal bests and pins are kept. Off by default: `/officer dungeon announce cleanup:true` (#1782).

GoldCandle 0.6.1 beta (its own CurseForge project 1856816, uploaded beside 10.1.1): a click on a Profit or Level up row only picks it, and the Queue buttons queue the pick; Level up opens on the profession whose window is open; GoldCandle moves beside the profession window while it is open; Shopping says which queued crafts need each material and Clear queue asks for a second click (#1772, #1774). Full list since 0.5.2: docs/curseforge/GOLDCANDLE_0_6_1_CHANGELOG.md.

Phone apps (Google Play, built 19 December from main, mobile code unchanged since): Guilded app 1.2.0 (versionCode 40, run 50482836454) and Trash Pull 0.12.0 (versionCode 22, run 50482838035).

Store: 10.1.1.0 once the earlier submission passes certification (the companion changed).
