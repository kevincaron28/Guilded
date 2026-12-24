# Trash Pull 1.2.0: the public launch (drafts)

Prepared 23 December 2026 for the launch update (owner, 23 December 2026: "We have to do a major update for release .huge
event etc"). Launch day: 7 January 2027 at the latest, earlier if everything is ready (owner, same day).
**Nothing here has been typed into Play Console.** The owner reads it and says yes before it is saved, uploaded or released.

## Release notes (Play allows 500 characters per language)

### en-US

```
Trash Pull is out, and it opens with a party!
• The Great Pull: 18 days, 16 headliner bosses and giant hordes, at your hero's level
• Win titles, frames and looks to keep
• Endless Horde: how long can you last?
• Weekly crypt: harder, with a chest
• AI allies fill the empty seats in co-op dungeons and raids
• 7 launch gifts, and prizes for a sign-in streak
More raids, a free season and new events open on their own dates through spring.
```

### fr-FR, fr-CA

```
Trash Pull est sorti, et ça commence par une fête !
• Le Grand Ménage : 18 jours, 16 têtes d'affiche et des hordes géantes, à ton niveau
• Des titres, des cadres et des allures à garder
• Horde sans fin : tiendras-tu longtemps ?
• Crypte de la semaine, plus dure, avec un coffre
• Des alliés IA prennent les places libres en coop
• 7 cadeaux de lancement et des prix pour ta série
D'autres raids, une saison gratuite et des événements ouvrent à leur date d'ici le printemps.
```

## What opens when, with no further upload

| Date (2027) | What opens |
| --- | --- |
| Launch day (7 January) | The Great Pull (18 days), Endless Horde, weekly crypt, AI allies, raid 1: The Searing Depths |
| 25 January | Raid 2: Obsidra's Roost, and Horde Weeks (15 days) |
| 9 February | Season of Frost, the codex and four new weapons, Frostfall |
| 23 February | Raid 3: The Hollow Crown, and the Frost Crypt event |
| 9 March | Raid 4: The Sunken Court, keyed dungeons, Tidebreak |
| 23 March | The Key Cup, to 5 April |
| 6 April | Season of Embers, to 3 May, with Ember Night from 20 April |

The dates are in the game (`mobile/src/game/events.ts`, `mobile/src/game/unlocks.ts`) and in `site/trash-pull-calendar.json`, which
a phone reads when it is online. Changing that file moves a date without a Play upload. **To launch on another day**, change
`great-pull-2027`'s start in both `events.ts` and the calendar file before the build (a test keeps them equal); it keeps its 18 days.

## Pictures

Real captures of the 1.2.0 release build on the test emulator (23 December 2026, 1080 wide, the phone's status bar cut off), in the
order to upload them, from `screens/launch/`: `1-home.jpg`, `2-great-pull.jpg`, `3-horde.jpg`, `4-elite.jpg`, `5-classes.jpg`,
`6-cards.jpg`. They replace the four from the first test version (old drawings, old logo). The first two show the launch event, and
the second shows its dates: retake them if launch day moves, and take both down when The Great Pull ends. The banner at the top of
the store page is `feature-en.jpg` and `feature-fr.jpg` (the painted heroes).

## Before the release click

1. Pull request #1914 merged (owner's yes).
2. Build 1.2.0 with the **Trash Pull store build** workflow, upload it to closed testing (owner's yes).
3. The owner tries Play Games sign-in and Remove ads on a real phone with that build.
4. Save the store text in [listing.md](listing.md) and the new screenshots.
5. Promote the same build to production; Google reviews it; the owner's yes for the final release.
