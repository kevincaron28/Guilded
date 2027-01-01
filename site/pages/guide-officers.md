<p class="eyebrow">OFFICERS · ABOUT 15 MINUTES</p>

# Officers: run your guild without the spreadsheet

Guilded keeps EP/GP, loot rules, raid cores, signups and your guild's public page in one free
toolkit. Start in game with the addon alone, and add the [Discord bot](/guide/discord-bot/) when your
guild wants signups, standings and polls in its server.

<p class="actions"><a class="button" href="https://discord.com/oauth2/authorize?client_id=1552633893587394590&amp;scope=bot+applications.commands&amp;integration_type=0&amp;permissions=2270826941508694">Add Guilded to your Discord ↗</a><a class="text-link" href="/download/">Addon only? Download it →</a></p>

## Two ways to use it

| Addon only | Addon + Discord bot |
| --- | --- |
| EP/GP, loot, attendance, recipes and dungeon runs, shared with your guild in game | Everything in game, plus raid signups, standings and polls in Discord |
| Nothing to set up outside WoW | Members connect once with the Windows companion |
| [Install the addon](/guide/install/) | Add the bot with the button above, then follow the steps below |

## Lite now, full Guilded after approval

Adding the bot gives your server at least **Guilded Lite** right away and asks for full access by itself.
You do not need to fill in a form.

| Works right away (Lite) | Unlocks after approval |
| --- | --- |
| `/setup start`: language, roles and channels | Addon and companion sync, `/character link` |
| `/help`, `/mod faq`, `/report bug` | EP/GP, loot, raid cores, seasons, attendance |
| `/dungeon group` and basic `/raid` signups | Dungeon leaderboards and your public guild page |
| | Weekly reports, reminders, polls and activities |

**How long does approval take?** When automatic approval is on and there is room, your server has full
Guilded the moment you add the bot, or after a few days of normal use. Otherwise it stays on Lite until
KCaron approves it by hand. The bot's welcome message says when you are on Lite, and the server's owner
gets a private message once it is approved. Hosting space is limited, so approval is not guaranteed. Guilded is free: optional support never buys approval or priority.
Details: [hosted bot guide](/docs/HOSTED_PILOT.html).

## Set up your guild in five steps

1. **Add the bot** with the button above. You need the Manage Server permission. Skip this step if
   your guild only wants the addon.
2. **Run `/setup start`** in Discord. Pick English or French, your time zone, roles and the channels
   you want. `/setup start status:true` shows anything still missing. Move Guilded's role above
   the roles it must give.
3. **Ask members to [install the addon](/guide/install/).** Share
   [guildedwow.com/guide/start](/guide/start/): it walks players through the addon and the companion.
4. **After approval, run the [companion](/guide/companion/)** on at least one officer's PC. Members
   who only use the addon reach Discord through an officer's sync. Members who want their own
   characters linked install it too and choose *Sign in with Discord*.
5. **Go public when you are ready.** Create your guild page with `/mod page create`, then
   `/mod page publish`. Open recruitment with `/mod recruit set`. Publish your dungeon runs with
   `/mod leaderboard`. Share a one-night raid spot with `/raid pug share`.

**How you know it worked:** `/setup start status:true` shows no missing items, and after a member
types `/reload` in game, their character appears in Discord and on your guild page.

## Raid cores and loot prices

Set up a raid core and its GP prices with `/core setup`, `/core edit` and `/core items`. The
[EP/GP and loot guide](/guide/epgp/) explains the rules, and the [raid night guide](/guide/raid-night/)
walks through a full night from signups to loot.

In the Windows companion, **Raid prices** lets officers review editable December slot prices and
turn on the preset for a core. Existing pools keep their rules until an officer changes them.
**Leaderboards** shows raid priority and dungeon scores. Use the current addon and companion for the
in-game pricing flow.

## Everyday tools

| Task | Command |
| --- | --- |
| Plan a raid | `/lead create` · [Raid night guide](/guide/raid-night/) |
| Link a member’s character | `/officer character link` · `/officer character unclaimed` |
| Invite requests and ranks | `/mod invites list` · `/mod rankroles set` · `/officer promotion rule` |
| Reviews of addon data | `/setup import held` · `/setup import apply` |
| Guild bank requests | `/officer bank list` · `/officer bank handle` |
| Polls and activities | `/organize poll create` · `/organize quiz` |

Members do not see `/officer`, `/lead`, `/organize`, `/mod`, `/setup` or `/config`. An officer without
Manage Server does not either: allow the officer role on them in Server Settings → Integrations →
Guilded.

## Already using Raid-Helper?

Keep it. Both bots can share a server. Guilded's EP/GP, loot and standings come from the addon in
game, whatever your guild uses for signups.

## Questions

- **Is it really free?** Yes, for noncommercial use. Tips help pay for hosting and are never required.
- **Can we host our own bot?** Yes: [Host your own bot](/guide/self-host/).
- **Where do we get help?** Read [Troubleshooting](/guide/troubleshooting/), ask on
  [our Discord](https://discord.gg/YjzFwtP64V) or use `/report bug` in your server.

[All commands](/reference/) · [Owner setup notes](/docs/GUILD_OWNER_SETUP.html)
