<p class="eyebrow">SERVER OWNERS · FOR THE TECHNICAL</p>
<h1>Host your own bot</h1>
<p>Most guilds should use the free hosted bot: <a href="/guide/discord-bot/">add it to your Discord</a> and run <code>/setup start</code>, with nothing to install or pay for. Host your own copy only if you want full control of the bot and its data, or your server cannot get a hosted spot.</p>
<h2>What you need</h2>
<ul>
<li><strong>A Discord bot application</strong> that you create in the Discord Developer Portal. It gives you the bot token.</li>
<li><strong>A small Ubuntu server</strong> that stays on. The guides use an Oracle Cloud Always Free server.</li>
<li><strong>A PostgreSQL database</strong> to store your guild's records, for example a free Neon database.</li>
<li><strong>A web address (hostname)</strong> that you control, pointed at your server, for the guild page and the companion.</li>
<li><strong>A way to open a command window on the server (SSH)</strong>, and a private place to keep your secrets.</li>
</ul>
<p>You do not need to write code. You create a few accounts, choose settings and paste commands. Plan an unhurried first session: account checks, server capacity and web address changes can take a while, and once those are ready the install itself takes about 30 minutes.</p>
<h2>The main steps</h2>
<ol>
<li>Create the Discord bot and invite it to your server.</li>
<li>Create the Ubuntu server, the PostgreSQL database and the web address.</li>
<li>Connect to the server and install the Guilded release that matches your addon.</li>
<li>Fill in the settings and pass the setup check.</li>
<li>Run <code>/setup start</code> in Discord, then connect one officer and one member with the companion.</li>
</ol>
<p><strong>Keep your secrets private.</strong> Never paste the bot token, the database connection string or your SSH key into Discord, screenshots, AI chats or GitHub issues.</p>
<h2>The full guides</h2>
<ul>
<li><a href="/docs/OWNER_WALKTHROUGH.html">Owner walkthrough</a>: every step from scratch, with a checklist.</li>
<li><a href="/docs/DEPLOY_ORACLE.html">Install on Ubuntu</a>: the server commands, updates and recovery.</li>
<li><a href="/docs/GUILD_OWNER_SETUP.html">Roles and permissions</a>: Discord roles, channels and the message to pin for members.</li>
</ul>
<p>Self-hosting is free for noncommercial use. Questions? Ask on <a href="https://discord.gg/YjzFwtP64V">our Discord ↗</a>.</p>
