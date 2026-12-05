# Audit summary, 3 December 2026: every project, one roadmap

This merges the ten reports of the 3 December audit ([plan](AUDIT_2026-12-03_PLAN.md)). Track numbers:
1 Bot and Discord, 2 Leaderboards, 3 Addons, 4 Companion, 5 Website, 6 Phone app, 7 Ops and security,
8 Goblin Ledger, 9 Cardstead and kcaron, 10 Business. Short names below: BOT, LB, ADD, COMP, WEB, MOB, OPS, GL, CS, BIZ.

Every report was read-only. Nobody ran the game, a phone, a dashboard or production data. Most findings come from
reading code and public pages; few were reproduced. Two reports (GL, CS) are left uncommitted on purpose because
their repositories are public. This file also names open weaknesses; this repository is public too.

---

## 1. The whole picture

**Guilded.** Version 9.5.9 is live and healthy (`/health` answers with the database OK). The dungeon season is the
part that works: 714 ranked players, 547 runs, 115 guilds. The two big sites (Raider.IO, Warcraft Logs) say they will
not rank Forever dungeons, so this is open ground. Raid launch and Season 2 on 9 December are the risk: the scoring
page will state the wrong rules, the raid board looks broken until the owner approves each boss, and Race to 60 shows
almost no Guilded player. Under the hood, nothing stops a bad push from reaching the bot, the website and members'
PCs, recovery depends on one PC, and no database restore has ever been proven. The phone app is public on Google Play
with about 10 installs.

