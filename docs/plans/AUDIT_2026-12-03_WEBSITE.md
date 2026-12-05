# Audit track 5: website, Worker, SEO and growth (3 December 2026)

Read-only. No code change, commit, merge, deploy or wrangler command. About 80 public pages and files of
guildedwow.com were fetched once, plus HEAD checks of internal links. Code was read from the working tree
(`claude/expo-58-1-1`); line numbers are from `origin/main` (931fd33c), which is ahead of it.

Not checked: Cloudflare analytics and Worker request counts, Search Console, the AdSense account and its approval
state (no sign-in). No live browser rendering (the owner was playing): the layout was judged from the CSS and the
visual baselines in `visual/baselines/`.

## 1. What exists today

**Static site** (`scripts/build-site.mjs`, `site/`)
- Home, download, companion, mobile, community, reference, status, delete-my-data, 12 guide pages and 8 `docs/` pages,
  all EN and FR (`/fr/…`), plus the Forever hub `/forever/`.
- One menu and footer (`site/nav.mjs`), styled 404, share images per section.

**Bot-rendered pages** (`src/services/public-leaderboard.ts`, `player-profiles.ts`, `guild-page.ts`, `guild-directory.ts`)
- Leaderboards (overview, dungeons, duels, PvP, raids, Race to 60, characters, guilds, scoring), character, guild and
  run pages, player directory, guild finder, recruitment, `/g/<guild>`.

**Worker** (`worker/index.mjs`, `wrangler.jsonc`)
- Static assets, proxy to the bot, 60 s fresh / 24 h stale page cache, branded "back in a moment" page, canonical-host
  and old-address redirects, French rewrite, ads and consent injection (`worker/ads.mjs`, `consent-script.mjs`).

**Measured today**
- Season 1: 714 ranked players, 547 runs, 115 guilds on the boards, 30 rated runs this week, 6 global duels.
- Guild finder: 3 guilds on Guilded, 178 other guilds from Blizzard's Armory.
- Sitemaps: about 75 static URLs, 1,946 character pages, 547 runs, 3 guilds. `/g/` sitemap: 1 guild.
- CurseForge: Guilded 2,243 downloads, Guilded Dungeons 1,434.
- Response time 0.2 to 0.9 s; the first home page request took 2.9 to 3.5 s. Leaderboard pages are about 20 KB compressed.

**What is already good**
- Strong technical SEO on character, run, guild and scoring pages: specific titles, descriptions, canonical,
  hreflang, structured data, own share cards.
- No broken internal link found on the pages checked. Redirects are single, permanent and tidy.
- Real French throughout. Security headers present. Consent banner absent from download and install pages.
- The 2 December finding about the stale Android 0.2.0 APK is fixed live (Google Play badge).

## 2. Weaknesses, ranked by harm and effort

| # | Weakness | Harm | Effort |
|---|---|---|---|
| 1 | Race to 60 is mostly strangers, and its totals are a cap | High | Small–medium |
| 2 | Nothing on the site is ready for 9 December | High | Small |
| 3 | The most visited kind of page has no analytics | High | Small |
| 4 | Phones get a home page with no screenshot and no features | Medium–high | Small |
| 5 | Ad pages with two sentences of content | Medium | Small |
| 6 | Duels, PvP, Race to 60 and other boards are not in any sitemap | Medium | Small |
| 7 | Guide titles and descriptions do not say WoW | Medium | Small |
| 8 | Armory guilds bury the real guilds in the guild finder | Medium | Small |
| 9 | No page for the person arriving from Discord, a search or CurseForge | Medium | Medium |
| 10 | Bot listing sites and community presence: none found | Medium | Small–medium |
| 11 | Ads and consent: legal and approval risk | Medium | Medium |
| 12 | Small errors and leftovers | Low | Small |

### 1. Race to 60
- `/forever/leaderboards/levels/` sorts by level then name (`src/services/public-levels.ts:83`). With 3,712
  characters at 60, the "race" is an alphabetical list: 497 of the first 500 rows are "not on Guilded".
- The same line cuts at `MAX_ROWS = 5_000` (`:31`), and the headline prints that as the total (`:141`): "5000
  characters". The lowest levels are dropped, which can include real Guilded members.
- It is indexable, carries ads, and names thousands of people who never installed anything. Third-party summaries
  say Blizzard's API terms restrict ads beside API data, require attribution and a refresh or deletion within 30 days.
  I did not find the official text: **read it before keeping ads on Armory pages** (confidence low on the rule).

### 2. Nothing ready for the raid launch
- Home's second button is "See Season 1 leaderboards" (`site/index.html:36`). It is wrong after 9 December.
- `/forever/leaderboards/raids/` is two paragraphs: no raid names, boss list, countdown, guilds ready, or download
  button. It is the page people will search for and share that night.
- The home page never mentions raids opening; the date is only far down `/forever/`.
- `/forever/` "Before raids open" links `/companion/?tab=pricing` and `?tab=leaderboards` (`site/editions.mjs:52`).
  These are leftovers of the removed browser companion: both land on the download page.
