<p class="eyebrow">FREE · WOW FOREVER</p>
<h1>Download Guilded for WoW Forever</h1>
<p class="lead">Everything is free. Start with the addon. Add the rest only if you need it.</p>

<h2 id="addon" class="step">1. The addon</h2><img class="step-art" src="/images/web/step-addon.webp" alt="" width="160" height="160" loading="lazy">
<p>Required. Guild tools, EP/GP, loot and dungeon runs for WoW Forever. Version <strong>{{GUILDED_VERSION}}</strong>.</p>
<div class="actions"><a class="button" href="https://www.curseforge.com/wow/addons/guilded">Get it on CurseForge <span aria-hidden="true">↗</span></a><a class="button secondary" href="https://github.com/kevincaron28/Guilded/releases/download/v{{GUILDED_VERSION}}/Guilded-v{{GUILDED_VERSION}}-forever.zip">Direct .zip <span aria-hidden="true">↓</span></a></div>
<p><a href="/guide/install/">Install guide →</a></p>
<p>Dungeon runs only? <a href="https://www.curseforge.com/wow/addons/guilded-dungeons">Guilded Dungeons on CurseForge</a> or the <a href="https://github.com/kevincaron28/Guilded/releases/download/v{{GUILDED_VERSION}}/GuildedDungeons-v{{GUILDED_VERSION}}-forever.zip">lighter zip</a>. You need only one of the two: Guilded already records your dungeons.</p>
<p class="small">Release notes and checksums: <a href="https://github.com/kevincaron28/Guilded/releases/tag/v{{GUILDED_VERSION}}">v{{GUILDED_VERSION}} ↗</a></p>

<h2 id="companion" class="step">2. Companion (optional, Windows)</h2><img class="step-art" src="/images/web/step-companion.webp" alt="" width="160" height="160" loading="lazy">
<p>The addon works on its own. The companion sends your saved data to Discord and the website instantly. It is optional: without it, other players’ companions can still carry your dungeon runs and duels to the leaderboards. It is Windows only. Version <strong>{{COMPANION_DIRECT_VERSION}}</strong>.</p>
<div class="actions"><a class="button" href="https://apps.microsoft.com/detail/9N680XX3QFL9">Microsoft Store (recommended) <span aria-hidden="true">↗</span></a><a class="button secondary" href="{{COMPANION_DIRECT_URL}}">Direct .exe (unsigned) <span aria-hidden="true">↓</span></a></div>
<p class="small">Store first: it is listed there as <strong>Guild Sync Companion</strong>. In-game standings need the Discord sign-in in the companion. Windows may warn the first time you open the direct download. The Store can be a release behind while Microsoft certifies a new version; the direct .exe is always the newest. SHA-256: <code>{{COMPANION_DIRECT_SHA256}}</code></p>
<p>On a Mac, Linux or a phone there is no companion button to press. Use the addon above: you still appear on the leaderboards when another player’s companion sends your runs and duels.</p>

<h2 id="discord" class="step">3. Discord bot (optional)</h2><img class="step-art" src="/images/web/step-discord.webp" alt="" width="160" height="160" loading="lazy">
<p>For the person who runs the Discord server. Guilded Lite works right away.</p>
<div class="actions"><a class="button" href="https://discord.com/oauth2/authorize?client_id=1552633893587394590&amp;scope=bot+applications.commands&amp;integration_type=0&amp;permissions=2270826941508694">Add to Discord <span aria-hidden="true">↗</span></a><a class="text-link" href="/officers/">What officers set up →</a></div>

<h2 id="phone" class="step">4. Phone app (optional)</h2>
<p>Guilded for Android: your guild, the leaderboards and raid reminders. On iPhone, open <a href="/webapp/">guildedwow.com/webapp/</a> in Safari and tap <strong>Share</strong>, then <strong>Add to Home Screen</strong> (everything except notifications).</p>
{{PLAY_BADGE}}

<h2 id="questions">Common questions</h2>
<div class="start-help">
<details><summary>Which one do I need?</summary><p>Most players need only the addon. Add the companion on a Windows PC if you want your runs, duels and raid attendance in Discord and on the website after each session. The Discord bot is for the person who runs the server.</p></details>
<details><summary>Windows says it protected my PC</summary><p>The direct .exe is not code-signed, so Windows warns the first time. Choose <strong>More info → Run anyway</strong>, or install the companion from the Microsoft Store, which does not show that warning.</p></details>
<details><summary>How do I update?</summary><p>The CurseForge app updates the addon. The companion updates itself, and it keeps Guilded and Guilded Dungeons up to date while WoW is closed. With the .zip, delete the old <code>Guilded</code> folder and put the new one in its place.</p></details>
<details><summary>I installed the addon and it is not in game</summary><p>Close WoW completely and open it again. The <code>Guilded</code> folder must be inside <code>_forever_\Interface\AddOns</code>. More help is in the <a href="/guide/install/">install guide</a>.</p></details>
<details><summary>When does my data reach Discord?</summary><p>WoW saves addon data when you type <code>/reload</code> or log out. The companion sends it right after.</p></details>
<details><summary>How do I remove Guilded?</summary><p>Delete the <code>Guilded</code> folder from <code>Interface\AddOns</code>, and uninstall the companion from the Windows settings. To erase what was sent, use <a href="/delete-my-data/">Delete my data</a>.</p></details>
</div>
