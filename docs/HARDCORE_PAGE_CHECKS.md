# The Hardcore page: what to look at in game (HC1)

Addon only (`addon/Guilded/Modules/Graveyard.lua`). No bot or companion update is needed.

## Before Hardcore opens (any character)

1. Open the Guilded window and click **Guild**: there is no Hardcore page.
2. Type `/guilded graveyard`: the page opens and says when Hardcore opens.
3. Press **See an example**: made-up names, marked "Example" at the top. Check that names, times and places fit, then **Close the example**.
4. `/guilded lang fr`, then `/reload`, and look at steps 2 and 3 again. `/guilded lang auto` goes back.
5. `/reload` and click **Guild** again: the page is gone.

## From February 4, 2027 (a Hardcore character in a guild)

1. **Guild** has a **Hardcore** page, with your character under Longest alive.
2. Press **Update my time**: your time loses its "+" and matches the game's `/played` line.
3. A guildmate with this version on a Hardcore character shows up within a minute of their login, and you on their page.
4. Let a throwaway level 1 character die: it moves to the Graveyard within a few seconds, with its level, zone and what killed it, on both pages.
5. Somebody who logs in after that death sees it within about two minutes.
6. A guildmate **without** Guilded dies while you are online. This is the one thing that could not be checked outside the game: the client has a guild death message (`HARDCORE_DEATHS`), but its text on WoW Forever is not documented. Expected: their name, level and zone, "cause unknown".
7. `/guilded hardcore off`: your character leaves your page and your guildmates' pages. `/guilded hardcore on` brings it back.

## What the numbers mean

- **Longest alive** is time played, not days since creation. With **Update my time** (the game's `/played`) it is exact. Before that it is only the time Guilded saw, shown with a "+": at least that long.
- A living character is listed only when its player runs Guilded, and leaves the list after 30 days without news or when it leaves the guild.
- A death is listed when a guildmate with Guilded reported it (their own, or one they had heard of), or when the game announced it while a guildmate with Guilded was online. Others are missing.
- Dungeons and raids keep their English names. Zones and creatures are named by the game client of whoever died.
- Each PC keeps the newest 300 deaths; a newcomer receives the newest 60.
