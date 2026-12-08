# Open guild raids (December 2026)

Kevin's ask (7 December 2026): raids that belong to no raid core, so members can still raid and sign up, with a loot method such
as "need roll, main spec > off spec", sign-up in game, on Discord and on the phone (all linked), one member who signs up as the
leader or organiser (sends the invites, pugs the missing seats on raid night), and community points for taking part, with a
bonus for the leader.

## What a member sees

- **Post one:** `/raid open title:<name> time:<friday 8pm>` (any member). Options: `loot` (default *Need roll, main spec > off
  spec*; also soft reserve, group loot, master looter, loot council), `preset` (seat caps by raid size), `tanks`/`healers`/`dps`,
  `description`, `lead` (default yes: the poster leads it). A member may have 2 planned open raids at once; Raid Leaders have no
  limit. An open raid never gets a core, not even the guessed one `/lead create` uses.
- **The post:** the usual sign-up post with two more facts, *Loot* and *👑 Leader* ("wanted: press 👑 Lead" when nobody leads),
  and a **👑 Lead** button.
- **👑 Lead:** a signed-up (or waitlisted) member becomes the leader if the seat is free. The leader, the poster and Raid Leaders
  get a private **Leader panel**: Start, Voice attendance (everyone in the leader's voice channel is marked present), Invite lines,
  Call for players (the open seats in the raid sign-up channel, with "whisper <leader> in game"), End, Step down, Cancel raid.
  A leader who cancels their sign-up stops leading, and the post asks for a new one.
- **Two hours before:** the leader gets one DM with the missing roles, who is late, the loot method and copyable `/invite Name`
  lines. With no leader yet, the poster gets a DM saying so. Once per raid; a new leader gets theirs again.
- **In game** (addon, `/guilded signups`, Raids > Sign-ups page): an open raid shows "Loot: … · Leader: …" or "Leader wanted" and
  a **Lead** button (`/guilded signups lead N`). Lead signs the player up if needed and saves `lead = true` on their answer; the
  companion uploads it and the bot makes them the leader if the seat is still free. The addon drops the request once the standings
  name a leader; the bot ignores a request older than a day.
- **On the phone:** the raid card shows the loot method and the leader, and "👑 Lead this raid" / "Step down as leader".

## Voice channel and Discord event

- **Own voice channel:** two hours before an open raid starts, the bot makes a voice channel "🔊 <raid title>" next to the
  sign-up channel, seen by the same members (only the sign-up channel's view rights are copied). After the raid (ended,
  cancelled, or 4 hours after the start when nobody pressed End) it is deleted as soon as it is empty, and at the latest
  2 hours after the raid. `Raid.tempVoiceChannelId` (migration `20270416090000_open_raid_voice`), `src/services/open-raid-voice.ts`,
  run every 5 minutes with the raid reminders. Core raids keep their core's voice channel.
- **Discord event:** a raid's event lives in its voice channel when one has the sign-up channel's audience (the core's, the
  raid's own, or any matching one). Before the raid's own channel exists, a raid whose sign-up channel is private is listed
  server-wide (title and time only) instead of failing with `event-private-venue`; the event moves into the voice channel
  once it is made. Community activities never fall back to server-wide.

## Community points

When a raid ends (any guild raid, open or core, via `/lead end` or the Leader panel), everyone who showed up gets **15 community
points**, and the leader **15 more** if they showed up. "Showed up" means an attendance record (Present, Late or Benched: voice
attendance, the panel, `/lead attendance`) or a signed-up character named in the addon's boss-kill roster while the raid ran.
An explicit Absent wins over the kill roster.

Guards against farming (a member opening a raid, marking friends present and ending it at once):

- the raid must have run at least **60 minutes** (started to ended), or nobody gets points;
- at least **5 members** must have shown up, or nobody gets points (so no leader bonus either);
- on open (member-run) raids only **verified** attendance counts: voice attendance and the addon's boss-kill rosters, never a
  hand-marked Present;
- a member earns at most **45 raid points per raid week** (Tuesday 15:00 UTC reset), leader bonus included.

Points are written through `recordCommunityPoint` under the community lock, so milestone badges follow. The ledger is
append-only: a correction after the end (attendance changed) writes a REVERSAL row (`<key>#<n>`), never deletes, because the
points may already be spent; running it again never doubles anything. Keys: `raid:<raidId>:<userId>` and
`raidlead:<raidId>:<userId>`. Nothing is given without an active community season on the server. Values: `OPEN_RAID_POINTS`,
`RAID_POINTS_MIN_MINUTES`, `RAID_POINTS_MIN_PRESENT` and `RAID_POINTS_WEEK_CAP` in `src/services/open-raid.ts` (recommended by the
community points balance review, 7 Dec 2026; the owner can change them).

## Where it lives

- `src/services/open-raid.ts`: the rules (loot methods, volunteer/step down, the brief, points, the two-hour job).
- `src/commands/raid-open.ts`: `/raid open`, the 👑 Lead button and the Leader panel (`raidlead:` buttons).
- `prisma/migrations/20270413090000_open_raids`: `Raid.open`, `lootMethod`, `leaderMemberId`, `leaderPromptAt`.
- Sync: `upcomingRaidsForAddon` (bot) → `openRaidToLua` (companion) → `Calendar.lua`/`RaidSignup.lua`; the answer's `lead` goes
  back through `lua-export-content.mjs` and `applySignupAnswers`. Phone: `lead` on `POST /api/v1/me/raid-signup`, and
  `open`/`leader`/`leading`/`loot` on each raid of `GET /api/v1/me/raid-signups`. All additive: older addons, companions and apps
  ignore the new fields.

## Answers in the game calendar (8 December 2026)

- WoW marks whoever creates an in-game event Confirmed by itself. The addon no longer sends that automatic answer to Discord
  (`readInvites` in `Calendar.lua` skips a CONFIRMED creator), and Discord stays the sign-up list either way.
- After an officer's calendar sync by click, the addon sets that player's own game answer to their Guilded answer
  (`RaidSignup.lua` `alignCalendar`, once per event per session): signed up or waitlisted → Available/Sign up, tentative →
  Tentative, "can't come" → Decline. The bot sends who said "can't come" as `out = { names }` on each of the nearest raids
  (`cancelledNames`, `raidOutToLua`; a new field older addons ignore). Other players' game answers cannot be set by an addon.
- Discord: pressing ✖ Can't come again on a "can't come" answer removes the answer (as the phone's Remove my reply).

## Research notes

Raid-Helper and similar bots put the loot rules in the event description and let servers add a "Raid Leader" sign-up role; pug
raids most often use need-before-greed with main spec over off spec, or soft reserves. Guilded keeps the loot method a fixed choice
(so the addon and the phone can show it in every language) and makes the leader a seat of its own with real duties: invites,
filling seats, attendance.
