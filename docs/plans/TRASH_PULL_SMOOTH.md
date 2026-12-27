# Trash Pull: running smoothly

Kevin, 26 December 2026: "Make sure we also have optimal settings and the game runs perfectly without hiccups", "The game needs to run very
smoothly". What was slow, what changed (branch `claude/trash-pull-smooth`), and how to measure it again.

## What was found

| Where | Why | Now |
| --- | --- | --- |
| Every fight opened on a freeze | Two picture sheets, 4096 pixels wide, unpacked again for each fight on the thread that draws the screen; about forty sound players made as it opened and freed as it closed | Loaded once while the home is idle and kept (`gameImages.ts`, the bank in `sound.ts`, `warmGame`). The fight starts once the first pictures are evenly on screen (`StartGate`), except online, where nobody waits for one phone |
| Big fights | Each frame made some 150 to 250 small arrays and looked up the same colours and sprites again | Reused from frame to frame (`render.ts`). What is drawn is the same, call for call: `run.mjs --same` |
| Dark dungeons | For every pixel, twice a frame, the darkness looked at all sixteen lights, though three to six are lit | It stops at the last lit one |
| Online, on an uneven line | The phone kept two steps in hand, whatever the line, and jumped between a fifth slower and a quarter faster | It keeps up to six when steps come late and fewer again when they don't, and changes its pace too little to see |
| Phones known to be slow | Three seconds of stutter in every fight before the lighter drawing | Light from the first frame |
| Co-op level-up cards | The world slowed for everyone: 10 to 15% of a run, two seconds each time with five players | Full speed, behind a shield (TRASH_PULL_COOP.md) |

## Numbers

NUMBERS

## Measuring again

- `node mobile/scripts/perf/run.mjs`: the time and the small arrays of each frame, for seven fights. With `--same`, a print of everything drawn: equal prints mean the same picture.
- `npx tsx scripts/trash-pull-net-sim.ts`: the real relay and the real phone side, with made-up delays between them.
- `npx tsx scripts/trash-pull-card-sim.ts`: what level-up cards cost a party, by size and by way of dealing them.
- On a phone: the frame meter, in the pause menu.

## Left

- A real phone, then an older one: an emulator has no graphics chip and a computer's processor.
- The two sheets take about 130 MB once unpacked. Smaller sheets, or a format the graphics chip reads as it is, would help phones with little memory. WebP was tried: slower to unpack than PNG, and it loses detail.
- The bot's co-op timer at 33 ms instead of 66: the hero answers the thumb a little sooner online. Needs a bot redeploy.
