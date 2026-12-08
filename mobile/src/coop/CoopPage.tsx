// Trash Pull's co-op dungeons: pick a campaign hero, make a party (a five-letter code) or join one, the leader picks one of the
// eight dungeons, everyone says ready, and the run plays on every phone at once (coop/session.ts). Each hero's experience,
// gold and loot go to their own campaign save; a co-op clear does not unlock campaign zones.
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type HeroId, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE_FONT } from "../play/font";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import type { SessionInit } from "../play/session";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { ZONE_BANNER, portraitOf } from "../campaign/art";
import { ResultOverlay, styles as cs, type Finished } from "../campaign/CampaignPage";
import { gainXp, heroSave, heroicOpen, judge, parseSave, reward, type CampaignSave, type HeroSave } from "../campaign/progress";
import { grantRun, hallBonus, heatOf, heatRewardPct, readAccount, seatAccountOf, writeAccount, type Account } from "../campaign/account";
import { hw } from "../campaign/hallWords";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import { readCampaign, writeCampaign } from "../campaign/save";
import { DUNGEONS, MAX_PARTY, RAID_BOSSES, type Seat } from "./party";
import { CoopLink, type RoomView } from "./relay";
import { CoopSession } from "./session";
import { cw, type CoopWord } from "./words";

/** The co-op rules' version (engine 3.1 = 2: monster skills, boss mechanics). Sent in each member's save; a lobby that mixes
 * versions cannot start, since every phone must step the same rules. Raise it with any change to what a party run does. */
const COOP_RULES = 2;

const NAME_KEY = "trashpull.coop.name";
/** Every party fight: the eight dungeons, then the raid's bosses. */
const FIGHTS = [...DUNGEONS, ...RAID_BOSSES];
/** The raid needs at least this many heroes. */
export const RAID_MIN = 3;
/** A hero more than this many levels under a dungeon cannot be taken there (no carrying a level 5 through a level 60 dungeon). */
export const LEVEL_REACH = 5;

/** A partner's hero as the relay brought it, read through the campaign's own save checks. */
export function seatSave(hero: HeroId, save: unknown): HeroSave {
  return heroSave(parseSave(JSON.stringify({ v: 1, gold: 0, bag: [], hero, heroes: { [hero]: save } })), hero);
}

/** The dungeons every member can enter: none more than LEVEL_REACH over the lowest hero. */
export const dungeonOpenFor = (level: number, members: { save: { level: number } }[]): boolean =>
  members.every((m) => m.save.level + LEVEL_REACH >= level);

