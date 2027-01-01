# Trash Pull: Hardcore heroes

Kevin, 23 December 2026: "maybe a pvp mode launch or hardcore mode eventually?" Outline of "Trash Pull: review and roadmap", built on 1 January 2027 ("do alll the plans") as a
draft. It opens by itself on 6 April 2027 with Season 2; `hardcore` in `site/trash-pull-calendar.json` moves the day without a Play upload.

- The Heroes page gets two tabs: the usual heroes, and **Hardcore**, a second set of up to nine heroes with their own bag, gold, road and key.
- One life. A lost fight on the road ends the hero for good: fallen, out of time, or left. Leaving asks first. The hero goes on the list of the fallen with its
  level and where it fell (the last 30 are kept).
- The fall is written before the result shows, so closing the game there saves nobody. A game that closes in the middle of a fight costs nothing: a phone call or a
  crash must not kill a hero, and with no shared board there is nobody to cheat.
- Hardcore heroes play the road, its dungeons, Heroic and the keyed dungeons. Co-op, Endless and the events keep the usual heroes. The outline had events in too;
  they stay out for now, because their fights are tuned to be lost a few times.
- Titles: **One Life** at level 20, **Deathless** at level 60. The Hall, renown, embers and looks are shared with the usual heroes.
- On the phone only, and in the cloud save. A shared board of the highest Hardcore level would need the bot, and waits for Kevin.

Code: `mobile/src/campaign/hardcore.ts` (rules and words), `save.ts` (the two sets), `CampaignPage.tsx` (the end of a hero), `HeroRoster.tsx` (the tabs and the list).
Needs a look on a phone: the tabs on a short screen, and the result of a lost Hardcore fight.
