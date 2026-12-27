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
  fight: each hero chooses behind a shield (`CARD_SHIELD`: two seconds, 15% of the hero's Health, three seconds between two)
  and the middle card is taken when the time is out, by the engine, so every phone agrees. Every seat's game must know the
  shield (`SeatAccount.shield`), or the party plays without it. Rewards go to each player's own campaign save (own loot roll); a co-op clear never unlocks campaign stages and a
  hero may not enter a dungeon more than 5 levels above them.

## Before release

- Deploy the bot (relay) and the Worker: both need Kevin's OK and a backup, like every deploy.
- Privacy page: co-op sends the relay your party name, hero and campaign hero (level, gear, talents) for the other phones
  of the party; nothing is stored.
- Next: account progression (unlocks, Hall, Heat; Kevin 7 Dec), then raid bosses.

## The raids (level 60, 3 to 5 heroes)

Three raids at launch (Kevin, 7 December 2026), four bosses each, picked from the co-op lobby once every hero is level 55
or more. Each fight is 75 seconds of trash, then the boss, 7 minutes in all.

1. **The Searing Depths** (fire lord under the volcano): Cindermaw the Houndlord, Baron Smolder, Steward Ashveil,
   Pyrrhos, Lord of Cinders.
2. **Obsidra's Roost** (black dragon's lair): Whelpmaster Grubb, Overseer Vrakk, Chromara the Many-Scaled, Obsidra,
   Broodmother of the Roost. Adds the `roost_whelp` monster and two drake sprites (`drake()` in
   mobile/scripts/play-art-campaign.mjs).
3. **The Hollow Crown** (undead court): Gatewarden Vorn, Matron Vexis, Sireth of the Drowned Choir, King Malcor the
   Hollow.

### Raid nods (Kevin: "WoW Forever references that are recognizable but won't get the app pulled")

The line we keep: no real Blizzard names (bosses, zones, dungeons, raids, races, factions, items), no Blizzard art, music,
logos, fonts or sound, no exact quotes. What we use instead is homage: the raid archetypes everyone knows, the fights'
famous moves and the jokes players tell about them, all in our own words.

- Searing Depths: the steward who gives up and takes you to his master, the lord woken "TOO SOON", the baron who makes
  you a bomb you must carry away from the group, hound packs, molten giants, "bring fire resistance".
- Obsidra's Roost: the egg room and "Many whelps! Handle THAT!" (a player meme, not a game line), a suppression hall of
  traps and levers, a dragon whose breath changes colour, the three-phase broodmother who "takes a DEEP breath".
- Hollow Crown: a gate guard, a spider matron, a drowned choir and the hollow king, the undead-court finale.

Real names stay "ask Kevin first" (rule from 6 December). The store listing never names WoW content.

- **Phases.** A raid boss (`BossDef.phases`) uses up to three attacks for each third of its Health, so the fight changes
  twice. The daily crypt's bosses keep alternating their two attacks (golden check unchanged).
- **Two raid attacks.** `meteor` is one huge marked blast at a hero. `spread` marks a blast under every hero at once, so
  heroes standing together take each other's blast too.
- **Scaling.** For five: +90% boss Health per extra hero, but less trash (+15% monsters, +40% monster Health per extra
  hero). The lobby needs at least 3 heroes for the raid.
- **Rewards.** 3 drops at item level 66 (45% blue, 55% purple), 2.2 times a stage's experience, and the account's renown
  and embers.
- **Sim** (`npx tsx scripts/trash-pull-coop-sim.ts --raid`, `ONLY=<raid id>` for one raid; scripted bots in blue and
  purple gear): 5 bots win about 17-83% of each boss (6 runs each, 7 December); bots never spread out, so `spread` and
  `leap` hit them hardest. Humans who spread out and dodge the marked blasts should do better. The new raids' bosses
  each have a gap closer (`leap` or `dash`): without one, kiting bots never reach a boss that only throws shots.
- **Art:** the raid bosses use monster pictures drawn bigger, like the campaign's named foes, until the generated-art pass.
