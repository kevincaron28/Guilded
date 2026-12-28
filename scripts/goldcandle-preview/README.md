# GoldCandle preview stills

Draws GoldCandle's window from the real addon code, without the game, for a quick look at a layout change before an
in-game test. Not a substitute for in-game captures (the CurseForge gallery uses real ones): fonts are stand-ins,
item icons are lettered tiles and the auction house is the test mocks plus `scenes/world.lua`.

```
node scripts/goldcandle-preview/dump.mjs post_edit /tmp/post_edit.json
python3 scripts/goldcandle-preview/render.py /tmp/post_edit.json /tmp/post_edit.png --crop 0,40,960,640
```

- `dump.mjs` loads `tests/lua/harness.ts`'s small WoW, `frames.lua` (frames that record anchors, sizes, colours and
  text), the auction house mocks of `tests/lua/goldcandle.test.ts`, `scenes/world.lua`, every file in
  `GoldCandle.toc`, then plays `scenes/<scene>.lua` and writes the frames as JSON.
- `render.py` (Pillow) resolves the anchors and draws them, twice the game's size.
- Scenes: `mail_question` (crop `640,40,1060,220`), `level_choices` (Craft > Level up, a picked step and its backup crafts; the window is centred there, so crop
  `540,130,1170,730`), `list_paste`, `list_kept` and `list_buy` (a pasted shopping list: the box, the kept list, its scan; shared
  start `setup_lists.lua`), `post_detail` (detail panel), `post_edit` (Edit post open), `post_left` (window at the right edge: the panel
  opens on its left), `new_items` (Buy tab before a scan, with a great deal and the new items list; crop
  `15,75,625,625`), `daily_post` (the Daily run's Post step), `profession_stats` (the panel and the recipe list
  figures in the game's Engineering window, a plain stand-in here; to draw over a real screenshot instead, give
  `dump.mjs` `--backdrop` and `render.py` `--backdrop screenshot.png`). `setup_post.lua` is their shared start.
