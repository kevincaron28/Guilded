import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { ApiError, GuildedClient } from "../api";
import type { Lang } from "../i18n";
import type { Session } from "../storage";
import { ProgressBar, Screen, colors } from "../ui";
import { common } from "../ui/common";
import { playArt } from "./art";
import {
  FAST_LINE_MS, FIGHT_LINE_MS, dailyDoor, enemyName, eventLine, heroName, offerText, offerTitle, parseDailyRun, points, practiceSeed, runOf,
  type DailyDoor, type DailyRunView, type SavedRun
} from "./dailyRun";
import { ENGINE_VERSION, ROOMS, cardDef, createRun, pick, scoreOf, type FightEvent, type RunState } from "./engine";
import { clearSavedRun, readSavedRun, saveRun } from "./runStore";

// Daily Dungeon Run (docs/plans/DAILY_DUNGEON_RUN.md section 7): the door, the hero pick, the fights shown line by line, the
// reward pick and the result with the guild's board. The run is saved on the phone after every pick and, for the daily run,
// sent to the bot, which replays and scores it.

const words = {
  kicker: { en: "PLAY", fr: "JOUER" },
  title: { en: "Daily Dungeon Run", fr: "Donjon du jour" },
  intro: { en: "Five rooms, a boss at the end. Fights play themselves: you choose the hero and a reward after each room. Everyone in the guild gets the same dungeon today.", fr: "Cinq salles, un boss au bout. Les combats se jouent seuls : tu choisis le héros et une récompense après chaque salle. Toute la guilde a le même donjon aujourd'hui." },
  today: { en: "TODAY'S ROOMS", fr: "LES SALLES DU JOUR" },
  start: { en: "Start today's run", fr: "Commencer la partie du jour" },
  resume: { en: "Continue today's run", fr: "Reprendre la partie du jour" },
  practice: { en: "Practice run", fr: "Partie d'entraînement" },
  practiceNote: { en: "Practice runs use a random dungeon and are never scored.", fr: "L'entraînement prend un donjon au hasard et ne compte jamais." },
  practiceOnly: { en: "Sign in with Discord on the Guild tab to play the daily run with your guild. Practice works without it.", fr: "Connecte-toi avec Discord dans l'onglet Guilde pour jouer la partie du jour avec ta guilde. L'entraînement marche sans connexion." },
  update: { en: "Update the Guilded app to play today's run. Practice still works.", fr: "Mets l'appli Guilded à jour pour jouer la partie du jour. L'entraînement marche quand même." },
  doneToday: { en: "Done for today", fr: "Fini pour aujourd'hui" },
  nextDay: { en: "A new dungeon opens at {time}.", fr: "Un nouveau donjon ouvre à {time}." },
  streak: { en: "Streak", fr: "Série" },
  days: { en: "{n} days", fr: "{n} jours" },
  day1: { en: "1 day", fr: "1 jour" },
  best: { en: "best {n}", fr: "record {n}" },
  board: { en: "GUILD BOARD, TODAY", fr: "CLASSEMENT DE LA GUILDE, AUJOURD'HUI" },
  week: { en: "THIS WEEK", fr: "CETTE SEMAINE" },
  noBoard: { en: "Nobody has finished today's run yet.", fr: "Personne n'a encore fini la partie du jour." },
  runs: { en: "{n} runs", fr: "{n} parties" },
  chooseHero: { en: "Choose your hero", fr: "Choisis ton héros" },
  chooseReward: { en: "Choose a reward", fr: "Choisis une récompense" },
  card: { en: "Card", fr: "Carte" },
  blessing: { en: "Blessing", fr: "Bénédiction" },
  room: { en: "Room {n} of 5", fr: "Salle {n} sur 5" },
  boss: { en: "Boss", fr: "Boss" },
  next: { en: "Next: {name}", fr: "Prochaine salle : {name}" },
  you: { en: "You", fr: "Toi" },
  round: { en: "Round {n}", fr: "Tour {n}" },
  faster: { en: "Faster", fr: "Plus vite" },
  slower: { en: "Normal speed", fr: "Vitesse normale" },
  skip: { en: "Skip", fr: "Passer" },
  won: { en: "Victory", fr: "Victoire" },
  lost: { en: "Defeat", fr: "Défaite" },
  continue: { en: "Continue", fr: "Continuer" },
  deck: { en: "Deck", fr: "Paquet" },
  blessings: { en: "Blessings", fr: "Bénédictions" },
  resultWon: { en: "The boss is down!", fr: "Le boss est tombé !" },
  resultLost: { en: "Your hero fell in room {n}.", fr: "Ton héros est tombé dans la salle {n}." },
  score: { en: "{n} points", fr: "{n} points" },
  practiceResult: { en: "Practice: not scored", fr: "Entraînement : ne compte pas" },
  sending: { en: "Sending your run...", fr: "Envoi de ta partie..." },
  sendFailed: { en: "Your run is saved on this phone and will be sent when Guilded can be reached.", fr: "Ta partie est gardée sur ce téléphone et sera envoyée quand Guilded répondra." },
  sendAgain: { en: "Send again", fr: "Renvoyer" },
  conflict: { en: "Today's run was already played on another device; here is the saved one.", fr: "La partie du jour a déjà été jouée sur un autre appareil ; voici celle qui est gardée." },
  back: { en: "Back to the guild", fr: "Retour à la guilde" },
  again: { en: "Play again (practice)", fr: "Rejouer (entraînement)" }
} as const;
const say = (key: keyof typeof words, lang: Lang, values: Record<string, string | number> = {}) =>
  Object.entries(values).reduce<string>((text, [name, value]) => text.replace(`{${name}}`, String(value)), words[key][lang]);

