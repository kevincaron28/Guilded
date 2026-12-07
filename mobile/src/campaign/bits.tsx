// Small campaign pieces: money in gold, silver and copper coins, and an item line in its quality's colour.
import { StyleSheet, Text, View } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { QUALITY_COLOR, STATS, STAT_NAME, effectiveIlvl, itemName, itemScore, itemStats, type Item } from "./gear";
import { c } from "./words";

const COIN = { g: "#ffd36a", s: "#d6d9de", c: "#d08a4c" } as const;

export function Money({ copper, small }: { copper: number; small?: boolean }) {
  const n = Math.max(0, Math.floor(copper));
  const parts: ["g" | "s" | "c", number][] = [["g", Math.floor(n / 10000)], ["s", Math.floor((n % 10000) / 100)], ["c", n % 100]];
  const shown = parts.filter(([, v], i) => v > 0 || (i === 2 && n === 0));
  const size = small ? 11 : 14;
  return <View style={styles.money}>
    {shown.map(([k, v]) => <View key={k} style={styles.coinPart}>
      <Text style={[styles.coinNum, { fontSize: size }]}>{v}</Text>
      <View style={[styles.coin, { backgroundColor: COIN[k], width: size - 3, height: size - 3, borderRadius: (size - 3) / 2 }]} />
    </View>)}
  </View>;
}

/** An item: name in its quality colour, item level, stats, and how it compares with what is worn in its slot. */
export function ItemLine({ lang, item, compare, level }: { lang: Lang; item: Item; compare?: Item; level: number }) {
  const stats = itemStats(item);
  const delta = compare && compare.uid !== item.uid ? Math.round((itemScore(item) - itemScore(compare)) * 10) / 10 : null;
  const upgrade = !compare || (delta !== null && delta > 0);
  return <View style={[styles.item, { borderLeftColor: QUALITY_COLOR[item.quality] }]}>
    <View style={styles.itemHead}>
      <Text style={[styles.itemName, { color: QUALITY_COLOR[item.quality] }]} numberOfLines={1}>{itemName(item, lang)}</Text>
      {compare?.uid !== item.uid && upgrade ? <Text style={styles.up}>▲ {c(lang, "better")}</Text> : null}
    </View>
    <Text style={styles.ilvl}>{c(lang, "itemLevel", { n: effectiveIlvl(item) })}{item.forged ? ` · ${c(lang, "forged", { n: item.forged })}` : ""}{effectiveIlvl(item) < level - 8 ? " ·  ↓" : ""}</Text>
    <Text style={styles.stats}>{STATS.filter((s) => stats[s]).map((s) => `+${stats[s]} ${STAT_NAME[s][lang]}`).join("   ")}</Text>
    {delta !== null && delta !== 0 ? <Text style={[styles.delta, { color: delta > 0 ? "#1eff00" : colors.red }]}>{delta > 0 ? "+" : ""}{delta}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  money: { flexDirection: "row", alignItems: "center", gap: 6 },
  coinPart: { flexDirection: "row", alignItems: "center", gap: 2 },
  coinNum: { color: "#fff6e0", fontWeight: "800", fontVariant: ["tabular-nums"] },
  coin: { borderWidth: 1, borderColor: "rgba(0,0,0,0.35)" },
  item: { borderLeftWidth: 3, paddingLeft: 8, paddingVertical: 2 },
  itemHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  itemName: { fontWeight: "800", fontSize: 14, flexShrink: 1 },
  up: { color: "#1eff00", fontSize: 11, fontWeight: "800" },
  ilvl: { color: "#ffd36a", fontSize: 11 },
  stats: { color: "#e8e8e8", fontSize: 12, marginTop: 1 },
  delta: { fontSize: 11, fontWeight: "800" }
});
