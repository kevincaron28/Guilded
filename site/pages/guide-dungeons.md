<p class="eyebrow">PLAYERS · ABOUT 5 MINUTES</p>

# WoW Forever dungeon runs and scores

Guilded records your dungeon runs in WoW Forever: time, bosses, deaths and who was in the group. Each run
earns a dungeon score and can put you, your group and your guild on the public
[leaderboards](/leaderboards/). Nothing to type: play the dungeon.

<figure><a href="/images/discord/dungeon-run-en.webp"><img src="/images/discord/dungeon-run-en.webp" alt="A Guilded dungeon run card: time, score, final boss, deaths and the five players (example, sample data)" width="1200" height="630" loading="lazy"></a><figcaption>A finished run as the bot posts it in a guild’s Discord (example, sample data). The green “+41” is what the run added to a player’s season score, not a score for the run itself.</figcaption></figure>

## Record a run

1. **Install an addon.** [Guilded](/download/) records runs along with the guild tools. Only want dungeons?
   **Guilded Dungeons** is the light version; if both are installed, only one records.
2. **Enter a dungeon with your group.** Recording starts by itself and the run ends on the final boss.
3. **See your result in game** in the Dungeons window (`/gdg`), with your time, score and the season best.

## Find a group

The guild's group finder is the same list in Discord, the phone app and the game:

- **In Discord**, an officer or member posts a group with `/dungeon group`. Each player shows like on a raid sign-up:
  class, character, level, item level, and for a dungeon their timing rating, role grade and runs of that dungeon this season.
  A line under the roles gives the group's average level and item level.
- **Join with a button** (Tank, Healer or DPS). If you have several characters, a private message shows which one joins: change it
  if needed, then press the green **Confirm** button. The answer says you're in, with your character and role. Change it later with **Change character**. A character outside the group's levels, ruleset, faction or Hardcore realm is refused with the reason.
- **On the phone**, the Groups page lists the same groups, your own first, with each player's level and item level.
- **In game**, the Guild groups page (or `/guilded groups`) shows the open groups, with Tank, Healer and DPS to join, Leave, and
  Invite group for the leader. A click in game reaches Discord and the phone with the next companion upload.

## Get it on the leaderboards

An addon cannot reach the internet, so a run travels through a **companion**, the free Windows app:

- With the [companion](/guide/companion/) on your PC, your runs are sent as soon as WoW saves them
  (at logout or `/reload`).
- Without one, your addon hands the run to anyone in your group or guild who runs the companion. One
  companion in the party is enough.
- The run then appears on the [dungeon leaderboard](/leaderboards/dungeons/) and on each player’s page.
  Guilds with the bot also get the run card in Discord.

## How scores work

Every dungeon route has a target time. Matching it gives 200 points; faster scores more (up to 400), slower
scores less (never under 50). A run that skips bosses scores less than a full clear. Only your best run on each
route counts, and your season score adds up your best routes in your level bracket (8 at level 60), so try them
all. The full rules are on the [scoring page](/leaderboards/scoring/).

Seasons follow the game: **Season 2 started with the first raids on 9 December 2026.** Earlier seasons stay
readable in the [archive](/leaderboards/).

## Role grades

Beside the score, each player's run gets a **role grade from 0 to 100**, read from the game's own damage meter. It compares
you with players of the same role in the same dungeon and level band this season (100 is the best): DPS on damage per second
and interrupts, healers on how few deaths the group had, healing per second and dispels, tanks on clear time, group deaths,
their share of the damage taken and interrupts, and every role on how little avoidable damage they took (from Guilded 10.1.0,
once enough runs carry it). What depends on your class (damage, healing, dispels, interrupts and a tank's share of the
damage taken) is compared with **your own class** as soon as enough runs allow it: the class starts to count after 10 of its runs
in a dungeon and counts fully from 20. Paladins and hunters have no interrupt, so that part is left out for them.
Only some druids, priests and warlocks have one (a talent or a pet), so for them it counts only when it raises the grade. Each of
your own deaths costs 5. A run gets an early grade, marked ~, from 10 players of its role in the dungeon and a full one from 20. The grade never changes the score, which stays based on time for the whole group. See the
[role boards](/leaderboards/roles/), `/leaderboard board: Role grades` in Discord, or the Role grades page in the addon.

## If a run is missing

- **Not in game:** check that the addon is enabled and that you killed the final boss.
- **In game, not online:** `/reload`, then check the companion’s **Last sync** line. Without a companion,
  someone in your group or guild needs one.
- **Online, no score:** the run may be over the season’s rules (level range, route). The run page says why.

More help: [Troubleshooting](/guide/troubleshooting/) · [Install the addon](/guide/install/)
