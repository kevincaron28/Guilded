// The sign-in gifts on the hub (rules: game/dailyGifts.ts): a sheet that opens by itself the first time the hub shows on a day
// with something to claim, and a row on the hub to open it again. One button claims everything; then the sheet says what came.
import { ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import type { Account } from "../campaign/account";
import { ShinyGain } from "../campaign/bits";
import { TITLE } from "../play/font";
import { useCues } from "../play/sound";
import { colors } from "../ui";
import { SIGN_IN_STREAK, eventGift, giftsOpen, nextMilestone, streakNow, type Given } from "./dailyGifts";
import { Confetti } from "./EventBanner";
import { PAGE_BANNER } from "../campaign/PageBanner";
import { lastDay, type Gift } from "./events";
import { dg } from "./giftWords";
import { CALENDAR_EMBERS, calendarToday } from "./returnCalendar";
import { RewardIcon, rewardFull, rewardLabel } from "./RewardIcon";
import { shortDate } from "./seasonWords";
import { Glyph } from "../play/Glyph";
import { Outlined } from "../play/Outlined";
import { PlateButton } from "./gameKit";
import { fitSize } from "./textFit";
import { PRESS, appear, rise } from "./motion";

const daysText = (lang: Lang, n: number): string => (n === 0 ? dg(lang, "streakNone") : n === 1 ? dg(lang, "streakDay") : dg(lang, "streakDays", { n }));

/** One day of a row of gifts: taken, today's (lit) or still to come. */
function Day({ n, gift, state, hero, caption }: { n: number; gift: Gift; state: "done" | "now" | "later"; hero: number; caption?: string }) {
  return <View style={[st.day, state === "done" && st.dayDone, state === "now" && st.dayNow]}>
    <Text style={[st.dayNum, state === "now" && { color: "#fff3d0" }, state === "done" && { marginRight: 12 }]}>{n}</Text>
    <RewardIcon r={gift} hero={hero} size={30} />
    <Text style={st.dayText} numberOfLines={1}>{caption ?? ""}</Text>
    {state === "done" ? <View style={st.tick}><Text style={st.tickText}>✓</Text></View> : null}
  </View>;
}

export function DailySheet({ lang, account, portrait, today, given, onClaim, onClose }: {
  lang: Lang; account: Account; portrait: number; today: string;
  /** What the claim gave (null: nothing claimed yet on this sheet). */
  given: Given | null;
  onClaim: () => void; onClose: () => void;
}) {
  const cue = useCues(["coins", "chest"]), room = Math.min(useWindowDimensions().width - 28, 440) - 54;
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
      <Animated.View entering={appear()} style={st.card}>
        <ImageBackground source={PAGE_BANNER.gifts} style={st.head} resizeMode="cover">
          <View style={st.headShade} />
          {given ? <Confetti height={150} /> : null}
          <View style={{ alignItems: "center" }}><Outlined size={fitSize((given ? dg(lang, "got") : dg(lang, "title")).toUpperCase(), 38, room - 4)} color="#ffd23c" edge="#6a2a00">{(given ? dg(lang, "got") : dg(lang, "title")).toUpperCase()}</Outlined></View>
          <Text style={st.sub}>{given ? (given.rested ? dg(lang, "rested") : dg(lang, "more")) : dg(lang, "sub")}</Text>
        </ImageBackground>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={st.body}>
          {given ? <>
            {gifts.map((x, i) => <Animated.View key={x.key} entering={rise(120 + i * 160)} style={st.got}>
              <RewardIcon r={x.gift} hero={portrait} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={st.gotName}>{rewardLabel(lang, x.gift)}</Text>
                <Text style={st.small}>{x.note}</Text>
              </View>
            </Animated.View>)}
            <ShinyGain lang={lang} n={given.shinies} />
            {gifts.some((x) => x.gift.k !== "embers") ? <Text style={st.small}>{dg(lang, "wear")}</Text> : null}
          </> : <>
            {event ? <View style={[st.block, { borderColor: event.def.color }]}>
              <View style={st.rowHead}>
                <Text style={[st.label, { color: event.def.color, fontSize: fitSize(dg(lang, "launch", { event: event.def.name[lang] }), 18, room - 60) }]} numberOfLines={1}>{dg(lang, "launch", { event: event.def.name[lang] }).toUpperCase()}</Text>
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
              <Text style={[st.label, { fontSize: fitSize(dg(lang, "streak"), 18, room - 90) }]} numberOfLines={1}>{dg(lang, "streak").toUpperCase()}</Text>
              <Text style={st.flame}><Glyph k="streak" size={16} /> {daysText(lang, streak)}</Text>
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
          <PlateButton key={given ? "go" : "claim"} label={dg(lang, open && !given ? "claimShort" : "go").toUpperCase()} says={dg(lang, open && !given ? "claim" : "go")} small base={fitSize(dg(lang, open && !given ? "claimShort" : "go"), 36, room - 40)} onPress={open && !given ? () => { cue("coins", 0); cue("chest", 250); onClaim(); } : onClose} />
        </View>
      </Animated.View>
    </View>
  </Modal>;
}

/** The hub's row: lit while something waits, else the streak and what comes next. */
export function DailyRow({ lang, account, today, onOpen }: { lang: Lang; account: Account | null; today: string; onOpen: () => void }) {
  if (!account) return null;
  const open = giftsOpen(account, today), streak = streakNow(account.signIn, today), next = nextMilestone(streak);
  return <Pressable onPress={onOpen} accessibilityRole="button" style={({ pressed }) => [st.row, open && st.rowOpen, pressed && { transform: [{ scale: PRESS }] }]}>
    <Glyph k="gift" size={36} />
    <View style={{ flex: 1 }}>
      <Text style={st.rowTitle} numberOfLines={1}>{open ? dg(lang, "waiting") : dg(lang, "title")}</Text>
      <Text style={st.small} numberOfLines={1}><Glyph k="streak" size={13} /> {daysText(lang, streak)}{!open && next ? ` · ${dg(lang, "streakNext", { n: next.days, gift: rewardFull(lang, next.gift) })}` : ""}</Text>
    </View>
    {open ? <View style={st.dot} /> : null}
    <Text style={st.chev}>›</Text>
  </Pressable>;
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.76)", justifyContent: "center", alignItems: "center", padding: 14 },
  card: { width: "100%", maxWidth: 440, maxHeight: "96%", backgroundColor: "#1a0d26", borderRadius: 22, borderWidth: 3, borderColor: "#ffb52e", overflow: "hidden" },
  head: { height: 150, justifyContent: "flex-end", paddingHorizontal: 14, paddingBottom: 8 },
  headShade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(12,7,18,0.22)" },
  sub: { color: "#fff3d0", fontSize: 15, fontWeight: "800", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6, ...TITLE },
  body: { padding: 12, gap: 10 },
  block: { borderRadius: 16, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(0,0,0,0.35)", padding: 10, gap: 8 },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  label: { color: "#ffd98a", fontSize: 18, fontWeight: "800", flexShrink: 1, ...TITLE },
  count: { flexShrink: 0, color: "#fff3d0", fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"], ...TITLE },
  days: { flexDirection: "row", gap: 4 },
  day: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 6, borderRadius: 11, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "#24163a" },
  dayDone: { borderColor: "#5f9a5f", backgroundColor: "#16281a" },
  dayNow: { borderColor: "#fff3d0", backgroundColor: "#c8641a", transform: [{ scale: 1.08 }], shadowColor: "#ffc94a", shadowOpacity: 0.9, shadowRadius: 8, elevation: 6 },
  dayNum: { color: "#cbbfe0", fontSize: 12, fontWeight: "800", ...TITLE },
  dayText: { color: "#ffe2a8", fontSize: 14, lineHeight: 17, fontWeight: "800", ...TITLE },
  tick: { position: "absolute", top: -7, right: -5, width: 20, height: 20, borderRadius: 10, backgroundColor: "#3fa04a", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  tickText: { color: "#fff", fontSize: 11, lineHeight: 14, fontWeight: "900" },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  flame: { flexShrink: 0, color: "#ffcf8a", fontWeight: "900", fontSize: 17, ...TITLE },
  next: { flexDirection: "row", alignItems: "center", gap: 12 },
  track: { height: 14, borderRadius: 7, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(255,226,140,0.45)", overflow: "hidden" },
  fill: { height: 14, backgroundColor: "#ff9a4a" },
  got: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 16, borderWidth: 2, borderColor: "#ffb52e", backgroundColor: "#4a2410" },
  gotName: { color: "#fff3d0", fontWeight: "800", fontSize: 20, ...TITLE },
  foot: { paddingHorizontal: 14, paddingBottom: 8, paddingTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: "#6b5326", backgroundColor: "rgba(20,10,30,0.85)" },
  rowOpen: { borderColor: colors.gold, backgroundColor: "#33260f" },
  rowTitle: { color: "#fff3d0", fontSize: 18, fontWeight: "800", ...TITLE },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#3fbf5f" },
  chev: { color: colors.gold, fontSize: 28 }
});
