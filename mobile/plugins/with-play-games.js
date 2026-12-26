/* global module, require */
// Trash Pull only (app.config.js gameVariant): the Play Games Services project id as a string resource and the
// com.google.android.gms.games.APP_ID meta-data that points at it. A string resource, not a literal: Android reads an
// all-digit android:value as a number and the Play Games SDK then refuses it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require('expo/config-plugins');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { mkdirSync, writeFileSync } = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require('node:path');

const RESOURCE = 'game_services_project_id';
const META = 'com.google.android.gms.games.APP_ID';

// Play Games Sidekick, Google's own button over the game (docs/plans/TRASH_PULL_PLAY_GAMES.md, "Sidekick"). Play adds it to a
// bundle only when its switch in Play Console is on; without it these two entries do nothing. They say where the button starts
// (the player can drag it): the right edge at 51% of the height, the gap between the Gift button and the arrow on the home,
// above the level-up cards and the PULL button in a fight, and above "Wear it" on the win screen. It stays away for a new
// player's first 15 minutes (Google allows 30 at most).
const SIDEKICK_META = 'com.google.android.finsky.deku.OVERLAY_CONFIG';
const SIDEKICK_FILE = 'play_games_sidekick';
const SIDEKICK_XML = `<?xml version="1.0" encoding="utf-8"?>
<deku-config>
  <default-entrypoint-position orientation="portrait" horizontal-position="RIGHT" vertical-position-percent="51" />
  <snooze duration_seconds="900" />
</deku-config>
`;

function addProjectId(strings, projectId) {
  return AndroidConfig.Strings.setStringItem([{ $: { name: RESOURCE, translatable: 'false' }, _: projectId }], strings);
}

function addMeta(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, META, `@string/${RESOURCE}`);
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, SIDEKICK_META, `@xml/${SIDEKICK_FILE}`, 'resource');
  return manifest;
}

const withPlayGames = (config, { projectId } = {}) => {
  if (!/^\d{6,20}$/.test(String(projectId || ''))) throw new Error('with-play-games needs the numeric Play Games Services project id.');
  config = withStringsXml(config, (cfg) => { cfg.modResults = addProjectId(cfg.modResults, String(projectId)); return cfg; });
  config = withDangerousMod(config, ['android', (cfg) => {
    const folder = join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${SIDEKICK_FILE}.xml`), SIDEKICK_XML);
    return cfg;
  }]);
  return withAndroidManifest(config, (cfg) => { cfg.modResults = addMeta(cfg.modResults); return cfg; });
};

module.exports = withPlayGames;
module.exports.addProjectId = addProjectId;
module.exports.addMeta = addMeta;
module.exports.SIDEKICK_XML = SIDEKICK_XML;
