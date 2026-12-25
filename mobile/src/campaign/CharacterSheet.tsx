// The character sheet: the hero's stats, the eight gear slots, the bags (equip, sell, the blacksmith) and the talent trees.
import { readable } from "../play/readable";
import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { MAX_FORGE, QUALITY_COLOR, SETS, SLOTS, SLOT_NAME, forgePrice, sellPrice, setCounts, type Item } from "./gear";
import { BAG_SIZE, equip, forge, heroPower, heroSave, learn, resetTalents, sell, sellGreys, type CampaignSave } from "./progress";
import { EFFECT_TEXT, PER_RANK, ROW_POINTS, TREES, canLearn, resetPrice, spentPoints, talentPoints, treePoints } from "./talents";
import { ItemLine, Money, effectsText } from "./bits";
import { SLOT_ICON, itemIcon } from "./uiArt";
import { c } from "./words";
import { Glyph } from "../play/Glyph";

type Tab = "gear" | "bag" | "talents";

export function CharacterSheet({ lang, save, hero, changed, onBack }: { lang: Lang; save: CampaignSave; hero: HeroId; changed: () => void; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>("gear");
  const [open, setOpen] = useState<number | null>(null);
  const h = heroSave(save, hero);
  const def = HEROES.find((x) => x.id === hero)!;
  const p = heroPower(hero, h);
  const left = talentPoints(h.level) - spentPoints(hero, h.talents);
  const statRows: [string, string][] = [
    [c(lang, "damage"), `+${p.dmg}%`], [c(lang, "health"), `+${p.hp}%`], [c(lang, "cooldown"), `-${p.haste}%`], [c(lang, "critical"), `${p.crit}%`],
    [c(lang, "armour"), `${p.armour}`], [c(lang, "regen"), `${p.regen}`], [c(lang, "speed"), `+${p.speed}%`]
  ];
  const act = (fn: () => unknown) => { fn(); changed(); };

  return <ScrollView contentContainerStyle={styles.page}>
    <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button"><Text style={styles.back}>‹ {c(lang, "map")}</Text></Pressable>
    <View style={styles.head}>
      <View style={[styles.ring, { borderColor: def.color }]}><Image source={PORTRAITS[hero]} style={styles.ringImg} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, { color: readable(def.color) }]}>{def.name[lang]}</Text>
        <Text style={styles.muted}>{c(lang, "level", { n: h.level })} · {c(lang, "wins", { w: h.wins, l: h.losses })}</Text>
      </View>
      <Money copper={save.gold} />
    </View>
    <View style={styles.statGrid}>
      {statRows.map(([k, v]) => <View key={k} style={styles.stat}><Text style={styles.statKey}>{k}</Text><Text style={styles.statVal}>{v}</Text></View>)}
    </View>
    <View style={styles.tabs}>
      {(["gear", "bag", "talents"] as Tab[]).map((t) => <Pressable key={t} onPress={() => { setTab(t); setOpen(null); }} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}
        style={[styles.tab, tab === t && styles.tabOn]}>
        <Text style={[styles.tabText, tab === t && { color: colors.ink }]}>
          {t === "gear" ? c(lang, "gear") : t === "bag" ? c(lang, "bag", { n: save.bag.length, max: BAG_SIZE }) : `${c(lang, "talents")}${left > 0 ? ` (${left})` : ""}`}
        </Text>
      </Pressable>)}
    </View>

    {tab === "gear" ? [...setCounts(h.gear)].map(([set, n]) => {
      const def = SETS[set]!, on = { ...(n >= 2 ? def.two : {}), ...(n >= 4 ? def.four : {}) };
      return <Text key={`set${set}`} style={[styles.muted, { color: n >= 2 ? "#4fd1c5" : undefined, marginBottom: 4 }]}>
        {c(lang, "setBonus", { name: def.name[lang], n, bonus: n >= 2 ? effectsText(on, lang) : "—" })}
      </Text>;
    }) : null}
    {tab === "gear" ? SLOTS.map((slot, i) => {
      const it = h.gear[slot];
      return <Animated.View key={slot} entering={FadeInDown.delay(i * 30)} style={styles.row}>
        <View style={styles.rowIn}>
          <Image source={it ? itemIcon(it) : SLOT_ICON[slot]} accessibilityLabel={SLOT_NAME[slot][lang]} style={[styles.icon, it ? { borderWidth: 2, borderColor: QUALITY_COLOR[it.quality] } : { opacity: 0.35 }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.slot}>{SLOT_NAME[slot][lang].toUpperCase()}</Text>
            {it ? <Pressable onPress={() => setOpen(open === it.uid ? null : it.uid)} accessibilityRole="button">
              <ItemLine lang={lang} item={it} compare={it} level={h.level} />
              {open === it.uid ? <ForgeButton lang={lang} save={save} item={it} onForge={() => act(() => forge(save, hero, it.uid))} /> : null}
            </Pressable> : <Text style={styles.muted}>{c(lang, "empty")}</Text>}
          </View>
        </View>
      </Animated.View>;
    }) : null}

    {tab === "bag" ? <View>
      {save.bag.some((x) => x.quality === 0) ? <Pressable onPress={() => act(() => sellGreys(save))} style={styles.ghost} accessibilityRole="button">
        <Text style={styles.ghostText}>{c(lang, "sellGreys")}</Text>
      </Pressable> : null}
      {!save.bag.length ? <Text style={[styles.muted, { marginTop: 10 }]}>{c(lang, "bagEmpty")}</Text> : null}
      {[...save.bag].sort((a, b) => b.quality - a.quality || b.ilvl - a.ilvl).map((it) => <BagItem key={it.uid} lang={lang} save={save} item={it} worn={h.gear[it.slot]} level={h.level}
        open={open === it.uid} onToggle={() => setOpen(open === it.uid ? null : it.uid)}
        onEquip={() => act(() => equip(save, hero, it.uid))} onSell={() => act(() => sell(save, it.uid))} onForge={() => act(() => forge(save, hero, it.uid))} />)}
    </View> : null}

    {tab === "talents" ? <View>
      <Text style={[styles.points, left > 0 && { color: "#ffd36a" }]}>{h.level < 10 ? c(lang, "talentsLocked") : c(lang, "pointsLeft", { n: left })}</Text>
      {TREES[hero].map((tree) => {
        const spent = treePoints(tree, h.talents);
        return <View key={tree.id} style={styles.tree}>
          <Text style={styles.treeName}>{tree.name[lang]} <Text style={styles.muted}>({spent})</Text></Text>
          {tree.talents.map((x) => {
            const r = h.talents[x.id] ?? 0;
            const can = canLearn(hero, h.level, h.talents, x.id);
            const rowLocked = spent < x.row * ROW_POINTS;
            return <Pressable key={x.id} onPress={() => can && act(() => learn(save, hero, x.id))} disabled={!can} accessibilityRole="button"
              style={[styles.talent, r > 0 && styles.talentOn, r >= x.max && styles.talentFull, rowLocked && { opacity: 0.4 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.talentName}>{x.name[lang]}</Text>
                <Text style={styles.small}>{EFFECT_TEXT[x.effect](PER_RANK[x.effect] * Math.max(1, r))[lang]}</Text>
                {rowLocked ? <Text style={styles.small}>{c(lang, "needPoints", { n: x.row * ROW_POINTS })}</Text> : null}
              </View>
              <Text style={[styles.rank, r >= x.max && { color: "#ffd36a" }]}>{r}/{x.max}</Text>
              {can ? <Animated.Text entering={FadeIn} style={styles.plus}>+</Animated.Text> : null}
            </Pressable>;
          })}
        </View>;
      })}
      {Object.keys(h.talents).length ? <Pressable onPress={() => act(() => resetTalents(save, hero))} disabled={save.gold < resetPrice(h.level)} accessibilityRole="button"
        style={[styles.ghost, save.gold < resetPrice(h.level) && { opacity: 0.5 }]}>
        <Text style={styles.ghostText}>{c(lang, "reset", { price: priceText(resetPrice(h.level)) })}</Text>
      </Pressable> : null}
    </View> : null}
  </ScrollView>;
}

function priceText(copper: number): string {
  const g = Math.floor(copper / 10000), s = Math.floor((copper % 10000) / 100), cc = copper % 100;
  return [g ? `${g}g` : "", s ? `${s}s` : "", cc || (!g && !s) ? `${cc}c` : ""].filter(Boolean).join(" ");
}

function ForgeButton({ lang, save, item, onForge }: { lang: Lang; save: CampaignSave; item: Item; onForge: () => void }) {
  if ((item.forged ?? 0) >= MAX_FORGE) return <Text style={[styles.small, { marginTop: 6 }]}>{c(lang, "forgeMax")}</Text>;
  const price = forgePrice(item);
  const can = save.gold >= price;
  return <Pressable onPress={onForge} disabled={!can} style={[styles.smallBtn, !can && { opacity: 0.45 }]} accessibilityRole="button">
    <Text style={styles.smallBtnText}><Glyph k="forge" size={15} /> {c(lang, "forge", { price: priceText(price) })}</Text>
    {!can ? <Text style={styles.small}>{c(lang, "notEnoughGold")}</Text> : null}
  </Pressable>;
}

function BagItem({ lang, save, item, worn, level, open, onToggle, onEquip, onSell, onForge }: {
  lang: Lang; save: CampaignSave; item: Item; worn?: Item; level: number; open: boolean; onToggle: () => void; onEquip: () => void; onSell: () => void; onForge: () => void;
}) {
  return <View style={[styles.row, open && { borderColor: QUALITY_COLOR[item.quality] }]}>
    <View style={styles.rowIn}>
      <Image source={itemIcon(item)} accessibilityLabel={SLOT_NAME[item.slot][lang]} style={[styles.icon, { borderWidth: 2, borderColor: QUALITY_COLOR[item.quality] }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.slot}>{SLOT_NAME[item.slot][lang].toUpperCase()}</Text>
        <Pressable onPress={onToggle} accessibilityRole="button"><ItemLine lang={lang} item={item} compare={worn} level={level} /></Pressable>
      </View>
    </View>
    {open ? <View style={{ marginTop: 8, gap: 6 }}>
      {worn ? <View><Text style={styles.small}>{c(lang, "equipped")}:</Text><ItemLine lang={lang} item={worn} compare={worn} level={level} /></View> : null}
      <View style={styles.actions}>
        <Pressable onPress={onEquip} style={styles.smallBtnGold} accessibilityRole="button"><Text style={styles.smallBtnGoldText}>{c(lang, "equip")}</Text></Pressable>
        <Pressable onPress={onSell} style={styles.smallBtn} accessibilityRole="button"><Text style={styles.smallBtnText}>{c(lang, "sell")} · {priceText(sellPrice(item))}</Text></Pressable>
      </View>
      <ForgeButton lang={lang} save={save} item={item} onForge={onForge} />
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700", marginBottom: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  ring: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, overflow: "hidden", backgroundColor: "#0b0810" },
  ringImg: { width: 62, height: 62 },
  name: { fontSize: 24, fontWeight: "800", ...TITLE },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 12, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#3a2c4c", padding: 8 },
  stat: { width: "50%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6, paddingVertical: 3 },
  statKey: { color: colors.muted, fontSize: 12 },
  statVal: { color: "#1eff00", fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  tabs: { flexDirection: "row", gap: 6, marginVertical: 12 },
  tab: { flex: 1, borderWidth: 1, borderColor: "#5a4a28", borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  tabOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  tabText: { color: colors.gold, fontWeight: "800", fontSize: 12 },
  row: { backgroundColor: "#130d1a", borderRadius: 12, borderWidth: 1, borderColor: "#2e2440", padding: 10, marginBottom: 8 },
  rowIn: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 8, backgroundColor: "#0b0810" },
  slot: { color: "#8a7aa0", fontSize: 10, fontWeight: "800", letterSpacing: 1, marginBottom: 3 },
  actions: { flexDirection: "row", gap: 8 },
  smallBtn: { borderWidth: 1, borderColor: colors.gold, borderRadius: 9, paddingVertical: 7, paddingHorizontal: 10, marginTop: 6, alignSelf: "flex-start" },
  smallBtnText: { color: colors.gold, fontWeight: "800", fontSize: 12 },
  smallBtnGold: { backgroundColor: colors.gold, borderRadius: 9, paddingVertical: 7, paddingHorizontal: 14, marginTop: 6 },
  smallBtnGoldText: { color: colors.ink, fontWeight: "900", fontSize: 12 },
  ghost: { borderWidth: 1, borderColor: colors.gold, borderRadius: 12, paddingVertical: 10, alignItems: "center", marginTop: 6 },
  ghostText: { color: colors.gold, fontWeight: "800" },
  points: { color: colors.muted, fontWeight: "800", marginBottom: 8 },
  tree: { marginBottom: 14 },
  treeName: { color: "#fff6e0", fontSize: 18, fontWeight: "800", marginBottom: 6, ...TITLE },
  talent: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#130d1a", borderRadius: 10, borderWidth: 1, borderColor: "#2e2440", padding: 9, marginBottom: 6 },
  talentOn: { borderColor: "#1eff00" },
  talentFull: { borderColor: "#ffd36a" },
  talentName: { color: "#f3e9ff", fontWeight: "800" },
  rank: { color: "#1eff00", fontWeight: "900", fontVariant: ["tabular-nums"] },
  plus: { color: colors.ink, backgroundColor: "#1eff00", width: 22, height: 22, borderRadius: 11, textAlign: "center", fontWeight: "900", lineHeight: 22 }
});
