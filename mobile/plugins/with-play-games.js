/* global module, require */
// Trash Pull only (app.config.js gameVariant): the Play Games Services project id as a string resource and the
// com.google.android.gms.games.APP_ID meta-data that points at it. A string resource, not a literal: Android reads an
// all-digit android:value as a number and the Play Games SDK then refuses it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AndroidConfig, withAndroidManifest, withStringsXml } = require('expo/config-plugins');

const RESOURCE = 'game_services_project_id';
const META = 'com.google.android.gms.games.APP_ID';

function addProjectId(strings, projectId) {
  return AndroidConfig.Strings.setStringItem([{ $: { name: RESOURCE, translatable: 'false' }, _: projectId }], strings);
}

function addMeta(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, META, `@string/${RESOURCE}`);
  return manifest;
}

const withPlayGames = (config, { projectId } = {}) => {
  if (!/^\d{6,20}$/.test(String(projectId || ''))) throw new Error('with-play-games needs the numeric Play Games Services project id.');
  config = withStringsXml(config, (cfg) => { cfg.modResults = addProjectId(cfg.modResults, String(projectId)); return cfg; });
  return withAndroidManifest(config, (cfg) => { cfg.modResults = addMeta(cfg.modResults); return cfg; });
};

module.exports = withPlayGames;
module.exports.addProjectId = addProjectId;
module.exports.addMeta = addMeta;
