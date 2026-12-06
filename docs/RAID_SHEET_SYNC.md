# Raid sheet sync (`/core sheet`)

Since 6 December 2026 the bot can keep a Google Sheet filled with each raid core's roster, attendance, loot, wishlists and boss
kills. Officers link a sheet once; the bot writes it every 15 minutes. Code: `src/services/sheet-sync.ts` (what is written),
`src/services/google-sheets.ts` (Google sign-in and the Sheets API, no extra library), `src/commands/core-sheet.ts` (the command).

## One-time setup on the bot server (owner)

The bot writes as a Google **service account**. Without one the feature is off and `/core sheet` says so.

1. Open <https://console.cloud.google.com/>, create a project (any name, e.g. "Guilded bot").
2. APIs & Services > Library > **Google Sheets API** > Enable.
3. APIs & Services > Credentials > Create credentials > **Service account**. Any name ("guilded-sheets"); no roles needed.
4. Open the new service account > Keys > Add key > Create new key > **JSON**. A file downloads. This file is a password:
   never commit it, never paste it in Discord.
5. Copy it to the bot server, outside `/opt/guilded` (the updater replaces that folder), owned by the bot's user
   (`guilded`) and readable only by it: `/etc/guilded/guilded-sheets.json`, `sudo chown guilded /etc/guilded/guilded-sheets.json`,
   `sudo chmod 600 /etc/guilded/guilded-sheets.json`.
6. Add to the bot's `.env.local`: `GOOGLE_SERVICE_ACCOUNT_FILE=/etc/guilded/guilded-sheets.json`, deploy (the migrations
   `20270409090000_sheet_link` and `20270411090000_sheet_link_unique`) and restart.
7. The service account's address is what officers share their sheet with. `/core sheet action:status` shows it.

Live since 6 December 2026: Google Cloud project `learned-hour-516917-s4`, service account
`guilded-sheets@learned-hour-516917-s4.iam.gserviceaccount.com`, key at `/etc/guilded/guilded-sheets.json` (bot restarted
17:39 UTC on 777d5d8a).

## One-click "Create my sheet" (optional, owner setup)

`/core sheet action:create` gives the officer a "Create my sheet" button. It opens Google sign-in asking only for
`drive.file` (the bot sees only files it creates, never the rest of their Drive), builds a copy of the template in the
officer's own Drive, shares it with the service account as Editor without an email, links it to the server and runs the
first sync. No link code is needed: the sheet is created for that server. The button lasts 30 minutes. Service accounts
have no Drive storage of their own, which is why the sheet is made with the officer's sign-in.

One-time setup in the same Google Cloud project (`learned-hour-516917-s4`):

1. APIs & Services > Library: enable the **Google Drive API** (the Sheets API is already on).
2. OAuth consent screen: User type **External**, app name "Guilded", support email, scope
   `https://www.googleapis.com/auth/drive.file`, then **Publish app** (In production). `drive.file` is a non-sensitive
   scope, so no Google review is needed; until it is published only listed test users can sign in.
3. Credentials > Create credentials > OAuth client ID > **Web application**, authorized redirect URI
   `https://guildedwow.com/auth/google-sheet/callback`.
4. On the bot server add `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` to `.env.local` (with `PUBLIC_SITE_URL`
   and `WEB_SESSION_SECRET`, already set) and restart. The website Worker must be deployed with the `google-sheet` routes.

Without these settings `action:create` explains the manual copy below.

## Linking a sheet (officers)

1. Make your own copy of the template: <https://docs.google.com/spreadsheets/d/1AFfdBTrmZbgiiNTS6_EQ8z0xsNb8KzjT0y8qWzT2MeE/copy>
   (Google asks "Make a copy"; the copy is yours, in your Drive). The template has the formulas and Dashboard, no data.
2. In your copy: Share > add the bot's service account address as **Editor** (`/core sheet action:status` shows it).
3. In Discord: `/core sheet action:link url:<your copy's link>`. The bot answers with a code like `GUILDED-1A2B3C4D`.
4. Type that code into any cell near the top of the sheet (the template has a "Guilded link code" cell on Teams & Config,
   Q4), then run the same command again. The first sync runs at once and says how many rows it added. The code can be
   deleted afterwards.
