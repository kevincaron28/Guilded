# Supporters remove ads (plan, 4 December 2026)

> **Changed 7 December 2026 (owner):** Ko-fi is for tips only. A Ko-fi tip or monthly payment no longer removes ads or
> gives any perk (`src/services/kofi-webhook.ts` now only posts a thank-you notice). Ad-free in the Android apps is a
> one-time Google Play product `remove_ads`, CA$3.99, in all three apps (GoldCandle, Cardstead, and the Guilded phone app
> from 0.12.0: `mobile/src/ads/removeAds.ts`, `billing.android.ts`, expo-iap). Supporter marks already given (Ko-fi, gift
> codes, `/guilded-console supporter`) keep working until their end date. Gift codes stay. The rows below about Ko-fi
> removing ads are history.
>
> Owner steps for the Guilded app: upload a 0.12.0 bundle with billing to a testing track, then Play Console > Monetize
> with Play > Products > One-time products: ID `remove_ads`, name "Remove ads" / "Retirer les publicités", CA$3.99,
> activate; add a licence tester and test buy, restore after reinstall, and a refund.

Owner decision, 4 December 2026: **no close X on ads**. A custom close button over or beside an ad breaks the AdSense and
AdMob rules (it changes how the ad behaves and causes accidental clicks), can get the shared ad account limited, and lowers
revenue. Instead each app keeps **one discreet banner**, and **supporters turn ads off**.

Monetization stays secondary to product quality. Nothing here ships an ad release on the phone apps before the owner
switches the Google Play account to a trader account.

## Rules for every app

1. No ad ever gets a close button, an X, a "hide" control or a countdown, and nothing of ours sits on top of an ad.
2. No ad sits where it causes accidental clicks: never against the tab bar or buttons (the phone apps keep a gap), never
   inside a list of tappable rows, never over a chart the user is touching, no full-screen or interstitial ads.
3. At most one banner per page or screen. On the websites, AdSense Auto ads must be set to the lowest ad load, with
   vignette (full-screen) ads off; if Auto ads still place more than one, switch to one manual ad unit (owner step below).
4. No ads on sign-in, account, settings, privacy, data-deletion, download/install, payment or supporter pages, and none
   on the first launch of a phone app.
5. The way out of ads is a plain **Remove ads** link that leads to the supporter page, placed in the footer (websites) or in
   Settings (phone apps), never on or next to the ad itself.
6. Being a supporter never unlocks game features, approval or priority: it only removes ads. Everything free stays free.
7. Supporter status never needs card or bank details on our side. We keep the account id, the source, the provider's
   payment reference and an end date. Deleting one's data removes the mark.

## The apps

