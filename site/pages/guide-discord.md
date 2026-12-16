<p class="eyebrow">OFFICERS · ABOUT 10 MINUTES</p>

# Add the Guilded Discord bot

Guilded’s free Discord bot gives your WoW Forever guild raid signups, EP/GP standings, dungeon and duel
cards and a public guild page, in your own server. The addon works without it: add the bot only if your
guild lives on Discord.

<p><a class="button" href="https://discord.com/oauth2/authorize?client_id=1552633893587394590&amp;scope=bot+applications.commands&amp;integration_type=0&amp;permissions=2269727427783760">Add Guilded to Discord ↗</a></p>

## What it does

| In your server | How |
| --- | --- |
| **Raid signups** with roles, reserves and reminders | `/lead create`, then members click the buttons on the raid post |
| **EP/GP and loot** standings, auctions and history | `/epgp balance`, `/loot bid`, `/lead loot` |
| **Dungeon and duel cards** when a guildmate finishes a run or a duel | Posted by itself once the companion syncs |
| **Leaderboards** for dungeons, duels, PvP and community points | `/leaderboard` |
| **Character links**, nicknames and rank roles from the game | `/character link`, `/mod rankroles set` |
| **A public guild page** and a recruitment listing | `/mod page create`, `/mod recruit set` |

<figure><a href="/images/discord/daily-recap-en.webp"><img src="/images/discord/daily-recap-en.webp" alt="The guild’s daily recap card posted by the Guilded bot (example, sample data)" width="1200" height="630" loading="lazy"></a><figcaption>The daily recap the bot posts in your server (example, sample data).</figcaption></figure>

## Set it up in three steps

1. **Add the bot** with the button above. You need the **Manage Server** permission on that Discord server.
2. **Run `/setup start`.** It asks for the language (English or French), the time zone and the roles, and
   creates the channels it needs. It is safe to run again; `/setup start status:true` shows what is missing.
3. **Move Guilded’s role above the roles it gives** (Server settings → Roles), so it can hand out rank and
   raid roles.

**Guilded Lite** works right away: `/setup start`, `/help`, basic `/raid` signups and `/dungeon group`.
**Addon sync, EP/GP, polls, leaderboards and seasons** unlock once your server is approved. The
[officer guide](/guide/officers/) lists both, and you can ask on the [Guilded Discord](https://discord.gg/YjzFwtP64V).

## Connect the game

- Members [install the addon](/guide/install/). One officer running the [Windows companion](/guide/companion/)
  is enough to bring the guild’s standings, runs and duels to Discord.
- Members link their characters with `/character link`, or by sending the bot their character’s full name
  in a direct message. See [Link your character](/guide/link-character/).

## Questions

**We already use Raid-Helper. Can we keep it?** Yes. Both bots can share a server; Guilded’s EP/GP, loot and
standings come from the addon whatever you use for signups.

**Is it free?** Yes. The hosted bot is free; tips on [Ko-fi](https://ko-fi.com/wowguilded) help pay for hosting.

**How do we remove it?** `/setup uninstall` erases Guilded’s channels and data, then kick the bot.

Next: [Guide for officers](/guide/officers/) · [Raid night](/guide/raid-night/) · [Every command](/reference/)
