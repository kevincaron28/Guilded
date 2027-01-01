<p class="eyebrow">PLAYERS AND OFFICERS</p>

# Troubleshooting

Find the line that matches what you see and open it. Most problems have the same first fix: WoW saves addon data only
when you type `/reload` or log out. Type it once, let the [companion](/guide/words/#companion) sync, then look again.

**Jump to:** [Players: the addon](#addon) · [the companion](#companion) · [characters and dungeon runs](#characters) ·
[Officers](#officers) · [Still stuck?](#stuck)

<h2 id="addon">Players: the addon</h2>

<details><summary>Guilded is not in the game’s AddOns list</summary><p>Close WoW completely. Check that the files sit at <code>_forever_\Interface\AddOns\Guilded\Guilded.toc</code>, with no second Guilded folder inside the first. Start WoW again. <a href="/guide/install/">Install the addon</a> shows every step.</p><p><strong>You should see</strong> Guilded in the AddOns list of the character screen.</p></details>
<details><summary>It is in the list, but /guilded does nothing</summary><p>On the character screen, open AddOns, tick <strong>Guilded</strong> and tick <strong>Load out of date AddOns</strong>. Then log in again.</p><p><strong>You should see</strong> the Guilded window on its Home page.</p></details>
<details><summary>The game shows an error or a blocked-action message</summary><p>Type <code>/guilded diag</code>, copy the text and send it with <code>/report bug</code> in your guild’s Discord. Installing the newest version often fixes it, so check that first.</p></details>
<details><summary>The minimap button is gone</summary><p>Type <code>/guilded minimap show</code>. <code>/guilded</code> always opens the window, with or without the button.</p></details>
<details><summary>My profession list is empty</summary><p>Open your profession window in game and wait until it has finished loading. Guilded reads it at that moment.</p></details>

<h2 id="companion">Players: the companion</h2>

<details><summary>I can’t find the companion on my PC</summary><p>It may be running already. Press the small arrow beside the Windows clock to see the hidden icons, or open <strong>Guilded Companion</strong> from the Start menu.</p></details>
<details><summary>World of Warcraft not found</summary><p>Press <strong>Choose folder</strong> and pick the World of Warcraft folder that holds <code>_forever_</code>. In Battle.net, the gear beside Play, then <em>Show in Explorer</em>, opens it.</p><p><strong>You should see</strong> the World of Warcraft line turn green.</p></details>
<details><summary>Last sync does not change</summary><p>Type <code>/reload</code> in game, then press <strong>Sync now</strong>. If it still fails, <strong>Advanced → Activity</strong> shows the reason.</p><p><strong>You should see</strong> the Last sync line in green, with the time.</p></details>
<details><summary>A line is red or amber</summary><p>Press the button beside it. If that isn’t enough, open <strong>Advanced</strong> and press <strong>Repair</strong>.</p></details>
<details><summary>Sign in with Discord does not finish</summary><p>The browser window can hide behind the companion. If you closed it, press <strong>Cancel</strong>, then <strong>Sign in with Discord</strong> again. Discord sometimes sends an email to confirm a new location: accept it first.</p></details>
<details><summary>It says I am not in a server that uses Guilded</summary><p>Join your guild’s Discord server first (an officer has the invite), then sign in again.</p></details>

<h2 id="characters">Players: characters and dungeon runs</h2>

<details><summary>My character is not linked</summary><p>Send the Guilded bot your character’s <a href="/guide/words/#full-name">full name</a> in a Discord direct message, or type it in your server’s guild-invite channel. <code>/character list</code> shows what is linked. <a href="/guide/link-character/">Link your character</a> has every way to do it.</p></details>
<details><summary>A link still waits to be confirmed</summary><p>A link made from a name is confirmed at the next <a href="/guide/words/#sync">sync</a> that shows the character in the guild. Ask an officer to type <code>/reload</code> with their companion open.</p></details>
<details><summary>A dungeon run is missing in game</summary><p>A run is recorded when the addon is on and the final boss dies. <code>/guilded dungeon</code> says why a run it received does not count yet.</p></details>
<details><summary>A run is in the game but not on the website</summary><p>Type <code>/reload</code>, then check the companion’s Last sync line. Without a companion, someone in your group or guild needs one: one is enough for the whole group.</p></details>
<details><summary>A run is on the website without a score</summary><p>Open the run: its page says why. The usual reasons are a player outside the level range, or a dungeon with no target time yet. <a href="/guide/dungeons/">Dungeons and scores</a> has the rules.</p></details>
<details><summary>The standings in game look old</summary><p>They come back through a companion. Press <strong>Sync now</strong>, wait for green, then type <code>/reload</code>.</p></details>

<h2 id="officers">Officers</h2>

<details><summary>Raid data is not in Discord</summary><p>An officer types <code>/reload</code> and lets the companion sync. Then look at <code>/setup import held</code>: entries that wait for your review are listed there with the reason. Don’t give the points a second time before you have looked.</p></details>
<details><summary>The bot stays silent or can’t post</summary><p><code>/setup start status:true</code> shows what is missing in the setup, and <code>/setup system permissions</code> shows the channels where the bot has no right to write.</p></details>
<details><summary>The bot doesn’t give roles or change nicknames</summary><p>In Discord, open Server settings → Roles and drag Guilded’s role above the roles it must give. Discord never lets a bot touch a role above its own, or the nickname of the server’s owner.</p></details>
<details><summary>An officer doesn’t see the officer commands</summary><p>Without the Manage Server permission, they are hidden. Allow the officer role in Server settings → Integrations → Guilded.</p></details>
<details><summary>Commands say that they need approval</summary><p>Your server is on <a href="/guide/words/#lite">Guilded Lite</a>. The <a href="/guide/officers/">officer guide</a> lists what works now and what opens after approval.</p></details>
<details><summary>A character has no owner in Discord</summary><p><code>/officer character unclaimed</code> lists them, and <code>/officer character link</code> gives one to a member.</p></details>

<h2 id="stuck">Still stuck?</h2>

1. In the companion, open **Advanced** and press **Copy support report**. For the addon, type `/guilded diag` and copy the text.
2. Send it with `/report bug` in your guild’s Discord, or ask on [our Discord ↗](https://discord.gg/YjzFwtP64V). Say what you did
   just before, and what you expected to see.
3. Is everything down? [Service status](/status/) shows whether the problem is on our side.

Next: [Words used in Guilded](/guide/words/) · [Setup help prompts](/docs/AI_SETUP_HELP.html)
