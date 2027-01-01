// The run itself, full screen: the Skia canvas drawn every frame, the floating stick, the timer and kills, the boss banner, the
// level-up cards, the pause menu, the 3-2-1 and the result. The engine runs on the JS thread at 30 steps a second; the picture
// is recorded each frame between the last two steps (src/play/render.ts) and shown by the Canvas on the UI thread.
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Image, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent, type NativeTouchEvent, type ViewProps } from "react-native";
import { Canvas, Picture, createPicture, type SkPicture } from "@shopify/react-native-skia";
import { useSharedValue } from "react-native-reanimated";
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useAnimatedStyle, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { ALL_WEAPONS, BOSSES, COMBO_STEPS, ENDINGS, ENGINE_VERSION, FEAT_MAX, HEROES, MONSTERS, RUSH_END_AT, RUSH_FRENZY_AT, comboMult, featDef, frenzyAt, omenDef, passiveDef, scoreOf, secondsOf, weaponDef, type HeroId, type Offer, type RunState } from "./engine";
import { RAID_ART } from "./atlas-raid";
import { FOE_SHEET } from "./atlas-foes";
import { FOE_SHEET_FILES } from "./foe-sheets";
import { SKIN_SHEETS } from "./skin-sheets";
import { HERO_LOOK, type Wear } from "./looks";
import { SET_IDS } from "./atlas-shop";
import { SET_SHEETS } from "./shop-sheets";
import { Fx, FrameMeter, FramePace, FrameWatch, StartGate } from "./fx";
import { loadGameImage, useGameImage, useSmallImages } from "./gameImages";
import { decorFor, drawFrame, viewUnits, type Images } from "./render";
import { Session, type SessionInit } from "./session";
import { Fingers } from "./fingers";
import { directionOf, idleStick } from "./stick";
import { Sound, warmSounds } from "./sound";
import { crowdThin, loadPrefs, playPrefs, readMeterOn, readSoundOn, savePrefs, writeMeterOn, type PlayPrefs, writeSavedRun, writeSoundOn, clearSavedRun } from "./save";
import { ResultView, type RunResult } from "./ResultView";
import type { DailyView } from "./daily";
import { clock, w, type WordKey } from "./words";
import { ICONS, PORTRAITS, morePortraits } from "./art";
import { cooldownLeft, targetOf, yell, type Target } from "./hud";
import { QUALITY } from "./heroes";
import { cardChanges, cardMs, featText, heldOf, raised } from "./cards";
import { TITLE } from "./font";
import { CARD_SPEED, Combo, FIRST_CARD_MS, FoeLine, Fuse, LINE_TWO, LiveCards, PullButton, PARTY_CARDS_DOWN, PULL_UP, PullCount, Shout, blitzView, cardAt, pullAt, sameBlitz, type BlitzView } from "./BlitzHud";
import { shrineDef, twistDef } from "../campaign/twists";
import { Glyph } from "./Glyph";
import { LoadingScene } from "./LoadingScene";
import { HEFT } from "./heft";
import { PRESS, pop } from "../game/motion";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs literal require() paths */
const ATLAS_PNG = require("../../assets/play/atlas.png") as number;
const FLOORS: Record<string, number> = {
  crypt: require("../../assets/play/floor-crypt.jpg"), ossuary: require("../../assets/play/floor-ossuary.jpg"), flooded: require("../../assets/play/floor-flooded.jpg"),
  vale: require("../../assets/play/floor-vale.jpg"),
  fields: require("../../assets/play/floor-fields.jpg"),
  gloam: require("../../assets/play/floor-gloam.jpg"),
  fen: require("../../assets/play/floor-fen.jpg"),
  dunes: require("../../assets/play/floor-dunes.jpg"),
  frost: require("../../assets/play/floor-frost.jpg"),
  frost_crypt: require("../../assets/play/floor-frost_crypt.jpg"),
  cinder: require("../../assets/play/floor-cinder.jpg"),
  blight: require("../../assets/play/floor-blight.jpg"),
  sunken_court: require("../../assets/play/floor-sunken_court.jpg"),
  roost: require("../../assets/play/floor-roost.jpg"),
  hollow_crown: require("../../assets/play/floor-hollow_crown.jpg")
};
const WALLS: Record<string, number> = {
  crypt: require("../../assets/play/wall-crypt.jpg"), ossuary: require("../../assets/play/wall-ossuary.jpg"), flooded: require("../../assets/play/wall-flooded.jpg"),
  vale: require("../../assets/play/wall-vale.jpg"),
  fields: require("../../assets/play/wall-fields.jpg"),
  gloam: require("../../assets/play/wall-gloam.jpg"),
  fen: require("../../assets/play/wall-fen.jpg"),
  dunes: require("../../assets/play/wall-dunes.jpg"),
  frost: require("../../assets/play/wall-frost.jpg"),
  frost_crypt: require("../../assets/play/wall-frost_crypt.jpg"),
  cinder: require("../../assets/play/wall-cinder.jpg"),
  blight: require("../../assets/play/wall-blight.jpg"),
  sunken_court: require("../../assets/play/wall-sunken_court.jpg"),
  roost: require("../../assets/play/wall-roost.jpg"),
  hollow_crown: require("../../assets/play/wall-hollow_crown.jpg")
};
/** The campaign's own sheet (its monsters, named foes and zone props), loaded only for a campaign stage. */
const CAMPAIGN_ATLAS_PNG = require("../../assets/play/atlas-campaign.png") as number;
const CHEST_PNG = require("../../assets/play/ui/chest.webp") as number;
const SHOP_ATLAS_PNG = require("../../assets/play/atlas-shop.webp") as number;
const RAID_ATLAS_PNG = require("../../assets/play/atlas-raid.png") as number;
/* eslint-enable @typescript-eslint/no-require-imports */


/** Loads what every fight needs before the first one is opened (the home does this once it has settled). */
export function warmUp(): void {
  void loadGameImage(ATLAS_PNG).then(() => loadGameImage(CAMPAIGN_ATLAS_PNG));
  void readSoundOn().then((on) => { if (on) warmSounds(); });
}

/** The shop's sheets, for a player who wears a piece: the first fight then opens as fast as anyone's. */
export function warmShopArt(wear: Wear): void {
  if (needsShopAtlas(wear)) void loadGameImage(SHOP_ATLAS_PNG);
  const set = wear.set ? SET_SHEETS[wear.set] : undefined;
  if (set !== undefined) void loadGameImage(set, true);
}
/** Whether something worn is drawn from the shop's shared sheet (an outfit has its own). */
const needsShopAtlas = (w: Wear | null | undefined): boolean => !!w && !!(w.back || w.pet || w.finish || w.trail || w.pull);

/** Send a checkpoint or the end to the bot; resolves with the bot's answer, or null when it could not be reached. */
export type Submit = (log: string, final: boolean) => Promise<DailyView | null>;

/** What the screen's frames and bars show, refreshed ten times a second from the run. */
interface Hud {
  party: { name: string; hero: HeroId; hp: number; maxHp: number; alive: boolean; raise?: number }[];
  /** Co-op: my hero fell and waits for a partner to raise them. */
  down?: boolean;
  seconds: number; kills: number; level: number; hp: number; maxHp: number; target: Target | null;
  /** The way to the next card, 0 to 1 (in 1/40): the thin bar under my Health in a one-minute fight. */
  xp: number;
  bar: { id: string; level: number; awake: boolean; cd: number }[];
  /** The crypt rush (engine 4): seconds left, the combo and its multiplier (tenths), the points so far, the frenzy, and how much
   * of the combo's two-second window is left (0 to 1, in tenths). */
  rush?: { left: number; combo: number; mult: number; score: number; frenzy: boolean; window: number };
  /** One-minute fights: the fuse, the PULL and the combo (BlitzHud.tsx). */
  blitz?: BlitzView;
}
function rushHud(run: RunState): Hud["rush"] {
  const r = run.rush;
  if (!r) return undefined;
  const live = run.tick <= r.comboUntil ? r.combo : 0;
  return { left: Math.max(0, Math.ceil((RUSH_END_AT - run.tick) / 30)), combo: live, mult: comboMult(live), score: scoreOf(run), frenzy: run.tick >= frenzyAt(run),
    window: live ? Math.round(((r.comboUntil - run.tick) / COMBO_STEPS) * 10) / 10 : 0 };
}
function hudOf(run: RunState, lang: Lang, ghosts: Session["ghosts"] = [], partners: Session["partners"] = []): Hud {
  return {
    party: partners.length ? partners.map((p) => ({ name: p.name, hero: p.hero, hp: p.hp, maxHp: p.maxHp, alive: p.alive, raise: p.raise }))
      : ghosts.map((g) => ({ name: g.name, hero: g.hero, hp: g.run.hp, maxHp: g.run.maxHp, alive: g.alive })),
    down: partners.length ? !run.alive : false,
    seconds: secondsOf(run), kills: run.kills, level: run.level, hp: run.hp, maxHp: run.maxHp, target: targetOf(run, lang), xp: run.xpNext > 0 ? Math.round(Math.min(1, run.xp / run.xpNext) * 40) / 40 : 0,
    bar: run.weapons.map((x, i) => ({ id: x.id, level: x.level, awake: x.awake, cd: Math.round(cooldownLeft(run, i) * 20) / 20 })),
    rush: rushHud(run), blitz: blitzView(run)
  };
}
const sameRush = (a: Hud["rush"], b: Hud["rush"]) => a === b || (!!a && !!b && a.left === b.left && a.combo === b.combo && a.score === b.score && a.frenzy === b.frenzy && a.window === b.window);
const sameHud = (a: Hud, b: Hud) => a.party.length === b.party.length && a.party.every((p, i) => p.hp === b.party[i]?.hp && p.alive === b.party[i]?.alive && p.raise === b.party[i]?.raise) && a.down === b.down && a.xp === b.xp && a.seconds === b.seconds && a.kills === b.kills && a.level === b.level && a.hp === b.hp && a.maxHp === b.maxHp
  && a.target?.key === b.target?.key && Math.round((a.target?.pct ?? 0) * 100) === Math.round((b.target?.pct ?? 0) * 100)
  && a.bar.length === b.bar.length && a.bar.every((x, i) => x.cd === b.bar[i]!.cd && x.level === b.bar[i]!.level && x.awake === b.bar[i]!.awake) && sameRush(a.rush, b.rush) && sameBlitz(a.blitz, b.blitz);

/** A co-op session's cards (coop/session.ts): on screen while the fight goes on, picked through the relay. */
interface CoopCards {
  offers: Offer[]; offersKey: string; waitingPick: boolean; behind: number;
  /** AI allies: the world slows down while the cards are up (coop/cardPace.ts), and the middle one is taken when the time is out, as in a solo fight. */
  slowCards: boolean;
  /** AI allies: the fight is on this phone alone, so it can wait for the 3-2-1 and for the picture. */
  alone: boolean;
  /** Real players: the game itself takes the middle card in this many ms, and I choose behind a shield (engine CARD_SHIELD); 0 otherwise. */
  cardMs: number;
}
const coopOf = (session: Session): CoopCards | null => (session.mode === "coop" ? (session as unknown as CoopCards) : null);

/** How long the world holds on a level-up's burst before the cards are dealt. */
const LEVEL_BEAT_MS = 520;
const WEB = Platform.OS === "web";

/** Cards ignore taps this long after they appear. */
const CARD_GUARD_MS = 350;

