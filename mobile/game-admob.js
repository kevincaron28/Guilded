/* global module */
// Trash Pull's AdMob app id (public, not a secret; app created 8 December 2026). Emptying it builds the game
// exactly as before ads: no ads library and the advertising-id permission blocked. While it is set, the build links the
// library and src/ads/gameRewards.ts offers rewarded ads (TRASH_PULL_REWARDED_UNIT).
// Before the first build with it, Play Console must say the app contains ads and uses the advertising ID (Data safety too).
module.exports = { GAME_ADMOB_APP_ID: 'ca-app-pub-6948243189424271~7090557809' };
