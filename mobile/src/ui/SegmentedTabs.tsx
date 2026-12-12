import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";

/**
 * The pill row used for sections inside a tab. Each pill is at least 44 px tall to tap.
 * `fill`: one line of equal-width segments (a tab's main sections), so five parts never wrap to a second row on a phone.
 */
export function SegmentedTabs<T extends string | number>({ options, value, onChange, fill = false }: {
  options: readonly { value: T; label: string; icon?: string }[]; value: T; onChange: (value: T) => void; fill?: boolean;
}) {
  return <View style={fill ? styles.bar : styles.row} accessibilityRole="tablist">
    {options.map((option) => {
      const on = option.value === value;
      return <Pressable key={String(option.value)} accessibilityRole="tab" accessibilityLabel={option.label} accessibilityState={{ selected: on }} onPress={() => onChange(option.value)}
        style={fill ? [styles.segment, on && styles.chipOn] : [styles.chip, on && styles.chipOn]}>
        <Text style={[styles.text, on && styles.textOn]} numberOfLines={1} {...(fill ? { adjustsFontSizeToFit: true, minimumFontScale: 0.8 } : {})}>{option.icon ? `${option.icon} ` : ""}{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  bar: { flexDirection: "row", gap: 4, borderWidth: 1, borderColor: colors.line, borderRadius: 999, padding: 3 },
  segment: { flex: 1, borderRadius: 999, paddingHorizontal: 4, minHeight: 42, alignItems: "center", justifyContent: "center" },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  text: { color: colors.muted, fontSize: 12.5, fontWeight: "600" },
  textOn: { color: colors.ink, fontWeight: "700" }
});
