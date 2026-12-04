# Audit: website, Worker, phone app, CI and release operations (2 December 2026)

Read-only. No code, config, deploy, wrangler or production change. Version 9.5.9. Checked against the working tree on
`main` (8b65edd7), the public GitHub Actions and branch APIs, and public GET/HEAD requests to guildedwow.com.

Not checked: the Cloudflare, Oracle, Play, Expo, Partner Center and GitHub settings pages (no sign-in), CI job logs
(they need a GitHub sign-in), the servers themselves. Findings that rest on session notes and not on the repo say so.

Confidence: **High** = seen in code or measured. **Medium** = inferred, or depends on a setting I could not see.

## Top 10

| # | Finding | Impact | Effort | Fix | Sure |
|---|---|---|---|---|---|
| 1 | The uptime check says "every 10 minutes" but really runs 1 to 5 times a day | An outage can go unnoticed for hours, including during raid week | Small | Add an outside monitor (a free pinger); keep the workflow as a second check | High |
| 2 | Members' companions silently install an unsigned installer whose checksum comes from the website feed, and `main` is unprotected | Whoever controls the repo, GitHub account or Cloudflare account can run code on members' PCs | Small to protect; medium to sign | Protect `main`, check 2FA and token scopes; then sign the installer or the feed | High on the chain; Medium on likelihood |
| 3 | The Worker free plan (100,000 requests a day) was 90 % used on 24 November | Past the limit, the home page, API, companion sync, sign-in and leaderboards stop until the daily reset | Small | Check today's count before 9 December; decide on the paid plan (about US$5 a month); take `/` and static pages out of `run_worker_first` where possible | High on config; today's usage unknown |
| 4 | Release, deploy, backup-before-deploy and recovery depend on one person and one PC | Owner away or PC lost: no release, no safe deploy | Medium | Move the helper scripts into `scripts/`, script the whole release, write a one-page "second person" runbook | High |
| 5 | Backups: the monthly restore test restores nothing, and two follow-ups may still be open | A bad dump or a lost key is found only after a disaster | Small | Do one real restore; confirm the offline key copy and the R2 token rotation | Medium (session notes of 23–24 Nov) |
| 6 | A commit that fails CI can still be built and deployed | A red `main` reaches the live bot or website | Small | Require the quality checks on `main`; make `update.sh` refuse a commit without a green run | High |
| 7 | Phone app 0.8.0 ads: two store documents still say "no ads"; consent for ages 13–15 and the web banner are weak | Play rejection or removal; privacy complaint | Small (docs) to medium | Update the two documents; review consent before sending 0.8.0 | High on docs; Medium on legal risk |
| 8 | The website offers Android preview 0.2.0 (9 November) while the app is 0.8.0; the Store version in the feed is old | New members install a six-version-old app | Small | Publish a current APK or remove the button; check the feed in CI | High |
| 9 | CI fails often for reasons outside the change | Slows releases; teaches people to ignore red | Small | Cache and retry Windows downloads; make `expo install --check` non-blocking; make visual baselines independent of the CurseForge state | High |
| 10 | `CLAUDE.md`, `ROADMAP.md` and `docs/` have grown past usefulness and contain stale statements | Every agent session pays for it and can act on old facts | Small | Move history out of `CLAUDE.md`; cut `ROADMAP.md` to current work; archive old release records | High |

## Details

### 1. Uptime monitoring is far slower than documented
- `.github/workflows/uptime.yml` schedules `*/10 * * * *`; `docs/DEPLOY_ORACLE.md:199` and `ROADMAP.md:302` repeat "every 10 minutes".
- GitHub API, 100 newest runs: they span 3 November to 2 December. That is about 3 a day (2 to 5), not 144. GitHub throttles scheduled workflows.
- The alert is GitHub's failure email, plus Discord only if `UPTIME_DISCORD_WEBHOOK` is set (not visible to me).
- The 23 November outage lasted 1 h 40 min (`ROADMAP.md`, "Start here — 24 November"). At this cadence such an outage can easily fall between two runs.
- It also checks only `guilded.kcaron.top` addresses, and not the installer download, the feed or backup freshness.

