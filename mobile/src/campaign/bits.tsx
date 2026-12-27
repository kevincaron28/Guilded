// Small campaign pieces: money in gold, silver and copper coins, and an item line in its quality's colour.
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { QUALITY_COLOR, SETS, STATS, STAT_NAME, effectiveIlvl, itemName, itemScore, itemStats, uniquePerk, type Item } from "./gear";
import { EFFECT_TEXT, type Effect } from "./talents";
import { UPGRADE_ICON } from "./uiArt";
import { c } from "./words";
import { Glyph } from "../play/Glyph";
import { SHOP_ART } from "../game/shopArt";
import { sh } from "../game/shopWords";

export function Money({ copper, small }: { copper: number; small?: boolean }) {
  const n = Math.max(0, Math.floor(copper));
  const parts: ["g" | "s" | "c", number][] = [["g", Math.floor(n / 10000)], ["s", Math.floor((n % 10000) / 100)], ["c", n % 100]];
  const shown = parts.filter(([, v], i) => v > 0 || (i === 2 && n === 0));
  const size = small ? 11 : 14;
  return <View style={styles.money}>
    {shown.map(([k, v]) => <View key={k} style={styles.coinPart}>
      <Text style={[styles.coinNum, { fontSize: size }]}>{v}</Text>
      <Glyph k={`coin_${k}`} size={size + 1} />
    </View>)}
  </View>;
}

/** An amount of embers with their painted icon, the same everywhere (the hub, the Hall, bounties, results). */
/** The purse on a dark pill with a gold edge, for a page's top row. */
export function GoldPill({ copper, label }: { copper: number; label: string }) {
  return <View style={styles.goldPill} accessible accessibilityLabel={label}><Money copper={copper} small /></View>;
}

export function Embers({ n, prefix = "", style, size = 16 }: { n: number; prefix?: string; style?: StyleProp<TextStyle>; size?: number }) {
  return <View style={styles.embers}>
    <Image source={UPGRADE_ICON.heat} style={{ width: size, height: size, borderRadius: 3 }} />
    <Text style={style}>{prefix}{n.toLocaleString()}</Text>
  </View>;
}

/** The same for the shop's coins; nothing while there are none (the shop is not open, or the run paid none). */
export function ShinyGain({ lang, n, style }: { lang: Lang; n: number; style?: StyleProp<TextStyle> }) {
  return n > 0 ? <View style={[styles.embers, { alignSelf: "center" }]}><Image source={SHOP_ART["shinies"]!} style={{ width: 20, height: 20 }} /><Text style={style ?? styles.shiny}>{sh(lang, "gain", { n })}</Text></View> : null;
}

/** Talent-style effects as one line ("+6% max Health, +6 Health a minute"). */
export const effectsText = (e: Partial<Record<Effect, number>>, lang: Lang): string =>
  Object.entries(e).filter(([, v]) => v).map(([k, v]) => EFFECT_TEXT[k as Effect](v!)[lang]).join(", ");

/** An item: name in its quality colour, item level, stats, and how it compares with what is worn in its slot. */
export function ItemLine({ lang, item, compare, level }: { lang: Lang; item: Item; compare?: Item; level: number }) {
  const stats = itemStats(item);
  const delta = compare && compare.uid !== item.uid ? Math.round((itemScore(item) - itemScore(compare)) * 10) / 10 : null;
  const upgrade = !compare || (delta !== null && delta > 0);
  return <View style={[styles.item, { borderLeftColor: QUALITY_COLOR[item.quality] }]}>
    <View style={styles.itemHead}>
      <Text style={[styles.itemName, { color: QUALITY_COLOR[item.quality] }]} numberOfLines={2}>{itemName(item, lang)}</Text>
      {compare?.uid !== item.uid && upgrade ? <Text style={styles.up}>▲ {c(lang, "better")}</Text> : null}
    </View>
    <Text style={styles.ilvl}>{c(lang, "itemLevel", { n: effectiveIlvl(item) })}{item.forged ? ` · ${c(lang, "forged", { n: item.forged })}` : ""}{effectiveIlvl(item) < level - 8 ? " ·  ↓" : ""}</Text>
    <Text style={styles.stats}>{STATS.filter((s) => stats[s]).map((s) => `+${stats[s]} ${STAT_NAME[s][lang]}`).join("   ")}</Text>
    {item.unique ? <Text style={styles.perk}>{c(lang, "bossItem")} · {effectsText(uniquePerk(item.unique), lang)}</Text> : null}
    {item.set !== undefined && SETS[item.set] ? <Text style={styles.set}>{c(lang, "setOf", { name: SETS[item.set]!.name[lang] })} · 2: {effectsText(SETS[item.set]!.two, lang)} · 4: {effectsText(SETS[item.set]!.four, lang)}</Text> : null}
    {delta !== null && delta !== 0 ? <Text style={[styles.delta, { color: delta > 0 ? "#1eff00" : colors.red }]}>{delta > 0 ? "+" : ""}{delta}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  goldPill: { minWidth: 60, minHeight: 34, borderRadius: 17, paddingHorizontal: 10, backgroundColor: "rgba(18,8,24,0.72)", borderWidth: 2, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  shiny: { color: "#7ff0dc", fontSize: 16, fontWeight: "800" },
  embers: { flexDirection: "row", alignItems: "center", gap: 4 },
  money: { flexDirection: "row", alignItems: "center", gap: 6 },
  coinPart: { flexDirection: "row", alignItems: "center", gap: 2 },
  coinNum: { color: "#fff6e0", fontWeight: "800", fontVariant: ["tabular-nums"] },
  item: { borderLeftWidth: 3, paddingLeft: 8, paddingVertical: 2 },
  itemHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  itemName: { fontWeight: "800", fontSize: 14, flexShrink: 1 },
  up: { color: "#1eff00", fontSize: 11, fontWeight: "800" },
  ilvl: { color: "#ffd36a", fontSize: 11 },
  stats: { color: "#e8e8e8", fontSize: 12, marginTop: 1 },
  delta: { fontSize: 11, fontWeight: "800" },
  perk: { color: "#ff9f2e", fontSize: 11, fontWeight: "700", marginTop: 1 },
  set: { color: "#4fd1c5", fontSize: 11, marginTop: 1 }
});