interface Active { mode: SavedRun["mode"]; day: string; seed: number; guild: string | null; run: RunState; sent: number }
type Stage = "door" | "hero" | "fight" | "reward" | "result";

export function PlayScreen({ lang, session, preview, onClose }: { lang: Lang; session: Session | null; preview: boolean; onClose: () => void }) {
  const client = useMemo(() => session && !session.personal && !preview ? new GuildedClient(session.apiOrigin, session.companionCredential) : null, [session, preview]);
  const guild = client && session ? session.guildDiscordId : null;
  const [view, setView] = useState<DailyRunView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<SavedRun | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [stage, setStage] = useState<Stage>("door");
  const [fight, setFight] = useState(0);
  const [lines, setLines] = useState(0);
  const [fast, setFast] = useState(false);
  const [sendState, setSendState] = useState<"idle" | "sending" | "failed">("idle");
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const local = await readSavedRun();
    setSaved(local);
    if (client && guild) {
      try { setView(parseDailyRun(await client.dailyRun(guild))); } catch { setView(null); }
    }
    setLoading(false);
  }, [client, guild]);
  useEffect(() => { void load(); }, [load]);

  const door: DailyDoor = dailyDoor(view, saved);

  /** Send the daily picks so far; the answer refreshes the boards. A refusal puts the bot's run back. */
  const send = useCallback(async (state: Active) => {
    if (state.mode !== "daily" || !client || !state.guild) return;
    setSendState("sending");
    try {
      const answer = parseDailyRun(await client.submitDailyRun(state.guild, state.day, ENGINE_VERSION, state.run.picks));
      if (answer) setView(answer);
      const next = { ...state, sent: state.run.picks.length };
      setActive((current) => current && current.run.picks.length === next.run.picks.length ? next : current);
      await saveRun({ mode: "daily", day: state.day, seed: state.seed, picks: state.run.picks, guild: state.guild, sent: next.sent });
      setSendState("idle");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setNotice(words.conflict[lang]);
        await clearSavedRun();
        setActive(null); setStage("door"); setSendState("idle");
        void load();
        return;
      }
      setSendState("failed");
    }
  }, [client, lang, load]);

  const begin = (state: Active, resumed: boolean) => {
    setActive(state);
    setNotice(null);
    if (state.run.fights.length === 0) { setStage("hero"); return; }
    // A resumed run shows the last fight again from its start; the result is the same.
    setFight(state.run.fights.length - 1); setLines(0); setStage("fight");
    if (resumed && state.mode === "daily" && state.sent < state.run.picks.length) void send(state);
  };

  const startDaily = () => {
    if (door.kind !== "start" && door.kind !== "resume") return;
    const run = door.kind === "resume" ? runOf({ seed: door.seed, picks: door.picks }) : createRun(door.seed);
    if (!run) { setNotice(words.update[lang]); return; }
    begin({ mode: "daily", day: door.day, seed: door.seed, guild, run, sent: door.kind === "resume" ? (view?.me?.picks.length ?? 0) : 0 }, door.kind === "resume");
  };
  const startPractice = (resume: boolean) => {
    if (resume && saved?.mode === "practice") {
      const run = runOf(saved);
      if (run && run.phase !== "done") { begin({ mode: "practice", day: saved.day, seed: saved.seed, guild: null, run, sent: 0 }, true); return; }
    }
    const seed = practiceSeed();
    begin({ mode: "practice", day: "practice", seed, guild: null, run: createRun(seed), sent: 0 }, false);
  };

  const choose = (index: number) => {
    if (!active) return;
    const run = pick(active.run, index);
    const next: Active = { ...active, run };
    setActive(next);
    void saveRun({ mode: next.mode, day: next.day, seed: next.seed, picks: run.picks, guild: next.guild, sent: next.sent });
    setSaved({ mode: next.mode, day: next.day, seed: next.seed, picks: run.picks, guild: next.guild, sent: next.sent });
    setFight(run.fights.length - 1); setLines(0); setStage("fight");
    if (next.mode === "daily") void send(next);
  };

  // The fight lines appear one by one.
  const events: FightEvent[] = active?.run.fights[fight]?.events ?? [];
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (stage !== "fight" || lines >= events.length) return;
    timer.current = setTimeout(() => setLines((n) => n + 1), fast ? FAST_LINE_MS : FIGHT_LINE_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [stage, lines, events.length, fast]);

  const afterFight = () => {
    if (!active) return;
    if (fight < active.run.fights.length - 1) { setFight(fight + 1); setLines(0); return; }
    if (active.run.phase === "done") {
      setStage("result");
      if (active.mode === "practice") void clearSavedRun();
      return;
    }
    setStage(active.run.phase === "hero" ? "hero" : "reward");
  };

  // ---- screens ----

  if (stage === "hero" || stage === "reward") {
    const run = active!.run;
    const nextRoom = run.cleared;
    const enemyId = run.rooms[nextRoom]!;
    return <Screen>
      <Header lang={lang} active={active!} />
      {stage === "reward" ? <HealthLine lang={lang} hp={run.hp} max={run.maxHp} /> : null}
      <Text style={styles.heading}>{stage === "hero" ? words.chooseHero[lang] : words.chooseReward[lang]}</Text>
      {run.offers.map((offer, index) => <Pressable key={`${offer.kind}:${offer.id}:${index}`} onPress={() => choose(index)} accessibilityRole="button"
        style={({ pressed }) => [styles.offer, pressed ? styles.pressed : null]}>
        {offer.kind === "hero" ? <Image source={playArt(`hero-${offer.id}`)} style={styles.offerArt} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
        <View style={styles.offerBody}>
          {offer.kind !== "hero" ? <Text style={[styles.kind, offer.kind === "blessing" ? styles.blessingKind : null]}>{offer.kind === "card" ? words.card[lang] : words.blessing[lang]}</Text> : null}
          <Text style={styles.offerTitle}>{offerTitle(offer, lang)}</Text>
          <Text style={styles.offerText}>{offerText(offer, lang)}</Text>
        </View>
      </Pressable>)}
      <Text style={common.muted}>{say("next", lang, { name: enemyName(enemyId, lang) })}{nextRoom === ROOMS - 1 ? ` (${words.boss[lang]})` : ""}</Text>
      {stage === "reward" ? <Loadout lang={lang} run={run} /> : null}
    </Screen>;
  }

  if (stage === "fight" && active) {
    const log = active.run.fights[fight]!;
    const shown = events.slice(0, lines);
    const last = shown[shown.length - 1];
    const heroHp = last ? last.hero : log.heroStart;
    const foeHp = last ? last.foe : log.foeMax;
    const finished = lines >= events.length;
    return <Screen>
      <Header lang={lang} active={active} room={log.room} />
      <View style={styles.stage}>
        <Image source={playArt(log.enemy)} style={styles.stageArt} resizeMode="cover" accessibilityIgnoresInvertColors />
        <Text style={styles.enemyName}>{enemyName(log.enemy, lang)}</Text>
      </View>
      <Bar label={enemyName(log.enemy, lang)} hp={foeHp} max={log.foeMax} block={last?.foeBlock ?? 0} color={colors.red} />
      <Bar label={`${words.you[lang]} · ${heroName(active.run.hero, lang)}`} hp={heroHp} max={log.heroMax} block={last?.heroBlock ?? 0} color={colors.green} />
      <View style={styles.log} accessibilityLiveRegion="polite">
        {shown.slice(-7).map((event, index, list) => {
          const line = eventLine(event, log.enemy, lang);
          const first = index === 0 || list[index - 1]!.r !== event.r;
          return <View key={`${lines}-${index}`}>
            {first ? <Text style={styles.round}>{say("round", lang, { n: event.r })}</Text> : null}
            <Text style={[styles.line, event.side === "hero" ? styles.heroLine : styles.foeLine]}>
              <Text style={styles.lineWho}>{line.who}</Text>{line.what ? ` · ${line.what}` : ""}{line.detail ? ` — ${line.detail}` : ""}
            </Text>
          </View>;
        })}
      </View>
      {finished ? <>
        <Text style={[styles.verdict, log.won ? styles.win : styles.loss]}>{log.won ? words.won[lang] : words.lost[lang]}</Text>
        <Pressable style={common.primary} onPress={afterFight} accessibilityRole="button"><Text style={common.primaryText}>{words.continue[lang]}</Text></Pressable>
      </> : <View style={styles.controls}>
        <Pressable style={[common.secondary, styles.control]} onPress={() => setFast(!fast)} accessibilityRole="button"><Text style={common.secondaryText}>{fast ? words.slower[lang] : words.faster[lang]}</Text></Pressable>
        <Pressable style={[common.secondary, styles.control]} onPress={() => setLines(events.length)} accessibilityRole="button"><Text style={common.secondaryText}>{words.skip[lang]}</Text></Pressable>
      </View>}
    </Screen>;
  }

  if (stage === "result" && active) {
    const run = active.run;
    return <Screen>
      <Header lang={lang} active={active} />
      <Image source={playArt(run.won ? run.rooms[ROOMS - 1]! : run.rooms[run.cleared]!)} style={styles.stageArt} resizeMode="cover" accessibilityIgnoresInvertColors />
      <Text style={[styles.verdict, run.won ? styles.win : styles.loss]}>{run.won ? words.resultWon[lang] : say("resultLost", lang, { n: run.cleared + 1 })}</Text>
      <Text style={styles.bigScore}>{say("score", lang, { n: points(scoreOf(run), lang) })}</Text>
      {active.mode === "practice" ? <Text style={common.muted}>{words.practiceResult[lang]}</Text> : null}
      {sendState === "sending" ? <Text style={common.muted}>{words.sending[lang]}</Text> : null}
      {sendState === "failed" ? <>
        <Text style={common.error}>{words.sendFailed[lang]}</Text>
        <Pressable style={common.secondary} onPress={() => void send(active)} accessibilityRole="button"><Text style={common.secondaryText}>{words.sendAgain[lang]}</Text></Pressable>
      </> : null}
      <Loadout lang={lang} run={run} />
      {active.mode === "daily" && view ? <Boards lang={lang} view={view} /> : null}
      <Pressable style={common.primary} onPress={() => startPractice(false)} accessibilityRole="button"><Text style={common.primaryText}>{words.again[lang]}</Text></Pressable>
      <Pressable style={common.secondary} onPress={() => { setActive(null); setStage("door"); void load(); onClose(); }} accessibilityRole="button"><Text style={common.secondaryText}>{words.back[lang]}</Text></Pressable>
    </Screen>;
  }

  // The door.
  const todaySeed = door.kind === "start" || door.kind === "resume" ? door.seed : null;
  const rooms = todaySeed !== null ? createRun(todaySeed).rooms : [];
  return <Screen onRefresh={load}>
    <View>
      <Pressable onPress={onClose} accessibilityRole="button" style={common.textButton}><Text style={common.textButtonLabel}>‹ {words.back[lang]}</Text></Pressable>
      <Text style={common.kicker}>{words.kicker[lang]}</Text>
      <Text style={common.title}>{words.title[lang]}</Text>
      <Text style={common.intro}>{words.intro[lang]}</Text>
    </View>
    {notice ? <Text style={common.error}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color={colors.gold} /> : <>
      {view?.member ? <View style={styles.streak}>
        <Text style={styles.streakLabel}>{words.streak[lang]}</Text>
        <Text style={styles.streakValue}>{view.streak.current === 1 ? words.day1[lang] : say("days", lang, { n: view.streak.current })}</Text>
        {view.streak.best > view.streak.current ? <Text style={common.muted}>{say("best", lang, { n: view.streak.best })}</Text> : null}
      </View> : null}
      {rooms.length ? <>
        <Text style={common.label}>{words.today[lang]}</Text>
        <View style={styles.rooms}>
          {rooms.map((id, index) => <View key={id} style={styles.roomChip}>
            <Image source={playArt(id)} style={styles.roomArt} resizeMode="cover" accessibilityIgnoresInvertColors />
            <Text style={styles.roomName} numberOfLines={2}>{index === ROOMS - 1 ? `${words.boss[lang]} · ` : ""}{enemyName(id, lang)}</Text>
          </View>)}
        </View>
      </> : null}
      {door.kind === "start" || door.kind === "resume" ? <Pressable style={common.primary} onPress={startDaily} accessibilityRole="button">
        <Text style={common.primaryText}>{door.kind === "resume" ? words.resume[lang] : words.start[lang]}</Text>
      </Pressable> : null}
      {door.kind === "done" ? <View style={common.hero}>
        <Text style={common.heroTitle}>{words.doneToday[lang]}: {say("score", lang, { n: points(door.score, lang) })}</Text>
        {view?.nextDayAt ? <Text style={common.muted}>{say("nextDay", lang, { time: new Date(view.nextDayAt).toLocaleTimeString(lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit" }) })}</Text> : null}
      </View> : null}
      {door.kind === "update" ? <Text style={common.muted}>{words.update[lang]}</Text> : null}
      {door.kind === "practice" ? <Text style={common.muted}>{words.practiceOnly[lang]}</Text> : null}
      <Pressable style={door.kind === "start" || door.kind === "resume" ? common.secondary : common.primary} onPress={() => startPractice(true)} accessibilityRole="button">
        <Text style={door.kind === "start" || door.kind === "resume" ? common.secondaryText : common.primaryText}>{words.practice[lang]}</Text>
      </Pressable>
      <Text style={common.note}>{words.practiceNote[lang]}</Text>
      {view?.member ? <Boards lang={lang} view={view} /> : null}
    </>}
  </Screen>;
}

function Header({ lang, active, room }: { lang: Lang; active: Active; room?: number }) {
  const at = room ?? Math.min(ROOMS, active.run.cleared + 1);
  return <View>
    <Text style={common.kicker}>{active.mode === "practice" ? words.practice[lang].toUpperCase() : words.title[lang].toUpperCase()}</Text>
    <Text style={styles.heading}>{say("room", lang, { n: at })}</Text>
    <ProgressBar done={room !== undefined ? room - 1 : active.run.cleared} total={ROOMS} />
  </View>;
}

function HealthLine({ lang, hp, max }: { lang: Lang; hp: number; max: number }) {
  return <Bar label={words.you[lang]} hp={hp} max={max} block={0} color={colors.green} />;
}

function Bar({ label, hp, max, block, color }: { label: string; hp: number; max: number; block: number; color: string }) {
  return <View style={styles.bar}>
    <View style={styles.barTop}>
      <Text style={styles.barLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.barValue}>{Math.max(0, hp)} / {max}{block > 0 ? `  ◈ ${block}` : ""}</Text>
    </View>
    <ProgressBar done={Math.max(0, hp)} total={max} color={color} />
  </View>;
}

function Loadout({ lang, run }: { lang: Lang; run: RunState }) {
  return <View style={common.hero}>
    <Text style={styles.small}>{words.deck[lang]}</Text>
    <Text style={styles.body}>{run.deck.map((id) => cardDef(id)?.name[lang] ?? id).join(" · ")}</Text>
    {run.blessings.length ? <>
      <Text style={[styles.small, { marginTop: 8 }]}>{words.blessings[lang]}</Text>
      <Text style={styles.body}>{run.blessings.map((id) => offerTitle({ kind: "blessing", id }, lang)).join(" · ")}</Text>
    </> : null}
  </View>;
}

function Boards({ lang, view }: { lang: Lang; view: DailyRunView }) {
  return <>
    <Text style={common.label}>{words.board[lang]}</Text>
    {view.board.length ? view.board.map((row, index) => <View key={`${row.name}-${index}`} style={common.row}>
      <Text style={styles.rank}>{index + 1}</Text>
      <Text style={[styles.body, styles.flex, row.me ? styles.mine : null]} numberOfLines={1}>{row.name}{row.hero ? ` · ${heroName(row.hero, lang)}` : ""}{row.won ? " ★" : ""}</Text>
      <Text style={styles.points}>{points(row.score, lang)}</Text>
    </View>) : <Text style={common.muted}>{words.noBoard[lang]}</Text>}
    {view.week.length ? <>
      <Text style={common.label}>{words.week[lang]}</Text>
      {view.week.slice(0, 10).map((row, index) => <View key={`${row.name}-w${index}`} style={common.row}>
        <Text style={styles.rank}>{index + 1}</Text>
        <Text style={[styles.body, styles.flex, row.me ? styles.mine : null]} numberOfLines={1}>{row.name} · {say("runs", lang, { n: row.runs })}</Text>
        <Text style={styles.points}>{points(row.total, lang)}</Text>
      </View>)}
    </> : null}
  </>;
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 20, fontWeight: "700", marginVertical: 8 },
  offer: { flexDirection: "row", backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: "hidden", minHeight: 88 },
  pressed: { borderColor: colors.gold },
  offerArt: { width: 110, height: "100%", minHeight: 88 },
  offerBody: { flex: 1, padding: 14, gap: 4 },
  kind: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  blessingKind: { color: "#b9a6ff" },
  offerTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  offerText: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  stage: { borderRadius: 12, overflow: "hidden" },
  stageArt: { width: "100%", height: 170, borderRadius: 12, backgroundColor: colors.panel },
  enemyName: { position: "absolute", left: 12, bottom: 10, color: colors.text, fontSize: 18, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 6 },
  bar: { gap: 4 },
  barTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  barLabel: { color: colors.text, fontSize: 13, fontWeight: "600", flex: 1 },
  barValue: { color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] },
  log: { backgroundColor: colors.panel, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12, minHeight: 190, gap: 2 },
  round: { color: colors.gold, fontSize: 11, fontWeight: "700", letterSpacing: 1, marginTop: 4 },
  line: { fontSize: 14, lineHeight: 20 },
  lineWho: { fontWeight: "700" },
  heroLine: { color: colors.text },
  foeLine: { color: "#e8b4a8" },
  controls: { flexDirection: "row", gap: 12 },
  control: { flex: 1, marginTop: 0 },
  verdict: { fontSize: 24, fontWeight: "700", textAlign: "center", marginTop: 8 },
  win: { color: colors.gold },
  loss: { color: colors.red },
  bigScore: { color: colors.text, fontSize: 32, fontWeight: "700", textAlign: "center", fontVariant: ["tabular-nums"] },
  streak: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  streakLabel: { color: colors.muted, fontSize: 13 },
  streakValue: { color: colors.gold, fontSize: 22, fontWeight: "700" },
  rooms: { flexDirection: "row", gap: 6 },
  roomChip: { flex: 1, gap: 4 },
  roomArt: { width: "100%", height: 58, borderRadius: 8, backgroundColor: colors.panel },
  roomName: { color: colors.muted, fontSize: 10, lineHeight: 13 },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  flex: { flex: 1 },
  mine: { color: colors.gold, fontWeight: "700" },
  rank: { color: colors.muted, width: 22, fontVariant: ["tabular-nums"] },
  points: { color: colors.gold, fontWeight: "700", fontVariant: ["tabular-nums"] }
});
