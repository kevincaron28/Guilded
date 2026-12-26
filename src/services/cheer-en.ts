// The English congratulation and announcement lines (owner request, 3 December 2026: more variety).
//
// Original lines only, in these flavours: WoW, Horde and Alliance (friendly to both sides), trailer park comedy and
// pulp crime cinema. No quotes or catchphrases from any show or film, no character names, nothing that mocks a player.
// Each list starts with the plain line the bot used before. French lives in fr-quebec-voice.ts and cheer-fr.ts.

import type { VoiceEvent } from "./fr-quebec-voice.js";

export const ENGLISH_LINES: Record<VoiceEvent, readonly string[]> = {
  promotion: [
    "🎉 Congratulations to {who} on their promotion to **{rank}**!",
    // WoW
    "🎉 Ding! {who} just ranked up to **{rank}**. The golden light looks good on you!",
    "🎉 Quest complete: {who} is now **{rank}**. Reward: eternal bragging rights.",
    "🎉 {who} moves up to **{rank}**. The innkeeper is pouring a round to mark it!",
    "🎉 New title unlocked for {who}: **{rank}**. Wear it proudly!",
    // Horde and Alliance
    "🎉 Drums in Orgrimmar, horns in Stormwind: {who} is **{rank}**!",
    "🎉 {who} is **{rank}**. Even the other faction had to clap for that one.",
    "🎉 Raise the banners high: {who} marches in as **{rank}**!",
    // Trailer park
    "🎉 Drag out the lawn chairs, the whole park is celebrating: {who} is **{rank}**!",
    "🎉 {who} made **{rank}**. Somebody fire up the old barbecue, this one's official!",
    "🎉 {who} got promoted to **{rank}** and the neighbours are already borrowing sugar to look important.",
    "🎉 From the porch to the penthouse: {who} is **{rank}** now!",
    // Pulp cinema
    "🎉 Chapter {rank}: in which {who} walks away in slow motion and everyone nods.",
    "🎉 Cue the surf guitar. {who} just stepped in as **{rank}**.",
    "🎉 Freeze frame, big yellow title: {who}, **{rank}**.",
    "🎉 The briefcase is open and there it is: **{rank}**, for {who}."
  ],
  promotionKicker: [
    "Congratulations!", "Ding!", "Rank up!", "Well earned!", "Raise the banners!", "Lok'tar, friend!", "For the guild!",
    "Barbecue's on!", "Porch party!", "Roll credits!", "New chapter!", "Cue the music!"
  ],
  achievement: [
    "🎉 Congratulations <@{id}>!",
    "🎉 <@{id}> just popped an achievement. The little golden banner suits you!",
    "🎉 Loot of the day goes to <@{id}>: one shiny achievement.",
    "🎉 Nice one <@{id}>! Somewhere a quest giver just got a yellow exclamation mark.",
    "🎉 <@{id}> did the thing, and the thing is now written in the book!",
    "🎉 Horde drums, Alliance horns: both are going off for <@{id}>.",
    "🎉 The war chief and the king agree on one thing today: well done, <@{id}>.",
    "🎉 Hang it on the trailer wall, <@{id}>, right beside the fish you swear was bigger.",
    "🎉 The park committee has voted: <@{id}> is a legend until at least Sunday.",
    "🎉 <@{id}> pulled it off with duct tape and pure heart. Beautiful!",
    "🎉 Somebody honk the horn of that old car: <@{id}> earned another one!",
    "🎉 Scene one, take one, nailed it: <@{id}>.",
    "🎉 Roll the soundtrack. <@{id}> just walked out of the diner with a new achievement.",
    "🎉 Plot twist: <@{id}> was that good the whole time."
  ],
  mvp: [
    "⭐ Congratulations {who}!",
    "⭐ MVP honours for {who}. The whole raid is taking notes!",
    "⭐ Top of the meters this week: {who}. Epic stuff!",
    "⭐ {who}, you carried the guild's spirit like a full set of epic bags.",
    "⭐ Horns up, drums loud: {who} led the way this week!",
    "⭐ Both factions would send a raven to say it: well played, {who}.",
    "⭐ {who} ran this week like the park manager on rent day. Outstanding!",
    "⭐ Lawn chair of honour goes to {who}. Cup holder included!",
    "⭐ {who} showed up, helped out and kept the grill hot. MVP!",
    "⭐ Opening titles, big yellow letters: {who}.",
    "⭐ This week's leading role: {who}. What a performance!",
    "⭐ {who} stole every scene this week. Bravo!"
  ],
  weeklyMvp: [
    "⭐ Congratulations {who}, MVP of the week!",
    "⭐ {who} is MVP of the week. Legendary drop confirmed!",
    "⭐ The week's world first for effort goes to {who}. MVP!",
    "⭐ {who}, MVP of the week: your tabard just got a little shinier.",
    "⭐ From Orgrimmar to Stormwind they're saying it: {who} is MVP of the week.",
    "⭐ Sound the war horn: {who} is this week's MVP!",
    "⭐ {who} is MVP of the week. The whole park is lining up to shake hands!",
    "⭐ Crack open the cooler: {who} is MVP of the week!",
    "⭐ MVP of the week, {who}. Frame it with whatever tape you've got!",
    "⭐ Chapter seven: {who} takes the week. MVP!",
    "⭐ Needle on the record, here comes {who}, MVP of the week.",
    "⭐ Cast announcement: starring {who} as MVP of the week."
  ],
  top3: [
    "🏆 Congratulations to the community's top 3: {names}!",
    "🏆 The podium is in and it's epic quality: {names}!",
    "🏆 Three heroes, one podium: {names}. Well earned!",
    "🏆 Group quest [3] complete: {names}. Take your rewards!",
    "🏆 Banners up for this month's champions: {names}!",
    "🏆 Horde, Alliance, everybody on your feet for {names}!",
    "🏆 The park's finest, front and centre: {names}!",
    "🏆 Three lawn chairs of honour for {names}. Best seats in the park!",
    "🏆 Final reel, three names on the marquee: {names}!",
    "🏆 Three of them walk in side by side, in slow motion: {names}!"
  ],
  badge: [
    "🏅 Congratulations **{name}**! You reached **{threshold} community points** this season. Your badge is saved in /community badges. Thank you for being part of the community!",
    "🏅 Ding! **{name}** hit **{threshold} community points** this season. Your badge is waiting in /community badges. Thanks for keeping the tavern warm!",
    "🏅 Reputation up! **{name}** reached **{threshold} community points** this season. Your badge is in /community badges. Thank you for being here!",
    "🏅 Both banners dip for **{name}**: **{threshold} community points** this season. Badge saved in /community badges. Thanks for showing up!",
    "🏅 **{name}** made **{threshold} community points** this season. Pull up a lawn chair, your badge is in /community badges. Thanks for being a good neighbour!",
    "🏅 New scene: **{name}** walks in with **{threshold} community points** this season. The badge is in /community badges. Thank you for being part of the story!"
  ],
  welcome: [
    "Welcome to {guild}, {mention}!",
    "A wild adventurer appears! Welcome to {guild}, {mention}.",
    "Set your hearthstone here, {mention}: welcome to {guild}!",
    "{mention} joins the party. Welcome to {guild}!",
    "Zug zug and well met, {mention}: welcome to {guild}!",
    "The gates are open. Welcome to {guild}, {mention}!",
    "Pull up a lawn chair, {mention}, you're in {guild} now!",
    "Park's open! Welcome to {guild}, {mention}, mind the garden gnomes.",
    "New neighbour! Everybody wave at {mention}. Welcome to {guild}!",
    "Chapter one: {mention} walks into {guild}. Welcome!",
    "Cue the opening song. Welcome to {guild}, {mention}!"
  ],
  joined: [
    "✅ **{name}** joined the guild. Welcome!",
    "✅ **{name}** accepted the guild invite. Quest complete, welcome!",
    "✅ **{name}** has the tabard now. Welcome aboard!",
    "✅ **{name}** joined the ranks. The banner has room, welcome!",
    "✅ **{name}** is in. Sound the horn, welcome!",
    "✅ **{name}** moved into the park. Welcome, neighbour!",
    "✅ **{name}** joined the guild. Somebody find them a lawn chair!",
    "✅ **{name}** is in the cast now. Welcome to the show!",
    "✅ **{name}** walked in right on cue. Welcome!"
  ],
  guildRecord: [
    "🏆 New guild record in **{dungeon}**: {before} → **{now}**",
    "🏆 The boss never saw the clock coming: **{dungeon}** record, {before} → **{now}**!",
    "🏆 Speed potion approved. New **{dungeon}** record: {before} → **{now}**!",
    "🏆 New record! The old **{dungeon}** time just got disenchanted: {before} → **{now}**",
    "🏆 War drums doubled the pace: a **{dungeon}** record, {before} → **{now}**!",
    "🏆 Charge! Guild record in **{dungeon}**: {before} → **{now}**!",
    "🏆 Faster than a shopping cart down the park hill: **{dungeon}** record, {before} → **{now}**!",
    "🏆 Held together with duct tape and teamwork, a new **{dungeon}** record: {before} → **{now}**!",
    "🏆 Smash cut: **{dungeon}** went {before} → **{now}**. New guild record!",
    "🏆 The getaway car was idling outside: **{dungeon}** record, {before} → **{now}**!"
  ],
  bossKill: [
    "⚔️ **{boss}** is down in {raid}! Well played, raid!",
    // WoW
    "⚔️ Loot time! **{boss}** falls in {raid}.",
    "⚔️ Another trophy for the guild hall: **{boss}** is down in {raid}.",
    "⚔️ Wipes forgiven, repair bills paid: **{boss}** is down in {raid}!",
    // Horde and Alliance
    "⚔️ For the guild! **{boss}** falls in {raid}!",
    "⚔️ Even the other faction would raise a mug to this one: **{boss}** is down in {raid}.",
    // Trailer park
    "⚔️ Fire up the barbecue, **{boss}** is done for in {raid}!",
    "⚔️ The whole park heard that one land: **{boss}** is down in {raid}!",
    // Pulp cinema
    "⚔️ Slow-motion walk out of {raid}. Behind you, **{boss}** stays down.",
    "⚔️ Roll the credits: **{boss}** is down in {raid}."
  ],
  personalBest: [
    "⭐ Personal best in {dungeon}: {names}",
    "⭐ Personal best in {dungeon}, boots of speed clearly equipped: {names}",
    "⭐ New personal best in {dungeon}, level of swagger increased: {names}",
    "⭐ For glory! Personal best in {dungeon}: {names}",
    "⭐ Horns for a personal best in {dungeon}: {names}",
    "⭐ Park record, personal edition, in {dungeon}: {names}",
    "⭐ Personal best in {dungeon}, no duct tape needed: {names}",
    "⭐ The sequel beats the original, a new personal best in {dungeon}: {names}",
    "⭐ One clean take in {dungeon}, new personal best: {names}"
  ],
  rookie: [
    "New to the community: welcome!",
    "New to the community: a fine first quest. Welcome!",
    "New to the community and already looting hearts. Welcome!",
    "New to the community: both factions would recruit you. Welcome!",
    "New to the community: strong opening charge. Welcome!",
    "New neighbour in the park, off to a great start. Welcome!",
    "New to the community: the lawn chair is yours. Welcome!",
    "New to the community: what an opening scene. Welcome!",
    "New face, big debut. Welcome!"
  ],
  duelKo: ["Won by knockout"],
  duelFled: ["Opponent fled"],
  duelUpset: ["Upset!", "Plot twist!", "Critical upset!", "Surprise ending!", "Big porch energy!"],
  duelSwing: [
    "The rating board just shook.", "That one moved the ladder.", "Critical hit on the standings!",
    "The war drums heard that swing.", "The whole park felt that one.", "Smash cut to a new ranking."
  ],
  duelUpsetLine: [
    "Nobody had that on their bingo card!", "The underdog wrote a new ending. Well fought, both!",
    "Both factions are still talking about that one.", "That upset needs its own tavern song.",
    "Straight off the porch and into the history books!", "Plot twist of the week. Respect to both duelists!"
  ],
  duelSummaryTitle: ["More duels", "More from the arena", "Blades kept swinging", "Tavern brawl report", "Meanwhile, in the park", "The next reel"],
  hallTitle: [
    "🏆 #{order} to reach {cap}",
    "🏆 #{order} to reach {cap}: ding!",
    "🏆 #{order} to reach {cap}, epic!",
    "🏆 #{order} to reach {cap}: sound the horns",
    "🏆 #{order} to reach {cap}: park party",
    "🏆 #{order} to reach {cap}: roll credits"
  ],
  hallHead: [
    "**{n}** characters reached level {cap}, in arrival order.",
    "**{n}** characters hit level {cap}, in arrival order. Ding after ding!",
    "**{n}** heroes at level {cap}, in the order they got there.",
    "**{n}** at level {cap}, in arrival order. The war camp keeps filling up.",
    "**{n}** at level {cap}, in arrival order. The park is getting crowded with legends.",
    "**{n}** at level {cap}, listed in order of appearance."
  ],
  anniversary: [
    "🎂 **{name}** turns {years}!",
    "🎂 **{name}** is {years} today. Cake buff for everyone!",
    "🎂 Banners out: **{name}** turns {years}!",
    "🎂 **{name}** turns {years}. Block party in the park!",
    "🎂 **{name}** turns {years}. Same great cast, new season!"
  ],
  donation: [
    "🎁 Thank you {who} for your donation to the guild bank!",
    "🎁 {who} fed the guild bank. The banker is smiling for once!",
    "🎁 Thanks {who}! The guild bank just got some fresh loot.",
    "🎁 {who} dropped supplies in the guild bank. Hero move!",
    "🎁 The war effort thanks you, {who}.",
    "🎁 {who} stocked the guild's war chest. Much obliged!",
    "🎁 {who} brought something for the whole park. Thank you, neighbour!",
    "🎁 {who} shared the good stuff with the guild bank. That's real neighbourly!",
    "🎁 {who} left a mysterious package in the guild bank. Thank you!",
    "🎁 Quiet entrance, generous exit: thank you {who} for the guild bank donation."
  ],
  donationPast: [
    "🎁 Thank you {who} for everything you have given the guild bank!",
    "🎁 {who}, the guild bank remembers every bit of it. Thank you!",
    "🎁 Looking back at the ledger: thank you {who} for all of it!",
    "🎁 {who} has been stocking the war chest for a while now. Thank you!"
  ]
};
