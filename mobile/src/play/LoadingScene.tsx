// While a fight's pictures are read and the phone draws the arena for the first time: the place it is fought in, the goblin of the app's icon and one word (a black page before).
import { Image, StyleSheet, View } from "react-native";
import { Outlined } from "./Outlined";

/** Trash Pull's pictures, put here by campaign/loadingArt.ts when the campaign loads, so the Guilded app never bundles them (just the word there). */
export const LOADING_ART: { scene?: (arena: string) => number; night?: number; goblin?: number } = {};

export function LoadingScene({ arena, text }: { arena: string; text: string }) {
  const { scene, night, goblin } = LOADING_ART;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, st.page]}>
    {scene ? <Image source={scene(arena)} style={[StyleSheet.absoluteFill, st.fill]} resizeMode="cover" /> : null}
    {night ? <Image source={night} style={[StyleSheet.absoluteFill, st.fill]} resizeMode="stretch" /> : null}
    {goblin ? <Image source={goblin} style={st.goblin} /> : null}
    <Outlined size={30} color="#ffd23c" edge="#6a2a00">{text}</Outlined>
  </View>;
}

const st = StyleSheet.create({
  page: { backgroundColor: "#0c0614", alignItems: "center", justifyContent: "center", gap: 10 },
  fill: { width: "100%", height: "100%" },
  goblin: { width: 190, height: 191 }
});
