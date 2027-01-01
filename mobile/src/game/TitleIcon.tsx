// A title as a small picture: the scroll, with its own mark on it (freeArt.ts TITLE_MARK).
import { View } from "react-native";
import { Glyph } from "../play/Glyph";
import { TITLE_MARK } from "./freeArt";

export function TitleIcon({ id, size }: { id: string | null | undefined; size: number }) {
  const mark = id ? TITLE_MARK[id] : undefined, small = Math.round(size * 0.58);
  return <View style={{ width: size, height: size }}>
    <Glyph k="title" size={size} />
    {mark ? <Glyph k={mark} size={small} style={{ position: "absolute", right: -Math.round(size * 0.08), bottom: -Math.round(size * 0.06) }} /> : null}
  </View>;
}
