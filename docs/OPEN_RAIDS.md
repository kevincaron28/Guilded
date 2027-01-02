# Open guild raids (December 2026)

Kevin's ask (7 December 2026): raids that belong to no raid core, so members can still raid and sign up, with a loot method such
as "need roll, main spec > off spec", sign-up in game, on Discord and on the phone (all linked), one member who signs up as the
leader or organiser (sends the invites, pugs the missing seats on raid night), and community points for taking part, with a
bonus for the leader.

## What a member sees

- **Post one from the group finder** (31 December 2026): **Post a group** > **Raid** opens one form: the raid, the day (two weeks), the
  time (with an end if they know it), the loot (default picked) and a note. A bare `7:00` asks morning or evening, and **Other date…**
  takes any day, see [RAID_TIMES.md](RAID_TIMES.md). Anyone who runs a raid core is first asked who
  the raid is for, see "From the group finder" below.
- **Post one by command:** `/raid open title:<name> time:<friday 8pm>` (any member). Options: `loot` (default *Need roll, main spec > off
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

## From the group finder (31 December 2026)

Kevin: "should we have the option to create an open raid or even a core raid from the research de group channel and module?", then "make
open raids available for members also to create". `src/commands/finder-raid.ts`.

- **Members** get the open raid form at once. It is posted in the raid signup channel, not in the group finder channel. Same limits as
  `/raid open`: 2 planned at a time each, no ping, nothing on the website, no EP unless an officer approves it.
- **Raid Leaders and core officers** pick who it is for: everyone, or a core they run. A core's raid is private as everywhere else
  ([CORE_PRIVACY.md](CORE_PRIVACY.md)): it goes in the core's own channel, never in the signup channel, the guild's in-game calendar or
  the website, until an officer presses Recruit. It keeps the core's seats when the raid has the core's size.
- **Edit and cancel:** the poster and the leader (**👑 Lead** > Edit, Cancel raid), Raid Leaders and officers. Nobody else.
- **The leader leaves the server:** the raid stays, its post asks for a leader and the officer log says so.
- **Raid Leaders only:** `/setup start`, step 7, **Members post raids** (`GuildSettings.openRaidsLeadersOnly`, off by default) covers the
  finder and `/raid open`. Members then no longer see Raid in the menu.
- **Other servers:** every server's members could already post open raids with `/raid open`. With the update the choice shows in every
  server's group finder that has a raid signup channel. The pinned message names raids after **Update bot messages** in `/setup start`.
- **Attendance:** members' open raids no longer count in the merit attendance rate (loot priority), so skipping one costs nobody. A guild
  with open raids only keeps counting them. The officers' attendance record and the community points stay as below.
- A server that switched the merged finder off keeps its one-click dungeon form; raids are posted there with `/raid open`.
- **From the phone** (1 January 2027): Guild > Raids > **Post an open raid**, for every member: the raid, the day, the hours with an optional end,
  the loot and a note. `GET`/`POST /api/v1/me/open-raid` (`src/mobile-v1/open-raid.ts`), with the same rules and the same morning-or-evening
  question. Core raids are not offered there: they stay with the people who run a core, in Discord.
- **From the addon:** the bot takes an open raid in the group post the addon already sends (`dungeon = "raid-barrow"`, `day`,
  `when`, `loot`, `note`; `raidOfPost` in `src/services/finder-addon.ts`). All three places make the raid in `src/services/open-raid-post.ts`.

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

## One player shown twice (14 December 2026)

A player who signs up on Discord with no character linked ("Frank") and also answers the in-game event with a character
linked to nobody ("Frank Shifter 🎮") is one player. Four rules keep them on the post once:

- Automatic: when the Discord name is the character's whole name or first name, the 🎮 answer is left out. This runs when the
  post, the phone roster and the addon's list are drawn (`withoutNamedDoubles` in `src/services/calendar-sync.ts`), so a
  Discord sign-up made after the last calendar read counts too.
- Officer: 🛡️ Officer → **Same person** picks a 🎮 answer, then the signed-up member it is. The mark is kept for the server's
  later raids (`RaidSamePerson`, `src/services/raid-same-person.ts`) and can be undone from the same menu. It is not a character
  link: nothing goes on the member's profile, so players who don't want to link keep that choice. The stored in-game answers
  are not changed; the mark only hides the answer while that member has a sign-up on the raid.
- The player's own word (1 January 2027, `src/services/raid-mine.ts`): someone signed up on Discord with one character while another
  of theirs, linked to nobody, answers in game. Nothing the bot sees proves it: the names differ, a companion also uploads what
  guildmates did (`guildmate-relay.ts`), and two friends look the same as one player with two accounts. So the private answer under a
  role button, and the Class & role panel, list the raid's 🎮 answers the bot knows and ask "Is one of these characters you?". A yes
  is the same link as Link a character in `/character list`, with a Not mine button; "None of these" is a BLOCKED claim per name shown, so it is not asked
  again. No message is sent, no pair is ever suggested to a player, and no answer changes nothing. The Officer menu names the 🎮
  answers left over, next to Same person.
  - **How often.** A sign-up reply asks a player about each character once, ever, on any raid (an ASKED claim, shared with the "Is this
    your character?" private message, so the two never both ask). Choosing a spec or class in that same reply keeps the menu it
    had. Afterwards only the Class & role panel, which the player opens themselves, still has the menu, without the question, until
    they say yes or none. A raid whose 🎮 answers are all known, or that has none, asks nothing.
  - **A false claim.** Only names on that raid's own 🎮 list, linked to nobody, can be picked. A pick is a "named" link: reported, not
    confirmed, and never proof. Characters at an officer rank of the WoW guild (`knownOfficerLevel`, or a rank mapped to the same
    Discord role as one) are not listed, unless the player already has one, because an in-game rank can give a Discord role
    (`rank-roles.ts`). Each pick writes one line in the officers' log. The real player gets it back without an officer as soon as their
    own companion sends that character (`contestCharacter`, with an undo by private message); naming it instead sends the question to
    the officers. An officer uses `/character unlink` (that member is never offered it again) or `/character move`. The one who
    picked it has Not mine, and Link a character in `/character list` takes back a "none of these".
  - **Private core raids.** The question follows `visibleRaidWhere`: a core raid that isn't recruiting names its 🎮 answers only to its
    core and those already down for it, and nobody else can pick from it.
- Already linked: the stored answers keep a name as "linked to nobody" until the next calendar read. `samePeopleOf` also looks up who
  each name is linked to by now, so the player shows once at once.

## The raid's minimum level (2 January 2027)

`src/services/raid-level.ts`, for every raid (open or core). `RAID_MIN_LEVEL` holds the minimum per instance: level 60 for Barrow
Deeps, Hyjal Summit and Onyxia's Lair, the level Blizzard's raid overview of 20 October 2026 gives for each. A raid is recognised by
the name in its title; a title that names none has no minimum.

- **Known and recent only.** The level is the higher of the character's own and the guild roster's, and counts for 72 hours after it was
  read (2 hours when the character is one or two levels short). Unknown and older levels stop nobody and mark nobody.
- **Discord buttons and the phone app:** a new "I'm in" with a character that is too low is not saved. Discord offers the player's own
  characters that can go, in a menu; the phone names one. Maybe stays open, so someone still leveling is on the list without a seat.
  A place already held with that character stays, also when its role changes.
- **In game** (the calendar, the addon's sign-up page): nothing can answer the click, so it is saved and marked. Needs no addon release.
- **The post** marks each one with `⬆️ 48` and explains it in one line; the Officer menu names them. Nobody is removed or moved by the bot.
- **Raid leaders and officers:** their own sign-up follows the same rule as everyone's, and leading needs a place on the raid. An officer
  can still seat somebody under the level by hand: the player presses Maybe (or is on the waitlist), then 🛡️ Officer → **Signups** moves
  them into the raid. That has no level check on purpose; the post keeps showing `⬆️ 48`, and a later role change keeps the place. A player invited in the game's calendar who accepts there is kept and marked too.
- Partner guilds' posts of a shared raid have no Maybe button, so they are left as they were.
- `npm run raids:level-check` (read only) lists who the rule would mark on the upcoming raids.

## Research notes

Raid-Helper and similar bots put the loot rules in the event description and let servers add a "Raid Leader" sign-up role; pug
raids most often use need-before-greed with main spec over off spec, or soft reserves. Guilded keeps the loot method a fixed choice
(so the addon and the phone can show it in every language) and makes the leader a seat of its own with real duties: invites,
filling seats, attendance.

## Raids made from in-game events (11 December 2026)

Kevin: "can the bot create those events and cancel them automatically in Discord so everything is sync". Before, an in-game guild
event with no Discord raid only gave the officers a "create one with /lead create" line. Now (`services/calendar-sync.ts`):

- **Made.** A guild event of type Raid (or of no known type, from older addons) with no Discord raid at the same time gets one,
  from a calendar read at most 12 hours old, for an event starting more than 5 minutes ahead. A core's raid when the event names
  a core; otherwise an open raid with the loot method picked (default **MS > OS +1**) and the event's maker as leader when their
  character is linked (else the 👑 Lead button). The raid preset comes from the raid picked in the event window (Onyxia, Hyjal,
  Barrow Deeps), else a raid named in the title. The event's in-game answers sign people up as before. Officers get one
  "Made Discord raid ..." line instead of the old "create it" alert.
- **Never twice.** The raid keeps the event's id (`Raid.gameEventRef`, unique per server; migration
  `20270421090000_raid_game_events`). A Discord raid within 30 minutes under another title blocks it (reported instead). The
  addon never makes an in-game copy of such a raid (`gref` in `GuildedRaids`, whole title kept).
- **Followed.** A new title or time on the event moves the Discord raid (only raids made this way; raids made on Discord stay
  Discord's). A read older than the raid's last one changes nothing.
- **Cancelled.** An event deleted in game cancels its raid once two calendar reads at least 10 minutes apart both missed it
  (`calendarScannedAt`, sent by companions from this release on; older companions cancel nothing). An empty read while two or more
  made raids are expected is ignored (a calendar that had not loaded). An event renamed "CANCELLED - ..." cancels at once.
- **Choosing core, loot and leader in game.** Guilded's panel beside the game's Create Event window (`Calendar.lua`, plain cycling
  buttons, no dropdowns) writes one line into the event description: `Core: Pull Before Ready` or
  `Core: none | Loot: MS > OS +1 | Lead: Kevin`. Officers without Guilded can type the same words (`Core:`, `Loot:` with SR, +1,
  MS > OS, group, master, council, `Lead:`); a core's whole name in the title or description also counts.
- Other tools checked first: Raid-Helper (Bridge, Calendar Helper) and Guilds of WoW go Discord/website → game with import
  strings; none picks a core or loot rule while making the event in game.

Loot (Kevin, 11 December 2026): open raids default to **MS > OS +1** (a player who already won a main-spec item that night rolls
after those who have not); raids made before keep MS > OS. Soft reserve stays an option (`/loot reserve`).

Event maker (Kevin, 11 December 2026: "make the raid creator lead by default with option to not be lead"): the maker of the
in-game event leads its open raid and is signed up, also on an open raid already made with no leader (the addon reads the maker
from the event, or from the invite list's CREATOR row). Opt out: the panel's Leader button "not me" (`Lead: volunteer`), or on
Discord Step down / Can't come; once the maker has any answer on the raid the game never makes them lead again. An event picked as
PvP or Other by mistake still counts when its title or description says raid or names a raid.
A maker whose character is linked to nobody shows as the lead by character name (🎮 Name on the post, "Name 👑" first
in the Answered in game list); the first sync after they link the character makes them the real leader and signs them up.

In-game sign-ups (Kevin, 11 December 2026): the game's own Accept / Tentative ask no role. Beside the game's event window the
addon shows a Guilded sign-up panel: the role (Tank, Healer, Melee DPS, Ranged DPS) and Coming / Tentative / Can't, sent with the
character being played. The role is guessed first (the character's last picked role, a damage-only class, else the talent tree with
the most points) and shows "guessed" until the player clicks it; the panel says whether the character is linked to Discord. A player
without the addon who answers in the game's calendar gets their core role, else the role they last picked themselves, else a guess
from class and recorded spec. On Discord a guessed role has a ❔ after the name (`RaidSignup.roleGuessed`, migration
20270422090000_signup_role_guessed); any sign-up the player makes on Discord clears it.
