// The character sheet in the home's look: the hero stands in the armory with their eight pieces around them; the bags are a chest of
// tiles; the talents are two boards. A tap on a piece says what it is and what can be done with it (wear, sell, forge).
import { SHORT_PHONE, fitWords } from "../game/textFit";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { HEROES, type HeroId } from "../play/engine";
import { TITLE } from "../play/font";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { readable } from "../play/readable";
import { GamePage, GameTabs, GoldButton, HERO_ART, Panel, SectionTitle, useBreath } from "../game/gameKit";
import { PAGE_SCENE } from "../game/eventScenes";
import { MAX_FORGE, QUALITY_COLOR, SETS, SLOTS, SLOT_NAME, forgePrice, itemScore, sellPrice, setCounts, type Item, type Slot } from "./gear";
import { BAG_SIZE, equip, forge, heroPower, heroSave, learn, resetTalents, sell, sellGreys, type CampaignSave } from "./progress";
import { EFFECT_TEXT, PER_RANK, ROW_POINTS, TREES, canLearn, resetPrice, spentPoints, talentPoints, treePoints } from "./talents";
import { GoldPill, ItemLine, effectsText } from "./bits";
import { SLOT_ICON, itemIcon } from "./uiArt";
import { talentIcon } from "./talentArt";
import { c } from "./words";
import { PRESS, appear } from "../game/motion";

type Tab = "gear" | "bag" | "talents";

