import { RaidAnswer } from "./RaidAnswer";
import { ShareButton } from "../v1/quick/ShareButton";
import { raidShareMessage, raidShareUrl } from "../v1/quick/share";
import { ReserveForm } from "./ReserveForm";
import type { Session } from "../storage";
import { signable, type Choice, type MySignup, type RaidRoleName } from "../signups";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { discordEventLink, withMine, type CoreBoard, type HubView, type ManageView, type StandingsView } from "../api";
import { classLabel, formatPr, formatWhenTo, lootModeLabel, roleLabel, shownEdition, specClassLabel, t, type Lang } from "../i18n";
import { classesOf, filterCharacters, filterStandings, filtersActive, noFilters, type CharacterSort, type RosterFilters, type StandingSort } from "../rosterFilter";
import { EmptyState, colors, shownName } from "../ui";
import { common } from "../ui/common";
import { RosterControls } from "./RosterControls";
import { RaidPost } from "./RaidPost";
import { raidCalendarLink, type CalendarRaid } from "../calendar";
import { notAnswered, weekLines } from "../raidWeek";
import { raidWhen, type MyAnswer } from "../today";
import type { SuggestedRole } from "../answerRole";
import { contested, reserveSummary } from "../loot";

const CHARACTER_SORTS = [{ value: "name", label: "sortName" }, { value: "level", label: "sortLevel" }] as const;
const STANDING_SORTS = [{ value: "pr", label: "sortPr" }, { value: "ep", label: "sortEp" }, { value: "name", label: "sortName" }] as const;
/** Search and filters appear once a list is long enough to need them. */
const CONTROLS_FROM = 4;

// The roster (characters and reserves) and raids sections of the Guild tab. Moved from GuildScreen unchanged.

export function Characters({ lang, hub, error }: { lang: Lang; hub: HubView | null; error?: string }) {
  const [filters, setFilters] = useState<RosterFilters>(noFilters);
  // Page review 9: one line per character (they are on the Me tab too); a tap opens the three detail lines.
  const [openId, setOpenId] = useState<string | null>(null);
  const [sort, setSort] = useState<CharacterSort>("name");
  if (error) return <Text style={common.error}>{error}</Text>;
  if (!hub) return null;
  const shown = hub.characters.length >= CONTROLS_FROM ? filterCharacters(hub.characters, filters, sort) : hub.characters;
  const open = (id: string) => openId === id;
  return <>
    {hub.battleNet !== null ? <Text style={common.muted}>{t(lang, "battleNet")}: {hub.battleNet ? t(lang, "linked") : t(lang, "notLinked")}{hub.battleTag ? ` · ${hub.battleTag}` : ""}</Text> : null}
    {hub.characters.length >= CONTROLS_FROM ? <RosterControls lang={lang} search={filters.search} onSearch={(search) => setFilters({ ...filters, search })}
      classes={classesOf(hub.characters)} className={filters.className} onClass={(className) => setFilters({ ...filters, className })}
      role={filters.role} onRole={(role) => setFilters({ ...filters, role })} sorts={CHARACTER_SORTS} sort={sort} onSort={setSort} /> : null}
    {hub.characters.length === 0 ? <EmptyState art="guild" message={t(lang, "noCharacters")} /> : shown.length === 0 && filtersActive(filters) ? <Text style={common.muted}>{t(lang, "noMatches")}</Text> : shown.map((character) => open(character.id) ? <Pressable key={character.id} onPress={() => setOpenId(null)} style={common.hero} accessibilityRole="button" accessibilityState={{ expanded: true }}
      accessibilityLabel={[shownName(character), classLabel(character.className, lang), character.level ? `${t(lang, "level")} ${character.level}` : null, character.realm].filter(Boolean).join(", ")}>
      <View style={common.titleRow}>
        <Text style={[common.heroTitle, { flexShrink: 1 }]}>{shownName(character)}</Text>
        <Text style={common.pill}>{character.isMain ? t(lang, "main") : classLabel(character.className, lang)}</Text>
      </View>
      {/* UX audit 6 Dec: three short lines instead of six (class and level, where and which rank, raid teams). */}
      <Text style={common.muted}>{[`${specClassLabel(character.spec, character.className, lang)}${character.level ? ` · ${t(lang, "level")} ${character.level}` : ""}`, character.realm, shownEdition(character.edition)].filter(Boolean).join(" · ")}</Text>
      <Text style={common.body}>{[character.rank ? `${t(lang, "rank")}: ${character.rank}` : t(lang, "noRank"), character.guildName ? `${character.guildName}${character.current ? "" : ` (${t(lang, "otherServer")})`}` : null].filter(Boolean).join(" · ")}</Text>
      {character.cores.length ? <Text style={common.body}>{character.cores.map((core) => [core.name, roleLabel(core.role, lang), core.bench ? t(lang, "bench") : null, core.trial ? t(lang, "trial") : null, core.backup ? t(lang, "backup") : null].filter(Boolean).join(" · ")).join("\n")}</Text> : null}
    </Pressable> : <Pressable key={character.id} onPress={() => setOpenId(character.id)} accessibilityRole="button" accessibilityState={{ expanded: false }} style={common.row}>
      <Text style={[common.body, { flex: 1, fontWeight: "600" }]} numberOfLines={1}>{shownName(character)}</Text>
      <Text style={common.muted} numberOfLines={1}>{[character.level ? `${t(lang, "level")} ${character.level}` : null, classLabel(character.className, lang), character.isMain ? t(lang, "main") : null].filter(Boolean).join(" · ")}</Text>
      <Text style={common.muted}>›</Text>
    </Pressable>)}
  </>;
}

