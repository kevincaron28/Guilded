// What the game shows while it looks for an update and its first page gets ready: the goblin of the launch screen, in the same
// place, with a small wheel. It was a plain dark page, up to 8 seconds on slow internet (1.3.6).
import { ActivityIndicator, Image, StyleSheet, View } from "react-native";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro needs a literal path
const GOBLIN = require("../../assets/game/loading.webp") as number;

export function GameOpening() {
  return <View style={st.page}>
    <Image source={GOBLIN} style={st.goblin} fadeDuration={0} accessible={false} />
    <ActivityIndicator color="#ffd23c" style={st.wheel} />
  </View>;
}

const st = StyleSheet.create({
  // the launch screen's own color (app.config.js GAME.background) and size (its picture is 240 wide, the goblin 156 of it)
  page: { flex: 1, backgroundColor: "#140c22", alignItems: "center", justifyContent: "center" },
  goblin: { width: 161, height: 162 },
  wheel: { position: "absolute", top: "50%", marginTop: 110 }
});