export function CharacterSheet({ lang, save, hero, changed, onBack }: { lang: Lang; save: CampaignSave; hero: HeroId; changed: () => void; onBack: () => void }) {
  const { width, height } = useWindowDimensions(), small = height < SHORT_PHONE, wide = Math.min(width, 560) - 28, breath = useBreath();
  const [tab, setTab] = useState<Tab>("gear");
  const [slot, setSlot] = useState<Slot>("weapon");
  const [picked, setPicked] = useState<number | null>(null);
  const h = heroSave(save, hero), def = HEROES.find((x) => x.id === hero)!, p = heroPower(hero, h);
  const left = talentPoints(h.level) - spentPoints(hero, h.talents);
  const stats: [string, string][] = [
    [c(lang, "damage"), `+${p.dmg}%`], [c(lang, "health"), `+${p.hp}%`], [c(lang, "cooldown"), `-${p.haste}%`], [c(lang, "critical"), `${p.crit}%`],
    [c(lang, "armour"), `${p.armour}`], [c(lang, "regen"), `${p.regen}`], [c(lang, "speed"), `+${p.speed}%`]
  ];
  const act = (fn: () => unknown) => { fn(); changed(); };
  const cell = small ? 54 : 66, size = Math.min(wide - cell * 2 - 12, small ? 210 : 270);
  const worn = h.gear[slot];
  const bag = [...save.bag].sort((a, b) => b.quality - a.quality || b.ilvl - a.ilvl), item = bag.find((x) => x.uid === picked) ?? null;
  const tile = Math.floor((wide - 24 - 4 * 8) / 5);
  const better = (it: Item) => { const now = h.gear[it.slot]; return !now || itemScore(it) > itemScore(now); };
  const side = (slots: readonly Slot[]) => <View style={{ gap: small ? 7 : 10 }}>{slots.map((k) => {
    const it = h.gear[k], on = slot === k;
    return <Pressable key={k} onPress={() => setSlot(k)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={SLOT_NAME[k][lang]} style={({ pressed }) => [pressed && { transform: [{ scale: PRESS }] }]}>
      <Tile item={it} art={SLOT_ICON[k]!} size={cell} on={on} />
    </Pressable>;
  })}</View>;

  return <GamePage scene={PAGE_SCENE.armory} title={c(lang, "character")} back={c(lang, "map")} onBack={onBack} hold={0.01} right={<GoldPill copper={save.gold} label={c(lang, "gold")} />}>
    <View style={{ alignItems: "center" }}>
      <Outlined size={small ? 26 : 32} color={readable(def.color)} edge="#120818">{def.name[lang].toUpperCase()}</Outlined>
      <Text style={st.sub}>{c(lang, "level", { n: h.level })} · {c(lang, "wins", { w: h.wins, l: h.losses })}</Text>
    </View>
    <GameTabs value={tab} onChange={(t) => { setTab(t); setPicked(null); }} options={[
      { value: "gear", label: c(lang, "gear") }, { value: "bag", label: c(lang, "bag", { n: save.bag.length, max: BAG_SIZE }) }, { value: "talents", label: `${c(lang, "talents")}${left > 0 ? ` (${left})` : ""}` }]} />

    {tab === "gear" ? <>
      <View style={st.doll}>
        {side(SLOTS.slice(0, 4))}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <View style={st.shadow} />
          <Animated.Image entering={appear()} source={HERO_ART[hero]} style={[{ width: size, height: size }, breath]} resizeMode="contain" />
        </View>
        {side(SLOTS.slice(4))}
      </View>
      <Panel color={worn ? QUALITY_COLOR[worn.quality] : undefined} style={{ gap: 4 }}>
        <Text style={st.slot}>{SLOT_NAME[slot][lang].toUpperCase()}</Text>
        {worn ? <><ItemLine lang={lang} item={worn} compare={worn} level={h.level} /><Forge lang={lang} save={save} item={worn} onForge={() => act(() => forge(save, hero, worn.uid))} /></>
          : <Text style={st.small}>{c(lang, "empty")}</Text>}
      </Panel>
      {[...setCounts(h.gear)].map(([set, n]) => {
        const d = SETS[set]!, on = { ...(n >= 2 ? d.two : {}), ...(n >= 4 ? d.four : {}) };
        return n >= 2 ? <Panel key={`set${set}`} color="#4fd1c5"><Text style={[st.small, { color: "#8fe8dd" }]}>{c(lang, "setBonus", { name: d.name[lang], n, bonus: effectsText(on, lang) })}</Text></Panel> : null;
      })}
      <View style={st.stats}>{stats.map(([k, v]) => <View key={k} style={st.stat}><Text style={st.statVal}>{v}</Text><Text style={[st.statKey, { fontSize: fitWords(k, 12, 74) }]} numberOfLines={2}>{k}</Text></View>)}</View>
    </> : null}

    {tab === "bag" ? <>
      {item ? <Animated.View key={item.uid} entering={FadeIn.duration(150)}><Panel color={QUALITY_COLOR[item.quality]} style={{ gap: 8 }}>
        <View>
          <Text style={st.slot}>{SLOT_NAME[item.slot][lang].toUpperCase()}</Text>
          <ItemLine lang={lang} item={item} {...(h.gear[item.slot] ? { compare: h.gear[item.slot]! } : {})} level={h.level} />
        </View>
        {h.gear[item.slot] ? <View style={st.now}><Text style={st.slot}>{c(lang, "equipped")}</Text><ItemLine lang={lang} item={h.gear[item.slot]!} compare={h.gear[item.slot]!} level={h.level} /></View> : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <GoldButton label={c(lang, "equip")} onPress={() => act(() => equip(save, hero, item.uid))} style={{ flex: 1 }} />
          <GoldButton quiet room={(Math.min(width, 560) - 60) / 2 - 32} label={`${c(lang, "sell")} · ${priceText(sellPrice(item))}`} onPress={() => act(() => sell(save, item.uid))} style={{ flex: 1 }} />
        </View>
        <Forge lang={lang} save={save} item={item} onForge={() => act(() => forge(save, hero, item.uid))} />
      </Panel></Animated.View> : null}
      <Panel color="#a8642a" style={{ padding: 10 }}>
        <View style={st.grid}>
          {bag.map((it) => <Pressable key={it.uid} onPress={() => setPicked(picked === it.uid ? null : it.uid)} accessibilityRole="button" accessibilityState={{ selected: picked === it.uid }} accessibilityLabel={SLOT_NAME[it.slot][lang]} style={({ pressed }) => [pressed && { transform: [{ scale: PRESS }] }]}>
            <Tile item={it} art={itemIcon(it)} size={tile} on={picked === it.uid} up={better(it)} />
          </Pressable>)}
          {Array.from({ length: Math.max(0, Math.min(BAG_SIZE, Math.max(20, Math.ceil(bag.length / 5) * 5)) - bag.length) }, (_, i) => <View key={`e${i}`} style={[st.tile, { width: tile, height: tile, opacity: 0.45 }]} />)}
        </View>
        {bag.length ? null : <Text style={[st.small, { textAlign: "center", marginTop: 10 }]}>{c(lang, "bagEmpty")}</Text>}
      </Panel>
      {save.bag.some((x) => x.quality === 0) ? <GoldButton quiet label={c(lang, "sellGreys")} onPress={() => act(() => { setPicked(null); sellGreys(save); })} /> : null}
    </> : null}

    {tab === "talents" ? <>
      <Text style={[st.sub, left > 0 && { color: "#ffd23c" }]}>{h.level < 10 ? c(lang, "talentsLocked") : c(lang, "pointsLeft", { n: left })}</Text>
      {TREES[hero].map((tree) => {
        const spent = treePoints(tree, h.talents);
        return <View key={tree.id} style={{ gap: 8 }}>
          <SectionTitle>{`${tree.name[lang]} · ${spent}`}</SectionTitle>
          {tree.talents.map((x) => {
            const r = h.talents[x.id] ?? 0, can = canLearn(hero, h.level, h.talents, x.id), locked = spent < x.row * ROW_POINTS, full = r >= x.max;
            return <Pressable key={x.id} onPress={() => can && act(() => learn(save, hero, x.id))} disabled={!can} accessibilityRole="button" accessibilityLabel={`${x.name[lang]}. ${r}/${x.max}`} style={({ pressed }) => [pressed && { transform: [{ scale: PRESS }] }]}>
              <Panel color={full ? "#ffc94a" : r ? "#7fd67f" : undefined} style={[st.talent, locked && { opacity: 0.55 }]}>
                <View style={st.pic}>
                  <Image source={talentIcon(hero, x)} style={[st.picImg, { borderColor: full ? "#ffc94a" : r ? "#7fd67f" : "#8a7aa8" }]} />
                  <View style={[st.points, { borderColor: full ? "#ffc94a" : r ? "#7fd67f" : "#8a7aa8" }]}>{locked ? <Glyph k="lock" size={15} /> : <Text style={[st.pointsText, { color: full ? "#ffd23c" : r ? "#9be08a" : "#cbbfe0" }]}>{r}/{x.max}</Text>}</View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.name}>{x.name[lang]}</Text>
                  <Text style={st.small}>{EFFECT_TEXT[x.effect](PER_RANK[x.effect] * Math.max(1, r))[lang]}{locked ? ` · ${c(lang, "needPoints", { n: x.row * ROW_POINTS })}` : ""}</Text>
                </View>
                {can ? <Animated.View entering={FadeIn} style={st.plus}><Text style={st.plusText}>+</Text></Animated.View> : null}
              </Panel>
            </Pressable>;
          })}
        </View>;
      })}
      {Object.keys(h.talents).length ? <GoldButton quiet disabled={save.gold < resetPrice(h.level)} label={c(lang, "reset", { price: priceText(resetPrice(h.level)) })} onPress={() => act(() => resetTalents(save, hero))} /> : null}
    </> : null}
  </GamePage>;
}

/** A piece on a dark square in its quality's colour; an arrow when it beats what is worn. */
function Tile({ item, art, size, on, up }: { item: Item | undefined; art: number; size: number; on: boolean; up?: boolean }) {
  return <View style={[st.tile, { width: size, height: size, borderColor: item ? QUALITY_COLOR[item.quality] : "#5a4070" }, on && st.tileOn]}>
    <Image source={item ? itemIcon(item) : art} style={{ width: size - 8, height: size - 8, borderRadius: 9, ...(item ? {} : { opacity: 0.3 }) }} />
    {item?.forged ? <Text style={st.forged}>+{item.forged}</Text> : null}
    {up ? <View style={st.up}><Text style={st.upText}>▲</Text></View> : null}
  </View>;
}

function priceText(copper: number): string {
  const g = Math.floor(copper / 10000), s = Math.floor((copper % 10000) / 100), cc = copper % 100;
  return [g ? `${g}g` : "", s ? `${s}s` : "", cc || (!g && !s) ? `${cc}c` : ""].filter(Boolean).join(" ");
}

function Forge({ lang, save, item, onForge }: { lang: Lang; save: CampaignSave; item: Item; onForge: () => void }) {
  if ((item.forged ?? 0) >= MAX_FORGE) return <Text style={st.small}>{c(lang, "forgeMax")}</Text>;
  const can = save.gold >= forgePrice(item), label = c(lang, "forge", { price: priceText(forgePrice(item)) });
  return <GoldButton quiet disabled={!can} label={label} onPress={onForge} {...(can ? {} : { sub: c(lang, "notEnoughGold") })}><Text style={st.forge} numberOfLines={1} adjustsFontSizeToFit><Glyph k="forge" size={17} /> {label}</Text></GoldButton>;
}

const st = StyleSheet.create({
  sub: { color: "#fff3d0", fontSize: 15, fontWeight: "800", textAlign: "center", textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  slot: { color: "#ffd98a", fontSize: 13, fontWeight: "800", ...TITLE },
  name: { color: "#fff3d0", fontSize: 17, fontWeight: "800", ...TITLE },
  doll: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  shadow: { position: "absolute", bottom: 0, width: 170, height: 22, borderRadius: 85, backgroundColor: "rgba(0,0,0,0.5)" },
  tile: { borderRadius: 14, borderWidth: 3, borderColor: "#5a4070", backgroundColor: "#160c1e", alignItems: "center", justifyContent: "center" },
  tileOn: { borderColor: "#fff3d0", shadowColor: "#ffc94a", shadowOpacity: 1, shadowRadius: 10, elevation: 8, backgroundColor: "#4a2410" },
  up: { position: "absolute", top: -7, right: -7, width: 22, height: 22, borderRadius: 11, backgroundColor: "#3fa04a", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  upText: { color: "#fff", fontSize: 10, lineHeight: 13 },
  forged: { position: "absolute", bottom: -4, right: 2, color: "#ffd23c", fontSize: 13, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 4, ...TITLE },
  stats: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  stat: { width: "22.5%", alignItems: "center", backgroundColor: "rgba(28,14,38,0.94)", borderRadius: 14, borderWidth: 2, borderColor: "#5a4070", paddingVertical: 6, paddingHorizontal: 4 },
  statVal: { color: "#9be08a", fontSize: 19, fontWeight: "900", ...TITLE },
  statKey: { color: "#d8cbb4", fontSize: 12, textAlign: "center" },
  now: { backgroundColor: "rgba(0,0,0,0.35)", borderRadius: 12, padding: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  talent: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8 },
  pic: { width: 56, height: 58, alignItems: "center" },
  picImg: { width: 52, height: 52, borderRadius: 12, borderWidth: 2.5 },
  points: { position: "absolute", bottom: 0, minWidth: 34, height: 20, borderRadius: 10, borderWidth: 2, backgroundColor: "#160c1e", alignItems: "center", justifyContent: "center" },
  pointsText: { fontSize: 12, fontWeight: "900", ...TITLE },
  plus: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#3fa04a", borderWidth: 2, borderColor: "#c8f5b0", borderBottomWidth: 4, borderBottomColor: "#1d5a26", alignItems: "center", justifyContent: "center" },
  plusText: { color: "#fff", fontSize: 22, lineHeight: 26, fontWeight: "900" },
  forge: { color: "#ffd98a", fontSize: 16, fontWeight: "800", ...TITLE }
});