**Goblin Ledger.** Hourly prices are healthy again; indexes were 16 hours behind on 3 December (fix in flight, PR #83).
The bigger problem is new: the hours filled from AHledger on 24 Nov to 2 Dec push market prices too high (about 28-30%
of filled rows more than 25% above ours), so deal lists and alerts show bargains that are not there. AHledger's new
terms apply from 10 December, and the code and the docs disagree on whether permission covers ads. Several ways to lose
or fake sales data remain open, and there is no backup. Its real edge: the only native Android app with alerts for
Forever prices.

**Cardstead.** The app, database design and tests are in good shape (320 of 321 tests pass). The drops feature is not:
on bad days Shopify refuses most shop checks (for example 442 of 633 on 28 Nov were refused or failed), only the first
250 products per shop are read, and the page still says "checked" when almost nothing was. Public sign-in email is very
likely not set up (no DNS for `mail.kcaron.top`). Play production can start 8 December at the earliest, with open
gates. It runs on a host its own docs call non-commercial, now with ads.

**kcaron.top.** Fast, bilingual, strict security policy, no broken page found. Small fixes: it still says Cardstead
has "no ads", promotes drops that mostly do not work, loads ads after Decline, lacks the HSTS header, and has no CI.

---

## 2. Top 10 risks across everything (ranked by harm)

1. **No gate to production anywhere.** `main` is unprotected on all four repos; the bot deploys, the website
   publishes, the Goblin collector (on the Guilded database VM) and the Cardstead checker (on Kev's PC) pull and run
   `main`; companions and phone apps install unsigned updates checked only against a hash from the same place.
   One stolen account reaches members' PCs and both VMs. (OPS W2, COMP 1, GL W7, CS W6)
2. **Recovery depends on one PC, and no restore has been proven.** SSH key, recovery key, release scripts and server
   settings exist only on Kev's PC; the monthly restore test is a checksum; the bot server can delete every off-site
   backup; R2 keys were once posted publicly and rotation is not recorded. (OPS W3, W4)
3. **Goblin Ledger shows wrong prices today**, and a source's terms change on 10 December while the app adds ads.
   (GL W1, W2)
4. **Blizzard's API terms may forbid the money plans.** No paid premiums, no "monetization" of the data, keep data
   at most 30 days. Goblin Pro, Goblin's long history, Guilded Plus and ads beside Armory data are all exposed.
   (BIZ 1; WEB 1, low confidence)
5. **Everything sits on one Oracle Always Free account with 1 GB machines.** The database, the main uptime monitor
   and the Goblin collector share one VM; the collector ran out of memory 2-3 Dec; Oracle can reclaim idle free VMs.
   (OPS W1, W7; BIZ 10)
6. **Launch night depends on manual steps and wrong pages.** Season 2 is scheduled only by an owner command (not
   checked whether done); the raid board stays empty until each boss is approved; the scoring page will describe the
   old rules; the raid page's empty text promises kills "by themselves". (BOT 4, LB 2, 3, 5)
7. **Raid-night messages can vanish.** A refused addon message is dropped and a call for help still says "sent";
   the 9.5.9 throttle fix is not proven in a raid-sized group, and the cause of November's flood is still unknown.
   (ADD 1, 2)
8. **A Worker quota day ends the site, sync and sign-in.** It was at 90% of the free limit on 24 Nov; the fix since
   is an estimate, never measured. Raid week adds about 25,000 requests. (BIZ 9, WEB S7, OPS 3, LB 11)
9. **Any paired member can rewrite guild truth.** A "complete" roster from any member can mark everyone else as
   left (rank roles and do-not-invite follow), bank lines are accepted from anyone, and two auction bids can both pass.
   (BOT 2, 3, 5)
10. **Silent failures and data loss in the side projects.** Goblin: a retry erases an hour's sales, a half-failed
    fetch becomes false sales, the watchdog has not fired since 2 Dec, no backup. Cardstead: failed Discord alerts are
    never retried, checker health is invisible. (GL W3-W6, CS W7-W9)

Close behind: from 1 March 2027 Play shows a trader's address and phone publicly (BIZ 3); one ad account covers five
sites and three apps, so a strike anywhere hits all (BIZ 4); banners sit too close to tab bars in two apps (MOB 4, GL W14).

### Where reports disagree or rest on weak evidence

- **Phone app status.** MOB read the live Play listing (public, 10+ downloads). BIZ says "sent to closed testing
  2 Dec". Trust MOB.
- **Worker load.** 90% on 24 Nov was measured; "25-30 k a day" after #1335 is an estimate. Nobody has today's number.
- **Blizzard terms.** WEB could not find the text and marks its rule as low confidence; BIZ read the terms page but
  inferred section numbers. Treat it as a real question for a professional, not a settled fact.
- **AHledger permission.** `backfill-gaps.ts` says "confirmed for an app with ads, 2 Dec"; two Goblin docs still list
  it as open. Get it in writing.
- **Season 2 scheduling.** Docs disagree on when it should be scheduled (2 Dec vs 5-7 Dec); nobody checked if it is.
- **Competitor rows for Raid-Helper, WoWAudit, Carl-bot, Archon, TSM and Warcraft Logs** come from search summaries
  (their sites refused the fetch). "Not listed on top.gg" is not proven (403).
- **Uptime monitor on the DB VM** is installed according to session notes, not verified on the server.

---

## 3. Roadmap

Effort: S = hours to a day, M = a few days, L = a week or more.

### Before 9 December (raid launch and Season 2): the must-do list

| # | What | Why | Effort | Source |
|---|---|---|---|---|
| 1 | Protect `main` (and Goblin `v*` tags) on all four repos; confirm 2FA and token scopes; Cardstead checker updates only from a tag | Closes the easiest path to members' PCs, both VMs and Kev's PC | S | OPS S1, GL S5, CS small |
| 2 | Buy Cloudflare Workers Paid (US$5) for December, add `observability`, read today's count | A quota day on raid night takes down site, sync and sign-in | S | BIZ S1, WEB S7, OPS S7 |
| 3 | Second uptime monitor outside Oracle; dead man's switch pings on the backup, restore-test and Goblin collector jobs | The DB VM cannot report its own death; silence becomes an alert | S | OPS S2, S6, GL S4 |
| 4 | Restore one real dump by hand and time it; rotate R2 keys, one bucket per token, 14-day bucket lock; copy keys and server settings to a password manager plus one offline copy | Backups become proven and safe from a server break-in; survives losing the PC | S-M | OPS S3, S4, S5 |
| 5 | Launch checklist for Kev: Season 2 scheduled, endgame map ids, `/guilded-raidkills approve` on the night; fix the raid board's empty text | Two public launches depend on remembering commands | S | BOT 4, LB 5 |
| 6 | Season 2 on the public pages: scoring page reads model 2 rules, a "Season 2 starts 9 December" banner, home button that changes by itself, the raid page as a launch page | Otherwise players are told rules that are not applied, and the most shared page is two paragraphs | S | LB 2, 3; WEB S1, S2 |
| 7 | Race to 60: Guilded players first, filter before the cap, true counts, paging and search; no ads on Armory-fed pages until the Blizzard terms are read | Today 497 of 500 rows are strangers and "5000" is a cap | S-M | LB 1, WEB S3, S4 |
| 8 | Class picker on the raid signup for anyone without a saved character | Biggest raid-week drop-off; leaders get a real composition | S-M | BOT 1 |
| 9 | Lock auction rows; run hourly jobs a few minutes after start; refuse a large roster shrink and hold member bank uploads (see decision 4) | First raid loot must not be disputed; raid-night check survives deploys | S-M | BOT 2, 3, 5, 6 |
| 10 | Small addon-only release: retry urgent messages and say "not sent" for a refused help call, reserve tokens only for run receipts, skip `dungeonBoard` in backups, one trial-account notice; get the owed 9.5.9 raid-group evidence | The raid-night failure members would notice, and the data to tune from | S | ADD S1-S5 |
| 11 | Phone app fixes by over-the-air update after one rehearsal: keep sign-in polling through errors, start in the phone's language, space the banner from the tab bar, offer reminders after "I'm in" | First-run failures, French audience, protects the shared AdMob account | S | MOB S1-S5 |
| 12 | Companion: "Check for updates now" button; both download pages say Store first; say that in-game standings need Discord sign-in; freeze companion changes from about 6 Dec and deploys 8-10 Dec except fixes | A raid-night fix can be pulled; fewer moving parts at launch | S | COMP before-9-Dec, OPS S8 |
| 13 | Goblin Ledger: rescale the filled hours and rebuild candles, recaps and indexes; stop false and lost sales (S2, S3); AHledger in writing or remove it before 10 Dec; "prices are N hours old" banner | Published prices are wrong now and raid week is peak demand | M | GL M1, S1-S3, S6 |

Items 1-7 matter most. Item 13 is a separate project but has a hard date (10 Dec terms).

### December

| What | Why | Effort | Source |
|---|---|---|---|
| Sign `releases.json` with an offline key and check it in the companion (installer and addon zips) | Closes the largest risk at no recurring cost | M | COMP M, OPS L1 |
| `update.sh` dumps the database before migrations and refuses a commit without a green CI run | Deploy safety stops depending on memory | M | OPS M1 |
| "If Kev is away" runbook, a second trusted person, release scripts moved into the repo, DB VM setup script | Removes the one-person, one-PC failure | M | OPS M2, M3, M5 |
| Daily health report per VM and a free-tier usage watchdog (Worker, R2, memory, disk, Supabase) | Free tiers fail silently | S-M | OPS M4, BIZ M3 |
| Rolling copies of `Guilded.lua` with a Restore button; rollback from the first install | Cheap safety net for EP/GP and loot history | S | COMP December |
| Analytics on bot-rendered pages and download clicks (ideally before launch) | No way to tell whether search traffic leads to installs | S | WEB 3, S6 |
| Records only from full-clear scoring runs; canonical dungeon names on guild pages; fix raw realm strings and the duel sentence | Stops skip records and "looks broken" pages | S | LB 4, 7, 8 |
| Week one of Season 2: verify endgame boss lists and record the ids | Wrong lists cap honest clears | S | LB 9 |
| Raid board per raid, with kill dates and fight length | 10, 20 and 40-player raids are not comparable | M | LB 6 |
| 60 s Worker cache for signed-out visitors; page the Armory reads | Protects the quota sync needs; no silent drop-outs | S | LB 10, 11 |
| Phone: "new raid" push and a nudge to non-responders; a louder channel for help calls; open the exact raid from a notification | Biggest gap against Discord notifications | S-M | MOB M1-M3 |
| Bot: self-role select menu with a class and raid-role preset; "Remind me" DM button; list of core members not signed | Closes the gap with Carl-bot, Raid-Helper and Hootus | M | BOT medium |
| Page the bot backup and prune old rows | Avoids a repeat of the 9 Nov crash loop | M | BOT 12 |
| Addon French to "tu"; count other addons' sends; trimmed `Locale.lua` per standalone addon | One voice; fits the real shared send limit; smaller downloads | M | ADD 6, 7, 9 |
| Website: product pictures on the home page (phones too), real guide pages, "WoW Forever" in every title, "how to appear here" button, real guilds first in the finder, Search Console | Competitors with pictures win the first ten seconds; thin pages risk AdSense | M | WEB M1-M7 |
| List the bot on top.gg and discordbotlist; screenshots on both CurseForge pages | Free reach where officers look | S | WEB M5 |
| Ads compliance: Google's certified consent message, load nothing after Decline, ad-safety checklist, fix stale "no ads" and "not a trader" lines | One ad account carries every product | S | BIZ S3, S5, S6; WEB 11; CS K3 |
| One monthly page of costs, visitors, installs, earnings, tips; test a Ko-fi tip | Every money decision is a guess today | S | BIZ S7 |
| Dependabot for `/mobile`; audit Electron as a runtime dependency; cache Electron downloads in CI | The audit covers what actually ships | S | OPS M6, M9 |
| Goblin: daily dated data snapshot, atomic writes; charts out of `localStorage`; record sold-out items; monthly recap fix; delete frozen `history/` | The price series cannot be re-collected | M | GL M2-M4, S7, S8 |
| Cardstead: Resend on `mail.kcaron.top`; slow the checker and back off as one; honest "N of 99 shops read"; softer restock wording; retry Discord posts and skip old drops; move to Cloudflare Pages | Account features need email; reads that succeed beat many refused ones | S-M | CS small, medium |
| kcaron: fix the Cardstead summary (ads, drops beta), HSTS, LF pinning and CI | Accuracy and cheap safety | S | CS K1-K5 |

### Q1 2027

| What | Why | Effort | Source |
|---|---|---|---|
| Addon gets its own version line with a minimum companion version | Lua hotfixes in minutes, no installer or Store wait | M | COMP Q1 |
| Code-sign the direct installer, or retire it for the Store plus winget | Ends "Run anyway" | M | COMP Q1, OPS L1 |
| WAL archiving to R2; one rehearsed full rebuild on a fresh VM | Minutes of loss instead of a day; real recovery time | L | OPS L2, L4 |
| Move the Goblin collector off the database VM | One project cannot starve the other's database | M | OPS L3, BIZ L1 |
| Raid composition planner and a raid audit view (gear, attendance, wishlists, logs) | What Raidify, OXM, Hootus, CoGM and WoWAudit show that we do not | L | BOT large |
| Officer tools behind one panel instead of new subcommands; split `main.ts`, `companion-api.ts`, `Minimap.lua`, `engine.mjs` | Ends the Discord size squeeze; cheaper changes | L | BOT 9, 15; ADD 11; COMP L |
| Season 3 targets from Season 2 data, published with sample sizes | Targets move from guesses to measured | M | LB Q1 |
| Embeddable guild badge and a documented public API; character and guild search on every page | Guilds advertise for free; what visitors expect from Raider.IO | M | LB Q1, WEB L2, L3 |
| Phone: officer tools, a personal "my week" (resets, lockouts), next-raid widget | Leaders bring guilds; a daily reason to open it | L | MOB large |
| Goblin: in-game tooltip addon, Discord or push alerts from the collector, indexable item pages, EU | The biggest gaps against every serious competitor | L | GL L1-L4 |
| Cardstead: Shopify crawler access, scanner after a benchmark, collection value | The only durable drops fix; biggest app gap | L | CS large |
| One professional consultation: tax, Quebec Law 25, licence, Blizzard API use | One bill answers four open questions | M | BIZ M5 |

---

## 4. What competitors do better, and what we do better

1. **Dungeon rankings are ours to take.** Raider.IO and Warcraft Logs say they will not rank Forever dungeons. A clear,
   trusted season with a correct rules page is the product. (LB)
2. **Race to 60 should be about our players.** Census sites (Raider.IO's about 8.6 million characters, Realms
   Forever, outof.games) already list everyone, with paging and stated methods. We cannot win a census. (LB, WEB)
3. **Class on the signup.** Raid-Helper and Hootus let a player pick class and spec on the post itself, and Hootus DMs
   unsigned members. We have the deeper raid tools (waitlist, core priority, EP/GP, attendance) for free; Raid-Helper
   and Apollo charge for member reminders. (BOT; Raid-Helper from search summaries)
4. **Pictures sell addons.** EPGP Forever has more CurseForge downloads with 12 screenshots; Guilded shows 2 images
   and its home page one empty form. (WEB)
5. **Being listed is half of being found.** Forever raid bots (Raidify and others) sit on bot-list sites; Guilded
   was not found there. (WEB, not proven)
6. **Signed apps and backups.** WowUp is signed and backs up settings; TSM backs up addon data. We are unsigned and keep
   no copy of the member's saved file. We do better on two-way sync, zero setup, rollback and staged rollout. (COMP)
7. **Discord is the real rival on phones.** The app must tell members only what concerns them (new raid, help call,
   my role). Guilds of WoW already lets officers run raids from the phone. Nobody else joins a guild's own game data
   to a phone app. (MOB)
8. **Goblin Ledger: prices in the game and wider coverage.** Auctionator, TSM, ahprice and AHledger show prices in
   tooltips; wowfah covers 36 houses with French too. Goblin's unique point is the native Android app with alerts and
   trading charts. (GL)
9. **Cardstead cannot beat paid alert services on speed.** Pokénnoisseur and PokeToolz cover 165+ stores fast. The
   honest edge: "is this price fair in Canada, in my language", free, with drops as a bonus. (CS)
10. **How free tools get paid.** Raider.IO, Warcraft Logs and TSM keep the core free and sell ad-free, convenience and
    cosmetics through Patreon. That others do it does not prove Blizzard's terms allow it for us. (BIZ)

What we do better across the board: free with no paywall, real French, data from the game itself rather than an
account census, and guild tools, boards, Discord, addon and phone in one product.

---

## 5. Decisions for the owner

Duplicates across reports are merged. Each has a recommended answer.

1. **Cloudflare Workers Paid (US$5/month) for December?** Yes, before 9 Dec; review in January. (BIZ D1, WEB 4)
2. **Protect `main` on all repos now** (each merge then waits for a check)? Yes. (OPS)
3. **Season 2: is it scheduled for 9 Dec 23:00 UTC?** Check today and schedule it if not. (BOT 3, LB)
4. **Roster departures and bank uploads: officers only, or accepted from members but held for review?** Hold for
   review and refuse a large roster shrink; officers-only would stop guilds with no officer companion. (BOT 2)
5. **Raid signup: allow a self-declared class from the signup menu?** Yes. (BOT 1)
6. **Race to 60: Guilded guilds first, and do Armory-only people stay named, with ads?** Guilded first, Armory behind
   a filter and not indexed, no ads on those pages until the Blizzard terms are read. (LB 1, WEB 1)
7. **Should a time record require a full clear?** Yes. (LB 2)
8. **Raid board: one combined table or one per raid?** One per raid, in December. (LB 3)
9. **Small addon-only release before 9 Dec** (message retry, token reserve, backup size)? Yes, by about 6 Dec, then
   freeze. (ADD)
10. **Guilded Duels: December or after raid launch?** After launch; it needs the two-player checks. (ADD)
11. **Addon French to "tu" like the bot?** Yes, in December. (ADD)
12. **Release signing: offline key for `releases.json`, and pay about US$10/month to sign the installer or push
    everyone to the Store?** Offline key yes (December; store its backup offline). Decide installer signing in Q1.
    (COMP 1-2, OPS)
13. **May a not-signed-in PC receive its guild's standings?** Say so honestly now; allow it in Q1 only if the proof
    rules permit. (COMP 3)
14. **Addon with its own version number?** Yes, Q1. (COMP 4)
15. **Web and app ads: consent and audience.** Use Google's certified consent message, load nothing after Decline,
    phones 16+ or non-personalised for all, review the three outside sites on the shared ad account. (BIZ D6, D7,
    D14; WEB 2; CS K3)
16. **Keep ads at all, given near-zero income and a public trader address from March 2027?** Keep only if a mailbox or
    business address and separate phone are in place before March 2027; otherwise remove ads. Income goal: cover
    costs, not earn. (BIZ D2, D3, D12)
17. **List the bot on public bot sites** (more servers, more approvals and load)? Yes, after raid launch. (WEB 3)
18. **Oracle Pay As You Go, and a monthly budget for a bigger or second VM?** Ask Oracle whether it stops idle
    reclamation first; set a ceiling (for example CA$20) and move the collector off the DB VM at the next memory
    incident. (OPS, BIZ D10, D11, GL 3)
19. **Who is the second trusted person** with recovery access? Name one in December. (OPS)
20. **Goblin sources (AHledger, TSM, ahprice): written permission, credit, or removal?** Written permission covering
    ads before 10 Dec, otherwise remove the source. (GL 1, BIZ)
21. **Goblin Pro and price history past 30 days?** Pause Pro; ask Blizzard or a professional before deleting anything.
    (BIZ D4, D5)
22. **Goblin Play production with 1.2.0 (no ads) or 1.3.0 (ads)?** 1.2.0, unless the source permission, consent
    message and banner gap are done first. (GL 2)
23. **Cardstead: production on 8 Dec with 4.7.1 or wait for 4.8.0 with ads; move hosting now; drops as headline or
    beta; when to open Discord; Amazon tag?** Move to Cloudflare first, call drops beta, open Discord after a week of
    good checks, Amazon tag after the move. 4.7.1 vs 4.8.0: CS gives no recommendation; 4.7.1 avoids the ad gates.
    (CS, BIZ D8, D9)
24. **iOS phone app (about US$99/year)?** Not now. (MOB)
25. **Book one professional consultation** (tax, Law 25, licence, Blizzard API)? Yes, Q1 2027. (BIZ D13)

---

## 6. Already being fixed (do not duplicate)

- **Goblin Ledger collector memory** (indexes and recaps out of memory, stale indexes): PR #83 in Trading-Wow.
- **The 9.5.10 release**, being published now. It carries the split-upload fix (#1334: refused parts were reported as
  synced) and the duel challenge passed to the addon. Decide whether Electron 45.5.0 (#1343) goes in it or after;
  #1344 (dev updates) is safe to merge. (COMP, OPS)
- **The Guilded Duels addon**, PR #1331. Not ready: 25 commits behind `main`, two locale conflicts, `duels:sync` to
  rerun, two-player checks owed. (ADD 3)

Also fixed since the 2 December audits, so not repeated here: forged raid kills (#1332, owner approves bosses), fake
device duels (#1340), hidden failures and `/health` with the database (#1333), the stale Android download link.

## 7. Owner answer (3 December 2026)

The owner answered "Yes, all of them": every recommended answer in section 5 is accepted.

What happened right away:
- `main` is protected on Guilded, Trading-Wow and kcaron (pull request required, no force-push, no deletion), and on Cardstead (no force-push, no deletion only, because its daily price refresh commits straight to `main`).
- Workers started on the "Before 9 Dec" items that code can fix. The items that need the owner's own accounts are listed for him: Workers Paid, 2FA, R2 key rotation, the Oracle question, the AHledger permission, the mailbox address and the second trusted person.