export function Reserves({ lang, hub, error, session, onChanged, wishlist = [] }: { lang: Lang; hub: HubView | null; error?: string; session?: Session | null; onChanged?: () => void;
  /** My wishlist items (page review 9), offered first while typing a reserve. */
  wishlist?: string[] }) {
  const [howOpen, setHowOpen] = useState(false);
  if (error) return <Text style={common.error}>{error}</Text>;
  if (!hub) return null;
  const reserves = hub.reserves;
  const soft = reserveSummary(reserves.cores);
  return <>
    {/* Page review 9: one line on which raid teams use soft reserves; the long "how it works" text behind a tap. */}
    <Pressable onPress={() => setHowOpen(!howOpen)} accessibilityRole="button" accessibilityState={{ expanded: howOpen }} style={{ minHeight: 40, justifyContent: "center" }}>
      <Text style={common.muted}>{soft.length ? `${t(lang, "coresUsing")}: ${soft.map((core) => `${core.name} (${t(lang, "perPlayer", { count: core.perPlayer ?? 0 })})`).join(", ")}` : t(lang, "whereToReserve")} <Text style={common.textButtonLabel}>{howOpen ? "▴" : "ⓘ"}</Text></Text>
    </Pressable>
    {howOpen ? <View style={common.hero}>
      <Text style={common.muted}>{t(lang, "reservesIntro")}</Text>
      {soft.length ? null : <Text style={common.muted}>{t(lang, "noSoftReserveCores")}</Text>}
    </View> : null}
    {session && reserves.remote ? <ReserveForm lang={lang} hub={hub} session={session} onChanged={onChanged} wishlist={wishlist} /> : null}
    {!reserves.list?.active ? <EmptyState art="runs" boxed message={t(lang, "noReserveList")} /> : <View style={common.hero}>
      <View style={common.titleRow}>
        <Text style={[common.heroTitle, { flexShrink: 1 }]}>{reserves.list.title || t(lang, "reserves")}</Text>
        <Text style={common.pill}>{reserves.list.open ? t(lang, "reserveOpen") : t(lang, "reserveLocked")}</Text>
      </View>
      <Text style={common.body}>{t(lang, "yourReserves")}: {reserves.mineCount}</Text>
      {/* Page review 9: most contested first, with how many reserved it; mine marked in gold. */}
      {reserves.items.length === 0 ? <Text style={common.muted}>{t(lang, "nobodyReserved")}</Text> : contested(reserves.items).slice(0, 40).map((item) => <View key={item.itemName} style={common.row}>
        <View style={{ flex: 1 }}>
          <Text style={[common.body, item.mine && { color: colors.gold, fontWeight: "700" }]}>{item.mine ? "★ " : ""}{item.itemName}</Text>
          <Text style={common.muted} numberOfLines={2}>{item.characters.join(", ")}</Text>
        </View>
        <Text style={[common.pill, item.characters.length > 1 && { color: colors.red }]}>{t(lang, "reservedBy", { count: item.characters.length })}</Text>
      </View>)}
    </View>}
  </>;
}

