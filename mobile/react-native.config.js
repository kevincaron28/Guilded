/* global module */
// The standalone game (APP_VARIANT=game, app.config.js) ships without the ads library: it has no AdMob app of its own, and
// an unlinked library keeps Google's ad SDK and its advertising-id permission out of the bundle. src/ads/native.android.ts
// already treats missing ad modules as "no ads". The home-screen raid widget is Guilded's, so it is unlinked too. The Guilded app is unchanged.
module.exports = {
  dependencies: process.env.APP_VARIANT === 'game'
    ? {
      'react-native-google-mobile-ads': { platforms: { android: null, ios: null } },
      'react-native-android-widget': { platforms: { android: null, ios: null } },
    }
    : {},
};
