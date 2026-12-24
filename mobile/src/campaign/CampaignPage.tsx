// Trash Pull's campaign: the hero roster (one hero per class), the road of eight zones, a zone's nine stages, the stage card,
// the run itself (the same game screen as the daily crypt) with the campaign's own result (stars, experience, gold, loot), and
// the character sheet (gear, bags, the blacksmith, the vendor and talents).
import { readable } from "../play/readable";
import { countPlay } from "../game/playCounter";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp, ZoomIn } from "react-native-reanimated";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { reviewMoment } from "../review";
import { BOSSES, HEROES, STEPS_PER_SECOND, type HeroId, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { Outlined } from "../play/Outlined";
import { crowdThin, loadPrefs } from "../play/save";
import { quickPick } from "./quickPick";
import { ROLE_COLOR, ROLE_MARK } from "../play/heroes";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import type { SessionInit } from "../play/session";
import { clock } from "../play/words";
import { ZONES, stageById, type StageDef, type ZoneDef } from "./content";
import { ensureCampaignVisuals } from "./visuals";
import { CharacterSheet } from "./CharacterSheet";
import { Embers, Money } from "./bits";
import { ZONE_ART, ZONE_BANNER, portraitOf } from "./art";
import { KIND_ICON } from "./uiArt";
import {
  HEROIC_LEVEL, MAX_HERO_LEVEL, equip, gainXp, goalOf, heroPower, heroSave, heroicOpen, judge, nextStage, reward, stageOpen, stageRun, xpToLevel, zoneOpen, zoneStars,
  type CampaignSave, type Reward, type StageResult
} from "./progress";
import { readCampaign, writeCampaign } from "./save";
import { effectiveIlvl, gearTier, itemScore } from "./gear";
import { HERO_LOOK } from "../play/looks";
import { shownLook } from "../game/cosmetics";
import { afterRun, seasonPreview, type SeasonGain } from "../game/seasonRun";
import { finishKeyCup } from "../game/springEvents";
import { seasonGainLine, sw } from "../game/seasonWords";
import { gameDay, gameNow, unlockDef, unlocked } from "../game/unlocks";
import { OpensOn } from "../game/OpensOn";
import { grantRun, hallBonus, heatOf, heatRewardPct, readAccount, writeAccount, type Account, type AccountGain } from "./account";
import { BountyBoard, HallPage, RenownBar, UnlockRow, unlockName } from "./HallPage";
import { bountyText } from "./bounties";
import { hw } from "./hallWords";
import { c } from "./words";
import { PAGE_BANNER, PageBanner } from "./PageBanner";
import { DoubleGoldOffer } from "../ads/RewardOffers";
import { stageTwist, twistDef, type TwistId } from "./twists";
import { SECOND_TWIST_AT, keyBestEmbers, keyDungeons, keyGoldMult, keyScale, keyTwists, newKeys, settleKey, weekBestOf, weeklyTwists, type KeyOutcome } from "./keys";
import { weekKey } from "../game/weeklyCrypt";
import { useCues } from "../play/sound";
import { firstFightOf, nextGoalOf } from "./firstFight";
import { FallCard, LootReveal, fallOf, type Fall } from "./ResultParts";

type Page = "heroes" | "map" | "zone" | "character" | "hall";
export interface Finished { stageId: string; heroic: boolean; result: StageResult; reward: Reward; gaveUp: boolean; levelBefore: number; account?: AccountGain;
  /** Trash Pull 1.4: a keyed run's key change and bests (keys.ts). */
  key?: KeyOutcome;
  /** 1.3: season points and codex finds (game/seasonRun.ts). */
  season?: SeasonGain;
  /** Solo: the minute in numbers, for the result's big figures. */
  fight?: { kills: number; pull: number; combo: number };
  /** Solo: what ended a lost fight. */
  fall?: Fall }

export function CampaignPage({ lang, onExit, start, startHero }: { lang: Lang; onExit: () => void; /** "go": the hero chosen on the home. */ startHero?: HeroId;
  /** "go" = the home's PULL! button: straight into the hero's next fight, and back home after it; "first" = a new player's warrior on
   * the first stage's briefing; "continue" = the last hero's next stage briefing; "road", "hall", "heroes" = those pages. */
  start?: "go" | "first" | "continue" | "road" | "hall" | "heroes" }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [, bump] = useState(0);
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

  useBack(page !== "heroes" && page !== "map" || stageCard !== null || keyCard !== null, () => {
    if (keyCard) setKeyCard(null);
    else if (stageCard) setStageCard(null);
    else if (page === "zone" || page === "character" || page === "hall") setPage("map");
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
      keyLevel ? { key: { level: keyLevel, twists: keyTwists(weekKey(gameNow()), keyLevel) }, thin: crowdThin() } : { quick: !hard && firstFightOf(save, stageId), thin: crowdThin() });
    const p = heroPower(hero, hs);
    HERO_LOOK.tier = gearTier(hs.gear); HERO_LOOK.weapon = hs.gear.weapon?.quality ?? -1;
    const look = shownLook(account);
    HERO_LOOK.tint = look ? [...look.tint, look.strength] : null;
    // a first fight: no hero has a star yet, so the fight explains itself as it goes
    setTutorial(Object.values(save.heroes).every((x) => !x || Object.keys(x.stars).length === 0));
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
    // 1.1 anonymous play counts; the first stage of the first zone tells us how many new players win their first fight
    void countPlay(result.won ? "camp_win" : "camp_loss", ...(result.won && found.zone === ZONES[0] && found.index === 0 ? ["camp_first_win" as const] : []));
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
    changed(); void writeAccount(account);
    console.log("TPDIAG setFinished");
    setFinished({ stageId: game.stageId, heroic: game.heroic, result, reward: r, gaveUp, levelBefore, account: gain, season, fight: { kills: run.kills + run.elites, pull: run.blitz?.bigPull ?? 0, combo: run.blitz?.best ?? 0 }, ...(result.won || gaveUp ? {} : { fall: fallOf(run) }), ...(keyOut ? { key: keyOut } : {}) });
    // a won stage is a good moment for the one-time Google Play review sheet (review.ts decides; Google may show nothing)
    if (result.won) void reviewMoment();
  };

  console.log(`TPDIAG campaign render finished=${!!finished} game=${game ? game.key : 0}`);
  const closeGame = () => { setGame(null); setFinished(null); };

  let body;
  // from the home straight into the fight: nothing of the campaign's pages shows behind it
  if (start === "go") body = <View style={styles.center}><ActivityIndicator color={colors.gold} /></View>;
  else if (page === "heroes" || !h) {
    body = <HeroRoster lang={lang} save={save} onPick={(id) => { save.hero = id; heroSave(save, id); changed(); setPage("map"); }}
      onContinue={(id, stageId) => { save.hero = id; heroSave(save, id); changed(); const z = stageId ? stageById(stageId)?.zone : undefined; if (z) { setZoneId(z.id); setPage("zone"); setStageCard(stageId); } else setPage("map"); }} onExit={onExit} />;
  } else if (page === "hall") {
    body = <HallPage lang={lang} account={account} changed={accountChanged} onBack={() => setPage("map")} />;
  } else if (page === "character") {
    body = <CharacterSheet lang={lang} save={save} hero={hero} changed={changed} onBack={() => setPage("map")} />;
  } else if (page === "zone") {
    const zone = ZONES.find((z) => z.id === zoneId)!;
    body = <ZonePage lang={lang} save={save} hero={hero} zone={zone} heroic={heroic} onBack={() => setPage("map")} onStage={setStageCard} />;
  } else {
    body = <RoadPage lang={lang} save={save} account={account} onHall={() => setPage("hall")} hero={hero} heroic={heroic} setHeroic={setHeroic} onZone={(id) => { setZoneId(id); setPage("zone"); }}
      onHeroes={() => setPage("heroes")} onCharacter={() => setPage("character")} onExit={onExit} onStage={setStageCard} onKey={setKeyCard} />;
  }

  return <View style={{ flex: 1 }}>
    {body}
    {keyCard ? <KeyCard lang={lang} save={save} stageId={keyCard} onClose={() => setKeyCard(null)} onStart={() => startStage(keyCard, true, undefined, true)} /> : null}
    {stageCard ? <StageCard lang={lang} save={save} hero={hero} stageId={stageCard} heroic={heroic} twist={stageById(stageCard) ? stageTwist(stageById(stageCard)!.stage, cardSeed) : undefined} onClose={() => setStageCard(null)} onStart={() => startStage(stageCard, heroic, cardSeed)} /> : null}
    <Modal visible={game !== null} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {game && Game ? <Game.screen key={game.key} lang={lang} init={game.init} guild={null} submit={null} practiceBest={0} onExit={closeGame} onPracticeAgain={() => undefined}
        onScore={() => undefined} onFinish={onFinish} heroLevel={heroSave(save, hero).level} title={game.title} tutorial={tutorial} /> : null}
      {game && finished ? <ResultOverlay lang={lang} save={save} hero={hero} finished={finished} renown={account.renown} onBonusGold={(copper) => { save.gold += copper; changed(); }} onWear={(uid) => { equip(save, hero, uid); changed(); }}
        extra={finished.key ? <KeyResult lang={lang} outcome={finished.key} /> : undefined}
        retryLabel={finished.key ? c(lang, "keyStart", { n: finished.key.after }) : undefined}
        backLabel={start === "go" ? c(lang, "toHome") : undefined}
        onRetry={() => startStage(finished.stageId, finished.heroic, undefined, !!finished.key)}
        onNext={(id) => startStage(id, finished.heroic)}
        onDone={() => { const z = stageById(finished.stageId)?.zone; closeGame(); if (start === "go") { onExit(); return; } if (z) { setZoneId(z.id); setPage("zone"); } }} /> : null}
    </Modal>
  </View>;
}

// ---- the hero roster ----

function HeroRoster({ lang, save, onPick, onContinue, onExit }: { lang: Lang; save: CampaignSave; onPick: (hero: HeroId) => void; onContinue: (hero: HeroId, stageId: string | null) => void; onExit: () => void }) {
  // started characters first (the one last played on top), then the classes not started yet
  const started = HEROES.filter((d) => save.heroes[d.id]).sort((x, y) => (x.id === save.hero ? -1 : y.id === save.hero ? 1 : save.heroes[y.id]!.level - save.heroes[x.id]!.level));
  const fresh = HEROES.filter((d) => !save.heroes[d.id]);
  return <ScrollView contentContainerStyle={styles.page}>
    <PageBanner source={PAGE_BANNER.armory}>
      <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={[styles.back, { marginBottom: 0 }]}>‹ Trash Pull</Text></Pressable>
      <Text style={[styles.title, { textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } }]}>{started.length ? c(lang, "myCharacters") : c(lang, "chooseHero")}</Text>
    </PageBanner>
    <Text style={styles.muted}>{c(lang, "chooseHeroSub")}</Text>
    {started.map((def, i) => {
      const h = save.heroes[def.id]!;
      const next = nextStage(h);
      const at = next ? stageById(next.id) : null;
      const need = xpToLevel(h.level);
      const worn = Object.values(h.gear).filter((it): it is NonNullable<typeof it> => !!it);
      const ilvl = worn.length ? Math.round(worn.reduce((n, it) => n + effectiveIlvl(it), 0) / worn.length) : 0;
      const stars = Object.values(h.stars).reduce((n, v) => n + v, 0);
      const last = def.id === save.hero;
      return <Animated.View key={def.id} entering={FadeInDown.delay(i * 50).springify().damping(16)}>
        <Pressable onPress={() => onPick(def.id)} accessibilityRole="button" style={({ pressed }) => [styles.charRow, { borderColor: last ? def.color : def.color + "66" }, pressed && styles.pressed]}>
          <View style={[styles.ring, { borderColor: def.color }]}><Image source={PORTRAITS[def.id]} style={styles.ringImg} /></View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={[styles.heroBarName, { color: readable(def.color) }]}>{def.name[lang]} · {c(lang, "level", { n: h.level })}{last ? `  ${c(lang, "lastPlayed")}` : ""}</Text>
            <View style={styles.xpTrack}><View style={[styles.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / need)}%` }]} /></View>
            <Text style={styles.small}>{at ? at.zone.name[lang] : c(lang, "roadDone")} · {c(lang, "gearLevel", { n: ilvl })} · ★ {stars}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => onContinue(def.id, next ? next.id : null)} accessibilityRole="button" style={({ pressed }) => [styles.continue, { marginTop: 6 }, pressed && styles.pressed]}>
          <Text style={styles.continueText} numberOfLines={1}>{next ? c(lang, "continueStage", { name: next.name[lang] }) : c(lang, "openRoad")}</Text>
        </Pressable>
      </Animated.View>;
    })}
    {fresh.length ? <Text style={[styles.section, { marginTop: started.length ? 18 : 10 }]}>{started.length ? c(lang, "newCharacter") : c(lang, "pickClass")}</Text> : null}
    <View style={styles.grid}>
      {fresh.map((def, i) => <Animated.View key={def.id} entering={FadeInDown.delay(i * 40).springify().damping(16)} style={styles.gridCell}>
        <Pressable onPress={() => onPick(def.id)} accessibilityRole="button" style={({ pressed }) => [styles.heroCard, { borderColor: def.color + "88" }, pressed && styles.pressed]}>
          <Image source={PORTRAITS[def.id]} style={styles.heroImg} />
          <Text style={[styles.heroName, { color: readable(def.color) }]}>{def.name[lang]}</Text>
          <Text style={[styles.role, { color: ROLE_COLOR[def.role] }]}>{ROLE_MARK[def.role]}</Text>
          <Text style={styles.small}>{c(lang, "notStarted")}</Text>
          {!started.length && def.id === "warrior" ? <View style={styles.ribbon}><Text style={styles.ribbonText}>{c(lang, "startHereTag")}</Text></View> : null}
        </Pressable>
      </Animated.View>)}
    </View>
    <View style={styles.goldRow}><Money copper={save.gold} /></View>
  </ScrollView>;
}

// ---- the road: every zone ----

function HeroBar({ lang, save, hero, onCharacter, onHeroes }: { lang: Lang; save: CampaignSave; hero: HeroId; onCharacter: () => void; onHeroes: () => void }) {
  const h = heroSave(save, hero);
  const def = HEROES.find((x) => x.id === hero)!;
  const need = xpToLevel(h.level);
  return <View style={styles.heroBar}>
    <Pressable onPress={onHeroes} accessibilityRole="button" accessibilityLabel={c(lang, "chooseHero")}>
      <View style={[styles.ring, { borderColor: def.color }]}><Image source={PORTRAITS[hero]} style={styles.ringImg} /></View>
    </Pressable>
    <Pressable onPress={onCharacter} style={{ flex: 1 }} accessibilityRole="button">
      <Text style={[styles.heroBarName, { color: readable(def.color) }]}>{def.name[lang]} · {c(lang, "level", { n: h.level })}</Text>
      <View style={styles.xpTrack}><View style={[styles.xpFill, { width: `${h.level >= MAX_HERO_LEVEL ? 100 : Math.round((100 * h.xp) / need)}%` }]} /></View>
      <Text style={styles.xpText}>{h.level >= MAX_HERO_LEVEL ? c(lang, "maxLevel") : `${h.xp.toLocaleString()} / ${need.toLocaleString()} XP`}</Text>
    </Pressable>
    <Pressable onPress={onCharacter} style={styles.sheetBtn} accessibilityRole="button"><Text style={styles.sheetBtnText}>{c(lang, "character")}</Text><Money copper={save.gold} small /></Pressable>
  </View>;
}

function RoadPage({ lang, save, account, onHall, hero, heroic, setHeroic, onZone, onHeroes, onCharacter, onExit, onStage, onKey }: {
  lang: Lang; save: CampaignSave; account: Account; onHall: () => void; hero: HeroId; heroic: boolean; setHeroic: (v: boolean) => void; onZone: (id: string) => void; onHeroes: () => void; onCharacter: () => void; onExit: () => void; onStage: (id: string) => void;
  onKey: (stageId: string) => void;
}) {
  const h = heroSave(save, hero);
  const next = nextStage(h, heroic);
  const canHeroic = heroicOpen(h);
  return <ScrollView contentContainerStyle={styles.page}>
    <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={styles.back}>‹ Trash Pull</Text></Pressable>
    <HeroBar lang={lang} save={save} hero={hero} onCharacter={onCharacter} onHeroes={onHeroes} />
    <Pressable onPress={onHeroes} hitSlop={6} accessibilityRole="button" style={styles.switchRow}><Text style={styles.switchText}>{c(lang, "switchCharacter")} ›</Text></Pressable>
    <RenownBar lang={lang} account={account} onOpen={onHall} />
    <BountyBoard lang={lang} account={account} />
    <View style={styles.modeRow}>
      {([false, true] as const).map((hard) => <Pressable key={String(hard)} onPress={() => (hard && !canHeroic ? undefined : setHeroic(hard))} accessibilityRole="button"
        style={[styles.modeBtn, heroic === hard && styles.modeOn, hard && !canHeroic && { opacity: 0.45 }]}>
        <Text style={[styles.modeText, heroic === hard && { color: colors.ink }]}>{hard ? `${c(lang, "heroic")}${canHeroic ? "" : " 🔒"}` : c(lang, "normal")}</Text>
      </Pressable>)}
    </View>
    {heroic && canHeroic ? <Text style={styles.muted}>{c(lang, "heroicNote")}</Text> : null}
    {!canHeroic && heroic ? <Text style={styles.muted}>{c(lang, "heroicLocked")}</Text> : null}
    {heroic && canHeroic ? (unlocked("keys") ? <KeyLadder lang={lang} save={save} hero={hero} onKey={onKey} /> : <OpensOn lang={lang} def={unlockDef("keys")} />) : null}
    {next ? <Animated.View entering={FadeInDown.springify().damping(15)}>
      <Pressable onPress={() => onStage(next.id)} style={({ pressed }) => [styles.continue, pressed && styles.pressed]} accessibilityRole="button">
        <Text style={styles.continueText}>▶ {c(lang, "continue", { stage: next.name[lang] })}</Text>
      </Pressable>
    </Animated.View> : <Text style={[styles.muted, { marginTop: 10 }]}>{c(lang, "allClear")}</Text>}
    <Text style={styles.section}>{c(lang, "map").toUpperCase()}</Text>
    {ZONES.map((zone, i) => {
      const open = zoneOpen(h, zone, heroic);
      const stars = zoneStars(h, zone, heroic);
      const banner = ZONE_BANNER[zone.id], art = banner ?? ZONE_ART[zone.id];
      const prev = ZONES[i - 1];
      return <Animated.View key={zone.id} entering={FadeInDown.duration(200).delay(Math.min(i, 6) * 30)}>
        {i > 0 ? <View style={[styles.road, { backgroundColor: open ? zone.color : "#3a3446" }]} /> : null}
        <Pressable onPress={() => open && onZone(zone.id)} disabled={!open} accessibilityRole="button" accessibilityState={{ disabled: !open }}
          style={({ pressed }) => [styles.zoneCard, banner ? styles.zoneCardBanner : null, { borderColor: open ? zone.color : "#3a3446" }, pressed && styles.pressed]}>
          {art ? <Image source={art} style={[StyleSheet.absoluteFill, banner ? styles.zoneBanner : styles.zoneArt, !open && { opacity: 0.4 }]} resizeMode={banner ? "cover" : "repeat"} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: zone.color, opacity: 0.16 }]} />}
          <View style={[styles.zoneShade, banner && open ? styles.zoneShadeLight : null]} />
          <View style={styles.zoneRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.zoneLevels, { color: zone.color }]}>{c(lang, "levels", { a: heroic ? HEROIC_LEVEL - 2 : zone.levels[0], b: heroic ? HEROIC_LEVEL : zone.levels[1] })}</Text>
              <Text style={styles.zoneName}>{zone.name[lang]}</Text>
              <Text style={styles.zoneBlurb} numberOfLines={2}>{open ? zone.blurb[lang] : c(lang, "lockedZone", { dungeon: prev?.dungeon[lang] ?? "" })}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              {open ? <Text style={styles.zoneStars}>★ {stars}/27</Text> : <Text style={styles.lock}>🔒</Text>}
              {open ? <View style={styles.zoneBar}><View style={[styles.zoneBarFill, { width: `${Math.round((100 * zone.stages.filter((s) => (heroic ? h.heroic : h.stars)[s.id]).length) / 9)}%`, backgroundColor: zone.color }]} /></View> : null}
            </View>
          </View>
        </Pressable>
      </Animated.View>;
    })}
  </ScrollView>;
}

// ---- a zone's stages ----

const KIND_BADGE: Record<StageDef["kind"], string> = { hunt: "hunt", hold: "hold", elite: "elite", zone: "boss", dungeon: "boss", raid: "boss" };
const badgeOf = (stage: StageDef): number => KIND_ICON[goalOf(stage) ?? KIND_BADGE[stage.kind]]!;

function ZonePage({ lang, save, hero, zone, heroic, onBack, onStage }: { lang: Lang; save: CampaignSave; hero: HeroId; zone: ZoneDef; heroic: boolean; onBack: () => void; onStage: (id: string) => void }) {
  const h = heroSave(save, hero);
  const stars = heroic ? h.heroic : h.stars;
  const banner = ZONE_BANNER[zone.id], art = banner ?? ZONE_ART[zone.id];
  return <ScrollView contentContainerStyle={[styles.page, { paddingTop: 0, paddingHorizontal: 0 }]}>
    <View style={styles.zoneHead}>
      {art ? <Image source={art} style={StyleSheet.absoluteFill} resizeMode={banner ? "cover" : "repeat"} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: zone.color, opacity: 0.25 }]} />}
      <View style={styles.zoneHeadShade} />
      <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" style={{ padding: 16 }}><Text style={styles.back}>‹ {c(lang, "map")}</Text></Pressable>
      <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
        <Text style={[styles.zoneLevels, { color: zone.color }]}>{heroic ? c(lang, "heroic") : c(lang, "levels", { a: zone.levels[0], b: zone.levels[1] })}</Text>
        <Text style={[styles.title, { marginTop: 2 }]}>{zone.name[lang]}</Text>
        <Text style={styles.zoneBlurb}>{zone.blurb[lang]}</Text>
      </View>
    </View>
    <View style={{ paddingHorizontal: 16 }}>
      {zone.stages.map((stage, i) => {
        const open = stageOpen(h, stage.id, heroic);
        const got = stars[stage.id] ?? 0;
        const boss = stage.boss ? BOSSES.find((b) => b.id === stage.boss) : null;
        const big = stage.kind === "zone" || stage.kind === "dungeon";
        const portrait = stage.boss ? portraitOf(stage.boss) : undefined;
        return <Animated.View key={stage.id} entering={FadeInDown.duration(200).delay(Math.min(i, 6) * 30)}>
          {i > 0 ? <View style={[styles.path, { backgroundColor: open ? zone.color : "#3a3446" }]} /> : null}
          <Pressable onPress={() => open && onStage(stage.id)} disabled={!open} accessibilityRole="button" accessibilityState={{ disabled: !open }}
            style={({ pressed }) => [styles.stage, big && { borderColor: zone.color, backgroundColor: "#1d1428" }, !open && { opacity: 0.45 }, pressed && styles.pressed]}>
            <View style={[styles.node, { borderColor: open ? zone.color : "#5a5068" }, got > 0 && { backgroundColor: zone.color }]} accessibilityLabel={c(lang, `kind_${stage.kind}`)}>
              {open ? <Image source={badgeOf(stage)} style={styles.nodeImg} /> : <Text style={styles.nodeText}>🔒</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stageKind}>{c(lang, `kind_${stage.kind}`).toUpperCase()} · {c(lang, "levelShort", { n: heroic ? HEROIC_LEVEL : stage.level })}</Text>
              <Text style={[styles.stageName, big && { fontSize: 18 }]}>{stage.name[lang]}</Text>
              {boss && boss.name[lang] !== stage.name[lang] ? <Text style={styles.small} numberOfLines={1}>{boss.name[lang]}</Text> : null}
            </View>
            {portrait ? <Image source={portrait} style={big ? styles.stageBossBig : styles.stageBoss} /> : null}
            <Text style={styles.stageStars}>{"★".repeat(got)}<Text style={{ color: "#4a4256" }}>{"★".repeat(3 - got)}</Text></Text>
          </Pressable>
        </Animated.View>;
      })}
    </View>
  </ScrollView>;
}

// ---- the stage card (before a run) ----

function StageCard({ lang, save, hero, stageId, heroic, twist, onClose, onStart }: { lang: Lang; save: CampaignSave; hero: HeroId; stageId: string; heroic: boolean; twist?: TwistId; onClose: () => void; onStart: () => void }) {
  const tw = twistDef(twist);
  const found = stageById(stageId)!;
  const { zone, stage } = found;
  const h = heroSave(save, hero);
  const level = heroic ? HEROIC_LEVEL : stage.level;
  const boss = stage.boss ? BOSSES.find((b) => b.id === stage.boss) : null;
  const portrait = stage.boss ? portraitOf(stage.boss) : undefined;
  const gap = level - h.level;
  const goal = stage.kind === "hold" ? c(lang, "goal_hold", { time: clock(stage.length) })
    : stage.kind === "hunt" ? c(lang, "goal_hunt", { boss: boss?.name[lang] ?? "", time: clock(stage.bossAt) })
      : c(lang, "goal_boss", { boss: boss?.name[lang] ?? "", time: clock(stage.bossAt), end: clock(stage.length) });
  return <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.scrim}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View entering={FadeIn.duration(200)} style={[styles.card, { borderColor: zone.color }]}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={[styles.zoneLevels, { color: zone.color }]}>{zone.name[lang]} · {c(lang, `kind_${stage.kind}`)}{heroic ? ` · ${c(lang, "heroic")}` : ""}</Text>
          <Text style={styles.cardTitle}>{stage.name[lang]}</Text>
          {portrait ? <Animated.Image entering={FadeIn.duration(200)} source={portrait} style={styles.cardBoss} /> : null}
          <Text style={styles.story}>{stage.story[lang]}</Text>
          <View style={styles.goal}><Text style={styles.goalText}>{goal}</Text></View>
          {tw ? <Animated.View entering={FadeIn.delay(250).duration(300)} style={[styles.twist, { borderColor: tw.color }]}>
            <Text style={[styles.twistLabel, { color: tw.color }]}>{c(lang, "twist")} · {tw.name[lang]}</Text>
            <Text style={styles.twistText}>{tw.text[lang]}</Text>
          </Animated.View> : null}
          <Text style={styles.rules}>{c(lang, "starRules")}</Text>
          <Text style={[styles.small, { marginTop: 8 }]}>{c(lang, "recommended", { n: level })}</Text>
          {gap >= 3 ? <Text style={[styles.small, { color: colors.red }]}>{c(lang, "tooLow", { n: gap })}</Text> : null}
          <Pressable onPress={onStart} style={({ pressed }) => [styles.startBtn, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.startText}>{c(lang, "start")}</Text>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

// ---- keyed dungeons (Trash Pull 1.4, keys.ts) ----

/** The ladder on the Heroic road: the key held, the week's twists, and each dungeon's best key (tap one to run the key there). */
function KeyLadder({ lang, save, hero, onKey }: { lang: Lang; save: CampaignSave; hero: HeroId; onKey: (stageId: string) => void }) {
  const h = heroSave(save, hero);
  const keys = save.keys ?? newKeys();
  const week = weekKey(gameNow());
  const tw = weeklyTwists(week);
  const first = twistDef(tw.first)!, second = twistDef(tw.second)!;
  const weekBest = weekBestOf(keys, week);
  return <View style={styles.keyBox}>
    <View style={styles.rewardRow}>
      <Text style={styles.keyTitle}>{c(lang, "keysTitle").toUpperCase()}</Text>
      <Text style={styles.keyHeld}>{c(lang, "keyHeld", { n: keys.level })}</Text>
    </View>
    <Text style={styles.small}>{c(lang, "keysSub")}</Text>
    <Text style={[styles.keyTwist, { color: first.color }]}>{c(lang, "keyWeek", { twist: first.name[lang] })}</Text>
    <Text style={[styles.small, { color: second.color }]}>{c(lang, "keySecond", { n: SECOND_TWIST_AT, twist: second.name[lang] })}</Text>
    <Text style={styles.small}>{weekBest ? c(lang, "keyWeekBest", { n: weekBest }) : ""}{weekBest && keys.runs ? " · " : ""}{keys.runs ? c(lang, "keyRecord", { wins: keys.wins, runs: keys.runs }) : ""}</Text>
    {keyDungeons().map((stage) => {
      const zone = stageById(stage.id)!.zone;
      const ready = (h.heroic[stage.id] ?? 0) > 0;
      const best = keys.best[stage.id];
      return <Pressable key={stage.id} onPress={() => ready && onKey(stage.id)} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }}
        style={({ pressed }) => [styles.keyRow, { borderColor: ready ? zone.color : "#3a3446" }, !ready && { opacity: 0.45 }, pressed && styles.pressed]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stageName} numberOfLines={1}>{stage.name[lang]}</Text>
          <Text style={styles.small} numberOfLines={1}>{zone.name[lang]} · {ready ? (best ? c(lang, "keyBest", { n: best }) : c(lang, "keyNoBest")) : c(lang, "keyLocked")}</Text>
        </View>
        {ready ? <Text style={styles.keyGo}>{c(lang, "keyLevel", { n: keys.level })} ›</Text> : <Text style={styles.lock}>🔒</Text>}
      </Pressable>;
    })}
  </View>;
}

/** The briefing of a keyed run: the key, how much tougher, the twists, the rules and the rewards. */
function KeyCard({ lang, save, stageId, onClose, onStart }: { lang: Lang; save: CampaignSave; stageId: string; onClose: () => void; onStart: () => void }) {
  const { zone, stage } = stageById(stageId)!;
  const keys = save.keys ?? newKeys();
  const level = keys.level;
  const twists = keyTwists(weekKey(gameNow()), level).map((id) => twistDef(id)!);
  const k = keyScale(level);
  const portrait = stage.boss ? portraitOf(stage.boss) : undefined;
  const best = keys.best[stageId] ?? 0;
  return <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.scrim}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View entering={FadeIn.duration(200)} style={[styles.card, { borderColor: zone.color }]}>
        <ScrollView onStartShouldSetResponder={() => true} style={{ maxHeight: 620 }}>
          <Text style={[styles.zoneLevels, { color: zone.color }]}>{zone.name[lang]} · {c(lang, "heroic")} · {c(lang, "keysTitle")}</Text>
          <Text style={styles.cardTitle}>{stage.name[lang]}</Text>
          <Text style={styles.keyBig}>{c(lang, "keyLevel", { n: level })}</Text>
          {portrait ? <Image source={portrait} style={[styles.cardBoss, { width: 96, height: 96 }]} /> : null}
          <View style={styles.goal}><Text style={styles.goalText}>{c(lang, "keyHarder", { hp: k.foeHp, dmg: k.foeDmg, boss: k.bossHp })}</Text></View>
          {twists.map((tw) => <View key={tw.id} style={[styles.twist, { borderColor: tw.color }]}>
            <Text style={[styles.twistLabel, { color: tw.color }]}>{c(lang, "twist")} · {tw.name[lang]}</Text>
            <Text style={styles.twistText}>{tw.text[lang]}</Text>
          </View>)}
          <Text style={[styles.rules, { marginTop: 10 }]}>{c(lang, "keyRules", { time: clock(stage.length) })}</Text>
          <Text style={[styles.small, { marginTop: 6 }]}>{c(lang, "keyLoot", { gold: Math.round((keyGoldMult(level) - 1) * 100), embers: keyBestEmbers(level) })}</Text>
          {best ? <Text style={[styles.small, { marginTop: 4 }]}>{c(lang, "keyBest", { n: best })}</Text> : null}
          <Pressable onPress={onStart} style={({ pressed }) => [styles.startBtn, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.startText}>{c(lang, "keyStart", { n: level })}</Text>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

/** A keyed run's result: the key up or down, a fast clear, new bests and their embers. */
function KeyResult({ lang, outcome: o }: { lang: Lang; outcome: KeyOutcome }) {
  const up = o.after > o.played, down = o.after < o.played;
  return <Animated.View entering={FadeInUp.delay(1300)} style={[styles.rewardBox, { borderColor: up ? colors.gold : "#3a2c4c" }]}>
    <Text style={styles.rewardLabel}>{c(lang, "keysTitle").toUpperCase()}</Text>
    <Animated.Text entering={ZoomIn.delay(1450).springify().damping(9)} style={[styles.keyBig, { color: up ? "#ffd36a" : down ? "#e0624f" : "#e0d4ee" }]}>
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
    {gain.points ? <Text style={[styles.small, { color: seasonGainLine(lang, gain.points).color, marginTop: 4 }]}>{seasonGainLine(lang, gain.points).text}</Text> : null}
    {gain.codex.found.length ? <Text style={[styles.small, { color: "#ffcf8a", marginTop: 2 }]}>📖 {sw(lang, "gainCodex", { n: gain.codex.found.length, e: gain.codex.embers })}</Text> : null}
  </>;
}

export function ResultOverlay({ lang, save, hero, finished, onRetry, onNext, onDone, doneOnly, onBonusGold, onWear, extra, renown, retryLabel, backLabel }: {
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
  const short = useWindowDimensions().height < 740;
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
    console.log("TPDIAG overlay mounted");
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
  console.log("TPDIAG overlay render");
  return <Animated.View onLayout={(e) => console.log(`TPDIAG overlay layout ${JSON.stringify(e.nativeEvent.layout)}`)} entering={FadeIn.duration(350)} style={[StyleSheet.absoluteFill, styles.resultWrap]}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.resultPage, short && { paddingTop: 30 }]}>
      <Animated.View entering={ZoomIn.springify().damping(9)}><Outlined size={short ? 44 : result.won ? (title.length > 9 ? 52 : 62) : title.length > 9 ? 44 : 50} color={tone} edge={result.won ? "#6a2a00" : "#2a0808"} width={5}>{title}</Outlined></Animated.View>
      <Text style={styles.resultStage}>{found.stage.name[lang]}{r.firstClear ? ` · ${c(lang, "firstClear")}` : ""}</Text>
      {result.won ? <View style={styles.starRow}>
        {[1, 2, 3].map((n) => <Animated.Text key={n} entering={ZoomIn.delay(60 + n * 130).springify().damping(7)} style={[styles.bigStar, n === 2 && styles.bigStarMid, short && { fontSize: n === 2 ? 48 : 36, marginTop: n === 2 ? -6 : 0 }, n > result.stars && { color: "#3a3446" }]}>★</Animated.Text>)}
      </View> : null}
      {finished.fight ? <Animated.View entering={ZoomIn.delay(120)} style={styles.figures}>
        <Figure n={finished.fight.kills} word={c(lang, "figKills")} color="#ffd23c" />
        {finished.fight.pull ? <Figure n={finished.fight.pull} word={c(lang, "figPull")} color="#ff9a3a" prefix="x" /> : null}
        {finished.fight.combo >= 10 ? <Figure n={finished.fight.combo} word={c(lang, "figCombo")} color="#ff6a4a" /> : null}
      </Animated.View> : null}
      {finished.fall ? <FallCard lang={lang} fall={finished.fall} gear={betterInBag} short={short} /> : null}
      {result.won && r.items.length ? <LootReveal lang={lang} items={r.items} gear={h.gear} short={short} bagFull={r.bagFull} {...(onWear ? { onWear } : {})} /> : null}
      {r.levels > 0 ? <Animated.View entering={ZoomIn.delay(494).springify().damping(8)} style={styles.levelBadge}>
        <Text style={styles.levelBadgeText}>{c(lang, "levelUp", { n: h.level })}</Text>
        {h.level >= 10 ? <Text style={styles.small}>{c(lang, "newTalent")}</Text> : null}
      </Animated.View> : null}
      <Animated.View entering={FadeInUp.delay(342)} style={styles.spoils}>
        <View style={styles.spoil}><CountUp style={styles.rewardXp} to={r.xp} delay={340} prefix="+" /><Text style={styles.spoilWord}>{c(lang, "xp")}</Text></View>
        <View style={styles.spoil}><Money copper={r.gold} /><Text style={styles.spoilWord}>{c(lang, "gold")}</Text></View>
        {finished.account ? <View style={styles.spoil}><Embers n={finished.account.embers} prefix="+" style={styles.renownGain} /><Text style={styles.spoilWord}>{hw(lang, "embersWord")}</Text></View> : null}
        {finished.account ? <View style={styles.spoil}><Text style={styles.renownGain}>+{finished.account.renown}</Text><Text style={styles.spoilWord}>{hw(lang, "renownWord")}{a?.heat ? ` · ${hw(lang, "heatTag", { n: a.heat })}` : ""}</Text></View> : null}
      </Animated.View>
      {onBonusGold && !doneOnly ? <DoubleGoldOffer lang={lang} gold={r.gold} gaveUp={gaveUp} renownLevel={finished.account?.levelAfter ?? 0} onGranted={onBonusGold} /> : null}
      {finished.account && more ? <Animated.View entering={FadeInUp.delay(456)} style={styles.rewardBox}>
        {finished.account.levelAfter > finished.account.levelBefore ? <Animated.Text entering={ZoomIn.delay(570).springify().damping(8)} style={styles.renownUp}>{hw(lang, "renownUp", { n: finished.account.levelAfter })}</Animated.Text> : null}
        <SeasonLine lang={lang} gain={finished.season} />
        {finished.account.bestHeat ? <Text style={styles.small}>{hw(lang, "bestHeat", { n: finished.account.heat })}</Text> : null}
        {finished.account.bounties.map((b, i) => <Animated.View key={`b-${b.kind}`} entering={ZoomIn.delay(608 + i * 250).springify().damping(12)} style={styles.rewardRow}>
          <Text style={styles.small}>✓ {hw(lang, "bountyDone")}: {bountyText(lang, b)}</Text><Embers n={b.embers} prefix="+" style={styles.renownGain} />
        </Animated.View>)}
        {finished.account.bountyBonus ? <Animated.Text entering={ZoomIn.delay(646 + finished.account.bounties.length * 250).springify().damping(10)} style={styles.renownUp}>{hw(lang, "bountyBonus", { n: finished.account.bountyBonus })}</Animated.Text> : null}
        {finished.account.unlocked.length ? <Text style={styles.rewardLabel}>{hw(lang, "unlocked").toUpperCase()}</Text> : null}
        {finished.account.unlocked.map((u, i) => <Animated.View key={`${u.kind}-${u.id}`} entering={ZoomIn.delay(646 + i * 250).springify().damping(10)}><UnlockRow lang={lang} unlock={u} open /></Animated.View>)}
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
  return <Pressable onPress={() => { if (Date.now() - born.current > 500) onPress(); }} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.bigBtn, pressed && { transform: [{ scale: 0.96 }, { translateY: 3 }] }]}>
    <Outlined size={label.length > 14 ? 26 : 36} edge="#7a2c04" width={3}>{label}</Outlined>
  </Pressable>;
}

export const styles = StyleSheet.create({
  figures: { flexDirection: "row", alignSelf: "stretch", marginTop: 6, marginBottom: 2 },
  figureWord: { color: "#e8dcc8", fontSize: 13, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 4, ...TITLE },
  bigStarMid: { fontSize: 74, marginTop: -14 },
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
  muted: { color: colors.muted, fontSize: 13, marginTop: 4 },
  small: { color: colors.muted, fontSize: 12 },
  pressed: { transform: [{ scale: 0.98 }] },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 14, marginHorizontal: -5 },
  gridCell: { width: "33.33%", padding: 5 },
  switchRow: { alignSelf: "flex-end", marginTop: 6 },
  switchText: { color: colors.gold, fontSize: 13, fontWeight: "700" },
  charRow: { flexDirection: "row", alignItems: "center", borderWidth: 1.5, borderRadius: 14, padding: 10, marginTop: 12, backgroundColor: "#170f20" },
  heroCard: { alignItems: "center", borderWidth: 1.5, borderRadius: 14, paddingVertical: 10, backgroundColor: "#170f20" },
  ribbon: { position: "absolute", top: -8, right: -6, backgroundColor: colors.gold, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  ribbonText: { color: "#1a1206", fontWeight: "800", fontSize: 10 },
  heroImg: { width: 64, height: 64 },
  heroName: { fontWeight: "800", fontSize: 14, marginTop: 2 },
  role: { fontSize: 12 },
  goldRow: { alignItems: "center", marginTop: 16 },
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
  modeBtn: { flex: 1, borderWidth: 1, borderColor: "#5a4a28", borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  modeOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  modeText: { color: colors.gold, fontWeight: "800" },
  continue: { marginTop: 12, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 14, shadowColor: colors.gold, shadowOpacity: 0.4, shadowRadius: 12, elevation: 6 },
  continueText: { color: colors.ink, fontWeight: "900", fontSize: 15, ...TITLE },
  section: { color: colors.gold, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: 20, marginBottom: 6 },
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
  lock: { fontSize: 22 },
  zoneHead: { minHeight: 200, justifyContent: "space-between", overflow: "hidden", marginBottom: 12 },
  zoneHeadShade: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(8,5,12,0.5)" },
  path: { width: 3, height: 12, marginLeft: 31, borderRadius: 2 },
  stage: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, borderWidth: 1, borderColor: "#33284a", backgroundColor: "#160f1f", padding: 10 },
  node: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: "#0e0914" },
  nodeImg: { width: 36, height: 36, borderRadius: 18 },
  nodeText: { color: "#fff6e0", fontSize: 16, fontWeight: "900" },
  stageKind: { color: colors.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  stageName: { color: "#f3e9ff", fontSize: 15, fontWeight: "800", marginTop: 1, ...TITLE },
  stageBoss: { width: 40, height: 40 },
  stageBossBig: { width: 56, height: 56 },
  stageStars: { color: "#ffd36a", fontSize: 13, letterSpacing: 1 },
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
  startBtn: { marginTop: 14, backgroundColor: colors.gold, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  startText: { color: colors.ink, fontWeight: "900", fontSize: 17, ...TITLE },
  ghostBtn: { borderWidth: 1, borderColor: colors.gold, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  ghostText: { color: colors.gold, fontWeight: "800", fontSize: 15, ...TITLE },
  resultWrap: { backgroundColor: "rgba(8,4,14,0.93)" },
  resultPage: { padding: 22, paddingTop: 48, paddingBottom: 18 },
  resultTitle: { fontSize: 52, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 16, ...TITLE },
  resultStage: { color: "#e0d4ee", textAlign: "center", fontSize: 16, marginTop: 2 },
  starRow: { flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 4 },
  bigStar: { color: "#ffd36a", fontSize: 54, textShadowColor: "#ffb400", textShadowRadius: 18 },
  rewardBox: { marginTop: 16, backgroundColor: "#160f1f", borderRadius: 14, borderWidth: 1, borderColor: "#3a2c4c", padding: 14, gap: 8 },
  spoils: { flexDirection: "row", justifyContent: "space-around", marginTop: 8, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(255,181,46,0.35)" },
  spoil: { alignItems: "center", flex: 1, justifyContent: "flex-end", gap: 2 },
  spoilWord: { color: colors.muted, fontSize: 11, fontWeight: "700" },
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