5. `/core sheet action:sync` syncs now, `action:status` shows the last sync and any error, `action:unlink` stops the bot
   writing (nothing in the sheet is changed or deleted).

One sheet per in-game guild, and one server per sheet. Officers, Guild Masters and Administrators only.

### Why the code

The bot can edit every sheet shared with it. Without a check, an officer of another server who knew a sheet's address
could link it and the bot would write their guild into someone else's sheet. So:

- a sheet already linked by one server is refused for every other server (also enforced by a unique index), and
- a new link needs the server's own code typed into the sheet, which only someone who can edit that sheet can do.
  The code is fixed for a server and a sheet (`sheetLinkCode` in `src/services/sheet-sync.ts`).

Links made before this check (Kevin's Raid Cores sheet, 6 December 2026) keep working.

## The template

`Guilded Raid Cores (template)` in the owner's Drive (id `1AFfdBTrmZbgiiNTS6_EQ8z0xsNb8KzjT0y8qWzT2MeE`), shared
read-only with anyone who has the link. It is the Raid Cores layout with the sample rows removed: the formula columns
(Roster Attendance % and Active Flag, the Attendance role lookup and summary, the Dashboard) stay, and the Dashboard's
"Boss Progression by Core" names now follow Teams & Config. Edit it in place to change what new guilds start from;
existing copies do not change.

## What the bot writes

The sheet follows the "Raid Cores" layout. Tabs and columns are found by their names (in a tab's first 15 rows, any column
order), so moving columns or adding your own is fine. A tab or column the sheet does not have is skipped and named in the
command's answer.

| Tab | Rows matched by | Columns the bot writes |
| --- | --- | --- |
| Roster & Gear | Character Name + Raid Core | Roster Status, Class, Spec, Role, Armor Type, Equipped iLvl, Enchants & Gems, Consumables Ready, Attunement / Vault, Attendance %, Active Flag |
| Attendance & Bench (left table) | Raid Date + Raid Core + Character Name | Role, Attendance Status, Notes (only when the raid leader wrote one) |
| Loot & Wishlist | Date + Item Name + Character Name | Raid Core, Boss, Priority/Status (Awarded, or the wishlist priority) |
| Boss Progression | Raid Core + Raid Instance + Boss Name | Status (Killed; "Not Started" only into an empty cell), Kills, First Kill Date |
| Teams & Config | Core Name | Target Size, Raid Days, Status ("Active" only into an empty cell; Archived) |

Rules that keep the sheet yours:

- Every other column (Notes, Strategy Notes, Tier Token, Lockout, Best Pull %, Upgrade Track, Raid Leader, ...) is never written.
- A cell with a formula is never overwritten. The Dashboard tab is not touched. In the template, Attendance %, Active Flag,
  the attendance Role and the attendance summary (Attendance %, Bench Count) are formulas, so the sheet computes them from
  what the bot writes. A row holding only formulas counts as empty, so new rows fill it.
- A value the bot does not know leaves the cell as it is (e.g. item level for a raider without the companion).
- Rows are never deleted. A roster row the bot no longer has (left the core, or typed by hand) gets Active Flag 0.
- Only changed cells are written, so a quiet sync leaves no edit in the sheet's history.
- New rows go under the last row of their table. Delete sample rows by hand before linking if you do not want them.

Where the data comes from: core rosters (`/core`), raid attendance saved by the raid leader (last 120 days), the gear check
each raider's addon uploads through the companion (last 14 days), tracked attunements, loot awards (last 180 days),
wishlists, and boss kills recorded by the addon (`RaidProgress.lua`). A kill belongs to the core whose characters were most
of the guild members in the kill; a core's raid comes from its size (10 Barrow Deeps, 20 Hyjal Summit, 40 Onyxia's Lair).
Dates are the guild's own calendar day (`/config` timezone).

## Not automatic yet

- **Lockout** and **Best Pull %** / "Prog": the addon records only kills and does not report saved instances. A later
  officer-only addon addition (wipes with the boss's remaining health, each raider's own lockouts) can fill them.
- **Tier Token**, **Upgrade Track**, **Raid Leader**: no data for WoW Forever yet.
- An "Excused" attendance status: the bot has Present, Late, Absent and Benched.
