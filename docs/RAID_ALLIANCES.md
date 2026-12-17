# Alliance raids (10.1)

Two or three small guilds fill one 20 or 40-man raid together, with one sign-up, one attendance record and one loot ledger.

## How it works

- **Opt in, guild by guild.** An officer of the host guild runs `/raid alliance create`, then `/raid alliance invite` for a one-time code (48 hours). An officer of the other guild runs `/raid alliance join` with it in their own server. Three guilds at most, one alliance per guild. Test servers only ally with test servers.
- **Share a raid.** A Raid Leader of the host guild posts the raid as usual, then runs `/raid alliance share`. Nothing is posted in another server before that.
- **One sign-up.** Each partner guild gets a copy of the post in its raid sign-up channel (`/setup`), with its own Tank, Healer, DPS and Can't come buttons. Every guild counts against the same role caps, under the same lock as the host's own sign-ups; when a role is full the player waits and moves up when a seat opens. The host's post and every copy show the whole roster, partner players tagged with their guild.
- **One attendance record.** `/raid alliance attendance` (host Raid Leader, raid started or done) lists everyone who signed up from every guild. Picked players are present, the rest absent. Host members go to the raid's own attendance; partner members to the alliance's.
- **One loot ledger.** `/raid alliance loot` records who got what (a signed-up player from any guild, or a typed name). `/raid alliance ledger` shows the last 25 to any member of the alliance; `/raid alliance unloot` lets the hosting guild remove an entry. It is a record only: each guild's DKP, EPGP and loot rules stay its own.
- **Leaving.** `/raid alliance leave` takes a partner's members off planned shared raids and removes its copies. The host leaving ends the alliance.
- **Privacy.** A member's data deletion removes their alliance sign-ups and attendance and replaces their name in the ledger with "Deleted member".

Migration: `20270505150000_raid_alliances` (new tables, `Raid.allianceId`).

## Test steps (Kevin)

Needs two Discord servers with the bot, each with a raid sign-up channel set (your main server and Kevmister28's server work, but the test server only allies with another test server, so mark both or neither as test).

1. In server A as an officer: `/raid alliance create name:Test alliance`, then `/raid alliance invite`. Copy the code.
2. In server B as an officer: `/raid alliance join code:<code>`. `/raid alliance info` in either server lists both guilds.
3. In server A: post a raid with small caps (1 tank), then `/raid alliance share raid:<it>`. A copy appears in B's sign-up channel.
4. Sign up as Tank in A, then as Tank on B's copy with another account: B's player is told they're on the waitlist. Both posts show both names, B's tagged with its guild.
5. Cancel the tank in A: B's waiting tank moves up on both posts.
6. Start the raid in A, run `/raid alliance attendance`, pick who came. Then `/raid alliance loot` for B's player and check `/raid alliance ledger` in B.
7. `/raid alliance leave` in B: its copy is removed. Then in A to end the alliance.
