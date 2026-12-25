# Trash Pull 1.3.1: the public launch (drafts)

Prepared 23 December 2026 for the launch update (owner, 23 December 2026: "We have to do a major update for release .huge
event etc"). Launch day: 7 January 2027 at the latest, earlier if everything is ready (owner, same day).
1.3.0 (build 26, sent to closed testing on 24 December 2026) is 1.2.0 with the redesign: one-minute fights, the PULL, the new home
and result (#1943). 1.3.1 adds the painted art (#1952) and shows every fight's result on phones with animations off (#1953).
**Nothing here has been typed into Play Console.** The owner reads it and says yes before it is saved, uploaded or released.

## Release notes (Play allows 500 characters per language)

### en-US

```
Trash Pull is out, and it opens with a party!
• Fights of about a minute, with a crowd from the first second
• PULL! One tap drags the horde in and blows it up
• The Great Pull: 18 days, 16 headliner bosses, at your hero's level
• Endless Horde and a weekly crypt with a chest
• AI allies fill the empty seats in co-op
• 7 launch gifts, and prizes for a sign-in streak
More raids, a free season and new events open on their own dates through spring.
```

### fr-FR, fr-CA

```
Trash Pull est sorti, et ça commence par une fête !
• Des combats d'environ une minute, avec une foule dès la première seconde
• PULL ! Une touche attire la horde et la fait exploser
• Le Grand Ménage : 18 jours, 16 têtes d'affiche, à ton niveau
• Horde sans fin et crypte de la semaine
• Des alliés IA en coop
• 7 cadeaux de lancement et des prix pour ta série
D'autres raids, une saison gratuite et des événements ouvrent à leur date d'ici le printemps.
```

## What's new for closed testing (the same 500 characters)

### en-US

```
Trash Pull 1.3.1: new art, and fights that last about a minute!
• New art: shrines, chests, raid grounds, menus and 15 repainted characters
• PULL! One tap drags the horde in and blows it up
• A crowd from the first second, and a boss that lands in the middle of it
• Level-up cards in slow motion, without a pause
• Fixed: the result of a fight could stay invisible with your phone's animations off
Tell us what feels too easy, too hard or slow on your phone.
```

### fr-FR, fr-CA

```
Trash Pull 1.3.1 : nouvelles images et combats d'une minute environ !
• Nouveaux sanctuaires, coffres, décors de raid, menus et 15 personnages repeints
• PULL ! Une touche attire la horde et la fait exploser
• Une foule dès la première seconde, et un boss qui atterrit en plein milieu
• Cartes de niveau au ralenti, sans pause
• Corrigé : le résultat d'un combat pouvait rester invisible sans les animations du téléphone
Dis-nous ce qui est trop facile, trop dur ou lent sur ton téléphone.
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

Real captures of the release build on the test emulator (24 and 25 December 2026, 1080 wide, the phone's status bar cut off), in the
order to upload them, from `screens/launch/`: `1-home.jpg`, `2-pull.jpg`, `3-horde.jpg`, `4-elite.jpg`, `5-level-up.jpg`,
`6-great-pull.jpg`, `7-classes.jpg`. The first and the sixth show the launch event's days left: retake both when The Great Pull
ends. The sixth and seventh show the redone pages of #1955, which came after build 27: the public release needs a later build. The banner at the top of the store page is `feature-en.jpg` and `feature-fr.jpg` (the painted heroes).

## Before the release click

1. Pull requests #1914, #1928, #1943, #1953 and #1952 merged (owner's yes: done 24 December 2026).
2. Build 1.3.1 with the **Trash Pull store build** workflow, upload it to closed testing (owner's yes: 24 December 2026).
3. The owner tries Play Games sign-in and Remove ads on a real phone with that build.
4. Save the store text in [listing.md](listing.md) and the new screenshots (owner's yes).
5. Promote the same build to production; Google reviews it; the owner's yes for the final release.
