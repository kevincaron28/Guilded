# Website Worker quota

The `guilded-wow` Worker (guildedwow.com, www.guildedwow.com, guilded.kcaron.top) is on Cloudflare's free plan:
**100,000 requests a day for the whole account**, reset at 00:00 UTC. Past it, every request that needs the Worker
fails until the reset: home page, API, companion sync, sign-in, leaderboards. Requests answered by static assets are
free and unlimited, and keep working. Earlier measurement and the companion backoff:
[WORKER_REQUEST_BUDGET_2026-11-25.md](WORKER_REQUEST_BUDGET_2026-11-25.md).

## What runs the Worker

`wrangler.jsonc` `assets.run_worker_first` lists the paths the Worker answers even when a file exists. A path with no
file also reaches it (the bot's pages, the API). `tests/worker-asset-routing-workerd.test.mjs` runs Cloudflare's own
router over the real configuration and the built site.

| Kind | Runs the Worker | Why | Share on 24 November (approx.) |
| --- | --- | --- | ---: |
| Companion live standings (`/api/v1/standings`) | yes | proxy to the bot | 69 % (~61,900, before the backoff) |
| Leaderboard, run, character and guild pages (mostly crawlers) | yes | rendered by the bot | ~29 % (~26,000) |
| `/consent.js` | no, since 25 November | static file | was ~3 % (~3,000) |
| Other API, uploads, sign-in, `/health`, downloads | yes | proxy to the bot | too small to appear in the sample |
| Static pages `/`, `/fr/*`, `/guide/*`, `/docs/*`, `/reference/` and old addresses | yes | see below | too small to appear in the sample |
| `ads.txt`, `app-ads.txt` | no (`ads.txt` since 2 December) | static files | too small to appear in the sample |
| Styles, scripts, fonts, pictures, addon zips, `/releases.json`, `/download/`, `/community/` | no | static assets | 0 |

The shares come from sampled zone logs (100 rows per zone), so small kinds are not measured.

## Changed on 2 December

- **French pages no longer load their files through the Worker.** `/fr/<page>` is the English file served by the Worker,
  so its relative `../style.css` asked for `/fr/style.css`: no such file, one Worker request per stylesheet, script and
  picture, repeated at each visit. The build now writes root addresses (`scripts/root-assets.mjs`).
- **`/ads.txt` is a static file**; `_headers` gives it the same cache time.
- **Guide screenshots (`/docs/images/*`) and the creator page's files** are excluded from `run_worker_first`.

## Why the remaining static pages stay on the Worker

Static rules (`_redirects`, `_headers`) cannot match a host name or a query string, and the Worker does both on these
pages: the permanent move from guilded.kcaron.top to guildedwow.com, `?lang=fr` to `/fr/...`, the French text of
`/fr/` pages (there is no French file), and the ad banner and its wider security policy under the `GUILDED_ADS` switch.
Their traffic is small next to the two big rows above. The cost of keeping them: past the quota, the home page and
guides fail too. Moving them off would need French files built ahead of time, ads decided at build time, and the old
host redirected by a Cloudflare Redirect Rule.

## Companion cadence (checked, unchanged)

Only a signed-in companion with a guild live-polls (a zero-setup or personal one does not). The bot holds a request up
to 12 s. After "nothing new" the companion waits 15 s, 30 s, 1, 2, 4, then 5 minutes (`quietPollGapMs`,
`companion/engine.mjs`). A change or an upload restarts the ramp.

- Quiet connection: about **280 requests a day** (it was about 7,000).
- Busy guild: if its standings change every minute, each connection makes roughly 3 to 4 requests a minute, about
  200 an hour. This is arithmetic, not a measurement.
- If the bot cannot hold requests (no long poll), the companion asks every 2 minutes: 720 a day.

## Expected daily requests

| | Requests/day |
| --- | ---: |
| Measured 24 November, before any change | ~89,600 |
| With companions on 9.5.7 or later and `consent.js` static (estimate, not re-measured) | ~25,000 to 30,000 |
| This change (French page files, ads.txt, screenshots) | a further few hundred to a few thousand less, depending on French traffic |
| Raid week, estimate | add up to ~25,000: 30 signed-in companions busy for 4 hours |

This change is small in volume. The large reduction was the companion backoff. What is left is bot traffic, which has
to go through the Worker. A single crawler address made 16,600 requests in a day, so crawlers remain the way to hit
the limit.

## Checking usage

The bot server's watchdog posts yesterday's request count for the account once a day, and warns at 80 % of the limit,
when it has a read-only Cloudflare analytics token ([UPTIME_MONITOR.md](UPTIME_MONITOR.md#the-daily-report)). By hand:

1. Cloudflare dashboard, **Workers & Pages**: the overview shows the account's requests today against 100,000.
2. **Workers & Pages → guilded-wow → Metrics**, last 24 hours or 7 days: requests, errors, CPU time.
3. By source: **guildedwow.com** and **kcaron.top** zones, **Analytics → Traffic** and **Security → Events**: top paths,
   addresses and user agents. These are zone requests, so they include free static ones.
4. Workers Observability would give an exact split by path. It is off. Before turning it on, note that invocation logs
   record full addresses, and `/api/v1/stats-feed` carries its key in the query string.

## Cheap protection (dashboard, owner)

Requests blocked by the zone's security rules never reach the Worker, so they do not count.

- Block or challenge a crawler address that stands out in the analytics (**Security → Security rules**).
- Turn on AI crawler blocking (**AI Crawl Control**) if AI crawlers show up.
- The free plan has one rate limiting rule: use it on addresses containing `/leaderboards` or `/players`.
- A Redirect Rule moving guilded.kcaron.top browser pages to guildedwow.com would spare one request per old link,
  but it must exclude everything `canonicalRedirect` excludes (`worker/index.mjs`): the API, downloads, `/health`,
  `releases.json`, `.json` and `.xml` files. A mistake there breaks released companions.

## When the US$5 paid plan is worth it

Workers Paid is US$5 a month for the account, with 10 million requests a month included, then US$0.30 per extra
million ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)). It removes the daily cut-off.

Buy it when any of these is true:

- a day passes **70,000** requests (a crawler or a raid night can add the rest);
- Cloudflare emails that the account is near or over the daily limit;
- an outage during an event costs more than US$5: for the raid launch on 9 December, buying it for December and
  reviewing in January is the safe choice.

At today's estimate the free plan has room, but nothing caps the pages a crawler may ask for.