/** CC-BY 3.0 credit for the fight music (each track named); sound effects by Kenney (CC0). */
const MUSIC_CREDIT = "Music: \"Heated Lands\", \"Showdown of Misdeeds\" and \"Can't Stop Winning\" composed by Jonathan Shaw (www.jshaw.co.uk), CC-BY 3.0. Sound effects: Kenney (www.kenney.nl), CC0.";

type Ui = "countdown" | "play" | "paused" | "levelup" | "confirm" | "result";

export function GameScreen({ lang, init, guild, submit, onExit, onPracticeAgain, onScore, practiceBest, playerName, onFinish, heroLevel, title, tutorial, makeSession, leaveSure }: {
  lang: Lang; init: SessionInit; guild: string | null; submit: Submit | null; onExit: () => void; onPracticeAgain: () => void; /** The run is over: its score and its log. */ onScore: (score: number, log: string) => void; practiceBest: number;
  /** The member's own character, when they play as one: shown on the unit frame. */
  playerName?: string | null;
  /** Campaign stages: the campaign shows its own result (stars, experience, loot) instead of the score screen. */
  onFinish?: (run: RunState, gaveUp: boolean) => void;
  /** Leaving costs something: asked first, in these words (a Hardcore hero). */
  leaveSure?: string | undefined;
  /** Campaign stages: the hero's level on the unit frame (instead of the run's card level) and the stage's name at the start. */
  heroLevel?: number; title?: string;
  /** A player's very first fight: after the move hint, short lines on attacking, shards and cards. */
  tutorial?: boolean;
  /** Co-op: the party session stepped by the relay (coop/session.ts) instead of a solo one. */
  makeSession?: () => Session;
}) {
  const insets = useSafeAreaInsets();
  // one session per screen: makeSession is read once
  const session = useMemo(() => (makeSession ? makeSession() : new Session(init)), [init]);
  const coop = coopOf(session);
  const [coopCards, setCoopCards] = useState<{ key: string; offers: Offer[]; ms: number; shield: boolean } | null>(null);
  const [coopWaiting, setCoopWaiting] = useState(false);
  const fx = useMemo(() => new Fx(session.run), [session]);
  const decor = useMemo(() => decorFor(session.run), [session]);
  const sound = useMemo(() => new Sound(), []);
  // a phone already known to struggle starts light, instead of stuttering for three seconds first
  const watch = useMemo(() => new FrameWatch(playPrefs().slow && playPrefs().crowd === "auto"), []);
  // the fight waits for its first pictures to be on the screen (not online: the party does not wait)
  const gate = useMemo(() => new StartGate(), []);
  const pace = useMemo(() => new FramePace(), []);
  const meter = useMemo(() => new FrameMeter(), []);
  const [meterOn, setMeterOn] = useState(false);
  const meterOnRef = useRef(false);
  const [meterText, setMeterText] = useState("");
  useEffect(() => { void readMeterOn().then((on) => { meterOnRef.current = on; setMeterOn(on); }); }, []);
  const atlas = useGameImage(ATLAS_PNG);
  // the campaign's sprite sheet: campaign and co-op only (the crypt rush has mods too, but only daily-crypt monsters)
  const campaignArt = !!session.run.mods && !session.run.rush;
  const atlas2 = useGameImage(campaignArt ? CAMPAIGN_ATLAS_PNG : null);
  const raidArt = RAID_ART.has(session.run.boss);
  const atlas3 = useGameImage(raidArt ? RAID_ATLAS_PNG : null);
  // a painted named campaign foe: its zone's small sheet
  const foeSheet = FOE_SHEET_FILES[FOE_SHEET[session.run.boss] ?? ""];
  const foeArt = !raidArt && foeSheet !== undefined;
  const atlas4 = useGameImage(foeArt ? foeSheet : null);
  // what the hero and any partner wear from the shop (game/shop.ts)
  const { shopArt, setSheets } = useMemo(() => {
    const worn = [HERO_LOOK.wear?.(session.run.hero), ...session.partners.map((p) => p.wear)];
    return { shopArt: worn.some(needsShopAtlas), setSheets: [...new Set(worn.flatMap((w) => (w?.set && SET_SHEETS[w.set] !== undefined ? [SET_SHEETS[w.set]!] : [])))] };
  }, [session]);
  const atlas5 = useGameImage(shopArt ? SHOP_ATLAS_PNG : null);
  // the outfits' own sheets, the same way as a painted set: the usual hero stands in until each is read
  const setImages = useSmallImages(setSheets);
  // the painted set my hero wears (looks.ts HERO_LOOK, set before the fight): the usual hero stands in until its sheet is read. An outfit from the shop goes over it
  const skinSheet = useMemo(() => (HERO_LOOK.skin && !HERO_LOOK.wear?.(session.run.hero).set ? SKIN_SHEETS[HERO_LOOK.skin][session.run.hero] : null), [session]);
  const skin = useGameImage(skinSheet);
  const floor = useGameImage(FLOORS[session.run.arena] ?? FLOORS.crypt!);
  const wall = useGameImage(WALLS[session.run.arena] ?? WALLS.crypt!);
  const picture = useSharedValue<SkPicture>(createPicture(() => {}));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [fingers] = useState(() => new Fingers());
  // a one-minute fight (Trash Pull) starts at once: no 3-2-1, no briefing
  const blitz = !!session.run.blitz;
  const [ui, setUi] = useState<Ui>(blitz ? "play" : "countdown");
  const [prefs, setPrefs] = useState<PlayPrefs>(playPrefs());
  useEffect(() => { void loadPrefs().then((p) => setPrefs({ ...p })); }, []);
  const [shout, setShout] = useState<{ text: string; small?: string } | null>(null);
  const [pulled, setPulled] = useState<{ n: number; key: number } | null>(null);
  // the cards that came up while the fight goes on: `ms` until the middle one is taken (0: they wait)
  // the last beat before the result: the boss falls in full view, or the hero goes down (ms)
  const fellAt = useRef(0), fallMs = useRef(0), ringSeen = useRef({ at: 0, n: 0 });
  const [left, setLeft] = useState(false); // left from the pause menu: the menu goes before the result comes
  const [live, setLive] = useState<{ key: number; offers: Offer[]; ms: number; hint: string | null } | null>(null);
  const liveRef = useRef(false), cardsLeft = useRef(0), cardPace = useRef(1), begun = useRef(false);
  const dealLive = useRef<() => void>(() => {}), takeCard = useRef<(index: number, late: boolean) => void>(() => {});
  // the stage twist (campaign/twists.ts): its name and rule, big, as the fight starts; then a small chip under the clock
  const twist = twistDef(session.run.mods?.twist);
  const [twistIntro, setTwistIntro] = useState(false);
  // shrines (solo campaign): the deal when one rises, and the deal the hero carries (shrineDef ids)
  const [shrineNote, setShrineNote] = useState<string | null>(null);
  const [boonOn, setBoonOn] = useState<string | null>(null);
  const shrineSeen = useRef<number[]>([]);
  const boonRef = useRef<string | null>(null);
  const twistShown = useRef(false);
  useEffect(() => {
    if (!twist || ui !== "play" || twistShown.current) return;
    twistShown.current = true;
    if (session.run.tick > 90) return;
    setTwistIntro(true); sound.play("horn");
    // no cleanup: a level-up during the intro must not leave it stuck on (a set after unmount does nothing)
    setTimeout(() => setTwistIntro(false), 3900);
  }, [twist, ui, session, sound]);
  const uiRef = useRef<Ui>(blitz ? "play" : "countdown");
  const setPhase = useCallback((next: Ui) => { uiRef.current = next; setUi(next); }, []);
  const [count, setCount] = useState(3);
  // The HUD (unit frame, clock, target, party, action bar) re-renders on its own from this store, ten times a second, so the
  // whole game screen is not re-rendered while the frame loop runs (that cost a dropped frame every tenth of a second).
  const hudStore = useMemo(() => new HudStore(hudOf(session.run, lang, session.ghosts, session.partners)), [session, lang]);
  const [down, setDown] = useState(false);
  // a boss's yell under the target frame, and what was already said (each line once a run)
  const [yellLine, setYellLine] = useState<string | null>(null);
  const said = useRef(new Set<string>());
  const seenElites = useRef(new Set<number>());
  // objective stages and boss mechanics (engine 3.1): what the banner last said
  const goalSeen = useRef(-1), mechAt = useRef(0), wardsSeen = useRef(0);
  const [banner, setBanner] = useState<string | null>(null);

  const [offers, setOffers] = useState<Offer[]>([]);
  // the moment between the level-up and its cards (the level reached, 0 when none) and a weapon that just awakened
  const [levelBeat, setLevelBeat] = useState(0);
  const [awoke, setAwoke] = useState<string | null>(null);
  /** One card-dealing sound per card, as they fly in. */
  const dealSounds = useCallback((n: number) => { for (let i = 0; i < n; i++) setTimeout(() => sound.play("deal"), 90 + i * 110); }, [sound]);
  // what an elite's chest raised, shown for a moment under the timer (engine 3 chests raise two things, with no card screen)
  const [chestGain, setChestGain] = useState<{ id: string; level: number }[] | null>(null);
  // cards ignore taps for a moment after they appear, so a thumb still steering cannot pick one by accident
  const cardsAt = useRef(0);
  const [soundOn, setSoundOn] = useState(true);
  const [result, setResult] = useState<RunResult | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "offline" | "refused">("idle");
  const [board, setBoard] = useState<DailyView | null>(null);
  const slowMo = useRef(1);
  // hints: "drag" until the first move; in a first fight (tutorial) then attacking, shards and cards, one at a time
  const hint = useRef<{ step: number; until: number }>({ step: session.run.tick === 0 ? 0 : 9, until: 0 });
  const [showHint, setShowHint] = useState<WordKey | null>(session.run.tick === 0 ? "drag" : null);
  const ended = useRef(false);
  const coopKey = useRef("");
  const coopWaitRef = useRef(false);
  const coopPicked = useRef(-1), coopLeft = useRef(0);
  const coopPickRef = useRef<(index: number, late?: boolean) => void>(() => undefined);
  const lastHud = useRef(0);
  const downRef = useRef(false);

  const bossName = BOSSES.find((b) => b.id === session.run.boss)!.name[lang];
  // the six-minute crypt enrages at 5:00; a campaign stage one minute before its end; the crypt rush at its frenzy (0:50)
  const enrageAt = session.run.rush ? RUSH_FRENZY_AT / 30 : session.run.mods?.blitz ? session.run.mods.blitz.fuse / 30 : session.run.mods ? Math.round(session.run.mods.endAt / 30) - 60 : 300;
  const omen = session.run.rush ? omenDef(session.run.rush.omen) : undefined;

  // ---- saving ----
  const saveLocal = useCallback(() => {
    if (session.mode === "campaign" || session.mode === "coop") return;
    void writeSavedRun({ mode: session.mode, guild, day: session.day, seed: session.seed, hero: session.run.hero, log: session.log, savedAt: Date.now() });
    session.saved();
  }, [session, guild]);
  const checkpoint = useCallback(() => {
    saveLocal();
    if (submit && session.mode === "daily") void submit(session.log, false).catch(() => null);
  }, [saveLocal, submit, session]);

  const sendEnd = useCallback(async () => {
    if (session.mode === "coop") return;
    if (!submit || session.mode !== "daily") { await clearSavedRun(session.mode); return; }
    setSaveState("saving");
    try {
      const answer = await submit(session.log, true);
      if (answer) { setBoard(answer); setSaveState("saved"); await clearSavedRun(session.mode); }
      else setSaveState("offline");
    } catch { setSaveState("refused"); }
  }, [submit, session]);

  const finish = useCallback((gaveUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    const run = session.run;
    sound.music(false);
    sound.play(run.won || (run.alive && !gaveUp) ? "victory" : "defeat");
    if (onFinish) { onFinish(run, gaveUp); return; }
    saveLocal();
    const score = scoreOf(run);
    setResult({ run, score, gaveUp, mode: session.mode, practiceBest, day: session.day });
    onScore(score, session.log);
    setPhase("result");
    void sendEnd();
  }, [session, sound, saveLocal, setPhase, sendEnd, practiceBest, onScore, onFinish]);

  // ---- sound on/off and start ----
  useEffect(() => {
    let live = true;
    void readSoundOn().then(async (on) => { if (!live) return; setSoundOn(on); await sound.start(on, session.run.hero); if (live && uiRef.current === "play") sound.music(true); });
    return () => { live = false; sound.stop(); };
  }, [sound]);

  // the run is claimed (daily) and saved the moment it starts
  useEffect(() => { if (session.run.tick === 0 && !session.run.log.picks.length) checkpoint(); }, [session, checkpoint]);

  // a resumed run that stopped on the cards shows them at once
  useEffect(() => { if (session.run.phase === "levelup") { setOffers(session.run.offers); cardsAt.current = Date.now(); setPhase("levelup"); } else if (session.run.phase === "done") finish(false); }, [session, setPhase, finish]);

  // ---- 3, 2, 1 ----
  useEffect(() => {
    if (ui !== "countdown") return;
    setCount(3);
    sound.play("beep");
    let n = 3;
    const timer = setInterval(() => {
      n--;
      if (n > 0) { setCount(n); sound.play("beep"); }
      else if (n === 0) { setCount(0); sound.play("go"); }
      else { clearInterval(timer); setPhase("play"); sound.music(true); }
    }, 650);
    return () => clearInterval(timer);
  }, [ui, sound, setPhase]);

  // ---- pause when the app goes to the background ----
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      // a co-op run goes on without me (my hero stands still): nothing to pause
      if (state !== "active" && uiRef.current === "play" && session.mode !== "coop") { checkpoint(); sound.music(false); setPhase("paused"); }
    });
    return () => sub.remove();
  }, [checkpoint, sound, setPhase, session]);

  // ---- the frame loop ----
  useEffect(() => {
    if (!atlas || !floor || !wall || !size.width || (campaignArt && !atlas2) || (raidArt && !atlas3) || (foeArt && !atlas4) || (shopArt && !atlas5)) return;
    const sets = setImages.size ? SET_IDS.map((id) => setImages.get(SET_SHEETS[id]!)) : undefined;
    const images: Images = { atlas, atlas2, atlas3, atlas4, atlas5, sets, skin, floor, wall };
    let raf = 0, last = 0, lastWork = 0;
    const pictures: SkPicture[] = [];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // on a fast screen that cannot keep up, a steady 60 (FramePace)
      if (!pace.draw(now, last ? (now - last) / 1000 : 0, lastWork)) return;
      const began = performance.now();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      const dtMs = last ? now - last : 16.7;
      last = now;
      const open = gate.open(now, dtMs);
      const lowEnd = open ? watch.tick(dt) : watch.low;
      fx.lowEnd = lowEnd;
      const run = session.run;
      const stepping = run.phase === "play" && (coop && !coop.alone ? uiRef.current !== "result" : open && (coop ? uiRef.current !== "result" && uiRef.current !== "countdown" : uiRef.current === "play"));
      if (stepping) {
        slowMo.current = Math.min(1, slowMo.current + dt * 1.6);
        if (blitz) {
          if (!begun.current) { begun.current = true; sound.play("go"); setShout({ text: w(lang, "goShout"), ...(title ? { small: title } : {}) }); setTimeout(() => setShout(null), 900); }
          // cards up: the world slows (or waits, when the player asked for time), and the middle card is taken when time runs out
          const want = liveRef.current ? (playPrefs().cardTime ? 0 : CARD_SPEED) : 1;
          cardPace.current += (want - cardPace.current) * Math.min(1, dt * (want < 1 ? 14 : 7));
          if (want === 0 && cardPace.current < 0.03) cardPace.current = 0;
          if (liveRef.current && cardsLeft.current > 0) { cardsLeft.current -= dtMs; if (cardsLeft.current <= 0) takeCard.current(Math.min(1, run.offers.length - 1), true); }
          if (lowEnd && !playPrefs().slow) {
            // this phone can't keep up: fewer monsters from now on, unless the player chose the full crowd
            void savePrefs({ slow: true });
            if (playPrefs().crowd === "auto" && run.mods?.blitz) run.mods.blitz.thin = crowdThin();
          }
        }
        fx.calm = playPrefs().calm;
        const dir = uiRef.current === "play" ? directionOf(fingers.stick) : 0;
        const h = hint.current;
        if (h.step < 9) {
          // 0 drag -> 1 you attack on your own (4 s) -> 2 walk over shards (until one is picked up, at most 8 s) -> done
          if (h.step === 0 && dir) { if (tutorial && blitz) { h.step = 2; setShowHint(null); } else if (tutorial) { h.step = 1; h.until = run.tick + 4 * 30; setShowHint("tutAttack"); } else { h.step = 9; setShowHint(null); } }
          else if (blitz && h.step >= 1) {
            // a first one-minute fight: the PULL first (it is ready at once), then that the hero attacks alone
            if (h.step === 2 && hudStore.get().blitz?.ready) { h.step = 3; setShowHint("tutPull"); }
            else if (h.step === 3 && run.blitz!.pulls) { h.step = 4; h.until = run.tick + 5 * 30; setShowHint("tutAttack"); }
            else if (h.step === 4 && run.tick >= h.until) { h.step = 9; setShowHint(null); }
          }
          else if (h.step === 1 && run.tick >= h.until && run.shards.length) { h.step = 2; h.until = run.tick + 8 * 30; setShowHint("tutShards"); }
          else if (h.step === 2 && (run.xp > 0 || run.level > 1 || run.tick >= h.until)) { h.step = 9; setShowHint(null); }
        }
        const held = heldOf(run);
        // co-op never slows time: every phone must keep the relay's pace
        const out = session.advance(dt * 1000 * (coop ? 1 : slowMo.current * cardPace.current), dir);
        if (out.events.length) fx.react(out.events, run, now, (cue, rate) => sound.play(cue, rate));
        const say = (moment: "arrive" | "half" | "enrage" | "fall") => {
          if (said.current.has(moment)) return;
          said.current.add(moment);
          setYellLine(`${bossName} ${w(lang, "yells")}: ${yell(run.boss, moment, lang)}`);
          setTimeout(() => setYellLine(null), 4500);
        };
        const warn = (text: string) => { setBanner(text); setTimeout(() => setBanner(null), 2600); };
        for (const m of run.monsters) {
          if (m.elite && !seenElites.current.has(m.id)) { seenElites.current.add(m.id); warn(w(lang, "eliteComes", { name: MONSTERS[m.k]!.name[lang] })); sound.play("horn"); }
          if (m.boss && m.hp * 2 < m.maxHp) say("half");
        }
        // the scare: the ground opens all around, then a ring of monsters climbs out and the PULL is ready for it
        if (run.blitz) {
          const seen = ringSeen.current;
          if (run.blitz.ringAt && run.blitz.ringAt !== seen.at) { seen.at = run.blitz.ringAt; setAwoke(null); setChestGain(null); setBanner(null); setShout({ text: w(lang, "surrounded") }); sound.play("horn"); fx.trauma = Math.min(1, fx.trauma + 0.35); }
          if (run.blitz.ring > seen.n) { seen.n = run.blitz.ring; fx.sprung(run); slowMo.current = 0.3; setShout({ text: w(lang, "surrounded"), small: w(lang, "surroundedPull") }); setTimeout(() => setShout(null), 1100); }
        }
        if (run.bossSpawned && !run.bossDown && run.tick >= enrageAt * 30 && !said.current.has("enrage")) { say("enrage"); if (!run.rush) warn(w(lang, blitz ? "overtime" : "enrage")); }
        if (run.mods?.blitz && run.tick >= run.mods.blitz.frenzy && !said.current.has("frenzy")) { said.current.add("frenzy"); warn(w(lang, "spellFrenzy")); sound.play("horn"); }
        // the crypt rush: the frenzy (double points) at 0:50, or as soon as the Crypt Lord falls; the last ten seconds after an early frenzy
        if (run.rush) {
          if (run.tick >= frenzyAt(run) && !said.current.has("frenzy")) { said.current.add("frenzy"); warn(run.bossDown ? w(lang, "frenzyEarly") : w(lang, "frenzy")); sound.play("horn"); }
          if (run.bossDown && run.tick >= RUSH_FRENZY_AT && frenzyAt(run) < RUSH_FRENZY_AT && !said.current.has("last")) { said.current.add("last"); warn(w(lang, "lastTen")); }
        }
        const fr = lang === "fr";
        if (run.objs?.length) {
          const got = run.objs.filter((o) => o.got).length, gate = run.objs[0]!.k === "gate";
          if (goalSeen.current < 0) {
            goalSeen.current = got;
            warn(blitz ? w(lang, gate ? "gateHint" : "stonesHint", { n: run.objs.length }) : gate ? (fr ? "Traverse la carte jusqu'à la porte (suis la flèche)" : "Cross the map to the gate (follow the arrow)")
              : (fr ? `Réclame les ${run.objs.length} pierres runiques (suis la flèche)` : `Claim the ${run.objs.length} rune stones (follow the arrow)`));
          } else if (got > goalSeen.current) {
            goalSeen.current = got;
            sound.play("chest");
            warn(got === run.objs.length ? (gate ? (fr ? "La porte s'ouvre..." : "The gate opens...") : (fr ? "Toutes les pierres sont réclamées !" : "All rune stones claimed!"))
              : (fr ? `Pierre runique ${got}/${run.objs.length}` : `Rune stone ${got}/${run.objs.length}`));
          }
        }
        (run.shrines ?? []).forEach((sh, i) => {
          const seen = shrineSeen.current[i] ?? 0;
          if (seen === 0 && run.tick > sh.at) { shrineSeen.current[i] = 1; setShrineNote(sh.k); setTimeout(() => setShrineNote(null), 4200); sound.play("horn"); }
          else if (seen === 1 && sh.got) { shrineSeen.current[i] = 2; setShrineNote(null); sound.play("chest"); }
        });
        const boonNow = run.boon && run.tick < run.boon.until ? run.boon.k : null;
        if (boonNow !== boonRef.current) { boonRef.current = boonNow; setBoonOn(boonNow); }
        if ((run.wards ?? 0) > wardsSeen.current) { warn(fr ? "Brise les cristaux de garde !" : "Break the ward crystals!"); sound.play("horn"); }
        wardsSeen.current = run.wards ?? 0;
        if (now - mechAt.current > 2500) {
          // The Sunken Court's two moves mark their circles with d 2 (engine "undertow" and "rift")
          const gapMark = run.effects.find((e) => e.k === "safe" && e.d === 2 && e.ttl > 60);
          const riftMark = run.effects.find((e) => e.k === "warn" && e.d === 2 && e.ttl > 40);
          const mech = run.effects.find((e) => (e.k === "safe" || e.k === "soak") && e.d !== 2 && e.ttl > 70);
          if (gapMark) { mechAt.current = now; warn(fr ? "La vague se referme : sors par la brèche verte !" : "The wave is closing: slip out through the green gap!"); }
          else if (riftMark) { mechAt.current = now; warn(fr ? "Sors de la ligne rouge !" : "Step off the red line!"); }
          else if (mech) { mechAt.current = now; warn(mech.k === "safe" ? (fr ? "Cours dans le cercle vert !" : "Get into the green circle!") : (fr ? "Tiens-toi dans le cercle doré !" : "Stand in the gold circle!")); }
        }
        for (const e of out.events) {
          if (e.k === "boss" && blitz) { slowMo.current = 0.12; setAwoke(null); setChestGain(null); }
          if (e.k === "boss") { warn(run.rush ? `${w(lang, "bossArrives", { name: bossName })}\n${w(lang, "roar")}` : w(lang, "bossArrives", { name: bossName })); say("arrive"); }
          if (e.k === "kill" && e.boss) { say("fall"); if (blitz) { setAwoke(null); setChestGain(null); setBanner(null); } }
          // a heavy kill lands with a short slow motion (the rules do not change: only real time runs slower)
          if (e.k === "kill" && (e.elite || e.boss)) slowMo.current = e.boss ? 0.1 : 0.35;
          // a warrior's swing through a crowd holds time for a blink: that is its weight
          if (blitz && e.k === "cast" && HEFT[run.hero].stop && e.hits >= HEFT[run.hero].stop) slowMo.current = Math.min(slowMo.current, 0.7);
          if (e.k === "boom" && e.count >= 5) { const key = run.tick; slowMo.current = Math.min(slowMo.current, 0.25); setPulled({ n: e.count, key }); setTimeout(() => setPulled((p) => (p?.key === key ? null : p)), 1000); }
          if (e.k === "chest") {
            const gains = raised(held, run);
            if (gains.length) { setChestGain(gains); setTimeout(() => setChestGain(null), 2800); }
          }
        }
        const phase = run.phase as string;
        if (coop) {
          const key = coop.offersKey;
          if (key && coopKey.current !== key) { coopKey.current = key; const taken = coop.cardMs, ms = taken || (coop.slowCards && !playPrefs().cardTime ? cardMs(run) : 0); coopLeft.current = taken ? 0 : ms; coopPicked.current = -1; cardsAt.current = Date.now(); setCoopCards({ key, offers: coop.offers.slice(), ms, shield: taken > 0 }); sound.play(coop.offers.some((o) => o.rare) ? "chest" : "whoosh"); }
          else if (!key && coopKey.current) { coopKey.current = ""; setCoopCards(null); }
          if (key && coopLeft.current > 0 && !coop.waitingPick) { coopLeft.current -= dtMs; if (coopLeft.current <= 0) coopPickRef.current(Math.min(1, coop.offers.length - 1), true); }
          if (coop.waitingPick !== coopWaitRef.current) { coopWaitRef.current = coop.waitingPick; setCoopWaiting(coop.waitingPick); }
        }
        if (blitz && phase === "play" && run.offers.length && !liveRef.current) dealLive.current();
        if (out.checkpoint && phase === "play") checkpoint();
        if (phase === "levelup") {
          checkpoint();
          // the level-up lands first: the world holds still on the golden burst for a beat, then the cards are dealt
          setLevelBeat(run.level);
          setTimeout(() => {
            if (session.run.phase !== "levelup" || ended.current) return;
            setLevelBeat(0);
            setOffers(session.run.offers);
            cardsAt.current = Date.now();
            sound.play(session.run.offers.some((o) => o.rare) ? "chest" : "whoosh");
            dealSounds(session.run.offers.length);
            setPhase("levelup");
          }, LEVEL_BEAT_MS);
        } else if (phase === "done") {
          // the boss falls in full view before the result comes; a hero who goes down gets a beat too
          if (blitz) { fellAt.current = now; fallMs.current = run.bossDown ? 1700 : run.alive ? 500 : 1100; if (!run.alive) { fx.fallen(run); sound.play("boom"); } else if (run.bossDown) fx.rout(run, now); }
          else finish(false);
        }
      }
      if (fellAt.current && now - fellAt.current > fallMs.current) { fellAt.current = 0; finish(false); }
      const zoom = size.width / viewUnits(size, !!run.blitz);
      if (uiRef.current !== "result") fx.ambient(dt, run, size.width / 2 / zoom, size.height / 2 / zoom);
      fx.update(dt, (session.prevX + (run.x - session.prevX) * session.alpha) / 16, (session.prevY + (run.y - session.prevY) * session.alpha) / 16, run.face, run.moving && uiRef.current === "play");
      if (now - lastHud.current > 100) {
        lastHud.current = now;
        const next = hudOf(run, lang, session.ghosts, session.partners);
        if (!sameHud(hudStore.get(), next)) hudStore.set(next);
        if (!!next.down !== downRef.current) { downRef.current = !!next.down; setDown(!!next.down); }
      }
      const pic = createPicture((canvas) => drawFrame(canvas, {
        images, session, fx, decor, now, lowEnd, stick: uiRef.current === "play" ? fingers.stick : idleStick(),
        view: { width: size.width, height: size.height, top: insets.top, bottom: insets.bottom }
      }));
      picture.value = pic;
      // free each recorded frame's native memory a few frames after it was shown (the garbage collector cannot see its size,
      // so 60 pictures a second piled up until a long pause)
      pictures.push(pic);
      if (pictures.length > 4) { try { pictures.shift()!.dispose(); } catch { /* already gone */ } }
      lastWork = performance.now() - began;
      if (meterOnRef.current && meter.add(now, dtMs, lastWork, pace.cap60)) setMeterText(meter.text);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [atlas, atlas2, atlas3, atlas4, atlas5, setImages, skin, raidArt, foeArt, shopArt, campaignArt, floor, wall, size, session, fx, decor, sound, watch, picture, insets.top, insets.bottom, lang, bossName, checkpoint, finish, setPhase, enrageAt, coop, hudStore, pace, meter, gate, blitz, title, tutorial]);

  // ---- touch: a floating stick anywhere on the screen, and in a one-minute fight a tap or a second finger for the PULL and the cards ----
  // One layer hears every finger of the fight: Android gives all touches of a gesture to the view the first one landed on, so the
  // PULL lets touches through to it (a button that goes away under a finger would take the other finger's touches with it).
  const corner = useRef({ x: 0, y: 0 });
  const doPull = () => { if (uiRef.current === "play" && session.pull()) { sound.play("suck"); fx.trauma = Math.min(1, fx.trauma + 0.25); return true; } return false; };
  const placed = (n: NativeTouchEvent) => [String(n.identifier), n.pageX - corner.current.x, n.pageY - corner.current.y] as const;
  const fingerDown = (e: GestureResponderEvent) => {
    const n = e.nativeEvent;
    if (n.touches.length <= 1) { corner.current = { x: n.pageX - n.locationX, y: n.pageY - n.locationY }; fingers.keep([]); }
    if (uiRef.current !== "play") return;
    const [id, x, y] = placed(n), dealt = !!(coop && coopKey.current) || liveRef.current;
    const pull = dealt ? null : hudStore.get().blitz, onPull = !!pull && pullAt(x, y, size.width, size.height, insets.bottom + PULL_UP);
    if (fingers.down(id, x, y, Date.now(), onPull && pull.ready, onPull && !pull.ready) === "steer") return;
    if (coop && coopKey.current) { const i = cardAt(x, y, size.width, size.height, insets.bottom - PARTY_CARDS_DOWN, coop.offers.length); if (i >= 0) coopPickRef.current(i); return; }
    if (!blitz) return;
    if (liveRef.current) { const i = cardAt(x, y, size.width, size.height, insets.bottom, session.run.offers.length); if (i >= 0) { takeCard.current(i, false); return; } }
    doPull();
  };
  const fingerMove = (e: GestureResponderEvent) => { if (uiRef.current === "play") for (const t of e.nativeEvent.touches) fingers.move(...placed(t)); };
  const fingerUp = (e: GestureResponderEvent) => {
    const n = e.nativeEvent;
    // a quick tap that went nowhere is the PULL
    if (fingers.up(...placed(n), Date.now()) && blitz) doPull();
    if (!WEB) fingers.keep(n.touches.map((t) => String(t.identifier)));
  };
  const noFingers = () => fingers.keep([]);
  const claim = { onStartShouldSetResponder: () => uiRef.current === "play", onMoveShouldSetResponder: () => uiRef.current === "play" };
  // the web's own touch events carry no ids, and its responder events are right with two fingers: they do there
  const touch: ViewProps = WEB
    ? { ...claim, onResponderStart: fingerDown, onResponderMove: fingerMove, onResponderEnd: fingerUp, onResponderRelease: noFingers, onResponderTerminate: noFingers }
    : { ...claim, collapsable: false, onTouchStart: fingerDown, onTouchMove: fingerMove, onTouchEnd: fingerUp, onTouchCancel: noFingers };

  // ---- the cards of a one-minute fight ----
  dealLive.current = () => {
    const run = session.run, first = !!tutorial && run.blitz?.cards === 1;
    liveRef.current = true;
    const ms = playPrefs().cardTime ? 0 : first ? FIRST_CARD_MS : cardMs(run);
    cardsLeft.current = ms; cardsAt.current = Date.now();
    setLive({ key: Date.now(), offers: run.offers.slice(), ms, hint: first ? w(lang, "tutCards") : null });
    sound.play(run.offers.some((o) => o.rare || (o.kind === "weapon" && o.awake)) ? "chest" : "whoosh");
    dealSounds(run.offers.length);
  };
  takeCard.current = (index, late) => {
    const run = session.run, card = run.offers[index];
    if (!liveRef.current || !card || uiRef.current !== "play" || run.phase !== "play") return;
    if (!late && Date.now() - cardsAt.current < CARD_GUARD_MS) return;
    liveRef.current = false; cardsLeft.current = 0;
    setLive(null);
    sound.play("pick");
    fx.react(session.take(index), run, performance.now(), (cue, rate) => sound.play(cue, rate));
    if (card.kind === "weapon" && card.awake) {
      setAwoke(card.id);
      setTimeout(() => setAwoke(null), 1700);
      fx.awaken(run);
      sound.play("horn");
    }
  };
  const rerollLive = () => {
    if (!liveRef.current || !session.run.rerollsLeft) return;
    session.reroll();
    dealLive.current();
  };
  const changePrefs = (change: Partial<PlayPrefs>) => {
    sound.play("tap");
    void savePrefs(change);
    setPrefs({ ...playPrefs() });
    if (session.run.mods?.blitz) session.run.mods.blitz.thin = crowdThin();
  };

  const pause = () => { if (uiRef.current !== "play") return; sound.play("tap"); checkpoint(); sound.music(false); fingers.rest(); setPhase("paused"); };
  const resume = () => {
    sound.play("tap");
    if (!blitz) { setPhase("countdown"); return; }
    // back into the fight at once, easing out of slow motion; cards that were up start their time again
    slowMo.current = 0.05;
    if (liveRef.current) dealLive.current();
    setPhase("play"); sound.music(true);
  };
  const coopPick = (index: number, late = false) => {
    if (!coop || coop.waitingPick || index >= coop.offers.length) return;
    if (!late && Date.now() - cardsAt.current < CARD_GUARD_MS) return;
    coopPicked.current = index; coopLeft.current = 0;
    sound.play("pick");
    session.choose(index);
    setCoopWaiting(true); coopWaitRef.current = true;
  };
  coopPickRef.current = coopPick;
  const pick = (index: number) => {
    if (uiRef.current !== "levelup" || session.run.phase !== "levelup") return;
    if (Date.now() - cardsAt.current < CARD_GUARD_MS) return;
    sound.play("pick");
    const awakeBefore = new Set(session.run.weapons.filter((x) => x.awake).map((x) => x.id));
    session.choose(index);
    saveLocal();
    slowMo.current = 0.15;
    fingers.rest();
    // a weapon that just awakened gets its moment: a big golden title, a ring and a shower of stars around the hero
    const woke = session.run.weapons.find((x) => x.awake && !awakeBefore.has(x.id));
    if (woke) {
      setAwoke(woke.id);
      setTimeout(() => setAwoke(null), 2600);
      fx.awaken(session.run);
      sound.play("victory");
    }
    if (session.run.phase === "levelup") { setOffers(session.run.offers); cardsAt.current = Date.now(); sound.play("whoosh"); dealSounds(session.run.offers.length); }
    else setPhase("play");
  };
  const reroll = () => { if (!session.run.rerollsLeft || session.run.phase !== "levelup") return; sound.play("whoosh"); session.reroll(); setOffers([...session.run.offers]); dealSounds(session.run.offers.length); };
  const toggleMeter = () => { const next = !meterOn; meterOnRef.current = next; setMeterOn(next); if (!next) setMeterText(""); void writeMeterOn(next); };
  const toggleSound = () => { const next = !soundOn; setSoundOn(next); sound.setOn(next); if (!next) sound.music(false); void writeSoundOn(next); };
  const giveUp = () => { sound.play("tap"); setLeft(true); finish(true); };

  const onLayout = (e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  const run = session.run;
  // a one-minute fight says one thing at a time in the middle of the screen (elsewhere they keep their own places)
  const says = !blitz ? null : live || shout || pulled ? "none" : banner ? "banner" : awoke ? "awoke" : chestGain ? "chest" : shrineNote ? "shrine" : "twist";

  return <View style={styles.root} onLayout={onLayout}>
    <Canvas style={StyleSheet.absoluteFill}><Picture picture={picture} /></Canvas>
    {meterOn && meterText ? <View pointerEvents="none" style={[styles.meter, { top: insets.top + 78 }]}><Text style={styles.meterText}>{meterText}</Text></View> : null}
    <View style={StyleSheet.absoluteFill} {...touch} />
    {!atlas || !floor || !wall || (campaignArt && !atlas2) || (raidArt && !atlas3) || (foeArt && !atlas4) || (shopArt && !atlas5) ? <LoadingScene arena={session.run.arena} text={w(lang, "loading")} /> : null}

    <HudLayer store={hudStore} lang={lang} hero={run.hero} omenName={omen?.name[lang] ?? null} playerName={playerName ?? null} heroLevel={heroLevel} enrageAt={enrageAt}
      ui={ui} yellLine={yellLine} pause={pause} insetTop={insets.top} insetBottom={insets.bottom} onPull={doPull} cards={!!live} />
    {shout && ui === "play" ? <Shout text={shout.text} {...(shout.small ? { small: shout.small } : {})} /> : null}
    {pulled && ui === "play" ? <PullCount key={pulled.key} lang={lang} n={pulled.n} top={insets.top + 190} ending={run.pow ? ENDINGS[run.hero].name[lang] : undefined} quiet={!!shout} /> : null}

    {showHint && ui === "play" && !live && !coopCards ? <Animated.View key={showHint} entering={FadeIn.delay(300)} exiting={FadeOut} style={[styles.hint, { bottom: insets.bottom + (blitz ? 130 : 80) }]} pointerEvents="none">
      <Text style={styles.hintText}>{w(lang, showHint)}</Text>
    </Animated.View> : null}

    {twist && twistIntro && ui === "play" && (says ?? "twist") === "twist" ? <Animated.View entering={pop()} exiting={FadeOut.duration(400)} style={[styles.banner, { top: insets.top + 220 }]} pointerEvents="none">
      <Text style={[styles.twistName, { color: twist.color }]}>{twist.name[lang]}</Text>
      <Text style={styles.twistText}>{twist.text[lang]}</Text>
    </Animated.View> : null}
    {twist && !twistIntro && ui === "play" ? <Animated.View entering={FadeIn.duration(400)} style={[styles.twistChip, blitz ? [styles.chipLow, { bottom: insets.bottom + 58 }] : { top: insets.top + 96 }, { borderColor: twist.color }]} pointerEvents="none">
      <Text style={[styles.twistChipText, { color: twist.color }]}>{twist.name[lang]}</Text>
    </Animated.View> : null}

    {shrineNote && shrineDef(shrineNote) && ui === "play" && (says ?? "shrine") === "shrine" ? <Animated.View entering={pop()} exiting={FadeOut.duration(400)} style={[styles.banner, { top: insets.top + (blitz ? 205 : 150) }]} pointerEvents="none">
      <Text style={[styles.twistName, { color: shrineDef(shrineNote)!.color, fontSize: 28 }]}>{shrineDef(shrineNote)!.name[lang]}</Text>
      <Text style={styles.twistText}>{shrineDef(shrineNote)!.text[lang]}</Text>
      <Text style={[styles.twistText, { color: "#c8bca8", fontSize: 13 }]}>{lang === "fr" ? "Marche dessus pour accepter (suis la flèche)" : "Step on it to take the deal (follow the arrow)"}</Text>
    </Animated.View> : null}
    {boonOn && shrineDef(boonOn) && ui === "play" ? <Animated.View entering={FadeIn.duration(300)} exiting={FadeOut.duration(300)} style={[styles.twistChip, blitz ? [styles.chipLow, { bottom: insets.bottom + (twist ? 84 : 58) }] : { top: insets.top + (twist || omen ? 124 : 96) }, { borderColor: shrineDef(boonOn)!.color }]} pointerEvents="none">
      <Text style={[styles.twistChipText, { color: shrineDef(boonOn)!.color }]}>{shrineDef(boonOn)!.name[lang]}</Text>
    </Animated.View> : null}

    {banner && (says ?? "banner") === "banner" ? <Animated.View entering={pop()} exiting={FadeOut.duration(400)} style={[styles.banner, { top: insets.top + 300 }]} pointerEvents="none">
      <Text style={styles.bannerText}>{banner}</Text>
    </Animated.View> : null}

    {levelBeat ? <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
      <Animated.Text entering={pop()} style={styles.levelBeat}>{w(lang, "levelUp", { n: levelBeat })}</Animated.Text>
    </View> : null}

    {awoke && ui === "play" && (says ?? "awoke") === "awoke" ? <Animated.View entering={pop()} exiting={FadeOut.duration(400)} style={[styles.awoke, { top: insets.top + (blitz ? 238 : 210) }]} pointerEvents="none">
      <Image source={ICONS[awoke]} style={styles.awokeIcon} />
      <Text style={styles.awokeKicker}>{w(lang, "awakens").toUpperCase()}</Text>
      <Text style={styles.awokeName}>{weaponDef(awoke)?.awakened[lang] ?? ""}</Text>
    </Animated.View> : null}

    {chestGain && ui === "play" && (says ?? "chest") === "chest" ? <Animated.View entering={pop()} exiting={FadeOut.duration(300)} style={[styles.chest, { top: insets.top + (blitz ? 205 : 170) }]} pointerEvents="none">
      <Image source={CHEST_PNG} style={styles.chestArt} />
      <Text style={styles.chestTitle}>{w(lang, "chestOpened")}</Text>
      <View style={styles.chestRow}>
        {chestGain.map((g) => <View key={g.id} style={styles.chestItem}>
          <Image source={ICONS[g.id]} style={styles.chestIcon} />
          <Text style={styles.chestLevel}>{w(lang, "levelN", { n: g.level })}</Text>
        </View>)}
      </View>
    </Animated.View> : null}

    {coop && down && ui !== "result" ? <View style={[styles.downWrap, { top: insets.top + 240 }]} pointerEvents="none">
      <Text style={styles.downTitle}>{w(lang, "coopDown")}</Text>
      <Text style={styles.downText}>{w(lang, "coopDownHint")}</Text>
    </View> : null}
    {coop && coopCards && !down && ui !== "result" ? <LiveCards key={coopCards.key} lang={lang} offers={coopCards.offers} owned={run} ms={coopCards.ms} hint={coopCards.shield ? w(lang, "coopShield") : coopCards.ms ? null : w(lang, "coopPick")} rerolls={0} bottomInset={insets.bottom - PARTY_CARDS_DOWN}
      picked={coopWaiting ? coopPicked.current : -1} onPick={(i) => coopPick(i)} onReroll={() => undefined} /> : null}

    {live && ui === "play" ? <LiveCards key={live.key} lang={lang} offers={live.offers} owned={run} ms={live.ms} hint={live.hint} rerolls={run.rerollsLeft} bottomInset={insets.bottom}
      onPick={(i) => takeCard.current(i, false)} onReroll={rerollLive} /> : null}

    {ui === "countdown" ? <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
      {title ? <Animated.Text entering={FadeIn.duration(300)} style={styles.stageTitle}>{title}</Animated.Text> : null}
      {omen && run.tick === 0 ? <Animated.View entering={FadeIn.duration(300)} style={styles.omenIntro}>
        <Text style={styles.omenKicker}>{w(lang, "omen").toUpperCase()}</Text>
        <Text style={styles.omenName}>{omen.name[lang]}</Text>
        <Text style={styles.omenText}>{omen.text[lang]}</Text>
      </Animated.View> : null}
      <Animated.Text key={count} entering={pop()} exiting={FadeOut.duration(120)} style={styles.count}>{count > 0 ? String(count) : w(lang, "go")}</Animated.Text>
    </View> : null}

    {ui === "levelup" ? <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.dim, { paddingBottom: insets.bottom + 24 }]}>
      <Animated.Text entering={FadeIn.duration(180)} style={styles.levelTitle}>{w(lang, "levelUp", { n: run.level })}</Animated.Text>
      <Text style={styles.chooseOne}>{w(lang, tutorial && run.level === 2 ? "tutCards" : "chooseOne")}</Text>
      <Loadout run={run} />
      <View style={styles.cards}>
        {offers.map((offer, i) => <OfferCard key={`${run.level}-${run.rerolled ? "r" : ""}-${i}`} lang={lang} offer={offer} index={i} onPick={() => pick(i)} owned={run} />)}
      </View>
      <Pressable onPress={reroll} disabled={!run.rerollsLeft} style={[styles.reroll, !run.rerollsLeft && { opacity: 0.4 }]} accessibilityRole="button">
        <Text style={styles.rerollText}>{run.rerollsLeft ? w(lang, "reroll") : w(lang, "rerollUsed")}</Text>
      </Pressable>
    </Animated.View> : null}

    {(ui === "paused" || ui === "confirm") && !left ? <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.dim, styles.center]}>
      <Text style={styles.pausedTitle}>{session.mode === "coop" ? w(lang, "coopMenu") : w(lang, "paused")}</Text>
      {ui === "paused" ? <View style={styles.menu}>
        <MenuButton label={w(lang, "resumeRun")} primary onPress={resume} />
        <MenuButton label={soundOn ? w(lang, "soundOn") : w(lang, "soundOff")} onPress={toggleSound} />
        {blitz ? <MenuButton label={w(lang, prefs.crowd === "full" ? "crowdFull" : prefs.crowd === "light" ? "crowdLight" : "crowdAuto")} onPress={() => changePrefs({ crowd: prefs.crowd === "auto" ? "light" : prefs.crowd === "light" ? "full" : "auto" })} /> : null}
        {session.mode !== "coop" ? <MenuButton label={w(lang, prefs.calm ? "calmOn" : "calmOff")} onPress={() => changePrefs({ calm: !prefs.calm })} /> : null}
        {blitz ? <MenuButton label={w(lang, prefs.cardTime ? "cardsSlow" : "cardsFast")} onPress={() => changePrefs({ cardTime: !prefs.cardTime })} /> : null}
        <MenuButton label={meterOn ? w(lang, "meterOn") : w(lang, "meterOff")} onPress={toggleMeter} />
        <MenuButton label={session.mode === "daily" ? w(lang, "giveUp") : session.mode === "coop" ? w(lang, "coopLeave") : session.mode === "campaign" ? w(lang, "leaveFight") : w(lang, "quitPractice")}
          onPress={() => (session.mode === "daily" || session.mode === "coop" || leaveSure ? setPhase("confirm") : giveUp())} />
      </View> : <View style={styles.menu}>
        <Text style={styles.confirm}>{leaveSure ?? (session.mode === "coop" ? w(lang, "coopLeaveSure") : w(lang, "giveUpDaily"))}</Text>
        <MenuButton label={w(lang, "keepPlaying")} primary onPress={() => setPhase("paused")} />
        <MenuButton label={w(lang, "giveUp")} onPress={giveUp} danger />
      </View>}
      {ui === "paused" ? <Text style={styles.credit}>{MUSIC_CREDIT}</Text> : null}
    </Animated.View> : null}

    {ui === "result" && result ? <ResultView lang={lang} result={result} board={board} saveState={saveState} onRetry={() => void sendEnd()}
      onDone={() => { sound.play("tap"); onExit(); }} onAgain={() => { sound.play("tap"); onPracticeAgain(); }} insetTop={insets.top} insetBottom={insets.bottom} engineVersion={ENGINE_VERSION} /> : null}
  </View>;
}

