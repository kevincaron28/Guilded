# Guilded 9.6.4 release notes

Prepared 9 December 2026. Protocol 2, WoW Forever only. The Ready to promote follow-up after 9.6.3, and the alert routing fix. No database migration.

Checks: docs/V9_6_4_RELEASE_ACCEPTANCE.md.

## Addon

- A dismissed "N ready to promote" alert stays dismissed after combat and /reload. Only a reading out of combat can change it, and only someone newly ready brings it back (#1551).
- The in-game rank ladder: Member -> Veteran (level 60 and 30 days in the guild) and Veteran -> Raider (level 60 and on a raid core's roster). A step is offered only when the guild has a rank of that name above the member, and the row reads "Name -> Veteran" (#1551).
- Mute ranks (Mute, Muted, Muet, Muette, Silenced) are never promoted and, like Alt, are skipped on the way up, so Initiate can be the lowest rank (#1551).
- One-key promote: Ctrl+Shift+P promotes the next member through the GuildedPromote macro (Alt+Shift+P or Ctrl+Alt+P when Ctrl+Shift+P is taken; your own binding in Key Bindings > Guilded wins). New members in the Alt rank are included. The panel's bottom line names the key and the next person (#1551).
- Panel fixes: "Nobody is ready to promote yet" is its own line, and the copy popup opens below the panel (#1551).
- Guilded Dungeons and Guilded Duels: version only.

## Companion

- Passes the bot's promotion steps to the addon (#1551).

## Bot

- The promotion feed carries an optional `steps` list (older addons ignore it); the Discord promotion list, the weekly post and Initiate -> Member's 3 hours of voice are unchanged (#1551).
- Error, bug and ops alerts go to the owner's server only (#1552).
