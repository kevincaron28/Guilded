// The sign-in gifts on the hub (rules: game/dailyGifts.ts): a sheet that opens by itself the first time the hub shows on a day
// with something to claim, and a row on the hub to open it again. One button claims everything; then the sheet says what came.
import { useState } from "react";
import { ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import type { Account } from "../campaign/account";
import { TITLE_FONT } from "../play/font";
import { useCues } from "../play/sound";
import { colors } from "../ui";
import { SIGN_IN_STREAK, eventGift, giftsOpen, nextMilestone, streakNow, type Given } from "./dailyGifts";
import { Confetti } from "./EventBanner";
import { EVENT_ART } from "./eventArt";
import { lastDay, type Gift } from "./events";
import { dg } from "./giftWords";
import { CALENDAR_EMBERS, calendarToday } from "./returnCalendar";
import { RewardIcon, rewardFull, rewardLabel } from "./RewardIcon";
import { shortDate } from "./seasonWords";

const daysText = (lang: Lang, n: number): string => (n === 0 ? dg(lang, "streakNone") : n === 1 ? dg(lang, "streakDay") : dg(lang, "streakDays", { n }));

/** One day of a row of gifts: taken, today's (lit) or still to come. */
function Day({ n, gift, state, hero, caption }: { n: number; gift: Gift; state: "done" | "now" | "later"; hero: number; caption?: string }) {
  return <View style={[st.day, state === "done" && st.dayDone, state === "now" && st.dayNow]}>
    <Text style={[st.dayNum, state === "now" && { color: colors.gold }]}>{n}</Text>
    <RewardIcon r={gift} hero={hero} size={26} />
    <Text style={st.dayText} numberOfLines={1}>{state === "done" ? "✓" : caption ?? ""}</Text>
  </View>;
}

export function DailySheet({ lang, account, portrait, today, given, onClaim, onClose }: {
  lang: Lang; account: Account; portrait: number; today: string;
  /** What the claim gave (null: nothing claimed yet on this sheet). */
  given: Given | null;
  onClaim: () => void; onClose: () => void;
}) {
  const cue = useCues(["coins", "chest"]);
  const open = giftsOpen(account, today);
  const event = eventGift(account, today);
  const cal = calendarToday(account.calendar, today);
  const streak = streakNow(account.signIn, today);
  const next = nextMilestone(streak);
  const from = [...SIGN_IN_STREAK].reverse().find((m) => m.days <= streak)?.days ?? 0;
  const gifts: { key: string; gift: Gift; note?: string }[] = given ? [
    ...(given.event ? [{ key: "event", gift: given.event.gift, note: given.event.def.name[lang] }] : []),
    ...(given.calendar ? [{ key: "calendar", gift: { k: "embers", n: given.calendar } as Gift, note: dg(lang, "week") }] : []),
    ...given.milestones.map((m) => ({ key: `s${m.days}`, gift: m.gift, note: `${dg(lang, "streak")} · ${daysText(lang, m.days)}` }))
  ] : [];
  return <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={st.scrim}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={dg(lang, "go")} />
      <Animated.View entering={ZoomIn.springify().damping(16)} style={st.card}>
        <ImageBackground source={EVENT_ART.victory} style={st.head} resizeMode="cover">
          <View style={st.headShade} />
          {given ? <Confetti height={92} /> : null}
          <Text style={st.title}>{given ? dg(lang, "got") : dg(lang, "title")}</Text>
          <Text style={st.sub}>{given ? (given.rested ? dg(lang, "rested") : dg(lang, "more")) : dg(lang, "sub")}</Text>
        </ImageBackground>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={st.body}>
          {given ? <>
            {gifts.map((x, i) => <Animated.View key={x.key} entering={FadeInDown.delay(120 + i * 160).springify().damping(14)} style={st.got}>
              <RewardIcon r={x.gift} hero={portrait} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={st.gotName}>{rewardLabel(lang, x.gift)}</Text>
                <Text style={st.small}>{x.note}</Text>
              </View>
            </Animated.View>)}
            {gifts.some((x) => x.gift.k !== "embers") ? <Text style={st.small}>{dg(lang, "wear")}</Text> : null}
          </> : <>
            {event ? <View style={[st.block, { borderColor: event.def.color }]}>
              <View style={st.rowHead}>
                <Text style={[st.label, { color: event.def.color }]} numberOfLines={1}>{dg(lang, "launch", { event: event.def.name[lang] }).toUpperCase()}</Text>
                <Text style={st.count}>{dg(lang, "launchCount", { n: event.index, total: event.def.gifts!.length })}</Text>
              </View>
              <View style={st.days}>
                {event.def.gifts!.map((g, i) => <Day key={i} n={i + 1} gift={g} hero={portrait} state={i < event.index ? "done" : i === event.index && event.open ? "now" : "later"} caption={g.k === "embers" ? `${g.n}` : ""} />)}
              </View>
              <Text style={st.small}>{event.index >= event.def.gifts!.length ? dg(lang, "launchDone") : `${event.open ? `${rewardFull(lang, event.def.gifts![event.index]!).replace(/^./, (x) => x.toUpperCase())}. ` : ""}${dg(lang, "launchEnds", { date: shortDate(lang, lastDay(event.def)) })}`}</Text>
            </View> : null}
          </>}

          <View style={st.block}>
            <Text style={st.label}>{dg(lang, "week").toUpperCase()}</Text>
            <View style={st.days}>
              {CALENDAR_EMBERS.map((n, i) => <Day key={i} n={i + 1} gift={{ k: "embers", n }} hero={portrait} caption={`${n}`} state={i + 1 < cal.day || (i + 1 === cal.day && !cal.open) ? "done" : i + 1 === cal.day ? "now" : "later"} />)}
            </View>
          </View>

          <View style={st.block}>
            <View style={st.rowHead}>
              <Text style={st.label}>{dg(lang, "streak").toUpperCase()}</Text>
              <Text style={st.flame}>🔥 {daysText(lang, streak)}</Text>
            </View>
            {next ? <View style={st.next}>
              <View style={{ flex: 1 }}>
                <View style={st.track}><Animated.View entering={FadeIn} style={[st.fill, { width: `${Math.round((100 * (streak - from)) / (next.days - from))}%` }]} /></View>
                <Text style={[st.small, { color: "#f3e6c4", marginTop: 6 }]}>{dg(lang, "streakNext", { n: next.days, gift: rewardFull(lang, next.gift) })}</Text>
              </View>
              <RewardIcon r={next.gift} hero={portrait} size={36} />
            </View> : <Text style={st.small}>{dg(lang, "streakAll")}</Text>}
            <Text style={st.small}>{dg(lang, "streakRest")}</Text>
          </View>
        </ScrollView>
        <View style={st.foot}>
          <Pressable onPress={open && !given ? () => { cue("coins", 0); cue("chest", 250); onClaim(); } : onClose} accessibilityRole="button" style={({ pressed }) => [st.cta, pressed && { transform: [{ scale: 0.98 }] }]}>
            <Text style={st.ctaText}>{dg(lang, open && !given ? "claim" : "go")}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  </Modal>;
}

/** The hub's row: lit while something waits, else the streak and what comes next. */
export function DailyRow({ lang, account, portrait, today, onOpen }: { lang: Lang; account: Account | null; portrait: number; today: string; onOpen: () => void }) {
  if (!account) return null;
  const open = giftsOpen(account, today), streak = streakNow(account.signIn, today), next = nextMilestone(streak);
  return <Pressable onPress={onOpen} accessibilityRole="button" style={({ pressed }) => [st.row, open && st.rowOpen, pressed && { transform: [{ scale: 0.98 }] }]}>
    <Text style={st.rowIcon}>🎁</Text>
    <View style={{ flex: 1 }}>
      <Text style={st.rowTitle} numberOfLines={1}>{open ? dg(lang, "waiting") : dg(lang, "title")}</Text>
      <Text style={st.small} numberOfLines={1}>{open ? `🔥 ${daysText(lang, streak)}` : `🔥 ${daysText(lang, streak)}${next ? ` · ${dg(lang, "streakNext", { n: next.days, gift: rewardFull(lang, next.gift) })}` : ""}`}</Text>
    </View>
    {open ? <View style={st.dot} /> : null}
    <Text style={st.chev}>›</Text>
  </Pressable>;
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "center", alignItems: "center", padding: 16 },
  card: { width: "100%", maxWidth: 440, maxHeight: "94%", backgroundColor: "#150e1d", borderRadius: 20, borderWidth: 2, borderColor: colors.gold, overflow: "hidden" },
  head: { height: 92, justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 10 },
  headShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(12,7,18,0.5)" },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  sub: { color: "#f3e6c4", fontSize: 13, fontWeight: "600", textShadowColor: "#000", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  body: { padding: 12, gap: 10 },
  block: { borderRadius: 14, borderWidth: 1, borderColor: "#3a2c4c", backgroundColor: "rgba(0,0,0,0.35)", padding: 10, gap: 8 },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  label: { color: colors.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2, flexShrink: 1 },
  count: { color: "#f3e6c4", fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  days: { flexDirection: "row", gap: 4 },
  day: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 5, borderRadius: 9, borderWidth: 1, borderColor: "#3a2c4c", backgroundColor: "#1c1428" },
  dayDone: { opacity: 0.5 },
  dayNow: { borderColor: colors.gold, borderWidth: 2, backgroundColor: "#33260f" },
  dayNum: { color: "#b9adc9", fontSize: 11, fontWeight: "800" },
  dayText: { color: "#ffcf8a", fontSize: 12, fontWeight: "800" },
  small: { color: "#bdb3a4", fontSize: 12, lineHeight: 17 },
  flame: { color: "#ffcf8a", fontWeight: "900", fontSize: 14 },
  next: { flexDirection: "row", alignItems: "center", gap: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: "#ff9a4a" },
  got: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, borderWidth: 1.5, borderColor: colors.gold, backgroundColor: "#2a1f08" },
  gotName: { color: "#fff6e0", fontWeight: "800", fontSize: 17 },
  foot: { padding: 12, paddingTop: 2 },
  cta: { backgroundColor: colors.gold, borderRadius: 14, minHeight: 50, alignItems: "center", justifyContent: "center", borderBottomWidth: 4, borderBottomColor: "#7a5414" },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 17, fontFamily: TITLE_FONT },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: "#6b5326", backgroundColor: "rgba(20,10,30,0.85)" },
  rowOpen: { borderColor: colors.gold, backgroundColor: "#33260f" },
  rowIcon: { fontSize: 28 },
  rowTitle: { color: "#fff6e0", fontSize: 16, fontWeight: "800" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#3fbf5f" },
  chev: { color: colors.gold, fontSize: 28 }
});