/** A co-op card: small, at the bottom, while the fight goes on. */
/** A tiny store for the HUD: the frame loop sets it, only HudLayer re-renders. */
class HudStore {
  private listeners = new Set<() => void>();
  constructor(private value: Hud) {}
  get = (): Hud => this.value;
  set(value: Hud): void { this.value = value; for (const l of this.listeners) l(); }
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
}

const HudLayer = memo(function HudLayer({ store, lang, hero, omenName, playerName, heroLevel, enrageAt, ui, yellLine, pause, insetTop, insetBottom, onPull, cards }: {
  store: HudStore; lang: Lang; hero: HeroId; omenName: string | null; playerName: string | null; heroLevel?: number; enrageAt: number; ui: Ui; yellLine: string | null;
  pause: () => void; insetTop: number; insetBottom: number; onPull: () => void; /** The level-up cards are up. */ cards: boolean;
}) {
  const hud = useSyncExternalStore(store.subscribe, store.get);
  const run = { hero };
  return <>
    {/* top bar: my unit frame, the clock, pause. A one-minute fight keeps it to two lines: this one, then the fuse or the foe */}
    {ui !== "result" ? <View style={[styles.top, { paddingTop: insetTop + (hud.blitz ? 8 : 22) }]} pointerEvents="box-none">
      <View style={styles.topSide} pointerEvents="none">
        <UnitFrame hero={run.hero} name={hud.blitz ? null : playerName} level={heroLevel ?? hud.level} hp={hud.hp} maxHp={hud.maxHp} {...(hud.blitz ? { xp: hud.xp } : {})} />
      </View>
      <View style={styles.topMid} pointerEvents="none">
        {hud.rush ? <>
          <Text style={[styles.clock, (hud.rush.frenzy || hud.rush.left <= 10) && styles.clockEnrage]}>{clock(hud.rush.left)}</Text>
          <Text style={styles.rushScore}>{hud.rush.score.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA")}</Text>
        </> : hud.blitz && hud.blitz.left !== null ? <Text style={[styles.clock, styles.clockBig, (hud.blitz.over || hud.blitz.left <= 10) && styles.clockEnrage]}>{hud.blitz.left}</Text> : <>
          <Text style={[styles.clock, hud.seconds >= enrageAt && styles.clockEnrage]}>{clock(hud.seconds)}</Text>
          <View style={styles.markRow}><Glyph k="skull" size={14} /><Text style={styles.kills}>{hud.kills}</Text></View>
        </>}
      </View>
      <View style={[styles.topSide, { alignItems: "flex-end" }]}>
        <Pressable onPress={pause} accessibilityRole="button" accessibilityLabel={w(lang, "pause")} hitSlop={12} style={styles.pauseBtn}>
          <View style={styles.pauseBar} /><View style={styles.pauseBar} />
        </Pressable>
      </View>
    </View> : null}
    {hud.blitz && ui !== "result" ? hud.target ? <FoeLine target={hud.target} top={insetTop + LINE_TWO} /> : <Fuse lang={lang} view={hud.blitz} top={insetTop + LINE_TWO} /> : null}
    {hud.blitz && ui === "play" ? <Combo lang={lang} n={hud.blitz.combo} top={insetTop + 100} /> : null}
    {hud.blitz && ui === "play" && !cards ? <PullButton lang={lang} charge={hud.blitz.charge} ready={hud.blitz.ready} heal={hud.blitz.heal} bottom={insetBottom + PULL_UP} onPull={onPull} /> : null}
    {hud.party.length && ui !== "result" ? <View style={[styles.party, { top: insetTop + (hud.blitz ? 150 : 200) }]} pointerEvents="none">
      {hud.party.map((p, i) => <PartyFrame key={`${p.name}-${i}`} member={p} />)}
    </View> : null}
    {hud.target && !hud.blitz && ui !== "result" ? <View style={[styles.targetWrap, { top: insetTop + 82 }]} pointerEvents="none">
      <TargetFrame target={hud.target} lang={lang} />
    </View> : null}
    {yellLine && ui === "play" ? <Animated.Text entering={FadeIn.duration(200)} exiting={FadeOut.duration(500)} style={[styles.yell, { top: insetTop + (hud.blitz ? 96 : hud.target ? 138 : 86) }, hud.blitz && styles.yellBlitz]} pointerEvents="none" numberOfLines={3}>{yellLine}</Animated.Text> : null}
    {/* the omen's chip for the first ten seconds (the intro named it; after that the elites' and the Crypt Lord's frames need the room) */}
    {omenName && hud.rush && hud.rush.left > 50 && !hud.target && ui === "play" ? <View style={[styles.twistChip, { top: insetTop + 96, borderColor: "#c0704a" }]} pointerEvents="none">
      <Text style={[styles.twistChipText, { color: "#ffb48a" }]}>{omenName}</Text>
    </View> : null}
    {hud.rush && hud.rush.combo >= 2 && ui === "play" ? <ComboMeter lang={lang} rush={hud.rush} bottom={insetBottom + 84} /> : null}
    {ui === "play" || ui === "paused" ? <ActionBar bar={hud.bar} bottom={insetBottom + 10} small={!!hud.blitz} /> : null}
  </>;
});

/**
 * The crypt rush's combo, above the action bar: the multiplier big and gold, the kill count under it, and a thin bar for the
 * two seconds the next kill has to come in. Calm on purpose (owner, 9 December: motion that is too busy is hard to read): the
 * multiplier only eases in when it changes, nothing shakes.
 */
function ComboMeter({ lang, rush, bottom }: { lang: Lang; rush: NonNullable<Hud["rush"]>; bottom: number }) {
  const mult = (rush.mult / 10).toLocaleString(lang === "fr" ? "fr-CA" : "en-CA");
  const hot = rush.mult >= 30;
  return <View style={[styles.combo, { bottom }]} pointerEvents="none">
    <Animated.Text key={rush.mult} entering={FadeIn.duration(180)} style={[styles.comboMult, hot && styles.comboHot, rush.frenzy && styles.comboFrenzy]}>
      x{mult}{rush.frenzy ? " ×2" : ""}
    </Animated.Text>
    <Text style={styles.comboCount}>{w(lang, "combo", { n: rush.combo })}</Text>
    <View style={styles.comboTrack}><View style={[styles.comboFill, { width: `${Math.round(rush.window * 100)}%` }, hot && { backgroundColor: "#ff9a4a" }]} /></View>
  </View>;
}

function MenuButton({ label, onPress, primary, danger }: { label: string; onPress: () => void; primary?: boolean; danger?: boolean }) {
  return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.menuBtn, primary && styles.menuPrimary, danger && styles.menuDanger, pressed && { transform: [{ scale: PRESS }] }]}>
    <Text style={[styles.menuText, primary && { color: colors.ink }]}>{label}</Text>
  </Pressable>;
}

