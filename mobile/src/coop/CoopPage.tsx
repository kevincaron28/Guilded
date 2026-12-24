// Trash Pull's co-op dungeons: pick a campaign hero, make a party (a five-letter code) or join one, the leader picks one of the
// eight dungeons, everyone says ready, and the run plays on every phone at once (coop/session.ts). Each hero's experience,
// gold and loot go to their own campaign save; a co-op clear does not unlock campaign zones.
import { readable } from "../play/readable";
import { countPlay } from "../game/playCounter";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Lang } from "../i18n";
import { colors } from "../ui";
import { useBack } from "../useBack";
import { HEROES, type HeroId, type RunState } from "../play/engine";
import { PORTRAITS } from "../play/art";
import { TITLE } from "../play/font";
import { loadGame } from "../play/skiaReady";
import type { GameScreen } from "../play/GameScreen";
import type { SessionInit } from "../play/session";
import { ensureCampaignContent } from "../campaign/content";
import { ensureCampaignVisuals } from "../campaign/visuals";
import { ZONE_BANNER, portraitOf } from "../campaign/art";
import { ResultOverlay, styles as cs, type Finished } from "../campaign/CampaignPage";
import { gainXp, heroSave, heroicOpen, judge, parseSave, reward, type CampaignSave, type HeroSave } from "../campaign/progress";
import { grantRun, hallBonus, heatOf, heatRewardPct, readAccount, seatAccountOf, writeAccount, type Account } from "../campaign/account";
import { dayKey as localDay } from "../campaign/bounties";
import { hw } from "../campaign/hallWords";
import { PAGE_BANNER, PageBanner } from "../campaign/PageBanner";
import { readCampaign, writeCampaign } from "../campaign/save";
import { DUNGEONS, MAX_PARTY, RAID_BOSSES, type Seat } from "./party";
import type { CoopLink, LobbyEntry, RoomView } from "./relay";
import { useLink } from "../online/shared";
import { NAME_KEY } from "../online/identity";
import { LEVEL_REACH, firstFightLevel, matchFights } from "../online/match";
import { InviteBtn, fightName, sortFriends } from "../online/FriendsPage";
import { mmss, ow } from "../online/words";
import { CoopSession } from "./session";
import { ALLY_PARTY, AllySession, allySeats } from "./allies";
import { fallbackFight, fallbackPhase } from "./quickFallback";
import type { QueueFight } from "./relay";
import { cw, type CoopWord } from "./words";
import { COOP_RULES, sameRules } from "./rules";
import { frameDef, shownFrame, shownTitle, titleName } from "../game/cosmetics";
import { Nameplate } from "../game/Nameplate";
import { afterRun, seasonPreview } from "../game/seasonRun";
import { finishTidebreak } from "../game/springEvents";
import { gameDay, gameNow, raidGate, raidVeteran, unlocked } from "../game/unlocks";
import { OpensOn } from "../game/OpensOn";
import { Glyph } from "../play/Glyph";

/** Every party fight: the eight dungeons, then the raid's bosses. */
const FIGHTS = [...DUNGEONS, ...RAID_BOSSES];
/** The raid needs at least this many heroes. */
export const RAID_MIN = 3;
/** A hero more than this many levels under a dungeon cannot be taken there (no carrying a level 5 through a level 60 dungeon). */
export { LEVEL_REACH };

/** A partner's hero as the relay brought it, read through the campaign's own save checks. */
export function seatSave(hero: HeroId, save: unknown): HeroSave {
  return heroSave(parseSave(JSON.stringify({ v: 1, gold: 0, bag: [], hero, heroes: { [hero]: save } })), hero);
}

/** The dungeons every member can enter: none more than LEVEL_REACH over the lowest hero. */
export const dungeonOpenFor = (level: number, members: { save: { level: number } }[]): boolean =>
  members.every((m) => m.save.level + LEVEL_REACH >= level);

