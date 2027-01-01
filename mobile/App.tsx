import * as Haptics from "expo-haptics";
import { offlineLine, unansweredCount } from "./src/headerView";
import { loadPrefs, usePrefs } from "./src/prefs";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Platform, Pressable, StyleSheet, Text, ToastAndroid, View, type ImageSourcePropType } from "react-native";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { checkForNewApk, type ApkRelease } from "./src/apkUpdate";
import { DEFAULT_WEB_ORIGIN } from "./src/links";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { backTarget, mobileRoute, notificationRoute, routeTarget, type GuildPart, type MobileRoute } from "./src/routes";
import { doubleBackToExit, setBackFallback, useBack } from "./src/useBack";
import { countSession } from "./src/review";
import { ErrorBoundary } from "./src/ErrorBoundary";
import { AdBanner, useSupporter } from "./src/ads/AdBanner";
import { adsConfigOn } from "./src/ads/policy";
import { playStore } from "./src/ads/billing";
import { startRemoveAds, useRemoveAds } from "./src/ads/removeAds";
import { setReportScreen } from "./src/crashReport";
import { Intro } from "./src/Intro";
import { markIntroSeen, onIntroRequest, readIntroSeen } from "./src/introSeen";
import { noAdsMemory, readApkCache, writeApkCache } from "./src/storage";
import { prepareLaunchUpdate } from "./src/updates";
import { GuildTab } from "./src/guild/GuildTab";
import { showQuickNote } from "./src/notify";
import { otherServerWord, quickChoice, quickNote, quickTarget, quickTitle, runQuickAnswer, unknownServer } from "./src/v1/quick/actions";
import { MeTab } from "./src/me/MeTab";
import { PlayTab } from "./src/play/PlayTab";
import { GameApp } from "./src/game/GameApp";
import { GameOpening } from "./src/game/GameOpening";
import { NewsScreen } from "./src/NewsScreen";
import { StatsTab } from "./src/stats/StatsTab";
import { t, type CopyKey } from "./src/i18n";
import { useGuild } from "./src/useGuild";
import { colors } from "./src/ui";
import { CalmMotion } from "./src/ui/CalmMotion";

// Five tabs (owner, 6 December 2026): Guild, Stats, Play, News, Me. Stats, Play and News work signed out; Guild is the
// sign-in when signed out, and Me shows a sign-in card. Alerts moved into Me as Notifications. The sample guild covers every tab.
const WEB_ORIGIN = process.env.EXPO_PUBLIC_GUILDED_WEB_URL ?? DEFAULT_WEB_ORIGIN;
// The standalone game is built from this same code with APP_VARIANT=game (app.config.js).
const IS_GAME = Constants.expoConfig?.extra?.["variant"] === "game";
type Tab = "guild" | "stats" | "play" | "news" | "me";
// Painted tab icons (mobile/assets/tabs, 96 x 96 with transparency); the active one is tinted gold, the others muted.
/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
export const TAB_ICONS: Record<Tab, ImageSourcePropType> = {
  guild: require("./assets/tabs/tab-guild.png"), stats: require("./assets/tabs/tab-stats.png"), me: require("./assets/tabs/tab-me.png"),
  play: require("./assets/tabs/tab-play.png"), news: require("./assets/tabs/tab-news.png")
};
const TABS: { tab: Tab; label: CopyKey }[] = [
  { tab: "guild", label: "tabGuild" }, { tab: "stats", label: "tabStats" }, { tab: "play", label: "tabPlay" }, { tab: "news", label: "tabNews" }, { tab: "me", label: "tabMe" }
];

export default function App() {
  // Apply a downloaded over-the-air update before the first screen (src/updates.ts), then show the app. The game waits less: what
  // does not arrive in time goes on downloading behind the game and is there the next time it opens.
  const [launched, setLaunched] = useState(false);
  useEffect(() => {
    let active = true;
    void prepareLaunchUpdate(IS_GAME ? 4_000 : 8_000).catch(() => "unavailable").finally(() => { if (active) setLaunched(true); });
    return () => { active = false; };
  }, []);
  return <SafeAreaProvider><CalmMotion><ErrorBoundary origin={WEB_ORIGIN}>{launched ? (IS_GAME ? <GameApp origin={WEB_ORIGIN} /> : <GuildedApp />) : IS_GAME ? <GameOpening /> : <View style={styles.frame}><ActivityIndicator color={colors.gold} style={{ marginTop: 96 }} /></View>}</ErrorBoundary></CalmMotion></SafeAreaProvider>;
}

