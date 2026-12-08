/* global module */
// Trash Pull's AdMob app id (public, not a secret). Empty until the owner's AdMob account has a Trash Pull app: while it is
// empty the game builds exactly as before, with no ads library, and the advertising-id permission blocked. Filling it in
// links the library and lets src/ads/gameRewards.ts offer rewarded ads (the rewarded unit id goes there).
// Before the first build with it, Play Console must say the app contains ads and uses the advertising ID (Data safety too).
module.exports = { GAME_ADMOB_APP_ID: '' };