export function CoopPage({ lang, onExit, joinCode }: { lang: Lang; onExit: () => void; joinCode?: string }) {
  const [save, setSave] = useState<CampaignSave | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const link = useLink();
  const [, bump] = useState(0);
  const [listed, setListed] = useState(true);
  const [Game, setGameScreen] = useState<{ screen: typeof GameScreen } | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [allies, setAllies] = useState<{ fight: string; seed: number; seats: Seat[]; key: number } | null>(null);
  // the fights the quick-match search asked for: the AI allies take the first one if no party comes (quickFallback.ts)
  const [searchFights, setSearchFights] = useState<QueueFight[]>([]);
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
  // leaving the co-op page leaves the party and the queue (the link itself stays: friends still see me online)
  useEffect(() => () => { if (link.room) link.leave(); if (link.queue) link.stopFinding(); }, [link]);
  // a friend's invite or a Join from the friends list: join once the hero is known
  const joined = useRef(false);

  const room = link.room;
  useBack(!!room || !!link.queue, () => { if (room) link.leave(); else link.stopFinding(); });

  // these two stay above the loading screen's return: React stops the page when a later render calls more hooks than the first
  // 1.1 anonymous play counts: one start per party run
  const startSeed = link.start?.seed;
  // the day the fight started: one that runs past midnight on an event's last day still counts
  const fightDay = useRef(gameDay());
  useEffect(() => { if (startSeed !== undefined) { fightDay.current = gameDay(); void countPlay("coop_start"); } }, [startSeed]);

  if (!save || !account) return <View style={cs.center}><ActivityIndicator color={colors.gold} /></View>;
  const heroes = HEROES.filter((h) => save.heroes[h.id]);
  const hero = save.heroes[save.hero] ? save.hero : heroes[0]?.id;

  const connect = (): CoopLink => link;
  const myName = () => { const n = name.trim() || link.me?.name || HEROES.find((h) => h.id === hero)!.name[lang]; void AsyncStorage.setItem(NAME_KEY, n).catch(() => {}); return n; };
  // my hero as the relay passes it to the party: the hero's save and my account's Hall and renown
  // 1.3: and the title and nameplate frame I show in the party list (looks only)
  const shown = () => { const title = shownTitle(account), frame = shownFrame(account); return { ...(title ? { title } : {}), ...(frame ? { frame: frame.id } : {}) }; };
  const sent = (id: HeroId) => ({ ...heroSave(save, id), account: { hall: account.hall, renown: account.renown, ...shown(), ...(unlocked("arsenal") ? { arsenal: true } : {}) }, rules: COOP_RULES }) as HeroSave;
  const create = () => { if (!hero) return; connect().create(myName(), hero, sent(hero), DUNGEONS[0]!.stage.id, account.heat, listed); };
  const join = (c = code) => { if (!hero || c.trim().length !== 5) return; connect().join(c, myName(), hero, sent(hero)); };
  if (joinCode && hero && !joined.current) { joined.current = true; setTimeout(() => join(joinCode), 0); }
  const find = (raid: boolean) => { if (!hero) return; const fights = matchFights(save.heroes[hero]!.level, raid, raidVeteran(account)); setSearchFights(fights); link.findParty(myName(), hero, sent(hero), COOP_RULES, fights); };
  const pickHero = (id: HeroId) => { save.hero = id; void writeCampaign(save); bump((n) => n + 1); if (room?.phase === "lobby") link!.hero(id, sent(id)); };

  const start = link?.start ?? null;
  const running = !!(link && room && start && !finished);
  const seats: Seat[] = start ? start.seats.map((s) => ({ name: s.name, hero: s.hero, save: seatSave(s.hero, s.save), account: seatAccountOf((s.save as unknown as Record<string, unknown>)["account"]) })) : [];

  const onFinish = (run: RunState, gaveUp: boolean) => {
    if (!link || !room || !start || !hero) return;
    void countPlay("coop_end");
    if (gaveUp) link.done();
    settle(run, gaveUp, { dungeon: start.dungeon, heroic: start.heroic, heat: start.heat ?? {} }, room.seat, seats);
  };
  // my share of a party fight, online or with AI allies: my own loot roll, experience, gold, renown and embers
  const settle = (run: RunState, gaveUp: boolean, start: { dungeon: string; heroic: boolean; heat: Record<string, number> }, me: number, party: Seat[]) => {
    if (!hero) return;
    const found = FIGHTS.find((d) => d.stage.id === start.dungeon);
    if (!found) return;
    const myHero = party[me]?.hero ?? hero;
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
    const gain = grantRun(account, run, found.stage, won, heat, localDay(gameNow()), true);
    const hb = hallBonus(account.hall);
    const extraXp = Math.round((r.xp * (hb.xp + heatRewardPct(heat))) / 100), extraGold = Math.round((r.gold * (hb.gold + heatRewardPct(heat))) / 100);
    if (extraXp) { r.levels += gainXp(h, extraXp); r.xp += extraXp; }
    if (extraGold) { save.gold += extraGold; r.gold += extraGold; }
    // 1.3: season points (a raid boss pays more) and codex finds
    const season = afterRun(account, run, found.stage.kind === "raid" ? "raid" : "coop", won, fightDay.current);
    // 1.4: Tidebreak (9 to 23 March): a first win against each Sunken Court boss pays embers, all four give a title
    const tide = finishTidebreak(account, start.dungeon, won, fightDay.current, seasonPreview());
    void writeCampaign(save); void writeAccount(account);
    setFinished({ stageId: start.dungeon, heroic: start.heroic, result, reward: { ...r, firstClear: false }, gaveUp, levelBefore, account: tide.embers ? { ...gain, embers: gain.embers + tide.embers } : gain, season });
  };
  const backToParty = () => { setFinished(null); link.again(); runKey.current++; };
  // 1.2: a party of AI allies on this phone (coop/allies.ts), no relay and no friends needed
  const allyName = (id: HeroId) => cw(lang, "allyName", { cls: HEROES.find((h) => h.id === id)!.name[lang] });
  const startAllies = (fight: string) => {
    if (!hero) return;
    const found = FIGHTS.find((d) => d.stage.id === fight);
    if (!found) return;
    const me: Seat = { name: myName(), hero, save: heroSave(save, hero), account: { hall: account.hall, renown: account.renown, ...(unlocked("arsenal") ? { arsenal: true } : {}) } };
    const size = found.stage.kind === "raid" ? ALLY_PARTY.raid : ALLY_PARTY.dungeon;
    setFinished(null);
    fightDay.current = gameDay();
    setAllies({ fight, seed: (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1, seats: allySeats(me, size, allyName), key: Date.now() });
  };
  const endAllies = () => { setFinished(null); setAllies(null); };
  // 1.2: a quick match with no full party after 20 seconds plays the same fight with AI allies (quickFallback.ts)
  const alliesFromSearch = () => { const fight = fallbackFight(searchFights); if (!fight || link.room) return; link.stopFinding(); startAllies(fight); };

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
        <Pressable onPress={() => { link.stopFinding(); onExit(); }} hitSlop={8} accessibilityRole="button"><Text style={[cs.back, { marginBottom: 0 }]}>{cw(lang, "back")}</Text></Pressable>
        <Text style={[cs.title, shadow]}>{cw(lang, "title")}</Text>
      </PageBanner>
      <Text style={cs.muted}>{cw(lang, "sub")}</Text>
      <Text style={cs.section}>{cw(lang, "yourHero").toUpperCase()}</Text>
      <HeroPicker lang={lang} save={save} hero={hero} onPick={(id) => { if (!link.queue) pickHero(id); }} />
      <Text style={cs.section}>{cw(lang, "alliesTitle").toUpperCase()}</Text>
      <Text style={cs.small}>{cw(lang, "alliesSub")}</Text>
      <AllyFights lang={lang} level={save.heroes[hero]!.level} veteran={raidVeteran(account)} disabled={!!link.queue} onGo={startAllies} />
      <Text style={cs.section}>{ow(lang, "quick").toUpperCase()}</Text>
      <QuickMatch lang={lang} link={link} level={save.heroes[hero]!.level} veteran={raidVeteran(account)} hero={hero} onFind={find} onAllies={searchFights.length ? alliesFromSearch : undefined} />
      <Status lang={lang} link={link} />
      {!link.queue ? <OpenParties lang={lang} link={link} level={save.heroes[hero]!.level} onJoin={(c) => join(c)} /> : null}
      <Text style={cs.section}>{cw(lang, "create").toUpperCase()}</Text>
      <Text style={cs.small}>{cw(lang, "yourName")}</Text>
      <TextInput value={name} onChangeText={(t) => setName(t.slice(0, 24))} placeholder={link.me?.name ?? HEROES.find((h) => h.id === hero)!.name[lang]} placeholderTextColor="#6d6380" style={st.input} maxLength={24} />
      <Pressable onPress={() => setListed(!listed)} style={st.toggle} accessibilityRole="switch" accessibilityState={{ checked: listed }}>
        <Text style={[st.box, listed && st.boxOn]}>{listed ? "✓" : ""}</Text>
        <Text style={cs.small}>{ow(lang, "listed")}</Text>
      </Pressable>
      <Pressable onPress={create} disabled={!!link.queue} style={[cs.startBtn, !!link.queue && { opacity: 0.45 }]} accessibilityRole="button"><Text style={cs.startText}>{cw(lang, "create")}</Text></Pressable>
      <Text style={cs.section}>{cw(lang, "joinTitle").toUpperCase()}</Text>
      <View style={st.joinRow}>
        <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5))} placeholder={cw(lang, "codeHint")} placeholderTextColor="#6d6380"
          autoCapitalize="characters" autoCorrect={false} style={[st.input, st.codeInput]} maxLength={5} onSubmitEditing={() => join()} />
        <Pressable onPress={() => join()} disabled={code.length !== 5} style={[cs.ghostBtn, st.joinBtn, code.length !== 5 && { opacity: 0.4 }]} accessibilityRole="button"><Text style={cs.ghostText}>{cw(lang, "join")}</Text></Pressable>
      </View>
    </ScrollView>;
  } else {
    body = <Lobby lang={lang} link={link} room={room} save={save} hero={hero} onPickHero={pickHero} heat={account.heat} veteran={raidVeteran(account)} />;
  }

  return <View style={{ flex: 1 }}>
    {body}
    <Modal visible={running || !!finished || !!allies} animationType="fade" onRequestClose={() => undefined} statusBarTranslucent supportedOrientations={["portrait"]}>
      {room && start && Game && seats.length ? <Game.screen key={`${start.seed}-${runKey.current}`} lang={lang} init={COOP_INIT} guild={null} submit={null} practiceBest={0}
        onExit={backToParty} onPracticeAgain={() => undefined} onScore={() => undefined} onFinish={onFinish}
        heroLevel={seats[room.seat]?.save.level} title={FIGHTS.find((d) => d.stage.id === start.dungeon)?.stage.name[lang]} playerName={seats[room.seat]?.name}
        makeSession={() => new CoopSession(link, seats, room.seat)} /> : null}
      {allies && !room && Game && !finished ? <Game.screen key={allies.key} lang={lang} init={COOP_INIT} guild={null} submit={null} practiceBest={0}
        onExit={endAllies} onPracticeAgain={() => undefined} onScore={() => undefined}
        onFinish={(run, gaveUp) => settle(run, gaveUp, { dungeon: allies.fight, heroic: false, heat: account.heat }, 0, allies.seats)}
        heroLevel={allies.seats[0]!.save.level} title={FIGHTS.find((d) => d.stage.id === allies.fight)?.stage.name[lang]} playerName={allies.seats[0]!.name}
        makeSession={() => new AllySession(allies.fight, allies.seats, allies.seed, false, account.heat)} /> : null}
      {finished && hero && allies && !room ? <ResultOverlay lang={lang} save={save} hero={hero} finished={finished} onRetry={() => startAllies(allies.fight)} onNext={endAllies}
        onDone={endAllies} doneOnly={cw(lang, "alliesDone")} /> : null}
      {finished && hero && !(allies && !room) ? <ResultOverlay lang={lang} save={save} hero={seats[room?.seat ?? 0]?.hero ?? hero} finished={finished} onRetry={backToParty} onNext={backToParty}
        onDone={backToParty} doneOnly={cw(lang, "toParty")} extra={room ? <AddParty lang={lang} link={link} room={room} /> : null} /> : null}
    </Modal>
  </View>;
}

