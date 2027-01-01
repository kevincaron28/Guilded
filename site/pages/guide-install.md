<p class="eyebrow">PLAYERS · ABOUT 5 MINUTES</p>
<h1>Install the addon</h1>
<p>Guilded is a free addon for WoW Forever. This page shows where the files go, how to check that the game loaded them, and what to do when it did not.</p>
<div class="note">
<p><strong>Before you start</strong></p>
<ul>
<li>You need World of Warcraft installed, with the WoW Forever game you play.</li>
<li>Close WoW completely before you add or update an addon. The game only reads the AddOns folder when it starts.</li>
<li>On Windows, the easiest way is to let the <a href="/guide/companion/">Guilded companion</a> install the addon for you. It finds your WoW folder, installs Guilded and keeps it up to date. If you use it, skip to <a href="#check">Check that it loaded</a>.</li>
</ul>
</div>
<h2 id="curseforge">Install it with the CurseForge app</h2>
<p>Press <strong>Install</strong> on the <a href="https://www.curseforge.com/wow/addons/guilded">Guilded page</a>, then start WoW.</p>
<figure class="shot-video"><a href="/images/addon/install-steps.gif"><img src="/images/addon/install-steps.webp" alt="How to install Guilded, step by step" width="1080" height="900" loading="lazy"></a><figcaption>The steps in 16 seconds. Click the picture to play them.</figcaption></figure>
<h2 id="steps">Install it by hand</h2>
<ol>
<li><strong>Get the files.</strong> Download the Guilded zip from the <a href="/download/">download page</a>.</li>
<li><strong>Close World of Warcraft completely</strong>, including the game window.</li>
<li><strong>Open your AddOns folder.</strong> In Battle.net, select WoW, open the gear next to Play and choose <em>Show in Explorer</em>. Open the Forever game folder (<code>_forever_</code>), then <code>Interface</code>, then <code>AddOns</code>. If there is no <code>AddOns</code> folder yet, create it.</li>
<li><strong>Extract the zip there.</strong> The result must look like this:<br><code>World of Warcraft\_forever_\Interface\AddOns\Guilded\Guilded.toc</code><br>The <code>Guilded.toc</code> file sits directly inside <code>Guilded</code>, with no second Guilded folder inside it.</li>
<li><strong>Start WoW.</strong> On the character screen, open <strong>AddOns</strong>, make sure <strong>Guilded</strong> is ticked, and tick <strong>Load out of date AddOns</strong> if the game shows it as out of date.</li>
</ol>
<h2 id="check">Check that it loaded</h2>
<p>In game, type <code>/guilded</code>. The Guilded window opens on its Home tab.</p>
<figure><img src="/images/addon/01-home.webp" alt="The Guilded window in game, open on its Home tab" width="778" height="585" loading="lazy"><figcaption>This is what you should see after <code>/guilded</code>.</figcaption></figure>
<p>On your first login, a short setup window also opens by itself. It covers the companion, the Guilded chat tab and a few options. You can reopen it any time with <code>/guilded setup</code>.</p>
<h2 id="dungeons">Only want dungeons?</h2>
<p>Guilded Dungeons is a lighter addon for players who only want dungeon runs and scores. It is on the same <a href="/download/">download page</a> and installs the same way. Its file must end up at <code>Interface\AddOns\GuildedDungeons\GuildedDungeons.toc</code>. One is enough: Guilded already records your dungeons. Both together work too, and Guilded Dungeons then stays quiet.</p>
<h2 id="update">Updating</h2>
<p>With the companion, updates install by themselves. By hand, close WoW, delete the old <code>Guilded</code> folder from <code>AddOns</code>, and extract the new zip in the same place.</p>
<h2 id="problems">It did not work?</h2>
<details><summary>Does it work on other WoW versions?</summary><p>Guilded is made for WoW Forever. In game it also runs on Classic Era, TBC Anniversary, Mists Classic and Retail: get those files on <a href="https://www.curseforge.com/wow/addons/guilded">CurseForge ↗</a>, because the zip on this site is for WoW Forever. The leaderboards on this website count WoW Forever only.</p></details>
<details><summary>Guilded is not in the AddOns list</summary><p>The folder is in the wrong place. Check that it is inside <code>_forever_\Interface\AddOns</code>, not in another game folder such as <code>_retail_</code>, and that <code>Guilded.toc</code> is directly inside <code>Guilded</code>. A zip extracted twice often leaves <code>Guilded\Guilded\Guilded.toc</code>: move the inner folder up one level.</p></details>
<details><summary><code>/guilded</code> does nothing</summary><p>The addon is not loaded. On the character screen, open AddOns, tick Guilded and tick Load out of date AddOns, then log in again.</p></details>
<details><summary>I see a Lua error</summary><p>Install the newest zip from the download page, deleting the old folder first. If the error stays, copy it and use <code>/report bug</code> in your guild's Discord or ask on <a href="https://discord.gg/YjzFwtP64V">our Discord ↗</a>.</p></details>
<p>More fixes: <a href="/guide/troubleshooting/">Troubleshooting</a>.</p>
<h2 id="next">Next step</h2>
<p>See what each page is for in the <a href="/guide/addon-window/">tour of the addon window</a>. The addon works on its own in game. To see your characters and runs in Discord and on the website, install the <a href="/guide/companion/">companion</a>, then <a href="/guide/link-character/">link your character</a>.</p>
<p class="actions"><a class="button" href="/download/">Get the files</a><a class="button secondary" href="/guide/companion/">Get the companion</a></p>
