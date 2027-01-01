import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Card, colors } from "../ui";

/** One picker over a board: its button names what is picked, and a tap opens its choices underneath. */
export interface BoardPick { key: string; label: string; /** Something other than the usual choice is picked. */ on?: boolean; body: (close: () => void) => ReactNode }

/**
 * The one row of pickers over every ranking (level, season, role, filters), so the ranking itself starts right under it
 * (leaderboard upgrade 2, 31 December 2026). One is open at a time.
 */
export function BoardBar({ picks }: { picks: readonly (BoardPick | null | undefined | false)[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = picks.filter((pick): pick is BoardPick => Boolean(pick));
  const current = shown.find((pick) => pick.key === open);
  if (!shown.length) return null;
  return <View style={styles.wrap}>
    <View style={styles.row}>
      {shown.map((pick) => <Pressable key={pick.key} onPress={() => setOpen(open === pick.key ? null : pick.key)} accessibilityRole="button" accessibilityState={{ expanded: open === pick.key }}
        accessibilityLabel={pick.label} style={[styles.pick, (pick.on || open === pick.key) && styles.pickOn]}>
        <Text style={[styles.text, (pick.on || open === pick.key) && styles.textOn]} numberOfLines={1}>{pick.label} {open === pick.key ? "▴" : "▾"}</Text>
      </Pressable>)}
    </View>
    {current ? <Card style={styles.panel}>{current.body(() => setOpen(null))}</Card> : null}
  </View>;
}

/** The choices of a picker, as chips. */
export function Choices<T extends string | number | null>({ options, value, onPick }: { options: readonly { value: T; label: string }[]; value: T; onPick: (value: T) => void }) {
  return <View style={styles.choices} accessibilityRole="radiogroup">
    {options.map((option) => { const on = option.value === value;
      return <Pressable key={String(option.value)} onPress={() => onPick(option.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={option.label} style={[styles.choice, on && styles.choiceOn]}>
        <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{option.label}</Text>
      </Pressable>; })}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pick: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 10, minHeight: 44, justifyContent: "center", backgroundColor: colors.panel },
  pickOn: { borderColor: colors.gold },
  text: { color: colors.text, fontSize: 13, fontWeight: "600" }, textOn: { color: colors.gold },
  panel: { padding: 12 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" }, choiceOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  choiceText: { color: colors.muted, fontSize: 13 }, choiceTextOn: { color: colors.ink, fontWeight: "700" }
});
