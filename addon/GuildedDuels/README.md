# Guilded Duels

A small duel addon for WoW Forever: it records your duels, keeps a rating that starts at 1000 each season,
shows your record against each player and a card after each of your duels. No setup.

- `/gduels` opens the window: the guild duel ladder (rating, wins, losses, win rate, streak, last duel), your own row,
  a season filter and "my class only". Click a player to see your record against them.
- `/gduels me | top | YYYY-MM | card on|off|test | line on|off | status | carry | companion | lang en|fr|auto`
- A duel is read from the game's own result line ("X has defeated Y in a duel"), in every client language.
  Duels between two guildmates go on the guild ladder; duels with anyone else are kept for the global ladder.
- Get your duels onto the Discord and website duel ladders in 3 steps (`/gduels companion` shows them in game):
  1. Get the free Guild Sync Companion (Windows only) from the Microsoft Store:
     https://apps.microsoft.com/detail/9N680XX3QFL9 (or download it from https://guildedwow.com/companion/).
     In game, the Companion button of the addon's window shows both links ready to copy.
  2. Run the installer. It finds WoW and your guild's Discord server by itself.
  3. Keep it open (it starts with Windows). `/reload` or log out and your duels are sent.
- No companion? A guild duel still counts when your opponent's companion sends it, and your duels with other
  players are handed to a nearby player's companion (`/gduels carry off` stops that).

If the full **Guilded** addon is installed too, Guilded records the duels and this addon stays quiet, so a duel is
never counted twice; `/gduels` then opens Guilded's Duels page. The companion reads `GuildedDuels.lua` as well as
`Guilded.lua` and `GuildedDungeons.lua`.

The duel code is the same as Guilded's (copied by `scripts/build-duels-addon.mjs`).

Francais : resultats de duels, cote qui part de 1000 a chaque saison, bilans face a face et carte de fin de duel,
sans configuration. Classements Discord et web avec le compagnon Guilded gratuit.
