// The Hall: account progression shared by every hero (campaign/account.ts). Renown and what each level unlocks, the Hall
// upgrades bought with embers (refundable for free), and the Heat pacts.
import { Embers } from "./bits";
import { useState } from "react";
import { Image, Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { PAGE_BANNER, PageBanner } from "./PageBanner";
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
import { Glyph } from "../play/Glyph";

type Tab = "hall" | "heat" | "unlocks";

export function RenownBar({ lang, account, onOpen }: { lang: Lang; account: Account; onOpen: () => void }) {
  const r = renownLevel(account.renown);
  const title = shownTitle(account);
  return <Pressable onPress={onOpen} accessibilityRole="button" style={({ pressed }) => [st.bar, pressed && cs.pressed]}>
    <View style={st.badge}><Text style={st.badgeText}>{r.level}</Text></View>
    <View style={{ flex: 1 }}>
      <Text style={st.barTitle}>{hw(lang, "renown")}{title ? ` · ${titleName(lang, title) ?? ""}` : ""}</Text>
      <View style={st.track}><View style={[st.fill, { width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
    </View>
    <View style={st.embersBox}>
      <Embers n={account.embers} style={st.embers} size={20} />
      <Text style={st.hallLink}>{hw(lang, "hall")} ›</Text>
    </View>
  </Pressable>;
}

/** Today's three bounties with their progress (the road and the Hall). */
export function BountyBoard({ lang, account }: { lang: Lang; account: Account }) {
  const day = bountyDay(account.bounty, gameDay(), renownLevel(account.renown).level);
  const all = day.paid.every(Boolean);
  return <View style={st.bounties}>
    <View style={st.bountyHead}>
      <Text style={st.bountyTitle}>{hw(lang, "bountiesTitle").toUpperCase()}</Text>
      <Text style={st.bountyCount}>{day.paid.filter(Boolean).length}/3</Text>
    </View>
    {day.list.map((b, i) => {
      const done = day.paid[i], got = done ? b.need : Math.min(b.need, day.got[i] ?? 0);
      return <View key={`${b.kind}-${i}`} style={st.bountyRow}>
        <Text style={[st.bountyCheck, done && { color: "#7be07b" }]}>{done ? "✓" : "○"}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[st.bountyText, done && st.bountyTextDone]}>{bountyText(lang, b)}</Text>
          {!done && b.need > 1 ? <View style={st.track}><View style={[st.fill, { width: `${Math.round((100 * got) / b.need)}%` }]} /></View> : null}
        </View>
        <View style={[st.bountyEnd, done && { opacity: 0.5 }]}>{!done && b.need > 1 ? <Text style={st.bountyPay}>{`${got}/${b.need}`}</Text> : null}<Embers n={b.embers} style={st.bountyPay} /></View>
      </View>;
    })}
    <Text style={cs.small}>{all ? hw(lang, "bountiesAll") : hw(lang, "bountiesNote", { n: BOUNTY_BONUS })}</Text>
  </View>;
}

export function HallPage({ lang, account, changed, onBack }: { lang: Lang; account: Account; changed: () => void; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>("hall");
  const r = renownLevel(account.renown);
  const heat = heatOf(account.heat);
  return <ScrollView contentContainerStyle={cs.page}>
    <PageBanner source={PAGE_BANNER.hall}>
      <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button"><Text style={[cs.back, { marginBottom: 0 }]}>‹ {hw(lang, "back")}</Text></Pressable>
      <Text style={[cs.title, shadow]}>{hw(lang, "hallTitle")}</Text>
    </PageBanner>
    <Text style={cs.muted}>{hw(lang, "hallSub")}</Text>
    <View style={[st.bar, { marginTop: 12 }]}>
      <View style={st.badge}><Text style={st.badgeText}>{r.level}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={st.barTitle}>{hw(lang, "renownLevel", { n: r.level })}{r.level >= MAX_RENOWN ? ` · ${hw(lang, "max")}` : ""}</Text>
        <View style={st.track}><View style={[st.fill, { width: `${r.need ? Math.round((100 * r.into) / r.need) : 100}%` }]} /></View>
        <Text style={cs.small}>{r.need ? `${r.into.toLocaleString()} / ${r.need.toLocaleString()}` : ""}</Text>
      </View>
      <Embers n={account.embers} style={st.embers} size={20} />
    </View>
    <BountyBoard lang={lang} account={account} />
    <EmberCacheOffer lang={lang} renownLevel={r.level} onGranted={(embers) => { account.embers += embers; changed(); }} />
    <View style={cs.modeRow}>
      {(["hall", "heat", "unlocks"] as const).map((t) => <Pressable key={t} onPress={() => setTab(t)} style={[cs.modeBtn, tab === t && cs.modeOn]} accessibilityRole="button">
        <Text style={[cs.modeText, tab === t && { color: colors.ink }]}>{hw(lang, `tab_${t}`)}{t === "heat" && heat ? ` ${heat}` : ""}</Text>
      </Pressable>)}
    </View>
    {tab === "hall" ? <>
      {HALL.map((d, i) => {
        const rank = hallRank(account, d.id), open = r.level >= d.level, full = rank >= d.ranks;
        const price = full ? 0 : hallPrice(d, rank + 1), afford = account.embers >= price;
        return <Animated.View key={d.id} entering={FadeInDown.delay(i * 30)} style={[st.row, !open && { opacity: 0.45 }]}>
          <Image source={UPGRADE_ICON[d.id]} style={st.icon} />
          <View style={{ flex: 1 }}>
            <Text style={st.rowName}>{hw(lang, `hall_${d.id}`)} <Text style={st.rank}>{rank}/{d.ranks}</Text></Text>
            <Text style={cs.small}>{hw(lang, `hallText_${d.stat}`, { n: d.per })}{rank ? ` · ${hw(lang, "now", { n: d.per * rank })}` : ""}</Text>
            {!open ? <Text style={st.lockText}>{hw(lang, "opensAt", { n: d.level })}</Text> : null}
          </View>
          {open && !full ? <Pressable onPress={() => { if (buyHall(account, d.id)) changed(); }} disabled={!afford} accessibilityRole="button" style={[st.buy, !afford && { opacity: 0.4 }]}>
            <Embers n={price} style={st.buyText} />
          </Pressable> : open ? <Text style={st.full}>{hw(lang, "full")}</Text> : <Glyph k="lock" size={20} />}
        </Animated.View>;
      })}
      {hallSpent(account) > 0 ? <Pressable onPress={() => { refundHall(account); changed(); }} style={[cs.ghostBtn, { marginTop: 14 }]} accessibilityRole="button">
        <Text style={cs.ghostText}>{hw(lang, "refund", { n: hallSpent(account) })}</Text>
      </Pressable> : null}
      <Text style={[cs.small, { marginTop: 10 }]}>{hw(lang, "hallNote")}</Text>
    </> : null}
    {tab === "heat" ? r.level < HEAT_LEVEL ? <Text style={[cs.muted, { marginTop: 14 }]}>{hw(lang, "heatLocked", { n: HEAT_LEVEL })}</Text> : <>
      <View style={st.heatHead}>
        <Text style={st.heatNum}>{heat}<Text style={st.heatMax}> / {MAX_HEAT}</Text></Text>
        <Text style={cs.small}>{hw(lang, "heatReward", { a: heat * 10, b: heat * 5 })}</Text>
      </View>
      {PACTS.map((p) => {
        const rank = pactRank(account.heat, p.id);
        return <View key={p.id} style={st.row}>
          <Image source={HEAT_ICON[p.id]} style={st.icon} />
          <View style={{ flex: 1 }}>
            <Text style={st.rowName}>{hw(lang, `pact_${p.id}`)} <Text style={st.rank}>{rank}/{p.ranks}</Text></Text>
            <Text style={cs.small}>{hw(lang, `pactText_${p.id}`)}</Text>
          </View>
          <Pressable onPress={() => { setPact(account, p.id, rank - 1); changed(); }} disabled={!rank} style={[st.step, !rank && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="-"><Text style={st.stepText}>−</Text></Pressable>
          <Pressable onPress={() => { setPact(account, p.id, rank + 1); changed(); }} disabled={rank >= p.ranks} style={[st.step, rank >= p.ranks && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="+"><Text style={st.stepText}>+</Text></Pressable>
        </View>;
      })}
      <Text style={[cs.small, { marginTop: 10 }]}>{hw(lang, "heatNote")}</Text>
    </> : null}
    {tab === "unlocks" ? UNLOCKS.map((u, i) => <UnlockRow key={`${u.kind}-${u.id}-${i}`} lang={lang} unlock={u} open={r.level >= u.level} />) : null}
  </ScrollView>;
}

export function unlockName(lang: Lang, u: Unlock): string {
  if (u.kind === "card") return (weaponDef(u.id) ?? passiveDef(u.id))?.name[lang] ?? u.id;
  if (u.kind === "hall") return hw(lang, `hall_${u.id}`);
  if (u.kind === "heat") return hw(lang, "tab_heat");
  return hw(lang, `title_${u.id}`);
}

export function UnlockRow({ lang, unlock, open }: { lang: Lang; unlock: Unlock; open: boolean }) {
  const icon = unlock.kind === "card" ? ICONS[unlock.id] : undefined;
  return <View style={[st.row, !open && { opacity: 0.5 }]}>
    <View style={st.unlockLevel}><Text style={st.unlockLevelText}>{unlock.level}</Text></View>
    {icon ? <Image source={icon} style={{ width: 32, height: 32 }} /> : null}
    <View style={{ flex: 1 }}>
      <Text style={st.rowName}>{unlockName(lang, unlock)}</Text>
      <Text style={cs.small}>{hw(lang, `kind_${unlock.kind}`)}</Text>
    </View>
    {open ? <Text style={st.full}>✓</Text> : <Glyph k="lock" size={20} />}
  </View>;
}

const shadow = { textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } as const;
const st = StyleSheet.create({
  bounties: { backgroundColor: "#1a1008", borderRadius: 14, borderWidth: 1, borderColor: "#6b4a1e", padding: 10, marginTop: 10, gap: 6 },
  bountyHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bountyTitle: { color: "#ffb46a", fontWeight: "900", fontSize: 12, letterSpacing: 1 },
  bountyCount: { color: "#ffb46a", fontWeight: "900", fontSize: 12, fontVariant: ["tabular-nums"] },
  bountyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  bountyCheck: { color: "#8a7a66", fontWeight: "900", fontSize: 15, width: 16, textAlign: "center" },
  bountyText: { color: "#f3e9ff", fontWeight: "700", fontSize: 14 },
  bountyTextDone: { color: "#8a7a66", textDecorationLine: "line-through" },
  bountyEnd: { flexDirection: "row", alignItems: "center", gap: 8 },
  bountyPay: { color: "#ffb46a", fontWeight: "800", fontSize: 13, fontVariant: ["tabular-nums"] },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#1a1008", borderRadius: 14, borderWidth: 1, borderColor: "#6b4a1e", padding: 10, marginTop: 10 },
  badge: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#2a1b08", borderWidth: 2, borderColor: "#ff9a3c", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#ffcf8a", fontWeight: "900", fontSize: 16 },
  barTitle: { color: "#ffcf8a", fontWeight: "800", fontSize: 13 },
  track: { height: 7, borderRadius: 4, backgroundColor: "#2a2016", marginTop: 5, overflow: "hidden" },
  fill: { height: 7, backgroundColor: "#ff9a3c" },
  embersBox: { alignItems: "flex-end" },
  embers: { color: "#ffb46a", fontWeight: "900", fontSize: 15, fontVariant: ["tabular-nums"] },
  hallLink: { color: colors.gold, fontWeight: "800", fontSize: 12, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#33284a", padding: 10, marginTop: 8 },
  icon: { width: 40, height: 40, borderRadius: 8 },
  rowName: { color: "#f3e9ff", fontWeight: "800", fontSize: 15 },
  rank: { color: "#ffcf8a", fontSize: 12 },
  lockText: { color: "#d9a441", fontSize: 11, marginTop: 2 },
  buy: { backgroundColor: "#3a2208", borderWidth: 1, borderColor: "#ff9a3c", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  buyText: { color: "#ffcf8a", fontWeight: "900" },
  full: { color: "#7fd67f", fontWeight: "900" },
  heatHead: { alignItems: "center", marginTop: 14 },
  heatNum: { color: "#ff6a3c", fontSize: 46, fontWeight: "900" },
  heatMax: { color: colors.muted, fontSize: 18 },
  step: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "#ff6a3c", alignItems: "center", justifyContent: "center" },
  stepText: { color: "#ff9a6a", fontSize: 20, fontWeight: "900" },
  unlockLevel: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: "#ff9a3c", alignItems: "center", justifyContent: "center" },
  unlockLevelText: { color: "#ffcf8a", fontWeight: "900", fontSize: 12 }
});
