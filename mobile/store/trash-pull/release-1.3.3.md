# Trash Pull 1.3.3 (drafts)

Prepared 26 December 2026. 1.3.2 (build 29) went to Google's review for the closed test that morning; this one follows it with everything
Kevin approved since ("Merge both" and "Merge all", 26 December 2026; "merge everything", 27 December). **Not built and not sent.** Both wait for
Kevin's yes to this version. Dates, the store text and the pictures' order are the ones in [release-1.3.2.md](release-1.3.2.md).

## What is in it

- Heavier hits for each hero, a simpler top bar, and a win screen with your hero in the gear they wear (#1982).
- The big level-up cards in co-op (#1983). In a party of real players nobody slows down: each hero picks behind a shield, two seconds at most (#2011).
- Smoother fights: pictures and sounds load while the home is idle, and online play copes better with an uneven connection (#2011).
- The world board, settings, sign-in, season, codex and Frostfall pages in the home's look (#1984).
- No more white patches in the painted monsters and heroes (#1974).
- The Remove ads price beside the bonus buttons, and the supporter pack, which stays hidden until it is on sale (#1977).
<<<<<<< HEAD
=======
- Calm menus and fight words: nothing swings or shakes any more, and a hero or a fight's card no longer stays invisible now and then (Kevin, 27 December).
>>>>>>> trash-pull-calm-menus
- Wins and losses counted by zone, without names, for the launch numbers (#1976). The bot must have its update first.
- Play Games starts with the app, and Google's Sidekick button has a clear spot (#1989). Sidekick itself is a switch in Play Console.

## Release notes for the public release (Play allows 500 characters per language)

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
Trash Pull 1.3.3: hits you can feel!
• Each hero strikes their own way, with new sounds
• A simpler top bar: your health, the time and the boss
• A new win screen with your hero in their gear
• Smoother fights, with fewer stops
• Co-op gets the big level-up cards, and a shield covers you while you choose
<<<<<<< HEAD
• World board, settings, season and codex redone
=======
• Calmer menus; season, codex and settings redone
>>>>>>> trash-pull-calm-menus
• Fixed: white patches on monsters and heroes
Tell us how the hits feel and sound, and if a fight is ever slow on your phone.
```

### fr-FR, fr-CA

```
Trash Pull 1.3.3 : des coups qui se sentent !
• Chaque héros frappe à sa façon, avec de nouveaux sons
• Barre du haut plus simple : santé, temps et boss
• Un nouvel écran de victoire avec ton héros équipé
• Des combats plus fluides
• En coop, les grandes cartes de niveau, et un bouclier te protège pendant ton choix
<<<<<<< HEAD
• Classement, réglages, saison et codex refaits
=======
• Menus plus calmes ; saison et codex refaits
>>>>>>> trash-pull-calm-menus
• Corrigé : taches blanches sur des monstres et héros
Dis-nous si les coups sonnent bien et si un combat rame sur ton téléphone.
```

## Before it goes out

1. Done: Google approved 1.3.2 on 26 December, and the live bot has #1976. The dates to keep are in [TRASH_PULL_LAUNCH.md](../../../docs/plans/TRASH_PULL_LAUNCH.md).
2. Kevin's yes to building it: **Trash Pull store build** on `main`.
3. Kevin's yes on Sidekick: Play Console > Test and release > Advanced settings > Play Games Sidekick, before the upload.
4. **Trash Pull to Google Play**: `check`, then `draft` for the first bundle with Sidekick (see
   [TRASH_PULL_PLAY_GAMES.md](../../../docs/plans/TRASH_PULL_PLAY_GAMES.md)). `testers` only on Kevin's yes to this version.
5. On a real phone, from Google Play: the new sounds, the Play Games sign-in, Remove ads, a co-op fight with someone, and whether a fight ever stops.
6. The store pictures of the fight show the old top bar. Retake `2-pull.jpg` to `5-level-up.jpg` from this build, on Kevin's yes.
