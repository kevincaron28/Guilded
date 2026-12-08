# Trash Pull online: accounts, friends, lobbies, matchmaking

Status: built in Trash Pull 0.7.0 (December 2026). Plan doc for Kevin: https://claude.ai/artifact/Bekxwfe4Pyod1YUVjHru81

## What players get

- **An online account with no form.** The first connect makes a guest account: random id, secret key (phone secure
  storage), a 4-digit tag, a 6-letter friend code, a name (Settings > Online account). Supercell's games did this for
  years before Supercell ID; Discord's provisional accounts work the same way.
- **Recovery code** (Settings): id + key in groups of four. Entering it on another phone signs in to the same account.
  A Google Play Games sign-in can be added later as a second way back (server-side access code -> oauth2 token -> `players/me`);
  the React Native Play Games modules found in December 2026 were unmaintained, so it waits.
- **Cloud save:** campaign + Hall uploaded when the player comes back to the menu and something changed; "Get my cloud save"
  asks before replacing the phone's progress. Up to 200 KB.
- **Friends:** add by friend code or from "Played with recently" (last 20 co-op partners), requests in/out, block. The list is
  sorted like Discord's guideline: in a party with a free seat (Join), online, in a fight, offline by last seen. "Appear offline".
- **Invites:** from a lobby to an online friend; a banner on any page with Join.
- **Open parties:** the leader lists a party (on by default); others see public lobbies with a free seat and the same game
  rules version, friends' first, with fight, level range and roles. Code-only parties still work.
- **Quick match:** a role queue (tank/healer/damage from the hero). No chat between players.

## Matchmaking rules (src/services/trash-pull-hub.ts)

- Tickets matched in passes every 3 s (Nakama/PlayFab style), oldest ticket first, its fights in preference order
  (dungeons closest to the hero's level, never more than 5 over, not more than 12 under).
- A party: 1 tank, 1 healer, 3 damage, levels within 5, the fight at most 5 over the lowest hero.
- After 60 s any roles and 3+ heroes; a dungeon accepts a duo after 120 s; a raid needs 5, then 3+ after 120 s.
- Backfill first: a ticket takes a free seat in a public lobby of its fight (no doubled tank/healer in its first minute).
- A matched party gets a 20 s ready check (everyone, the leader too); the unready lose their seat and the rest stay as an
  open public lobby the matchmaker keeps filling.
- The queue screen shows the time searching, players looking, the usual wait for the player's role (median of the last 20
  matches) and the role in short supply (Overwatch-style).

## How it is built

- One WebSocket per open game, the existing `/api/v1/coop/ws` (Nakama's one-socket pattern). `TrashPullHub` takes the hub
  messages (`hello rename hide friend accept decline unfriend block unblock invite lobbies queue unqueue save load forget`) and
  passes everything else to `CoopRelay`, which still runs rooms. A phone that never says hello (Trash Pull before 0.7.0, the
  Guilded app) keeps code-only co-op.
- Presence is computed every pass from the relay's rooms and pushed as diffs to online friends; closing the socket sends
  "offline" at once and cancels queue tickets.
- Storage: `TrashPullPlayer` and `TrashPullFriend` (migration `20270417090000_trash_pull_players`), keys stored as sha256.
- Limits: 20 hub messages/s per socket, one new account per socket and 30 a minute server-wide, 200 friends, names 3-16
  characters with a banned-word list, invites once per 10 s per friend, 256 KB socket messages.

## Going live

1. Merge, then a bot deploy (migration + hub); the Worker passes the socket through unchanged.
2. Trash Pull 0.7.0 build to the Alpha closed test.
3. Before that release, update Play Console Data safety: Personal info > "User IDs" (account id, name, friend code) collected
   for app functionality, not shared, encrypted in transit, deletable in the app; "App activity > Other actions" (friends,
   co-op partners) for app functionality. The privacy page (site/pages/trash-pull-privacy*.md) already describes it.
