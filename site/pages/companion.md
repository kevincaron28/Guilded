<section class="community-hero companion-hero" aria-labelledby="companion-title">
<p class="eyebrow">COMPANION · WINDOWS</p>
<h1 id="companion-title">Get the Guilded <em>companion.</em></h1>
<p>A small free Windows app that sends your addon's saved data to Discord and the website, and, once you sign in with Discord, brings standings back to the game.</p>
<div class="actions"><a class="button" href="https://apps.microsoft.com/detail/9N680XX3QFL9">Microsoft Store (recommended) <span aria-hidden="true">↗</span></a><a class="button secondary" href="{{COMPANION_DIRECT_URL}}">Download for Windows <span aria-hidden="true">↓</span></a></div>
<p class="micro">Free · Windows 10 and 11 · Store first: it is listed there as <strong>Guild Sync Companion</strong> · direct download about 120 MB · updates itself</p>
<p class="micro">The Store gets each new version a few days after this site (Microsoft reviews it first). For the newest version right away, use <strong>Download for Windows</strong>: run it over your Store copy, without uninstalling, and it keeps your settings and Discord link.</p>
</section>

<h2 id="android">Android app</h2>

{{PLAY_BADGE}}

The free Guilded phone app: check your guild's raid roster, reserves, loot wishlist and standings, and get raid reminders. Install it from Google Play, open **Guilded** and sign in with Discord. On iPhone, open [guildedwow.com/webapp/](/webapp/) in Safari, tap **Share**, then **Add to Home Screen**. The iPhone web app has everything except notifications.

If you installed an older Guilded app from this website, **uninstall it first**, then install from Google Play.

## Do I need the Windows companion?

- **Addon only:** no. The addon works in game on its own, and your guild shares EP/GP, loot and standings in game without the companion.
- **Leaderboards and your player page:** not required. Your dungeon runs and duels also reach the site through another player's companion (in your group or your guild). Your own companion makes it instant.
- **Linking your characters to Discord, achievements and standings synced with your guild's Discord:** yes, these need the companion to send your saved data.

The companion works on **Windows only**. There is no Mac or Linux version and no browser version.

## Sync with Discord in 3 steps

1. **Get it, Store first.** [Install it from the Microsoft Store](https://apps.microsoft.com/detail/9N680XX3QFL9), where it is listed as **Guild Sync Companion**: it is Store-signed, so Windows shows no warning. No Store on this PC? [Download for Windows]({{COMPANION_DIRECT_URL}}) instead; that link always gives the newest version.
2. **Run it.** Open the app (or the file you downloaded). For the direct download only, Windows may say it "protected your PC": choose **More info → Run anyway** (the installer is free and not code-signed). There is nothing to choose: it installs and opens the companion by itself.
3. **Keep it open.** It starts with Windows and lives in the tray. The companion finds World of Warcraft on any drive, installs or updates the Guilded addon, and picks your guild's Discord server from your in-game guild. After your next `/reload` in WoW (or when you log out) it syncs by itself.

**Signing in with Discord is optional.** Until you sign in, your characters are shown as reported by your PC; press **Sign in with Discord** in the companion to confirm them and unlock Discord messages. Your dungeon runs, world PvP, duels and milestones count from the first sync; badges and achievement posts come once you sign in. **Standings inside the game also need the sign-in:** without it your data is sent, but nothing comes back to the game from Discord.

That's all. The companion **updates itself**: new versions download in the background and install when you quit or restart it, or at once with **Update** in its window.

**Several WoW accounts on this PC?** At first setup the companion asks which one is yours. After that, when Guilded has saved data on another account (WoW1, WoW2…), the companion finds it and shows its characters. Nothing from it is sent until you press **Add**. Someone else plays on it? Press **Not mine** and it is left alone. Later, **See accounts** on the **WoW accounts** line (or **Advanced → WoW accounts**) lets you add one or turn one off. Log in once on a new account and type `/reload` so WoW saves its data.

**Already have Guilded Companion from the Microsoft Store (listed there as Guild Sync Companion)?** This installer replaces it and keeps your settings and Discord link, so you only have one. Prefer the Store? [Get it from Microsoft Store](https://apps.microsoft.com/detail/9N680XX3QFL9) instead: it is Store-signed and the Store updates it (to update right away, choose **Open Microsoft Store** in the companion window).

**Something not working?** Open the companion: the window says in plain words what works and what needs you, with a button for it. For more, choose **Advanced** and press **Repair** (it checks the WoW folder, the addon, your sign-in and the sync, fixes what it can, and says plainly what is left) or **Reinstall the addon**. The [companion guide](/guide/companion/) explains every line of the window, and [Troubleshooting](/guide/troubleshooting/) covers the rest.

**Checking the file yourself.** The SHA-256 of the installer (version {{COMPANION_DIRECT_VERSION}}) is `{{COMPANION_DIRECT_SHA256}}`, and every release lists its checksums in `SHA256SUMS` on the [release page](https://github.com/kevincaron28/Guilded/releases/latest).
