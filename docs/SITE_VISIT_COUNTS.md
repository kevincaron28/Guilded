# Website visits, downloads and Worker logs

Two ways to see how the website is used, both in the Cloudflare dashboard. Neither stores an address, cookie or user
agent.

## Worker logs (on with the next Worker deploy)

`wrangler.jsonc` has `"observability": { "enabled": true, "head_sampling_rate": 1 }`. After the next Worker deploy, every
request appears under **Workers & Pages > guilded-wow > Observability**: path, status, duration, errors and request
counts. The free plan includes 200,000 log events a day, kept 3 days; the Worker served under 100,000 requests a day in
late November 2026. If the daily limit is ever reached, lower `head_sampling_rate` (0.1 keeps one request in ten).

## Page views and download counts (needs one owner step)

`worker/visits.mjs` writes one Workers Analytics Engine data point per HTML page view (static pages and the pages the bot
renders: leaderboards, characters, runs, guilds, players) and per download under `/downloads/` (the companion
installer, the Android APK). It skips HEAD, errors, 304 revisits and 206 resumed parts. It does nothing until the
Worker has a `SITE_VISITS` binding, so deploying without it is safe.

Data point: `index1` = `page` or `download`; `blob1` kind, `blob2` host, `blob3` path (no query), `blob4` `en`/`fr`,
`blob5` country, `blob6` `visitor` or `crawler` (user-agent words); `double1` HTTP status.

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