/** My unit frame, the MMO way: portrait in a class-coloured ring with the level, name, and a Health bar with numbers. */
function UnitFrame({ hero, name, level, hp, maxHp, xp }: { hero: HeroId; name: string | null; level: number; hp: number; maxHp: number; /** One-minute fights: the way to the next card, as a thin bar under the Health. */ xp?: number }) {
  const def = HEROES.find((h) => h.id === hero)!;
  const pct = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  return <View style={styles.unit}>
    <View style={[styles.unitRing, { borderColor: def.color }]}><Image source={PORTRAITS[hero]} style={styles.unitImg} /></View>
    <View style={styles.unitLevel}><Text style={styles.unitLevelText}>{level}</Text></View>
    <View style={styles.unitBody}>
      {name ? <Text style={[styles.unitName, { color: def.color }]} numberOfLines={1}>{name}</Text> : null}
      <View style={styles.unitBar}>
        <View style={[styles.unitFill, { width: `${pct * 100}%`, backgroundColor: pct < 0.3 ? "#e0402a" : "#3fbf3f" }]} />
        <Text style={styles.unitBarText}>{hp} / {maxHp}</Text>
      </View>
      {xp !== undefined ? <View style={styles.unitXp}><View style={[styles.unitXpFill, { width: `${xp * 100}%` }, xp > 0.85 && { backgroundColor: "#c9f2ff" }]} /></View> : null}
    </View>
  </View>;
}

