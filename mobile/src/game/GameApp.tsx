import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Image, ImageBackground, Linking, Platform, Pressable, StyleSheet, Text, ToastAndroid, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayTab } from "../play/PlayTab";
import { CryptDoor } from "./CryptDoor";
import { music } from "../play/sound";
import { warmGame, warmShop } from "../play/skiaReady";
import { loadPrefs, readSoundOn } from "../play/save";
import { ARENAS, BOSSES, ENGINE_VERSION, HEROES, type HeroId, createDailyRun, dailySeed, dayKey, nextDayAt, omenDef, previousDay } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { GAME_FONT, HAS_GAME_FONT, TITLE } from "../play/font";
import { useFonts } from "expo-font";
import { GameSignIn } from "./GameSignIn";
import { WorldPage } from "./WorldPage";
import { SettingsPage } from "./SettingsPage";
import { doubleBackToExit, setBackFallback, useBack } from "../useBack";
import { countSession } from "../review";
import { useGuild } from "../useGuild";
import { colors } from "../ui";
import { CampaignPage } from "../campaign/CampaignPage";
import { readCampaign, showSet } from "../campaign/save";
import type { CampaignSave } from "../campaign/progress";
import { readAccount, writeAccount, type Account } from "../campaign/account";
import { payStreak } from "./streakRewards";
import { claimDaily, giftsOpen, type Given } from "./dailyGifts";
import { DailySheet } from "./DailySheet";
import { lockAccount } from "./seasonRun";
import { HomeScreen } from "./HomeScreen";
import { GoldButton, Panel, say, type Medallion } from "./gameKit";
import { CRYPT_SCENE, HEADLINER_ART } from "./eventScenes";
import { FightsPage } from "./FightsPage";
import { ShopPage } from "./ShopPage";
import { RacePage } from "./RacePage";
import { rw } from "./race";
import { useRace } from "./useRace";
import { SHOP_ART } from "./shopArt";
import type { Outfit } from "./shop";
import { shinies } from "./shinies";
import { useShinies } from "./useShinies";
import { SHOP_OPEN } from "./shopOpen";
import { sh } from "./shopWords";
import { syncPlayGames } from "./playGames";
import { onCryptReminderOpened, readReminderChoice, setReminderChoice, syncCryptReminders } from "./cryptNotify";
import { DEFAULT_REMINDER_HOUR, type ReminderHour } from "./cryptReminders";
import { readCryptDays } from "../play/save";
import { countOpen, flushCounts } from "./playCounter";
import { readWhatsNew, seeWhatsNew, whatsNewLines, type WhatsNewEntry } from "./whatsNew";

type CampaignStart = "go" | "first" | "continue" | "road" | "hall" | "heroes";
import { CoopPage } from "../coop/CoopPage";
import { EndlessPage } from "./EndlessPage";
import { FriendsPage } from "../online/FriendsPage";
import type { Nav } from "./NavBar";
import { friendCodeFromUrl, isEventLink, pageFromUrl } from "../online/friendLink";
import { InviteBanner } from "../online/InviteBanner";
import { useLink } from "../online/shared";
import { restore, snapshot } from "../online/cloud";
import { fetchWorld, type WorldView } from "./world";
import { friendNames } from "./boards";
import { GuildedClient } from "../api";
import { parseDaily, type DailyView } from "../play/daily";
import { g } from "./words";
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
import { DRAGONFIRE, shownOutfit, titleName, wearDragonfire } from "./cosmetics";
import { PaintedPlate } from "./Nameplate";
import { skinHero } from "./skins";
import { useSignupNews } from "../ads/useSignupReward";
import { hubFestivals } from "./events";
import { loadCalendar, syncCalendar } from "./calendarSync";
import { gameDay, gameNow, justOpened, unlocked, type UnlockDef } from "./unlocks";
import { readOpenedSeen, seeOpened } from "./openedSeen";
import { ew } from "./eventWords";
import { GLYPHS, Glyph } from "../play/Glyph";