- Operational note from the 2 December audit: the Worker was at about 90 % of the free daily limit on 24 November.
  Launch traffic lands on `run_worker_first` paths. That track owns it; it matters here too.

### 3. No analytics on bot-rendered pages
- The Cloudflare beacon is only added to static files (`scripts/build-site.mjs:240`). Leaderboard, character, run,
  guild and player pages have none (checked live), and their CSP is `default-src 'none'`
  (`src/services/web-layout.ts:56`, `guild-page.ts:296`), which would block it.
- So there is no way to tell whether the pages that bring search traffic lead to downloads. Download clicks
  (CurseForge, Store, installer, Play, Discord invite) are not measured either.
- Unverified: Cloudflare's dashboard may offer edge analytics that cover part of this.

### 4. Mobile home page
- Under 760 px, CSS hides the only screenshot and release pill (`site/atelier.css:78`), all card descriptions
  (`:89`) and the whole "What you get" section (`:98`).
- The footer's "Features" link points to `/#features`, which is hidden on a phone.
- Even on desktop there is one screenshot, an empty setup form ("Local guild setup"). No leaderboard, dungeon result
  card, Discord card or phone screen, although `site/images/` holds many.

### 5. Thin pages
- `site/pages/guide-discord.md` is two sentences, `guide-dungeons.md` two sentences, `guide-epgp.md` two sentences.
  All three are on the ad list (`worker/ads.mjs:13`).
- This is poor for visitors and search, and is a known reason for AdSense "low value content" refusals (general
  knowledge; I could not check the account).
- The Discord page does not say what the bot does.

### 6. Sitemap gaps
- `BOT_SECTION_PAGES` (`scripts/build-site.mjs:192`) lacks `dungeons`, `duels`, `pvp`, `levels` and `characters`.
- It does include internal documents (`:18`): `DEPLOY_ORACLE`, `AUTOMATION_QUICK_START`, `AI_SETUP_HELP`,
  `GUILD_OWNER_SETUP`.

### 7. Titles and descriptions
- "Add the Discord bot", "Dungeons and scores", "Guilded community" (`site/pages.json:39-149`), "Install the Guilded
  addon", "Get started with Guilded": no "WoW" or "WoW Forever".
- The players page description is the single word "Players" (`src/services/player-profiles.ts:173`).
- Race to 60 and raid pages share the generic share image.
- The name collides with the former chat app Guilded.gg, so every title needs the game's name.
- The static pages carry no FAQ or breadcrumb structured data.

### 8. Guild finder
- 3 real guilds followed by 178 Armory names. A visitor looking for a guild cannot join or contact any of the 178.
- Only 1 guild has a `/g/` page. Quebec Gold's page links its boards by internal id, which takes two redirects.

### 9. Landing pages
- Nothing is aimed at "WoW Forever EPGP addon", "WoW Forever dungeon leaderboard" or "WoW Forever raid bot".
- Character and guild pages, the natural entry points, do not say "how to get on this board" with a download button
  near the top (only a text link in places).
- No comparison or "why this instead of a spreadsheet plus Raid-Helper" page. The Raid-Helper answer is one FAQ line.

### 10. Discoverability outside the site
- No Guilded listing on top.gg or discordbotlist found by search. top.gg refused the fetch (403), so "none" is not
  proven. Competing Forever bots (Raidify, Guildlume) are listed.
- Whether Discord App Directory discovery is on could not be read.
- CurseForge is the real funnel (3,677 downloads) and already links the site well.
- A web search for Forever leaderboards does return guildedwow.com. Search Console state unknown; the domain change
  of address was marked "later" in `docs/plans/GUILDEDWOW_DOMAIN.md:97`.

### 11. Ads and consent
- Decline still loads AdSense (`worker/consent-script.mjs:8`, owner decision). Google requires a certified consent
  platform for personalised ads in the EEA, UK and Switzerland; the home-made banner is not one.
- Ads run on player and character pages, including those of people who did not choose to be listed.
- Revenue is likely tiny at this traffic, while the cost is trust, page weight and approval risk (judgement).

### 12. Small items
- `/forever/players/` shows internal realm names ("Classic Beta PvP", "CAMWOW US1 Realm 6 PvP").
- Character page headings read "Name-WoW Forever".
- `site/releases.json:41` still says Microsoft Store 9.4.1.
- `/forever/` hub badge still says "Live since 4 November".
- The Android badge loads from Google's servers on the home page before any consent choice.
- `README.md` in `site/` describes 7.x and the old public address.

## 3. Competitors

