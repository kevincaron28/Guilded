import { readable } from "../play/readable";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ImageBackground, Linking, Platform, Pressable, StyleSheet, Text, ToastAndroid, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayTab } from "../play/PlayTab";
import { CryptDoor } from "./CryptDoor";
import { music } from "../play/sound";
import { loadPrefs, playPrefs, readSoundOn, savePrefs, writeSoundOn, type PlayPrefs } from "../play/save";
import { w } from "../play/words";
import { ARENAS, BOSSES, ENGINE_VERSION, type HeroId, createDailyRun, dailySeed, dayKey, nextDayAt, omenDef, previousDay } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { GAME_FONT, HAS_GAME_FONT, TITLE } from "../play/font";
import { useFonts } from "expo-font";
import { clock } from "../play/words";
import { HEROES } from "../play/engine";
import { SignIn } from "../guild/SignIn";
import { TRASH_PULL_PRIVACY_URL } from "../links";
import { doubleBackToExit, setBackFallback, useBack } from "../useBack";
import { countSession, openRating, shareApp } from "../review";
import { useGuild } from "../useGuild";
import { Card, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { CampaignPage } from "../campaign/CampaignPage";
import { readCampaign } from "../campaign/save";
import type { CampaignSave } from "../campaign/progress";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import { payStreak } from "./streakRewards";
import { claimDaily, giftsOpen, type Given } from "./dailyGifts";
import { DailyRow, DailySheet } from "./DailyGifts";
import { lockAccount } from "./seasonRun";
import { HomeScreen } from "./HomeScreen";
import type { Medallion } from "./gameKit";
import { FightsPage } from "./FightsPage";
import { PlayGamesCard, PlayGamesBoardsButton } from "./PlayGamesCard";
import { syncPlayGames } from "./playGames";
import { onCryptReminderOpened, readReminderChoice, setReminderChoice, syncCryptReminders, type ReminderChoice } from "./cryptNotify";
import { DEFAULT_REMINDER_HOUR, REMINDER_HOURS, type ReminderHour } from "./cryptReminders";
import { readCryptDays } from "../play/save";
import { counterOn, countOpen, flushCounts, setCounterOn } from "./playCounter";
import { readWhatsNew, seeWhatsNew, whatsNewLines, type WhatsNewEntry } from "./whatsNew";

type CampaignStart = "go" | "first" | "continue" | "road" | "hall" | "heroes";
import { CoopPage } from "../coop/CoopPage";
import { EndlessPage } from "./EndlessPage";
import { FriendsPage } from "../online/FriendsPage";
import { friendCodeFromUrl, isEventLink, pageFromUrl } from "../online/friendLink";
import { InviteBanner } from "../online/InviteBanner";
import { OnlineCard } from "../online/OnlineCard";
import { useLink } from "../online/shared";
import { restore, snapshot } from "../online/cloud";
import { ow } from "../online/words";
import { RemoveAdsSection } from "../ads/RewardOffers";
import { fetchWorld, type WorldView } from "./world";
import { bandText, bw, friendNames, friendRuns, myWorldIndex, rankBand, worldStanding } from "./boards";
import { GuildedClient } from "../api";
import { parseDaily, type DailyView } from "../play/daily";
import { g } from "./words";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import { SeasonPage } from "./SeasonPage";
import { CodexPage, codexCount } from "./CodexPage";
import { WinterEventPage } from "./WinterEventPage";
import { GRACE_DAYS, addDays, claimable, currentSeason, daysBetween, seasonState, tierProgress } from "./season";
import { eventById, liveEvents } from "./winterEvent";
import { KEY_CUP, TIDEBREAK, cupBest, cupPhase, tideCleared, tidePhase } from "./springEvents";
import { seasonPreview } from "./seasonRun";
import { shortDate, sw } from "./seasonWords";
import { DEFAULT_WEB_ORIGIN } from "../links";
import { EventPage } from "./EventPage";
import { EventBanner, festivalView, liveLine, type BannerView } from "./EventBanner";
import { eventArt, SEASON_ART } from "./eventArt";
import { titleName } from "./cosmetics";
import { hubFestivals } from "./events";
import { loadCalendar, syncCalendar } from "./calendarSync";
import { gameDay, gameNow, justOpened, unlocked, type UnlockDef } from "./unlocks";
import { readOpenedSeen, seeOpened } from "./openedSeen";
import { ew } from "./eventWords";
import { StyleSetting } from "./StylePicker";
import { GLYPHS, Glyph } from "../play/Glyph";

// Trash Pull, the standalone Daily Dungeon Run game (APP_VARIANT=game in app.config.js, docs/plans/DAILY_DUNGEON_RUN.md
// section 9). Phase 2: its own home (logo, today's crypt, the world board, settings with the Guilded guild sign-in), with
// the campaign and co-op shown as coming. The crypt itself is the same Play screen as Guilded's Play tab, so a scored run
// made here lands on the same guild board, and both apps feed the world board.
type Page = "home" | "daily" | "campaign" | "coop" | "world" | "settings" | "signIn" | "friends" | "endless" | "season" | "codex" | "fights" | `event:${string}` | "festival";
/** The pages painted from edge to edge, with their own way back: they keep clear of the phone's bars themselves. */
const PAINTED: ReadonlySet<Page> = new Set<Page>(["home", "festival", "campaign", "daily", "endless", "coop", "friends"]);

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const LOGO = { en: require("../../assets/game/logo-en.png"), fr: require("../../assets/game/logo-fr.png") };
// Painted textures for the menus (same hand-painted style as the game): carved slate behind every page, leather on buttons.
const SLATE = require("../../assets/play/ui-slate.jpg");
const MENU_ART = {
  world: require("../../assets/play/banners/hollowcrown.jpg"),
  coop: require("../../assets/play/banners/gloamwood.jpg"),
  friends: require("../../assets/play/banners/harrowfields.jpg"),
  settings: require("../../assets/play/banners/cinderdeep.jpg"),
  season: require("../../assets/play/banners/season-frost.jpg"),
  codex: require("../../assets/play/banners/codex.jpg")
};
const TITLE_FACE = require("../../assets/play/fonts/trash-pull-title.ttf");
/* eslint-enable @typescript-eslint/no-require-imports */

export function GameApp({ origin }: { origin: string }) {
  const guild = useGuild(origin);
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>("home");
  // 1.2: the calendar (game/unlocks.ts, game/events.ts): the dates last read, then the website's; a moved date shows at once
  const [, redraw] = useState(0);
  const [festival, setFestival] = useState<string | null>(null);
  const [opened, setOpened] = useState<UnlockDef | null>(null);
  useEffect(() => { void loadCalendar().then((moved) => { if (moved) redraw((n) => n + 1); }); }, []);
  useEffect(() => { if (page === "home") void syncCalendar(DEFAULT_WEB_ORIGIN).then((moved) => { if (moved) redraw((n) => n + 1); }); }, [page]);
  const [world, setWorld] = useState<WorldView | null | undefined>(undefined);
  const [joinCode, setJoinCode] = useState<string | undefined>(undefined);
  // the hub shows the hero last played, the purses and the account level: read again each time Home comes back
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [start, setStart] = useState<CampaignStart | undefined>(undefined);
  // the hero shown on the home (the one last played until the arrows pick another)
  const [homeHero, setHomeHero] = useState<HeroId | null>(null);
  const [fontIn, fontError] = useFonts(HAS_GAME_FONT ? { [GAME_FONT]: TITLE_FACE } : {});
  useEffect(() => { void loadPrefs(); }, []);
  // in a browser a drag must move the hero, never mark the words on the screen
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const page = (globalThis as unknown as { document?: { body?: { style: Record<string, string> } } }).document?.body?.style;
    if (page) { page.userSelect = "none"; page.webkitUserSelect = "none"; page.overscrollBehavior = "none"; }
  }, []);
  useEffect(() => {
    if (page !== "home") return;
    let live = true;
    void Promise.all([readCampaign(), readAccount(), readCryptDays()]).then(async ([s, before, days]) => {
      // 1.1: a crypt streak of 3, 7, 14 and 30 days pays embers once per streak
      const { account: a, paid } = payStreak(before, days, dayKey(gameNow()), previousDay);
      if (paid.length) await writeAccount(a);
      void syncPlayGames(s, a);
      // 1.1: the "What's new" card, read once a launch (a fresh install never sees it: whatsNew.ts)
      if (!whatsNewRead.current) { whatsNewRead.current = true; void readWhatsNew(Object.keys(s.heroes).length > 0 || a.renown > 0 || days.length > 0).then(setWhatsNew).catch(() => {}); }
      // 1.2: something the calendar opened in the last days, told once (a player with no hero yet has it all to discover)
      if (Object.keys(s.heroes).length) { const seen = await readOpenedSeen(); const news = justOpened(gameDay()).find((u) => !seen.includes(u.id)); if (live) setOpened(news ?? null); }
      if (live) { setSave(s); setAccount(a); setHomeHero(null); if (paid.length) setStreakGift({ days: paid[paid.length - 1]!.days, embers: paid.reduce((n, p) => n + p.embers, 0) }); }
    }).catch(() => {});
    return () => { live = false; };
  }, [page]);
  const [streakGift, setStreakGift] = useState<{ days: number; embers: number } | null>(null);
  const [whatsNew, setWhatsNew] = useState<WhatsNewEntry | null>(null);
  const whatsNewRead = useRef(false);
  const dropWhatsNew = () => { setWhatsNew(null); void seeWhatsNew(); };
  // the sign-in gifts (dailyGifts.ts): the sheet opens by itself the first time the hub shows on a day with something to claim
  const [sheet, setSheet] = useState<{ given: Given | null } | null>(null);
  const sheetDay = useRef("");
  const hasHero = !!save && Object.keys(save.heroes).length > 0;
  useEffect(() => {
    if (page !== "home" || !hasHero || !account || sheetDay.current === gameDay()) return;
    if (!giftsOpen(account, gameDay())) return;
    const timer = setTimeout(() => { sheetDay.current = gameDay(); setSheet({ given: null }); }, 700);
    return () => clearTimeout(timer);
  }, [page, hasHero, account]);
  const claimToday = () => void lockAccount(async () => {
    const { account: a, given } = claimDaily(await readAccount(), gameDay());
    if (!given) { setSheet(null); return; }
    await writeAccount(a);
    setAccount(a); setSheet({ given });
  });
  // Crypt reminders (1.1): planned again each time Home comes back, so a crypt just finished drops today's reminder.
  useEffect(() => { if (page === "home") void syncCryptReminders(guild.lang); }, [page, guild.lang]);
  // Tapping a crypt reminder opens today's crypt.
  useEffect(() => onCryptReminderOpened(() => setPage("daily")), []);
  const openCampaign = (how: CampaignStart) => { setStart(how); setPage("campaign"); };
  const { lang } = guild;
  // the online hub opens with the game: friends see me online, invites arrive on any page
  const link = useLink();
  const online = link.friends.filter((f) => f.state === "friend" && f.st && f.st !== "off").length;
  const requests = link.friends.filter((f) => f.state === "in").length;
  // cloud save: back to the menu with changed heroes uploads them
  const lastUpload = useRef<string | null>(null);
  // Play Games brought the account back from another phone (Recall): a phone with no heroes yet takes the cloud save by itself
  const recalledId = link.recalled ? link.me?.id : undefined;
  useEffect(() => { if (recalledId) link.loadCloud(); }, [recalledId, link]);
  const cloudData = link.recalled ? link.cloud?.data : undefined;
  useEffect(() => {
    if (cloudData === undefined) return;
    link.recalled = false;
    if (!cloudData) return;
    void readCampaign().then(async (s) => {
      if (Object.keys(s.heroes).length) return;
      if (await restore(cloudData)) { lastUpload.current = null; const [c, a] = await Promise.all([readCampaign(), readAccount()]); setSave(c); setAccount(a); }
    });
  }, [cloudData, link]);
  useEffect(() => {
    if (page !== "home" || !link.me || link.recalled) return;
    void snapshot().then((data) => { if (data && data !== lastUpload.current) { lastUpload.current = data; link.saveCloud(data); } });
  }, [page, link, link.me]);
  const joinParty = (room: string) => { setJoinCode(room); setPage("coop"); };
  // a friend link or QR (trashpull://f/CODE) opens Friends with the code filled in
  const [friendCode, setFriendCode] = useState<string | undefined>(undefined);
  useEffect(() => {
    const open = (url: string | null | undefined) => { const asked = pageFromUrl(url); if (asked && (asked !== "codex" || unlocked("codex"))) setPage(asked); const code = friendCodeFromUrl(url); if (code) { setFriendCode(code); setPage("friends"); } if (isEventLink(url)) { const ev = hubFestivals(gameDay(), null)[0]; const limited = liveEvents(gameDay())[0]; if (ev) { setFestival(ev.def.id); setPage("festival"); } else if (limited) setPage(`event:${limited.id}`); } };
    void Promise.all([Linking.getInitialURL(), loadCalendar()]).then(([url]) => open(url)).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => open(url));
    return () => sub.remove();
  }, []);
  useBack(page !== "home", () => setPage(page === "signIn" ? "settings" : "home"));
  // Testers Community report (13 December 2026): one Back on the home screen closed the game. Now the first press shows a
  // short notice and only a second press within two seconds leaves (the same rule as the Guilded phone app).
  useEffect(() => {
    if (Platform.OS !== "android") return;
    setBackFallback(doubleBackToExit(() => ToastAndroid.show(g(lang, "pressBackAgain"), ToastAndroid.SHORT)));
    return () => setBackFallback(null);
  }, [lang]);
  // Counts launches for the one-time review sheet (review.ts), asked after a won campaign stage.
  useEffect(() => { void countSession(); }, []);
  // 1.1 anonymous play counts (playCounter.ts): an open counts once a day; Home sends what is queued.
  useEffect(() => { void countOpen(); }, []);
  useEffect(() => { if (page === "home") void flushCounts(origin); }, [page, origin]);

  // The menu theme plays on every screen outside a fight; a fight swaps in its own music and hands back when it ends.
  useEffect(() => {
    music.idle = "menu";
    let live = true;
    void readSoundOn().then((on) => { if (live && on && !music.current) music.play("menu"); });
    return () => { live = false; music.idle = null; music.play(null); };
  }, []);

  const loadWorld = useCallback(async () => { setWorld(await fetchWorld(origin)); }, [origin]);
  // 1.4: the guild's board of the day (signed in to a guild), shown under Friends on the world board page
  const session = guild.session;
  const boardGuild = !guild.preview && session && !session.personal ? session.guildDiscordId : null;
  const [guildBoard, setGuildBoard] = useState<DailyView | null | undefined>(undefined);
  const loadGuildBoard = useCallback(async () => {
    if (!boardGuild || !session) { setGuildBoard(null); return; }
    try { setGuildBoard(parseDaily(await new GuildedClient(session.apiOrigin, session.companionCredential).dailyRun(boardGuild, ENGINE_VERSION))); } catch { setGuildBoard(null); }
  }, [boardGuild, session]);
  useEffect(() => { if (page === "world") void loadGuildBoard(); }, [page, loadGuildBoard]);
  const friendSet = friendNames(link.friends);
  useEffect(() => { void loadWorld(); }, [loadWorld]);
  // Coming back home shows the newest board (a run just finished may have moved it).
  useEffect(() => { if (page === "home") void loadWorld(); }, [page, loadWorld]);

  let body;
  if (page === "daily") body = <PlayTab lang={lang} guild={guild} friends={friendSet} door={CryptDoor} onExit={() => setPage("home")} />;
  else if (page === "campaign") body = <CampaignPage key={start ?? "map"} lang={lang} start={start} {...(homeHero ? { startHero: homeHero } : {})} onExit={() => { setStart(undefined); setPage("home"); }} />;
  else if (page === "endless") body = <EndlessPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "season") body = <SeasonPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "codex") body = <CodexPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "festival") body = <EventPage key={festival ?? "event"} lang={lang} id={festival ?? ""} onExit={() => setPage("home")}
    onPlay={(where) => { if (where === "campaign") openCampaign(save && Object.keys(save.heroes).length ? "continue" : "first"); else setPage(where); }} />;
  else if (page.startsWith("event:") && eventById(page.slice(6))) body = <WinterEventPage key={page} lang={lang} def={eventById(page.slice(6))!} onExit={() => setPage("home")} />;
  else if (page === "coop") body = <CoopPage key={joinCode ?? "coop"} lang={lang} joinCode={joinCode} onExit={() => { setJoinCode(undefined); setPage("home"); }} />;
  else if (page === "friends") body = <FriendsPage key={friendCode ?? "friends"} lang={lang} initialCode={friendCode} onExit={() => { setFriendCode(undefined); setPage("home"); }} onJoin={joinParty} />;
  else if (page === "world") body = <WorldPage lang={lang} world={world} reload={async () => { await Promise.all([loadWorld(), loadGuildBoard()]); }} friends={friendSet} guildBoard={boardGuild ? guildBoard : null} linked={!!boardGuild} />;
  else if (page === "signIn") body = <SignIn lang={lang} setLang={guild.setLang} originDraft={guild.originDraft} setOriginDraft={guild.setOriginDraft} defaultOrigin={origin}
    onSession={(session) => { guild.acceptSession(session); setPage("settings"); }} onPreview={() => { guild.startPreview(); setPage("home"); }} />;
  else if (page === "settings") body = <SettingsPage guild={guild} openSignIn={() => setPage("signIn")} />;
  else body = <Home opened={opened} dropOpened={() => { if (opened) void seeOpened(opened.id); setOpened(null); }} openFestival={(id) => { setFestival(id); setPage("festival"); }} whatsNew={whatsNew} dropWhatsNew={dropWhatsNew} onGifts={() => setSheet({ given: null })} gift={streakGift} dropGift={() => setStreakGift(null)} lang={lang} world={world} reload={loadWorld} go={setPage} save={save} account={account} openCampaign={openCampaign} online={online} homeHero={homeHero} setHomeHero={setHomeHero} fights={page === "fights"} friendsSub={link.me ? `${ow(lang, "onlineCount", { n: online })}${requests ? ` · ${ow(lang, requests === 1 ? "requestOne" : "requestCount", { n: requests })}` : ""}` : ow(lang, "friendsSub")} />;

  // the title letters come from the app itself, so this takes a frame or two; a font that fails to load never stops the game
  if (!fontIn && !fontError) return <View style={styles.frame} />;
  // the painted screens reach the edges of the phone and keep clear of its bars themselves
  const full = PAINTED.has(page);
  return (
    <ImageBackground source={SLATE} resizeMode="cover" imageStyle={styles.slate} style={[styles.frame, full ? null : { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      {!PAINTED.has(page) && page !== "season" && page !== "codex" && !page.startsWith("event:") ? <Pressable onPress={() => setPage(page === "signIn" ? "settings" : "home")} accessibilityRole="button" hitSlop={8} style={styles.back}>
        <Text style={styles.backText}>‹ {g(lang, "back")}</Text>
      </Pressable> : null}
      <View style={{ flex: 1 }}>{body}</View>
      {page === "home" && sheet && account ? <DailySheet lang={lang} account={account} portrait={PORTRAITS[save?.hero ?? "warrior"] ?? PORTRAITS["warrior"]!} today={gameDay()} given={sheet.given} onClaim={claimToday} onClose={() => setSheet(null)} /> : null}
      {page !== "daily" && page !== "campaign" ? <InviteBanner lang={lang} onJoin={joinParty} /> : null}
    </ImageBackground>
  );
}

/** A number in the game's language, whatever the phone's own ("48,210" / "48 210"). */
const num = (lang: "en" | "fr", n: number): string => n.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");

function useCountdown(day: string, nextAt: string | null | undefined): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const at = nextAt ? Date.parse(nextAt) : nextDayAt(day);
  const left = Math.max(0, Math.floor((at - now) / 1000));
  return `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
}

function Home({ opened, dropOpened, openFestival, whatsNew, dropWhatsNew, onGifts, gift, dropGift, lang, world, reload, go, friendsSub, save, account, openCampaign, online, homeHero, setHomeHero, fights }: { homeHero: HeroId | null; setHomeHero: (hero: HeroId) => void; /** The Fights page, not the home itself. */ fights: boolean; opened: UnlockDef | null; dropOpened: () => void; openFestival: (id: string) => void; whatsNew: WhatsNewEntry | null; dropWhatsNew: () => void; onGifts: () => void; gift: { days: number; embers: number } | null; dropGift: () => void; lang: "en" | "fr"; world: WorldView | null | undefined; reload: () => Promise<void>; go: (page: Page) => void;
  friendsSub: string; save: CampaignSave | null; account: Account | null; openCampaign: (how: CampaignStart) => void; online: number }) {
  const today = world?.day ?? dayKey(gameNow());
  const run = createDailyRun(dailySeed(today), "warrior");
  const omen = run.rush ? omenDef(run.rush.omen) : undefined;
  const arena = ARENAS.find((a) => a.id === run.arena)!;
  const boss = BOSSES.find((b) => b.id === run.boss)!;
  const left = useCountdown(today, world?.nextDayAt);
  const leader = world?.rows[0];
  const fresh = !!save && Object.keys(save.heroes).length === 0;
  const banners = hubBanners(lang, account, go, openFestival);
  const waiting = !!account && giftsOpen(account, gameDay());
  const cryptPortrait = PORTRAITS[boss.id]!;
  if (fights) return <Screen onRefresh={reload}>
    <FightsPage lang={lang} banner={banners.map((b) => <EventBanner key={b.key} view={b} />)}
      crypt={{ arena: arena.name[lang], boss: boss.name[lang], ...(omen ? { omen: omen.name[lang] } : {}), portrait: cryptPortrait, left, onPress: () => go("daily") }}
      tiles={[
        { key: "coop", title: g(lang, "coop"), sub: fresh ? g(lang, "coopNew") : g(lang, "coopSub"), art: MENU_ART.coop, onPress: () => go("coop") },
        { key: "endless", title: g(lang, "endless"), sub: g(lang, "endlessSub"), art: MENU_ART.settings, onPress: () => (fresh ? openCampaign("first") : go("endless")) },
        { key: "world", title: g(lang, "worldTile"), sub: leader ? `${g(lang, "todayLeader", { name: leader.name })} · ${num(lang, leader.score)}` : g(lang, "worldSub"), art: MENU_ART.world, onPress: () => go("world") },
        { key: "friends", title: ow(lang, "friends"), sub: friendsSub, art: MENU_ART.friends, ...(online ? { badge: String(online) } : {}), onPress: () => go("friends") },
        ...seasonTiles(lang, account, go)
      ]} />
    {!fresh ? <DailyRow lang={lang} account={account} today={gameDay()} onOpen={onGifts} /> : null}
  </Screen>;
  const heroId: HeroId = homeHero ?? (save && save.heroes[save.hero] ? save.hero : "warrior");
  const started = !!save?.heroes[heroId];
  const season = seasonTiles(lang, account, go).find((t) => t.key === "season" && t.badge);
  const left1: Medallion[] = [
    ...banners.slice(0, 2).map((b) => ({ key: b.key, label: b.name, sub: (b.when.split(" · ").pop() ?? "").replace("encore ", ""), art: b.art, color: b.color, hot: b.live || !!b.badge, onPress: b.onPress })),
    ...(season ? [{ key: "season", label: season.title, art: season.art, color: "#c08bff", hot: true, onPress: season.onPress }] : [])
  ];
  const right1: Medallion[] = [
    { key: "crypt", label: g(lang, "medalCrypt"), sub: left.slice(0, -3), art: cryptPortrait, color: "#5fd0ff", onPress: () => go("daily") },
    ...(!fresh && account ? [{ key: "gift", label: g(lang, "medalGift"), art: GLYPHS.gift, color: "#ffc94a", hot: waiting, onPress: onGifts }] : [])
  ];
  // one notice at a time, over the scene: a streak's gift, what is new, what just opened, the reminder's question
  const notice = gift ? <Pressable onPress={dropGift} accessibilityRole="button" style={styles.gift}>
    <Text style={styles.giftText}><Glyph k="streak" size={16} /> {g(lang, "streakGift", { n: gift.days, embers: gift.embers })}</Text>
  </Pressable> : whatsNew ? <WhatsNewCard lang={lang} entry={whatsNew} onClose={dropWhatsNew} />
    : opened ? <Card style={styles.whatsNew}>
      <Text style={styles.askTitle}><Glyph k="unlock" size={18} /> {ew(lang, "opened")} · {opened.name[lang]}</Text>
      <Text style={styles.whatsNewLine}>{opened.text[lang]}</Text>
      <Pressable onPress={dropOpened} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}>{ew(lang, "gotIt")}</Text></Pressable>
    </Card> : <ReminderAsk lang={lang} />;
  return <HomeScreen lang={lang} logo={LOGO[lang]} save={save} account={account} heroId={heroId} onHero={setHomeHero}
    onPull={() => { setHomeHero(heroId); openCampaign("go"); }} onSettings={() => go("settings")} onHall={() => openCampaign(fresh ? "heroes" : "hall")}
    go={(where) => { if (where === "fights" || where === "friends") go(where); else openCampaign(where === "heroes" || fresh || !started ? "heroes" : where); }}
    left={left1} right={right1} notice={notice} friendsOnline={online} />;
}

/** One row of a board: rank, class portrait, name (and the guild or where it was found), score; my row lit, with a band on a large board. */
function BoardLine({ rank, name, sub, hero, won, score, me, tag, lang }: { rank: number; name: string; sub: string; hero?: string | null; won?: boolean; score: number; me?: boolean; tag?: string | null; lang: "en" | "fr" }) {
  const def = HEROES.find((h) => h.id === hero);
  return <View style={[styles.row, rank === 1 && styles.rowFirst, me && styles.rowMe]}>
    <Text style={[styles.rank, rank <= 3 && { color: colors.gold }]}>{rank}</Text>
    {def ? <Image source={PORTRAITS[def.id]} style={styles.rowHero} /> : null}
    <View style={{ flex: 1 }}>
      <Text style={[styles.name, def && { color: readable(def.color) }]} numberOfLines={1}>{me ? `${bw(lang, "you")} · ` : ""}{name}{won ? <> <Glyph k="crown" size={15} /></> : null}</Text>
      <Text style={styles.small} numberOfLines={1}>{sub}</Text>
    </View>
    {tag ? <Text style={styles.band}>{tag}</Text> : null}
    <Text style={styles.score}>{num(lang, score)}</Text>
  </View>;
}

/** The hub's banners: The Great Pull and Horde Weeks (game/events.ts), Frostfall and the Frost Crypt (game/winterEvent.ts), and
 * Tidebreak (co-op, the Sunken Court) and the Key Cup (keyed dungeons, game/springEvents.ts). Usually one; two on a day where
 * one ends as the next begins. */
function hubBanners(lang: "en" | "fr", account: Account | null, go: (page: Page) => void, openFestival: (id: string) => void): BannerView[] {
  const today = gameDay(), preview = seasonPreview(), out: BannerView[] = [];
  const left = (end: string) => daysBetween(today, end) + 1;
  for (const { def, phase } of hubFestivals(today, account)) out.push(festivalView(lang, def, phase, account, today, () => openFestival(def.id)));
  for (const ev of liveEvents(today, preview)) out.push({ key: ev.id, name: ev.name[lang], tag: ew(lang, "tag"), art: eventArt(ev.id), color: "#8fd0ee", faces: [ev.kind === "crypt" ? "hoarfrost_warden" : "trapper_hrolf"],
    line: ew(lang, "titleToWin", { name: titleName(lang, ev.title) ?? "" }), when: liveLine(lang, left(ev.end)), live: true, onPress: () => go(`event:${ev.id}`) });
  if (tidePhase(today, preview) === "live") out.push({ key: TIDEBREAK.id, name: TIDEBREAK.name[lang], tag: ew(lang, "tag"), art: eventArt(TIDEBREAK.id), color: "#2ab8c8", faces: ["queen_velassa", "gorrlo_tidecaller", "the_twice_drowned"],
    line: ew(lang, "tideLine", { n: account ? tideCleared(account) : 0 }), when: liveLine(lang, left(TIDEBREAK.end)), live: true, onPress: () => go("coop") });
  if (cupPhase(today, preview) === "live") out.push({ key: KEY_CUP.id, name: KEY_CUP.name[lang], tag: ew(lang, "tag"), art: eventArt(KEY_CUP.id), color: "#d8b45a", faces: ["archlich_morvane", "forgemaster_kragg"],
    line: ew(lang, "cupLine", { n: account ? cupBest(account) : 0, goal: KEY_CUP.goal }), when: liveLine(lang, left(KEY_CUP.end)), live: true, onPress: () => go("campaign") });
  return out;
}

/** Days before its start that a season's tile appears. */
const SEASON_TEASE_DAYS = 14;
/** 1.3: the season track's and the codex's tiles. The dated events have the banner (hubBanner). */
function seasonTiles(lang: "en" | "fr", account: Account | null, go: (page: Page) => void) {
  const today = gameDay(), preview = seasonPreview();
  const tiles: { key: string; title: string; sub: string; art: number; badge?: string; onPress: () => void }[] = [];
  const cur = currentSeason(today, preview);
  // a season to come shows on the hub for its last two weeks of waiting, so it never crowds a new player's first days
  const open = cur && account ? claimable(account, cur.def, today, preview).length : 0;
  // a season that is over shows only while it still holds something to claim
  if (cur && !(cur.phase === "soon" && daysBetween(today, cur.def.start) > SEASON_TEASE_DAYS) && !(cur.phase === "grace" && !open)) {
    const tier = account ? tierProgress(seasonState(account, cur.def).points).tier : 0;
    const sub = cur.phase === "soon" ? sw(lang, "seasonTileSoon", { date: shortDate(lang, cur.def.start) })
      : cur.phase === "grace" ? sw(lang, "seasonTileGrace", { date: shortDate(lang, addDays(cur.def.end, GRACE_DAYS)) })
        : open ? sw(lang, "seasonTileLive", { n: tier, open }) : sw(lang, "seasonTileLiveNone", { n: tier, days: Math.max(0, daysBetween(today, cur.def.end) + 1) });
    tiles.push({ key: "season", title: cur.def.name[lang], sub, art: SEASON_ART[cur.def.zone] ?? MENU_ART.season, badge: open ? String(open) : undefined, onPress: () => go("season") });
  }
  const count = codexCount(account);
  if (unlocked("codex", today)) tiles.push({ key: "codex", title: sw(lang, "codexTile"), sub: sw(lang, "codexTileSub", { n: count.found, total: count.total }), art: MENU_ART.codex, onPress: () => go("codex") });
  return tiles;
}

/** The boards page (1.4: friends first): my friends' runs today, then my guild's board, then the world board. */
function WorldPage({ lang, world, reload, friends, guildBoard, linked }: { lang: "en" | "fr"; world: WorldView | null | undefined; reload: () => Promise<void>;
  friends: Set<string>; guildBoard: DailyView | null | undefined; linked: boolean }) {
  const worldRows = world?.rows ?? [];
  const guildRows = guildBoard?.member ? guildBoard.board : [];
  const mine = guildRows.find((r) => r.me) ?? null;
  const runs = friendRuns(friends, worldRows, guildRows);
  const meAt = myWorldIndex(worldRows, mine);
  const standing = worldStanding(worldRows, mine);
  return <Screen onRefresh={reload}>
    <PageBanner source={PAGE_BANNER.world} bleed={24} inset={24}>
      <View />
      <Text style={[styles.pageTitle, styles.onBanner]}>{g(lang, "world")}</Text>
    </PageBanner>
    <Text style={common.muted}>{g(lang, "worldNote")}</Text>
    <PlayGamesBoardsButton lang={lang} />
    <Text style={[common.label, { marginTop: 14 }]}>{bw(lang, "friends").toUpperCase()}</Text>
    <Card>
      {!friends.size ? <Text style={common.muted}>{bw(lang, "friendsNone")}</Text>
        : !runs.length ? <Text style={common.muted}>{bw(lang, "friendsEmpty")}</Text>
          : runs.map((f, i) => <BoardLine key={`f-${f.row.name}-${i}`} lang={lang} rank={i + 1} name={f.row.name} hero={f.row.hero} won={f.row.won} score={f.row.score}
            sub={`${bw(lang, f.board === "world" ? "worldRank" : "guildRank", { n: f.rank })}${"guild" in f.row && f.row.guild ? ` · ${f.row.guild}` : ""} · ${clock(f.row.seconds)}`} />)}
    </Card>
    <Text style={[common.label, { marginTop: 14 }]}>{bw(lang, "guild").toUpperCase()}</Text>
    <Card>
      {!linked ? <Text style={common.muted}>{bw(lang, "guildOut")}</Text>
        : guildBoard === undefined ? <ActivityIndicator color={colors.gold} />
          : !guildRows.length ? <Text style={common.muted}>{bw(lang, "guildEmpty")}</Text>
            : guildRows.map((r, i) => <BoardLine key={`g-${r.name}-${i}`} lang={lang} rank={i + 1} name={r.name} hero={r.hero} won={r.won} score={r.score} me={r.me}
              sub={clock(r.seconds)} tag={r.me ? (() => { const b = rankBand(i + 1, guildRows.length); return b ? bandText(lang, b) : null; })() : null} />)}
    </Card>
    <Text style={[common.label, { marginTop: 14 }]}>{bw(lang, "world").toUpperCase()}</Text>
    <Card>
      {standing && "rank" in standing ? <Text style={[common.muted, { marginBottom: 6 }]}>{bw(lang, "yourPlace", { n: standing.rank })}{standing.band ? ` · ${bandText(lang, standing.band)}` : ""}</Text>
        : standing ? <Text style={[common.muted, { marginBottom: 6 }]}>{bw(lang, "below", { n: worldRows.length })}</Text> : null}
      {world === undefined ? <ActivityIndicator color={colors.gold} /> : world === null ? <>
        <Text style={common.muted}>{g(lang, "worldOff")}</Text>
        <Pressable onPress={() => void reload()} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}>{g(lang, "worldRetry")}</Text></Pressable>
      </>
        : world.rows.length === 0 ? <Text style={common.muted}>{g(lang, "worldEmpty")}</Text>
          : world.rows.map((r, i) => <BoardLine key={`w-${r.name}-${i}`} lang={lang} rank={i + 1} name={r.name} hero={r.hero} won={r.won} score={r.score} me={i === meAt}
            sub={`${r.guild} · ${clock(r.seconds)}`} tag={i === meAt && standing && "band" in standing && standing.band ? bandText(lang, standing.band) : null} />)}
    </Card>
  </Screen>;
}

/** Shown once after an update (whatsNew.ts): the version's highlights and one button to close it for good. */
function WhatsNewCard({ lang, entry, onClose }: { lang: "en" | "fr"; entry: WhatsNewEntry; onClose: () => void }) {
  const { title, lines } = whatsNewLines(entry, lang);
  return <Card style={styles.whatsNew}>
    <Text style={styles.askTitle}>✨ {title}</Text>
    {lines.map((line) => <Text key={line} style={styles.whatsNewLine}>• {line}</Text>)}
    <Pressable onPress={onClose} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}>{g(lang, "whatsNewClose")}</Text></Pressable>
  </Card>;
}

/** Asked once, on the hub, after the player's first finished crypt: a reminder when the next crypt is waiting. */
function ReminderAsk({ lang }: { lang: "en" | "fr" }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.all([readReminderChoice(), readCryptDays()]).then(([choice, days]) => { if (live) setShow(Platform.OS !== "web" && choice === undefined && days.length > 0); });
    return () => { live = false; };
  }, []);
  if (!show) return null;
  const answer = (choice: ReminderHour | null) => { setShow(false); void setReminderChoice(choice, lang); };
  return <Card style={{ marginTop: 12 }}>
    <Text style={styles.askTitle}>{g(lang, "remindAsk")}</Text>
    <Text style={common.muted}>{g(lang, "remindAskSub")}</Text>
    <Pressable onPress={() => answer(DEFAULT_REMINDER_HOUR)} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}>{g(lang, "remindYes")}</Text></Pressable>
    <Pressable onPress={() => answer(null)} accessibilityRole="button" style={[common.textButton, { marginTop: 10 }]}><Text style={styles.link}>{g(lang, "remindNo")}</Text></Pressable>
  </Card>;
}

const HOUR_WORD: Record<ReminderHour, "hourNoon" | "hour18" | "hour20"> = { 12: "hourNoon", 18: "hour18", 20: "hour20" };

/** Settings: crypt reminder off or at one of three hours. */
function ReminderSetting({ lang }: { lang: "en" | "fr" }) {
  const [choice, setChoice] = useState<ReminderChoice>(undefined);
  const [denied, setDenied] = useState(false);
  useEffect(() => { void readReminderChoice().then(setChoice); }, []);
  if (Platform.OS === "web") return null;
  const pick = (value: string) => {
    const next: ReminderHour | null = value === "off" ? null : (Number(value) as ReminderHour);
    setChoice(next);
    void setReminderChoice(next, lang).then((on) => setDenied(next !== null && !on));
  };
  return <>
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "reminders").toUpperCase()}</Text>
    <SegmentedTabs value={typeof choice === "number" ? String(choice) : "off"} onChange={pick}
      options={[{ value: "off", label: g(lang, "off") }, ...REMINDER_HOURS.map((h) => ({ value: String(h), label: g(lang, HOUR_WORD[h]) }))]} />
    <Text style={[common.muted, { marginTop: 6 }]}>{denied ? g(lang, "remindersDenied") : g(lang, "remindersSub")}</Text>
  </>;
}

/** Settings: the anonymous play counts, on unless the player turns them off. */
function CounterSetting({ lang }: { lang: "en" | "fr" }) {
  const [on, setOn] = useState(true);
  useEffect(() => { void counterOn().then(setOn); }, []);
  const pick = (value: string) => { const next = value === "on"; setOn(next); void setCounterOn(next); };
  return <>
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "counter").toUpperCase()}</Text>
    <SegmentedTabs value={on ? "on" : "off"} onChange={pick} options={[{ value: "on", label: g(lang, "on") }, { value: "off", label: g(lang, "off") }]} />
    <Text style={[common.muted, { marginTop: 6 }]}>{g(lang, "counterSub")}</Text>
  </>;
}

/** Settings: how the one-minute fight plays on this phone (the same switches as in its pause menu). */
function FightSetting({ lang }: { lang: "en" | "fr" }) {
  const [prefs, setPrefs] = useState<PlayPrefs>(playPrefs());
  useEffect(() => { void loadPrefs().then((p) => setPrefs({ ...p })); }, []);
  const change = (c: Partial<PlayPrefs>) => { void savePrefs(c); setPrefs({ ...playPrefs() }); };
  const row = (label: string, onPress: () => void) => <Pressable onPress={onPress} accessibilityRole="button" style={styles.setting}><Text style={styles.settingText}>{label}</Text><Text style={styles.link}>⇄</Text></Pressable>;
  return <>
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "fightPrefs").toUpperCase()}</Text>
    <Card>
      {row(w(lang, prefs.crowd === "full" ? "crowdFull" : prefs.crowd === "light" ? "crowdLight" : "crowdAuto"), () => change({ crowd: prefs.crowd === "auto" ? "light" : prefs.crowd === "light" ? "full" : "auto" }))}
      {row(w(lang, prefs.calm ? "calmOn" : "calmOff"), () => change({ calm: !prefs.calm }))}
      {row(w(lang, prefs.cardTime ? "cardsSlow" : "cardsFast"), () => change({ cardTime: !prefs.cardTime }))}
      <Text style={[common.muted, { marginTop: 6 }]}>{g(lang, "crowdSub")}</Text>
    </Card>
  </>;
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
      <Text style={[styles.pageTitle, styles.onBanner]}>{g(lang, "settings")}</Text>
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
    <PlayGamesCard lang={lang} />
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "sound").toUpperCase()}</Text>
    <SegmentedTabs value={soundOn ? "on" : "off"} onChange={setSound} options={[{ value: "on", label: g(lang, "on") }, { value: "off", label: g(lang, "off") }]} />
    <FightSetting lang={lang} />
    <StyleSetting lang={lang} />
    <ReminderSetting lang={lang} />
    <CounterSetting lang={lang} />
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "credits").toUpperCase()}</Text>
    <Card>
      <Text style={styles.creditHead}>{g(lang, "creditsMusic")}</Text>
      {MUSIC_CREDITS.map((title) => <Text key={title} style={common.muted}>"{title}" Composed by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0</Text>)}
      <Text style={[common.muted, { marginTop: 8 }]}>{g(lang, "creditsSfx")}</Text>
      <Text style={[common.muted, { marginTop: 8 }]}>{g(lang, "creditsArt")}</Text>
      <Text style={[common.muted, { marginTop: 8 }]}>{g(lang, "creditsFont")}</Text>
    </Card>
    <Text style={[common.label, { marginTop: 18 }]}>{g(lang, "support").toUpperCase()}</Text>
    <Card>
      <Text style={common.muted}>{g(lang, "rateSub")}</Text>
      <Pressable onPress={() => void openRating("game")} accessibilityRole="button" style={styles.cta}><Text style={styles.ctaText}><Glyph k="star" size={16} /> {g(lang, "rate")}</Text></Pressable>
      <Pressable onPress={() => void shareApp(lang, "game")} accessibilityRole="button" style={[common.textButton, { marginTop: 10 }]}><Text style={styles.link}>{g(lang, "share")}</Text></Pressable>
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
  back: { paddingHorizontal: 16, paddingVertical: 10 },
  backText: { color: colors.gold, fontSize: 16, fontWeight: "700" },
  pageTitle: { color: "#fff6e0", fontSize: 26, fontWeight: "800", marginBottom: 6, ...TITLE },
  onBanner: { marginBottom: 0, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: "#2c2140" },
  rowFirst: { borderTopWidth: 0 },
  rank: { color: colors.muted, width: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  rowMe: { backgroundColor: "#2a2416", borderRadius: 8, paddingHorizontal: 4 },
  band: { color: colors.ink, backgroundColor: colors.gold, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, fontSize: 11, fontWeight: "900", overflow: "hidden" },
  rowHero: { width: 32, height: 32 },
  name: { color: colors.text, fontWeight: "700" },
  small: { color: colors.muted, fontSize: 12 },
  score: { color: colors.text, fontWeight: "800", minWidth: 60, textAlign: "right", fontVariant: ["tabular-nums"] },
  cta: { backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 12 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 16 },
  link: { color: colors.gold, fontWeight: "700" },
  setting: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 10 },
  settingText: { color: colors.text, fontWeight: "700", flexShrink: 1 },
  gift: { backgroundColor: "rgba(0,0,0,0.55)", borderColor: colors.gold, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  giftText: { color: "#ffcf8a", fontWeight: "800", textAlign: "center" },
  whatsNew: { marginBottom: 10, borderColor: colors.gold, borderWidth: 1 },
  whatsNewLine: { color: colors.text, fontSize: 13, marginTop: 4, lineHeight: 18 },
  askTitle: { color: "#fff6e0", fontWeight: "800", fontSize: 16, marginBottom: 4 }
});