function GuildedApp() {
  const guild = useGuild(WEB_ORIGIN);
  // The newest guild state, for the push and link handler registered once.
  const guildRef = useRef(guild);
  guildRef.current = guild;
  // Supporters see no ad (the website's supporter mark, read with the phone's sign-in; kept for offline use).
  // ... or this Google account bought "Remove ads" on Google Play (7 December 2026; asked once per launch, kept for offline use).
  const supporter = useSupporter(guild.preview ? null : guild.session);
  const removeAds = useRemoveAds();
  useEffect(() => { if (adsConfigOn(Constants.expoConfig?.extra)) void startRemoveAds(playStore(), noAdsMemory); }, []);
  const [newApk, setNewApk] = useState<ApkRelease | null>(null);
  const [chosen, setChosen] = useState<Tab | null>(null);
  // Opens on Guild when signed in (or in the sample), or while adding a second server (its sign-in sits there); on Stats otherwise.
  // Page review 30: Settings > Start on can pick the tab the app opens on; "auto" keeps the rule above.
  const prefs = usePrefs();
  useEffect(() => { void loadPrefs(); }, []);
  const home: Tab = prefs.startTab !== "auto" ? prefs.startTab : guild.signedIn || guild.others.length > 0 ? "guild" : "stats";
  const tab: Tab = chosen ?? home;
  const { lang } = guild;
  const insets = useSafeAreaInsets();
  // Which part of the Guild tab a link asked for; `n` makes the same link work twice.
  const [guildPart, setGuildPart] = useState<{ part: GuildPart; n: number; raidId?: string; late?: true; servers?: true; groupId?: string } | null>(null);
  // Page review 33: tapping the tab already open goes back to its main page (a new key remounts it).
  const [tabKey, setTabKey] = useState(0);
  const pickTab = (next: Tab) => {
    if (next === tab) { if (next === "guild") setGuildPart(null); setTabKey((k) => k + 1); } else { setChosen(next); if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {}); }
  };
  const toAnswer = guild.answersRead && !guild.preview ? unansweredCount(guild.snapshot?.standings?.raids, guild.answers, Date.now()) : 0;
  const offline = guild.preview ? null : offlineLine(guild.snapshot, Date.now(), lang);
  const [statsFocus, setStatsFocus] = useState<{ character: string; n: number } | null>(null);
  // A link or push for the alerts opens Me > Notifications; `n` makes the same link work twice.
  const [notifications, setNotifications] = useState(0);
  // Android Back: from any other tab it goes to the home tab, and only from there leaves the app.
  useBack(backTarget(tab, home) !== null, () => setChosen(null));
  useEffect(() => { setReportScreen(tab); }, [tab]);
  // 0.7.0 (Testers Community report): on the home tab with nothing open, Back asks for a second press before leaving.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    setBackFallback(doubleBackToExit(() => ToastAndroid.show(t(lang, "pressBackAgain"), ToastAndroid.SHORT)));
    return () => setBackFallback(null);
  }, [lang]);
  // Counts launches for the one-time review sheet (review.ts).
  useEffect(() => { void countSession(); }, []);

  // First launch: three short intro screens, once (signed-in phones and a skipped intro never see them again).
  const [intro, setIntro] = useState<"unknown" | "show" | "done">("unknown");
  useEffect(() => {
    if (!guild.ready) return;
    let active = true;
    if (guild.signedIn) { setIntro("done"); return; }
    void readIntroSeen().then((seen) => { if (active) setIntro(seen ? "done" : "show"); });
    return () => { active = false; };
  }, [guild.ready, guild.signedIn]);
  const finishIntro = () => { setIntro("done"); void markIntroSeen(); };
  useEffect(() => onIntroRequest(() => setIntro("show")), []);

  // App links and tapped push notifications open Me > Notifications (raid reminders) or the Guild tab.
  useEffect(() => {
    let active = true;
    // late: the "Running late" button of a raid reminder (notify.ts LATE_ACTION) was pressed.
    const accept = (route: MobileRoute | null, late = false) => {
      if (!active || !route) return;
      // A push or link for another signed-in server switches to it first (guilds.ts).
      const g = guildRef.current;
      if (route.guildDiscordId && g.session?.guildDiscordId !== route.guildDiscordId && g.others.some((other) => other.guildDiscordId === route.guildDiscordId)) void g.switchGuild(route.guildDiscordId);
      // Page review 36: a server this phone is not signed in to is said so, not opened as the current one.
      else if (unknownServer(route.guildDiscordId, g.session && !g.session.personal && !g.preview ? g.session.guildDiscordId : null, g.others)) {
        const lang = g.lang;
        setChosen("guild");
        Alert.alert(otherServerWord("title", lang), otherServerWord("body", lang), [
          { text: otherServerWord("notNow", lang), style: "cancel" },
          { text: otherServerWord("add", lang), onPress: () => { void g.addGuild(); } }
        ]);
        return;
      }
      const target = routeTarget(route);
      setChosen(target.tab);
      if (target.notifications) setNotifications((n) => n + 1);
      if (target.character) setStatsFocus((current) => ({ character: target.character!, n: (current?.n ?? 0) + 1 }));
      if (target.part) setGuildPart((current) => ({ part: target.part!, n: (current?.n ?? 0) + 1, ...(target.raidId ? { raidId: target.raidId, ...(late ? { late: true as const } : {}) } : {}),
        ...(target.groupId ? { groupId: target.groupId } : {}) }));
    };
    void Linking.getInitialURL().then((url) => { if (url) accept(mobileRoute(url)); }).catch(() => {});
    const links = Linking.addEventListener("url", ({ url }) => accept(mobileRoute(url)));
    let removeNotifications: (() => void) | undefined;
    if (Platform.OS !== "web") void import("expo-notifications").then(async (notifications) => {
      if (!active) return;
      // Coming / Can't come buttons answer in the background; anything that cannot be saved there opens the raid instead.
      const handle = async (response: { actionIdentifier: string; notification: { request: { content: { data?: unknown } } } }) => {
        const data = response.notification.request.content.data;
        const g = guildRef.current;
        const outcome = await runQuickAnswer({ actionIdentifier: response.actionIdentifier, data, currentGuildDiscordId: g.session && !g.session.personal ? g.session.guildDiscordId : null,
          answer: (raidId, choice) => g.answerRaid(raidId, choice), late: (raidId) => g.markLate(raidId, true) });
        const choice = quickChoice(response.actionIdentifier);
        // Page review 36: a short note says what a button saved, or that it could not (that note opens the raid when tapped).
        if (choice && outcome !== "ignore") {
          const raidId = quickTarget(data)?.raidId;
          const title = quickTitle(data) || g.snapshot?.standings?.raids.find((raid) => raid.id === raidId)?.title || "";
          void showQuickNote(quickNote(outcome, choice, title, g.lang), outcome === "open" && data && typeof data === "object" ? data as Record<string, unknown> : undefined);
        }
        if (outcome === "ignore") accept(notificationRoute(data));
        else if (outcome === "open") accept(notificationRoute(data), choice === "LATE");
      };
      const subscription = notifications.addNotificationResponseReceivedListener((response) => { void handle(response); });
      removeNotifications = () => subscription.remove();
      const response = await notifications.getLastNotificationResponseAsync();
      if (response) { await handle(response); await notifications.clearLastNotificationResponseAsync(); }
    }).catch(() => {});
    return () => { active = false; links.remove(); removeNotifications?.(); };
  }, []);

  // Only the sideloaded preview APK updates from GitHub; store builds update through their store.
  useEffect(() => {
    if (Platform.OS !== "android" || Updates.channel !== "preview") return;
    let active = true;
    void checkForNewApk({ now: Date.now(), installedVersion: Constants.expoConfig?.version, readCache: readApkCache, writeCache: writeApkCache })
      .then((release) => { if (active) setNewApk(release); }).catch(() => {});
    return () => { active = false; };
  }, []);

  if (guild.ready && intro === "show") {
    return <View style={styles.frame}><View style={styles.root}><StatusBar style="light" />
      <Intro lang={lang} setLang={guild.setLang} onDone={finishIntro} onSample={() => { guild.startPreview(); finishIntro(); }} onSignIn={guild.signedIn ? undefined : () => { finishIntro(); setChosen("guild"); }} />
    </View></View>;
  }
  return <View style={styles.frame}>
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => setChosen(null)} accessibilityRole="button" accessibilityLabel={`Guilded, ${t(lang, "goHome")}`} hitSlop={{ top: 8, bottom: 8, left: 8, right: 16 }} style={styles.brandButton}>
          <Text style={styles.brand} maxFontSizeMultiplier={1.3}>GUILDED</Text>
        </Pressable>
        {/* Signed out there is nothing to report, so the bar stays empty (UX audit 6 Dec, finding 14). */}
        {guild.preview || guild.signedIn ? <Pressable onPress={() => { if (guild.preview) return; setChosen("guild"); setGuildPart({ part: "raids", n: Date.now(), servers: true }); }} disabled={guild.preview}
          accessibilityRole="button" accessibilityLabel={t(lang, "servers")} hitSlop={8} style={styles.status}>
          <View style={[styles.dot, { backgroundColor: guild.loading ? colors.gold : guild.preview ? colors.gold : offline ? colors.muted : colors.green }]} />
          <Text style={styles.statusText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{guild.preview ? t(lang, "sampleBanner").split(".")[0] : offline ? `${guild.guildName ?? ""} · ${offline}` : guild.guildName ?? ""}</Text>
        </Pressable> : null}
      </View>
      {newApk ? <Pressable accessibilityRole="link" accessibilityLabel={lang === "fr" ? `Nouvelle version ${newApk.version} disponible. Télécharger` : `New version ${newApk.version} available. Download`}
        onPress={() => { void Linking.openURL(newApk.url).catch(() => {}); }} style={styles.update}>
        <Text style={styles.updateText}>{lang === "fr" ? `Nouvelle version ${newApk.version} disponible · Télécharger` : `New version ${newApk.version} available · Download`}</Text>
      </Pressable> : null}
      {/* Page review 32: the sample guild's banner on every tab (Guild has its own), with a way to sign in. */}
      {guild.preview && tab !== "guild" ? <Pressable accessibilityRole="button" onPress={() => { void Promise.resolve(guild.leave()).then(() => setChosen("guild")); }} style={styles.update}>
        <Text style={styles.updateText}>{`${t(lang, "sampleBanner").split(".")[0]} · ${lang === "fr" ? "Me connecter" : "Sign in"}`}</Text>
      </Pressable> : null}
      <View style={styles.body}>
        {!guild.ready ? <ActivityIndicator color={colors.gold} style={{ marginTop: 32 }} />
          : tab === "guild" ? <GuildTab key={`guild-${tabKey}`} guild={guild} defaultOrigin={WEB_ORIGIN} focus={guildPart} />
          : tab === "stats" ? <StatsTab key={`stats-${tabKey}`} origin={WEB_ORIGIN} lang={lang} focus={statsFocus} session={guild.preview ? null : guild.session} />
          : tab === "play" ? <PlayTab key={`play-${tabKey}`} lang={lang} guild={guild} />
          : tab === "me" ? <MeTab key={`me-${tabKey}`} guild={guild} onSignIn={() => setChosen("guild")} notifications={notifications} />
          : <NewsScreen key={`news-${tabKey}`} origin={WEB_ORIGIN} lang={lang} />}
      </View>
      {guild.ready ? <AdBanner tab={tab} guildOpen={Boolean(guild.preview || (guild.session && !guild.session.personal))} intro={false} origin={WEB_ORIGIN} supporter={supporter || removeAds.owned} lang={lang} /> : null}
      <View style={[styles.nav,{ paddingBottom: Math.max(insets.bottom, 10) }]} accessibilityRole="tablist">
        {TABS.map((item) => {
          const on = tab === item.tab;
          const count = item.tab === "guild" ? toAnswer : 0;
          return <Pressable key={item.tab} onPress={() => pickTab(item.tab)} accessibilityRole="tab" accessibilityLabel={count ? `${t(lang, item.label)}, ${count}` : t(lang, item.label)} accessibilityState={{ selected: on }} style={styles.navItem}>
            <View>
              <Image source={TAB_ICONS[item.tab]} style={[styles.icon, { tintColor: on ? colors.gold : colors.muted }]} accessible={false} />
              {count ? <View style={styles.badge}><Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>{count > 9 ? "9+" : count}</Text></View> : null}
            </View>
            <Text style={[styles.navText, on && styles.navActive]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t(lang, item.label)}</Text>
          </Pressable>;
        })}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.bg, alignItems: "center" },
  root: { flex: 1, backgroundColor: colors.bg, width: "100%", maxWidth: 480 },
  header: { paddingHorizontal: 24, paddingBottom: 12, borderBottomWidth: 1, borderColor: colors.line, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
  brandButton: { minHeight: 44, justifyContent: "center" },
  brand: { color: colors.gold, fontSize: 15, fontWeight: "900", letterSpacing: 3 },
  status: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 4 },
  statusText: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  body: { flex: 1 },
  update: { backgroundColor: colors.panel, borderBottomWidth: 1, borderColor: colors.gold, paddingVertical: 10, paddingHorizontal: 24 },
  updateText: { color: colors.gold, fontSize: 12, fontWeight: "700" },
  nav: { borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, flexDirection: "row", paddingTop: 6 },
  navItem: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48 },
  icon: { width: 26, height: 26, resizeMode: "contain" },
  badge: { position: "absolute", top: -4, right: -10, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: colors.ink, fontSize: 11, fontWeight: "900" },
  navText: { color: colors.muted, fontSize: 12, marginTop: 2 },
  navActive: { color: colors.gold, fontWeight: "700" }
});
