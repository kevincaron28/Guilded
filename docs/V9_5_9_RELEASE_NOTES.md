# Guilded 9.5.9 release notes

Published 30 November 2026. Protocol 2, WoW Forever only. Addon changes; the companion and the bot only change their version number. No database migration.

Real-client checks: docs/V9_5_9_RELEASE_ACCEPTANCE.md.

## Addon

Guilded and Guilded Dungeons (#1321):

- Guilded sends its addon messages more slowly (2 a second instead of 4), and 1 a second for 30 seconds after a login or /reload.
- The game's "The number of messages that can be sent is limited" line shows once per back-off instead of once per refused message, when the refusal follows a Guilded message.
- /guilded diag records what Guilded and other addons sent in the 10 seconds before a refusal. This record is meant to show the real cause, which is not proven yet.

## Companion

- Version 9.5.9, no functional change.