/** A party frame: a guildmate's ghost, with their Health at this moment of their own run, and a skull once they fell. */
function PartyFrame({ member }: { member: Hud["party"][number] }) {
  const def = HEROES.find((h) => h.id === member.hero)!;
  const pct = member.maxHp > 0 ? Math.max(0, member.hp / member.maxHp) : 0;
  return <View style={[styles.partyRow, !member.alive && { opacity: 0.5 }]}>
    <Image source={PORTRAITS[member.hero]} style={styles.partyImg} />
    <View style={{ flex: 1 }}>
      <View style={styles.markRow}>{member.alive ? null : <Glyph k="skull" size={12} />}<Text style={[styles.partyName, { color: def.color, flexShrink: 1 }]} numberOfLines={1}>{member.name}</Text></View>
      <View style={styles.partyBar}><View style={[styles.unitFill, { width: `${pct * 100}%`, backgroundColor: "#3fbf3f" }]} /></View>
    </View>
  </View>;
}

/** The target frame: the boss, or the nearest elite, with its Health; a gold frame for an elite, a skull for the boss. */
function TargetFrame({ target, lang }: { target: Target; lang: Lang }) {
  const face = PORTRAITS[target.portrait] ?? morePortraits.of?.(target.portrait);
  return <View style={[styles.target, target.boss ? styles.targetBoss : styles.targetElite]}>
    <View style={styles.targetRing}>{face ? <Image source={face} style={styles.targetImg} /> : null}</View>
    <View style={{ flex: 1 }}>
      <View style={styles.targetHead}>
        <Text style={[styles.targetName, target.name.length > 18 && { fontSize: 10.5 }]} numberOfLines={1}>{target.name}</Text>
        {target.boss ? <Glyph k="skull" size={16} /> : <Text style={styles.targetTag}>{w(lang, "elite")}</Text>}
      </View>
      <View style={styles.targetBar}>
        <View style={[styles.targetFill, { width: `${target.pct * 100}%` }]} />
        <Text style={styles.unitBarText}>{Math.ceil(target.pct * 100)}%</Text>
      </View>
    </View>
  </View>;
}

