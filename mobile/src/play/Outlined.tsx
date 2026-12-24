// Fat outlined game letters: React Native text has no stroke, so the edge is the same words drawn a few times around, under them.
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { TITLE } from "./font";

const AROUND: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75], [0, 1.9]];

export function Outlined({ children, size, color = "#fff", edge = "#3a1204", width, style, box, lines = 1 }: {
  children: string; size: number; color?: string; edge?: string; /** The edge's thickness (points). */ width?: number; style?: StyleProp<TextStyle>; box?: StyleProp<ViewStyle>; lines?: number;
}) {
  const w = width ?? Math.max(1.5, size / 14);
  const text: StyleProp<TextStyle> = [{ fontSize: size, lineHeight: Math.round(size * 1.18), textAlign: "center", fontWeight: "900", ...TITLE }, style];
  // the words' own size sets the box (with room for the edge); the copies lie on top of each other
  return <View style={[{ paddingHorizontal: w, paddingBottom: w * 2 }, box]} accessible accessibilityRole="text" accessibilityLabel={children}>
    {AROUND.map(([x, y], i) => <Text key={i} numberOfLines={lines} aria-hidden importantForAccessibility="no" style={[text, { position: "absolute", left: w, right: w, color: edge, transform: [{ translateX: x * w }, { translateY: y * w }] }]}>{children}</Text>)}
    <Text numberOfLines={lines} style={[text, { color }]}>{children}</Text>
  </View>;
}
