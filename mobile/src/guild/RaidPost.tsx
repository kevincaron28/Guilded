import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { GuildedClient, SignupClosedError } from "../api";
import { errorText } from "../errors";
import { clockOption, t, type Lang } from "../i18n";
import { parseOfficerRoster, type OfficerRoster } from "../officerRaid";
import type { RaidSignupRow } from "../raidCounts";
import { openSpots, postFromNext, postFromRoster, postFromRows, roleRoom, startsIn, type PostColumn, type PostPlayer, type RaidPostModel } from "../raidPost";
import { RaidRoomContext, type RaidRoom } from "./raidRoom";
import { signable, type RaidRoleName } from "../signups";
import type { Session } from "../storage";
import { classColor } from "../publicApi";
import { ClassIcon, colors } from "../ui";
import { common } from "../ui/common";

// The raid as the Discord sign-up post shows it (12 Dec 2026, Kevin: "make it look more like the discord message with emojis and all,
// very polished, with stats for the people joining"): ⚜️ title, Start / Signed up / Sign-ups tiles, 💰 loot and 👑 leader, a team bar,
// 🛡️ 💚 ⚔️ columns with class crests and the post's marks (🎮 in game, ❔ guessed role, ⏰ late, 👑 lead), then Maybe, Waiting list and
// Can't come. The names come from the full list (every member, since 11 Dec 2026) once loaded, else from the feed's rows. Officers and
// raid leaders also get "Haven't answered" and "Send a reminder" (moved here from the old Who's coming toggle).

const ROLE_ICON: Record<RaidRoleName, string> = { TANK: "🛡️", HEALER: "💚", DPS: "⚔️" };
const ROLE_LABEL: Record<RaidRoleName, "postTanks" | "postHealers" | "postDps"> = { TANK: "postTanks", HEALER: "postHealers", DPS: "postDps" };
export const ROLE_COLOR: Record<RaidRoleName, string> = { TANK: "#6f9fd8", HEALER: "#7fc28a", DPS: "#e0705c" };

export interface RaidPostProps {
  lang: Lang; raidId: string; title: string; at: string; end?: string | undefined; core: string | null;
  /** The feed's rows for this raid (nearest raids only). */
  rows?: readonly RaidSignupRow[] | null | undefined;
  /** The feed's nextRaid block, when the raid has no rows. */
  next?: { players: readonly { name: string; role: string }[]; maybe: readonly string[] } | undefined;
  /** Loads the full list (every member) and, for officers, who has not answered. Null: the feed's rows only (preview, personal sign-in). */
  session?: Session | null | undefined;
  /** Open guild raids: the loot label and the leader (null: wanted). Undefined for a core raid. */
  openRaid?: { loot: string | null; leader: string | null } | undefined;
  closesAt?: string | null | undefined;
  /** Drawn open (the next raid, a raid from a push); the others show their tiles and team bar and open on a tap. */
  startOpen?: boolean;
  kicker?: string | undefined;
  highlight?: boolean;
  /** Changes after my own answer, so the list reloads with me in it. */
  reloadKey?: string | undefined;
  /** "Add to calendar", "Discord" links beside the time. */
  links?: ReactNode;
  /** My answer buttons, the share button and the reminder offer. */
  children?: ReactNode;
  /** The next raid at the top of Guild > Raids (page review 1, 22 Dec 2026): the answer sits right under the tiles and team bar,
   * above the folded roster, so raid night is one tap. */
  answerFirst?: boolean;
  /** Small links under the answer (Raid prep, I'm away, My record on the next raid). */
  footer?: ReactNode;
  /** The role my answer starts on before I pick one (page review 2: from my main, else my usual answer). */
  suggestedRole?: RaidRoom["suggested"];
}

