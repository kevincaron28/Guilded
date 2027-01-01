# Guilded 10.5.0 release notes

Prepared 1 January 2027. Protocol 2. Checks and ship steps: docs/V10_5_0_RELEASE_ACCEPTANCE.md.

## What's new, for players

- **Raid sign-ups ask first:** signing up a second character tells you which sign-up it replaces, and waits for a second click.
- **Raids with an end time:** officers can type an end and any date, and the raid shows it.
- **Second WoW account:** the Windows companion shows your accounts by character name. It sends nothing from a second one until you press **Add**.
- **Someone joined your group:** the companion tells you who, and copies the `/invite` line to paste in the game.
- **Fixed:** the raid night check finds characters with a first and a last name.
- **Fixed:** a guild's raids no longer come back after you leave it.

## For officers

- **Fair bench:** see who sat out lately before you pick the raid. It is advice only.
- **Who runs which version:** a list in the game, old versions first.
- **Automatic posts on one screen:** `/officer reports posts` shows what is on, with a button for each.

## Les nouveautés, pour les joueurs

- **Les inscriptions demandent d'abord :** inscrire un deuxième personnage dit quelle inscription il remplace, et attend un deuxième clic.
- **Des raids avec une heure de fin :** les officiers peuvent taper une fin et n'importe quelle date, et le raid l'affiche.
- **Deuxième compte WoW :** le compagnon Windows montre tes comptes par nom de personnage. Il n'envoie rien d'un deuxième compte tant que tu n'appuies pas sur **Ajouter**.
- **Quelqu'un a rejoint ton groupe :** le compagnon te dit qui, et copie la ligne `/invite` à coller dans le jeu.
- **Corrigé :** la vérification avant le raid reconnaît les personnages avec un prénom et un nom.
- **Corrigé :** les raids d'une guilde ne reviennent plus après ton départ.

## Pour les officiers

- **Banc équitable :** vois qui a passé son tour récemment avant de choisir le raid. C'est seulement un conseil.
- **Qui utilise quelle version :** une liste en jeu, les vieilles versions d'abord.
- **Les publications automatiques sur un seul écran :** `/officer reports posts` montre ce qui est activé, avec un bouton pour chacune.

## Details

Addon:
- A sign-up that would replace another of your characters names it and asks for a second click. Same for Can't and Lead (#2168).
- The raid night check matches characters with a first and a last name. Before, it matched nobody on WoW Forever (#2168).
- Fair bench on the officers' Raid page: who sat out in the core's last eight raids, and which roles have more sign-ups than places. Advice only (#2116). Needs the new companion.
- "Who runs which version" on Officer, Tools: old versions first, a button to ask the guild, and the names to copy (#2115).
- A guild's raids no longer come back after you leave it. A raid does not end while an item is open. Runs saved by several group members show once. The Groups page names its Post a group button, and `/guilded groups` opens it (#2168).
- Roster, Buff coverage, the bottom message, Crafting's count and the dates on the raid pages are easier to read (#2168).

Companion (new installer and Microsoft Store build):
- Every WoW account on the PC is listed by its characters. A second account is found by itself but sends nothing until you press Add, and Not mine is remembered. First setup asks which account is yours when it finds several (#2169).
- Says who joined the group you lead and copies `/invite Name`, ready to paste. Advanced page, Group invites, turns it off (#2164).
- Carries the fair bench list to officers (#2116). Electron updated (#1918).

Bot and website:
- Raids take an end time and any date, in every place that asks for one (#2089). Core schedules ask morning or evening when it is not clear (#2131). Setup has a switch that keeps open raids to Raid Leaders; it is off.
- A click made before a character was linked no longer replaces an active sign-up of the member's other character (#2168).
- One attendance percentage everywhere, over the raids a member was recorded in (#2163).
- Role grades compare players with their own class, and say so (#2124).
- Automatic posts on one screen, and less to type for officers (#2118). Officer lists answer in French on French servers (#2119).
- The setup reminder reaches every unfinished server once (#2120). A server the owner removed stays removed (#2078).
- For the phone app: open raids, raid supplies, best runs, gank log and guild health (#2156, #2157, #2165, #2166).
- Website: boss times on run pages (#2150), whole names and best runs on player pages, each dungeon once per guild (#2139), every player named on run cards (#2171), "tu" on the French leaderboards (#2128), hidden profiles also hide old spellings (#2138).

Database: 20270517090000_open_raids_leaders_only, 20270518090000_raid_planned_end and 20270519120000_role_grade_class. Each adds one column; the live bot already has them (322d1924 and later).

## Not in this release

GoldCandle 0.9.1 ships beside it with its own notes. Trash Pull and the phone app ship on their own.
