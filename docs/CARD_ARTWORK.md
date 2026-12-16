# Card artwork slots (13 November 2026)

`src/services/card-backdrop.ts` draws approved paintings behind Discord/website cards. No file, no change: a card without an
approved picture is drawn exactly as before. Analysis and the full slot proposal: the card-art analysis note of 13 Nov.

**Where files go:** `site/card-art/<kind>/<key>.jpg` (or `.png`). One painting per slot, 1200x630 (2400x1260 is fine, it is
downsized), JPEG under about 400 KB. Subject on the right, the left 45 % calm and dark (the text sits there), no text, no logos,
nothing recognisable from another studio. The owner approves each piece before the file is added.

**How it is used:** ladders and the roster card take a 1200x176 band out of the painting for their header (faded into the card);
two-column cards (raid end, battleground end, Hall of Fame) use it whole under the left column. The loader darkens it and checks
that muted card text keeps 4.5:1 contrast where text is drawn.

**Wired slots:** `board/duel`, `board/achievements` (achievements and unlock cards, 14 Nov 2026), `board/battlegrounds`, `board/world-pvp`, `board/crafters`, `board/race-to-60`,
`board/dungeon-season`, `board/activity`, `board/hall-of-fame`, `board/weekly`, `board/season-podium`, `board/rookie-of-the-week`,
`board/member-welcome`, `board/world-pvp-recap`, `raid/molten-core` (chosen from the raid's title or the bosses it killed, English or French;
any other raid uses `raid/default`), `recap/dawn`, `recap/day`, `recap/night` (the daily recap card, one per day by its seed, replacing the
painted scene; "wide" variant), `battleground/<map slug>` (pictures exist for alterac-valley, warsong-gulch and arathi-basin; the slug comes
from the map id, so English and French clients agree. Other maps have no picture yet, and the `default` fallback the card asks for has no file either, so they draw as before), `raid/default`,
`roster/default`. Dungeon paintings stay in `site/dungeon-art/` (dungeon-backdrop.ts).

**When new art shows:** a missing file is remembered for 10 minutes, and a card already drawn is kept in the rendered-PNG cache, so a picture added while the bot runs can take up to 10 minutes (or a restart) to appear. Art ships with the bot deploy (`site/` files are read from disk by the bot).

**Memory:** only finished JPEGs are cached, limited to 4 MB of bytes; pictures are prepared one at a time; absent files are
remembered for 10 minutes so no disk reads happen per render.

## Placeholder art (16 December 2026): generate after the Dec 17 limit reset

**PLACEHOLDER ART is in use on the raid boss kill card** (`card-raid-kill.ts`, PR #1716). The card works today, but its backdrop is a
stand-in: none of the files below exist yet, so the card falls back to `raid/default.jpg` (the orc fortress) for Barrow Deeps and
Hyjal Summit, and to `raid/onyxias-lair.jpg` for Onyxia. 24 paintings are owed: 2 raids and 22 fallen bosses (Hyjal Summit added on
Kevin's request, 16 Dec 2026). Owner decision, 16 Dec 2026: use placeholders now; generate proper art with Kevin's own
Nano Banana or ChatGPT account from a Claude Code session on his PC after his limit resets (Dec 17, 5 AM Toronto). No Blizzard art or
logos. Kevin approves each painting before its file is added.

Each painting: 1200x630 (2400x1260 fine), JPEG under about 400 KB, the same painted look as the other raid paintings, subject on the
right, the left 45 % calm and dark, no text or logos. The kill card puts the boss's name at the top left and the raiders' portraits
along the bottom, so keep the fallen boss in the upper right and middle.

| File (`site/card-art/raid/`) | What it shows | Used by |
| --- | --- | --- |
| `barrow-deeps.jpg` | The Barrow Deeps raid itself (icy barrow halls) | Barrow Deeps raid report and every Barrow Deeps kill card without its own boss painting |
| `boss-chillhowl.jpg` | Chillhowl, fallen | Kill card for Chillhowl (encounter 3491) |
| `boss-elder-tangleclaw.jpg` | Elder Tangleclaw, fallen | Kill card (3486) |
| `boss-khalith-the-dreadspinner.jpg` | Khalith the Dreadspinner, fallen | Kill card (3489) |
| `boss-well-of-sorrow.jpg` | Well of Sorrow, defeated | Kill card (3483) |
| `boss-amethrax.jpg` | Amethrax, fallen | Kill card (3484) |
| `boss-del-lynar-songwood.jpg` | Del'lynar Songwood, fallen | Kill card (3487) |
| `boss-ravus-and-darlissa.jpg` | Ravus and Darlissa, fallen | Kill card (3485) |
| `boss-sonya-darkhallow.jpg` | Sonya Darkhallow, fallen | Kill card (3490) |
| `boss-onyxia.jpg` | Onyxia, fallen | Kill card for Onyxia (1084) |
| `hyjal-summit.jpg` | The Hyjal Summit raid itself (the summit near Nordrassil, after Archimonde's fall) | Hyjal Summit raid report and every Hyjal Summit kill card without its own boss painting |
| `boss-bandalar.jpg` | Bandalar, fallen | Hyjal Summit kill card (encounter id not known yet) |
| `boss-ancient-of-decay.jpg` | Ancient of Decay, fallen | Hyjal Summit kill card (id not known yet) |
| `boss-time-lost-battalion.jpg` | Time-Lost Battalion, fallen | Hyjal Summit kill card (3339) |
| `boss-sylvestris-dusksong.jpg` | Sylvestris Dusksong, fallen | Hyjal Summit kill card (3340) |
| `boss-old-gloomlurker.jpg` | Old Gloomlurker, fallen | Hyjal Summit kill card (3338) |
| `boss-gharalis-the-abyssal.jpg` | Gharalis the Abyssal, fallen | Hyjal Summit kill card (3345) |
| `boss-kathris-the-haunted.jpg` | Kathris the Haunted, fallen | Hyjal Summit kill card (3346) |
| `boss-anara-chillwind.jpg` | Anara Chillwind, fallen | Hyjal Summit kill card (3341) |
| `boss-elder-minderel.jpg` | Elder Minderel, fallen | Hyjal Summit kill card (3342) |
| `boss-tracker-stillwind.jpg` | Tracker Stillwind, fallen | Hyjal Summit kill card (id not known yet) |
| `boss-council-of-thorns.jpg` | Council of Thorns, fallen | Hyjal Summit kill card (3347) |
| `boss-nythus-the-dreambound.jpg` | Nythus the Dreambound, fallen | Hyjal Summit kill card (3348) |
| `boss-the-wild-king.jpg` | The Wild King, fallen | Hyjal Summit kill card (3349) |

File names come from `bossArtKey` (end-cards.ts) on the boss's English name; a new raid's bosses follow the same pattern. Adding a file
needs no code change: the card picks it up after the bot deploy (or within 10 minutes of the file appearing on a running bot).
