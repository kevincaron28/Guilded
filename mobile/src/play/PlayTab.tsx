// The Play tab (owner, 6 December 2026): the door of the Daily Dungeon Run (docs/plans/DAILY_DUNGEON_RUN.md, section 7).
// Today's crypt and boss, my streak, the hero, Start or Resume, Practice, and the guild's board of the day and the week.
// Signed out, in the sample guild or offline, the game plays as practice and the board is hidden.
import { readable } from "../play/readable";
import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { ActivityIndicator, ImageBackground, Modal, Pressable, Share, StyleSheet, Text, View, Image } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import type { GuildState } from "../useGuild";
import { ApiError, DailyRunRefused, GuildedClient } from "../api";
import { Card, Screen, SegmentedTabs, colors } from "../ui";
import { common } from "../ui/common";
import { playGamesCrypt } from "../game/playGames";
import { ARENAS, BOSSES, ENGINE_VERSION, HEROES, LEGACY_ENGINE, createDailyRun, dailySeed, dayKey, decodeLog, nextDayAt, omenDef, previousDay, stepsOf, STEPS_PER_SECOND, type HeroId } from "./engine";
import type { Wear } from "./looks";
import { doorState, parseDaily, type DailyView, type DoorState } from "./daily";
import type { GameScreen, Submit } from "./GameScreen";
import { practiceSeed, type SessionInit } from "./session";
import { readCryptStreak, readLastHero, readPracticeBest, readSavedRun, writeLastHero, writePracticeBest } from "./save";
import { PORTRAITS } from "./art";
import { TITLE } from "./font";
import { readCampaign } from "../campaign/save";
import { panel } from "../ui/panel";
import { loadGame } from "./skiaReady";
import { clock, w } from "./words";
import { ROLE_COLOR, playableCharacters, type PlayAs } from "./heroes";
import { parseMeCharacters } from "../me/meData";
import Constants from "expo-constants";
import { sh } from "../game/shopWords";
import { WEEKLY_CHEST, createWeeklyRun, readWeekly, saveWeekly, weekKey, weeklySeed } from "../game/weeklyCrypt";
import { readAccount, writeAccount } from "../campaign/account";
import { lockAccount, weeklyAfterRun } from "../game/seasonRun";
import { CharacterPage } from "../me/CharacterPage";
import { DEFAULT_WEB_ORIGIN } from "../links";
import { BOARD_ROWS, doorShareText, dw, pinMine, playedToday } from "./doorView";
import { bw, nameKey } from "../game/boards";
import { gameNow } from "../game/unlocks";
import { Glyph } from "./Glyph";
import type { CryptDoor } from "../game/CryptDoor";
import { PRESS, rise } from "../game/motion";

/** The weekly crypt is Trash Pull's (1.2), not the Guilded app's Play tab. */
const IS_GAME = Constants.expoConfig?.extra?.["variant"] === "game";
/** Review 23 (22 December 2026): the folded class picker, board portraits, pinned own row, share and player pages are the Guilded app's door only. */
const GUILDED = !IS_GAME;
const WEB_ORIGIN = process.env.EXPO_PUBLIC_GUILDED_WEB_URL ?? DEFAULT_WEB_ORIGIN;

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const FLOORS: Record<string, number> = { crypt: require("../../assets/play/floor-crypt.jpg"), ossuary: require("../../assets/play/floor-ossuary.jpg"), flooded: require("../../assets/play/floor-flooded.jpg") };
/* eslint-enable @typescript-eslint/no-require-imports */

