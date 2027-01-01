// Trash Pull's campaign: the hero roster (one hero per class), the road of eight zones, a zone's nine stages, the stage card,
// the run itself (the same game screen as the daily crypt) with the campaign's own result (stars, experience, gold, loot), and
// the character sheet (gear, bags, the blacksmith, the vendor and talents).
import { countPlay, fightEvents } from "../game/playCounter";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { reviewMoment } from "../review";
import { HEROES, STEPS_PER_SECOND, type HeroId, type RunState } from "../play/engine";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { crowdThin, loadPrefs } from "../play/save";
import { quickPick } from "./quickPick";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import type { SessionInit } from "../play/session";
import { ZONES, stageById } from "./content";
import { ensureCampaignVisuals } from "./visuals";
import { CharacterSheet } from "./CharacterSheet";
import type { Nav } from "../game/NavBar";
import { HeroRoster } from "./HeroRoster";
import { KeyCard, RoadPage, StageCard, ZonePage } from "./RoadPages";
import { Embers, Money, ShinyGain } from "./bits";
import {
  equip, gainXp, heroPower, heroSave, judge, nextStage, reward, stageOpen, stageRun, 
  type CampaignSave, type Reward, type StageResult
} from "./progress";
import { readCampaign, showSet, writeCampaign, type HeroSet } from "./save";
import { bury, hcw, settleHardcore } from "./hardcore";
import { gearTier, itemScore } from "./gear";
import { HERO_LOOK } from "../play/looks";
import { dressHero } from "../game/cosmetics";
import { afterRun, seasonPreview, type SeasonGain } from "../game/seasonRun";
import { finishKeyCup } from "../game/springEvents";
import { seasonGainLine, sw } from "../game/seasonWords";
import { gameDay, gameNow } from "../game/unlocks";
import { grantRun, hallBonus, heatOf, heatRewardPct, readAccount, writeAccount, type Account, type AccountGain } from "./account";
import { HallPage, UnlockRow, unlockName } from "./HallPage";
import { bountyText } from "./bounties";
import { hw } from "./hallWords";
import { c } from "./words";
import { DoubleGoldOffer } from "../ads/RewardOffers";
import { stageTwist } from "./twists";
import { keyTwists, newKeys, settleKey, type KeyOutcome } from "./keys";
import { weekKey } from "../game/weeklyCrypt";
import { useCues } from "../play/sound";
import { firstFightOf, nextGoalOf } from "./firstFight";
import "./loadingArt";
import { DefeatScene, FallCard, LootReveal, VictoryHero, VictoryScene, fallOf, type Fall } from "./ResultParts";

import { MarkLine, SeasonGainLine } from "../game/SeasonGainLine";
import { PRESS, appear } from "../game/motion";

type Page = "heroes" | "map" | "zone" | "character" | "hall";
export interface Finished { stageId: string; heroic: boolean; result: StageResult; reward: Reward; gaveUp: boolean; levelBefore: number; account?: AccountGain;
  /** Trash Pull 1.4: a keyed run's key change and bests (keys.ts). */
  key?: KeyOutcome;
  /** 1.3: season points and codex finds (game/seasonRun.ts). */
  season?: SeasonGain;
  /** Solo: the minute in numbers, for the result's big figures. */
  fight?: { kills: number; pull: number; combo: number };
  /** Solo: what ended a lost fight. */
  fall?: Fall;
  /** A Hardcore hero lost its one life (hardcore.ts). */
  gone?: boolean }