### 2. The auto-update trust chain
- The installer is unsigned (`quality.yml`: `CSC_IDENTITY_AUTO_DISCOVERY: 'false'`; CLAUDE.md, "unsigned GitHub download").
- The updater takes version, size and SHA-256 from the website's `releases.json` and installs on a match (`companion-app/update-check.cjs:7-18, 67-75, 147-168`). The checksum protects against a damaged download or a bad mirror, not against someone who can change the feed.
- The feed is a static asset deployed from `main`. `GET /branches/main` returns `protected: false`, and there are no rulesets.
- Good: HTTPS, a size cap, staged rollout and rollback of a failed update exist.

### 3. Cloudflare free-plan headroom
- `docs/WORKER_REQUEST_BUDGET_2026-11-25.md`: about 89,600 of 100,000 on 24 November. The expected 25,000–30,000 after the companion backoff is an estimate; I found no later measurement.
- `wrangler.jsonc` `run_worker_first` includes `/`, `/guide/*`, `/features/*`, `/editions/*`, `/fr/*`, `/g/*`, `/api/*`: all count, even when cached.
- Rate limits cover only API POSTs (`worker/index.mjs:534`). GETs, including `/api/v1/standings`, and website form posts have no Worker limit. A crawler or a loop can spend the day's quota (one address made 16,600 requests).
- `wrangler.jsonc` has no observability block, so there is no per-path count. The budget document suggests turning it on.
- Old companions still long-poll until they update.
- Timeouts and forwarding look sound: 17 s retry budget (`index.mjs:57`), secrets and client IP headers cannot be spoofed (`index.mjs:561-572`), redirects are allow-listed (`index.mjs:627-649`). A POST may wait 20 s per attempt (`index.mjs:598`).

### 4. One person, one PC
- The pre-deploy backup and several release steps live in `backups/release-7.5.0/` (`preflight.mjs`, `publish-release.mjs`), which is gitignored: `git ls-files backups` is empty. Session notes also describe helper scripts kept in temporary session folders.
- `deploy/update.sh` takes no backup itself. Notes of 21 November say the preflight had been failing unnoticed for every deploy from #1222 to 9.4.8.
- The deploy needs the SSH key, `.env.local`, the CurseForge token and the Store identity on that PC.
- One release touches 13 files for the version bump (commit 53a38312), then needs: tag and GitHub release, installer copied to the server and to R2, site PR, CurseForge upload, a later pointer PR with visual baselines, Store submission by hand in the browser, and a records PR.
- The R2 installer copy was left stale from about 9.3.7 to 20 November (session notes). Today it matches the feed size (122,905,274 bytes). Nothing automated compares them, and the Worker serves the mirror first (`index.mjs:279-292`).
- `docs/DEPLOY_ORACLE.md` and `CLAUDE.md` still send an update to the 5.0 handoff (`docs/V5_0_RELEASE_HANDOFF.md`).

### 5. Backups and Oracle
- Off-site backups exist and are well designed (`docs/OFFSITE_BACKUPS.md`).
- Notes of 24 November: no private key on the server, so the monthly test only checks the checksum. The document confirms that case reports "not restored". I found no record of a hand restore.
- Same notes: the owner still had to copy `recovery.private.pem` offline, and to rotate R2 keys that had been posted publicly. **Confirm both.** The status may have changed.
- Both servers are in one Oracle Always Free tenancy. Oracle can reclaim idle Always Free instances, and upgrading to Pay As You Go was postponed (`ROADMAP.md`). Confidence Medium: Oracle policy from general knowledge, not rechecked.

### 6. Nothing gates `main`
- `bot-build.yml` runs on every push to `main`, independently of `quality.yml`, and `deploy/update.sh` has no check of CI results.
- `quality.yml` failed on `main` on 1 December (run 46694096883) and three times on 26 November (the `expo install --check` step); `visual.yml` also failed on `main` that day.
- Site changes publish on merge (`CLAUDE.md`, "Website deployments").
- The release recipe asks a person to check CI; that is the only guard.