/** The action bar: each weapon as a button with its cooldown sweeping down, its level, and a gold glow once awakened. */
function ActionBar({ bar, bottom, small }: { bar: Hud["bar"]; bottom: number; small?: boolean }) {
  if (!bar.length) return null;
  return <View style={[styles.actionBar, { bottom }, small && styles.actionBarSmall]} pointerEvents="none">
    {bar.map((x) => <View key={x.id} style={[styles.action, small && styles.actionSmall, x.awake && styles.actionAwake]}>
      <Image source={ICONS[x.id]} style={small ? styles.actionIconSmall : styles.actionIcon} />
      <View style={[styles.actionCd, { height: `${x.cd * 100}%` }]} />
      {x.awake ? <Glyph k="star" size={13} style={styles.awakeStar} /> : <Text style={styles.actionLevel}>{x.level}</Text>}
    </View>)}
  </View>;
}

/** What the hero holds, as small icons with their level, so a card is judged against the build at a glance. */
function Loadout({ run }: { run: { weapons: { id: string; level: number; awake: boolean }[]; passives: { id: string; level: number }[] } }) {
  const slots = [...run.weapons.map((x) => ({ ...x, weapon: true })), ...run.passives.map((x) => ({ ...x, weapon: false, awake: false }))];
  if (!slots.length) return null;
  return <View style={styles.loadout}>
    {slots.map((x) => <View key={x.id} style={[styles.slot, x.weapon ? styles.slotWeapon : null, x.awake && styles.slotAwake]}>
      <Image source={ICONS[x.id]} style={styles.slotIcon} />
      {x.awake ? <Glyph k="star" size={12} style={styles.awakeStar} /> : <Text style={styles.slotLevel}>{x.level}</Text>}
    </View>)}
  </View>;
}