export function CampaignPage({ lang, onExit, start, startHero, nav: toGame }: { lang: Lang; onExit: () => void; /** The game's bar at the bottom (none in the Guilded app). */ nav?: Nav; /** "go": the hero chosen on the home. */ startHero?: HeroId;
  /** "go" = the home's PULL! button: straight into the hero's next fight, and back home after it; "first" = a new player's warrior on
   * the first stage's briefing; "continue" = the last hero's next stage briefing; "road", "hall", "heroes" = those pages. */
  start?: "go" | "first" | "continue" | "road" | "hall" | "heroes" }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [, bump] = useState(0);
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>("heroes");
  const [zoneId, setZoneId] = useState<string>(ZONES[0]!.id);
  const [heroic, setHeroic] = useState(false);
  const [stageCard, setStageCard] = useState<string | null>(null);
  const [keyCard, setKeyCard] = useState<string | null>(null);
  // the run's seed is drawn when the briefing opens, so the briefing can name the stage's twist (twists.ts) before the fight
  const cardSeed = useMemo(() => (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, [stageCard]);
  const [game, setGame] = useState<{ init: SessionInit; key: number; /** The day the fight started, for the dated events. */ day: string; stageId: string; heroic: boolean; title: string; keyLevel?: number } | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [Game, setGameScreen] = useState<{ screen: typeof GameScreen } | null>(null);
  const [tutorial, setTutorial] = useState(false);
  // the home's PULL!: the fight starts as soon as the save, the account and the game are in
  const goNow = useRef(start === "go"), startRef = useRef<(() => void) | null>(null);
  useEffect(() => { void loadPrefs(); }, []);
  useEffect(() => { if (goNow.current && save && account && Game && startRef.current) { goNow.current = false; startRef.current(); } }, [save, account, Game]);

  useEffect(() => { let live = true; void readAccount().then((a) => { if (live) setAccount(a); }); return () => { live = false; }; }, []);
  useEffect(() => { ensureCampaignVisuals(); let live = true; void readCampaign().then((s) => {
    if (!live) return;
    if (start === "go") {
      s.hero = startHero ?? s.hero; heroSave(s, s.hero); void writeCampaign(s);
      setSave(s); setPage("map");
      return;
    }
    // the hero shown on the home is the one its pages open with
    if (startHero && s.heroes[startHero]) s.hero = startHero;
    if (start === "first" && Object.keys(s.heroes).length === 0) {
      const first = ZONES[0]!;
      s.hero = "warrior"; heroSave(s, "warrior"); void writeCampaign(s);
      setSave(s); setZoneId(first.id); setPage("zone"); setStageCard(first.stages[0]!.id);
      return;
    }
    const last = s.heroes[s.hero];
    const next = start === "continue" && last ? nextStage(last) : null;
    const z = next ? stageById(next.id)?.zone : undefined;
    if (next && z) { setSave(s); setZoneId(z.id); setPage("zone"); setStageCard(next.id); return; }
    setSave(s);
    if (start === "hall" && last) setPage("hall");
    else if (start !== "heroes" && last && (start === "continue" || start === "road" || Object.keys(s.heroes).length < 2)) setPage("map");
  }); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; void loadGame().then((screen) => { if (live) setGameScreen({ screen }); }).catch(() => {}); return () => { live = false; }; }, []);

  const changed = useCallback(() => { if (save) { void writeCampaign(save); bump((n) => n + 1); } }, [save]);

  const accountChanged = () => { if (account) { void writeAccount(account); bump((n) => n + 1); } };

  useBack(page === "zone" || page === "character" || stageCard !== null || keyCard !== null, () => {
    if (keyCard) setKeyCard(null);
    else if (stageCard) setStageCard(null);
    else setPage("map");
  });

  if (!save || !account) return <View style={styles.center}><ActivityIndicator color={colors.gold} /></View>;
  const hero = save.hero;
  const h = save.heroes[hero];

  const startStage = (stageId: string, hard: boolean, chosenSeed?: number, keyed = false) => {
    const found = stageById(stageId);
    if (!found) return;
    const hs = heroSave(save, hero);
    const seed = chosenSeed ?? ((Math.floor(Math.random() * 0xffffffff) >>> 0) || 1);
    // 1.1: a new player's very first fight is shorter (firstFight.ts); 1.4: a keyed run is always Heroic, at the key held
    // now, under this week's twists
    const keyLevel = keyed ? (save.keys ?? newKeys()).level : undefined;
    const run = stageRun(hero, hs, stageId, seed, hard || keyed, account,
      keyLevel ? { key: { level: keyLevel, twists: keyTwists(weekKey(gameNow()), keyLevel) }, thin: crowdThin() } : { quick: !hard && !save.hc && firstFightOf(save, stageId), thin: crowdThin() });
    const p = heroPower(hero, hs);
    HERO_LOOK.tier = gearTier(hs.gear); HERO_LOOK.weapon = hs.gear.weapon?.quality ?? -1;
    dressHero(account);
    // a first fight: no hero has a star yet, so the fight explains itself as it goes
    setTutorial(!save.hc && Object.values(save.heroes).every((x) => !x || Object.keys(x.stars).length === 0));
    setStageCard(null);
    setKeyCard(null);
    setFinished(null);
    void countPlay("camp_start");
    setGame({ key: Date.now(), day: gameDay(), stageId, heroic: hard || keyed, ...(keyLevel ? { keyLevel } : {}), title: keyLevel ? `${found.stage.name[lang]} · ${c(lang, "keyLevel", { n: keyLevel })}` : found.stage.name[lang],
      init: { mode: "campaign", seed, day: null, hero, run, secondWind: p.secondWind, chestHeal: p.chestHeal } });
  };

  startRef.current = () => { const p = quickPick(heroSave(save, hero)); startStage(p.stageId, p.heroic); };

  const onFinish = (run: RunState, gaveUp: boolean) => {
    if (!game) return;
    const found = stageById(game.stageId)!;
    const levelBefore = heroSave(save, hero).level;
    const result = gaveUp ? { won: false, stars: 0, timeLeft: 0 } : judge(run, found.stage);
    // the anonymous play counts: read before the reward below writes this fight's stars
    void countPlay(...fightEvents({ won: result.won, zone: ZONES.indexOf(found.zone), stage: found.index, hard: game.heroic, firstEver: !save.hc && Object.values(save.heroes).every((x) => !x || Object.keys(x.stars).length === 0) }));
    const r = reward(save, hero, game.stageId, run, result, game.heroic, game.keyLevel ?? 0);
    // the account: renown and embers for every run; the Hall's and Heat's share of experience and gold
    const heat = heatOf(account.heat);
    const gain = grantRun(account, run, found.stage, result.won, heat);
    const hb = hallBonus(account.hall);
    const extraXp = Math.round((r.xp * (hb.xp + heatRewardPct(heat))) / 100), extraGold = Math.round((r.gold * (hb.gold + heatRewardPct(heat))) / 100);
    if (extraXp) { r.levels += gainXp(heroSave(save, hero), extraXp); r.xp += extraXp; }
    if (extraGold) { save.gold += extraGold; r.gold += extraGold; }
    // a keyed run moves the key and the bests; a new best in the dungeon pays embers to the account
    let keyOut: KeyOutcome | undefined;
    if (game.keyLevel) {
      const settled = settleKey(save.keys ?? newKeys(), game.stageId, game.keyLevel, result.won, result.timeLeft, found.stage.length * STEPS_PER_SECOND, weekKey(gameNow()));
      save.keys = settled.keys; keyOut = settled.outcome;
      if (keyOut.embers) account.embers += keyOut.embers;
      // 1.4: the Key Cup (23 March to 5 April) keeps the best key won, and a key 10 won gives its frame
      finishKeyCup(account, game.keyLevel, result.won, game.day, seasonPreview());
    }
    // 1.3: season points and codex finds
    const season = afterRun(account, run, "stage", result.won, game.day, { event: result.won && game.keyLevel ? { keyWon: game.keyLevel } : {} });
    const gone = settleHardcore(save, hero, account, result.won, game.stageId, game.day);
    changed(); void writeAccount(account);
    setFinished({ gone, stageId: game.stageId, heroic: game.heroic, result, reward: r, gaveUp, levelBefore, account: gain, season, fight: { kills: run.kills + run.elites, pull: run.blitz?.bigPull ?? 0, combo: run.blitz?.best ?? 0 }, ...(result.won || gaveUp ? {} : { fall: fallOf(run) }), ...(keyOut ? { key: keyOut } : {}) });
    // a won stage is a good moment for the one-time Google Play review sheet (review.ts decides; Google may show nothing)
    if (result.won) void reviewMoment();
  };

  const closeGame = () => { setGame(null); setFinished(null); };
  // the other set of heroes (hardcore.ts): each keeps its own bag, gold and road
  const turnTo = (set: HeroSet) => { void (async () => { await showSet(set); const s = await readCampaign(set); setHeroic(false); setSave(s); })(); };

  // the bar turns this page's own three itself; a new player chooses a hero before it shows
  const nav: Nav | undefined = toGame && h ? { ...toGame, go: (where) => { if (where === "fights" || where === "friends") toGame.go(where); else setPage(where === "road" ? "map" : where); } } : undefined;

  let body;
  // from the home straight into the fight: nothing of the campaign's pages shows behind it
  if (start === "go") body = <View style={styles.center}><ActivityIndicator color={colors.gold} /></View>;
  else if (page === "heroes" || !h) {
    body = <HeroRoster key={save.hc ? "hardcore" : "main"} lang={lang} save={save} onSet={turnTo} {...(nav ? { nav } : {})} onChoose={(id) => { save.hero = id; changed(); }} onPick={(id) => { save.hero = id; heroSave(save, id); changed(); setPage("map"); }}
      onContinue={(id, stageId) => { save.hero = id; heroSave(save, id); changed(); const z = stageId ? stageById(stageId)?.zone : undefined; if (z) { setZoneId(z.id); setPage("zone"); setStageCard(stageId); } else setPage("map"); }}
      onGear={(id) => { save.hero = id; heroSave(save, id); changed(); setPage("character"); }} onExit={onExit} />;
  } else if (page === "hall") {
    body = <HallPage lang={lang} account={account} changed={accountChanged} onBack={onExit} {...(nav ? { nav } : {})} />;
  } else if (page === "character") {
    body = <CharacterSheet lang={lang} save={save} hero={hero} changed={changed} onBack={() => setPage("map")} />;
  } else if (page === "zone") {
    const zone = ZONES.find((z) => z.id === zoneId)!;
    body = <ZonePage lang={lang} save={save} hero={hero} zone={zone} heroic={heroic} onBack={() => setPage("map")} onStage={setStageCard} />;
  } else {
    body = <RoadPage lang={lang} save={save} account={account} {...(nav ? { nav } : {})} hero={hero} heroic={heroic} setHeroic={setHeroic} onZone={(id) => { setZoneId(id); setPage("zone"); }}
      onCharacter={() => setPage("character")} onExit={onExit} onStage={setStageCard} onKey={setKeyCard} />;
  }

  // every page is painted from edge to edge and keeps clear of the phone's own bars itself; the wait for a fight does not
  return <View style={[{ flex: 1 }, start !== "go" ? null : { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    {body}
    {keyCard ? <KeyCard lang={lang} save={save} stageId={keyCard} onClose={() => setKeyCard(null)} onStart={() => startStage(keyCard, true, undefined, true)} /> : null}
    {stageCard ? <StageCard lang={lang} save={save} hero={hero} stageId={stageCard} heroic={heroic} twist={stageById(stageCard) ? stageTwist(stageById(stageCard)!.stage, cardSeed) : undefined} onClose={() => setStageCard(null)} onStart={() => startStage(stageCard, heroic, cardSeed)} /> : null}
    <Modal visible={game !== null} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {game && Game ? <Game.screen key={game.key} lang={lang} init={game.init} guild={null} submit={null} practiceBest={0} onExit={closeGame} onPracticeAgain={() => undefined}
        onScore={() => undefined} onFinish={onFinish} heroLevel={heroSave(save, hero).level} title={game.title} tutorial={tutorial} leaveSure={save.hc ? hcw(lang, "leave") : undefined} /> : null}
      {game && finished ? <ResultOverlay lang={lang} save={save} hero={hero} finished={finished} renown={account.renown} onBonusGold={(copper) => { save.gold += copper; changed(); }} onWear={(uid) => { equip(save, hero, uid); changed(); }}
        {...(finished.gone ? { doneOnly: hcw(lang, "back"), gone: true } : {})}
        extra={finished.key ? <KeyResult lang={lang} outcome={finished.key} /> : undefined}
        retryLabel={finished.key ? c(lang, "keyStart", { n: finished.key.after }) : undefined}
        backLabel={start === "go" ? c(lang, "toHome") : undefined}
        onRetry={() => startStage(finished.stageId, finished.heroic, undefined, !!finished.key)}
        onNext={(id) => startStage(id, finished.heroic)}
        onDone={() => { const z = stageById(finished.stageId)?.zone; closeGame(); if (finished.gone) { bury(save); changed(); if (start === "go") onExit(); else setPage("heroes"); return; } if (start === "go") { onExit(); return; } if (z) { setZoneId(z.id); setPage("zone"); } }} /> : null}
    </Modal>
  </View>;
}

/** A keyed run's result: the key up or down, a fast clear, new bests and their embers. */
function KeyResult({ lang, outcome: o }: { lang: Lang; outcome: KeyOutcome }) {
  const up = o.after > o.played, down = o.after < o.played;
  return <Animated.View entering={FadeInUp.delay(1300)} style={[styles.rewardBox, { borderColor: up ? colors.gold : "#3a2c4c" }]}>
    <Text style={styles.rewardLabel}>{c(lang, "keysTitle").toUpperCase()}</Text>
    <Animated.Text entering={appear(1450)} style={[styles.keyBig, { color: up ? "#ffd36a" : down ? "#e0624f" : "#e0d4ee" }]}>
      {up ? c(lang, "keyUp", { a: o.played, b: o.after }) : down ? c(lang, "keyDown", { a: o.played, b: o.after }) : c(lang, "keyKept", { n: o.after })}
    </Animated.Text>
    {o.fast ? <Text style={styles.renownGain}>{c(lang, "keyFast")}</Text> : null}
    {o.newBest ? <Text style={styles.renownGain}>{c(lang, "keyNewBest", { n: o.played, embers: o.embers })}</Text> : null}
    {o.newWeekBest ? <Text style={styles.small}>{c(lang, "keyNewWeek")}</Text> : null}
  </Animated.View>;
}

// ---- the result ----

/** A number that counts up from 0 once its row appears (eased, about 0.8 s). */
function CountUp({ to, delay, prefix = "", style }: { to: number; delay: number; prefix?: string; style: object }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const wait = setTimeout(() => {
      const start = Date.now();
      timer = setInterval(() => {
        const k = Math.min(1, (Date.now() - start) / 800);
        setShown(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k >= 1 && timer) clearInterval(timer);
      }, 33);
    }, delay);
    return () => { clearTimeout(wait); if (timer) clearInterval(timer); };
  }, [to, delay]);
  return <Text style={style}>{prefix}{shown.toLocaleString()}</Text>;
}

/** 1.3: what the run gave the season track and the codex, under the renown and embers. */
function SeasonLine({ lang, gain }: { lang: Lang; gain?: SeasonGain }) {
  if (!gain || (!gain.points && !gain.codex.found.length)) return null;
  return <>
    {gain.points ? <SeasonGainLine lang={lang} n={gain.points} style={[styles.small, { color: seasonGainLine(lang, gain.points).color, marginTop: 4 }]} /> : null}
    {gain.codex.found.length ? <MarkLine k="codex" size={15} style={[styles.small, { color: "#ffcf8a", marginTop: 2 }]}>{sw(lang, "gainCodex", { n: gain.codex.found.length, e: gain.codex.embers })}</MarkLine> : null}
  </>;
}

export function ResultOverlay({ lang, save, hero, finished, onRetry, onNext, onDone, doneOnly, onBonusGold, onWear, extra, renown, retryLabel, backLabel, gone }: {
  /** A Hardcore hero who lost its one life. */ gone?: boolean;
  lang: Lang; save: CampaignSave; hero: HeroId; finished: Finished; onRetry: () => void; onNext: (stageId: string) => void; onDone: () => void;
  /** Co-op: one button, with this label, that calls onDone. */
  doneOnly?: string;
  /** Solo campaign only: the optional "Double the gold" bonus (ads/RewardOffers.tsx) adds this much gold. Never in co-op. */
  onBonusGold?: (copper: number) => void;
  /** Solo: wear a piece of the loot straight from the result. */
  onWear?: (uid: number) => void;
  /** Co-op: shown above the buttons (the party members to add as friends); a keyed run: the key's change. */
  extra?: ReactNode;
  /** Solo campaign only: the account's renown after the run, for the "next goal" line after a first win in the first zone. */
  renown?: number;
  /** A keyed run: the retry button runs the key held now (no Next: the ladder picks the dungeon). */
  retryLabel?: string;
  /** The way out's own words (the home, after a fight started there). */
  backLabel?: string;
}) {
  const { result, reward: r, gaveUp } = finished;
  // a short phone: smaller letters, so the loot and its button stay above the big one
  const tall = useWindowDimensions().height, short = tall < 740;
  const found = stageById(finished.stageId)!;
  const h = heroSave(save, hero);
  const nextId = useMemo(() => {
    if (doneOnly || finished.key) return null;
    const stages = ZONES.flatMap((z) => z.stages);
    const i = stages.findIndex((s) => s.id === finished.stageId);
    const n = stages[i + 1];
    return n && stageOpen(h, n.id, finished.heroic) ? n.id : null;
  }, [finished, h, doneOnly]);
  const goal = renown === undefined ? null : nextGoalOf(finished.stageId, result.won, r.firstClear, nextId, renown);
  const goalStage = goal ? stageById(goal.stageId)?.stage : undefined;
  const title = result.won ? c(lang, "victory") : gaveUp ? c(lang, "gaveUp") : c(lang, "defeat");
  const tone = result.won ? "#ffd36a" : "#e0624f";
  // each reward lands with its own sound, in step with its animation below: the stars climb, the gold clinks, loot drops
  const cue = useCues(["shard0", "shard1", "shard2", "coins", "levelup", "latch", "chest"]);
  useEffect(() => {
    if (result.won) for (let n = 1; n <= result.stars; n++) cue(`shard${n - 1}`, 250 + n * 260);
    cue("coins", 620);
    if (r.levels > 0) cue("levelup", 1300);
    if ((finished.account?.levelAfter ?? 0) > (finished.account?.levelBefore ?? 0)) cue("chest", 1500);
    if (result.won) r.items.forEach((_, i) => cue(i ? "latch" : "chest", 420 + i * 260));
  }, [cue, result, r, finished]);
  const goNext = result.won ? nextId : null;
  const a = finished.account;
  // the account's box only when it has news: the renown and embers themselves are in the line of spoils
  const more = !!a && (a.levelAfter > a.levelBefore || !!finished.season?.points || !!finished.season?.codex.found.length || a.bestHeat || a.bounties.length > 0 || a.bountyBonus > 0 || a.unlocked.length > 0);
  const betterInBag = save.bag.some((it) => itemScore(it) > (h.gear[it.slot] ? itemScore(h.gear[it.slot]!) : 0));
  return <Animated.View entering={FadeIn.duration(350)} style={[StyleSheet.absoluteFill, styles.resultWrap]}>
    {result.won ? <VictoryScene zone={found.zone.id} height={tall} /> : <DefeatScene />}
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.resultPage, short && { paddingTop: 24 }]}>
      <Animated.View entering={appear()}><Outlined size={short ? 44 : result.won ? (title.length > 9 ? 52 : 62) : title.length > 9 ? 44 : 50} color={tone} edge={result.won ? "#6a2a00" : "#2a0808"} width={5}>{title}</Outlined></Animated.View>
      <Text style={[styles.resultStage, result.won && styles.resultStageWon]}>{found.stage.name[lang]}{r.firstClear ? ` · ${c(lang, "firstClear")}` : ""}</Text>
      {result.won ? <VictoryHero hero={hero} tier={gearTier(h.gear)} stars={result.stars} size={Math.round(Math.max(150, Math.min(300, tall * (short ? 0.25 : 0.29))))} /> : null}
      {finished.fight ? <Animated.View entering={appear(120)} style={styles.figures}>
        <Figure n={finished.fight.kills} word={c(lang, "figKills")} color="#ffd23c" />
        {finished.fight.pull ? <Figure n={finished.fight.pull} word={c(lang, "figPull")} color="#ff9a3a" prefix="x" /> : null}
        {finished.fight.combo >= 10 ? <Figure n={finished.fight.combo} word={c(lang, "figCombo")} color="#ff6a4a" /> : null}
      </Animated.View> : null}
      {gone ? <View style={styles.rewardBox}><Text style={[styles.renownUp, { color: "#ff9a8a" }]}>{hcw(lang, "fell", { hero: HEROES.find((d) => d.id === hero)!.name[lang] })}</Text><Text style={[styles.small, { textAlign: "center" }]}>{hcw(lang, "fellAt", { n: h.level })}</Text></View> : null}
      {finished.fall ? <FallCard lang={lang} fall={finished.fall} gear={betterInBag} short={short} /> : null}
      {result.won && r.items.length ? <LootReveal lang={lang} items={r.items} gear={h.gear} bagFull={r.bagFull} {...(onWear ? { onWear } : {})} /> : null}
      {r.levels > 0 ? <Animated.View entering={appear(494)} style={styles.levelBadge}>
        <Text style={styles.levelBadgeText}>{c(lang, "levelUp", { n: h.level })}</Text>
        {h.level >= 10 ? <Text style={styles.small}>{c(lang, "newTalent")}</Text> : null}
      </Animated.View> : null}
      <Animated.View entering={FadeInUp.delay(342)} style={styles.spoils}>
        <View style={styles.spoil}><CountUp style={styles.rewardXp} to={r.xp} delay={340} prefix="+" /><Text style={styles.spoilWord}>{c(lang, "xp")}</Text></View>
        <View style={styles.spoil}><Money copper={r.gold} /><Text style={styles.spoilWord}>{c(lang, "gold")}</Text></View>
        {finished.account ? <View style={styles.spoil}><Embers n={finished.account.embers} prefix="+" style={styles.renownGain} /><Text style={styles.spoilWord}>{hw(lang, "embersWord")}</Text></View> : null}
        {finished.account ? <View style={styles.spoil}><Text style={styles.renownGain}>+{finished.account.renown}</Text><Text style={styles.spoilWord}>{hw(lang, "renownWord")}{a?.heat ? ` · ${hw(lang, "heatTag", { n: a.heat })}` : ""}</Text></View> : null}
      </Animated.View>
      {a?.shinies ? <Animated.View entering={appear(400)}><ShinyGain lang={lang} n={a.shinies} /></Animated.View> : null}
      {onBonusGold && !doneOnly ? <DoubleGoldOffer lang={lang} gold={r.gold} gaveUp={gaveUp} renownLevel={finished.account?.levelAfter ?? 0} onGranted={onBonusGold} /> : null}
      {finished.account && more ? <Animated.View entering={FadeInUp.delay(456)} style={styles.rewardBox}>
        {finished.account.levelAfter > finished.account.levelBefore ? <Animated.Text entering={appear(570)} style={styles.renownUp}>{hw(lang, "renownUp", { n: finished.account.levelAfter })}</Animated.Text> : null}
        <SeasonLine lang={lang} gain={finished.season} />
        {finished.account.bestHeat ? <Text style={styles.small}>{hw(lang, "bestHeat", { n: finished.account.heat })}</Text> : null}
        {finished.account.bounties.map((b, i) => <Animated.View key={`b-${b.kind}`} entering={appear(608 + i * 250)} style={styles.rewardRow}>
          <Text style={styles.small}>✓ {hw(lang, "bountyDone")}: {bountyText(lang, b)}</Text><Embers n={b.embers} prefix="+" style={styles.renownGain} />
        </Animated.View>)}
        {finished.account.bountyBonus ? <Animated.Text entering={appear(646 + finished.account.bounties.length * 250)} style={styles.renownUp}>{hw(lang, "bountyBonus", { n: finished.account.bountyBonus })}</Animated.Text> : null}
        {finished.account.unlocked.length ? <Text style={styles.rewardLabel}>{hw(lang, "unlocked").toUpperCase()}</Text> : null}
        {finished.account.unlocked.map((u, i) => <Animated.View key={`${u.kind}-${u.id}`} entering={appear(646 + i * 250)}><UnlockRow lang={lang} unlock={u} open /></Animated.View>)}
      </Animated.View> : null}
      {goal && goalStage ? <Animated.View entering={FadeInUp.delay(684)} style={[styles.rewardBox, styles.goalBox]}>
        <Text style={styles.goalKicker}>{c(lang, "nextGoal").toUpperCase()}</Text>
        <Text style={styles.goalName}>▶ {goalStage.name[lang]}</Text>
        <Text style={styles.small}>{goalStage.story[lang]}</Text>
        {goal.unlock ? <Text style={[styles.small, { marginTop: 4, color: "#c9a8ff" }]}>{c(lang, "nextGoalUnlock", { n: goal.renownLeft, name: unlockName(lang, goal.unlock) })}</Text> : null}
      </Animated.View> : null}
      {extra}
    </ScrollView>
    <View style={styles.resultBar}>
      <BigButton label={doneOnly ?? (goNext ? c(lang, "nextPull") : retryLabel ?? (result.won ? c(lang, "againPull") : c(lang, "revenge")))}
        onPress={() => { if (doneOnly) onDone(); else if (goNext) onNext(goNext); else onRetry(); }} />
      {doneOnly ? null : <View style={styles.resultLinks}>
        {goNext ? <Pressable onPress={onRetry} style={styles.ghostSmall} accessibilityRole="button"><Text style={styles.ghostText}>{c(lang, "againPull")}</Text></Pressable> : null}
        <Pressable onPress={onDone} style={styles.ghostSmall} accessibilityRole="button"><Text style={styles.ghostText}>{backLabel ?? c(lang, "toMap")}</Text></Pressable>
      </View>}
    </View>
  </Animated.View>;
}


