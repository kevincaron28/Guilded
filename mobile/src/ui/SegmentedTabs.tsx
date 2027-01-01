import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { colors } from "./theme";
import { panel } from "./panel";

/**
 * The pill row used for sections inside a tab. Each pill is at least 44 px tall to tap.
 * `fill`: one line of equal-width segments (a tab's main sections), so five parts never wrap to a second row on a phone.
 */
export function SegmentedTabs<T extends string | number>({ options, value, onChange, fill = false }: {
  options: readonly { value: T; label: string; icon?: string }[]; value: T; onChange: (value: T) => void; fill?: boolean;
}) {
  // Five tabs in a bar (28 Dec 2026: Groups joined the guild bar): a little tighter, so "Artisanat" and "Membres" fit a 320 px phone whole.
  const tight = fill && options.length > 4 && options.some((option) => option.icon);
  // Five words without icons (Stats, 31 Dec 2026) share the line by their length, so "Dungeons" shows whole beside "More".
  const { width } = useWindowDimensions();
  const byLength = fill && options.length > 4 && !tight;
  return <View style={fill ? [styles.bar, (tight || byLength) && styles.barTight] : styles.row} accessibilityRole="tablist">
    {options.map((option) => {
      const on = option.value === value;
      return <Pressable key={String(option.value)} accessibilityRole="tab" accessibilityLabel={option.label} accessibilityState={{ selected: on }} onPress={() => onChange(option.value)}
        style={fill ? [styles.segment, tight && styles.segmentTight, byLength && styles.segmentByLength, on && styles.chipOn] : [styles.chip, on && styles.chipOn]}>
        {/* A bar segment stacks its icon above the label, so "Members" or "Artisanat" fits a 360 px phone (12 Dec 2026: it read "Memb…"). */}
        {fill && option.icon ? <Text style={styles.icon} accessible={false}>{option.icon}</Text> : null}
        <Text style={[styles.text, fill && option.icon ? styles.stacked : null, tight && styles.textTight, byLength && styles.textByLength, byLength && width < 360 && styles.textSmallPhone, on && styles.textOn]} numberOfLines={1} {...(fill ? { adjustsFontSizeToFit: true, minimumFontScale: 0.75 } : {})}>{!fill && option.icon ? `${option.icon} ` : ""}{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  bar: { flexDirection: "row", gap: 4, borderWidth: 1, borderColor: panel.line, borderRadius: 22, padding: 3 },
  segment: { flex: 1, minWidth: 0, borderRadius: 18, paddingHorizontal: 2, minHeight: 44, alignItems: "center", justifyContent: "center" },
  barTight: { gap: 1 },
  segmentTight: { paddingHorizontal: 0 },
  segmentByLength: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", paddingHorizontal: 3 },
  textByLength: { fontSize: 12, letterSpacing: -0.1 },
  // One size for all five on a 320 px phone: left to shrink by themselves, "Donjons" came out smaller than "Aperçu" (Android check, 31 Dec 2026).
  textSmallPhone: { fontSize: 11, letterSpacing: -0.3 },
  textTight: { fontSize: 11, letterSpacing: -0.2 },
  icon: { fontSize: 14, lineHeight: 17 },
  stacked: { fontSize: 11.5, lineHeight: 14 },
  chip: { borderWidth: 1, borderColor: panel.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  text: { color: colors.muted, fontSize: 12.5, fontWeight: "600" },
  textOn: { color: colors.ink, fontWeight: "700" }
});
