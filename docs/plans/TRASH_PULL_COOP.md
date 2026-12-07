# Trash Pull: co-op dungeons

Two to five phones play one of the campaign's eight dungeons together. Each player brings a campaign hero (level, gear,
talents). Built on 7 December 2026 after the campaign (docs/plans/TRASH_PULL_CAMPAIGN.md); raid bosses come last.

## How a party run works

- **Engine.** `createPartyRun` / `stepParty` in `src/services/daily-run-engine.ts` (copied to the phone by
  `npm run daily-run:sync`). One world, one to five heroes. Monsters chase the nearest live hero, a boss leap hurts every
  hero in reach, experience is shared, each seat gets its own cards (seed salted by seat) and a fallen hero is raised by a
  partner standing next to them for 3 seconds (back at 40% Health). The solo step never sets the party hooks: the daily
  crypt is unchanged (golden check, `mobile/src/coop/party.test.ts`).
- **Scaling.** `mobile/src/coop/party.ts`: monsters for the party's average level, +65% monster Health, +90% boss Health
  and +30% monsters per extra hero. `scripts/trash-pull-coop-sim.ts` (bots, green/blue gear) gives parties of 2-5 a 50-100%
  win rate in the first seven dungeons; the last one stays hard (17-33%).
- **Lockstep relay.** `src/services/coop-relay.ts` on the bot's companion API, WebSocket at `/api/v1/coop/ws`
  (`src/services/ws-lite.ts`, no new dependency). Rooms by five-letter code, up to 5 seats, the host picks the dungeon and
  starts when everyone is ready. 30 times a second the relay stamps each seat's latest stick and any card pick into a step
  and sends it to every phone (2 steps a message). The relay never runs the game and stores nothing: rooms live in memory,
  idle rooms are dropped after a minute, 60 messages a second per phone at most. A phone that drops gets its seat back
  with a token and every step so far, and fast-forwards.
- **Website.** The Worker hands the upgrade to the bot untouched (`coopSocket` in `worker/index.mjs`, before the page
  wrappers, with the origin credential and the API write limiter). Caddy's `/api/v1/*` already proxies WebSockets.
- **Phone.** `mobile/src/coop/relay.ts` (link, reconnects), `session.ts` (steps from the relay's frames, keeps two in hand,
  plays faster when behind), `CoopPage.tsx` (hero, name, make or join a party, lobby, dungeon list, result). The game
  screen draws partners, their shots and swings, health and raise bars, party frames, and cards that do not pause the
  fight. Rewards go to each player's own campaign save (own loot roll); a co-op clear never unlocks campaign stages and a
  hero may not enter a dungeon more than 5 levels above them.

## Before release

- Deploy the bot (relay) and the Worker: both need Kevin's OK and a backup, like every deploy.
- Privacy page: co-op sends the relay your party name, hero and campaign hero (level, gear, talents) for the other phones
  of the party; nothing is stored.
- Next: account progression (unlocks, Hall, Heat; Kevin 7 Dec), then raid bosses.