/** The fights a party of AI allies can take my hero to: every boss of one open raid (the newest first; a row picks another), then
 * the highest dungeons open at my level. */
function AllyFights({ lang, level, veteran, disabled, onGo }: { lang: Lang; level: number; veteran: boolean; disabled: boolean; onGo: (fight: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const today = gameDay();
  const can = FIGHTS.filter((f) => dungeonOpenFor(f.stage.level, [{ save: { level } }]) && !(f.stage.kind === "raid" && raidGate(f.zone.id, veteran, today)));
  const raids = can.filter((f) => f.stage.kind === "raid"), zones = [...new Set(raids.map((f) => f.zone))].reverse();
  const zone = zones.find((z) => z.id === picked) ?? zones[0];
  const open = [...raids.filter((f) => f.zone === zone), ...can.filter((f) => f.stage.kind !== "raid").reverse().slice(0, zone ? 2 : 4)];
  if (!open.length) return <Text style={cs.muted}>{cw(lang, "alliesNone")}</Text>;
  return <View style={{ gap: 8, marginTop: 8 }}>
    {zones.length > 1 ? <View style={st.raidTabs}>{zones.map((z) => <Pressable key={z.id} onPress={() => setPicked(z.id)} style={[st.raidTab, z === zone && st.raidTabOn]} accessibilityRole="button" accessibilityState={{ selected: z === zone }}>
      <Text style={[st.raidTabText, z === zone && { color: colors.gold }]} numberOfLines={1}>{z.name[lang]}</Text>
    </Pressable>)}</View> : null}
    {open.map((f) => <View key={f.stage.id} style={st.allyRow}>
      <View style={{ flex: 1 }}>
        <Text style={st.allyName} numberOfLines={1}>{f.stage.name[lang]}</Text>
        <Text style={cs.small}>{cw(lang, "alliesRow", { level: f.stage.level, n: (f.stage.kind === "raid" ? ALLY_PARTY.raid : ALLY_PARTY.dungeon) - 1 })}</Text>
      </View>
      <Pressable onPress={() => onGo(f.stage.id)} disabled={disabled} style={[cs.ghostBtn, st.allyGo, disabled && { opacity: 0.45 }]} accessibilityRole="button">
        <Text style={cs.ghostText}>{cw(lang, "alliesGo")}</Text>
      </Pressable>
    </View>)}
  </View>;
}

/** GameScreen needs an init; co-op makes its own session, so this one is never used to build a run. */
const COOP_INIT: SessionInit = { mode: "coop", seed: 1, day: null, hero: "warrior" };

function Status({ lang, link }: { lang: Lang; link: CoopLink | null }) {
  if (!link) return null;
  if (link.error === "missed-check") return <Text style={st.error}>{lang === "fr" ? "Tu n'étais pas prêt à temps : ta place est partie. Relance une recherche." : "You weren't ready in time, so your seat went to someone else. Look again."}</Text>;
  if (link.error === "no-fight") return <Text style={st.error}>{lang === "fr" ? "Aucun combat à ton niveau." : "No fight at your hero's level."}</Text>;
  if (link.error === "in-room") return null;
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
      <Text style={[st.chipName, { color: readable(d.color) }]}>{d.name[lang]}</Text>
      <Text style={cs.small}>{cw(lang, "level", { n: save.heroes[d.id]!.level })}</Text>
    </Pressable>)}
  </ScrollView>;
}

