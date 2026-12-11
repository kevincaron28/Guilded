/* global module */
// Trash Pull's Google Play Games Services ids (public, not secrets: they ship in every build). The project id is the number
// at the top of Play Console > Grow users > Play Games Services > Configuration; the achievement and leaderboard ids
// (CgkI...) come from the same pages once each one is created. Keys match src/game/playGames.ts (ACHIEVEMENTS,
// LEADERBOARDS). An empty project id builds the game exactly as before: no Play Games metadata and the module says
// "not available". A key without an id is skipped.
module.exports = {
  PLAY_GAMES_PROJECT_ID: '741995570686',
  PLAY_GAMES_ACHIEVEMENTS: {},
  PLAY_GAMES_LEADERBOARDS: {},
};