| App | Ads today | How a supporter is recognised | Payment route | Suggested price |
|---|---|---|---|---|
| **guildedwow.com** (Guilded site, static pages and bot pages through the Worker) | AdSense, consent-gated, off until `GUILDED_ADS=on` (docs/plans/ADS_CONSENT.md) | **Discord sign-in** (`__Host-guilded_session`). The bot sets `__Host-guilded_noads` for a signed-in supporter; the Worker then adds no ad script on any page. **Built in this PR.** | Existing Ko-fi page [ko-fi.com/wowguilded](https://ko-fi.com/wowguilded) (PayPal, CAD, Ko-fi Free). The owner marks the supporter with `/guilded-console supporter`; later a Ko-fi webhook can do it. | One tip of CA$3 or more = 12 months without ads; a monthly tip = no ads while it lasts. |
| **Guilded phone app** (`mobile/`, AdMob banner from 0.8.0, Stats/News/Guild tabs) | One AdMob banner (`ca-app-pub-6948243189424271/4932849083`), UMP consent | The companion sign-in the app already has (Discord). The app asks the bot "is this Discord account a supporter?" through a new `/api/v1/me/supporter` read (Worker allow-list) and `bannerAllowed()` returns false. Same `Supporter` row as the website. | Same Ko-fi + owner command. Play Billing only if Google requires it: removing ads inside an Android app is a digital benefit, so **Google Play's payments policy may require Play Billing for a purchase made in the app**. A benefit bought outside the app (Ko-fi on the website) and recognised by sign-in is the "reader/consumption" pattern; the app must not link to Ko-fi or mention its price. Check the current Play policy before shipping. | Same as the website (one account, both places). |
| **kcaron.top** (creator page; the Goblin Ledger web pages live here too) | AdSense on `/` and `/creator/` only (`kcaron` repo `public/consent.js`); the Goblin Ledger web pages carry no ad code | No accounts on kcaron.top. Simplest: no supporter option there; the creator page has one ad at most. If wanted later, a Ko-fi supporter gets a code that sets a no-ads cookie (same Worker pattern). | Ko-fi (kcaron.top/support already redirects to it) | None for now. |
| **Goblin Ledger** (Android app, `wow-trading` repo, Trading-Wow#76, AdMob banner from 1.3.0) | One AdMob banner above the tab bar on main screens; web version has no ads | **No accounts.** Use **Google Play Billing**: a one-time in-app product "Remove ads" (or the planned "Goldline Pro" subscription in `docs/MONETIZATION_PLAN.md`, which already lists "no ads"). The purchase is restored from Play on each start. | Play Billing (RevenueCat or `@capgo/native-purchases`; native plugin, so `minNativeBuild` goes up) | One-time CA$3.99 "Remove ads", or Pro CA$2.99/month, CA$19.99/year (already suggested in the monetization plan). |
| **Cardstead** (Android app + pokeflip-studio.vercel.app, `pokeflip-studio` repo, 4.8.0 banner on Prices and Sets) | One AdMob banner in the app; the website has no AdSense today | Optional Supabase email sign-in (cloud sync) exists, but most users never sign in, so **Play Billing** is the main route; a signed-in supporter could also be marked in Supabase for the website if it ever gets ads. | Play Billing one-time "Remove ads" | One-time CA$3.99. |

Other AdSense sites on the same publisher account (piedmarinfishing, La Moucherie, Cils et Merveilles) are not apps of
these repos and have no accounts: no supporter option planned; rules 1 to 4 still apply.

## What was built here (Guilded website)

- `Supporter` table (migration `20270402120000_supporter`): Discord user id, source (`owner`, later `kofi` or `play`),
  payment reference, private note, end date (`until`, empty = no end), who added it.
- `/guilded-console supporter action:add|remove|list user|id days note` (owner only, home console server, ephemeral).
  No new top-level command.
- The bot's web app (`src/services/web-app.ts`) sets `__Host-guilded_noads=1` (HttpOnly, 30 days at most, never past
  `until`) on a signed-in supporter's page views and at sign-in, clears it for a signed-in non-supporter and at sign-out.
  A failed lookup never breaks a page.
- The Worker (`worker/ads.mjs`) adds no consent banner and no ad script for a browser that sends the cookie, on static
  and bot pages alike. The cookie is not signed on purpose: forging it only hides ads for oneself (like an ad blocker)
  and gives no access to anything. It needs no new Worker secret.
- The consent footer now reads **Cookie choices · Remove ads**; Remove ads leads to `/supporter/` (`/fr/supporter/`), an
  EN/FR page with no ads that explains the Ko-fi tip, the Discord name in the Ko-fi message, and signing in once per
  browser.
- **Gift codes** (owner request, 4 December 2026), to hand to guildmates and friends or raffle on Discord:
  - `/guilded-console supporter-codes action:make count:1-50 length:30 days|90 days|1 year|lifetime note:` replies once with
    the codes as a `.txt` file; `dm-to:` (with `language:`) instead DMs one fresh code with a short thank-you line.
    `action:list` shows each code's last 4, length, note, date made and who redeemed it when; `action:revoke code:` (the whole
    code or its last 4) stops an unused code, or takes back a redeemed code's days (a lifetime code ends that support now).
  - Codes look like `GLD-XXXX-XXXX` (no 0, O, 1 or I). The `SupporterCode` table keeps only an HMAC-SHA256 of each code
    (secret `SUPPORTER_CODE_SECRET`, else `WEB_SESSION_SECRET`; changing it voids unused codes) and its last 4 characters.
  - Anyone redeems with `/character supporter code:` in any server (a top-level `/supporter` would break the 26-command cap)
    or the Redeem box on My Guilded (`/me/`, Account). Single use; the length stacks onto time left; lifetime wins.
    5 failed tries per account per hour (Discord and website together, in memory), and the same "invalid or already used"
    answer for a wrong code and a used one.
  - The supporter mark is per Discord account, so it covers the website now and the phone app and companion when they read it
    (phone: later step 2 below; the phone app has no Redeem box yet).
