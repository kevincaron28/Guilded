<p class="eyebrow">OFFICERS · ABOUT 10 MINUTES</p>

# EP/GP and loot for WoW Forever raids

EP/GP is a fair way to hand out raid loot: players earn **effort points (EP)** for showing up and pay
**gear points (GP)** for the items they get. Whoever has the best ratio gets the next item. Guilded keeps the
points in game, with or without Discord, so nobody needs a spreadsheet.

<figure><a href="/images/addon/10-loot.webp"><img src="/images/addon/10-loot.webp" alt="The Loot page of the Guilded window in WoW" width="778" height="585" loading="lazy"></a><figcaption>The Loot page of the Guilded window, in game.</figcaption></figure>

## How priority works

**Priority (PR) = EP ÷ (GP + base GP).** Base GP keeps a new raider from jumping straight to the top. For
example, 1,000 EP with 100 GP and a base GP of 100 gives a priority of 5. Your guild picks the base GP, the
item prices, the minimum EP and any weekly decay: these are your rules, not Guilded’s.

## Before the first raid

1. **Agree on the rules** with your officers: EP per raid or per boss, bench credit, item prices, off-spec
   costs and decay. Do not change them in the middle of a raid.
2. **Create a raid core** for each team (10- and 20-player cores can keep separate points). In game, the
   Raid pages do it; with the bot, use `/core setup`, then `/core items` for prices.
3. **Pick one officer to record** points each night, so the same award is never given twice.

## On raid night

1. Start the raid from the Guilded window (**Raid**), or with `/guilded start <title>`. Attendance comes from
   the core’s roster; check it.
2. Give EP for attendance and bosses: `/guilded award <player> <amount> <reason>`.
3. Hand out loot with the method your guild chose: **GP bids**, **EP/GP priority**, **loot council** or
   **soft reserves**. Players answer in a popup, or by whisper if they do not have the addon.
4. End the raid. Members see the new standings in game; with the bot, `/epgp balance` and `/epgp history`
   show them in Discord too.

Made a mistake? `/guilded undo` takes back your last award, and `/lead epgp reverse` in Discord keeps the
history with an opposite entry. Never delete saved files to fix a number.

## Questions

**Do members need the addon?** It helps, but players without it can answer loot by whisper.

**Can we use soft reserves instead?** Yes. An officer opens reserves with `/guilded reserve open`; members
reserve in game, with `/loot reserve` in Discord or in the phone app. See [Raid night](/guide/raid-night/).

New to these words? [Words used in Guilded](/guide/words/) explains each one.

Next: [Raid night](/guide/raid-night/) · [Guide for officers](/guide/officers/) · [Every command](/reference/)
