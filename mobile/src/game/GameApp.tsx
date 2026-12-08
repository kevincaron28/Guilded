import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ImageBackground, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayTab } from "../play/PlayTab";
import { music } from "../play/sound";
import { readSoundOn, writeSoundOn } from "../play/save";
import { ARENAS, BOSSES, createRun, dailySeed, dayKey, nextDayAt } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE_FONT } from "../play/font";
import { clock } from "../play/words";
import { HEROES } from "../play/engine";
import { SignIn } from "../guild/SignIn";
import { TRASH_PULL_PRIVACY_URL } from "../links";
import { useBack } from "../useBack";
import { useGuild } from "../useGuild";
import { Card, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { CampaignPage } from "../campaign/CampaignPage";
import { readCampaign } from "../campaign/save";
import { CoopPage } from "../coop/CoopPage";
import { FriendsPage } from "../online/FriendsPage";
import { InviteBanner } from "../online/InviteBanner";
import { OnlineCard } from "../online/OnlineCard";
import { useLink } from "../online/shared";
import { snapshot } from "../online/cloud";
import { ow } from "../online/words";
import { RemoveAdsSection } from "../ads/RewardOffers";
import { fetchWorld, type WorldView } from "./world";
import { g } from "./words";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";

// Trash Pull, the standalone Daily Dungeon Run game (APP_VARIANT=game in app.config.js, docs/plans/DAILY_DUNGEON_RUN.md
// section 9). Phase 2: its own home (logo, today's crypt, the world board, settings with the Guilded guild sign-in), with
// the campaign and co-op shown as coming. The crypt itself is the same Play screen as Guilded's Play tab, so a scored run
// made here lands on the same guild board, and both apps feed the world board.
type Page = "home" | "daily" | "campaign" | "coop" | "world" | "settings" | "signIn" | "friends";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const LOGO = { en: require("../../assets/game/logo-en.png"), fr: require("../../assets/game/logo-fr.png") };
const FLOOR = require("../../assets/play/floor-crypt.jpg");
// Painted textures for the menus (same hand-painted style as the game): carved slate behind every page, leather on buttons.
const SLATE = require("../../assets/play/ui-slate.jpg");
const LEATHER = require("../../assets/play/ui-leather.jpg");
const MENU_ART = {
  world: require("../../assets/play/banners/hollowcrown.jpg"),
  campaign: require("../../assets/play/banners/brightvale.jpg"),
  coop: require("../../assets/play/banners/gloamwood.jpg"),
  friends: require("../../assets/play/banners/harrowfields.jpg"),
  settings: require("../../assets/play/banners/cinderdeep.jpg")
};
/* eslint-enable @typescript-eslint/no-require-imports */

export function GameApp({ origin }: { origin: string }) {
  const guild = useGuild(origin);
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>("home");
  const [world, setWorld] = useState<WorldView | null | undefined>(undefined);
  const [joinCode, setJoinCode] = useState<string | undefined>(undefined);
  // a new player (no campaign hero yet): Home leads with one "Start here" card into the first stage
  const [fresh, setFresh] = useState(false);
  const [quickStart, setQuickStart] = useState(false);
  useEffect(() => { if (page !== "home") return; let live = true; void readCampaign().then((s) => { if (live) setFresh(Object.keys(s.heroes).length === 0); }).catch(() => {}); return () => { live = false; }; }, [page]);
  const { lang } = guild;
  // the online hub opens with the game: friends see me online, invites arrive on any page
  const link = useLink();
  const online = link.friends.filter((f) => f.state === "friend" && f.st && f.st !== "off").length;
  const requests = link.friends.filter((f) => f.state === "in").length;
  // cloud save: back to the menu with changed heroes uploads them
  const lastUpload = useRef<string | null>(null);
  useEffect(() => {
    if (page !== "home" || !link.me) return;
    void snapshot().then((data) => { if (data && data !== lastUpload.current) { lastUpload.current = data; link.saveCloud(data); } });
  }, [page, link, link.me]);
  const joinParty = (room: string) => { setJoinCode(room); setPage("coop"); };
  useBack(page !== "home", () => setPage(page === "signIn" ? "settings" : "home"));

  // The menu theme plays on every screen outside a fight; a fight swaps in its own music and hands back when it ends.
  useEffect(() => {
    music.idle = "menu";
    let live = true;
    void readSoundOn().then((on) => { if (live && on && !music.current) music.play("menu"); });
    return () => { live = false; music.idle = null; music.play(null); };
  }, []);

  const loadWorld = useCallback(async () => { setWorld(await fetchWorld(origin)); }, [origin]);
  useEffect(() => { void loadWorld(); }, [loadWorld]);
  // Coming back home shows the newest board (a run just finished may have moved it).
  useEffect(() => { if (page === "home") void loadWorld(); }, [page, loadWorld]);

  let body;
  if (page === "daily") body = <PlayTab lang={lang} guild={guild} />;
  else if (page === "campaign") body = <CampaignPage lang={lang} quickStart={quickStart} onExit={() => { setQuickStart(false); setPage("home"); }} />;
  else if (page === "coop") body = <CoopPage key={joinCode ?? "coop"} lang={lang} joinCode={joinCode} onExit={() => { setJoinCode(undefined); setPage("home"); }} />;
  else if (page === "friends") body = <FriendsPage lang={lang} onExit={() => setPage("home")} onJoin={joinParty} />;
  else if (page === "world") body = <WorldPage lang={lang} world={world} reload={loadWorld} />;
  else if (page === "signIn") body = <SignIn lang={lang} setLang={guild.setLang} originDraft={guild.originDraft} setOriginDraft={guild.setOriginDraft} defaultOrigin={origin}
    onSession={(session) => { guild.acceptSession(session); setPage("settings"); }} onPreview={() => { guild.startPreview(); setPage("home"); }} />;
  else if (page === "settings") body = <SettingsPage guild={guild} openSignIn={() => setPage("signIn")} />;
  else body = <Home lang={lang} world={world} reload={loadWorld} go={setPage} fresh={fresh} onStart={() => { setQuickStart(true); setPage("campaign"); }} friendsSub={link.me ? `${ow(lang, "online")}: ${online}${requests ? ` · ${ow(lang, "requests")}: ${requests}` : ""}` : ow(lang, "friendsSub")} />;

  return (
    <ImageBackground source={SLATE} resizeMode="cover" imageStyle={styles.slate} style={[styles.frame, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      {page !== "home" && page !== "campaign" && page !== "coop" && page !== "friends" ? <Pressable onPress={() => setPage(page === "signIn" ? "settings" : "home")} accessibilityRole="button" hitSlop={8} style={styles.back}>
        <Text style={styles.backText}>‹ {g(lang, "back")}</Text>
      </Pressable> : null}
      <View style={{ flex: 1 }}>{body}</View>
      {page !== "daily" && page !== "campaign" ? <InviteBanner lang={lang} onJoin={joinParty} /> : null}
    </ImageBackground>
  );
}

function useCountdown(day: string, nextAt: string | null | undefined): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const at = nextAt ? Date.parse(nextAt) : nextDayAt(day);
  const left = Math.max(0, Math.floor((at - now) / 1000));
  return `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
}

function Home({ lang, world, reload, go, friendsSub, fresh, onStart }: { lang: "en" | "fr"; world: WorldView | null | undefined; reload: () => Promise<void>; go: (page: Page) => void; friendsSub: string; fresh: boolean; onStart: () => void }) {
  const today = world?.day ?? dayKey(new Date());
  const run = createRun(dailySeed(today), "warrior");
  const arena = ARENAS.find((a) => a.id === run.arena)!;
  const boss = BOSSES.find((b) => b.id === run.boss)!;
  const left = useCountdown(today, world?.nextDayAt);
  const leader = world?.rows[0];
  return <Screen onRefresh={reload}>
    <Animated.View entering={FadeIn.duration(400)} style={styles.logoWrap}>
      <Image source={LOGO[lang]} style={styles.logo} resizeMode="contain" accessibilityLabel="Trash Pull" />
      <Text style={styles.tagline}>{g(lang, "tagline")}</Text>
    </Animated.View>

    {fresh ? <Animated.View entering={FadeInDown.delay(40).springify().damping(14)}>
      <Pressable onPress={onStart} accessibilityRole="button" style={({ pressed }) => [styles.start, pressed && { transform: [{ scale: 0.98 }] }]}>
        <Image source={PORTRAITS.warrior} style={styles.startImg} />
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>{g(lang, "startHere").toUpperCase()}</Text>
          <Text style={styles.arena}>{g(lang, "startHereTitle")}</Text>
          <Text style={styles.bossLine}>{g(lang, "startHereSub")}</Text>
        </View>
        <View style={styles.startGo}><Text style={styles.startGoText}>{g(lang, "startHereGo")} ›</Text></View>
      </Pressable>
    </Animated.View> : null}

    <Animated.View entering={FadeInDown.delay(80).springify().damping(16)}>
      <Pressable onPress={() => go("daily")} accessibilityRole="button" style={({ pressed }) => [pressed && { transform: [{ scale: 0.98 }] }]}>
        <ImageBackground source={FLOOR} imageStyle={{ opacity: 0.5 }} style={styles.crypt} resizeMode="repeat">
          <View style={styles.shade} />
          <View style={styles.cryptRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>{g(lang, "daily").toUpperCase()}</Text>
              <Text style={styles.arena}>{arena.name[lang]}</Text>
              <Text style={styles.bossLine}>{boss.name[lang]}</Text>
              <Text style={styles.timer}>{g(lang, "newCryptIn", { time: left })}</Text>
            </View>
            <Image source={PORTRAITS[boss.id]} style={styles.bossImg} />
          </View>
          <View style={styles.enter}><Text style={styles.enterText}>{g(lang, "dailySub")}</Text></View>
        </ImageBackground>
      </Pressable>
    </Animated.View>

    <Animated.View entering={FadeInDown.delay(160).springify().damping(16)}>
      <MenuButton art={MENU_ART.world} title={g(lang, "world")} sub={leader ? `${g(lang, "todayLeader")}: ${leader.name} · ${leader.score.toLocaleString()}` : g(lang, "worldSub")} onPress={() => go("world")} />
      <MenuButton art={MENU_ART.campaign} title={g(lang, "campaign")} sub={g(lang, "campaignSub")} onPress={() => go("campaign")} />
      <MenuButton art={MENU_ART.coop} title={g(lang, "coop")} sub={fresh ? g(lang, "coopNew") : g(lang, "coopSub")} onPress={() => go("coop")} />
      <MenuButton art={MENU_ART.friends} title={ow(lang, "friends")} sub={friendsSub} onPress={() => go("friends")} />
      <MenuButton art={MENU_ART.settings} title={g(lang, "settings")} sub={`${g(lang, "language")} · ${g(lang, "guild")}`} onPress={() => go("settings")} />
    </Animated.View>
  </Screen>;
}

function MenuButton({ title, sub, onPress, soon, art }: { title: string; sub: string; onPress?: () => void; soon?: string; art?: number }) {
  return <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityState={{ disabled: !onPress }}
    style={({ pressed }) => [!onPress && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.98 }] }]}>
    <ImageBackground source={LEATHER} resizeMode="cover" style={styles.menu} imageStyle={styles.menuLeather}>
    {art ? <Image source={art} style={styles.menuArt} resizeMode="cover" /> : null}
    <View style={{ flex: 1 }}>
      <Text style={styles.menuTitle}>{title}</Text>
      <Text style={styles.menuSub} numberOfLines={1}>{sub}</Text>
    </View>
    {soon ? <Text style={styles.soon}>{soon}</Text> : <Text style={styles.chevron}>›</Text>}
    </ImageBackground>
  </Pressable>;
}

function WorldPage({ lang, world, reload }: { lang: "en" | "fr"; world: WorldView | null | undefined; reload: () => Promise<void> }) {
  return <Screen onRefresh={reload}>
    <Text style={styles.pageTitle}>{g(lang, "world")}</Text>
    <Text style={common.muted}>{g(lang, "worldNote")}</Text>
    <Card style={{ marginTop: 12 }}>
      {world === undefined ? <ActivityIndicator color={colors.gold} /> : world === null ? <Text style={common.muted}>{g(lang, "worldOff")}</Text>
        : world.rows.length === 0 ? <Text style={common.muted}>{g(lang, "worldEmpty")}</Text>
          : world.rows.map((r, i) => {
            const hero = HEROES.find((h) => h.id === r.hero);
            return <View key={`${r.name}-${i}`} style={styles.row}>
              <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
              {hero ? <Image source={PORTRAITS[hero.id]} style={styles.rowHero} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, hero && { color: hero.color }]} numberOfLines={1}>{r.name}{r.won ? <Text style={{ color: colors.gold }}> ♛</Text> : null}</Text>
                <Text style={styles.small} numberOfLines={1}>{r.guild} · {clock(r.seconds)}</Text>
              </View>
              <Text style={styles.score}>{r.score.toLocaleString()}</Text>
            </View>;
          })}
    </Card>
  </Screen>;
}

/** The four tracks from Jonathan Shaw's "RPG Orchestral Essentials" (CC-BY 3.0: the credit must name each one). */
const MUSIC_CREDITS = ["A Dream of First Flight", "Heated Lands", "Showdown of Misdeeds", "Can't Stop Winning"];

function SettingsPage({ guild, openSignIn }: { guild: ReturnType<typeof useGuild>; openSignIn: () => void }) {
  const { lang } = guild;
  const linked = guild.session && !guild.preview ? (guild.guildName ?? guild.session.guildName ?? "") : null;
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => { void readSoundOn().then(setSoundOn); }, []);
  const setSound = (value: string) => {
    const on = value === "on";
    setSoundOn(on); void writeSoundOn(on);
    music.play(on ? "menu" : null);
  };
  return <Screen>
    <PageBanner source={PAGE_BANNER.settings} bleed={24} inset={24}>
      <View />
      <Text style={[styles.pageTitle, { marginBottom: 0, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } }]}>{g(lang, "settings")}</Text>
    </PageBanner>
    <Text style={common.label}>{g(lang, "language").toUpperCase()}</Text>
    <SegmentedTabs value={lang} onChange={guild.setLang} options={[{ value: "en", label: "English" }, { value: "fr", label: "Français" }]} />
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "guild").toUpperCase()}</Text>
    <Card>
      <Text style={common.muted}>{linked !== null ? g(lang, "guildIn", { guild: linked || "Guilded" }) : g(lang, "guildOut")}</Text>
      {linked !== null
        ? <Pressable onPress={() => void guild.leave()} accessibilityRole="button" style={[common.textButton, { marginTop: 10 }]}><Text style={styles.link}>{g(lang, "signOut")}</Text></Pressable>
        : <Pressable onPress={openSignIn} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}>{g(lang, "signIn")}</Text></Pressable>}
    </Card>
    <Text style={[common.label, { marginTop: 18 }]}>{ow(lang, "account").toUpperCase()}</Text>
    <OnlineCard lang={lang} />
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "sound").toUpperCase()}</Text>
    <SegmentedTabs value={soundOn ? "on" : "off"} onChange={setSound} options={[{ value: "on", label: g(lang, "on") }, { value: "off", label: g(lang, "off") }]} />
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "credits").toUpperCase()}</Text>
    <Card>
      <Text style={styles.creditHead}>{g(lang, "creditsMusic")}</Text>
      {MUSIC_CREDITS.map((title) => <Text key={title} style={common.muted}>"{title}" Composed by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0</Text>)}
      <Text style={[common.muted, { marginTop: 8 }]}>{g(lang, "creditsSfx")}</Text>
      <Text style={[common.muted, { marginTop: 8 }]}>{g(lang, "creditsArt")}</Text>
    </Card>
    <Pressable onPress={() => void Linking.openURL(TRASH_PULL_PRIVACY_URL).catch(() => {})} accessibilityRole="link" style={[common.textButton, { marginTop: 18 }]}>
      <Text style={styles.link}>{g(lang, "privacy")}</Text>
    </Pressable>
    <RemoveAdsSection lang={lang} />
  </Screen>;
}

const styles = StyleSheet.create({
  creditHead: { color: colors.gold, fontWeight: "800", marginBottom: 4 },
  frame: { flex: 1, backgroundColor: "#0d0814" },
  slate: { opacity: 0.55 },
  menuLeather: { borderRadius: 14, opacity: 0.9 },
  menuArt: { width: 64, height: 48, borderRadius: 8, borderWidth: 1, borderColor: "#c9a24c" },
  back: { paddingHorizontal: 16, paddingVertical: 10 },
  backText: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  logoWrap: { alignItems: "center", marginTop: 8, marginBottom: 6 },
  logo: { width: 330, height: 152, maxWidth: "100%" },
  tagline: { color: "#cbbfdc", fontSize: 13, textAlign: "center", marginTop: 2, paddingHorizontal: 12 },
  start: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, padding: 14, borderRadius: 16, borderWidth: 2, borderColor: colors.gold, backgroundColor: "rgba(60,40,10,0.92)" },
  startImg: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: colors.gold },
  startGo: { backgroundColor: colors.gold, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12 },
  startGoText: { color: "#1a1206", fontWeight: "800", fontSize: 15 },
  crypt: { borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#6b5326", padding: 16, marginTop: 14 },
  shade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(10,6,16,0.55)" },
  cryptRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  kicker: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800" },
  arena: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, marginTop: 4 },
  bossLine: { color: "#ffcfa0", fontSize: 14, marginTop: 2 },
  timer: { color: colors.muted, fontSize: 12, marginTop: 8, fontVariant: ["tabular-nums"] },
  bossImg: { width: 96, height: 96 },
  enter: { marginTop: 14, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center", shadowColor: colors.gold, shadowOpacity: 0.4, shadowRadius: 12, elevation: 6 },
  enterText: { color: colors.ink, fontWeight: "900", fontSize: 16, fontFamily: TITLE_FONT },
  menu: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, borderRadius: 14, borderWidth: 1.5, borderColor: "#8a6a32", backgroundColor: "#1a1124", paddingVertical: 12, paddingHorizontal: 12, overflow: "hidden" },
  menuTitle: { color: "#ffe9b8", textShadowColor: "#000", textShadowRadius: 3, fontSize: 17, fontWeight: "800", fontFamily: TITLE_FONT },
  menuSub: { color: "#d8c8b0", fontSize: 12, marginTop: 2 },
  soon: { color: "#b89be0", fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: "300" },
  pageTitle: { color: "#fff6e0", fontSize: 26, fontWeight: "800", fontFamily: TITLE_FONT, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.line },
  rank: { color: colors.muted, width: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  rowHero: { width: 32, height: 32 },
  name: { color: colors.text, fontWeight: "700" },
  small: { color: colors.muted, fontSize: 12 },
  score: { color: colors.text, fontWeight: "800", minWidth: 60, textAlign: "right", fontVariant: ["tabular-nums"] },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 12 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  link: { color: colors.gold, fontWeight: "700" }
});
