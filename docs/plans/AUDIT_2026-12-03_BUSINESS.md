# Audit track 10: business and monetization (3 December 2026)

Scope: Guilded (bot, addon, companion, website, phone app), Goblin Ledger, Cardstead and kcaron.top. Read-only: repo files,
shared worker notes, live public pages and public provider and competitor pages. No dashboard, Play Console, AdMob,
AdSense or member data was opened, so **no traffic, revenue or usage figure here was measured today**. Legal, tax and
policy points are questions for a professional, not advice.

Paths: `G:` this repo, `GL:` `wow-trading` (`origin/main`), `CS:` `pokeflip-studio` (`origin/main`).

## 1. What exists today

### Income

| Source | State | Evidence |
|---|---|---|
| AdSense, guildedwow.com | Live (`GUILDED_ADS=on`), home, leaderboards, player and guild pages, reference, some guides. Consent banner first; Decline still loads non-personalised ads | G: `wrangler.jsonc`, `worker/ads.mjs:14`, `worker/consent-script.mjs:8`, `docs/PRIVACY.md:192` |
| AdSense, kcaron.top | Live consent script and `ads.txt` | `ads.txt` and `consent.js` seen live 3 Dec |
| AdSense, other sites | Three sites outside these repos use the same publisher account; not checked | session notes |
| AdMob, Guild Sync Companion 0.8.0 | One banner. Sent to Play closed testing 2 Dec | G: `mobile/src/ads/policy.ts:14-16` |
| AdMob, Goblin Ledger 1.3.0 | One banner. Sent to closed testing 2 Dec | GL: `docs/play/ads-release.md` |
| AdMob, Cardstead 4.8.0 | One banner. Sent to closed testing 2 Dec | CS: `docs/play/ads-release.md` |
| `app-ads.txt` | Live and correct on guildedwow.com, kcaron.top, pokeflip-studio.vercel.app | fetched 3 Dec |
| Ko-fi (`ko-fi.com/wowguilded`) | CA$3 tip, Ko-fi Free. Linked from the site, companion, bot help, CurseForge, addon README (not from the addon's Lua). Receiving a tip was never tested | G: `docs/DONATION_SETUP.md:16`, `docs/SUPPORT_GUILDED.md:13` |
| Amazon affiliate, Cardstead | Built; no tag configured (`/api/config` returns `amazonTag: null`) | CS: `affiliate.js`, `docs/AMAZON-ASSOCIATES.md` |
| Paid tiers | None built. Designs: Guilded Lite/Plus US$5 per server; Goblin Ledger Pro CA$2.99/month suggested | G: `docs/plans/MONETIZATION.md:104`; GL: `docs/MONETIZATION_PLAN.md` |

Play: the account was switched to **Trader** on 2 December (session notes). The three ad builds were waiting for review
then; their result was not checked. Guild Sync had about 10 installs and 7 monthly active devices on 26 November
(session note); the other apps are also in closed testing with about a dozen testers.

### Running costs and limits

| Service | Used for | Free limit | Headroom and risk |
|---|---|---|---|
| Oracle Always Free, 2 micro VMs (1/8 OCPU, 1 GB each) | Bot; PostgreSQL **and** Goblin collector | [2 micros; A1 now 2 OCPU / 12 GB](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm); idle VMs may be reclaimed (7 days under 20 %) | Tight. Collector jobs ran out of memory 2-3 Dec on the shared VM (fix assigned elsewhere). One tenancy for everything |
| Cloudflare Workers Free | guildedwow.com, API, companion sync, kcaron site | [100,000 requests/day per account](https://developers.cloudflare.com/workers/platform/limits/) | ~89,600 on 24 Nov; 25-30 k estimated after the backoff, not re-measured. Raid week adds ~25 k (G: `docs/WORKER_QUOTA.md`). Paid: US$5/month |
| Cloudflare R2 | Installer mirror, DB backups, Goblin data | [10 GB, 1 M writes, 10 M reads/month](https://developers.cloudflare.com/r2/pricing/) | Goblin writes estimated up to ~590 k/month (GL: `docs/R2_DATA.md:29`); about 0.4 GB installers. Fine, but watch writes |
| Cloudflare Pages/KV, Web Analytics | Sites; analytics token is set (G: `site/analytics.json`) | free | Traffic numbers exist but no one has recorded them |
| Expo / EAS | Guild Sync builds and updates | [15 Android builds, 1,000 update users](https://expo.dev/pricing) | Fine; GitHub-runner fallback exists (G: `docs/MOBILE_ANDROID_RELEASE.md:83`) |
| GitHub Actions and releases | CI, builds, collector fallback, price refresh | free for public repos (all four are public) | Money is not the limit; GitHub's terms discourage using a branch as a CDN (Goblin fallback) |
| Supabase Free | Cardstead accounts, drops | [500 MB, 5 GB egress, pauses after a week idle, no backups](https://supabase.com/pricing) (third-party summaries) | Built-in email sends 2 sign-ins an hour (CS: `docs/AUTH-EMAIL-SMTP.md:4`) |
| Vercel Hobby | Cardstead production, still | free | The repo records Hobby as non-commercial (CS: `docs/CLOUDFLARE-MOVE.md:3`) |
| Owner's Windows PC | Cardstead shop checker | electricity | Cloud addresses are refused by Shopify (CS: `docs/SHOP-CHECKER-WINDOWS.md`) |
| Fixed payments | Domains (kcaron.top, guildedwow.com), Play US$25 once, Microsoft developer account, a paid tester service | | **No ledger of costs exists.** The "C$40-80 a month" in G: `docs/plans/MONETIZATION.md:109` is not itemised and predates the free database VM |

## 2. Weaknesses, ranked by harm and effort

| # | Weakness | Harm | Effort | Evidence |
|---|---|---|---|---|
| 1 | **Blizzard's API terms and the money plans do not match.** [Terms](https://www.blizzard.com/en-us/legal/a2989b50-5f16-43b1-abec-2ae17cc09dd6/blizzard-developer-api-terms-of-use): applications may not charge premiums; for-pay "premium" versions are not permitted; the APIs and data may not be used for "marketing or monetization"; data must be kept no longer than **30 days** (stated with no exception for history). Goblin Ledger plans a Pro tier and keeps long price history; Goblin's plan says the terms "allow apps with ads", but the terms read today say no such thing. Guilded's bot also calls these APIs and its Plus plan never mentions them | High: key revoked, product core at risk | S to read, unknown to fix | GL: `docs/MONETIZATION_PLAN.md` §6; G: `src/services/blizzard-armory.ts:6`, `docs/plans/MONETIZATION.md` |
| 2 | **Ads carry publication and compliance cost for almost no income.** About 7 active phone users per month against a [US$100 AdMob payment threshold](https://support.google.com/admob/answer/2772208); the repo's own estimate for the web is US$1-5 a month at guild scale | Medium: cost without return | — | G: `docs/plans/ADS_PLAN_2026-11-10.md:55-63` |
| 3 | **Trader contact details become public everywhere from 1 March 2027**, including a phone number and address for an individual trader; ad-supported apps are named as a trader indicator ([Google](https://support.google.com/googleplay/android-developer/answer/17594752)) | High (privacy) | M | Account switched 2 Dec; what is currently listed was not checked |
| 4 | **One publisher account for five sites and three apps.** Invalid clicks or a policy strike anywhere (testers tapping own banners, a client site) can affect all | Medium-high | S | Same `pub-` id in every `ads.txt` |
| 5 | **Store paperwork still says "no ads"** and ROADMAP still says "not a trader" | Medium: rejection, wrong decisions by later sessions | S | G: `mobile/store/play-console-checklist.md:56,62`, `play-content-rating.md:48`, `play-closed-test.md:68`, `docs/ANDROID_PLAY_LAUNCH.md:86`, `ROADMAP.md:338-345`, `docs/plans/MONETIZATION.md:172` |
| 6 | **Web consent is home-made.** Google requires a [certified consent platform](https://support.google.com/adsense/answer/13554116) to serve personalised ads in the EEA, UK and Switzerland; ads also load after Decline. Phone: ages 13-15 are in the audience with `tagForUnderAgeOfConsent: false`; Quebec Law 25 not reviewed | Medium | S (Google's own message) | G: `worker/consent-script.mjs:3-34`, `mobile/src/ads/consent.ts:26`; CS: `docs/play/ads-release.md:10`; already in the 2 Dec ops audit §7 |
| 7 | **AdMob needs setup that may be missing.** A European consent message was recorded as published for all three apps on 2 Dec; app linking waits for public listings; payment profile and own test device not confirmed | Medium: no ads, or invalid traffic | S | GL: `docs/play/ads-release.md` §1 |
| 8 | **Cardstead is commercial on a non-commercial host** (resale business; now also ads in the app). The move to Cloudflare Pages is ready but not cut over; `cardstead.kcaron.top` does not resolve. The move must carry `app-ads.txt` and the Play website field | Medium-high | S-M | CS: `docs/CLOUDFLARE-MOVE.md:3`; live check 3 Dec |
| 9 | **A single day over the Worker limit stops the site, sync and sign-in**, in raid week of all weeks | High, brief | S, US$5 | G: `docs/WORKER_QUOTA.md:3-5, 90-100` |
| 10 | **Everything free depends on one Oracle tenancy and 1 GB machines**, now shared by two products | High | M | G: `docs/OFFSITE_BACKUPS.md:4`; Goblin OOM, session notes |
| 11 | **Goblin's data permissions were given for a free app.** The 2 Dec session note says the owner has permission covering ads; keep the written confirmations in the private record. The public plan file still discusses sources by name, which may not match the owner's wish to keep provenance private | Medium | S | GL: `docs/MONETIZATION_PLAN.md` §6 |
| 12 | **Nothing is measured**: no monthly record of costs, visitors, installs, ad earnings or tips; Ko-fi never test-received | Low-medium: every money decision is a guess | S | G: `docs/DONATION_SETUP.md:16` |
| 13 | **Tax and registration unreviewed** (ad and tip income, GST/QST, business registration, PolyForm wording before any paid tier) | Unknown | M, professional | G: `docs/plans/MONETIZATION.md:182`, `ADS_PLAN_2026-11-10.md:214` |

Compliant today: no ads, donation text or paywall in the addon's Lua, which matches the
[add-on policy](https://us.forums.blizzard.com/en/wow/t/ui-add-on-development-policy/24534) (free, no ads, no in-game
donation requests). Keep it that way.

## 3. Competitors: how comparable free tools pay their way

| Tool | Model | What is paid | Link |
|---|---|---|---|
| Raider.IO | Free + Patreon-billed tiers US$5 / 10 / 20 a month | Ad-free, faster character scans, vanity URLs, cosmetic headers, Discord rank | [premium](https://raiderio.com/premium) |
| Warcraft Logs (Archon) | Free with ads + Patreon levels (prices not readable today) | Ad-free; higher tiers add API limits and archive access; core analysis stays open to all | [Patreon](https://www.patreon.com/warcraftlogs), [benefits](https://www.archon.gg/wow/articles/help/subscriber-benefits) |
| TradeSkillMaster | Free forever + Gold and Platinum (prices not checked; the site refuses automated reading) | Backups, more realms, ad-free, Discord perks | [benefits](https://support.tradeskillmaster.com/what-are-the-benefits-of-tsm-premium) |
| Undermine Exchange | Patreon, US$3 a month, 7-day trial | Item-level prices, full filters, region median, arbitrage | [site](https://undermine.exchange) |
| Saddlebag Exchange | Patreon, Ko-fi, PayPal, Discord tiers | "Best tools" for supporters | [site](https://saddlebagexchange.com) |
| MEE6 (Discord bot reference) | Per-server premium, about US$12/month (third-party figure) | Premium modules | [wiki](https://wiki.mee6.xyz/premium) |
| Collectr (Cardstead's niche) | Free + Pro US$7.99/month or 59.99/year (third-party/store figures) | Pro features | [App Store](https://apps.apple.com/app/id1603892248) |
| Raid-Helper, WoWAudit | No price could be read today | | |

Discord's own paid features: payouts are for teams in the US, EU and UK; Canada is not listed
([enabling monetization](https://docs.discord.com/developers/monetization/enabling-monetization)).

What they do better: they have audiences large enough for a small percentage of payers to matter; they sell
convenience, speed and cosmetics while the core stays free; they bill through Patreon, which handles collection.
Several sell features built on game data; that others do it does not show it is permitted for us (weakness 1).

What we do better: everything is free; no paywall; bilingual EN/FR; banner-only ads kept off sign-in, settings,
downloads and the addon; consent before the phone SDK; public code and privacy pages.

Card data with money: [TCGCSV's usage rules](https://tcgcsv.com/docs) set no commercial ban (daily sync, back-end only,
custom User-Agent, request limits); its [FAQ](https://tcgcsv.com/faq) warns that rent-seeking products tend to be shut
down. TCGdex terms and Pokémon IP with ads were not reviewed.

## 4. Improvements proposed

Recommended direction: **tips and measurement now; keep ads as an experiment, not a business; no paid tier until there
is an audience and the Blizzard question is answered.**

### Small (hours)

| # | Improvement | Why | When |
|---|---|---|---|
| S1 | Buy Workers Paid (US$5) for December, review in January | Removes the daily cut-off for raid launch; already the repo's own advice | Before 9 Dec |
| S2 | Write down, per product, what Blizzard API data is stored and for how long; read terms 2.2, 2.8 and the 30-day clause | Weakness 1 decides what can ever be charged for | December |
| S3 | Ad safety checklist: own phones as test devices, tell testers not to tap, rating T, block gold-selling and boosting categories, check AdSense Policy center and AdMob weekly | One account carries all | Before 9 Dec |
| S4 | Check what name, address and phone Play shows now | Privacy | December |
| S5 | Correct the stale "no ads" and "not a trader" lines | Stops rejections and wrong work | Before the next Play submission |
| S6 | Turn on Google's EU consent message for the sites in AdSense (or serve non-personalised only to everyone) | Certified consent at no cost | December |
| S7 | One monthly page: costs, renewal dates, visitors, installs, earnings, tips; test one Ko-fi tip with a second account | Decisions need numbers | December |
| S8 | Add a "Support" link where free users already are (Goblin web, kcaron projects, Cardstead settings), outside any addon; check Play's payment rules before adding one inside an Android app | Cheapest income, no consent banner | December |

### Medium (days)

| # | Improvement | Why | When |
|---|---|---|---|
| M1 | Finish the Cardstead move to Cloudflare Pages, including `app-ads.txt` and the Play website | Ends the non-commercial host problem | December |
| M2 | A business or mailbox address, separate phone and email for Play | Before details go public worldwide | Before February 2027 |
| M3 | Provider usage watchdog: Worker requests, R2 operations, VM memory and disk, Supabase size, with an alert | Free tiers fail silently | December |
| M4 | A "Supporters" thanks page and cosmetic Discord role (already recommended in MONETIZATION.md) | Raider.IO-style support without gating | Q1 2027 |
| M5 | One professional consultation covering tax and registration, Law 25, PolyForm, and Blizzard API use | One bill answers four open questions | Q1 2027 |

### Large (weeks, only if gates are met)

| # | Improvement | Why | Gate |
|---|---|---|---|
| L1 | Move the database or collector off the shared 1 GB VM (A1 free instance, or about US$5-10/month paid host) | Reliability of two products | Another memory incident, or raid-week load |
| L2 | Supporter tier selling cosmetics and convenience that use no Blizzard data | The only paid shape that fits the policies | Written answer on weakness 1, and a real audience (say 500+ monthly users) |
| L3 | Guilded Plus per server | Recurring income | Five outside servers, a payout route, L2 conditions |

## Decisions that need the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Workers Paid for December? | Yes |
| D2 | Keep ads at all, given near-zero income and a public address from March 2027? | Keep only if D3 is solved before March 2027; otherwise remove ads and check whether the account can still declare non-trader |
| D3 | Which public business address and phone? | A mailbox or registered business address |
| D4 | Goblin Ledger Pro: pause it until the Blizzard terms question is answered? | Yes, pause |
| D5 | Goblin price history beyond 30 days: ask Blizzard, ask a professional, or change retention? | Ask first; do not delete anything without deciding |
| D6 | Web consent: Google's certified message, or non-personalised ads only? Keep loading ads after Decline? | Google's message; load nothing after Decline |
| D7 | Phone apps: keep 13-15 in the audience while showing ads? | Raise to 16+ or force non-personalised for all |
| D8 | Cardstead: do the Cloudflare cut-over now? | Yes |
| D9 | Amazon Associates: configure a tag, and only after D8? | After D8 |
| D10 | Pay for a bigger or second database host if free capacity keeps failing? What monthly budget is acceptable? | Set a ceiling, for example CA$20 |
| D11 | Oracle: upgrade to Pay As You Go? (Oracle's page does not say it prevents idle reclamation) | Check with Oracle first |
| D12 | Income goal: cover costs, or earn? | Cover costs |
| D13 | Book the professional consultation (M5)? | Yes, Q1 2027 |
| D14 | Three non-repo sites share the ad account: keep them on it? | Review each for policy fit |

Note: this repository is public. Read this file with that in mind before committing it.

## Not verified

Play review results and listed contact details; AdMob and AdSense dashboards, earnings and policy status; current
Worker, R2, Supabase and Oracle usage; domain renewal prices; AdSense's own payment threshold; Vercel's commercial-use
terms (taken from the Cardstead repo; the two Vercel pages read today do not state it); TCGdex terms; Warcraft Logs,
TSM, Raid-Helper and WoWAudit prices. Blizzard section numbers are inferred from the page's list order.
