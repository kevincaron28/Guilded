// GuildedDungeons (7.0): the standalone dungeon addon, built from Guilded's own dungeon files so there is one
// source. `node scripts/build-dungeons-addon.mjs` copies them into addon/GuildedDungeons/Shared/; `--check` fails if a
// copy differs from its source (the addon validator runs it); `--zip` also builds dist/GuildedDungeons-v<version>.zip.
// Never publishes. The copying itself is shared with Guilded Duels (scripts/standalone-addon.mjs).
import { standaloneAddon, isMain } from "./standalone-addon.mjs";

// Load order matters: Util and Compat first, then the modules (same order as Guilded.toc).
export const SHARED = ["Util.lua", "Skin.lua", "Transport.lua", "Compat.lua", "Locale.lua", "DungeonRoutes.lua", "Modules/Dungeon.lua", "Modules/Carry.lua", "Modules/DungeonArt.lua", "Modules/RunResults.lua", "Modules/Scores.lua", "Modules/SeasonDetails.lua", "Modules/DungeonStats.lua", "Modules/DungeonScorePanel.lua"];

// The dungeon card paintings (Media/Dungeons/*.blp, made by scripts/build-dungeon-textures.mjs) are copied byte for byte.
export const dungeons = standaloneAddon({
  name: "GuildedDungeons", shared: SHARED, media: [{ from: "Media/Dungeons", files: /\.(blp|tga)$/ }, { from: "Media/UI", files: /\.tga$/ }],
  script: "scripts/build-dungeons-addon.mjs", syncCommand: "dungeons:sync"
});

export const { expectedCopy, copyPath, sync, check, tocFiles, zip } = dungeons;
export const mediaFiles = () => dungeons.mediaSets()[0].files;

if (isMain(import.meta.url)) dungeons.main();
