/* global module, require */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GAME_ADMOB_APP_ID } = require('./game-admob.js');
// The standalone game (APP_VARIANT=game, app.config.js) ships without the ads library until it has an AdMob app of its own
// (game-admob.js): an unlinked library keeps Google's ad SDK and its advertising-id permission out of the bundle. src/ads/native.android.ts
// already treats missing ad modules as "no ads". The home-screen raid widget is Guilded's, so it is unlinked too. The Guilded app is unchanged.
module.exports = {
  dependencies: process.env.APP_VARIANT === 'game'
    ? {
      ...(GAME_ADMOB_APP_ID ? {} : { 'react-native-google-mobile-ads': { platforms: { android: null, ios: null } } }),
      'react-native-android-widget': { platforms: { android: null, ios: null } },
    }
    : {},
};