export function PlayTab({ lang, guild, friends, wear, race, onExit, door: Door }: { /** Trash Pull: the weekly race while it is open, in the weekly crypt's place (game/RacePage.tsx). */ race?: { label: string; sub: string; onPress: () => void } | null; lang: Lang; guild?: GuildState; /** Trash Pull: its own painted door (handed in, so the Guilded app does not carry its pictures) and the way back to the home. */ door?: typeof CryptDoor; onExit?: () => void;
  /** Trash Pull 1.4: my friends' names (game/boards.ts friendNames): their rows show first on the guild board. */
  friends?: Set<string>;
  /** What a hero wears from Trash Pull's shop (looks only). */
  wear?: (hero: HeroId) => Wear }) {
  const session = guild?.session ?? null;
  const preview = guild?.preview ?? false;
  const guildId = !preview && session && !session.personal ? session.guildDiscordId : null;
  const client = useMemo(() => (guildId && session ? new GuildedClient(session.apiOrigin, session.companionCredential) : null), [guildId, session]);
  const [view, setView] = useState<DailyView | null>(null);
  const [door, setDoor] = useState<DoorState | null>(null);
  const [loading, setLoading] = useState(true);
  const [hero, setHero] = useState<HeroId>("warrior");
  // play as one of my own characters: their class is the hero, their name is on the unit frame
  const [chars, setChars] = useState<PlayAs[]>([]);
  const [playAs, setPlayAs] = useState<PlayAs | null>(null);
  const [game, setGame] = useState<{ init: SessionInit; key: number; weekly?: string } | null>(null);
  const play = (next: NonNullable<typeof game>) => setGame(wear ? { ...next, init: { ...next.init, wear: wear(next.init.hero) } } : next);
  const [weekly, setWeekly] = useState<{ best: number; chest: boolean; gift: number; shinies: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [best, setBest] = useState(0);
  // the phone's own crypt streak (signed out too), shown when the guild's streak is not
  const [localStreak, setLocalStreak] = useState(0);
  const [boardTab, setBoardTab] = useState<"today" | "week">("today");
  // the class picker folds to one line once a class is chosen (Guilded app)
  const [classOpen, setClassOpen] = useState(false);
  const [openName, setOpenName] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [Game, setGameScreen] = useState<{ screen: typeof GameScreen } | null>(null);
  useEffect(() => { let live = true; void loadGame().then((screen) => { if (live) setGameScreen({ screen }); }).catch(() => {}); return () => { live = false; }; }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setBest(await readPracticeBest());
    if (IS_GAME) { const rec = await readWeekly(weekKey(gameNow())); setWeekly((w0) => ({ best: rec.best, chest: rec.chest, gift: w0?.gift ?? 0, shinies: w0?.shinies ?? 0 })); }
    setLocalStreak((await readCryptStreak(dayKey(gameNow()), previousDay)).current);
    // the class last taken into the crypt: the next crypt is one tap away
    const last = await readLastHero();
    if (last && HEROES.some((h) => h.id === last)) setHero(last as HeroId);
    else if (IS_GAME) { const s = await readCampaign(); if (s.heroes[s.hero]) setHero(s.hero); }
    if (session && !preview) {
      void new GuildedClient(session.apiOrigin, session.companionCredential).meCharacters().then((body) => {
        const list = playableCharacters(parseMeCharacters(body));
        setChars(list);
        setPlayAs((current) => current ?? list[0] ?? null);
        if (list[0]) void readLastHero().then((last) => { if (!last) setHero(list[0]!.hero); });
      }).catch(() => setChars([]));
    }
    if (!client || !guildId) {
      setView(null);
      setDoor({ kind: "practice", why: !session ? "signedOut" : preview ? "sample" : "personal" });
      setLoading(false);
      return;
    }
    let answer: DailyView | null;
    try { answer = parseDaily(await client.dailyRun(guildId, ENGINE_VERSION)); } catch { answer = null; }
    const local = await readSavedRun("daily");
    setView(answer);
    const state = doorState(answer, local && local.guild === guildId && local.day ? { day: local.day, log: local.log, hero: local.hero } : null);
    setDoor(state);
    if (state.kind === "resume" && HEROES.some((h) => h.id === state.hero)) { setHero(state.hero as HeroId); setPlayAs((current) => (current && current.hero === state.hero ? current : null)); }
    setLoading(false);
  }, [client, guildId, session, preview]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const today = view?.day ?? dayKey(new Date(now));
  const dayOfRun = door?.kind === "resume" ? door.day : today;
  const preview0 = useMemo(() => createDailyRun(dailySeed(dayOfRun), "warrior"), [dayOfRun]);
  const omen = preview0.rush ? omenDef(preview0.rush.omen) : undefined;
  const arena = ARENAS.find((a) => a.id === preview0.arena)!;
  const boss = BOSSES.find((b) => b.id === preview0.boss)!;
  const nextAt = view?.nextDayAt ? Date.parse(view.nextDayAt) : nextDayAt(today);
  const left = Math.max(0, Math.floor((nextAt - now) / 1000));
  const leftText = `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const submit: Submit | null = client && guildId ? async (log, final) => {
    const day = game?.init.day ?? today;
    try {
      // the log's own version: a six-minute run begun on the old app (engine 3) still finishes as one
      const engineVersion = decodeLog(log)?.v ?? LEGACY_ENGINE;
      return parseDaily(await client.submitDailyRun({ guild: guildId, day, engineVersion, hero: game?.init.hero ?? hero, log, ...(final ? { final: true } : {}) }));
    } catch (e) {
      if (e instanceof DailyRunRefused) throw e;
      if (e instanceof ApiError && e.status === 0) return null;
      return null;
    }
  } : null;

  const startDaily = () => {
    if (!door) return;
    void writeLastHero(hero);
    try {
      if (door.kind === "start") play({ key: Date.now(), init: { mode: "daily", seed: dailySeed(today), day: today, hero, ghosts: view?.day === today ? view.ghosts : [] } });
      else if (door.kind === "resume") play({ key: Date.now(), init: { mode: "daily", seed: dailySeed(door.day), day: door.day, hero: door.hero as HeroId, log: door.log, ghosts: view?.day === door.day ? view.ghosts : [] } });
    } catch { setError(w(lang, "couldNotResume")); }
  };
  const startPractice = () => { void writeLastHero(hero); play({ key: Date.now(), init: { mode: "practice", seed: practiceSeed(), day: null, hero } }); };
  const startWeekly = () => {
    void writeLastHero(hero);
    const week = weekKey(gameNow());
    play({ key: Date.now(), weekly: week, init: { mode: "practice", seed: weeklySeed(week), day: null, hero, run: createWeeklyRun(week, hero) } });
  };
  const finishWeekly = (week: string, score: number) => {
    // one account write at a time (the result screen saves season points and codex finds at the same moment); then the
    // season's weekly share (1.3: more for the week's first finished run; nothing in the Guilded app)
    void lockAccount(() => saveWeekly(week, score, readAccount, writeAccount)).then(({ best: b, embers, shinies }) => {
      setWeekly({ best: b, chest: true, gift: embers, shinies });
      if (score > 0) void weeklyAfterRun(embers > 0);
    });
  };
  const exitGame = (score?: number) => { setGame(null); void (async () => { if (score && score > best) { await writePracticeBest(score); } await load(); })(); };

  const resumeSeconds = door?.kind === "resume" ? (() => { const log = decodeLog(door.log); return log ? Math.floor(stepsOf(log) / STEPS_PER_SECOND) : 0; })() : 0;
  const daily = door && (door.kind === "start" || door.kind === "resume" || door.kind === "done");
  const why = door?.kind === "practice" ? ({ signedOut: "whySignedOut", sample: "whySample", personal: "whyPersonal", notMember: "whyNotMember", off: "whyOff", offline: "whyOffline", version: "whyVersion", botBehind: "whyBotBehind" } as const)[door.why] : null;

  if (GUILDED && openName) return <Screen onRefresh={() => {}}><CharacterPage lang={lang} origin={WEB_ORIGIN} name={openName} className={null} level={null} onBack={() => setOpenName(null)} backLabel={lang === "fr" ? "Retour" : "Back"} /></Screen>;
  const folded = GUILDED && !classOpen;
  const shareToday = () => {
    if (door?.kind !== "done") return;
    void Share.share({ message: doorShareText(lang, view?.day ?? today, arena.name[lang], door.mine) }).catch(() => {});
  };
  const nameCell = (name: string) => GUILDED
    ? <Pressable onPress={() => setOpenName(name)} accessibilityRole="link" style={{ flex: 1 }}><Text style={styles.name} numberOfLines={1}>{name}</Text></Pressable>
    : <Text style={styles.name} numberOfLines={1}>{name}</Text>;
  const todayPin = pinMine(view?.board ?? [], BOARD_ROWS);
  const weekPin = pinMine(view?.week ?? [], BOARD_ROWS);
  const played = playedToday(lang, view?.board.length ?? 0);
  const todayRow = (r: DailyView["board"][number], i: number) => <View key={`${r.name}-${i}`} style={[styles.row, r.me && styles.rowMe]}>
    <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
    {GUILDED && r.hero && PORTRAITS[r.hero] ? <Image source={PORTRAITS[r.hero]} style={styles.rowImg} accessibilityLabel={HEROES.find((h) => h.id === r.hero)?.name[lang] ?? r.hero} /> : null}
    {nameCell(r.name)}
    {r.won ? <Glyph k="crown" size={16} /> : null}
    <Text style={styles.small}>{clock(r.seconds)}</Text>
    <Text style={styles.score}>{r.score.toLocaleString()}</Text>
  </View>;
  const weekRow = (r: DailyView["week"][number], i: number) => <View key={`${r.name}-${i}`} style={[styles.row, r.me && styles.rowMe]}>
    <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
    {nameCell(r.name)}
    <Text style={styles.small}>{w(lang, "runs", { n: r.runs })}</Text>
    <Text style={styles.score}>{r.total.toLocaleString()}</Text>
  </View>;
  // 1.4 (game only): friends on the guild board first, with their place on it, then the whole board
  const friendsOn = <T extends { name: string }>(rows: T[]) => (IS_GAME && friends?.size ? rows.map((r, i) => ({ r, i })).filter((x) => friends.has(nameKey(x.r.name))) : []);
  const friendsToday = friendsOn(view?.board ?? []), friendsWeek = friendsOn(view?.week ?? []);
  const friendRows = boardTab === "today" ? friendsToday.map((x) => todayRow(x.r, x.i)) : friendsWeek.map((x) => weekRow(x.r, x.i));
  const pinned = (rows: ReactElement | null) => rows ? <><Text style={[common.muted, styles.pinLabel]}>{dw(lang, "yourPlace").toUpperCase()}</Text>{rows}</> : null;

  const boards = view?.member ? <View style={{ marginTop: 18 }}>
        <SegmentedTabs value={boardTab} onChange={setBoardTab} options={[{ value: "today", label: w(lang, "boardToday") }, { value: "week", label: w(lang, "boardWeek") }]} />
        <Card style={{ marginTop: 10 }}>
          {boardTab === "today" && GUILDED && played ? <Text style={[common.muted, styles.played]}>{played}</Text> : null}
          {friendRows.length ? <><Text style={[common.muted, styles.pinLabel]}>{bw(lang, "friends").toUpperCase()}</Text><View>{friendRows}</View><Text style={[common.muted, styles.pinLabel]}>{bw(lang, "guild").toUpperCase()}</Text></> : null}
          {boardTab === "today"
            ? (view.board.length ? <>{(GUILDED ? todayPin.top : view.board.slice(0, BOARD_ROWS)).map(todayRow)}{GUILDED && todayPin.mine ? pinned(todayRow(todayPin.mine.row, todayPin.mine.rank - 1)) : null}</> : <Text style={common.muted}>{w(lang, "boardEmpty")}</Text>)
            : view.week.length ? <>{(GUILDED ? weekPin.top : view.week.slice(0, BOARD_ROWS)).map(weekRow)}{GUILDED && weekPin.mine ? pinned(weekRow(weekPin.mine.row, weekPin.mine.rank - 1)) : null}</> : <Text style={common.muted}>{w(lang, "boardEmpty")}</Text>}
        </Card>
      </View> : null;
  const fight = <Modal visible={game !== null} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {game && Game ? <Game.screen key={game.key} lang={lang} init={game.init} guild={guildId} submit={game.init.mode === "daily" ? submit : null}
        practiceBest={game.weekly ? (weekly?.best ?? 0) : best} playerName={playAs && playAs.hero === game.init.hero ? playAs.name : null} onExit={() => exitGame()}
        onPracticeAgain={() => { const again = game.weekly ? startWeekly : startPractice; setGame(null); setTimeout(again, 50); }}
        onScore={(score) => {
          if (game.weekly) { finishWeekly(game.weekly, score); return; }
          if (game.init.mode === "practice" && score > best) { setBest(score); void writePracticeBest(score); }
          void playGamesCrypt(score, game.init.mode === "daily");
        }} /> : null}
    </Modal>;

  // the game's own door: the same rules, on a painted page
  if (Door && onExit) {
    const played = door?.kind === "start" || door?.kind === "resume";
    const practice = { key: "practice", label: w(lang, "practice"), sub: best ? w(lang, "practiceBest", { score: best.toLocaleString() }) : w(lang, "practiceShort"), onPress: startPractice };
    return <View style={{ flex: 1 }}>
      <Door lang={lang} onExit={onExit} onRefresh={load} arena={{ id: arena.id, name: arena.name[lang] }} boss={{ id: boss.id, name: boss.name[lang] }} omen={omen ? { name: omen.name[lang], text: omen.text[lang] } : undefined} left={leftText} loading={loading}
        streak={view && view.member && view.streak.current > 0 ? w(lang, "streak", { n: view.streak.current }) : localStreak > 0 ? w(lang, "playStreak", { n: localStreak }) : null}
        hero={hero} onHero={(id) => { setHero(id); setPlayAs(null); }} locked={door?.kind === "resume"} chars={chars} playAs={playAs} onPlayAs={(ch) => { setPlayAs(ch); setHero(ch.hero); }}
        main={door?.kind === "resume" ? { label: w(lang, "resume"), sub: w(lang, "resumeAt", { time: clock(resumeSeconds) }), onPress: startDaily } : door?.kind === "start" ? { label: w(lang, "start"), sub: w(lang, "oneRun"), onPress: startDaily } : practice}
        second={[...(played ? [practice] : []), ...(race ? [{ key: "race", ...race }] : weekly ? [{ key: "weekly", label: w(lang, "weekly"), onPress: startWeekly, sub: weekly.gift ? `${weekly.shinies ? `${sh(lang, "gain", { n: weekly.shinies })}. ` : ""}${w(lang, "weeklyGift", { embers: weekly.gift })}` : weekly.chest ? w(lang, "weeklyBest", { score: weekly.best.toLocaleString() }) : w(lang, "weeklyNote", { embers: WEEKLY_CHEST }) }] : [])]}
        note={why ? w(lang, why) : null} error={error}
        done={door?.kind === "done" ? <Card><Text style={common.heroTitle}>{w(lang, "doneToday")}</Text><Text style={styles.big}>{w(lang, "yourScore", { score: door.mine.score.toLocaleString() })}</Text>
          <Text style={common.muted}>{clock(door.mine.seconds)} · {door.mine.kills} {w(lang, "kills").toLowerCase()}{door.mine.won ? ` · ${w(lang, "bossDown")}` : ""}</Text></Card> : null}
        board={boards} />
      {fight}
    </View>;
  }

  return <Screen onRefresh={load}>
    <Animated.View entering={FadeIn.duration(300)}>
      <ImageBackground source={FLOORS[arena.id]} imageStyle={styles.headImage} style={styles.head} resizeMode="repeat">
        <View style={styles.headShade} />
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{w(lang, "title").toUpperCase()}</Text>
            <Text style={styles.arena}>{arena.name[lang]}</Text>
            <Text style={styles.bossLine}>{w(lang, "boss")}: <Text style={{ color: "#ffcfa0" }}>{boss.name[lang]}</Text></Text>
            <Text style={styles.timer}>{w(lang, "newCryptIn", { time: leftText })}</Text>
          </View>
          <Image source={PORTRAITS[boss.id]} style={styles.bossImg} />
        </View>
        {omen ? <View style={styles.omen}>
          <Text style={styles.omenKicker}>{w(lang, "omen").toUpperCase()}</Text>
          <Text style={styles.omenName}>{omen.name[lang]}</Text>
          <Text style={styles.omenText}>{omen.text[lang]}</Text>
          <Text style={styles.rushLine}>{w(lang, "rushLine")}</Text>
        </View> : null}
        {view && view.member && view.streak.current > 0 ? <View style={styles.streak}>
          <Glyph k="streak" size={24} />
          <Text style={styles.streakText}>{w(lang, "streak", { n: view.streak.current })}</Text>
          <Text style={styles.streakBest}>{w(lang, "bestStreak", { n: view.streak.best })}</Text>
        </View> : localStreak > 0 ? <View style={styles.streak}>
          <Glyph k="streak" size={24} />
          <Text style={styles.streakText}>{w(lang, "playStreak", { n: localStreak })}</Text>
        </View> : null}
      </ImageBackground>
    </Animated.View>

    {loading ? <ActivityIndicator color={colors.gold} style={{ marginTop: 24 }} /> : <>
      {folded ? (() => { const h = HEROES.find((x) => x.id === hero)!; return <Pressable onPress={() => setClassOpen(true)} accessibilityRole="button" accessibilityLabel={`${playAs ? `${playAs.name}, ` : ""}${h.name[lang]}. ${dw(lang, "changeClass")}`}
        style={({ pressed }) => [styles.fold, pressed && { transform: [{ scale: PRESS }] }]}>
        <Image source={PORTRAITS[h.id]} style={styles.charImg} />
        <Text style={[styles.charName, { color: readable(h.color), flex: 1 }]} numberOfLines={1}>{playAs ? `${playAs.name} · ` : ""}{h.name[lang]}</Text>
        <Text style={styles.foldLink}>{dw(lang, "changeClass")}</Text>
      </Pressable>; })() : null}
      {!folded && chars.length ? <>
        <Text style={common.label}>{w(lang, "playAs").toUpperCase()}</Text>
        <View style={styles.chars}>
          {chars.slice(0, 6).map((c) => {
            const def = HEROES.find((h) => h.id === c.hero)!;
            const on = playAs?.id === c.id;
            const locked = door?.kind === "resume" && c.hero !== hero;
            return <Pressable key={c.id} disabled={locked} onPress={() => { setPlayAs(c); setHero(c.hero); if (GUILDED) setClassOpen(false); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.char, on && styles.charOn, locked && { opacity: 0.35 }, pressed && { transform: [{ scale: PRESS }] }]}>
              <Image source={PORTRAITS[c.hero]} style={styles.charImg} />
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.charName, { color: readable(def.color) }]} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.charSub} numberOfLines={1}>{c.level ? `${w(lang, "levelN", { n: c.level })} ` : ""}{def.name[lang]}</Text>
              </View>
            </Pressable>;
          })}
        </View>
      </> : null}
      {!folded ? <><Text style={common.label}>{(chars.length ? w(lang, "orClass") : w(lang, "chooseHero")).toUpperCase()}</Text>
      <View style={styles.heroes}>
        {HEROES.map((h, i) => {
          const on = hero === h.id && !playAs;
          const locked = door?.kind === "resume" && h.id !== hero;
          return <Animated.View key={h.id} entering={rise(40 * i)} style={styles.heroCell}>
            <Pressable onPress={() => { if (locked) return; setHero(h.id); setPlayAs(null); if (GUILDED) setClassOpen(false); }} disabled={locked} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.hero, on && styles.heroOn, hero === h.id && playAs ? { borderColor: h.color } : null, locked && { opacity: 0.35 }, pressed && { transform: [{ scale: PRESS }] }]}>
              <Image source={PORTRAITS[h.id]} style={styles.heroImg} />
              <Text style={[styles.heroName, { color: readable(h.color) }]} numberOfLines={1}>{h.name[lang]}</Text>
              <Text style={[styles.heroRole, { color: ROLE_COLOR[h.role] }]}><Glyph k={h.role} size={14} /> {w(lang, h.role)}</Text>
            </Pressable>
          </Animated.View>;
        })}
      </View></> : null}
      {(() => { const h = HEROES.find((x) => x.id === hero)!; return <View style={styles.gift}>
        <Text style={[styles.giftName, { color: readable(h.color) }]}>{playAs ? `${playAs.name} · ` : ""}{h.name[lang]}</Text>
        <Text style={styles.giftText}>{h.gift[lang]}</Text>
        <Text style={styles.heroHp}><Glyph k="heart" size={14} /> {h.hp}</Text>
      </View>; })()}

      {door?.kind === "done" ? <Card style={{ marginTop: 16 }}>
        <Text style={common.heroTitle}>{w(lang, "doneToday")}</Text>
        <Text style={styles.big}>{w(lang, "yourScore", { score: door.mine.score.toLocaleString() })}</Text>
        <Text style={common.muted}>{clock(door.mine.seconds)} · {door.mine.kills} {w(lang, "kills").toLowerCase()}{door.mine.won ? ` · ${w(lang, "bossDown")}` : ""}</Text>
        {GUILDED ? <Pressable onPress={shareToday} accessibilityRole="button" style={({ pressed }) => [styles.shareBtn, pressed && { opacity: 0.7 }]}><Text style={styles.shareText}>{dw(lang, "shareToday")}</Text></Pressable> : null}
      </Card> : null}
      {door?.kind === "start" || door?.kind === "resume" ? <>
        <Pressable onPress={startDaily} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && { transform: [{ scale: PRESS }] }]}>
          <Text style={styles.ctaText}>{door.kind === "start" ? w(lang, "start") : w(lang, "resume")}</Text>
          {door.kind === "resume" ? <Text style={styles.ctaSub}>{w(lang, "resumeAt", { time: clock(resumeSeconds) })}</Text> : null}
        </Pressable>
        {door.kind === "start" ? <Text style={[common.muted, { textAlign: "center" }]}>{w(lang, "oneRun")}</Text> : null}
      </> : null}
      {why ? <Text style={[common.muted, { marginTop: 14 }]}>{w(lang, why)}</Text> : null}
      {error ? <Text style={common.error}>{error}</Text> : null}

      <Pressable onPress={startPractice} accessibilityRole="button" style={({ pressed }) => [daily ? styles.practice : styles.cta, pressed && { transform: [{ scale: PRESS }] }]}>
        <Text style={daily ? styles.practiceText : styles.ctaText}>{w(lang, "practice")}</Text>
        <Text style={daily ? styles.practiceSub : styles.ctaSub}>{best ? w(lang, "practiceBest", { score: best.toLocaleString() }) : w(lang, "practiceNote")}</Text>
      </Pressable>

      {IS_GAME && weekly ? <Pressable onPress={startWeekly} accessibilityRole="button" style={({ pressed }) => [styles.practice, styles.weekly, pressed && { transform: [{ scale: PRESS }] }]}>
        <Text style={styles.practiceText}>{w(lang, "weekly")}</Text>
        <Text style={styles.practiceSub}>{weekly.gift ? `${weekly.shinies ? `${sh(lang, "gain", { n: weekly.shinies })}. ` : ""}${w(lang, "weeklyGift", { embers: weekly.gift })}` : weekly.chest ? w(lang, "weeklyBest", { score: weekly.best.toLocaleString() }) : w(lang, "weeklyNote", { embers: WEEKLY_CHEST })}</Text>
      </Pressable> : null}

      {boards}
    </>}

    {fight}
  </Screen>;
}

const styles = StyleSheet.create({
  head: { borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#5a4a28", padding: 16, marginTop: 4 },
  headImage: { opacity: 0.55 },
  headShade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(6,6,10,0.55)" },
  headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  kicker: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800" },
  arena: { color: "#fff6e0", fontSize: 26, fontWeight: "800", marginTop: 4, ...TITLE },
  bossLine: { color: "#d6cfbf", fontSize: 14, marginTop: 4 },
  timer: { color: colors.muted, fontSize: 12, marginTop: 8, fontVariant: ["tabular-nums"] },
  bossImg: { width: 92, height: 92 },
  omen: { marginTop: 12, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "rgba(60,10,20,0.55)", borderWidth: 1, borderColor: "#7a3a2a" },
  omenKicker: { color: "#e8a07a", fontSize: 10, letterSpacing: 2, fontWeight: "800" },
  omenName: { color: "#ffd7b0", fontSize: 18, fontWeight: "800", marginTop: 1, ...TITLE },
  omenText: { color: "#e6dccb", fontSize: 13, marginTop: 1 },
  rushLine: { color: colors.muted, fontSize: 12, marginTop: 6 },
  streak: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, backgroundColor: "rgba(0,0,0,0.4)", alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  streakText: { color: "#ffcf8a", fontWeight: "800" },
  streakBest: { color: colors.muted, fontSize: 12 },
  heroes: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  heroCell: { width: "31.5%" },
  hero: { alignItems: "center", borderRadius: 14, borderWidth: 1.5, borderColor: panel.line, backgroundColor: panel.fill, paddingVertical: 8, paddingHorizontal: 4 },
  heroOn: { borderColor: colors.gold, backgroundColor: "#211c10" },
  heroImg: { width: 58, height: 58 },
  heroName: { fontWeight: "800", fontSize: 14, marginTop: 2, ...TITLE },
  heroRole: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6, marginTop: 1, textTransform: "uppercase" },
  heroHp: { color: "#e88a7a", fontSize: 12, fontWeight: "700", marginTop: 4 },
  gift: { marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: panel.line, backgroundColor: panel.fill, padding: 12 },
  giftName: { fontWeight: "800", fontSize: 15, ...TITLE },
  giftText: { color: colors.muted, fontSize: 13, marginTop: 2 },
  chars: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8, marginBottom: 6 },
  char: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1.5, borderColor: panel.line, backgroundColor: panel.fill, paddingVertical: 6, paddingHorizontal: 8, width: "48.5%" },
  charOn: { borderColor: colors.gold, backgroundColor: "#211c10" },
  charImg: { width: 40, height: 40 },
  charName: { fontWeight: "800", fontSize: 15 },
  charSub: { color: colors.muted, fontSize: 11 },
  cta: { backgroundColor: colors.gold, borderRadius: 14, minHeight: 60, alignItems: "center", justifyContent: "center", marginTop: 18, paddingVertical: 10, shadowColor: colors.gold, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6 },
  ctaText: { color: colors.ink, fontWeight: "900", fontSize: 18, ...TITLE },
  ctaSub: { color: "#3a2e12", fontSize: 12, marginTop: 2, textAlign: "center", paddingHorizontal: 14 },
  practice: { borderWidth: 1, borderColor: "#5a4a28", borderRadius: 14, minHeight: 56, alignItems: "center", justifyContent: "center", marginTop: 12, paddingVertical: 8 },
  weekly: { borderColor: "#7a3b2a", backgroundColor: "rgba(60,14,8,0.35)" },
  practiceText: { color: colors.gold, fontWeight: "800", fontSize: 16 },
  practiceSub: { color: colors.muted, fontSize: 12, marginTop: 2, textAlign: "center", paddingHorizontal: 12 },
  big: { color: colors.gold, fontSize: 22, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: 1, borderColor: panel.line, paddingHorizontal: 4 },
  rowMe: { backgroundColor: "#2a2416", borderRadius: 8 },
  rank: { color: colors.muted, width: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  name: { color: colors.text, flex: 1, fontWeight: "600" },
  small: { color: colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
  rowImg: { width: 22, height: 22 },
  played: { marginBottom: 4 },
  pinLabel: { fontSize: 11, letterSpacing: 1.5, marginTop: 10, marginBottom: 2 },
  fold: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, borderRadius: 12, borderWidth: 1.5, borderColor: panel.line, backgroundColor: panel.fill, paddingVertical: 8, paddingHorizontal: 10 },
  foldLink: { color: colors.gold, fontWeight: "700", fontSize: 13 },
  shareBtn: { marginTop: 10, alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "#5a4a28" },
  shareText: { color: colors.gold, fontWeight: "800", fontSize: 14 },
  score: { color: colors.text, fontWeight: "800", minWidth: 56, textAlign: "right", fontVariant: ["tabular-nums"] }
});