export function CoopPage({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [link, setLink] = useState<CoopLink | null>(null);
  const [, bump] = useState(0);
  const [Game, setGameScreen] = useState<{ screen: typeof GameScreen } | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const runKey = useRef(0);

  useEffect(() => {
    ensureCampaignContent(); ensureCampaignVisuals();
    let live = true;
    void readCampaign().then((s) => { if (live) setSave(s); });
    void readAccount().then((a) => { if (live) setAccount(a); });
    void AsyncStorage.getItem(NAME_KEY).then((n) => { if (live && n) setName(n); }).catch(() => {});
    void loadGame().then((screen) => { if (live) setGameScreen({ screen }); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => (link ? link.watch(() => bump((n) => n + 1)) : undefined), [link]);
  useEffect(() => () => link?.close(), [link]);

  const room = link?.room ?? null;
  useBack(!!room, () => { link?.leave(); });

  if (!save || !account) return <View style={cs.center}><ActivityIndicator color={colors.gold} /></View>;
  const heroes = HEROES.filter((h) => save.heroes[h.id]);
  const hero = save.heroes[save.hero] ? save.hero : heroes[0]?.id;

  const connect = (): CoopLink => { if (link && link.state !== "closed") return link; const l = new CoopLink(); setLink(l); return l; };
  const myName = () => { const n = name.trim() || HEROES.find((h) => h.id === hero)!.name[lang]; void AsyncStorage.setItem(NAME_KEY, n).catch(() => {}); return n; };
  // my hero as the relay passes it to the party: the hero's save and my account's Hall and renown
  const sent = (id: HeroId) => ({ ...heroSave(save, id), account: { hall: account.hall, renown: account.renown }, rules: COOP_RULES }) as HeroSave;
  const create = () => { if (!hero) return; connect().create(myName(), hero, sent(hero), DUNGEONS[0]!.stage.id, account.heat); };
  const join = () => { if (!hero || code.trim().length !== 5) return; connect().join(code, myName(), hero, sent(hero)); };
  const pickHero = (id: HeroId) => { save.hero = id; void writeCampaign(save); bump((n) => n + 1); if (room?.phase === "lobby") link!.hero(id, sent(id)); };

  const start = link?.start ?? null;
  const running = !!(link && room && start && !finished);
  const seats: Seat[] = start ? start.seats.map((s) => ({ name: s.name, hero: s.hero, save: seatSave(s.hero, s.save), account: seatAccountOf((s.save as unknown as Record<string, unknown>)["account"]) })) : [];

  const onFinish = (run: RunState, gaveUp: boolean) => {
    if (!link || !room || !start || !hero) return;
    if (gaveUp) link.done();
    const found = FIGHTS.find((d) => d.stage.id === start.dungeon);
    if (!found) return;
    const me = room.seat, myHero = seats[me]?.hero ?? hero;
    const h = heroSave(save, myHero);
    const levelBefore = h.level;
    // the party won if the boss fell, even with my hero down at the end; my stars from my own Health
    const won = !gaveUp && run.bossDown;
    const result = won ? judge({ ...run, alive: true, hp: run.alive ? run.hp : 0 }, found.stage) : { won: false, stars: 0, timeLeft: 0 };
    const stars = { ...h.stars }, heroicStars = { ...h.heroic };
    // my own loot roll, not my partners'
    const mine = { ...run, seed: (run.seed ^ Math.imul(me + 1, 0x9e3779b1)) >>> 0 };
    const r = h.level + LEVEL_REACH >= found.stage.level ? reward(save, myHero, start.dungeon, mine, result, start.heroic)
      : { xp: 0, gold: 0, items: [], levels: 0, firstClear: false, bagFull: false };
    h.stars = stars; h.heroic = heroicStars; // co-op clears never unlock campaign stages
    // the account: renown and embers; the Hall's and the party's Heat share of experience and gold
    const heat = heatOf(start.heat ?? {});
    const gain = grantRun(account, run, found.stage, won, heat);
    const hb = hallBonus(account.hall);
    const extraXp = Math.round((r.xp * (hb.xp + heatRewardPct(heat))) / 100), extraGold = Math.round((r.gold * (hb.gold + heatRewardPct(heat))) / 100);
    if (extraXp) { r.levels += gainXp(h, extraXp); r.xp += extraXp; }
    if (extraGold) { save.gold += extraGold; r.gold += extraGold; }
    void writeCampaign(save); void writeAccount(account);
    setFinished({ stageId: start.dungeon, heroic: start.heroic, result, reward: { ...r, firstClear: false }, gaveUp, levelBefore, account: gain });
  };
  const backToParty = () => { setFinished(null); link?.again(); runKey.current++; };

  let body;
  if (!heroes.length || !hero) {
    body = <View style={cs.page}>
      <PageBanner source={PAGE_BANNER.coop}>
        <Pressable onPress={onExit} hitSlop={8} accessibilityRole="button"><Text style={[cs.back, { marginBottom: 0 }]}>{cw(lang, "back")}</Text></Pressable>
        <Text style={[cs.title, shadow]}>{cw(lang, "title")}</Text>
      </PageBanner>
      <Text style={[cs.muted, { marginTop: 12 }]}>{cw(lang, "noHero")}</Text>
    </View>;
  } else if (!room) {
    body = <ScrollView contentContainerStyle={cs.page} keyboardShouldPersistTaps="handled">
      <PageBanner source={PAGE_BANNER.coop}>
        <Pressable onPress={() => { link?.close(); setLink(null); onExit(); }} hitSlop={8} accessibilityRole="button"><Text style={[cs.back, { marginBottom: 0 }]}>{cw(lang, "back")}</Text></Pressable>
        <Text style={[cs.title, shadow]}>{cw(lang, "title")}</Text>
      </PageBanner>
      <Text style={cs.muted}>{cw(lang, "sub")}</Text>
      <Text style={cs.section}>{cw(lang, "yourHero").toUpperCase()}</Text>
      <HeroPicker lang={lang} save={save} hero={hero} onPick={pickHero} />
      <Text style={cs.section}>{cw(lang, "yourName").toUpperCase()}</Text>
      <TextInput value={name} onChangeText={(t) => setName(t.slice(0, 24))} placeholder={HEROES.find((h) => h.id === hero)!.name[lang]} placeholderTextColor="#6d6380" style={st.input} maxLength={24} />
      <Pressable onPress={create} style={cs.startBtn} accessibilityRole="button"><Text style={cs.startText}>{cw(lang, "create")}</Text></Pressable>
      <Text style={cs.section}>{cw(lang, "joinTitle").toUpperCase()}</Text>
      <View style={st.joinRow}>
        <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5))} placeholder={cw(lang, "codeHint")} placeholderTextColor="#6d6380"
          autoCapitalize="characters" autoCorrect={false} style={[st.input, st.codeInput]} maxLength={5} onSubmitEditing={join} />
        <Pressable onPress={join} disabled={code.length !== 5} style={[cs.ghostBtn, st.joinBtn, code.length !== 5 && { opacity: 0.4 }]} accessibilityRole="button"><Text style={cs.ghostText}>{cw(lang, "join")}</Text></Pressable>
      </View>
      <Status lang={lang} link={link} />
    </ScrollView>;
  } else {
    body = <Lobby lang={lang} link={link!} room={room} save={save} hero={hero} onPickHero={pickHero} heat={account.heat} />;
  }

  return <View style={{ flex: 1 }}>
    {body}
    <Modal visible={running || !!finished} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {link && room && start && Game && seats.length ? <Game.screen key={`${start.seed}-${runKey.current}`} lang={lang} init={COOP_INIT} guild={null} submit={null} practiceBest={0}
        onExit={backToParty} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={onFinish}
        heroLevel={seats[room.seat]?.save.level} title={FIGHTS.find((d) => d.stage.id === start.dungeon)?.stage.name[lang]} playerName={seats[room.seat]?.name}
        makeSession={() => new CoopSession(link, seats, room.seat)} /> : null}
      {finished && hero ? <ResultOverlay lang={lang} save={save} hero={seats[room?.seat ?? 0]?.hero ?? hero} finished={finished} onRetry={backToParty} onNext={backToParty}
        onDone={backToParty} doneOnly={cw(lang, "toParty")} /> : null}
    </Modal>
  </View>;
}

/** GameScreen needs an init; co-op makes its own session, so this one is never used to build a run. */
const COOP_INIT: SessionInit = { mode: "coop", seed: 1, day: null, hero: "warrior" };

function Status({ lang, link }: { lang: Lang; link: CoopLink | null }) {
  if (!link) return null;
  if (link.error) return <Text style={st.error}>{cw(lang, `err_${link.error}` as CoopWord)}</Text>;
  if (link.state === "connecting") return <Text style={cs.muted}>{cw(lang, "connecting")}</Text>;
  if (link.state === "lost") return <Text style={st.error}>{cw(lang, "lost")}</Text>;
  return null;
}

function HeroPicker({ lang, save, hero, onPick }: { lang: Lang; save: CampaignSave; hero: HeroId; onPick: (id: HeroId) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
    {HEROES.filter((d) => save.heroes[d.id]).map((d) => <Pressable key={d.id} onPress={() => onPick(d.id)} accessibilityRole="button"
      style={[st.heroChip, { borderColor: d.id === hero ? d.color : "#33284a" }]}>
      <Image source={PORTRAITS[d.id]} style={st.chipImg} />
      <Text style={[st.chipName, { color: d.color }]}>{d.name[lang]}</Text>
      <Text style={cs.small}>{cw(lang, "level", { n: save.heroes[d.id]!.level })}</Text>
    </Pressable>)}
  </ScrollView>;
}

function Lobby({ lang, link, room, save, hero, onPickHero, heat }: { lang: Lang; link: CoopLink; room: RoomView; save: CampaignSave; hero: HeroId; onPickHero: (id: HeroId) => void; heat: Record<string, number> }) {
  const host = room.seat === room.host;
  const me = room.members[room.seat];
  const members = useMemo(() => room.members.map((m) => ({ ...m, save: seatSave(m.hero, m.save) })), [room.members]);
  const everyoneHeroic = members.every((m) => heroicOpen(m.save));
  const raidPicked = RAID_BOSSES.some((b) => b.stage.id === room.dungeon);
  const tooFew = raidPicked && room.members.length < RAID_MIN;
  // every phone steps the same rules: a member on another version of the game would fall out of step, so nobody can start
  const mismatch = room.members.some((m) => (m.save as unknown as { rules?: number } | null)?.rules !== COOP_RULES);
  const othersReady = room.members.every((m, i) => i === room.host || m.ready) && !tooFew && !mismatch;
  const open = (level: number) => dungeonOpenFor(level, members);
  const lowest = members.reduce((a, b) => (b.save.level < a.save.level ? b : a), members[0]!);
  return <ScrollView contentContainerStyle={cs.page}>
    <Pressable onPress={() => link.leave()} hitSlop={8} accessibilityRole="button"><Text style={cs.back}>‹ {cw(lang, "leave")}</Text></Pressable>
    <Animated.View entering={FadeIn} style={st.codeBox}>
      <Text style={cs.small}>{cw(lang, "code").toUpperCase()}</Text>
      <Text style={st.code} selectable>{room.code}</Text>
      <Pressable onPress={() => void Share.share({ message: cw(lang, "shareText", { code: room.code }) }).catch(() => {})} style={st.share} accessibilityRole="button">
        <Text style={cs.ghostText}>{cw(lang, "shareCode")}</Text>
      </Pressable>
    </Animated.View>
    <Status lang={lang} link={link} />
    <Text style={cs.section}>{`${cw(lang, "party").toUpperCase()} ${room.members.length}/${MAX_PARTY}`}</Text>
    {members.map((m, i) => {
      const def = HEROES.find((h) => h.id === m.hero)!;
      return <Animated.View key={`${m.name}-${i}`} entering={FadeInDown.delay(i * 50)} style={[st.member, !m.online && { opacity: 0.5 }]}>
        <View style={[cs.ring, { borderColor: def.color, width: 44, height: 44 }]}><Image source={PORTRAITS[m.hero]} style={{ width: 44, height: 44 }} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[st.memberName, { color: def.color }]} numberOfLines={1}>{m.name}{i === room.seat ? " ★" : ""}</Text>
          <Text style={cs.small}>{def.name[lang]} · {cw(lang, "level", { n: m.save.level })}{i === room.host ? ` · ${cw(lang, "leader")}` : ""}</Text>
        </View>
        <Text style={[st.readyMark, { color: !m.online ? colors.muted : i === room.host || m.ready ? "#7fd67f" : "#d9a441" }]}>
          {!m.online ? cw(lang, "away") : i === room.host ? cw(lang, "leader") : m.ready ? cw(lang, "ready") : cw(lang, "notReady")}
        </Text>
      </Animated.View>;
    })}
    <Text style={cs.section}>{cw(lang, "yourHero").toUpperCase()}</Text>
    <HeroPicker lang={lang} save={save} hero={hero} onPick={onPickHero} />
    <Text style={cs.section}>{cw(lang, "dungeon").toUpperCase()}</Text>
    {host ? <View style={cs.modeRow}>
      <Pressable onPress={() => link.set(room.dungeon, false, heat)} style={[cs.modeBtn, !room.heroic && cs.modeOn]} accessibilityRole="button"><Text style={[cs.modeText, !room.heroic && { color: colors.ink }]}>{cw(lang, "normal")}</Text></Pressable>
      <Pressable onPress={() => everyoneHeroic && link.set(room.dungeon, true, heat)} disabled={!everyoneHeroic} style={[cs.modeBtn, room.heroic && cs.modeOn, !everyoneHeroic && { opacity: 0.4 }]} accessibilityRole="button">
        <Text style={[cs.modeText, room.heroic && { color: colors.ink }]}>{cw(lang, "heroic")}</Text>
      </Pressable>
    </View> : null}
    {host && !everyoneHeroic ? <Text style={cs.small}>{cw(lang, "heroicNeeds")}</Text> : null}
    {[...DUNGEONS, ...RAID_BOSSES].map(({ zone, stage }) => {
      const ok = open(stage.level), on = room.dungeon === stage.id;
      return <View key={stage.id}>{stage.kind === "raid" && zone.stages[0] === stage ? <>
        <Text style={cs.section}>{cw(lang, "raid").toUpperCase()} · {zone.name[lang]}</Text>
        {ZONE_BANNER[zone.id] ? <Image source={ZONE_BANNER[zone.id]!} style={st.raidBanner} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
        <Text style={cs.small}>{zone.blurb[lang]}</Text>
        <Text style={[cs.small, { color: "#c06bff", marginTop: 4 }]}>{cw(lang, "raidRule", { n: RAID_MIN })}</Text>
      </> : null}<Pressable onPress={() => host && ok && link.set(stage.id, room.heroic, heat)} disabled={!host || !ok} accessibilityRole="button"
        style={[cs.stage, { marginTop: 8 }, on && { borderColor: colors.gold, backgroundColor: "#2a1f08" }, !ok && { opacity: 0.4 }]}>
        <Image source={portraitOf(stage.boss ?? "")} style={cs.stageBoss} />
        <View style={{ flex: 1 }}>
          <Text style={cs.stageKind}>{stage.kind === "raid" ? `${cw(lang, "raidBoss", { n: zone.stages.indexOf(stage) + 1 }).toUpperCase()}` : zone.name[lang].toUpperCase()} · {cw(lang, "level", { n: room.heroic ? 62 : stage.level })}</Text>
          <Text style={cs.stageName}>{stage.name[lang]}</Text>
          {!ok ? <Text style={cs.small}>{cw(lang, "tooHigh", { n: stage.level, name: lowest.name })}</Text> : null}
        </View>
        {on ? <Text style={st.check}>✓</Text> : null}
      </Pressable></View>;
    })}
    <Text style={[cs.small, { marginTop: 10 }]}>{cw(lang, "scaled")}</Text>
    {heatOf(room.heat ?? {}) ? <Text style={st.heat}>🔥 {hw(lang, "heatTag", { n: heatOf(room.heat ?? {}) })}{host ? ` · ${cw(lang, "heatFromHall")}` : ""}</Text> : null}
    {mismatch ? <Text style={[cs.small, { marginTop: 10, color: "#e8735a" }]}>{lang === "fr" ? "Un joueur a une autre version du jeu : tout le monde doit mettre Trash Pull à jour sur le Play Store." : "Someone has a different version of the game: everyone needs the latest Trash Pull from the Play Store."}</Text> : null}
    {host ? <Pressable onPress={() => link.begin()} disabled={!othersReady} style={[cs.startBtn, !othersReady && { opacity: 0.45 }]} accessibilityRole="button">
      <Text style={cs.startText}>{tooFew ? cw(lang, "raidRule", { n: RAID_MIN }) : othersReady ? cw(lang, "start") : cw(lang, "waitReady")}</Text>
    </Pressable> : <>
      <Pressable onPress={() => link.ready(!me?.ready)} disabled={mismatch && !me?.ready} style={[me?.ready ? cs.ghostBtn : cs.startBtn, mismatch && !me?.ready && { opacity: 0.45 }]} accessibilityRole="button">
        <Text style={me?.ready ? cs.ghostText : cs.startText}>{me?.ready ? cw(lang, "notReadyBtn") : cw(lang, "imReady")}</Text>
      </Pressable>
      <Text style={[cs.small, { marginTop: 8, textAlign: "center" }]}>{cw(lang, "hostPicks")}</Text>
    </>}
  </ScrollView>;
}

const shadow = { textShadowColor: "#000", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } as const;
const st = StyleSheet.create({
  raidBanner: { width: "100%", aspectRatio: 16 / 9, borderRadius: 14, marginVertical: 8, borderWidth: 1, borderColor: "#5a2030" },
  input: { marginTop: 4, backgroundColor: "#170f20", borderWidth: 1, borderColor: "#3a2c4c", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#fff6e0", fontSize: 16 },
  joinRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  codeInput: { flex: 1, letterSpacing: 6, fontWeight: "900", fontSize: 20, textAlign: "center" },
  joinBtn: { paddingHorizontal: 18, marginTop: 4 },
  error: { color: "#e0624f", marginTop: 10, fontSize: 13 },
  heroChip: { alignItems: "center", borderWidth: 1.5, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: "#170f20", minWidth: 84 },
  chipImg: { width: 44, height: 44 },
  chipName: { fontWeight: "800", fontSize: 12 },
  codeBox: { alignItems: "center", backgroundColor: "#170f20", borderRadius: 16, borderWidth: 1.5, borderColor: colors.gold, padding: 14, marginTop: 4 },
  code: { color: "#ffd36a", fontSize: 44, fontWeight: "900", letterSpacing: 10, fontFamily: TITLE_FONT },
  share: { marginTop: 6, borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 },
  member: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#33284a", padding: 8, marginTop: 6 },
  memberName: { fontWeight: "800", fontSize: 15 },
  readyMark: { fontWeight: "800", fontSize: 12 },
  heat: { color: "#ff9a6a", fontWeight: "800", marginTop: 6 },
  check: { color: colors.gold, fontSize: 22, fontWeight: "900" }
});