| Who | What they do better | What Guilded does better |
|---|---|---|
| [Raider.IO Forever](https://forever.raiderio.com/) | Brand, character search up front, Battle.net listing with no install, death map, streamer widgets, API, [premium](https://raiderio.com/premium) from US$5 | Dungeon run times and scores from the group itself, duels, guild tools and loot, French |
| [Warcraft Logs](https://www.warcraftlogs.com/) | The expected home for raid rankings (fetch refused; Forever support unconfirmed) | Boss progress with no log upload |
| [foreverdb.net](https://foreverdb.net/) | Content hub that earns search traffic (database, guides, talents, news), self-serve guild subdomains, bot and addon | Real run data, EP/GP, companion sync, French |
| [forever-guilds](https://forever-guilds.web.app/) | One hook: scores visible in game, "Get the addon" beside every score | Far wider tools |
| [WoW Eternity](https://woweternity.com/forever/progress) | World-first style raid board already branded, "track your guild" button | Kills recorded from the raid itself |
| [RollForMe](https://rollforme.com/leaderboards) | Many leaderboard types; listing follows the free upload; sign-in with Discord or Google | Discord bot depth, companion |
| [Drustvar](https://drustvar.com/forever), [Realms Forever](https://realmsforever.com/guilds) | Search any character or guild from Blizzard data, no ads seen | Opt-in data, richer profiles |
| [aotc.gg](https://www.aotc.gg/forever/leaderboards) | Gear score and kill boards (not read: HTTP 429) | — |
| [EPGP Forever](https://www.curseforge.com/wow/addons/epgp-forever) | 2,910 downloads (more than Guilded), 12 screenshots in the description, loot voting, one clear job | Website, bot, boards, crafting. Guilded shows 2 images in its description |
| [GuildHub Forever](https://www.curseforge.com/wow/addons/guildhub-forever) | 9 screenshots including phone and Discord | Far larger user base (2,243 vs 74) |
| [Guild Ladder](https://www.curseforge.com/wow/addons/guild-ladder), [RedGuildForever](https://www.curseforge.com/wow/addons/redguildforever) | One-line promise ("fastest to 60"; "EPGP by whisper without the addon") | Scale and completeness |
| [Raidify](https://discordbotlist.com/bots/raidify) and other bot-list entries | They are listed, so officers find them | Game data behind the sign-ups |
| Wowhead | Guides rank for every launch query; no guild pages found (`/guilds` is a 404) | A guild and run record Wowhead does not have |

Not verifiable: Raid-Helper's site and Discord's app page (script-only), wowforevermeta.io (empty), top.gg (403).

The position to claim: **"the guild tool for WoW Forever: runs, raids and loot, from your own game, free."** Armory
trackers can list everyone; they cannot show who cleared what, how fast, with whom.

## 4. Improvements proposed

### Before 9 December (all small)
| # | Change | Why |
|---|---|---|
| S1 | Make the raid page a launch page: raids, boss list, countdown, "get your guild on this board" button, own share card | It is the page that gets searched and shared that night |
| S2 | Home: replace "See Season 1 leaderboards" with a Season 2 / raids line that changes on 9 December by itself | Avoids a stale headline on the busiest day |
| S3 | Race to 60: show Guilded characters first (Armory behind a filter), count before cutting, noindex the filtered Armory views | The board becomes about users, and the numbers become true |
| S4 | Remove ads from Armory-fed pages until the Blizzard terms are read | Cheap insurance for API access |
| S5 | Fix the two `?tab=` links, the sitemap list, the "Players" description, the Store version | Small errors, one pull request |
| S6 | Count bot-page views and download clicks (beacon with a CSP allowance, or a Worker counter) before launch | Otherwise the launch cannot be measured |
| S7 | Check today's Worker request count and decide on the paid plan | A quota stop on raid night takes the site down |

### December (medium)
| # | Change | Why |
|---|---|---|
| M1 | Show the product on the home page, phones included: dungeon result card, leaderboard, Discord card, in-game window | Competitors with pictures win the first ten seconds |
| M2 | Write real guide pages for the bot, dungeons and EP/GP (what it does, three steps, screenshot, FAQ) | Search traffic and AdSense both need content |
| M3 | Put "WoW Forever" in every title and description | The name alone is ambiguous |
| M4 | "How to appear here" call to action on character, guild and run pages | Turns the 2,500 character and run pages in the sitemaps into installs |
| M5 | List the bot on top.gg and discordbotlist, turn on Discord App Directory discovery, add screenshots to both CurseForge descriptions | Free reach where officers already look (needs the owner's accounts) |
| M6 | Guild finder: real guilds first, Armory collapsed, "claim your guild" button | 178 dead ends become 178 invitations |
| M7 | Search Console: verify, change of address, submit sitemaps, review coverage | Nothing else shows what Google actually indexed |

### Q1 2027 (large)
| # | Change | Why |
|---|---|---|
| L1 | Raid progression hub: realm and faction rankings, weekly recap pages, French edition | The recurring reason to come back once raids run |
| L2 | Embeddable guild badge and widget (progress, best runs) for Discord and guild sites | Each guild advertises Guilded for free |
| L3 | One character and guild search box on every page | The main thing Raider.IO and Drustvar do that visitors expect |
| L4 | Decide the money model: keep ads with a certified consent platform, or drop web ads for donations and later a paid tier | Today's setup carries risk for little income (track 10) |

### Owner decisions needed
1. Do Armory-only people stay named on Race to 60 and the guild finder, and with ads?
2. Keep "Decline still loads ads"?
3. Public bot listings (more servers also means more approval work and Worker load)?
4. Cloudflare paid plan before 9 December?