/** A band of light that sweeps across a rare (violet) or awakening (gold) card every couple of seconds. */
function Sheen({ delay, gold }: { delay: number; gold: boolean }) {
  const x = useSharedValue(-1);
  useEffect(() => {
    x.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 1300 }), withTiming(-1, { duration: 0 })), -1));
  }, [x, delay]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 260 }, { skewX: "-20deg" }] }));
  return <View pointerEvents="none" style={styles.sheenClip}>
    <Animated.View style={[styles.sheen, { backgroundColor: gold ? "rgba(255,220,120,0.22)" : "rgba(210,180,255,0.2)" }, style]} />
  </View>;
}

/** A card's icon: its own, or for a class feat without one yet, its weapon's or its class's portrait. */
function cardIcon(offer: Offer): number | undefined {
  if (ICONS[offer.id]) return ICONS[offer.id];
  const def = offer.kind === "feat" ? featDef(offer.id) : undefined;
  return def ? (def.weapon ? ICONS[def.weapon] : PORTRAITS[def.hero]) : undefined;
}

/** A class feat (Trash Pull campaign): the class's colour, three pips, its rule with the number it changes. */
function FeatCard({ lang, offer, index, onPick, owned }: { lang: Lang; offer: Offer; index: number; onPick: () => void; owned: RunState }) {
  const def = featDef(offer.id)!, hero = HEROES.find((h) => h.id === def.hero)!;
  const had = owned.feats?.find((x) => x.id === offer.id)?.level ?? 0;
  const text = featText(offer.id, offer.level, lang, had, !owned.blitz);
  return <Animated.View entering={FadeInDown.duration(200).delay(40 + index * 60)}>
    <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={`${def.name[lang]}. ${text}`} style={({ pressed }) => [styles.card, { borderColor: hero.color, backgroundColor: "rgba(30,22,14,0.96)" }, pressed && styles.cardPressed]}>
      <Sheen delay={400 + index * 60} gold />
      <Image source={cardIcon(offer)} style={[styles.cardIcon, { borderColor: hero.color }]} />
      <View style={{ flex: 1 }}>
        <View style={styles.cardHead}>
          <Text style={[styles.cardKind, { color: hero.color }]}>{lang === "fr" ? `Don de ${hero.name.fr}` : `${hero.name.en} feat`}</Text>
          <View style={styles.badges}>
            {offer.rare ? <Text style={[styles.cardBadge, styles.cardBadgeRare]}>{w(lang, "rare")}</Text> : null}
            <Text style={[styles.cardBadge, !had && styles.cardBadgeNew]}>{had ? w(lang, "levelN", { n: offer.level }) : w(lang, "newItem")}</Text>
          </View>
        </View>
        <Text style={[styles.cardName, { color: QUALITY.legendary }]} numberOfLines={1}>{def.name[lang]}</Text>
        <Text style={styles.cardChange} numberOfLines={2}>{text}</Text>
        <View style={styles.pips}>{Array.from({ length: FEAT_MAX }, (_, i) => i + 1).map((n) =>
          <View key={n} style={[styles.pip, n <= had && styles.pipOn, n > had && n <= offer.level && styles.pipRare]} />)}</View>
      </View>
    </Pressable>
  </Animated.View>;
}

