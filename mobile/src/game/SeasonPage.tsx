// Trash Pull 1.3: the season page, from the hub. The season's dates, the tier reached and the points toward the next, the 30
// tiers to claim, the player's style (title, nameplate frame, hero look) and how points are earned.
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type HeroId } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { seasonScene } from "./eventScenes";
import { Bar, GamePage, GoldButton, NIGHT, Panel, SectionTitle, say } from "./gameKit";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import { readCampaign } from "../campaign/save";
import { DAILY_CAP, GRACE_DAYS, TIERS, addDays, claimAll, claimTier, claimable, currentSeason, daysBetween, seasonState, tierProgress, tierState } from "./season";
import { titleName } from "./cosmetics";
import { StylePicker } from "./StylePicker";
import { RewardIcon, rewardLabel } from "./RewardIcon";
import { lockAccount, seasonPreview } from "./seasonRun";
import { gameDay } from "./unlocks";
import { shortDate, sw } from "./seasonWords";
import { Glyph } from "../play/Glyph";

/** Each season in its own light. */
const SEASON_COLOR: Record<string, string> = { frosthollow: "#8fd0ee", cinderdeep: "#ff9a5a" };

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

  const today = gameDay(), preview = seasonPreview();
  const cur = currentSeason(today, preview);
  const portrait = PORTRAITS[hero] ?? PORTRAITS["warrior"]!;
  // every change goes through the account lock, read fresh, so a crypt result saved at the same moment is never lost
  const change = (fn: (a: Account) => void) => {
    void lockAccount(async () => { const a = await readAccount(); fn(a); await writeAccount(a); setAccount(a); });
  };

  const page = (children: ReactNode, right?: ReactNode) => <GamePage scene={seasonScene(cur?.def.zone)} title={cur?.def.name[lang] ?? sw(lang, "seasonTile")} back={sw(lang, "back")} onBack={onExit} hold={0.34} {...(right ? { right } : {})}>{children}</GamePage>;
  if (!cur) return page(<Text style={[say.over, say.glass]}>{sw(lang, "eventOver")}</Text>);

  const { def, phase } = cur;
  const s = seasonState(account, def);
  const prog = tierProgress(s.points);
  const open = claimable(account, def, today, preview);
  const todayPts = s.day === today ? s.today : 0;
  const phaseLine = preview ? sw(lang, "seasonPreview")
    : phase === "soon" ? sw(lang, "seasonSoon", { date: shortDate(lang, def.start), days: daysBetween(today, def.start) })
      : phase === "live" ? sw(lang, "seasonLive", { date: shortDate(lang, def.end), days: daysBetween(today, def.end) + 1 })
        : sw(lang, "seasonGrace", { date: shortDate(lang, addDays(def.end, GRACE_DAYS)) });

  const color = SEASON_COLOR[def.zone] ?? "#8fd0ee", done = prog.tier >= TIERS;
  return page(<>
    <Panel color={color} style={{ gap: 10 }}>
      <View style={st.progress}>
        <View style={[st.gem, { borderColor: color }]}><Outlined size={26} color="#fff">{String(prog.tier)}</Outlined></View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={say.name}>{done ? sw(lang, "trackDone") : sw(lang, "tierLine", { n: prog.tier })}</Text>
          <Bar part={done ? 1 : prog.into / 100} color={color} text={done ? `${TIERS} / ${TIERS}` : `${prog.into} / 100`} />
          <Text style={say.small}>{sw(lang, "pointsLine", { into: prog.into, today: todayPts, cap: DAILY_CAP })}</Text>
        </View>
      </View>
      <Text style={[st.phase, { color }, phase === "grace" && { color: "#ffb36a" }]}>{phaseLine}</Text>
      {open.length ? <GoldButton label={sw(lang, "claimAll", { n: open.length })} onPress={() => change((a) => { claimAll(a, def, today, preview); })} /> : null}
    </Panel>
    <Text style={[say.small, { textAlign: "center" }]}>{sw(lang, "seasonAbout")}</Text>

    {def.tiers.map((r, i) => {
      const tier = i + 1, state = tierState(s, tier), canNow = open.includes(tier), kind = r.k === "embers" ? null : sw(lang, r.k === "frame" ? "kindFrame" : r.k === "look" ? "kindLook" : "kindTitle");
      return <Animated.View key={tier} entering={FadeInDown.delay(Math.min(i, 12) * 30)}><Panel lit={canNow} {...(r.k === "embers" ? {} : { color })} style={[st.tier, state === "claimed" && { opacity: 0.55 }]}>
        <View style={[st.num, state !== "locked" && { backgroundColor: "#ffa62a", borderColor: "#ffe08a" }]}><Text style={[st.numText, state !== "locked" && { color: "#4a1802" }]}>{tier}</Text></View>
        <RewardIcon r={r} hero={portrait} />
        <View style={{ flex: 1 }}>
          <Text style={say.name} numberOfLines={1} adjustsFontSizeToFit>{r.k === "title" ? titleName(lang, r.id) ?? r.id : rewardLabel(lang, r)}</Text>
          {kind ? <Text style={say.small}>{kind}</Text> : null}
        </View>
        {state === "claimed" ? <Text style={st.claimed}>✓ {sw(lang, "claimed")}</Text>
          : canNow ? <GoldButton label={sw(lang, "claim")} onPress={() => change((a) => { claimTier(a, def, tier, today, preview); })} />
            : <Glyph k="lock" size={22} />}
      </Panel></Animated.View>;
    })}

    <StylePicker lang={lang} account={account} hero={hero} portrait={portrait} heroColor={HEROES.find((h) => h.id === hero)?.color ?? colors.gold} change={change} shop heading={<SectionTitle>{sw(lang, "styleTitle")}</SectionTitle>} />

    <SectionTitle>{sw(lang, "howTitle")}</SectionTitle>
    <Panel style={{ gap: 5 }}>
      {(["howStage", "howCrypt", "howWeekly", "howEndless", "howCoop", "howEvent"] as const).map((k) => <Text key={k} style={say.body}>• {sw(lang, k)}</Text>)}
      <Text style={[say.small, { marginTop: 4 }]}>{sw(lang, "howCap", { cap: DAILY_CAP })}</Text>
    </Panel>
  </>);
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: NIGHT },
  progress: { flexDirection: "row", alignItems: "center", gap: 12 },
  gem: { width: 62, height: 62, borderRadius: 31, backgroundColor: "#12263a", borderWidth: 4, alignItems: "center", justifyContent: "center" },
  phase: { ...TITLE, fontSize: 15, textAlign: "center" },
  tier: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  num: { minWidth: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
  numText: { ...TITLE, color: "#cbbfd8", fontSize: 15, fontWeight: "900" },
  claimed: { ...TITLE, color: "#7fd67f", fontSize: 14 }
});
