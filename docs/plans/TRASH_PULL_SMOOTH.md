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

None of these are from a real phone. Before is main on 26 December 2026 (8ee899f).

**An Android emulator on a GitHub computer** (no graphics chip; both versions on the same emulator, one after the other, six fights of 28 seconds each):

| | Before | After |
| --- | --- | --- |
| Longest stop in a fight, after the first fight | 0.33 to 0.73 s, in every fight | 0.06 to 0.17 s |
| Longest stop in the very first fight, as it opens | 2.0 to 2.2 s | 1.4 s |
| From opening a fight to its first picture | about 1 s | about 0.1 s |
| Memory in use | 270 to 410 MB | 260 to 310 MB |
| Pictures a second | 31 to 36 | 30 to 35: the same, this computer's own drawing is the limit |

**The drawing code alone** (`mobile/scripts/perf/run.mjs`, average time for one frame's work, without the drawing itself):

| | Before | After |
| --- | --- | --- |
| Biggest crowd, up to 132 monsters | 1.08 ms | 0.75 ms |
| A dungeon in flames | 1.19 ms | 0.97 ms |
| Party of five | 0.64 ms | 0.55 ms |
| One hero | 0.65 ms | 0.59 ms |
| Small arrays made each frame | 143 to 247 | 1 |

The darkness, drawn by a computer's processor with three lights: four times faster (60.5 to 14.9 s for the same 30 pictures), pixel for pixel the same.

**Online, simulated** (the real relay and phone code, made-up delays, five players):

| | Before | After |
| --- | --- | --- |
| Good 4G: time stood still, in a minute | 175 ms | 113 ms |
| Poor 4G: time stood still, in a minute | 2.5 s | 1.2 s |
| Poor 4G: from the thumb to the hero | 335 ms | 447 ms: the price of fewer stops |
| Home Wi-Fi | no stops | no stops |

**Level-up cards, five scripted players** (they read for 1.4 s, a guess):

| | Slowdown | Shield |
| --- | --- | --- |
| Share of the run slowed | 15% | 0% |
| Fights won | 75% | 73%, the same within chance |
| Length of a run | 148 s | 140 s |

## Measuring again

- `node mobile/scripts/perf/run.mjs`: the time and the small arrays of each frame, for seven fights. With `--same`, a print of everything drawn: equal prints mean the same picture.
- `npx tsx scripts/trash-pull-net-sim.ts`: the real relay and the real phone side, with made-up delays between them.
- `npx tsx scripts/trash-pull-card-sim.ts`: what level-up cards cost a party, by size and by way of dealing them.
- On a phone: the frame meter, in the pause menu.

## Left

- A real phone, then an older one: an emulator has no graphics chip and a computer's processor.
- The two sheets take about 130 MB once unpacked. Smaller sheets, or a format the graphics chip reads as it is, would help phones with little memory. WebP was tried: slower to unpack than PNG, and it loses detail.
- ~~The bot's co-op timer at 33 ms instead of 66~~ Built 1 January 2027, out with the next bot redeploy. Simulated with `TICK=33 npx tsx scripts/trash-pull-net-sim.ts`: on good 4G a party of two stops 1 time a minute instead of 2.5, and the hero answers the thumb about 10 ms sooner.