function Figure({ n, word, color, prefix = "" }: { n: number; word: string; color: string; prefix?: string }) {
  return <View style={{ alignItems: "center", flex: 1 }}>
    <Outlined size={34} color={color} edge="#160a10">{`${prefix}${n}`}</Outlined>
    <Text style={styles.figureWord} numberOfLines={1} adjustsFontSizeToFit>{word}</Text>
  </View>;
}

/** The result's one big button. It waits half a second, so a thumb still steering can't press it by accident. */
function BigButton({ label, onPress }: { label: string; onPress: () => void }) {
  const born = useRef(Date.now());
  return <Pressable onPress={() => { if (Date.now() - born.current > 500) onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.bigBtn, pressed && { transform: [{ scale: PRESS }, { translateY: 2 }] }]}>
    <Outlined size={label.length > 14 ? 26 : 36} edge="#7a2c04" width={3}>{label}</Outlined>
  </Pressable>;
}

export const styles = StyleSheet.create({
  figures: { flexDirection: "row", alignSelf: "stretch", marginTop: 6, marginBottom: 2 },
  figureWord: { color: "#e8dcc8", fontSize: 13, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 4, ...TITLE },
  resultBar: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 22, backgroundColor: "rgba(10,5,16,0.92)", borderTopWidth: 2, borderTopColor: "#ffb52e" },
  bigBtn: { backgroundColor: "#ffa62a", borderRadius: 20, borderWidth: 3, borderColor: "#ffe08a", borderBottomWidth: 9, borderBottomColor: "#9a4208", minHeight: 74, alignItems: "center", justifyContent: "center" },
  resultLinks: { flexDirection: "row", gap: 10, marginTop: 10 },
  ghostSmall: { flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 2, borderColor: "#6b5326", backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  goalBox: { borderColor: colors.gold, borderWidth: 1.5 },
  goalKicker: { color: colors.gold, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  goalName: { color: "#fff6e0", fontWeight: "800", fontSize: 16, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  page: { padding: 16, paddingBottom: 48 },
  back: { color: colors.gold, fontSize: 16, fontWeight: "700", marginBottom: 8 },
  title: { color: "#fff6e0", fontSize: 26, fontWeight: "800", ...TITLE },
  muted: { color: "#d8cbb4", fontSize: 14, lineHeight: 19, marginTop: 4 },
  small: { color: "#d8cbb4", fontSize: 13, lineHeight: 17 },
  pressed: { transform: [{ scale: 0.98 }] },
  switchRow: { alignSelf: "flex-end", marginTop: 6 },
  switchText: { color: colors.gold, fontSize: 13, fontWeight: "700" },
  heroBar: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#170f20", borderRadius: 14, borderWidth: 1, borderColor: "#3a2c4c", padding: 10 },
  ring: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, overflow: "hidden", backgroundColor: "#0b0810" },
  ringImg: { width: 52, height: 52 },
  heroBarName: { fontWeight: "800", fontSize: 15 },
  xpTrack: { height: 8, borderRadius: 4, backgroundColor: "#2a2236", marginTop: 6, overflow: "hidden", borderWidth: 1, borderColor: "#46385a" },
  xpFill: { height: 8, backgroundColor: "#8a5cf0" },
  xpText: { color: colors.muted, fontSize: 11, marginTop: 3, fontVariant: ["tabular-nums"] },
  sheetBtn: { alignItems: "center", borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, gap: 2 },
  sheetBtnText: { color: colors.gold, fontWeight: "800", fontSize: 12 },
  modeRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  modeBtn: { flex: 1, minHeight: 44, borderWidth: 2, borderColor: "#7a5a24", borderBottomWidth: 4, borderBottomColor: "#4a3210", borderRadius: 14, backgroundColor: "rgba(18,8,24,0.86)", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  modeOn: { backgroundColor: "#ffa62a", borderColor: "#ffe08a", borderBottomColor: "#9a4208" },
  modeText: { color: "#ffd98a", fontWeight: "900", fontSize: 17, ...TITLE },
  continue: { marginTop: 12, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 14, shadowColor: colors.gold, shadowOpacity: 0.4, shadowRadius: 12, elevation: 6 },
  continueText: { color: colors.ink, fontWeight: "900", fontSize: 15, ...TITLE },
  section: { color: "#ffd98a", fontSize: 20, fontWeight: "800", marginTop: 18, marginBottom: 6, textShadowColor: "#000", textShadowRadius: 5, ...TITLE },
  road: { width: 4, height: 16, alignSelf: "center", borderRadius: 2 },
  zoneCard: { borderRadius: 16, borderWidth: 1.5, overflow: "hidden", padding: 14, backgroundColor: "#120c1a", minHeight: 96 },
  zoneArt: { opacity: 0.55 },
  zoneBanner: { opacity: 1 },
  zoneCardBanner: { minHeight: 132, justifyContent: "flex-end" },
  zoneShadeLight: { backgroundColor: "rgba(8,5,12,0.3)" },
  zoneShade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(8,5,12,0.45)" },
  zoneRow: { flexDirection: "row", gap: 10 },
  zoneLevels: { fontSize: 11, fontWeight: "800", letterSpacing: 1, textShadowColor: "#000", textShadowRadius: 5 },
  zoneName: { color: "#fff6e0", fontSize: 21, fontWeight: "800", marginTop: 2, textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 }, ...TITLE },
  zoneBlurb: { color: "#ece4f4", fontSize: 12, marginTop: 4, textShadowColor: "#000", textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  zoneStars: { color: "#ffd36a", fontWeight: "800" },
  zoneBar: { width: 70, height: 5, borderRadius: 3, backgroundColor: "#2a2236", overflow: "hidden" },
  zoneBarFill: { height: 5 },
  zoneHead: { minHeight: 200, justifyContent: "space-between", overflow: "hidden", marginBottom: 12 },
  zoneHeadShade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(8,5,12,0.5)" },
  path: { width: 3, height: 12, marginLeft: 31, borderRadius: 2 },
  stage: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, borderWidth: 2, borderColor: "#5a4070", backgroundColor: "rgba(28,14,38,0.94)", padding: 10 },
  node: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: "#0e0914" },
  nodeImg: { width: 36, height: 36, borderRadius: 18 },
  stageKind: { color: "#ffd98a", fontSize: 12, fontWeight: "800", letterSpacing: 0.5 },
  stageName: { color: "#fff3d0", fontSize: 17, fontWeight: "800", marginTop: 1, ...TITLE },
  stageBoss: { width: 40, height: 40 },
  stageBossBig: { width: 56, height: 56 },
  stageStars: { flexDirection: "row", gap: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: 18 },
  card: { backgroundColor: "#150e1d", borderRadius: 18, borderWidth: 1.5, padding: 18, width: "100%", maxWidth: 440, maxHeight: "92%", alignSelf: "center" },
  cardTitle: { color: "#fff6e0", fontSize: 26, fontWeight: "800", marginTop: 4, ...TITLE },
  cardBoss: { width: 130, height: 130, alignSelf: "center", marginVertical: 8 },
  story: { color: "#e0d4ee", fontSize: 14, lineHeight: 20, fontStyle: "italic", marginTop: 6 },
  goal: { marginTop: 12, borderRadius: 10, backgroundColor: "#22182e", padding: 10, borderLeftWidth: 3, borderLeftColor: colors.gold },
  goalText: { color: "#fff6e0", fontWeight: "700" },
  twist: { marginTop: 10, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.04)" },
  twistLabel: { fontWeight: "900", fontSize: 13, letterSpacing: 0.4, textTransform: "uppercase" },
  twistText: { color: "#e8dcc8", fontSize: 13, marginTop: 3 },
  rules: { color: "#ffd36a", fontSize: 11, marginTop: 8 },
  startBtn: { marginTop: 12, minHeight: 54, backgroundColor: "#ffa62a", borderRadius: 16, borderWidth: 2, borderColor: "#ffe08a", borderBottomWidth: 6, borderBottomColor: "#9a4208", paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  startText: { color: "#4a1802", fontWeight: "900", fontSize: 21, ...TITLE },
  ghostBtn: { minHeight: 46, borderWidth: 2, borderColor: "#ffb52e", borderBottomWidth: 4, borderBottomColor: "#7a4a10", borderRadius: 14, backgroundColor: "rgba(18,8,24,0.86)", paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  ghostText: { color: "#ffd98a", fontWeight: "800", fontSize: 17, ...TITLE },
  resultWrap: { backgroundColor: "#0c0614" },
  resultPage: { padding: 22, paddingTop: 48, paddingBottom: 18 },
  resultTitle: { fontSize: 52, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 16, ...TITLE },
  resultStageWon: { color: "#fff3d8", fontWeight: "800", textShadowColor: "#000", textShadowRadius: 6 },
  resultStage: { color: "#e0d4ee", textAlign: "center", fontSize: 16, marginTop: 2 },
  rewardBox: { marginTop: 16, backgroundColor: "#160f1f", borderRadius: 14, borderWidth: 1, borderColor: "#3a2c4c", padding: 14, gap: 8 },
  spoils: { flexDirection: "row", justifyContent: "space-around", marginTop: 8, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(255,181,46,0.35)" },
  spoil: { alignItems: "center", flex: 1, justifyContent: "flex-end", gap: 2 },
  spoilWord: { color: "#d8cbb4", fontSize: 11, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 4 },
  rewardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rewardLabel: { color: colors.muted, fontWeight: "800", fontSize: 12, letterSpacing: 1 },
  rewardXp: { color: "#b48cff", fontWeight: "900", fontSize: 18, fontVariant: ["tabular-nums"] },
  levelBadge: { alignItems: "center", backgroundColor: "#2a1f08", borderRadius: 10, borderWidth: 1, borderColor: colors.gold, padding: 10 },
  renownGain: { color: "#ffb46a", fontWeight: "900", fontSize: 14 },
  renownUp: { color: "#ffcf8a", fontSize: 22, fontWeight: "900", textAlign: "center", ...TITLE },
  keyBox: { marginTop: 12, backgroundColor: "#160f1f", borderRadius: 14, borderWidth: 1, borderColor: colors.gold, padding: 12, gap: 4 },
  keyTitle: { color: colors.gold, fontSize: 12, letterSpacing: 2, fontWeight: "900" },
  keyHeld: { color: "#ffd36a", fontSize: 18, fontWeight: "900", ...TITLE },
  keyTwist: { fontWeight: "800", fontSize: 13, marginTop: 4 },
  keyRow: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, borderWidth: 1, backgroundColor: "#120c1a", paddingVertical: 8, paddingHorizontal: 10, marginTop: 6 },
  keyGo: { color: colors.gold, fontWeight: "900" },
  keyBig: { color: "#ffd36a", fontSize: 30, fontWeight: "900", textAlign: "center", marginTop: 4, ...TITLE },
  levelBadgeText: { color: "#ffd36a", fontSize: 24, fontWeight: "900", ...TITLE }
});