- **Ko-fi webhook** (6 December 2026, `src/services/kofi-webhook.ts`): `POST /api/v1/kofi-webhook` (through the Worker),
  accepted only with Ko-fi's verification token (`KOFI_VERIFICATION_TOKEN`). A tip of 3 or more (CAD, USD, EUR, GBP) marks
  the Discord account for 12 months from the payment; a monthly payment for 35 days. The account comes from a linked
  Discord on Ko-fi, or the username or user ID in the message. It never shortens an existing mark, and a Ko-fi retry
  changes nothing. Each payment posts a notice in the error channel (only if administrators alone can read it); unmatched
  ones are added by hand. `KOFI_FORWARD_URL` passes each verified payment on, because Ko-fi allows one webhook address.
  A refund does not remove the mark by itself.
- `/delete-my-data` (`/character privacy action:delete`) also removes the supporter mark; the privacy page names the cookie.

Limits: the cookie is per browser, so a supporter signs in once on each browser; after a removal, ads come back on the
next signed-in page view or within 30 days.

## Later steps (not built)

1. **Guilded phone app**: the supporter read and `bannerAllowed()` check; a "Remove ads" row in Me > Settings that opens
   the supporter page in the browser only if Play policy allows it, otherwise Play Billing.
2. **Goblin Ledger and Cardstead**: Play Billing product, "Remove ads" / "Restore purchase" in Settings, banner hidden
   while the purchase is active.

## Owner-only steps

- **Play trader switch** (Play Console, account details) before any phone ad or billing release; it publishes a
  business address and contact.
- **Play payments profile / merchant account and tax details** (ID and bank information) before any Play Billing
  product; then create the products (prices above) in each app's Play Console, and a licence-testing account.
- **Ko-fi**: check the page still shows CA$3 tips, decide the rule (one tip = 12 months is the default on the supporter
  page; change the page if you choose differently), and optionally enable monthly tips (5% Ko-fi fee). Payouts stay
  PayPal. Tips are income: keep records for tax (Revenu Québec / CRA), which no code here does.
- **AdSense** (guildedwow.com, kcaron.top): set Auto ads to the lowest ad load, turn vignette ads off, or create one
  display ad unit if you prefer exactly one manual banner (it needs a slot id from AdSense, then a small code change).
- **AdMob**: publish the consent messages for each app (already owed), keep your phone as a test device.
- **Ko-fi webhook**, once: in Ko-fi > Settings > API, copy the Verification Token into the bot server's `.env.local` as
  `KOFI_VERIFICATION_TOKEN`, add `KOFI_FORWARD_URL=https://dashboard.kcaron.top/webhooks/kofi` (so the owner dashboard
  keeps receiving payments), set `ERROR_LOG_CHANNEL_ID` to a channel only administrators can read, deploy the bot and the
  Worker, then change the webhook URL on Ko-fi to `https://guildedwow.com/api/v1/kofi-webhook` and send a test from
  Ko-fi. Until then, mark supporters with `/guilded-console supporter action:add user:<member> days:365`.
- **Gift codes**: optionally set `SUPPORTER_CODE_SECRET` (32+ random characters) in the bot's `.env.local` before making
  the first codes; without it codes use `WEB_SESSION_SECRET`. Never change the secret while unused codes are out.
- **Deploy** (coordinator): bot (migration + command registration) and the Worker/site (the cookie check, footer link,
  `/supporter/` page). Nothing changes for visitors while `GUILDED_ADS` is off.
