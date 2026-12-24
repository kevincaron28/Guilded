// Trash Pull 1.3: the season page, from the hub. The season's dates, the tier reached and the points toward the next, the 30
// tiers to claim, the player's style (title, nameplate frame, hero look) and how points are earned.
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE_FONT } from "../play/font";
import { PageBanner } from "../campaign/PageBanner";
import { ZONE_BANNER } from "../campaign/art";
import { UPGRADE_ICON } from "../campaign/uiArt";
import { hw } from "../campaign/hallWords";
import { readAccount, renownLevel, writeAccount, type Account } from "../campaign/account";
import { dayKey } from "../campaign/bounties";
import { readCampaign } from "../campaign/save";
import { DAILY_CAP, GRACE_DAYS, TIERS, addDays, claimAll, claimTier, claimable, currentSeason, daysBetween, seasonState, tierProgress, tierState, type Reward } from "./season";
import { FRAMES, LOOKS, chooseCosmetic, rgb, frameChoices, frameDef, lookChoices, lookDef, shownFrame, shownLook, shownTitle, titleChoices, titleName } from "./cosmetics";
import { Nameplate } from "./Nameplate";
import { lockAccount, seasonPreview } from "./seasonRun";
import { shortDate, sw } from "./seasonWords";

export function rewardLabel(lang: Lang, r: Reward): string {
  if (r.k === "embers") return sw(lang, "rewardEmbers", { n: r.n });
  if (r.k === "title") return sw(lang, "rewardTitle", { name: titleName(lang, r.id) ?? r.id });
  if (r.k === "frame") return frameDef(r.id)?.name[lang] ?? r.id;
  return lookDef(r.id)?.name[lang] ?? r.id;
}

/** A small picture of a reward: an ember, a framed plate, a coloured hero, a scroll for a title. */
function RewardIcon({ r, hero }: { r: Reward; hero: number }) {
  if (r.k === "embers") return <Image source={UPGRADE_ICON.heat} style={st.icon} />;
  if (r.k === "frame") return <Nameplate frame={frameDef(r.id)} radius={8} style={st.iconPlate}><View /></Nameplate>;
  if (r.k === "look") {
    const look = lookDef(r.id);
    return <View style={st.icon}>
      <Image source={hero} style={st.icon} />
      {look ? <Image source={hero} style={[st.icon, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength }]} /> : null}
    </View>;
  }
  return <Text style={st.scroll}>📜</Text>;
}

