// GuildedDuels (9.6): the standalone duel addon, built from Guilded's own duel files so there is one source, the way
// Guilded Dungeons is (scripts/build-dungeons-addon.mjs; the copying is shared in scripts/standalone-addon.mjs).
// `node scripts/build-duels-addon.mjs` copies them into addon/GuildedDuels/Shared/; `--check` fails if a copy differs from its
// source (the addon validator runs it); `--zip` also builds dist/GuildedDuels-v<version>.zip. Never publishes.
import { standaloneAddon, isMain } from "./standalone-addon.mjs";

// Load order matters: the shim, Util and Compat first, then the modules (Carry before Duels, as in Guilded.toc).
// The shim is Guilded Dungeons' (generic: it names the saved table after the addon folder).
export const SHARED = [
  { from: "addon/GuildedDungeons/Shim.lua", to: "Shim.lua" },
  "Util.lua", "Skin.lua", "Transport.lua", "Compat.lua", "Locale.lua", "Modules/Carry.lua", "Modules/Duels.lua"
];

// The painting behind the end-of-duel card (Media/DuelCard.blp, made by scripts/build-duel-texture.mjs).
export const duels = standaloneAddon({
  name: "GuildedDuels", shared: SHARED, media: [{ from: "Media", files: ["DuelCard.blp"] }, { from: "Media/UI", files: /\.tga$/ }],
  script: "scripts/build-duels-addon.mjs", syncCommand: "duels:sync"
});

export const { expectedCopy, copyPath, sync, check, tocFiles, zip } = duels;

if (isMain(import.meta.url)) duels.main();
