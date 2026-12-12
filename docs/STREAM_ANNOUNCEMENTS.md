# Go-live stream announcements

Owner request, 7 December 2026: a streams channel where members add their Twitch, Kick or YouTube channel, and the bot
posts when they go live. Removing members who leave must be automatic.

## How it works

- `/setup start` > summary > **Streams (optional)**: create `#live-streams` (French: `#streams-en-direct`) or pick a
  channel, optionally a role to ping, optionally "Only WoW". The bot pins a panel with **Add my stream**, **Remove my
  stream** and, when a ping role is set, **Notify me** (members toggle the role themselves).
- **Add my stream** opens a one-field form: a `twitch.tv/…`, `kick.com/…` or `youtube.com/@…` link, or a bare Twitch
  name. Also `/community stream add|remove|list`; officers pass `member:` to manage someone else's.
- A job checks every 2 minutes (YouTube every 5). One post per broadcast; a stream that drops and comes back within
  15 minutes is the same stream. 15 minutes after it goes offline the post turns into "was live · lasted 2 h 05".
- A member who leaves the server loses their streams (GuildMemberRemove; if the bot missed the leave, the next
  go-live finds them gone and removes the stream). `/delete-my-data` removes them too.
- Limits: 3 channels per member, 300 per server. A channel already added by someone else is refused (an officer can
  remove it).

## Community streamers (11 December 2026)

Owner request: well-known streamers who are not members (WoW Forever or Québec WoW streamers) in the same channel.
Like MEE6 and Streamcord, which let admins follow any channel by name, officers add them with
`/community stream add link:… community:True` and remove them with `/community stream remove link:… community:True`.

- Saved as a stream under the stand-in user `community`, so leaving members, `/delete-my-data` and **Remove my stream**
  never touch them. At most 25 per server, inside the 300 total.
- Announced only while they stream WoW (Twitch and Kick report the game; YouTube does not, so it always passes).
- The post names them in bold with "Community streamer" and never pings the notification role.
- No migration: the table is unchanged.

## Why polling, not webhooks

Twitch EventSub webhooks would need a public callback through the website Worker, which forwards only the headers it
lists (`Twitch-Eventsub-Message-*` are not), plus subscription upkeep. Helix "Get Streams" answers 100 channels per call,
so a 2-minute poll stays far under the free limit and needs no Worker change. Kick's public API is polled the same way.
YouTube has no free live push: the bot reads each channel's public feed (no quota) and asks `videos.list` (1 unit per
50 videos), well inside the free 10,000 units a day.

## Owner setup (all free; each platform is optional)

Add to `/opt/guilded/.env.local` on the bot server, then restart the bot:

| Platform | Where | Variables |
|---|---|---|
| Twitch | https://dev.twitch.tv/console/apps > Register (OAuth redirect `http://localhost`, category Chat Bot), then New Secret | `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` |
| Kick | https://kick.com/settings/developer > Create app | `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` |
| YouTube | Google Cloud console > enable "YouTube Data API v3" > Credentials > API key (restrict it to that API) | `YOUTUBE_API_KEY` |

A platform without its keys is not checked, and members get "not turned on yet" when they add one. The /setup screen
lists the active platforms.

Not confirmed live yet: the Kick public API batch query (`/public/v1/channels?slug=a&slug=b`) on real channels.

Migration: `20270415090000_stream_announcements` (two new tables, additive).
