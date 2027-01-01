// Public build identifiers only. Signing credentials belong in EAS, never here.
/* global module, require */
// Expo evaluates this dynamic config as CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync } = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GAME_ADMOB_APP_ID } = require('./game-admob.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PLAY_GAMES_PROJECT_ID, PLAY_GAMES_ACHIEVEMENTS, PLAY_GAMES_LEADERBOARDS } = require('./game-play-games.js');
// APP_VARIANT=game builds the standalone Daily Dungeon Run game from this same code (docs/plans/DAILY_DUNGEON_RUN.md
// section 9): its own name, store id and Expo project, no Guilded links or push. Name chosen by the owner on 7 December 2026:
// "Trash Pull" (Play title "Trash Pull: Raid Time Killer", 30 characters at most). The package id is permanent once uploaded to Play.
const GAME = { name: 'Trash Pull', slug: 'trash-pull', package: 'top.kcaron.trashpull', version: '1.3.5', versionCode: 1, background: '#140c22' };
module.exports = ({ config }) => (process.env.APP_VARIANT === 'game' ? gameVariant(guildedConfig({ ...config, extra: { ...config.extra, eas: undefined } }, process.env.EAS_GAME_PROJECT_ID || '')) : guildedConfig(config));

function gameVariant(config) {
  // Guilded's web links and app domains stay with Guilded.
  const android = { ...config.android };
  delete android.intentFilters;
  const ios = { ...config.ios };
  delete ios.associatedDomains;
  // Ads only once the game has its own AdMob app (game-admob.js; until then react-native.config.js unlinks the ads library), no push, and its
  // own icon and splash (scripts/gen-game-brand.mjs). No home-screen raid widget (it shows Guilded's raids). Its version numbers
  // start over: it is a new Play app.
  // Ads (8 December 2026, owner): optional rewarded ads only, once the game has its own AdMob app (game-admob.js).
  const ads = Boolean(GAME_ADMOB_APP_ID);
  const plugins = (config.plugins || [])
    .filter((plugin) => !(ads ? ['react-native-android-widget'] : ['react-native-google-mobile-ads', 'react-native-android-widget']).includes(Array.isArray(plugin) ? plugin[0] : plugin))
    .map((plugin) => {
      const name = Array.isArray(plugin) ? plugin[0] : plugin;
      if (name === 'react-native-google-mobile-ads') return [name, { ...plugin[1], androidAppId: GAME_ADMOB_APP_ID }];
      if (name === 'expo-splash-screen') return [name, { image: './assets/game/splash.png', imageWidth: 240, resizeMode: 'contain', backgroundColor: GAME.background }];
      // the goblin, not Guilded's G, beside a reminder (scripts/gen-one-color-icons.py)
      if (name === 'expo-notifications') return [name, { ...plugin[1], icon: './assets/game/notification-icon.png', color: '#7b3fe0', enableRemoteNotifications: false }];
      return plugin;
    });
  // The title letters are part of the Android app, so the first page never waits for them (1.3.6): loaded at run time, they stood in
  // line behind the files of an update, and the game stayed dark. The file's name is the font's name (src/play/font.ts GAME_FONT).
  plugins.push(['expo-font', { android: { fonts: ['./assets/play/fonts/TrashPullTitle.ttf'] } }]);
  // Google Play Games Services (11 December 2026, owner): sign-in, achievements, leaderboards and Recall, once the game has
  // its Play Games project (game-play-games.js). modules/play-games builds its real side only for APP_VARIANT=game.
  const playGames = Boolean(PLAY_GAMES_PROJECT_ID);
  if (playGames) plugins.push(['./plugins/with-play-games', { projectId: PLAY_GAMES_PROJECT_ID }]);
  return {
    ...config,
    name: GAME.name,
    slug: GAME.slug,
    scheme: 'trashpull',
    version: GAME.version,
    icon: './assets/game/icon.png',
    plugins,
    android: {
      ...android,
      package: GAME.package,
      versionCode: GAME.versionCode,
      googleServicesFile: undefined,
      // 1.1 (22 December 2026): the daily crypt reminder is a local notification, off until the player says yes, so the game
      // asks for POST_NOTIFICATIONS at that moment. Still no push (enableRemoteNotifications stays false above).
      permissions: ['POST_NOTIFICATIONS'],
      blockedPermissions: [...(android.blockedPermissions || []), ...(ads ? [] : ['com.google.android.gms.permission.AD_ID'])],
      adaptiveIcon: {
        foregroundImage: './assets/game/adaptive-icon.png',
        backgroundImage: './assets/game/adaptive-background.png',
        monochromeImage: './assets/game/adaptive-monochrome.png',
        backgroundColor: GAME.background,
      },
    },
    ios: { ...ios, bundleIdentifier: GAME.package, buildNumber: String(GAME.versionCode) },
    web: { ...config.web, name: GAME.name, shortName: GAME.name, themeColor: GAME.background, backgroundColor: GAME.background, favicon: './assets/game/icon.png' },
    extra: {
      ...config.extra, variant: 'game', ads: { android: ads },
      ...(playGames ? { playGames: { achievements: PLAY_GAMES_ACHIEVEMENTS, leaderboards: PLAY_GAMES_LEADERBOARDS } } : {}),
    },
  };
}

function guildedConfig(config, gameProjectId) {
  // The game never borrows Guilded's Expo project: its updates and builds would reach Guilded's players.
  const projectId = gameProjectId !== undefined ? gameProjectId : (process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId);
  if (projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
    throw new Error('EAS_PROJECT_ID must be the existing Expo project UUID.');
  }
  if (process.env.EAS_BUILD === 'true' && !projectId) {
    throw new Error('Set the verified EAS_PROJECT_ID before building Guilded Mobile.');
  }
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  if (googleServicesFile && !existsSync(googleServicesFile)) throw new Error('GOOGLE_SERVICES_JSON must point to the EAS-provided Firebase configuration file.');
  // Store bundles need Firebase for push unless the build says, on purpose, that it ships without push
  // (profile production-no-push: raid reminders stay on the phone, the Alerts tab says push is not set up).
  const storeProfile = ['production', 'store'].includes(process.env.EAS_BUILD_PROFILE || '');
  if (process.env.EAS_BUILD === 'true' && process.env.EAS_BUILD_PLATFORM === 'android' && storeProfile && !googleServicesFile && process.env.GUILDED_MOBILE_NO_PUSH !== '1') {
    throw new Error('Production Android builds require the Firebase GOOGLE_SERVICES_JSON file environment variable for push. Use the production-no-push profile for a bundle with device reminders only; preview APKs build without it.');
  }
  return {
    ...config,
    ...(process.env.EAS_OWNER ? { owner: process.env.EAS_OWNER } : {}),
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
    plugins: [...(config.plugins || []), './plugins/with-optional-portrait'],
    extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}) },
    // The iPhone web app (scripts/build-web.mjs) is served under guildedwow.com/webapp/: the export sets the base path.
    web: { ...config.web, name: 'Guilded', shortName: 'Guilded', themeColor: '#0b0c0b', backgroundColor: '#0b0c0b', favicon: './assets/icon.png' },
    ...(process.env.GUILDED_WEB_BASE_URL ? { experiments: { ...config.experiments, baseUrl: process.env.GUILDED_WEB_BASE_URL } } : {}),
    updates: {
      ...config.updates,
      enabled: Boolean(projectId),
      ...(projectId ? { url: `https://u.expo.dev/${projectId}` } : {}),
    },
  };
}
