// While a fight's pictures are read: the place it is fought in, the goblin of the app's icon and one word (a black page before).
import { Image, StyleSheet, View } from "react-native";
import { CRYPT_SCENE } from "../game/eventScenes";
import { sceneOf } from "../game/gameKit";
import { WIN_NIGHT } from "../campaign/winArt";
import { Outlined } from "./Outlined";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro needs a literal path
const GOBLIN = require("../../assets/game/loading.webp") as number;

/** The painted scene of each arena (engine arenas; campaign/visuals.ts names the zones' and the raids'). */
const ZONE: Record<string, string> = {
  vale: "brightvale", fields: "harrowfields", gloam: "gloamwood", fen: "mirefen", dunes: "sunscar", frost: "frosthollow", cinder: "cinderdeep", blight: "blightmarch",
  frost_crypt: "frosthollow", roost: "cinderdeep", hollow_crown: "blightmarch", sunken_court: "mirefen"
};

export function LoadingScene({ arena, text }: { arena: string; text: string }) {
  const zone = ZONE[arena];
  return <View style={[StyleSheet.absoluteFill, st.page]}>
    <Image source={zone ? sceneOf(zone) : CRYPT_SCENE[arena] ?? CRYPT_SCENE["crypt"]!} style={[StyleSheet.absoluteFill, st.fill]} resizeMode="cover" />
    <Image source={WIN_NIGHT} style={[StyleSheet.absoluteFill, st.fill]} resizeMode="stretch" />
    <Image source={GOBLIN} style={st.goblin} />
    <Outlined size={30} color="#ffd23c" edge="#6a2a00">{text}</Outlined>
  </View>;
}

const st = StyleSheet.create({
  page: { backgroundColor: "#0c0614", alignItems: "center", justifyContent: "center", gap: 10 },
  fill: { width: "100%", height: "100%" },
  goblin: { width: 190, height: 191 }
});
