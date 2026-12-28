// The Hall: account progression shared by every hero (campaign/account.ts). Renown and what each level unlocks, the Hall
// upgrades bought with embers (refundable for free), and the Heat pacts.
import { Embers } from "./bits";
import { useState } from "react";
import { Pressable, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { ICONS } from "../play/art";
import { passiveDef, weaponDef } from "../play/engine";
import { gameDay } from "../game/unlocks";
import {
  HALL, HEAT_LEVEL, MAX_HEAT, MAX_RENOWN, PACTS, UNLOCKS, buyHall, hallPrice, hallRank, hallSpent, heatOf, pactRank, refundHall, renownLevel, setPact,
  type Account, type Unlock
} from "./account";
import { styles as cs } from "./CampaignPage";
import { HEAT_ICON, UPGRADE_ICON } from "./uiArt";
import { hw } from "./hallWords";
import { shownTitle, titleName } from "../game/cosmetics";
import { EmberCacheOffer } from "../ads/RewardOffers";
import { BOUNTY_BONUS, bountyDay, bountyText } from "./bounties";
import { GLYPHS, Glyph } from "../play/Glyph";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { Bar, GamePage, GameTabs, GoldButton, Panel, Pill, Purse, Ring } from "../game/gameKit";
import { NavBar, type Nav } from "../game/NavBar";
import { PAGE_SCENE } from "../game/eventScenes";
import { fitWords } from "../game/textFit";

type Tab = "hall" | "heat" | "unlocks";

/** Today's three bounties with their progress (on the road, where the fights are). */
export function BountyBoard({ lang, account }: { lang: Lang; account: Account }) {
  const day = bountyDay(account.bounty, gameDay(), renownLevel(account.renown).level);
  const all = day.paid.every(Boolean);
  return <Panel color="#a8642a" style={{ gap: 9 }}>
    <View style={st.bountyHead}>
      <Outlined size={21} color="#ffd98a">{hw(lang, "bountiesTitle").toUpperCase()}</Outlined>
      <Pill>{day.paid.filter(Boolean).length}/3</Pill>
    </View>
    {day.list.map((b, i) => {
      const done = day.paid[i], got = done ? b.need : Math.min(b.need, day.got[i] ?? 0);
      return <View key={`${b.kind}-${i}`} style={[st.bountyRow, done && { opacity: 0.6 }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[st.bountyText, done && { color: "#9be08a" }]}>{done ? "✓ " : ""}{bountyText(lang, b)}</Text>
          {done ? null : <Bar part={got / b.need} color="#ff9a3c" text={`${got} / ${b.need}`} />}
        </View>
        <View style={st.coin}><Embers n={b.embers} style={st.coinText} size={18} /></View>
      </View>;
    })}
    <Text style={[cs.small, { textAlign: "center" }]}>{all ? hw(lang, "bountiesAll") : hw(lang, "bountiesNote", { n: BOUNTY_BONUS })}</Text>
  </Panel>;
}

export function HallPage({ lang, account, changed, onBack, nav }: { lang: Lang; account: Account; changed: () => void; onBack: () => void; nav?: Nav }) {
  const [tab, setTab] = useState<Tab>("hall");
  const r = renownLevel(account.renown), title = titleName(lang, shownTitle(account));
  const heat = heatOf(account.heat), { width } = useWindowDimensions();
  const rank = `${hw(lang, "renownLevel", { n: r.level })}${r.level >= MAX_RENOWN ? ` · ${hw(lang, "max")}` : title ? ` · ${title}` : ""}`;
  return <GamePage scene={PAGE_SCENE.hall} title={hw(lang, "hallTitle")} back={hw(lang, "back")} onBack={onBack} hold={0.16} nav={nav ? <NavBar lang={lang} nav={nav} at="hall" over /> : null} right={<Purse icon={UPGRADE_ICON["heat"]!} n={account.embers} label={hw(lang, "embersWord")} />}>
    <View style={st.rank0}>
      <View style={st.gem}><Text style={st.gemText}>{r.level}</Text></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[st.renown, { fontSize: fitWords(rank, 18, Math.min(width, 560) - 128) }]} numberOfLines={1}>{rank}</Text>
        <Bar part={r.need ? r.into / r.need : 1} color="#a06bff" text={r.need ? `${r.into.toLocaleString()} / ${r.need.toLocaleString()}` : hw(lang, "max")} />
      </View>
    </View>
    <Text style={st.say}>{hw(lang, "hallSub")}</Text>
    <EmberCacheOffer lang={lang} renownLevel={r.level} onGranted={(embers) => { account.embers += embers; changed(); }} />
    <GameTabs style={{ marginTop: 4 }} value={tab} onChange={setTab} options={(["hall", "heat", "unlocks"] as const).map((t) => ({ value: t, label: `${hw(lang, `tab_${t}`)}${t === "heat" && heat ? ` ${heat}` : ""}` }))} />
    {tab === "hall" ? <>
      {HALL.map((d, i) => {
        const rank = hallRank(account, d.id), open = r.level >= d.level, full = rank >= d.ranks;
        const price = full ? 0 : hallPrice(d, rank + 1), afford = account.embers >= price;
        return <Animated.View key={d.id} entering={FadeInDown.delay(i * 30)}><Panel color={full ? "#5f9a5f" : undefined} style={[st.row, !open && { opacity: 0.55 }]}>
          <Ring art={UPGRADE_ICON[d.id]} size={56} color={full ? "#7fd67f" : rank ? "#ffc94a" : "#8a6a3a"} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={st.rowName}>{hw(lang, `hall_${d.id}`)}</Text>
            <Text style={cs.small}>{hw(lang, `hallText_${d.stat}`, { n: d.per })}{rank ? ` · ${hw(lang, "now", { n: d.per * rank })}` : ""}</Text>
            {open ? <Pips n={rank} of={d.ranks} /> : <Text style={st.lockText}>{hw(lang, "opensAt", { n: d.level })}</Text>}
          </View>
          {open && !full ? <GoldButton label={`${hw(lang, `hall_${d.id}`)}: ${price} ${hw(lang, "embersWord")}`} onPress={() => { if (buyHall(account, d.id)) changed(); }} disabled={!afford} style={{ paddingHorizontal: 10 }}>
            <Embers n={price} style={st.price} size={20} />
          </GoldButton> : open ? <Text style={st.full}>{hw(lang, "full")}</Text> : <Glyph k="lock" size={26} />}
        </Panel></Animated.View>;
      })}
      {hallSpent(account) > 0 ? <GoldButton quiet label={hw(lang, "refund", { n: hallSpent(account) })} onPress={() => { refundHall(account); changed(); }} /> : null}
      <Text style={[cs.small, { textAlign: "center" }]}>{hw(lang, "hallNote")}</Text>
    </> : null}
    {tab === "heat" ? r.level < HEAT_LEVEL ? <Text style={st.say}>{hw(lang, "heatLocked", { n: HEAT_LEVEL })}</Text> : <>
      <View style={{ alignItems: "center" }}>
        <Outlined size={54} color="#ff8a4a" edge="#4a1004">{`${heat} / ${MAX_HEAT}`}</Outlined>
        <Text style={st.say}>{hw(lang, "heatReward", { a: heat * 10, b: heat * 5 })}</Text>
      </View>
      {PACTS.map((p) => {
        const rank = pactRank(account.heat, p.id);
        return <Panel key={p.id} color={rank ? "#ff6a3c" : undefined} style={st.row}>
          <Ring art={HEAT_ICON[p.id]} size={56} color={rank ? "#ff6a3c" : "#8a4a3a"} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={st.rowName}>{hw(lang, `pact_${p.id}`)}</Text>
            <Text style={cs.small}>{hw(lang, `pactText_${p.id}`)}</Text>
            <Pips n={rank} of={p.ranks} color="#ff6a3c" />
          </View>
          <Pressable onPress={() => { setPact(account, p.id, rank - 1); changed(); }} disabled={!rank} style={[st.step, !rank && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="-"><Text style={st.stepText}>−</Text></Pressable>
          <Pressable onPress={() => { setPact(account, p.id, rank + 1); changed(); }} disabled={rank >= p.ranks} style={[st.step, rank >= p.ranks && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="+"><Text style={st.stepText}>+</Text></Pressable>
        </Panel>;
      })}
      <Text style={[cs.small, { textAlign: "center" }]}>{hw(lang, "heatNote")}</Text>
    </> : null}
    {tab === "unlocks" ? UNLOCKS.map((u, i) => <UnlockRow key={`${u.kind}-${u.id}-${i}`} lang={lang} unlock={u} open={r.level >= u.level} />) : null}
  </GamePage>;
}

/** Ranks as small lamps: lit for the ones bought. */
function Pips({ n, of, color = "#ffc94a" }: { n: number; of: number; color?: string }) {
  return <View style={{ flexDirection: "row", gap: 4 }} accessible accessibilityLabel={`${n}/${of}`}>{Array.from({ length: of }, (_, i) => <View key={i} style={[st.pip, i < n && { backgroundColor: color, borderColor: "#fff3d0" }]} />)}</View>;
}

export function unlockName(lang: Lang, u: Unlock): string {
  if (u.kind === "card") return (weaponDef(u.id) ?? passiveDef(u.id))?.name[lang] ?? u.id;
  if (u.kind === "hall") return hw(lang, `hall_${u.id}`);
  if (u.kind === "heat") return hw(lang, "tab_heat");
  return hw(lang, `title_${u.id}`);
}

export function UnlockRow({ lang, unlock, open }: { lang: Lang; unlock: Unlock; open: boolean }) {
  const icon = unlock.kind === "card" ? ICONS[unlock.id] : unlock.kind === "hall" ? UPGRADE_ICON[unlock.id] : unlock.kind === "heat" ? UPGRADE_ICON["heat"] : GLYPHS.title;
  return <Panel color={open ? "#5f9a5f" : undefined} style={[st.row, !open && { opacity: 0.75 }]}>
    <View style={[st.gem, { width: 40, height: 40, borderRadius: 20 }]}><Text style={[st.gemText, { fontSize: 16 }]}>{unlock.level}</Text></View>
    <Ring art={icon} size={46} color={open ? "#7fd67f" : "#6a5a80"} icon={unlock.kind === "title"} dim={!open} />
    <View style={{ flex: 1 }}>
      <Text style={st.rowName}>{unlockName(lang, unlock)}</Text>
      <Text style={cs.small}>{hw(lang, `kind_${unlock.kind}`)}</Text>
    </View>
    {open ? <Text style={st.full}>✓</Text> : <Glyph k="lock" size={24} />}
  </Panel>;
}

const st = StyleSheet.create({
  rank0: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(18,8,24,0.84)", borderRadius: 34, padding: 6, paddingRight: 16 },
  gem: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#4a2f7e", borderWidth: 3, borderColor: "#ffc94a", alignItems: "center", justifyContent: "center" },
  gemText: { color: "#fff", fontSize: 24, fontWeight: "900", ...TITLE },
  renown: { color: "#ffedc8", fontSize: 18, fontWeight: "800", ...TITLE },
  say: { backgroundColor: "rgba(18,8,24,0.55)", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, overflow: "hidden", color: "#f3e6c4", fontSize: 14, lineHeight: 19, fontWeight: "600", textAlign: "center", textShadowColor: "#000", textShadowRadius: 5 },
  bountyHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bountyRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  bountyText: { color: "#fff3d0", fontWeight: "800", fontSize: 16, ...TITLE },
  coin: { minWidth: 62, alignItems: "center", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6 },
  coinText: { color: "#ffcf8a", fontWeight: "900", fontSize: 16, ...TITLE },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 9 },
  rowName: { color: "#fff3d0", fontWeight: "800", fontSize: 18, ...TITLE },
  lockText: { color: "#ffb98a", fontSize: 13 },
  price: { color: "#4a1802", fontWeight: "900", fontSize: 18, ...TITLE },
  full: { color: "#9be08a", fontWeight: "900", fontSize: 16, ...TITLE },
  pip: { width: 14, height: 9, borderRadius: 4, borderWidth: 1, borderColor: "#8a7aa8", backgroundColor: "rgba(0,0,0,0.5)" },
  step: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: "#ffc9a0", borderBottomWidth: 4, borderBottomColor: "#6a2008", backgroundColor: "#d8501e", alignItems: "center", justifyContent: "center" },
  stepText: { color: "#fff", fontSize: 22, lineHeight: 26, fontWeight: "900" }
});