export function SeasonPage({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [hero, setHero] = useState<HeroId>("warrior");
  useBack(true, onExit);
  useEffect(() => {
    let live = true;
    void readAccount().then((a) => { if (live) setAccount(a); });
    void readCampaign().then((s) => { if (live && s.heroes[s.hero]) setHero(s.hero); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!account) return <View style={st.center}><ActivityIndicator color={colors.gold} /></View>;

  const today = dayKey(new Date()), preview = seasonPreview();
  const cur = currentSeason(today, preview);
  const portrait = PORTRAITS[hero] ?? PORTRAITS["warrior"]!;
  // every change goes through the account lock, read fresh, so a crypt result saved at the same moment is never lost
  const change = (fn: (a: Account) => void) => {
    void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); });
  };

  const head = <PageBanner source={ZONE_BANNER[cur?.def.zone ?? "frosthollow"] ?? ZONE_BANNER.frosthollow!}>
    <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={st.back}>‹ {sw(lang, "back")}</Text></Pressable>
    <Text style={st.title}>{cur?.def.name[lang] ?? sw(lang, "seasonTile")}</Text>
  </PageBanner>;
  if (!cur) return <ScrollView contentContainerStyle={st.page}>{head}<Text style={st.muted}>{sw(lang, "eventOver")}</Text></ScrollView>;

  const { def, phase } = cur;
  const s = seasonState(account, def);
  const prog = tierProgress(s.points);
  const open = claimable(account, def, today, preview);
  const todayPts = s.day === today ? s.today : 0;
  const phaseLine = preview ? sw(lang, "seasonPreview")
    : phase === "soon" ? sw(lang, "seasonSoon", { date: shortDate(lang, def.start), days: daysBetween(today, def.start) })
      : phase === "live" ? sw(lang, "seasonLive", { date: shortDate(lang, def.end), days: daysBetween(today, def.end) + 1 })
        : sw(lang, "seasonGrace", { date: shortDate(lang, addDays(def.end, GRACE_DAYS)) });

  return <ScrollView contentContainerStyle={st.page}>
    {head}
    <Text style={st.muted}>{sw(lang, "seasonAbout")}</Text>
    <Text style={[st.phase, phase === "grace" && { color: "#ffb36a" }]}>{phaseLine}</Text>

    <View style={st.progress}>
      <View style={st.tierGem}><Text style={st.tierGemText}>{prog.tier}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={st.progressTitle}>{prog.tier >= TIERS ? sw(lang, "trackDone") : sw(lang, "tierLine", { n: prog.tier })}</Text>
        <View style={st.track}><View style={[st.fill, { width: `${prog.tier >= TIERS ? 100 : prog.into}%` }]} /></View>
        <Text style={st.small}>{sw(lang, "pointsLine", { into: prog.into, today: todayPts, cap: DAILY_CAP })}</Text>
      </View>
    </View>
    {open.length ? <Pressable onPress={() => change((a) => { claimAll(a, def, today, preview); })} style={st.cta} accessibilityRole="button">
      <Text style={st.ctaText}>{sw(lang, "claimAll", { n: open.length })}</Text>
    </Pressable> : null}

    <View style={{ gap: 6, marginTop: 12 }}>
      {def.tiers.map((r, i) => {
        const tier = i + 1, state = tierState(s, tier), canNow = open.includes(tier);
        return <Animated.View key={tier} entering={FadeInDown.delay(Math.min(i, 12) * 30)} style={[st.tierRow, state === "claimed" && { opacity: 0.55 }, canNow && st.tierOpen]}>
          <Text style={[st.tierNum, state !== "locked" && { color: colors.gold }]}>{tier}</Text>
          <RewardIcon r={r} hero={portrait} />
          <View style={{ flex: 1 }}>
            <Text style={st.rewardName} numberOfLines={1}>{rewardLabel(lang, r)}</Text>
            {r.k !== "embers" ? <Text style={st.small}>{sw(lang, r.k === "frame" ? "kindFrame" : r.k === "look" ? "kindLook" : "kindTitle")}</Text> : null}
          </View>
          {state === "claimed" ? <Text style={st.claimed}>✓ {sw(lang, "claimed")}</Text>
            : canNow ? <Pressable onPress={() => change((a) => { claimTier(a, def, tier, today, preview); })} style={st.claimBtn} accessibilityRole="button"><Text style={st.claimText}>{sw(lang, "claim")}</Text></Pressable>
              : <Text style={st.lock}>🔒</Text>}
        </Animated.View>;
      })}
    </View>

    <Style lang={lang} account={account} portrait={portrait} heroColor={HEROES.find((h) => h.id === hero)?.color ?? colors.gold} change={change} />

    <Text style={st.section}>{sw(lang, "howTitle").toUpperCase()}</Text>
    {(["howStage", "howCrypt", "howWeekly", "howEndless", "howCoop", "howEvent"] as const).map((k) => <Text key={k} style={st.how}>• {sw(lang, k)}</Text>)}
    <Text style={[st.small, { marginTop: 6 }]}>{sw(lang, "howCap", { cap: DAILY_CAP })}</Text>
  </ScrollView>;
}

/** The player's title, frame and hero look, picked among those owned; a preview of the hub's plate on top. */
function Style({ lang, account, portrait, heroColor, change }: { lang: Lang; account: Account; portrait: number; heroColor: string; change: (fn: (a: Account) => void) => void }) {
  const title = shownTitle(account), frame = shownFrame(account), look = shownLook(account);
  const titles = titleChoices(account), frames = frameChoices(account), looks = lookChoices(account);
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
    <Text style={[st.chipText, on && { color: colors.ink }]} numberOfLines={1}>{label}</Text>
  </Pressable>;
  return <>
    <Text style={st.section}>{sw(lang, "styleTitle").toUpperCase()}</Text>
    <Animated.View entering={ZoomIn.springify().damping(14)}>
      <Nameplate frame={frame} style={st.preview}>
        <View style={st.previewRow}>
          <View>
            <Image source={portrait} style={st.previewImg} />
            {look ? <Image source={portrait} style={[st.previewImg, StyleSheet.absoluteFill, { tintColor: rgb(look.tint), opacity: look.strength }]} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.rewardName, { color: heroColor }]}>{hw(lang, "renownLevel", { n: renownLevel(account.renown).level })}</Text>
            <Text style={st.previewTitle}>{titleName(lang, title) ?? sw(lang, "styleNone")}</Text>
          </View>
        </View>
      </Nameplate>
    </Animated.View>
    <Text style={st.small}>{sw(lang, "kindTitle")}</Text>
    <View style={st.chips}>
      {chip(!account.cosmetics?.title, sw(lang, "styleNone"), () => change((a) => { chooseCosmetic(a, "title", null); }), "none")}
      {titles.map((id) => chip(account.cosmetics?.title === id, titleName(lang, id) ?? id, () => change((a) => { chooseCosmetic(a, "title", id); }), id))}
    </View>
    {frames.length ? <>
      <Text style={st.small}>{sw(lang, "kindFrame")}</Text>
      <View style={st.chips}>
        {chip(!frame, sw(lang, "styleFrameNone"), () => change((a) => { chooseCosmetic(a, "frame", null); }), "none")}
        {FRAMES.filter((f) => frames.includes(f.id)).map((f) => chip(frame?.id === f.id, f.name[lang], () => change((a) => { chooseCosmetic(a, "frame", f.id); }), f.id))}
      </View>
    </> : null}
    {looks.length ? <>
      <Text style={st.small}>{sw(lang, "kindLook")}</Text>
      <View style={st.chips}>
        {chip(!look, sw(lang, "styleLookNone"), () => change((a) => { chooseCosmetic(a, "look", null); }), "none")}
        {LOOKS.filter((l) => looks.includes(l.id)).map((l) => chip(look?.id === l.id, l.name[lang], () => change((a) => { chooseCosmetic(a, "look", l.id); }), l.id))}
      </View>
      <Text style={st.small}>{sw(lang, "lookSoon")}</Text>
    </> : null}
    <Text style={[st.small, { marginTop: 6 }]}>{sw(lang, "styleNote")}</Text>
  </>;
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, paddingBottom: 48, gap: 6 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12, marginTop: 4 },
  phase: { color: "#9fd8ff", fontWeight: "800", marginTop: 4 },
  progress: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, marginTop: 8, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.4)", borderWidth: 1, borderColor: "#3b5a70" },
  tierGem: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#1d3a52", borderWidth: 2, borderColor: "#8fd0ee", alignItems: "center", justifyContent: "center" },
  tierGemText: { color: "#fff", fontWeight: "900", fontSize: 18 },
  progressTitle: { color: "#fff6e0", fontWeight: "800", fontSize: 16 },
  track: { height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 6, overflow: "hidden" },
  fill: { height: 7, backgroundColor: "#8fd0ee" },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 10 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  tierRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  tierOpen: { borderColor: colors.gold, backgroundColor: "rgba(213,173,87,0.12)" },
  tierNum: { color: colors.muted, width: 24, fontWeight: "900", textAlign: "center", fontVariant: ["tabular-nums"] },
  icon: { width: 32, height: 32 },
  iconPlate: { width: 32, height: 24, marginHorizontal: 0 },
  scroll: { width: 32, fontSize: 22, textAlign: "center" },
  rewardName: { color: colors.text, fontWeight: "700" },
  claimed: { color: "#7fd67f", fontWeight: "700", fontSize: 12 },
  claimBtn: { backgroundColor: colors.gold, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  claimText: { color: colors.ink, fontWeight: "900" },
  lock: { fontSize: 14, opacity: 0.6 },
  section: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: 20, marginBottom: 6 },
  how: { color: colors.text, fontSize: 13 },
  preview: { backgroundColor: "rgba(0,0,0,0.45)", padding: 10, marginVertical: 8 },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  previewImg: { width: 48, height: 48 },
  previewTitle: { color: "#f3e6c4", fontWeight: "800", fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  chip: { borderWidth: 1, borderColor: "#5a4a2a", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "rgba(0,0,0,0.35)" },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.text, fontWeight: "700", fontSize: 12 }
});
