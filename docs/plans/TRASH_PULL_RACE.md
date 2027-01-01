# Trash Pull: the weekly crypt race

Built 1 January 2027 as drafts, on the shop's branch (#2146). Kevin, 26 December 2026: "Plan it for Feb 2"; 1 January 2027: "do alll the plans". Nothing is
merged, sent to Google or switched on: each is his own yes. Why this race: "Can Trash Pull be a competitive game?" and [TRASH_PULL_ROADMAP.md](TRASH_PULL_ROADMAP.md).

## The rules

- One crypt a week, from Monday 10:00 UTC like the daily crypt, with one class for everyone and never the class of the week before.
- Practice is free. Ten tries count, and the best three are added up. A try is used from the moment it begins.
- Every player takes part, with the game's own online account. No Discord.
- One world board of 50, friends marked, and my own place under it.
- Prizes are titles: **Crypt Racer** for three scored tries in a finished week, **Crypt Champion** for the first three places. Never embers, gold or gear. The
  week's first finished crypt still pays its usual chest, race or practice.

## The bot (`src/services/trash-pull-race.ts`, over the hub's socket)

| The phone sends | The bot answers |
| --- | --- |
| `race` | `race`: the week's seed and class, when it ends, my tries, best three, total and place, the board, and last week's place |
| `race-go` with the game's engine version | `race-go`: the try's id, or `race-no` and why (`closed`, `version`, `tries`) |
| `race-run` with the try's id and the log | `race-end`: the score, or why not (`invalid`, `copy`, `clock`, `late`), then a fresh `race` |

- The crypt is drawn when the first phone asks after Monday 10:00 UTC, at random, so nobody can play it early.
- The bot replays each log with the weekly crypt's harder numbers and keeps its own score. A log is replayed once; the same try sent again gets the same score.
- A run that opens with the same twelve turns as another scored run of the week is refused, and so is one longer than the time since its try began.
- Eight weeks are kept. Deleting the online account deletes a player's tries and results.
- Two locks: `TRASH_PULL_RACE=on` on the server, and no race before Monday 8 February 2027. Phones show the race only when the bot says it is open.

A program that plays by itself can't be fully stopped, which is why the prizes are looks only.

## To open it, in order, each on Kevin's yes

1. The shop (#2146) first: the race is built on it.
2. The bot's part, with its database tables, and a bot update.
3. The game's part, in the next version sent to Google.
4. The privacy page and Play Console's Data safety form (below), before the first race.
5. `TRASH_PULL_RACE=on` on the server, before Monday 8 February.

Then, after two races: how many players came back for the second week? If enough did, a season ladder adds the weeks together.

## Words for the privacy page (`site/pages/trash-pull-privacy.md`, and its French page)

> **The weekly race.** If you start a race try, the game sends guildedwow.com the run's moves and the cards you chose, so the server can replay and score it. Your
> account's name and tag, your total and your place then show to every player on the week's board. Race results are kept for eight weeks, and deleting your
> online account deletes them. Practice runs are never sent.

> **La course de la semaine.** Si tu commences un essai, le jeu envoie à guildedwow.com les mouvements de la partie et les cartes choisies, pour que le serveur la
> rejoue et la note. Le nom et le numéro de ton compte, ton total et ta place sont alors visibles par tous les joueurs au classement de la semaine. Les résultats
> sont gardés huit semaines, et supprimer ton compte en ligne les supprime. Les entraînements ne sont jamais envoyés.

Data safety form: "App activity, other actions" also covers race scores, and the name is now shown to other players outside friends and parties.
