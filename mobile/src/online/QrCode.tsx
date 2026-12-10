// A QR code drawn with plain Views (no native SVG module): each row's dark modules are merged into runs, so a short
// friend link (about 29 x 29 modules) is a few hundred small boxes. Friends research, 9 Dec 2026: scan to add in person.
import { useMemo } from "react";
import { View } from "react-native";
import { qrRuns } from "./qr";

/** `size`: the drawn width in points, quiet zone included (white, 4 modules each side, as scanners expect). */
export function QrCode({ text, size = 180, label }: { text: string; size?: number; label: string }) {
  const { size: count, rows } = useMemo(() => qrRuns(text), [text]);
  const cell = size / (count + 8);
  return <View accessible accessibilityRole="image" accessibilityLabel={label}
    style={{ width: size, height: size, backgroundColor: "#ffffff", padding: cell * 4, borderRadius: 8 }}>
    {rows.map((runs, r) => <View key={r} style={{ height: cell, flexDirection: "row" }}>
      {runs.map(([start, length]) => <View key={start} style={{ position: "absolute", left: start * cell, width: length * cell, height: cell, backgroundColor: "#000000" }} />)}
    </View>)}
  </View>;
}