export function Raids({ shareGuild, lang, standings, error, answers, onAnswer, onLate, onLead, offerRaidId, offer, preview = false, focusRaidId = null, rosterSession = null, belowNext, shortcuts, openRaidId = null, suggested = null }: {
  lang: Lang; standings: StandingsView | null; error?: string;
  /** My answer per raid id and the way to give one (not given: the buttons stay off, e.g. a personal sign-in). */
  answers?: Record<string, MySignup>; onAnswer?: (raidId: string, choice: Choice, role?: RaidRoleName) => Promise<MySignup>; preview?: boolean;
  /** "Running late" on a raid I answered. */
  onLate?: (raidId: string, late: boolean) => Promise<MySignup>;
  onLead?: (raidId: string, lead: boolean) => Promise<MySignup>;
  /** The reminder offer, shown under the raid just answered "I'm in". */
  offerRaidId?: string | null; offer?: ReactNode;
  /** The raid a tapped push named (new raid, reminder, "not answered"): shown first, with its answer buttons. */
  focusRaidId?: string | null;
  /** Officers and raid leaders: the sign-in that loads each raid's sign-ups and sends a reminder (the server checks the role again). */
  rosterSession?: Session | null;
  /** The server's Discord id: each raid then gets a Share button (a guildedwow.com/app link that opens it). */
  shareGuild?: string;
  /** Drawn right under the next raid (the reset and help card, the last raid recap, officer tools). */
  belowNext?: ReactNode;
  /** A raid to open in Upcoming (page review 4: the raid an officer just posted). */
  openRaidId?: string | null;
  /** The role my answers start on before I pick one (page review 2: my main's, else my usual one). */
  suggested?: SuggestedRole | null;
  /** Raid prep, I'm away and My record links, at the foot of the next raid's card (page review 1: they replace a second row of tabs). */
  shortcuts?: ReactNode;
}) {
  // Only bot-made raids have a sign-up list; the sample guild answers on the phone itself.
  const answerable = (id: string) => Boolean(onAnswer) && (preview || signable(id));
  // The one Upcoming line opened into its full post (page review 1: the others stay one line each).
  const [openId, setOpenId] = useState<string | null>(openRaidId);
  useEffect(() => { if (openRaidId) setOpenId(openRaidId); }, [openRaidId]);
  if (error && !standings) return <Text style={common.error}>{error}</Text>;
  if (!standings) return error ? <Text style={common.error}>{error}</Text> : null;
  const next = standings.nextRaid;
  const focused = focusRaidId ? standings.raids.find((raid) => raid.id === focusRaidId) ?? null : null;
  const shareRaid = (id: string, title: string) => {
    const link = shareGuild ? raidShareUrl(shareGuild, id) : null;
    return link ? <ShareButton lang={lang} message={raidShareMessage(title, link, lang)} url={link} /> : null;
  };
  // The next raid is drawn in full above; the Upcoming list holds the others only (UX audit 6 Dec: it was listed twice).
  const later = standings.raids.filter((raid) => raid.id !== next?.id && raid.id !== focused?.id);
  // "Add to calendar" opens a filled-in event the member saves themselves (audit 3 Dec: raid night view); "Discord" opens its event.
  const links = (raid: Omit<CalendarRaid, "guildName" | "discordLink">, note: string | undefined) => {
    const discord = note ? discordEventLink(note) : null;
    const url = raidCalendarLink({ ...raid, guildName: standings.guildName, discordLink: discord }, lang);
    if (!url && !discord) return undefined;
    return <>
      {url ? <Pressable onPress={() => void Linking.openURL(url).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${t(lang, "addCalendar")}: ${raid.title}`} style={common.textButton} hitSlop={6}><Text style={common.textButtonLabel}>📅 {t(lang, "addCalendar")}</Text></Pressable> : null}
      {discord ? <Pressable onPress={() => void Linking.openURL(discord).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${t(lang, "openDiscord")}: ${raid.title}`} style={common.textButton} hitSlop={6}><Text style={common.textButtonLabel}>💬 {t(lang, "openDiscord")}</Text></Pressable> : null}
    </>;
  };
  // Open guild raids: the loot label and leader from my own answer (the bot's words), else the feed's leader (an unlinked event maker included).
  const openOf = (id: string) => {
    const mineOpen = answers?.[id]?.open;
    const feed = standings.raids.find((raid) => raid.id === id)?.open;
    if (!mineOpen && !feed) return undefined;
    return { loot: mineOpen?.loot ?? null, leader: mineOpen?.leading ? t(lang, "you") : mineOpen?.leader ?? feed?.lead ?? null };
  };
  const answerOf = (id: string) => answers?.[id];
  const reloadKey = (id: string) => { const mine = answerOf(id); return mine ? `${mine.status}-${mine.role}-${mine.late}-${mine.open?.leading ? 1 : 0}` : "none"; };
  // My answer, the share button and the reminder offer, on each post.
  const foot = (id: string, title: string) => <>
    {onAnswer && answerable(id) ? <>
      <Text style={[common.label, { marginTop: 10 }]}>{t(lang, "postYourAnswer").toUpperCase()}</Text>
      <RaidAnswer lang={lang} raidId={id} mine={answerOf(id)} onAnswer={onAnswer} hideOpenInfo {...(onLate ? { onLate } : {})} {...(onLead ? { onLead } : {})} />
    </> : null}
    {offerRaidId === id ? offer : null}
    {shareRaid(id, title)}
  </>;
  const lines = weekLines(later, answers ?? {}, answerable);
  const unanswered = notAnswered(lines);
  return <>
    {focusRaidId && !focused ? <View style={[common.hero, { borderColor: colors.gold }]} accessibilityLiveRegion="polite">
      <Text style={common.label}>{t(lang, "raidFromAlert")}</Text>
      <Text style={common.muted}>{t(lang, "raidGone")}</Text>
    </View> : null}
    {focused ? <RaidPost lang={lang} raidId={focused.id} title={focused.title} at={focused.at} end={focused.end} core={focused.core} rows={focused.signups} session={rosterSession}
      openRaid={openOf(focused.id)} closesAt={answerOf(focused.id)?.closesAt} answerFirst highlight kicker={t(lang, "raidFromAlert").toUpperCase()} reloadKey={reloadKey(focused.id)} suggestedRole={suggested}
      links={links(focused, focused.note)}>{foot(focused.id, focused.title)}</RaidPost> : null}
    {!next ? <View style={common.hero}>
      <Text style={[common.label, { marginTop: 0 }]}>{t(lang, "nextRaid")}</Text>
      <Text style={common.muted}>{t(lang, "noNextRaid")}</Text>
      {shortcuts ? <View style={styles.shortcuts}>{shortcuts}</View> : null}
    </View> : next.id !== focused?.id ? (() => {
      const feed = standings.raids.find((raid) => raid.id === next.id);
      const tonight = raidWhen(next.scheduledAt, Date.now()) === "tonight";
      // Page review 1 (22 Dec 2026): the answer right under the tiles, the roster folded, the raid pages as links at the foot.
      return <RaidPost lang={lang} raidId={next.id} title={next.title} at={next.scheduledAt} end={next.plannedEndAt} core={next.core} rows={feed?.signups} next={{ players: next.players, maybe: next.maybe }}
        session={rosterSession} openRaid={openOf(next.id)} closesAt={answerOf(next.id)?.closesAt} answerFirst highlight kicker={t(lang, tonight ? "postTonightKicker" : "postNextKicker")} reloadKey={reloadKey(next.id)} suggestedRole={suggested}
        links={links({ title: next.title, at: next.scheduledAt, end: next.plannedEndAt, core: next.core }, feed?.note)} footer={shortcuts}>{foot(next.id, next.title)}</RaidPost>;
    })() : null}
    {belowNext}
    <View style={styles.upcomingHead}>
      <Text style={[common.label, { flex: 1 }]}>{t(lang, "upcoming").toUpperCase()}</Text>
      {unanswered ? <Text style={[common.pill, styles.todoPill]}>{t(lang, "upcomingNotAnswered", { count: unanswered })}</Text> : null}
    </View>
    {lines.length === 0 ? <Text style={common.muted}>{t(lang, "noUpcoming")}</Text> : <View style={styles.week}>
      {lines.map((line, index) => {
        const raid = later.find((item) => item.id === line.id)!;
        const isOpen = openId === line.id;
        return <View key={line.id} style={index > 0 ? styles.lineBorder : null}>
          <Pressable onPress={() => setOpenId(isOpen ? null : line.id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={[line.title, formatWhenTo(line.at, raid.end, lang), line.signed !== null ? t(lang, "weekSigned", { count: line.signed }) : null, line.answerable ? t(lang, ANSWER_LABEL[line.answer]) : null].filter(Boolean).join(", ")}
            style={({ pressed }) => [styles.line, pressed && styles.linePressed]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.lineWhen} numberOfLines={1}>{formatWhenTo(line.at, raid.end, lang)}{line.core ? ` · ${line.core}` : ""}</Text>
              <Text style={styles.lineTitle} numberOfLines={1}>{line.title}</Text>
              {line.signed !== null ? <Text style={styles.lineWhen}>👥 {t(lang, "weekSigned", { count: line.signed })}</Text> : null}
            </View>
            {line.answerable ? <Text style={[styles.lineAnswer, line.answer === "none" ? styles.answerTodo : line.answer === "out" ? styles.answerOut : null]}>{t(lang, ANSWER_LABEL[line.answer])}</Text> : null}
            <Text style={styles.chevron}>{isOpen ? "▴" : "▾"}</Text>
          </Pressable>
          {isOpen ? <RaidPost lang={lang} raidId={raid.id} title={raid.title} at={raid.at} end={raid.end} core={raid.core} rows={raid.signups} session={rosterSession}
            openRaid={openOf(raid.id)} closesAt={answerOf(raid.id)?.closesAt} answerFirst reloadKey={reloadKey(raid.id)} suggestedRole={suggested} links={links(raid, raid.note)}>{foot(raid.id, raid.title)}</RaidPost> : null}
        </View>;
      })}
    </View>}
  </>;
}

const ANSWER_LABEL: Record<MyAnswer, "weekIn" | "weekWaitlist" | "weekMaybe" | "weekOut" | "weekNone"> = { in: "weekIn", waitlist: "weekWaitlist", maybe: "weekMaybe", out: "weekOut", none: "weekNone" };

/** EP/GP standings and each core's loot order (page review 1, 22 Dec 2026: moved from Raids to Loot, beside the reserves). */
export function Standings({ lang, hub, manage, standings }: { lang: Lang; hub: HubView | null; manage: ManageView | null; standings: StandingsView | null }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<StandingSort>("pr");
  if (!standings) return null;
  const mine = withMine(standings.standings, (hub?.characters ?? []).filter((character) => character.current));
  const searching = mine.length >= CONTROLS_FROM;
  // Your own characters come first when nobody is searching or sorting; a search shows every match.
  const rows = searching && (search.trim() || sort !== "pr") ? filterStandings(mine, search, sort).slice(0, 50) : [...mine.filter((row) => row.mine), ...mine.filter((row) => !row.mine)].slice(0, 20);
  return <>
    <Text style={common.label}>{t(lang, "standings").toUpperCase()}</Text>
    {searching ? <RosterControls lang={lang} search={search} onSearch={setSearch} sorts={STANDING_SORTS} sort={sort} onSort={setSort} /> : null}
    {rows.length ? <View style={[common.row, { borderTopWidth: 0, paddingVertical: 4 }]} accessible={false}>
      <Text style={[common.muted, { flex: 1 }]}>{t(lang, "character")}</Text>
      <Text style={common.muted}>EP / GP · PR</Text>
    </View> : null}
    {rows.length === 0 ? (search.trim() ? <Text style={common.muted}>{t(lang, "noMatches")}</Text> : <EmptyState art="runs" boxed message={t(lang, "noStandings")} />) : rows.map((row) => <View key={row.character} style={common.row} accessible accessibilityLabel={`${row.mine ? `${t(lang, "you")}, ` : ""}${row.character}, EP ${row.ep}, GP ${row.gp}, ${formatPr(row.pr)}`}>
      <Text style={[common.body, { flex: 1 }]}>{row.mine ? `${t(lang, "you")} · ` : ""}{row.character}</Text>
      <Text style={common.muted}>{row.ep} / {row.gp} · {formatPr(row.pr)}</Text>
    </View>)}
    {(manage?.cores ?? []).filter((core) => core.rows.length > 0).map((core) => <CoreList key={core.id} lang={lang} core={core} />)}
  </>;
}

const styles = StyleSheet.create({
  shortcuts: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, marginTop: 4 },
  upcomingHead: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  todoPill: { color: colors.text, borderColor: colors.gold },
  week: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 14, marginTop: 10, overflow: "hidden" },
  lineBorder: { borderTopWidth: 1, borderColor: colors.line },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 56 },
  linePressed: { backgroundColor: "#1d1a12" },
  lineWhen: { color: colors.muted, fontSize: 12 },
  lineTitle: { color: colors.text, fontSize: 15, fontWeight: "700", marginVertical: 1 },
  lineAnswer: { color: colors.green, fontSize: 12, fontWeight: "700" },
  answerTodo: { color: colors.gold, textDecorationLine: "underline" },
  answerOut: { color: colors.muted },
  chevron: { color: colors.gold, fontSize: 13 }
});

function CoreList({ lang, core }: { lang: Lang; core: CoreBoard }) {
  return <View style={common.hero}>
    <Text style={common.heroTitle}>{core.name}</Text>
    <Text style={common.muted}>{lootModeLabel(core.lootMode, lang)}</Text>
    {core.rows.slice(0, 12).map((row) => <View key={`${core.id}-${row.name}`} style={common.row}>
      <Text style={[common.body, { flex: 1 }]}>{row.rank}. {row.me ? `${t(lang, "you")} · ` : ""}{row.name}</Text>
      <Text style={common.muted}>{formatPr(row.pr)}</Text>
    </View>)}
  </View>;
}
