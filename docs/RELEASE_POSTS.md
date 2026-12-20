# Release posts in the Guilded announcements channel

Owner request, 14 December 2026: post automatically in `guilded-annonces` (English servers: `guilded-announcements`)
when a new version of the apps, the companion or the addons is out. Code: `src/services/release-feed.ts`.

## Who gets what (owner decision, 14 December 2026)

| Product | Key in `data/releases.json` | Servers |
| --- | --- | --- |
| Guilded addon, companion and bot (one shared version) | `guilded` (optional, highlights only) | every server |
| Guilded phone app (Android) | `guilded-app` | every server |
| GoldCandle addon | `goldcandle` | every server |
| GoldCandle phone app | `goldcandle-app` | every server |

Trash Pull is never posted (owner, 14 December 2026). An entry with `"audience": "home"` posts only in `homeGuilds` (Québec Gold). Test servers are marked as told but never posted to.
Officers turn the posts off with `/officer reports posts release-posts:false`.
Only the latest post per product stays (on by default; off with `/officer reports posts release-cleanup:false`): once a new post is up, the
bot removes its own older posts for that product from the same channel (last 100 messages). It never removes pinned messages,
anything a person wrote, or any other bot post. The notes stay on the releases page.
The post goes to the server's announcements channel, or its guide channel when it has none.

## How a release gets posted

- **Guilded (addon, companion, bot):** nothing to do. The first start of a bot with a new `package.json` version
  posts "Guilded X is live" with the release-notes link, once per server. To add highlights, put a `guilded`
  entry for that version in `data/releases.json` in the release PR.
- **Every other product:** once the release is really out (Play rollout live, CurseForge file approved), merge a
  PR that adds one entry to `data/releases.json`. The hosted bot reads the file from `main` every 30 minutes, so no
  bot deploy is needed. Entries older than 14 days are never posted.

```json
{ "product": "guilded-app", "version": "1.3.0", "date": "2026-12-20",
  "en": ["Raid sign-ups from the home screen"], "fr": ["Inscriptions aux raids depuis l'écran d'accueil"] }
```

Optional fields: `url` (otherwise the product's store page), `audience` (`all` or `home`, otherwise the table above),
`en`/`fr` (up to 5 short highlight lines; French falls back to English). French text keeps English game terms
(Heal, DPS, PvP). A wrong entry makes the whole file invalid and the bot falls back to the copy it shipped with,
so `npx vitest run tests/release-feed.test.ts` checks the file before merging.