// Trash Pull, the standalone Daily Dungeon Run game (APP_VARIANT=game in app.config.js, docs/plans/DAILY_DUNGEON_RUN.md
// section 9). Phase 2: its own home (logo, today's crypt, the world board, settings with the Guilded guild sign-in), with
// the campaign and co-op shown as coming. The crypt itself is the same Play screen as Guilded's Play tab, so a scored run
// made here lands on the same guild board, and both apps feed the world board.
type Page = "home" | "daily" | "campaign" | "coop" | "world" | "settings" | "signIn" | "friends" | "endless" | "season" | "codex" | "fights" | "shop" | "race" | `event:${string}` | "festival";
/** The pages painted from edge to edge, with their own way back: they keep clear of the phone's bars themselves. */
const PAINTED: ReadonlySet<Page> = new Set<Page>(["home", "festival", "campaign", "daily", "endless", "coop", "friends", "world", "settings", "signIn", "season", "codex", "fights", "shop", "race"]);

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const LOGO = { en: require("../../assets/game/logo-en.png"), fr: require("../../assets/game/logo-fr.png") };
// Painted textures for the menus (same hand-painted style as the game): carved slate behind every page, leather on buttons.
const SLATE = require("../../assets/play/ui-slate.jpg");
const MENU_ART = {
  world: require("../../assets/play/banners/hollowcrown.jpg"),
  coop: require("../../assets/play/banners/page-coop.jpg"),
  endless: require("../../assets/play/banners/page-endless.jpg"),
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
    void Promise.all([readCampaign(), readAccount(), readCryptDays()]).then(async ([shown, before, days]) => {
      // no Hardcore hero alive: the home goes back to the usual ones
      const empty = !!shown.hc && !Object.keys(shown.heroes).length, s = empty ? await readCampaign("main") : shown;
      if (empty) await showSet("main");
      // 1.1: a crypt streak of 3, 7, 14 and 30 days pays embers once per streak
      const { account: a, paid } = payStreak(before, days, dayKey(gameNow()), previousDay);
      if (paid.length) await writeAccount(a);
      void readCampaign("main").then((main) => syncPlayGames(main, a));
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
  const wearGift = () => void lockAccount(async () => { const a = await readAccount(); wearDragonfire(a); await writeAccount(a); setAccount(a); });
  // Crypt reminders (1.1): planned again each time Home comes back, so a crypt just finished drops today's reminder.
  useEffect(() => { if (page === "home") void syncCryptReminders(guild.lang); }, [page, guild.lang]);
  // Tapping a crypt reminder opens today's crypt.
  useEffect(() => onCryptReminderOpened(() => setPage("daily")), []);
  const openCampaign = (how: CampaignStart) => { setStart(how); setPage("campaign"); };
  const { lang } = guild;
  // the online hub opens with the game: friends see me online, invites arrive on any page
  const link = useLink();
  useShinies(link, setAccount);
  useRace(link, setAccount);
  const race = link.race, racer = race && HEROES.find((h) => h.id === race.hero), triesLeft = race ? race.max - race.tries : 0;
  const raceDoor = link.raceOpen ? { label: rw(lang, "title"), onPress: () => setPage("race"),
    sub: !race || !racer ? rw(lang, "doorPlain") : triesLeft ? rw(lang, "door", { hero: racer.name[lang], n: triesLeft }) : rw(lang, "doorDone", { total: race.total.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA") }) } : null;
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
    void readCampaign("main").then(async (s) => {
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
  useBack(page !== "home", () => setPage(page === "signIn" ? "settings" : page === "race" ? "daily" : "home"));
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

  // once the home has settled: the fight's big pictures and its forty sound players, so the first fight opens at once
  useEffect(() => { const t = setTimeout(() => { void warmGame().catch(() => undefined); }, 2500); return () => clearTimeout(t); }, []);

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

  // the bar on every main page (the campaign turns its own three pages itself, and keeps the hero chosen there)
  const nav: Nav = { friends: online, requests, go: (where) => { setStart(undefined); setFriendCode(undefined); if (where === "fights" || where === "friends") setPage(where); else openCampaign(where); } };

  let body;
  if (page === "daily") body = <PlayTab lang={lang} guild={guild} friends={friendSet} wear={(h) => shownOutfit(account, h)} race={raceDoor} door={CryptDoor} onExit={() => setPage("home")} />;
  else if (page === "campaign") body = <CampaignPage key={start ?? "map"} lang={lang} start={start} {...(homeHero ? { startHero: homeHero } : {})} nav={{ ...nav, go: (where) => { setHomeHero(null); nav.go(where); } }} onExit={() => { setStart(undefined); setPage("home"); }} />;
  else if (page === "endless") body = <EndlessPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "race") body = <RacePage lang={lang} wear={(h) => shownOutfit(account, h)} onExit={() => setPage("daily")} />;
  else if (page === "season") body = <SeasonPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "shop") body = <ShopPage lang={lang} hero={homeHero ?? save?.hero ?? "warrior"} onExit={() => setPage("home")} onTry={(hero) => { setHomeHero(hero); openCampaign("go"); }} />;
  else if (page === "codex") body = <CodexPage lang={lang} onExit={() => setPage("home")} />;
  else if (page === "festival") body = <EventPage key={festival ?? "event"} lang={lang} id={festival ?? ""} onExit={() => setPage("home")}
    onPlay={(where) => { if (where === "campaign") openCampaign(save && Object.keys(save.heroes).length ? "continue" : "first"); else setPage(where); }} />;
  else if (page.startsWith("event:") && eventById(page.slice(6))) body = <WinterEventPage key={page} lang={lang} def={eventById(page.slice(6))!} onExit={() => setPage("home")} />;
  else if (page === "coop") body = <CoopPage key={joinCode ?? "coop"} lang={lang} joinCode={joinCode} onExit={() => { setJoinCode(undefined); setPage("home"); }} />;
  else if (page === "friends") body = <FriendsPage key={friendCode ?? "friends"} lang={lang} initialCode={friendCode} nav={nav} onExit={() => { setFriendCode(undefined); setPage("home"); }} onJoin={joinParty} />;
  else if (page === "world") body = <WorldPage lang={lang} world={world} reload={async () => { await Promise.all([loadWorld(), loadGuildBoard()]); }} friends={friendSet} guildBoard={boardGuild ? guildBoard : null} linked={!!boardGuild} onExit={() => setPage("home")} />;
  else if (page === "signIn") body = <GameSignIn lang={lang} onExit={() => setPage("settings")} originDraft={guild.originDraft} setOriginDraft={guild.setOriginDraft} defaultOrigin={origin}
    onSession={(session) => { guild.acceptSession(session); setPage("settings"); }} onPreview={() => { guild.startPreview(); setPage("home"); }} />;
  else if (page === "settings") body = <SettingsPage guild={guild} openSignIn={() => setPage("signIn")} onExit={() => setPage("home")} />;
  else body = <Home wearGift={wearGift} opened={opened} dropOpened={() => { if (opened) void seeOpened(opened.id); setOpened(null); }} openFestival={(id) => { setFestival(id); setPage("festival"); }} whatsNew={whatsNew} dropWhatsNew={dropWhatsNew} onGifts={() => setSheet({ given: null })} gift={streakGift} dropGift={() => setStreakGift(null)} lang={lang} world={world} reload={loadWorld} go={setPage} save={save} account={account} openCampaign={openCampaign} homeHero={homeHero} setHomeHero={setHomeHero} fights={page === "fights"} nav={nav} />;

  // the title letters come from the app itself, so this takes a frame or two; a font that fails to load never stops the game
  if (!fontIn && !fontError) return <View style={styles.frame} />;
  // the painted screens reach the edges of the phone and keep clear of its bars themselves
  const full = PAINTED.has(page) || page.startsWith("event:");
  return (
    <ImageBackground source={SLATE} resizeMode="cover" imageStyle={styles.slate} style={[styles.frame, full ? null : { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>{body}</View>
      {page === "home" && sheet && account ? <DailySheet lang={lang} account={account} portrait={PORTRAITS[save?.hero ?? "warrior"] ?? PORTRAITS["warrior"]!} today={gameDay()} given={sheet.given} onClaim={claimToday} onClose={() => setSheet(null)} /> : null}
      {page !== "daily" && page !== "campaign" && page !== "race" ? <InviteBanner lang={lang} onJoin={joinParty} /> : null}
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

function Home({ wearGift, opened, dropOpened, openFestival, whatsNew, dropWhatsNew, onGifts, gift, dropGift, lang, world, reload, go, nav, save, account, openCampaign, homeHero, setHomeHero, fights }: { /** Puts the sign-up gift on. */ wearGift: () => void; homeHero: HeroId | null; setHomeHero: (hero: HeroId) => void; /** The Fights page, not the home itself. */ fights: boolean; opened: UnlockDef | null; dropOpened: () => void; openFestival: (id: string) => void; whatsNew: WhatsNewEntry | null; dropWhatsNew: () => void; onGifts: () => void; gift: { days: number; embers: number } | null; dropGift: () => void; lang: "en" | "fr"; world: WorldView | null | undefined; reload: () => Promise<void>; go: (page: Page) => void;
  nav: Nav; save: CampaignSave | null; account: Account | null; openCampaign: (how: CampaignStart) => void }) {
  const dressed = JSON.stringify(shownOutfit(account, homeHero ?? save?.hero ?? "warrior"));
  // the shop's sheets, after the fight's own (warmGame): only for a hero that wears something
  useEffect(() => { if (dressed === "{}") return; const t = setTimeout(() => { void warmShop(JSON.parse(dressed) as Outfit).catch(() => undefined); }, 4000); return () => clearTimeout(t); }, [dressed]);
  const [giftNews, closeGiftNews] = useSignupNews();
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
  if (fights) return <FightsPage lang={lang} scene={CRYPT_SCENE[run.arena] ?? CRYPT_SCENE["crypt"]!} onExit={() => go("home")} reload={reload} banner={banners.map((b) => <EventBanner key={b.key} view={b} />)} nav={nav}
      crypt={{ arena: arena.name[lang], boss: boss.name[lang], ...(omen ? { omen: omen.name[lang] } : {}), art: HEADLINER_ART[boss.id] ?? cryptPortrait, face: !HEADLINER_ART[boss.id], left: left.slice(0, -3), onPress: () => go("daily") }}
      ways={[
        { key: "coop", title: g(lang, "coop"), sub: fresh ? g(lang, "coopNew") : g(lang, "coopSub"), art: MENU_ART.coop, color: "#ff9a3c", onPress: () => go("coop") },
        { key: "endless", title: g(lang, "endless"), sub: g(lang, "endlessSub"), art: MENU_ART.endless, color: "#a06bff", onPress: () => (fresh ? openCampaign("first") : go("endless")) }
      ]}
      more={[
        { key: "world", label: g(lang, "worldTile"), ...(leader ? { sub: leader.name } : {}), art: MENU_ART.world, color: "#ff6a5a", onPress: () => go("world") },
        ...seasonTiles(lang, account, go).map((t) => ({ key: t.key, label: t.title, sub: t.sub, art: t.art, color: t.key === "season" ? "#8fd0ee" : "#d8b45a", hot: !!t.badge, onPress: t.onPress }))
      ]} />;
  const heroId: HeroId = homeHero ?? (save && save.heroes[save.hero] ? save.hero : "warrior");
  const started = !!save?.heroes[heroId];
  const season = seasonTiles(lang, account, go).find((t) => t.key === "season" && t.badge);
  const left1: Medallion[] = [
    ...banners.slice(0, 2).map((b) => ({ key: b.key, label: b.name, sub: (b.when.split(" · ").pop() ?? "").replace("encore ", ""), art: b.art, color: b.color, hot: b.live || !!b.badge, onPress: b.onPress })),
    ...(season ? [{ key: "season", label: season.title, art: season.art, color: "#c08bff", hot: true, onPress: season.onPress }] : [])
  ];
  const right1: Medallion[] = [
    { key: "crypt", label: g(lang, "medalCrypt"), sub: left.slice(0, -3), art: cryptPortrait, color: "#5fd0ff", onPress: () => go("daily") },
    ...(!fresh && account ? [{ key: "gift", label: g(lang, "medalGift"), art: GLYPHS.gift, color: "#ffc94a", hot: waiting, onPress: onGifts }] : []),
    // the shop: only once it has opened (useShinies.ts), never with a red mark
    ...(!fresh && account?.shiny && (SHOP_OPEN || account.shiny.bought > 0) ? [{ key: "shop", label: sh(lang, "title"), sub: `${shinies(account)}`, art: SHOP_ART["scraps"]!, color: "#d99a3a", onPress: () => go("shop") }] : [])
  ];
  // one notice at a time, over the scene: the sign-up gift, a streak's gift, what is new, what just opened, the reminder's question
  const notice = giftNews ? <DragonfireNews lang={lang} hero={heroId} onWear={() => { wearGift(); closeGiftNews(); }} onLater={closeGiftNews} /> : gift ? <Pressable onPress={dropGift} accessibilityRole="button" style={styles.gift}>
    <Text style={styles.giftText}><Glyph k="streak" size={16} /> {g(lang, "streakGift", { n: gift.days, embers: gift.embers })}</Text>
  </Pressable> : whatsNew ? <WhatsNewCard lang={lang} entry={whatsNew} onClose={dropWhatsNew} />
    : opened ? <Notice kicker={ew(lang, "opened")} title={opened.name[lang]} art={GLYPHS.unlock}>
      <Text style={say.body}>{opened.text[lang]}</Text>
      <GoldButton label={ew(lang, "gotIt")} onPress={dropOpened} />
    </Notice> : <ReminderAsk lang={lang} />;
  return <HomeScreen lang={lang} logo={LOGO[lang]} save={save} account={account} heroId={heroId} onHero={setHomeHero}
    onPull={() => { setHomeHero(heroId); openCampaign("go"); }} onSettings={() => go("settings")} onHall={() => openCampaign(fresh ? "heroes" : "hall")}
    nav={{ ...nav, go: (where) => nav.go((where === "road" || where === "hall") && (fresh || !started) ? "heroes" : where) }}
    left={left1} right={right1} notice={notice} />;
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
  const tiles: { key: string; title: string; /** Short enough for under a medallion. */ sub: string; art: number; badge?: string; onPress: () => void }[] = [];
  const cur = currentSeason(today, preview);
  // a season to come shows on the hub for its last two weeks of waiting, so it never crowds a new player's first days
  const open = cur && account ? claimable(account, cur.def, today, preview).length : 0;
  // a season that is over shows only while it still holds something to claim
  if (cur && !(cur.phase === "soon" && daysBetween(today, cur.def.start) > SEASON_TEASE_DAYS) && !(cur.phase === "grace" && !open)) {
    const tier = account ? tierProgress(seasonState(account, cur.def).points).tier : 0;
    const sub = cur.phase === "soon" ? sw(lang, "seasonTileSoon", { date: shortDate(lang, cur.def.start) })
      : cur.phase === "grace" ? shortDate(lang, addDays(cur.def.end, GRACE_DAYS)) : sw(lang, "seasonTileTier", { n: tier });
    tiles.push({ key: "season", title: cur.def.name[lang], sub, art: SEASON_ART[cur.def.zone] ?? MENU_ART.season, badge: open ? String(open) : undefined, onPress: () => go("season") });
  }
  const count = codexCount(account);
  if (unlocked("codex", today)) tiles.push({ key: "codex", title: sw(lang, "codexTile"), sub: `${count.found}/${count.total}`, art: MENU_ART.codex, onPress: () => go("codex") });
  return tiles;
}

/** A notice over the home's scene: a dark panel with the plate's gold edge, its picture and its name in the title's letters. */
function Notice({ kicker, title, art, children }: { kicker?: string; title: string; art?: number; children: ReactNode }) {
  return <Panel color="#ffb52e" style={{ gap: 8, marginBottom: 10 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {art !== undefined ? <Image source={art} style={{ width: 34, height: 34 }} /> : null}
      <View style={{ flex: 1 }}>
        {kicker ? <Text style={styles.kicker}>{kicker.toUpperCase()}</Text> : null}
        <Text style={say.name}>{title}</Text>
      </View>
    </View>
    {children}
  </Panel>;
}

/** Said once, when Google Play has delivered the gift for signing up before the launch (ads/signupReward.ts): what it is, and putting it on. */
function DragonfireNews({ lang, hero, onWear, onLater }: { lang: "en" | "fr"; hero: HeroId; onWear: () => void; onLater: () => void }) {
  const [left, right] = (["warrior", "hunter", "mage"] as const).filter((h) => h !== hero);
  const { width } = useWindowDimensions(), k = Math.min(1, (width - 62) / 368), side = { width: 144 * k, height: 144 * k, marginBottom: 12 };
  return <Notice kicker={sw(lang, "dragonfireKicker")} title={sw(lang, "dragonfireTitle")} art={GLYPHS.gift}>
    <View style={styles.dragonfire}>
      <Image source={skinHero(DRAGONFIRE, left!)} style={[side, { marginRight: -50 * k }]} resizeMode="contain" />
      <Image source={skinHero(DRAGONFIRE, hero)} style={{ width: 174 * k, height: 174 * k, zIndex: 2 }} resizeMode="contain" />
      <Image source={skinHero(DRAGONFIRE, right!)} style={[side, { marginLeft: -44 * k }]} resizeMode="contain" />
    </View>
    <PaintedPlate skin={DRAGONFIRE} back="rgba(38,8,10,0.95)" height={64} style={styles.dragonfirePlate}><Text style={styles.dragonfireTitle} numberOfLines={1} adjustsFontSizeToFit>{titleName(lang, DRAGONFIRE)}</Text></PaintedPlate>
    <Text style={say.body}>{sw(lang, "dragonfireText")}</Text>
    <GoldButton label={sw(lang, "dragonfireWear")} onPress={onWear} />
    <GoldButton quiet label={sw(lang, "dragonfireLater")} onPress={onLater} />
  </Notice>;
}

/** Shown once after an update (whatsNew.ts): the version's highlights and one button to close it for good. */
function WhatsNewCard({ lang, entry, onClose }: { lang: "en" | "fr"; entry: WhatsNewEntry; onClose: () => void }) {
  const { title, lines } = whatsNewLines(entry, lang);
  return <Notice title={title} art={GLYPHS.gift}>
    {lines.map((line) => <Text key={line} style={say.body}>• {line}</Text>)}
    <GoldButton label={g(lang, "whatsNewClose")} onPress={onClose} />
  </Notice>;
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
  return <Notice title={g(lang, "remindAsk")}>
    <Text style={say.body}>{g(lang, "remindAskSub")}</Text>
    <View style={{ flexDirection: "row", gap: 8 }}>
      <GoldButton label={g(lang, "remindYes")} onPress={() => answer(DEFAULT_REMINDER_HOUR)} style={{ flex: 1 }} />
      <GoldButton quiet label={g(lang, "remindNo")} onPress={() => answer(null)} style={{ flex: 1 }} />
    </View>
  </Notice>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: "#0d0814" },
  slate: { opacity: 0.55 },
  gift: { backgroundColor: "rgba(0,0,0,0.55)", borderColor: colors.gold, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  kicker: { color: "#ffd98a", fontSize: 11.5, fontWeight: "900", letterSpacing: 1.2 },
  dragonfire: { flexDirection: "row", justifyContent: "center", alignItems: "flex-end" },
  dragonfirePlate: { alignSelf: "stretch", maxWidth: 300, marginHorizontal: 10, marginVertical: 6 },
  dragonfireTitle: { color: "#ffcf7a", fontSize: 18, fontWeight: "900", ...TITLE },
  giftText: { color: "#ffcf8a", fontWeight: "800", textAlign: "center" },
});
