# Guilded 9.5.10 release notes

Published 3 December 2026. Protocol 2, WoW Forever only. Companion and addon changes; the bot changes since 9.5.9 are already live. This release adds no database migration of its own.

Real-client checks: docs/V9_5_10_RELEASE_ACCEPTANCE.md.

## Companion

(#1334, #1340)

- When the bot refuses one part of a large upload split into several, the companion no longer shows "synced". It says what was not accepted and why, and sends it again at the next upload.
- Only the rows of accepted parts are marked as sent, so refused dungeon runs are not lost.
- A PC with no Discord sign-in now gives the addon the bot's duel check code.

## Addon

Guilded and Guilded Dungeons where they share the code (#1336, #1340, #1326):

- Ready to promote lists new members who are still in the Alt rank in their own section, "move to Initiate". Alts of established members are left alone.
- Duel records carry a proof, also when a nearby player's companion sends them. With it, a duel sent by a PC with no Discord sign-in counts at once; without it (older versions) it stays held.
- Season details show "Party too small" for a run Season 2 does not rank.

## Bot and website (already live)

- Raid boss kills on the public board need the guild's own characters and a known or owner-approved boss; officers can void and restore kills (#1332).
- Easier public leaderboard proof, a Race to 60 page, and officer and owner tools to hide names and void runs (#1337).
- Guilds not on Guilded can appear on Race to 60 and in the guild directory from their Blizzard roster (#1340).
- Everyone in a raid core gets a Raider role, and each core has its own officer role and private channel (#1338).
- Members can hide their guild bank donations, and officers can hide a bank log name (#1327).
- Season 2 scoring and dungeon rules set (#1326).
- A database failure now shows in the bot's health check and error reports (#1333).
- The website uses less of its daily request limit (#1335).

## Phone app 0.8.0

Its own version: the Android app is on Google Play (#1306), with one ad banner and a consent choice where required (#1329).
