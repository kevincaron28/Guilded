# Website visits, downloads and Worker logs

Two ways to see how the website is used, both in the Cloudflare dashboard. Neither stores an address, cookie or user
agent.

## Worker logs (on with the next Worker deploy)

`wrangler.jsonc` has `"observability": { "enabled": true, "head_sampling_rate": 1 }`. After the next Worker deploy, every
request appears under **Workers & Pages > guilded-wow > Observability**: path, status, duration, errors and request
counts. The free plan includes 200,000 log events a day, kept 3 days; the Worker served under 100,000 requests a day in
late November 2026. If the daily limit is ever reached, lower `head_sampling_rate` (0.1 keeps one request in ten).

## Page views and download counts (on since 3 Dec 2026)

`worker/visits.mjs` writes one Workers Analytics Engine data point per HTML page view (static pages and the pages the bot
renders: leaderboards, characters, runs, guilds, players) and per download under `/downloads/` (the companion
installer, the Android APK). It skips HEAD, errors, 304 revisits and 206 resumed parts. It does nothing until the
Worker has a `SITE_VISITS` binding, so deploying without it is safe.

Data point: `index1` = `page` or `download`; `blob1` kind, `blob2` host, `blob3` path (no query), `blob4` `en`/`fr`,
`blob5` country, `blob6` `visitor` or `crawler` (user-agent words), `blob7` the `?ref=` source tag (empty when none),
`blob8` `browser` or `plain`; `double1` HTTP status.

`plain` means the page was most likely not opened by a person, even when the request calls itself Chrome. `blob9` (since 31 December
2026) says why:

- `headers`: the request did not say `Sec-Fetch-Mode: navigate` and `Sec-Fetch-Dest: document`, which every current browser sends
  when someone opens a page. Until then any `Sec-Fetch-*` line was enough, and Node's own `fetch()` adds one by itself
  (`Sec-Fetch-Mode: cors`), so scripts still passed.
- `hosting`: the request came from a network that rents out servers (the list is in `worker/visits.mjs`). Only the reason is
  kept, not the network. Networks people browse through, such as iCloud Private Relay and most VPNs, are not on the list.

Nobody is blocked by this: it only decides what is counted. Rows from before `blob8` existed have it empty. For people, ask for
`blob6 = 'visitor' AND blob8 <> 'plain'` (the owner dashboard does). To see what is left out, by reason:

```sql
SELECT blob3 AS path, blob8 AS opener, blob9 AS reason, SUM(_sample_interval) AS pages
FROM guilded_site_visits
WHERE timestamp > NOW() - INTERVAL '1' DAY AND blob1 = 'page' AND blob6 = 'visitor'
GROUP BY path, opener, reason ORDER BY pages DESC LIMIT 50
```

The home page fell from 60 to 120 openings a day to about 20 when the first check went live on 27 December. Those were
almost certainly not visitors: the other pages people read (start guide, WoW Forever hub, features) kept their numbers, and scanners
mostly ask for the home page only. The one kind of real browser left out is Safari older than 16.4 (March 2023).

## Source tags (`?ref=`, marketing plan step 10, 12 December 2026)

Links Guilded puts outside the site end with `?ref=<source>` (`&ref=` after another parameter) so the counts show where
visitors come from. The tag is kept only as a short lower-case word (letters, digits, `-`, `_`, at most 32), never changes
the page, is left out of canonical addresses (the bot's pages drop the query, static pages have fixed ones) and shares one
cached copy with the untagged page. Sources in use:

| Tag | Where the link is |
| --- | --- |
| `curseforge` | CurseForge project descriptions (`docs/marketing/curseforge-description.md`) |
| `discord-help` | the bot's `/help` |
| `x`, `facebook`, `discord-post` | posts Kevin publishes from the marketing drafts |
| `topgg`, `discordbotlist` | bot listing pages |

Visits by source over the last 30 days:

```sql
SELECT blob7 AS source, SUM(_sample_interval) AS visits
FROM guilded_site_visits
WHERE timestamp > NOW() - INTERVAL '30' DAY AND blob6 = 'visitor' AND blob7 <> ''
GROUP BY source ORDER BY visits DESC
```

To turn it on (owner):

1. Cloudflare dashboard: **Workers & Pages > Analytics Engine**, set it up if it asks (free plan: 100,000 data points a
   day).
2. Add the binding to `wrangler.jsonc` in a pull request, then deploy the Worker as usual:

   ```json
   "analytics_engine_datasets": [
     { "binding": "SITE_VISITS", "dataset": "guilded_site_visits" }
   ]
   ```

3. Read the counts with the SQL API (an API token with **Account Analytics: Read**), for example:

   ```sql
   SELECT blob1 AS kind, blob3 AS path, SUM(_sample_interval) AS visits
   FROM guilded_site_visits
   WHERE timestamp > NOW() - INTERVAL '1' DAY AND blob6 = 'visitor'
   GROUP BY kind, path ORDER BY visits DESC LIMIT 50
   ```

Not counted: clicks on outside links (Microsoft Store, CurseForge, Google Play, the Discord invite). They leave the site
without passing through the Worker; counting them would need a `/go/<name>` redirect.