### 7. Phone app
Store compliance
- `mobile/store/play-content-rating.md:48` and `mobile/store/play-console-checklist.md:56,62` still say no ads and no advertising ID. `play-data-safety.md` (0.8.0 section) says the opposite and is correct. Play rejects an `AD_ID` bundle declared "No". The owner must also switch to "trader" and send both forms with the bundle (`play-data-safety.md:7-9`).
- The target audience includes 13–15, while `mobile/src/ads/consent.ts` sets `tagForUnderAgeOfConsent: false`. Ads stay non-personalised unless the member accepts, which helps, but a 13-year-old can accept. Quebec requires parental consent under 14. Not legal advice.
- Web: `worker/consent-script.mjs` loads AdSense even after Decline (owner decision), with a home-made banner. Google asks for a certified consent platform for EEA/UK visitors. Confidence Medium.
- Ad scripts run on the same origin as signed-in pages (`/players`, `/g/` get the widened policy, `worker/ads.mjs`).

Over-the-air updates
- No update code signing in `app.json` / `app.config.js`: the Expo account or `EXPO_TOKEN` is enough to push code to phones.
- `mobile-update.yml` publishes only the preview channel, runs only typecheck and `expo install --check`, and has never run (0 runs). Production updates go from the owner's PC (`mobile/package.json` `update:production`), with no test gate or gradual rollout.
- `runtimeVersion` follows `appVersion`: a native change without a version bump would reach an incompatible binary.
- eas-cli is pinned to 27.10.0 in one workflow and 27.11.0 in the other.

Crashes and offline (mostly good)
- Render errors show a retry screen with an opt-in report (`src/ErrorBoundary.tsx`); requests are bounded at 15 s (`src/api.ts`); the launch update check is bounded at 8 s (`src/updates.ts`); the ads module is loaded only when present, with a test and a remote off switch.
- Gap: native crashes and background errors are only visible in Play's own reports.
- Expo's free build queue: `mobile-store-build.yml` already works around it; it needs `GOOGLE_SERVICES_JSON` for push builds.

### 8. Stale public pointers
- `site/releases.json` `mobile.android` is preview 0.2.0; `/download/` shows it, and the APK on dl.kcaron.top is dated 9 November. `mobile/app.json` says 0.8.0.
- `microsoftStore` says 9.4.1 while notes say 9.5.8.0 is live; `verifiedAt` is 17 November.

### 9. CI reliability
Last 100 `quality.yml` runs (24 November to 2 December): 13 failed. Failed steps:
- `expo install --check`: 9 jobs, all 26 November (Expo patch releases; already known).
- Windows packaging: 3 × `npm run dist` (one also failed on its second attempt) and 1 × MSIX preview. The coordinator reported "618 jwt:expired" while downloading 7zip from GitHub; I could not read the logs. In the workflow, only npm is cached, not the Electron or electron-builder downloads, and there is no retry.
- Tests 2, type check 1, `npm audit` 1 (an outside advisory can block any pull request).

`visual.yml`: 14 of 31 runs failed. The baselines depend on whether CurseForge is behind the release, so each release flips them (release 9.5.9 notes).

### 10. Documentation size
- `CLAUDE.md`: 55 KB, of which about 35 KB is release history in quoted lines, loaded into every agent session.
- `ROADMAP.md`: 135 KB, 1,412 lines. "Current stage — 24 November" and "9.5.6 is published" sit beside 9.5.9.
- `CHANGELOG.md`: 130 KB. `docs/`: over 250 entries, most of them per-release notes and acceptance files outside `docs/archive/`.
- `tests/current-version-docs.test.ts` forces a new `CLAUDE.md` history line at every release, so it only grows. Change the test first, then trim.

## Smaller notes
- Security headers are good: static pages and bot pages send CSP, HSTS, nosniff, frame denial (checked live). `/owner` is behind Cloudflare Access plus signature, audience and email checks (`worker/private-resources.mjs`). HSTS has no `includeSubDomains`.
- No header-forwarding or owner-route weakness found.
- The wrangler hazard (a command run from this folder took the live domain) is still only a written rule.

## Suggested order before 9 December
1. Outside uptime monitor (1).
2. Today's Worker request count and plan decision (3).
3. Protect `main` and require checks (2, 6).
4. One real restore, key copy, key rotation (5).
5. Fix the two Play documents before 0.8.0 goes to a track (7).
