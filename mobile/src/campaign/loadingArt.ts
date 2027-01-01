// The pictures of the page that waits for a fight (play/LoadingScene.tsx): the painted scene of each arena, and the goblin.
import { CRYPT_SCENE } from "../game/eventScenes";
import { sceneOf } from "../game/gameKit";
import { LOADING_ART } from "../play/LoadingScene";
import { WIN_NIGHT } from "./winArt";

/** Each zone's and raid's arena (visuals.ts) and the zone whose scene shows it; the daily crypt's arenas have scenes of their own. */
const ZONE: Record<string, string> = {
  vale: "brightvale", fields: "harrowfields", gloam: "gloamwood", fen: "mirefen", dunes: "sunscar", frost: "frosthollow", cinder: "cinderdeep", blight: "blightmarch",
  frost_crypt: "frosthollow", roost: "cinderdeep", hollow_crown: "blightmarch", sunken_court: "mirefen"
};
LOADING_ART.scene = (arena) => (ZONE[arena] ? sceneOf(ZONE[arena]!) : CRYPT_SCENE[arena] ?? CRYPT_SCENE["crypt"]!);
LOADING_ART.night = WIN_NIGHT;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro needs a literal path
LOADING_ART.goblin = require("../../assets/game/loading.webp") as number;