function Lobby({ lang, link, room, save, hero, onPickHero, heat, veteran }: { veteran: boolean; lang: Lang; link: CoopLink; room: RoomView; save: CampaignSave; hero: HeroId; onPickHero: (id: HeroId) => void; heat: Record<string, number> }) {
  const host = room.seat === room.host;
  const me = room.members[room.seat];
  const members = useMemo(() => room.members.map((m) => ({ ...m, save: seatSave(m.hero, m.save) })), [room.members]);
  const everyoneHeroic = members.every((m) => heroicOpen(m.save));
  const raidPicked = RAID_BOSSES.some((b) => b.stage.id === room.dungeon);
  const tooFew = raidPicked && room.members.length < RAID_MIN;
  // every phone steps the same rules: a member on another version of the game would fall out of step, so nobody can start
  const mismatch = room.members.some((m) => !sameRules(m.save));
  const checking = (room.check ?? 0) > 0;
  const othersReady = room.members.every((m, i) => i === room.host || m.ready) && !tooFew && !mismatch && !checking;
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
    {checking ? <ReadyCheck lang={lang} link={link} room={room} ready={!!me?.ready} disabled={mismatch} /> : null}
    {host && !checking && room.public !== undefined ? <Pressable onPress={() => link.setPublic(!room.public)} style={st.toggle} accessibilityRole="switch" accessibilityState={{ checked: !!room.public }}>
      <Text style={[st.box, room.public && st.boxOn]}>{room.public ? "✓" : ""}</Text>
      <Text style={cs.small}>{room.public ? ow(lang, "listed") : ow(lang, "unlisted")}</Text>
    </Pressable> : null}
    <Text style={cs.section}>{`${cw(lang, "party").toUpperCase()} ${room.members.length}/${MAX_PARTY}`}</Text>
    {members.map((m, i) => {
      const def = HEROES.find((h) => h.id === m.hero)!;
      // 1.3: each member's nameplate frame and title, as their phone sent them (none from an older phone)
      const looks = seatAccountOf((room.members[i]?.save as unknown as Record<string, unknown> | null)?.["account"]);
      const title = titleName(lang, looks.title);
      return <Animated.View key={`${m.name}-${i}`} entering={FadeInDown.delay(i * 50)} style={!m.online && { opacity: 0.5 }}><Nameplate frame={frameDef(looks.frame)} radius={12} style={[st.member, frameDef(looks.frame) && { borderWidth: 0 }]}>
        <View style={[cs.ring, { borderColor: def.color, width: 44, height: 44 }]}><Image source={PORTRAITS[m.hero]} style={{ width: 44, height: 44 }} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[st.memberName, { color: readable(def.color) }]} numberOfLines={1}>{m.name}{i === room.seat ? <> <Glyph k="star" size={13} /></> : null}</Text>
          {title ? <Text style={st.memberTitle} numberOfLines={1}>{title}</Text> : null}
          <Text style={cs.small}>{def.name[lang]} · {cw(lang, "level", { n: m.save.level })}{i === room.host ? ` · ${cw(lang, "leader")}` : ""}</Text>
          {sameRules(room.members[i]?.save) ? null : <Text style={[cs.small, { color: "#e8735a" }]} numberOfLines={1}>{cw(lang, "otherVersion")}</Text>}
        </View>
        <Text style={[st.readyMark, { color: !m.online ? colors.muted : (i === room.host && !checking) || m.ready ? "#7fd67f" : "#d9a441" }]}>
          {!m.online ? cw(lang, "away") : i === room.host && !checking ? cw(lang, "leader") : m.ready ? cw(lang, "ready") : cw(lang, "notReady")}
        </Text>
      </Nameplate></Animated.View>;
    })}
    {room.members.length < MAX_PARTY && !checking ? <InviteFriends lang={lang} link={link} room={room} /> : null}
    {checking ? null : <>
      <Text style={cs.section}>{cw(lang, "yourHero").toUpperCase()}</Text>
      <HeroPicker lang={lang} save={save} hero={hero} onPick={onPickHero} />
    </>}
    <Text style={cs.section}>{cw(lang, "dungeon").toUpperCase()}</Text>
    {host ? <View style={cs.modeRow}>
      <Pressable onPress={() => link.set(room.dungeon, false, heat)} style={[cs.modeBtn, !room.heroic && cs.modeOn]} accessibilityRole="button"><Text style={[cs.modeText, !room.heroic && { color: colors.ink }]}>{cw(lang, "normal")}</Text></Pressable>
      <Pressable onPress={() => everyoneHeroic && link.set(room.dungeon, true, heat)} disabled={!everyoneHeroic} style={[cs.modeBtn, room.heroic && cs.modeOn, !everyoneHeroic && { opacity: 0.4 }]} accessibilityRole="button">
        <Text style={[cs.modeText, room.heroic && { color: colors.ink }]}>{cw(lang, "heroic")}</Text>
      </Pressable>
    </View> : null}
    {host && !everyoneHeroic ? <Text style={cs.small}>{cw(lang, "heroicNeeds")}</Text> : null}
    {[...DUNGEONS, ...RAID_BOSSES].map(({ zone, stage }) => {
      // a raid whose day has not come (game/unlocks.ts) shows its date once; a member of a party whose leader has it open fights it
      const gate = stage.kind === "raid" ? raidGate(zone.id, veteran) : null;
      if (gate && room.dungeon !== stage.id) return zone.stages[0] === stage ? <OpensOn key={stage.id} lang={lang} def={gate} /> : null;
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
    {heatOf(room.heat ?? {}) ? <Text style={st.heat}><Glyph k="streak" size={15} /> {hw(lang, "heatTag", { n: heatOf(room.heat ?? {}) })}{host ? ` · ${cw(lang, "heatFromHall")}` : ""}</Text> : null}
    {mismatch ? <Text style={[cs.small, { marginTop: 10, color: "#e8735a" }]}>{lang === "fr" ? "Un joueur a une autre version du jeu : tout le monde doit mettre Trash Pull à jour sur le Play Store." : "Someone has a different version of the game: everyone needs the latest Trash Pull from the Play Store."}</Text> : null}
    {checking ? null : host ? <Pressable onPress={() => link.begin()} disabled={!othersReady} style={[cs.startBtn, !othersReady && { opacity: 0.45 }]} accessibilityRole="button">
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
/** Quick match: two buttons (dungeon, raid), or the search with its wait and what role is needed. */
function QuickMatch({ lang, link, level, veteran, hero, onFind, onAllies }: { lang: Lang; link: CoopLink; level: number; veteran: boolean; hero: HeroId; onFind: (raid: boolean) => void;
  /** Start the searched fight with AI allies instead (none: no fallback). */
  onAllies?: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { if (!link.queue) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [link.queue]);
  const q = link.queue;
  const role = HEROES.find((h) => h.id === hero)!.role;
  // the AI allies fallback: the search it was stopped for, and the search it already started for (each search is its `since`)
  const [stoppedFor, setStoppedFor] = useState<number | null>(null);
  const started = useRef<number | null>(null);
  const phase = q && onAllies ? fallbackPhase((Date.now() - q.since) / 1000, stoppedFor === q.since) : null;
  const go = phase?.kind === "go";
  const since = q?.since;
  useEffect(() => {
    if (!go || since === undefined || started.current === since || !onAllies) return;
    started.current = since;
    onAllies();
  }, [go, since, onAllies]);
  if (q) {
    const est = q.est[role];
    return <View style={st.queue}>
      <ActivityIndicator color={colors.gold} />
      <Text style={st.queueTitle}>{ow(lang, "searching", { time: mmss((Date.now() - q.since) / 1000) })}</Text>
      <Text style={cs.small}>{ow(lang, "inQueue", { n: q.players })}</Text>
      <Text style={cs.small}>{est !== null ? ow(lang, "estimate", { role: ow(lang, role), time: mmss(est) }) : ow(lang, "estimateNone")}</Text>
      {q.short && q.short !== role ? <Text style={[cs.small, { color: "#ffd36a" }]}>{ow(lang, `need_${q.short}`)}</Text> : null}
      <Text style={cs.small}>{ow(lang, "relax")}</Text>
      {phase?.kind === "wait" ? <Text style={[cs.small, { marginTop: 6 }]}>{cw(lang, "quickAlliesWait", { n: phase.left })}</Text> : null}
      {phase && phase.kind !== "wait" ? <View style={st.fallback}>
        <Text style={st.fallbackText}>{phase.kind === "count" ? cw(lang, "quickAlliesIn", { n: phase.left }) : cw(lang, "quickAlliesOffer")}</Text>
        <Pressable onPress={onAllies} style={[cs.startBtn, { alignSelf: "stretch" }]} accessibilityRole="button"><Text style={cs.startText}>{cw(lang, "quickAlliesNow")}</Text></Pressable>
        {phase.kind === "count" ? <Pressable onPress={() => setStoppedFor(q.since)} style={[cs.ghostBtn, { marginTop: 8, alignSelf: "stretch" }]} accessibilityRole="button"><Text style={cs.ghostText}>{cw(lang, "quickAlliesKeep")}</Text></Pressable> : null}
      </View> : null}
      <Pressable onPress={() => link.stopFinding()} style={[cs.ghostBtn, { marginTop: 10, alignSelf: "stretch" }]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "stop")}</Text></Pressable>
    </View>;
  }
  const dungeons = matchFights(level, false), raids = matchFights(level, true, veteran);
  return <View>
    <Text style={cs.small}>{ow(lang, "quickSub")}</Text>
    {dungeons.length ? <Pressable onPress={() => onFind(false)} style={cs.startBtn} accessibilityRole="button"><Text style={cs.startText}>{ow(lang, "findDungeon")}</Text></Pressable>
      : <Text style={[cs.small, { marginTop: 8 }]}>{ow(lang, "reachLevel", { n: firstFightLevel(false) })}</Text>}
    {raids.length ? <Pressable onPress={() => onFind(true)} style={[cs.ghostBtn, { marginTop: 8 }]} accessibilityRole="button"><Text style={cs.ghostText}>{ow(lang, "findRaid")}</Text></Pressable> : null}
  </View>;
}

/** The lobby browser: public parties of this game version with a free seat, friends' first; joinable ones are bright. */
function OpenParties({ lang, link, level, onJoin }: { lang: Lang; link: CoopLink; level: number; onJoin: (code: string) => void }) {
  useEffect(() => {
    if (link.state === "open") link.listLobbies(COOP_RULES);
    const t = setInterval(() => link.listLobbies(COOP_RULES), 10_000);
    return () => clearInterval(t);
  }, [link, link.state]);
  const list: LobbyEntry[] = link.lobbies ?? [];
  return <View>
    <View style={st.headRow}>
      <Text style={cs.section}>{ow(lang, "open").toUpperCase()}</Text>
      <Pressable onPress={() => link.listLobbies(COOP_RULES)} hitSlop={8} accessibilityRole="button"><Text style={[cs.small, { color: colors.gold, marginBottom: 6 }]}>{ow(lang, "refresh")}</Text></Pressable>
    </View>
    {!list.length ? <Text style={cs.small}>{ow(lang, "openNone")}</Text> : list.map((l) => {
      const stage = FIGHTS.find((d) => d.stage.id === l.fight)?.stage;
      const ok = !!stage && level + LEVEL_REACH >= stage.level && Math.max(l.hi, level) - Math.min(l.lo, level) <= LEVEL_REACH;
      return <Pressable key={l.room} onPress={() => ok && onJoin(l.room)} disabled={!ok} style={[st.lobby, !ok && { opacity: 0.45 }]} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={st.lobbyName} numberOfLines={1}>{fightName(lang, l.fight)}{l.heroic ? <> <Glyph k="star" size={13} /></> : null}{l.friend ? <Text style={st.friendTag}>  {ow(lang, "friendTag")}</Text> : null}</Text>
          <Text style={cs.small} numberOfLines={1}>{l.host} · {ow(lang, "levels", { lo: l.lo, hi: l.hi })} · <Glyph k="tank" size={13} />{l.roles.tank} <Glyph k="healer" size={13} />{l.roles.healer} <Glyph k="damage" size={13} />{l.roles.damage}</Text>
        </View>
        <Text style={st.seats}>{l.seats}/{MAX_PARTY}</Text>
      </Pressable>;
    })}
  </View>;
}

/** A matched party's ready check: a countdown and one Ready button for everyone, the leader too. */
function ReadyCheck({ lang, link, room, ready, disabled }: { lang: Lang; link: CoopLink; room: RoomView; ready: boolean; disabled: boolean }) {
  const until = useMemo(() => Date.now() + (room.check ?? 0), [room]);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return <Animated.View entering={FadeIn} style={st.checkBox}>
    <Text style={st.checkTitle}>{ow(lang, "check", { n: left })}</Text>
    <Text style={cs.small}>{ow(lang, "checkSub")}</Text>
    <Pressable onPress={() => link.ready(!ready)} disabled={disabled && !ready} style={[ready ? cs.ghostBtn : cs.startBtn, { alignSelf: "stretch", marginTop: 10 }]} accessibilityRole="button">
      <Text style={ready ? cs.ghostText : cs.startText}>{ready ? cw(lang, "ready") + " ✓" : cw(lang, "imReady")}</Text>
    </Pressable>
  </Animated.View>;
}

/** Online friends (not in a fight) with an Invite button, in the lobby. */
function InviteFriends({ lang, link, room }: { lang: Lang; link: CoopLink; room: RoomView }) {
  // friends free to come: online, or in another party (not this one)
  const here = new Set(room.members.map((m) => m.name));
  const friends = sortFriends(link.friends.filter((f) => f.state === "friend" && (f.st === "on" || (f.st === "lobby" && !!f.room && f.room !== room.code)) && !here.has(f.name)));
  if (!friends.length) return null;
  return <View>
    <Text style={cs.section}>{ow(lang, "inviteFriends").toUpperCase()}</Text>
    {friends.slice(0, 8).map((f) => <View key={f.id} style={st.lobby}>
      <Text style={[st.lobbyName, { flex: 1 }]} numberOfLines={1}>{f.name}<Text style={cs.small}> #{f.tag}</Text></Text>
      <InviteBtn lang={lang} link={link} id={f.id} />
    </View>)}
  </View>;
}

const st = StyleSheet.create({
  fallback: { alignSelf: "stretch", marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.gold, backgroundColor: "rgba(255,211,106,0.08)" },
  fallbackText: { color: "#ffd36a", fontWeight: "800", textAlign: "center" },
  allyRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.35)", borderWidth: 1, borderColor: colors.line },
  allyName: { color: "#fff6e0", fontWeight: "800" },
  allyGo: { paddingHorizontal: 18 },
  raidTabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  raidTab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: "rgba(0,0,0,0.35)" },
  raidTabOn: { borderColor: colors.gold },
  raidTabText: { color: colors.text, fontWeight: "800", fontSize: 12 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.gold, color: colors.ink, textAlign: "center", fontWeight: "900", lineHeight: 20 },
  boxOn: { backgroundColor: colors.gold },
  queue: { alignItems: "center", gap: 4, backgroundColor: "#170f20", borderRadius: 14, borderWidth: 1, borderColor: "#6b5326", padding: 14 },
  queueTitle: { color: "#fff6e0", fontWeight: "800", fontSize: 17, marginTop: 6, fontVariant: ["tabular-nums"] },
  headRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  lobby: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#33284a", padding: 10, marginTop: 6 },
  lobbyName: { color: "#fff6e0", fontWeight: "800", fontSize: 15 },
  friendTag: { color: "#5fd45f", fontSize: 12, fontWeight: "800" },
  seats: { color: colors.gold, fontWeight: "900", fontSize: 16 },
  checkBox: { alignItems: "center", backgroundColor: "#1f2a12", borderRadius: 14, borderWidth: 1.5, borderColor: "#7fd67f", padding: 14, marginTop: 10 },
  checkTitle: { color: "#c8f5b0", fontWeight: "900", fontSize: 18, fontVariant: ["tabular-nums"] },
  raidBanner: { width: "100%", aspectRatio: 16 / 9, borderRadius: 14, marginVertical: 8, borderWidth: 1, borderColor: "#5a2030" },
  input: { minWidth: 0, marginTop: 4, backgroundColor: "#170f20", borderWidth: 1, borderColor: "#3a2c4c", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#fff6e0", fontSize: 16 },
  joinRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  codeInput: { flex: 1, letterSpacing: 6, fontWeight: "900", fontSize: 20, textAlign: "center" },
  joinBtn: { paddingHorizontal: 18, marginTop: 4 },
  error: { color: "#e0624f", marginTop: 10, fontSize: 13 },
  heroChip: { alignItems: "center", borderWidth: 1.5, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: "#170f20", minWidth: 84 },
  chipImg: { width: 44, height: 44 },
  chipName: { fontWeight: "800", fontSize: 12 },
  codeBox: { alignItems: "center", backgroundColor: "#170f20", borderRadius: 16, borderWidth: 1.5, borderColor: colors.gold, padding: 14, marginTop: 4 },
  code: { color: "#ffd36a", fontSize: 44, fontWeight: "900", letterSpacing: 10, ...TITLE },
  share: { marginTop: 6, borderWidth: 1, borderColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 },
  member: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#160f1f", borderRadius: 12, borderWidth: 1, borderColor: "#33284a", padding: 8, marginTop: 6 },
  memberName: { fontWeight: "800", fontSize: 15 },
  memberTitle: { color: "#f3e6c4", fontSize: 11, fontWeight: "700" },
  readyMark: { fontWeight: "800", fontSize: 12 },
  heat: { color: "#ff9a6a", fontWeight: "800", marginTop: 6 },
  check: { color: colors.gold, fontSize: 22, fontWeight: "900" }
});

/** After a co-op run: one tap sends a friend request to each partner (friends research, 9 Dec 2026: "played with", no code).
 * Partners are matched by name to the hub's "played with" list, which the hub refreshes when a run starts; friends and
 * blocked players are not offered, and a request already sent says so. */
function AddParty({ lang, link, room }: { lang: Lang; link: CoopLink; room: RoomView }) {
  const others = room.members.filter((_, i) => i !== room.seat).map((m) => m.name);
  const rows = others.map((name) => link.friends.find((f) => f.name === name && f.state !== "blocked")).filter((f): f is NonNullable<typeof f> => !!f && f.state !== "in");
  if (!rows.some((f) => f.state === "played" || f.state === "out")) return null;
  return <View style={[cs.rewardBox, { gap: 8 }]}>
    <Text style={cs.rewardLabel}>{cw(lang, "addParty").toUpperCase()}</Text>
    {rows.map((f) => <View key={f.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <Text style={{ color: colors.text, fontSize: 15, flex: 1 }} numberOfLines={1}>{f.name}<Text style={{ color: colors.muted }}>#{f.tag}</Text></Text>
      {f.state === "played" ? <Pressable onPress={() => link.ask(f.id)} style={cs.ghostBtn} accessibilityRole="button" accessibilityLabel={`${ow(lang, "add")} ${f.name}`}>
        <Text style={cs.ghostText}>{ow(lang, "add")}</Text>
      </Pressable> : <Text style={{ color: colors.muted, fontSize: 13 }}>{cw(lang, f.state === "out" ? "requestSent" : "alreadyFriend")}</Text>}
    </View>)}
  </View>;
}