export function RaidPost(props: RaidPostProps) {
  const { lang, raidId, title, at, end, core, rows, next, session, openRaid, closesAt, startOpen = false, kicker, highlight, reloadKey, links, children, answerFirst = false, footer, suggestedRole = null } = props;
  const [open, setOpen] = useState(startOpen);
  const [roster, setRoster] = useState<OfficerRoster | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sending = useRef(false);
  // Under 400 px (most Android phones are 360 to 412) the three role columns become three full-width rows, so names are not cut.
  const narrow = useWindowDimensions().width < 400;
  const canLoad = Boolean(session && !session.personal && signable(raidId));
  const client = () => new GuildedClient(session!.apiOrigin, session!.companionCredential);
  const load = async () => {
    if (!canLoad) return;
    setLoading(true); setProblem(null);
    try {
      const parsed = parseOfficerRoster(await client().raidRoster(session!.guildDiscordId, raidId));
      if (!parsed) throw new Error("bad answer");
      setRoster(parsed);
    } catch (error) { setProblem(errorText(error, lang, t(lang, "officerFailed"))); }
    finally { setLoading(false); }
  };
  // A card with its answer first loads the full list folded too: the seats left per role come with it (page review 2).
  useEffect(() => { if (open || answerFirst) void load(); }, [open, answerFirst, raidId, reloadKey, session?.companionCredential]);
  const remind = async () => {
    if (sending.current || !session) return;
    sending.current = true; setLoading(true); setProblem(null); setNotice(null);
    try {
      const done = await client().raidReminder(session.guildDiscordId, raidId);
      setNotice(t(lang, "officerRemindSent", { sent: done.sent, already: done.alreadyReminded, without: done.withoutPhone }));
      await load();
    } catch (error) { setProblem(error instanceof SignupClosedError ? t(lang, "signupClosed") : errorText(error, lang, t(lang, "officerFailed"))); }
    finally { sending.current = false; setLoading(false); }
  };

  const leader = roster?.leader !== undefined ? roster.leader : openRaid?.leader ?? null;
  const model: RaidPostModel = roster ? postFromRoster(roster, rows, leader)
    : rows?.length ? postFromRows(rows, leader) : next ? postFromNext(next.players, next.maybe, leader) : postFromRows(null, leader);
  const closes = closesAt ?? roster?.raid.closesAt ?? null;
  const shut = Boolean(closes && Date.parse(closes) <= Date.now());
  const spots = openSpots(model);
  const hasNames = model.total + model.maybe.length + model.waitlist.length + model.cantCome.length > 0;
  const roomValue: RaidRoom = { room: (role) => roleRoom(model, role), suggested: suggestedRole };

  return <View style={[styles.post, highlight && { borderColor: colors.gold }]}>
    <View style={styles.bar} />
    <View style={styles.inner}>
      {kicker || core ? <View style={styles.kickerRow}>
        {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
        {core ? <Text style={common.pill}>{core}</Text> : null}
      </View> : null}
      <Text style={styles.title} accessibilityRole="header">⚜️ {title}</Text>
      <View style={styles.tiles}>
        <Tile icon="🕗" label={t(lang, "postStart")} value={postDay(at, lang)} sub={`${postTime(at, lang)}${end ? ` – ${postTime(end, lang)}` : ""} · ${startsIn(at, lang)}`} />
        <Tile icon="👥" label={t(lang, "postSigned")} value={model.seats ? `${model.total}/${model.seats}` : String(model.total)}
          sub={model.maybe.length ? `+${model.maybe.length} ${t(lang, "postMaybe").toLowerCase()}` : undefined} />
        <Tile icon={shut ? "🔒" : "📋"} label={t(lang, "postStatus")} value={t(lang, shut ? "postClosed" : "postOpen")}
          sub={!shut && closes ? t(lang, "postCloses", { when: startsIn(closes, lang) }) : undefined} />
      </View>
      {links ? <View style={styles.links}>{links}</View> : null}
      {openRaid ? <View style={styles.infoRow}>
        {openRaid.loot ? <Text style={styles.info}>💰 <Text style={styles.infoLabel}>{t(lang, "postLoot")}</Text>  {openRaid.loot}</Text> : null}
        <Text style={styles.info}>👑 <Text style={styles.infoLabel}>{t(lang, "postLeader")}</Text>  {leader ?? t(lang, "postLeaderWanted")}</Text>
      </View> : null}
      <TeamBar model={model} lang={lang} />
      {answerFirst && children ? <View style={styles.answer}><RaidRoomContext.Provider value={roomValue}>{children}</RaidRoomContext.Provider></View> : null}
      {/* Officers see who hasn't answered and can remind them without opening the sign-ups (page review 2). */}
      {!open && roster?.officer && roster.unanswered.length > 0 ? <View style={styles.officerLine}>
        <Text style={[common.muted, { flex: 1 }]}>📣 {t(lang, "officerUnansweredCount", { count: roster.unanswered.length })}</Text>
        {roster.reachable > 0 ? <Pressable onPress={() => void remind()} disabled={loading} accessibilityRole="button" accessibilityState={{ disabled: loading }}
          accessibilityLabel={t(lang, "officerRemind", { count: roster.reachable })} hitSlop={6} style={common.textButton}>
          <Text style={common.textButtonLabel}>🔔 {t(lang, "officerRemindShort")}</Text>
        </Pressable> : null}
      </View> : null}
      {!open && notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {!open && problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
      {open ? <>
        {loading && !roster && canLoad ? <Text style={common.muted}>{t(lang, "postLoading")}</Text> : null}
        <View style={narrow ? styles.rows : styles.columns}>
          {model.columns.map((column) => <Column key={column.role} column={column} lang={lang} wide={narrow} />)}
        </View>
        {spots.length ? <Text style={styles.spots}>{t(lang, "postSpots")}: {spots.map((spot) => `${ROLE_ICON[spot.role]} ${spot.open}`).join("   ")}</Text> : null}
        <NameList icon="❓" label={t(lang, "postMaybe")} players={model.maybe} showRole lang={lang} />
        <NameList icon="⏳" label={t(lang, "postWaitlist")} players={model.waitlist} showRole lang={lang} />
        <NameList icon="❌" label={t(lang, "postCantCome")} players={model.cantCome} lang={lang} />
        {!hasNames && !canLoad && !rows?.length && !next ? <Text style={common.muted}>{t(lang, "postNoNames")}</Text> : null}
        {roster?.officer ? <View style={styles.officer}>
          <Text style={styles.sectionLabel}>📣 {t(lang, "officerUnanswered")} ({roster.unanswered.length})</Text>
          <Text style={common.muted}>{t(lang, roster.expected === "core" ? "officerFromCore" : roster.expected === "cores" ? "officerFromCores" : "officerFromRecent")}</Text>
          {roster.unanswered.length ? <View style={styles.chips}>{roster.unanswered.map((row) => <Text key={row.name} style={styles.chip}>
            {row.name}{row.reminded ? ` · ${t(lang, "officerReminded")}` : !row.phone ? ` · ${t(lang, "officerNoPhone")}` : ""}
          </Text>)}</View> : <Text style={common.muted}>{t(lang, "officerNobody")}</Text>}
          {roster.reachable > 0 ? <>
            <Pressable onPress={() => void remind()} disabled={loading} accessibilityRole="button" accessibilityState={{ disabled: loading }} style={common.secondary}>
              <Text style={common.secondaryText}>🔔 {t(lang, "officerRemind", { count: roster.reachable })}</Text>
            </Pressable>
            <Text style={common.muted}>{t(lang, "officerRemindNote")}</Text>
          </> : null}
        </View> : null}
        {notice ? <Text style={common.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
        {problem ? <Text style={common.error} accessibilityRole="alert">{problem}</Text> : null}
        <Legend model={model} lang={lang} />
      </> : null}
      <Pressable onPress={() => { setOpen(!open); setNotice(null); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.toggle} hitSlop={6}>
        {loading && open ? <ActivityIndicator color={colors.gold} size="small" /> : null}
        <Text style={common.textButtonLabel}>{t(lang, open ? "postHide" : "postShow")} {open ? "▴" : "▾"}</Text>
      </Pressable>
      {!answerFirst && children ? <View style={styles.answer}><RaidRoomContext.Provider value={roomValue}>{children}</RaidRoomContext.Provider></View> : null}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  </View>;
}

const postDay = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
const postTime = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit", ...clockOption() }).format(new Date(iso));

function Tile({ icon, label, value, sub }: { icon: string; label: string; value: string; sub?: string | undefined }) {
  return <View style={styles.tile} accessible accessibilityLabel={[label, value, sub].filter(Boolean).join(", ")}>
    <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{icon} {label.toUpperCase()}</Text>
    <Text style={styles.tileValue} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{value}</Text>
    {sub ? <Text style={styles.tileSub} numberOfLines={2}>{sub}</Text> : null}
  </View>;
}

/** The team at a glance: one bar split by role (against the seats when every role has a cap), with the counts under it. */
function TeamBar({ model, lang }: { model: RaidPostModel; lang: Lang }) {
  const total = Math.max(model.seats ?? 0, model.total, 1);
  return <View style={styles.team} accessible accessibilityLabel={model.columns.map((column) => `${t(lang, ROLE_LABEL[column.role])} ${column.cap ? `${column.players.length}/${column.cap}` : column.players.length}`).join(", ")}>
    <View style={styles.teamTrack}>
      {model.columns.map((column) => column.players.length ? <View key={column.role} style={{ flex: column.players.length / total, backgroundColor: ROLE_COLOR[column.role] }} /> : null)}
      {total > model.total ? <View style={{ flex: (total - model.total) / total }} /> : null}
    </View>
    <View style={styles.teamCounts}>
      {model.columns.map((column) => <Text key={column.role} style={styles.teamCount}>
        <Text style={{ color: ROLE_COLOR[column.role] }}>●</Text> {ROLE_ICON[column.role]} {column.cap ? `${column.players.length}/${column.cap}` : column.players.length}
      </Text>)}
    </View>
  </View>;
}

function Column({ column, lang, wide = false }: { column: PostColumn; lang: Lang; wide?: boolean }) {
  const count = column.cap ? `${column.players.length}/${column.cap}` : String(column.players.length);
  if (wide) return <View style={styles.rowBlock}>
    <View style={[styles.rowHead, { borderColor: ROLE_COLOR[column.role] }]}>
      <Text style={styles.columnHeadText} numberOfLines={1}>{ROLE_ICON[column.role]} {t(lang, ROLE_LABEL[column.role])} {count}</Text>
      {column.full ? <Text style={[styles.full, { marginBottom: 0 }]}>{t(lang, "postFull")}</Text> : null}
      {column.role === "DPS" && column.melee + column.ranged > 0 ? <Text style={[styles.split, { marginBottom: 0 }]} numberOfLines={1}>{t(lang, "postSplit", { melee: column.melee, ranged: column.ranged })}</Text> : null}
    </View>
    {column.players.length ? <View style={styles.rowNames}>{column.players.map((player) => <View key={`${player.name}-${player.game ? "g" : "d"}`} style={styles.rowName}><PlayerLine player={player} /></View>)}</View>
      : <Text style={styles.empty}>—</Text>}
  </View>;
  return <View style={styles.column}>
    <Text style={[styles.columnHead, { borderColor: ROLE_COLOR[column.role] }]} numberOfLines={1}>{ROLE_ICON[column.role]} {t(lang, ROLE_LABEL[column.role])} {count}</Text>
    {column.full ? <Text style={styles.full}>{t(lang, "postFull")}</Text> : null}
    {column.role === "DPS" && column.melee + column.ranged > 0 ? <Text style={styles.split} numberOfLines={2}>{t(lang, "postSplit", { melee: column.melee, ranged: column.ranged })}</Text> : null}
    {column.players.length ? column.players.map((player) => <PlayerLine key={`${player.name}-${player.game ? "g" : "d"}`} player={player} />) : <Text style={styles.empty}>—</Text>}
  </View>;
}

const marks = (player: PostPlayer) => `${player.game ? " 🎮" : ""}${player.guessed ? " ❔" : ""}${player.late ? " ⏰" : ""}${player.lead ? " 👑" : ""}`;

function PlayerLine({ player, role, lang }: { player: PostPlayer; role?: boolean; lang?: Lang }) {
  return <View style={styles.player} accessible accessibilityLabel={`${player.name}${marks(player)}`}>
    <ClassIcon className={player.className} size={16} />
    <Text style={[styles.playerName, { color: player.className ? classColor(player.className) : colors.text }]} numberOfLines={1}>{player.name}</Text>
    <Text style={styles.marks}>{marks(player).trim()}{role && lang ? ` ${ROLE_ICON[player.role]}` : ""}</Text>
  </View>;
}

function NameList({ icon, label, players, showRole = false, lang }: { icon: string; label: string; players: PostPlayer[]; showRole?: boolean; lang: Lang }) {
  if (!players.length) return null;
  return <View style={{ marginTop: 12 }}>
    <Text style={styles.sectionLabel}>{icon} {label} ({players.length})</Text>
    <View style={styles.chips}>
      {players.map((player) => <View key={`${player.name}-${player.role}`} style={styles.nameChip}><PlayerLine player={player} role={showRole} lang={lang} /></View>)}
    </View>
  </View>;
}

function Legend({ model, lang }: { model: RaidPostModel; lang: Lang }) {
  const lines = [model.legend.game ? t(lang, "postLegendGame") : null, model.legend.guessed ? t(lang, "postLegendGuess") : null,
    model.legend.late ? t(lang, "postLegendLate") : null, model.legend.lead ? t(lang, "postLegendLead") : null].filter(Boolean);
  return lines.length ? <Text style={styles.legend}>{lines.join("   ·   ")}</Text> : null;
}

const styles = StyleSheet.create({
  post: { flexDirection: "row", backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 14, marginTop: 16, overflow: "hidden" },
  bar: { width: 4, backgroundColor: colors.gold },
  inner: { flex: 1, padding: 14 },
  kickerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 },
  kicker: { color: colors.gold, fontSize: 11, letterSpacing: 1.6, fontWeight: "800" },
  title: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  tiles: { flexDirection: "row", gap: 8, marginTop: 12 },
  tile: { flex: 1, backgroundColor: "#1c1f1a", borderRadius: 10, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 9 },
  tileLabel: { color: colors.muted, fontSize: 9.5, letterSpacing: 0.8, fontWeight: "700" },
  tileValue: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: 4 },
  tileSub: { color: colors.gold, fontSize: 11, marginTop: 2 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, marginTop: 4 },
  infoRow: { marginTop: 10, gap: 4 },
  info: { color: colors.text, fontSize: 13, lineHeight: 19 },
  infoLabel: { color: colors.muted, fontWeight: "700" },
  team: { marginTop: 12 },
  teamTrack: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.line },
  teamCounts: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  teamCount: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  columns: { flexDirection: "row", gap: 8, marginTop: 14 },
  rows: { gap: 12, marginTop: 14 },
  rowBlock: {},
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 2, paddingBottom: 5, marginBottom: 6, flexWrap: "wrap" },
  columnHeadText: { color: colors.text, fontSize: 13, fontWeight: "800" },
  rowNames: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 2 },
  rowName: { maxWidth: "100%" },
  column: { flex: 1, minWidth: 0 },
  columnHead: { color: colors.text, fontSize: 12.5, fontWeight: "800", borderBottomWidth: 2, paddingBottom: 5, marginBottom: 4 },
  full: { color: colors.ink, backgroundColor: colors.gold, alignSelf: "flex-start", fontSize: 9.5, fontWeight: "800", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, overflow: "hidden", marginBottom: 3 },
  split: { color: colors.muted, fontSize: 10.5, marginBottom: 3 },
  player: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 24 },
  playerName: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  marks: { fontSize: 11, color: colors.muted },
  empty: { color: colors.muted, fontSize: 13, marginTop: 2 },
  spots: { color: colors.green, fontSize: 12.5, fontWeight: "600", marginTop: 10 },
  sectionLabel: { color: colors.gold, fontSize: 12, letterSpacing: 0.6, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  nameChip: { backgroundColor: "#1c1f1a", borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8, paddingVertical: 1 },
  chip: { color: colors.text, fontSize: 12.5, backgroundColor: "#1c1f1a", borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 5, overflow: "hidden" },
  officer: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: colors.line },
  legend: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 12 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, marginTop: 6 },
  answer: { borderTopWidth: 1, borderColor: colors.line, marginTop: 4, paddingTop: 4 },
  officerLine: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: colors.line, marginTop: 6 },
  footer: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, borderTopWidth: 1, borderColor: colors.line, marginTop: 6, paddingTop: 4 }
});