function OfferCard({ lang, offer, index, onPick, owned }: { lang: Lang; offer: Offer; index: number; onPick: () => void; owned: RunState }) {
  if (offer.kind === "feat") return <FeatCard lang={lang} offer={offer} index={index} onPick={onPick} owned={owned} />;
  const weapon = offer.kind === "weapon" ? weaponDef(offer.id)! : null;
  const passive = offer.kind === "passive" ? passiveDef(offer.id)! : null;
  // a weapon at level 5 awakens once its relic is held (the engine's awaken rule); two weapons can share a relic (1.3's arsenal),
  // so a relic card names the held weapon it wakes, else the first that pairs with it
  const woken = weapon ? null : owned.weapons.find((x) => x.level === 5 && !x.awake && weaponDef(x.id)?.pair === offer.id);
  const awakens = weapon ? offer.level === 5 && owned.passives.some((p) => p.id === weapon.pair)
    : !!woken && !owned.passives.some((p) => p.id === offer.id);
  const awakened = weapon ?? (awakens && woken ? weaponDef(woken.id) ?? null : null);
  const name = weapon ? (awakens ? weapon.awakened[lang] : weapon.name[lang]) : passive!.name[lang];
  const text = weapon ? weapon.text[lang] : passive!.text[lang];
  const isNew = !(weapon ? owned.weapons.some((x) => x.id === offer.id) : owned.passives.some((p) => p.id === offer.id));
  const changes = cardChanges(offer, owned, lang);
  const rare = offer.rare === true;
  const pairs = weapon ? [] : ALL_WEAPONS.filter((x) => x.pair === offer.id);
  const pair = weapon ? passiveDef(weapon.pair) : pairs.find((x) => owned.weapons.some((o) => o.id === x.id)) ?? pairs[0];
  const pairOwned = pair ? owned.weapons.some((x) => x.id === pair.id) : false;
  return <Animated.View entering={FadeInDown.duration(200).delay(40 + index * 60)}>
    <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={`${name}. ${text}`} style={({ pressed }) => [styles.card, rare && styles.cardRare, awakens && styles.cardAwaken, pressed && styles.cardPressed]}>
      {rare || awakens ? <Sheen delay={400 + index * 60} gold={awakens} /> : null}
      <Image source={ICONS[offer.id]} style={styles.cardIcon} />
      <View style={{ flex: 1 }}>
        <View style={styles.cardHead}>
          <Text style={styles.cardKind}>{weapon ? w(lang, "weapon") : w(lang, "relic")}</Text>
          <View style={styles.badges}>
            {rare && !awakens ? <Text style={[styles.cardBadge, styles.cardBadgeRare]}>{w(lang, "rare")}</Text> : null}
            <Text style={[styles.cardBadge, isNew && styles.cardBadgeNew, awakens && styles.cardBadgeAwake]}>{awakens ? w(lang, "awakens") : isNew ? (offer.level > 1 ? w(lang, "newAtLevel", { n: offer.level }) : w(lang, "newItem")) : w(lang, "levelN", { n: offer.level })}</Text>
          </View>
        </View>
        <Text style={[styles.cardName, { color: awakens ? QUALITY.legendary : rare ? QUALITY.epic : isNew ? QUALITY.uncommon : "#7fb8ff" }]} numberOfLines={1}>{name}</Text>
        {changes.length && !awakens ? <Text style={styles.cardChange} numberOfLines={2}>{changes.join("  ·  ")}</Text>
          : <Text style={styles.cardText} numberOfLines={2}>{awakens && !weapon && awakened ? `${text} · ${awakened.awakened[lang]}` : text}</Text>}
        {pair && !awakens ? <Text style={[styles.cardPair, pairOwned && { color: colors.gold }]} numberOfLines={1}>{w(lang, "pairs", { name: pair.name[lang] })}</Text> : null}
        {!awakens ? <View style={styles.pips}>{[1, 2, 3, 4, 5].map((n) => {
          const had = weapon ? owned.weapons.find((x) => x.id === offer.id)?.level ?? 0 : owned.passives.find((p) => p.id === offer.id)?.level ?? 0;
          return <View key={n} style={[styles.pip, n <= had && styles.pipOn, n > had && n <= offer.level && (rare ? styles.pipRare : styles.pipNext)]} />;
        })}</View> : null}
      </View>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#07080c" },
  downWrap: { position: "absolute", left: 30, right: 30, alignItems: "center", backgroundColor: "rgba(10,8,14,0.78)", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#5a2a2a" },
  downTitle: { color: "#e0624f", fontSize: 26, ...TITLE },
  downText: { color: "#e8e1d0", fontSize: 13, textAlign: "center", marginTop: 4 },
  center: { alignItems: "center", justifyContent: "center" },
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 16 },
  topSide: { flex: 1, minWidth: 0 },
  unit: { flexDirection: "row", alignItems: "center" },
  unitRing: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, backgroundColor: "#0b0a08", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  unitImg: { width: 52, height: 52 },
  unitLevel: { position: "absolute", left: -2, bottom: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: "#1a140a", borderWidth: 1.5, borderColor: colors.gold, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  unitLevelText: { color: colors.gold, fontSize: 11, fontWeight: "900", fontVariant: ["tabular-nums"] },
  unitBody: { marginLeft: 6, marginRight: 6, flex: 1, minWidth: 0, maxWidth: 110 },
  unitName: { fontSize: 13, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 4 },
  unitBar: { height: 14, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.65)", borderWidth: 1, borderColor: "#3a3224", overflow: "hidden", justifyContent: "center", marginTop: 2 },
  unitFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  unitBarText: { color: "#fff", fontSize: 9.5, fontWeight: "800", textAlign: "center", textShadowColor: "#000", textShadowRadius: 3, fontVariant: ["tabular-nums"] },
  unitXp: { height: 7, borderRadius: 3.5, backgroundColor: "rgba(0,0,0,0.65)", borderWidth: 1, borderColor: "#24384c", overflow: "hidden", marginTop: 3 },
  unitXpFill: { height: 7, backgroundColor: "#5cc8ff" },
  party: { position: "absolute", left: 10, gap: 4, width: 104 },
  partyRow: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 6, paddingVertical: 2, paddingHorizontal: 3 },
  partyImg: { width: 20, height: 20 },
  partyName: { fontSize: 10, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 3 },
  partyBar: { height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.7)", overflow: "hidden", marginTop: 1 },
  targetWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  target: { flexDirection: "row", alignItems: "center", gap: 8, width: 230, paddingVertical: 5, paddingHorizontal: 7, borderRadius: 12, backgroundColor: "rgba(10,6,4,0.78)", borderWidth: 1.5 },
  targetElite: { borderColor: "#d5ad57" },
  targetBoss: { borderColor: "#e0402a" },
  targetRing: { width: 38, height: 38, borderRadius: 19, overflow: "hidden", backgroundColor: "#0b0a08", alignItems: "center", justifyContent: "center" },
  targetImg: { width: 44, height: 44 },
  targetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  targetName: { color: "#ff8a6a", fontSize: 12.5, fontWeight: "900", flexShrink: 1, ...TITLE },
  targetTag: { color: "#ffd24a", fontSize: 10, fontWeight: "900", marginLeft: 6, letterSpacing: 0.8, textTransform: "uppercase" },
  targetBar: { height: 12, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.7)", overflow: "hidden", justifyContent: "center", marginTop: 3 },
  targetFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "#c42a1e" },
  yellBlitz: { right: 112, left: 12, textAlign: "left", color: "#ffb199", fontStyle: "normal", fontSize: 13 },
  chipLow: { alignSelf: "flex-start", left: 10 },
  yell: { position: "absolute", left: 18, right: 18, textAlign: "center", color: "#ff5a3a", fontSize: 14, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 5, fontStyle: "italic" },
  actionBar: { position: "absolute", alignSelf: "center", flexDirection: "row", gap: 6, padding: 5, borderRadius: 12, backgroundColor: "rgba(10,8,4,0.6)", borderWidth: 1, borderColor: "#3a3224" },
  action: { width: 42, height: 42, borderRadius: 8, borderWidth: 1.5, borderColor: "#5a4a28", backgroundColor: "#0b0a08", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  actionAwake: { borderColor: "#ff8000", shadowColor: "#ff8000", shadowOpacity: 0.8, shadowRadius: 8, elevation: 6 },
  actionIcon: { width: 36, height: 36 },
  actionCd: { position: "absolute", left: 0, right: 0, top: 0, backgroundColor: "rgba(0,0,0,0.62)" },
  actionLevel: { position: "absolute", right: 3, bottom: 1, color: "#fff", fontSize: 11, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 3 },
  // one-minute fights: the bar steps aside for the PULL button
  actionBarSmall: { alignSelf: "flex-start", left: 10, gap: 4, padding: 4 },
  actionSmall: { width: 32, height: 32, borderRadius: 7 },
  actionIconSmall: { width: 26, height: 26 },
  topMid: { alignItems: "center" },
  meter: { position: "absolute", alignSelf: "center", backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  meterText: { color: "#9fe870", fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  clock: { color: "#fff", fontSize: 30, fontWeight: "800", fontVariant: ["tabular-nums"], textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  clockBig: { ...TITLE, fontSize: 42, lineHeight: 46 },
  clockEnrage: { color: "#ff8a6a" },
  rushScore: { color: "#ffe2a0", fontSize: 15, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 4, fontVariant: ["tabular-nums"] },
  combo: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  comboMult: { color: "#ffd36a", fontSize: 34, fontWeight: "900", textShadowColor: "#3a1a00", textShadowRadius: 10, fontVariant: ["tabular-nums"], ...TITLE },
  comboHot: { color: "#ffb04a" },
  comboFrenzy: { color: "#ff7a5a" },
  comboCount: { color: "#f3e7d0", fontSize: 13, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 4, marginTop: -2 },
  comboTrack: { width: 96, height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.5)", marginTop: 4, overflow: "hidden" },
  comboFill: { height: 4, borderRadius: 2, backgroundColor: "#ffd36a" },
  omenIntro: { position: "absolute", top: "62%", left: 24, right: 24, alignItems: "center", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "rgba(40,8,14,0.78)", borderWidth: 1, borderColor: "#7a3a2a" },
  omenKicker: { color: "#e8a07a", fontSize: 11, letterSpacing: 2, fontWeight: "800" },
  omenName: { color: "#ffd7b0", fontSize: 24, fontWeight: "800", marginTop: 2, textAlign: "center", ...TITLE },
  omenText: { color: "#e6dccb", fontSize: 14, marginTop: 2, textAlign: "center" },
  kills: { color: "#f3e7d0", fontSize: 13, fontWeight: "800", textShadowColor: "#000", textShadowRadius: 4, fontVariant: ["tabular-nums"] },
  pauseBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: 1, borderColor: "rgba(213,173,87,0.5)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  pauseBar: { width: 5, height: 16, borderRadius: 2, backgroundColor: colors.gold },
  hint: { position: "absolute", alignSelf: "center", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  hintText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  banner: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  twistName: { fontSize: 34, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 16, letterSpacing: 0.5, ...TITLE },
  twistText: { marginTop: 6, color: "#f4ead8", fontSize: 15, fontWeight: "700", textAlign: "center", textShadowColor: "#000", textShadowRadius: 8, maxWidth: 320 },
  twistChip: { position: "absolute", alignSelf: "center", backgroundColor: "rgba(10,6,14,0.7)", borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3 },
  twistChipText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  bannerText: { color: "#ffcf9a", fontSize: 26, fontWeight: "800", textAlign: "center", textShadowColor: "#6a0a00", textShadowRadius: 14, letterSpacing: 0.5, ...TITLE },
  stageTitle: { color: "#ffd36a", fontSize: 26, fontWeight: "900", textAlign: "center", textShadowColor: "#000", textShadowRadius: 10, marginBottom: 8, paddingHorizontal: 20, ...TITLE },
  count: { color: colors.gold, fontSize: 96, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 18, ...TITLE },
  dim: { backgroundColor: "rgba(4,4,8,0.72)", justifyContent: "flex-end", paddingHorizontal: 16 },
  levelBeat: { marginBottom: 260, color: "#ffe08a", fontSize: 54, fontWeight: "900", textAlign: "center", textShadowColor: "#b06a00", textShadowRadius: 24, ...TITLE },
  awoke: { position: "absolute", alignSelf: "center", alignItems: "center", paddingHorizontal: 22, paddingVertical: 12, borderRadius: 18, backgroundColor: "rgba(30,18,2,0.85)", borderWidth: 2, borderColor: "#ffcf5a", shadowColor: "#ff9a00", shadowOpacity: 0.9, shadowRadius: 22, elevation: 12 },
  awokeIcon: { width: 64, height: 64 },
  awokeKicker: { color: "#ffcf5a", fontSize: 12, fontWeight: "900", letterSpacing: 3, marginTop: 4 },
  awokeName: { color: "#fff3c8", fontSize: 28, fontWeight: "900", textShadowColor: "#ff8000", textShadowRadius: 16, ...TITLE },
  levelTitle: { color: colors.gold, fontSize: 40, fontWeight: "900", textAlign: "center", textShadowColor: "#6a4a10", textShadowRadius: 18, ...TITLE },
  chooseOne: { color: colors.muted, fontSize: 14, textAlign: "center", marginBottom: 14, marginTop: 2 },
  cards: { gap: 10 },
  card: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: "#16130d", borderWidth: 1.5, borderColor: "#5a4a28", borderRadius: 16, padding: 12, minHeight: 96 },
  sheenClip: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 16, overflow: "hidden" },
  sheen: { position: "absolute", top: -10, bottom: -10, width: 70, left: "40%" },
  cardRare: { borderColor: "#b48cff", backgroundColor: "#1a1326", shadowColor: "#b48cff", shadowOpacity: 0.5, shadowRadius: 12, elevation: 6 },
  cardAwaken: { borderColor: "#ffcf5a", backgroundColor: "#241a08", shadowColor: "#ffcf5a", shadowOpacity: 0.6, shadowRadius: 14, elevation: 8 },
  cardPressed: { transform: [{ scale: 0.97 }], borderColor: colors.gold },
  cardIcon: { width: 64, height: 64 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardKind: { color: colors.muted, fontSize: 11, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase" },
  cardBadge: { color: colors.gold, fontSize: 11, fontWeight: "800", borderWidth: 1, borderColor: "#5a4a28", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: "hidden" },
  badges: { flexDirection: "row", gap: 6 },
  cardBadgeRare: { color: "#fff", backgroundColor: "#7a4fd6", borderColor: "#b48cff" },
  cardChange: { color: "#f3e7d0", fontSize: 13, lineHeight: 18, marginTop: 2, fontWeight: "700", fontVariant: ["tabular-nums"] },
  cardBadgeNew: { color: colors.ink, backgroundColor: "#9fbd83", borderColor: "#9fbd83" },
  cardBadgeAwake: { color: colors.ink, backgroundColor: "#ffcf5a", borderColor: "#ffcf5a" },
  cardName: { color: "#fff6e0", fontSize: 18, fontWeight: "800", marginTop: 2, ...TITLE },
  cardText: { color: "#d6cfbf", fontSize: 13, lineHeight: 18, marginTop: 2 },
  cardPair: { color: colors.muted, fontSize: 11, marginTop: 3 },
  pips: { flexDirection: "row", gap: 4, marginTop: 6 },
  pip: { width: 14, height: 4, borderRadius: 2, backgroundColor: "#3a3224" },
  pipOn: { backgroundColor: colors.gold },
  pipNext: { backgroundColor: "#f6e2a8" },
  pipRare: { backgroundColor: "#c9a8ff" },
  loadout: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginBottom: 12 },
  slot: { width: 38, height: 38, borderRadius: 9, borderWidth: 1, borderColor: "#3a3224", backgroundColor: "#0f0d09", alignItems: "center", justifyContent: "center" },
  slotWeapon: { borderColor: "#5a4a28" },
  slotAwake: { borderColor: "#ffcf5a", backgroundColor: "#241a08" },
  slotIcon: { width: 28, height: 28 },
  slotLevel: { position: "absolute", right: 2, bottom: 0, color: colors.gold, fontSize: 10, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 3 },
  chest: { position: "absolute", alignSelf: "center", alignItems: "center", backgroundColor: "rgba(20,14,4,0.82)", borderColor: "#ffcf5a", borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  awakeStar: { position: "absolute", right: 1, bottom: 1 },
  markRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  chestArt: { width: 72, height: 72, marginTop: -6 },
  chestTitle: { color: "#ffcf5a", fontSize: 13, fontWeight: "900", letterSpacing: 1.2, textTransform: "uppercase" },
  chestRow: { flexDirection: "row", gap: 12, marginTop: 4 },
  chestItem: { alignItems: "center" },
  chestIcon: { width: 34, height: 34 },
  chestLevel: { color: "#f3e7d0", fontSize: 11, fontWeight: "800" },
  reroll: { alignSelf: "center", marginTop: 14, paddingHorizontal: 20, minHeight: 44, justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: "#5a4a28" },
  rerollText: { color: colors.gold, fontWeight: "700" },
  credit: { color: "#9a8fae", fontSize: 10, textAlign: "center", marginTop: 18, paddingHorizontal: 24 },
  pausedTitle: { color: colors.gold, fontSize: 36, fontWeight: "900", marginBottom: 20, ...TITLE },
  menu: { width: "100%", maxWidth: 320, gap: 12 },
  menuBtn: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: "#5a4a28", alignItems: "center", justifyContent: "center", backgroundColor: "#16130d" },
  menuPrimary: { backgroundColor: colors.gold, borderColor: colors.gold },
  menuDanger: { borderColor: "#7a2a22" },
  menuText: { color: "#fff6e0", fontSize: 16, fontWeight: "800" },
  confirm: { color: "#e8e0d0", fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 6 }
});

export type { HeroId };
